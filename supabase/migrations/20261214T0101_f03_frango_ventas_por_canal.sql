-- supabase/migrations/20261214T0101_f03_frango_ventas_por_canal.sql
--
-- F03 · FRANGO TAKEAWAY: las ventas de cada canal a su 705, como en ERP10 (empresa 1557), y octubre rehecho así.
-- Julio, 07/12: «ok» a la maqueta F03 y «si octubre hay que cambiarlo y hacerlo bien». Va detrás de la 0100 (sus
-- funciones). Plan: claude/plan_frango_erp10_a_sumied_07-12.md (proyecto). Cambia FILAS.
--
--   1. Las subcuentas de ingresos de ERP10 que faltan: 70500002 Ingresos Glovo, 70500003 Ingresos Uber y 70500004
--      Ingresos Just Eat (la 70500000 Prestaciones de servicios ya está).
--   2. La cuenta de ventas de cada canal: local y Cheerfy a la 70500000, Glovo a la 70500002, UberEats a la 70500003 y
--      JustEat a la 70500004.
--   3. Las 31 facturas del día de octubre de 2026, ya validadas, rehechas: sus ventas pasan de la 70000000 a la 705 de
--      su canal (con _conta_tpv_ventas_canal_rehacer: nada salió a ERP10, el IVA del 4T no está presentado; respaldo en
--      conta_tpv_ventas_rehecha y la cadena de huellas vuelta a encadenar). El IVA, el cobro y los totales no cambian.
--
-- Para si FRANGO no está como se dejó la F02. En staging no hace nada (FRANGO no está).
-- Vuelta atrás: supabase/vuelta-atras/20261214T0101_f03_frango_ventas_por_canal.down.sql

do $$
declare
  v_company constant uuid := 'bd73d3ae-2a43-4896-a70a-73f92b62c065';
  v_cuenta uuid; v_plan text; x jsonb; v_id uuid; v_r jsonb; v_altas int := 0;
  v_nuevas constant jsonb := '[{"c": "70500002", "n": "Ingresos Glovo"}, {"c": "70500003", "n": "Ingresos Uber"}, {"c": "70500004", "n": "Ingresos Just Eat"}]';
  v_canales constant jsonb := '{"local": "70500000", "Cheerfy": "70500000", "Glovo": "70500002", "UberEats": "70500003", "JustEat": "70500004"}';
  k text; v text;
begin
  select account_id into v_cuenta from public.company where id = v_company;
  if v_cuenta is null then raise notice 'F03 · FRANGO no está en esta base: no se hace nada.'; return; end if;
  if not exists (select 1 from public.company_account where company_id = v_company and code = '70500000' and template_code = '705' and status is distinct from 'cerrada') then
    raise exception 'F03 · FRANGO no tiene la 70500000 abierta: no está como se dejó.';
  end if;
  select plan into v_plan from public.company_account where company_id = v_company and code = '70500000';

  -- 1 · Las subcuentas de ingresos de ERP10.
  for x in select * from jsonb_array_elements(v_nuevas) loop
    if exists (select 1 from public.company_account where company_id = v_company and code = x ->> 'c') then
      if not exists (select 1 from public.company_account where company_id = v_company and code = x ->> 'c' and template_code = '705') then
        raise exception 'F03 · FRANGO ya tiene una % que no es de la 705.', x ->> 'c';
      end if;
      continue;
    end if;
    insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source, created_by_name)
    values (v_cuenta, v_company, v_plan, x ->> 'c', '705', x ->> 'n', 'own', 'migrated', 'ERP10 (tanda F03)');
    v_altas := v_altas + 1;
  end loop;

  -- 2 · La cuenta de ventas de cada canal.
  for k, v in select * from jsonb_each_text(v_canales) loop
    select id into v_id from public.company_account where company_id = v_company and code = v;
    perform public._conta_tpv_canal_cuenta_valida(v_company, v_id, k);
    insert into public.conta_tpv_canal_cuenta (account_id, company_id, canal, company_account_id, created_by_name)
    values (v_cuenta, v_company, k, v_id, 'Julio (tanda F03)')
    on conflict (company_id, canal) do update set company_account_id = excluded.company_account_id, created_by_name = excluded.created_by_name;
  end loop;

  -- 3 · Octubre, rehecho.
  v_r := public._conta_tpv_ventas_canal_rehacer(v_company, date '2026-10-01', date '2026-10-31',
           'F03 · las ventas de cada canal a su 705, como en ERP10 (Julio, 07/12: «si octubre hay que cambiarlo y hacerlo bien»)', 'Julio (tanda F03)');
  if (v_r ->> 'asientos')::int <> 31 then
    raise exception 'F03 · octubre: se esperaban 31 facturas del día y se rehacen %.', v_r ->> 'asientos';
  end if;
  raise notice 'F03 · FRANGO: % subcuentas nuevas; % canales; octubre: %.', v_altas, (select count(*) from jsonb_object_keys(v_canales)), v_r;
end $$;
