-- =====================================================================
-- 20 · Permissões separadas: compras, serviços e cadastros
--
-- Rodar uma vez no SQL Editor do Supabase, DEPOIS do 19 (pode rodar de novo).
--
-- Novas permissões no cadastro do usuário:
--   * Solicitar serviços   (pode_solicitar_servicos)   — a loja pede serviços e confirma a conclusão
--   * Aprovar serviços     (pode_aprovar_servicos)     — aprovação, ordens de serviço e valores
--   * Cadastros            (pode_cadastros_solicitacoes) — fornecedores/prestadores, produtos e serviços
-- Solicitar/Aprovar compras passam a valer só para compras.
-- Para ninguém perder acesso: quem solicita compras ganha "Solicitar serviços", quem aprova
-- compras ganha "Aprovar serviços" e "Cadastros" (como já era na prática).
-- =====================================================================

-- 1. Colunas e migração ------------------------------------------------------
alter table public.usuarios add column if not exists pode_solicitar_servicos     boolean not null default false;
alter table public.usuarios add column if not exists pode_aprovar_servicos       boolean not null default false;
alter table public.usuarios add column if not exists pode_cadastros_solicitacoes boolean not null default false;

do $$ begin
  if not exists (select 1 from public.configuracoes_bi where chave = 'migracao_permissoes_20') then
    update public.usuarios set pode_solicitar_servicos = true where pode_solicitar_compras;
    update public.usuarios set pode_aprovar_servicos = true, pode_cadastros_solicitacoes = true where pode_aprovar_compras;
    insert into public.configuracoes_bi (chave, valor) values ('migracao_permissoes_20', '"feito"'::jsonb);
  end if;
exception when undefined_table or undefined_column then
  -- sem configuracoes_bi: migra sempre (só liga, nunca desliga)
  update public.usuarios set pode_solicitar_servicos = true where pode_solicitar_compras;
  update public.usuarios set pode_aprovar_servicos = true, pode_cadastros_solicitacoes = true where pode_aprovar_compras;
end $$;

-- 2. tem_permissao com as novas chaves ----------------------------------------
create or replace function public.tem_permissao(permissao text)
returns boolean
language sql stable security definer set search_path = public
as $$
  select coalesce((
    select ativo and case permissao
      when 'acessar_bi'             then pode_acessar_bi
      when 'gerenciar_usuarios'     then pode_gerenciar_usuarios
      when 'criar_metas'            then pode_criar_metas
      when 'alterar_metas'          then pode_alterar_metas
      when 'excluir_metas'          then pode_excluir_metas
      when 'solicitar_compras'      then pode_solicitar_compras
      when 'aprovar_compras'        then pode_aprovar_compras
      when 'solicitar_servicos'     then pode_solicitar_servicos
      when 'aprovar_servicos'       then pode_aprovar_servicos
      when 'cadastros_solicitacoes' then pode_cadastros_solicitacoes
      when 'solicitacoes'           then pode_solicitar_compras or pode_aprovar_compras or pode_solicitar_servicos
                                         or pode_aprovar_servicos or pode_cadastros_solicitacoes
      when 'aprovar_algum'          then pode_aprovar_compras or pode_aprovar_servicos
      when 'configurar_bi'          then pode_configurar_bi
      when 'conexao_savwin'         then pode_conexao_savwin
      when 'ver_log'                then pode_ver_log
      else false
    end
    from public.usuarios
    where id = auth.uid()
  ), false);
$$;

-- permissão de solicitar/aprovar conforme o tipo (compra ou servico)
create or replace function public.compras_perm(p_acao text, p_tipo text)
returns boolean language sql stable security definer set search_path = public
as $$
  select public.tem_permissao(p_acao || case when p_tipo = 'servico' then '_servicos' else '_compras' end);
$$;
revoke all on function public.compras_perm(text, text) from public, anon;
grant execute on function public.compras_perm(text, text) to authenticated;

-- 3. Segurança das tabelas (RLS) -----------------------------------------------
drop policy if exists "ver catalogo compras"     on public.produtos_compra;
drop policy if exists "incluir catalogo compras" on public.produtos_compra;
drop policy if exists "alterar catalogo compras" on public.produtos_compra;
drop policy if exists "excluir catalogo compras" on public.produtos_compra;
create policy "ver catalogo compras" on public.produtos_compra for select to authenticated
  using (public.tem_permissao('solicitacoes'));
create policy "incluir catalogo compras" on public.produtos_compra for insert to authenticated
  with check (public.tem_permissao('cadastros_solicitacoes'));
create policy "alterar catalogo compras" on public.produtos_compra for update to authenticated
  using (public.tem_permissao('cadastros_solicitacoes')) with check (public.tem_permissao('cadastros_solicitacoes'));
create policy "excluir catalogo compras" on public.produtos_compra for delete to authenticated
  using (public.tem_permissao('cadastros_solicitacoes'));

