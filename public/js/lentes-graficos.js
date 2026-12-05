/**
 * Lentes · card 📊 Gráficos (primeiro card da seção Lentes).
 * Base: o Agrupado por par (lente + tratamento + coloração somados na lente).
 *
 * 1 · Total do grupo por fabricante: rosca + lista com Valor, Pares e %.
 * 2 · Uma rosca por loja com as vendas por fabricante (mesmas colunas).
 * O botão Valor | Pares escolhe a base das roscas e do %. Cada fabricante tem a
 * mesma cor em todos os gráficos (pela ordem do total do grupo).
 */
const LG_SEM_LENTE = '(trat/cor sem lente)';

function lgDestruir() {
  (lr.gCharts || []).forEach(g => { try { g.destroy(); } catch (e) { /* já foi */ } });
  lr.gCharts = [];
}

/** Soma por fabricante de um conjunto de linhas do Agrupado. */
function lgPorFabricante(linhas) {
  const m = new Map();
  linhas.forEach(l => {
    if (l['QTDE PARES'] && (!l.FABRICANTE || l.FABRICANTE === '—')) return;   // sem fabricante: fora
    const nome = l['QTDE PARES'] ? l.FABRICANTE : LG_SEM_LENTE;
    const f = m.get(nome) || { nome, valor: 0, pares: 0 };
    f.valor += l['VALOR LIQUIDO'] || 0; f.pares += l['QTDE PARES'] || 0;
    m.set(nome, f);
  });
  return [...m.values()];
}

function lgNomeLoja(id) {
  const l = (typeof lojasDisponiveis !== 'undefined' ? lojasDisponiveis : []).find(x => String(x.id) === String(id));
  const nome = l ? String(l.nome || '').replace(/^0*\d+\s*[-–]?\s*/, '').trim() : '';
  return nome ? `Loja ${id} · ${nome}` : `Loja ${id}`;
}

/** HTML de um cartão: rosca + lista Fabricante | Valor | Pares | %. */
function lgCartao({ id, titulo, subtitulo, fabs, base, corDe, destaque }) {
  const totValor = fabs.reduce((t, f) => t + f.valor, 0), totPares = fabs.reduce((t, f) => t + f.pares, 0);
  const tot = base === 'pares' ? totPares : totValor;
  const pct = v => tot ? (v / tot * 100).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%' : '—';
  const lider = fabs[0];
  return `<div class="cl-card ${destaque ? 'lg-principal' : 'lg-loja'}" style="border-top: 3px solid ${lider ? corDe(lider.nome) : '#5ee7ff'};">
      <div class="cl-card-topo">
        <div><strong>${titulo}</strong><small>${subtitulo}</small></div>
        ${destaque ? `<div class="ca-alternar lg-alternar">
          <button type="button" class="${base === 'valor' ? 'ativo' : ''}" onclick="lr.gBase='valor'; lrDesenharGraficos()">Valor (R$)</button>
          <button type="button" class="${base === 'pares' ? 'ativo' : ''}" onclick="lr.gBase='pares'; lrDesenharGraficos()">Pares</button>
        </div>` : `<span class="cl-total">${base === 'pares' ? totPares.toLocaleString('pt-BR') + ' pares' : formatarMoedaBR(totValor)}</span>`}
      </div>
      <div class="cl-corpo">
        <div class="cl-grafico"><canvas id="${id}"></canvas>
          ${lider ? `<div class="cl-centro"><b>${pct(lider[base])}</b><span>${escHTML(lider.nome)}</span></div>` : ''}
        </div>
        <div class="cl-lado"><ul class="cl-lista lg-lista">
          <li class="lg-cab"><i></i><span>Fabricante</span><em>Valor</em><em>Pares</em><b>%</b></li>
          ${fabs.map((f, i) => `<li class="${i === 0 ? 'cl-destaque' : ''}" title="${escHTML(f.nome)} · ${formatarMoedaBR(f.valor)} · ${f.pares.toLocaleString('pt-BR')} pares${f.pares ? ' · médio ' + formatarMoedaBR(f.valor / f.pares) + '/par' : ''}">
            <i style="background:${corDe(f.nome)}; box-shadow: 0 0 8px ${corDe(f.nome)};"></i><span>${escHTML(f.nome)}</span>
            <em>${formatarMoedaBR(f.valor)}</em><em>${f.pares.toLocaleString('pt-BR')}</em><b>${pct(f[base])}</b></li>`).join('')}
          <li class="lg-total"><i></i><span>${destaque ? 'Total do grupo' : 'Total da loja'}</span><em>${formatarMoedaBR(totValor)}</em><em>${totPares.toLocaleString('pt-BR')}</em><b>100,0%</b></li>
        </ul></div>
      </div>
      ${destaque && destaque.obs ? `<p class="lg-obs">${destaque.obs}</p>` : ''}
    </div>`;
}

