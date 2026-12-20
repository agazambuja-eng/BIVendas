/**
 * Aba 🔁 Re-compra · o que foi comprado no período, com saldo anterior, compras, vendas,
 * datas e prazo entre a compra e a venda, para decidir a recompra.
 *
 * Fonte: o mesmo kardex do SavWin da aba Produtos parados (rota /savwin/kardex, com a sessão
 * SavWin do usuário; fica 30 min guardado no servidor). O kardex é buscado de "Compra de" até hoje:
 *   QTDE SALDO ANTERIOR   = saldo do produto na loja no dia "Compra de" (antes do período)
 *   QTDE COMPRAS NO PERIODO = compras com data entre "Compra de" e "até"
 *   QTDE VENDAS NO PERIODO  = vendas − devoluções com data entre "Compra de" e "até"
 *   DIAS 1A COMPRA ATE 1A VENDA = da 1ª compra do período até a 1ª venda depois dela
 *
 * Classificação (base do sistema de compras): cada compra abre um ciclo; "Dias após a compra"
 * (padrão 45) conta as peças vendidas da compra até N dias depois (ou até a véspera da compra
 * seguinte). Best seller e categoria valem para a ÚLTIMA compra do período (o ciclo atual);
 * o histórico e o alerta mostram quando um ciclo anterior vendeu e a última compra parou.
 *   BEST SELLER = vendeu pelo menos 1 peça dentro do prazo
 *   CATEGORIA   = 🥉 Bronze (1 peça) · 🥈 Prata (2) · 🥇 Ouro (3 ou mais) — faixas editáveis
 *   Sem venda e o prazo ainda não acabou = ⏳ aguardando.
 */
const rq = { base: null, desdeCarregado: '', carregando: false, lojasSel: null, quando: '', info: null, t0: 0,
  dias: 45, faixas: [1, 2, 3], categoria: '' };
const RQ_CATS = ['🥉 Bronze', '🥈 Prata', '🥇 Ouro'];
const RQ_SEM = '— sem venda no prazo';
const RQ_ALERTA_PAROU = '⚠️ vendeu antes, última compra parada';

/** Ciclos de compra: [{ data, qtd, vendido, limite, completo, falta, dias, cat }]. */
function rqCiclos(compras, vendas) {
  const porDia = [];
  compras.forEach(([d, q]) => { const u = porDia[porDia.length - 1]; if (u && u.data === d) u.qtd += Number(q) || 0; else porDia.push({ data: d, qtd: Number(q) || 0 }); });
  const n = Math.max(1, Number(rq.dias) || 45), hoje = rqHoje();
  return porDia.map((c, i) => {
    const prox = porDia[i + 1];
    const fimPrazo = rqSomaDias(c.data, n);
    const limite = prox && rqSomaDias(prox.data, -1) < fimPrazo ? rqSomaDias(prox.data, -1) : fimPrazo;
    const vendido = Math.max(0, vendas.filter(([d]) => d >= c.data && d <= limite).reduce((t, v) => t + (Number(v[1]) || 0), 0));
    // vendido no ciclo inteiro (até a véspera da compra seguinte ou hoje), para mostrar o que saiu depois do prazo
    const fimCiclo = prox ? rqSomaDias(prox.data, -1) : hoje;
    const total = Math.max(0, vendas.filter(([d]) => d >= c.data && d <= fimCiclo).reduce((t, v) => t + (Number(v[1]) || 0), 0));
    const completo = !!prox || hoje > fimPrazo;
    return { ...c, limite, vendido, depois: Math.max(0, total - vendido), completo, falta: completo ? 0 : rqDiasEntre(hoje, fimPrazo), dias: rqDiasEntre(c.data, limite < hoje ? limite : hoje), cat: rqCategoria(vendido) };
  });
}
function rqSomaDias(iso, n) { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return rqISO(d); }
const rqHoje = () => rqISO(new Date());
/** Categoria pela quantidade vendida no prazo. */
function rqCategoria(qtd) {
  const [b, p, o] = rq.faixas.map(v => Math.max(0, Number(v) || 0));
  return qtd >= o ? RQ_CATS[2] : qtd >= p ? RQ_CATS[1] : qtd >= b && qtd > 0 ? RQ_CATS[0] : '';
}
const rqGrade = new GradeExcel('rqGrade', { nomeArquivo: 're_compra', porPagina: 300, colunasFlex: true,
  extra: { PRODUTO: l => (typeof ppIcones === 'function' ? ppIcones(l.PRODUTO, l.GRIFE, l['CUSTO UNIT ULTIMA COMPRA']) : '') } });
