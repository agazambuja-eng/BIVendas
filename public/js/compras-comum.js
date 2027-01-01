/**
 * Controle de Solicitações (compras e serviços): funções usadas por todas as telas.
 * Depende de supabase-config.js e auth.js. Banco: database/10, 17, 18 e 19.
 *
 * Solicitações e pedidos de compra só mudam pelas funções do banco
 * (database/10_controle_compras.sql e 18_compras_fornecedores_pedidos.sql):
 *   compras_enviar_pedido, compras_decidir, compras_marcar, compras_gerar_ordens,
 *   compras_ordem_marcar, compras_ordem_confirmar, compras_receber, compras_lancar_nf,
 *   compras_ordem_encerrar.
 */

const $ = id => document.getElementById(id);

/**
 * Tipo da tela: 'compra' (padrão) ou 'servico' (páginas servicos-*.html definem window.TIPO_SOLIC).
 * As telas de compras e de serviços usam o mesmo código; T traz os textos de cada uma.
 */
const TIPO = window.TIPO_SOLIC === 'servico' ? 'servico' : 'compra';
const TIPO_ITEM = TIPO === 'servico' ? 'servico' : 'produto';   // produtos_compra.tipo
const T = TIPO === 'servico' ? {
  modulo: 'serviços', Modulo: 'Serviços', icone: '🛠️',
  item: 'serviço', itens: 'serviços', Item: 'Serviço', Itens: 'Serviços', novoItem: 'Novo serviço', oItem: 'o serviço', umItem: 'um serviço',
  catalogo: 'Cadastro de serviços', exemploItem: 'TROCA DE LÂMPADA', exemploBusca: 'lâmpada',
  ordem: 'ordem de serviço', Ordem: 'Ordem de serviço', ordens: 'ordens de serviço', Ordens: 'Ordens de serviço', sigla: 'OS', aOrdem: 'a ordem de serviço', umaOrdem: 'uma ordem de serviço',
  fornecedor: 'prestador', Fornecedor: 'Prestador', fornecedores: 'prestadores',
  receber: 'Concluir', Recebimento: 'Conclusão', recebimento: 'conclusão', recebido: 'concluído', Recebido: 'Concluído', chegou: 'Feito agora', jaRecebido: 'Já feito',
  nfObrigatoria: false, pdfTitulo: 'ORDEM DE SERVIÇO',
  url: { solicitar: '/servicos-solicitar.html', aprovacao: '/servicos-aprovacao.html', ordens: '/servicos-ordens.html', receber: '/servicos-conclusao.html', catalogo: '/servicos-catalogo.html' }
} : {
  modulo: 'compras', Modulo: 'Compras', icone: '🛒',
  item: 'produto', itens: 'produtos', Item: 'Produto', Itens: 'Produtos', novoItem: 'Novo produto', oItem: 'o produto', umItem: 'um produto',
  catalogo: 'Cadastro de produtos', exemploItem: 'SACOLA PAPEL MÉDIA', exemploBusca: 'sacola',
  ordem: 'pedido de compra', Ordem: 'Pedido de compra', ordens: 'pedidos de compra', Ordens: 'Pedidos de compra', sigla: 'PC', aOrdem: 'o pedido de compra', umaOrdem: 'um pedido de compra',
  fornecedor: 'fornecedor', Fornecedor: 'Fornecedor', fornecedores: 'fornecedores',
  receber: 'Receber', Recebimento: 'Recebimento', recebimento: 'recebimento', recebido: 'recebido', Recebido: 'Recebido', chegou: 'Chegou agora', jaRecebido: 'Já recebido',
  nfObrigatoria: true, pdfTitulo: 'PEDIDO DE COMPRA',
  url: { solicitar: '/compras-solicitar.html', aprovacao: '/compras-aprovacao.html', ordens: '/compras-pedidos.html', receber: '/compras-recebimento.html', catalogo: '/compras-catalogo.html' }
};

