/**
 * Tour guiado das páginas fora do BI (início, configurações, compras).
 * - Botão "❓ Como usar" na barra do usuário (montarBarraUsuario chama tourPaginaDisponivel).
 * - Abre sozinho na 1ª visita de cada usuário a cada página (localStorage por versão).
 * - Passo com alvo que não está na tela (sem permissão, sem dados) é pulado pelo Tour.
 * Depende de tour.js (Tour.iniciar) e auth.js (perfilAtual, temPermissao).
 */
(function () {
  const VERSAO = 4;
  const pagina = (location.pathname.split('/').pop() || 'index.html').replace('.html', '') || 'index';
  const sel = s => () => document.querySelector(s);
  const label = id => () => { const e = document.getElementById(id); return e && (e.closest('label') || e); };
  const cel = () => window.matchMedia('(max-width: 640px)').matches;
  const dica = () => cel() ? 'Deslize o painel para os lados ou use os botões.' : 'Use os botões ou as setas ← → do teclado. Esc fecha.';
  const comoUsar = { alvo: '#barraUsuario', titulo: '❓ Como usar', texto: 'Este tour fica sempre aqui no botão <b>❓ Como usar</b>, no topo da página.' };
  const submenuConfig = { alvo: '#submenuConfig', titulo: '⚙️ Configurações', texto: 'Troque de cadastro por aqui: usuários, vendedores, configuração do BI, conexão SavWin, metas e log (só aparece o que você pode acessar).' };
  const submenuCompras = { alvo: '#submenuCompras', titulo: '📋 Menu', texto: 'Em cima: <b>Cadastros</b>, <b>Compras</b> e <b>Serviços</b>. Embaixo: as telas do grupo aberto (só aparece o que você pode usar).' };

  // telas de compras e de serviços usam o mesmo tour, com os textos de T (compras-comum.js)
  const tourCadastro = () => [
    { titulo: `${T.icone} ${T.catalogo}`, texto: `O gerente só escolhe ${T.itens} daqui, então o mesmo item tem o mesmo nome em todas as lojas. ${dica()}` },
    submenuCompras,
    { alvo: '#filtroCategoria', titulo: '🔎 Filtros', texto: 'Categoria, busca por código ou nome e <b>Mostrar inativos</b>.' },
    { alvo: sel('[onclick="exportarCatalogo()"]'), titulo: '⬇ Exportar planilha', texto: 'Excel com o cadastro inteiro e uma aba "Como preencher". Use como base para montar ou corrigir a lista.' },
    { alvo: sel('[onclick="abrirImportarCatalogo()"]'), titulo: '⬆ Importar planilha', texto: `${T.Item} novo: deixe o <b>código vazio</b> (o número é gerado). Com código: altera. Mostra uma prévia antes de gravar e nada é apagado.` },
    { alvo: sel('[onclick="abrirFormProduto()"]'), titulo: `➕ ${T.novoItem}`, texto: 'Nome padronizado, categoria e unidade. O código é automático.' },
    { alvo: sel('#corpoCatalogo tr'), titulo: `📋 ${T.Itens}`, texto: '<b>Editar</b> muda nome, categoria e unidade. <b>Inativar</b> tira da busca da solicitação, mas continua nas solicitações antigas.' },
    comoUsar
  ];
  const tourSolicitar = () => [
    { titulo: `📝 Solicitação de ${T.modulo}`, texto: `Monte a solicitação da loja com ${T.itens} do cadastro. ${dica()}` },
    submenuCompras,
    { alvo: '#abaNovo', titulo: '🗂️ Nova ou minhas', texto: '<b>Nova solicitação</b> para montar; <b>Minhas solicitações</b> para acompanhar a situação das enviadas.' },
    { alvo: label('pedLoja'), titulo: '🏬 Loja', texto: 'Escolha a loja. Data e solicitante são preenchidos sozinhos.' },
    { alvo: label('pedBusca'), titulo: `🔎 ${T.Item}`, texto: `Digite parte do nome ou o código e escolha na lista, ou toque na <b>🔍</b> para ver todos os ${T.itens}. Informe a quantidade e clique em <b>Adicionar</b>.` },
    { alvo: '#pedItens', titulo: '📋 Itens', texto: 'Confira os itens. O rascunho fica guardado neste aparelho até você enviar ou descartar.' },
    { alvo: '#btnEnviarPedido', titulo: '📤 Enviar', texto: `Manda para aprovação do gestor. Depois, ${TIPO === 'servico' ? 'quando o serviço for feito, confirme em <b>✔️ Conclusão</b>' : 'quando o fornecedor entregar, receba em <b>📥 Recebimento</b>'}.` },
    comoUsar
  ];
  const tourAprovacao = () => [
    { titulo: `✅ Aprovação de ${T.modulo}`, texto: `Solicitações de todas as lojas que você pode ver. ${dica()}` },
    submenuCompras,
    { alvo: '#contadores', titulo: '🔢 Situação', texto: `Aguardando aprovação, aprovadas sem ${T.ordem}, em andamento e parciais. Clique para filtrar.` },
    { alvo: '#fStatus', titulo: '🔎 Filtros', texto: 'Situação, loja e busca por número da solicitação ou nome.' },
    { alvo: sel('#listaPedidos > *'), titulo: '📋 Solicitações', texto: 'Clique na solicitação para ver os itens.' },
    { alvo: sel('.cp-sel-forn'), titulo: `🏭 ${T.Fornecedor} de cada item`, texto: `Já vem com o último ${T.fornecedor} usado e o último preço pago. Troque se quiser.` },
    { alvo: sel('.cp-btn-mais'), titulo: `＋ ${T.Fornecedor} novo`, texto: 'Não achou na lista? Inclua aqui mesmo (só o nome é obrigatório); ele já fica escolhido no item. Se cadastrar em outra aba, a lista se atualiza sozinha quando você voltar.' },
    { alvo: '#painelDetalhe', titulo: '🧾 Aprovar e gerar', texto: `Ajuste as quantidades e clique em <b>Aprovar e gerar ${T.ordens}</b>: sai ${T.umaOrdem} por ${T.fornecedor}. Item sem ${T.fornecedor} fica para gerar depois, nesta mesma tela.` },
    comoUsar
  ];
  const tourOrdens = () => [
    { titulo: `📄 ${T.Ordens}`, texto: `Um(a) por loja e ${T.fornecedor}, gerado(a) na aprovação. ${dica()}` },
    submenuCompras,
    { alvo: '#contadoresOC', titulo: '🔢 Situação', texto: `A enviar ao ${T.fornecedor}, aguardando, parciais e notas sem valores lançados. Clique para filtrar.` },
    { alvo: '#ocStatus', titulo: '🔎 Filtros', texto: `Situação, loja, ${T.fornecedor} e busca por número ou nota.` },
    { alvo: sel('#listaOrdens > *'), titulo: '📋 Lista', texto: 'Clique para abrir.' },
    { alvo: sel('.cp-acoes-oc'), titulo: '⚙️ Ações', texto: `<b>📄 PDF</b> para enviar ao ${T.fornecedor} → <b>📤 Marcar enviado</b> → <b>💲 Preços confirmados</b> (opcional) → a loja ${TIPO === 'servico' ? 'confirma em <b>✔️ Conclusão</b>' : 'recebe em <b>📥 Recebimento</b>'}. Ficou parcial e não vai ter o resto? <b>Encerrar saldo</b>.` },
    { alvo: sel('.cp-receb'), titulo: '💲 Valores da nota', texto: 'Depois, lance o preço de cada item, frete e desconto. Isso forma o histórico de preços usado nas próximas aprovações.' },
    comoUsar
  ];
  const tourReceber = () => [
    { titulo: `${TIPO === 'servico' ? '✔️' : '📥'} ${T.Recebimento}`, texto: `${TIPO === 'servico' ? 'Quando o prestador terminar o serviço, confirme contra a ordem de serviço.' : 'Quando o fornecedor entregar na loja, confira contra o pedido de compra.'} ${dica()}` },
    submenuCompras,
    { alvo: '#rcBusca', titulo: '🔎 Achar', texto: `Busque pelo número, pelo ${T.fornecedor} ou pela nota.` },
    { alvo: sel('#listaAReceber .cp-rc-card'), titulo: '📦 Pendentes', texto: `Cada cartão é ${T.umaOrdem} em aberto. Toque no do ${T.fornecedor} que ${TIPO === 'servico' ? 'fez o serviço' : 'chegou'}.` },
    { alvo: sel('#rcNF'), titulo: '🧾 Conferir e confirmar', texto: `A quantidade já vem com o que falta: corrija só o que foi diferente, informe a nota${T.nfObrigatoria ? '' : ' (se já tiver)'} e confirme. Faltando algo, fica parcial e o restante é confirmado depois.` },
    { alvo: '#listaRecebidos', titulo: '✅ Últimos 30 dias', texto: `O que foi ${T.recebido} nos últimos 30 dias, com a nota e quem confirmou.` },
    comoUsar
  ];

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
      { alvo: '#opcaoUsuarios', titulo: '👤 Usuários', texto: 'Quem entra no sistema, o grupo de cada um, as lojas que vê e redefinição de senha.' },
      { alvo: '#opcaoGrupos', titulo: '🧩 Grupos de usuários', texto: 'Os acessos e as abas do BI de cada grupo (administrador, administrador de lojas, gestor de loja). Mudou o grupo, mudam todos os usuários dele.' },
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
      { alvo: sel('[onclick="abrirFormUsuario()"]'), titulo: '➕ Novo usuário', texto: 'Nome, login, senha provisória (o usuário troca no 1º acesso), <b>grupo</b> (que traz acessos e abas do BI) e lojas. Sem grupo, os acessos são marcados um a um.' },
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
    'grupos-usuarios': () => [
      { titulo: '🧩 Grupos de usuários', texto: `O grupo define os acessos e as abas do BI; as lojas ficam no usuário. ${dica()}` },
      submenuConfig,
      { alvo: sel('#corpoGrupos tr'), titulo: '📋 Grupos', texto: 'Acessos, abas e quantos usuários cada grupo tem. <b>Editar</b> muda o grupo e todos os usuários dele juntos.' },
      { alvo: '#btnNovoGrupo', titulo: '➕ Novo grupo', texto: 'Para um caso especial (ex.: gestor que também aprova serviços), crie outro grupo e coloque o usuário nele.' },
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
      { titulo: '📋 Controle de Solicitações', texto: `Compras e serviços no mesmo fluxo: a loja solicita, o gestor aprova escolhendo o fornecedor ou prestador de cada item, o BI gera um pedido de compra ou ordem de serviço por fornecedor, e a loja recebe ou confirma a conclusão. ${dica()}` },
      { alvo: '#grupoCadastros', titulo: '🗂️ Cadastros', texto: 'Fornecedores e prestadores (um cadastro só), produtos e serviços.' },
      { alvo: '#grupoCompras', titulo: '🛒 Controle de compras', texto: 'Solicitação, aprovação, pedidos de compra e recebimento na loja.' },
      { alvo: '#grupoServicos', titulo: '🛠️ Controle de serviços', texto: 'O mesmo fluxo para serviços: solicitação, aprovação, ordens de serviço e conclusão.' },
      comoUsar
    ],
    'compras-catalogo': () => tourCadastro(),
    'servicos-catalogo': () => tourCadastro(),
    'compras-solicitar': () => tourSolicitar(),
    'servicos-solicitar': () => tourSolicitar(),
    'compras-aprovacao': () => tourAprovacao(),
    'servicos-aprovacao': () => tourAprovacao(),
    'compras-fornecedores': () => [
      { titulo: '🏭 Fornecedores e prestadores', texto: `Um cadastro só para quem fornece mercadoria e quem presta serviço. Só o nome é obrigatório. ${dica()}` },
      submenuCompras,
      { alvo: '#buscaForn', titulo: '🔎 Buscar', texto: 'Por nome, CNPJ, e-mail ou contato. Marque <b>Mostrar inativos</b> para ver os desativados.' },
      { alvo: '#btnNovoForn', titulo: '➕ Novo cadastro', texto: 'Nome, CNPJ (o dígito é conferido), telefone, e-mail, contato e observação.' },
      { alvo: sel('[onclick="exportarFornecedores()"]'), titulo: '⬇⬆ Planilha', texto: 'Exporte, preencha e importe de volta. id vazio = novo; com id = altera. Nada é apagado.' },
      comoUsar
    ],
    'compras-pedidos': () => tourOrdens(),
    'servicos-ordens': () => tourOrdens(),
    'compras-recebimento': () => tourReceber(),
    'servicos-conclusao': () => tourReceber(),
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
