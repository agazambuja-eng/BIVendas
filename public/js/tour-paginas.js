/**
 * Tour guiado das páginas fora do BI (início, configurações, compras).
 * - Botão "❓ Como usar" na barra do usuário (montarBarraUsuario chama tourPaginaDisponivel).
 * - Abre sozinho na 1ª visita de cada usuário a cada página (localStorage por versão).
 * - Passo com alvo que não está na tela (sem permissão, sem dados) é pulado pelo Tour.
 * Depende de tour.js (Tour.iniciar) e auth.js (perfilAtual, temPermissao).
 */
(function () {
  const VERSAO = 1;
  const pagina = (location.pathname.split('/').pop() || 'index.html').replace('.html', '') || 'index';
  const sel = s => () => document.querySelector(s);
  const label = id => () => { const e = document.getElementById(id); return e && (e.closest('label') || e); };
  const cel = () => window.matchMedia('(max-width: 640px)').matches;
  const dica = () => cel() ? 'Deslize o painel para os lados ou use os botões.' : 'Use os botões ou as setas ← → do teclado. Esc fecha.';
  const comoUsar = { alvo: '#barraUsuario', titulo: '❓ Como usar', texto: 'Este tour fica sempre aqui no botão <b>❓ Como usar</b>, no topo da página.' };
  const submenuConfig = { alvo: '#submenuConfig', titulo: '⚙️ Configurações', texto: 'Troque de cadastro por aqui: usuários, vendedores, configuração do BI, conexão SavWin, metas e log (só aparece o que você pode acessar).' };
  const submenuCompras = { alvo: '#submenuCompras', titulo: '🛒 Compras', texto: 'Catálogo, solicitação e aprovação: troque de etapa por aqui.' };

  const TOURS = {
    inicio: () => [
      { titulo: '👋 Bem-vindo ao BI Vendas', texto: `Esta é a página inicial: daqui você vai para cada parte do sistema. ${dica()}` },
      { alvo: '#opcaoBI', titulo: '📊 BI', texto: 'Dashboard, metas, pagamentos, produtos, comparativos, comissão, CMV, produtos parados e re-compra. Tem um tour próprio no <b>?</b> lá dentro.' },
      { alvo: '#opcaoCompras', titulo: '🛒 Compras', texto: 'Catálogo padronizado, pedidos das lojas e aprovação até a entrega.' },
      { alvo: '#opcaoConfig', titulo: '⚙️ Configurações', texto: 'Usuários e acessos, vendedores, metas, configuração do BI, conexão SavWin e log de acesso.' },
      { alvo: '#barraUsuario', titulo: '👤 Sua conta', texto: 'Trocar senha, sair e este <b>❓ Como usar</b>, que existe em todas as páginas.' }
    ],
    configuracoes: () => [
      { titulo: '⚙️ Configurações', texto: `Escolha o que configurar. Só aparecem os cadastros que o seu usuário pode acessar. ${dica()}` },
      { alvo: '#opcaoUsuarios', titulo: '👤 Usuários', texto: 'Quem entra no sistema, o que pode fazer, quais abas e lojas vê, e redefinição de senha.' },
      { alvo: '#opcaoVendedores', titulo: '👥 Vendedores', texto: 'Código do ERP, loja e turno (manhã ou tarde) de cada vendedor: define a meta que ele disputa.' },
      { alvo: '#opcaoMetas', titulo: '🎯 Metas', texto: 'Meta de cada loja e do vendedor (Bronze, Prata, Ouro), inclusive gerada por crescimento sobre o ano anterior.' },
      { alvo: '#opcaoConfigBI', titulo: '📊 Configuração do BI', texto: 'Planos de contas e linhas do CMV, planos por usuário e a IA.' },
      { alvo: '#opcaoSavwin', titulo: '🔌 Conexão SavWin', texto: 'Acesso de cada usuário ao SavWin, usado no estoque e na comissão.' },
      { alvo: '#opcaoLog', titulo: '📜 Log de acesso', texto: 'Quem entrou, quando, de onde e o que fez.' },
      comoUsar
    ],
    usuarios: () => [
      { titulo: '👤 Usuários', texto: `Cadastro de quem acessa o sistema. ${dica()}` },
      submenuConfig,
      { alvo: label('buscaUsuario'), titulo: '🔎 Buscar', texto: 'Filtre por nome ou login. Marque <b>Mostrar inativos</b> para ver quem foi desativado.' },
      { alvo: sel('[onclick="abrirFormUsuario()"]'), titulo: '➕ Novo usuário', texto: 'Nome, login, senha provisória (o usuário troca no 1º acesso), permissões, abas do BI e lojas.' },
      { alvo: sel('[onclick="abrirImportarUsuarios()"]'), titulo: '📥 Importar Excel', texto: 'Cadastre vários usuários de uma vez com a planilha modelo.' },
      { alvo: '#usuVisao', titulo: '👁️ Lista ou matriz', texto: '<b>Lista</b>: um usuário por linha, com ✏️ para alterar e 🔑 para redefinir senha. <b>Matriz</b>: marque acessos, abas e lojas de todos numa grade e salve de uma vez.' },
      { alvo: sel('#corpoUsuarios tr'), titulo: '📋 Usuários', texto: 'Acessos e lojas de cada um. Clique na linha ou em ✏️ para alterar.' },
      comoUsar
    ],
    vendedores: () => [
      { titulo: '👥 Cadastro de vendedores', texto: `O turno de cada vendedor define qual meta ele disputa na aba Metas. ${dica()}` },
      submenuConfig,
      { alvo: '#filtroLojaVend', titulo: '🏬 Loja e busca', texto: 'Filtre por loja ou procure por código e nome.' },
      { alvo: '#btnImportarVend', titulo: '⬇ Importar do ERP', texto: 'Traz os vendedores que venderam no período direto do SavWin, já com a loja.' },
      { alvo: '#btnNovoVend', titulo: '➕ Novo vendedor', texto: 'Código do ERP, nome, loja e turno.' },
      { alvo: sel('#corpoVendedores tr'), titulo: '☀️🌙 Turno', texto: 'Clique no turno para trocar rápido entre manhã e tarde. Lojas sem meta da manhã usam a meta da tarde para todos.' },
      comoUsar
    ],
    'configuracao-bi': () => [
      { titulo: '📊 Configuração do BI', texto: `Ajustes usados pelas abas do BI. ${dica()}` },
      submenuConfig,
      { alvo: '#cfgbiAbas', titulo: '🗂️ Seções', texto: '<b>Planos de contas</b> e linhas do CMV, <b>Planos por usuário</b> e <b>IA</b>.' },
      { alvo: '#abaPlanos', titulo: '📂 Planos de contas', texto: 'Marque os planos que são compra de mercadoria (entram no CMV) e as linhas de produto compradas para estoque. Dá para importar CSV/Excel.' },
      { alvo: '#btnSalvarPlanos', titulo: '💾 Salvar', texto: 'Grava a configuração para todos os usuários.' },
      comoUsar
    ],
    'conexao-savwin-usuarios': () => [
      { titulo: '🔌 Conexão SavWin por usuário', texto: `O acesso ao SavWin de cada usuário, usado no estoque encalhado e na comissão. ${dica()}` },
      submenuConfig,
      { alvo: sel('#corpoSavwin tr'), titulo: '👤 Usuários', texto: 'Clique no usuário para informar identificador, login e senha do SavWin. O BI testa o acesso antes de gravar e a senha fica cifrada.' },
      comoUsar
    ],
    'log-acesso': () => [
      { titulo: '📜 Log de acesso', texto: `Quem entrou no BI, quando, de onde e o que fez. ${dica()}` },
      submenuConfig,
      { alvo: label('logDe'), titulo: '📅 Período', texto: 'Escolha as datas e clique em <b>Consultar</b>.' },
      { alvo: '#logCards', titulo: '🔢 Resumo', texto: 'Eventos, usuários, logins, consultas, alterações e erros do período.' },
      { alvo: sel('[onclick="logVisao(\'usuarios\')"]'), titulo: '👁️ Por usuário ou eventos', texto: 'Resumo por usuário ou a lista de eventos, com filtros por usuário, ação e busca. ⬇ Exportar CSV leva o que está filtrado.' },
      comoUsar
    ],
    compras: () => [
      { titulo: '🛒 Controle de Solicitações de Compras', texto: `As lojas pedem só produtos do catálogo, o gestor aprova e acompanha até a entrega. ${dica()}` },
      { alvo: '#opcaoCatalogo', titulo: '📦 Catálogo', texto: 'Produtos padronizados, com código gerado em sequência.' },
      { alvo: '#opcaoSolicitar', titulo: '📝 Solicitação', texto: 'A loja monta o pedido e envia para aprovação.' },
      { alvo: '#opcaoAprovacao', titulo: '✅ Aprovação', texto: 'Aprovar, ajustar quantidades, reprovar, marcar compra feita e entrega.' },
      { alvo: '#resumoCompras', titulo: '🔢 Resumo', texto: 'Quantos pedidos estão em cada situação.' },
      comoUsar
    ],
    'compras-catalogo': () => [
      { titulo: '📦 Catálogo de compras', texto: `O gerente só escolhe produtos daqui, então o mesmo item tem o mesmo nome em todas as lojas. ${dica()}` },
      submenuCompras,
      { alvo: '#filtroCategoria', titulo: '🔎 Filtros', texto: 'Categoria, busca por código ou nome e <b>Mostrar inativos</b>.' },
      { alvo: sel('[onclick="exportarCatalogo()"]'), titulo: '⬇ Exportar planilha', texto: 'Excel com o catálogo inteiro e uma aba "Como preencher". Use como base para montar ou corrigir a lista.' },
      { alvo: sel('[onclick="abrirImportarCatalogo()"]'), titulo: '⬆ Importar planilha', texto: 'Produto novo: deixe o <b>código vazio</b> (o número é gerado). Com código: altera o produto. Mostra uma prévia antes de gravar e nada é apagado.' },
      { alvo: sel('[onclick="abrirFormProduto()"]'), titulo: '➕ Novo produto', texto: 'Nome padronizado, categoria e unidade. O código é automático.' },
      { alvo: sel('#corpoCatalogo tr'), titulo: '📋 Produtos', texto: '<b>Editar</b> muda nome, categoria e unidade. <b>Inativar</b> tira da busca do pedido, mas o produto continua nos pedidos antigos.' },
      comoUsar
    ],
    'compras-solicitar': () => [
      { titulo: '📝 Solicitação de compras', texto: `Monte o pedido da loja com produtos do catálogo. ${dica()}` },
      submenuCompras,
      { alvo: '#abaNovo', titulo: '🗂️ Novo ou minhas', texto: '<b>Novo pedido</b> para montar; <b>Minhas solicitações</b> para acompanhar a situação dos enviados.' },
      { alvo: label('pedLoja'), titulo: '🏬 Loja', texto: 'Escolha a loja do pedido. Data e solicitante são preenchidos sozinhos.' },
      { alvo: label('pedBusca'), titulo: '🔎 Produto', texto: 'Digite parte do nome ou o código e escolha na lista. Informe a quantidade e clique em <b>Adicionar</b>.' },
      { alvo: '#pedItens', titulo: '📋 Itens', texto: 'Confira os itens. O rascunho fica guardado neste aparelho até você enviar ou descartar.' },
      { alvo: '#btnEnviarPedido', titulo: '📤 Enviar', texto: 'Manda o pedido para aprovação do gestor.' },
      comoUsar
    ],
    'compras-aprovacao': () => [
      { titulo: '✅ Aprovação e acompanhamento', texto: `Pedidos de todas as lojas que você pode ver. ${dica()}` },
      submenuCompras,
      { alvo: '#contadores', titulo: '🔢 Situação', texto: 'Aguardando aprovação, compras a fazer, compras solicitadas e reprovados no mês. Clique para filtrar.' },
      { alvo: '#fStatus', titulo: '🔎 Filtros', texto: 'Situação, loja e busca por número do pedido ou nome.' },
      { alvo: sel('#listaPedidos > *'), titulo: '📋 Pedidos', texto: 'Clique no pedido para ver os itens.' },
      { alvo: '#painelDetalhe', titulo: '🧾 Detalhe', texto: 'Ajuste quantidades, aprove ou reprove com parecer, marque compra feita e entrega. Tudo fica no histórico do pedido.' },
      comoUsar
    ],
    'metas-config': () => (typeof mcTourPassos === 'function' ? mcTourPassos() : [])
  };

  const chave = () => `tour_pagina_${pagina}_${(typeof perfilAtual !== 'undefined' && perfilAtual && perfilAtual.id) || 'anon'}`;
  function visto() { try { return Number(localStorage.getItem(chave()) || 0) >= VERSAO; } catch (e) { return true; } }
  function marcar() { try { localStorage.setItem(chave(), String(VERSAO)); } catch (e) { /* sem storage */ } }

  window.tourPaginaDisponivel = () => !!TOURS[pagina] && typeof Tour !== 'undefined';
  window.tourPaginaIniciar = () => {
    if (!window.tourPaginaDisponivel() || Tour.ativo()) return;
    document.querySelectorAll('.acesso-modal-fundo').forEach(m => { if (m.style.display === 'flex') m.style.display = 'none'; });
    Tour.iniciar(TOURS[pagina](), { id: 'pagina-' + pagina, aoTerminar: marcar });
  };

  // 1ª visita: espera o login (html.logado) e a página montar
  let tentativas = 0;
  const esperar = setInterval(() => {
    tentativas++;
    if (tentativas > 60) return clearInterval(esperar);
    if (!document.documentElement.classList.contains('logado') || typeof perfilAtual === 'undefined' || !perfilAtual) return;
    clearInterval(esperar);
    if (!window.tourPaginaDisponivel() || visto()) return;
    setTimeout(() => {
      if (document.getElementById('modalTrocarSenha') && getComputedStyle(document.getElementById('modalTrocarSenha')).display !== 'none') return;
      if (!Tour.ativo()) window.tourPaginaIniciar();
    }, 1200);
  }, 250);
})();
