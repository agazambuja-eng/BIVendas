/**
 * Fornecedores (tabela fornecedores) e dados da empresa para o PDF do pedido de compra
 * (tabela compras_empresa). Só quem aprova compras.
 */

let fornecedores = [];
let fornEmEdicao = null;
let importForn = [];
let lojasForn = [];

async function carregarFornecedores() {
  const { data, error } = await supabaseBI.from('fornecedores').select('*').order('nome');
  if (error) {
    $('corpoForn').innerHTML = '';
    return mensagem('msgForn', 'Erro ao carregar fornecedores: ' + erroBanco(error) + (/fornecedores/.test(error.message || '') ? ' (rode database/18_compras_fornecedores_pedidos.sql)' : ''), 'erro');
  }
  fornecedores = data || [];
  renderizarFornecedores();
}

function renderizarFornecedores() {
  const busca = $('buscaForn').value.trim().toUpperCase();
  const buscaNum = busca.replace(/\D/g, '');
  const inativos = $('mostrarInativosForn').checked;
  const lista = fornecedores.filter(f => (inativos || f.ativo) && (!busca ||
    f.nome.toUpperCase().includes(busca) || String(f.email || '').toUpperCase().includes(busca) ||
    String(f.contato || '').toUpperCase().includes(busca) || (buscaNum && String(f.cnpj || '').includes(buscaNum))));
  if (!lista.length) {
    $('corpoForn').innerHTML = `<tr><td colspan="7" style="color:#6b7280">${fornecedores.length ? 'Nenhum fornecedor com esse filtro.' : 'Nenhum fornecedor ainda. Use "+ Novo fornecedor" ou "Importar planilha".'}</td></tr>`;
    return;
  }
  $('corpoForn').innerHTML = lista.map(f => `
    <tr class="${f.ativo ? '' : 'inativo'}">
      <td><strong>${escHTML(f.nome)}</strong>${f.observacao ? `<br><small class="cp-suave">${escHTML(f.observacao)}</small>` : ''}</td>
      <td>${escHTML(cnpjFormatado(f.cnpj) || '—')}</td>
      <td>${escHTML(f.telefone || '—')}</td>
      <td>${f.email ? `<a href="mailto:${escHTML(f.email)}">${escHTML(f.email)}</a>` : '—'}</td>
      <td>${escHTML(f.contato || '—')}</td>
      <td><span class="situacao ${f.ativo ? 'ativo' : 'inativo'}">${f.ativo ? 'Ativo' : 'Inativo'}</span></td>
      <td class="acoes"><button type="button" onclick="abrirFormFornecedor(${f.id})">Editar</button>
        <button type="button" onclick="alternarAtivoForn(${f.id})">${f.ativo ? 'Inativar' : 'Ativar'}</button></td>
    </tr>`).join('') + `<tr><td colspan="7" style="color:#6b7280; font-size:12px;">${lista.length} fornecedor(es)</td></tr>`;
}

function mascaraCnpj(el) {
  const d = el.value.replace(/\D/g, '').slice(0, 14);
  el.value = d.replace(/^(\d{2})(\d)/, '$1.$2').replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3').replace(/\.(\d{3})(\d)/, '.$1/$2').replace(/(\d{4})(\d)/, '$1-$2');
}

function abrirFormFornecedor(id = null) {
  fornEmEdicao = id;
  const f = id ? fornecedores.find(x => x.id === id) : null;
  $('tituloForn').textContent = f ? `Alterar ${f.nome}` : 'Novo fornecedor';
  $('fNome').value = f ? f.nome : '';
  $('fCnpj').value = f ? cnpjFormatado(f.cnpj) : '';
  $('fTel').value = f ? (f.telefone || '') : '';
  $('fEmail').value = f ? (f.email || '') : '';
  $('fContato').value = f ? (f.contato || '') : '';
  $('fObs').value = f ? (f.observacao || '') : '';
  $('fAtivo').checked = f ? f.ativo : true;
  mensagem('msgFormForn', '');
  $('modalForn').style.display = 'flex';
  $('fNome').focus();
}

