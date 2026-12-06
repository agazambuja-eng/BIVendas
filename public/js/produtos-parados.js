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
const pp = { base: null, quando: '', carregando: false, visao: 'resumo', situacao: 'nao', lojasSel: null, lojasDaConsulta: '', pediu: false };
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
  // padrão: compras de 90 a 30 dias atrás (tiveram pelo menos 1 mês para vender)
  const de = document.getElementById('ppCompraDe'), ate = document.getElementById('ppCompraAte');
  const dias = n => { const d = new Date(); d.setDate(d.getDate() - n); return ppISO(d); };
  if (de && !de.value) de.value = dias(90);
  if (ate && !ate.value) ate.value = dias(30);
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
    ppAplicarResposta(corpo);
    ppSincronizarLojas();
    ppDesenharLojas();
    ppMontarTipos();
    ppDesenhar();
    ppStatus(ppAvisoZerados());
    ppBadge('');
    if (pp.pediu && !ppEstaAberta()) ppAviso(`🧊 <b>Produtos parados</b> prontos: ${ppN(ppComprados().filter(r => r.sit === 'nao').length)} não vendidos desde a compra.`, 'Ver');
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

/** Converte a resposta compacta do servidor e acompanha os zerados (vendeu tudo). */
function ppAplicarResposta(corpo) {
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
    pp.zerados = corpo.zerados || null;
    clearTimeout(pp.timerZerados);
    if (pp.zerados && pp.zerados.estado === 'buscando') pp.timerZerados = setTimeout(ppRecarregarZerados, 30000);
}

/** Enquanto o servidor busca os zerados loja por loja, pega de novo a cada 30 s (sem tela de espera). */
async function ppRecarregarZerados() {
  if (pp.carregando) return;
  try {
    const resp = await fetchAutenticado('/consultaestoque', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ LOJAS: '', ATUALIZAR: false, ORIGEM: 'parados' })
    });
    if (resp.status !== 200) { pp.timerZerados = setTimeout(ppRecarregarZerados, 30000); return; }
    ppAplicarResposta(await resp.json());
    ppSincronizarLojas(); ppMontarTipos(); ppDesenhar();
  } catch (e) { pp.timerZerados = setTimeout(ppRecarregarZerados, 60000); }
}

/** Aviso do andamento dos zerados, embaixo dos filtros. */
function ppAvisoZerados() {
  const z = pp.zerados;
  if (!z || z.estado === 'ok') return '';
  if (z.estado === 'buscando') return `⏳ Buscando também os produtos que <b>venderam tudo</b> (estoque zerado), loja por loja: ${z.feitas || 0} de ${z.lojas || '?'}. Até terminar, "vendeu tudo" fica de fora; a tela se atualiza sozinha.`;
  if (z.estado === 'erro') return `⚠️ Não foi possível trazer os produtos que <b>venderam tudo</b> (estoque zerado): ${escHTML(z.mensagem || '')}. O restante está certo; "vendeu tudo" fica de fora.`;
  if (z.estado === 'desligado') return 'ℹ️ A busca de produtos com estoque zerado está desligada (ESTOQUE_INCLUIR_ZERADOS=N): "vendeu tudo" não aparece.';
  return '';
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

/**
 * Situação de cada produto em relação à própria última compra:
 *   vendeu tudo  = vendeu depois da compra e o estoque zerou
 *   vendeu parte = vendeu depois da compra e ainda tem estoque
 *   não vendeu   = nenhuma venda desde a compra (tem estoque)
 *   saiu sem venda = estoque zerou sem venda depois da compra (transferência/ajuste)
 */
function ppClassificar(r) {
  const vendeu = !!(r.ultVenda && r.ultCompra && r.ultVenda >= r.ultCompra);
  if (vendeu) return r.estoque > 0 ? { sit: 'vendidos', rotulo: 'vendeu parte' } : { sit: 'vendidos', rotulo: 'vendeu tudo' };
  return r.estoque > 0 ? { sit: 'nao', rotulo: 'não vendeu' } : { sit: 'saiu', rotulo: 'saiu sem venda' };
}

/** Produtos com última compra no período, nas lojas e tipo escolhidos, já classificados. */
function ppComprados() {
  const de = (document.getElementById('ppCompraDe') || {}).value || '';
  const ate = (document.getElementById('ppCompraAte') || {}).value || '';
  const tipo = (document.getElementById('ppTipo') || {}).value || '';
  const lojas = pp.lojasSel;
  return (pp.base || []).filter(r =>
    r.ultCompra && (!de || r.ultCompra >= de) && (!ate || r.ultCompra <= ate) &&
    (!lojas || lojas.has(r.loja)) &&
    (!tipo || (r.tipo || '(sem tipo)') === tipo)
  ).map(r => ({ ...r, ...ppClassificar(r) }));
}

const ppDiasEntre = (a, b) => (a && b) ? Math.max(0, Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 864e5)) : '';

