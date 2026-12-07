/**
 * Produtos parados · botões 🛒 Sugestão de compras e 🏷️ Sugestão de promoção.
 * Ficam abaixo da lista de produtos, com grade própria (psGrade). Usam os itens do kardex já
 * filtrados na aba (lojas, período, linha) — ppComprados().
 *
 * Compras (recompra): o que vendeu depois da compra. Giro = vendido ÷ dias desde a compra.
 *   Sugerido = giro × cobertura desejada − saldo de hoje (vendeu tudo: pelo menos 1).
 *   Se o mesmo código está parado em outra loja, sugere transferir antes de comprar.
 *   Custo estimado = sugerido × custo unitário da compra mais recente do código (qualquer loja).
 * Promoção: o que tem saldo e não vende (dias parado = desde a compra, ou desde a última
 *   venda se vendeu parte). Faixas de dias → desconto sugerido; a última faixa = desovar.
 *   Se o mesmo código vendeu em outra loja, sugere transferir antes do desconto.
 * "Analisar com IA" manda os itens mais importantes para /ia/parados.
 */
const ps = { modo: null, ia: {}, carregando: false, cobertura: 2, faixas: [[60, 10], [120, 20], [180, 30]] };
const psGrade = new GradeExcel('psGrade', { nomeArquivo: 'sugestao', porPagina: 300,
  extra: { PRODUTO: l => typeof ppIcones === 'function' ? ppIcones(l.PRODUTO, l.GRIFE, l['CUSTO UNIT ULTIMA COMPRA'] || (l['QTDE SALDO HOJE'] ? l['CUSTO EM ESTOQUE'] / l['QTDE SALDO HOJE'] : 0)) : '' } });
const psDias = (a, b) => (a ? Math.max(0, Math.round(((b ? new Date(b + 'T12:00:00') : new Date()) - new Date(a + 'T12:00:00')) / 864e5)) : 0);
const psN1 = v => Number(v || 0).toLocaleString('pt-BR', { maximumFractionDigits: 1 });

