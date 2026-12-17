/**
 * Produtos parados · 🔁 Recompra (teste). Compara duas réguas para decidir se vale recomprar um item,
 * olhando o que ele vendeu nos primeiros N dias depois da compra (padrão 45, pode mudar por linha).
 *
 * Régua fixa (do colega): % do item no que a grife vendeu no prazo.
 *   < 25% não recomprar · 25–50% bom · 50–75% ótimo · > 75% excelente.
 *   Problema: depende de quantos modelos a grife tem (40 modelos → média de 2,5% cada).
 * Régua relativa: índice = % do item ÷ % média da grife (100 ÷ nº de modelos).
 *   1,0 = vende o mesmo que a média da grife. < 0,8 não · 0,8–1,2 bom · 1,2–2 ótimo · ≥ 2 excelente.
 *   Recomendação = régua relativa, um nível abaixo se o sell-through no prazo (vendidas ÷ compradas)
 *   ficar abaixo do mínimo (padrão 50%).
 * Itens comprados há menos dias que o prazo ficam "aguardando" e fora da conta da grife.
 * Valor = valor das vendas no kardex (a custo); a base pode ser trocada para quantidade.
 * Cada linha (receituário, solar, clip-on) é avaliada à parte: a grife é comparada dentro da linha,
 * e o resultado aparece em abas por linha.
 */
