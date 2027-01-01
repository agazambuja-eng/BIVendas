/**
 * Recebimento (compras) ou conclusão (serviços) na loja: confere contra o pedido de compra / OS
 * (quantidade por item, nº e data da nota). Usa compras_receber (database/18).
 * Loja (solicitar_compras) vê as suas lojas; quem aprova compras vê todas. Sem valores.
 */

let lojasRc = [];
let ordensAbertas = [];
let recebidos = [];           // recebimentos dos últimos 30 dias, com a ordem
let itensPorOrdem = {};       // ordem_id -> itens
let abertaRc = null;          // ordem em recebimento
let recAberto = null;         // recebimento expandido (consulta)
let itensRecebidos = {};      // recebimento_id -> itens

const ABERTOS = ['gerado', 'enviado', 'confirmado', 'parcial'];

async function carregarRecebimento() {
  const desde = new Date(Date.now() - 30 * 86400000).toISOString();
  const [o, r] = await Promise.all([
    supabaseBI.from('ordens_compra').select('*').eq('tipo', TIPO).in('status', ABERTOS).order('criado_em', { ascending: true }).limit(500),
    supabaseBI.from('recebimentos_compra').select('*').gte('recebido_em', desde).order('recebido_em', { ascending: false }).limit(300)
  ]);
  if (o.error) return mensagem('msgRc', 'Erro ao carregar: ' + erroBanco(o.error) + (/ordens_compra/.test(o.error.message || '') ? ' (rode database/18_compras_fornecedores_pedidos.sql)' : ''), 'erro');
  ordensAbertas = o.data || [];
  recebidos = r.data || [];
  // ordens dos recebimentos (podem já estar recebidas, fora da lista de abertas)
  const faltam = [...new Set(recebidos.map(x => x.ordem_id))].filter(id => !ordensAbertas.some(x => x.id === id));
  let outras = [];
  if (faltam.length) { const q = await supabaseBI.from('ordens_compra').select('*').in('id', faltam); outras = q.data || []; }
  const todas = new Map([...ordensAbertas, ...outras].map(x => [x.id, x]));
  recebidos.forEach(x => { x.ordem = todas.get(x.ordem_id) || null; });
  recebidos = recebidos.filter(x => x.ordem && x.ordem.tipo === TIPO);
  // itens das abertas (para mostrar o que falta)
  itensPorOrdem = {};
  if (ordensAbertas.length) {
    const it = await supabaseBI.from('ordens_compra_itens').select('*').in('ordem_id', ordensAbertas.map(x => x.id)).order('id');
    (it.data || []).forEach(i => (itensPorOrdem[i.ordem_id] = itensPorOrdem[i.ordem_id] || []).push(i));
  }
  renderizarRecebimento();
}

const saldoItem = i => i.encerrado ? 0 : Math.max(0, Number(i.qtd) - Number(i.qtd_recebida));
const dataBRrc = d => d ? new Date(String(d).slice(0, 10) + 'T12:00:00').toLocaleDateString('pt-BR') : '';

function filtroRc(o, extra = '') {
  const loja = $('rcLoja').value, busca = $('rcBusca').value.trim().toUpperCase();
  return (!loja || String(o.loja_codigo) === loja) &&
    (!busca || numeroOrdem(o).includes(busca) || String(o.numero) === busca || o.fornecedor_nome.toUpperCase().includes(busca) || extra.toUpperCase().includes(busca));
}

