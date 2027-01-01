-- =====================================================================
-- 21 · Grupos de usuários
--
-- Rodar uma vez no SQL Editor do Supabase, DEPOIS do 20 (pode rodar de novo).
--
-- O grupo define os ACESSOS e as ABAS DO BI; as LOJAS continuam no usuário.
-- Usuário com grupo herda tudo do grupo (não há exceção: para um caso especial,
-- crie outro grupo). Usuário sem grupo = "acessos individuais", como antes.
--
-- Por dentro: os acessos continuam gravados no próprio usuário (pode_*, abas_bloqueadas),
-- e o banco os mantém iguais aos do grupo. Assim o restante do sistema não muda.
--   * trocar o grupo de alguém  -> o usuário recebe os acessos do grupo
--   * alterar um grupo          -> todos os usuários dele mudam juntos
--   * tentar mudar um acesso de quem tem grupo -> o banco volta para o do grupo
-- Trava: sempre precisa sobrar pelo menos um usuário ativo administrador.
-- =====================================================================

-- 1. Tabela de grupos ----------------------------------------------------------
create table if not exists public.grupos_usuarios (
  id                          bigint generated always as identity primary key,
  nome                        text not null,
  descricao                   text,
  pode_acessar_bi             boolean not null default true,
  pode_gerenciar_usuarios     boolean not null default false,
  pode_criar_metas            boolean not null default false,
  pode_alterar_metas          boolean not null default false,
  pode_excluir_metas          boolean not null default false,
  pode_solicitar_compras      boolean not null default false,
  pode_aprovar_compras        boolean not null default false,
  pode_solicitar_servicos     boolean not null default false,
  pode_aprovar_servicos       boolean not null default false,
  pode_cadastros_solicitacoes boolean not null default false,
  pode_configurar_bi          boolean not null default false,
  pode_conexao_savwin         boolean not null default false,
  pode_ver_log                boolean not null default false,
  abas_bloqueadas             text[] not null default '{}',
  criado_em                   timestamptz not null default now(),
  atualizado_em               timestamptz not null default now()
);
create unique index if not exists grupos_usuarios_nome_unico on public.grupos_usuarios (upper(trim(nome)));

alter table public.usuarios add column if not exists grupo_id bigint references public.grupos_usuarios (id) on delete set null;
create index if not exists usuarios_grupo_idx on public.usuarios (grupo_id);


-- 2. Usuário com grupo recebe os acessos do grupo (antes de gravar) -----------------
create or replace function public.usuarios_aplicar_grupo()
returns trigger language plpgsql security definer set search_path = public
as $$
declare g public.grupos_usuarios;
begin
  if new.grupo_id is null then return new; end if;
  select * into g from public.grupos_usuarios where id = new.grupo_id;
  if not found then new.grupo_id := null; return new; end if;
  new.pode_acessar_bi             := g.pode_acessar_bi;
  new.pode_gerenciar_usuarios     := g.pode_gerenciar_usuarios;
  new.pode_criar_metas            := g.pode_criar_metas;
  new.pode_alterar_metas          := g.pode_alterar_metas;
  new.pode_excluir_metas          := g.pode_excluir_metas;
  new.pode_solicitar_compras      := g.pode_solicitar_compras;
  new.pode_aprovar_compras        := g.pode_aprovar_compras;
  new.pode_solicitar_servicos     := g.pode_solicitar_servicos;
  new.pode_aprovar_servicos       := g.pode_aprovar_servicos;
  new.pode_cadastros_solicitacoes := g.pode_cadastros_solicitacoes;
  new.pode_configurar_bi          := g.pode_configurar_bi;
  new.pode_conexao_savwin         := g.pode_conexao_savwin;
  new.pode_ver_log                := g.pode_ver_log;
  new.abas_bloqueadas             := g.abas_bloqueadas;
  return new;
end $$;
drop trigger if exists usuarios_aplicar_grupo on public.usuarios;
create trigger usuarios_aplicar_grupo before insert or update on public.usuarios
  for each row execute function public.usuarios_aplicar_grupo();

-- 3. Alterou o grupo: todos os usuários dele mudam juntos --------------------------
create or replace function public.grupos_usuarios_propagar()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  new.atualizado_em := now();
  return new;
end $$;
drop trigger if exists grupos_usuarios_carimbo on public.grupos_usuarios;
create trigger grupos_usuarios_carimbo before update on public.grupos_usuarios
  for each row execute function public.grupos_usuarios_propagar();

