/**
 * Módulo Principal de Execução e Regras de Negócio do BI
 * Atualizado: Adicionado Ticket Médio ordenado do maior para o menor no card de resumo do modal de zoom.
 */

// Conexão com o Supabase: ver supabase-config.js (supabaseBI, buscarLojasSupabase)

let lojasDisponiveis = [];
let meuGraficoLojas = null;             
let meuGraficoPagamentos = null;  
let meuGraficoLojaVendedor = null;      
let dadosPagamentosPorLojaGlobal = {}; 
let dadosBrutosGlobaisParaGrafico = []; 
let ultimaConsultaBI = null;
let devolucoesStatus = '';               // X-Devolucoes da última consulta: nº de linhas ou "erro"            // filtros da última consulta (aba Comparativo)
let meuGraficoZoomPagamento = null;    
let meuGraficoZoomQuantidade = null;   

// Cores dos gráficos: paleta neon de tema-graficos.js
const CORES_PALETA = (typeof CORES_NEON !== 'undefined') ? CORES_NEON : [
  '#0078d7', '#5cb85c', '#f0ad4e', '#d9534f', '#6f42c1',
  '#17a2b8', '#e83e8c', '#fd7e14', '#20c997', '#6610f2'
];

window.onload = async () => {
  // Só entra no BI quem está logado, ativo e com acesso ao BI
  await exigirLogin('acessar_bi');
  montarBarraUsuario(document.getElementById('barraUsuarioBI'));
  aplicarAbasDoUsuario();
  carregarAcessoIA();

  // ⚙ de metas só aparece para quem pode incluir, alterar ou excluir metas
  const podeMetas = ['criar_metas', 'alterar_metas', 'excluir_metas'].some(p => temPermissao(p));
  const btnConfig = document.getElementById('btnConfigMetas');
  if (btnConfig) btnConfig.style.display = podeMetas ? '' : 'none';

  preencherPeriodoPadrao();   // mês comercial atual: 26 do mês anterior a 25
  await carregarLojasSupabase();
  prepararCampoLojas();
  if (typeof tourAoCarregarBI === 'function') tourAoCarregarBI();
};

/** Ajusta o campo de lojas conforme as lojas liberadas para o usuário. */
function prepararCampoLojas() {
  const campo = document.getElementById("lojas");
  if (!campo) return;
  const restrito = perfilAtual && perfilAtual.todas_lojas !== true;
  if (restrito) {
    if (lojasDisponiveis.length === 0) {
      campo.placeholder = "Nenhuma loja liberada para o seu usuário";
    } else if (lojasDisponiveis.length === 1) {
      campo.value = String(lojasDisponiveis[0].id);   // uma loja só: já vem selecionada
    } else {
      campo.placeholder = `Todas as suas ${lojasDisponiveis.length} lojas — clique em Selecionar Lojas para escolher`;
    }
  }
}

function limparLojasSelecionadas() {
  const campo = document.getElementById("lojas");
  if (campo) campo.value = "";
  prepararCampoLojas();
}

// --- FUNÇÃO GLOBAL DA SANFONA (ACORDEON) ---
function toggleAcordeon(idUnico) {
  const elemento = document.getElementById(idUnico);
  const seta = document.getElementById('seta_' + idUnico);
  
  if (elemento) {
    if (elemento.style.display === "none" || elemento.style.display === "") {
      elemento.style.display = "block";
      if (seta) seta.style.transform = "rotate(90deg)";
    } else {
      elemento.style.display = "none";
      if (seta) seta.style.transform = "rotate(0deg)";
    }
  }
}

// --- IA LIBERADA PARA O USUÁRIO (Configuração do BI › 🤖 IA) ---
window.iaAcesso = null;   // { bloqueado, relatorios: { precos, encalhados, compras }, regioes }
const iaLiberada = rel => !window.iaAcesso || window.iaAcesso.relatorios[rel] !== false;
async function carregarAcessoIA() {
  try {
    const r = await fetchAutenticado('/ia/acesso');
    if (r.ok) window.iaAcesso = await r.json();
  } catch (e) { /* sem resposta: deixa liberado; o servidor confere de novo */ }
  const btn = document.querySelector('.ai-acoes button');
  if (btn) btn.style.display = iaLiberada('encalhados') ? '' : 'none';
  if (window.iaAcesso && window.iaAcesso.regioes && window.iaAcesso.regioes.precos && typeof pw !== 'undefined' && !pw.regiao) pw.regiao = window.iaAcesso.regioes.precos;
}

// --- ABAS LIBERADAS PARA O USUÁRIO (usuarios.abas_bloqueadas) ---
const BOTOES_ABAS = { dashboard: 'btnAbaDashboard', metas: 'btnAbaMetas', cards: 'btnAbaCards', produtos: 'btnAbaProdutos', comparativo: 'btnAbaComparativo', comissao: 'btnAbaComissao', cmv: 'btnAbaCmv', parados: 'btnAbaParados', recompra: 'btnAbaRecompra', detalhes: 'btnAbaDetalhes' };
const abaDoUsuario = aba => typeof abaLiberada !== 'function' || abaLiberada(aba);
function aplicarAbasDoUsuario() {
  Object.entries(BOTOES_ABAS).forEach(([aba, id]) => {
    const b = document.getElementById(id);
    if (b) b.style.display = abaDoUsuario(aba) ? '' : 'none';
  });
}
function primeiraAbaLiberada() {
  return Object.keys(BOTOES_ABAS).find(abaDoUsuario) || 'dashboard';
}

