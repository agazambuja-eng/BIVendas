/**
 * Configurações › Grupos de usuários (tabela grupos_usuarios, database/21).
 * O grupo define acessos e abas do BI; o banco copia para os usuários do grupo.
 * Só quem tem "Criar usuários e dar acessos".
 */
const $ = id => document.getElementById(id);
function mensagem(elId, texto, tipo = '') { const el = $(elId); if (!el) return; el.textContent = texto || ''; el.className = 'acesso-msg ' + tipo; }

// mesma ordem e nomes curtos do cadastro de usuários (compras e serviços separados)
const G_PERMS = [
  ['acessar_bi', '📊 BI'], ['criar_metas', '➕ Metas'], ['alterar_metas', '✏️ Metas'], ['excluir_metas', '🗑️ Metas'],
  ['solicitar_compras', '🛒 Solicita compras'], ['aprovar_compras', '✅ Aprova compras'],
  ['solicitar_servicos', '🛠️ Solicita serviços'], ['aprovar_servicos', '✅ Aprova serviços'],
  ['cadastros_solicitacoes', '🗂️ Cadastros'], ['configurar_bi', '🛠️ Config. BI'], ['conexao_savwin', '🔌 SavWin'],
  ['ver_log', '📜 Log'], ['gerenciar_usuarios', '⚙️ Administrador']
];
let grupos = [];
let membros = {};          // grupo_id -> [{nome, login, ativo}]
let grupoEmEdicao = null;

async function carregarGrupos() {
  const [g, u] = await Promise.all([
    supabaseBI.from('grupos_usuarios').select('*').order('nome'),
    supabaseBI.from('usuarios').select('id, nome, login, ativo, grupo_id').order('nome')
  ]);
  if (g.error) {
    $('corpoGrupos').innerHTML = '';
    return mensagem('msgGrupos', 'Grupos indisponíveis: ' + g.error.message + (/grupos_usuarios/.test(g.error.message) ? ' (rode database/21_grupos_usuarios.sql no Supabase)' : ''), 'erro');
  }
  grupos = g.data || [];
  membros = {};
  (u.data || []).forEach(x => { if (x.grupo_id) (membros[x.grupo_id] = membros[x.grupo_id] || []).push(x); });
  const semGrupo = (u.data || []).filter(x => !x.grupo_id && x.ativo);
  renderizarGrupos(semGrupo);
}

function renderizarGrupos(semGrupo = []) {
  if (!grupos.length) { $('corpoGrupos').innerHTML = '<tr><td colspan="5" style="color:#6b7280">Nenhum grupo ainda. Use "+ Novo grupo".</td></tr>'; return; }
  $('corpoGrupos').innerHTML = grupos.map(g => {
    const chips = G_PERMS.filter(([p]) => g['pode_' + p]).map(([p, r]) => `<span class="chip ${p === 'gerenciar_usuarios' ? 'admin' : ''}">${r}</span>`).join('') || '<span style="color:#9aa0a6">nenhum</span>';
    const bloq = (g.abas_bloqueadas || []).filter(k => ABAS_BI.some(a => a[0] === k));
    const abas = !g.pode_acessar_bi ? '—' : bloq.length ? ABAS_BI.filter(a => !bloq.includes(a[0])).map(a => a[1]).join(', ') : 'Todas';
    const ms = membros[g.id] || [];
    return `<tr>
      <td><strong>${escHTML(g.nome)}</strong>${g.descricao ? `<br><small style="color:#6b7280">${escHTML(g.descricao)}</small>` : ''}</td>
      <td>${chips}</td>
      <td><small>${escHTML(abas)}</small></td>
      <td title="${escHTML(ms.map(m => m.nome).join(', '))}">${ms.length ? `<b>${ms.length}</b> · <small>${escHTML(ms.slice(0, 4).map(m => m.nome.split(' ')[0]).join(', '))}${ms.length > 4 ? '…' : ''}</small>` : '<span style="color:#9aa0a6">nenhum</span>'}</td>
      <td class="acoes"><button type="button" onclick="abrirFormGrupo(${g.id})">Editar</button>
        <button type="button" onclick="excluirGrupo(${g.id})">Excluir</button></td>
    </tr>`;
  }).join('') + (semGrupo.length ? `<tr><td colspan="5" style="color:#6b7280; font-size:12px;">Com acessos individuais (sem grupo): ${escHTML(semGrupo.map(x => x.nome).join(', '))}</td></tr>` : '');
}

