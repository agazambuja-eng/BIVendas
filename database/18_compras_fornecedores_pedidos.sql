-- =====================================================================
-- 18 · Compras: fornecedores, pedidos de compra e recebimento
--
-- Rodar uma vez no SQL Editor do Supabase, DEPOIS do 10 e do 17
-- (pode rodar de novo sem problema).
--
-- Fluxo:
--   Solicitação da loja (pedidos_compra)  → gestor aprova e escolhe o fornecedor de cada item
--   → um PEDIDO DE COMPRA por loja + fornecedor (ordens_compra), em PDF para o fornecedor
--   → fornecedor confirma preços (opcional) → loja RECEBE contra o pedido de compra
--     (quantidade por item, nº da nota) → gestor LANÇA OS VALORES da nota
--   → histórico de preços por produto e fornecedor (cotações futuras).
--
-- Preços ficam em tabelas que só quem aprova compras enxerga (a loja não vê valores).
-- A situação da solicitação passa a acompanhar os pedidos de compra sozinha.
-- =====================================================================


-- 0. Excluir a solicitação de teste 518-0001 (itens e histórico saem junto) ----
--    Exclusão definitiva. Se já existir uma solicitação real com esse número, NÃO rode esta linha.
delete from public.pedidos_compra where loja_codigo = 518 and numero = 1;


-- 1. Fornecedores --------------------------------------------------------------
create table if not exists public.fornecedores (
  id         bigint generated always as identity primary key,
  nome       text not null check (length(trim(nome)) > 0),
  cnpj       text,                       -- só dígitos (14)
  telefone   text,
  email      text,
  contato    text,                       -- nome da pessoa
  observacao text,
  ativo      boolean not null default true,
  criado_em  timestamptz not null default now()
);
create unique index if not exists fornecedores_cnpj_unico on public.fornecedores (cnpj) where cnpj is not null and cnpj <> '';
create index if not exists fornecedores_nome_idx on public.fornecedores (upper(nome));

-- Dados da empresa para o PDF do pedido de compra (uma linha só, id = 1)
create table if not exists public.compras_empresa (
  id            integer primary key default 1 check (id = 1),
  razao_social  text,
  cnpj          text,
  telefone      text,
  email         text,
  observacao_pdf text,                   -- ex.: "Favor informar preço e prazo"
  enderecos     jsonb not null default '{}'::jsonb,   -- {"518": "Rua X, 10 - Porto Calvo/AL", ...}
  atualizado_em timestamptz not null default now()
);
insert into public.compras_empresa (id) values (1) on conflict (id) do nothing;


-- 2. Solicitação: fornecedor escolhido por item e novas situações ---------------
alter table public.pedidos_compra_itens add column if not exists fornecedor_id bigint references public.fornecedores (id) on delete set null;
alter table public.pedidos_compra_itens add column if not exists ordem_id bigint;   -- pedido de compra gerado (FK abaixo)

alter table public.pedidos_compra drop constraint if exists pedidos_compra_status_valido;
alter table public.pedidos_compra add constraint pedidos_compra_status_valido
  check (status in ('aguardando', 'aprovado', 'reprovado', 'comprado', 'parcial', 'entregue', 'cancelado'));


-- 3. Pedidos de compra (um por loja + fornecedor) --------------------------------
create table if not exists public.ordens_compra (
  id              bigint generated always as identity primary key,
  loja_codigo     integer not null,
  numero          integer not null,
  pedido_id       bigint  not null references public.pedidos_compra (id) on delete cascade,  -- solicitação de origem
  fornecedor_id   bigint  references public.fornecedores (id) on delete set null,
  fornecedor_nome text    not null,
  status          text    not null default 'gerado',
  observacao      text,
  criado_por      text,
  criado_em       timestamptz not null default now(),
  enviado_em      timestamptz,
  confirmado_em   timestamptz,
  recebido_em     timestamptz,
  atualizado_em   timestamptz not null default now()
);
alter table public.ordens_compra drop constraint if exists ordens_compra_numero_unico;
alter table public.ordens_compra add constraint ordens_compra_numero_unico unique (loja_codigo, numero);
alter table public.ordens_compra drop constraint if exists ordens_compra_status_valido;
alter table public.ordens_compra add constraint ordens_compra_status_valido
  check (status in ('gerado', 'enviado', 'confirmado', 'parcial', 'recebido', 'cancelado'));