// --- FUNÇÃO DE CONTROLE DE ABAS ---
let abaLogada = null;
function mudarAba(aba) {
  if (!abaDoUsuario(aba)) aba = primeiraAbaLiberada();
  if (aba !== abaLogada && typeof registrarLog === 'function') { abaLogada = aba; registrarLog('aba', { aba }); }
  const btnCards = document.getElementById("btnAbaCards");
  const btnDashboard = document.getElementById("btnAbaDashboard");
  const btnDetalhes = document.getElementById("btnAbaDetalhes");
  
  const conteudoCards = document.getElementById("conteudoAbaCards");
  const conteudoDashboard = document.getElementById("conteudoAbaDashboard");
  const conteudoDetalhes = document.getElementById("conteudoAbaDetalhes");
  const btnMetas = document.getElementById("btnAbaMetas");
  const conteudoMetas = document.getElementById("conteudoAbaMetas");
  const btnComp = document.getElementById("btnAbaComparativo");
  const conteudoComp = document.getElementById("conteudoAbaComparativo");
  if (conteudoComp) conteudoComp.style.display = "none";
  const conteudoProd = document.getElementById("conteudoAbaProdutos");
  if (conteudoProd) conteudoProd.style.display = "none";
  if (aba === 'produtos' && conteudoProd) conteudoProd.style.display = "flex";
  if (btnComp) { btnComp.style.background = "#e0e0e0"; btnComp.style.color = "#333"; }
  const btnComissao = document.getElementById("btnAbaComissao");
  const conteudoComissao = document.getElementById("conteudoAbaComissao");
  if (conteudoComissao) conteudoComissao.style.display = aba === 'comissao' ? "flex" : "none";
  if (btnComissao) { btnComissao.style.background = aba === 'comissao' ? "#0078d7" : "#e0e0e0"; btnComissao.style.color = aba === 'comissao' ? "#fff" : "#333"; }
  if (aba === 'comissao' && typeof cmAoAbrir === 'function') cmAoAbrir();
  const btnCmv = document.getElementById("btnAbaCmv");
  const conteudoCmv = document.getElementById("conteudoAbaCmv");
  if (conteudoCmv) conteudoCmv.style.display = aba === 'cmv' ? "flex" : "none";
  if (btnCmv) { btnCmv.style.background = aba === 'cmv' ? "#0078d7" : "#e0e0e0"; btnCmv.style.color = aba === 'cmv' ? "#fff" : "#333"; }
  if (aba === 'cmv' && typeof cmvAoAbrir === 'function') cmvAoAbrir();
  const btnParados = document.getElementById("btnAbaParados");
  const conteudoParados = document.getElementById("conteudoAbaParados");
  if (conteudoParados) conteudoParados.style.display = aba === 'parados' ? "flex" : "none";
  if (btnParados) { btnParados.style.background = aba === 'parados' ? "#0078d7" : "#e0e0e0"; btnParados.style.color = aba === 'parados' ? "#fff" : "#333"; }
  if (aba === 'parados' && typeof ppAoAbrir === 'function') ppAoAbrir();
  const btnRecompra = document.getElementById("btnAbaRecompra");
  const conteudoRecompra = document.getElementById("conteudoAbaRecompra");
  if (conteudoRecompra) conteudoRecompra.style.display = aba === 'recompra' ? "flex" : "none";
  if (btnRecompra) { btnRecompra.style.background = aba === 'recompra' ? "#0078d7" : "#e0e0e0"; btnRecompra.style.color = aba === 'recompra' ? "#fff" : "#333"; }
  if (aba === 'recompra' && typeof rqAoAbrir === 'function') rqAoAbrir();

  conteudoCards.style.display = "none";
  conteudoDashboard.style.display = "none";
  if (conteudoDetalhes) conteudoDetalhes.style.display = "none";
  if (conteudoMetas) conteudoMetas.style.display = "none";
  if (btnMetas) { btnMetas.style.background = "#e0e0e0"; btnMetas.style.color = "#333"; }

  btnCards.style.background = "#e0e0e0"; btnCards.style.color = "#333";
  btnDashboard.style.background = "#e0e0e0"; btnDashboard.style.color = "#333";
  if (btnDetalhes) { btnDetalhes.style.background = "#e0e0e0"; btnDetalhes.style.color = "#333"; }

  if (aba === 'cards') {
    conteudoCards.style.display = "flex";
    btnCards.style.background = "#0078d7";
    btnCards.style.color = "#fff";
  } else if (aba === 'dashboard') {
    conteudoDashboard.style.display = "flex";
    btnDashboard.style.background = "#0078d7";
    btnDashboard.style.color = "#fff";
  } else if (aba === 'comparativo') {
    if (conteudoComp) conteudoComp.style.display = "flex";
    if (btnComp) { btnComp.style.background = "#0078d7"; btnComp.style.color = "#fff"; }
    if (typeof abrirComparativo === 'function') abrirComparativo();
  } else if (aba === 'metas') {
    if (conteudoMetas) conteudoMetas.style.display = "flex";
    if (btnMetas) {
      btnMetas.style.background = "#0078d7";
      btnMetas.style.color = "#fff";
    }
  } else if (aba === 'detalhes') {
    if (conteudoDetalhes) conteudoDetalhes.style.display = "flex";
    if (btnDetalhes) {
      btnDetalhes.style.background = "#0078d7";
      btnDetalhes.style.color = "#fff";
    }
  }

  // Classe da aba ativa (usada pelo tema escuro)
  const idsBotoes = { cards: 'btnAbaCards', dashboard: 'btnAbaDashboard', metas: 'btnAbaMetas', produtos: 'btnAbaProdutos', comparativo: 'btnAbaComparativo', comissao: 'btnAbaComissao', cmv: 'btnAbaCmv', parados: 'btnAbaParados', recompra: 'btnAbaRecompra', detalhes: 'btnAbaDetalhes' };
  document.querySelectorAll('#biTabsHeader button').forEach(b => b.classList.toggle('aba-ativa', b.id === idsBotoes[aba]));
  // no celular/tablet a barra de abas rola: mantém a aba ativa à vista
  const ativa = document.getElementById(idsBotoes[aba]);
  const barra = document.getElementById('biTabsHeader');
  if (ativa && barra && barra.scrollWidth > barra.clientWidth) barra.scrollTo({ left: ativa.offsetLeft - (barra.clientWidth - ativa.offsetWidth) / 2, behavior: 'smooth' });
}

// --- FUNÇÕES DO MODAL DE LOJAS ---
async function carregarLojasSupabase() {
  try {
    lojasDisponiveis = await buscarLojasSupabase();
  } catch (err) {
    console.error("Erro ao carregar lojas do Supabase:", err.message);
  }
}

function abrirModalLojas() {
  const inputFiltro = document.getElementById("inputFiltroGerenteModal");
  if (inputFiltro) inputFiltro.value = "";
  renderizarListaLojasModal(lojasDisponiveis);
  const modal = document.getElementById("modalLojas");
  if (modal) modal.style.display = "flex";
}

function renderizarListaLojasModal(lista) {
  const container = document.getElementById("listaLojasModal");
  if (!container) return;
  container.innerHTML = "";
  
  const inputLojas = document.getElementById("lojas");
  const idsAtuais = inputLojas ? inputLojas.value.split(",").map(s => s.trim()) : [];
  const listaOrdenada = [...lista].sort((a, b) => Number(a.id) - Number(b.id));

  listaOrdenada.forEach(loja => {
    const checked = idsAtuais.includes(String(loja.id)) ? "checked" : "";
    container.innerHTML += `
      <label class="item-loja-modal" data-texto="[${loja.id}] ${loja.nome} ${loja.gerente || ''}" style="display: flex; justify-content: space-between; align-items: center; padding: 6px 8px; border-bottom: 1px solid #eee; cursor: pointer;">
        <div>
          <input type="checkbox" value="${loja.id}" ${checked} style="width: auto; margin-right: 8px;"> 
          <strong>[${loja.id}]</strong> ${loja.nome}
        </div>
        <span style="color: #666; font-size: 11px;">Gerente: ${loja.gerente || '-'}</span>
      </label>
    `;
  });
}

function filtrarLojasNoModal() {
  const termo = document.getElementById("inputFiltroGerenteModal").value.trim().toUpperCase();
  const labels = document.querySelectorAll("#listaLojasModal .item-loja-modal");
  labels.forEach(label => {
    const texto = label.getAttribute("data-texto").toUpperCase();
    label.style.display = (texto.includes(termo) || termo === "") ? "flex" : "none";
  });
}

function fecharModalLojas() { 
  const modal = document.getElementById("modalLojas");
  if (modal) modal.style.display = "none"; 
}

function toggleSelecionarTodasLojas(master) {
  document.querySelectorAll("#listaLojasModal .item-loja-modal").forEach(label => {
    if (label.style.display !== "none") {
      const cb = label.querySelector("input[type='checkbox']");
      if (cb) cb.checked = master.checked;
    }
  });
}

function confirmarSelecaoLojas() {
  const ids = [];
  document.querySelectorAll("#listaLojasModal input[type='checkbox']").forEach(cb => { 
    if (cb.checked) ids.push(cb.value); 
  });
  const inputLojas = document.getElementById("lojas");
  if (inputLojas) inputLojas.value = normalizarListaLojas(ids.join(","));
  fecharModalLojas();
}
// ---------------------------------

