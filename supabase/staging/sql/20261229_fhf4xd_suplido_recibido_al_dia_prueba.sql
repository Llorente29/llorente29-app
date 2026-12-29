-- supabase/staging/sql/20261229_fhf4xd_suplido_recibido_al_dia_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261229T2350 y de la 20261229T2355 en ROLLBACK. Toca public._conta_erp10_factura_frenada(uuid,uuid). En la gestoría del
-- núcleo (semilla K02), todo inventado (T11): un suplido recibido y un cobro de noviembre, un mes que no cuadra.
--   1. Con «cobros al día» apagado, los dos frenados (como antes).
--   2. Encendido: el suplido no; el cobro que no soltó la pasada, sí.
--   3. La vuelta atrás: encendido, el suplido otra vez frenado.
--   4. La 2355 son datos de producción: sin la empresa de QBO no hace nada, dos veces.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA fhf4xd: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
\i supabase/migrations/20261229T2350_fhf4xd_suplido_recibido_al_dia.sql

do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2';
  e1 constant uuid := 'fa4d0000-0000-4000-8000-0000000000e1'; e2 constant uuid := 'fa4d0000-0000-4000-8000-0000000000e2';
  v_y uuid; v_521 uuid; v_555 uuid; e uuid;
begin
  select id into v_y from public.fiscal_year where company_id = emp and date '2026-11-06' between starts_on and ends_on;
  v_521 := public._conta_cobro_cuenta(emp, '52100393', 'Suplidos Cliente de Prueba, S.L.', 'prueba fhf4xd');
  v_555 := public._conta_cobro_cuenta(emp, '55500393', 'Suplidos Cliente de Prueba, S.L.', 'prueba fhf4xd');
  foreach e in array array[e1, e2] loop
    insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, entry_date, concept, source_type, status, confidence, reason)
    values (e, a, emp, v_y, 3, '2026-11-06', 'prueba fhf4xd', 'manual', 'propuesto', 'seguro', 'Prueba fhf4xd');
    insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, concept) values
      (a, emp, e, 1, v_521, 10, 0, 'prueba'), (a, emp, e, 2, v_555, 0, 10, 'prueba');
  end loop;
  insert into public.conta_banco_decision (company_id, account_id, clave, decision, titular, cuenta_id, asiento_id, quien)
  values (emp, a, 'tpv:2026-11-06T10:00:00Z|10.00', 'suplido_recibido', 'Cliente de Prueba, S.L.', v_555, e1, 'prueba fhf4xd');
  insert into public.conta_erp10_cobro_asiento (company_id, account_id, clave, clase, fecha, importe, entry_id) values (emp, a, 'cobro:' || e2, 'banco', '2026-11-06', 10, e2);
  insert into public.conta_erp10_salida_empresa (company_id, account_id, codigo_erp10, largo_subcuenta, encendida, desde)
  values (emp, a, '9999', 8, false, '2026-11-01') on conflict (company_id) do nothing;

  update public.conta_erp10_salida_empresa set cobros_al_dia = false where company_id = emp;
  if public._conta_erp10_factura_frenada(emp, e1) is not true or public._conta_erp10_factura_frenada(emp, e2) is not true then
    raise exception 'PRUEBA fhf4xd · 1: apagado, los dos frenados.'; end if;
  raise notice 'PRUEBA fhf4xd · 1: apagado, los dos frenados. OK';
  update public.conta_erp10_salida_empresa set cobros_al_dia = true, cobros_al_dia_desde = '2026-12-01', cobros_al_dia_por = 'c0e20000-0000-4000-8000-0000000000e1' where company_id = emp;
  if public._conta_erp10_factura_frenada(emp, e1) is not false or public._conta_erp10_factura_frenada(emp, e2) is not true then
    raise exception 'PRUEBA fhf4xd · 2: encendido, el suplido sale y el cobro sin soltar espera.'; end if;
  raise notice 'PRUEBA fhf4xd · 2: encendido, el suplido sale y el cobro sin soltar espera. OK';
end $$;

\i supabase/vuelta-atras/20261229T2350_fhf4xd_suplido_recibido_al_dia.down.sql
do $$ begin
  if public._conta_erp10_factura_frenada('c0e20000-0000-4000-8000-0000000000e2', 'fa4d0000-0000-4000-8000-0000000000e1') is not true then
    raise exception 'PRUEBA fhf4xd · 3: la vuelta atrás tiene que dejar la función como estaba.'; end if;
  raise notice 'PRUEBA fhf4xd · 3: la vuelta atrás, como estaba. OK';
end $$;

create temp table fh_antes as select count(*) n, max(cambiado_en) m from public.conta_erp10_envio;
\i supabase/migrations/20261229T2355_fhf4xd_qbo_soltar_solred.sql
\i supabase/migrations/20261229T2355_fhf4xd_qbo_soltar_solred.sql
\i supabase/vuelta-atras/20261229T2355_fhf4xd_qbo_soltar_solred.down.sql
do $$ begin
  if exists (select 1 from fh_antes where n <> (select count(*) from public.conta_erp10_envio) or m is distinct from (select max(cambiado_en) from public.conta_erp10_envio)) then
    raise exception 'PRUEBA fhf4xd · 4: sin la empresa de QBO ha tocado algo.'; end if;
  raise notice 'PRUEBA fhf4xd · 4: sin la empresa de QBO no hace nada. OK';
end $$;
rollback;
