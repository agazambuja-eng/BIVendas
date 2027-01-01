/**
 * Pedidos de compra (um por loja + fornecedor) e recebimento.
 * Gestor (aprovar_compras): PDF para o fornecedor, enviado, preços confirmados, receber,
 *   encerrar saldo, cancelar e lançar os valores da nota (histórico de preços).
 * Loja (solicitar_compras): recebe contra o pedido de compra (quantidade por item e nº da nota).
 *   A loja não vê valores (as tabelas de preço só abrem para quem aprova compras).
 */

let ordens = [];
let lojasOC = [];
let fornecedoresOC = [];
let recebPorOrdem = {};        // ordem_id -> [{id, nf_numero, ...}]
let valoresLancados = new Set(); // recebimento_id com valores lançados
let ordemAberta = null;
let detOC = null;              // detalhe da ordem aberta
let modoOC = '';               // '', 'receber', 'precos', 'nf:<recebimento_id>'
const gestorOC = () => temPermissao('aprovar_compras');

async function carregarOrdens() {
  const [o, r] = await Promise.all([
    supabaseBI.from('ordens_compra').select('*').order('criado_em', { ascending: false }).limit(1000),
    supabaseBI.from('recebimentos_compra').select('id, ordem_id, nf_numero').order('id').limit(5000)
  ]);
  if (o.error) return mensagem('msgOC', 'Erro ao carregar pedidos de compra: ' + erroBanco(o.error) + (/ordens_compra/.test(o.error.message || '') ? ' (rode database/18_compras_fornecedores_pedidos.sql)' : ''), 'erro');
  ordens = o.data || [];
  recebPorOrdem = {};
  (r.data || []).forEach(x => (recebPorOrdem[x.ordem_id] = recebPorOrdem[x.ordem_id] || []).push(x));
  valoresLancados = new Set();
  if (gestorOC() && (r.data || []).length) {
    const v = await supabaseBI.from('compras_nf_valores').select('recebimento_id').limit(5000);
    (v.data || []).forEach(x => valoresLancados.add(x.recebimento_id));
  }
  const fornIds = [...new Map(ordens.map(x => [x.fornecedor_id, x.fornecedor_nome])).entries()].sort((a, b) => String(a[1]).localeCompare(String(b[1])));
  const atual = $('ocForn').value;
  $('ocForn').innerHTML = '<option value="">Todos os fornecedores</option>' + fornIds.map(([id, nome]) => `<option value="${id}">${escHTML(nome)}</option>`).join('');
  $('ocForn').value = fornIds.some(([id]) => String(id) === atual) ? atual : '';
  renderizarContadoresOC();
  renderizarOrdens();
  if (ordemAberta && ordens.some(x => x.id === ordemAberta)) abrirOrdem(ordemAberta, true);
}

const semValores = o => gestorOC() && (recebPorOrdem[o.id] || []).some(r => !valoresLancados.has(r.id));
const filtroStatus = {
  abertos: o => ['gerado', 'enviado', 'confirmado', 'parcial'].includes(o.status),
  aguardando: o => ['enviado', 'confirmado'].includes(o.status),
  semvalores: semValores
};

function renderizarContadoresOC() {
  const conta = f => ordens.filter(f).length;
  const cards = gestorOC()
    ? [['gerado', 'A enviar ao fornecedor', conta(o => o.status === 'gerado'), 'st-aguardando'],
       ['aguardando', 'Aguardando entrega', conta(filtroStatus.aguardando), 'st-aprovado'],
       ['parcial', 'Recebidos parcial', conta(o => o.status === 'parcial'), 'st-parcial'],
       ['semvalores', 'Notas sem valores', conta(semValores), 'st-reprovado']]
    : [['abertos', 'A receber', conta(o => ['gerado', 'enviado', 'confirmado'].includes(o.status)), 'st-aprovado'],
       ['parcial', 'Recebidos parcial', conta(o => o.status === 'parcial'), 'st-parcial'],
       ['recebido', 'Recebidos', conta(o => o.status === 'recebido'), 'st-entregue']];
  $('contadoresOC').innerHTML = cards.map(([f, t, n, c]) => `
    <button type="button" class="cp-contador ${$('ocStatus').value === f ? 'ativo' : ''}" onclick="$('ocStatus').value='${f}'; renderizarOrdens(); renderizarContadoresOC();">
      <span>${t}</span><b class="${c}">${n}</b></button>`).join('');
}

