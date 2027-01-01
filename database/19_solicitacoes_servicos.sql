-- =====================================================================
-- 19 · Controle de Solicitações: compras + serviços
--
-- Rodar uma vez no SQL Editor do Supabase, DEPOIS do 10, 17 e 18
-- (pode rodar de novo sem problema).
--
-- O controle de serviços usa o mesmo fluxo das compras, nas mesmas tabelas,
-- separado por uma coluna "tipo":
--   * produtos_compra.tipo   = 'produto' | 'servico'   (cadastro de produtos e de serviços)
--   * pedidos_compra.tipo    = 'compra'  | 'servico'   (solicitação de compra ou de serviço)
--   * ordens_compra.tipo     = 'compra'  | 'servico'   (pedido de compra ou ordem de serviço)
-- Fornecedores servem para os dois (fornecedor de mercadoria ou prestador de serviço).
-- Numeração separada por tipo e loja: solicitação de serviço S 518-0001, ordem de serviço OS 518-0001.
-- Permissões: as mesmas de compras (Solicita compras / Aprova compras).
-- Tudo o que já existe fica como tipo compra/produto.
-- =====================================================================

-- 1. Colunas de tipo ---------------------------------------------------------
alter table public.produtos_compra add column if not exists tipo text not null default 'produto';
alter table public.produtos_compra drop constraint if exists produtos_compra_tipo_valido;
alter table public.produtos_compra add constraint produtos_compra_tipo_valido check (tipo in ('produto', 'servico'));

alter table public.pedidos_compra add column if not exists tipo text not null default 'compra';
alter table public.pedidos_compra drop constraint if exists pedidos_compra_tipo_valido;
alter table public.pedidos_compra add constraint pedidos_compra_tipo_valido check (tipo in ('compra', 'servico'));
alter table public.pedidos_compra drop constraint if exists pedidos_compra_numero_unico;
alter table public.pedidos_compra add constraint pedidos_compra_numero_unico unique (tipo, loja_codigo, numero);

alter table public.ordens_compra add column if not exists tipo text not null default 'compra';
alter table public.ordens_compra drop constraint if exists ordens_compra_tipo_valido;
alter table public.ordens_compra add constraint ordens_compra_tipo_valido check (tipo in ('compra', 'servico'));
alter table public.ordens_compra drop constraint if exists ordens_compra_numero_unico;
alter table public.ordens_compra add constraint ordens_compra_numero_unico unique (tipo, loja_codigo, numero);

create index if not exists produtos_compra_tipo_idx on public.produtos_compra (tipo, ativo);
create index if not exists pedidos_compra_tipo_idx on public.pedidos_compra (tipo, status);
create index if not exists ordens_compra_tipo_idx on public.ordens_compra (tipo, status);


-- 2. Enviar solicitação (compra ou serviço) ----------------------------------
create or replace function public.compras_enviar_solicitacao(p_tipo text, p_loja integer, p_observacao text, p_itens jsonb)
returns public.pedidos_compra
language plpgsql security definer set search_path = public
as $$
declare
  v_pedido public.pedidos_compra;
  v_numero integer;
  v_item   jsonb;
  v_prod   public.produtos_compra;
  v_qtd    numeric;
  v_tipo_item text := case when p_tipo = 'servico' then 'servico' else 'produto' end;
begin
  if p_tipo not in ('compra', 'servico') then raise exception 'Tipo de solicitação inválido.'; end if;
  if not public.tem_permissao('solicitar_compras') then
    raise exception 'Sem permissão para fazer solicitações.';
  end if;
  if not public.compras_pode_loja(p_loja) then
    raise exception 'Você não tem acesso à loja %.', p_loja;
  end if;
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then
    raise exception 'Inclua pelo menos um item.';
  end if;

  perform pg_advisory_xact_lock(hashtext('pedidos_compra_' || p_tipo), p_loja);
  select coalesce(max(numero), 0) + 1 into v_numero from public.pedidos_compra where tipo = p_tipo and loja_codigo = p_loja;

  insert into public.pedidos_compra (tipo, loja_codigo, numero, solicitante_id, solicitante_nome, observacao)
  values (p_tipo, p_loja, v_numero, auth.uid(), public.compras_nome_usuario(), nullif(trim(p_observacao), ''))
  returning * into v_pedido;

  for v_item in select * from jsonb_array_elements(p_itens) loop
    select * into v_prod from public.produtos_compra where id = (v_item->>'produto_id')::bigint and ativo and tipo = v_tipo_item;
    if not found then raise exception '% % não existe ou está inativo.', case when p_tipo = 'servico' then 'Serviço' else 'Produto' end, v_item->>'produto_id'; end if;
    v_qtd := (v_item->>'qtd')::numeric;
    if v_qtd is null or v_qtd <= 0 then raise exception 'Quantidade inválida para %.', v_prod.nome; end if;
    insert into public.pedidos_compra_itens (pedido_id, produto_id, produto_codigo, produto_nome, unidade, qtd_solicitada, observacao)
    values (v_pedido.id, v_prod.id, v_prod.codigo, v_prod.nome, v_prod.unidade, v_qtd, nullif(trim(v_item->>'obs'), ''));
  end loop;

  insert into public.pedidos_compra_historico (pedido_id, usuario_id, usuario_nome, acao, detalhe)
  values (v_pedido.id, auth.uid(), v_pedido.solicitante_nome, 'enviado', jsonb_array_length(p_itens) || ' item(ns)');
  return v_pedido;