create index if not exists ordens_compra_status_idx on public.ordens_compra (status, criado_em desc);
create index if not exists ordens_compra_pedido_idx on public.ordens_compra (pedido_id);
drop trigger if exists ordens_compra_atualizado_em on public.ordens_compra;
create trigger ordens_compra_atualizado_em before update on public.ordens_compra
  for each row execute function public.compras_atualizado_em();

alter table public.pedidos_compra_itens drop constraint if exists pedidos_compra_itens_ordem_fk;
alter table public.pedidos_compra_itens add constraint pedidos_compra_itens_ordem_fk
  foreign key (ordem_id) references public.ordens_compra (id) on delete set null;

create table if not exists public.ordens_compra_itens (
  id              bigint generated always as identity primary key,
  ordem_id        bigint not null references public.ordens_compra (id) on delete cascade,
  item_pedido_id  bigint references public.pedidos_compra_itens (id) on delete set null,
  produto_id      bigint references public.produtos_compra (id) on delete set null,
  produto_codigo  text not null,
  produto_nome    text not null,
  unidade         text not null,
  qtd             numeric(12,2) not null check (qtd > 0),
  qtd_recebida    numeric(12,2) not null default 0,
  encerrado       boolean not null default false,      -- saldo encerrado (fornecedor não vai entregar)
  observacao      text
);
create index if not exists ordens_compra_itens_ordem_idx on public.ordens_compra_itens (ordem_id);

create table if not exists public.ordens_compra_historico (
  id            bigint generated always as identity primary key,
  ordem_id      bigint not null references public.ordens_compra (id) on delete cascade,
  quando        timestamptz not null default now(),
  usuario_id    uuid,
  usuario_nome  text,
  acao          text not null,
  detalhe       text
);
create index if not exists ordens_compra_hist_idx on public.ordens_compra_historico (ordem_id, quando);

-- 4. Recebimentos (a loja confere contra o pedido de compra) ----------------------
create table if not exists public.recebimentos_compra (
  id            bigint generated always as identity primary key,
  ordem_id      bigint not null references public.ordens_compra (id) on delete cascade,
  nf_numero     text,
  nf_data       date,
  observacao    text,
  recebido_por  text,
  recebido_em   timestamptz not null default now()
);
create index if not exists recebimentos_compra_ordem_idx on public.recebimentos_compra (ordem_id);

create table if not exists public.recebimentos_compra_itens (
  id              bigint generated always as identity primary key,
  recebimento_id  bigint not null references public.recebimentos_compra (id) on delete cascade,
  ordem_item_id   bigint not null references public.ordens_compra_itens (id) on delete cascade,
  qtd             numeric(12,2) not null check (qtd > 0)
);
create index if not exists recebimentos_compra_itens_idx on public.recebimentos_compra_itens (recebimento_id);

-- 5. Valores (só quem aprova compras vê) ---------------------------------------------
create table if not exists public.compras_precos_ordem (        -- preço confirmado pelo fornecedor
  ordem_item_id bigint primary key references public.ordens_compra_itens (id) on delete cascade,
  preco         numeric(14,4) not null check (preco >= 0)
);
create table if not exists public.compras_nf_valores (          -- valores da nota de um recebimento
  recebimento_id bigint primary key references public.recebimentos_compra (id) on delete cascade,
  frete          numeric(14,2) not null default 0,
  desconto       numeric(14,2) not null default 0,
  total          numeric(14,2) not null default 0,
  lancado_por    text,
  lancado_em     timestamptz not null default now()
);
create table if not exists public.compras_precos_nf (            -- preço unitário da nota, por item recebido
  receb_item_id bigint primary key references public.recebimentos_compra_itens (id) on delete cascade,
  preco         numeric(14,4) not null check (preco >= 0)
);

