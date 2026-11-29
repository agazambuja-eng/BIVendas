/**
 * Configurações › 📜 Log de acesso (administrador ou permissão "Log de acesso").
 * Lê /api/log (servidor) do período e filtra aqui: por usuário, tipo de ação e texto.
 */
const $l = id => document.getElementById(id);
const lg = { linhas: [], filtradas: [], acoes: {}, visao: 'usuarios', mostrar: 200 };

const TIPO_ACAO = acao => {
  if (acao === 'login_falhou') return 'erro';
  if (['login', 'logout', 'pagina', 'aba', 'senha_trocar'].includes(acao)) return 'acesso';
  if (/^ia_/.test(acao)) return 'ia';
  if (/^(consulta|estoque|savwin_precos)/.test(acao)) return 'consulta';
  return 'alteracao';
};
const ICONE_TIPO = { acesso: '🔑', consulta: '🔎', ia: '🤖', alteracao: '✏️', erro: '⚠️' };
const NOME_ABA = { dashboard: 'Dashboard', metas: 'Metas', cards: 'Visão Geral', produtos: 'Produtos', comparativo: 'Comparativo', comissao: 'Comissão', cmv: 'CMV', detalhes: 'Detalhes' };
const NOME_PAGINA = { '/inicio.html': 'Início', '/index.html': 'BI', '/usuarios.html': 'Usuários', '/vendedores.html': 'Vendedores', '/configuracao-bi.html': 'Configuração do BI',
  '/conexao-savwin-usuarios.html': 'Conexão SavWin', '/metas-config.html': 'Metas', '/log-acesso.html': 'Log de acesso', '/configuracoes.html': 'Configurações',
  '/compras.html': 'Compras', '/compras-solicitar.html': 'Solicitar compras', '/compras-aprovacao.html': 'Aprovação de compras', '/compras-catalogo.html': 'Catálogo de compras' };

