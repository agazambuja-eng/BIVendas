/**
 * Catálogo de compras (tabela produtos_compra).
 * Gestor (aprovar_compras): inclui, altera, ativa/inativa e importa CSV.
 * Gerente (solicitar_compras): só consulta.
 */

let catalogo = [];
let produtoEmEdicao = null;   // id
let linhasImportacao = [];    // [{id?, codigo, nome, categoria, unidade, ativo?, novo, aviso?}]

const ehGestor = () => temPermissao('aprovar_compras');

const ordemCodigo = c => /^\d+$/.test(String(c)) ? Number(c) : Number.MAX_SAFE_INTEGER;

async function carregarCatalogo() {
  const { data, error } = await supabaseBI.from('produtos_compra').select('*').order('id');
  if (error) {
    $('corpoCatalogo').innerHTML = '';
    return mensagem('msgCatalogo', 'Erro ao carregar o catálogo: ' + erroBanco(error), 'erro');
  }
  // números em ordem numérica; códigos antigos (ex.: EST-001) no fim
  catalogo = (data || []).sort((a, b) => ordemCodigo(a.codigo) - ordemCodigo(b.codigo) || String(a.codigo).localeCompare(String(b.codigo)));
  const cats = [...new Set(catalogo.map(p => p.categoria).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const atual = $('filtroCategoria').value;
  $('filtroCategoria').innerHTML = '<option value="">Todas as categorias</option>' + cats.map(c => `<option>${escHTML(c)}</option>`).join('');
  $('filtroCategoria').value = cats.includes(atual) ? atual : '';
  $('listaCategorias').innerHTML = cats.map(c => `<option value="${escHTML(c)}"></option>`).join('');
  renderizarCatalogo();
}

function renderizarCatalogo() {
  const busca = $('buscaCatalogo').value.trim().toUpperCase();
  const cat = $('filtroCategoria').value;
  const inativos = $('mostrarInativosCat').checked;
  const lista = catalogo.filter(p =>
    (inativos || p.ativo) && (!cat || p.categoria === cat) &&
    (!busca || p.codigo.toUpperCase().includes(busca) || p.nome.toUpperCase().includes(busca)));
  const gestor = ehGestor();
  if (!lista.length) {
    $('corpoCatalogo').innerHTML = `<tr><td colspan="6" style="color:#6b7280">${catalogo.length ? 'Nenhum produto com esse filtro.' : 'Catálogo vazio.' + (gestor ? ' Use "+ Novo produto" ou "Importar CSV".' : ' O gestor ainda não cadastrou produtos.')}</td></tr>`;
    return;
  }
  $('corpoCatalogo').innerHTML = lista.map(p => `
    <tr class="${p.ativo ? '' : 'inativo'}">
      <td><strong>${escHTML(p.codigo)}</strong></td>
      <td>${escHTML(p.nome)}</td>
      <td>${escHTML(p.categoria || '—')}</td>
      <td>${escHTML(p.unidade)}</td>
      <td><span class="situacao ${p.ativo ? 'ativo' : 'inativo'}">${p.ativo ? 'Ativo' : 'Inativo'}</span></td>
      ${gestor ? `<td class="acoes"><button type="button" onclick="abrirFormProduto(${p.id})">Editar</button>
        <button type="button" onclick="alternarAtivoProduto(${p.id})">${p.ativo ? 'Inativar' : 'Ativar'}</button></td>` : ''}
    </tr>`).join('') +
    `<tr><td colspan="6" style="color:#6b7280; font-size:12px;">${lista.length} produto(s)</td></tr>`;
}

// ---------------------------------------------------------- incluir / alterar
function abrirFormProduto(id = null) {
  produtoEmEdicao = id;
  const p = id ? catalogo.find(x => x.id === id) : null;
  $('tituloFormProduto').textContent = p ? `Alterar ${p.codigo}` : 'Novo produto';
  $('prodCodigo').value = p ? p.codigo : '';
  $('prodCodigo').placeholder = p ? '' : 'automático';
  $('prodNome').value = p ? p.nome : '';
  $('prodCategoria').value = p ? (p.categoria || '') : ($('filtroCategoria').value || '');
  $('prodUnidade').value = p ? p.unidade : 'unidade';
  $('prodAtivo').checked = p ? p.ativo : true;
  mensagem('msgFormProduto', '');
  $('modalProduto').style.display = 'flex';
  $('prodNome').focus();
}

async function salvarProduto(e) {
  e.preventDefault();
  const registro = {
    nome: $('prodNome').value.trim().replace(/\s+/g, ' ').toUpperCase(),
    categoria: $('prodCategoria').value.trim() || null,
    unidade: $('prodUnidade').value.trim() || 'unidade',
    ativo: $('prodAtivo').checked
  };
  if (!registro.nome) return mensagem('msgFormProduto', 'Informe o nome.', 'erro');
  $('btnSalvarProduto').disabled = true;
  const { data, error } = produtoEmEdicao
    ? await supabaseBI.from('produtos_compra').update(registro).eq('id', produtoEmEdicao)
    : await supabaseBI.from('produtos_compra').insert(registro).select('codigo');
  $('btnSalvarProduto').disabled = false;
  if (error) return mensagem('msgFormProduto', 'Erro ao salvar: ' + erroBanco(error) + (/null value.*codigo/i.test(error.message || '') ? ' (rode o script database/17_codigo_sequencial_compras.sql)' : ''), 'erro');
  $('modalProduto').style.display = 'none';
  mensagem('msgCatalogo', produtoEmEdicao ? 'Produto alterado.' : `Produto incluído com o código ${escHTML((data && data[0] && data[0].codigo) || '')}.`, 'ok');
  await carregarCatalogo();
}

async function alternarAtivoProduto(id) {
  const p = catalogo.find(x => x.id === id);
  if (!p) return;
  const { error } = await supabaseBI.from('produtos_compra').update({ ativo: !p.ativo }).eq('id', id);
  if (error) return mensagem('msgCatalogo', 'Erro: ' + erroBanco(error), 'erro');
  await carregarCatalogo();
}

// ---------------------------------------------------------- importar CSV
function abrirImportarCatalogo() {
  linhasImportacao = [];
  $('arquivoCatalogo').value = '';
  $('previaImportacao').innerHTML = '';
  $('btnConfirmarImportarCat').disabled = true;
  mensagem('msgImportarCat', '');
  $('modalImportarCat').style.display = 'flex';
}

let sheetJS = null;
function carregarSheetJS() {
  if (window.XLSX) return Promise.resolve(window.XLSX);
  if (sheetJS) return sheetJS;
  sheetJS = new Promise((ok, falha) => {
    const sc = document.createElement('script');
    sc.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
    sc.onload = () => ok(window.XLSX);
    sc.onerror = () => { sheetJS = null; falha(new Error('não foi possível carregar o Excel; tente de novo ou use CSV')); };
    document.head.appendChild(sc);
  });
  return sheetJS;
}

/** Planilha com o catálogo inteiro (inclui inativos): base para preencher e importar. */
async function exportarCatalogo() {
  let XLSX;
  try { XLSX = await carregarSheetJS(); } catch (e) { return mensagem('msgCatalogo', escHTML(e.message), 'erro'); }
  const cab = ['codigo', 'nome', 'categoria', 'unidade', 'ativo'];
  const linhas = catalogo.map(p => [p.codigo, p.nome, p.categoria || '', p.unidade || 'unidade', p.ativo ? 'S' : 'N']);
  const ws = XLSX.utils.aoa_to_sheet([cab, ...linhas]);
  ws['!cols'] = [{ wch: 10 }, { wch: 45 }, { wch: 20 }, { wch: 16 }, { wch: 7 }];
  ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(linhas.length, 1), c: cab.length - 1 } }) };
  const ajuda = XLSX.utils.aoa_to_sheet([
    ['Como preencher a aba Catalogo'],
    [''],
    ['codigo', 'Gerado pelo sistema em sequência. Produto NOVO: deixe vazio. Para ALTERAR um produto, mantenha o código.'],
    ['nome', 'Obrigatório. Nome padronizado (vai em maiúsculas).'],
    ['categoria', 'Opcional. Ex.: Embalagens, Estojos, Limpeza.'],
    ['unidade', 'Opcional. Ex.: unidade, pacote c/ 50, caixa. Vazio = unidade.'],
    ['ativo', 'S = aparece na busca do pedido; N = inativo. Vazio = S para novos e sem mudança para os já cadastrados.'],
    [''],
    ['Importe em Compras › Catálogo de compras › Importar planilha. Nada é apagado; sem código e com nome igual a um já cadastrado, atualiza esse produto.']
  ]);
  ajuda['!cols'] = [{ wch: 12 }, { wch: 110 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Catalogo');
  XLSX.utils.book_append_sheet(wb, ajuda, 'Como preencher');
  XLSX.writeFile(wb, `catalogo_compras_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

/** Separa uma linha de CSV respeitando aspas. */
function colunasCSV(linha, sep) {
  const out = []; let atual = ''; let aspas = false;
  for (let i = 0; i < linha.length; i++) {
    const c = linha[i];
    if (c === '"') { if (aspas && linha[i + 1] === '"') { atual += '"'; i++; } else aspas = !aspas; }
    else if (c === sep && !aspas) { out.push(atual); atual = ''; }
    else atual += c;
  }
  out.push(atual);
  return out.map(s => s.trim());
}

async function lerArquivoCatalogo(arquivo) {
  if (!arquivo) return;
  if (/\.xlsx?$/i.test(arquivo.name)) {
    try {
      const XLSX = await carregarSheetJS();
      const wb = XLSX.read(await arquivo.arrayBuffer(), { type: 'array' });
      const aba = wb.Sheets['Catalogo'] || wb.Sheets[wb.SheetNames[0]];
      const linhas = XLSX.utils.sheet_to_json(aba, { header: 1, raw: false, defval: '' })
        .map(l => l.map(c => String(c ?? '').trim()))
        .filter(l => l.some(c => c));
      return processarLinhasCatalogo(linhas);
    } catch (e) { return mensagem('msgImportarCat', 'Não foi possível ler a planilha: ' + escHTML(e.message), 'erro'); }
  }
  const leitor = new FileReader();
  leitor.onload = () => {
    let texto = String(leitor.result || '').replace(/^﻿/, '');
    // arquivo do Excel em ANSI: troca caracteres quebrados lendo de novo como latin1
    if (texto.includes('�')) {
      const l2 = new FileReader();
      l2.onload = () => processarCSVCatalogo(String(l2.result || ''));
      l2.readAsText(arquivo, 'windows-1252');
      return;
    }
    processarCSVCatalogo(texto);
  };
  leitor.readAsText(arquivo, 'utf-8');
}

function processarCSVCatalogo(texto) {
  const linhas = texto.split(/\r?\n/).filter(l => l.trim());
  if (!linhas.length) return mensagem('msgImportarCat', 'Arquivo vazio.', 'erro');
  const sep = (linhas[0].match(/;/g) || []).length >= (linhas[0].match(/,/g) || []).length ? ';' : ',';
  processarLinhasCatalogo(linhas.map(l => colunasCSV(l, sep)));
}

/** linhas = [[célula, ...], ...] com cabeçalho. Casa por código; sem código, pelo nome; senão é novo. */
function processarLinhasCatalogo(linhas) {
  if (!linhas.length) return mensagem('msgImportarCat', 'Arquivo vazio.', 'erro');
  const cab = linhas[0].map(c => String(c).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim());
  const achar = re => cab.findIndex(c => re.test(c));
  const idx = { codigo: achar(/codigo|^cod/), nome: achar(/nome|descricao|produto/), categoria: achar(/categoria|grupo/), unidade: achar(/unidade|^un/), ativo: achar(/ativo|situacao/) };
  if (idx.nome < 0) return mensagem('msgImportarCat', 'Não achei a coluna "nome" no cabeçalho. Use a planilha do botão Exportar planilha.', 'erro');

  const porCodigo = new Map(catalogo.map(p => [String(p.codigo).toUpperCase(), p]));
  const porNome = new Map(catalogo.map(p => [String(p.nome).toUpperCase(), p]));
  const vistos = new Map();
  const erros = [];
  const cel = (c, k) => idx[k] >= 0 ? String(c[idx[k]] ?? '').trim() : '';
  linhas.slice(1).forEach((c, n) => {
    const nome = cel(c, 'nome').replace(/\s+/g, ' ').toUpperCase();
    let codigo = cel(c, 'codigo').toUpperCase();
    if (!nome) { if (c.some(x => String(x).trim())) erros.push(n + 2); return; }
    const at = cel(c, 'ativo').toUpperCase();
    const ativo = /^(S|SIM|1|ATIVO|TRUE)$/.test(at) ? true : /^(N|NAO|NÃO|0|INATIVO|FALSE)$/.test(at) ? false : null;
    let atual = codigo ? porCodigo.get(codigo) : null;
    let aviso = '';
    if (!atual && codigo) { aviso = `código ${codigo} não existe: será gerado um novo`; }
    if (!atual) atual = porNome.get(nome) || null;
    if (atual && !codigo) aviso = 'mesmo nome de um produto já cadastrado';
    const registro = {
      id: atual ? atual.id : null,
      codigo: atual ? atual.codigo : '',
      nome,
      categoria: cel(c, 'categoria') || null,
      unidade: cel(c, 'unidade') || (atual && atual.unidade) || 'unidade',
      ativo, novo: !atual, aviso
    };
    vistos.set(atual ? 'id:' + atual.id : 'nome:' + nome, registro);
  });
  linhasImportacao = [...vistos.values()];
  const novos = linhasImportacao.filter(l => l.novo).length;
  $('previaImportacao').innerHTML = linhasImportacao.length ? `
    <p><b>${linhasImportacao.length}</b> produto(s) na planilha: <b class="cp-novo">${novos} novo(s)</b> (código gerado ao importar) · <b>${linhasImportacao.length - novos}</b> já cadastrado(s) (serão atualizados).
      ${erros.length ? `<br><span style="color:#b07a00">Linhas ignoradas (sem nome): ${erros.slice(0, 10).join(', ')}${erros.length > 10 ? '…' : ''}</span>` : ''}</p>
    <div class="tabela-card" style="max-height: 260px; overflow-y: auto;">
      <table class="tabela-usuarios"><thead><tr><th></th><th>Código</th><th>Nome</th><th>Categoria</th><th>Unidade</th><th>Ativo</th></tr></thead>
      <tbody>${linhasImportacao.slice(0, 300).map(l => `<tr><td><span class="chip">${l.novo ? 'novo' : 'atualiza'}</span>${l.aviso ? `<br><small style="color:#b07a00">${escHTML(l.aviso)}</small>` : ''}</td><td><b>${l.novo ? '<i style="color:#6b7280">automático</i>' : escHTML(l.codigo)}</b></td><td>${escHTML(l.nome)}</td><td>${escHTML(l.categoria || '—')}</td><td>${escHTML(l.unidade)}</td><td>${l.ativo === null ? (l.novo ? 'S' : '—') : (l.ativo ? 'S' : 'N')}</td></tr>`).join('')}</tbody></table>
    </div>` : '';
  $('btnConfirmarImportarCat').disabled = !linhasImportacao.length;
  mensagem('msgImportarCat', linhasImportacao.length ? '' : 'Nenhuma linha válida no arquivo.', linhasImportacao.length ? '' : 'erro');
}

async function confirmarImportacaoCatalogo() {
  if (!linhasImportacao.length) return;
  $('btnConfirmarImportarCat').disabled = true;
  mensagem('msgImportarCat', 'Importando...');
  // novos: insert sem código (o banco gera a sequência); existentes: update só do que mudou
  const atuais = new Map(catalogo.map(p => [p.id, p]));
  const novos = linhasImportacao.filter(l => l.novo).map(l => ({ nome: l.nome, categoria: l.categoria, unidade: l.unidade, ativo: l.ativo === null ? true : l.ativo }));
  let alterados = 0;
  try {
    for (let i = 0; i < novos.length; i += 500) {
      const { error } = await supabaseBI.from('produtos_compra').insert(novos.slice(i, i + 500));
      if (error) throw error;
    }
    for (const l of linhasImportacao.filter(x => !x.novo)) {
      const a = atuais.get(l.id);
      const mud = { nome: l.nome, categoria: l.categoria, unidade: l.unidade };
      if (l.ativo !== null) mud.ativo = l.ativo;
      if (a.nome === mud.nome && (a.categoria || null) === mud.categoria && a.unidade === mud.unidade && (l.ativo === null || a.ativo === l.ativo)) continue;
      const { error } = await supabaseBI.from('produtos_compra').update(mud).eq('id', l.id);
      if (error) throw error;
      alterados++;
    }
  } catch (err) {
    $('btnConfirmarImportarCat').disabled = false;
    const semSeq = /null value.*codigo/i.test(err.message || '');
    return mensagem('msgImportarCat', 'Erro ao importar: ' + erroBanco(err) + (semSeq ? ' — rode o script database/17_codigo_sequencial_compras.sql no Supabase.' : ''), 'erro');
  }
  $('modalImportarCat').style.display = 'none';
  mensagem('msgCatalogo', `Importação concluída: ${novos.length} novo(s), ${alterados} alterado(s), ${linhasImportacao.length - novos.length - alterados} sem mudança.`, 'ok');
  await carregarCatalogo();
}

// ---------------------------------------------------------- início
(async () => {
  await iniciarPaginaCompras('catalogo', podeCompras);
  document.querySelectorAll('.so-gestor').forEach(el => { el.style.display = ehGestor() ? '' : 'none'; });
  $('formProduto').addEventListener('submit', salvarProduto);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { $('modalProduto').style.display = 'none'; $('modalImportarCat').style.display = 'none'; } });
  await carregarCatalogo();
})();