const rqEl = id => document.getElementById(id);
const rqISO = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const rqBR = iso => (iso ? iso.split('-').reverse().join('/') : '');
const rqDiasEntre = (a, b) => (a && b ? Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 864e5) : '');
const rqN = v => Number(v || 0).toLocaleString('pt-BR', { maximumFractionDigits: 0 });
const rqArred = v => Math.round((Number(v) || 0) * 100) / 100;

function rqStatus(html) { const el = rqEl('rqStatus'); if (el) { el.innerHTML = html || ''; el.style.display = html ? '' : 'none'; } }
const rqDe = () => (rqEl('rqCompraDe') || {}).value || '';
const rqAte = () => (rqEl('rqCompraAte') || {}).value || rqISO(new Date());
const rqLojasDoUsuario = () => (typeof ppLojasDoUsuario === 'function' ? ppLojasDoUsuario() : []);
const rqNomeLoja = l => (typeof ppNomeLoja === 'function' ? ppNomeLoja(l) : `Loja ${l}`);

function rqDataPadrao() {
  const de = rqEl('rqCompraDe'), ate = rqEl('rqCompraAte');
  const dias = n => { const d = new Date(); d.setDate(d.getDate() - n); return rqISO(d); };
  if (de && !de.value) de.value = (rqEl('ppCompraDe') || {}).value || dias(90);
  if (ate && !ate.value) ate.value = dias(0);
}

// ------------------------------------------------------------ lojas (marcar / desmarcar)
function rqDesenharLojas() {
  const todas = rqLojasDoUsuario();
  if (!rq.lojasSel) rq.lojasSel = new Set(todas);
  const lista = rqEl('rqListaLojas');
  if (lista) lista.innerHTML = todas.map(l => `<label class="tv-item">
      <input type="checkbox" value="${escHTML(l)}" ${rq.lojasSel.has(l) ? 'checked' : ''} onchange="rqMarcarLoja(this)">
      <span>${escHTML(rqNomeLoja(l))}</span>
      <button type="button" class="tv-link pp-so" onclick="rqSoLoja('${escHTML(l)}')">só esta</button></label>`).join('') || '<p class="tv-nota">Nenhuma loja liberada.</p>';
  const n = rq.lojasSel.size, res = document.querySelector('#rqBtnLojas .pp-lojas-resumo');
  if (res) res.textContent = !n ? 'Nenhuma' : n === todas.length ? `Todas (${n})` : n <= 3 ? [...rq.lojasSel].sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true })).join(', ') : `${n} de ${todas.length} lojas`;
  rqEl('rqBtnLojas')?.classList.toggle('tv-filtrando', n > 0 && n < todas.length);
}
function rqAbrirLojas(e) {
  if (e) e.stopPropagation();
  const p = rqEl('rqPainelLojas');
  if (!p) return;
  const abrir = p.style.display === 'none';
  p.style.display = abrir ? '' : 'none';
  if (abrir) { rqDesenharLojas(); setTimeout(() => document.addEventListener('click', () => { p.style.display = 'none'; }, { once: true }), 0); }
}
function rqMarcarLoja(cb) { if (cb.checked) rq.lojasSel.add(cb.value); else rq.lojasSel.delete(cb.value); rqDesenharLojas(); rqDesenhar(); }
function rqMarcarLojas(marcar) { rq.lojasSel = new Set(marcar ? rqLojasDoUsuario() : []); rqDesenharLojas(); rqDesenhar(); }
function rqSoLoja(l) { rq.lojasSel = new Set([l]); rqDesenharLojas(); rqDesenhar(); const p = rqEl('rqPainelLojas'); if (p) p.style.display = 'none'; }

