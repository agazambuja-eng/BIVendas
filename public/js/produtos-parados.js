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
const pp = { base: null, quando: '', carregando: false, visao: 'resumo', lojasSel: null, lojasDaConsulta: '', pediu: false };
const ppGrade = new GradeExcel('ppGrade', { nomeArquivo: 'produtos_parados', porPagina: 300 });

const ppISO = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const ppBR = iso => iso ? iso.split('-').reverse().join('/') : '';
const ppDias = iso => iso ? Math.max(0, Math.round((Date.now() - new Date(iso + 'T12:00:00').getTime()) / 864e5)) : null;
const ppR = v => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const ppN = v => Number(v || 0).toLocaleString('pt-BR', { maximumFractionDigits: 0 });

function ppStatus(html) { const el = document.getElementById('ppStatus'); if (el) { el.innerHTML = html || ''; el.style.display = html ? '' : 'none'; } }

/** Lojas escolhidas no filtro do topo do BI (vazio = todas as lojas do usuário). */
function ppLojas() {
  const campo = (document.getElementById('lojas') || {}).value || '';
  return String(campo).split(/[,;\s]+/).map(x => x.replace(/\D/g, '')).filter(Boolean);
}

function ppDataPadrao() {
  const el = document.getElementById('ppDesde');
  if (el && !el.value) { const d = new Date(); d.setDate(d.getDate() - 180); el.value = ppISO(d); }
}

// ------------------------------------------------------------ lojas (marcar / desmarcar)
/** Lojas que o usuário pode ver (as do cadastro, já filtradas pelo acesso dele). */
function ppLojasDoUsuario() {
  const l = (typeof lojasDisponiveis !== 'undefined' ? lojasDisponiveis : []).map(x => String(x.id).replace(/\D/g, '')).filter(Boolean);
  const base = pp.base ? [...new Set(pp.base.map(r => r.loja))] : [];
  return [...new Set([...l, ...base])].sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }));
}
/** Começa com as lojas da consulta do BI (ou todas); refaz quando a consulta muda. */
function ppSincronizarLojas() {
  const consulta = ppLojas().join(',');
  if (pp.lojasSel && pp.lojasDaConsulta === consulta) return;
  pp.lojasDaConsulta = consulta;
  const todas = ppLojasDoUsuario();
  pp.lojasSel = new Set(consulta ? consulta.split(',').filter(l => !todas.length || todas.includes(l)) : todas);
  if (!pp.lojasSel.size) pp.lojasSel = new Set(todas);
}
function ppDesenharLojas() {
  const todas = ppLojasDoUsuario();
  const lista = document.getElementById('ppListaLojas');
  if (lista) lista.innerHTML = todas.map(l => `<label class="tv-item">
      <input type="checkbox" value="${escHTML(l)}" ${pp.lojasSel && pp.lojasSel.has(l) ? 'checked' : ''} onchange="ppMarcarLoja(this)">
      <span>${escHTML(ppNomeLoja(l))}</span>
      <button type="button" class="tv-link pp-so" onclick="ppSoLoja('${escHTML(l)}')">só esta</button></label>`).join('') || '<p class="tv-nota">Nenhuma loja liberada.</p>';
  const res = document.querySelector('#ppBtnLojas .pp-lojas-resumo');
  const n = pp.lojasSel ? pp.lojasSel.size : 0;
  if (res) res.textContent = !n ? 'Nenhuma' : n === todas.length ? `Todas (${n})` : n <= 3 ? [...pp.lojasSel].sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true })).join(', ') : `${n} de ${todas.length} lojas`;
  const bt = document.getElementById('ppBtnLojas');
  if (bt) bt.classList.toggle('tv-filtrando', n > 0 && n < todas.length);
}
function ppAbrirLojas(e) {
  if (e) e.stopPropagation();
  const p = document.getElementById('ppPainelLojas');
  if (!p) return;
  const abrir = p.style.display === 'none';
  p.style.display = abrir ? '' : 'none';
  if (abrir) { ppDesenharLojas(); setTimeout(() => document.addEventListener('click', ppFecharLojas, { once: true }), 0); }
}
function ppFecharLojas() { const p = document.getElementById('ppPainelLojas'); if (p) p.style.display = 'none'; }
function ppMarcarLoja(cb) { if (cb.checked) pp.lojasSel.add(cb.value); else pp.lojasSel.delete(cb.value); ppDesenharLojas(); ppDesenhar(); }
function ppMarcarLojas(marcar) { pp.lojasSel = new Set(marcar ? ppLojasDoUsuario() : []); ppDesenharLojas(); ppDesenhar(); }
function ppSoLoja(l) { pp.lojasSel = new Set([l]); ppDesenharLojas(); ppDesenhar(); ppFecharLojas(); }

