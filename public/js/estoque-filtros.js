/**
 * Filtros por coluna (como no Excel) nas tabelas do painel de estoque:
 * "O que está encalhado" (grifes) e "Produto × loja". O que estiver filtrado é o que sai no
 * Exportar (na visão de grifes, a planilha por produto leva só as grifes filtradas, com a
 * grife numa coluna).
 *
 *   epFc[visao] = { coluna: Set(valores marcados) }   (coluna sem filtro = não está no objeto)
 * Cada coluna tem um "valor de filtro" (texto); números contínuos viram faixas.
 */
const epFc = {};
const epFcFonte = {};   // visao -> linhas antes dos filtros de coluna (para listar os valores)

const epFxFaixa = (v, cortes, fmt) => {
  for (let i = 0; i < cortes.length; i++) if (v <= cortes[i]) return `${i ? 'de ' + fmt(cortes[i - 1]) + ' ' : ''}até ${fmt(cortes[i])}`;
  return `acima de ${fmt(cortes[cortes.length - 1])}`;
};
const epFxReais = v => 'R$ ' + Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 0 });
const epFxDias = v => `${v} d`;
const epFxMes = d => (d ? `${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}` : '(sem data)');
const EP_CORTES_CUSTO = [500, 1000, 2000, 5000, 10000, 20000, 50000];
const EP_CORTES_DIAS = [30, 60, 90, 180, 365, 730];

/** Colunas filtráveis de cada visão: [chave, rótulo, valor(es) da linha]. */
const EP_FC_COLUNAS = {
  grife: [
    ['Descricao', 'Grife', g => g.Descricao || '(sem grife)'],
    ['Qtde', 'Peças', g => epPc(g.Qtde)],
    ['Produtos', 'Produtos', g => epN(g.Produtos, 0)],
    ['GiroMensal', 'Giro mensal', g => (g.GiroMensal > 0 ? epFxFaixa(g.GiroMensal, [1, 2, 5, 10, 20], v => epN(v, 0)) : 'sem giro (0)')],
    ['parado', 'Parado há', g => (g.UltimaVenda ? epFxFaixa(g.DiasSemVender, EP_CORTES_DIAS, epFxDias) : 'nunca vendeu')],
    ['MesesCobertura', 'Cobertura (meses)', g => (g.GiroMensal > 0 ? epFxFaixa(g.MesesCobertura, [3, 6, 12, 24], v => `${v} m`) : 'sem giro')],
    ['Custo', 'Custo', g => epFxFaixa(g.Custo, EP_CORTES_CUSTO, epFxReais)],
    ['DiasEmEstoque', 'Dias em estoque', g => epFxFaixa(g.DiasEmEstoque, EP_CORTES_DIAS, epFxDias)]
  ],
  prodloja: [
    ['grife', 'Grife', x => x.grife || '(sem grife)'],
    ['produto', 'Produto', x => x.produto || ''],
    ['loja', 'Loja', x => epLojaCurta(x.loja)],
    ['pecas', 'Peças', x => epPc(x.pecas)],
    ['custo', 'Custo', x => epFxFaixa(x.custo, EP_CORTES_CUSTO, epFxReais)],
    ['diasEntrada', 'Última entrada (mês)', x => epFxMes(x.entrada)],
    ['vendidas', 'Vendidas', x => (x.vendidas ? epPc(x.vendidas) : 'nenhuma')],
    ['diasParado', 'Parado há', x => (x.diasParado !== null && x.diasParado !== undefined ? epFxFaixa(x.diasParado, EP_CORTES_DIAS, epFxDias) : '(sem data)')],
    ['outras', 'Vende em outra loja', x => (x.outras && x.outras.length ? x.outras.map(o => epNomeLoja(o.loja)) : ['(nenhuma)'])]
  ]
};

const epFcValores = (visao, col, linha) => {
  const c = (EP_FC_COLUNAS[visao] || []).find(k => k[0] === col);
  const v = c ? c[2](linha) : '';
  return Array.isArray(v) ? v.map(String) : [String(v)];
};
/** A linha passa em todos os filtros de coluna da visão (menos `exceto`)? */
function epFcPassa(visao, linha, exceto) {
  const f = epFc[visao];
  if (!f) return true;
  return Object.entries(f).every(([col, set]) => col === exceto || epFcValores(visao, col, linha).some(v => set.has(v)));
}
function epFcFiltrar(visao, linhas) {
  epFcFonte[visao] = linhas;
  return linhas.filter(l => epFcPassa(visao, l));
}
const epFcAtivos = visao => Object.keys(epFc[visao] || {}).length;

/** Botão ▾ do cabeçalho (vai dentro do <th>; não ordena). */
function epFcBotao(visao, col) {
  if (!(EP_FC_COLUNAS[visao] || []).some(k => k[0] === col)) return '';
  const ativo = epFc[visao] && epFc[visao][col];
  return ` <button type="button" class="btn-filtro-col${ativo ? ' ativo' : ''}" title="Filtrar esta coluna" onclick="event.stopPropagation(); epFcAbrir(event, '${visao}', '${col}')">▾</button>`;
}
/** Classe do <th> filtrado. */
const epFcClasse = (visao, col) => (epFc[visao] && epFc[visao][col] ? ' filtrada' : '');