// --- FUNÇÕES DO MODAL DE ZOOM ---
function abrirModalZoom(rotuloChave) {
  const dadosDoGrupo = dadosPagamentosPorLojaGlobal[rotuloChave];
  if (!dadosDoGrupo) return;

  const tituloEl = document.getElementById("tituloModalZoom");
  if (tituloEl) {
    tituloEl.innerText = `Detalhes por Loja — ${rotuloChave}`;
  }

  let melhorLojaValor = { id: '', valor: -1 };
  let melhorLojaQtd = { id: '', qtd: -1 };

  Object.keys(dadosDoGrupo.lojas).forEach(idLoja => {
    const d = dadosDoGrupo.lojas[idLoja];
    if (d.vendasValor > melhorLojaValor.valor) {
      melhorLojaValor = { id: idLoja, valor: d.vendasValor };
    }
    if (d.quantidadeVendas > melhorLojaQtd.qtd) {
      melhorLojaQtd = { id: idLoja, qtd: d.quantidadeVendas };
    }
  });

  const destaqueEl = document.getElementById("destaqueCampeaoModal");
  if (destaqueEl) {
    destaqueEl.innerHTML = `
      🏆 <strong>Destaque na Forma de Pagamento:</strong><br>
      • Maior Faturamento: <strong style="color: #0056b3;">Loja ${melhorLojaValor.id}</strong> com <strong>${formatarMoedaBR(melhorLojaValor.valor)}</strong><br>
      • Maior Volume de Vendas: <strong style="color: #0056b3;">Loja ${melhorLojaQtd.id}</strong> com <strong>${melhorLojaQtd.qtd} vendas</strong>
    `;
  }

  const modal = document.getElementById("modalZoomPagamento");
  if (modal) modal.style.display = "flex";

  const lojasIds = Object.keys(dadosDoGrupo.lojas);
  const labelsLojas = lojasIds.map(id => `Loja ${id}`);
  const valoresLojas = lojasIds.map(id => dadosDoGrupo.lojas[id].vendasValor);
  const qtdLojas = lojasIds.map(id => dadosDoGrupo.lojas[id].quantidadeVendas);

  if (meuGraficoZoomPagamento) meuGraficoZoomPagamento.destroy();
  if (meuGraficoZoomQuantidade) meuGraficoZoomQuantidade.destroy();

  const ctxZoomValores = document.getElementById("graficoZoomPagamentoLoja");
  if (ctxZoomValores) {
    meuGraficoZoomPagamento = new Chart(ctxZoomValores, {
      type: 'bar',
      data: {
        labels: labelsLojas,
        datasets: [{ 
          label: 'Valor (R$)', 
          data: valoresLojas, 
          backgroundColor: CORES_PALETA.slice(0, labelsLojas.length), 
          borderWidth: 1 
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: { label: function(context) { return ` Valor: ${formatarMoedaBR(context.raw)}`; } }
          }
        },
        scales: {
          y: {
            beginAtZero: true,
            ticks: { callback: function(value) { return 'R$ ' + value.toLocaleString('pt-BR'); } }
          }
        }
      }
    });
  }

  const ctxZoomQtd = document.getElementById("graficoZoomQuantidadeLoja");
  if (ctxZoomQtd) {
    meuGraficoZoomQuantidade = new Chart(ctxZoomQtd, {
      type: 'bar',
      data: {
        labels: labelsLojas,
        datasets: [{ 
          label: 'Quantidade de Vendas', 
          data: qtdLojas, 
          backgroundColor: CORES_PALETA.slice(0, labelsLojas.length), 
          borderWidth: 1 
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: { label: function(context) { return ` Qtd Vendas: ${context.raw}`; } }
          }
        },
        scales: {
          y: { beginAtZero: true, ticks: { precision: 0 } }
        }
      }
    });
  }
}

// Função para abrir modal detalhado de uma loja específica clicada no gráfico de VENDEDORES (inferior)
function abrirModalZoomLojaUnica(idLoja) {
  const dadosLojaObj = dadosBrutosGlobaisParaGrafico.filter(item => {
    let textoLoja = String(item.LOJANOME ?? item.CODIGOLOJA ?? item.LOJA ?? "").trim();
    let matchLoja = textoLoja.match(/^0*(\d+)/);
    let idL = matchLoja ? matchLoja[1] : textoLoja;
    return idL === String(idLoja);
  });

  if (!dadosLojaObj.length) return;

  const tituloEl = document.getElementById("tituloModalZoom");
  if (tituloEl) {
    tituloEl.innerText = `Detalhes dos Vendedores — Loja ${idLoja}`;
  }

  const vendasVendedores = {};
  let totalLiquidoLoja = 0;
  let osUnicasLoja = new Set();

  dadosLojaObj.forEach(item => {
    const vendedor = item.VENDEDOR ? item.VENDEDOR.trim() : "NÃO INFORMADO";
    const liquido = parseNumeroBR(item.LIQUIDOPRODUTO);
    const os = String(item.OS || "").trim();

    if (!vendasVendedores[vendedor]) {
      vendasVendedores[vendedor] = { valor: 0, qtd: 0, osMap: {} };
    }
    vendasVendedores[vendedor].valor += liquido;
    if (os && !(typeof ehLinhaDevolucao === 'function' && ehLinhaDevolucao(item))) {
      vendasVendedores[vendedor].osMap[os] = true;
      osUnicasLoja.add(os);
    }
  });

  Object.keys(vendasVendedores).forEach(v => {
    vendasVendedores[v].qtd = Object.keys(vendasVendedores[v].osMap).length;
    totalLiquidoLoja += vendasVendedores[v].valor;
  });

  // Calculando o Ticket Médio Geral da Loja
  const totalQtdLoja = osUnicasLoja.size;
  const ticketMedioGeralLoja = totalQtdLoja > 0 ? (totalLiquidoLoja / totalQtdLoja) : 0;

  // Criando a lista de vendedores com seus respectivos tickets médios para ordená-los do maior para o menor
  let listaVendedoresArray = Object.keys(vendasVendedores).map(vendedor => {
    const dadosV = vendasVendedores[vendedor];
    const tmVendedor = dadosV.qtd > 0 ? (dadosV.valor / dadosV.qtd) : 0;
    return {
      nome: vendedor,
      valor: dadosV.valor,
      qtd: dadosV.qtd,
      ticketMedio: tmVendedor
    };
  });

  // Ordenando do maior Ticket Médio para o menor
  listaVendedoresArray.sort((a, b) => b.ticketMedio - a.ticketMedio);

  const destaqueEl = document.getElementById("destaqueCampeaoModal");
  if (destaqueEl) {
    destaqueEl.innerHTML = `
      🏪 <strong>Resumo da Loja ${idLoja}:</strong><br>
      • Faturamento Líquido Total: <strong style="color: #0056b3;">${formatarMoedaBR(totalLiquidoLoja)}</strong><br>
      • Total de Vendas (OS): <strong style="color: #0056b3;">${totalQtdLoja}</strong><br>
      • Ticket Médio da Loja: <strong style="color: #28a745;">${formatarMoedaBR(ticketMedioGeralLoja)}</strong>
    `;
  }

  const modal = document.getElementById("modalZoomPagamento");
  if (modal) modal.style.display = "flex";

  const labelsVendedores = listaVendedoresArray.map(v => v.nome);
  const valoresVendedores = listaVendedoresArray.map(v => v.valor);
  const qtdVendedores = listaVendedoresArray.map(v => v.qtd);

  if (meuGraficoZoomPagamento) meuGraficoZoomPagamento.destroy();
  if (meuGraficoZoomQuantidade) meuGraficoZoomQuantidade.destroy();

  const ctxZoomValores = document.getElementById("graficoZoomPagamentoLoja");
  if (ctxZoomValores) {
    meuGraficoZoomPagamento = new Chart(ctxZoomValores, {
      type: 'bar',
      data: {
        labels: labelsVendedores,
        datasets: [{ 
          label: 'Valor Líquido (R$)', 
          data: valoresVendedores, 
          backgroundColor: CORES_PALETA.slice(0, labelsVendedores.length), 
          borderWidth: 1 
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: { label: function(context) { return ` Líquido: ${formatarMoedaBR(context.raw)}`; } }
          }
        },
        scales: {
          y: {
            beginAtZero: true,
            ticks: { callback: function(value) { return 'R$ ' + value.toLocaleString('pt-BR'); } }
          }
        }
      }
    });
  }

  const ctxZoomQtd = document.getElementById("graficoZoomQuantidadeLoja");
  if (ctxZoomQtd) {
    meuGraficoZoomQuantidade = new Chart(ctxZoomQtd, {
      type: 'bar',
      data: {
        labels: labelsVendedores,
        datasets: [{ 
          label: 'Quantidade de Vendas', 
          data: qtdVendedores, 
          backgroundColor: CORES_PALETA.slice(0, labelsVendedores.length), 
          borderWidth: 1 
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: { label: function(context) { return ` Qtd Vendas: ${context.raw}`; } }
          }
        },
        scales: {
          y: { beginAtZero: true, ticks: { precision: 0 } }
        }
      }
    });
  }
}

function fecharModalZoom() {
  const modal = document.getElementById("modalZoomPagamento");
  if (modal) modal.style.display = "none";
}
// ---------------------------------------------

function formatarDataISOparaBR(dataISO) {
  if (!dataISO) return "";
  const partes = dataISO.split("-");
  return `${partes[2]}/${partes[1]}/${partes[0]}`;
}

function parseNumeroBR(valor) {
  if (valor === null || valor === undefined || valor === "") return 0;
  if (typeof valor === 'number') return valor;
  const n = parseFloat(String(valor).replace(/\./g, '').replace(',', '.'));
  return isNaN(n) ? 0 : n;
}

/** "10 - PARCELAS" -> 10 ; "A VISTA" -> 1 ; "1 - PARCELA" -> 1 */
function numeroParcelas(texto) {
  const m = String(texto || '').match(/\d+/);
  return m ? parseInt(m[0], 10) : 1;
}