function psEscolher(modo) {
  ps.modo = ps.modo === modo ? null : modo;
  ppDesenhar();
  if (ps.modo) setTimeout(() => document.getElementById('psPainel')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
}

/** Por código: em que lojas vendeu e em que lojas está parado (para sugerir transferência). */
function psMapaOutrasLojas(itens) {
  const m = new Map();
  itens.forEach(r => {
    const k = r.codigo || r.produto;
    const x = m.get(k) || { vendeu: [], parado: [] };
    if (r.vendida > 0) x.vendeu.push({ loja: r.loja, vendida: r.vendida, saldo: r.saldo });
    if (r.saldo > 0 && r.sit === 'nao') x.parado.push({ loja: r.loja, saldo: r.saldo });
    m.set(k, x);
  });
  return m;
}

/** Por código: a compra mais recente em qualquer loja (custo unitário da nota), no kardex carregado. */
function psUltimaCompra() {
  const m = new Map();
  (pp.base || []).forEach(r => {
    if (!r.compraUlt || !(r.custoCompra > 0)) return;
    const k = r.codigo || r.produto, x = m.get(k);
    if (!x || r.compraUlt > x.data) m.set(k, { data: r.compraUlt, custo: r.custoCompra, loja: r.loja });
  });
  return m;
}

function psLinhasCompras(itens) {
  const outras = psMapaOutrasLojas(itens);
  const ultima = psUltimaCompra();
  const cob = Math.max(0.5, Number(ps.cobertura) || 2);
  return itens.filter(r => r.vendida > 0).map(r => {
    const dias = Math.max(30, psDias(r.compra1));
    const giro = r.vendida / dias * 30;                     // peças por mês
    const ate1 = r.venda1 ? psDias(r.compra1, r.venda1) : '';
    let sug = Math.max(0, Math.ceil(giro * cob - Math.max(0, r.saldo)));
    if (!sug && r.saldo <= 0) sug = 1;
    const doador = (outras.get(r.codigo || r.produto) || { parado: [] }).parado.filter(p => p.loja !== r.loja);
    const ult = ultima.get(r.codigo || r.produto) || { data: r.compraUlt, custo: r.custoCompra || 0, loja: r.loja };
    const custoUnit = ult.custo || r.precoMedio || 0;
    const pontos = giro * (1 / (1 + (Number(ate1) || 0) / 30)) * (r.saldo <= 0 ? 1.5 : 1);
    return {
      _pontos: pontos, LOJA: r.loja, LINHA: r.linha, GRIFE: r.grife, PRODUTO: r.produto, CODIGO: r.codigo, FORNECEDOR: r.fornecedor,
      'QTDE COMPRADA': r.qtdComprada, 'QTDE VENDIDA': r.vendida, 'QTDE SALDO HOJE': r.saldo, 'DIAS ATE 1A VENDA': ate1,
      'GIRO MEDIO MES': Math.round(giro * 10) / 10, 'QTDE SUGERIDA': sug,
      'CUSTO UNIT ULTIMA COMPRA': Math.round(custoUnit * 100) / 100,
      'DATA ULTIMA COMPRA': ppBR(ult.data), 'LOJA ULTIMA COMPRA': ult.loja,
      'CUSTO MEDIO': Math.round((r.precoMedio || 0) * 100) / 100,
      'CUSTO ESTIMADO': Math.round(sug * custoUnit * 100) / 100,
      'TRANSFERIR DE': doador.map(p => `${p.loja} (${p.saldo})`).join(', '),
      MOTIVO: `vendeu ${psN1(r.vendida)} de ${psN1(r.qtdComprada + (r.estoqueAntes || 0))} em ${psDias(r.compra1)} dias${ate1 !== '' ? `, 1ª venda em ${ate1} d` : ''}; saldo ${psN1(r.saldo)}`
    };
  }).filter(l => l['QTDE SUGERIDA'] > 0).sort((a, b) => b._pontos - a._pontos)
    .map((l, i) => { const { _pontos, ...resto } = l; return { PRIORIDADE: i + 1, ...resto }; });
}

function psFaixa(dias) {
  const f = ps.faixas.map(([d, p]) => [Number(d) || 0, Number(p) || 0]).sort((a, b) => a[0] - b[0]);
  let achou = null;
  f.forEach(([d, p], i) => { if (dias >= d) achou = { desconto: p, nome: i === f.length - 1 ? `${d}+ dias · desovar` : `${d}+ dias`, ultima: i === f.length - 1 }; });
  return achou;
}

function psLinhasPromocao(itens) {
  const outras = psMapaOutrasLojas(itens);
  return itens.filter(r => r.saldo > 0 && (r.sit === 'nao' || r.rotulo === 'vendeu parte')).map(r => {
    const desde = r.sit === 'nao' ? r.compra1 : (r.vendaUlt || r.compra1);
    const dias = psDias(desde);
    const f = psFaixa(dias);
    if (!f) return null;
    const vendeuEm = (outras.get(r.codigo || r.produto) || { vendeu: [] }).vendeu.filter(v => v.loja !== r.loja);
    const acao = vendeuEm.length ? `transferir para ${vendeuEm.sort((a, b) => b.vendida - a.vendida)[0].loja}` : f.ultima ? 'desovar (liquidar/kit)' : 'promoção';
    return {
      LOJA: r.loja, LINHA: r.linha, GRIFE: r.grife, PRODUTO: r.produto, CODIGO: r.codigo, FORNECEDOR: r.fornecedor,
      'QTDE SALDO HOJE': r.saldo, 'DIAS PARADO': dias, 'PARADO DESDE': ppBR(desde),
      'CUSTO EM ESTOQUE': Math.round(r.custoParado * 100) / 100, FAIXA: f.nome, 'DESCONTO SUGERIDO %': f.desconto,
      ACAO: acao, 'VENDEU EM OUTRA LOJA': vendeuEm.map(v => `${v.loja} (${psN1(v.vendida)})`).join(', ')
    };
  }).filter(Boolean).sort((a, b) => b['DIAS PARADO'] - a['DIAS PARADO'] || b['CUSTO EM ESTOQUE'] - a['CUSTO EM ESTOQUE']);
}

/** Desenha a sugestão escolhida abaixo da lista de produtos (chamado por ppDesenhar), com grade própria. */
function psDesenhar(itens) {
  document.querySelectorAll('#ppAcoes button').forEach(b => b.classList.toggle('ativo', b.dataset.m === ps.modo));
  const caixa = document.getElementById('psPainel');
  const grade = document.getElementById('psGrade');
  if (!caixa) return false;
  if (!ps.modo) { caixa.innerHTML = ''; caixa.style.display = 'none'; if (grade) grade.innerHTML = ''; return false; }
  caixa.style.display = '';
  if (ps.modo === 'recompra' && typeof rcDesenhar === 'function') return rcDesenhar(itens, caixa);
  const compras = ps.modo === 'compras';
  const linhas = compras ? psLinhasCompras(itens) : psLinhasPromocao(itens);
  const soma = k => linhas.reduce((t, l) => t + (Number(l[k]) || 0), 0);
  const iaLiberada_ = typeof iaLiberada !== 'function' || iaLiberada('parados');
  const params = compras
    ? `<label>Cobertura desejada <input type="number" min="0.5" max="12" step="0.5" value="${ps.cobertura}" onchange="ps.cobertura=this.value; ppDesenhar()"> meses de venda</label>`
    : `<span class="ps-rotulo">Faixas (dias parado → desconto):</span>${ps.faixas.map(([d, p], i) => `
        <label class="ps-faixa"><input type="number" min="1" value="${d}" onchange="ps.faixas[${i}][0]=this.value; ppDesenhar()"> d → <input type="number" min="0" max="90" value="${p}" onchange="ps.faixas[${i}][1]=this.value; ppDesenhar()">%</label>`).join('')}`;
  const resumo = compras
    ? `<b>${linhas.length}</b> itens para repor · <b>${psN1(soma('QTDE SUGERIDA'))}</b> peças · custo estimado <b>${ppR(soma('CUSTO ESTIMADO'))}</b>${linhas.filter(l => l['TRANSFERIR DE']).length ? ` · ${linhas.filter(l => l['TRANSFERIR DE']).length} podem vir de outra loja` : ''}`
    : `<b>${linhas.length}</b> itens parados · <b>${psN1(soma('QTDE SALDO HOJE'))}</b> peças · <b>${ppR(soma('CUSTO EM ESTOQUE'))}</b> em estoque · ${linhas.filter(l => /^transferir/.test(l.ACAO)).length} para transferir · ${linhas.filter(l => /desovar/.test(l.ACAO)).length} para desovar`;
  caixa.innerHTML = `
    <div class="ps-topo">
      <div><b>${compras ? '🛒 Sugestão de compras' : '🏷️ Sugestão de promoção'}</b>
        <small>${compras ? 'o que vendeu depois da compra e precisa de reposição, por loja e item (giro × cobertura − saldo) · custo estimado = qtde sugerida × custo da última compra do código (qualquer loja)' : 'o que tem saldo e não vende; quanto mais tempo parado, maior o desconto · transferir quando vendeu em outra loja'}</small></div>
      <div class="ps-params">${params}</div>
    </div>
    <p class="ps-resumo">${resumo}</p>
    <div class="ps-ia">
      ${iaLiberada_ ? `<button type="button" class="btn-comparar-lojas" id="psBtnIa" onclick="psAnalisarIA()" ${ps.carregando || !linhas.length ? 'disabled' : ''}>${ps.carregando ? '⏳ A IA está analisando…' : '🤖 Analisar com IA'}</button>` : '<small class="cm-nota">🤖 IA não liberada para você (Configuração do BI › IA).</small>'}
      <div id="psIaResultado">${psHtmlIA(ps.ia[ps.modo])}</div>
    </div>`;
  psGrade.op.nomeArquivo = compras ? 'sugestao_compras' : 'sugestao_promocao';
  psGrade.op.primeiras = compras ? ['PRIORIDADE', 'LOJA', 'LINHA', 'GRIFE', 'PRODUTO'] : ['LOJA', 'ACAO', 'DIAS PARADO', 'LINHA', 'GRIFE', 'PRODUTO'];
  psGrade.definir(linhas);
  ps.ultimas = linhas;
  return true;
}

function psHtmlIA(r) {
  if (!r) return '';
  const lista = (t, l) => (l && l.length) ? `<h5>${t}</h5><ul>${l.map(x => `<li>${escHTML(x)}</li>`).join('')}</ul>` : '';
  const tabela = (t, cols, l) => (l && l.length) ? `<h5>${t}</h5><div class="ps-tab"><table><thead><tr>${cols.map(c => `<th>${c[0]}</th>`).join('')}</tr></thead><tbody>${l.map(x => `<tr>${cols.map(c => `<td>${escHTML(x[c[1]] ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : '';
  const ehCompras = r.tipo === 'compras';
  return `<div class="ps-ia-caixa">
    <p class="ps-ia-resumo">🤖 ${escHTML(r.resumo || '')}</p>
    ${ehCompras
      ? tabela('Itens', [['Loja', 'loja'], ['Código', 'codigo'], ['Produto', 'produto'], ['Ação', 'acao'], ['Qtde', 'quantidade'], ['Motivo', 'motivo']], r.itens) +
        tabela('Grifes', [['Grife', 'grife'], ['Ação', 'acao'], ['Motivo', 'motivo']], r.grifes)
      : tabela('Itens', [['Loja', 'loja'], ['Código', 'codigo'], ['Produto', 'produto'], ['Ação', 'acao'], ['Desc. %', 'descontoSugerido'], ['Destino', 'lojaDestino'], ['Motivo', 'motivo']], r.itens) +
        tabela('Campanhas', [['Campanha', 'nome'], ['Critério', 'criterio'], ['Desc. %', 'desconto'], ['Como divulgar', 'comoDivulgar']], r.campanhas)}
    ${lista('⚠️ Alertas', r.alertas)}${lista('➡️ Próximos passos', r.proximosPassos)}
    <small class="cm-nota">${escHTML(r.modelo || '')} · ${r.quando ? new Date(r.quando).toLocaleString('pt-BR') : ''}</small>
  </div>`;
}

async function psAnalisarIA() {
  const modo = ps.modo;
  const linhas = (ps.ultimas || []).slice(0, 80);
  if (!modo || !linhas.length) return;
  // por grife: ajuda a IA a ver o todo sem mandar tudo
  const porGrife = {};
  (ps.ultimas || []).forEach(l => {
    const g = porGrife[l.GRIFE] || (porGrife[l.GRIFE] = { itens: 0, pecas: 0, custo: 0 });
    g.itens++; g.pecas += Number(modo === 'compras' ? l['QTDE SUGERIDA'] : l['QTDE SALDO HOJE']) || 0;
    g.custo += Number(modo === 'compras' ? l['CUSTO ESTIMADO'] : l['CUSTO EM ESTOQUE']) || 0;
  });
  const resumo = {
    periodo: { compraDe: ppDesde(), ate: (document.getElementById('ppCompraAte') || {}).value || '' },
    lojas: [...(pp.lojasSel || [])].map(ppNomeLoja),
    regra: modo === 'compras' ? { coberturaMeses: Number(ps.cobertura) } : { faixas: ps.faixas.map(([d, p]) => ({ apartirDeDias: Number(d), desconto: Number(p) })) },
    totalItens: (ps.ultimas || []).length,
    porGrife: Object.entries(porGrife).map(([grife, v]) => ({ grife, ...v, custo: Math.round(v.custo) })).sort((a, b) => b.custo - a.custo).slice(0, 40),
    itens: linhas.map(l => Object.fromEntries(Object.entries(l).filter(([k]) => !['FORNECEDOR'].includes(k))))
  };
  ps.carregando = true; ppDesenhar();
  const t0 = Date.now();
  const timer = setInterval(() => { const b = document.getElementById('psBtnIa'); if (b) b.textContent = `⏳ A IA está analisando… ${Math.round((Date.now() - t0) / 1000)} s`; }, 500);
  try {
    const resp = await fetchAutenticado('/ia/parados', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tipo: modo, resumo }) });
    const j = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(j.error || `Erro ${resp.status}`);
    ps.ia[modo] = j;
  } catch (e) {
    alert('Análise com IA: ' + e.message);
  } finally {
    clearInterval(timer);
    ps.carregando = false;
    ppDesenhar();
  }
}
