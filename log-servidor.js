/**
 * Log de acesso: quem entrou, quando, de onde e o que fez.
 *
 *  - Gravação só pelo servidor (tabela log_acesso com RLS fechada; usa a chave secreta).
 *  - Automático: toda chamada às rotas do BI (consultas, SavWin, IA, usuários) vira uma linha,
 *    com o usuário do token, os filtros usados (nunca senha/token), o resultado e o tempo.
 *  - Pelo navegador (POST /api/log): login, saída, página aberta, aba do BI e as gravações
 *    que vão direto ao Supabase (metas, usuários, configurações).
 *  - Login com erro (POST /api/log/login-falhou): sem token, com limite por IP.
 *  - Leitura (GET /api/log): administrador ou quem tem a permissão "Log de acesso".
 *  - Guarda 365 dias (limpeza 1x por dia).
 */

const ROTAS = [
  [/^\/consulta$/, 'consulta_vendas', 'Consultou vendas'],
  [/^\/consultapagamentos$/, 'consulta_pagamentos', 'Consultou pagamentos'],
  [/^\/consultadevolucoes$/, 'consulta_devolucoes', 'Consultou devoluções'],
  [/^\/consulta-contas-pagar$/, 'consulta_cmv', 'Consultou CMV / contas a pagar'],
  [/^\/consultaestoque$/, 'consulta_estoque', 'Consultou estoque'],
  [/^\/savwin\/estoque$/, 'estoque_encalhado', 'Estoque encalhado'],
  [/^\/savwin\/estoque\/detalhe$/, 'estoque_detalhe', 'Detalhe de estoque'],
  [/^\/savwin\/precos$/, 'savwin_precos', 'Preços SavWin'],
  [/^\/savwin\/comissao$/, 'consulta_comissao', 'Consultou comissão'],
  [/^\/savwin\/kardex$/, 'consulta_kardex', 'Produtos parados / Re-compra (kardex)'],
  [/^\/savwin\/conectar$/, 'savwin_conectar', 'Conectou o próprio SavWin'],
  [/^\/savwin\/desconectar$/, 'savwin_desconectar', 'Desconectou o próprio SavWin'],
  [/^\/savwin\/minha-conexao$/, 'savwin_minha_conexao', 'Alterou a própria conexão SavWin'],
  [/^\/savwin\/conexao-usuario$/, 'savwin_conexao_usuario', 'Alterou a conexão SavWin de usuário'],
  [/^\/ia\/compras$/, 'ia_compras', 'IA: compras (CMV)'],
  [/^\/ia\/parados$/, 'ia_parados', 'IA: produtos parados (compras/promoção)'],
  [/^\/precos\/pesquisar$/, 'ia_precos', 'IA: pesquisa de preços'],
  [/^\/api\/usuarios$/, 'usuario_criar', 'Criou usuário'],
  [/^\/api\/usuarios\/[^/]+\/senha$/, 'usuario_senha', 'Redefiniu senha de usuário']
];

/** Ações que o navegador pode registrar (o resto é recusado). */
const ACOES_NAVEGADOR = {
  login: 'Entrou no BI', logout: 'Saiu do BI', pagina: 'Abriu página', aba: 'Abriu aba do BI',
  usuario_alterar: 'Alterou usuário', usuario_ativar: 'Ativou usuário', usuario_inativar: 'Inativou usuário',
  usuario_importar: 'Importou usuários (Excel)',
  meta_incluir: 'Incluiu meta', meta_alterar: 'Alterou meta', meta_excluir: 'Excluiu meta', meta_copiar: 'Copiou metas do mês anterior',
  config_planos: 'Salvou planos de contas / linhas', config_planos_usuario: 'Salvou planos por usuário', config_ia: 'Salvou parâmetros da IA',
  vendedor_salvar: 'Salvou vendedor', vendedor_importar: 'Importou vendedores', exportar: 'Exportou relatório',
  senha_trocar: 'Trocou a própria senha'
};
const NOMES_ACOES = { ...Object.fromEntries(ROTAS.map(r => [r[1], r[2]])), ...ACOES_NAVEGADOR, login_falhou: 'Login com erro' };

const CAMPOS_PROIBIDOS = /senha|password|token|secret|chave|key|authorization/i;