/** Posição do meio de pagamento na lista: Dinheiro, Pix, Débito, Cartão, outros. */
function ordemMeioPagamento(meio) {
  const m = String(meio || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
  if (m.includes('DINHEIRO')) return 0;
  if (m.includes('PIX')) return 1;
  if (m.includes('DEBITO')) return 2;
  if (m.includes('CARTAO') || m.includes('CREDITO')) return 3;
  return 4;
}

/**
 * Cor do nome conforme as parcelas:
 *  Dinheiro, Pix, Débito e 1 a 2 parcelas = verde · 3 a 5 = amarelo
 *  6 a 8 = laranja · 9 ou mais = vermelho
 */
function corParcelas(texto, meio) {
  if (ordemMeioPagamento(meio) <= 2) return '#1e8e3e';
  const n = numeroParcelas(texto);
  if (n <= 2) return '#1e8e3e';   // verde
  if (n <= 5) return '#b8960b';   // amarelo (escurecido para leitura)
  if (n <= 8) return '#e8710a';   // laranja
  return '#d93025';               // vermelho
}

/** 12.3456 -> "12,3%" */
function formatarPctDesconto(p) {
  return (p || 0).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%';
}
/** Cor do % de desconto: até 10% verde, até 15% amarelo, acima vermelho. */
const LIMITES_PCT_DESCONTO = { ok: 10, atencao: 15 };
function classePctDesconto(p) {
  if (!(p > 0)) return 'pct-desc pct-desc-zero';
  return 'pct-desc ' + (p <= LIMITES_PCT_DESCONTO.ok ? 'pct-desc-ok' : p <= LIMITES_PCT_DESCONTO.atencao ? 'pct-desc-atencao' : 'pct-desc-alto');
}

function formatarMoedaBR(valor) {
  return valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

async function consultar() {
  document.getElementById("loadingOverlay").style.display = "flex";
  
  const containerResultado = document.getElementById("resultado");
  if (containerResultado) containerResultado.innerHTML = "";

  const dataInicial = formatarDataISOparaBR(document.getElementById("dataInicial").value);
  const dataFinal = formatarDataISOparaBR(document.getElementById("dataFinal").value);
  // A API só aceita números: "520,521". Limpa o campo antes de consultar.
  const campoLojas = document.getElementById("lojas");
  campoLojas.value = normalizarListaLojas(campoLojas.value);
  // Campo vazio = "Todas as lojas": envia a lista das lojas que o usuário pode ver
  // (a Savwin dá erro 500 com LOJAS vazio). O campo continua mostrando "Todas".
  let lojas = campoLojas.value;
  if (!lojas) {
    if (!lojasDisponiveis.length && typeof carregarLojasSupabase === 'function') {
      try { await carregarLojasSupabase(); } catch (e) { /* segue para o aviso abaixo */ }
    }
    if (!lojasDisponiveis.length) {
      document.getElementById("loadingOverlay").style.display = "none";
      if (containerResultado) containerResultado.innerHTML = "<p class='erro'>Nenhuma loja disponível para o seu usuário. Fale com o administrador.</p>";
      return;
    }
    lojas = lojasDisponiveis.map(l => somenteNumerosLoja(l.id)).filter(Boolean).join(",");
  }
  const tipodata = document.getElementById("tipodata").value || "VENDA";

  const bodyReq = {
    DATAINICIAL: dataInicial,
    DATAFINAL: dataFinal,
    LOJAS: lojas,
    TIPODATA: tipodata,
    TIPOVENDA: ""
  };

  // Guarda a consulta para a aba Comparativo (que busca os meses anteriores)
  ultimaConsultaBI = {
    inicioISO: document.getElementById("dataInicial").value,
    fimISO: document.getElementById("dataFinal").value,
    lojas, tipodata
  };
  if (typeof limparComparativo === 'function') limparComparativo();
  // Estoque encalhado: conecta no SavWin com o acesso do usuário e carrega em segundo plano
  if (typeof epAutoCarregar === 'function' && abaDoUsuario('produtos')) setTimeout(epAutoCarregar, 0);
  // Comissão: mesmo período e lojas, consulta o relatório de comissão do SavWin em segundo plano
  if (typeof cmAutoCarregar === 'function' && abaDoUsuario('comissao')) setTimeout(cmAutoCarregar, 0);
  // CMV (contas a pagar): mesmas lojas, vencimento de hoje a 6 meses
  if (typeof cmvAutoCarregar === 'function' && abaDoUsuario('cmv')) setTimeout(cmvAutoCarregar, 0);
  // Produtos parados: o estoque (pesado) começa a vir por baixo, para estar pronto ao abrir a aba
  if (typeof ppAutoCarregar === 'function' && abaDoUsuario('parados')) setTimeout(ppAutoCarregar, 1500);

  try {
    const [resGrid, resPagamentos] = await Promise.all([
      fetchAutenticado("/consulta", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...bodyReq, DEVOLUCOES: true })   // devoluções abatem o líquido, como no SavWin
      }),
      fetchAutenticado("/consultapagamentos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(bodyReq)
      })
    ]);

    if (!resGrid.ok) {
      const corpoErro = await resGrid.json().catch(() => ({}));
      throw new Error(corpoErro.error || ("Erro na requisição dos dados de produtos: " + resGrid.status));
    }
    
    const dadosBrutos = await resGrid.json();
    devolucoesStatus = resGrid.headers.get('X-Devolucoes') || '';
    let dadosPagamentos = [];

    if (resPagamentos.ok) {
      dadosPagamentos = await resPagamentos.json();
    }

    // Guarda a resposta para o filtro de tipos de venda recalcular sem nova consulta
    if (typeof registrarTiposDosDados === 'function') {
      ultimaRespostaAPI = { dadosBrutos, dadosPagamentos };
      registrarTiposDosDados(dadosBrutos);
    }
    processarDadosBI(dadosBrutos, dadosPagamentos);

  } catch (error) {
    if (containerResultado) {
      containerResultado.innerHTML = "<p class='erro'>" + error.message + "</p>";
    }
    document.getElementById("biTabsHeader").style.display = "none";
    document.getElementById("biCardsContainer").style.display = "none";
  } finally {
    document.getElementById("loadingOverlay").style.display = "none";
  }
}

