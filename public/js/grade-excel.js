/**
 * Grade padrão tipo Excel (mesmo jeito da aba Detalhes): todas as colunas que a API devolve,
 * filtro por coluna (classificar, pesquisar, marcar valores), totais das colunas numéricas,
 * contador, "Limpar filtros" e exportação Excel/CSV.
 *
 *   const g = new GradeExcel('idDoContainer', { nomeArquivo: 'contas_pagar' });
 *   g.definir(linhas);          // linhas = array de objetos da API
 *
 *   Opcional: { detalhe: linha => html } põe um triângulo ▶ em cada linha que abre o html embaixo.
 *             { extra: { COLUNA: linha => html } } acrescenta html (ex.: ícones 🔍) depois do texto da célula.
 *             { colunasFlex: false } desliga as colunas flexíveis (ligadas por padrão): arrastar a borda do
 *               cabeçalho muda a largura (duplo clique ajusta ao conteúdo) e arrastar o cabeçalho muda a
 *               coluna de lugar. O layout fica guardado neste navegador (localStorage 'gx.layout.<id>').
 *   GradeExcel.flexPara(id, {...}) dá o mesmo a uma tabela que não é GradeExcel (aba Detalhes).
 */
class GradeExcel {
  constructor(idContainer, opcoes = {}) {
    this.id = idContainer;
    this.op = { nomeArquivo: 'grade', porPagina: 300, colunasFlex: true, ...opcoes };
    this.linhas = []; this.colunas = []; this.filtros = {}; this.ordem = null; this.mostrar = this.op.porPagina;
    this.popup = null; this.abertos = new Set();
    this.layout = { ordem: [], larguras: {} };
    if (this.op.colunasFlex) {
      try { const l = JSON.parse(localStorage.getItem('gx.layout.' + this.id) || 'null'); if (l) this.layout = { ordem: l.ordem || [], larguras: l.larguras || {} }; } catch (e) { /* sem localStorage */ }
    }
    GradeExcel.todas[idContainer] = this;
  }
  salvarLayout() {
    try { localStorage.setItem('gx.layout.' + this.id, JSON.stringify(this.layout)); } catch (e) { /* sem localStorage */ }
  }
  /** Volta a ordem e a largura das colunas para o padrão. */
  layoutPadrao() {
    this.layout = { ordem: [], larguras: {} };
    try { localStorage.removeItem('gx.layout.' + this.id); } catch (e) { /* sem localStorage */ }
    this.definir(this.linhas);
  }
  /** Aplica a ordem guardada (colunas novas ficam no fim). */
  aplicarOrdem() {
    const ord = this.layout.ordem || [];
    if (!this.op.colunasFlex || !ord.length) return;
    const pos = c => { const i = ord.indexOf(c.chave); return i < 0 ? 1e6 : i; };
    this.colunas = this.colunas.map((c, i) => ({ c, i })).sort((a, b) => pos(a.c) - pos(b.c) || a.i - b.i).map(x => x.c);
  }

