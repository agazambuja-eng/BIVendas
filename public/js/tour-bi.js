/**
 * Roteiros do tour do BI (usa tour.js).
 *  - "Primeiros passos": filtros, consultar, menu do usuário. Abre sozinho no 1º acesso.
 *  - "Conhecer as abas": uma parada por aba liberada para o usuário. Oferecido depois
 *    da 1ª consulta (as abas só aparecem depois de consultar).
 *  - "Só esta aba": o roteiro da aba aberta.
 * O botão ❓ no topo abre o menu do tour a qualquer momento.
 */
const TOUR_VERSAO = 1;
const tourChave = () => `bi_tour_${(typeof perfilAtual !== 'undefined' && perfilAtual && perfilAtual.id) || 'anon'}`;
function tourVisto(nome) { try { return (JSON.parse(localStorage.getItem(tourChave()) || '{}')[nome] || 0) >= TOUR_VERSAO; } catch (e) { return false; } }
function tourMarcar(nome) { try { const o = JSON.parse(localStorage.getItem(tourChave()) || '{}'); o[nome] = TOUR_VERSAO; localStorage.setItem(tourChave(), JSON.stringify(o)); } catch (e) { /* sem storage */ } }

const tourTemDados = () => { const b = document.getElementById('biTabsHeader'); return !!(b && b.style.display !== 'none'); };
const tourAbaAtual = () => { const b = document.querySelector('#biTabsHeader button.aba-ativa'); return b ? Object.keys(BOTOES_ABAS).find(k => BOTOES_ABAS[k] === b.id) : null; };
const tourLiberada = aba => typeof abaDoUsuario !== 'function' || abaDoUsuario(aba);
/** Cartão (2 níveis acima) de um gráfico: título + gráfico, sem pegar a linha inteira. */
const tourCartaoDe = id => { const c = document.getElementById(id); return c && c.parentElement && c.parentElement.parentElement; };
const irAba = aba => () => { if (tourLiberada(aba)) mudarAba(aba); };

function tourPassosFiltros() {
  const cel = window.matchMedia('(max-width: 640px)').matches;
  return [
    { titulo: '👋 Bem-vindo ao BI Vendas', texto: `Um tour rápido pelos filtros e pelas telas. ${cel ? 'Deslize o painel para os lados ou use os botões.' : 'Use os botões ou as setas ← → do teclado.'} Dá para sair a qualquer momento no ✕.` },
    { alvo: () => document.getElementById('lojas') && document.getElementById('lojas').closest('.linha'), titulo: '🏬 Lojas', texto: 'Toque em <b>Selecionar Lojas</b> para escolher uma ou várias. Vazio = todas as lojas que você pode ver. O ✕ limpa a escolha.' },
    { alvo: () => document.getElementById('dataInicial') && document.getElementById('dataInicial').closest('label'), titulo: '📅 Período', texto: 'Data inicial e final. Já vem no <b>mês comercial</b> (dia 26 do mês anterior até 25).' },
    { alvo: () => document.getElementById('tipodata') && document.getElementById('tipodata').closest('label'), titulo: '🗓️ Filtrar por data de…', texto: '<b>Venda</b> (quando a OS foi feita), <b>Pagamento</b> ou <b>Entrega</b>. Muda quais OS entram no período.' },
    { alvo: '#filtroTiposVenda', titulo: '🏷️ Tipos de venda', texto: 'Escolha quais tipos entram nos números (venda, troca, garantia…). Desmarcados ficam de fora. Devoluções já abatem o líquido, igual ao SavWin.' },
    { alvo: '.filtros .btn-acao', titulo: '🔎 Consultar', texto: 'Busca tudo de uma vez. Depois da consulta aparecem as <b>abas</b> com os painéis.' },
    tourTemDados() ? { alvo: '#biTabsHeader', titulo: '🗂️ Abas', texto: `Cada aba é um painel. ${cel ? 'No celular a barra <b>rola para o lado</b>.' : ''} Toque em ❓ e escolha <b>Conhecer as abas</b> para ver uma por uma.` } : null,
    { alvo: '#barraUsuarioBI', titulo: '👤 Seu menu', texto: 'Início, sua conexão com o SavWin (usada no estoque e na comissão), trocar senha e sair.' },
    { alvo: '#btnTourBI', titulo: '❓ Tour a qualquer hora', texto: tourTemDados() ? 'Toque aqui para rever este tour, conhecer as abas ou só a aba aberta.' : 'Faça sua primeira consulta e depois toque aqui em <b>Conhecer as abas</b>.' }
  ];
}

