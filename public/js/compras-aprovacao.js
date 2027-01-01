/**
 * Aprovação (gestor) de compras ou serviços (TIPO): aprovar ajustando quantidades e escolhendo o
 * fornecedor/prestador de cada item, ou reprovar com parecer. Ao aprovar, gera um pedido de compra
 * ou ordem de serviço por fornecedor (compras_gerar_ordens). Itens sem fornecedor ficam para depois.
 */

let pedidos = [];
let lojasTodas = [];
let pedidoAberto = null;      // id
let detalheAberto = null;     // { itens, historico, ordens }
let fornecedoresAtivos = [];
let todosFornecedores = [];
let sugestoes = {};           // produto_id -> { fornecedor_id, nome, preco, data }

async function carregarPedidos() {
  const { data, error } = await supabaseBI.from('pedidos_compra').select('*').eq('tipo', TIPO).order('criado_em', { ascending: false }).limit(1000);
  if (error) return mensagem('msgAprovacao', 'Erro ao carregar pedidos: ' + erroBanco(error), 'erro');
  pedidos = data || [];
  renderizarContadores();
  renderizarLista();
  if (pedidoAberto && pedidos.some(p => p.id === pedidoAberto)) abrirPedido(pedidoAberto);
}

function renderizarContadores() {
  const mes = new Date(); mes.setDate(1); mes.setHours(0, 0, 0, 0);
  const cards = [
    ['aguardando', pedidos.filter(p => p.status === 'aguardando').length],
    ['aprovado', pedidos.filter(p => p.status === 'aprovado').length],
    ['comprado', pedidos.filter(p => p.status === 'comprado').length],
    ['parcial', pedidos.filter(p => p.status === 'parcial').length]
  ];
  $('contadores').innerHTML = cards.map(([s, n]) => `
    <button type="button" class="cp-contador ${$('fStatus').value === s ? 'ativo' : ''}" onclick="$('fStatus').value='${s}'; renderizarLista(); renderizarContadores();">
      <span>${s === 'reprovado' ? 'Reprovados no mês' : STATUS_COMPRA[s].texto}</span><b class="${STATUS_COMPRA[s].classe}">${n}</b>
    </button>`).join('');
}

function renderizarLista() {
  const st = $('fStatus').value, loja = $('fLoja').value, busca = $('fBusca').value.trim().toUpperCase();
  const lista = pedidos.filter(p => (!st || p.status === st) && (!loja || String(p.loja_codigo) === loja) &&
    (!busca || numeroPedido(p).includes(busca) || String(p.solicitante_nome || '').toUpperCase().includes(busca)));
  $('listaPedidos').innerHTML = lista.length ? lista.map(p => `
    <button type="button" class="cp-item-aprov ${p.id === pedidoAberto ? 'ativo' : ''}" onclick="abrirPedido(${p.id})">
      <span class="cp-item-txt"><b class="cp-num-pedido">${numeroPedido(p)}</b> · ${escHTML(nomeLojaCompras(lojasTodas, p.loja_codigo))}
        <small>${escHTML(p.solicitante_nome)} · ${dataHora(p.criado_em)}</small></span>
      ${etiquetaStatus(p.status)}
    </button>`).join('') : '<p class="acesso-ajuda">Nenhum pedido nesta situação.</p>';
}

