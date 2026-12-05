/**
 * Aba Avaliação de Produtos · "Lentes · fornecedor, família, grife e lente".
 *
 * 1º passo: RELATÓRIO para entender o que a API de vendas traz sobre lentes
 * (depois viram gráficos). Duas visões, as duas com a grade padrão (GradeExcel):
 *  - Resumo: uma linha por Loja × Fornecedor × Família × Grife × Lente, com pares,
 *    peças, valor, desconto, preço médio do par e nº de OS.
 *  - Itens da API: cada item de lente com TODAS as colunas que a API devolve.
 *
 * Card 2 · AGRUPADO POR PAR: cada OS vira "pares" = lente + tratamento + coloração da
 * mesma grife, com o valor somado (sem armação). O nome mostra o que foi somado:
 *   uma linha por lente (código), somando todos os pares dela:
 *   20001212 ZEISS ACABADA … (trat, cor) · 4 pares = 1 só lente + 1 só trat + 1 só cor + 1 trat e cor
 *
 * Lente = item que não é armação e cuja LINHA fala em lente, ou cuja grife/descrição
 * é de fabricante de lente. A caixa "outros itens" mostra também o resto (serviços,
 * acessórios…) para conferir se alguma lente ficou de fora.
 */
const LR_MARCAS_LENTE = /ZEISS|ESSILOR|VARILUX|CRIZAL|EYEZEN|TRANSITIONS|HOYA|SENSITY|KODAK|RODENSTOCK|SHAMIR|SOLA\b|OPTOTAL|TECNOLENS|POLICARBONATO|MULTIFOCAL|VISAO SIMPLES|BIFOCAL|ANTIRREFLEXO|BLUE ?CUT|AR\s/;
const LR_PECAS_POR_PAR = 2;

const lr = { visao: 'resumo', card: 'graficos', gBase: 'valor', gChart: null, todos: false, dados: [], campos: {}, camposExtra: {}, custoPorPeca: false };
const lrGrade = new GradeExcel('lrGrade', { nomeArquivo: 'lentes', porPagina: 300, primeiras: ['LOJA', 'FABRICANTE', 'FAMILIA', 'GRIFE', 'LENTE'] });

const lrTxt = t => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().trim();

/** Acha um campo do item da API pelo nome (sem depender de maiúsculas). */
function lrAcharCampo(chaves, regras) {
  for (const re of regras) { const k = chaves.find(c => re.test(c)); if (k) return k; }
  return null;
}

/** Valor útil do campo: "." / "-" / vazio contam como sem valor. */
const lrValor = v => { const s = String(v ?? '').trim(); return /^[.\-–—]*$/.test(s) ? '' : s; };

function lrEhLente(item, c) {
  const linha = c.linha ? item[c.linha] : '';
  if (typeof linhaDeArmacao === 'function' && linhaDeArmacao(linha)) return false;
  // tem fabricante de lente preenchido: é lente
  if (c.fabricanteLente && lrValor(item[c.fabricanteLente])) return true;
  const L = lrTxt(linha);
  if (/LENTE/.test(L)) return true;
  if (/ARMAC|SOLAR|OCULOS|SERVICO|ACESSORIO|ESTOJO|CORDAO|FLANELA|LIQUIDO|SPRAY|LENTE DE CONTATO/.test(L)) return false;
  const texto = lrTxt(`${c.grife ? item[c.grife] : ''} ${c.fornecedor ? item[c.fornecedor] : ''} ${c.descricao ? item[c.descricao] : item.DESCRICAO || ''}`);
  return LR_MARCAS_LENTE.test(texto + ' ');
}

const LR_RE_COR = /COLORA|COLORI|TINGI|TINTUR/;   // coloração, tingimento, "LENTE COLORIDA …"
const LR_RE_TRAT = /TRATAMENT|ANTI.?REFLEX|ANTIRRISCO|HIDROFOB|FILTRO|ENDURECIM/;
/**
 * Papel do item no par: 'lente', 'trat' (tratamento) ou 'cor' (coloração).
 * Lente tem FABRICANTELENTES preenchido; tratamento/coloração vêm sem fabricante,
 * com LINHA "TRATAMENTOS"/"COLORAÇÃO" (ou a descrição começando assim).
 */
