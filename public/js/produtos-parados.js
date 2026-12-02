/**
 * Aba 🧊 Produtos parados.
 *
 * Fonte: /consultaestoque (SavWin EstoqueAnaliticoGrid · estoque de HOJE por loja e produto,
 * com data da última venda e da última compra). O servidor guarda 30 min em cache.
 *
 * Parado = tem estoque hoje e NÃO vendeu desde a data escolhida (última venda antes dela
 * ou nunca vendeu). Opcional: só o que foi comprado antes da data (ignora o que chegou depois).
 * Duas visões na grade padrão: por loja × tipo × grife (resumo) e por produto.
 */
const pp = { base: null, quando: '', carregando: false, visao: 'resumo', lojaEscolhida: false };
const ppGrade = new GradeExcel('ppGrade', { nomeArquivo: 'produtos_parados', porPagina: 300 });

const ppISO = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const ppBR = iso => iso ? iso.split('-').reverse().join('/') : '';
const ppDias = iso => iso ? Math.max(0, Math.round((Date.now() - new Date(iso + 'T12:00:00').getTime()) / 864e5)) : null;
const ppR = v => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const ppN = v => Number(v || 0).toLocaleString('pt-BR', { maximumFractionDigits: 0 });

function ppStatus(html) { const el = document.getElementById('ppStatus'); if (el) { el.innerHTML = html || ''; el.style.display = html ? '' : 'none'; } }

function ppLojas() {
  if (typeof cmvLojas === 'function') return cmvLojas();
  const c = typeof ultimaConsultaBI !== 'undefined' && ultimaConsultaBI ? ultimaConsultaBI.lojas : '';
  return String(c || '').split(/[,;\s]+/).map(x => x.replace(/\D/g, '')).filter(Boolean);
}

function ppDataPadrao() {
  const el = document.getElementById('ppDesde');
  if (el && !el.value) { const d = new Date(); d.setDate(d.getDate() - 180); el.value = ppISO(d); }
}

/**
 * Ao abrir a aba: carrega uma vez o estoque de TODAS as lojas do usuário (a SavWin devolve
 * todas de qualquer jeito); a loja escolhida no seletor só filtra a tela, na hora.
 * Se a consulta do BI tiver uma loja só, ela já vem escolhida.
 */
function ppAoAbrir() {
  ppDataPadrao();
  const consulta = ppLojas();
  const sel = document.getElementById('ppLoja');
  if (sel && !pp.lojaEscolhida && consulta.length === 1) sel.dataset.querer = consulta[0];
  if (pp.carregando) return;
  if (!pp.base) ppCarregar(false); else { ppMontarLojas(); ppDesenhar(); }
}

async function ppCarregar(atualizar) {
  if (pp.carregando) return;
  pp.carregando = true;
  const bt = document.getElementById('ppBtnAtualizar');
  if (bt) { bt.disabled = true; bt.textContent = '⏳ Buscando…'; }
  const t0 = Date.now();
  const timer = setInterval(() => ppStatus(`⏳ Buscando o estoque de todas as lojas na SavWin… ${Math.round((Date.now() - t0) / 1000)} s <small>(a primeira vez pode levar alguns minutos; depois fica guardado por 30 min)</small>`), 1000);
  ppStatus('⏳ Buscando o estoque na SavWin…');
  try {
    let forcar = atualizar === true, corpo;
    const limite = Date.now() + 20 * 60 * 1000;
    while (true) {
      const resp = await fetchAutenticado('/consultaestoque', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ LOJAS: '', ATUALIZAR: forcar, ORIGEM: 'parados' })   // todas as lojas liberadas ao usuário
      });
      forcar = false;
      corpo = await resp.json().catch(() => ({}));
      if (resp.status === 202) {
        if (Date.now() > limite) throw new Error('A SavWin passou de 20 minutos sem responder. Tente de novo mais tarde.');
        await new Promise(r => setTimeout(r, 4000));
        continue;
      }
      if (!resp.ok) throw new Error(corpo.error || `Erro ${resp.status} ao buscar o estoque`);
      break;
    }
    const c = {}; (corpo.colunas || []).forEach((n, i) => { c[n] = i; });
    const dic = corpo.dic || {};
    pp.base = (corpo.linhas || []).map(l => ({
      loja: String(l[c.loja]), seq: String(l[c.seq] || ''), matid: String(l[c.matid] || ''),
      produto: (dic.produto || [])[l[c.produto]] || '', fornecedor: (dic.fornecedor || [])[l[c.fornecedor]] || '',
      tipo: (dic.tipo || [])[l[c.tipo]] || '', grife: (dic.grife || [])[l[c.grife]] || '',
      estoque: Number(l[c.estoque]) || 0, custoUnit: Number(l[c.custoUnit]) || 0, custo: Number(l[c.custoTotal]) || 0,
      ultVenda: l[c.ultVenda] || '', ultCompra: l[c.ultCompra] || ''
    }));
    pp.quando = corpo.quando || '';
    ppStatus('');
    ppMontarLojas();
    ppMontarTipos();
    ppDesenhar();
  } catch (e) {
    ppStatus(`⚠️ ${escHTML(e.message)}`);
  } finally {
    clearInterval(timer);
    pp.carregando = false;
    if (bt) { bt.disabled = false; bt.textContent = '🔄 Atualizar estoque'; }
  }
}