function ipDe(req) {
  return String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim().slice(0, 60);
}

/** Copia só valores simples e curtos, sem nada que pareça senha. */
function limpar(obj, profundidade = 0) {
  if (obj === null || obj === undefined) return undefined;
  if (typeof obj === 'number' || typeof obj === 'boolean') return obj;
  if (typeof obj === 'string') return obj.slice(0, 200);
  if (profundidade > 2) return undefined;
  if (Array.isArray(obj)) return obj.slice(0, 30).map(v => limpar(v, profundidade + 1));
  if (typeof obj === 'object') {
    const o = {};
    Object.keys(obj).slice(0, 30).forEach(k => {
      if (CAMPOS_PROIBIDOS.test(k)) return;
      const v = limpar(obj[k], profundidade + 1);
      if (v !== undefined && v !== '') o[k] = v;
    });
    return o;
  }
  return undefined;
}

function detalheDaRota(req, acao) {
  const b = req.body || {};
  if (acao === 'usuario_criar') return { login: b.login, nome: b.nome };
  if (acao === 'usuario_senha') return { usuarioId: req.params && req.params.id || req.path.split('/')[3] };
  if (acao === 'savwin_conexao_usuario') return { usuarioId: b.usuarioId, remover: b.remover === true || undefined };
  if (acao === 'ia_precos' || acao === 'ia_compras') {
    const d = limpar({ origem: b.origem, alcance: b.alcance, produtos: Array.isArray(b.produtos) ? b.produtos.length : undefined });
    return d;
  }
  // filtros das consultas: datas, lojas, meses...
  const d = {};
  Object.keys(b).forEach(k => {
    if (/DATA|LOJA|MESES|VENC|TIPO|ATUALIZAR|PERIODO|INICIO|FIM/i.test(k) && !CAMPOS_PROIBIDOS.test(k)) d[k] = b[k];
  });
  return limpar(d);
}