function processarDadosBI(dados, dadosPagamentos) {
  if (!dados || dados.length === 0) {
    document.getElementById("biTabsHeader").style.display = "none";
    document.getElementById("biCardsContainer").style.display = "none";
    return;
  }

  const lojasDigitadas = document.getElementById("lojas").value.trim();
  let dadosFiltrados = dados;

  if (lojasDigitadas) {
    const idsFiltro = lojasDigitadas.split(",").map(id => id.trim());
    dadosFiltrados = dados.filter(item => {
      const textoLojaCompleto = String(item.LOJANOME ?? item.CODIGOLOJA ?? item.LOJA ?? "").trim();
      const matchCodigo = textoLojaCompleto.match(/^0*(\d+)/);
      const codigoExtraido = matchCodigo ? matchCodigo[1] : textoLojaCompleto;
      const codigoSemZeroEsquerda = matchCodigo ? String(parseInt(matchCodigo[1], 10)) : codigoExtraido;

      return idsFiltro.includes(codigoExtraido) || 
             idsFiltro.includes(codigoSemZeroEsquerda) || 
             idsFiltro.some(id => textoLojaCompleto.toLowerCase().includes(id.toLowerCase()));
    });
  }

  // Tipos de venda desmarcados no filtro não entram no BI (tipos-venda.js)
  if (typeof tipoVendaPermitido === 'function') {
    dadosFiltrados = dadosFiltrados.filter(tipoVendaPermitido);
  }

  dadosBrutosGlobaisParaGrafico = dadosFiltrados;

  let totalBrutoGeral = 0;
  let totalDescontoGeral = 0;
  let totalLiquidoGeral = 0;

  const totaisPorLoja = {};
  const osPorLojaEId = {}; 

  dadosFiltrados.forEach((item) => {
    const bruto = parseNumeroBR(item.VALORBRUTOPRODUTO);
    const desconto = parseNumeroBR(item.DESCPRODUTO);
    const liquido = parseNumeroBR(item.LIQUIDOPRODUTO);

    totalBrutoGeral += bruto;
    totalDescontoGeral += desconto;
    totalLiquidoGeral += liquido;

    const textoLoja = String(item.LOJANOME ?? item.CODIGOLOJA ?? item.LOJA ?? "").trim();
    const matchLoja = textoLoja.match(/^0*(\d+)/);
    const idLoja = matchLoja ? matchLoja[1] : textoLoja;

    if (!totaisPorLoja[idLoja]) {
      totaisPorLoja[idLoja] = { bruto: 0, desconto: 0, liquido: 0 };
    }
    totaisPorLoja[idLoja].bruto += bruto;
    totaisPorLoja[idLoja].desconto += desconto;
    totaisPorLoja[idLoja].liquido += liquido;

    const numeroOS = String(item.OS || "").trim();
    if (numeroOS) {
      if (!osPorLojaEId[idLoja]) {
        osPorLojaEId[idLoja] = {};
      }
      if (!osPorLojaEId[idLoja][numeroOS]) {
        osPorLojaEId[idLoja][numeroOS] = 0; 
      }
      osPorLojaEId[idLoja][numeroOS] += bruto;
    }
  });

  const osUnicasValidasPorLoja = {};
  Object.keys(osPorLojaEId).forEach(idLoja => {
    osUnicasValidasPorLoja[idLoja] = new Set();
    const listaOSsDaLoja = osPorLojaEId[idLoja];
    
    Object.keys(listaOSsDaLoja).forEach(numeroOS => {
      const valorTotalDaOS = listaOSsDaLoja[numeroOS];
      if (valorTotalDaOS > 0) {
        osUnicasValidasPorLoja[idLoja].add(numeroOS);
      }
    });
  });

  let htmlBrutoPorLoja = "";
  let htmlDescontoPorLoja = "";
  let htmlLiquidoPorLoja = "";
  let htmlQtdeVendasPorLoja = "";
  let htmlTicketMedioPorLoja = "";
  let totalGeralVendasOS = 0;

  Object.keys(totaisPorLoja).forEach(id => {
    const t = totaisPorLoja[id];
    const qtdVendasLoja = osUnicasValidasPorLoja[id] ? osUnicasValidasPorLoja[id].size : 0;
    totalGeralVendasOS += qtdVendasLoja;

    const ticketMedioLoja = qtdVendasLoja > 0 ? (t.liquido / qtdVendasLoja) : 0;

    htmlBrutoPorLoja += `<div style="display: flex; justify-content: space-between; margin-bottom: 3px; font-size: 12px;"><span><strong>${id}</strong></span> <span>${formatarMoedaBR(t.bruto)}</span></div>`;
    htmlDescontoPorLoja += `<div style="display: flex; justify-content: space-between; margin-bottom: 3px; font-size: 12px;"><span><strong>${id}</strong></span> <span>${formatarMoedaBR(t.desconto)}</span></div>`;
    htmlLiquidoPorLoja += `<div style="display: flex; justify-content: space-between; margin-bottom: 3px; font-size: 12px;"><span><strong>${id}</strong></span> <span>${formatarMoedaBR(t.liquido)}</span></div>`;
    htmlQtdeVendasPorLoja += `<div style="display: flex; justify-content: space-between; margin-bottom: 3px; font-size: 12px;"><span><strong>${id}</strong></span> <span>${qtdVendasLoja}</span></div>`;
    htmlTicketMedioPorLoja += `<div style="display: flex; justify-content: space-between; margin-bottom: 3px; font-size: 12px;"><span><strong>${id}</strong></span> <span>${formatarMoedaBR(ticketMedioLoja)}</span></div>`;
  });

  const ticketMedioGeral = totalGeralVendasOS > 0 ? (totalLiquidoGeral / totalGeralVendasOS) : 0;

  // --- PROCESSAMENTO DA API DE PAGAMENTOS ---
  let pagamentosFiltrados = [];
  dadosPagamentosPorLojaGlobal = {};

  if (Array.isArray(dadosPagamentos) && dadosPagamentos.length > 0) {
    pagamentosFiltrados = dadosPagamentos;
    if (lojasDigitadas) {
      const idsFiltro = lojasDigitadas.split(",").map(id => id.trim());
      pagamentosFiltrados = dadosPagamentos.filter(pgto => {
        const textoLojaPgto = String(pgto.LOJA || pgto.CODIGOLOJA || "").trim();
        const matchPgto = textoLojaPgto.match(/^0*(\d+)/);
        const codPgto = matchPgto ? matchPgto[1] : textoLojaPgto;
        const codPgtoSemZero = matchPgto ? String(parseInt(matchPgto[1], 10)) : codPgto;

        return idsFiltro.includes(codPgto) || 
               idsFiltro.includes(codPgtoSemZero) || 
               idsFiltro.some(id => textoLojaPgto.toLowerCase().includes(id.toLowerCase()));
      });
    }
  }

  let htmlPagamentos = "";
  if (pagamentosFiltrados.length > 0) {
    const agrupadoPagamentos = {};

    pagamentosFiltrados.forEach(pgto => {
      const meio = (pgto.MEIO_PAGAMENTO || pgto.MEIOPAGAMENTO || "NÃO ESPECIFICADO").trim();
      const parcelas = (pgto.N_PARCELAS || "1").trim();

      const textoLojaPgto = String(pgto.LOJA || pgto.CODIGOLOJA || "Geral").trim();
      const matchLojaPgto = textoLojaPgto.match(/^0*(\d+)/);
      const idLoja = matchLojaPgto ? matchLojaPgto[1] : textoLojaPgto;

      const qtdUso = parseNumeroBR(pgto.QTDE_USO || 1);
      const valorTotalPgto = parseNumeroBR(pgto.VENDAS_VALOR || 0);

      const chaveReal = `${meio}|${parcelas}`;

      if (!agrupadoPagamentos[chaveReal]) {
        agrupadoPagamentos[chaveReal] = {
          meioPagamento: meio,
          nParcelas: parcelas,
          lojas: {}
        };
      }

      if (!agrupadoPagamentos[chaveReal].lojas[idLoja]) {
        agrupadoPagamentos[chaveReal].lojas[idLoja] = { quantidadeVendas: 0, vendasValor: 0 };
      }

      agrupadoPagamentos[chaveReal].lojas[idLoja].quantidadeVendas += qtdUso;
      agrupadoPagamentos[chaveReal].lojas[idLoja].vendasValor += valorTotalPgto;
    });

    dadosPagamentosPorLojaGlobal = agrupadoPagamentos;

    // Ordem: Dinheiro, Pix, Débito, depois Cartão 1x, 2x ... 10x, e outros no fim
    const chavesOrdenadas = Object.keys(agrupadoPagamentos).sort((a, b) => {
      const ia = agrupadoPagamentos[a], ib = agrupadoPagamentos[b];
      return ordemMeioPagamento(ia.meioPagamento) - ordemMeioPagamento(ib.meioPagamento)
        || numeroParcelas(ia.nParcelas) - numeroParcelas(ib.nParcelas)
        || ia.meioPagamento.localeCompare(ib.meioPagamento);
    });

    // total geral (para a % de cada forma de pagamento)
    let totalTodasFormas = 0;
    chavesOrdenadas.forEach(k => Object.values(agrupadoPagamentos[k].lojas).forEach(d => { totalTodasFormas += d.vendasValor; }));
    const pctPg = (v, t) => (t > 0 ? (v / t) * 100 : 0).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%';

    htmlPagamentos = chavesOrdenadas.map(chaveReal => {
      const item = agrupadoPagamentos[chaveReal];
      let totalGeralValorGrupo = 0;
      let totalGeralQtdGrupo = 0;

      Object.keys(item.lojas).forEach(idLoja => {
        const dadosLoja = item.lojas[idLoja];
        totalGeralValorGrupo += dadosLoja.vendasValor;
        totalGeralQtdGrupo += dadosLoja.quantidadeVendas;
      });

      let linhasLojasHTML = Object.keys(item.lojas).map(idLoja => {
        const dadosLoja = item.lojas[idLoja];
        return `
          <div style="display: flex; justify-content: space-between; align-items: center; padding: 4px 10px; border-bottom: 1px dashed #eee; font-size: 12px; background: #fff;">
            <span style="font-weight: bold; color: #555;">Loja ${idLoja}</span>
            <span style="color: #333;"><span class="pg-pct" title="% desta forma de pagamento que veio desta loja">${pctPg(dadosLoja.vendasValor, totalGeralValorGrupo)}</span><span class="pg-rs">${formatarMoedaBR(dadosLoja.vendasValor)}</span></span>
            <span style="color: #666; font-size: 11px;">Qtd: <strong>${dadosLoja.quantidadeVendas}</strong></span>
          </div>
        `;
      }).join("");

      const idUnico = 'acordeon_' + chaveReal.replace(/[^a-zA-Z0-9]/g, '_');

      return `
        <div style="margin-bottom: 8px; background: #fafafa; border-radius: 6px; border: 1px solid #e0e0e0; overflow: hidden;">
          
          <div onclick="toggleAcordeon('${idUnico}')" style="padding: 8px 10px; display: flex; justify-content: space-between; align-items: center; cursor: pointer; background: #fdfdfd; user-select: none;">
            <div style="display: flex; align-items: center; gap: 8px;">
              <span id="seta_${idUnico}" style="font-size: 12px; font-weight: bold; transition: transform 0.2s; display: inline-block;">▶</span>
              <span style="font-size: 12px; font-weight: bold; color: ${corParcelas(item.nParcelas, item.meioPagamento)};">${item.meioPagamento} <span style="font-weight: normal; font-size: 11px;">(${item.nParcelas})</span></span>
            </div>
            
            <div style="display: flex; gap: 12px; align-items: center; font-size: 12px;">
              <span style="color: #555; font-size: 11px;">Qtd: <strong>${totalGeralQtdGrupo}</strong></span>
              <span style="color: #0078d7; font-weight: bold;"><span class="pg-pct" title="${formatarMoedaBR(totalGeralValorGrupo)}">${pctPg(totalGeralValorGrupo, totalTodasFormas)}</span><span class="pg-rs">${formatarMoedaBR(totalGeralValorGrupo)}</span></span>
              <button type="button" onclick="event.stopPropagation(); abrirModalZoom('${chaveReal}')" style="background: #0078d7; color: #fff; border: none; padding: 3px 6px; border-radius: 4px; font-size: 10px; cursor: pointer;" title="Ver Detalhes por Loja">🔍</button>
            </div>
          </div>

          <div id="${idUnico}" style="display: none; border-top: 1px solid #eee; background: #fff;">
            <div>
              ${linhasLojasHTML}
            </div>
          </div>

        </div>
      `;
    }).join("");
  } else {
    htmlPagamentos = "Nenhum registro de pagamento para a(s) loja(s) selecionada(s).";
  }
  
  document.getElementById("cardValorBruto").innerHTML = `${htmlBrutoPorLoja}<hr style="border:0; border-top:1px solid #ddd; margin: 8px 0;"><div style="font-size: 15px; font-weight: bold;">${formatarMoedaBR(totalBrutoGeral)}</div>`;
  document.getElementById("cardDesconto").innerHTML = `${htmlDescontoPorLoja}<hr style="border:0; border-top:1px solid #ddd; margin: 8px 0;"><div style="font-size: 15px; font-weight: bold; color: #d9534f;;">${formatarMoedaBR(totalDescontoGeral)}</div>`;
  const linhasDev = dadosFiltrados.filter(i => typeof ehLinhaDevolucao === 'function' && ehLinhaDevolucao(i));
  const valorDev = linhasDev.reduce((t, i) => t + parseNumeroBR(i.LIQUIDOPRODUTO), 0);
  const osDev = new Set(linhasDev.map(i => String(i.LOJA || '') + '|' + String(i.OS || ''))).size;
  const htmlDev = devolucoesStatus === 'erro'
    ? `<div class="card-devolucao erro" title="A consulta de devoluções falhou: o líquido está sem abater devoluções.">⚠️ devoluções não carregadas</div>`
    : (linhasDev.length ? `<div class="card-devolucao" title="Devoluções do período (tipo DEVOLUCAO), já abatidas do líquido. Trocas não entram aqui: o crédito delas já é desconto na OS da troca.">↩️ inclui devoluções: ${formatarMoedaBR(valorDev)} (${osDev} OS)</div>` : '');
  document.getElementById("cardValorLiquido").innerHTML = `${htmlLiquidoPorLoja}<hr style="border:0; border-top:1px solid #ddd; margin: 8px 0;"><div style="font-size: 15px; font-weight: bold;">${formatarMoedaBR(totalLiquidoGeral)}</div>${htmlDev}`;
  
  const cardQtdeVendasEl = document.getElementById("cardQtdeVendas");
  if (cardQtdeVendasEl) {
    cardQtdeVendasEl.innerHTML = `${htmlQtdeVendasPorLoja}<hr style="border:0; border-top:1px solid #ddd; margin: 8px 0;"><div style="font-size: 15px; font-weight: bold;">Total vendas: ${totalGeralVendasOS}</div>`;
  }

  const cardTicketMedioEl = document.getElementById("cardTicketMedio");
  if (cardTicketMedioEl) {
    cardTicketMedioEl.innerHTML = `${htmlTicketMedioPorLoja}<hr style="border:0; border-top:1px solid #ddd; margin: 8px 0;"><div style="font-size: 15px; font-weight: bold;">Ticket Médio: ${formatarMoedaBR(ticketMedioGeral)}</div>`;
  }

  document.getElementById("cardResumoPagamento").innerHTML = htmlPagamentos;
  
  document.getElementById("biTabsHeader").style.display = "flex";
  document.getElementById("biCardsContainer").style.display = "flex";
  mudarAba(primeiraAbaLiberada());
  if (typeof tourAposConsulta === 'function') tourAposConsulta();
  
  // --- PROCESSAMENTO DO RESUMO POR LOJAS E VENDEDORES ---
  let agrupadoPorLoja = {};

  dadosFiltrados.forEach(item => {
    let textoLoja = String(item.LOJANOME ?? item.CODIGOLOJA ?? item.LOJA ?? "Geral").trim();
    let matchLoja = textoLoja.match(/^0*(\d+)/);
    let idLoja = matchLoja ? matchLoja[1] : textoLoja;
    let nomeLojaCompleta = item.LOJANOME || `Loja ${idLoja}`;

    let nomeVendedor = item.VENDEDOR ? item.VENDEDOR.trim() : "NÃO INFORMADO";
    let numeroOS = String(item.OS || "").trim();

    if (!agrupadoPorLoja[idLoja]) {
      agrupadoPorLoja[idLoja] = {
        id: idLoja,
        nome: nomeLojaCompleta,
        totalValorLiquido: 0,
        totalQtd: 0,
        vendedores: {},
        osUnicasLoja: new Set()
      };
    }

    if (!agrupadoPorLoja[idLoja].vendedores[nomeVendedor]) {
      agrupadoPorLoja[idLoja].vendedores[nomeVendedor] = {
        nome: nomeVendedor,
        bruto: 0,
        desconto: 0,
        liquido: 0,
        osPorVendedor: {}
      };
    }

    let bruto = parseNumeroBR(item.VALORBRUTOPRODUTO);
    let desconto = parseNumeroBR(item.DESCPRODUTO);
    let liquido = parseNumeroBR(item.LIQUIDOPRODUTO);

    agrupadoPorLoja[idLoja].vendedores[nomeVendedor].bruto += bruto;
    agrupadoPorLoja[idLoja].vendedores[nomeVendedor].desconto += desconto;
    agrupadoPorLoja[idLoja].vendedores[nomeVendedor].liquido += liquido;

    if (numeroOS) {
      if (!agrupadoPorLoja[idLoja].vendedores[nomeVendedor].osPorVendedor[numeroOS]) {
        agrupadoPorLoja[idLoja].vendedores[nomeVendedor].osPorVendedor[numeroOS] = 0;
      }
      agrupadoPorLoja[idLoja].vendedores[nomeVendedor].osPorVendedor[numeroOS] += bruto;

      if (!(typeof ehLinhaDevolucao === 'function' && ehLinhaDevolucao(item))) agrupadoPorLoja[idLoja].osUnicasLoja.add(numeroOS);
    }

    agrupadoPorLoja[idLoja].totalValorLiquido += liquido;
  });

  let lojasOrdenadasResumo = Object.values(agrupadoPorLoja).sort((a, b) => b.totalValorLiquido - a.totalValorLiquido);

  let htmlLojasResumo = lojasOrdenadasResumo.map(loja => {
    let idUnicoLoja = 'acordeon_loja_' + loja.id;
    
    let vendedoresProcessados = Object.values(loja.vendedores).map(v => {
      let qtdVendasVendedor = 0;
      Object.keys(v.osPorVendedor).forEach(osNum => {
        if (v.osPorVendedor[osNum] > 0) qtdVendasVendedor++;
      });
      let ticketMedioVendedor = qtdVendasVendedor > 0 ? (v.liquido / qtdVendasVendedor) : 0;
      
      return {
        ...v,
        qtdVendas: qtdVendasVendedor,
        ticketMedio: ticketMedioVendedor,
        pctDesconto: v.bruto > 0 ? (v.desconto / v.bruto) * 100 : 0
      };
    });

    // Ordenando os vendedores pelo Ticket Médio do maior para o menor
    vendedoresProcessados.sort((a, b) => b.ticketMedio - a.ticketMedio);

    let totalQtdVendasLoja = loja.osUnicasLoja.size;
    const brutoLoja = vendedoresProcessados.reduce((s, v) => s + (v.bruto || 0), 0);
    const descLoja = vendedoresProcessados.reduce((s, v) => s + (v.desconto || 0), 0);
    const pctDescLoja = brutoLoja > 0 ? (descLoja / brutoLoja) * 100 : 0;

    let linhasVendedoresHTML = vendedoresProcessados.map(v => {
      return `
        <div style="padding: 6px 10px; border-bottom: 1px dashed #eee; font-size: 11px; background: #fff; display: grid; grid-template-columns: 2fr 0.6fr 1fr 0.9fr 0.6fr 1fr; gap: 6px; align-items: center; text-align: right;">
          <span style="font-weight: bold; color: #555; text-align: left;">👤 ${v.nome}</span>
          <span style="color: #444; text-align: center;" title="Quantidade de Vendas"><strong>${v.qtdVendas}</strong></span>
          <span style="color: #666; white-space: nowrap;" title="Líquido">${formatarMoedaBR(v.liquido)}</span>
          <span style="color: #d9534f; white-space: nowrap;" title="Desconto">${formatarMoedaBR(v.desconto)}</span>
          <span class="${classePctDesconto(v.pctDesconto)}" title="Desconto sobre o valor bruto (${formatarMoedaBR(v.desconto)} de ${formatarMoedaBR(v.bruto || 0)})">${formatarPctDesconto(v.pctDesconto)}</span>
          <span style="color: #0078d7; font-weight: bold; white-space: nowrap;" title="Ticket Médio">${formatarMoedaBR(v.ticketMedio)}</span>
        </div>
      `;
    }).join("");

    return `
      <div style="margin-bottom: 8px; background: #fafafa; border-radius: 6px; border: 1px solid #e0e0e0; overflow: hidden;">
        
        <div onclick="toggleAcordeon('${idUnicoLoja}')" style="padding: 8px 10px; display: flex; justify-content: space-between; align-items: center; cursor: pointer; background: #fdfdfd; user-select: none;">
          <div style="display: flex; align-items: center; gap: 8px;">
            <span id="seta_${idUnicoLoja}" style="font-size: 12px; font-weight: bold; transition: transform 0.2s; display: inline-block;">▶</span>
            <span style="font-size: 12px; font-weight: bold; color: #333;">🏪 ${loja.nome}</span>
          </div>
          
          <div style="display: flex; gap: 12px; align-items: center; font-size: 12px;">
            <span style="color: #555; font-size: 11px;">Qtd: <strong>${totalQtdVendasLoja}</strong></span>
            <span class="${classePctDesconto(pctDescLoja)}" style="font-size: 11px;" title="Desconto da loja sobre o bruto">Desc: ${formatarPctDesconto(pctDescLoja)}</span>
            <span style="color: #0078d7; font-weight: bold;">${formatarMoedaBR(loja.totalValorLiquido)}</span>
          </div>
        </div>

        <div id="${idUnicoLoja}" style="display: none; border-top: 1px solid #eee; background: #fff;">
          <div style="padding: 4px 6px; background: #f1f3f5; font-size: 10px; font-weight: bold; color: #555; display: grid; grid-template-columns: 2fr 0.6fr 1fr 0.9fr 0.6fr 1fr; gap: 6px; text-align: right;">
            <span style="text-align: left;">Vendedor</span>
            <span style="text-align: center;">Qtd Vendas</span>
            <span>Líquido</span>
            <span>Desconto</span>
            <span title="Desconto ÷ valor bruto">% Desc</span>
            <span>Ticket Médio</span>
          </div>
          ${linhasVendedoresHTML}
        </div>

      </div>
    `;
  }).join("");

  const cardResumoVendedoresEl = document.getElementById("cardResumoVendedores");
  if (cardResumoVendedoresEl) {
    cardResumoVendedoresEl.innerHTML = htmlLojasResumo || '<div style="padding: 10px; text-align: center; color: #666; font-size: 12px;">Nenhum registro encontrado.</div>';
  }

  // --- POPULAR TABELA DA ABA 3 (DETALHES / AUDITORIA) ---
  // Tabela de Detalhes com filtro tipo Excel (detalhes-filtro.js)
  if (typeof renderizarDetalhes === 'function') renderizarDetalhes(dadosFiltrados);

  renderizarDashboard(totaisPorLoja, totalLiquidoGeral, pagamentosFiltrados);
  if (typeof renderizarIndicacoes === 'function') {
    try { renderizarIndicacoes(dadosFiltrados); } catch (err) { console.error("Erro no gráfico de Indicações:", err); }
  }
  if (typeof renderizarProdutos === 'function') {
    try { renderizarProdutos(); } catch (err) { console.error("Erro na aba Produtos:", err); }
  }
  if (typeof renderizarMetas === 'function') {
    renderizarMetas(totaisPorLoja).catch(err => console.error("Erro na aba Metas:", err));
  }
}