function lrPapel(item, c) {
  if (c.fabricanteLente && lrValor(item[c.fabricanteLente])) return 'lente';
  const L = lrTxt(c.linha ? item[c.linha] : ''), D = lrTxt(c.descricao ? item[c.descricao] : item.DESCRICAO);
  // coloração antes de tratamento: "LENTE COLORIDA HOYA 1.60 VERDE" vem na linha de tratamentos
  if (LR_RE_COR.test(L) || (c.fabricanteLente ? LR_RE_COR.test(D) : /^COLOR|^TINGI|^LENTE COLORIDA/.test(D))) return 'cor';
  if (LR_RE_TRAT.test(L) || /^TRATAMENT/.test(D)) return 'trat';
  if (!c.fabricanteLente) return 'lente';
  return /LENTE/.test(L) ? 'lente' : (LR_RE_COR.test(D) ? 'cor' : LR_RE_TRAT.test(D) ? 'trat' : 'lente');
}

/** Chamado por produtos.js a cada consulta. */
function renderizarLentesRelatorio(dados, campos) {
  lr.dados = Array.isArray(dados) ? dados : [];
  lr.campos = campos || {};
  const chaves = [];
  lr.dados.slice(0, 300).forEach(l => Object.keys(l || {}).forEach(k => { if (!chaves.includes(k)) chaves.push(k); }));
  lr.camposExtra = {
    // FABRICANTELENTES é o fabricante da lente na API de vendas (vem "." nos itens que não são lente)
    fornecedor: lrAcharCampo(chaves, [/^FABRICANTELENTES?$/i, /FABRICANTE.?LENTE/i, /^FORNECEDOR$/i, /FORNECEDOR(?!.*COD)/i, /FABRICANTE/i, /LABORATORIO/i]),
    familia: lrAcharCampo(chaves, [/^FAMILIA$/i, /FAMILIA/i, /^SUBGRUPO$/i, /SUBGRUPO/i, /^GRUPO$/i, /TIPO.?LENTE/i, /^TIPO$/i, /CATEGORIA/i]),
    grife: campos.grife || lrAcharCampo(chaves, [/^GRIFE$/i, /^MARCA$/i]),
    linha: campos.linha || lrAcharCampo(chaves, [/^LINHA$/i]),
    descricao: campos.descricao || lrAcharCampo(chaves, [/^DESCRICAO$/i, /^PRODUTO$/i]),
    codigo: campos.codigo || lrAcharCampo(chaves, [/^CODIGO$/i]),
    // custo da lente na API de vendas (no print da Auditoria: coluna CUSTO, zerada nas armações)
    custo: lrAcharCampo(chaves, [/^CUSTO$/i, /^CUSTOPRODUTO$/i, /^VALORCUSTO/i, /^CUSTO(?!.*MEDIO)/i])
  };
  lr.camposExtra.fabricanteLente = lrAcharCampo(chaves, [/^FABRICANTELENTES?$/i, /FABRICANTE.?LENTE/i]);
  // a família não pode ser a mesma coluna da linha/grife (senão repete)
  if ([lr.camposExtra.linha, lr.camposExtra.grife].includes(lr.camposExtra.familia)) lr.camposExtra.familia = null;
  lrDesenhar();
}

function lrLoja(item) {
  const m = String(item.LOJANOME ?? item.CODIGOLOJA ?? item.LOJA ?? '').match(/^0*(\d+)/);
  return m ? m[1] : String(item.LOJA ?? '?');
}

