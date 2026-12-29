/**
 * Configurações › Metas › 📈 Gerar metas por crescimento
 *
 * 1. Período da meta (padrão: mês do filtro) e período base (mesmas datas do ano anterior).
 * 2. Busca as vendas do período base de todas as lojas do usuário (/consulta, líquido com
 *    devoluções, mesmo critério da aba Metas).
 * 3. Meta da loja = vendido no período base × (1 + crescimento %).
 * 4. Sugere Bronze / Prata / Ouro do vendedor por turno:
 *      Bronze = meta do turno ÷ nº de vendedores do turno; Prata e Ouro = Bronze + %.
 *    Lojas com vendedores da manhã no cadastro dividem a meta entre manhã e tarde pelo
 *    que cada turno vendeu no período base.
 * 5. Tudo editável; "Salvar metas" grava em metas_loja (inclui ou substitui).
 *
 * Depende de config-metas.js (cfgEl, periodoDoMes, numeroOuNulo, moedaParaCampo,
 * cfgNomeLoja, cfgCarregarMetas, traduzirErro) e de auth.js (fetchAutenticado, temPermissao).
 */

let mcLinhas = [];          // uma por loja
let mcVendedores = [];      // cadastro de vendedores ativos
let mcExistentes = [];      // metas que já cruzam o período da meta
let mcUltimasTurno = {};    // loja → meta mais recente com manhã e tarde (proporção entre turnos)

function mcEl(id) { return document.getElementById(id); }
function mcNum(v) { if (v === null || v === undefined || v === '') return 0; if (typeof v === 'number') return v; const n = parseFloat(String(v).replace(/[R$\s\u00a0%]/g, '').replace(/\./g, '').replace(',', '.')); return isNaN(n) ? 0 : n; }
function mcMoeda(v) { return Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }); }
/** Passo do arredondamento escolhido (0 = centavos). Arredonda para o múltiplo mais próximo. */
function mcPasso() { const el = mcEl('mcArredondar'); return el ? Number(el.value) : 100; }
function mcArred(v) { if (!(v > 0)) return 0; const p = mcPasso(); return p > 0 ? Math.round(v / p) * p : Math.round(v * 100) / 100; }
function mcTextoPasso() { const p = mcPasso(); return p > 0 ? `múltiplo de ${mcMoeda(p).replace(',00', '')} mais próximo` : 'centavo'; }
function mcIsoBR(iso) { const [a, m, d] = iso.split('-'); return `${d}/${m}/${a}`; }
/** Mesma data um ano antes (29/02 vira 28/02). */
function mcAnoAnterior(iso) {
  const [a, m, d] = iso.split('-').map(Number);
  const ult = new Date(a - 1, m, 0).getDate();
  return `${a - 1}-${String(m).padStart(2, '0')}-${String(Math.min(d, ult)).padStart(2, '0')}`;
}
function mcCodigo(texto) { const m = String(texto || '').trim().match(/^0*(\d+)/); return m ? parseInt(m[1], 10) : null; }

// ---------------------------------------------------------------- abrir
function mcAlternar() {
  const area = mcEl('mcArea');
  const abrir = area.style.display === 'none';
  area.style.display = abrir ? '' : 'none';
  mcEl('mcBtnAbrir').textContent = abrir ? '✖ Fechar geração por crescimento' : '📈 Gerar metas por crescimento';
  if (abrir && !mcEl('mcMetaInicio').value) mcPeriodoDoFiltro();
}

/** Período da meta = mês do filtro da lista; base = mesmas datas do ano anterior. */
function mcPeriodoDoFiltro() {
  const p = periodoDoMes(cfgEl('cfgFiltroCompetencia').value || mesComercialAtualInput());
  mcEl('mcMetaInicio').value = p.inicio;
  mcEl('mcMetaFim').value = p.fim;
  mcBaseDoPeriodo();
}
function mcBaseDoPeriodo() {
  const i = mcEl('mcMetaInicio').value, f = mcEl('mcMetaFim').value;
  if (i) mcEl('mcBaseInicio').value = mcAnoAnterior(i);
  if (f) mcEl('mcBaseFim').value = mcAnoAnterior(f);
}

function mcMsg(texto, tipo = 'info') { cfgMensagem(texto, tipo); }