drop policy if exists "ver fornecedores" on public.fornecedores;
drop policy if exists "gravar fornecedores" on public.fornecedores;
create policy "ver fornecedores" on public.fornecedores for select to authenticated
  using (public.tem_permissao('solicitacoes'));
-- grava quem cuida dos cadastros e quem aprova (o ＋ da aprovação inclui fornecedor)
create policy "gravar fornecedores" on public.fornecedores for all to authenticated
  using (public.tem_permissao('cadastros_solicitacoes') or public.tem_permissao('aprovar_algum'))
  with check (public.tem_permissao('cadastros_solicitacoes') or public.tem_permissao('aprovar_algum'));

drop policy if exists "ver empresa compras" on public.compras_empresa;
drop policy if exists "gravar empresa compras" on public.compras_empresa;
create policy "ver empresa compras" on public.compras_empresa for select to authenticated
  using (public.tem_permissao('solicitacoes'));
create policy "gravar empresa compras" on public.compras_empresa for update to authenticated
  using (public.tem_permissao('cadastros_solicitacoes')) with check (public.tem_permissao('cadastros_solicitacoes'));

drop policy if exists "ver pedidos compra" on public.pedidos_compra;
create policy "ver pedidos compra" on public.pedidos_compra for select to authenticated
  using (public.compras_perm('aprovar', tipo)
         or (public.compras_perm('solicitar', tipo) and public.compras_pode_loja(loja_codigo)));

drop policy if exists "ver ordens compra" on public.ordens_compra;
create policy "ver ordens compra" on public.ordens_compra for select to authenticated
  using (public.compras_perm('aprovar', tipo)
         or (public.compras_perm('solicitar', tipo) and public.compras_pode_loja(loja_codigo)));

drop policy if exists "ver precos ordem" on public.compras_precos_ordem;
create policy "ver precos ordem" on public.compras_precos_ordem for select to authenticated
  using (exists (select 1 from public.ordens_compra_itens oi join public.ordens_compra o on o.id = oi.ordem_id
                  where oi.id = ordem_item_id and public.compras_perm('aprovar', o.tipo)));
drop policy if exists "ver valores nf" on public.compras_nf_valores;
create policy "ver valores nf" on public.compras_nf_valores for select to authenticated
  using (exists (select 1 from public.recebimentos_compra r join public.ordens_compra o on o.id = r.ordem_id
                  where r.id = recebimento_id and public.compras_perm('aprovar', o.tipo)));
drop policy if exists "ver precos nf" on public.compras_precos_nf;
create policy "ver precos nf" on public.compras_precos_nf for select to authenticated
  using (exists (select 1 from public.recebimentos_compra_itens ri join public.recebimentos_compra r on r.id = ri.recebimento_id
                  join public.ordens_compra o on o.id = r.ordem_id
                  where ri.id = receb_item_id and public.compras_perm('aprovar', o.tipo)));

-- 4. Funções: conferem a permissão do tipo (compra ou serviço) --------------------
create or replace function public.compras_minhas_lojas()
returns table (codigo integer, nome text)
language sql stable security definer set search_path = public
as $$
  select l.codigo::integer, l.nome::text
    from public.lojas l
   where l.codigo is not null
     and public.tem_permissao('solicitacoes')
     and public.compras_pode_loja(l.codigo)
   order by l.codigo;
$$;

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
  if not public.compras_perm('solicitar', p_tipo) then
    raise exception 'Sem permissão para solicitar %.', case when p_tipo = 'servico' then 'serviços' else 'compras' end;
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

create or replace function public.compras_decidir(p_pedido bigint, p_aprovar boolean, p_parecer text, p_itens jsonb)
returns public.pedidos_compra
language plpgsql security definer set search_path = public
as $$
declare
  v_pedido public.pedidos_compra;
  v_item   jsonb;
  v_nome   text := public.compras_nome_usuario();
begin
  select * into v_pedido from public.pedidos_compra where id = p_pedido for update;
  if not found then raise exception 'Solicitação não encontrada.'; end if;
  if not public.compras_perm('aprovar', v_pedido.tipo) then raise exception 'Sem permissão para aprovar %.', case when v_pedido.tipo = 'servico' then 'serviços' else 'compras' end; end if;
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

create or replace function public.compras_marcar(p_pedido bigint, p_status text, p_detalhe text)
returns public.pedidos_compra
language plpgsql security definer set search_path = public
as $$
declare
  v_pedido public.pedidos_compra;
  v_nome   text := public.compras_nome_usuario();
  v_gestor boolean;