function lrDesenhar() {
  document.querySelectorAll('#lrCards button').forEach(b => b.classList.toggle('ativo', b.dataset.c === lr.card));
  const vis = document.getElementById('lrVisao');
  if (vis) vis.style.visibility = lr.card === 'relatorio' ? '' : 'hidden';
  const chkTodos = document.querySelector('.lr-todos input[type=checkbox]');
  if (chkTodos) chkTodos.closest('label').style.display = lr.card === 'relatorio' ? '' : 'none';
  const ehGraf = lr.card === 'graficos';
  const caixaGraf = document.getElementById('lrGraficos'), topo = document.querySelector('#secaoLentesRel .lr-topo'), grade = document.getElementById('lrGrade');
  if (caixaGraf) caixaGraf.style.display = ehGraf ? '' : 'none';
  if (topo) topo.style.display = ehGraf ? 'none' : '';
  if (grade) grade.style.display = ehGraf ? 'none' : '';
  if (ehGraf) return typeof lrDesenharGraficos === 'function' ? lrDesenharGraficos() : undefined;
  if (lr.gChart) { lr.gChart.destroy(); lr.gChart = null; }
  if (lr.card === 'agrupado') return lrDesenharAgrupado();
  const c = { ...lr.camposExtra };
  const itens = lr.dados.filter(i => lr.todos ? !(typeof linhaDeArmacao === 'function' && linhaDeArmacao(c.linha ? i[c.linha] : '')) : lrEhLente(i, c));
  const num = v => (typeof parseNumeroBR === 'function' ? parseNumeroBR(v) : GradeExcel.numeroBR(v)) || 0;
  const val = (i, k) => (k ? lrValor(i[k]) : '') || '—';

  // subtítulo e campos usados
  const pares = itens.reduce((t, i) => t + num(i.QUANTIDADE) / LR_PECAS_POR_PAR, 0);
  const liq = itens.reduce((t, i) => t + num(i.LIQUIDOPRODUTO), 0);
  // custo e markup: só itens com custo preenchido entram na conta
  const custoDe = i => { if (!c.custo) return 0; const v = num(i[c.custo]); return lr.custoPorPeca ? v * num(i.QUANTIDADE) : v; };
  const comCusto = itens.filter(i => custoDe(i) > 0);
  const custoTot = comCusto.reduce((t, i) => t + custoDe(i), 0);
  const liqComCusto = comCusto.reduce((t, i) => t + num(i.LIQUIDOPRODUTO), 0);
  const fmt2 = v => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const sub = document.getElementById('subLentesRel');
  if (sub) sub.textContent = itens.length ? `${pares.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} pares · ${formatarMoedaBR(liq)} · ${itens.length.toLocaleString('pt-BR')} itens` : 'sem lentes na consulta';
  const info = document.getElementById('lrCampos');
  if (info) {
    const mostra = (rot, k) => `${rot}: ${k ? `<b>${escHTML(k)}</b>` : '<span class="lr-falta">não veio na API</span>'}`;
    info.innerHTML = `Campos da API → ${mostra('fabricante', c.fornecedor)} · ${mostra('família', c.familia)} · ${mostra('grife', c.grife)} · ${mostra('linha', c.linha)} · ${mostra('lente (descrição)', c.descricao)}
      <br>${c.custo ? `💲 Custo: <b>${escHTML(c.custo)}</b> · preenchido em <b>${comCusto.length.toLocaleString('pt-BR')}</b> de ${itens.length.toLocaleString('pt-BR')} itens de lente (${itens.length ? fmt2(comCusto.length / itens.length * 100) : '0,00'}%)${custoTot ? ` · custo ${formatarMoedaBR(custoTot)} · <b>markup ${fmt2(liqComCusto / custoTot)}</b> (líquido ÷ custo) · margem ${fmt2((1 - custoTot / liqComCusto) * 100)}%` : ''}` : '💲 Custo: <span class="lr-falta">não veio na API</span>'}
      <br><small>Quantidade em <b>pares</b> (a API conta peças: 2 lentes = 1 par). Na visão <b>Itens da API</b> aparecem todas as colunas que a API manda, para conferirmos o que dá para usar.</small>`;
  }

  if (lr.visao === 'itens') {
    lrGrade.op.primeiras = ['LOJANOME', 'LOJA', 'OS', 'DATA', c.fornecedor, c.familia, c.grife, c.linha, c.codigo, c.descricao].filter(Boolean);
    lrGrade.op.nomeArquivo = 'lentes_itens_api';
    lrGrade.definir(itens.map(i => {
      const o = { ...i }, cu = custoDe(i), lq = num(i.LIQUIDOPRODUTO);
      if (c.custo) { o['CUSTO CONSIDERADO'] = Math.round(cu * 100) / 100; o['MARKUP CALC MEDIO'] = cu > 0 ? Math.round(lq / cu * 100) / 100 : ''; }
      return o;
    }));
  } else {
    const grupos = new Map();
    itens.forEach(i => {
      const loja = lrLoja(i), forn = val(i, c.fornecedor), fam = val(i, c.familia), grife = val(i, c.grife), lente = val(i, c.descricao);
      const k = [loja, forn, fam, grife, lente].join('|');
      const g = grupos.get(k) || { LOJA: loja, FABRICANTE: forn, FAMILIA: fam, GRIFE: grife, LENTE: lente, LINHA: val(i, c.linha), _pecas: 0, _liq: 0, _bruto: 0, _desc: 0, _custo: 0, _liqC: 0, _semCusto: 0, _os: new Set() };
      g._pecas += num(i.QUANTIDADE); g._liq += num(i.LIQUIDOPRODUTO); g._bruto += num(i.VALORBRUTOPRODUTO); g._desc += num(i.DESCPRODUTO);
      const cu = custoDe(i);
      if (cu > 0) { g._custo += cu; g._liqC += num(i.LIQUIDOPRODUTO); } else g._semCusto++;
      if (i.OS) g._os.add(String(i.OS));
      grupos.set(k, g);
    });
    const linhas = [...grupos.values()].map(g => ({
      LOJA: g.LOJA, FABRICANTE: g.FABRICANTE, FAMILIA: g.FAMILIA, GRIFE: g.GRIFE, LENTE: g.LENTE, LINHA: g.LINHA,
      'QTDE PARES': Math.round(g._pecas / LR_PECAS_POR_PAR * 10) / 10,
      'QTDE PECAS': Math.round(g._pecas * 1000) / 1000,
      'VALOR BRUTO': Math.round(g._bruto * 100) / 100,
      'DESCONTO': Math.round(g._desc * 100) / 100,
      'VALOR LIQUIDO': Math.round(g._liq * 100) / 100,
      'PRECO MEDIO PAR': g._pecas ? Math.round(g._liq / (g._pecas / LR_PECAS_POR_PAR) * 100) / 100 : 0,
      ...(c.custo ? {
        'CUSTO': Math.round(g._custo * 100) / 100,
        'MARKUP MEDIO': g._custo > 0 ? Math.round(g._liqC / g._custo * 100) / 100 : '',
        'MARGEM %': g._liqC > 0 && g._custo > 0 ? Math.round((1 - g._custo / g._liqC) * 1000) / 10 : '',
        'QTDE ITENS SEM CUSTO': g._semCusto
      } : {}),
      'QTDE OS': g._os.size
    })).sort((a, b) => a.LOJA.localeCompare(b.LOJA, 'pt-BR', { numeric: true }) || b['VALOR LIQUIDO'] - a['VALOR LIQUIDO']);
    lrGrade.op.primeiras = ['LOJA', 'FABRICANTE', 'FAMILIA', 'GRIFE', 'LENTE'];
    lrGrade.op.nomeArquivo = 'lentes_resumo';
    lrGrade.definir(linhas);
  }
  document.querySelectorAll('#lrVisao button').forEach(b => b.classList.toggle('ativo', b.dataset.v === lr.visao));
}

