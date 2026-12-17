/**
 * Aba 🧊 Produtos parados · o que foi comprado no período: vendido × não vendido.
 *
 * Fonte: kardex do SavWin (Relatórios de Estoque › Kardex sintético, rota /savwin/kardex),
 * com a sessão SavWin do usuário. O servidor busca os movimentos de "Compra de" até hoje nas
 * lojas do usuário e resume por loja × produto: quanto comprou no período, quanto vendeu
 * depois da 1ª compra (devolução volta), saldo de hoje. Fica 30 min guardado no servidor.
 *
 *   vendeu tudo  = vendeu depois da compra e o saldo zerou
 *   vendeu parte = vendeu depois da compra e ainda tem saldo
 *   não vendeu   = nenhuma venda depois da compra
 *   saiu sem venda = saldo zerou sem venda (ajuste/transferência)
 */
const pp = { base: null, quando: '', carregando: false, visao: 'resumo', situacao: 'nao', lojasSel: null, lojasDaConsulta: '', pediu: false, desdeCarregado: '', info: null };
const ppGrade = new GradeExcel('ppGrade', { nomeArquivo: 'produtos_parados', porPagina: 300, detalhe: l => ppDetalhe(l), extra: { PRODUTO: l => ppIcones(l.PRODUTO, l.GRIFE, l['CUSTO COMPRA UNIT']) } });

/** Ícones de pesquisa do produto (iguais aos de Armações/Encalhados): 🔍 imagens, Google Shopping, Mercado Livre e IA. */
function ppIcones(produto, grife, custo) {
  if (!produto || typeof linkImagemProduto !== 'function') return '';
  const p = { descricao: produto, grife };
  const refs = Number(custo) > 0 ? [{ valor: Number(custo), rotulo: 'Nosso custo' }] : null;
  return `<span class="pl-icones"><a class="la-lupa" href="${linkImagemProduto(p)}" target="_blank" rel="noopener noreferrer" title="Ver imagens deste produto na internet (Google Imagens)" onclick="event.stopPropagation()">🔍</a>${typeof linksPrecoProduto === 'function' ? linksPrecoProduto(p, refs) : ''}</span>`;
}
const ppFonte = new WeakMap();   // linha da grade → produto(s) do kardex, para o triângulo ▶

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
  // padrão: compras dos últimos 90 dias até hoje (informe a data da compra em "Compra de")
  const de = document.getElementById('ppCompraDe'), ate = document.getElementById('ppCompraAte');
  const dias = n => { const d = new Date(); d.setDate(d.getDate() - n); return ppISO(d); };
  if (de && !de.value) de.value = dias(90);
  if (ate && !ate.value) ate.value = dias(0);
}

