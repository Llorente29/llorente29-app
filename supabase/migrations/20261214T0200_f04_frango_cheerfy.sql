-- supabase/migrations/20261214T0200_f04_frango_cheerfy.sql
--
-- F04 · FRANGO TAKEAWAY: las ventas de Cheerfy, aparte de las del local. Julio, 07/12: «si me parece bien tu
-- organizacion» (la 705 de ERP10 por canal; Cheerfy en su propia subcuenta 70500001 Ingresos Cheerfy; la 70500000,
-- solo el local). Cambia FILAS. Va detrás de la F03 (sus funciones).
--
--   1. La subcuenta 70500001 Ingresos Cheerfy (en ERP10 no está: se da de alta allí también).
--   2. Cheerfy, a la 70500001 (antes, la 70500000 con el local).
--   3. Las facturas del día de octubre de 2026 rehechas con _conta_tpv_ventas_canal_rehacer (F03): solo cambian los
--      días con ventas de Cheerfy; respaldo en conta_tpv_ventas_rehecha (motivo «F04 · …») y la cadena de huellas
--      vuelta a encadenar. El IVA, el cobro y los totales no cambian.
--
-- Para si FRANGO no está como lo dejó la F03. En staging no hace nada (FRANGO no está).
-- Vuelta atrás: supabase/vuelta-atras/20261214T0200_f04_frango_cheerfy.down.sql

do $$
declare
  v_company constant uuid := 'bd73d3ae-2a43-4896-a70a-73f92b62c065';
  v_cuenta uuid; v_plan text; v_id uuid; v_r jsonb;
begin
  select account_id into v_cuenta from public.company where id = v_company;
  if v_cuenta is null then raise notice 'F04 · FRANGO no está en esta base: no se hace nada.'; return; end if;
  if (select company_account_id from public.conta_tpv_canal_cuenta where company_id = v_company and canal = 'Cheerfy')
     is distinct from (select id from public.company_account where company_id = v_company and code = '70500000') then
    raise exception 'F04 · FRANGO: Cheerfy no está en la 70500000, como lo dejó la F03.';
  end if;
  if exists (select 1 from public.company_account where company_id = v_company and code = '70500001') then
    raise exception 'F04 · FRANGO ya tiene una 70500001.';
  end if;
  select plan into v_plan from public.company_account where company_id = v_company and code = '70500000';

  insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source, created_by_name)
  values (v_cuenta, v_company, v_plan, '70500001', '705', 'Ingresos Cheerfy', 'own', 'manual', 'Julio (tanda F04)')
  returning id into v_id;

  perform public._conta_tpv_canal_cuenta_valida(v_company, v_id, 'Cheerfy');
  update public.conta_tpv_canal_cuenta set company_account_id = v_id, created_by_name = 'Julio (tanda F04)'
   where company_id = v_company and canal = 'Cheerfy';

  v_r := public._conta_tpv_ventas_canal_rehacer(v_company, date '2026-10-01', date '2026-10-31',
           'F04 · las ventas de Cheerfy a su 70500001, aparte del local (Julio, 07/12: «si me parece bien tu organizacion»)', 'Julio (tanda F04)');
  if (v_r ->> 'asientos')::int < 1 then
    raise exception 'F04 · octubre: no se rehace ningún día (%).', v_r;
  end if;
  raise notice 'F04 · FRANGO: 70500001 Ingresos Cheerfy; octubre: %.', v_r;
end $$;
