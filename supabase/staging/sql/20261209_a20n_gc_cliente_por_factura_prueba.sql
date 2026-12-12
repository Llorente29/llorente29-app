-- supabase/staging/sql/20261209_a20n_gc_cliente_por_factura_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261209T1400 (A20n), con \i dentro de la transacción y ROLLBACK: staging no cambia.
--   1. La 1400: el plan busca el cliente por la factura del cobro (conta_gc_cobro_factura) antes que por el cliente de
--      GoCardless, con la misma firma, y se puede llamar.
--   2. La vuelta atrás: el plan, como estaba (sin buscar por la factura).

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA A20n: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
\i supabase/migrations/20261209T1400_a20n_gc_cliente_por_factura.sql
do $$
declare v_src text := (select prosrc from pg_proc where oid = 'public._conta_gc_asientos_plan(uuid,date)'::regprocedure); v_n int;
begin
  if strpos(v_src, 'conta_gc_cobro_factura') = 0 or strpos(v_src, 'coalesce(fi.party_id, k.party_id)') = 0 then
    raise exception 'PRUEBA A20n · 1: el plan no busca el cliente por la factura.'; end if;
  select count(*) into v_n from public._conta_gc_asientos_plan('aaaaaaaa-0000-4000-8000-00000000a201', date '2026-11-01');
  if v_n <> 0 then raise exception 'PRUEBA A20n · 1: una empresa que no existe da % filas.', v_n; end if;
  raise notice 'PRUEBA A20n · 1: el plan busca el cliente por la factura del cobro y se puede llamar. OK';
end $$;
\i supabase/vuelta-atras/20261209T1400_a20n_gc_cliente_por_factura.down.sql
do $$ begin
  if strpos((select prosrc from pg_proc where oid = 'public._conta_gc_asientos_plan(uuid,date)'::regprocedure), 'coalesce(fi.party_id, k.party_id)') > 0 then
    raise exception 'PRUEBA A20n · 2: después de la vuelta atrás, el plan sigue buscando por la factura.'; end if;
  raise notice 'PRUEBA A20n · 2: la vuelta atrás lo deja como estaba. OK';
end $$;
rollback;