// ------------------------------------------------------------ carregar
function rqAoAbrir() {
  rqDataPadrao();
  rqDesenharLojas();
  if (rq.carregando) return;
  const velho = rq.recebidoEm && Date.now() - rq.recebidoEm > 30 * 60 * 1000;
  if (!rq.base || velho || rq.desdeCarregado !== rqDe()) rqCarregar(false); else rqDesenhar();
}
let rqTimer = null;
function rqMudouDe() {
  clearTimeout(rqTimer);
  rqTimer = setTimeout(() => { if (rqDe() && rqDe() !== rq.desdeCarregado) rqCarregar(false); else rqDesenhar(); }, 800);
}

async function rqCarregar(atualizar) {
  if (rq.carregando) return;
  const desde = rqDe(), lojas = rqLojasDoUsuario();
  if (!desde) return rqStatus('Informe a data em "Compra de".');
  if (!lojas.length) return rqStatus('⚠️ Nenhuma loja liberada para o seu usuário.');
  // a aba Produtos parados já buscou o mesmo período: aproveita
  if (!atualizar && typeof pp !== 'undefined' && pp.base && pp.desdeCarregado === desde && pp.base.some(r => Array.isArray(r.compras))) {
    rq.base = pp.base; rq.desdeCarregado = desde; rq.quando = pp.quando; rq.info = pp.info; rq.recebidoEm = pp.recebidoEm;
    return rqDesenhar();
  }
  rq.carregando = true;
  const bt = rqEl('rqBtnAtualizar');
  if (bt) { bt.disabled = true; bt.textContent = '⏳ Buscando…'; }
  rq.t0 = Date.now();
  const passo = () => rqStatus(`⏳ Buscando no kardex do SavWin desde ${rqBR(desde)}… ${Math.round((Date.now() - rq.t0) / 1000)} s
    <small>Pode continuar usando o BI nas outras abas. Um ano inteiro leva cerca de 1 minuto; depois fica guardado por 30 min.</small>`);
  const timer = setInterval(passo, 1000);
  passo();
  try {
    let forcar = atualizar === true, corpo;
    const limite = Date.now() + 15 * 60 * 1000;
    while (true) {
      const resp = await fetchAutenticado('/savwin/kardex', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ LOJAS: lojas.join(','), DESDE: desde, ATUALIZAR: forcar })
      });
      forcar = false;
      corpo = await resp.json().catch(() => ({}));
      if (resp.status === 202) {
        if (Date.now() > limite) throw new Error('O kardex do SavWin passou de 15 minutos sem responder. Tente um período menor.');
        await new Promise(r => setTimeout(r, 3000));
        continue;
      }
      if (resp.status === 409) throw new Error((corpo.error || 'O BI não está conectado ao SavWin.') + ' Configure em 👤 seu menu › 🔌 Conexão SavWin.');
      if (!resp.ok) throw new Error(corpo.error || `Erro ${resp.status} ao buscar o kardex`);
      break;
    }
    rq.base = (corpo.linhas || []).map(r => ({ ...r, loja: String(r.loja) }));
    rq.info = { movimentos: corpo.movimentos, segundos: corpo.segundos };
    rq.quando = corpo.quando || '';
    rq.recebidoEm = Date.now();
    rq.desdeCarregado = desde;
    rqStatus('');
    rqDesenhar();
  } catch (e) {
    rqStatus(`⚠️ ${escHTML(e.message)}`);
  } finally {
    clearInterval(timer);
    rq.carregando = false;
    if (bt) { bt.disabled = false; bt.textContent = '🔄 Atualizar'; }
    // a data "Compra de" mudou enquanto buscava: busca de novo com a data nova
    if (rq.base && rqDe() && rqDe() !== rq.desdeCarregado) setTimeout(() => rqCarregar(false), 0);
  }
}

