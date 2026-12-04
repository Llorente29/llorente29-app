-- supabase/staging/sql/20261209_a20r_gc_reparto_nombres_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261209T1800 (A20r), con \i dentro de la transacción y ROLLBACK: staging no cambia.
--   1. La 1800: la factura del reparto se lee con sus alias, y el plan se puede llamar.
--   2. La vuelta atrás: el plan como estaba.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA A20r: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
\i supabase/migrations/20261209T1800_a20r_gc_reparto_nombres.sql
do $$
declare v_n int;
begin
  if strpos((select prosrc from pg_proc where oid = 'public._conta_gc_asientos_plan(uuid,date)'::regprocedure), 'concat_ws(''/'', ci.series_code, ci.number::text)) as numero') = 0 then
    raise exception 'PRUEBA A20r · 1: el plan no lee la factura del reparto con sus alias.'; end if;
  select count(*) into v_n from public._conta_gc_asientos_plan('aaaaaaaa-0000-4000-8000-00000000a201', date '2026-11-01');
  if v_n <> 0 then raise exception 'PRUEBA A20r · 1: una empresa que no existe da % filas.', v_n; end if;
  raise notice 'PRUEBA A20r · 1: la factura del reparto con sus alias, y el plan se puede llamar. OK';
end $$;
\i supabase/vuelta-atras/20261209T1800_a20r_gc_reparto_nombres.down.sql
do $$ begin
  if strpos((select prosrc from pg_proc where oid = 'public._conta_gc_asientos_plan(uuid,date)'::regprocedure), 'A20r') > 0 then
    raise exception 'PRUEBA A20r · 2: después de la vuelta atrás, el plan sigue igual.'; end if;
  raise notice 'PRUEBA A20r · 2: la vuelta atrás lo deja como estaba. OK';
end $$;
rollback;
