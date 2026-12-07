-- supabase/vuelta-atras/20261213T0201_f01_frango_subcuentas_erp10.down.sql
--
-- F01 · Vuelta atrás de la 0201: las subcuentas de FRANGO, otra vez con su número y su nombre de antes (del respaldo
-- conta_subcuenta_renumerada del último lote), con la misma función: la cadena de huellas vuelve a encadenarse y se
-- comprueba íntegra. Si en FRANGO no hay lote, no hace nada.

do $$
declare v_company uuid := 'bd73d3ae-2a43-4896-a70a-73f92b62c065'; v_lote uuid; v_cambios jsonb; v_res jsonb;
begin
  select lote into v_lote from public.conta_subcuenta_renumerada where company_id = v_company order by at desc limit 1;
  if v_lote is null then raise notice 'F01 (vuelta atrás): FRANGO no tiene subcuentas renumeradas.'; return; end if;
  select jsonb_agg(jsonb_build_object('de', s.a, 'a', s.de, 'nombre', s.fila_antes->>'name'))
    into v_cambios from public.conta_subcuenta_renumerada s where s.lote = v_lote;
  v_res := public._conta_subcuentas_renumerar(v_company, v_cambios, 'Vuelta atrás de la F01.', 'Vuelta atrás F01');
  -- Las plantillas de antes (una subcuenta de 410 que pasó a 400 vuelve a colgar de la 410).
  update public.company_account a set template_code = s.fila_antes->>'template_code'
    from public.conta_subcuenta_renumerada s where s.lote = v_lote and a.id = s.subcuenta_id and a.template_code is distinct from s.fila_antes->>'template_code';
  delete from public.conta_subcuenta_renumerada where company_id = v_company and lote in (v_lote, (v_res->>'lote')::uuid);
  delete from public.company_account_log where company_id = v_company and que = 'subcuenta_renumerada';
  raise notice 'F01 (vuelta atrás): %', v_res;
end $$;
