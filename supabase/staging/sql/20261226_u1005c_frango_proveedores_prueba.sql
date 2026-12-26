-- supabase/staging/sql/20261226_u1005c_frango_proveedores_prueba.sql
--
-- SOLO STAGING (y una base local). Prueba de la 20261226T0730 de u1005c, en ROLLBACK. Son datos de producción: aquí se comprueba que, sin la empresa de
-- Frango, no hace nada, dos veces. Los importes, los saldos y las guardas los mira el ensayo de producción.
-- sin usuario: la migración es de datos y su tabla de registro no la lee ningún usuario.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.company where id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065') then raise exception 'PRUEBA u1005c: esta base tiene la empresa de Frango. No se toca nada.'; end if;
end $$;
create temp table u10_antes as select (select count(*) from public.journal_entry) as j, (select count(*) from public.journal_line) as l;
\i supabase/migrations/20261226T0730_u1005c_frango_proveedores_y_retenciones.sql
\i supabase/migrations/20261226T0730_u1005c_frango_proveedores_y_retenciones.sql
do $$
begin
  if exists (select 1 from u10_antes where j <> (select count(*) from public.journal_entry) or l <> (select count(*) from public.journal_line)) then
    raise exception 'PRUEBA u1005c: sin la empresa de Frango ha tocado algo.';
  end if;
  if has_table_privilege('authenticated', 'public.conta_respaldo_u1005c_frango', 'select') or has_table_privilege('anon', 'public.conta_respaldo_u1005c_frango', 'select') then
    raise exception 'PRUEBA u1005c: el registro lo puede leer un usuario.';
  end if;
  raise notice 'PRUEBA u1005c · OK';
end $$;
rollback;