/** Permissões por tipo: compra usa *_compras, serviço usa *_servicos (database/20). */
const podeSolicitar = (tipo = TIPO) => temPermissao(tipo === 'servico' ? 'solicitar_servicos' : 'solicitar_compras');
const podeAprovar = (tipo = TIPO) => temPermissao(tipo === 'servico' ? 'aprovar_servicos' : 'aprovar_compras');
const podeCadastros = () => temPermissao('cadastros_solicitacoes');

const STATUS_COMPRA = {
  aguardando: { texto: 'Aguardando aprovação', classe: 'st-aguardando' },
  aprovado:   { texto: `Aprovada · gerar ${T.ordem}`, classe: 'st-aprovado' },
  comprado:   { texto: TIPO === 'servico' ? 'Em execução' : 'Em compra', classe: 'st-comprado' },
  parcial:    { texto: TIPO === 'servico' ? 'Concluída parcial' : 'Recebida parcial', classe: 'st-parcial' },
  entregue:   { texto: TIPO === 'servico' ? 'Concluída' : 'Recebida', classe: 'st-entregue' },
  reprovado:  { texto: 'Reprovada', classe: 'st-reprovado' },
  cancelado:  { texto: 'Cancelada', classe: 'st-cancelado' }
};
const ACOES_HISTORICO = {
  enviado: 'Enviado', aprovado: 'Aprovado', reprovado: 'Reprovado',
  comprado: 'Compra solicitada', entregue: 'Entregue', cancelado: 'Cancelado',
  ordem_gerada: `${T.Ordem} gerado(a)`,
  gerado: 'Gerado', confirmado: 'Preços confirmados', recebido: T.Recebido, recebido_parcial: `${T.Recebido} parcial`,
  valores_nf: 'Valores da nota lançados', saldo_encerrado: 'Saldo encerrado'
};
const STATUS_ORDEM = TIPO === 'servico' ? {
  gerado:     { texto: 'Gerada · enviar ao prestador', classe: 'st-aguardando' },
  enviado:    { texto: 'Enviada ao prestador', classe: 'st-aprovado' },
  confirmado: { texto: 'Confirmada pelo prestador', classe: 'st-comprado' },
  parcial:    { texto: 'Concluída parcial', classe: 'st-parcial' },
  recebido:   { texto: 'Concluída', classe: 'st-entregue' },
  cancelado:  { texto: 'Cancelada', classe: 'st-cancelado' }
} : {
  gerado:     { texto: 'Gerado · enviar ao fornecedor', classe: 'st-aguardando' },
  enviado:    { texto: 'Enviado ao fornecedor', classe: 'st-aprovado' },
  confirmado: { texto: 'Confirmado pelo fornecedor', classe: 'st-comprado' },
  parcial:    { texto: 'Recebido parcial', classe: 'st-parcial' },
  recebido:   { texto: 'Recebido', classe: 'st-entregue' },
  cancelado:  { texto: 'Cancelado', classe: 'st-cancelado' }
};

