/**
 * Configurações › Usuários › 🧩 Matriz de acessos.
 * Usuários nas linhas e as definições nas colunas, em três visões:
 *   Acessos (permissões + ativo) · Abas do BI · Lojas.
 * Marca/desmarca direto na grade (ou a coluna inteira pelo cabeçalho), vê quantas
 * alterações estão pendentes e grava tudo de uma vez.
 * Usa o que usuarios.js já carregou (usuarios, PERMS, ABAS_BI, lojasCadastro, lojasPorUsuario).
 */
const MX_NOMES = {
  acessar_bi: '📊 Acessar BI', criar_metas: '➕ Incluir metas', alterar_metas: '✏️ Alterar metas', excluir_metas: '🗑️ Excluir metas',
  solicitar_compras: '🛒 Solicitar compras', aprovar_compras: '✅ Aprovar compras',
  solicitar_servicos: '🛠️ Solicitar serviços', aprovar_servicos: '✅ Aprovar serviços', cadastros_solicitacoes: '🗂️ Cadastros',
  configurar_bi: '🛠️ Config. BI',
  conexao_savwin: '🔌 Conexão SavWin', ver_log: '📜 Log de acesso', gerenciar_usuarios: '⚙️ Administrador'
};
const mx = { visao: 'acessos', edit: new Map() };   // edit: id -> estado editado

/** Estado atual (salvo) do usuário no formato da matriz. */
function mxOriginal(u) {
  const perms = {};
  PERMS.forEach(p => { perms[p] = !!u['pode_' + p]; });
  return {
    perms, ativo: !!u.ativo, todas: !!u.todas_lojas,
    abas: new Set(Array.isArray(u.abas_bloqueadas) ? u.abas_bloqueadas : []),     // bloqueadas
    lojas: new Set((lojasPorUsuario[u.id] || []).map(Number))
  };
}
const mxClonar = e => ({ perms: { ...e.perms }, ativo: e.ativo, todas: e.todas, abas: new Set(e.abas), lojas: new Set(e.lojas) });
const mxEstado = u => mx.edit.get(u.id) || mxOriginal(u);
const mxIgualSet = (a, b) => a.size === b.size && [...a].every(x => b.has(x));

/** O que mudou num usuário (vazio = nada). */
function mxDiferencas(u) {
  if (!mx.edit.has(u.id)) return [];
  const o = mxOriginal(u), e = mx.edit.get(u.id), d = [];
  PERMS.forEach(p => { if (o.perms[p] !== e.perms[p]) d.push(`${e.perms[p] ? '+' : '−'}${MX_NOMES[p] || p}`); });
  if (o.ativo !== e.ativo) d.push(e.ativo ? '+ativo' : '−ativo');
  if (!mxIgualSet(o.abas, e.abas)) d.push('abas');
  if (o.todas !== e.todas || !mxIgualSet(o.lojas, e.lojas)) d.push('lojas');
  return d;
}
const mxPendentes = () => usuarios.filter(u => mxDiferencas(u).length);

function mxUsuariosVisiveis() {
  const busca = ($('buscaUsuario').value || '').trim().toLowerCase();
  const inativos = $('mostrarInativos').checked;
  return usuarios.filter(u => (inativos || u.ativo || (mx.edit.has(u.id) && mx.edit.get(u.id).ativo !== u.ativo)) &&
    (!busca || u.nome.toLowerCase().includes(busca) || u.login.includes(busca)));
}
const mxSouEu = u => perfilAtual && u.id === perfilAtual.id;

