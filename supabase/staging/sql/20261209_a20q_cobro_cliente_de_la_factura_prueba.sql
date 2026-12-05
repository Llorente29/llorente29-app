-- supabase/staging/sql/20261209_a20q_cobro_cliente_de_la_factura_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261209T1700 (A20q), con \i dentro de la transacción y ROLLBACK: staging no cambia.
--   1. La 1700: el plan de los cobros busca el cliente en la factura de Cegid que paga, y se puede llamar.
--   2. La vuelta atrás: el plan, como estaba.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA A20q: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
\i supabase/migrations/20261209T1700_a20q_cobro_cliente_de_la_factura.sql
do $$
declare v_n int;
begin
  if strpos((select prosrc from pg_proc where oid = 'public._conta_x36_cobros_plan(uuid,date)'::regprocedure), 'join public.conta_cegid_factura f on f.company_id = p_company and f.ejercicio') = 0 then
    raise exception 'PRUEBA A20q · 1: el plan no busca el cliente en la factura de Cegid.'; end if;
  select count(*) into v_n from public._conta_x36_cobros_plan('aaaaaaaa-0000-4000-8000-00000000a201', date '2026-10-01');
  if v_n <> 0 then raise exception 'PRUEBA A20q · 1: antes de noviembre da % filas.', v_n; end if;
  raise notice 'PRUEBA A20q · 1: el plan busca el cliente en la factura de Cegid y se puede llamar. OK';
end $$;
\i supabase/vuelta-atras/20261209T1700_a20q_cobro_cliente_de_la_factura.down.sql
do $$ begin
  if strpos((select prosrc from pg_proc where oid = 'public._conta_x36_cobros_plan(uuid,date)'::regprocedure), 'v_cli int') > 0 then
    raise exception 'PRUEBA A20q · 2: después de la vuelta atrás, el plan sigue igual.'; end if;
  raise notice 'PRUEBA A20q · 2: la vuelta atrás lo deja como estaba. OK';
end $$;
rollback;
