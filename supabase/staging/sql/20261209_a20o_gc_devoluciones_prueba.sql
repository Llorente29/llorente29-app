-- supabase/staging/sql/20261209_a20o_gc_devoluciones_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261209T1500 (A20o), con \i dentro de la transacción y ROLLBACK: staging no cambia.
--   1. La 1500: la tabla conta_gc_devolucion está; el plan no pide factura a un cobro devuelto y saca la devolución en su
--      día; «Preparar» pone la nota al cobro devuelto sin factura. Las dos se pueden llamar.
--   2. La vuelta atrás: las dos funciones como estaban y la tabla fuera.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA A20o: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
\i supabase/migrations/20261209T1500_a20o_gc_devoluciones.sql
do $$
declare
  v_plan text := (select prosrc from pg_proc where oid = 'public._conta_gc_asientos_plan(uuid,date)'::regprocedure);
  v_prep text := (select prosrc from pg_proc where oid = 'public.conta_gc_asientos_preparar(uuid,date,text)'::regprocedure);
  v_n int;
begin
  if to_regclass('public.conta_gc_devolucion') is null then raise exception 'PRUEBA A20o · 1: falta la tabla conta_gc_devolucion.'; end if;
  if (select count(*) from public.conta_gc_devolucion) <> 0 then raise exception 'PRUEBA A20o · 1: en staging no se mete ninguna devolución.'; end if;
  if strpos(v_plan, 'from public.conta_gc_devolucion d') = 0 or strpos(v_plan, 'v_x.estado <> ''charged_back''') = 0
     or strpos(v_plan, 'coalesce(fi.party_id, k.party_id)') = 0 or strpos(v_plan, '_conta_gc_factura_de_cobro(p_company, v_x.gc_id)') = 0 then
    raise exception 'PRUEBA A20o · 1: el plan no es el de la 1500.'; end if;
  if strpos(v_prep, 'Cobro devuelto por GoCardless, sin factura') = 0 or strpos(v_prep, 'select null::uuid as id') = 0 then
    raise exception 'PRUEBA A20o · 1: «Preparar» no es el de la 1500.'; end if;
  select count(*) into v_n from public._conta_gc_asientos_plan('aaaaaaaa-0000-4000-8000-00000000a201', date '2026-11-01');
  if v_n <> 0 then raise exception 'PRUEBA A20o · 1: una empresa que no existe da % filas.', v_n; end if;
  raise notice 'PRUEBA A20o · 1: tabla, plan y «Preparar» de la 1500, y se pueden llamar. OK';
end $$;
\i supabase/vuelta-atras/20261209T1500_a20o_gc_devoluciones.down.sql
do $$ begin
  if to_regclass('public.conta_gc_devolucion') is not null then raise exception 'PRUEBA A20o · 2: la tabla sigue.'; end if;
  if strpos((select prosrc from pg_proc where oid = 'public._conta_gc_asientos_plan(uuid,date)'::regprocedure), 'conta_gc_devolucion') > 0 then
    raise exception 'PRUEBA A20o · 2: el plan sigue con las devoluciones.'; end if;
  if strpos((select prosrc from pg_proc where oid = 'public.conta_gc_asientos_preparar(uuid,date,text)'::regprocedure), 'Cobro devuelto por GoCardless') > 0 then
    raise exception 'PRUEBA A20o · 2: «Preparar» sigue con la nota.'; end if;
  raise notice 'PRUEBA A20o · 2: la vuelta atrás lo deja como estaba. OK';
end $$;
rollback;