/** Valida e normaliza; devolve {registro} ou {erro}. */
function registroFornecedor(dados, idAtual = null) {
  const nome = String(dados.nome || '').trim().replace(/\s+/g, ' ').toUpperCase();
  if (!nome) return { erro: 'Informe o nome.' };
  const cnpj = String(dados.cnpj || '').replace(/\D/g, '');
  if (cnpj && !cnpjValido(cnpj)) return { erro: `CNPJ ${cnpjFormatado(cnpj) || dados.cnpj} inválido (confira os dígitos).` };
  if (cnpj) {
    const dup = fornecedores.find(f => f.cnpj === cnpj && f.id !== idAtual);
    if (dup) return { erro: `Este CNPJ já está cadastrado em ${dup.nome}.` };
  }
  const email = String(dados.email || '').trim();
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { erro: `E-mail ${email} inválido.` };
  return { registro: {
    nome, cnpj: cnpj || null, telefone: String(dados.telefone || '').trim() || null, email: email || null,
    contato: String(dados.contato || '').trim() || null, observacao: String(dados.observacao || '').trim() || null,
    ativo: dados.ativo !== false
  } };
}

async function salvarFornecedor(e) {
  e.preventDefault();
  const r = registroFornecedor({ nome: $('fNome').value, cnpj: $('fCnpj').value, telefone: $('fTel').value, email: $('fEmail').value,
    contato: $('fContato').value, observacao: $('fObs').value, ativo: $('fAtivo').checked }, fornEmEdicao);
  if (r.erro) return mensagem('msgFormForn', r.erro, 'erro');
  $('btnSalvarForn').disabled = true;
  const { error } = fornEmEdicao
    ? await supabaseBI.from('fornecedores').update(r.registro).eq('id', fornEmEdicao)
    : await supabaseBI.from('fornecedores').insert(r.registro);
  $('btnSalvarForn').disabled = false;
  if (error) return mensagem('msgFormForn', 'Erro ao salvar: ' + (/duplicate|unique/i.test(error.message || '') ? 'CNPJ já cadastrado.' : erroBanco(error)), 'erro');
  $('modalForn').style.display = 'none';
  mensagem('msgForn', fornEmEdicao ? 'Fornecedor alterado.' : 'Fornecedor incluído.', 'ok');
  if (typeof registrarLog === 'function') registrarLog(fornEmEdicao ? 'fornecedor_alterar' : 'fornecedor_incluir', { nome: r.registro.nome });
  await carregarFornecedores();
}

async function alternarAtivoForn(id) {
  const f = fornecedores.find(x => x.id === id);
  if (!f) return;
  const { error } = await supabaseBI.from('fornecedores').update({ ativo: !f.ativo }).eq('id', id);
  if (error) return mensagem('msgForn', 'Erro: ' + erroBanco(error), 'erro');
  await carregarFornecedores();
}