function criarLog({ exigirUsuario, chamarSupabaseAdmin }) {
  let fila = [];
  let pausadoAte = 0;
  let avisouTabela = false;   // true = a tabela não existe (para de acumular)
  let ultimaLimpeza = 0;

  async function descarregar() {
    if (!fila.length || Date.now() < pausadoAte) return;
    const lote = fila.splice(0, 200);
    try {
      await chamarSupabaseAdmin('/rest/v1/log_acesso', { method: 'POST', body: lote, prefer: 'return=minimal' });
      avisouTabela = false;
      if (Date.now() - ultimaLimpeza > 24 * 3600 * 1000) {
        ultimaLimpeza = Date.now();
        const limite = new Date(Date.now() - 365 * 24 * 3600 * 1000).toISOString();
        chamarSupabaseAdmin(`/rest/v1/log_acesso?quando=lt.${encodeURIComponent(limite)}`, { method: 'DELETE', prefer: 'return=minimal' })
          .catch(e => console.error('Log: falha na limpeza:', e.message));
      }
    } catch (e) {
      const semTabela = /log_acesso|relation|schema cache|does not exist|404/i.test(e.message || '');
      if (semTabela) {
        console.error('Log de acesso desligado por 10 min: rode database/16_log_acesso.sql no Supabase.');
        avisouTabela = true;
        pausadoAte = Date.now() + 10 * 60 * 1000;   // tenta de novo em 10 min
        fila = [];                                     // sem tabela, não acumula
      } else {
        console.error('Log: falha ao gravar:', e.message);
        if (fila.length < 2000) fila.unshift(...lote);  // tenta de novo daqui a 1 min
        pausadoAte = Date.now() + 60 * 1000;
      }
    }
  }
  setInterval(() => { descarregar().catch(() => {}); }, 4000).unref();

  function registrar({ usuario, login, acao, detalhe, req, status, ms }) {
    if (avisouTabela && Date.now() < pausadoAte) return;   // sem a tabela: não acumula
    if (fila.length >= 5000) fila.shift();
    fila.push({
      usuario_id: usuario && usuario.id || null,
      login: String((usuario && usuario.login) || login || '').slice(0, 60) || null,
      nome: String(usuario && usuario.nome || '').slice(0, 80) || null,
      acao, detalhe: detalhe && Object.keys(detalhe).length ? detalhe : null,
      status: status || null, duracao_ms: ms || null,
      ip: req ? ipDe(req) : null,
      navegador: req ? String(req.headers['user-agent'] || '').slice(0, 250) : null
    });
    if (fila.length >= 50) descarregar().catch(() => {});
  }

  /** Middleware global: registra as rotas do BI quando a resposta termina. */
  function middleware(req, res, next) {
    const rota = ROTAS.find(r => r[0].test(req.path));
    if (!rota) return next();
    const inicio = Date.now();
    res.on('finish', () => {
      if (!req.usuario) return;   // sem login válido: a rota já recusou
      registrar({ usuario: req.usuario, acao: rota[1], detalhe: detalheDaRota(req, rota[1]), req, status: res.statusCode, ms: Date.now() - inicio });
    });
    next();
  }

  const tentativasFalhas = new Map();   // ip -> [tempos]

  function registrarRotas(app) {
    // navegador registra login, página, aba e gravações diretas no Supabase
    app.post('/api/log', exigirUsuario(), (req, res) => {
      const b = req.body || {};
      const acao = String(b.acao || '');
      if (!ACOES_NAVEGADOR[acao]) return res.status(400).json({ error: 'Ação de log inválida.' });
      let detalhe = limpar(b.detalhe || {}) || {};
      if (JSON.stringify(detalhe).length > 2000) detalhe = { resumo: JSON.stringify(detalhe).slice(0, 1900) };
      registrar({ usuario: req.usuario, acao, detalhe, req });
      res.json({ ok: true });
    });

    // login com erro: sem token; no máximo 20 por IP a cada 10 minutos
    app.post('/api/log/login-falhou', (req, res) => {
      const ip = ipDe(req), agora = Date.now();
      const lista = (tentativasFalhas.get(ip) || []).filter(t => agora - t < 10 * 60 * 1000);
      lista.push(agora);
      tentativasFalhas.set(ip, lista);
      if (tentativasFalhas.size > 5000) tentativasFalhas.clear();
      if (lista.length <= 20) {
        const b = req.body || {};
        registrar({ login: String(b.login || '').trim().toLowerCase().slice(0, 60), acao: 'login_falhou',
          detalhe: limpar({ motivo: b.motivo }), req });
      }
      res.json({ ok: true });
    });

    // leitura: administrador ou "Log de acesso"
    app.get('/api/log', exigirUsuario(), async (req, res) => {
      const u = req.usuario || {};
      if (!(u.pode_gerenciar_usuarios === true || u.pode_ver_log === true)) {
        return res.status(403).json({ error: 'Sem permissão para ver o log de acesso.' });
      }
      try {
        await descarregar();   // o que acabou de acontecer já aparece
        const q = req.query || {};
        const data = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) ? String(s) : '';
        const de = data(q.de) || new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
        const ate = data(q.ate) || new Date().toISOString().slice(0, 10);
        // dias em horário de Brasília (UTC-3)
        const filtros = [`quando=gte.${de}T03:00:00Z`, `quando=lt.${new Date(new Date(ate + 'T03:00:00Z').getTime() + 864e5).toISOString()}`];
        if (/^[0-9a-f-]{36}$/i.test(String(q.usuario || ''))) filtros.push(`usuario_id=eq.${q.usuario}`);
        if (/^[a-z_]{3,40}$/.test(String(q.acao || ''))) filtros.push(`acao=eq.${q.acao}`);
        const limite = Math.min(5000, Math.max(100, parseInt(q.limite, 10) || 2000));
        const linhas = await chamarSupabaseAdmin(`/rest/v1/log_acesso?select=*&${filtros.join('&')}&order=quando.desc&limit=${limite}`, { method: 'GET' });
        res.json({ de, ate, limite, linhas: Array.isArray(linhas) ? linhas : [], acoes: NOMES_ACOES });
      } catch (e) {
        const semTabela = /log_acesso|relation|schema cache|does not exist/i.test(e.message || '');
        res.status(semTabela ? 503 : 500).json({ error: semTabela ? 'Rode no Supabase o arquivo database/16_log_acesso.sql para ligar o log.' : 'Erro ao ler o log: ' + e.message });
      }
    });
  }

  return { middleware, registrarRotas, registrar };
}

module.exports = { criarLog, NOMES_ACOES, limpar, detalheDaRota };