-- Histórico de preços: produto × fornecedor × data da nota (base das cotações)
create or replace view public.compras_historico_precos with (security_invoker = true) as
select oi.produto_id, oi.produto_codigo, oi.produto_nome, oi.unidade,
       o.fornecedor_id, o.fornecedor_nome, o.loja_codigo,
       r.nf_numero, coalesce(r.nf_data, r.recebido_em::date) as data,
       ri.qtd, pn.preco
  from public.compras_precos_nf pn
  join public.recebimentos_compra_itens ri on ri.id = pn.receb_item_id
  join public.recebimentos_compra r       on r.id = ri.recebimento_id
  join public.ordens_compra_itens oi      on oi.id = ri.ordem_item_id
  join public.ordens_compra o             on o.id = oi.ordem_id;


-- 6. Segurança (RLS) ----------------------------------------------------------------
alter table public.fornecedores              enable row level security;
alter table public.compras_empresa           enable row level security;
alter table public.ordens_compra             enable row level security;
alter table public.ordens_compra_itens       enable row level security;
alter table public.ordens_compra_historico   enable row level security;
alter table public.recebimentos_compra       enable row level security;
alter table public.recebimentos_compra_itens enable row level security;
alter table public.compras_precos_ordem      enable row level security;
alter table public.compras_nf_valores        enable row level security;
alter table public.compras_precos_nf         enable row level security;

drop policy if exists "ver fornecedores" on public.fornecedores;
drop policy if exists "gravar fornecedores" on public.fornecedores;
create policy "ver fornecedores" on public.fornecedores for select to authenticated
  using (public.tem_permissao('solicitar_compras') or public.tem_permissao('aprovar_compras'));
create policy "gravar fornecedores" on public.fornecedores for all to authenticated
  using (public.tem_permissao('aprovar_compras')) with check (public.tem_permissao('aprovar_compras'));

drop policy if exists "ver empresa compras" on public.compras_empresa;
drop policy if exists "gravar empresa compras" on public.compras_empresa;
create policy "ver empresa compras" on public.compras_empresa for select to authenticated
  using (public.tem_permissao('solicitar_compras') or public.tem_permissao('aprovar_compras'));
create policy "gravar empresa compras" on public.compras_empresa for update to authenticated
  using (public.tem_permissao('aprovar_compras')) with check (public.tem_permissao('aprovar_compras'));

drop policy if exists "ver ordens compra" on public.ordens_compra;
create policy "ver ordens compra" on public.ordens_compra for select to authenticated
  using (public.tem_permissao('aprovar_compras')
         or (public.tem_permissao('solicitar_compras') and public.compras_pode_loja(loja_codigo)));
drop policy if exists "ver itens ordem" on public.ordens_compra_itens;
create policy "ver itens ordem" on public.ordens_compra_itens for select to authenticated
  using (exists (select 1 from public.ordens_compra o where o.id = ordem_id));
drop policy if exists "ver historico ordem" on public.ordens_compra_historico;
create policy "ver historico ordem" on public.ordens_compra_historico for select to authenticated
  using (exists (select 1 from public.ordens_compra o where o.id = ordem_id));
drop policy if exists "ver recebimentos" on public.recebimentos_compra;
create policy "ver recebimentos" on public.recebimentos_compra for select to authenticated
  using (exists (select 1 from public.ordens_compra o where o.id = ordem_id));
drop policy if exists "ver itens recebidos" on public.recebimentos_compra_itens;
create policy "ver itens recebidos" on public.recebimentos_compra_itens for select to authenticated
  using (exists (select 1 from public.recebimentos_compra r where r.id = recebimento_id));

drop policy if exists "ver precos ordem" on public.compras_precos_ordem;
create policy "ver precos ordem" on public.compras_precos_ordem for select to authenticated using (public.tem_permissao('aprovar_compras'));
drop policy if exists "ver valores nf" on public.compras_nf_valores;
create policy "ver valores nf" on public.compras_nf_valores for select to authenticated using (public.tem_permissao('aprovar_compras'));
drop policy if exists "ver precos nf" on public.compras_precos_nf;
create policy "ver precos nf" on public.compras_precos_nf for select to authenticated using (public.tem_permissao('aprovar_compras'));

