-- supabase/staging/sql/20261219_exi1_existencias_prueba.sql
--
-- SOLO STAGING. Prueba de 20261219T1910_exi1_existencias_autonomo, con \i dentro de la transacción y ROLLBACK. Gestoría de ejemplo del núcleo
-- (semillas K02, K04, K05), como su usuario; todo inventado (T11):
--   a · guardar existencias que bajan: la frase dice gasto del 4T; queda una fila con los dos importes;
--   b · guardar otra vez con existencias que suben: reemplaza la fila (una por actividad y año) y la frase dice ingreso;
--   c · con 0 y 0 (o nulos) la fila se quita; con un importe negativo o con tres decimales, se niega;
--   d · una actividad de otra empresa se niega.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA EXI1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;

\i supabase/migrations/20261219T1910_exi1_existencias_autonomo.sql

do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
begin
  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (emp, a, 'directa_simplificada')
  on conflict (company_id) do update set tax_regime = 'directa_simplificada';
  insert into public.company_activity (id, account_id, company_id, kind, cnae_version, description, is_main, erp10_number, vat_regime, income_group, expense_group)
  values ('c0e2ec02-0000-4000-8000-0000000000a1', a, emp, 'business', '2025', 'COMERCIO DE PRUEBA EXI1', not exists (select 1 from public.company_activity where company_id = emp and is_main), null, 'general', '01', '16');
end $$;

select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; act constant uuid := 'c0e2ec02-0000-4000-8000-0000000000a1';
  r jsonb; i numeric; f numeric; n int; ok boolean;
begin
  r := public.conta_estimacion_existencias_poner(emp, act, 2026, 10000, 8000);
  if r->>'texto' not like '%gasto del 4T (grupo 02)%' then raise exception 'PRUEBA EXI1 (a1): %', r; end if;
  select inicial, final into i, f from public.conta_estimacion_existencias where actividad_id = act and ejercicio = 2026;
  if i <> 10000 or f <> 8000 then raise exception 'PRUEBA EXI1 (a2): % %', i, f; end if;

  r := public.conta_estimacion_existencias_poner(emp, act, 2026, 8000, 9500.5);
  if r->>'texto' not like '%ingreso del 4T (grupo 09)%' then raise exception 'PRUEBA EXI1 (b1): %', r; end if;
  select count(*) into n from public.conta_estimacion_existencias where actividad_id = act and ejercicio = 2026 and final = 9500.5;
  if n <> 1 or (select count(*) from public.conta_estimacion_existencias where actividad_id = act) <> 1 then raise exception 'PRUEBA EXI1 (b2): una fila por actividad y año'; end if;

  ok := false; begin perform public.conta_estimacion_existencias_poner(emp, act, 2026, -1, 5); exception when others then ok := true; end;
  if not ok then raise exception 'PRUEBA EXI1 (c1): un importe negativo debía negarse'; end if;
  ok := false; begin perform public.conta_estimacion_existencias_poner(emp, act, 2026, 1.234, 5); exception when others then ok := true; end;
  if not ok then raise exception 'PRUEBA EXI1 (c2): tres decimales debían negarse'; end if;
  ok := false; begin perform public.conta_estimacion_existencias_poner(emp, gen_random_uuid(), 2026, 1, 5); exception when others then ok := true; end;
  if not ok then raise exception 'PRUEBA EXI1 (d): una actividad ajena debía negarse'; end if;

  perform public.conta_estimacion_existencias_poner(emp, act, 2026, null, null);
  if exists (select 1 from public.conta_estimacion_existencias where actividad_id = act) then raise exception 'PRUEBA EXI1 (c3): con 0 y 0 debía quitarse'; end if;
  raise notice 'PRUEBA EXI1: todo bien.';
end $$;
rollback;