function abrirFormGrupo(id = null) {
  const g = id ? grupos.find(x => x.id === id) : null;
  grupoEmEdicao = g;
  $('tituloGrupo').textContent = g ? `Editar grupo – ${g.nome}` : 'Novo grupo';
  $('grpNome').value = g ? g.nome : '';
  $('grpDescricao').value = g ? (g.descricao || '') : '';
  G_PERMS.forEach(([p]) => { const c = $('gperm_' + p); if (c) c.checked = g ? !!g['pode_' + p] : p === 'acessar_bi'; });
  const bloq = g ? (g.abas_bloqueadas || []) : [];
  $('grpAbas').innerHTML = ABAS_BI.map(([k, r]) => `<label class="check"><input type="checkbox" id="gaba_${k}" ${bloq.includes(k) ? '' : 'checked'}> ${escHTML(r)}</label>`).join('');
  const ms = g ? (membros[g.id] || []) : [];
  $('grpMembrosAviso').textContent = ms.length ? `Ao salvar, os ${ms.length} usuário(s) deste grupo recebem estes acessos e abas: ${ms.map(m => m.nome).join(', ')}.` : '';
  mensagem('msgFormGrupo', '');
  $('modalGrupo').style.display = 'flex';
  $('grpNome').focus();
}

async function salvarGrupo(e) {
  e.preventDefault();
  const nome = $('grpNome').value.trim().replace(/\s+/g, ' ');
  if (!nome) return mensagem('msgFormGrupo', 'Informe o nome do grupo.', 'erro');
  if (grupos.some(g => g.nome.toUpperCase() === nome.toUpperCase() && (!grupoEmEdicao || g.id !== grupoEmEdicao.id))) return mensagem('msgFormGrupo', 'Já existe um grupo com esse nome.', 'erro');
  const reg = { nome, descricao: $('grpDescricao').value.trim() || null };
  G_PERMS.forEach(([p]) => { const c = $('gperm_' + p); if (c) reg['pode_' + p] = c.checked; });
  reg.abas_bloqueadas = ABAS_BI.map(([k]) => k).filter(k => !$('gaba_' + k).checked);
  if (reg.pode_acessar_bi && reg.abas_bloqueadas.length === ABAS_BI.length) return mensagem('msgFormGrupo', 'Deixe pelo menos uma aba do BI liberada (ou desmarque "Acessar o BI").', 'erro');
  // não deixar você mesmo perder o administrador
  const eu = perfilAtual && grupoEmEdicao && perfilAtual.grupo_id === grupoEmEdicao.id;
  if (eu && !reg.pode_gerenciar_usuarios) return mensagem('msgFormGrupo', 'Você está neste grupo: tirar "Criar usuários e dar acessos" tiraria o seu próprio acesso de administrador.', 'erro');
  const ms = grupoEmEdicao ? (membros[grupoEmEdicao.id] || []) : [];
  if (ms.length && !confirm(`Salvar o grupo ${nome}? Os ${ms.length} usuário(s) dele passam a ter estes acessos e abas.`)) return;
  $('btnSalvarGrupo').disabled = true;
  const { error } = grupoEmEdicao
    ? await supabaseBI.from('grupos_usuarios').update(reg).eq('id', grupoEmEdicao.id)
    : await supabaseBI.from('grupos_usuarios').insert(reg);
  $('btnSalvarGrupo').disabled = false;
  if (error) return mensagem('msgFormGrupo', 'Erro ao salvar: ' + error.message, 'erro');
  $('modalGrupo').style.display = 'none';
  if (typeof registrarLog === 'function') registrarLog(grupoEmEdicao ? 'grupo_alterar' : 'grupo_incluir', { grupo: nome, usuarios: ms.length, permissoes: Object.keys(reg).filter(k => k.startsWith('pode_') && reg[k]).map(k => k.slice(5)), abas_bloqueadas: reg.abas_bloqueadas });
  mensagem('msgGrupos', grupoEmEdicao ? `Grupo ${nome} salvo${ms.length ? ` e aplicado a ${ms.length} usuário(s)` : ''}.` : `Grupo ${nome} criado. Vincule os usuários em Usuários › Editar › Grupo.`, 'ok');
  await carregarGrupos();
}

async function excluirGrupo(id) {
  const g = grupos.find(x => x.id === id);
  const ms = membros[id] || [];
  if (perfilAtual && perfilAtual.grupo_id === id) return mensagem('msgGrupos', 'Você está neste grupo: mude o seu grupo antes de excluí-lo.', 'erro');
  if (!confirm(`Excluir o grupo ${g.nome}?` + (ms.length ? `\n\nOs ${ms.length} usuário(s) dele ficam com "acessos individuais", mantendo os acessos que têm hoje.` : ''))) return;
  const { error } = await supabaseBI.from('grupos_usuarios').delete().eq('id', id);
  if (error) return mensagem('msgGrupos', 'Erro ao excluir: ' + error.message, 'erro');
  if (typeof registrarLog === 'function') registrarLog('grupo_excluir', { grupo: g.nome, usuarios: ms.length });
  mensagem('msgGrupos', `Grupo ${g.nome} excluído.`, 'ok');
  await carregarGrupos();
}

(async () => {
  await exigirLogin('gerenciar_usuarios');
  montarBarraUsuario($('barraUsuario'));
  montarSubmenuConfig($('submenuConfig'), 'grupos');
  $('formGrupo').addEventListener('submit', salvarGrupo);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') $('modalGrupo').style.display = 'none'; });
  await carregarGrupos();
})();
