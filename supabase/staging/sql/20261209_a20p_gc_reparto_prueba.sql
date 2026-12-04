-- supabase/staging/sql/20261209_a20p_gc_reparto_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261209T1600 (A20p), con \i dentro de la transacción y ROLLBACK: staging no cambia.
--   1. La 1600: el plan y «Preparar» reparten el cobro con «:reparto», y se pueden llamar.
--   2. La vuelta atrás: las dos funciones como estaban.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA A20p: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
\i supabase/migrations/20261209T1600_a20p_gc_reparto.sql
do $$
declare
  v_plan text := (select prosrc from pg_proc where oid = 'public._conta_gc_asientos_plan(uuid,date)'::regprocedure);
  v_prep text := (select prosrc from pg_proc where oid = 'public.conta_gc_asientos_preparar(uuid,date,text)'::regprocedure);
  v_n int;
begin
  if strpos(v_plan, 'v_x.gc_id || '':reparto''') = 0 or strpos(v_plan, 'from public.conta_gc_devolucion d') = 0 then
    raise exception 'PRUEBA A20p · 1: el plan no es el de la 1600.'; end if;
  if strpos(v_prep, 'v_x.importe - v_parte') = 0 or strpos(v_prep, 'Cobro devuelto por GoCardless, sin factura') = 0 then
    raise exception 'PRUEBA A20p · 1: «Preparar» no es el de la 1600.'; end if;
  select count(*) into v_n from public._conta_gc_asientos_plan('aaaaaaaa-0000-4000-8000-00000000a201', date '2026-11-01');
  if v_n <> 0 then raise exception 'PRUEBA A20p · 1: una empresa que no existe da % filas.', v_n; end if;
  raise notice 'PRUEBA A20p · 1: el plan y «Preparar» reparten, y se pueden llamar. OK';
end $$;
\i supabase/vuelta-atras/20261209T1600_a20p_gc_reparto.down.sql
do $$ begin
  if strpos((select prosrc from pg_proc where oid = 'public._conta_gc_asientos_plan(uuid,date)'::regprocedure), ':reparto') > 0 then
    raise exception 'PRUEBA A20p · 2: el plan sigue repartiendo.'; end if;
  if strpos((select prosrc from pg_proc where oid = 'public.conta_gc_asientos_preparar(uuid,date,text)'::regprocedure), 'v_parte') > 0 then
    raise exception 'PRUEBA A20p · 2: «Preparar» sigue repartiendo.'; end if;
  raise notice 'PRUEBA A20p · 2: la vuelta atrás lo deja como estaba. OK';
end $$;
rollback;
