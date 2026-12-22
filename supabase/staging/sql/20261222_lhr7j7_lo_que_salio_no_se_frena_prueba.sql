-- supabase/staging/sql/20261222_lhr7j7_lo_que_salio_no_se_frena_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261222T1800 (ESP3 · lo que ya salió a ERP10 no se frena), con \i dentro de la transacción y ROLLBACK:
-- staging no cambia. Toca public._conta_erp10_factura_frenada. En la gestoría del núcleo (semilla K02), todo inventado (T11): dos
-- cobros de diciembre de un mes que no cuadra.
--   1. Sin salir, los dos frenados (como antes).
--   2. Uno sale: no está frenado; el otro, sí. Si esa salida se retira, vuelve a estar frenado.
--   3. La vuelta atrás: la función sin la primera línea; el que salió, otra vez frenado.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA ESP3: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
\i supabase/migrations/20261222T1800_lhr7j7_lo_que_salio_no_se_frena.sql

do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2';
  e1 constant uuid := 'e5930000-0000-4000-8000-0000000000e1'; e2 constant uuid := 'e5930000-0000-4000-8000-0000000000e2';
  lote constant uuid := 'e5930000-0000-4000-8000-0000000000a1'; v_y uuid; v_430 uuid; v_572 uuid; e uuid;
begin
  select id into v_y from public.fiscal_year where company_id = emp and date '2026-12-04' between starts_on and ends_on;
  v_430 := public._conta_cobro_cuenta(emp, '43000393', 'Cliente de Prueba ESP3, S.L.', 'prueba ESP3');
  v_572 := public._conta_cobro_cuenta(emp, '57200000', 'Banco', 'prueba ESP3');
  foreach e in array array[e1, e2] loop
    insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, entry_date, concept, source_type, status, confidence, reason)
    values (e, a, emp, v_y, 1, '2026-12-05', 'ESP3', 'customer_payment', 'propuesto', 'seguro', 'Prueba ESP3');
    insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, concept) values
      (a, emp, e, 1, v_572, 10, 0, 'ESP3'), (a, emp, e, 2, v_430, 0, 10, 'ESP3');
    insert into public.conta_erp10_cobro_asiento (company_id, account_id, clave, clase, fecha, importe, entry_id) values (emp, a, 'cobro:' || e, 'banco', '2026-12-05', 10, e);
  end loop;
  if not public._conta_erp10_factura_frenada(emp, e1) or not public._conta_erp10_factura_frenada(emp, e2) then raise exception 'PRUEBA ESP3 · 1: sin salir y sin cuadrar, frenados.'; end if;
  raise notice 'PRUEBA ESP3 · 1: sin salir, los dos frenados. OK';
  insert into public.conta_erp10_salida_lote (id, account_id, company_id, mes, emitidas, recibidas, asientos, ficheros) values (lote, a, emp, '2026-12-01', 0, 0, 1, '[{"nombre": "prueba ESP3", "filas": 1, "huella": "prueba-esp3"}]'::jsonb);
  insert into public.conta_erp10_salida_partida (account_id, company_id, lote_id, entry_id, clase, huella) values (a, emp, lote, e1, 'asiento', 'prueba-esp3');
  if public._conta_erp10_factura_frenada(emp, e1) or not public._conta_erp10_factura_frenada(emp, e2) then raise exception 'PRUEBA ESP3 · 2: el que salió, no; el otro, sí.'; end if;
  update public.conta_erp10_salida_partida set estado = 'retirada' where entry_id = e1;
  if not public._conta_erp10_factura_frenada(emp, e1) then raise exception 'PRUEBA ESP3 · 2: con la salida retirada, frenado otra vez.'; end if;
  update public.conta_erp10_salida_partida set estado = 'salida' where entry_id = e1;
  raise notice 'PRUEBA ESP3 · 2: el que salió no se frena; retirada su salida, sí. OK';
end $$;

\i supabase/vuelta-atras/20261222T1800_lhr7j7_lo_que_salio_no_se_frena.down.sql
do $$ begin
  if not public._conta_erp10_factura_frenada('c0e20000-0000-4000-8000-0000000000e2', 'e5930000-0000-4000-8000-0000000000e1')
     or strpos((select prosrc from pg_proc where oid = 'public._conta_erp10_factura_frenada(uuid,uuid)'::regprocedure), 'conta_erp10_salida_partida') > 0 then
    raise exception 'PRUEBA ESP3 · 3: la vuelta atrás tiene que dejar la función como estaba.';
  end if;
  raise notice 'PRUEBA ESP3 · 3: la vuelta atrás, como estaba. OK';
end $$;
rollback;