  // ------------------------------------------------------------ dados
  static numeroBR(v) {
    if (typeof v === 'number') return v;
    const s = String(v ?? '').trim();
    if (!s) return null;
    const n = Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s);
    return isFinite(n) ? n : null;
  }
  static dataBR(v) {
    const m = String(v ?? '').match(/^(\d{2})\/(\d{2})\/(\d{4})/) || String(v ?? '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return null;
    return m[1].length === 4 ? new Date(+m[1], m[2] - 1, +m[3]) : new Date(+m[3], m[2] - 1, +m[1]);
  }
  /** Descobre as colunas e o tipo de cada uma (número, data ou texto) pelos valores. */
  definir(linhas) {
    this.linhas = Array.isArray(linhas) ? linhas : [];
    const chaves = [];
    this.linhas.slice(0, 500).forEach(l => Object.keys(l || {}).forEach(k => { if (!chaves.includes(k)) chaves.push(k); }));
    // colunas que vêm primeiro (op.primeiras), na ordem pedida; o resto na ordem da API
    const prim = (this.op.primeiras || []).filter(k => chaves.includes(k));
    chaves.splice(0, chaves.length, ...prim, ...chaves.filter(k => !prim.includes(k)));
    this.colunas = chaves.map(k => {
      const vals = this.linhas.map(l => l[k]).filter(v => v !== null && v !== undefined && String(v).trim() !== '' && typeof v !== 'object');
      let tipo = 'texto', inteiro = false;
      // sem casas decimais só quantidades/contagens; valor em dinheiro sempre com centavos
      const eQuantidade = /^QT|QTDE|QUANT|PE[CÇ]AS|^DIAS|DIAS\b|MESES|PRIORIDADE|^OS$|PARCELAS$|REGISTROS/i.test(k) && !/VALOR|R\$|CART[AÃ]O A RECEBER/i.test(k);
      // documentos e códigos (inscrição estadual, CPF/CNPJ, nota, duplicata, banco…) são sempre texto
      const eIdentificador = /INSC|^RG|CPF|CNPJ|^CEP|FONE|CELULAR|DUPLICATA|NOTAFISCAL|^NF$|^COD|CODIGO|^N?BANCO$|AGENCIA|CHEQUE|CONTRATO|^ID$|SEQUENCIAL|IDENTIFICACAO/i.test(k);
      const numeroLongo = vals.length && vals.every(v => /^\d{9,}$/.test(String(v).replace(/[.\-\/\s]/g, '')) && !/,\d{1,2}$/.test(String(v)));
      if (eIdentificador || numeroLongo) tipo = 'texto';
      else if (vals.length && vals.every(v => typeof v === 'number')) { tipo = 'num'; inteiro = eQuantidade && vals.every(v => Number.isInteger(v)); }
      else if (vals.length && vals.every(v => /^-?\d{1,3}(\.\d{3})*(,\d+)?$|^-?\d+([.,]\d+)?$/.test(String(v).trim()))) {
        // só inteiros e nome que não é de valor/quantidade (loja, nº de nota, duplicata, código...) = texto, sem centavos
        const inteiros = vals.every(v => /^-?\d+$/.test(String(v).trim()));
        const eValor = /VALOR|VLR|TOTAL|SALDO|PRE[CÇ]O|CUSTO|MULTA|JURO|DESC|ACRESC|TAXA|QT|QUANT|PE[CÇ]AS|DIAS|MESES|GIRO|PERC|ENTRADA|FOLGA|OR[CÇ]AMENTO|COMPROM|VEND|ESTOQUE|%|R\$/i.test(k);
        tipo = inteiros && !eValor ? 'texto' : 'num';
        inteiro = inteiros && eQuantidade;
      } else if (vals.length && vals.every(v => GradeExcel.dataBR(v))) tipo = 'data';
      // percentuais, giro, cobertura, prazo: somar não faz sentido
      const semTotal = /%|PERC|COBERTURA|GIRO|PRAZO|DIAS|PRIORIDADE|M[EÉ]DI|UNIT|MODELOS/i.test(k);
      return { chave: k, titulo: k, tipo, inteiro, semTotal };
    });
    this.aplicarOrdem();
    Object.keys(this.filtros).forEach(k => { if (!chaves.includes(k)) delete this.filtros[k]; });
    this.mostrar = this.op.porPagina;
    this.abertos = new Set();
    this.renderizar();
  }
  texto(col, l) {
    const v = l[col.chave];
    if (v === null || v === undefined || typeof v === 'object') return '';
    if (col.tipo === 'num') { const n = GradeExcel.numeroBR(v); return n === null ? '' : n.toLocaleString('pt-BR', col.inteiro ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
    if (col.tipo === 'data') { const d = GradeExcel.dataBR(v); return d ? d.toLocaleDateString('pt-BR') : String(v); }
    return String(v).trim();
  }
  chaveOrdem(col, l) {
    if (col.tipo === 'num') return GradeExcel.numeroBR(l[col.chave]) ?? -Infinity;
    if (col.tipo === 'data') { const d = GradeExcel.dataBR(l[col.chave]); return d ? d.getTime() : -Infinity; }
    return this.texto(col, l).toUpperCase();
  }
  filtradas(ignorar = null) {
    return this.linhas.filter(l => this.colunas.every(c => c.chave === ignorar || !this.filtros[c.chave] || !this.filtros[c.chave].has(this.texto(c, l))));
  }
  visiveis() {
    const lista = this.filtradas();
    if (this.ordem) {
      const c = this.colunas.find(x => x.chave === this.ordem.chave);
      if (c) lista.sort((a, b) => { const x = this.chaveOrdem(c, a), y = this.chaveOrdem(c, b); return (x < y ? -1 : x > y ? 1 : 0) * this.ordem.dir; });
    }
    return lista;
  }

  // ------------------------------------------------------------ tela
  renderizar() {
    const el = document.getElementById(this.id);
    if (!el) return;
    if (!this.linhas.length) { el.innerHTML = `<p class="gx-vazio">${this.op.vazio || 'Nenhum registro.'}</p>`; return; }
    const vis = this.visiveis();
    const nFiltros = Object.values(this.filtros).filter(s => s && s.size).length;
    const mostrar = vis.slice(0, this.mostrar);
    const me = `GradeExcel.todas['${this.id}']`;
    const det = typeof this.op.detalhe === 'function';
    const idx = new Map(this.linhas.map((l, i) => [l, i]));
    this.mostradas = mostrar.map(l => idx.get(l));
    const todosAbertos = det && this.mostradas.length > 0 && this.mostradas.slice(0, 100).every(i => this.abertos.has(i));
    const totais = {};
    this.colunas.filter(c => c.tipo === 'num').forEach(c => { totais[c.chave] = vis.reduce((t, l) => t + (GradeExcel.numeroBR(l[c.chave]) || 0), 0); });
    const cab = this.colunas.map(c => {
      const f = this.filtros[c.chave] && this.filtros[c.chave].size;
      const seta = this.ordem && this.ordem.chave === c.chave ? (this.ordem.dir > 0 ? ' ↑' : ' ↓') : '';
      const flex = this.op.colunasFlex;
      const ch = escHTML(JSON.stringify(c.chave));
      return `<th class="th-filtro${f ? ' filtrada' : ''}${c.tipo === 'num' ? ' gx-num' : ''}${flex ? ' gx-flex' : ''}"${flex ? ` draggable="true" data-chave="${escHTML(c.chave)}" title="Arraste para mudar a coluna de lugar"
          ondragstart="${me}.arrastarInicio(event, ${ch})" ondragover="${me}.arrastarSobre(event)" ondragleave="this.classList.remove('gx-alvo-esq','gx-alvo-dir')" ondrop="${me}.soltar(event, ${ch})" ondragend="${me}.arrastarFim()"` : ''}><span>${escHTML(c.titulo)}${seta}</span>
        <button type="button" class="btn-filtro-col" draggable="false" onclick="${me}.abrirFiltro(event, ${ch})" title="Filtrar / ordenar">${f ? '⏷' : '▾'}</button>${flex ? `<span class="gx-redim" title="Arraste para mudar a largura · duplo clique ajusta ao conteúdo" onpointerdown="${me}.redimInicio(event, ${ch})" ondblclick="${me}.autoAjustar(event, ${ch})"></span>` : ''}</th>`;
    }).join('');
    const larg = this.op.colunasFlex ? this.layout.larguras || {} : {};
    const fixo = this.op.colunasFlex && this.colunas.some(c => larg[c.chave]);
    const colgroup = fixo ? `<colgroup>${det ? '<col style="width:30px">' : ''}${this.colunas.map(c => `<col data-chave="${escHTML(c.chave)}" style="width:${Math.round(larg[c.chave] || 140)}px">`).join('')}</colgroup>` : '';
    const largTotal = fixo ? this.colunas.reduce((t, c) => t + (larg[c.chave] || 140), det ? 30 : 0) : 0;
    el.innerHTML = `
      <div class="gx-barra">
        <span class="gx-contador">Exibindo <b>${vis.length.toLocaleString('pt-BR')}</b> de ${this.linhas.length.toLocaleString('pt-BR')} registros${nFiltros ? ` · ${nFiltros} filtro(s)` : ''} · ${this.colunas.length} colunas</span>
        ${nFiltros || this.ordem ? `<button type="button" class="btn-secundario cfg-btn-pequeno" onclick="${me}.limparTudo()">✖ Limpar filtros</button>` : ''}
        ${this.op.colunasFlex && ((this.layout.ordem || []).length || Object.keys(this.layout.larguras || {}).length) ? `<button type="button" class="btn-secundario cfg-btn-pequeno" onclick="${me}.layoutPadrao()" title="Volta a ordem e a largura das colunas para o padrão">↺ Colunas padrão</button>` : ''}
        <span class="ep-exportar">⬇ Exportar <button type="button" class="tv-link" onclick="${me}.exportar('xlsx')">Excel</button> · <button type="button" class="tv-link" onclick="${me}.exportar('csv')">CSV</button></span>
      </div>
      <div class="gx-rolagem">
        <table class="gx-tabela${fixo ? ' gx-fixa' : ''}"${fixo ? ` style="width:${Math.round(largTotal)}px"` : ''}>${colgroup}
          <thead><tr>${det ? `<th class="gx-exp"><button type="button" class="gx-tri" onclick="${me}.alternarTodos()" title="Abrir / fechar todas as linhas mostradas">${todosAbertos ? '▼' : '▶'}</button></th>` : ''}${cab}</tr></thead>
          <tbody>${mostrar.map(l => {
            const i = idx.get(l), aberto = det && this.abertos.has(i);
            const extra = this.op.extra || {};
            const tds = this.colunas.map(c => `<td class="${c.tipo === 'num' ? 'gx-num' : ''}">${escHTML(this.texto(c, l))}${typeof extra[c.chave] === 'function' ? (extra[c.chave](l) || '') : ''}</td>`).join('');
            if (!det) return `<tr>${tds}</tr>`;
            return `<tr class="${aberto ? 'gx-aberta' : ''}"><td class="gx-exp"><button type="button" class="gx-tri" onclick="${me}.alternar(${i})" title="${aberto ? 'Fechar' : 'Ver detalhes'}">${aberto ? '▼' : '▶'}</button></td>${tds}</tr>` +
              (aberto ? `<tr class="gx-det"><td colspan="${this.colunas.length + 1}">${this.op.detalhe(l) || '<small class="cm-nota">Sem detalhes.</small>'}</td></tr>` : '');
          }).join('')}</tbody>
          <tfoot><tr>${det ? '<td></td>' : ''}${this.colunas.map((c, i) => `<td class="${c.tipo === 'num' ? 'gx-num' : ''}">${i === 0 ? `TOTAL · ${vis.length.toLocaleString('pt-BR')}` : c.tipo === 'num' && !c.semTotal ? totais[c.chave].toLocaleString('pt-BR', c.inteiro ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : ''}</td>`).join('')}</tr></tfoot>
        </table>
      </div>
      ${vis.length > mostrar.length ? `<div class="gx-mais"><button type="button" class="btn-secundario cfg-btn-pequeno" onclick="${me}.mostrar += ${this.op.porPagina}; ${me}.renderizar()">Mostrar mais ${Math.min(this.op.porPagina, vis.length - mostrar.length)} (de ${(vis.length - mostrar.length).toLocaleString('pt-BR')} restantes)</button></div>` : ''}`;
  }

  // ------------------------------------------------------------ colunas: largura e ordem (colunasFlex)
  /** Mede a largura atual de todas as colunas (para passar a tabela para larguras fixas). */
  medirLarguras() {
    const el = document.getElementById(this.id);
    const ths = el ? [...el.querySelectorAll('thead th[data-chave]')] : [];
    ths.forEach(th => { if (!this.layout.larguras[th.dataset.chave]) this.layout.larguras[th.dataset.chave] = th.getBoundingClientRect().width; });
  }
  redimInicio(ev, chave) {
    ev.preventDefault(); ev.stopPropagation();
    const th = ev.target.closest('th');
    if (th) th.draggable = false;
    const x0 = ev.clientX;
    let col = null, tabela = null, w0 = 0, t0 = 0, ativo = false;
    const comecar = () => {            // só passa a tabela para larguras fixas quando a borda é arrastada de verdade
      ativo = true;
      if (!this.colunas.some(c => this.layout.larguras[c.chave])) { this.medirLarguras(); this.renderizar(); }
      const el = document.getElementById(this.id);
      col = el.querySelector(`col[data-chave="${CSS.escape(chave)}"]`); tabela = el.querySelector('table');
      w0 = this.layout.larguras[chave] || 140; t0 = tabela ? tabela.getBoundingClientRect().width : 0;
      document.body.classList.add('gx-redimensionando');
    };
    const mover = e => {
      if (!ativo) { if (Math.abs(e.clientX - x0) < 3) return; comecar(); }
      const w = Math.max(50, w0 + e.clientX - x0);
      this.layout.larguras[chave] = w;
      if (col) col.style.width = w + 'px';
      if (tabela) tabela.style.width = (t0 + w - w0) + 'px';
    };
    const fim = () => {
      document.removeEventListener('pointermove', mover); document.removeEventListener('pointerup', fim);
      if (th) th.draggable = true;
      if (!ativo) return;
      document.body.classList.remove('gx-redimensionando');
      this.salvarLayout(); this.renderizar();
    };
    document.addEventListener('pointermove', mover); document.addEventListener('pointerup', fim);
  }
  /** Duplo clique na borda: largura do maior texto da coluna (entre as linhas mostradas). */
  autoAjustar(ev, chave) {
    ev.preventDefault(); ev.stopPropagation();
    const c = this.colunas.find(x => x.chave === chave);
    if (!c) return;
    const med = document.createElement('canvas').getContext('2d');
    med.font = '12px system-ui, sans-serif';
    const textos = [c.titulo, ...this.visiveis().slice(0, this.mostrar).map(l => this.texto(c, l))];
    const w = Math.max(...textos.map(t => med.measureText(String(t)).width)) + (this.op.extra && this.op.extra[chave] ? 110 : 0) + 44;
    if (!this.colunas.some(x => this.layout.larguras[x.chave])) this.medirLarguras();
    this.layout.larguras[chave] = Math.min(600, Math.max(60, w));
    this.salvarLayout(); this.renderizar();
  }
  arrastarInicio(ev, chave) {
    this.arrastando = chave;
    ev.dataTransfer.effectAllowed = 'move';
    try { ev.dataTransfer.setData('text/plain', chave); } catch (e) { /* Firefox antigo */ }
    ev.currentTarget.classList.add('gx-arrastando');
  }
  arrastarSobre(ev) {
    if (!this.arrastando) return;
    ev.preventDefault();
    const th = ev.currentTarget, r = th.getBoundingClientRect(), dir = ev.clientX > r.left + r.width / 2;
    th.classList.toggle('gx-alvo-dir', dir); th.classList.toggle('gx-alvo-esq', !dir);
  }
  soltar(ev, alvo) {
    ev.preventDefault();
    const de = this.arrastando;
    this.arrastando = null;
    if (!de || de === alvo) return this.renderizar();
    const r = ev.currentTarget.getBoundingClientRect(), depois = ev.clientX > r.left + r.width / 2;
    const ord = this.colunas.map(c => c.chave).filter(k => k !== de);
    ord.splice(ord.indexOf(alvo) + (depois ? 1 : 0), 0, de);
    this.layout.ordem = ord;
    this.aplicarOrdem();
    this.salvarLayout(); this.renderizar();
  }
  arrastarFim() {
    this.arrastando = null;
    const el = document.getElementById(this.id);
    if (el) el.querySelectorAll('th.gx-arrastando, th.gx-alvo-esq, th.gx-alvo-dir').forEach(th => th.classList.remove('gx-arrastando', 'gx-alvo-esq', 'gx-alvo-dir'));
  }

  /** Cabeçalho flexível para tabelas de fora (mesmo HTML do <th> da GradeExcel). */
  thFlex(c, conteudo, classe = '', estilo = '', titulo = '') {
    const me = `GradeExcel.todas['${this.id}']`, ch = escHTML(JSON.stringify(c.chave));
    return `<th class="${classe} gx-flex" style="${estilo}" title="${titulo || 'Arraste para mudar a coluna de lugar'}" draggable="true" data-chave="${escHTML(c.chave)}"
      ondragstart="${me}.arrastarInicio(event, ${ch})" ondragover="${me}.arrastarSobre(event)" ondragleave="this.classList.remove('gx-alvo-esq','gx-alvo-dir')" ondrop="${me}.soltar(event, ${ch})" ondragend="${me}.arrastarFim()">${conteudo}<span class="gx-redim" title="Arraste para mudar a largura · duplo clique ajusta ao conteúdo" onpointerdown="${me}.redimInicio(event, ${ch})" ondblclick="${me}.autoAjustar(event, ${ch})"></span></th>`;
  }
  /** Coloca <colgroup> e largura fixa na tabela, se o usuário já mudou alguma largura. */
  aplicarLarguras(tabela) {
    if (!tabela) return;
    const larg = this.layout.larguras || {};
    const fixo = this.colunas.some(c => larg[c.chave]);
    tabela.querySelectorAll(':scope > colgroup').forEach(cg => cg.remove());
    tabela.classList.toggle('gx-fixa', fixo);
    if (!fixo) { tabela.style.width = this.larguraOriginal ?? tabela.style.width; return; }
    if (this.larguraOriginal === undefined) this.larguraOriginal = tabela.style.width;
    const cg = document.createElement('colgroup');
    cg.innerHTML = this.colunas.map(c => `<col data-chave="${escHTML(c.chave)}" style="width:${Math.round(larg[c.chave] || 140)}px">`).join('');
    tabela.insertBefore(cg, tabela.firstChild);
    tabela.style.width = Math.round(this.colunas.reduce((t, c) => t + (larg[c.chave] || 140), 0)) + 'px';
  }
  /**
   * Colunas flexíveis numa tabela que não é GradeExcel.
   *   f = { container, colunas(): [...], definirColunas(lista), redesenhar(), visiveis(), texto(col, linha), padrao() }
   */
  static flexPara(id, f) {
    const g = Object.create(GradeExcel.prototype);
    g.id = f.container; g.op = { colunasFlex: true }; g.mostrar = 300; g.filtros = {};
    g.layout = { ordem: [], larguras: {} };
    try { const l = JSON.parse(localStorage.getItem('gx.layout.' + id) || 'null'); if (l) g.layout = { ordem: l.ordem || [], larguras: l.larguras || {} }; } catch (e) { /* sem localStorage */ }
    Object.defineProperty(g, 'colunas', { get: f.colunas, set: f.definirColunas });
    g.salvarLayout = () => { try { localStorage.setItem('gx.layout.' + id, JSON.stringify(g.layout)); } catch (e) { /* sem localStorage */ } };
    g.layoutPadrao = () => { g.layout = { ordem: [], larguras: {} }; try { localStorage.removeItem('gx.layout.' + id); } catch (e) { /* */ } f.padrao(); };
    g.renderizar = f.redesenhar;
    g.visiveis = f.visiveis;
    g.texto = f.texto;
    g.personalizado = () => !!((g.layout.ordem || []).length || Object.keys(g.layout.larguras || {}).length);
    GradeExcel.todas[f.container] = g;
    return g;
  }

  /** Triângulo ▶: abre/fecha o detalhe de uma linha (índice em this.linhas). */
  alternar(i) { if (this.abertos.has(i)) this.abertos.delete(i); else this.abertos.add(i); this.renderizar(); }
  alternarTodos() {
    const m = this.mostradas || [], alvo = m.slice(0, 100);   // abre no máximo 100 de uma vez
    if (alvo.length && alvo.every(i => this.abertos.has(i))) m.forEach(i => this.abertos.delete(i));
    else alvo.forEach(i => this.abertos.add(i));
    this.renderizar();
  }

  // ------------------------------------------------------------ filtro (popup)
  abrirFiltro(event, chave) {
    event.stopPropagation();
    const col = this.colunas.find(c => c.chave === chave);
    if (!col) return;
    if (GradeExcel.aberta && GradeExcel.aberta.grade === this && GradeExcel.aberta.chave === chave) return GradeExcel.fechar();
    const contagem = new Map(), ord = new Map();
    this.filtradas(chave).forEach(l => { const t = this.texto(col, l); contagem.set(t, (contagem.get(t) || 0) + 1); ord.set(t, this.chaveOrdem(col, l)); });
    const desm = this.filtros[chave] || new Set();
    desm.forEach(t => { if (!contagem.has(t)) contagem.set(t, 0); });
    const valores = [...contagem.keys()].sort((a, b) => { const x = ord.has(a) ? ord.get(a) : a, y = ord.has(b) ? ord.get(b) : b; return x < y ? -1 : x > y ? 1 : 0; });
    GradeExcel.aberta = { grade: this, chave, col, valores, contagem, marcados: new Set(valores.filter(v => !desm.has(v))) };
    let p = document.getElementById('popupGradeExcel');
    if (!p) {
      p = document.createElement('div');
      p.id = 'popupGradeExcel'; p.className = 'popup-filtro';
      p.addEventListener('click', e => e.stopPropagation());
      document.body.appendChild(p);
    }
    const n = col.tipo !== 'texto';
    p.innerHTML = `
      <div class="pf-titulo">${escHTML(col.titulo)}</div>
      <div class="pf-ordem">
        <button type="button" onclick="GradeExcel.ordenar(1)">↑ Classificar ${n ? (col.tipo === 'data' ? 'da mais antiga' : 'do menor para o maior') : 'de A a Z'}</button>
        <button type="button" onclick="GradeExcel.ordenar(-1)">↓ Classificar ${n ? (col.tipo === 'data' ? 'da mais nova' : 'do maior para o menor') : 'de Z a A'}</button>
      </div>
      <input type="search" id="gxBusca" placeholder="Pesquisar..." oninput="GradeExcel.lista()">
      <div class="pf-lista" id="gxLista"></div>
      <div class="pf-rodape">
        <button type="button" class="pf-limpar" onclick="GradeExcel.limparColuna()">Limpar filtro</button>
        <span style="flex:1"></span>
        <button type="button" class="pf-cancelar" onclick="GradeExcel.fechar()">Cancelar</button>
        <button type="button" class="pf-ok" onclick="GradeExcel.confirmar()">OK</button>
      </div>`;
    GradeExcel.lista();
    const r = (event.currentTarget.closest('th') || event.currentTarget).getBoundingClientRect();
    p.style.display = 'block';
    p.style.left = Math.max(8, Math.min(window.scrollX + r.left, window.scrollX + document.documentElement.clientWidth - p.offsetWidth - 8)) + 'px';
    p.style.top = (window.scrollY + r.bottom + 4) + 'px';
    setTimeout(() => document.getElementById('gxBusca')?.focus(), 0);
  }
  static visiveisFiltro() {
    const b = (document.getElementById('gxBusca')?.value || '').trim().toLowerCase();
    return GradeExcel.aberta.valores.filter(v => !b || v.toLowerCase().includes(b));
  }
  static lista() {
    const a = GradeExcel.aberta, el = document.getElementById('gxLista');
    if (!a || !el) return;
    const vis = GradeExcel.visiveisFiltro(), mostrar = vis.slice(0, 1000);
    const todos = vis.length && vis.every(v => a.marcados.has(v));
    el.innerHTML = `<label class="pf-item pf-todos"><input type="checkbox" ${todos ? 'checked' : ''} onchange="GradeExcel.marcarTodos(this.checked)"><span>(Selecionar tudo${vis.length !== a.valores.length ? ' da pesquisa' : ''})</span></label>
      ${mostrar.map((v, i) => `<label class="pf-item"><input type="checkbox" data-i="${i}" ${a.marcados.has(v) ? 'checked' : ''} onchange="GradeExcel.marcar(this)"><span>${escHTML(v || '(vazio)')}</span><small>${a.contagem.get(v) || 0}</small></label>`).join('')}
      ${vis.length > 1000 ? `<div class="pf-aviso">Mostrando 1000 de ${vis.length} valores · use a pesquisa</div>` : ''}${!vis.length ? '<div class="pf-aviso">Nenhum valor encontrado.</div>' : ''}`;
    el._vis = mostrar;
  }
  static marcar(cb) {
    const a = GradeExcel.aberta, v = document.getElementById('gxLista')._vis[Number(cb.dataset.i)];
    if (cb.checked) a.marcados.add(v); else a.marcados.delete(v);
    const t = document.querySelector('#gxLista .pf-todos input');
    if (t) t.checked = GradeExcel.visiveisFiltro().every(x => a.marcados.has(x));
  }
  static marcarTodos(m) { const a = GradeExcel.aberta; GradeExcel.visiveisFiltro().forEach(v => { if (m) a.marcados.add(v); else a.marcados.delete(v); }); GradeExcel.lista(); }
  static confirmar() {
    const a = GradeExcel.aberta;
    if (!a) return;
    const b = (document.getElementById('gxBusca')?.value || '').trim();
    const ok = b ? new Set(GradeExcel.visiveisFiltro().filter(v => a.marcados.has(v))) : a.marcados;
    const desm = new Set(a.valores.filter(v => !ok.has(v)));
    if (desm.size) a.grade.filtros[a.chave] = desm; else delete a.grade.filtros[a.chave];
    GradeExcel.fechar(); a.grade.mostrar = a.grade.op.porPagina; a.grade.aoFiltrar(); a.grade.renderizar();
  }
  static limparColuna() { const a = GradeExcel.aberta; if (!a) return; delete a.grade.filtros[a.chave]; GradeExcel.fechar(); a.grade.aoFiltrar(); a.grade.renderizar(); }
  static ordenar(dir) { const a = GradeExcel.aberta; if (!a) return; a.grade.ordem = { chave: a.chave, dir }; GradeExcel.fechar(); a.grade.renderizar(); }
  static fechar() { GradeExcel.aberta = null; const p = document.getElementById('popupGradeExcel'); if (p) p.style.display = 'none'; }
  limparTudo() { this.filtros = {}; this.ordem = null; GradeExcel.fechar(); this.aoFiltrar(); this.renderizar(); }
  /** Gancho chamado quando os filtros mudam (para guardar ou reagir). */
  aoFiltrar() { if (typeof this.op.aoFiltrar === 'function') this.op.aoFiltrar(this); }

  // ------------------------------------------------------------ exportar
  exportar(formato) {
    const vis = this.visiveis();
    const cab = this.colunas.map(c => c.titulo);
    const linhas = vis.map(l => this.colunas.map(c => {
      if (c.tipo === 'num') return GradeExcel.numeroBR(l[c.chave]);
      if (c.tipo === 'data') return this.texto(c, l);
      const v = l[c.chave]; return v === null || v === undefined || typeof v === 'object' ? '' : String(v);
    }));
    if (typeof epBaixarPlanilha === 'function') epBaixarPlanilha(cab, linhas, this.op.nomeArquivo, formato, this.colunas.filter(c => c.tipo === 'num').map(c => c.titulo));
  }
}
GradeExcel.todas = {};
GradeExcel.aberta = null;
document.addEventListener('click', () => { if (GradeExcel.aberta) GradeExcel.fechar(); });
document.addEventListener('keydown', e => {
  if (!GradeExcel.aberta) return;
  if (e.key === 'Escape') GradeExcel.fechar();
  if (e.key === 'Enter' && e.target && e.target.id === 'gxBusca') GradeExcel.confirmar();
});