// ---------------------------------------------------------------- buscar
async function mcBuscar() {
  const metaIni = mcEl('mcMetaInicio').value, metaFim = mcEl('mcMetaFim').value;
  const baseIni = mcEl('mcBaseInicio').value, baseFim = mcEl('mcBaseFim').value;
  if (!metaIni || !metaFim || !baseIni || !baseFim) return mcMsg('Informe o período da meta e o período base.', 'erro');
  if (metaFim < metaIni || baseFim < baseIni) return mcMsg('A data final precisa ser depois da inicial.', 'erro');

  if (typeof lojasDisponiveis !== 'undefined' && !lojasDisponiveis.length && typeof carregarLojasSupabase === 'function') await carregarLojasSupabase();
  const lojas = (typeof lojasDisponiveis !== 'undefined' ? lojasDisponiveis : []).slice().sort((a, b) => Number(a.id) - Number(b.id));
  if (!lojas.length) return mcMsg('Nenhuma loja disponível para o seu usuário.', 'erro');

  const btn = mcEl('mcBtnBuscar');
  btn.disabled = true; btn.textContent = 'Buscando vendas...';
  mcEl('mcResultado').innerHTML = '<div class="mc-carregando">Buscando as vendas de ' + mcIsoBR(baseIni) + ' a ' + mcIsoBR(baseFim) + '...</div>';
  try {
    const [resp, respVend, respMetas, respUlt] = await Promise.all([
      fetchAutenticado('/consulta', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ DATAINICIAL: mcIsoBR(baseIni), DATAFINAL: mcIsoBR(baseFim), LOJAS: lojas.map(l => l.id).join(','), TIPODATA: 'VENDA', TIPOVENDA: '', DEVOLUCOES: true })
      }),
      metasClient.from('vendedores').select('codigo, nome, loja_codigo, turno, ativo').eq('ativo', true),
      metasClient.from('metas_loja').select('*').lte('data_inicio', metaFim).gte('data_fim', metaIni),
      metasClient.from('metas_loja').select('codigo, data_inicio, data_fim, valor_meta_bronze, valor_meta_manha_bronze')
        .gt('valor_meta_bronze', 0).gt('valor_meta_manha_bronze', 0).lte('data_inicio', metaFim)
        .order('data_fim', { ascending: false }).limit(500)
    ]);
    if (!resp.ok) { const c = await resp.json().catch(() => ({})); throw new Error(c.error || `Erro ${resp.status} ao buscar as vendas`); }
    const dados = await resp.json();
    if (!Array.isArray(dados)) throw new Error('A API de vendas não devolveu uma lista.');
    mcVendedores = respVend.error ? [] : (respVend.data || []);
    mcExistentes = respMetas.error ? [] : (respMetas.data || []);
    mcUltimasTurno = {};
    (respUlt.error ? [] : (respUlt.data || [])).forEach(m => { const c = Number(m.codigo); if (!mcUltimasTurno[c]) mcUltimasTurno[c] = m; });
    mcMontarLinhas(lojas, dados);
    mcRedesenhar();
    mcMsg(respVend.error ? 'Cadastro de vendedores indisponível: informe a quantidade de vendedores à mão.' : '', respVend.error ? 'info' : 'info');
    if (typeof registrarLog === 'function') registrarLog('meta_crescimento_buscar', { base: `${baseIni}..${baseFim}`, lojas: lojas.length });
  } catch (e) {
    mcEl('mcResultado').innerHTML = '';
    mcMsg('Não foi possível buscar as vendas do período base: ' + escHTML(e.message), 'erro');
  } finally {
    btn.disabled = false; btn.textContent = 'Buscar vendas do período base';
  }
}

/** Soma o líquido por loja e por vendedor e monta uma linha por loja. */
function mcMontarLinhas(lojas, dados) {
  const porLoja = {};
  dados.forEach(item => {
    const cod = mcCodigo(item.LOJANOME ?? item.CODIGOLOJA ?? item.LOJA);
    if (cod === null) return;
    const l = porLoja[cod] || (porLoja[cod] = { total: 0, vend: {} });
    const v = mcNum(item.LIQUIDOPRODUTO);
    l.total += v;
    const nomeV = String(item.VENDEDOR || 'SEM VENDEDOR').trim().toUpperCase();
    l.vend[nomeV] = (l.vend[nomeV] || 0) + v;
  });
  const cresc = mcNum(mcEl('mcCrescimento').value);
  mcLinhas = lojas.map(loja => {
    const cod = Number(loja.id);
    const base = porLoja[cod] || { total: 0, vend: {} };
    const existente = mcExistentes.find(m => Number(m.codigo) === cod) || null;
    const linha = {
      codigo: cod, nome: cfgNomeLoja(loja) || (existente && existente.descricao) || `Loja ${cod}`,
      base: base.total, cresc, meta: 0, existente,
      vendedoresBase: Object.entries(base.vend).map(([nome, valor]) => ({ nome, valor })).sort((a, b) => b.valor - a.valor),
      salvar: base.total > 0 && !existente, aberta: false,
      T: { b: 0, p: 0, o: 0 }, M: { b: 0, p: 0, o: 0 }
    };
    mcAplicarCadastro(linha);
    mcRecalcular(linha, 'cresc');
    return linha;
  });
}