function ppNomeLoja(id) {
  const l = (typeof lojasDisponiveis !== 'undefined' ? lojasDisponiveis : []).find(x => String(x.id) === String(id));
  const nome = l ? String(l.nome || '').replace(/^0*\d+\s*[-–]?\s*/, '').trim() : '';
  return nome ? `${id} · ${nome}` : `Loja ${id}`;
}
function ppMontarLojas() {
  const sel = document.getElementById('ppLoja');
  if (!sel || !pp.base) return;
  const atual = sel.dataset.querer || sel.value;
  delete sel.dataset.querer;
  const lojas = [...new Set(pp.base.map(r => r.loja))].sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }));
  sel.innerHTML = `<option value="">Todas as minhas lojas (${lojas.length})</option>` + lojas.map(l => `<option value="${escHTML(l)}">${escHTML(ppNomeLoja(l))}</option>`).join('');
  sel.value = lojas.includes(atual) ? atual : '';
  if (!sel.dataset.ligado) { sel.dataset.ligado = '1'; sel.addEventListener('change', () => { pp.lojaEscolhida = true; }); }
}

function ppMontarTipos() {
  const sel = document.getElementById('ppTipo');
  if (!sel || !pp.base) return;
  const atual = sel.value;
  const tipos = [...new Set(pp.base.map(r => r.tipo || '(sem tipo)'))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  sel.innerHTML = '<option value="">Todos os tipos</option>' + tipos.map(t => `<option value="${escHTML(t)}">${escHTML(t)}</option>`).join('');
  if (tipos.includes(atual)) sel.value = atual;
}

/** Filtra o estoque pelos critérios da tela. */
function ppParados() {
  const desde = (document.getElementById('ppDesde') || {}).value || '';
  const soComprados = !!(document.getElementById('ppSoComprados') || {}).checked;
  const tipo = (document.getElementById('ppTipo') || {}).value || '';
  const loja = (document.getElementById('ppLoja') || {}).value || '';
  return (pp.base || []).filter(r =>
    r.estoque > 0 &&
    (!loja || r.loja === loja) &&
    (!tipo || (r.tipo || '(sem tipo)') === tipo) &&
    (!r.ultVenda || r.ultVenda < desde) &&
    (!soComprados || !r.ultCompra || r.ultCompra < desde));
}

function ppDesenhar() {
  if (!pp.base) return;
  const desde = (document.getElementById('ppDesde') || {}).value || '';
  const lista = ppParados();
  const tipo = (document.getElementById('ppTipo') || {}).value || '';
  const loja = (document.getElementById('ppLoja') || {}).value || '';
  const universo = pp.base.filter(r => r.estoque > 0 && (!loja || r.loja === loja) && (!tipo || (r.tipo || '(sem tipo)') === tipo));
  const custoTotalEstoque = universo.reduce((t, r) => t + r.custo, 0);
  const pecas = lista.reduce((t, r) => t + r.estoque, 0);
  const custo = lista.reduce((t, r) => t + r.custo, 0);
  const nunca = lista.filter(r => !r.ultVenda);
  const semCusto = lista.filter(r => !r.custoUnit).reduce((t, r) => t + r.estoque, 0);
  const quando = pp.quando ? new Date(pp.quando).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
  document.getElementById('ppInfo').textContent = `estoque de hoje${quando ? ' · atualizado ' + quando : ''} · ${new Set(lista.map(r => r.loja)).size} loja(s)`;
  document.getElementById('ppCards').innerHTML = [
    ['Produtos parados', ppN(lista.length), `sem venda desde ${ppBR(desde)}`, ''],
    ['Peças', ppN(pecas), `de ${ppN(universo.reduce((t, r) => t + r.estoque, 0))} em estoque`, ''],
    ['Custo parado', ppR(custo), custoTotalEstoque ? `${(custo / custoTotalEstoque * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}% do estoque (custo)` : '', 'destaque'],
    ['Nunca vendeu', ppN(nunca.length), `${ppN(nunca.reduce((t, r) => t + r.estoque, 0))} peças · ${ppR(nunca.reduce((t, r) => t + r.custo, 0))}`, ''],
    ['Sem custo no SavWin', ppN(semCusto), 'peças: o custo parado fica menor que o real', semCusto ? 'cmv-atencao' : '']
  ].map(([t, v, s, cl]) => `<div class="cm-card ${cl}"><span>${t}</span><b>${v}</b><small>${s}</small></div>`).join('');

  if (pp.visao === 'produto') {
    ppGrade.op.nomeArquivo = 'produtos_parados';
    ppGrade.op.primeiras = ['LOJA', 'TIPO', 'GRIFE', 'PRODUTO'];
    ppGrade.definir(lista.map(r => ({
      LOJA: r.loja, TIPO: r.tipo, GRIFE: r.grife, FORNECEDOR: r.fornecedor, PRODUTO: r.produto, SEQUENCIAL: r.seq,
      'QTDE ESTOQUE': r.estoque, 'CUSTO MEDIO UNIT': r.custoUnit, 'CUSTO TOTAL': r.custo,
      'ULTIMA COMPRA': ppBR(r.ultCompra), 'DIAS DESDE A COMPRA': ppDias(r.ultCompra) ?? '',
      'ULTIMA VENDA': ppBR(r.ultVenda), 'DIAS SEM VENDER': ppDias(r.ultVenda) ?? '',
      SITUACAO: r.ultVenda ? 'parado' : 'nunca vendeu'
    })).sort((a, b) => a.LOJA.localeCompare(b.LOJA, 'pt-BR', { numeric: true }) || b['CUSTO TOTAL'] - a['CUSTO TOTAL']));
  } else {
    const g = new Map();
    lista.forEach(r => {
      const k = [r.loja, r.tipo, r.grife].join('|');
      const x = g.get(k) || { LOJA: r.loja, TIPO: r.tipo || '—', GRIFE: r.grife || '—', _prod: 0, _pecas: 0, _custo: 0, _nunca: 0, _compraMin: '', _compraMax: '', _diasVenda: [] };
      x._prod++; x._pecas += r.estoque; x._custo += r.custo; if (!r.ultVenda) x._nunca++;
      if (r.ultCompra && (!x._compraMin || r.ultCompra < x._compraMin)) x._compraMin = r.ultCompra;
      if (r.ultCompra && (!x._compraMax || r.ultCompra > x._compraMax)) x._compraMax = r.ultCompra;
      if (r.ultVenda) x._diasVenda.push(ppDias(r.ultVenda));
      g.set(k, x);
    });
    ppGrade.op.nomeArquivo = 'produtos_parados_resumo';
    ppGrade.op.primeiras = ['LOJA', 'TIPO', 'GRIFE'];
    ppGrade.definir([...g.values()].map(x => ({
      LOJA: x.LOJA, TIPO: x.TIPO, GRIFE: x.GRIFE, 'QTDE PRODUTOS': x._prod, 'QTDE PECAS': Math.round(x._pecas * 1000) / 1000,
      'CUSTO TOTAL': Math.round(x._custo * 100) / 100, 'QTDE NUNCA VENDEU': x._nunca,
      'COMPRA MAIS ANTIGA': ppBR(x._compraMin), 'COMPRA MAIS RECENTE': ppBR(x._compraMax),
      'MEDIA DIAS SEM VENDER': x._diasVenda.length ? Math.round(x._diasVenda.reduce((a, b) => a + b, 0) / x._diasVenda.length) : ''
    })).sort((a, b) => a.LOJA.localeCompare(b.LOJA, 'pt-BR', { numeric: true }) || b['CUSTO TOTAL'] - a['CUSTO TOTAL']));
  }
  document.querySelectorAll('#ppVisao button').forEach(b => b.classList.toggle('ativo', b.dataset.v === pp.visao));
}

function ppEscolherVisao(v) { pp.visao = v; ppDesenhar(); }