// --- FUNÇÃO PARA RENDERIZAR O DASHBOARD ---
function renderizarDashboard(totaisPorLoja, totalLiquidoGeral, pagamentosFiltrados) {
  
  const listaLojasOrdenadas = Object.keys(totaisPorLoja).map(idLoja => {
    const t = totaisPorLoja[idLoja];
    const taxaDesconto = t.bruto > 0 ? (t.desconto / t.bruto) * 100 : 0;
    const participacao = totalLiquidoGeral > 0 ? (t.liquido / totalLiquidoGeral) * 100 : 0;
    return {
      idLoja,
      bruto: t.bruto,
      desconto: t.desconto,
      liquido: t.liquido,
      taxaDesconto,
      participacao
    };
  });

  listaLojasOrdenadas.sort((a, b) => b.liquido - a.liquido);

  const canvasGrafico = document.getElementById('graficoParticipacaoLojas');
  if (canvasGrafico) {
    const cardPai = canvasGrafico.closest('.card, div');
    if (cardPai) {
      const headerEl = cardPai.querySelector('h3, h4, .titulo-secao') || cardPai.previousElementSibling;
      if (headerEl) {
        headerEl.innerHTML = `Participação do Valor Líquido por Loja (%) — <span style="color: #0078d7; font-weight: bold;">${formatarMoedaBR(totalLiquidoGeral)}</span>`;
      }
    }
  }

  const ctx = document.getElementById('graficoParticipacaoLojas');
  if (ctx) {
    const labels = listaLojasOrdenadas.map(item => `Loja ${item.idLoja}`);
    const dadosPorcentagem = listaLojasOrdenadas.map(item => item.participacao.toFixed(2));

    if (meuGraficoLojas) meuGraficoLojas.destroy();

    meuGraficoLojas = new Chart(ctx, {
      type: 'doughnut',
      data: {
        labels: labels,
        datasets: [{
          label: '% do Valor Líquido',
          data: dadosPorcentagem,
          backgroundColor: CORES_PALETA.slice(0, labels.length),
          borderWidth: 1
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: 'right' },
          tooltip: {
            callbacks: {
              label: function(context) {
                const item = listaLojasOrdenadas[context.dataIndex];
                return ` ${context.label}: ${formatarMoedaBR(item.liquido)} (${context.raw}% do total)`;
              }
            }
          }
        }
      }
    });
  }

  renderizarGraficoVendaLojasGeral(totalLiquidoGeral);

  const containerPagamentosGrafico = document.getElementById('graficoParticipacaoPagamentos');
  if (containerPagamentosGrafico && Array.isArray(pagamentosFiltrados) && pagamentosFiltrados.length > 0) {
    
    const totaisPorPagamentoParcelas = {};
    let valorTotalGeralPgto = 0;

    pagamentosFiltrados.forEach(pgto => {
      const meio = (pgto.MEIO_PAGAMENTO || pgto.MEIOPAGAMENTO || "NÃO ESPECIFICADO").trim();
      const parcelas = (pgto.N_PARCELAS || "A VISTA").trim();
      const rotuloCompleto = `${meio} (${parcelas})`;
      const valor = parseNumeroBR(pgto.VENDAS_VALOR || 0);

      totaisPorPagamentoParcelas[rotuloCompleto] = (totaisPorPagamentoParcelas[rotuloCompleto] || 0) + valor;
      valorTotalGeralPgto += valor;
    });

    const listaPagamentosOrdenada = Object.keys(totaisPorPagamentoParcelas).map(rotulo => {
      const valor = totaisPorPagamentoParcelas[rotulo];
      const participacao = valorTotalGeralPgto > 0 ? (valor / valorTotalGeralPgto) * 100 : 0;
      return { rotulo, valor, participacao };
    });

    listaPagamentosOrdenada.sort((a, b) => b.valor - a.valor);

    const headerPgtoEl = document.getElementById('tituloGraficoPagamentos');
    if (headerPgtoEl) {
      headerPgtoEl.innerHTML = `Participação por Meio de Pagamento (%) — <span style="color: #0078d7; font-weight: bold;">${formatarMoedaBR(valorTotalGeralPgto)}</span>`;
    }

    const labelsPgto = listaPagamentosOrdenada.map(item => item.rotulo);
    const dadosPgtoPorcentagem = listaPagamentosOrdenada.map(item => item.participacao.toFixed(2));

    // Para o "Comparar lojas": mesmos dados e mesma cor de cada forma de pagamento
    if (typeof pagamentosParaComparar !== 'undefined') {
      pagamentosParaComparar = pagamentosFiltrados;
      coresPagamentoGlobal = {};
      labelsPgto.forEach((r, i) => { coresPagamentoGlobal[r] = CORES_PALETA[i % CORES_PALETA.length]; });
    }

    if (meuGraficoPagamentos) meuGraficoPagamentos.destroy();

    meuGraficoPagamentos = new Chart(containerPagamentosGrafico, {
      type: 'doughnut',
      data: {
        labels: labelsPgto,
        datasets: [{
          label: '% por Pagamento',
          data: dadosPgtoPorcentagem,
          backgroundColor: CORES_PALETA.slice(0, labelsPgto.length),
          borderWidth: 1
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: 'right' },
          tooltip: {
            callbacks: {
              label: function(context) {
                const item = listaPagamentosOrdenada[context.dataIndex];
                return ` ${item.rotulo}: ${formatarMoedaBR(item.valor)} (${context.raw}% do total)`;
              }
            }
          }
        },
        onClick: (event, elements) => {
          if (elements && elements.length > 0) {
            const index = elements[0].index;
            const rotuloCompleto = labelsPgto[index];
            const partes = rotuloCompleto.match(/^(.*?)\s*\((.*?)\)$/);
            if (partes) {
              const chaveReal = `${partes[1].trim()}|${partes[2].trim()}`;
              abrirModalZoom(chaveReal);
            }
          }
        }
      }
    });
  }

  const containerRankingDescontos = document.getElementById('rankingDescontosContainer');
  if (containerRankingDescontos) {
    const listaRankingDesconto = [...listaLojasOrdenadas].sort((a, b) => a.taxaDesconto - b.taxaDesconto);

    let htmlRankingDesc = "";
    listaRankingDesconto.forEach((item, index) => {
      let iconePosicao = "";
      let corBadge = "#666";
      
      if (index === 0) { iconePosicao = "🏆 "; corBadge = "#d4af37"; } 
      else if (index === 1) { iconePosicao = "🥈 "; corBadge = "#aaa"; }
      else if (index === 2) { iconePosicao = "🥉 "; corBadge = "#cd7f32"; }

      let posicaoNumero = `#${index + 1}`;

      htmlRankingDesc += `
        <div style="display: flex; justify-content: space-between; align-items: center; padding: 8px 10px; margin-bottom: 6px; background: #fff; border: 1px solid #e0e0e0; border-radius: 6px;">
          <div style="display: flex; align-items: center; gap: 10px;">
            <span style="font-weight: bold; color: ${index < 3 ? corBadge : '#333'}; font-size: 13px; min-width: 35px;">${posicaoNumero}</span>
            <div>
              <strong style="color: ${corBadge};">${iconePosicao}Loja ${item.idLoja}</strong>
              <div style="font-size: 11px; color: #666;">Desc: ${formatarMoedaBR(item.desconto)} / Bruto: ${formatarMoedaBR(item.bruto)}</div>
            </div>
          </div>
          <div style="text-align: right;">
            <span style="font-size: 14px; font-weight: bold; color: #28a745;">${item.taxaDesconto.toFixed(2)}%</span>
            <div style="font-size: 10px; color: #888;">Taxa Média</div>
          </div>
        </div>
      `;
    });

    containerRankingDescontos.innerHTML = htmlRankingDesc || "Nenhum dado para o ranking.";
  }
}