/** Vendedores, turnos e divisão manhã/tarde da loja a partir do cadastro de vendedores. */
function mcAplicarCadastro(l) {
  const turnoDe = {};
  mcVendedores.forEach(v => { turnoDe[Number(v.codigo)] = v.turno === 'M' ? 'M' : 'T'; });
  l.vendLoja = mcVendedores.filter(v => Number(v.loja_codigo) === l.codigo);
  const nM = l.vendLoja.filter(v => v.turno === 'M').length;
  const nT = l.vendLoja.length - nM;
  // venda do período base por turno, pelo turno ATUAL de cada vendedor no cadastro
  let vendaM = 0, vendaT = 0;
  l.vendedoresBase.forEach(v => {
    const t = turnoDe[mcCodigo(v.nome)] || null;
    if (t === 'M') vendaM += v.valor; else if (t === 'T') vendaT += v.valor;
  });
  l.temTurno = nM > 0;
  l.nT = l.temTurno ? nT : l.vendLoja.length;
  l.nM = nM;
  // Proporção manhã × tarde POR VENDEDOR da meta mais recente da loja (ex.: Bronze manhã 100 mil e
  // tarde 95 mil → cada vendedor da manhã vale 1,05 vendedor da tarde). Sem meta anterior com os
  // dois turnos, divide pela venda de cada turno no período base.
  const ult = mcUltimasTurno[l.codigo];
  l.razao = ult ? mcNum(ult.valor_meta_manha_bronze) / mcNum(ult.valor_meta_bronze) : null;
  l.origemTurno = ult
    ? `pela meta de ${mcIsoBR(ult.data_inicio)} a ${mcIsoBR(ult.data_fim)}: Bronze manhã ${mcMoeda(ult.valor_meta_manha_bronze)} × tarde ${mcMoeda(ult.valor_meta_bronze)}`
    : ((vendaM + vendaT) > 0 ? 'pela venda de cada turno no período base' : 'pela quantidade de vendedores');
  l.vendaTurnos = { M: vendaM, T: vendaT };
  mcDividirTurnos(l);
}

/** % da meta da loja para a manhã, pela proporção por vendedor (ou pela venda/quantidade de cada turno). */
function mcDividirTurnos(l) {
  if (!l.temTurno) { l.pctManha = 0; return; }
  const { M, T } = l.vendaTurnos || { M: 0, T: 0 };
  const pct = l.razao && (l.nT + l.nM) > 0 ? l.razao * l.nM / (l.nT + l.razao * l.nM) * 100
    : (M + T) > 0 ? M / (M + T) * 100
    : (l.nT + l.nM) > 0 ? l.nM / (l.nT + l.nM) * 100 : 50;
  l.pctManha = Math.round(pct * 10) / 10;
}

/** Releu o cadastro de vendedores (depois de incluir ou mudar turno/loja): refaz vendedores e faixas. */
async function mcAtualizarVendedores() {
  const r = await metasClient.from('vendedores').select('codigo, nome, loja_codigo, turno, ativo').eq('ativo', true);
  if (r.error) return mcMsg('Não foi possível ler o cadastro de vendedores: ' + escHTML(r.error.message), 'erro');
  mcVendedores = r.data || [];
  mcLinhas.forEach(l => { mcAplicarCadastro(l); mcRecalcular(l, 'turno'); });
  mcRedesenhar();
  mcMsg('Vendedores atualizados do cadastro. As faixas Bronze/Prata/Ouro foram recalculadas.', 'ok');
}

/** Recalcula a partir do campo alterado: cresc → meta → turnos → faixas. */
function mcRecalcular(l, origem) {
  const pPrata = mcNum(mcEl('mcPctPrata').value) / 100;
  const pOuro = mcNum(mcEl('mcPctOuro').value) / 100;
  if (origem === 'cresc') l.meta = mcArred(l.base * (1 + l.cresc / 100));
  if (origem === 'meta') l.cresc = l.base > 0 ? Math.round((l.meta / l.base - 1) * 1000) / 10 : 0;
  const metaM = l.temTurno ? l.meta * l.pctManha / 100 : 0;
  const metaT = l.meta - metaM;
  const faixas = (metaTurno, n) => {
    const b = n > 0 ? mcArred(metaTurno / n) : 0;
    return { b, p: mcArred(b * (1 + pPrata)), o: mcArred(b * (1 + pOuro)) };
  };
  l.T = faixas(metaT, l.nT);
  l.M = l.temTurno ? faixas(metaM, l.nM) : { b: 0, p: 0, o: 0 };
}