// ------------------------------------------------------------ montar a grade
/** Uma linha por loja × produto comprado no período. */
function rqLinhas() {
  const de = rqDe(), ate = rqAte();
  const dentro = d => d && d >= de && d <= ate;
  return (rq.base || []).filter(r => !rq.lojasSel || rq.lojasSel.has(String(r.loja))).map(r => {
    const compras = Array.isArray(r.compras) ? r.compras.filter(([d]) => dentro(d))
      : (dentro(r.compra1) ? [[r.compra1, r.qtdComprada, r.custoCompra]] : []);   // busca antiga, sem a lista de compras
    const qtdCompras = compras.reduce((t, c) => t + (Number(c[1]) || 0), 0);
    if (!compras.length) return null;
    const vendas = (Array.isArray(r.vendas) ? r.vendas : []).filter(([d]) => dentro(d));
    const qtdVendas = vendas.reduce((t, v) => t + (Number(v[1]) || 0), 0);
    const compra1 = compras[0][0], compraUlt = compras[compras.length - 1][0];
    const custoUlt = Number(compras[compras.length - 1][2]) || r.custoCompra || 0;
    const venda1 = (vendas.find(([d, q]) => d >= compra1 && q > 0) || [])[0] || '';
    // ciclos: cada compra (mesmo dia = uma compra) abre um ciclo. Vendas do ciclo = da compra até N dias
    // depois, ou até a véspera da compra seguinte (o que vier antes). A classificação vale para o ÚLTIMO ciclo.
    const ciclos = rqCiclos(compras, Array.isArray(r.vendas) ? r.vendas : []);
    const atual = ciclos[ciclos.length - 1], primeiro = ciclos[0];
    const noPrazo = atual.vendido;
    const categoria = atual.cat || (atual.falta > 0 ? `⏳ aguardando (faltam ${atual.falta} d)` : RQ_SEM);
    const comVenda = ciclos.filter(c => c.vendido > 0).length;
    const antesVendeu = ciclos.slice(0, -1).some(c => c.vendido > 0);
    const alerta = ciclos.length > 1 && antesVendeu && !atual.vendido && atual.completo ? RQ_ALERTA_PAROU
      : ciclos.length > 1 && antesVendeu && !atual.vendido ? '⏳ vendeu antes, última compra ainda no prazo'
      : ciclos.length > 1 && !antesVendeu && atual.vendido ? '↗️ só vendeu na última compra' : '';
    const vendaUlt = (vendas.filter(([, q]) => q > 0).pop() || [])[0] || '';
    return {
      LOJA: r.loja, FORNECEDOR: r.fornecedor || '', LINHA: r.linha || '', GRIFE: r.grife || '', CODIGO: r.codigo, PRODUTO: r.produto,
      'BEST SELLER': noPrazo > 0 ? '⭐ Best seller' : '', CATEGORIA: categoria, 'QTDE VENDIDA NO PRAZO': rqArred(noPrazo),
      'DATA COMPRA DO CICLO': rqBR(atual.data), 'QTDE COMPRADA NO CICLO': rqArred(atual.qtd), 'DIAS DO CICLO': atual.dias,
      ALERTA: alerta, 'CICLOS COM VENDA': `${comVenda} de ${ciclos.length}`,
      'CATEGORIA 1A COMPRA': ciclos.length > 1 ? (primeiro.cat || RQ_SEM) : '',
      'HISTORICO DOS CICLOS': ciclos.map(c => `${rqBR(c.data).slice(0, 5)}: ${rqN(c.qtd)}→${rqN(c.vendido)}${c.depois ? ` (+${rqN(c.depois)} após ${Math.max(1, Number(rq.dias) || 45)} d)` : ''}`).join(' · '),
      'QTDE SALDO ANTERIOR': rqArred(r.saldoAnterior ?? r.estoqueAntes ?? 0),
      'QTDE COMPRAS NO PERIODO': rqArred(qtdCompras),
      'QTDE VENDAS NO PERIODO': rqArred(qtdVendas),
      'QTDE SALDO HOJE': rqArred(r.saldo),
      'DATA 1A COMPRA': rqBR(compra1), 'DATA ULTIMA COMPRA': rqBR(compraUlt),
      'DATA 1A VENDA': rqBR(venda1), 'DATA ULTIMA VENDA': rqBR(vendaUlt),
      'DIAS 1A COMPRA ATE 1A VENDA': venda1 ? rqDiasEntre(compra1, venda1) : '',
      'DIAS ULTIMA COMPRA ATE ULTIMA VENDA': vendaUlt && vendaUlt >= compraUlt ? rqDiasEntre(compraUlt, vendaUlt) : '',
      'QTDE COMPRAS (NOTAS)': compras.length, NOTA: r.nota || '',
      'CUSTO UNIT ULTIMA COMPRA': rqArred(custoUlt), 'CUSTO MEDIO': rqArred(r.precoMedio)
    };
  }).filter(Boolean);
}

