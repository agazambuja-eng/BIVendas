/**
 * Lentes · card 📊 Gráficos (primeiro card da seção Lentes).
 * Base: o Agrupado por par (lente + tratamento + coloração somados na lente).
 *
 * Gráfico 1 · Total do grupo por fabricante: rosca + lista com Valor, Pares e %.
 *   O botão Valor | Pares escolhe a base da rosca e do %.
 */
const LG_SEM_LENTE = '(trat/cor sem lente)';

function lrDesenharGraficos() {
  const caixa = document.getElementById('lrGraficos');
  if (!caixa) return;
  if (lr.gChart) { lr.gChart.destroy(); lr.gChart = null; }
  const { linhas, porOS, semFab } = lrCalcularAgrupado();

  // soma por fabricante (total do grupo: todas as lojas da consulta)
  const porFab = new Map();
  linhas.forEach(l => {
    if (l['QTDE PARES'] && (!l.FABRICANTE || l.FABRICANTE === '—')) return;   // sem fabricante: fora do gráfico
    const nome = l['QTDE PARES'] ? l.FABRICANTE : LG_SEM_LENTE;
    const f = porFab.get(nome) || { nome, valor: 0, pares: 0 };
    f.valor += l['VALOR LIQUIDO'] || 0; f.pares += l['QTDE PARES'] || 0;
    porFab.set(nome, f);
  });
  const base = lr.gBase === 'pares' ? 'pares' : 'valor';
  const fabs = [...porFab.values()].sort((a, b) => b[base] - a[base] || b.valor - a.valor);
  const totValor = fabs.reduce((t, f) => t + f.valor, 0), totPares = fabs.reduce((t, f) => t + f.pares, 0);
  const tot = base === 'pares' ? totPares : totValor;
  const pct = v => tot ? (v / tot * 100).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%' : '—';
  const paleta = typeof CORES_PALETA !== 'undefined' ? CORES_PALETA : ['#5ee7ff', '#ff5cf0', '#ffd75e', '#3dffa8', '#9a7bff', '#ff8a5e', '#ff5c8a', '#c3ff5e'];
  const cor = i => paleta[i % paleta.length];

  const sub = document.getElementById('subLentesRel');
  if (sub) sub.textContent = totPares ? `${totPares.toLocaleString('pt-BR')} pares · ${formatarMoedaBR(totValor)} · ${porOS.size.toLocaleString('pt-BR')} OS` : 'sem lentes na consulta';

  if (!fabs.length) { caixa.innerHTML = '<p class="cl-vazio">Nenhuma lente na consulta.</p>'; return; }
  const lider = fabs[0];
  caixa.innerHTML = `
    <div class="cl-card" style="border-top: 3px solid ${cor(0)};">
      <div class="cl-card-topo">
        <div><strong>🏭 Lentes por fabricante · total do grupo</strong>
          <small>${porOS.size.toLocaleString('pt-BR')} OS · ${fabs.length} fabricante(s) · lente + tratamento + coloração somados · % sobre ${base === 'pares' ? 'os pares' : 'o valor'}</small></div>
        <div class="ca-alternar lg-alternar">
          <button type="button" class="${base === 'valor' ? 'ativo' : ''}" onclick="lr.gBase='valor'; lrDesenharGraficos()">Valor (R$)</button>
          <button type="button" class="${base === 'pares' ? 'ativo' : ''}" onclick="lr.gBase='pares'; lrDesenharGraficos()">Pares</button>
        </div>
      </div>
      <div class="cl-corpo">
        <div class="cl-grafico"><canvas id="lgGraficoFab"></canvas>
          <div class="cl-centro"><b>${pct(lider[base])}</b><span>${escHTML(lider.nome)}</span></div>
        </div>
        <div class="cl-lado"><ul class="cl-lista lg-lista">
          <li class="lg-cab"><i></i><span>Fabricante</span><em>Valor</em><em>Pares</em><b>%</b></li>
          ${fabs.map((f, i) => `<li class="${i === 0 ? 'cl-destaque' : ''}" title="${escHTML(f.nome)} · ${formatarMoedaBR(f.valor)} · ${f.pares.toLocaleString('pt-BR')} pares · ${f.pares ? 'médio ' + formatarMoedaBR(f.valor / f.pares) + '/par' : ''}">
            <i style="background:${cor(i)}; box-shadow: 0 0 8px ${cor(i)};"></i><span>${escHTML(f.nome)}</span>
            <em>${formatarMoedaBR(f.valor)}</em><em>${f.pares.toLocaleString('pt-BR')}</em><b>${pct(f[base])}</b></li>`).join('')}
          <li class="lg-total"><i></i><span>Total do grupo</span><em>${formatarMoedaBR(totValor)}</em><em>${totPares.toLocaleString('pt-BR')}</em><b>100,0%</b></li>
        </ul></div>
      </div>
      ${semFab && semFab.size ? `<p class="lg-obs">${lrAvisoSemFab(semFab).replace(/^<br>/, '')}</p>` : ''}
    </div>`;

  setTimeout(() => {
    const canvas = document.getElementById('lgGraficoFab');
    if (!canvas || typeof Chart === 'undefined') return;
    lr.gChart = new Chart(canvas, {
      type: 'doughnut',
      data: { labels: fabs.map(f => f.nome), datasets: [{ data: fabs.map(f => f[base]), backgroundColor: fabs.map((f, i) => cor(i)), borderWidth: 0 }] },
      options: {
        responsive: true, maintainAspectRatio: false, cutout: '60%',
        layout: { padding: 8 },
        animation: { animateRotate: true, animateScale: true, duration: 900 },
        plugins: {
          legend: { display: false },
          tooltip: { callbacks: { label: t => ` ${t.label}: ${pct(t.raw)} · ${formatarMoedaBR(fabs[t.dataIndex].valor)} · ${fabs[t.dataIndex].pares.toLocaleString('pt-BR')} pares` } }
        }
      }
    });
  }, 60);
}