async function abrirPedido(id) {
  pedidoAberto = id;
  renderizarLista();
  const p = pedidos.find(x => x.id === id);
  const painel = $('painelDetalhe');
  painel.innerHTML = '<p class="acesso-ajuda">Carregando...</p>';
  try {
    detalheAberto = await detalhePedido(id);
  } catch (err) {
    painel.innerHTML = `<p class="acesso-msg erro">${escHTML(err.message)}</p>`;
    return;
  }
  const cab = `<div class="cp-linha-titulo">
      <div><h2 class="cp-h2">Solicitação ${numeroPedido(p)}</h2>
        <p class="acesso-ajuda" style="margin:2px 0 0">${escHTML(nomeLojaCompras(lojasTodas, p.loja_codigo))} · ${escHTML(p.solicitante_nome)} · ${dataHora(p.criado_em)}</p></div>
      ${etiquetaStatus(p.status)}
    </div>`;

  if (p.status === 'aguardando') {
    await carregarSugestoes(detalheAberto.itens.map(i => i.produto_id));
    painel.innerHTML = cab + `
      ${p.observacao ? `<p class="cp-obs"><b>Observação da loja:</b> ${escHTML(p.observacao)}</p>` : ''}
      <table class="cp-tabela">
        <thead><tr><th>${T.Item}</th><th class="num">Pedido</th><th class="num">Aprovar</th><th>Unidade</th><th>${T.Fornecedor}</th></tr></thead>
        <tbody>${detalheAberto.itens.map(i => `<tr>
          <td><b>${escHTML(i.produto_codigo)}</b> · ${escHTML(i.produto_nome)}${i.observacao ? `<br><small>${escHTML(i.observacao)}</small>` : ''}</td>
          <td class="num">${qtd(i.qtd_solicitada)}</td>
          <td class="num"><input class="cp-qtd-inline" data-item="${i.id}" data-pedido="${i.qtd_solicitada}" value="${qtd(i.qtd_solicitada)}" inputmode="decimal" aria-label="Quantidade aprovada de ${escHTML(i.produto_nome)}" oninput="marcarAjuste(this)"></td>
          <td>${escHTML(i.unidade)}</td>
          <td>${seletorFornecedor(i)}</td></tr>`).join('')}</tbody>
      </table>
      <p class="acesso-ajuda" style="margin:6px 0 0">O ${T.fornecedor} já vem com o último usado para ${T.oItem}. Ao aprovar, o BI gera <b>${T.umaOrdem} por ${T.fornecedor}</b>; item sem ${T.fornecedor} fica para gerar depois.</p>
      <label style="display:block; margin-top: 12px;">Parecer do gestor (a loja vê)
        <textarea id="parecer" rows="2" maxlength="500" placeholder="Obrigatório para reprovar. Ex.: estojo reduzido para 40, temos 20 no estoque central."></textarea></label>
      <div id="msgDecisao" class="acesso-msg"></div>
      <div class="acesso-botoes">
        <button type="button" class="acesso-btn-sec cp-btn-reprovar" onclick="decidir(false)">Reprovar</button>
        <button type="button" class="acesso-btn cp-btn-aprovar" onclick="decidir(true)">Aprovar e gerar ${T.ordens}</button>
      </div>
      <details class="cp-hist-dobra"><summary>Histórico</summary>${htmlDetalhe(p, detalheAberto).match(/<ol>[\s\S]*<\/ol>/)[0]}</details>`;
    return;
  }

  // itens aprovados que ainda não estão em pedido de compra: escolher fornecedor e gerar
  const pendentes = ['aprovado', 'comprado', 'parcial'].includes(p.status)
    ? detalheAberto.itens.filter(i => !i.ordem_id && Number(i.qtd_aprovada) > 0) : [];
  if (pendentes.length) await carregarSugestoes(pendentes.map(i => i.produto_id));
  const blocoPendentes = pendentes.length ? `
    <div class="cp-card cp-pendentes">
      <div class="cp-rotulo">Itens aprovados sem ${T.ordem} (${pendentes.length})</div>
      <table class="cp-tabela">
        <thead><tr><th>${T.Item}</th><th class="num">Aprovado</th><th>Unidade</th><th>${T.Fornecedor}</th></tr></thead>
        <tbody>${pendentes.map(i => `<tr>
          <td><b>${escHTML(i.produto_codigo)}</b> · ${escHTML(i.produto_nome)}</td>
          <td class="num">${qtd(i.qtd_aprovada)}</td><td>${escHTML(i.unidade)}</td>
          <td>${seletorFornecedor(i)}</td></tr>`).join('')}</tbody>
      </table>
      <div class="acesso-botoes"><button type="button" class="acesso-btn" onclick="gerarOrdens()">Gerar ${T.ordens}</button></div>
    </div>` : '';
  painel.innerHTML = cab + htmlDetalhe(p, detalheAberto) + `<div id="msgDecisao" class="acesso-msg"></div>` + blocoPendentes;
}

