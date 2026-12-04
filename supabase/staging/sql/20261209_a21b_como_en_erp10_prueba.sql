-- supabase/staging/sql/20261209_a21b_como_en_erp10_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261209T2100 (A21b), con \i dentro de la transacción y ROLLBACK: staging no cambia.
--   1. La 2100: los ajustes nuevos, las cinco funciones con su cambio y la de cambiar la cuenta, que no deja si no existe.
--   2. La vuelta atrás: todo como estaba.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA A21b: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
\i supabase/migrations/20261209T2100_a21b_como_en_erp10.sql
do $$
declare v_ok boolean := false;
begin
  if not exists (select 1 from information_schema.columns where table_name = 'conta_erp10_salida_empresa' and column_name = 'series_erp10') then raise exception 'PRUEBA A21b · 1: falta series_erp10.'; end if;
  if not exists (select 1 from information_schema.columns where table_name = 'conta_gestoria_ajustes' and column_name = 'cuenta_ingresos_por_serie') then raise exception 'PRUEBA A21b · 1: falta cuenta_ingresos_por_serie.'; end if;
  if strpos(pg_get_functiondef('public.conta_erp10_emitidas_por_salir(uuid,date)'::regprocedure), $a$series_erp10->'emitidas'$a$) = 0 then raise exception 'PRUEBA A21b · 1: emitidas sin su serie de ERP10.'; end if;
  if strpos(pg_get_functiondef('public.conta_erp10_asientos_por_salir(uuid,date)'::regprocedure), 'serieErp10') = 0 then raise exception 'PRUEBA A21b · 1: asientos sin su serie de ERP10.'; end if;
  if strpos(pg_get_functiondef('public.conta_qbo_emitir(uuid,text,text,jsonb,jsonb,boolean,text)'::regprocedure), 'cuenta_ingresos_por_serie') = 0 then raise exception 'PRUEBA A21b · 1: emitir sin el ingreso de su serie.'; end if;
  if strpos(pg_get_functiondef('public.journal_line_inalterable()'::regprocedure), 'conta.cuenta_cambio') = 0 then raise exception 'PRUEBA A21b · 1: journal_line_inalterable sin la excepción.'; end if;
  if strpos(pg_get_functiondef('public.customer_invoice_line_inalterable()'::regprocedure), 'conta.cuenta_cambio') = 0 then raise exception 'PRUEBA A21b · 1: customer_invoice_line_inalterable sin la excepción.'; end if;
  begin
    perform public._conta_factura_cuenta_ingreso_cambiar('aaaaaaaa-0000-4000-8000-00000000a201', '70500000', '70500001', 'prueba', 'prueba');
  exception when sqlstate 'P0002' then v_ok := true;
  end;
  if not v_ok then raise exception 'PRUEBA A21b · 1: cambiar la cuenta de una factura que no existe no para.'; end if;
  raise notice 'PRUEBA A21b · 1: ajustes, funciones y cambio de cuenta de la 2100. OK';
end $$;
\i supabase/vuelta-atras/20261209T2100_a21b_como_en_erp10.down.sql
do $$ begin
  if exists (select 1 from information_schema.columns where table_name = 'conta_erp10_salida_empresa' and column_name = 'series_erp10') then raise exception 'PRUEBA A21b · 2: sigue series_erp10.'; end if;
  if strpos(pg_get_functiondef('public.journal_line_inalterable()'::regprocedure), 'conta.cuenta_cambio') > 0 then raise exception 'PRUEBA A21b · 2: sigue la excepción.'; end if;
  if strpos(pg_get_functiondef('public.conta_qbo_emitir(uuid,text,text,jsonb,jsonb,boolean,text)'::regprocedure), 'cuenta_ingresos_por_serie') > 0 then raise exception 'PRUEBA A21b · 2: emitir sigue cambiado.'; end if;
  raise notice 'PRUEBA A21b · 2: la vuelta atrás lo deja como estaba. OK';
end $$;
rollback;