function renderizarOrdens() {
  const st = $('ocStatus').value, loja = $('ocLoja').value, forn = $('ocForn').value;
  const busca = $('ocBusca').value.trim().toUpperCase();
  const lista = ordens.filter(o => (!st || (filtroStatus[st] ? filtroStatus[st](o) : o.status === st)) &&
    (!loja || String(o.loja_codigo) === loja) && (!forn || String(o.fornecedor_id) === forn) &&
    (!busca || numeroOrdem(o).includes(busca) || String(o.numero) === busca || o.fornecedor_nome.toUpperCase().includes(busca) ||
      (recebPorOrdem[o.id] || []).some(r => String(r.nf_numero || '').toUpperCase().includes(busca))));
  $('listaOrdens').innerHTML = lista.length ? lista.map(o => `
    <button type="button" class="cp-item-aprov ${o.id === ordemAberta ? 'ativo' : ''}" onclick="abrirOrdem(${o.id})">
      <span class="cp-item-txt"><b class="cp-num-pedido">${numeroOrdem(o)}</b> · ${escHTML(o.fornecedor_nome)}
        <small>${escHTML(nomeLojaCompras(lojasOC, o.loja_codigo))} · ${dataHora(o.criado_em, false)}${semValores(o) ? ' · <span class="st-reprovado">nota sem valores</span>' : ''}</small></span>
      ${etiquetaOrdem(o.status)}
    </button>`).join('') : '<p class="acesso-ajuda">Nenhum pedido de compra nesta situação.</p>';
}

async function detalheOrdem(o) {
  const [itens, hist, receb, sol, forn] = await Promise.all([
    supabaseBI.from('ordens_compra_itens').select('*').eq('ordem_id', o.id).order('id'),
    supabaseBI.from('ordens_compra_historico').select('*').eq('ordem_id', o.id).order('id'),
    supabaseBI.from('recebimentos_compra').select('*').eq('ordem_id', o.id).order('id'),
    supabaseBI.from('pedidos_compra').select('id, loja_codigo, numero, solicitante_nome').eq('id', o.pedido_id).maybeSingle(),
    o.fornecedor_id ? supabaseBI.from('fornecedores').select('*').eq('id', o.fornecedor_id).maybeSingle() : Promise.resolve({ data: null })
  ]);
  if (itens.error) throw new Error(erroBanco(itens.error));
  const d = { itens: itens.data || [], historico: hist.data || [], recebimentos: receb.data || [], solicitacao: sol.data, fornecedor: forn.data,
    recItens: [], precoOrdem: {}, valores: {}, precoNF: {}, ultimo: {} };
  const recIds = d.recebimentos.map(r => r.id);
  if (recIds.length) {
    const ri = await supabaseBI.from('recebimentos_compra_itens').select('*').in('recebimento_id', recIds).order('id');
    d.recItens = ri.data || [];
  }
  if (gestorOC()) {
    const itIds = d.itens.map(i => i.id);
    const [po, va, pn, ul] = await Promise.all([
      itIds.length ? supabaseBI.from('compras_precos_ordem').select('*').in('ordem_item_id', itIds) : Promise.resolve({ data: [] }),
      recIds.length ? supabaseBI.from('compras_nf_valores').select('*').in('recebimento_id', recIds) : Promise.resolve({ data: [] }),
      d.recItens.length ? supabaseBI.from('compras_precos_nf').select('*').in('receb_item_id', d.recItens.map(r => r.id)) : Promise.resolve({ data: [] }),
      supabaseBI.from('compras_historico_precos').select('produto_id, fornecedor_id, fornecedor_nome, preco, data').in('produto_id', d.itens.map(i => i.produto_id).filter(Boolean)).order('data', { ascending: false }).limit(500)
    ]);
    (po.data || []).forEach(x => { d.precoOrdem[x.ordem_item_id] = Number(x.preco); });
    (va.data || []).forEach(x => { d.valores[x.recebimento_id] = x; });
    (pn.data || []).forEach(x => { d.precoNF[x.receb_item_id] = Number(x.preco); });
    (ul.data || []).forEach(x => {
      const k = x.produto_id;
      d.ultimo[k] = d.ultimo[k] || { geral: null, deste: null };
      if (!d.ultimo[k].geral) d.ultimo[k].geral = x;
      if (!d.ultimo[k].deste && x.fornecedor_id === o.fornecedor_id) d.ultimo[k].deste = x;
    });
  }
  return d;
}