// ------------------------------------------------------------ lojas (marcar / desmarcar)
/** Lojas que o usuário pode ver (as do cadastro, já filtradas pelo acesso dele). */
function ppLojasDoUsuario() {
  const l = (typeof lojasDisponiveis !== 'undefined' ? lojasDisponiveis : []).map(x => String(x.id).replace(/\D/g, '')).filter(Boolean);
  return [...new Set(l)].sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }));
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
/** Ao abrir a aba: busca o kardex desde a data "Compra de" (se mudou ou passou de 30 min). */
function ppAoAbrir() {
  ppDataPadrao();
  ppSincronizarLojas();
  ppDesenharLojas();
  pp.pediu = true;
  if (pp.carregando) { ppStatusCarregando(); return; }
  const velho = pp.recebidoEm && Date.now() - pp.recebidoEm > 30 * 60 * 1000;
  if (!pp.base || velho || pp.desdeCarregado !== ppDesde()) ppCarregar(false); else ppDesenhar();
}
/** Chamado pelo "Consultar" do BI: já começa a buscar por baixo, para estar pronto ao abrir a aba. */
function ppAutoCarregar() {
  ppDataPadrao();
  ppSincronizarLojas();
  if (!pp.base && !pp.carregando) ppCarregar(false);
  else if (pp.base && ppEstaAberta()) { ppDesenharLojas(); ppDesenhar(); }
}
const ppDesde = () => (document.getElementById('ppCompraDe') || {}).value || '';
/** Mudou a data "Compra de": busca de novo (espera 0,8 s para não buscar a cada tecla). */
let ppTimerData = null;
function ppMudouDesde() {
  clearTimeout(ppTimerData);
  ppTimerData = setTimeout(() => { if (ppDesde() && ppDesde() !== pp.desdeCarregado) ppCarregar(false); else ppDesenhar(); }, 800);
}
const ppEstaAberta = () => { const c = document.getElementById('conteudoAbaParados'); return !!(c && c.style.display !== 'none'); };
function ppBadge(txt, titulo) {
  const b = document.getElementById('ppBadge');
  if (!b) return;
  b.textContent = txt || ''; b.title = titulo || ''; b.style.display = txt ? '' : 'none';
}
let ppT0 = 0;
function ppStatusCarregando() {
  ppStatus(`⏳ Buscando no kardex do SavWin as compras desde ${ppBR(ppDesde())} e o que vendeu depois… ${Math.round((Date.now() - ppT0) / 1000)} s
    <small>Pode <b>continuar usando o BI</b> nas outras abas: a busca segue por baixo e avisamos quando terminar. Um ano inteiro leva cerca de 1 minuto; depois fica guardado por 30 min.</small>`);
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
  const desde = ppDesde();
  const lojas = ppLojasDoUsuario();
  if (!desde) return ppStatus('Informe a data em "Compra de".');
  if (!lojas.length) return ppStatus('⚠️ Nenhuma loja liberada para o seu usuário.');
  pp.carregando = true;
  if (atualizar === true) pp.pediu = true;
  const bt = document.getElementById('ppBtnAtualizar');
  if (bt) { bt.disabled = true; bt.textContent = '⏳ Buscando…'; }
  ppT0 = Date.now();
  ppBadge('⏳', 'Buscando o kardex no SavWin…');
  const timer = setInterval(ppStatusCarregando, 1000);
  ppStatusCarregando();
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
      if (resp.status === 409) {
        throw new Error((corpo.error || 'O BI não está conectado ao SavWin.') + ' Configure em 👤 seu menu › 🔌 Conexão SavWin (o kardex usa o seu acesso ao SavWin).');
      }
      if (!resp.ok) throw new Error(corpo.error || `Erro ${resp.status} ao buscar o kardex`);
      break;
    }
    pp.base = (corpo.linhas || []).map(r => ({ ...r, loja: String(r.loja) }));
    pp.info = { movimentos: corpo.movimentos, segundos: corpo.segundos };
    pp.quando = corpo.quando || '';
    pp.recebidoEm = Date.now();
    pp.desdeCarregado = desde;
    ppSincronizarLojas();
    ppDesenharLojas();
    ppMontarLinhas();
    ppDesenhar();
    ppStatus('');
    ppBadge('');
    if (pp.pediu && !ppEstaAberta()) ppAviso(`🧊 <b>Produtos parados</b> prontos: ${ppN(ppComprados().filter(r => r.sit === 'nao').length)} não vendidos desde a compra.`, 'Ver');
  } catch (e) {
    ppStatus(`⚠️ ${escHTML(e.message)}`);
    ppBadge('⚠️', e.message);
    if (pp.pediu && !ppEstaAberta()) ppAviso(`⚠️ Produtos parados: ${escHTML(e.message)}`, 'Abrir');
  } finally {
    clearInterval(timer);
    pp.carregando = false;
    if (bt) { bt.disabled = false; bt.textContent = '🔄 Atualizar'; }
    // a data "Compra de" mudou enquanto buscava: busca de novo com a data nova
    if (pp.base && ppDesde() && ppDesde() !== pp.desdeCarregado) setTimeout(() => ppCarregar(false), 0);
  }
}