/** Opções de fornecedor, linha e grife (do que está nas lojas escolhidas). */
function rqOpcoes(linhas) {
  [['rqFornecedor', 'FORNECEDOR', 'Todos os fornecedores'], ['rqLinha', 'LINHA', 'Todas as linhas'], ['rqGrife', 'GRIFE', 'Todas as grifes']].forEach(([id, campo, todos]) => {
    const sel = rqEl(id);
    if (!sel) return;
    const atual = sel.value;
    const vals = [...new Set(linhas.map(l => l[campo]).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
    sel.innerHTML = `<option value="">${todos}</option>` + vals.map(v => `<option value="${escHTML(v)}">${escHTML(v)}</option>`).join('');
    sel.value = vals.includes(atual) ? atual : '';
  });
}

function rqDesenhar() {
  if (!rq.base) return;
  // a grade só vale para o período que o kardex buscou (saldo anterior é o do dia "Compra de"): se mudou, busca de novo
  if (rqDe() && rq.desdeCarregado && rqDe() !== rq.desdeCarregado) {
    if (!rq.carregando) rqCarregar(false);
    return;
  }
  const todas = rqLinhas();
  rqOpcoes(todas);
  const f = { FORNECEDOR: rqEl('rqFornecedor')?.value || '', LINHA: rqEl('rqLinha')?.value || '', GRIFE: rqEl('rqGrife')?.value || '' };
  rqDesenharClassificacao(todas.filter(l => Object.entries(f).every(([k, v]) => !v || l[k] === v)));
  const linhas = todas.filter(l => Object.entries(f).every(([k, v]) => !v || l[k] === v))
    .filter(l => !rq.categoria || (rq.categoria === 'best' ? l['BEST SELLER'] : rq.categoria === 'aguardando' ? /aguardando/.test(l.CATEGORIA) : rq.categoria === 'parou' ? l.ALERTA === RQ_ALERTA_PAROU : l.CATEGORIA === rq.categoria))
    .sort((a, b) => String(a.LOJA).localeCompare(String(b.LOJA), 'pt-BR', { numeric: true }) || a.GRIFE.localeCompare(b.GRIFE) || String(a.PRODUTO).localeCompare(String(b.PRODUTO)));
  const soma = k => linhas.reduce((t, l) => t + (Number(l[k]) || 0), 0);
  const info = rqEl('rqInfo');
  if (info) info.textContent = `compras de ${rqBR(rqDe())} a ${rqBR(rqAte())} · kardex desde ${rqBR(rq.desdeCarregado)}` + (rq.quando ? ` · kardex de ${new Date(rq.quando).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}` : '') + (rq.info && rq.info.movimentos ? ` · ${rqN(rq.info.movimentos)} movimentos` : '');
  const res = rqEl('rqResumo');
  if (res) res.innerHTML = `<b>${rqN(linhas.length)}</b> produtos · saldo anterior <b>${rqN(soma('QTDE SALDO ANTERIOR'))}</b> · compras <b>${rqN(soma('QTDE COMPRAS NO PERIODO'))}</b> · vendas <b>${rqN(soma('QTDE VENDAS NO PERIODO'))}</b> · saldo hoje <b>${rqN(soma('QTDE SALDO HOJE'))}</b> peças`;
  rqGrade.op.primeiras = ['LOJA', 'FORNECEDOR', 'LINHA', 'GRIFE', 'CODIGO', 'PRODUTO', 'BEST SELLER', 'CATEGORIA', 'QTDE VENDIDA NO PRAZO', 'ALERTA', 'CICLOS COM VENDA', 'HISTORICO DOS CICLOS', 'DATA COMPRA DO CICLO', 'QTDE COMPRADA NO CICLO', 'QTDE SALDO ANTERIOR', 'QTDE COMPRAS NO PERIODO', 'QTDE VENDAS NO PERIODO', 'QTDE SALDO HOJE'];
  rqGrade.definir(linhas);
}

// ------------------------------------------------------------ classificação (best seller e categoria)
function rqDesenharClassificacao(linhas) {
  const caixa = rqEl('rqClassificacao');
  if (!caixa) return;
  const n = f => linhas.filter(f).length;
  const chips = [
    ['', 'Todos', linhas.length],
    ['best', '⭐ Best seller', n(l => l['BEST SELLER'])],
    ...RQ_CATS.map(c => [c, c, n(l => l.CATEGORIA === c)]),
    [RQ_SEM, '— Sem venda', n(l => l.CATEGORIA === RQ_SEM)],
    ['aguardando', '⏳ Aguardando', n(l => /aguardando/.test(l.CATEGORIA))],
    ['parou', '⚠️ Vendeu antes, parou', n(l => l.ALERTA === RQ_ALERTA_PAROU)]
  ];
  const ativo = document.activeElement && caixa.contains(document.activeElement) ? document.activeElement.id : '';
  caixa.innerHTML = `
    <div class="rq-params">
      <label>Dias após a compra <input type="number" id="rqDias" min="1" max="365" value="${escHTML(rq.dias)}" onchange="rq.dias=this.value; rqDesenhar()"></label>
      <span class="rq-sep">Categoria pelas peças vendidas no prazo:</span>
      ${RQ_CATS.map((c, i) => `<label>${c} a partir de <input type="number" id="rqFaixa${i}" min="1" max="99" value="${escHTML(rq.faixas[i])}" onchange="rq.faixas[${i}]=this.value; rqDesenhar()"> ${i === 2 ? 'ou mais' : ''}</label>`).join('')}
    </div>
    <div class="rq-chips" role="group" aria-label="Filtrar por categoria">${chips.map(([v, t, q]) => `<button type="button" class="${rq.categoria === v ? 'ativo' : ''}" onclick="rq.categoria=${escHTML(JSON.stringify(v))}; rqDesenhar()">${t} <b>${rqN(q)}</b></button>`).join('')}</div>
    <p class="cm-nota">Cada compra abre um <b>ciclo</b>: conta as peças vendidas da compra até <b>${escHTML(rq.dias)} dias</b> depois (ou até a compra seguinte, se vier antes). <b>Best seller</b> e <b>categoria</b> valem para a <b>última compra</b> do período; o histórico mostra os ciclos anteriores (data: comprou→vendeu). <b>⚠️ Vendeu antes, parou</b> = um ciclo anterior vendeu, mas a última compra não vendeu nada no prazo. Sem venda e prazo correndo = <b>aguardando</b>.</p>`;
  if (ativo) rqEl(ativo)?.focus();
}