grant select, insert, update, delete on public.fornecedores to authenticated;
grant select, update on public.compras_empresa to authenticated;
grant select on public.ordens_compra, public.ordens_compra_itens, public.ordens_compra_historico,
                public.recebimentos_compra, public.recebimentos_compra_itens,
                public.compras_precos_ordem, public.compras_nf_valores, public.compras_precos_nf,
                public.compras_historico_precos to authenticated;


-- 7. Funções --------------------------------------------------------------------------

-- Situação da solicitação a partir dos itens e dos pedidos de compra.
create or replace function public.compras_atualizar_solicitacao(p_pedido bigint)
returns void language plpgsql security definer set search_path = public
as $$
declare
  v_status    text;
  v_sem_ordem integer;
  v_abertas   integer;
  v_receb     integer;
  v_total     integer;
begin
  select status into v_status from public.pedidos_compra where id = p_pedido for update;
  if v_status not in ('aprovado', 'comprado', 'parcial', 'entregue') then return; end if;
  select count(*) filter (where ordem_id is null and coalesce(qtd_aprovada, 0) > 0)
    into v_sem_ordem from public.pedidos_compra_itens where pedido_id = p_pedido;
  select count(*) filter (where status not in ('recebido', 'cancelado')),
         count(*) filter (where status in ('parcial', 'recebido')),
         count(*) filter (where status <> 'cancelado')
    into v_abertas, v_receb, v_total
    from public.ordens_compra where pedido_id = p_pedido;
  update public.pedidos_compra set
    status = case
      when v_sem_ordem = 0 and v_total > 0 and v_abertas = 0 then 'entregue'
      when v_receb > 0 then 'parcial'
      when v_sem_ordem = 0 and v_total > 0 then 'comprado'
      else 'aprovado' end,
    comprado_em = case when v_sem_ordem = 0 and v_total > 0 then coalesce(comprado_em, now()) else comprado_em end,
    entregue_em = case when v_sem_ordem = 0 and v_total > 0 and v_abertas = 0 then coalesce(entregue_em, now()) else null end
  where id = p_pedido;
end $$;

-- Aprovar/reprovar: agora guarda também o fornecedor escolhido por item.
-- p_itens = [{"id": 10, "qtd_aprovada": 40, "fornecedor_id": 3}, ...]
create or replace function public.compras_decidir(p_pedido bigint, p_aprovar boolean, p_parecer text, p_itens jsonb)
returns public.pedidos_compra
language plpgsql security definer set search_path = public
as $$
declare
  v_pedido public.pedidos_compra;
  v_item   jsonb;
  v_nome   text := public.compras_nome_usuario();
begin
  if not public.tem_permissao('aprovar_compras') then raise exception 'Sem permissão para aprovar compras.'; end if;
  select * into v_pedido from public.pedidos_compra where id = p_pedido for update;
  if not found then raise exception 'Solicitação não encontrada.'; end if;
  if v_pedido.status <> 'aguardando' then raise exception 'Esta solicitação já foi %.', v_pedido.status; end if;
  if not p_aprovar and coalesce(trim(p_parecer), '') = '' then
    raise exception 'Informe o motivo da reprovação no parecer.';
  end if;

  if p_aprovar then
    update public.pedidos_compra_itens set qtd_aprovada = qtd_solicitada where pedido_id = p_pedido;
    for v_item in select * from jsonb_array_elements(coalesce(p_itens, '[]'::jsonb)) loop
      update public.pedidos_compra_itens
         set qtd_aprovada = greatest(0, (v_item->>'qtd_aprovada')::numeric),
             fornecedor_id = nullif(v_item->>'fornecedor_id', '')::bigint
       where id = (v_item->>'id')::bigint and pedido_id = p_pedido;
    end loop;
  end if;

  update public.pedidos_compra
     set status = case when p_aprovar then 'aprovado' else 'reprovado' end,
         parecer = nullif(trim(p_parecer), ''), decidido_por = v_nome, decidido_em = now()
   where id = p_pedido
  returning * into v_pedido;

  insert into public.pedidos_compra_historico (pedido_id, usuario_id, usuario_nome, acao, detalhe)
  values (p_pedido, auth.uid(), v_nome, v_pedido.status, nullif(trim(p_parecer), ''));
  return v_pedido;
