/**
 * Aba Avaliação de Produtos · "Lentes · fornecedor, família, grife e lente".
 *
 * 1º passo: RELATÓRIO para entender o que a API de vendas traz sobre lentes
 * (depois viram gráficos). Duas visões, as duas com a grade padrão (GradeExcel):
 *  - Resumo: uma linha por Loja × Fornecedor × Família × Grife × Lente, com pares,
 *    peças, valor, desconto, preço médio do par e nº de OS.
 *  - Itens da API: cada item de lente com TODAS as colunas que a API devolve.
 *
 * Lente = item que não é armação e cuja LINHA fala em lente, ou cuja grife/descrição
 * é de fabricante de lente. A caixa "outros itens" mostra também o resto (serviços,
 * acessórios…) para conferir se alguma lente ficou de fora.
 */
const LR_MARCAS_LENTE = /ZEISS|ESSILOR|VARILUX|CRIZAL|EYEZEN|TRANSITIONS|HOYA|SENSITY|KODAK|RODENSTOCK|SHAMIR|SOLA\b|OPTOTAL|TECNOLENS|POLICARBONATO|MULTIFOCAL|VISAO SIMPLES|BIFOCAL|ANTIRREFLEXO|BLUE ?CUT|AR\s/;
const LR_PECAS_POR_PAR = 2;

const lr = { visao: 'resumo', todos: false, dados: [], campos: {}, camposExtra: {}, custoPorPeca: false };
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
function lrAlternarTodos(cb) { lr.todos = !!cb.checked; lrDesenhar(); }