// ---------------------------------------------------------------- tela
function mcInput(i, campo, valor, classe = 'mc-moeda', titulo = '') {
  return `<input type="text" class="${classe}" inputmode="decimal" value="${valor}" data-i="${i}" data-campo="${campo}" title="${titulo}" onchange="mcAlterou(this)">`;
}

/** Celular e tablet em pé: cartões por loja em vez da tabela larga. */
const mcTelaEstreita = window.matchMedia('(max-width: 900px)');
mcTelaEstreita.addEventListener('change', () => { if (mcLinhas.length) mcRedesenhar(); });

function mcRodape() {
  return `
    <div class="mc-rodape">
      <small><b>Regra:</b> meta da loja = vendido base × (1 + crescimento %), arredondada para o ${mcTextoPasso()} (ex.: ${mcMoeda(19875.14)} + 10% = ${mcMoeda(21862.65)} → ${mcMoeda(mcArred(21862.654))}). Lojas com manhã e tarde: a meta é dividida entre os turnos mantendo a proporção por vendedor da última meta da loja (ex.: Bronze manhã 5% acima da tarde); sem meta anterior, pela venda de cada turno. Bronze = meta do turno ÷ vendedores do turno; Prata e Ouro = Bronze + %, com o mesmo arredondamento. Mudar crescimento, meta, % ou vendedores recalcula as faixas da loja.</small>
      <div>
        <button type="button" class="btn-secundario cfg-btn-pequeno" onclick="mcRecalcularTodas()">↻ Recalcular sugestões</button>
        <button type="button" id="mcBtnSalvar" class="mc-btn-principal" onclick="mcSalvar()">💾 Salvar metas</button>
      </div>
    </div>`;
}

function mcTotais() {
  const base = mcLinhas.reduce((s, l) => s + l.base, 0);
  const meta = mcLinhas.reduce((s, l) => s + (l.salvar || !l.existente ? l.meta : 0), 0);
  const pct = base > 0 ? String(Math.round((meta / base - 1) * 1000) / 10).replace('.', ',') + '%' : '';
  return { base, meta, pct };
}

function mcAvisoExistente(l) {
  return l.existente
    ? `<div class="mc-aviso">Já tem meta em ${mcIsoBR(l.existente.data_inicio)} a ${mcIsoBR(l.existente.data_fim)} (${mcMoeda(l.existente.valor_meta)}). Marque para substituir.</div>` : '';
}

function mcCartoes() {
  const t = mcTotais();
  const turno = (l, i, k) => {
    const rot = !l.temTurno ? '👥 Vendedor (turno único)'
      : k === 'T' ? `🌙 Tarde · ${mcInput(i, 'pctT', Math.round(100 - l.pctManha), 'mc-pct', '% da meta da loja para a tarde')}%`
      : `☀️ Manhã · ${Math.round(l.pctManha)}% <small class="mc-origem">${escHTML(l.origemTurno)}</small>`;
    return `
      <div class="mc-c-turno ${k === 'M' ? 'mc-manha' : ''}">
        <div class="mc-c-turno-topo"><span>${rot}</span><label>Vend. ${mcInput(i, 'n' + k, l['n' + k], 'mc-n', 'Quantidade de vendedores do turno')}</label></div>
        <div class="mc-c-faixas">
          ${[['b', '🥉 Bronze'], ['p', '🥈 Prata'], ['o', '🥇 Ouro']].map(([f, r]) => `<label>${r}${mcInput(i, k + f, l[k][f] ? mcMoeda(l[k][f]) : '')}</label>`).join('')}
        </div>
      </div>`;
  };
  return `<div class="mc-cartoes">${mcLinhas.map((l, i) => `
    <div class="mc-cartao ${l.salvar ? '' : 'mc-off'}">
      <div class="mc-c-topo">
        <label class="mc-c-nome"><input type="checkbox" ${l.salvar ? 'checked' : ''} onchange="mcMarcar(${i}, this.checked)"> <span><b>${l.codigo}</b> – ${escHTML(l.nome)}</span></label>
        <button type="button" class="mc-btn-vend" onclick="mcAbrirVendedores(${i})" title="Ver vendedores da loja">👥</button>
      </div>
      ${mcAvisoExistente(l)}
      <div class="mc-c-loja">
        <div><span>Vendido base</span><b>${mcMoeda(l.base)}</b></div>
        <label><span>Cresc. %</span>${mcInput(i, 'cresc', String(l.cresc).replace('.', ','), 'mc-pct')}</label>
        <label><span>Meta loja</span>${mcInput(i, 'meta', mcMoeda(l.meta))}${mcExato(l)}</label>
      </div>
      ${turno(l, i, 'T')}${l.temTurno ? turno(l, i, 'M') : ''}
      ${l.aberta ? `<div class="mc-c-detalhe">${mcListaVendedores(l)}</div>` : ''}
    </div>`).join('')}
    <div class="mc-cartao mc-c-total"><span>Total</span><span>Base <b>${mcMoeda(t.base)}</b></span><span>Meta <b>${mcMoeda(t.meta)}</b> (${t.pct})</span></div>
  </div>${mcRodape()}`;
}