end $$;

-- a função antiga continua valendo para compras
create or replace function public.compras_enviar_pedido(p_loja integer, p_observacao text, p_itens jsonb)
returns public.pedidos_compra
language sql security definer set search_path = public
as $$ select public.compras_enviar_solicitacao('compra', p_loja, p_observacao, p_itens) $$;

revoke all on function public.compras_enviar_solicitacao(text, integer, text, jsonb) from public, anon;
grant execute on function public.compras_enviar_solicitacao(text, integer, text, jsonb) to authenticated;
grant execute on function public.compras_enviar_pedido(integer, text, jsonb) to authenticated;


-- 3. Gerar pedidos de compra / ordens de serviço (numeração por tipo) -----------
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
  v_sigla  text;
  v_sol    text;
begin
  if not public.tem_permissao('aprovar_compras') then raise exception 'Sem permissão.'; end if;
  select * into v_pedido from public.pedidos_compra where id = p_pedido for update;
  if not found then raise exception 'Solicitação não encontrada.'; end if;
  if v_pedido.status not in ('aprovado', 'comprado', 'parcial') then
    raise exception 'Só solicitação aprovada gera pedido.';
  end if;
  v_sigla := case when v_pedido.tipo = 'servico' then 'OS ' else 'PC ' end;
  v_sol   := case when v_pedido.tipo = 'servico' then 'S ' else '' end || v_pedido.loja_codigo || '-' || lpad(v_pedido.numero::text, 4, '0');

  for v_item in select * from jsonb_array_elements(coalesce(p_itens, '[]'::jsonb)) loop
    update public.pedidos_compra_itens
       set fornecedor_id = nullif(v_item->>'fornecedor_id', '')::bigint
     where id = (v_item->>'id')::bigint and pedido_id = p_pedido and ordem_id is null;
  end loop;

  perform pg_advisory_xact_lock(hashtext('ordens_compra_' || v_pedido.tipo), v_pedido.loja_codigo);
  for v_forn in
    select distinct i.fornecedor_id, f.nome
      from public.pedidos_compra_itens i join public.fornecedores f on f.id = i.fornecedor_id
     where i.pedido_id = p_pedido and i.ordem_id is null and coalesce(i.qtd_aprovada, 0) > 0
  loop
    select coalesce(max(numero), 0) + 1 into v_numero from public.ordens_compra
     where tipo = v_pedido.tipo and loja_codigo = v_pedido.loja_codigo;
    insert into public.ordens_compra (tipo, loja_codigo, numero, pedido_id, fornecedor_id, fornecedor_nome, criado_por)
    values (v_pedido.tipo, v_pedido.loja_codigo, v_numero, p_pedido, v_forn.fornecedor_id, v_forn.nome, v_nome)
    returning * into v_ordem;

    insert into public.ordens_compra_itens (ordem_id, item_pedido_id, produto_id, produto_codigo, produto_nome, unidade, qtd, observacao)
    select v_ordem.id, i.id, i.produto_id, i.produto_codigo, i.produto_nome, i.unidade, i.qtd_aprovada, i.observacao
      from public.pedidos_compra_itens i
     where i.pedido_id = p_pedido and i.ordem_id is null and coalesce(i.qtd_aprovada, 0) > 0 and i.fornecedor_id = v_forn.fornecedor_id;
    get diagnostics v_n = row_count;

    update public.pedidos_compra_itens set ordem_id = v_ordem.id
     where pedido_id = p_pedido and ordem_id is null and coalesce(qtd_aprovada, 0) > 0 and fornecedor_id = v_forn.fornecedor_id;

    insert into public.ordens_compra_historico (ordem_id, usuario_id, usuario_nome, acao, detalhe)
    values (v_ordem.id, auth.uid(), v_nome, 'gerado', v_n || ' item(ns) da solicitação ' || v_sol);
    insert into public.pedidos_compra_historico (pedido_id, usuario_id, usuario_nome, acao, detalhe)
    values (p_pedido, auth.uid(), v_nome, 'ordem_gerada', v_sigla || v_ordem.loja_codigo || '-' || lpad(v_ordem.numero::text, 4, '0') || ' · ' || v_forn.nome);
    return next v_ordem;
  end loop;

  perform public.compras_atualizar_solicitacao(p_pedido);
end $$;


-- 4. Histórico de preços com o tipo (compra ou serviço) ----------------------------
create or replace view public.compras_historico_precos with (security_invoker = true) as
select oi.produto_id, oi.produto_codigo, oi.produto_nome, oi.unidade,
       o.fornecedor_id, o.fornecedor_nome, o.loja_codigo,
       r.nf_numero, coalesce(r.nf_data, r.recebido_em::date) as data,
       ri.qtd, pn.preco, o.tipo
  from public.compras_precos_nf pn
  join public.recebimentos_compra_itens ri on ri.id = pn.receb_item_id
  join public.recebimentos_compra r       on r.id = ri.recebimento_id
  join public.ordens_compra_itens oi      on oi.id = ri.ordem_item_id
  join public.ordens_compra o             on o.id = oi.ordem_id;
grant select on public.compras_historico_precos to authenticated;

-- Conferência
select tipo, count(*) from public.produtos_compra group by tipo
union all select 'solicitações ' || tipo, count(*) from public.pedidos_compra group by tipo;