end $$;

-- Gera os pedidos de compra (um por fornecedor) dos itens aprovados que ainda não têm pedido.
-- p_itens = [{"id": 10, "fornecedor_id": 3}, ...] (atualiza o fornecedor antes de gerar)
create or replace function public.compras_gerar_ordens(p_pedido bigint, p_itens jsonb)
returns setof public.ordens_compra
language plpgsql security definer set search_path = public
as $$
declare
  v_pedido public.pedidos_compra;
  v_item   jsonb;
  v_forn   record;
  v_ordem  public.ordens_compra;
  v_numero integer;
  v_nome   text := public.compras_nome_usuario();
  v_n      integer;
begin
  if not public.tem_permissao('aprovar_compras') then raise exception 'Sem permissão.'; end if;
  select * into v_pedido from public.pedidos_compra where id = p_pedido for update;
  if not found then raise exception 'Solicitação não encontrada.'; end if;
  if v_pedido.status not in ('aprovado', 'comprado', 'parcial') then
    raise exception 'Só solicitação aprovada gera pedido de compra.';
  end if;

  for v_item in select * from jsonb_array_elements(coalesce(p_itens, '[]'::jsonb)) loop
    update public.pedidos_compra_itens
       set fornecedor_id = nullif(v_item->>'fornecedor_id', '')::bigint
     where id = (v_item->>'id')::bigint and pedido_id = p_pedido and ordem_id is null;
  end loop;

  perform pg_advisory_xact_lock(hashtext('ordens_compra'), v_pedido.loja_codigo);
  for v_forn in
    select distinct i.fornecedor_id, f.nome
      from public.pedidos_compra_itens i join public.fornecedores f on f.id = i.fornecedor_id
     where i.pedido_id = p_pedido and i.ordem_id is null and coalesce(i.qtd_aprovada, 0) > 0
  loop
    select coalesce(max(numero), 0) + 1 into v_numero from public.ordens_compra where loja_codigo = v_pedido.loja_codigo;
    insert into public.ordens_compra (loja_codigo, numero, pedido_id, fornecedor_id, fornecedor_nome, criado_por)
    values (v_pedido.loja_codigo, v_numero, p_pedido, v_forn.fornecedor_id, v_forn.nome, v_nome)
    returning * into v_ordem;

    insert into public.ordens_compra_itens (ordem_id, item_pedido_id, produto_id, produto_codigo, produto_nome, unidade, qtd, observacao)
    select v_ordem.id, i.id, i.produto_id, i.produto_codigo, i.produto_nome, i.unidade, i.qtd_aprovada, i.observacao
      from public.pedidos_compra_itens i
     where i.pedido_id = p_pedido and i.ordem_id is null and coalesce(i.qtd_aprovada, 0) > 0 and i.fornecedor_id = v_forn.fornecedor_id;
    get diagnostics v_n = row_count;

    update public.pedidos_compra_itens set ordem_id = v_ordem.id
     where pedido_id = p_pedido and ordem_id is null and coalesce(qtd_aprovada, 0) > 0 and fornecedor_id = v_forn.fornecedor_id;

    insert into public.ordens_compra_historico (ordem_id, usuario_id, usuario_nome, acao, detalhe)
    values (v_ordem.id, auth.uid(), v_nome, 'gerado', v_n || ' item(ns) da solicitação ' || v_pedido.loja_codigo || '-' || lpad(v_pedido.numero::text, 4, '0'));
    insert into public.pedidos_compra_historico (pedido_id, usuario_id, usuario_nome, acao, detalhe)
    values (p_pedido, auth.uid(), v_nome, 'ordem_gerada', 'PC ' || v_ordem.loja_codigo || '-' || lpad(v_ordem.numero::text, 4, '0') || ' · ' || v_forn.nome);
    return next v_ordem;
  end loop;

  perform public.compras_atualizar_solicitacao(p_pedido);
end $$;

-- Enviado ao fornecedor / cancelado (sem recebimento: os itens voltam para escolher fornecedor).
create or replace function public.compras_ordem_marcar(p_ordem bigint, p_status text, p_detalhe text)
returns public.ordens_compra
language plpgsql security definer set search_path = public
as $$
declare
  v_ordem public.ordens_compra;
  v_nome  text := public.compras_nome_usuario();