function mcRedesenhar() {
  const alvo = mcEl('mcResultado');
  if (!mcLinhas.length) { alvo.innerHTML = ''; return; }
  if (mcTelaEstreita.matches) { alvo.innerHTML = mcCartoes(); return; }
  const totBase = mcLinhas.reduce((s, l) => s + l.base, 0);
  const totMeta = mcLinhas.reduce((s, l) => s + (l.salvar || !l.existente ? l.meta : 0), 0);
  const linhas = mcLinhas.map((l, i) => {
    const exist = l.existente
      ? `<div class="mc-aviso">Já tem meta em ${mcIsoBR(l.existente.data_inicio)} a ${mcIsoBR(l.existente.data_fim)} (${mcMoeda(l.existente.valor_meta)}). Marque para substituir.</div>` : '';
    const turnoT = l.temTurno ? '🌙 Tarde' : 'Único';
    const qtd = (t, n) => `<span class="mc-qtd">${mcInput(i, 'n' + t, n, 'mc-n', 'Quantidade de vendedores do turno (vem do cadastro; pode alterar)')}</span>`;
    const faixas = (t) => ['b', 'p', 'o'].map(k => `<td>${mcInput(i, t + k, l[t][k] ? mcMoeda(l[t][k]) : '')}</td>`).join('');
    const detalhe = l.aberta ? `<tr class="mc-detalhe"><td colspan="10">${mcListaVendedores(l)}</td></tr>` : '';
    return `
      <tr class="mc-loja ${l.salvar ? '' : 'mc-off'}">
        <td rowspan="${l.temTurno ? 2 : 1}" class="mc-check"><input type="checkbox" ${l.salvar ? 'checked' : ''} onchange="mcMarcar(${i}, this.checked)" title="Salvar esta loja"></td>
        <td rowspan="${l.temTurno ? 2 : 1}" class="mc-nome"><b>${l.codigo}</b> – ${escHTML(l.nome)}${exist}</td>
        <td rowspan="${l.temTurno ? 2 : 1}">${mcMoeda(l.base)}</td>
        <td rowspan="${l.temTurno ? 2 : 1}">${mcInput(i, 'cresc', String(l.cresc).replace('.', ','), 'mc-pct')}%</td>
        <td rowspan="${l.temTurno ? 2 : 1}">${mcInput(i, 'meta', mcMoeda(l.meta))}${mcExato(l)}</td>
        <td class="mc-turno">${turnoT}${l.temTurno ? ` <small>${mcInput(i, 'pctT', Math.round(100 - l.pctManha), 'mc-pct mc-pct-turno', '% da meta da loja para a tarde')}%</small>` : ''}</td>
        <td>${qtd('T', l.nT)} <button type="button" class="mc-btn-vend" onclick="mcAbrirVendedores(${i})" title="Ver vendedores da loja">👥</button></td>
        ${faixas('T')}
      </tr>
      ${l.temTurno ? `<tr class="mc-loja mc-manha ${l.salvar ? '' : 'mc-off'}">
        <td class="mc-turno" title="Divisão ${escHTML(l.origemTurno)}">☀️ Manhã <small>${Math.round(l.pctManha)}%</small> <span class="mc-info">ⓘ</span></td>
        <td>${qtd('M', l.nM)}</td>
        ${faixas('M')}
      </tr>` : ''}
      ${detalhe}`;
  }).join('');
  alvo.innerHTML = `
    <div class="mc-tabela-rolagem">
    <table class="mc-tabela">
      <thead><tr>
        <th></th><th class="mc-nome">Loja</th><th>Vendido base</th><th>Cresc.</th><th>Meta loja</th>
        <th class="mc-turno">Turno</th><th title="Vendedores do turno">Vend.</th><th>🥉 Bronze</th><th>🥈 Prata</th><th>🥇 Ouro</th>
      </tr></thead>
      <tbody>${linhas}</tbody>
      <tfoot><tr><td></td><td class="mc-nome">Total</td><td>${mcMoeda(totBase)}</td><td>${totBase > 0 ? String(Math.round((totMeta / totBase - 1) * 1000) / 10).replace('.', ',') + '%' : ''}</td><td>${mcMoeda(totMeta)}</td><td colspan="5"></td></tr></tfoot>
    </table>
    </div>
    ${mcRodape()}`;
}