const TOUR_ABAS = {
  dashboard: [
    { alvo: () => tourCartaoDe('graficoParticipacaoLojas'), titulo: '🚀 Dashboard Executivo', texto: 'Visão rápida da rede: participação de cada loja, meios de pagamento, venda por loja e vendedor, ranking de desconto e indicações.' },
    { alvo: () => tourCartaoDe('graficoParticipacaoPagamentos'), titulo: '💳 Meios de pagamento', texto: 'Toque nas fatias e nas legendas para ver detalhes. Os botões 🔎 comparam as lojas lado a lado.' }
  ],
  metas: [
    { alvo: '#conteudoAbaMetas > :first-child', titulo: '🎯 Metas', texto: 'Meta × realizado de cada loja, ticket médio e as metas por vendedor (🥉 Bronze, 🥈 Prata, 🥇 Ouro), por turno.' }
  ],
  cards: [
    { alvo: '.grade-cards-resumo', titulo: '📊 Resumo por loja', texto: 'Bruto, desconto, líquido, quantidade de vendas e ticket médio de cada loja, com o total embaixo.' },
    { alvo: () => document.getElementById('cardResumoPagamento') && document.getElementById('cardResumoPagamento').closest('.bi-card'), titulo: '💳 Pagamentos e parcelas', texto: 'Cada forma de pagamento por loja. Alterne entre <b>%</b> e <b>R$</b> e use 🔎 para comparar as lojas.' },
    { alvo: () => document.getElementById('cardResumoVendedores') && document.getElementById('cardResumoVendedores').closest('.bi-card'), titulo: '🧑‍💼 Vendedores', texto: 'Toque numa loja para abrir os vendedores dela, com quantidade, desconto e valor.' }
  ],
  produtos: [
    { alvo: '#conteudoAbaProdutos > :first-child', titulo: '🛍️ Avaliação de Produtos', texto: 'Vendas por grife, linha, código e descrição. Use a 🔍 para procurar um produto pelo nome.' },
    { alvo: '#secaoArmacoesSolares', titulo: '🕶️ Armações e solares', texto: 'Toque no título para abrir. <b>Ver grifes por linha</b> mostra % , valor, preço médio e quantidade de cada grife.' },
    { alvo: '#secaoEstoqueEnc', titulo: '📦 Estoque encalhado', texto: 'O que está parado nas lojas (painel do SavWin). <b>Analisar com IA</b> pesquisa preços e sugere o que fazer.' }
  ],
  comparativo: [
    { alvo: '#conteudoAbaComparativo > :first-child', titulo: '📈 Comparativo', texto: 'Os últimos meses comerciais lado a lado para ver se a loja está crescendo ou caindo.' }
  ],
  comissao: [
    { alvo: '#conteudoAbaComissao > :first-child', titulo: '💰 Comissão', texto: 'Espelho do relatório de comissão do SavWin, por loja e vendedor. Os filtros de coluna funcionam como no Excel.' },
    { alvo: '#cmBtnExecutar', titulo: '🔄 Executar de novo', texto: 'Refaz a pesquisa no SavWin. Precisa da sua <b>Conexão SavWin</b> configurada.' }
  ],
  cmv: [
    { alvo: '#conteudoAbaCmv > :first-child', titulo: '🧾 CMV', texto: 'Contas a pagar do SavWin das lojas da consulta, de hoje até 6 meses.' },
    { alvo: '#cmvSubabas', titulo: '📑 Três visões', texto: '<b>Análise CMV</b> (loja × mês), <b>Relatório contas a pagar</b> (parcela a parcela) e <b>Compras com IA</b> (quanto e de quais grifes comprar).' }
  ],
  parados: [
    { alvo: '#conteudoAbaParados > :first-child', titulo: '🧊 Produtos parados', texto: 'Escolha o período da <b>compra</b>: o BI separa o que foi comprado em <b>vendidos</b> (vendeu tudo ou parte) e <b>não vendidos</b> desde a compra.' },
    { alvo: '#ppCards', titulo: '💸 Quanto está parado', texto: 'Comprados, % vendidos, não vendidos e o custo parado. Use <b>Não vendidos · Vendidos · Todos</b> e veja <b>por loja e grife</b> ou <b>por produto</b>.' }
  ],
  recompra: [
    { alvo: '#conteudoAbaRecompra > :first-child', titulo: '🔁 Re-compra', texto: 'Filtre por loja, fornecedor, linha, grife e período da compra. Cada linha mostra <b>saldo anterior</b>, <b>compras</b> e <b>vendas do período</b>, saldo de hoje, datas da última compra e venda e os <b>dias entre a compra e a venda</b>. Filtre as colunas como no Excel e exporte.' }
  ],
  detalhes: [
    { alvo: '#conteudoAbaDetalhes > :first-child', titulo: '🔍 Detalhes de Vendas', texto: 'Cada item de cada OS do período, para conferir. Filtre as colunas como no Excel e exporte.' }
  ]
};