/** Último fornecedor de cada produto: pela nota (com preço) ou pela última escolha na aprovação. */
async function carregarSugestoes(produtoIds) {
  const ids = [...new Set(produtoIds.filter(Boolean))].filter(id => !(id in sugestoes));
  if (!ids.length) return;
  const [hist, esc] = await Promise.all([
    supabaseBI.from('compras_historico_precos').select('produto_id, fornecedor_id, fornecedor_nome, preco, data').in('produto_id', ids).order('data', { ascending: false }).limit(1000),
    supabaseBI.from('pedidos_compra_itens').select('produto_id, fornecedor_id, id').in('produto_id', ids).not('fornecedor_id', 'is', null).order('id', { ascending: false }).limit(1000)
  ]);
  ids.forEach(id => { sugestoes[id] = null; });
  (esc.data || []).forEach(r => { if (!sugestoes[r.produto_id]) sugestoes[r.produto_id] = { fornecedor_id: r.fornecedor_id }; });
  const vistos = new Set();
  (hist.data || []).forEach(r => {
    if (vistos.has(r.produto_id)) return;
    vistos.add(r.produto_id);
    const s = sugestoes[r.produto_id];
    // a escolha mais recente na aprovação vale; o preço vem da última nota desse fornecedor (ou da última nota)
    if (!s || s.fornecedor_id === r.fornecedor_id) sugestoes[r.produto_id] = { fornecedor_id: r.fornecedor_id, preco: r.preco, data: r.data };
    else s.ultimaNota = { nome: r.fornecedor_nome, preco: r.preco, data: r.data };
  });
}

function seletorFornecedor(i) {
  const s = sugestoes[i.produto_id];
  const escolhido = i.fornecedor_id || (s && s.fornecedor_id) || '';
  const lista = fornecedoresAtivos.slice();
  if (escolhido && !lista.some(f => f.id === escolhido)) {
    const f = todosFornecedores.find(x => x.id === escolhido);
    if (f) lista.push(f);
  }
  const info = s && s.preco !== undefined && s.preco !== null
    ? `último: ${moeda(s.preco)} em ${new Date(s.data + 'T12:00:00').toLocaleDateString('pt-BR')}`
    : s && s.ultimaNota ? `última nota: ${escHTML(s.ultimaNota.nome)} ${moeda(s.ultimaNota.preco)}`
    : s ? `último ${T.fornecedor} usado` : '';
  return `<select class="cp-sel-forn" data-forn="${i.id}" aria-label="${T.Fornecedor} de ${escHTML(i.produto_nome)}">
      <option value="">— escolher —</option>
      ${lista.map(f => `<option value="${f.id}" ${f.id === escolhido ? 'selected' : ''}>${escHTML(f.nome)}</option>`).join('')}
    </select><button type="button" class="cp-btn-mais" onclick="abrirNovoFornAprov(${i.id})" title="Incluir ${T.fornecedor} novo" aria-label="Incluir ${T.fornecedor}">＋</button>${info ? `<small class="cp-sug-forn">${info}</small>` : ''}`;
}

/** Relê os fornecedores e refaz as opções das listas abertas, sem perder o que já foi escolhido. */
async function carregarFornecedoresAprov() {
  const fr = await supabaseBI.from('fornecedores').select('id, nome, cnpj, ativo').order('nome');
  if (fr.error) return fr.error;
  todosFornecedores = fr.data || [];
  fornecedoresAtivos = todosFornecedores.filter(f => f.ativo);
  atualizarListasForn();
  return null;
}

function atualizarListasForn() {
  document.querySelectorAll('#painelDetalhe select[data-forn]').forEach(sel => {
    const atual = sel.value ? Number(sel.value) : null;
    const lista = fornecedoresAtivos.slice();
    if (atual && !lista.some(f => f.id === atual)) { const f = todosFornecedores.find(x => x.id === atual); if (f) lista.push(f); }
    sel.innerHTML = '<option value="">— escolher —</option>' + lista.map(f => `<option value="${f.id}" ${f.id === atual ? 'selected' : ''}>${escHTML(f.nome)}</option>`).join('');
  });
}

