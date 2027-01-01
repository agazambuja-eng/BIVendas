/**
 * Controle de Solicitações de Compras: funções usadas pelas três telas
 * (catálogo, solicitação e aprovação). Depende de supabase-config.js e auth.js.
 *
 * Solicitações e pedidos de compra só mudam pelas funções do banco
 * (database/10_controle_compras.sql e 18_compras_fornecedores_pedidos.sql):
 *   compras_enviar_pedido, compras_decidir, compras_marcar, compras_gerar_ordens,
 *   compras_ordem_marcar, compras_ordem_confirmar, compras_receber, compras_lancar_nf,
 *   compras_ordem_encerrar.
 */

const $ = id => document.getElementById(id);

const STATUS_COMPRA = {
  aguardando: { texto: 'Aguardando aprovação', classe: 'st-aguardando' },
  aprovado:   { texto: 'Aprovada · gerar pedido de compra', classe: 'st-aprovado' },
  comprado:   { texto: 'Em compra', classe: 'st-comprado' },
  parcial:    { texto: 'Recebida parcial', classe: 'st-parcial' },
  entregue:   { texto: 'Recebida', classe: 'st-entregue' },
  reprovado:  { texto: 'Reprovado', classe: 'st-reprovado' },
  cancelado:  { texto: 'Cancelado', classe: 'st-cancelado' }
};
const ACOES_HISTORICO = {
  enviado: 'Enviado', aprovado: 'Aprovado', reprovado: 'Reprovado',
  comprado: 'Compra solicitada', entregue: 'Entregue', cancelado: 'Cancelado',
  ordem_gerada: 'Pedido de compra gerado',
  // pedido de compra
  gerado: 'Gerado', confirmado: 'Preços confirmados', recebido: 'Recebido', recebido_parcial: 'Recebido parcial',
  valores_nf: 'Valores da nota lançados', saldo_encerrado: 'Saldo encerrado'
};
const STATUS_ORDEM = {
  gerado:     { texto: 'Gerado · enviar ao fornecedor', classe: 'st-aguardando' },
  enviado:    { texto: 'Enviado ao fornecedor', classe: 'st-aprovado' },
  confirmado: { texto: 'Confirmado pelo fornecedor', classe: 'st-comprado' },
  parcial:    { texto: 'Recebido parcial', classe: 'st-parcial' },
  recebido:   { texto: 'Recebido', classe: 'st-entregue' },
  cancelado:  { texto: 'Cancelado', classe: 'st-cancelado' }
};

/** Pedido de compra: 518 + 3 -> "PC 518-0003" */
function numeroOrdem(o) {
  return `PC ${o.loja_codigo}-${String(o.numero).padStart(4, '0')}`;
}
function etiquetaOrdem(status) {
  const s = STATUS_ORDEM[status] || { texto: status, classe: '' };
  return `<span class="st ${s.classe}">${escHTML(s.texto)}</span>`;
}
function moeda(v) {
  return v === null || v === undefined || v === '' ? '—' : Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 4 });
}
/** "1.234,56" ou "1234.56" -> 1234.56 (vazio -> null) */
function numeroBR(t) {
  const s = String(t ?? '').trim().replace(/[R$\s]/g, '');
  if (!s) return null;
  const n = Number(/,/.test(s) ? s.replace(/\./g, '').replace(',', '.') : s);
  return isFinite(n) ? n : NaN;
}
function cnpjFormatado(c) {
  const d = String(c || '').replace(/\D/g, '');
  return d.length === 14 ? d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5') : (c || '');
}
/** Dígitos verificadores do CNPJ. */
function cnpjValido(c) {
  const d = String(c || '').replace(/\D/g, '');
  if (d.length !== 14 || /^(\d)\1+$/.test(d)) return false;
  const calc = n => { let s = 0, p = n - 7; for (let i = 0; i < n; i++) { s += Number(d[i]) * p--; if (p < 2) p = 9; } const r = s % 11; return r < 2 ? 0 : 11 - r; };
  return calc(12) === Number(d[12]) && calc(13) === Number(d[13]);
}

function mensagem(elId, texto, tipo = '') {
  const el = $(elId);
  if (!el) return;
  el.textContent = texto || '';
  el.className = 'acesso-msg ' + tipo;
}

/** 520 + 12 -> "520-0012" */
function numeroPedido(p) {
  return `${p.loja_codigo}-${String(p.numero).padStart(4, '0')}`;
}

function etiquetaStatus(status) {
  const s = STATUS_COMPRA[status] || { texto: status, classe: '' };
  return `<span class="st ${s.classe}">${escHTML(s.texto)}</span>`;
}

