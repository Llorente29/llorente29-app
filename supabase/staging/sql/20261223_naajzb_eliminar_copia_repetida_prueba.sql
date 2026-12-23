-- supabase/staging/sql/20261223_naajzb_eliminar_copia_repetida_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261223T2130, con \i dentro de la transacción y ROLLBACK.
--   1. Sin la copia no hace nada.
--   2. Con una empresa que lleva su identificador pero no lo medido, para, y la empresa sigue entera.
-- Que elimina la de verdad y deja iguales las otras dos lo comprueba el ensayo, contra producción y en ROLLBACK.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA NAAJZB: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;

-- 1 · Sin la copia ─────────────────────────────────────────────────────────
create temp table naajzb on commit drop as
  select (select count(*) from public.company) empresas, (select count(*) from public.journal_entry) asientos, (select count(*) from public.conta_empresa_eliminada) eliminadas;
\i supabase/migrations/20261223T2130_naajzb_eliminar_copia_repetida.sql
do $$ begin
  if (select row(empresas, asientos, eliminadas)::text from naajzb)
     <> row((select count(*) from public.company), (select count(*) from public.journal_entry), (select count(*) from public.conta_empresa_eliminada))::text then
    raise exception 'NAAJZB 1: sin la copia ha cambiado algo';
  end if;
end $$;

-- 2 · No es lo medido: para ────────────────────────────────────────────────
insert into public.accounts (id, name, slug) values ('f4e8032d-510a-4e57-914c-4b67732d8655', 'Cuenta de prueba NAAJZB', 'prueba-naajzb-' || substr(md5(random()::text), 1, 8));
insert into public.company (id, account_id, legal_name, tax_id, is_active)
values ('64cf9874-e138-4a78-bf58-a5c8ee492896', 'f4e8032d-510a-4e57-914c-4b67732d8655', 'COPIA DE PRUEBA NAAJZB, S.L.', 'B99101017', false);
savepoint antes;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261223T2130_naajzb_eliminar_copia_repetida.sql
\set ON_ERROR_STOP 1
\if :ERROR
\else
  \echo 'NAAJZB 2: no ha parado'
  select 1 / 0;
\endif
rollback to savepoint antes;
do $$ begin
  if not exists (select 1 from public.company where id = '64cf9874-e138-4a78-bf58-a5c8ee492896') then raise exception 'NAAJZB 2: la empresa ya no está'; end if;
  raise notice 'NAAJZB · copia repetida: todo bien.';
end $$;
rollback;