function ppDesenhar() {
  if (!pp.base) return;
  const de = (document.getElementById('ppCompraDe') || {}).value || '';
  const ate = (document.getElementById('ppCompraAte') || {}).value || '';
  const todos = ppComprados();
  const vend = todos.filter(r => r.sit === 'vendidos'), nao = todos.filter(r => r.sit === 'nao'), saiu = todos.filter(r => r.sit === 'saiu');
  const tudo = vend.filter(r => r.rotulo === 'vendeu tudo').length;
  const base = vend.length + nao.length;
  const pctV = base ? (vend.length / base * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%' : '—';
  const custoNao = nao.reduce((t, r) => t + r.custo, 0);
  const semCusto = nao.filter(r => !r.custoUnit).reduce((t, r) => t + r.estoque, 0);
  const quando = pp.quando ? new Date(pp.quando).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
  document.getElementById('ppInfo').textContent = `compras de ${ppBR(de) || '…'} a ${ppBR(ate) || 'hoje'} · estoque de hoje${quando ? ' · atualizado ' + quando : ''}`;
  if (!pp.carregando) ppStatus(ppAvisoZerados());
  document.getElementById('ppCards').innerHTML = [
    ['Comprados no período', ppN(todos.length), `produtos em ${new Set(todos.map(r => r.loja)).size} loja(s)`, ''],
    ['✅ Vendidos', ppN(vend.length), `${pctV} dos comprados · ${ppN(tudo)} venderam tudo · ${ppN(vend.length - tudo)} parte`, 'destaque'],
    ['⛔ Não vendidos', ppN(nao.length), `${ppN(nao.reduce((t, r) => t + r.estoque, 0))} peças paradas desde a compra`, ''],
    ['Custo parado', ppR(custoNao), 'dos não vendidos (estoque de hoje × custo)', ''],
    ...(saiu.length ? [['Saiu sem venda', ppN(saiu.length), 'estoque zerou sem venda depois da compra (transferência/ajuste)', '']] : []),
    ['Sem custo no SavWin', ppN(semCusto), 'peças não vendidas sem custo: o custo parado fica menor', semCusto ? 'cmv-atencao' : '']
  ].map(([t, v, s, cl]) => `<div class="cm-card ${cl}"><span>${t}</span><b>${v}</b><small>${s}</small></div>`).join('');

  const lista = pp.situacao === 'todos' ? todos : pp.situacao === 'vendidos' ? vend : nao;
  const nomeSit = { nao: 'nao_vendidos', vendidos: 'vendidos', todos: 'todos' }[pp.situacao];
  if (pp.visao === 'produto') {
    ppGrade.op.nomeArquivo = 'compras_' + nomeSit;
    ppGrade.op.primeiras = ['LOJA', 'SITUACAO', 'TIPO', 'GRIFE', 'PRODUTO'];
    ppGrade.definir(lista.map(r => ({
      LOJA: r.loja, SITUACAO: r.rotulo, TIPO: r.tipo, GRIFE: r.grife, FORNECEDOR: r.fornecedor, PRODUTO: r.produto, SEQUENCIAL: r.seq,
      'DATA COMPRA': ppBR(r.ultCompra), 'ULTIMA VENDA': ppBR(r.ultVenda),
      'DIAS ATE VENDER': r.sit === 'vendidos' ? ppDiasEntre(r.ultCompra, r.ultVenda) : '',
      'DIAS SEM VENDER': r.sit === 'nao' ? ppDias(r.ultCompra) ?? '' : '',
      'QTDE ESTOQUE': r.estoque, 'CUSTO MEDIO UNIT': r.custoUnit, 'CUSTO TOTAL': r.custo
    })).sort((a, b) => a.LOJA.localeCompare(b.LOJA, 'pt-BR', { numeric: true }) || b['CUSTO TOTAL'] - a['CUSTO TOTAL']));
  } else {
    // o resumo conta TODOS os comprados da grife (para o % vendidos fazer sentido);
    // o botão Vendidos / Não vendidos escolhe quais grifes aparecem
    const g = new Map();
    todos.forEach(r => {
      const k = [r.loja, r.tipo, r.grife].join('|');
      const x = g.get(k) || { LOJA: r.loja, TIPO: r.tipo || '—', GRIFE: r.grife || '—', _prod: 0, _vend: 0, _tudo: 0, _nao: 0, _pecas: 0, _custoNao: 0, _diasV: [], _diasN: [] };
      x._prod++;
      if (r.sit === 'vendidos') { x._vend++; if (r.rotulo === 'vendeu tudo') x._tudo++; x._diasV.push(ppDiasEntre(r.ultCompra, r.ultVenda)); }
      if (r.sit === 'nao') { x._nao++; x._custoNao += r.custo; x._diasN.push(ppDias(r.ultCompra)); }
      x._pecas += r.estoque;
      g.set(k, x);
    });
    const media = l => l.length ? Math.round(l.reduce((a, b) => a + b, 0) / l.length) : '';
    ppGrade.op.nomeArquivo = 'compras_resumo_' + nomeSit;
    ppGrade.op.primeiras = ['LOJA', 'TIPO', 'GRIFE'];
    const mostrar = x => pp.situacao === 'todos' || (pp.situacao === 'vendidos' ? x._vend > 0 : x._nao > 0);
    ppGrade.definir([...g.values()].filter(mostrar).map(x => ({
      LOJA: x.LOJA, TIPO: x.TIPO, GRIFE: x.GRIFE, 'QTDE PRODUTOS': x._prod,
      'QTDE VENDIDOS': x._vend, 'QTDE VENDEU TUDO': x._tudo, 'QTDE NAO VENDIDOS': x._nao,
      '% VENDIDOS': (x._vend + x._nao) ? Math.round(x._vend / (x._vend + x._nao) * 1000) / 10 : '',
      'MEDIA DIAS ATE VENDER': media(x._diasV), 'MEDIA DIAS SEM VENDER': media(x._diasN),
      'QTDE PECAS EM ESTOQUE': Math.round(x._pecas * 1000) / 1000, 'CUSTO PARADO': Math.round(x._custoNao * 100) / 100
    })).sort((a, b) => a.LOJA.localeCompare(b.LOJA, 'pt-BR', { numeric: true }) || b['CUSTO PARADO'] - a['CUSTO PARADO']));
  }
  document.querySelectorAll('#ppVisao button').forEach(b => b.classList.toggle('ativo', b.dataset.v === pp.visao));
  document.querySelectorAll('#ppSituacao button').forEach(b => b.classList.toggle('ativo', b.dataset.s === pp.situacao));
}

function ppEscolherSituacao(s) { pp.situacao = s; ppDesenhar(); }
function ppEscolherVisao(v) { pp.visao = v; ppDesenhar(); }