function renderizarRecebimento() {
  const abertas = ordensAbertas.filter(o => filtroRc(o));
  $('qtdAReceber').textContent = `(${abertas.length})`;
  $('listaAReceber').innerHTML = abertas.length ? abertas.map(o => {
    const its = itensPorOrdem[o.id] || [];
    const falta = its.reduce((s, i) => s + saldoItem(i), 0);
    const total = its.reduce((s, i) => s + Number(i.qtd), 0);
    const aberta = abertaRc === o.id;
    return `<div class="cp-rc-card ${aberta ? 'aberto' : ''}" id="rc${o.id}">
      <button type="button" class="cp-rc-topo" onclick="abrirReceber(${o.id})" aria-expanded="${aberta}">
        <span class="la-seta ${aberta ? 'aberta' : ''}">▸</span>
        <span class="cp-rc-titulo"><b class="cp-num-pedido">${numeroOrdem(o)}</b> · <b>${escHTML(o.fornecedor_nome)}</b>
          <small>${escHTML(nomeLojaCompras(lojasRc, o.loja_codigo))} · ${its.length} item(ns) · ${o.status === 'parcial' ? `faltam ${qtd(falta)} de ${qtd(total)}` : `${qtd(total)} unid.`} · ${dataHora(o.criado_em, false)}</small></span>
        ${etiquetaOrdem(o.status)}
      </button>
      ${aberta ? formReceber(o, its) : ''}
    </div>`;
  }).join('') : `<p class="acesso-ajuda">${ordensAbertas.length ? 'Nenhum pedido de compra com esse filtro.' : 'Nenhum pedido de compra aguardando entrega.'}</p>`;

  const recs = recebidos.filter(r => r.ordem && filtroRc(r.ordem, r.nf_numero || ''));
  $('qtdRecebidos').textContent = `(${recs.length})`;
  $('listaRecebidos').innerHTML = recs.length ? recs.map(r => `
    <div class="cp-rc-card ${recAberto === r.id ? 'aberto' : ''}">
      <button type="button" class="cp-rc-topo" onclick="abrirRecebido(${r.id})">
        <span class="la-seta ${recAberto === r.id ? 'aberta' : ''}">▸</span>
        <span class="cp-rc-titulo"><b>${r.nf_numero ? 'NF ' + escHTML(r.nf_numero) : (TIPO === 'servico' ? 'Sem nota' : 'NF s/ nº')}</b> · ${numeroOrdem(r.ordem)} · ${escHTML(r.ordem.fornecedor_nome)}
          <small>${escHTML(nomeLojaCompras(lojasRc, r.ordem.loja_codigo))} · recebido por ${escHTML(r.recebido_por || '')} em ${dataHora(r.recebido_em)}</small></span>
        ${etiquetaOrdem(r.ordem.status)}
      </button>
      ${recAberto === r.id ? `<div class="cp-rc-corpo">${itensRecebidos[r.id]
        ? `<table class="cp-tabela"><thead><tr><th>Produto</th><th class="num">Recebido</th><th>Unidade</th></tr></thead><tbody>${itensRecebidos[r.id].map(x => `<tr><td><b>${escHTML(x.codigo)}</b> · ${escHTML(x.nome)}</td><td class="num">${qtd(x.qtd)}</td><td>${escHTML(x.unidade)}</td></tr>`).join('')}</tbody></table>${r.observacao ? `<p class="cp-obs">${escHTML(r.observacao)}</p>` : ''}`
        : '<p class="acesso-ajuda">Carregando...</p>'}</div>` : ''}
    </div>`).join('') : `<p class="acesso-ajuda">${TIPO === 'servico' ? 'Nenhuma conclusão' : 'Nenhum recebimento'} nos últimos 30 dias.</p>`;
}