/** Pedido de compra "PC 518-0003" · ordem de serviço "OS 518-0003" */
function numeroOrdem(o) {
  return `${o.tipo === 'servico' ? 'OS' : 'PC'} ${o.loja_codigo}-${String(o.numero).padStart(4, '0')}`;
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

/** Solicitação de compra "520-0012" · de serviço "S 520-0012" */
function numeroPedido(p) {
  return `${p.tipo === 'servico' ? 'S ' : ''}${p.loja_codigo}-${String(p.numero).padStart(4, '0')}`;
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

/**
 * Menu do topo em dois níveis: Cadastros · Compras · Serviços, e as telas do grupo aberto.
 * ativo: 'fornecedores' | 'catalogo' (produtos ou serviços, pelo TIPO) | 'solicitar' | 'aprovacao' | 'pedidos' | 'recebimento'
 */
function montarSubmenuCompras(ativo) {
  const el = $('submenuCompras');
  if (!el) return;
  const cad = podeCadastros(), pode = podeCompras();
  const sol = t => podeSolicitar(t), apr = t => podeAprovar(t), usa = t => sol(t) || apr(t);
  const cadastro = ['fornecedores', 'catalogo'].includes(ativo);
  const grupoAtivo = cadastro ? 'cadastros' : TIPO;
  const itensServ = [
    { id: 'solicitar', href: '/servicos-solicitar.html', texto: '📝 Solicitação', pode: sol('servico') },
    { id: 'aprovacao', href: '/servicos-aprovacao.html', texto: '✅ Aprovação', pode: apr('servico') },
    { id: 'pedidos', href: '/servicos-ordens.html', texto: '📄 Ordens de serviço', pode: apr('servico') },
    { id: 'recebimento', href: '/servicos-conclusao.html', texto: '✔️ Conclusão', pode: usa('servico') }
  ];
  const grupos = [
    { id: 'cadastros', texto: '🗂️ Cadastros', itens: [
      { id: 'fornecedores', href: '/compras-fornecedores.html', texto: '🏭 Fornecedores e prestadores', pode: cad },
      { id: 'catalogo-produto', href: '/compras-catalogo.html', texto: '📦 Produtos', pode },
      { id: 'catalogo-servico', href: '/servicos-catalogo.html', texto: '🧰 Serviços', pode }
    ] },
    { id: 'compra', texto: '🛒 Compras', itens: [
      { id: 'solicitar', href: '/compras-solicitar.html', texto: '📝 Solicitação', pode: sol('compra') },
      { id: 'aprovacao', href: '/compras-aprovacao.html', texto: '✅ Aprovação', pode: apr('compra') },
      { id: 'pedidos', href: '/compras-pedidos.html', texto: '📄 Pedidos de compra', pode: apr('compra') },
      { id: 'recebimento', href: '/compras-recebimento.html', texto: '📥 Recebimento', pode: usa('compra') }
    ] },
    { id: 'servico', texto: '🛠️ Serviços', itens: itensServ }
  ].map(g => ({ ...g, itens: g.itens.filter(i => i.pode) })).filter(g => g.itens.length);
  const idAtivo = ativo === 'catalogo' ? 'catalogo-' + TIPO_ITEM : ativo;
  const g = grupos.find(x => x.id === grupoAtivo) || grupos[0];
  el.classList.add('submenu-dois-niveis');
  el.innerHTML = `
    <div class="submenu-grupos"><a href="/compras.html" class="submenu-raiz">📋 Solicitações</a><span class="submenu-sep">›</span>
      ${grupos.map(x => `<a href="${x.itens[0].href}" class="submenu-grupo ${x.id === (g && g.id) ? 'ativo' : ''}">${x.texto}</a>`).join('')}</div>
    ${g ? `<div class="submenu-itens">${g.itens.map(i => `<a href="${i.href}" class="submenu-item ${i.id === idAtivo ? 'ativo' : ''}">${i.texto}</a>`).join('')}</div>` : ''}`;
}

/** Garante login e permissão; monta topo e abas. */
async function iniciarPaginaCompras(ativo, permitido) {
  await exigirLogin();
  montarBarraUsuario($('barraUsuario'));
  if (!permitido()) {
    const falta = ativo === 'fornecedores' ? 'cadastros_solicitacoes'
      : ['aprovacao', 'pedidos'].includes(ativo) ? (TIPO === 'servico' ? 'aprovar_servicos' : 'aprovar_compras')
      : TIPO === 'servico' ? 'solicitar_servicos' : 'solicitar_compras';
    location.replace(podeCompras() ? '/compras.html' : '/inicio.html?semAcesso=' + falta);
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
  return `<div class="cp-rotulo" style="margin-top:12px">${T.Ordens}</div>
    <div class="cp-ordens-lista">${ordens.map(o => `
      <a class="cp-ordem-link" href="${o.tipo === 'servico' ? '/servicos-ordens.html' : '/compras-pedidos.html'}?id=${o.id}">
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
          <thead><tr><th>${T.Item}</th><th class="num">Pedido</th>${decidido && p.status !== 'reprovado' ? '<th class="num">Aprovado</th>' : ''}<th>Unidade</th></tr></thead>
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