// ---------------------------------------------------------- incluir fornecedor sem sair da aprovação
let itemNovoForn = null;
function abrirNovoFornAprov(itemId) {
  itemNovoForn = itemId;
  ['nfNome', 'nfCnpj', 'nfTel', 'nfEmail', 'nfContato'].forEach(id => { $(id).value = ''; });
  mensagem('msgNovoForn', '');
  $('modalNovoForn').style.display = 'flex';
  $('nfNome').focus();
}

async function salvarNovoFornAprov(e) {
  e.preventDefault();
  const r = registroFornecedor(todosFornecedores, { nome: $('nfNome').value, cnpj: $('nfCnpj').value, telefone: $('nfTel').value, email: $('nfEmail').value, contato: $('nfContato').value });
  if (r.erro) return mensagem('msgNovoForn', r.erro, 'erro');
  const mesmoNome = todosFornecedores.find(f => f.nome === r.registro.nome);
  if (mesmoNome && !confirm(`Já existe um cadastro chamado ${mesmoNome.nome}. Incluir outro com o mesmo nome?`)) return;
  $('btnSalvarNovoForn').disabled = true;
  const { data, error } = await supabaseBI.from('fornecedores').insert(r.registro).select('id, nome, cnpj, ativo');
  $('btnSalvarNovoForn').disabled = false;
  if (error) return mensagem('msgNovoForn', 'Erro ao incluir: ' + (/duplicate|unique/i.test(error.message || '') ? 'CNPJ já cadastrado.' : erroBanco(error)), 'erro');
  const novo = data && data[0];
  $('modalNovoForn').style.display = 'none';
  await carregarFornecedoresAprov();
  const sel = document.querySelector(`#painelDetalhe select[data-forn="${itemNovoForn}"]`);
  if (novo && sel) sel.value = String(novo.id);
  if (typeof registrarLog === 'function') registrarLog('fornecedor_incluir', { nome: r.registro.nome, origem: 'aprovacao' });
  mensagem('msgAprovacao', `${T.Fornecedor} ${escHTML(r.registro.nome)} incluído${sel ? ' e escolhido no item' : ''}. Os dados completos podem ser ajustados em Cadastros › Fornecedores e prestadores.`, 'ok');
}

function fornecedoresEscolhidos() {
  const m = {};
  document.querySelectorAll('#painelDetalhe select[data-forn]').forEach(s => { m[s.dataset.forn] = s.value ? Number(s.value) : null; });
  return m;
}

async function gerarOrdens() {
  const p = pedidos.find(x => x.id === pedidoAberto);
  const forn = fornecedoresEscolhidos();
  const itens = Object.entries(forn).map(([id, f]) => ({ id: Number(id), fornecedor_id: f }));
  if (!itens.some(i => i.fornecedor_id)) return mensagem('msgDecisao', `Escolha o ${T.fornecedor} de pelo menos um item.`, 'erro');
  const { data, error } = await supabaseBI.rpc('compras_gerar_ordens', { p_pedido: p.id, p_itens: itens });
  if (error) return mensagem('msgDecisao', erroBanco(error), 'erro');
  const n = (data || []).length;
  mensagem('msgAprovacao', `${n} ${T.ordem}(s) gerado(s) para ${numeroPedido(p)}: ${(data || []).map(o => numeroOrdem({ tipo: TIPO, ...o }) + ' · ' + o.fornecedor_nome).join(', ')}. Envie pela tela ${T.Ordens}.`, 'ok');
  await carregarPedidos();
}

function marcarAjuste(input) {
  const v = Number(String(input.value).replace(/\./g, '').replace(',', '.'));
  input.classList.toggle('ajustado', isFinite(v) && v !== Number(input.dataset.pedido));
}

