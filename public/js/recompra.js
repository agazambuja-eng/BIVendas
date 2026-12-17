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
 */
const rq = { base: null, desdeCarregado: '', carregando: false, lojasSel: null, quando: '', info: null, t0: 0 };
const rqGrade = new GradeExcel('rqGrade', { nomeArquivo: 're_compra', porPagina: 300,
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
    const vendaUlt = (vendas.filter(([, q]) => q > 0).pop() || [])[0] || '';
    return {
      LOJA: r.loja, FORNECEDOR: r.fornecedor || '', LINHA: r.linha || '', GRIFE: r.grife || '', CODIGO: r.codigo, PRODUTO: r.produto,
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
  const todas = rqLinhas();
  rqOpcoes(todas);
  const f = { FORNECEDOR: rqEl('rqFornecedor')?.value || '', LINHA: rqEl('rqLinha')?.value || '', GRIFE: rqEl('rqGrife')?.value || '' };
  const linhas = todas.filter(l => Object.entries(f).every(([k, v]) => !v || l[k] === v))
    .sort((a, b) => String(a.LOJA).localeCompare(String(b.LOJA), 'pt-BR', { numeric: true }) || a.GRIFE.localeCompare(b.GRIFE) || String(a.PRODUTO).localeCompare(String(b.PRODUTO)));
  const soma = k => linhas.reduce((t, l) => t + (Number(l[k]) || 0), 0);
  const info = rqEl('rqInfo');
  if (info) info.textContent = `compras de ${rqBR(rqDe())} a ${rqBR(rqAte())}` + (rq.quando ? ` · kardex de ${new Date(rq.quando).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}` : '') + (rq.info && rq.info.movimentos ? ` · ${rqN(rq.info.movimentos)} movimentos` : '');
  const res = rqEl('rqResumo');
  if (res) res.innerHTML = `<b>${rqN(linhas.length)}</b> produtos · saldo anterior <b>${rqN(soma('QTDE SALDO ANTERIOR'))}</b> · compras <b>${rqN(soma('QTDE COMPRAS NO PERIODO'))}</b> · vendas <b>${rqN(soma('QTDE VENDAS NO PERIODO'))}</b> · saldo hoje <b>${rqN(soma('QTDE SALDO HOJE'))}</b> peças`;
  rqGrade.op.primeiras = ['LOJA', 'FORNECEDOR', 'LINHA', 'GRIFE', 'CODIGO', 'PRODUTO', 'QTDE SALDO ANTERIOR', 'QTDE COMPRAS NO PERIODO', 'QTDE VENDAS NO PERIODO', 'QTDE SALDO HOJE'];
  rqGrade.definir(linhas);
}