function ppNomeLoja(id) {
  const l = (typeof lojasDisponiveis !== 'undefined' ? lojasDisponiveis : []).find(x => String(x.id) === String(id));
  const nome = l ? String(l.nome || '').replace(/^0*\d+\s*[-–]?\s*/, '').trim() : '';
  return nome ? `${id} · ${nome}` : `Loja ${id}`;
}

function ppMontarLinhas() {
  const sel = document.getElementById('ppTipo');
  if (!sel || !pp.base) return;
  const atual = sel.value;
  const linhas = [...new Set(pp.base.map(r => r.linha || '(sem linha)'))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  sel.innerHTML = '<option value="">Todas as linhas</option>' + linhas.map(t => `<option value="${escHTML(t)}">${escHTML(t)}</option>`).join('');
  if (linhas.includes(atual)) sel.value = atual;
}

function ppClassificar(r) {
  if (r.vendida > 0) return r.saldo > 0 ? { sit: 'vendidos', rotulo: 'vendeu parte' } : { sit: 'vendidos', rotulo: 'vendeu tudo' };
  return r.saldo > 0 ? { sit: 'nao', rotulo: 'não vendeu' } : { sit: 'saiu', rotulo: 'saiu sem venda' };
}

/** Produtos com compra no período, nas lojas e linha escolhidas, já classificados. */
function ppComprados() {
  const de = ppDesde();
  const ate = (document.getElementById('ppCompraAte') || {}).value || '';
  const linha = (document.getElementById('ppTipo') || {}).value || '';
  const lojas = pp.lojasSel;
  return (pp.base || []).filter(r =>
    r.compra1 && (!de || r.compra1 >= de) && (!ate || r.compra1 <= ate) &&
    (!lojas || lojas.has(r.loja)) &&
    (!linha || (r.linha || '(sem linha)') === linha)
  ).map(r => ({ ...r, ...ppClassificar(r), custoParado: Math.max(0, r.saldo) * (r.precoMedio || r.custoCompra || 0) }));
}

const ppDiasEntre = (a, b) => (a && b) ? Math.max(0, Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 864e5)) : '';