async function abrirOrdem(id, manterModo = false) {
  ordemAberta = id;
  if (!manterModo) modoOC = '';
  renderizarOrdens();
  const o = ordens.find(x => x.id === id);
  const painel = $('painelOC');
  painel.innerHTML = '<p class="acesso-ajuda">Carregando...</p>';
  try { detOC = await detalheOrdem(o); } catch (err) { painel.innerHTML = `<p class="acesso-msg erro">${escHTML(err.message)}</p>`; return; }
  desenharOrdem();
  if (window.matchMedia('(max-width: 860px)').matches) painel.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

const dataBR = d => d ? new Date(String(d).slice(0, 10) + 'T12:00:00').toLocaleDateString('pt-BR') : '';
const inputPreco = (attr, v) => `<input class="cp-qtd-inline cp-preco" ${attr} value="${v === undefined || v === null ? '' : Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}" inputmode="decimal" placeholder="0,00">`;

function desenharOrdem() {
  const o = ordens.find(x => x.id === ordemAberta);
  const d = detOC;
  const g = gestorOC();
  const aberto = ['gerado', 'enviado', 'confirmado', 'parcial'].includes(o.status);
  const sol = d.solicitacao;
  const cab = `<div class="cp-linha-titulo">
      <div><h2 class="cp-h2">${numeroOrdem(o)}</h2>
        <p class="acesso-ajuda" style="margin:2px 0 0"><b>${escHTML(o.fornecedor_nome)}</b> · ${escHTML(nomeLojaCompras(lojasOC, o.loja_codigo))}
          ${sol ? ` · solicitação <a href="${g ? '/compras-aprovacao.html' : '/compras-solicitar.html?aba=meus'}">${numeroPedido(sol)}</a> (${escHTML(sol.solicitante_nome)})` : ''} · ${dataHora(o.criado_em)}</p></div>
      ${etiquetaOrdem(o.status)}
    </div>`;

  // itens
  const precoCol = g && modoOC === 'precos';
  const mostraPreco = g && (Object.keys(d.precoOrdem).length || precoCol);
  const receber = modoOC === 'receber';
  const linhas = d.itens.map(i => {
    const saldo = Math.max(0, Number(i.qtd) - Number(i.qtd_recebida));
    const ult = d.ultimo[i.produto_id];
    const refPreco = ult && (ult.deste || ult.geral);
    return `<tr>
      <td><b>${escHTML(i.produto_codigo)}</b> · ${escHTML(i.produto_nome)}${i.observacao ? `<br><small>${escHTML(i.observacao)}</small>` : ''}
        ${g && refPreco ? `<br><small class="cp-sug-forn">última nota: ${moeda(refPreco.preco)} · ${escHTML(refPreco.fornecedor_nome)} · ${dataBR(refPreco.data)}</small>` : ''}</td>
      <td class="num">${qtd(i.qtd)}</td>
      <td class="num">${qtd(i.qtd_recebida)}${i.encerrado ? '<br><small>saldo encerrado</small>' : ''}</td>
      <td>${escHTML(i.unidade)}</td>
      ${receber ? `<td class="num"><input class="cp-qtd-inline" data-receber="${i.id}" value="${saldo && !i.encerrado ? qtd(saldo) : ''}" inputmode="decimal" placeholder="0" aria-label="Recebido agora de ${escHTML(i.produto_nome)}"></td>` : ''}
      ${mostraPreco ? `<td class="num">${precoCol ? inputPreco(`data-preco="${i.id}"`, d.precoOrdem[i.id]) : moeda(d.precoOrdem[i.id])}</td>` : ''}
    </tr>`;
  }).join('');
  const totalConf = mostraPreco && !precoCol ? d.itens.reduce((s, i) => s + (d.precoOrdem[i.id] || 0) * Number(i.qtd), 0) : 0;
  const tabela = `<table class="cp-tabela">
      <thead><tr><th>Produto</th><th class="num">Pedido</th><th class="num">Recebido</th><th>Unidade</th>${receber ? '<th class="num">Recebido agora</th>' : ''}${mostraPreco ? '<th class="num">Preço confirmado</th>' : ''}</tr></thead>
      <tbody>${linhas}</tbody>
      ${totalConf ? `<tfoot><tr><td colspan="${4 + (receber ? 1 : 0)}" class="num"><b>Total confirmado</b></td><td class="num"><b>${moeda(totalConf)}</b></td></tr></tfoot>` : ''}
    </table>`;

  // formulários
  let form = '';
  if (receber) {
    form = `<div class="cp-form-receber">
      <div class="cp-cabecalho">
        <label>Nº da nota fiscal * <input type="text" id="recNF" maxlength="30" inputmode="numeric" placeholder="ex.: 12345"></label>
        <label>Data da nota <input type="date" id="recData" value="${new Date().toISOString().slice(0, 10)}"></label>
        <label class="cp-col2">Observação <input type="text" id="recObs" maxlength="200" placeholder="ex.: 2 vieram quebrados, faltou 1 caixa"></label>
      </div>
      <p class="acesso-ajuda" style="margin:6px 0 0">A quantidade já vem com o saldo de cada item: corrija só o que veio diferente. Faltando algo, o pedido fica <b>recebido parcial</b> e o restante pode ser recebido depois.</p>
      <div class="acesso-botoes"><button type="button" class="acesso-btn-sec" onclick="modoOC=''; desenharOrdem()">Cancelar</button>
        <button type="button" class="acesso-btn" onclick="confirmarRecebimento()">Confirmar recebimento</button></div></div>`;
  } else if (precoCol) {
    form = `<label style="display:block;margin-top:8px">Observação (opcional) <input type="text" id="precoObs" maxlength="200" placeholder="ex.: preços por WhatsApp, prazo 5 dias"></label>
      <div class="acesso-botoes"><button type="button" class="acesso-btn-sec" onclick="modoOC=''; desenharOrdem()">Cancelar</button>
        <button type="button" class="acesso-btn" onclick="salvarPrecosConfirmados()">Salvar preços confirmados</button></div>`;
  }

  // ações
  const b = (txt, fn, cls = 'acesso-btn-sec') => `<button type="button" class="${cls}" onclick="${fn}">${txt}</button>`;
  const acoes = [];
  if (!modoOC) {
    if (g) acoes.push(b('📄 PDF para o fornecedor', 'gerarPDF()'));
    if (g && o.status === 'gerado') acoes.push(b('📤 Marcar enviado', "marcarOrdem('enviado')", 'acesso-btn'));
    if (g && ['gerado', 'enviado', 'confirmado'].includes(o.status)) acoes.push(b(o.status === 'confirmado' ? '💲 Alterar preços confirmados' : '💲 Registrar preços confirmados', "modoOC='precos'; desenharOrdem()"));
    if (aberto) acoes.push(b(o.status === 'parcial' ? '📥 Receber restante' : '📥 Receber', "modoOC='receber'; desenharOrdem()", o.status === 'gerado' && g ? 'acesso-btn-sec' : 'acesso-btn'));
    if (g && o.status === 'parcial') acoes.push(b('Encerrar saldo', 'encerrarSaldo()'));
    if (g && ['gerado', 'enviado', 'confirmado'].includes(o.status)) acoes.push(b('Cancelar pedido de compra', 'cancelarOrdem()', 'acesso-btn-sec cp-btn-reprovar'));
  }

  painel().innerHTML = cab + `
    ${!g && o.status === 'gerado' ? '<p class="cp-obs">Este pedido de compra ainda não foi enviado ao fornecedor pelo comprador. Se a mercadoria já chegou, pode receber normalmente.</p>' : ''}
    ${tabela}${form}
    <div id="msgOrdem" class="acesso-msg"></div>
    ${acoes.length ? `<div class="acesso-botoes cp-acoes-oc">${acoes.join('')}</div>` : ''}
    ${htmlRecebimentos(o)}
    <details class="cp-hist-dobra"><summary>Histórico</summary><ol>${d.historico.map(h => `<li><span>${dataHora(h.quando)}</span> <b>${escHTML(ACOES_HISTORICO[h.acao] || h.acao)}</b> por ${escHTML(h.usuario_nome || '')}${h.detalhe ? ` · “${escHTML(h.detalhe)}”` : ''}</li>`).join('')}</ol></details>`;
}
const painel = () => $('painelOC');

function htmlRecebimentos(o) {
  const d = detOC, g = gestorOC();
  if (!d.recebimentos.length) return '';
  const nomeItem = id => { const i = d.itens.find(x => x.id === id); return i ? `${escHTML(i.produto_codigo)} · ${escHTML(i.produto_nome)}` : '?'; };
  return `<div class="cp-rotulo" style="margin-top:14px">Recebimentos</div>` + d.recebimentos.map(r => {
    const its = d.recItens.filter(x => x.recebimento_id === r.id);
    const val = d.valores[r.id];
    const editando = modoOC === 'nf:' + r.id;
    const linhas = its.map(x => {
      const oi = d.itens.find(i => i.id === x.ordem_item_id);
      const sugerido = d.precoNF[x.id] ?? (oi ? d.precoOrdem[oi.id] : undefined);
      return `<tr><td>${nomeItem(x.ordem_item_id)}</td><td class="num">${qtd(x.qtd)}</td>
        ${g ? `<td class="num">${editando ? inputPreco(`data-precnf="${x.id}" data-qtd="${x.qtd}" oninput="somarNF()"`, sugerido) : moeda(d.precoNF[x.id])}</td>
              <td class="num">${editando ? `<span data-sub="${x.id}"></span>` : (d.precoNF[x.id] !== undefined ? moeda(d.precoNF[x.id] * Number(x.qtd)) : '—')}</td>` : ''}</tr>`;
    }).join('');
    const rodapeG = g ? (editando
      ? `<tfoot><tr><td colspan="3" class="num">Frete</td><td class="num">${inputPreco('id="nfFrete" oninput="somarNF()"', val ? val.frete : '')}</td></tr>
           <tr><td colspan="3" class="num">Desconto</td><td class="num">${inputPreco('id="nfDesc" oninput="somarNF()"', val ? val.desconto : '')}</td></tr>
           <tr><td colspan="3" class="num"><b>Total da nota</b></td><td class="num"><b id="nfTotal"></b></td></tr></tfoot>`
      : val ? `<tfoot><tr><td colspan="3" class="num">Frete ${moeda(val.frete)} · desconto ${moeda(val.desconto)} · <b>total da nota</b></td><td class="num"><b>${moeda(val.total)}</b></td></tr></tfoot>` : '') : '';
    return `<div class="cp-receb">
      <div class="cp-receb-topo"><b>NF ${escHTML(r.nf_numero || 's/ nº')}</b>${r.nf_data ? ` de ${dataBR(r.nf_data)}` : ''}
        <span class="cp-suave">recebido por ${escHTML(r.recebido_por || '')} em ${dataHora(r.recebido_em)}</span>
        ${g ? (val ? `<span class="st st-entregue">valores lançados</span>` : `<span class="st st-reprovado">sem valores</span>`) : ''}</div>
      ${r.observacao ? `<p class="cp-obs" style="margin:6px 0">${escHTML(r.observacao)}</p>` : ''}
      <table class="cp-tabela"><thead><tr><th>Produto</th><th class="num">Qtd</th>${g ? '<th class="num">Preço unit.</th><th class="num">Subtotal</th>' : ''}</tr></thead>
        <tbody>${linhas}</tbody>${rodapeG}</table>
      ${g ? (editando
        ? `<div id="msgNF" class="acesso-msg"></div><div class="acesso-botoes"><button type="button" class="acesso-btn-sec" onclick="modoOC=''; desenharOrdem()">Cancelar</button><button type="button" class="acesso-btn" onclick="lancarNF(${r.id})">Salvar valores da nota</button></div>`
        : !modoOC ? `<div class="acesso-botoes"><button type="button" class="${val ? 'acesso-btn-sec' : 'acesso-btn'}" onclick="modoOC='nf:${r.id}'; desenharOrdem(); somarNF()">${val ? 'Alterar valores da nota' : '💲 Lançar valores da nota'}</button></div>` : '') : ''}
    </div>`;
  }).join('');
}

function somarNF() {
  let soma = 0;
  document.querySelectorAll('#painelOC input[data-precnf]').forEach(inp => {
    const p = numeroBR(inp.value) || 0, sub = p * Number(inp.dataset.qtd);
    soma += sub;
    const el = document.querySelector(`[data-sub="${inp.dataset.precnf}"]`);
    if (el) el.textContent = moeda(sub);
  });
  const total = soma + (numeroBR($('nfFrete') && $('nfFrete').value) || 0) - (numeroBR($('nfDesc') && $('nfDesc').value) || 0);
  if ($('nfTotal')) $('nfTotal').textContent = moeda(total);
}

// ---------------------------------------------------------- ações
async function chamar(fn, params, ok) {
  const { data, error } = await supabaseBI.rpc(fn, params);
  if (error) { mensagem($('msgNF') && modoOC.startsWith('nf:') ? 'msgNF' : 'msgOrdem', erroBanco(error), 'erro'); return null; }
  modoOC = '';
  mensagem('msgOC', ok, 'ok');
  await carregarOrdens();
  return data || true;
}

function marcarOrdem(status) {
  const o = ordens.find(x => x.id === ordemAberta);
  return chamar('compras_ordem_marcar', { p_ordem: o.id, p_status: status, p_detalhe: '' }, `${numeroOrdem(o)} marcado como enviado ao fornecedor.`);
}

function cancelarOrdem() {
  const o = ordens.find(x => x.id === ordemAberta);
  const motivo = prompt(`Cancelar o ${numeroOrdem(o)}? Os itens voltam para a aprovação escolher outro fornecedor.\n\nMotivo:`);
  if (motivo === null) return;
  return chamar('compras_ordem_marcar', { p_ordem: o.id, p_status: 'cancelado', p_detalhe: motivo }, `${numeroOrdem(o)} cancelado. Os itens voltaram para a solicitação.`);
}

function encerrarSaldo() {
  const o = ordens.find(x => x.id === ordemAberta);
  const motivo = prompt(`Encerrar o saldo do ${numeroOrdem(o)}? O que falta não será mais entregue e o pedido fica recebido.\n\nMotivo (obrigatório):`);
  if (!motivo || !motivo.trim()) return;
  return chamar('compras_ordem_encerrar', { p_ordem: o.id, p_motivo: motivo }, `Saldo do ${numeroOrdem(o)} encerrado.`);
}

function salvarPrecosConfirmados() {
  const o = ordens.find(x => x.id === ordemAberta);
  const itens = [];
  let ruim = false;
  document.querySelectorAll('#painelOC input[data-preco]').forEach(inp => {
    const v = numeroBR(inp.value);
    if (Number.isNaN(v) || (v !== null && v < 0)) ruim = true;
    itens.push({ id: Number(inp.dataset.preco), preco: v });
  });
  if (ruim) return mensagem('msgOrdem', 'Confira os preços (use vírgula para os centavos).', 'erro');
  return chamar('compras_ordem_confirmar', { p_ordem: o.id, p_itens: itens, p_detalhe: $('precoObs').value.trim() }, `Preços confirmados do ${numeroOrdem(o)} salvos.`);
}

async function confirmarRecebimento() {
  const o = ordens.find(x => x.id === ordemAberta);
  const nf = $('recNF').value.trim();
  if (!nf) return mensagem('msgOrdem', 'Informe o número da nota fiscal.', 'erro');
  const itens = [];
  let ruim = false, mais = [];
  document.querySelectorAll('#painelOC input[data-receber]').forEach(inp => {
    const v = numeroBR(inp.value);
    if (Number.isNaN(v) || (v !== null && v < 0)) ruim = true;
    if (v) {
      const i = detOC.itens.find(x => x.id === Number(inp.dataset.receber));
      if (i && Number(i.qtd_recebida) + v > Number(i.qtd)) mais.push(i.produto_nome);
      itens.push({ id: Number(inp.dataset.receber), qtd: v });
    }
  });
  if (ruim) return mensagem('msgOrdem', 'Confira as quantidades.', 'erro');
  if (!itens.length) return mensagem('msgOrdem', 'Informe a quantidade recebida de pelo menos um item.', 'erro');
  if (!confirm(`Confirmar o recebimento da NF ${nf} no ${numeroOrdem(o)}?` + (mais.length ? `\n\nAtenção: veio MAIS do que o pedido em: ${mais.join(', ')}.` : ''))) return;
  const r = await chamar('compras_receber', { p_ordem: o.id, p_nf: nf, p_nf_data: $('recData').value || null, p_obs: $('recObs').value.trim(), p_itens: itens }, `Recebimento da NF ${nf} registrado no ${numeroOrdem(o)}.`);
  if (r && typeof registrarLog === 'function') registrarLog('compra_recebida', { ordem: numeroOrdem(o), nf });
}

function lancarNF(recId) {
  const itens = [];
  let ruim = false;
  document.querySelectorAll('#painelOC input[data-precnf]').forEach(inp => {
    const v = numeroBR(inp.value);
    if (v === null || Number.isNaN(v) || v < 0) ruim = true;
    itens.push({ id: Number(inp.dataset.precnf), preco: v });
  });
  if (ruim) return mensagem('msgNF', 'Informe o preço unitário de todos os itens da nota.', 'erro');
  const frete = numeroBR($('nfFrete').value) || 0, desc = numeroBR($('nfDesc').value) || 0;
  if (Number.isNaN(frete) || Number.isNaN(desc)) return mensagem('msgNF', 'Confira frete e desconto.', 'erro');
  return chamar('compras_lancar_nf', { p_recebimento: recId, p_frete: frete, p_desconto: desc, p_itens: itens }, 'Valores da nota lançados. Eles entram no histórico de preços.');
}

// ---------------------------------------------------------- PDF
async function gerarPDF() {
  const o = ordens.find(x => x.id === ordemAberta);
  const d = detOC;
  let jsPDF;
  try { jsPDF = await carregarJsPDF(); } catch (e) { return mensagem('msgOrdem', e.message, 'erro'); }
  const { data: emp } = await supabaseBI.from('compras_empresa').select('*').eq('id', 1).maybeSingle();
  const e = emp || {};
  const f = d.fornecedor || { nome: o.fornecedor_nome };
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const W = doc.internal.pageSize.getWidth(), M = 14;
  let y = 16;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(14);
  doc.text(e.razao_social || nomeLojaCompras(lojasOC, o.loja_codigo), M, y);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
  const contatoEmp = [e.cnpj ? 'CNPJ ' + cnpjFormatado(e.cnpj) : '', e.telefone, e.email].filter(Boolean).join(' · ');
  if (contatoEmp) { y += 5; doc.text(contatoEmp, M, y); }
  doc.setFont('helvetica', 'bold'); doc.setFontSize(13);
  doc.text('PEDIDO DE COMPRA', W - M, 16, { align: 'right' });
  doc.setFontSize(11); doc.text(numeroOrdem(o), W - M, 22, { align: 'right' });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
  doc.text('Emissão: ' + new Date().toLocaleDateString('pt-BR'), W - M, 27, { align: 'right' });
  y = Math.max(y, 27) + 4;
  doc.setDrawColor(31, 78, 121); doc.setLineWidth(0.6); doc.line(M, y, W - M, y);
  y += 7;
  const bloco = (titulo, linhas, x, largura) => {
    let yy = y;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.text(titulo, x, yy);
    doc.setFont('helvetica', 'normal');
    linhas.filter(Boolean).forEach(l => { doc.splitTextToSize(l, largura).forEach(t => { yy += 4.5; doc.text(t, x, yy); }); });
    return yy;
  };
  const meio = W / 2;
  const y1 = bloco('FORNECEDOR', [f.nome, f.cnpj ? 'CNPJ ' + cnpjFormatado(f.cnpj) : '', [f.telefone, f.email].filter(Boolean).join(' · '), f.contato ? 'Contato: ' + f.contato : ''], M, meio - M - 4);
  const endereco = (e.enderecos || {})[String(o.loja_codigo)];
  const y2 = bloco('ENTREGAR EM', [nomeLojaCompras(lojasOC, o.loja_codigo), endereco || '', d.solicitacao ? 'Solicitação ' + numeroPedido(d.solicitacao) : ''], meio + 2, W - M - meio - 2);
  y = Math.max(y1, y2) + 6;
  const temPreco = gestorOC() && Object.keys(d.precoOrdem).length;
  const corpo = d.itens.map((i, n) => {
    const p = temPreco ? d.precoOrdem[i.id] : undefined;
    return [n + 1, i.produto_codigo, i.produto_nome + (i.observacao ? '\n' + i.observacao : ''), i.unidade, qtd(i.qtd),
      p !== undefined ? moeda(p) : '', p !== undefined ? moeda(p * Number(i.qtd)) : ''];
  });
  doc.autoTable({
    startY: y, margin: { left: M, right: M },
    head: [['#', 'Código', 'Produto', 'Unidade', 'Qtd', 'Preço unit.', 'Total']],
    body: corpo,
    styles: { font: 'helvetica', fontSize: 9, cellPadding: 2, valign: 'middle' },
    headStyles: { fillColor: [31, 78, 121], textColor: 255 },
    columnStyles: { 0: { cellWidth: 8, halign: 'center' }, 1: { cellWidth: 18 }, 3: { cellWidth: 22 }, 4: { cellWidth: 16, halign: 'right' }, 5: { cellWidth: 26, halign: 'right' }, 6: { cellWidth: 26, halign: 'right' } },
    foot: temPreco ? [['', '', '', '', '', 'Total', moeda(d.itens.reduce((s, i) => s + (d.precoOrdem[i.id] || 0) * Number(i.qtd), 0))]] : undefined,
    footStyles: { fillColor: [240, 243, 247], textColor: 20, fontStyle: 'bold' }
  });
  y = doc.lastAutoTable.finalY + 8;
  doc.setFontSize(9);
  const obs = e.observacao_pdf || 'Favor informar preço unitário, prazo de entrega e condição de pagamento.';
  doc.splitTextToSize(obs, W - 2 * M).forEach(t => { doc.text(t, M, y); y += 4.5; });
  if (!temPreco) { y += 2; doc.setTextColor(110); doc.text('Preencha os preços e devolva este pedido, ou responda com a cotação.', M, y); doc.setTextColor(0); }
  const nomeArq = `${numeroOrdem(o).replace(/\s/g, '-')}-${o.fornecedor_nome.replace(/[^\w]+/g, '_').slice(0, 30)}.pdf`;
  doc.save(nomeArq);
  if (gestorOC() && o.status === 'gerado') mensagem('msgOrdem', 'PDF gerado. Depois de enviar ao fornecedor, clique em "📤 Marcar enviado".', 'ok');
}

(async () => {
  await iniciarPaginaCompras('pedidos', () => podeCompras());
  if (!gestorOC()) {
    $('subtituloPedidos').textContent = 'recebimento';
    document.title = 'Recebimento · Controle de Solicitações de Compras';
    $('ocStatus').querySelector('option[value="semvalores"]').remove();
  }
  try { lojasOC = await lojasCompras(); } catch (err) { mensagem('msgOC', err.message, 'erro'); }
  $('ocLoja').innerHTML = '<option value="">Todas as lojas</option>' + lojasOC.map(l => `<option value="${l.codigo}">${escHTML(nomeLojaCompras(lojasOC, l.codigo))}</option>`).join('');
  if (lojasOC.length === 1) $('ocLoja').value = String(lojasOC[0].codigo);
  await carregarOrdens();
  const id = Number(new URLSearchParams(location.search).get('id'));
  if (id && ordens.some(x => x.id === id)) {
    const o = ordens.find(x => x.id === id);
    if (!(filtroStatus[$('ocStatus').value] || (() => true))(o)) $('ocStatus').value = '';
    renderizarOrdens(); renderizarContadoresOC();
    abrirOrdem(id);
  }
})();