function lgRosca(id, fabs, base, corDe, atraso) {
  setTimeout(() => {
    const canvas = document.getElementById(id);
    if (!canvas || typeof Chart === 'undefined' || !fabs.length) return;
    const tot = fabs.reduce((t, f) => t + f[base], 0);
    const pct = v => tot ? (v / tot * 100).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%' : '—';
    lr.gCharts.push(new Chart(canvas, {
      type: 'doughnut',
      data: { labels: fabs.map(f => f.nome), datasets: [{ data: fabs.map(f => f[base]), backgroundColor: fabs.map(f => corDe(f.nome)), borderWidth: 0 }] },
      options: {
        responsive: true, maintainAspectRatio: false, cutout: '60%', layout: { padding: 8 },
        animation: { animateRotate: true, animateScale: true, duration: 900 },
        plugins: {
          legend: { display: false },
          tooltip: { callbacks: { label: t => ` ${t.label}: ${pct(t.raw)} · ${formatarMoedaBR(fabs[t.dataIndex].valor)} · ${fabs[t.dataIndex].pares.toLocaleString('pt-BR')} pares` } }
        }
      }
    }));
  }, atraso);
}

function lrDesenharGraficos() {
  const caixa = document.getElementById('lrGraficos');
  if (!caixa) return;
  lgDestruir();
  const { linhas, porOS, semFab } = lrCalcularAgrupado();
  const base = lr.gBase === 'pares' ? 'pares' : 'valor';
  const ordenar = fabs => fabs.sort((a, b) => b[base] - a[base] || b.valor - a.valor);

  // total do grupo (todas as lojas da consulta) — define a cor de cada fabricante
  const fabs = ordenar(lgPorFabricante(linhas));
  const totValor = fabs.reduce((t, f) => t + f.valor, 0), totPares = fabs.reduce((t, f) => t + f.pares, 0);
  const paleta = typeof CORES_PALETA !== 'undefined' ? CORES_PALETA : ['#5ee7ff', '#ff5cf0', '#ffd75e', '#3dffa8', '#9a7bff', '#ff8a5e', '#ff5c8a', '#c3ff5e'];
  const cores = {};
  [...fabs].sort((a, b) => b.valor - a.valor).forEach((f, i) => { cores[f.nome] = paleta[i % paleta.length]; });
  const corDe = n => cores[n] || '#8a93c9';

  const sub = document.getElementById('subLentesRel');
  if (sub) sub.textContent = totPares ? `${totPares.toLocaleString('pt-BR')} pares · ${formatarMoedaBR(totValor)} · ${porOS.size.toLocaleString('pt-BR')} OS` : 'sem lentes na consulta';
  if (!fabs.length) { caixa.innerHTML = '<p class="cl-vazio">Nenhuma lente na consulta.</p>'; return; }

  // por loja
  const lojas = [...new Set(linhas.map(l => l.LOJA))].map(loja => {
    const f = ordenar(lgPorFabricante(linhas.filter(l => l.LOJA === loja)));
    return { loja, fabs: f, valor: f.reduce((t, x) => t + x.valor, 0), pares: f.reduce((t, x) => t + x.pares, 0) };
  }).filter(x => x.fabs.length).sort((a, b) => b[base] - a[base]);

  const pctRede = (v, t) => t ? (v / t * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%' : '';
  caixa.innerHTML = lgCartao({
    id: 'lgGraficoFab', titulo: '🏭 Lentes por fabricante · total do grupo',
    subtitulo: `${porOS.size.toLocaleString('pt-BR')} OS · ${fabs.length} fabricante(s) · lente + tratamento + coloração somados · % sobre ${base === 'pares' ? 'os pares' : 'o valor'}`,
    fabs, base, corDe, destaque: { obs: semFab && semFab.size ? lrAvisoSemFab(semFab).replace(/^<br>/, '') : '' }
  }) + (lojas.length ? `
    <h4 class="lg-titulo-lojas">🏬 Vendas por fabricante em cada loja <small>${lojas.length} loja(s) · ordenadas por ${base === 'pares' ? 'pares' : 'valor'} · cores iguais às do total</small></h4>
    <div class="lg-lojas">${lojas.map((x, i) => lgCartao({
      id: 'lgGraficoLoja' + i, titulo: escHTML(lgNomeLoja(x.loja)),
      subtitulo: `${x.fabs.length} fabricante(s) · ${pctRede(x[base], base === 'pares' ? totPares : totValor)} do grupo`,
      fabs: x.fabs, base, corDe
    })).join('')}</div>` : '');

  lgRosca('lgGraficoFab', fabs, base, corDe, 60);
  lojas.forEach((x, i) => lgRosca('lgGraficoLoja' + i, x.fabs, base, corDe, 120 + i * 60));
}