function lrEscolherVisao(v) { lr.visao = v; lrDesenhar(); }
function lrEscolherCard(card) { lr.card = card; lrDesenhar(); }

/** Card 2: lente + tratamento + coloração de cada OS = 1 par, valor somado. */
/** Aviso dos itens sem fabricante que ficaram fora do agrupado/gráfico. */
function lrAvisoSemFab(semFab) {
  if (!semFab || !semFab.size) return '';
  const total = [...semFab.values()].reduce((a, b) => a + b, 0);
  const nomes = [...semFab.entries()].sort((a, b) => b[1] - a[1]).map(([d, n]) => `${d} (${n})`);
  return `<br><span class="lr-obs" title="${escHTML(nomes.join('\n'))}">⚠️ <b>${total} item(ns) sem fabricante não entram</b> (não são lente: ${escHTML(nomes.slice(0, 3).join(', '))}${nomes.length > 3 ? '…' : ''}). Aparecem no card Relatório.</span>`;
}

/** Calcula os pares (lente + trat + cor por OS) e as linhas do Agrupado. Usado também pelo gráfico. */
function lrCalcularAgrupado() {
  const c = { ...lr.camposExtra };
  const num = v => (typeof parseNumeroBR === 'function' ? parseNumeroBR(v) : GradeExcel.numeroBR(v)) || 0;
  const val = (i, k) => (k ? lrValor(i[k]) : '') || '—';
  const custoDe = i => { if (!c.custo) return 0; const v = num(i[c.custo]); return lr.custoPorPeca ? v * num(i.QUANTIDADE) : v; };
  const fmt2 = v => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const ehArm = i => typeof linhaDeArmacao === 'function' && linhaDeArmacao(c.linha ? i[c.linha] : '');
  // lentes do relatório + tratamentos/colorações que não tenham passado no filtro de lente
  const itens = lr.dados.filter(i => !ehArm(i) && (lrEhLente(i, c) || lrPapel(i, c) !== 'lente'));

  // 1) monta os pares de cada OS
  const porOS = new Map();
  itens.forEach(i => {
    const k = lrLoja(i) + '|' + String(i.OS ?? i.CODIGODAVENDA ?? '');
    if (!porOS.has(k)) porOS.set(k, []);
    porOS.get(k).push(i);
  });
  const pares = [];
  let nTrat = 0, nCor = 0, soltos = 0;
  const semFab = new Map();   // descrição -> qtde de itens "lente" sem fabricante (ficam fora)
  porOS.forEach(lista => {
    // sem FABRICANTELENTES não é lente de verdade (ex.: LENCO ZEISS LENS WIPES): fica fora do agrupado
    const lentes = lista.filter(i => {
      if (lrPapel(i, c) !== 'lente') return false;
      if (c.fabricanteLente && !lrValor(i[c.fabricanteLente])) {
        const d = val(i, c.descricao); semFab.set(d, (semFab.get(d) || 0) + 1); return false;
      }
      return true;
    }).map(i => ({ lente: i, extras: [] }));
    lista.filter(i => lrPapel(i, c) !== 'lente').forEach(x => {
      const papel = lrPapel(x, c);
      if (papel === 'trat') nTrat++; else nCor++;
      const g = lrTxt(c.grife ? x[c.grife] : '');
      const alvo = lentes.find(p => lrTxt(c.grife ? p.lente[c.grife] : '') === g) || (lentes.length === 1 ? lentes[0] : lentes[0]);
      if (alvo) alvo.extras.push(x);
      else { soltos++; pares.push({ lente: null, extras: [x] }); }
    });
    pares.push(...lentes);
  });

  // 2) junta pares iguais (loja × fabricante × grife × lente {trat · cor})
  const grupos = new Map();
  pares.forEach(p => {
    const base = p.lente || p.extras[0];
    // só a marca do que foi somado (não o nome), para a mesma lente totalizar junto
    const temTrat = p.extras.some(x => lrPapel(x, c) === 'trat');
    const temCor = p.extras.some(x => lrPapel(x, c) === 'cor');
    // UMA linha por lente (código): sem nada, com trat, com cor e com os dois somam juntos
    const nomeLente = p.lente ? val(p.lente, c.descricao) : '(sem lente na OS)';
    const codigo = p.lente && c.codigo ? lrValor(p.lente[c.codigo]) : '';
    const loja = lrLoja(base), fab = p.lente ? val(p.lente, c.fornecedor) : '—', grife = val(base, c.grife);
    const k = [loja, fab, grife, codigo || nomeLente].join('|');
    const g = grupos.get(k) || { LOJA: loja, FABRICANTE: fab, GRIFE: grife, CODIGO: codigo || '—', LENTE: nomeLente, _pares: 0, _pTrat: 0, _pCor: 0, _pAmbos: 0, _pSem: 0, _vLente: 0, _vExtra: 0, _bruto: 0, _desc: 0, _custo: 0, _liqC: 0, _os: new Set() };
    const qtd = p.lente ? num(p.lente.QUANTIDADE) : 0;
    const nPares = p.lente ? Math.max(1, Math.round(qtd / LR_PECAS_POR_PAR)) : 0;
    g._pares += nPares;
    // colunas exclusivas: somam o total de pares (só lente + só trat + só cor + trat e cor)
    if (temTrat && temCor) g._pAmbos += nPares;
    else if (temTrat) g._pTrat += nPares;
    else if (temCor) g._pCor += nPares;
    else g._pSem += nPares;
    if (!p.lente) { g._soTrat = (g._soTrat || 0) + 1; if (temTrat) g._fTrat = true; if (temCor) g._fCor = true; }
    if (p.lente) g._vLente += num(p.lente.LIQUIDOPRODUTO);
    p.extras.forEach(x => { g._vExtra += num(x.LIQUIDOPRODUTO); });
    // markup do par: valor do par inteiro (lente + trat + cor) ÷ custo, só para pares com custo
    let cuPar = 0, liqPar = 0;
    [p.lente, ...p.extras].filter(Boolean).forEach(x => {
      g._bruto += num(x.VALORBRUTOPRODUTO); g._desc += num(x.DESCPRODUTO);
      cuPar += custoDe(x); liqPar += num(x.LIQUIDOPRODUTO);
    });
    if (cuPar > 0) { g._custo += cuPar; g._liqC += liqPar; }
    if (base.OS) g._os.add(String(base.OS));
    grupos.set(k, g);
  });
  const linhas = [...grupos.values()].map(g => {
    const total = g._vLente + g._vExtra;
    const marcas = [(g._pTrat || g._pAmbos || g._fTrat) ? 'trat' : '', (g._pCor || g._pAmbos || g._fCor) ? 'cor' : ''].filter(Boolean).join(', ');
    return {
      LOJA: g.LOJA, FABRICANTE: g.FABRICANTE, GRIFE: g.GRIFE, CODIGO: g.CODIGO,
      'LENTE (TRAT, COR)': g.LENTE + (marcas ? ` (${marcas})` : ''),
      'QTDE PARES': g._pares,
      'QTDE SO LENTE': g._pSem,
      'QTDE SO TRAT': g._pTrat,
      'QTDE SO COR': g._pCor,
      'QTDE TRAT E COR': g._pAmbos,
      // tratamento e coloração somam no valor da lente (bruto, desconto e líquido)
      'VALOR BRUTO': Math.round(g._bruto * 100) / 100,
      'DESCONTO': Math.round(g._desc * 100) / 100,
      'VALOR LIQUIDO': Math.round(total * 100) / 100,
      'PRECO MEDIO PAR': g._pares ? Math.round(total / g._pares * 100) / 100 : '',
      ...(c.custo ? {
        'CUSTO': Math.round(g._custo * 100) / 100,
        'MARKUP MEDIO': g._custo > 0 ? Math.round(g._liqC / g._custo * 100) / 100 : '',
        'MARGEM %': g._liqC > 0 && g._custo > 0 ? Math.round((1 - g._custo / g._liqC) * 1000) / 10 : ''
      } : {}),
      'QTDE OS': g._os.size
    };
  }).sort((a, b) => a.LOJA.localeCompare(b.LOJA, 'pt-BR', { numeric: true }) || b['VALOR LIQUIDO'] - a['VALOR LIQUIDO']);

  return { linhas, porOS, nTrat, nCor, soltos, semFab };
}