function formReceber(o, its) {
  return `<div class="cp-rc-corpo">
    ${o.status === 'gerado' ? `<p class="cp-obs">${T.Ordem} ainda não marcado(a) como enviado(a) ao ${T.fornecedor}. ${TIPO === 'servico' ? 'Se o serviço foi feito, pode concluir normalmente.' : 'Se a mercadoria chegou, pode receber normalmente.'}</p>` : ''}
    <table class="cp-tabela">
      <thead><tr><th>${T.Item}</th><th class="num">Pedido</th><th class="num">${T.jaRecebido}</th><th class="num">${T.chegou}</th><th>Unidade</th></tr></thead>
      <tbody>${its.map(i => `<tr class="${saldoItem(i) ? '' : 'cp-item-ok'}">
        <td><b>${escHTML(i.produto_codigo)}</b> · ${escHTML(i.produto_nome)}${i.observacao ? `<br><small>${escHTML(i.observacao)}</small>` : ''}</td>
        <td class="num">${qtd(i.qtd)}</td>
        <td class="num">${qtd(i.qtd_recebida)}${i.encerrado ? '<br><small>encerrado</small>' : ''}</td>
        <td class="num">${saldoItem(i) || Number(i.qtd_recebida) < Number(i.qtd)
          ? `<input class="cp-qtd-inline" data-receber="${i.id}" data-saldo="${saldoItem(i)}" value="${saldoItem(i) ? qtd(saldoItem(i)) : ''}" inputmode="decimal" placeholder="0" aria-label="${T.chegou} de ${escHTML(i.produto_nome)}">`
          : '<span class="cp-suave">completo</span>'}</td>
        <td>${escHTML(i.unidade)}</td></tr>`).join('')}</tbody>
    </table>
    <div class="cp-card cp-rc-nota"><div class="cp-cabecalho">
      <label>Nº da nota fiscal${T.nfObrigatoria ? ' *' : ' (se já tiver)'} <input type="text" id="rcNF" maxlength="30" inputmode="numeric" placeholder="ex.: 12345"></label>
      <label>Data da nota <input type="date" id="rcData" value="${new Date().toISOString().slice(0, 10)}"></label>
      <label class="cp-col2">Observação <input type="text" id="rcObs" maxlength="200" placeholder="${TIPO === 'servico' ? 'ex.: trocou 2 lâmpadas, volta sexta para terminar' : 'ex.: 2 vieram quebrados, faltou 1 caixa'}"></label>
    </div></div>
    <div id="msgRcForm" class="acesso-msg"></div>
    <div class="acesso-botoes">
      <button type="button" class="acesso-btn-sec" onclick="zerarRecebimento()">Limpar quantidades</button>
      <button type="button" class="acesso-btn" onclick="confirmarRecebimentoRc(${o.id})">${TIPO === 'servico' ? 'Confirmar conclusão' : 'Confirmar recebimento'}</button>
    </div>
  </div>`;
}

function abrirReceber(id) {
  abertaRc = abertaRc === id ? null : id;
  renderizarRecebimento();
  if (abertaRc) { const el = $('rc' + id); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); setTimeout(() => { const nf = $('rcNF'); if (nf && !window.matchMedia('(max-width: 640px)').matches) nf.focus(); }, 300); }
}

function zerarRecebimento() {
  document.querySelectorAll('#listaAReceber input[data-receber]').forEach(i => { i.value = ''; });
  const p = document.querySelector('#listaAReceber input[data-receber]');
  if (p) p.focus();
}

async function abrirRecebido(id) {
  recAberto = recAberto === id ? null : id;
  renderizarRecebimento();
  if (!recAberto || itensRecebidos[id]) return;
  const ri = await supabaseBI.from('recebimentos_compra_itens').select('*').eq('recebimento_id', id).order('id');
  const ids = (ri.data || []).map(x => x.ordem_item_id);
  const oi = ids.length ? await supabaseBI.from('ordens_compra_itens').select('id, produto_codigo, produto_nome, unidade').in('id', ids) : { data: [] };
  const mapa = new Map((oi.data || []).map(x => [x.id, x]));
  itensRecebidos[id] = (ri.data || []).map(x => { const i = mapa.get(x.ordem_item_id) || {}; return { codigo: i.produto_codigo || '', nome: i.produto_nome || '', unidade: i.unidade || '', qtd: x.qtd }; });
  renderizarRecebimento();
}