// ------------------------------------------------------------ carregar (em segundo plano)
/**
 * Ao abrir a aba: o estoque de TODAS as lojas do usuário é buscado uma vez (a SavWin devolve
 * todas de qualquer jeito); marcar/desmarcar lojas só filtra a tela, na hora.
 * A busca roda por baixo: dá para usar as outras abas, e avisamos quando terminar.
 */
function ppAoAbrir() {
  ppDataPadrao();
  ppSincronizarLojas();
  ppDesenharLojas();
  pp.pediu = true;
  if (pp.carregando) { ppStatusCarregando(); return; }
  const velho = pp.recebidoEm && Date.now() - pp.recebidoEm > 30 * 60 * 1000;
  if (!pp.base || velho) ppCarregar(false); else ppDesenhar();
}
/** Chamado pelo "Consultar" do BI: já começa a buscar por baixo, para estar pronto ao abrir a aba. */
function ppAutoCarregar() {
  ppDataPadrao();
  ppSincronizarLojas();
  if (!pp.base && !pp.carregando) ppCarregar(false);
  else if (pp.base && ppEstaAberta()) { ppDesenharLojas(); ppDesenhar(); }
}
const ppEstaAberta = () => { const c = document.getElementById('conteudoAbaParados'); return !!(c && c.style.display !== 'none'); };
function ppBadge(txt, titulo) {
  const b = document.getElementById('ppBadge');
  if (!b) return;
  b.textContent = txt || ''; b.title = titulo || ''; b.style.display = txt ? '' : 'none';
}
let ppT0 = 0;
function ppStatusCarregando() {
  ppStatus(`⏳ Buscando o estoque de todas as lojas na SavWin… ${Math.round((Date.now() - ppT0) / 1000)} s
    <small>Pode <b>continuar usando o BI</b> nas outras abas: a busca segue por baixo e avisamos quando terminar. A primeira vez leva alguns minutos; depois fica guardado por 30 min.</small>`);
}
function ppAviso(html, botao) {
  document.getElementById('ppAvisoPronto')?.remove();
  const a = document.createElement('div');
  a.id = 'ppAvisoPronto';
  a.className = 'tour-convite pp-aviso';
  a.innerHTML = `<span>${html}</span>${botao ? `<button type="button" class="tour-convite-sim" onclick="this.parentElement.remove(); mudarAba('parados')">${botao}</button>` : ''}
    <button type="button" class="tour-convite-nao" onclick="this.parentElement.remove()">Fechar</button>`;
  document.body.appendChild(a);
  setTimeout(() => a.remove(), 20000);
}

async function ppCarregar(atualizar) {
  if (pp.carregando) return;
  pp.carregando = true;
  if (atualizar === true) pp.pediu = true;
  const bt = document.getElementById('ppBtnAtualizar');
  if (bt) { bt.disabled = true; bt.textContent = '⏳ Buscando…'; }
  ppT0 = Date.now();
  ppBadge('⏳', 'Buscando o estoque na SavWin…');
  const timer = setInterval(ppStatusCarregando, 1000);
  ppStatusCarregando();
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
    pp.recebidoEm = Date.now();
    ppStatus('');
    ppSincronizarLojas();
    ppDesenharLojas();
    ppMontarTipos();
    ppDesenhar();
    ppBadge('');
    if (pp.pediu && !ppEstaAberta()) ppAviso(`🧊 <b>Produtos parados</b> prontos: ${ppN(ppParados().length)} produtos parados.`, 'Ver');
  } catch (e) {
    ppStatus(`⚠️ ${escHTML(e.message)}`);
    ppBadge('⚠️', e.message);
    if (pp.pediu && !ppEstaAberta()) ppAviso(`⚠️ Produtos parados: ${escHTML(e.message)}`, 'Abrir');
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
  const lojas = pp.lojasSel;
  return (pp.base || []).filter(r =>
    r.estoque > 0 &&
    (!lojas || lojas.has(r.loja)) &&
    (!tipo || (r.tipo || '(sem tipo)') === tipo) &&
    (!r.ultVenda || r.ultVenda < desde) &&
    (!soComprados || !r.ultCompra || r.ultCompra < desde));
}

function ppDesenhar() {
  if (!pp.base) return;
  const desde = (document.getElementById('ppDesde') || {}).value || '';
  const lista = ppParados();
  const tipo = (document.getElementById('ppTipo') || {}).value || '';
  const universo = pp.base.filter(r => r.estoque > 0 && (!pp.lojasSel || pp.lojasSel.has(r.loja)) && (!tipo || (r.tipo || '(sem tipo)') === tipo));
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