/** Valor exato (sem arredondar) embaixo da meta, quando diferente. */
function mcExato(l) {
  const exato = Math.round(l.base * (1 + l.cresc / 100) * 100) / 100;
  return l.base > 0 && Math.abs(exato - l.meta) >= 0.01
    ? `<div class="mc-exato" title="Vendido base × (1 + crescimento), antes de arredondar">exato ${mcMoeda(exato)}</div>` : '';
}

function mcListaVendedores(l) {
  const vendidoPorCodigo = {};
  l.vendedoresBase.forEach(v => { const c = mcCodigo(v.nome); if (c !== null) vendidoPorCodigo[c] = v.valor; });
  const cad = l.vendLoja.slice().sort((a, b) => (a.turno || 'T').localeCompare(b.turno || 'T') || String(a.nome).localeCompare(String(b.nome)));
  const linhasCad = cad.length
    ? cad.map(v => `<tr><td>${v.turno === 'M' ? '☀️ Manhã' : '🌙 Tarde'}</td><td>${Number(v.codigo)} – ${escHTML(v.nome)}</td><td>${vendidoPorCodigo[Number(v.codigo)] !== undefined ? mcMoeda(vendidoPorCodigo[Number(v.codigo)]) : '<span class="mc-cinza">não vendeu no período base</span>'}</td></tr>`).join('')
    : '<tr><td colspan="3" class="mc-cinza">Nenhum vendedor ativo desta loja no cadastro.</td></tr>';
  const codCad = new Set(cad.map(v => Number(v.codigo)));
  const fora = l.vendedoresBase.filter(v => !codCad.has(mcCodigo(v.nome)));
  return `
    <div class="mc-vendedores">
      <div><b>Vendedores ativos no cadastro</b> · <a href="/vendedores.html" target="_blank" rel="noopener">abrir cadastro de vendedores</a> (nova aba: inclua o vendedor ou mude loja e turno) · <button type="button" class="btn-secundario cfg-btn-pequeno" onclick="mcAtualizarVendedores()">↻ Atualizar do cadastro</button></div>
      <table><thead><tr><th>Turno</th><th>Vendedor</th><th>Vendeu no período base</th></tr></thead><tbody>${linhasCad}</tbody></table>
      ${fora.length ? `<div class="mc-cinza" style="margin-top:6px;">Também venderam no período base (fora do cadastro desta loja): ${fora.map(v => `${escHTML(v.nome)} (${mcMoeda(v.valor)})`).join(' · ')}</div>` : ''}
    </div>`;
}

function mcAbrirVendedores(i) { mcLinhas[i].aberta = !mcLinhas[i].aberta; mcRedesenhar(); }
function mcMarcar(i, v) { mcLinhas[i].salvar = v; mcRedesenhar(); }

function mcAlterou(campo) {
  const l = mcLinhas[Number(campo.dataset.i)];
  const c = campo.dataset.campo;
  const v = mcNum(campo.value);
  if (c === 'cresc') { l.cresc = v; mcRecalcular(l, 'cresc'); }
  else if (c === 'meta') { l.meta = v; mcRecalcular(l, 'meta'); }
  else if (c === 'pctT') { l.pctManha = Math.max(0, Math.min(100, 100 - v)); l.razao = null; l.vendaTurnos = { M: 0, T: 0 }; l.origemTurno = 'digitada'; mcRecalcular(l, 'turno'); }
  else if (c === 'nT' || c === 'nM') { l[c] = Math.max(0, Math.round(v)); if (l.origemTurno !== 'digitada') mcDividirTurnos(l); mcRecalcular(l, 'turno'); }
  else { l[c[0]][c[1]] = v; }   // Tb, Tp, To, Mb, Mp, Mo: valor digitado vale
  mcRedesenhar();
}

/** Crescimento geral ou % de Prata/Ouro mudou: aplica a todas as lojas. */
function mcAplicarGeral() {
  if (!mcLinhas.length) return;
  const cresc = mcNum(mcEl('mcCrescimento').value);
  mcLinhas.forEach(l => { l.cresc = cresc; mcRecalcular(l, 'cresc'); });
  mcRedesenhar();
}
function mcAplicarFaixas() { mcLinhas.forEach(l => mcRecalcular(l, 'turno')); mcRedesenhar(); }
function mcRecalcularTodas() { mcLinhas.forEach(l => mcRecalcular(l, 'cresc')); mcRedesenhar(); }