begin
  if not public.tem_permissao('aprovar_compras') then raise exception 'Sem permissão.'; end if;
  select * into v_ordem from public.ordens_compra where id = p_ordem for update;
  if not found then raise exception 'Pedido de compra não encontrado.'; end if;

  if p_status = 'enviado' then
    if v_ordem.status <> 'gerado' then raise exception 'Este pedido de compra já foi enviado.'; end if;
    update public.ordens_compra set status = 'enviado', enviado_em = now() where id = p_ordem returning * into v_ordem;
  elsif p_status = 'cancelado' then
    if v_ordem.status not in ('gerado', 'enviado', 'confirmado') then raise exception 'Pedido de compra com recebimento não pode ser cancelado: encerre o saldo.'; end if;
    update public.ordens_compra set status = 'cancelado' where id = p_ordem returning * into v_ordem;
    update public.pedidos_compra_itens set ordem_id = null where ordem_id = p_ordem;
  else
    raise exception 'Situação inválida: %', p_status;
  end if;

  insert into public.ordens_compra_historico (ordem_id, usuario_id, usuario_nome, acao, detalhe)
  values (p_ordem, auth.uid(), v_nome, p_status, nullif(trim(p_detalhe), ''));
  perform public.compras_atualizar_solicitacao(v_ordem.pedido_id);
  return v_ordem;
end $$;

-- Preços confirmados pelo fornecedor (opcional). p_itens = [{"id": ordem_item_id, "preco": 12.5}, ...]
create or replace function public.compras_ordem_confirmar(p_ordem bigint, p_itens jsonb, p_detalhe text)
returns public.ordens_compra
language plpgsql security definer set search_path = public
as $$
declare
  v_ordem public.ordens_compra;
  v_item  jsonb;
  v_nome  text := public.compras_nome_usuario();
begin
  if not public.tem_permissao('aprovar_compras') then raise exception 'Sem permissão.'; end if;
  select * into v_ordem from public.ordens_compra where id = p_ordem for update;
  if not found then raise exception 'Pedido de compra não encontrado.'; end if;
  if v_ordem.status in ('cancelado') then raise exception 'Pedido de compra cancelado.'; end if;
  for v_item in select * from jsonb_array_elements(coalesce(p_itens, '[]'::jsonb)) loop
    if exists (select 1 from public.ordens_compra_itens where id = (v_item->>'id')::bigint and ordem_id = p_ordem) then
      if nullif(v_item->>'preco', '') is null then
        delete from public.compras_precos_ordem where ordem_item_id = (v_item->>'id')::bigint;
      else
        insert into public.compras_precos_ordem (ordem_item_id, preco) values ((v_item->>'id')::bigint, (v_item->>'preco')::numeric)
        on conflict (ordem_item_id) do update set preco = excluded.preco;
      end if;
    end if;
  end loop;
  if v_ordem.status in ('gerado', 'enviado') then
    update public.ordens_compra set status = 'confirmado', confirmado_em = now(), enviado_em = coalesce(enviado_em, now())
     where id = p_ordem returning * into v_ordem;
  end if;
  insert into public.ordens_compra_historico (ordem_id, usuario_id, usuario_nome, acao, detalhe)
  values (p_ordem, auth.uid(), v_nome, 'confirmado', nullif(trim(p_detalhe), ''));
  return v_ordem;
end $$;

-- Recebimento na loja (ou pelo gestor). p_itens = [{"id": ordem_item_id, "qtd": 10}, ...]
create or replace function public.compras_receber(p_ordem bigint, p_nf text, p_nf_data date, p_obs text, p_itens jsonb)
returns public.recebimentos_compra
language plpgsql security definer set search_path = public
as $$
declare
  v_ordem public.ordens_compra;
  v_receb public.recebimentos_compra;
  v_item  jsonb;
  v_qtd   numeric;
  v_nome  text := public.compras_nome_usuario();
  v_n     integer := 0;
  v_dif   text := '';
  v_oi    public.ordens_compra_itens;
