-- supabase/staging/sql/20261226_w8i3b8_frango_just_eat_prueba.sql
--
-- SOLO STAGING (y una base local). Prueba de la 20261226T2300 de w8i3b8, en ROLLBACK. Son datos de producción: aquí se comprueba que, sin la empresa de
-- Frango, no hace nada, dos veces. Los importes, las cuentas y las guardas los mira el ensayo de producción.
-- sin usuario: la migración es de datos y su tabla de registro no la lee ningún usuario.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.company where id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065') then raise exception 'PRUEBA w8i3b8: esta base tiene la empresa de Frango. No se toca nada.'; end if;
end $$;
create temp table w8_antes as select (select count(*) from public.journal_entry) as j, (select count(*) from public.supplier_invoice) as i;
\i supabase/migrations/20261226T2300_w8i3b8_frango_just_eat_noviembre.sql
\i supabase/migrations/20261226T2300_w8i3b8_frango_just_eat_noviembre.sql
do $$
begin
  if exists (select 1 from w8_antes where j <> (select count(*) from public.journal_entry) or i <> (select count(*) from public.supplier_invoice)) then
    raise exception 'PRUEBA w8i3b8: sin la empresa de Frango ha tocado algo.';
  end if;
  if has_table_privilege('authenticated', 'public.conta_respaldo_w8i3b8_justeat', 'select') or has_table_privilege('anon', 'public.conta_respaldo_w8i3b8_justeat', 'select') then
    raise exception 'PRUEBA w8i3b8: el registro lo puede leer un usuario.';
  end if;
  raise notice 'PRUEBA w8i3b8 · OK';
end $$;
rollback;
