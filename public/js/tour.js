/**
 * Tour guiado do BI (sem biblioteca externa).
 *
 *  - Destaca um elemento por vez (holofote) e mostra um balão com título, texto e botões.
 *  - Celular (tela estreita): o balão vira um painel fixo embaixo da tela, com botões grandes,
 *    e a página rola para o elemento ficar visível acima do painel. Deslize o dedo no painel
 *    para avançar/voltar.
 *  - Computador: o balão fica ao lado do elemento (embaixo, em cima ou centralizado).
 *  - Passo sem alvo (ou com alvo escondido/sem acesso) vira mensagem central ou é pulado.
 *  - Teclado: ← → para navegar, Esc para sair.
 *
 * Uso: Tour.iniciar(passos, { id, aoTerminar }) — passo: { alvo, titulo, texto, antes, centro }.
 *   alvo: seletor CSS ou função que devolve o elemento. antes: função (pode ser async) que
 *   prepara a tela (ex.: trocar de aba) antes de mostrar o passo.
 */
const Tour = (() => {
  let passos = [], i = 0, opcoes = {}, el = {}, alvoAtual = null, raf = 0, ativo = false, toque = null;

  const ehCelular = () => window.matchMedia('(max-width: 640px)').matches;
  const esperar = ms => new Promise(r => setTimeout(r, ms));

  function achar(alvo) {
    try {
      const e = typeof alvo === 'function' ? alvo() : (alvo ? document.querySelector(alvo) : null);
      if (!e) return null;
      const r = e.getBoundingClientRect();
      const st = getComputedStyle(e);
      if ((r.width === 0 && r.height === 0) || st.visibility === 'hidden' || st.display === 'none') return null;
      return e;
    } catch (err) { return null; }
  }

  function montar() {
    if (el.raiz) return;
    el.raiz = document.createElement('div');
    el.raiz.className = 'tour-raiz';
    el.raiz.innerHTML = `
      <div class="tour-bloqueio"></div>
      <div class="tour-foco"></div>
      <div class="tour-card" role="dialog" aria-modal="true" aria-labelledby="tourTitulo" aria-describedby="tourTexto">
        <div class="tour-alca" aria-hidden="true"></div>
        <button type="button" class="tour-fechar" aria-label="Sair do tour" title="Sair do tour (Esc)">✕</button>
        <div class="tour-passo"></div>
        <h4 id="tourTitulo" class="tour-titulo"></h4>
        <div id="tourTexto" class="tour-texto" aria-live="polite"></div>
        <div class="tour-rodape">
          <div class="tour-pontos" aria-hidden="true"></div>
          <div class="tour-botoes">
            <button type="button" class="tour-voltar">Voltar</button>
            <button type="button" class="tour-proximo">Próximo</button>
          </div>
        </div>
      </div>`;
    document.body.appendChild(el.raiz);
    ['bloqueio', 'foco', 'card', 'passo', 'titulo', 'texto', 'pontos', 'voltar', 'proximo', 'fechar']
      .forEach(k => { el[k] = el.raiz.querySelector('.tour-' + k); });
    el.voltar.onclick = () => ir(i - 1, -1);
    el.proximo.onclick = () => (i >= passos.length - 1 ? terminar(true) : ir(i + 1, 1));
    el.fechar.onclick = () => terminar(false);
    // toque fora do balão: o balão "chama atenção" (não fecha sem querer)
    el.bloqueio.onclick = () => {
      el.card.classList.remove('tour-chamar'); void el.card.offsetWidth; el.card.classList.add('tour-chamar');
    };
    // deslizar o dedo no painel: esquerda = próximo, direita = voltar
    el.card.addEventListener('touchstart', e => { const t = e.touches[0]; toque = { x: t.clientX, y: t.clientY }; }, { passive: true });
    el.card.addEventListener('touchend', e => {
      if (!toque) return;
      const t = e.changedTouches[0], dx = t.clientX - toque.x, dy = t.clientY - toque.y;
      toque = null;
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) (dx < 0 ? el.proximo : el.voltar).click();
    }, { passive: true });
  }

  function teclas(e) {
    if (!ativo) return;
    if (e.key === 'Escape') { e.preventDefault(); terminar(false); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); el.proximo.click(); }
    else if (e.key === 'ArrowLeft' && i > 0) { e.preventDefault(); el.voltar.click(); }
  }

  /** Rola a página para o alvo ficar visível (no celular, acima do painel de baixo). */
  function rolarAte(alvo) {
    const r = alvo.getBoundingClientRect();
    const vh = window.innerHeight;
    const alturaCard = ehCelular() ? el.card.offsetHeight : 0;
    const util = vh - alturaCard - 24;
    const topoDesejado = r.height > util ? 12 : Math.max(12, (util - r.height) / 2);
    const fora = r.top < 8 || r.bottom > util + 8 || (!ehCelular() && (r.top < 70 || r.bottom > vh - 40));
    if (fora) window.scrollTo({ top: window.scrollY + r.top - topoDesejado, behavior: 'smooth' });
    // dentro de barras com rolagem horizontal (abas no celular)
    const pai = alvo.parentElement;
    if (pai && pai.scrollWidth > pai.clientWidth + 4) {
      pai.scrollTo({ left: alvo.offsetLeft - (pai.clientWidth - alvo.offsetWidth) / 2, behavior: 'smooth' });
    }
  }

  function posicionar() {
    if (!ativo) return;
    const cel = ehCelular();
    el.raiz.classList.toggle('tour-celular', cel);
    const vw = window.innerWidth, vh = window.innerHeight, folga = 6;
    if (alvoAtual && document.contains(alvoAtual)) {
      const r = alvoAtual.getBoundingClientRect();
      const limiteBaixo = cel ? vh - el.card.offsetHeight - 6 : vh;
      const topo = Math.max(r.top - folga, 4), base = Math.min(r.bottom + folga, limiteBaixo);
      Object.assign(el.foco.style, {
        display: base > topo + 4 ? 'block' : 'none',
        top: topo + 'px', left: Math.max(r.left - folga, 4) + 'px',
        width: Math.min(r.width + folga * 2, vw - 8) + 'px', height: Math.max(base - topo, 0) + 'px'
      });
      el.raiz.classList.remove('tour-sem-alvo');
      if (!cel) {
        const cw = el.card.offsetWidth, ch = el.card.offsetHeight;
        let top;
        if (r.bottom + 14 + ch <= vh - 8) top = r.bottom + 14;            // embaixo
        else if (r.top - 14 - ch >= 8) top = r.top - 14 - ch;             // em cima
        else top = Math.max(8, vh - ch - 16);                              // no rodapé da tela
        let left = r.left + r.width / 2 - cw / 2;
        left = Math.min(Math.max(12, left), vw - cw - 12);
        Object.assign(el.card.style, { top: top + 'px', left: left + 'px' });
      } else Object.assign(el.card.style, { top: '', left: '' });
    } else {
      el.foco.style.display = 'none';
      el.raiz.classList.add('tour-sem-alvo');
      if (!cel) {
        Object.assign(el.card.style, { top: Math.max(12, (vh - el.card.offsetHeight) / 2) + 'px', left: Math.max(12, (vw - el.card.offsetWidth) / 2) + 'px' });
      } else Object.assign(el.card.style, { top: '', left: '' });
    }
  }
  function acompanhar() { cancelAnimationFrame(raf); raf = requestAnimationFrame(posicionar); }

  async function ir(n, direcao = 1) {
    if (n < 0 || n >= passos.length) return;
    const p = passos[n];
    el.proximo.disabled = el.voltar.disabled = true;
    try { if (p.antes) await p.antes(); } catch (e) { /* segue mesmo assim */ }
    if (p.antes) await esperar(p.espera || 350);
    const alvo = p.alvo ? achar(p.alvo) : null;
    // alvo pedido e não está na tela (aba sem acesso, sem dados...): pula, a não ser que seja o último
    if (p.alvo && !alvo && !p.centro) {
      const prox = n + direcao;
      if (prox >= 0 && prox < passos.length) { el.proximo.disabled = el.voltar.disabled = false; return ir(prox, direcao); }
    }
    i = n; alvoAtual = alvo;
    el.passo.textContent = `${n + 1} de ${passos.length}`;
    el.titulo.textContent = p.titulo || '';
    el.texto.innerHTML = p.texto || '';
    el.pontos.innerHTML = passos.map((_, k) => `<i class="${k === n ? 'ativo' : k < n ? 'feito' : ''}"></i>`).join('');
    el.voltar.style.visibility = n === 0 ? 'hidden' : 'visible';
    el.proximo.textContent = n === passos.length - 1 ? (opcoes.textoFim || 'Concluir ✓') : 'Próximo →';
    el.proximo.disabled = el.voltar.disabled = false;
    el.card.classList.remove('tour-entrar'); void el.card.offsetWidth; el.card.classList.add('tour-entrar');
    posicionar();
    if (alvo) { rolarAte(alvo); setTimeout(posicionar, 450); }
    el.proximo.focus({ preventScroll: true });
  }

  function terminar(concluiu) {
    if (!ativo) return;
    ativo = false;
    el.raiz.classList.remove('tour-ativo');
    document.documentElement.classList.remove('tour-aberto');
    window.removeEventListener('scroll', acompanhar, true);
    window.removeEventListener('resize', acompanhar);
    document.removeEventListener('keydown', teclas, true);
    const fim = opcoes.aoTerminar;
    opcoes = {};
    if (typeof fim === 'function') fim(concluiu, i);
  }

  async function iniciar(lista, op = {}) {
    if (ativo) terminar(false);
    passos = (lista || []).filter(Boolean);
    if (!passos.length) return;
    opcoes = op;
    montar();
    ativo = true;
    el.raiz.classList.add('tour-ativo');
    document.documentElement.classList.add('tour-aberto');
    window.addEventListener('scroll', acompanhar, true);
    window.addEventListener('resize', acompanhar);
    document.addEventListener('keydown', teclas, true);
    await ir(0, 1);
  }

  return { iniciar, terminar, ativo: () => ativo };
})();