function lrDesenharAgrupado() {
  const { linhas, porOS, nTrat, nCor, soltos, semFab } = lrCalcularAgrupado();
  const totPares = linhas.reduce((t, l) => t + l['QTDE PARES'], 0);
  const totValor = linhas.reduce((t, l) => t + l['VALOR LIQUIDO'], 0);
  const sub = document.getElementById('subLentesRel');
  if (sub) sub.textContent = totPares ? `${totPares.toLocaleString('pt-BR')} pares · ${formatarMoedaBR(totValor)} · ${porOS.size.toLocaleString('pt-BR')} OS` : 'sem lentes na consulta';
  const info = document.getElementById('lrCampos');
  if (info) info.innerHTML = `👓 <b>Agrupado por par</b>: em cada OS, a lente + o tratamento + a coloração da mesma grife viram <b>1 par</b>: o valor do tratamento e da coloração <b>soma no valor da lente</b> (sem armação).
    <br>${porOS.size.toLocaleString('pt-BR')} OS · <b>${totPares.toLocaleString('pt-BR')} pares</b> · ${formatarMoedaBR(totValor)} · preço médio do par ${totPares ? formatarMoedaBR(totValor / totPares) : '—'}
    · ${nTrat.toLocaleString('pt-BR')} tratamento(s) e ${nCor.toLocaleString('pt-BR')} coloração(ões) somados${soltos ? ` · <span class="lr-falta">${soltos} sem lente na OS</span>` : ''}${lrAvisoSemFab(semFab)}
    <br><small><b>Uma linha por lente</b> (código): somam juntos os pares só com a lente, com tratamento, com coloração e com os dois. Entre parênteses, o que apareceu em algum par: <b>(trat, cor)</b>; as colunas <b>só lente · só trat · só cor · trat e cor</b> mostram quantos e somam o total de pares. O nome de cada tratamento/coloração fica no card Relatório. Se a OS tem lentes de grifes diferentes, o tratamento vai para a lente da mesma grife.</small>`;
  lrGrade.op.primeiras = ['LOJA', 'FABRICANTE', 'GRIFE', 'CODIGO', 'LENTE (TRAT, COR)'];
  lrGrade.op.nomeArquivo = 'lentes_agrupado_por_par';
  lrGrade.definir(linhas);
}
function lrAlternarTodos(cb) { lr.todos = !!cb.checked; lrDesenhar(); }