function ppDesenhar() {
  if (!pp.base) return;
  const de = ppDesde();
  const ate = (document.getElementById('ppCompraAte') || {}).value || '';
  const todos = ppComprados();
  const vend = todos.filter(r => r.sit === 'vendidos'), nao = todos.filter(r => r.sit === 'nao'), saiu = todos.filter(r => r.sit === 'saiu');
  const tudo = vend.filter(r => r.rotulo === 'vendeu tudo').length;
  const base = vend.length + nao.length;
  const pctV = base ? (vend.length / base * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%' : '—';
  const comprado = todos.reduce((t, r) => t + r.qtdComprada, 0), vendido = todos.reduce((t, r) => t + r.vendida, 0);
  const custoNao = todos.reduce((t, r) => t + (r.sit === 'vendidos' || r.sit === 'nao' ? r.custoParado : 0), 0);
  const quando = pp.quando ? new Date(pp.quando).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
  document.getElementById('ppInfo').textContent = `compras de ${ppBR(de) || '…'} a ${ppBR(ate) || 'hoje'} · kardex${quando ? ' de ' + quando : ''}${pp.info ? ` · ${ppN(pp.info.movimentos)} movimentos` : ''}`;
  // os 3 primeiros cards filtram a grade (todos / vendidos / não vendidos)
  document.getElementById('ppCards').innerHTML = [
    ['Comprados no período', ppN(todos.length), `produtos · ${ppN(comprado)} peças em ${new Set(todos.map(r => r.loja)).size} loja(s)`, 'todos'],
    ['✅ Vendidos', ppN(vend.length), `${pctV} dos produtos · ${ppN(tudo)} venderam tudo · ${ppN(vend.length - tudo)} parte · ${ppN(vendido)} peças vendidas`, 'vendidos'],
    ['⛔ Não vendidos', ppN(nao.length), `${ppN(nao.reduce((t, r) => t + r.saldo, 0))} peças sem nenhuma venda desde a compra`, 'nao'],
    ['Custo em estoque', ppR(custoNao), 'saldo de hoje × custo médio (não vendidos + vendeu parte)', ''],
    ...(saiu.length ? [['Saiu sem venda', ppN(saiu.length), 'saldo zerou sem venda (ajuste/transferência)', '']] : [])
  ].map(([t, v, s, sit]) => sit
    ? `<div class="cm-card pp-card-clica${pp.situacao === sit ? ' destaque' : ''}" role="button" tabindex="0" title="Mostrar na lista" onclick="ppEscolherSituacao('${sit}')" onkeydown="if(event.key==='Enter')ppEscolherSituacao('${sit}')"><span>${t}</span><b>${v}</b><small>${s}</small></div>`
    : `<div class="cm-card"><span>${t}</span><b>${v}</b><small>${s}</small></div>`).join('');

  // 🛒 Sugestão de compras / 🏷️ Sugestão de promoção ficam abaixo da lista (parados-sugestoes.js)
  if (typeof psDesenhar === 'function') psDesenhar(todos);
  const lista = pp.situacao === 'todos' ? todos : pp.situacao === 'vendidos' ? vend : nao;
  const nomeSit = { nao: 'nao_vendidos', vendidos: 'vendidos', todos: 'todos' }[pp.situacao];
  if (pp.visao === 'produto') {
    ppGrade.op.nomeArquivo = 'compras_' + nomeSit;
    ppGrade.op.primeiras = ['LOJA', 'SITUACAO', 'LINHA', 'GRIFE', 'PRODUTO'];
    ppGrade.definir(lista.map(r => ppLigar({
      LOJA: r.loja, SITUACAO: r.rotulo, LINHA: r.linha, GRIFE: r.grife, PRODUTO: r.produto, CODIGO: r.codigo, FORNECEDOR: r.fornecedor,
      'QTDE ESTOQUE ANTES DA COMPRA': r.estoqueAntes ?? '',
      'DATA 1A COMPRA': ppBR(r.compra1), 'DATA ULTIMA COMPRA': r.nCompras > 1 ? ppBR(r.compraUlt) : '',
      'QTDE COMPRADA': r.qtdComprada, 'QTDE VENDIDA': r.vendida, 'QTDE SALDO HOJE': r.saldo,
      '1A VENDA': ppBR(r.venda1), 'ULTIMA VENDA': ppBR(r.vendaUlt),
      'DIAS ATE 1A VENDA': r.venda1 ? ppDiasEntre(r.compra1, r.venda1) : '',
      'DIAS SEM VENDER': r.sit === 'nao' ? ppDias(r.compra1) ?? '' : (r.vendaUlt && r.saldo > 0 ? ppDias(r.vendaUlt) ?? '' : ''),
      'CUSTO COMPRA UNIT': Math.round((r.custoCompra || 0) * 100) / 100, 'CUSTO EM ESTOQUE': Math.round(r.custoParado * 100) / 100,
      NOTA: r.nota, 'QTDE COMPRAS NO PERIODO': r.nCompras
    }, { produto: r, todos })).sort((a, b) => a.LOJA.localeCompare(b.LOJA, 'pt-BR', { numeric: true }) || b['CUSTO EM ESTOQUE'] - a['CUSTO EM ESTOQUE']));
  } else {
    // o resumo conta TODOS os comprados da grife (o % vendidos faz sentido); o botão escolhe quais aparecem
    const g = new Map();
    todos.forEach(r => {
      const k = [r.loja, r.linha, r.grife].join('|');
      const x = g.get(k) || { LOJA: r.loja, LINHA: r.linha || '—', GRIFE: r.grife || '—', _itens: [], _prod: 0, _vend: 0, _tudo: 0, _nao: 0, _comp: 0, _vendQ: 0, _saldo: 0, _custo: 0, _dias: [] };
      x._itens.push(r); x._prod++; x._comp += r.qtdComprada; x._vendQ += r.vendida; x._saldo += Math.max(0, r.saldo);
      if (r.sit === 'vendidos') { x._vend++; if (r.rotulo === 'vendeu tudo') x._tudo++; if (r.venda1) x._dias.push(ppDiasEntre(r.compra1, r.venda1)); }
      if (r.sit === 'nao') x._nao++;
      if (r.sit === 'vendidos' || r.sit === 'nao') x._custo += r.custoParado;
      g.set(k, x);
    });
    const media = l => l.length ? Math.round(l.reduce((a, b) => a + b, 0) / l.length) : '';
    const mostrar = x => pp.situacao === 'todos' || (pp.situacao === 'vendidos' ? x._vend > 0 : x._nao > 0);
    ppGrade.op.nomeArquivo = 'compras_resumo_' + nomeSit;
    ppGrade.op.primeiras = ['LOJA', 'LINHA', 'GRIFE'];
    ppGrade.definir([...g.values()].filter(mostrar).map(x => ppLigar({
      LOJA: x.LOJA, LINHA: x.LINHA, GRIFE: x.GRIFE, 'QTDE PRODUTOS': x._prod,
      'QTDE VENDIDOS': x._vend, 'QTDE VENDEU TUDO': x._tudo, 'QTDE NAO VENDIDOS': x._nao,
      '% VENDIDOS': (x._vend + x._nao) ? Math.round(x._vend / (x._vend + x._nao) * 1000) / 10 : '',
      'QTDE PECAS COMPRADAS': x._comp, 'QTDE PECAS VENDIDAS': x._vendQ, 'QTDE SALDO HOJE': x._saldo,
      'MEDIA DIAS ATE 1A VENDA': media(x._dias), 'CUSTO EM ESTOQUE': Math.round(x._custo * 100) / 100
    }, { grupo: x._itens, todos })).sort((a, b) => a.LOJA.localeCompare(b.LOJA, 'pt-BR', { numeric: true }) || b['CUSTO EM ESTOQUE'] - a['CUSTO EM ESTOQUE']));
  }
  document.querySelectorAll('#ppVisao button').forEach(b => b.classList.toggle('ativo', b.dataset.v === pp.visao));
  document.querySelectorAll('#ppSituacao button').forEach(b => b.classList.toggle('ativo', b.dataset.s === pp.situacao));
}

function ppEscolherSituacao(s) { pp.situacao = s; ppDesenhar(); }
function ppEscolherVisao(v) { pp.visao = v; ppDesenhar(); }

// ------------------------------------------------------------ triângulo ▶ (detalhe da linha)
function ppLigar(linha, fonte) { ppFonte.set(linha, fonte); return linha; }
const ppSitIcone = r => r.rotulo === 'vendeu tudo' ? '✅' : r.rotulo === 'vendeu parte' ? '🟡' : r.sit === 'nao' ? '⛔' : '↪️';
const ppSemVender = r => r.sit === 'nao' ? ppDias(r.compra1) : (r.vendaUlt && r.saldo > 0 ? ppDias(r.vendaUlt) : null);

function ppDetalhe(linha) {
  const f = ppFonte.get(linha);
  if (!f) return '';
  return f.grupo ? ppDetalheGrupo(f.grupo) : ppDetalheProduto(f.produto, f.todos);
}

/** Linha "por loja e grife": os produtos dessa grife na loja (na situação escolhida). */
function ppDetalheGrupo(itens) {
  const sit = pp.situacao;
  const lista = itens.filter(r => sit === 'todos' || r.sit === sit)
    .sort((a, b) => (a.sit === 'nao' ? 0 : 1) - (b.sit === 'nao' ? 0 : 1) || b.custoParado - a.custoParado);
  if (!lista.length) return '<small class="cm-nota">Nenhum produto nesta situação.</small>';
  const max = 200;
  return `<div class="pp-det-tab"><table>
    <thead><tr><th></th><th>Código</th><th>Produto</th><th>Situação</th><th class="gx-num">Antes</th><th class="gx-num">Comprada</th><th class="gx-num">Vendida</th><th class="gx-num">Saldo</th>
      <th>1ª compra</th><th>Últ. venda</th><th class="gx-num">Dias sem vender</th><th class="gx-num">Custo em estoque</th></tr></thead>
    <tbody>${lista.slice(0, max).map(r => `<tr><td>${ppSitIcone(r)}</td><td>${escHTML(r.codigo || '')}</td><td>${escHTML(r.produto || '')}${ppIcones(r.produto, r.grife, r.custoCompra)}</td><td>${escHTML(r.rotulo)}</td>
      <td class="gx-num">${ppN(r.estoqueAntes || 0)}</td><td class="gx-num">${ppN(r.qtdComprada)}</td><td class="gx-num">${ppN(r.vendida)}</td><td class="gx-num">${ppN(r.saldo)}</td>
      <td>${ppBR(r.compra1)}</td><td>${ppBR(r.vendaUlt)}</td><td class="gx-num">${ppSemVender(r) ?? ''}</td><td class="gx-num">${ppR(r.custoParado)}</td></tr>`).join('')}</tbody>
  </table>${lista.length > max ? `<small class="cm-nota">Mostrando ${max} de ${lista.length}. Use a visão 📋 Por produto para ver todos.</small>` : ''}</div>`;
}

/** Linha "por produto": a história da compra e como o mesmo código está nas outras lojas. */
function ppDetalheProduto(r, todos) {
  const fato = (t, v) => `<div><span>${t}</span><b>${v === '' || v == null ? '—' : v}</b></div>`;
  const ate1 = r.venda1 ? ppDiasEntre(r.compra1, r.venda1) : '';
  const outras = (todos || []).filter(o => o !== r && (o.codigo || o.produto) === (r.codigo || r.produto) && o.loja !== r.loja);
  const linhaTempo = [
    r.estoqueAntes ? `tinha <b>${ppN(r.estoqueAntes)}</b> antes` : '',
    `comprou <b>${ppN(r.qtdComprada)}</b> em ${ppBR(r.compra1)}${r.nCompras > 1 ? ` (${r.nCompras} compras, última ${ppBR(r.compraUlt)})` : ''}`,
    r.vendida > 0 ? `vendeu <b>${ppN(r.vendida)}</b> (1ª em ${ppBR(r.venda1)}${ate1 !== '' ? `, ${ate1} d depois` : ''}; última ${ppBR(r.vendaUlt)})` : '<b>nenhuma venda</b> desde a compra',
    r.ajustes ? `ajustes/transferências ${ppN(r.ajustes)}` : '',
    `saldo hoje <b>${ppN(r.saldo)}</b>`
  ].filter(Boolean).join(' → ');
  return `<div class="pp-det">
    <p class="pp-det-tempo">${ppSitIcone(r)} ${linhaTempo}</p>
    <div class="pp-det-fatos">
      ${fato('Nota', escHTML(r.nota || ''))}${fato('Fornecedor', escHTML(r.fornecedor || ''))}
      ${fato('Custo compra unit.', ppR(r.custoCompra))}${fato('Preço médio', ppR(r.precoMedio))}
      ${fato('Custo em estoque', ppR(r.custoParado))}${fato('Dias sem vender', ppSemVender(r) ?? '')}
    </div>
    ${outras.length ? `<h5>Mesmo código em outras lojas</h5><div class="pp-det-tab"><table>
      <thead><tr><th>Loja</th><th>Situação</th><th class="gx-num">Comprada</th><th class="gx-num">Vendida</th><th class="gx-num">Saldo</th><th>1ª compra</th><th>Últ. venda</th></tr></thead>
      <tbody>${outras.map(o => `<tr><td>${escHTML(ppNomeLoja(o.loja))}</td><td>${ppSitIcone(o)} ${escHTML(o.rotulo)}</td><td class="gx-num">${ppN(o.qtdComprada)}</td><td class="gx-num">${ppN(o.vendida)}</td><td class="gx-num">${ppN(o.saldo)}</td><td>${ppBR(o.compra1)}</td><td>${ppBR(o.vendaUlt)}</td></tr>`).join('')}</tbody>
    </table></div>` : '<small class="cm-nota">Este código não foi comprado em outra loja no período.</small>'}
  </div>`;
}