create or replace function public.grupos_usuarios_aplicar_membros()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  update public.usuarios set grupo_id = grupo_id where grupo_id = new.id;   -- dispara usuarios_aplicar_grupo
  return null;
end $$;
drop trigger if exists grupos_usuarios_aplicar_membros on public.grupos_usuarios;
create trigger grupos_usuarios_aplicar_membros after update on public.grupos_usuarios
  for each row execute function public.grupos_usuarios_aplicar_membros();

-- 4. Trava: nunca ficar sem administrador ativo ---------------------------------------
create or replace function public.usuarios_exigir_admin()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.usuarios where ativo and pode_gerenciar_usuarios) then
    raise exception 'Alteração recusada: precisa sobrar pelo menos um usuário ativo com "Criar usuários e dar acessos".';
  end if;
  return null;
end $$;
drop trigger if exists usuarios_exigir_admin on public.usuarios;
create constraint trigger usuarios_exigir_admin after update or delete on public.usuarios
  deferrable initially deferred for each row execute function public.usuarios_exigir_admin();

-- 5. Segurança: só quem cria usuários mexe em grupos -----------------------------------
alter table public.grupos_usuarios enable row level security;
drop policy if exists "ver grupos" on public.grupos_usuarios;
drop policy if exists "gravar grupos" on public.grupos_usuarios;
create policy "ver grupos" on public.grupos_usuarios for select to authenticated
  using (public.tem_permissao('gerenciar_usuarios') or id = (select grupo_id from public.usuarios where id = auth.uid()));
create policy "gravar grupos" on public.grupos_usuarios for all to authenticated
  using (public.tem_permissao('gerenciar_usuarios')) with check (public.tem_permissao('gerenciar_usuarios'));
grant select, insert, update, delete on public.grupos_usuarios to authenticated;


-- 6. Grupos iniciais (só cria se ainda não existem) ------------------------------------
insert into public.grupos_usuarios (nome, descricao, pode_acessar_bi, pode_gerenciar_usuarios, pode_criar_metas, pode_alterar_metas, pode_excluir_metas,
  pode_solicitar_compras, pode_aprovar_compras, pode_solicitar_servicos, pode_aprovar_servicos, pode_cadastros_solicitacoes,
  pode_configurar_bi, pode_conexao_savwin, pode_ver_log, abas_bloqueadas)
select * from (values
  ('Administrador', 'Todos os acessos, inclusive criar usuários e dar acessos.',
     true, true, true, true, true, true, true, true, true, true, true, true, true, '{}'::text[]),
  ('Administrador de lojas', 'Todos os acessos, menos criar usuários.',
     true, false, true, true, true, true, true, true, true, true, true, true, true, '{}'::text[]),
  ('Gestor de loja', 'BI (Dashboard e Metas) e solicitações de compras e serviços das suas lojas.',
     true, false, false, false, false, true, false, true, false, false, false, false, false,
     array['cards','produtos','comparativo','comissao','cmv','parados','recompra','detalhes']::text[])
) as v(nome, descricao, a, b, c, d, e, f, g, h, i, j, k, l, m, abas)
where not exists (select 1 from public.grupos_usuarios gu where upper(gu.nome) = upper(v.nome));


-- 7. Vincular os usuários atuais (SÓ NA 1ª EXECUÇÃO) --------------------------------
--    Administrador: quem hoje cria usuários. Administrador de lojas: darllan.
--    Gestor de loja: os demais.  Confira a lista no fim e ajuste pela tela.
--    Rodar de novo não mexe em quem você deixou sem grupo ("acessos individuais").
do $$ begin
  if not exists (select 1 from public.configuracoes_bi where chave = 'migracao_grupos_21') then
    update public.usuarios set grupo_id = (select id from public.grupos_usuarios where nome = 'Administrador')
     where grupo_id is null and pode_gerenciar_usuarios;
    update public.usuarios set grupo_id = (select id from public.grupos_usuarios where nome = 'Administrador de lojas')
     where grupo_id is null and lower(login) = 'darllan';
    update public.usuarios set grupo_id = (select id from public.grupos_usuarios where nome = 'Gestor de loja')
     where grupo_id is null;
    insert into public.configuracoes_bi (chave, valor) values ('migracao_grupos_21', '"feito"'::jsonb);
  end if;
end $$;


-- Conferência
select u.nome, u.login, g.nome as grupo, u.ativo, u.todas_lojas
  from public.usuarios u left join public.grupos_usuarios g on g.id = u.grupo_id
 order by g.nome, u.nome;