function tourPassosAbas() {
  const passos = [{ alvo: '#biTabsHeader', titulo: '🗂️ As abas do BI', texto: 'Vamos passar por cada aba que você pode ver. A tela troca sozinha.' }];
  Object.keys(TOUR_ABAS).filter(tourLiberada).forEach(aba => {
    TOUR_ABAS[aba].forEach((p, k) => passos.push({ ...p, antes: k === 0 ? irAba(aba) : undefined }));
  });
  return passos;
}

function tourIniciar(qual) {
  tourFecharMenu();
  const abaAntes = tourAbaAtual();
  const voltar = () => { if (abaAntes && tourAbaAtual() !== abaAntes) mudarAba(abaAntes); };
  if (qual === 'filtros') {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    Tour.iniciar(tourPassosFiltros(), { aoTerminar: () => tourMarcar('filtros') });
  } else if (qual === 'abas') {
    Tour.iniciar(tourPassosAbas(), { aoTerminar: () => { tourMarcar('abas'); voltar(); } });
  } else if (qual === 'aba') {
    const aba = tourAbaAtual();
    if (aba && TOUR_ABAS[aba]) Tour.iniciar(TOUR_ABAS[aba].map(p => ({ ...p })), { textoFim: 'Entendi ✓' });
  }
}

// ---------------------------------------------------------------- menu ❓
function tourAbrirMenu(ev) {
  if (ev) ev.stopPropagation();
  if (document.getElementById('tourMenu')) return tourFecharMenu();
  const dados = tourTemDados(), aba = tourAbaAtual();
  const nomeAba = aba && document.getElementById(BOTOES_ABAS[aba]) ? document.getElementById(BOTOES_ABAS[aba]).textContent.trim() : '';
  const m = document.createElement('div');
  m.id = 'tourMenu';
  m.className = 'tour-menu';
  m.setAttribute('role', 'menu');
  m.innerHTML = `
    <div class="tour-menu-titulo">❓ Tour guiado</div>
    <button type="button" role="menuitem" onclick="tourIniciar('filtros')"><b>🧭 Primeiros passos</b><small>Filtros, consultar e seu menu</small></button>
    <button type="button" role="menuitem" onclick="tourIniciar('abas')" ${dados ? '' : 'disabled'}><b>🗂️ Conhecer as abas</b><small>${dados ? 'Uma parada em cada aba' : 'Faça uma consulta primeiro'}</small></button>
    ${dados && aba && TOUR_ABAS[aba] ? `<button type="button" role="menuitem" onclick="tourIniciar('aba')"><b>📍 Só esta aba</b><small>${escHTML(nomeAba)}</small></button>` : ''}
    <button type="button" class="tour-menu-fechar" onclick="tourFecharMenu()">Fechar</button>`;
  document.body.appendChild(m);
  const btn = document.getElementById('btnTourBI');
  if (btn && !window.matchMedia('(max-width: 640px)').matches) {
    const r = btn.getBoundingClientRect();
    m.style.top = (r.bottom + 8) + 'px';
    m.style.right = Math.max(8, window.innerWidth - r.right) + 'px';
  }
  setTimeout(() => document.addEventListener('click', tourCliqueFora), 0);
}
function tourCliqueFora(e) { const m = document.getElementById('tourMenu'); if (m && !m.contains(e.target)) tourFecharMenu(); }
function tourFecharMenu() { const m = document.getElementById('tourMenu'); if (m) m.remove(); document.removeEventListener('click', tourCliqueFora); }

// ------------------------------------------------- convite depois da 1ª consulta
function tourConvidarAbas() {
  if (tourVisto('abas') || Tour.ativo() || document.getElementById('tourConvite')) return;
  const c = document.createElement('div');
  c.id = 'tourConvite';
  c.className = 'tour-convite';
  c.innerHTML = `<span>🗂️ Quer conhecer as abas do BI?</span>
    <button type="button" class="tour-convite-sim" onclick="this.parentElement.remove(); tourIniciar('abas')">Ver tour</button>
    <button type="button" class="tour-convite-nao" onclick="this.parentElement.remove(); tourMarcar('abas')">Agora não</button>`;
  document.body.appendChild(c);
}

/** Chamado pelo main.js: no carregamento (1º acesso) e depois de cada consulta. */
function tourAoCarregarBI() {
  if (!tourVisto('filtros')) setTimeout(() => { if (!Tour.ativo()) tourIniciar('filtros'); }, 700);
}
function tourAposConsulta() {
  if (tourVisto('filtros')) setTimeout(tourConvidarAbas, 900);
}