async function confirmarRecebimentoRc(ordemId) {
  const o = ordensAbertas.find(x => x.id === ordemId);
  const nf = $('rcNF').value.trim();
  if (!nf && T.nfObrigatoria) { mensagem('msgRcForm', 'Informe o número da nota fiscal.', 'erro'); $('rcNF').focus(); return; }
  const itens = [];
  let ruim = false;
  const mais = [], menos = [];
  document.querySelectorAll('#listaAReceber input[data-receber]').forEach(inp => {
    const v = numeroBR(inp.value);
    if (Number.isNaN(v) || (v !== null && v < 0)) ruim = true;
    const i = (itensPorOrdem[ordemId] || []).find(x => x.id === Number(inp.dataset.receber));
    const saldo = Number(inp.dataset.saldo);
    if (v && v > saldo) mais.push(i ? i.produto_nome : '?');
    if ((v || 0) < saldo) menos.push(i ? i.produto_nome : '?');
    if (v) itens.push({ id: Number(inp.dataset.receber), qtd: v });
  });
  if (ruim) return mensagem('msgRcForm', 'Confira as quantidades.', 'erro');
  if (!itens.length) return mensagem('msgRcForm', `Informe a quantidade ${TIPO === 'servico' ? 'feita' : 'que chegou'} de pelo menos um item.`, 'erro');
  let txt = `Confirmar ${TIPO === 'servico' ? 'a conclusão' : 'o recebimento'}${nf ? ' da NF ' + nf : ''} ${TIPO === 'servico' ? 'da' : 'no'} ${numeroOrdem(o)} (${o.fornecedor_nome})?`;
  if (menos.length) txt += `\n\n${TIPO === 'servico' ? 'Feito MENOS que o pedido' : 'Veio MENOS que o pedido'} em: ${menos.join(', ')}. Fica ${T.recebido} parcial e o restante pode ${TIPO === 'servico' ? 'ser feito' : 'chegar'} depois.`;
  if (mais.length) txt += `\n\n${TIPO === 'servico' ? 'Feito MAIS' : 'Veio MAIS'} que o pedido em: ${mais.join(', ')}.`;
  if (!confirm(txt)) return;
  const { error } = await supabaseBI.rpc('compras_receber', { p_ordem: ordemId, p_nf: nf, p_nf_data: $('rcData').value || null, p_obs: $('rcObs').value.trim(), p_itens: itens });
  if (error) return mensagem('msgRcForm', erroBanco(error), 'erro');
  if (typeof registrarLog === 'function') registrarLog(TIPO === 'servico' ? 'servico_concluido' : 'compra_recebida', { ordem: numeroOrdem(o), nf });
  abertaRc = null;
  mensagem('msgRc', `${T.Recebimento}${nf ? ' da NF ' + escHTML(nf) : ''} ${TIPO === 'servico' ? 'registrada na' : 'registrado no'} ${numeroOrdem(o)}${menos.length ? ' (parcial: o restante continua pendente)' : ''}.`, 'ok');
  window.scrollTo({ top: 0, behavior: 'smooth' });
  await carregarRecebimento();
}

(async () => {
  await iniciarPaginaCompras('recebimento', () => podeSolicitar() || podeAprovar());
  document.title = `${T.Recebimento} · Controle de Solicitações`;
  try { lojasRc = await lojasCompras(); } catch (err) { mensagem('msgRc', err.message, 'erro'); }
  $('rcLoja').innerHTML = '<option value="">Todas as lojas</option>' + lojasRc.map(l => `<option value="${l.codigo}">${escHTML(nomeLojaCompras(lojasRc, l.codigo))}</option>`).join('');
  if (lojasRc.length === 1) { $('rcLoja').value = String(lojasRc[0].codigo); $('rcLoja').style.display = 'none'; }
  await carregarRecebimento();
  const id = Number(new URLSearchParams(location.search).get('id'));
  if (id && ordensAbertas.some(x => x.id === id)) abrirReceber(id);
})();