/** "2026-11-16T19:40:00Z" -> "16/11/2026 16:40" */
function dataHora(ts, comHora = true) {
  if (!ts) return '';
  const d = new Date(ts);
  const dia = d.toLocaleDateString('pt-BR');
  return comHora ? `${dia} ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : dia;
}

function qtd(n) {
  return Number(n || 0).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
}

/** Mensagem do banco (raise exception) em texto simples. */
function erroBanco(error) {
  const t = String((error && error.message) || error || 'erro desconhecido');
  if (/does not exist|schema cache|Could not find the function/i.test(t)) {
    return 'O banco ainda não tem o controle de compras: rode database/10_controle_compras.sql no Supabase.';
  }
  return t;
}

/** Abas do topo: Catálogo · Solicitação · Aprovação (cada uma só para quem pode). */
function montarSubmenuCompras(ativo) {
  const el = $('submenuCompras');
  if (!el) return;
  const itens = [
    { id: 'catalogo', href: '/compras-catalogo.html', texto: '📦 Catálogo de compras', pode: podeCompras() },
    { id: 'fornecedores', href: '/compras-fornecedores.html', texto: '🏭 Fornecedores', pode: temPermissao('aprovar_compras') },
    { id: 'solicitar', href: '/compras-solicitar.html', texto: '📝 Solicitação', pode: temPermissao('solicitar_compras') },
    { id: 'aprovacao', href: '/compras-aprovacao.html', texto: '✅ Aprovação', pode: temPermissao('aprovar_compras') },
    { id: 'pedidos', href: '/compras-pedidos.html', texto: '📄 Pedidos de compra', pode: temPermissao('aprovar_compras') },
    { id: 'recebimento', href: '/compras-recebimento.html', texto: '📥 Recebimento', pode: podeCompras() }
  ].filter(i => i.pode);
  el.innerHTML = `<a href="/compras.html" class="submenu-raiz">🛒 Compras</a><span class="submenu-sep">›</span>` +
    itens.map(i => `<a href="${i.href}" class="submenu-item ${i.id === ativo ? 'ativo' : ''}">${i.texto}</a>`).join('');
}

/** Garante login e permissão; monta topo e abas. */
async function iniciarPaginaCompras(ativo, permitido) {
  await exigirLogin();
  montarBarraUsuario($('barraUsuario'));
  if (!permitido()) {
    location.replace('/inicio.html?semAcesso=' + (['aprovacao', 'fornecedores', 'pedidos'].includes(ativo) ? 'aprovar_compras' : 'solicitar_compras'));
    return new Promise(() => {});
  }
  montarSubmenuCompras(ativo);
}

/** Lojas que o usuário pode usar: [{codigo, nome}] */
async function lojasCompras() {
  const { data, error } = await supabaseBI.rpc('compras_minhas_lojas');
  if (error) throw new Error(erroBanco(error));
  return (data || []).map(l => ({ codigo: Number(l.codigo), nome: String(l.nome || '').replace(/^0*\d+\s*[-–]?\s*/, '').trim() }));
}

function nomeLojaCompras(lojas, codigo) {
  const l = (lojas || []).find(x => x.codigo === Number(codigo));
  return `${codigo}${l && l.nome ? ' – ' + l.nome : ''}`;
}

/** Itens e histórico de um pedido. */
async function detalhePedido(id) {
  const [itens, hist, ordens] = await Promise.all([
    supabaseBI.from('pedidos_compra_itens').select('*').eq('pedido_id', id).order('id'),
    supabaseBI.from('pedidos_compra_historico').select('*').eq('pedido_id', id).order('id'),
    supabaseBI.from('ordens_compra').select('*').eq('pedido_id', id).order('numero')
  ]);
  if (itens.error) throw new Error(erroBanco(itens.error));
  return { itens: itens.data || [], historico: hist.data || [], ordens: ordens.error ? [] : (ordens.data || []) };
}

/** Bloco com itens (pedido x aprovado), parecer e histórico. */
/** Pedidos de compra gerados a partir de uma solicitação (links para a tela de pedidos). */
function htmlOrdensDaSolicitacao(ordens) {
  if (!ordens || !ordens.length) return '';
  return `<div class="cp-rotulo" style="margin-top:12px">Pedidos de compra</div>
    <div class="cp-ordens-lista">${ordens.map(o => `
      <a class="cp-ordem-link" href="/compras-pedidos.html?id=${o.id}">
        <b>${numeroOrdem(o)}</b> <span>${escHTML(o.fornecedor_nome)}</span> ${etiquetaOrdem(o.status)}
      </a>`).join('')}</div>`;
}

function htmlDetalhe(p, { itens, historico, ordens }) {
  const decidido = !['aguardando', 'cancelado'].includes(p.status);
  return `
    <div class="cp-detalhe">
      <div class="cp-detalhe-col">
        <div class="cp-rotulo">Itens</div>
        <table class="cp-tabela">
          <thead><tr><th>Produto</th><th class="num">Pedido</th>${decidido && p.status !== 'reprovado' ? '<th class="num">Aprovado</th>' : ''}<th>Unidade</th></tr></thead>
          <tbody>${itens.map(i => {
            const ajustado = i.qtd_aprovada !== null && Number(i.qtd_aprovada) !== Number(i.qtd_solicitada);
            return `<tr>
              <td><b>${escHTML(i.produto_codigo)}</b> · ${escHTML(i.produto_nome)}${i.observacao ? `<br><small>${escHTML(i.observacao)}</small>` : ''}</td>
              <td class="num">${qtd(i.qtd_solicitada)}</td>
              ${decidido && p.status !== 'reprovado' ? `<td class="num ${ajustado ? 'ajustado' : ''}">${i.qtd_aprovada === null ? '—' : qtd(i.qtd_aprovada)}${ajustado ? ' <small>(ajustado)</small>' : ''}</td>` : ''}
              <td>${escHTML(i.unidade)}</td></tr>`;
          }).join('')}</tbody>
        </table>
        ${p.observacao ? `<p class="cp-obs"><b>Observação da loja:</b> ${escHTML(p.observacao)}</p>` : ''}
        ${p.parecer ? `<p class="cp-obs cp-parecer"><b>Parecer do gestor:</b> ${escHTML(p.parecer)}</p>` : ''}
        ${htmlOrdensDaSolicitacao(ordens)}
      </div>
      <div class="cp-detalhe-col cp-hist">
        <div class="cp-rotulo">Histórico</div>
        <ol>${historico.map(h => `<li><span>${dataHora(h.quando)}</span> <b>${escHTML(ACOES_HISTORICO[h.acao] || h.acao)}</b> por ${escHTML(h.usuario_nome || '')}${h.detalhe ? ` · “${escHTML(h.detalhe)}”` : ''}</li>`).join('')}</ol>
      </div>
    </div>`;
}


/** Carrega jsPDF + autotable sob demanda (PDF do pedido de compra). */
let jsPDFPromessa = null;
function carregarJsPDF() {
  if (window.jspdf && window.jspdf.jsPDF && window.jspdf.jsPDF.API.autoTable) return Promise.resolve(window.jspdf.jsPDF);
  if (jsPDFPromessa) return jsPDFPromessa;
  const script = src => new Promise((ok, falha) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => falha(new Error('não foi possível carregar o gerador de PDF; confira a internet e tente de novo')); document.head.appendChild(s); });
  jsPDFPromessa = script('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js')
    .then(() => script('https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js'))
    .then(() => window.jspdf.jsPDF)
    .catch(e => { jsPDFPromessa = null; throw e; });
  return jsPDFPromessa;
}

/** SheetJS sob demanda (planilhas de catálogo e fornecedores). */
let sheetJS = null;
function carregarSheetJS() {
  if (window.XLSX) return Promise.resolve(window.XLSX);
  if (sheetJS) return sheetJS;
  sheetJS = new Promise((ok, falha) => {
    const sc = document.createElement('script');
    sc.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
    sc.onload = () => ok(window.XLSX);
    sc.onerror = () => { sheetJS = null; falha(new Error('não foi possível carregar o Excel; tente de novo ou use CSV')); };
    document.head.appendChild(sc);
  });
  return sheetJS;
}

// ---------------------------------------------------------- fornecedores (validação comum)
function mascaraCnpj(el) {
  const d = el.value.replace(/\D/g, '').slice(0, 14);
  el.value = d.replace(/^(\d{2})(\d)/, '$1.$2').replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3').replace(/\.(\d{3})(\d)/, '.$1/$2').replace(/(\d{4})(\d)/, '$1-$2');
}

/** Valida e normaliza; devolve {registro} ou {erro}. */
function registroFornecedor(lista, dados, idAtual = null) {
  const nome = String(dados.nome || '').trim().replace(/\s+/g, ' ').toUpperCase();
  if (!nome) return { erro: 'Informe o nome.' };
  const cnpj = String(dados.cnpj || '').replace(/\D/g, '');
  if (cnpj && !cnpjValido(cnpj)) return { erro: `CNPJ ${cnpjFormatado(cnpj) || dados.cnpj} inválido (confira os dígitos).` };
  if (cnpj) {
    const dup = lista.find(f => f.cnpj === cnpj && f.id !== idAtual);
    if (dup) return { erro: `Este CNPJ já está cadastrado em ${dup.nome}.` };
  }
  const email = String(dados.email || '').trim();
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { erro: `E-mail ${email} inválido.` };
  return { registro: {
    nome, cnpj: cnpj || null, telefone: String(dados.telefone || '').trim() || null, email: email || null,
    contato: String(dados.contato || '').trim() || null, observacao: String(dados.observacao || '').trim() || null,
    ativo: dados.ativo !== false
  } };
}