function renderizarGraficoVendaLojasGeral(totalLiquidoGeral = 0) {
  const ctx = document.getElementById('graficoVendaLojaVendedor');
  const tituloEl = document.getElementById('tituloGraficoLojaVendedor');
  const btnVoltar = document.getElementById('btnVoltarGraficoLoja');
  
  if (!ctx) return;

  if (tituloEl) {
    tituloEl.innerHTML = `Vendas Loja por Vendedor (Valor Líquido) — <span style="color: #0078d7; font-weight: bold;">${formatarMoedaBR(totalLiquidoGeral)}</span>`;
  }
  
  if (btnVoltar) btnVoltar.style.display = "none";

  const totaisLojas = {};
  dadosBrutosGlobaisParaGrafico.forEach(item => {
    let textoLoja = String(item.LOJANOME ?? item.CODIGOLOJA ?? item.LOJA ?? "Geral").trim();
    let matchLoja = textoLoja.match(/^0*(\d+)/);
    let idLoja = matchLoja ? matchLoja[1] : textoLoja;
    let liquido = parseNumeroBR(item.LIQUIDOPRODUTO);

    totaisLojas[idLoja] = (totaisLojas[idLoja] || 0) + liquido;
  });

  const lojasOrdenadas = Object.keys(totaisLojas).map(id => ({ id, valor: totaisLojas[id] }));
  lojasOrdenadas.sort((a, b) => b.valor - a.valor);

  const labels = lojasOrdenadas.map(l => `Loja ${l.id}`);
  const valores = lojasOrdenadas.map(l => l.valor);
  const idsOriginais = lojasOrdenadas.map(l => l.id);

  if (meuGraficoLojaVendedor) meuGraficoLojaVendedor.destroy();

  meuGraficoLojaVendedor = new Chart(ctx, {
    type: 'doughnut',
    data: {
      labels: labels,
      datasets: [{
        label: 'Valor Líquido (R$)',
        data: valores,
        backgroundColor: CORES_PALETA.slice(0, labels.length),
        borderWidth: 1
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { position: 'right' },
        tooltip: {
          callbacks: {
            label: function(context) { return ` Líquido: ${formatarMoedaBR(context.raw)}`; }
          }
        }
      },
      onClick: (event, elements) => {
        if (elements && elements.length > 0) {
          const index = elements[0].index;
          const idLojaSelecionada = idsOriginais[index];
          abrirModalZoomLojaUnica(idLojaSelecionada);
        }
      }
    }
  });
}


/* Resumo de Pagamento & Parcelas: mostrar % (padrão) ou valor em R$. Só troca a classe do cartão. */
function escolherMetricaPagamentos(m) {
  const card = document.getElementById('cardResumoPagamento');
  if (!card) return;
  card.classList.toggle('pg-modo-pct', m === 'pct');
  card.classList.toggle('pg-modo-rs', m === 'rs');
  document.querySelectorAll('#pgMetrica button').forEach(b => b.classList.toggle('ativo', b.dataset.m === m));
  try { localStorage.setItem('bi_metrica_pagamentos', m); } catch { /* sem armazenamento */ }
}
document.addEventListener('DOMContentLoaded', () => {
  let m = 'pct';
  try { m = localStorage.getItem('bi_metrica_pagamentos') || 'pct'; } catch { /* sem armazenamento */ }
  escolherMetricaPagamentos(m === 'rs' ? 'rs' : 'pct');
});