const rc = { prazo: 45, prazoLinha: {}, base: 'valor', escopo: 'rede', fixas: [25, 50, 75], rel: [0.8, 1.2, 2], stMin: 50, linha: null };
// ordem das linhas nas abas de resultado: receituário, solar, clip-on, depois as outras
const rcOrdemLinha = n => (/RX|RECEIT|GRAU/i.test(n) ? 0 : /SUN|SOL/i.test(n) ? 1 : /CLIP/i.test(n) ? 2 : 3);
const rcNomeLinha = n => (/RX|RECEIT|GRAU/i.test(n) ? '👓 Receituário' : /SUN|SOL/i.test(n) ? '🕶️ Solar' : /CLIP/i.test(n) ? '🧲 Clip-on' : n || '—');
const RC_CLASSES = ['⛔ não recomprar', '👍 bom', '⭐ ótimo', '🏆 excelente'];
const rcNum = (v, d) => (Number.isFinite(Number(v)) && v !== '' ? Number(v) : d);
const rcSomaDias = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
const rcHoje = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const rcPct = v => `${Number(v || 0).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;

function rcClasseFixa(pct) {
  const [a, b, c] = rc.fixas.map(Number);
  return pct < a ? 0 : pct <= b ? 1 : pct <= c ? 2 : 3;
}
function rcClasseRel(ind) {
  const [a, b, c] = rc.rel.map(Number);
  return ind < a ? 0 : ind < b ? 1 : ind < c ? 2 : 3;
}

/** Vendas de cada item nos primeiros N dias depois da 1ª compra do período. */
function rcNoPrazo(r) {
  const prazo = Math.max(1, rcNum(rc.prazoLinha[r.linha], rcNum(rc.prazo, 45)));
  const limite = rcSomaDias(r.compra1, prazo);
  let qtd = 0, valor = 0, aprox = false;
  if (Array.isArray(r.vendas)) {
    r.vendas.forEach(([d, q, v]) => { if (d && d >= r.compra1 && d <= limite) { qtd += Number(q) || 0; valor += Number(v) || 0; } });
  } else {                              // kardex guardado antes desta versão: usa tudo que vendeu
    qtd = r.vendida || 0; valor = qtd * (r.precoMedio || 0); aprox = true;
  }
  const falta = Math.round((new Date(limite + 'T12:00:00') - new Date(rcHoje() + 'T12:00:00')) / 864e5);
  return { prazo, limite, qtd: Math.max(0, qtd), valor: Math.max(0, valor), completo: falta <= 0, falta, aprox };
}

function rcCalcular(itens) {
  // 1) agrupa por item (rede = mesmo código em todas as lojas; loja = cada loja separada)
  const porItem = new Map();
  itens.forEach(r => {
    const np = rcNoPrazo(r);
    const k = (rc.escopo === 'loja' ? r.loja + '|' : '') + (r.linha || '') + '|' + (r.codigo || r.produto) + '|' + r.grife;
    const x = porItem.get(k) || { lojas: new Set(), linha: r.linha, grife: r.grife || '—', produto: r.produto, codigo: r.codigo,
      compra1: r.compra1, comprada: 0, qtd: 0, valor: 0, saldo: 0, completo: true, falta: 0, prazo: np.prazo, aprox: false, ref: r };
    x.lojas.add(r.loja); x.comprada += r.qtdComprada || 0; x.saldo += Number(r.saldo) || 0; x.qtd += np.qtd; x.valor += np.valor;
    if (r.compra1 < x.compra1) x.compra1 = r.compra1;
    if (!np.completo) { x.completo = false; x.falta = Math.max(x.falta, np.falta); }
    x.aprox = x.aprox || np.aprox;
    porItem.set(k, x);
  });
  const lista = [...porItem.values()];
  const medida = x => (rc.base === 'valor' ? x.valor : x.qtd);

  // 2) total e nº de modelos de cada grife dentro da linha (só itens com o prazo completo)
  const grupo = x => (rc.escopo === 'loja' ? [...x.lojas][0] + '|' : '') + (x.linha || '') + '|' + x.grife;
  const grifes = new Map(), totalLinha = new Map();
  lista.filter(x => x.completo).forEach(x => {
    const g = grifes.get(grupo(x)) || { total: 0, n: 0 };
    g.total += medida(x); g.n++; grifes.set(grupo(x), g);
    totalLinha.set(x.linha || '', (totalLinha.get(x.linha || '') || 0) + medida(x));
  });

  // 3) classifica
  return lista.map(x => {
    const g = grifes.get(grupo(x)) || { total: 0, n: 0 };
    const st = x.comprada > 0 ? x.qtd / x.comprada * 100 : 0;
    const base = {
      LOJA: [...x.lojas].sort().join(', '), LINHA: x.linha, GRIFE: x.grife, PRODUTO: x.produto, CODIGO: x.codigo,
      'DATA 1A COMPRA': ppBR(x.compra1), 'PRAZO DIAS': x.prazo, 'QTDE COMPRADA': x.comprada,
      'QTDE VENDIDA NA JANELA': Math.round(x.qtd * 100) / 100, 'QTDE SALDO HOJE': Math.round(x.saldo * 100) / 100,
      'VALOR VENDIDO NA JANELA': Math.round(x.valor * 100) / 100,
      'SELL-THROUGH %': Math.round(st * 10) / 10
    };
    if (!x.completo) {
      return { ...base, '% NA GRIFE': '', 'REGRA FIXA': `⏳ aguardando (faltam ${x.falta} d)`, 'QTDE MODELOS NA GRIFE': g.n, 'INDICE VS MEDIA': '',
        RECOMENDACAO: `⏳ aguardando (faltam ${x.falta} d)`, '% GRIFE NA LINHA': '', _f: -1, _r: -1, _g: g.total, _p: -1 };
    }
    const pct = g.total > 0 ? medida(x) / g.total * 100 : 0;
    const ind = g.n > 0 ? pct / (100 / g.n) : 0;
    const f = medida(x) > 0 ? rcClasseFixa(pct) : 0;
    let r = medida(x) > 0 ? rcClasseRel(ind) : 0;
    if (r > 0 && st < rcNum(rc.stMin, 50)) r--;
    return { ...base, '% NA GRIFE': Math.round(pct * 10) / 10, 'REGRA FIXA': RC_CLASSES[f], 'QTDE MODELOS NA GRIFE': g.n,
      'INDICE VS MEDIA': Math.round(ind * 100) / 100, RECOMENDACAO: RC_CLASSES[r] + (x.aprox ? ' (aprox.)' : ''),
      '% GRIFE NA LINHA': (totalLinha.get(x.linha || '') || 0) > 0 ? Math.round(g.total / totalLinha.get(x.linha || '') * 1000) / 10 : 0,
      _f: f, _r: r, _g: g.total, _p: pct };
  }).sort((a, b) => b._g - a._g || a.GRIFE.localeCompare(b.GRIFE) || b._p - a._p);
}

/** Painel da Recompra (chamado por psDesenhar quando ps.modo === 'recompra'). */
function rcDesenhar(itens, caixa) {
  const todas = rcCalcular(itens);
  const nomes = [...new Set(todas.map(l => l.LINHA || ''))].sort((a, b) => rcOrdemLinha(a) - rcOrdemLinha(b) || a.localeCompare(b));
  if (!nomes.includes(rc.linha)) rc.linha = nomes[0] ?? null;
  const linhas = todas.filter(l => (l.LINHA || '') === rc.linha);
  const ok = linhas.filter(l => l._f >= 0), esperando = linhas.length - ok.length;
  const cruz = [0, 1, 2, 3].map(f => [0, 1, 2, 3].map(r => ok.filter(l => l._f === f && l._r === r).length));
  const iguais = ok.filter(l => l._f === l._r).length;
  const nLinhas = [...new Set(itens.map(r => r.linha).filter(Boolean))].sort();
  const semValor = rc.base === 'valor' && ok.length && ok.every(l => !l['VALOR VENDIDO NA JANELA']);
  const aprox = linhas.some(l => /aprox/.test(l.RECOMENDACAO));
  const inp = (val, on, extra = '') => `<input type="number" value="${val}" onchange="${on}; ppDesenhar()" ${extra}>`;

  caixa.innerHTML = `
    <div class="ps-topo">
      <div><b>🔁 Recompra (teste)</b>
        <small>vale recomprar? Compara a régua fixa (% do item na grife) com a régua relativa (o item contra a média da grife + sell-through), olhando o que vendeu nos primeiros dias depois da compra</small></div>
    </div>
    <div class="rc-params">
      <fieldset><legend>Prazo e base</legend>
        <label>Prazo depois da compra ${inp(rc.prazo, 'rc.prazo=this.value', 'min="1" max="365"')} dias</label>
        <label>Base <select onchange="rc.base=this.value; ppDesenhar()"><option value="valor" ${rc.base === 'valor' ? 'selected' : ''}>Valor (R$)</option><option value="qtd" ${rc.base === 'qtd' ? 'selected' : ''}>Quantidade</option></select></label>
        <label>Comparar <select onchange="rc.escopo=this.value; ppDesenhar()"><option value="rede" ${rc.escopo === 'rede' ? 'selected' : ''}>na rede (lojas selecionadas juntas)</option><option value="loja" ${rc.escopo === 'loja' ? 'selected' : ''}>em cada loja</option></select></label>
      </fieldset>
      <fieldset><legend>Prazo por linha <small>(vazio = geral)</small></legend>
        ${nLinhas.map(n => `<label>${escHTML(n)} <input type="number" min="1" max="365" placeholder="${rc.prazo}" value="${rc.prazoLinha[n] ?? ''}" onchange="rc.prazoLinha[${escHTML(JSON.stringify(n))}]=this.value; ppDesenhar()"> d</label>`).join('') || '<small>—</small>'}
      </fieldset>
      <fieldset><legend>Régua fixa · % do item na grife</legend>
        <label>bom a partir de ${inp(rc.fixas[0], 'rc.fixas[0]=this.value', 'min="0" max="100" step="0.1"')}%</label>
        <label>ótimo acima de ${inp(rc.fixas[1], 'rc.fixas[1]=this.value', 'min="0" max="100" step="0.1"')}%</label>
        <label>excelente acima de ${inp(rc.fixas[2], 'rc.fixas[2]=this.value', 'min="0" max="100" step="0.1"')}%</label>
      </fieldset>
      <fieldset><legend>Régua relativa · índice (1 = média da grife)</legend>
        <label>bom a partir de ${inp(rc.rel[0], 'rc.rel[0]=this.value', 'min="0" step="0.1"')}</label>
        <label>ótimo a partir de ${inp(rc.rel[1], 'rc.rel[1]=this.value', 'min="0" step="0.1"')}</label>
        <label>excelente a partir de ${inp(rc.rel[2], 'rc.rel[2]=this.value', 'min="0" step="0.1"')}</label>
        <label>sell-through mínimo ${inp(rc.stMin, 'rc.stMin=this.value', 'min="0" max="100"')}% <small>(abaixo, cai um nível)</small></label>
      </fieldset>
    </div>
    ${semValor ? '<p class="cm-nota">⚠️ O kardex não trouxe valor das vendas: use a base Quantidade.</p>' : ''}
    ${aprox ? '<p class="cm-nota">⚠️ Parte dos itens veio de uma busca guardada antes desta versão (sem as datas de cada venda): clique em 🔄 Atualizar para contar só as vendas dentro do prazo.</p>' : ''}
    <div class="rc-abas" role="tablist" aria-label="Resultado por linha">${nomes.map(n => {
      const t = todas.filter(l => (l.LINHA || '') === n), a = t.filter(l => l._r >= 2).length;
      return `<button type="button" role="tab" aria-selected="${n === rc.linha}" class="${n === rc.linha ? 'ativo' : ''}" onclick="rc.linha=${escHTML(JSON.stringify(n))}; ppDesenhar()"><b>${escHTML(rcNomeLinha(n))}</b><small>${escHTML(n)} · ${t.length} itens · ${a} ótimo/excelente</small></button>`;
    }).join('')}</div>
    <div class="rc-resumo">
      <div>
        <p class="ps-resumo"><b>${escHTML(rcNomeLinha(rc.linha))}</b> · <b>${ok.length}</b> itens avaliados${esperando ? ` · <b>${esperando}</b> aguardando completar o prazo` : ''} · as duas réguas concordam em <b>${ok.length ? rcPct(iguais / ok.length * 100) : '—'}</b></p>
        <div class="rc-cruz"><table>
          <thead><tr><th>Régua fixa ↓ · Recomendação →</th>${RC_CLASSES.map(c => `<th>${c}</th>`).join('')}<th>Total</th></tr></thead>
          <tbody>${cruz.map((l, f) => `<tr><th>${RC_CLASSES[f]}</th>${l.map((n, r) => `<td class="${f === r ? 'rc-igual' : n ? 'rc-dif' : ''}">${n || ''}</td>`).join('')}<td>${l.reduce((a, b) => a + b, 0)}</td></tr>`).join('')}
            <tr><th>Total</th>${[0, 1, 2, 3].map(r => `<td>${cruz.reduce((t, l) => t + l[r], 0)}</td>`).join('')}<td>${ok.length}</td></tr></tbody>
        </table></div>
      </div>
      <p class="cm-nota rc-explica"><b>Como ler:</b> na diagonal (verde) as réguas concordam. Fora dela, a régua fixa foi enganada pelo tamanho da grife: em grife com muitos modelos ela manda <b>não recomprar</b> até quem vende acima da média; em grife com 1 ou 2 modelos, todo item sai <b>excelente</b>.
        <b>Índice</b> = % do item na grife ÷ (100 ÷ modelos da grife). <b>Sell-through</b> = vendidas no prazo ÷ compradas. Cada linha é avaliada à parte: a grife só é comparada com ela mesma dentro de receituário, solar ou clip-on. Valores do kardex (a custo).</p>
    </div>`;
  psGrade.op.nomeArquivo = 'recompra_teste_' + String(rc.linha || '').toLowerCase().replace(/\W+/g, '_');
  psGrade.op.primeiras = ['LOJA', 'LINHA', 'GRIFE', 'PRODUTO', 'CODIGO', 'RECOMENDACAO', 'REGRA FIXA', 'INDICE VS MEDIA', '% NA GRIFE', 'SELL-THROUGH %', 'QTDE COMPRADA', 'QTDE VENDIDA NA JANELA', 'QTDE SALDO HOJE'];
  psGrade.definir(linhas.map(l => { const { _f, _r, _g, _p, ...resto } = l; return resto; }));
  ps.ultimas = linhas;
  return true;
}