/** Colunas da visão atual: { chave, titulo, dica, ler(estado), gravar(estado, v), travado(u, estado) } */
function mxColunas() {
  if (mx.visao === 'abas') {
    if (!temColunaAbas()) return [];
    return ABAS_BI.map(([k, rot]) => ({
      chave: 'aba_' + k, titulo: rot, ler: e => !e.abas.has(k),
      gravar: (e, v) => { if (v) e.abas.delete(k); else e.abas.add(k); },
      travado: u => !!u.grupo_id
    }));
  }
  if (mx.visao === 'lojas') {
    return [{ chave: 'todas', titulo: '🏬 Todas', dica: 'Todas as lojas, inclusive as cadastradas no futuro', ler: e => e.todas, gravar: (e, v) => { e.todas = v; } }]
      .concat(lojasCadastro.slice().sort((a, b) => Number(a.codigo) - Number(b.codigo)).map(l => ({
        chave: 'loja_' + l.codigo, titulo: String(l.codigo), sub: String(l.nome || '').split(/\s+-\s+/).pop().replace(/^0*\d+\s*/, '').slice(0, 14), dica: `${l.codigo} ${String(l.nome || '').replace(/^0*\d+\s*/, '')}${l.gerente ? ' · ' + l.gerente : ''}`,
        ler: e => e.todas || e.lojas.has(Number(l.codigo)),
        gravar: (e, v) => { if (v) e.lojas.add(Number(l.codigo)); else e.lojas.delete(Number(l.codigo)); },
        travado: (u, e) => e.todas
      })));
  }
  return PERMS.map(p => ({
    chave: 'perm_' + p, titulo: MX_NOMES[p] || p, ler: e => e.perms[p], gravar: (e, v) => { e.perms[p] = v; },
    travado: u => !!u.grupo_id || (p === 'gerenciar_usuarios' && mxSouEu(u)), dica: 'Usuário com grupo: acessos vêm do grupo'
  })).concat([{ chave: 'ativo', titulo: '✔️ Ativo', ler: e => e.ativo, gravar: (e, v) => { e.ativo = v; }, travado: u => mxSouEu(u) }]);
}

function renderizarMatriz() {
  const caixa = $('mxGrade');
  if (!caixa) return;
  document.querySelectorAll('#mxVisoes button').forEach(b => b.classList.toggle('ativo', b.dataset.v === mx.visao));
  const cols = mxColunas();
  const lista = mxUsuariosVisiveis();
  if (!cols.length) {
    caixa.innerHTML = '<p class="acesso-ajuda" style="padding:12px">Para escolher as abas, rode no Supabase o arquivo <b>database/12_abas_por_usuario.sql</b>.</p>';
  } else if (!lista.length) {
    caixa.innerHTML = '<p class="acesso-ajuda" style="padding:12px">Nenhum usuário encontrado.</p>';
  } else {
    const cab = cols.map((c, i) => {
      const marc = lista.filter(u => { const t = c.travado && c.travado(u, mxEstado(u)); return !t && c.ler(mxEstado(u)); }).length;
      const livres = lista.filter(u => !(c.travado && c.travado(u, mxEstado(u)))).length;
      return `<th class="mx-col" title="${escHTML(c.dica || c.titulo)} · clique para marcar/desmarcar a coluna toda">
        <button type="button" onclick="mxColuna(${i})">${escHTML(c.titulo)}${c.sub ? `<em>${escHTML(c.sub)}</em>` : ''}</button><small>${marc}/${livres}</small></th>`;
    }).join('');
    const corpo = lista.map(u => {
      const e = mxEstado(u), dif = mxDiferencas(u);
      return `<tr class="${dif.length ? 'mx-alterado' : ''} ${u.ativo ? '' : 'inativo'}">
        <th class="mx-nome" title="${escHTML(dif.length ? 'Alterado: ' + dif.join(', ') : u.login)}">${escHTML(u.nome)}${mxSouEu(u) ? ' <span class="chip">você</span>' : ''}<small>${escHTML(u.login)}${dif.length ? ' · ✏️ alterado' : ''}</small></th>
        ${cols.map((c, i) => {
          const trav = c.travado && c.travado(u, e);
          return `<td class="mx-cel ${trav ? 'mx-travado' : ''}"><input type="checkbox" ${c.ler(e) ? 'checked' : ''} ${trav ? 'disabled' : ''}
            onchange="mxMarcar('${u.id}', ${i}, this.checked)" aria-label="${escHTML(u.nome)} · ${escHTML(c.titulo)}"></td>`;
        }).join('')}</tr>`;
    }).join('');
    caixa.innerHTML = `<table class="mx-tabela"><thead><tr><th class="mx-nome">Usuário</th>${cab}</tr></thead><tbody>${corpo}</tbody></table>`;
  }
  mxBarra();
}

function mxBarra() {
  const n = mxPendentes().length;
  $('mxPendentes').textContent = n ? `${n} usuário(s) com alteração não salva` : 'Nenhuma alteração pendente';
  $('mxPendentes').className = 'mx-pendentes' + (n ? ' tem' : '');
  $('btnMxSalvar').disabled = !n; $('btnMxDescartar').disabled = !n;
  $('btnMxSalvar').textContent = n ? `💾 Salvar alterações (${n})` : '💾 Salvar alterações';
}

function mxEditar(u) { if (!mx.edit.has(u.id)) mx.edit.set(u.id, mxClonar(mxOriginal(u))); return mx.edit.get(u.id); }
function mxLimparSemDiferenca(u) { if (mx.edit.has(u.id) && !mxDiferencas(u).length) mx.edit.delete(u.id); }

