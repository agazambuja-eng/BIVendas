-- =====================================================================
-- BIVendas - Log de acesso (quem entrou, quando, de onde e o que fez)
-- Como usar: Supabase > SQL Editor > New query > colar TUDO > Run
-- Pode rodar mais de uma vez sem erro. Rode DEPOIS do script 15.
--
-- log_acesso: gravado só pelo servidor (chave secreta). O navegador não
--   lê nem grava direto: RLS ligada e sem políticas. A tela de log lê pelo
--   servidor (/api/log), que confere a permissão.
-- pode_ver_log: abre Configurações › Log de acesso.
-- O servidor apaga registros com mais de 365 dias (1x por dia).
-- =====================================================================

create table if not exists public.log_acesso (
  id          bigint generated always as identity primary key,
  quando      timestamptz not null default now(),
  usuario_id  uuid,
  login       text,
  nome        text,
  acao        text not null,
  detalhe     jsonb,
  status      integer,
  duracao_ms  integer,
  ip          text,
  navegador   text
);

create index if not exists log_acesso_quando_idx  on public.log_acesso (quando desc);
create index if not exists log_acesso_usuario_idx on public.log_acesso (usuario_id, quando desc);
create index if not exists log_acesso_acao_idx    on public.log_acesso (acao, quando desc);

alter table public.log_acesso enable row level security;
revoke all on public.log_acesso from anon, authenticated;

-- Permissão "Log de acesso" no cadastro do usuário
alter table public.usuarios add column if not exists pode_ver_log boolean not null default false;
update public.usuarios set pode_ver_log = true where pode_gerenciar_usuarios and not pode_ver_log;

create or replace function public.tem_permissao(permissao text)
returns boolean
language sql stable security definer set search_path = public
as $$
  select coalesce((
    select ativo and case permissao
      when 'acessar_bi'         then pode_acessar_bi
      when 'gerenciar_usuarios' then pode_gerenciar_usuarios
      when 'criar_metas'        then pode_criar_metas
      when 'alterar_metas'      then pode_alterar_metas
      when 'excluir_metas'      then pode_excluir_metas
      when 'solicitar_compras'  then pode_solicitar_compras
      when 'aprovar_compras'    then pode_aprovar_compras
      when 'configurar_bi'      then pode_configurar_bi
      when 'conexao_savwin'     then pode_conexao_savwin
      when 'ver_log'            then pode_ver_log
      else false
    end
    from public.usuarios
    where id = auth.uid()
  ), false);
$$;