async function decidir(aprovar) {
  const p = pedidos.find(x => x.id === pedidoAberto);
  const parecer = $('parecer').value.trim();
  if (!aprovar && !parecer) return mensagem('msgDecisao', 'Escreva o motivo da reprovação no parecer.', 'erro');
  const itens = [];
  let invalido = false;
  const forn = fornecedoresEscolhidos();
  document.querySelectorAll('#painelDetalhe input[data-item]').forEach(inp => {
    const v = Number(String(inp.value).trim().replace(/\./g, '').replace(',', '.'));
    if (!isFinite(v) || v < 0) invalido = true;
    itens.push({ id: Number(inp.dataset.item), qtd_aprovada: v, fornecedor_id: forn[inp.dataset.item] || null });
  });
  if (aprovar && invalido) return mensagem('msgDecisao', 'Confira as quantidades aprovadas.', 'erro');
  if (aprovar && itens.every(i => i.qtd_aprovada === 0)) return mensagem('msgDecisao', 'Tudo zerado: use Reprovar.', 'erro');
  const comForn = itens.filter(i => i.qtd_aprovada > 0 && i.fornecedor_id);
  const fornDistintos = new Set(comForn.map(i => i.fornecedor_id)).size;
  const semForn = itens.filter(i => i.qtd_aprovada > 0 && !i.fornecedor_id).length;
  const txt = aprovar
    ? `Aprovar a solicitação ${numeroPedido(p)}?` + (fornDistintos ? `\n\nSerão gerados ${fornDistintos} ${T.ordem}(s) (um por ${T.fornecedor}).` : '') + (semForn ? `\n${semForn} item(ns) sem ${T.fornecedor} ficam para gerar depois.` : '')
    : `Reprovar a solicitação ${numeroPedido(p)}?`;
  if (!confirm(txt)) return;
  const { error } = await supabaseBI.rpc('compras_decidir', { p_pedido: p.id, p_aprovar: aprovar, p_parecer: parecer, p_itens: aprovar ? itens : [] });
  if (error) return mensagem('msgDecisao', erroBanco(error), 'erro');
  let extra = '';
  if (aprovar && fornDistintos) {
    const g = await supabaseBI.rpc('compras_gerar_ordens', { p_pedido: p.id, p_itens: [] });
    extra = g.error ? ` Não foi possível gerar ${T.ordens}: ${erroBanco(g.error)}` : ` ${(g.data || []).length} ${T.ordem}(s) gerado(s): ${(g.data || []).map(o => numeroOrdem({ tipo: TIPO, ...o }) + ' · ' + o.fornecedor_nome).join(', ')}.`;
  }
  mensagem('msgAprovacao', `Solicitação ${numeroPedido(p)} ${aprovar ? 'aprovada' : 'reprovada'}.${extra}`, aprovar && extra.startsWith(' Não') ? 'erro' : 'ok');
  await carregarPedidos();
}

(async () => {
  await iniciarPaginaCompras('aprovacao', () => temPermissao('aprovar_compras'));
  try { lojasTodas = await lojasCompras(); } catch (err) { mensagem('msgAprovacao', err.message, 'erro'); }
  const erroForn = await carregarFornecedoresAprov();
  if (erroForn) mensagem('msgAprovacao', 'Fornecedores indisponíveis: ' + erroBanco(erroForn) + ' (rode database/18_compras_fornecedores_pedidos.sql)', 'erro');
  else if (!fornecedoresAtivos.length) mensagem('msgAprovacao', 'Nenhum fornecedor cadastrado ainda: use o ＋ ao lado do fornecedor de cada item para incluir.', 'info');
  // voltou de outra aba (ex.: cadastrou fornecedor em Compras › Fornecedores): atualiza as listas sozinho
  let ultimaLeitura = Date.now();
  const reler = () => { if (document.visibilityState === 'visible' && Date.now() - ultimaLeitura > 3000) { ultimaLeitura = Date.now(); carregarFornecedoresAprov(); } };
  document.addEventListener('visibilitychange', reler);
  window.addEventListener('focus', reler);
  $('formNovoForn').addEventListener('submit', salvarNovoFornAprov);
  $('nfCnpj').addEventListener('input', e => mascaraCnpj(e.target));
  $('fLoja').innerHTML = '<option value="">Todas as lojas</option>' + lojasTodas.map(l => `<option value="${l.codigo}">${escHTML(nomeLojaCompras(lojasTodas, l.codigo))}</option>`).join('');
  await carregarPedidos();
})();