/** Linha "N filtros · Limpar filtros". */
function epFcBarra(visao, total, mostrados) {
  const n = epFcAtivos(visao);
  if (!n) return '';
  const nomes = Object.keys(epFc[visao]).map(c => ((EP_FC_COLUNAS[visao] || []).find(k => k[0] === c) || [, c])[1]);
  return `<p class="ep-fc-barra">🔎 <b>${mostrados.toLocaleString('pt-BR')}</b> de ${total.toLocaleString('pt-BR')} com ${n} filtro(s) de coluna (${escHTML(nomes.join(', '))}) · o Exportar leva só o que está filtrado
    <button type="button" class="tv-link" onclick="epFcLimpar('${visao}')">✕ Limpar filtros</button></p>`;
}
function epFcLimpar(visao) { delete epFc[visao]; ep.mostrar = 100; epRenderizarTabela(); }

// ------------------------------------------------------------ popup
function epFcAbrir(ev, visao, col) {
  let p = document.getElementById('epFcPopup');
  if (!p) {
    p = document.createElement('div');
    p.id = 'epFcPopup'; p.className = 'popup-filtro';
    p.addEventListener('click', e => e.stopPropagation());
    document.body.appendChild(p);
  }
  const fonte = (epFcFonte[visao] || []).filter(l => epFcPassa(visao, l, col));
  const conta = new Map();
  fonte.forEach(l => epFcValores(visao, col, l).forEach(v => conta.set(v, (conta.get(v) || 0) + 1)));
  const ordemFaixa = v => (/^até /.test(v) ? 0 : /^de /.test(v) ? 1 : /^acima/.test(v) ? 2 : 3);
  const numero = v => Number(String(v).replace(/\./g, '').replace(/[^\d,-]/g, '').replace(',', '.'));
  const valores = [...conta.keys()].sort((a, b) => {
    const fa = ordemFaixa(a), fb = ordemFaixa(b);
    if (fa !== fb) return fa - fb;
    if (fa < 3) return numero(a.split(' até ')[0]) - numero(b.split(' até ')[0]);
    const na = numero(a), nb = numero(b);
    return /^[\d.,]+$/.test(a) && /^[\d.,]+$/.test(b) ? na - nb : a.localeCompare(b, 'pt-BR', { numeric: true });
  });
  const marcado = (epFc[visao] && epFc[visao][col]) || null;
  const rot = ((EP_FC_COLUNAS[visao] || []).find(k => k[0] === col) || [, col])[1];
  p.dataset.visao = visao; p.dataset.col = col;
  p.innerHTML = `<div class="pf-titulo">Filtrar: ${escHTML(rot)}</div>
    <input type="search" placeholder="Pesquisar…" oninput="epFcBuscar(this.value)">
    <div class="pf-lista">
      <label class="pf-item pf-todos"><input type="checkbox" id="epFcTodos" ${!marcado ? 'checked' : ''} onchange="document.querySelectorAll('#epFcPopup .pf-v').forEach(c => { if (c.closest('label').style.display !== 'none') c.checked = this.checked; })"><span>(Selecionar tudo)</span></label>
      ${valores.map(v => `<label class="pf-item"><input type="checkbox" class="pf-v" value="${escHTML(v)}" ${!marcado || marcado.has(v) ? 'checked' : ''}><span title="${escHTML(v)}">${escHTML(v)}</span><small>${conta.get(v)}</small></label>`).join('') || '<div class="pf-aviso">Nenhum valor.</div>'}
    </div>
    <div class="pf-rodape">
      <button type="button" class="btn-comparar-lojas" onclick="epFcAplicar()">OK</button>
      <button type="button" class="pf-limpar" onclick="epFcTirar()">Limpar</button>
      <button type="button" class="pf-cancelar" onclick="epFcFechar()">Cancelar</button>
    </div>`;
  const r = ev.target.getBoundingClientRect();
  p.style.display = 'block';
  p.style.top = `${r.bottom + window.scrollY + 4}px`;
  p.style.left = `${Math.max(8, Math.min(r.left + window.scrollX - 10, window.scrollX + document.documentElement.clientWidth - 300))}px`;
  setTimeout(() => document.addEventListener('click', epFcFechar, { once: true }), 0);
  p.querySelector('input[type=search]').focus();
}
function epFcBuscar(txt) {
  const t = String(txt || '').toUpperCase();
  document.querySelectorAll('#epFcPopup .pf-v').forEach(c => { c.closest('label').style.display = !t || c.value.toUpperCase().includes(t) ? '' : 'none'; });
}
function epFcFechar() { const p = document.getElementById('epFcPopup'); if (p) p.style.display = 'none'; }
function epFcAplicar() {
  const p = document.getElementById('epFcPopup');
  const { visao, col } = p.dataset;
  const todos = [...p.querySelectorAll('.pf-v')];
  const busca = p.querySelector('input[type=search]').value.trim();
  // com pesquisa: fica só o que está visível e marcado (como no Excel)
  const marcados = todos.filter(c => c.checked && (!busca || c.closest('label').style.display !== 'none')).map(c => c.value);
  epFc[visao] = epFc[visao] || {};
  if (marcados.length === todos.length && !busca) delete epFc[visao][col];
  else epFc[visao][col] = new Set(marcados);
  if (!Object.keys(epFc[visao]).length) delete epFc[visao];
  epFcFechar();
  ep.mostrar = 100;
  epRenderizarTabela();
}
function epFcTirar() {
  const p = document.getElementById('epFcPopup');
  const { visao, col } = p.dataset;
  if (epFc[visao]) { delete epFc[visao][col]; if (!Object.keys(epFc[visao]).length) delete epFc[visao]; }
  epFcFechar();
  epRenderizarTabela();
}
