-- =====================================================================
-- 17 · Catálogo de compras: código sequencial automático
--
-- Rodar uma vez no SQL Editor do Supabase (pode rodar de novo sem problema).
--
-- * Produto novo ganha o próximo número (1, 2, 3...) sozinho; ninguém digita.
-- * Códigos já existentes (ex.: EST-001) continuam valendo; os pedidos antigos
--   guardam o código e o nome do produto, então nada muda neles.
-- * A sequência começa depois do maior código numérico que já existir.
-- =====================================================================

create sequence if not exists public.produtos_compra_codigo_seq;

select setval('public.produtos_compra_codigo_seq',
  coalesce((select max(codigo::bigint) from public.produtos_compra where codigo ~ '^[0-9]+$'), 0) + 1,
  false);

alter table public.produtos_compra
  alter column codigo set default (nextval('public.produtos_compra_codigo_seq'))::text;

-- quem inclui produto (gestor, pela tela) precisa usar a sequência
grant usage, select on sequence public.produtos_compra_codigo_seq to authenticated;

-- OPCIONAL: renumerar os produtos atuais com código não numérico (ex.: EST-001 → 1).
-- Os pedidos antigos continuam mostrando o código antigo. Tire os "--" para rodar.
-- update public.produtos_compra
--    set codigo = (nextval('public.produtos_compra_codigo_seq'))::text
--  where codigo !~ '^[0-9]+$';