const ehErro = l => l.acao === 'login_falhou' || (l.status && l.status >= 400);
const dataHora = iso => { const d = new Date(iso); return d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' }); };
const quem = l => l.nome || l.login || '(sem login)';
const chaveUsuario = l => l.usuario_id || ('login:' + (l.login || '?'));

function dispositivo(ua) {
  const u = String(ua || '');
  if (!u) return '';
  const so = /iPhone|iPad/.test(u) ? 'iPhone/iPad' : /Android/.test(u) ? 'Android' : /Windows/.test(u) ? 'Windows' : /Mac OS/.test(u) ? 'Mac' : /Linux/.test(u) ? 'Linux' : '';
  const nav = /Edg\//.test(u) ? 'Edge' : /OPR\//.test(u) ? 'Opera' : /Chrome\//.test(u) ? 'Chrome' : /Firefox\//.test(u) ? 'Firefox' : /Safari\//.test(u) ? 'Safari' : '';
  return [so, nav].filter(Boolean).join(' · ') || u.slice(0, 40);
}

/** Detalhe legível: "Lojas: 520,521 · Período: 01/11/2026 a 25/11/2026". */
function textoDetalhe(l) {
  const d = l.detalhe || {};
  if (l.acao === 'pagina') return NOME_PAGINA[d.pagina] || d.pagina || '';
  if (l.acao === 'aba') return NOME_ABA[d.aba] || d.aba || '';
  const partes = [];
  const ini = d.DATAINICIAL || d.VENCIMENTO1 || d.inicio, fim = d.DATAFINAL || d.VENCIMENTO2 || d.fim;
  Object.entries(d).forEach(([k, v]) => {
    if (['DATAINICIAL', 'DATAFINAL', 'VENCIMENTO1', 'VENCIMENTO2', 'inicio', 'fim'].includes(k)) return;
    if (v === null || v === undefined || v === '' || v === false) return;
    const nome = { LOJAS: 'Lojas', usuario: 'Usuário', usuarioId: 'Usuário', motivo: 'Motivo', MESES: 'Meses', loja: 'Loja', meta: 'Meta' }[k] || k.charAt(0).toUpperCase() + k.slice(1).toLowerCase().replace(/_/g, ' ');
    let val = Array.isArray(v) ? v.join(', ') : typeof v === 'object' ? JSON.stringify(v) : v;
    if (k === 'usuarioId') { const alvo = lg.linhas.find(x => x.usuario_id === v); if (alvo) val = quem(alvo); }
    if (k === 'meta' && typeof v === 'number') val = v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    partes.push(`${nome}: ${val}`);
  });
  const br = s => /^\d{4}-\d{2}-\d{2}/.test(String(s)) ? String(s).slice(0, 10).split('-').reverse().join('/') : s;
  if (ini || fim) partes.unshift(`Período: ${br(ini || '')}${fim ? ' a ' + br(fim) : ''}`);
  return partes.join(' · ');
}

function logMsg(t, tipo = '') { const el = $l('msgLog'); el.className = 'acesso-msg ' + tipo; el.textContent = t || ''; }

async function logConsultar() {
  const bt = $l('btnLogConsultar'); bt.disabled = true; bt.textContent = 'Consultando…';
  logMsg('');
  try {
    const qs = new URLSearchParams({ de: $l('logDe').value, ate: $l('logAte').value, limite: 5000 });
    const resp = await fetchAutenticado('/api/log?' + qs);
    const j = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(j.error || `Erro ${resp.status}`);
    lg.linhas = j.linhas || []; lg.acoes = j.acoes || {};
    if (lg.linhas.length >= (j.limite || 5000)) logMsg(`Mostrando os ${lg.linhas.length.toLocaleString('pt-BR')} eventos mais recentes do período. Diminua o período para ver tudo.`, 'erro');
    const usuarios = new Map();
    lg.linhas.forEach(l => { if (!usuarios.has(chaveUsuario(l))) usuarios.set(chaveUsuario(l), quem(l)); });
    const sel = $l('logUsuario'), atual = sel.value;
    sel.innerHTML = '<option value="">Todos os usuários</option>' + [...usuarios].sort((a, b) => a[1].localeCompare(b[1], 'pt-BR'))
      .map(([k, n]) => `<option value="${escHTML(k)}">${escHTML(n)}</option>`).join('');
    if ([...usuarios.keys()].includes(atual)) sel.value = atual;
    logFiltrar();
  } catch (e) {
    lg.linhas = []; logFiltrar(); logMsg(e.message, 'erro');
  } finally { bt.disabled = false; bt.textContent = 'Consultar'; }
}

function logFiltrar() {
  const u = $l('logUsuario').value, t = $l('logTipo').value, busca = $l('logBusca').value.trim().toLowerCase();
  lg.filtradas = lg.linhas.filter(l =>
    (!u || chaveUsuario(l) === u) &&
    (!t || (t === 'erro' ? ehErro(l) : TIPO_ACAO(l.acao) === t)) &&
    (!busca || [quem(l), l.login, l.ip, lg.acoes[l.acao] || l.acao, textoDetalhe(l), dispositivo(l.navegador)].join(' ').toLowerCase().includes(busca)));
  lg.mostrar = 200;
  logDesenharCards(); logDesenharUsuarios(); logDesenharEventos();
}

function logDesenharCards() {
  const L = lg.filtradas;
  const n = f => L.filter(f).length.toLocaleString('pt-BR');
  const usuarios = new Set(L.filter(l => l.usuario_id).map(l => l.usuario_id)).size;
  $l('logCards').innerHTML = [
    ['Eventos', L.length.toLocaleString('pt-BR'), 'no período filtrado'],
    ['Usuários', usuarios.toLocaleString('pt-BR'), 'com alguma ação'],
    ['Logins', n(l => l.acao === 'login'), 'entradas no BI'],
    ['Consultas e IA', n(l => ['consulta', 'ia'].includes(TIPO_ACAO(l.acao))), 'vendas, CMV, comissão, estoque, IA'],
    ['Alterações', n(l => TIPO_ACAO(l.acao) === 'alteracao'), 'usuários, metas, configurações'],
    ['Erros / recusas', n(ehErro), 'login recusado ou falha', 'alerta']
  ].map(([t, v, s, c]) => `<div class="log-card ${c || ''}"><span>${t}</span><b>${v}</b><small>${s}</small></div>`).join('');
}

function logDesenharUsuarios() {
  const por = new Map();
  lg.filtradas.forEach(l => {
    const k = chaveUsuario(l);
    const r = por.get(k) || { k, nome: quem(l), login: l.login, ultimo: l.quando, ultimoIp: l.ip, disp: dispositivo(l.navegador), logins: 0, paginas: 0, consultas: 0, ia: 0, alteracoes: 0, erros: 0, total: 0 };
    r.total++;
    if (l.acao === 'login') r.logins++;
    if (l.acao === 'pagina' || l.acao === 'aba') r.paginas++;
    const tp = TIPO_ACAO(l.acao);
    if (tp === 'consulta') r.consultas++; if (tp === 'ia') r.ia++; if (tp === 'alteracao') r.alteracoes++;
    if (ehErro(l)) r.erros++;
    if (l.quando > r.ultimo) { r.ultimo = l.quando; r.ultimoIp = l.ip; r.disp = dispositivo(l.navegador); }
    por.set(k, r);
  });
  const lista = [...por.values()].sort((a, b) => b.ultimo.localeCompare(a.ultimo));
  $l('logUsuarios').innerHTML = lista.length ? `<table class="tabela-usuarios log-tabela">
    <thead><tr><th>Usuário</th><th>Último acesso</th><th class="num">Logins</th><th class="num">Páginas/abas</th><th class="num">Consultas</th><th class="num">IA</th><th class="num">Alterações</th><th class="num">Erros</th><th>Último IP · dispositivo</th></tr></thead>
    <tbody>${lista.map(r => `<tr class="log-clicavel" onclick="logVerUsuario('${escHTML(r.k)}')" title="Ver os eventos de ${escHTML(r.nome)}">
      <td><strong>${escHTML(r.nome)}</strong>${r.login && r.login !== r.nome ? `<br><small>${escHTML(r.login)}</small>` : ''}</td>
      <td>${dataHora(r.ultimo)}</td><td class="num">${r.logins}</td><td class="num">${r.paginas}</td><td class="num">${r.consultas}</td>
      <td class="num">${r.ia}</td><td class="num">${r.alteracoes}</td><td class="num ${r.erros ? 'log-erro' : ''}">${r.erros}</td>
      <td><small>${escHTML(r.ultimoIp || '')}${r.disp ? ' · ' + escHTML(r.disp) : ''}</small></td></tr>`).join('')}</tbody></table>`
    : '<p class="log-vazio">Nenhum evento no período.</p>';
}

function logDesenharEventos() {
  const L = lg.filtradas.slice(0, lg.mostrar);
  $l('logEventos').innerHTML = L.length ? `<table class="tabela-usuarios log-tabela">
    <thead><tr><th>Data e hora</th><th>Usuário</th><th>Ação</th><th>Detalhe</th><th class="num">Resultado</th><th>IP · dispositivo</th></tr></thead>
    <tbody>${L.map(l => {
      const tp = TIPO_ACAO(l.acao), erro = ehErro(l);
      return `<tr class="${erro ? 'log-linha-erro' : ''}">
        <td class="log-nowrap">${dataHora(l.quando)}</td>
        <td><strong>${escHTML(quem(l))}</strong></td>
        <td class="log-nowrap"><span class="log-tipo log-${tp}">${ICONE_TIPO[tp]} ${escHTML(lg.acoes[l.acao] || l.acao)}</span></td>
        <td class="log-detalhe">${escHTML(textoDetalhe(l))}</td>
        <td class="num log-nowrap">${l.status ? `<span class="${l.status >= 400 ? 'log-erro' : 'log-ok'}">${l.status >= 400 ? 'erro ' + l.status : 'ok'}</span>${l.duracao_ms ? ` <small>${(l.duracao_ms / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}s</small>` : ''}` : (erro ? '<span class="log-erro">recusado</span>' : '')}</td>
        <td><small>${escHTML(l.ip || '')}${l.navegador ? ' · ' + escHTML(dispositivo(l.navegador)) : ''}</small></td></tr>`;
    }).join('')}</tbody></table>` : '<p class="log-vazio">Nenhum evento com esses filtros.</p>';
  const resto = lg.filtradas.length - L.length;
  $l('logMais').innerHTML = lg.visao === 'eventos' && resto > 0
    ? `<button type="button" class="acesso-btn-sec" onclick="lg.mostrar += 500; logDesenharEventos()">Mostrar mais (${resto.toLocaleString('pt-BR')} restantes)</button>` : '';
}

function logVisao(v) {
  lg.visao = v;
  document.querySelectorAll('.log-abas button').forEach(b => b.classList.toggle('ativo', b.dataset.v === v));
  $l('logUsuarios').style.display = v === 'usuarios' ? '' : 'none';
  $l('logEventos').style.display = v === 'eventos' ? '' : 'none';
  logDesenharEventos();
}
function logVerUsuario(k) { $l('logUsuario').value = k; logFiltrar(); logVisao('eventos'); }

function logExportar() {
  if (!lg.filtradas.length) return logMsg('Nada para exportar.', 'erro');
  const cel = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const linhas = [['Data e hora', 'Usuário', 'Login', 'Ação', 'Detalhe', 'Resultado', 'Tempo (s)', 'IP', 'Dispositivo'].map(cel).join(';')]
    .concat(lg.filtradas.map(l => [dataHora(l.quando), quem(l), l.login, lg.acoes[l.acao] || l.acao, textoDetalhe(l),
      l.status ? (l.status >= 400 ? 'erro ' + l.status : 'ok') : (ehErro(l) ? 'recusado' : ''),
      l.duracao_ms ? (l.duracao_ms / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) : '', l.ip, dispositivo(l.navegador)].map(cel).join(';')));
  const blob = new Blob(['﻿' + linhas.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `log-acesso-${$l('logDe').value}-a-${$l('logAte').value}.csv`;
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

(async () => {
  await exigirLogin();
  montarBarraUsuario($l('barraUsuario'));
  montarSubmenuConfig($l('submenuConfig'), 'log');
  if (!podeVerLog()) { location.replace('/inicio.html?semAcesso=ver_log'); return; }
  const hoje = new Date(), iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  $l('logAte').value = iso(hoje);
  $l('logDe').value = iso(new Date(hoje.getTime() - 6 * 864e5));
  await logConsultar();
})();
