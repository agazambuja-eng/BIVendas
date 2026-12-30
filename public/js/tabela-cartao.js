/**
 * Tabelas viram cartões no celular (até 640 px): cada linha é um cartão e cada célula
 * mostra o nome da coluna ao lado do valor (data-label, lido do cabeçalho).
 * Vale para table.tabela-usuarios, table.cp-tabela e table.tabela-cartao (não para a matriz).
 * Observa a página: tabelas desenhadas depois (listas, prévias de importação) também entram.
 */
(function () {
  const SELETOR = 'table.tabela-usuarios, table.cp-tabela, table.tabela-cartao';
  function rotular(tabela) {
    if (tabela.closest('.sem-cartao')) return;
    tabela.classList.add('tc');
    const cab = tabela.tHead && tabela.tHead.rows.length ? tabela.tHead.rows[tabela.tHead.rows.length - 1] : null;
    if (!cab) return;
    const nomes = [];
    [...cab.cells].forEach(th => { const n = th.textContent.replace(/\s+/g, ' ').trim(); for (let k = 0; k < (th.colSpan || 1); k++) nomes.push(n); });
    [...tabela.tBodies].forEach(tb => [...tb.rows].forEach(tr => {
      let col = 0;
      [...tr.cells].forEach(td => {
        const span = td.colSpan || 1;
        if (span > 1 && span >= nomes.length - 1) td.classList.add('tc-cheia');
        else {
          if (!td.hasAttribute('data-label')) td.setAttribute('data-label', nomes[col] || '');
          // conteúdo num só bloco (no computador o span some: display: contents)
          if (!(td.childNodes.length === 1 && td.firstChild.classList && td.firstChild.classList.contains('tc-v')) && td.childNodes.length) {
            const v = document.createElement('span'); v.className = 'tc-v';
            while (td.firstChild) v.appendChild(td.firstChild);
            td.appendChild(v);
          }
        }
        col += span;
      });
    }));
  }
  let pendente = false;
  function varrer() { pendente = false; document.querySelectorAll(SELETOR).forEach(rotular); }
  function agendar() { if (!pendente) { pendente = true; requestAnimationFrame(varrer); } }
  new MutationObserver(agendar).observe(document.documentElement, { childList: true, subtree: true });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', varrer); else varrer();
})();