// ---------------------------------------------------------- planilha
async function exportarFornecedores() {
  let XLSX;
  try { XLSX = await carregarSheetJS(); } catch (e) { return mensagem('msgForn', escHTML(e.message), 'erro'); }
  const cab = ['id', 'nome', 'cnpj', 'telefone', 'email', 'contato', 'observacao', 'ativo'];
  const linhas = fornecedores.map(f => [f.id, f.nome, cnpjFormatado(f.cnpj), f.telefone || '', f.email || '', f.contato || '', f.observacao || '', f.ativo ? 'S' : 'N']);
  const ws = XLSX.utils.aoa_to_sheet([cab, ...linhas]);
  ws['!cols'] = [{ wch: 6 }, { wch: 40 }, { wch: 20 }, { wch: 18 }, { wch: 30 }, { wch: 20 }, { wch: 40 }, { wch: 7 }];
  const ajuda = XLSX.utils.aoa_to_sheet([
    ['Como preencher a aba Fornecedores'], [''],
    ['id', 'Gerado pelo sistema. Fornecedor NOVO: deixe vazio. Para ALTERAR, mantenha o id.'],
    ['nome', 'Obrigatório (vai em maiúsculas).'],
    ['cnpj', 'Opcional. Com ou sem pontuação; é conferido o dígito.'],
    ['telefone, email, contato, observacao', 'Opcionais.'],
    ['ativo', 'S = aparece na aprovação; N = inativo. Vazio = S para novos e sem mudança para os cadastrados.'], [''],
    ['Importe em Compras › Fornecedores › Importar planilha. Nada é apagado; sem id e com CNPJ ou nome igual a um cadastrado, atualiza esse.']
  ]);
  ajuda['!cols'] = [{ wch: 30 }, { wch: 100 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Fornecedores');
  XLSX.utils.book_append_sheet(wb, ajuda, 'Como preencher');
  XLSX.writeFile(wb, `fornecedores_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

function abrirImportarFornecedores() {
  importForn = [];
  $('arquivoForn').value = '';
  $('previaForn').innerHTML = '';
  $('btnConfirmarForn').disabled = true;
  mensagem('msgImportarForn', '');
  $('modalImportarForn').style.display = 'flex';
}

async function lerArquivoFornecedores(arquivo) {
  if (!arquivo) return;
  try {
    let linhas;
    if (/\.xlsx?$/i.test(arquivo.name)) {
      const XLSX = await carregarSheetJS();
      const wb = XLSX.read(await arquivo.arrayBuffer(), { type: 'array' });
      const aba = wb.Sheets['Fornecedores'] || wb.Sheets[wb.SheetNames[0]];
      linhas = XLSX.utils.sheet_to_json(aba, { header: 1, raw: false, defval: '' });
    } else {
      const texto = await arquivo.text();
      const ls = texto.split(/\r?\n/).filter(l => l.trim());
      const sep = ls.length && (ls[0].match(/;/g) || []).length >= (ls[0].match(/,/g) || []).length ? ';' : ',';
      linhas = ls.map(l => l.split(sep).map(c => c.replace(/^"|"$/g, '')));
    }
    processarFornecedores(linhas.map(l => l.map(c => String(c ?? '').trim())).filter(l => l.some(c => c)));
  } catch (e) { mensagem('msgImportarForn', 'Não foi possível ler o arquivo: ' + escHTML(e.message), 'erro'); }
}

function processarFornecedores(linhas) {
  if (!linhas.length) return mensagem('msgImportarForn', 'Arquivo vazio.', 'erro');
  const cab = linhas[0].map(c => c.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''));
  const achar = re => cab.findIndex(c => re.test(c));
  const idx = { id: achar(/^id$/), nome: achar(/nome|razao|fornecedor/), cnpj: achar(/cnpj/), telefone: achar(/telefone|fone|celular/),
    email: achar(/e-?mail/), contato: achar(/contato/), observacao: achar(/observ/), ativo: achar(/ativo|situacao/) };
  if (idx.nome < 0) return mensagem('msgImportarForn', 'Não achei a coluna "nome". Use a planilha do botão Exportar planilha.', 'erro');
  const cel = (c, k) => idx[k] >= 0 ? String(c[idx[k]] ?? '').trim() : '';
  const porId = new Map(fornecedores.map(f => [String(f.id), f]));
  const porCnpj = new Map(fornecedores.filter(f => f.cnpj).map(f => [f.cnpj, f]));
  const porNome = new Map(fornecedores.map(f => [f.nome.toUpperCase(), f]));
  const vistos = new Map();
  const erros = [];
  linhas.slice(1).forEach((c, n) => {
    if (!cel(c, 'nome')) return;
    const at = cel(c, 'ativo').toUpperCase();
    const ativo = /^(S|SIM|1|ATIVO)$/.test(at) ? true : /^(N|NAO|NÃO|0|INATIVO)$/.test(at) ? false : null;
    const cnpj = cel(c, 'cnpj').replace(/\D/g, '');
    const nome = cel(c, 'nome').replace(/\s+/g, ' ').toUpperCase();
    const atual = porId.get(cel(c, 'id')) || (cnpj && porCnpj.get(cnpj)) || porNome.get(nome) || null;
    const r = registroFornecedor({ nome, cnpj, telefone: cel(c, 'telefone'), email: cel(c, 'email'), contato: cel(c, 'contato'), observacao: cel(c, 'observacao'),
      ativo: ativo === null ? (atual ? atual.ativo : true) : ativo }, atual ? atual.id : null);
    if (r.erro) { erros.push(`linha ${n + 2}: ${r.erro}`); return; }
    vistos.set(atual ? 'id:' + atual.id : (cnpj ? 'cnpj:' + cnpj : 'nome:' + nome), { ...r.registro, id: atual ? atual.id : null });
  });
  importForn = [...vistos.values()];
  const novos = importForn.filter(f => !f.id).length;
  $('previaForn').innerHTML = `
    <p><b>${importForn.length}</b> fornecedor(es): <b class="cp-novo">${novos} novo(s)</b> · <b>${importForn.length - novos}</b> já cadastrado(s) (serão atualizados).
      ${erros.length ? `<br><span style="color:#ffb44d">${erros.length} linha(s) com erro, ignoradas: ${erros.slice(0, 5).map(escHTML).join(' · ')}${erros.length > 5 ? '…' : ''}</span>` : ''}</p>
    ${importForn.length ? `<div class="tabela-card" style="max-height: 260px; overflow-y: auto;"><table class="tabela-usuarios"><thead><tr><th></th><th>Nome</th><th>CNPJ</th><th>Telefone</th><th>E-mail</th></tr></thead>
      <tbody>${importForn.slice(0, 300).map(f => `<tr><td><span class="chip">${f.id ? 'atualiza' : 'novo'}</span></td><td>${escHTML(f.nome)}</td><td>${escHTML(cnpjFormatado(f.cnpj) || '—')}</td><td>${escHTML(f.telefone || '—')}</td><td>${escHTML(f.email || '—')}</td></tr>`).join('')}</tbody></table></div>` : ''}`;
  $('btnConfirmarForn').disabled = !importForn.length;
}

async function confirmarImportacaoForn() {
  if (!importForn.length) return;
  $('btnConfirmarForn').disabled = true;
  mensagem('msgImportarForn', 'Importando...');
  try {
    const novos = importForn.filter(f => !f.id).map(({ id, ...r }) => r);
    for (let i = 0; i < novos.length; i += 500) {
      const { error } = await supabaseBI.from('fornecedores').insert(novos.slice(i, i + 500));
      if (error) throw error;
    }
    for (const f of importForn.filter(x => x.id)) {
      const { id, ...r } = f;
      const { error } = await supabaseBI.from('fornecedores').update(r).eq('id', id);
      if (error) throw error;
    }
    $('modalImportarForn').style.display = 'none';
    mensagem('msgForn', `Importação concluída: ${novos.length} novo(s), ${importForn.length - novos.length} atualizado(s).`, 'ok');
    await carregarFornecedores();
  } catch (err) {
    $('btnConfirmarForn').disabled = false;
    mensagem('msgImportarForn', 'Erro ao importar: ' + (/duplicate|unique/i.test(err.message || '') ? 'CNPJ repetido na planilha ou já cadastrado.' : erroBanco(err)), 'erro');
  }
}

// ---------------------------------------------------------- dados da empresa
async function carregarEmpresa() {
  const { data } = await supabaseBI.from('compras_empresa').select('*').eq('id', 1).maybeSingle();
  const e = data || { enderecos: {} };
  $('empRazao').value = e.razao_social || '';
  $('empCnpj').value = cnpjFormatado(e.cnpj);
  $('empTel').value = e.telefone || '';
  $('empEmail').value = e.email || '';
  $('empObs').value = e.observacao_pdf || '';
  $('empEnderecos').innerHTML = lojasForn.map(l => `
    <label>${escHTML(nomeLojaCompras(lojasForn, l.codigo))}
      <input type="text" data-loja="${l.codigo}" maxlength="200" value="${escHTML((e.enderecos || {})[l.codigo] || '')}" placeholder="Rua, número, bairro - cidade/UF, CEP"></label>`).join('')
    || '<p class="acesso-ajuda">Nenhuma loja liberada para o seu usuário.</p>';
  if (!e.razao_social) $('cardEmpresa').open = true;
}

async function salvarEmpresa() {
  const cnpj = $('empCnpj').value.replace(/\D/g, '');
  if (cnpj && !cnpjValido(cnpj)) return mensagem('msgEmpresa', 'CNPJ da empresa inválido.', 'erro');
  const enderecos = {};
  document.querySelectorAll('#empEnderecos input[data-loja]').forEach(i => { if (i.value.trim()) enderecos[i.dataset.loja] = i.value.trim(); });
  const { error } = await supabaseBI.from('compras_empresa').update({
    razao_social: $('empRazao').value.trim() || null, cnpj: cnpj || null, telefone: $('empTel').value.trim() || null,
    email: $('empEmail').value.trim() || null, observacao_pdf: $('empObs').value.trim() || null, enderecos, atualizado_em: new Date().toISOString()
  }).eq('id', 1);
  if (error) return mensagem('msgEmpresa', 'Erro ao salvar: ' + erroBanco(error), 'erro');
  mensagem('msgEmpresa', 'Dados da empresa salvos. Eles saem no cabeçalho e no rodapé do PDF.', 'ok');
}

(async () => {
  await iniciarPaginaCompras('fornecedores', () => temPermissao('aprovar_compras'));
  $('formForn').addEventListener('submit', salvarFornecedor);
  $('fCnpj').addEventListener('input', e => mascaraCnpj(e.target));
  $('empCnpj').addEventListener('input', e => mascaraCnpj(e.target));
  try { lojasForn = await lojasCompras(); } catch (e) { lojasForn = []; }
  await Promise.all([carregarFornecedores(), carregarEmpresa()]);
})();