function mxMarcar(id, iCol, valor) {
  const u = usuarios.find(x => x.id === id);
  const c = mxColunas()[iCol];
  if (!u || !c) return;
  c.gravar(mxEditar(u), valor);
  mxLimparSemDiferenca(u);
  renderizarMatriz();
}
/** Cabeçalho: se todos (livres) estão marcados, desmarca a coluna; senão, marca todos. */
function mxColuna(iCol) {
  const c = mxColunas()[iCol];
  const lista = mxUsuariosVisiveis().filter(u => !(c.travado && c.travado(u, mxEstado(u))));
  if (!lista.length) return;
  const todosMarcados = lista.every(u => c.ler(mxEstado(u)));
  lista.forEach(u => { c.gravar(mxEditar(u), !todosMarcados); mxLimparSemDiferenca(u); });
  renderizarMatriz();
}
function mxVisao(v) { mx.visao = v; renderizarMatriz(); }
function mxDescartar() { if (confirm('Descartar todas as alterações não salvas?')) { mx.edit.clear(); renderizarMatriz(); } }

async function mxSalvar() {
  const lista = mxPendentes();
  if (!lista.length) return;
  // mesma regra do formulário: quem acessa o BI precisa de loja e de pelo menos uma aba
  const problemas = [];
  lista.forEach(u => {
    const e = mx.edit.get(u.id);
    if (e.perms.acessar_bi && e.ativo && !e.todas && !e.lojas.size) problemas.push(`${u.nome}: sem nenhuma loja`);
    if (e.perms.acessar_bi && temColunaAbas() && e.abas.size >= ABAS_BI.length) problemas.push(`${u.nome}: sem nenhuma aba do BI`);
  });
  if (problemas.length) return mensagem('msgUsuarios', 'Corrija antes de salvar: ' + problemas.join(' · '), 'erro');
  if (!confirm(`Salvar as alterações de ${lista.length} usuário(s)?`)) return;
  const bt = $('btnMxSalvar'); bt.disabled = true; bt.textContent = 'Salvando…';
  const erros = [];
  let ok = 0;
  for (const u of lista) {
    const e = mx.edit.get(u.id), o = mxOriginal(u), dif = mxDiferencas(u);
    try {
      const alt = { ativo: e.ativo, todas_lojas: e.todas };
      PERMS.forEach(p => { alt['pode_' + p] = e.perms[p]; });
      if (temColunaAbas()) alt.abas_bloqueadas = [...e.abas];
      if (mxSouEu(u)) { alt.pode_gerenciar_usuarios = true; alt.ativo = true; }   // proteção extra
      const { data, error } = await supabaseBI.from('usuarios').update(alt).eq('id', u.id).select();
      if (error) throw error;
      if (!data || !data.length) throw new Error('nada foi alterado (sem permissão?)');
      if (o.todas !== e.todas || !mxIgualSet(o.lojas, e.lojas)) await salvarLojasUsuario(u.id, e.todas, [...e.lojas]);
      registrarLog('usuario_alterar', { usuario: u.login, via: 'matriz de acessos', mudancas: dif });
      mx.edit.delete(u.id);
      ok++;
    } catch (err) { erros.push(`${u.nome}: ${err.message}`); }
  }
  await carregarUsuarios();
  mensagem('msgUsuarios', erros.length ? `${ok} salvo(s). Falharam: ${erros.join(' · ')}` : `✅ ${ok} usuário(s) atualizado(s).`, erros.length ? 'erro' : 'ok');
}

/** Lista × Matriz no topo da página. */
function usuVisao(v) {
  if (v === 'lista' && mxPendentes().length && !confirm('Há alterações não salvas na matriz. Sair mesmo assim? (elas ficam guardadas até recarregar a página)')) return;
  document.querySelectorAll('#usuVisao button').forEach(b => b.classList.toggle('ativo', b.dataset.v === v));
  $('visaoLista').style.display = v === 'lista' ? '' : 'none';
  $('visaoMatriz').style.display = v === 'matriz' ? '' : 'none';
  const main = document.querySelector('main.acesso-conteudo');
  if (main) main.classList.toggle('mx-largo', v === 'matriz');
  if (v === 'matriz') renderizarMatriz(); else renderizarUsuarios();
}
window.addEventListener('beforeunload', e => { if (typeof usuarios !== 'undefined' && mxPendentes().length) { e.preventDefault(); e.returnValue = ''; } });