begin
  select * into v_ordem from public.ordens_compra where id = p_ordem for update;
  if not found then raise exception 'Pedido de compra não encontrado.'; end if;
  if not (public.tem_permissao('aprovar_compras')
          or (public.tem_permissao('solicitar_compras') and public.compras_pode_loja(v_ordem.loja_codigo))) then
    raise exception 'Sem permissão para receber nesta loja.';
  end if;
  if v_ordem.status not in ('gerado', 'enviado', 'confirmado', 'parcial') then
    raise exception 'Este pedido de compra está %.', v_ordem.status;
  end if;

  insert into public.recebimentos_compra (ordem_id, nf_numero, nf_data, observacao, recebido_por)
  values (p_ordem, nullif(trim(p_nf), ''), p_nf_data, nullif(trim(p_obs), ''), v_nome)
  returning * into v_receb;

  for v_item in select * from jsonb_array_elements(coalesce(p_itens, '[]'::jsonb)) loop
    v_qtd := nullif(v_item->>'qtd', '')::numeric;
    if v_qtd is null or v_qtd = 0 then continue; end if;
    if v_qtd < 0 then raise exception 'Quantidade recebida inválida.'; end if;
    select * into v_oi from public.ordens_compra_itens where id = (v_item->>'id')::bigint and ordem_id = p_ordem for update;
    if not found then continue; end if;
    insert into public.recebimentos_compra_itens (recebimento_id, ordem_item_id, qtd) values (v_receb.id, v_oi.id, v_qtd);
    update public.ordens_compra_itens set qtd_recebida = qtd_recebida + v_qtd where id = v_oi.id;
    if v_oi.qtd_recebida + v_qtd > v_oi.qtd then v_dif := v_dif || v_oi.produto_nome || ' veio a mais; '; end if;
    v_n := v_n + 1;
  end loop;
  if v_n = 0 then raise exception 'Informe a quantidade recebida de pelo menos um item.'; end if;

  update public.ordens_compra set
    status = case when exists (select 1 from public.ordens_compra_itens
                                where ordem_id = p_ordem and not encerrado and qtd_recebida < qtd)
                  then 'parcial' else 'recebido' end,
    recebido_em = now(), enviado_em = coalesce(enviado_em, now())
  where id = p_ordem returning * into v_ordem;

  insert into public.ordens_compra_historico (ordem_id, usuario_id, usuario_nome, acao, detalhe)
  values (p_ordem, auth.uid(), v_nome, case when v_ordem.status = 'recebido' then 'recebido' else 'recebido_parcial' end,
          concat_ws(' · ', 'NF ' || nullif(trim(p_nf), ''), nullif(v_dif, ''), nullif(trim(p_obs), '')));
  perform public.compras_atualizar_solicitacao(v_ordem.pedido_id);
  return v_receb;
end $$;

-- Valores da nota (gestor). p_itens = [{"id": receb_item_id, "preco": 12.5}, ...]
create or replace function public.compras_lancar_nf(p_recebimento bigint, p_frete numeric, p_desconto numeric, p_itens jsonb)
returns public.compras_nf_valores
language plpgsql security definer set search_path = public
as $$
declare
  v_receb public.recebimentos_compra;
  v_item  jsonb;
  v_val   public.compras_nf_valores;
  v_soma  numeric;
  v_nome  text := public.compras_nome_usuario();