begin
  select * into v_pedido from public.pedidos_compra where id = p_pedido for update;
  if not found then raise exception 'Pedido não encontrado.'; end if;
  v_gestor := public.compras_perm('aprovar', v_pedido.tipo);

  if p_status = 'comprado' then
    if not v_gestor then raise exception 'Sem permissão.'; end if;
    if v_pedido.status <> 'aprovado' then raise exception 'Só pedido aprovado pode ir para compra.'; end if;
    update public.pedidos_compra set status = 'comprado', comprado_em = now() where id = p_pedido returning * into v_pedido;
  elsif p_status = 'entregue' then
    if not (v_gestor or (public.compras_perm('solicitar', v_pedido.tipo) and public.compras_pode_loja(v_pedido.loja_codigo))) then
      raise exception 'Sem permissão.';
    end if;
    if v_pedido.status <> 'comprado' then raise exception 'Só pedido com compra solicitada pode ser marcado como entregue.'; end if;
    update public.pedidos_compra set status = 'entregue', entregue_em = now() where id = p_pedido returning * into v_pedido;
  elsif p_status = 'cancelado' then
    if v_pedido.solicitante_id <> auth.uid() and not v_gestor then raise exception 'Só quem pediu pode cancelar.'; end if;
    if v_pedido.status <> 'aguardando' then raise exception 'Só pedido aguardando aprovação pode ser cancelado.'; end if;
    update public.pedidos_compra set status = 'cancelado' where id = p_pedido returning * into v_pedido;
  else
    raise exception 'Situação inválida: %', p_status;
  end if;

  insert into public.pedidos_compra_historico (pedido_id, usuario_id, usuario_nome, acao, detalhe)
  values (p_pedido, auth.uid(), v_nome, p_status, nullif(trim(p_detalhe), ''));
  return v_pedido;
end $$;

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
  select * into v_pedido from public.pedidos_compra where id = p_pedido for update;
  if not found then raise exception 'Solicitação não encontrada.'; end if;
  if not public.compras_perm('aprovar', v_pedido.tipo) then raise exception 'Sem permissão para aprovar %.', case when v_pedido.tipo = 'servico' then 'serviços' else 'compras' end; end if;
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

create or replace function public.compras_ordem_marcar(p_ordem bigint, p_status text, p_detalhe text)
returns public.ordens_compra
language plpgsql security definer set search_path = public
as $$
declare
  v_ordem public.ordens_compra;
  v_nome  text := public.compras_nome_usuario();
begin
  select * into v_ordem from public.ordens_compra where id = p_ordem for update;
  if not found then raise exception 'Pedido não encontrado.'; end if;
  if not public.compras_perm('aprovar', v_ordem.tipo) then raise exception 'Sem permissão.'; end if;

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

create or replace function public.compras_ordem_confirmar(p_ordem bigint, p_itens jsonb, p_detalhe text)
returns public.ordens_compra
language plpgsql security definer set search_path = public
as $$
declare
  v_ordem public.ordens_compra;
  v_item  jsonb;
  v_nome  text := public.compras_nome_usuario();
begin
  select * into v_ordem from public.ordens_compra where id = p_ordem for update;
  if not found then raise exception 'Pedido não encontrado.'; end if;
  if not public.compras_perm('aprovar', v_ordem.tipo) then raise exception 'Sem permissão.'; end if;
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
  if not (public.compras_perm('aprovar', v_ordem.tipo)
          or (public.compras_perm('solicitar', v_ordem.tipo) and public.compras_pode_loja(v_ordem.loja_codigo))) then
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
  select * into v_receb from public.recebimentos_compra where id = p_recebimento;
  if not found then raise exception 'Recebimento não encontrado.'; end if;
  if not public.compras_perm('aprovar', (select tipo from public.ordens_compra where id = v_receb.ordem_id)) then raise exception 'Sem permissão.'; end if;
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

create or replace function public.compras_ordem_encerrar(p_ordem bigint, p_motivo text)
returns public.ordens_compra
language plpgsql security definer set search_path = public
as $$
declare
  v_ordem public.ordens_compra;
  v_nome  text := public.compras_nome_usuario();
begin
  if coalesce(trim(p_motivo), '') = '' then raise exception 'Informe o motivo.'; end if;
  select * into v_ordem from public.ordens_compra where id = p_ordem for update;
  if not found then raise exception 'Pedido não encontrado.'; end if;
  if not public.compras_perm('aprovar', v_ordem.tipo) then raise exception 'Sem permissão.'; end if;
  if v_ordem.status <> 'parcial' then raise exception 'Só pedido de compra recebido parcialmente tem saldo a encerrar.'; end if;
  update public.ordens_compra_itens set encerrado = true where ordem_id = p_ordem and qtd_recebida < qtd;
  update public.ordens_compra set status = 'recebido' where id = p_ordem returning * into v_ordem;
  insert into public.ordens_compra_historico (ordem_id, usuario_id, usuario_nome, acao, detalhe)
  values (p_ordem, auth.uid(), v_nome, 'saldo_encerrado', trim(p_motivo));
  perform public.compras_atualizar_solicitacao(v_ordem.pedido_id);
  return v_ordem;
end $$;

-- 5. Conferência -----------------------------------------------------------------
select nome, pode_solicitar_compras as sol_compras, pode_aprovar_compras as apr_compras,
       pode_solicitar_servicos as sol_servicos, pode_aprovar_servicos as apr_servicos,
       pode_cadastros_solicitacoes as cadastros
  from public.usuarios order by nome;