// ---------------------------------------------------------------- salvar
async function mcSalvar() {
  const metaIni = mcEl('mcMetaInicio').value, metaFim = mcEl('mcMetaFim').value;
  const marcadas = mcLinhas.filter(l => l.salvar);
  if (!marcadas.length) return mcMsg('Marque ao menos uma loja para salvar.', 'erro');
  const cresce = f => !(f.b && f.p && f.p <= f.b) && !(f.p && f.o && f.o <= f.p) && !(f.b && f.o && f.o <= f.b);
  const ruim = marcadas.find(l => !(l.meta > 0) || !cresce(l.T) || (l.temTurno && !cresce(l.M)));
  if (ruim) return mcMsg(`Loja ${ruim.codigo}: informe a meta da loja e mantenha Bronze < Prata < Ouro.`, 'erro');
  const substituir = marcadas.filter(l => l.existente);
  if (substituir.length && !temPermissao('alterar_metas')) return mcMsg('Seu usuário não pode alterar metas: desmarque as lojas que já têm meta.', 'erro');
  if (!confirm(`Salvar ${marcadas.length} meta(s) de ${mcIsoBR(metaIni)} a ${mcIsoBR(metaFim)}?` +
    (substituir.length ? `\n\n${substituir.length} loja(s) já têm meta e serão SUBSTITUÍDAS: ${substituir.map(l => l.codigo).join(', ')}.` : ''))) return;

  const nulo = v => (v > 0 ? v : null);
  const btn = mcEl('mcBtnSalvar'); btn.disabled = true;
  const erros = [];
  for (const l of marcadas) {
    const registro = {
      codigo: l.codigo, descricao: l.nome, data_inicio: metaIni, data_fim: metaFim,
      valor_meta: l.meta,
      valor_meta_bronze: nulo(l.T.b), valor_meta_prata: nulo(l.T.p), valor_meta_ouro: nulo(l.T.o),
      valor_meta_manha_bronze: l.temTurno ? nulo(l.M.b) : null,
      valor_meta_manha_prata: l.temTurno ? nulo(l.M.p) : null,
      valor_meta_manha_ouro: l.temTurno ? nulo(l.M.o) : null
    };
    const resp = l.existente
      ? await metasClient.from('metas_loja').update(registro).eq('id', l.existente.id).select()
      : await metasClient.from('metas_loja').insert(registro).select();
    if (resp.error || !resp.data || !resp.data.length) erros.push(`${l.codigo}: ${resp.error ? traduzirErro(resp.error) : 'nada gravado (permissão)'}`);
    else { l.existente = resp.data[0]; l.salvar = false; }
  }
  btn.disabled = false;
  if (typeof registrarLog === 'function') registrarLog('meta_crescimento_salvar', { inicio: metaIni, fim: metaFim, lojas: marcadas.map(l => l.codigo), erros: erros.length });
  const c = competenciaComercial(metaFim, false);
  cfgEl('cfgFiltroCompetencia').value = `${Math.floor(c / 100)}-${String(c % 100).padStart(2, '0')}`;
  await cfgCarregarMetas();
  mcRedesenhar();
  if (erros.length) mcMsg('Algumas metas não foram gravadas:<br>' + erros.map(escHTML).join('<br>'), 'erro');
  else mcMsg(`${marcadas.length} meta(s) gravada(s). Confira na lista abaixo.`, 'ok');
}

// ---------------------------------------------------------------- tour da página
const MC_TOUR_VERSAO = 1;
const mcTourChave = () => `metas_tour_${(typeof perfilAtual !== 'undefined' && perfilAtual && perfilAtual.id) || 'anon'}`;
function mcTourVisto() { try { return Number(localStorage.getItem(mcTourChave()) || 0) >= MC_TOUR_VERSAO; } catch (e) { return true; } }
function mcTourMarcar() { try { localStorage.setItem(mcTourChave(), String(MC_TOUR_VERSAO)); } catch (e) { /* sem storage */ } }
const mcLabelDe = id => () => { const e = mcEl(id); return e && e.closest('label'); };
const mcPrimeiro = sel => () => document.querySelector(sel);