begin
  if not public.tem_permissao('aprovar_compras') then raise exception 'Sem permissão.'; end if;
  select * into v_receb from public.recebimentos_compra where id = p_recebimento;
  if not found then raise exception 'Recebimento não encontrado.'; end if;
  for v_item in select * from jsonb_array_elements(coalesce(p_itens, '[]'::jsonb)) loop
    if not exists (select 1 from public.recebimentos_compra_itens where id = (v_item->>'id')::bigint and recebimento_id = p_recebimento) then continue; end if;
    if nullif(v_item->>'preco', '') is null then raise exception 'Informe o preço de todos os itens da nota.'; end if;
    insert into public.compras_precos_nf (receb_item_id, preco) values ((v_item->>'id')::bigint, (v_item->>'preco')::numeric)
    on conflict (receb_item_id) do update set preco = excluded.preco;
  end loop;
  select coalesce(sum(ri.qtd * pn.preco), 0) into v_soma
    from public.recebimentos_compra_itens ri join public.compras_precos_nf pn on pn.receb_item_id = ri.id
   where ri.recebimento_id = p_recebimento;
  insert into public.compras_nf_valores (recebimento_id, frete, desconto, total, lancado_por, lancado_em)
  values (p_recebimento, coalesce(p_frete, 0), coalesce(p_desconto, 0), v_soma + coalesce(p_frete, 0) - coalesce(p_desconto, 0), v_nome, now())
  on conflict (recebimento_id) do update set frete = excluded.frete, desconto = excluded.desconto, total = excluded.total,
     lancado_por = excluded.lancado_por, lancado_em = excluded.lancado_em
  returning * into v_val;
  insert into public.ordens_compra_historico (ordem_id, usuario_id, usuario_nome, acao, detalhe)
  values (v_receb.ordem_id, auth.uid(), v_nome, 'valores_nf', concat_ws(' · ', 'NF ' || v_receb.nf_numero, 'total R$ ' || to_char(v_val.total, 'FM999G999G990D00')));
  return v_val;
end $$;

-- Encerra o saldo que não vai ser entregue (gestor). Sem nada recebido, o pedido é cancelado
-- e os itens voltam para escolher outro fornecedor.
create or replace function public.compras_ordem_encerrar(p_ordem bigint, p_motivo text)
returns public.ordens_compra
language plpgsql security definer set search_path = public
as $$
declare
  v_ordem public.ordens_compra;
  v_nome  text := public.compras_nome_usuario();
begin
  if not public.tem_permissao('aprovar_compras') then raise exception 'Sem permissão.'; end if;
  if coalesce(trim(p_motivo), '') = '' then raise exception 'Informe o motivo.'; end if;
  select * into v_ordem from public.ordens_compra where id = p_ordem for update;
  if not found then raise exception 'Pedido de compra não encontrado.'; end if;
  if v_ordem.status <> 'parcial' then raise exception 'Só pedido de compra recebido parcialmente tem saldo a encerrar.'; end if;
  update public.ordens_compra_itens set encerrado = true where ordem_id = p_ordem and qtd_recebida < qtd;
  update public.ordens_compra set status = 'recebido' where id = p_ordem returning * into v_ordem;
  insert into public.ordens_compra_historico (ordem_id, usuario_id, usuario_nome, acao, detalhe)
  values (p_ordem, auth.uid(), v_nome, 'saldo_encerrado', trim(p_motivo));
  perform public.compras_atualizar_solicitacao(v_ordem.pedido_id);
  return v_ordem;
end $$;

revoke all on function public.compras_atualizar_solicitacao(bigint) from public, anon, authenticated;
revoke all on function public.compras_gerar_ordens(bigint, jsonb) from public, anon;
revoke all on function public.compras_ordem_marcar(bigint, text, text) from public, anon;
revoke all on function public.compras_ordem_confirmar(bigint, jsonb, text) from public, anon;
revoke all on function public.compras_receber(bigint, text, date, text, jsonb) from public, anon;
revoke all on function public.compras_lancar_nf(bigint, numeric, numeric, jsonb) from public, anon;
revoke all on function public.compras_ordem_encerrar(bigint, text) from public, anon;
grant execute on function public.compras_decidir(bigint, boolean, text, jsonb) to authenticated;
grant execute on function public.compras_gerar_ordens(bigint, jsonb) to authenticated;
grant execute on function public.compras_ordem_marcar(bigint, text, text) to authenticated;
grant execute on function public.compras_ordem_confirmar(bigint, jsonb, text) to authenticated;
grant execute on function public.compras_receber(bigint, text, date, text, jsonb) to authenticated;
grant execute on function public.compras_lancar_nf(bigint, numeric, numeric, jsonb) to authenticated;
grant execute on function public.compras_ordem_encerrar(bigint, text) to authenticated;

-- Conferência
select 'fornecedores' as tabela, count(*) from public.fornecedores
union all select 'ordens_compra', count(*) from public.ordens_compra
union all select 'solicitações', count(*) from public.pedidos_compra;
