-- supabase/staging/sql/20261216_cie1_bloqueo_por_presentado_prueba.sql
--
-- SOLO STAGING. Prueba del CIE1 (20261216T1400_7sc82h_cie1_bloqueo_por_presentado), que el ensayo pone delante en la misma
-- sesión (detrás de la 1045 del M130). Todo en una transacción con ROLLBACK. Empresa de la gestoría de ejemplo, datos
-- inventados (T11). Lo que cambia: conta_modelo_traer_erp10 bloquea los meses hasta el último trimestre traído de cada año.
--   1. Traer el 1T y el 3T presentados de 2026: queda bloqueado de enero a septiembre (9 meses) y el texto lo dice.
--   2. Volver a traer lo mismo: no bloquea nada más.
--   3. Un 130 sin presentar no bloquea; uno de 2025 bloquea 2025 y no toca 2026.
--   4. Reabrir el último (septiembre) con motivo: se puede; sin motivo, no.
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CIE1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if position('CIE1' in pg_get_functiondef('public.conta_modelo_traer_erp10(uuid,jsonb,text)'::regprocedure)) = 0 then
    raise exception 'PRUEBA CIE1 · 0: falta la 20261216T1400 delante.';
  end if;
end $$;
set local statement_timeout = '60s';
create temp table cie1_c on commit drop as select (select jsonb_object_agg(lpad(i::text, 2, '0'), case when i in (1, 4, 7) then 100 else 0 end) from generate_series(1, 19) i) c;
grant all on cie1_c to authenticated, service_role;

do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
begin
  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (emp, a, 'directa_simplificada')
  on conflict (company_id) do update set tax_regime = 'directa_simplificada';
  delete from public.fiscal_period_lock where company_id = emp and month >= '2025-01-01' and month < '2027-01-01';
  delete from public.conta_modelo_fraccionado where company_id = emp;
  if not exists (select 1 from public.fiscal_year where company_id = emp and starts_on <= '2026-01-01' and ends_on >= '2026-12-31') then
    insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on) values (a, emp, '2026', '2026-01-01', '2026-12-31');
  end if;
  if not exists (select 1 from public.fiscal_year where company_id = emp and starts_on <= '2025-01-01' and ends_on >= '2025-12-31') then
    insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on) values (a, emp, '2025', '2025-01-01', '2025-12-31');
  end if;
end $$;
set constraints all immediate;
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);

-- 1 · Traer el 1T y el 3T de 2026: enero a septiembre
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; r jsonb;
begin
  r := public.conta_modelo_traer_erp10(emp, jsonb_build_array(
    jsonb_build_object('ejercicio', 2026, 'trimestre', 1, 'casillas', (select c from cie1_c), 'presentado_el', '2026-04-10', 'justificante', '1300000000011', 'csv', 'CIE1CSV000000001'),
    jsonb_build_object('ejercicio', 2026, 'trimestre', 3, 'casillas', (select c from cie1_c), 'presentado_el', '2026-10-09', 'justificante', '1300000000033', 'csv', 'CIE1CSV000000003')), 'ERP10 de ejemplo');
  if (r ->> 'traidos')::int <> 2 or (r ->> 'bloqueados')::int <> 9 or position('9 meses bloqueados' in r ->> 'texto') = 0 then raise exception 'PRUEBA CIE1 · 1: %', r; end if;
  if (select count(*) from public.fiscal_period_lock where company_id = emp and reopened_at is null and month between '2026-01-01' and '2026-09-01') <> 9
     or exists (select 1 from public.fiscal_period_lock where company_id = emp and reopened_at is null and month >= '2026-10-01') then
    raise exception 'PRUEBA CIE1 · 1: los meses bloqueados no son enero a septiembre';
  end if;
end $$;

-- 2 · Otra vez: nada más
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; r jsonb;
begin
  r := public.conta_modelo_traer_erp10(emp, jsonb_build_array(
    jsonb_build_object('ejercicio', 2026, 'trimestre', 3, 'casillas', (select c from cie1_c), 'presentado_el', '2026-10-09', 'justificante', '1300000000033', 'csv', 'CIE1CSV000000003')), null);
  if (r ->> 'bloqueados')::int <> 0 then raise exception 'PRUEBA CIE1 · 2: %', r; end if;
end $$;

-- 3 · Sin presentar no bloquea; uno de 2025 solo bloquea 2025
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; r jsonb;
begin
  r := public.conta_modelo_traer_erp10(emp, jsonb_build_array(
    jsonb_build_object('ejercicio', 2026, 'trimestre', 4, 'casillas', (select c from cie1_c), 'presentado_el', null),
    jsonb_build_object('ejercicio', 2025, 'trimestre', 2, 'casillas', (select c from cie1_c), 'presentado_el', '2025-07-10')), null);
  if (r ->> 'bloqueados')::int <> 6 or (r ->> 'sin_presentar')::int <> 1 then raise exception 'PRUEBA CIE1 · 3: %', r; end if;
  if exists (select 1 from public.fiscal_period_lock where company_id = emp and reopened_at is null and month >= '2026-10-01') then raise exception 'PRUEBA CIE1 · 3: bloquea el 4T sin presentar'; end if;
end $$;

-- 4 · Desbloquear: el último, con motivo
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
begin
  begin perform public.conta_reabrir_mes(emp, '2026-09-01', ''); raise exception 'PRUEBA CIE1 · 4: reabre sin motivo';
  exception when sqlstate '23514' then null; end;
  perform public.conta_reabrir_mes(emp, '2026-09-01', 'PRUEBA CIE1: corregir una factura');
  if exists (select 1 from public.fiscal_period_lock where company_id = emp and reopened_at is null and month = '2026-09-01') then raise exception 'PRUEBA CIE1 · 4: no reabre septiembre'; end if;
end $$;
rollback;