function mcTourPassos() {
  const podeGerar = mcEl('mcBloco') && mcEl('mcBloco').style.display !== 'none';
  const abrirGeracao = () => { if (mcEl('mcArea').style.display === 'none') mcAlternar(); };
  const temResultado = () => mcLinhas.length > 0;
  const cel = window.matchMedia('(max-width: 640px)').matches;
  const passos = [
    { titulo: '🎯 Metas por loja', texto: `Aqui você cadastra a meta de cada loja e as metas do vendedor (🥉 Bronze, 🥈 Prata, 🥇 Ouro). ${cel ? 'Deslize o painel ou use os botões.' : 'Use os botões ou as setas ← → do teclado.'}` }
  ];
  if (podeGerar) {
    passos.push(
      { alvo: '#mcBtnAbrir', titulo: '📈 Gerar por crescimento', texto: 'O jeito rápido: o BI busca o que cada loja vendeu no ano anterior e aplica o crescimento em todas as lojas de uma vez.', antes: abrirGeracao },
      { alvo: mcLabelDe('mcMetaInicio'), titulo: '📅 Período da meta', texto: 'Já vem no mês comercial (26 a 25). Ao mudar, o <b>período base</b> acompanha: as mesmas datas do ano anterior.' },
      { alvo: mcLabelDe('mcBaseInicio'), titulo: '🗓️ Período base', texto: 'De onde vêm as vendas usadas no cálculo. Pode trocar, por exemplo, para o mês anterior.' },
      { alvo: mcLabelDe('mcCrescimento'), titulo: '📈 Crescimento %', texto: 'Vale para todas as lojas. Depois da busca, cada loja pode ter o seu.' },
      { alvo: mcLabelDe('mcArredondar'), titulo: '🔢 Arredondar', texto: 'Arredonda as metas para o múltiplo mais próximo (R$ 10, R$ 100 ou R$ 1.000) ou deixa nos centavos. O valor exato aparece embaixo da meta.' },
      { alvo: '.mc-faixas', titulo: '🥈🥇 Prata e Ouro', texto: 'Quanto a Prata e o Ouro ficam acima do Bronze (padrão +10% e +20%).' },
      { alvo: '#mcBtnBuscar', titulo: '🔎 Buscar', texto: 'Busca as vendas do período base de todas as suas lojas (valor líquido, com devoluções, igual à aba Metas).' }
    );
    if (temResultado()) {
      const estreita = mcTelaEstreita.matches;
      passos.push(
        { alvo: estreita ? mcPrimeiro('.mc-cartao') : mcPrimeiro('.mc-tabela tbody tr'), titulo: '🏬 Cada loja', texto: 'Marque as lojas que serão salvas. Lojas que já têm meta no período vêm desmarcadas: marcando, a meta é <b>substituída</b>.' },
        { alvo: mcPrimeiro('[data-campo="meta"]'), titulo: '💰 Meta da loja', texto: 'Vendido base × (1 + crescimento). Pode digitar outra meta: o % se ajusta sozinho.' },
        { alvo: mcPrimeiro('[data-campo="nT"]'), titulo: '👥 Vendedores', texto: 'Quantidade de vendedores do turno, vinda do cadastro (pode alterar). O botão 👥 mostra quem são, quanto venderam no ano anterior e leva ao cadastro para incluir ou mudar loja e turno. Depois use <b>↻ Atualizar do cadastro</b>.' },
        { alvo: mcPrimeiro('[data-campo="Tb"]'), titulo: '🥉 Faixas do vendedor', texto: 'Bronze = meta do turno ÷ vendedores. Lojas com manhã e tarde dividem a meta pelo que cada turno vendeu. Tudo editável.' },
        { alvo: '#mcBtnSalvar', titulo: '💾 Salvar', texto: 'Grava as lojas marcadas. Confira o resultado na lista do mês, mais abaixo.' }
      );
    } else {
      passos.push({ titulo: '👉 Depois da busca', texto: 'Aparece uma linha por loja com meta, vendedores e faixas para conferir e salvar. Toque em ❓ de novo depois da busca para ver essa parte.' });
    }
  }
  passos.push(
    { alvo: '#cfgFormMetas', titulo: '✏️ Incluir uma meta', texto: 'Para cadastrar ou ajustar uma loja por vez. Deixe a meta da manhã vazia se a loja não separa por turno.' },
    { alvo: mcLabelDe('cfgFiltroCompetencia'), titulo: '📋 Metas do mês', texto: 'Escolha o mês para ver as metas cadastradas. Use ✏️ para alterar, 🗑️ para excluir e <b>Copiar do mês anterior</b> para repetir as metas.' }
  );
  return passos;
}

function mcTourIniciar() {
  if (typeof Tour === 'undefined') return;
  Tour.iniciar(mcTourPassos(), { aoTerminar: mcTourMarcar });
}
function mcTourAoCarregar() { if (!mcTourVisto()) setTimeout(() => { if (!Tour.ativo()) mcTourIniciar(); }, 700); }
