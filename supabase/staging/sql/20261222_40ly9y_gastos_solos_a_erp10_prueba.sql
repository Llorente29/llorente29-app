-- supabase/staging/sql/20261222_40ly9y_gastos_solos_a_erp10_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261222T2330 (ESP7 · los gastos suben solos a ERP10), con \i dentro de la transacción y ROLLBACK:
-- staging no cambia. En la gestoría del núcleo (semilla K02), todo inventado (T11).
--   1. Los interruptores: los gastos, apagados en todas; y los abonos, también.
--   2. Un autónomo con seis recibidas en los libros: solo sale la que toca (no la traída, la que ya está unida, la recién guardada,
--      la anterior al día de inicio ni la descartada), y ninguna con el interruptor apagado o sin conexión.
--   3. La cola: enviando, fallo tres veces (parada), vuelve al día siguiente o al guardarla otra vez; sin_pdf cuenta aparte; hecha la borra.
--   4. El PDF que falta, solo de la que está unida.
--   5. El aviso: el abono resta, cada uno con su porqué; se avisa una vez y al entrar deja de contar.
--   6. Una sociedad: el abono de proveedor parado sale en el aviso con su signo; apuntado como metido a mano, no.
--   7. Quién puede: una persona no llama a lo del servidor; el interruptor, solo un administrador. Y la vuelta atrás.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA ESP7: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);

do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2';
begin
  update public.conta_erp10_salida_empresa set encendida = false where company_id <> emp;
  insert into public.conta_erp10_salida_empresa (company_id, account_id, encendida, codigo_erp10, largo_subcuenta, desde, cambiado_por_nombre)
  values (emp, a, true, '99999', 8, '2026-11-01', 'prueba ESP7')
  on conflict (company_id) do update set encendida = true, codigo_erp10 = '99999', desde = '2026-11-01';
  delete from public.conta_erp10_libro_ingresos where company_id = emp;
  delete from public.account_connector where account_id = a and company_id = emp and connector_id = (select id from public.connector where code = 'erp10');
end $$;

-- La migración, y otra vez encima: se puede pasar dos veces.
\i supabase/migrations/20261222T2330_40ly9y_gastos_solos_a_erp10.sql
\i supabase/migrations/20261222T2330_40ly9y_gastos_solos_a_erp10.sql

create function pg_temp.espera(p_paso text, p_es text, p_que text) returns void language plpgsql as $$
begin
  if p_es is distinct from p_que then raise exception 'PRUEBA ESP7 · %: sale «%», y se esperaba «%».', p_paso, p_es, p_que; end if;
  raise notice 'PRUEBA ESP7 · %: %. OK', p_paso, coalesce(p_que, 'nada');
end $$;
create function pg_temp.salen() returns text language sql as $$
  select coalesce(string_agg(si.invoice_number || case when p.reintento then ' (otra vez)' else '' end, '|' order by si.invoice_number), 'nada')
    from public.conta_erp10_recibidas_pendientes(50) p join public.supplier_invoice si on si.id = p.invoice_id $$;
create function pg_temp.faltan() returns text language sql as $$
  select coalesce(string_agg(concat_ws(' ', s.numero, s.total, s.porque), '|' order by s.numero), 'nada') from public._conta_erp10_gastos_sin_entrar() s where s.company_id = 'c0e20000-0000-4000-8000-0000000000e2' $$;

-- 1 · Los interruptores
select pg_temp.espera('1 · gastos solos, apagado en todas', (select count(*)::text from public.conta_erp10_salida_empresa where recibidas_solas), '0');
select pg_temp.espera('1 · abonos, apagado en las que estaban', (select count(*)::text from public.conta_erp10_salida_empresa where abonos_solos), '0');
select pg_temp.espera('1 · y en una nueva', (select column_default from information_schema.columns where table_schema = 'public' and table_name = 'conta_erp10_salida_empresa' and column_name = 'abonos_solos'), 'false');

-- 2 · El autónomo: seis recibidas
do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2'; r record; v uuid;
begin
  insert into public.conta_erp10_libro_ingresos (company_id, account_id, modo, actividad) values (emp, a, 'libro_ingresos', 2);
  for r in select * from (values
    (1, 'sale',      'ESP7-1', date '2026-12-01',  121.00, 'invoice',     interval '3 hours',   901),
    (2, 'traida',    'ESP7-2', date '2026-12-02',   50.00, 'invoice',     interval '3 hours',   902),
    (3, 'unida',     'ESP7-3', date '2026-12-03',   60.00, 'invoice',     interval '3 hours',   903),
    (4, 'reciente',  'ESP7-4', date '2026-12-04',   70.00, 'invoice',     interval '1 minute',  904),
    (5, 'anterior',  'ESP7-5', date '2026-10-05',   80.00, 'invoice',     interval '3 hours',   905),
    (6, 'abono',     'ESP7-6', date '2026-12-06',   17.51, 'credit_note', interval '3 hours',   906)) t(n, que, num, fecha, total, tipo, hace, libro) loop
    v := ('e5970000-0000-4000-8000-0000000000c' || r.n)::uuid;
    insert into public.supplier_invoice (id, account_id, company_id, doc_kind, invoice_number, invoice_date, status, source, grand_total, tax_base_total, tax_total, needs_review, vat_non_deductible, issuer_name, issuer_tax_id, raw_document_url, created_at, updated_at)
    values (v, a, emp, r.tipo, r.num, r.fecha, 'aprobada', case when r.que = 'traida' then 'traida' else 'ocr' end, r.total, r.total, 0, false, false, 'Proveedor de Prueba ESP7', 'B00000000', 'inventado/' || r.n || '.pdf', now() - r.hace, now() - r.hace);
    insert into public.conta_estimacion_grupo (account_id, company_id, documento, documento_id, grupo, numero, cambiado_en) values (a, emp, 'recibida', v, '15', r.libro, now() - r.hace)
    on conflict (documento, documento_id) do update set grupo = '15', numero = excluded.numero, cambiado_en = excluded.cambiado_en;
  end loop;
  -- Los disparadores pueden tocar las fechas: aquí, las de la prueba.
  set local session_replication_role = replica;
  for r in select * from (values (1, interval '3 hours'), (2, interval '3 hours'), (3, interval '3 hours'), (4, interval '1 minute'), (5, interval '3 hours'), (6, interval '3 hours')) t(n, hace) loop
    update public.supplier_invoice set created_at = now() - r.hace, updated_at = now() - r.hace where id = ('e5970000-0000-4000-8000-0000000000c' || r.n)::uuid;
    update public.conta_estimacion_grupo set cambiado_en = now() - r.hace, numero = 900 + r.n where documento_id = ('e5970000-0000-4000-8000-0000000000c' || r.n)::uuid;
  end loop;
  set local session_replication_role = origin;
  perform public.conta_erp10_vinculo_apuntar(emp, 'estimacion', 'recibida', 'supplier_invoice', 'e5970000-0000-4000-8000-0000000000c3', 'sumied', 2026, null, 2, 903);
end $$;

select pg_temp.espera('2 · apagado', pg_temp.salen(), 'nada');
select pg_temp.espera('2 · el interruptor, con la sesión de un administrador', public.conta_erp10_recibidas_solas_poner('c0e20000-0000-4000-8000-0000000000e2', true) ->> 'recibidas_solas', 'true');
select pg_temp.espera('2 · encendido, pero sin la conexión', pg_temp.salen(), 'nada');
insert into public.account_connector (account_id, connector_id, scope, company_id, status, external_account_id)
  select 'c0e20000-0000-4000-8000-0000000000e0', id, 'company', 'c0e20000-0000-4000-8000-0000000000e2', 'connected', '99999' from public.connector where code = 'erp10';
select pg_temp.espera('2 · encendido: lo que toca', pg_temp.salen(), 'ESP7-1|ESP7-6');
savepoint descartada;
update public.supplier_invoice set discarded_at = now() where id = 'e5970000-0000-4000-8000-0000000000c1';
select pg_temp.espera('2 · una descartada no sale', pg_temp.salen(), 'ESP7-6');
rollback to savepoint descartada;
savepoint cerrado;
insert into public.fiscal_period_lock (account_id, company_id, fiscal_year_id, month, kind)
  select account_id, company_id, id, '2026-12-01', 'tax_filed' from public.fiscal_year where company_id = 'c0e20000-0000-4000-8000-0000000000e2' and date '2026-12-01' between starts_on and ends_on on conflict do nothing;
select pg_temp.espera('2 · con el mes cerrado por un impuesto presentado, nada', pg_temp.salen(), 'nada');
rollback to savepoint cerrado;
savepoint trimestre;
update public.conta_erp10_salida_empresa set desde = '2026-01-01' where company_id = 'c0e20000-0000-4000-8000-0000000000e2';
update public.supplier_invoice set invoice_date = '2026-02-10' where id = 'e5970000-0000-4000-8000-0000000000c1';
set local session_replication_role = replica;
update public.supplier_invoice set updated_at = now() - interval '3 hours' where id = 'e5970000-0000-4000-8000-0000000000c1';
set local session_replication_role = origin;
select pg_temp.espera('2 · de un trimestre con su I.V.A. presentado, no', (select count(*)::text from public.conta_erp10_recibidas_pendientes(50) p where p.invoice_id = 'e5970000-0000-4000-8000-0000000000c1'), '0');
rollback to savepoint trimestre;

-- 3 · La cola
select public.conta_erp10_recibida_cola_marcar('e5970000-0000-4000-8000-0000000000c1', 'enviando');
select pg_temp.espera('3 · enviando, no se coge otra vez', pg_temp.salen(), 'ESP7-6');
update public.conta_erp10_recibida_cola set cambiado_en = now() - interval '11 minutes';
select pg_temp.espera('3 · cortada a la mitad, vuelve a los diez minutos', pg_temp.salen(), 'ESP7-1 (otra vez)|ESP7-6');
savepoint cortes;
select public.conta_erp10_recibida_cola_marcar('e5970000-0000-4000-8000-0000000000c1', 'enviando') from generate_series(1, 3);
update public.conta_erp10_recibida_cola set cambiado_en = now() - interval '3 hours';
select pg_temp.espera('3 · cortada tres veces, espera un día', pg_temp.salen(), 'ESP7-6');
rollback to savepoint cortes;
select public.conta_erp10_recibida_cola_marcar('e5970000-0000-4000-8000-0000000000c1', 'fallo', 'ERP10 contesta 500');
select pg_temp.espera('3 · un fallo espera cinco minutos', pg_temp.salen(), 'ESP7-6');
update public.conta_erp10_recibida_cola set cambiado_en = now() - interval '6 minutes';
select pg_temp.espera('3 · y vuelve', pg_temp.salen(), 'ESP7-1 (otra vez)|ESP7-6');
select public.conta_erp10_recibida_cola_marcar('e5970000-0000-4000-8000-0000000000c1', 'fallo', 'ERP10 contesta 500');
select public.conta_erp10_recibida_cola_marcar('e5970000-0000-4000-8000-0000000000c1', 'fallo', 'ERP10 contesta 500');
select pg_temp.espera('3 · a la tercera, parada', (select estado || ' ' || intentos || ' ' || ultimo_error from public.conta_erp10_recibida_cola), 'parada 3 ERP10 contesta 500');
update public.conta_erp10_recibida_cola set cambiado_en = now() - interval '6 hours';
select pg_temp.espera('3 · parada, si se ha guardado otra vez en los libros vuelve', pg_temp.salen(), 'ESP7-1 (otra vez)|ESP7-6');
update public.conta_erp10_recibida_cola set cambiado_en = now() - interval '1 hour';
select pg_temp.espera('3 · y si no, espera', pg_temp.salen(), 'ESP7-6');

-- 5 · El aviso (con la 1 parada, la 6 sin salir y la 5 de antes del inicio, guardada ahora)
select pg_temp.espera('5 · lo que falta, el abono en negativo', pg_temp.faltan(), 'ESP7-1 121.00 ERP10 contesta 500|ESP7-5 80.00 es anterior al día de inicio de la salida a ERP10|ESP7-6 -17.51 sigue en la cola de salida');
do $$ declare j jsonb; m text; begin
  if not public.cuenta_puede_salir('c0e20000-0000-4000-8000-0000000000e0') then raise notice 'PRUEBA ESP7 · 5: la cuenta de la semilla es de demo; el correo no se prueba aquí.'; return; end if;
  j := public.conta_erp10_gastos_sin_entrar_avisar();
  if (j ->> 'gastos')::int <> 3 or (j ->> 'importe')::numeric <> 183.49 or not (j ->> 'enviado')::boolean then raise exception 'PRUEBA ESP7 · 5: el aviso da %', j; end if;
  select message into m from public.system_alert_queue where debounce_kind like 'gastos_sin_entrar_erp10-%' order by created_at desc limit 1;
  if m not like '%3 gastos por 183,49 €%' then raise exception 'PRUEBA ESP7 · 5: el correo dice %', m; end if;
  raise notice 'PRUEBA ESP7 · 5: el correo: %', m;
  j := public.conta_erp10_gastos_sin_entrar_avisar();
  if (j ->> 'enviado')::boolean or j ->> 'motivo' <> 'ya avisado' then raise exception 'PRUEBA ESP7 · 5: repite el aviso: %', j; end if;
  -- Al día siguiente: insiste si queda algo que debe entrar; si solo queda lo que no va a subir solo, calla.
  update public.conta_erp10_gasto_sin_entrar_aviso set ultimo_en = now() - interval '1 day';
  update public.conta_erp10_salida_empresa set recibidas_solas = false where company_id = 'c0e20000-0000-4000-8000-0000000000e2';
  j := public.conta_erp10_gastos_sin_entrar_avisar();
  if (j ->> 'enviado')::boolean then raise exception 'PRUEBA ESP7 · 5: insiste con la salida apagada: %', j; end if;
  update public.conta_erp10_salida_empresa set recibidas_solas = true where company_id = 'c0e20000-0000-4000-8000-0000000000e2';
end $$;

-- 3 y 4 · La que entra sin su PDF
do $$ begin
  perform public.conta_erp10_vinculo_apuntar('c0e20000-0000-4000-8000-0000000000e2', 'estimacion', 'recibida', 'supplier_invoice', 'e5970000-0000-4000-8000-0000000000c1', 'sumied', 2026, null, 2, 901);
  perform public.conta_erp10_recibida_cola_marcar('e5970000-0000-4000-8000-0000000000c1', 'sin_pdf', 'ERP10 no ha admitido el PDF');
end $$;
select pg_temp.espera('4 · los intentos del PDF empiezan de nuevo', (select estado || ' ' || intentos from public.conta_erp10_recibida_cola), 'sin_pdf 1');
select pg_temp.espera('4 · ya unida, no se manda otra vez', pg_temp.salen(), 'ESP7-6');
select pg_temp.espera('4 · su PDF, a los diez minutos', (select count(*)::text from public.conta_erp10_recibidas_sin_pdf(5)), '0');
update public.conta_erp10_recibida_cola set cambiado_en = now() - interval '11 minutes';
select pg_temp.espera('4 · su PDF, con su número de ERP10', (select concat_ws(' ', numero_factura, ejercicio, actividad, numero, ruta) from public.conta_erp10_recibidas_sin_pdf(5)), 'ESP7-1 2026 2 901 inventado/1.pdf');
select public.conta_erp10_recibida_cola_marcar('e5970000-0000-4000-8000-0000000000c1', 'sin_pdf', 'otro motivo', false);
select pg_temp.espera('4 · el motivo cambia sin contar otro intento', (select estado || ' ' || intentos || ' ' || ultimo_error from public.conta_erp10_recibida_cola), 'sin_pdf 1 otro motivo');
savepoint distinta;
select public.conta_erp10_recibida_cola_marcar('e5970000-0000-4000-8000-0000000000c1', 'parada', 'ERP10 guarda distinto: Total');
select pg_temp.espera('4 · si ERP10 guarda mal una, no sale ninguna más', pg_temp.salen(), 'nada');
select pg_temp.espera('4 · y se dice', pg_temp.faltan(), 'ESP7-1 121.00 está en ERP10, pero distinta: ERP10 guarda distinto: Total|ESP7-5 80.00 es anterior al día de inicio de la salida a ERP10|ESP7-6 -17.51 espera a que mires la que ERP10 ha guardado mal');
select public.conta_erp10_recibidas_solas_poner('c0e20000-0000-4000-8000-0000000000e2', true);
select pg_temp.espera('4 · mirada, siguen las demás', pg_temp.salen(), 'ESP7-6');
rollback to savepoint distinta;
select public.conta_erp10_recibida_cola_marcar('e5970000-0000-4000-8000-0000000000c1', 'hecha');
select pg_temp.espera('4 · hecha, fuera de la cola', (select count(*)::text from public.conta_erp10_recibida_cola), '0');
select pg_temp.espera('5 · la que entró deja de contar', pg_temp.faltan(), 'ESP7-5 80.00 es anterior al día de inicio de la salida a ERP10|ESP7-6 -17.51 sigue en la cola de salida');

-- 7 · Quién puede
grant execute on function pg_temp.espera(text, text, text) to authenticated;
set local role authenticated;
do $$ declare f text; begin
  foreach f in array array['select public.conta_erp10_recibidas_pendientes(1)', 'select public.conta_erp10_recibidas_sin_pdf(1)', 'select public.conta_erp10_recibidas_despertar()', 'select public._conta_erp10_gastos_sin_entrar()',
    'select public.conta_erp10_gastos_sin_entrar_avisar()', 'select public.conta_erp10_recibida_cola_marcar(null, ''hecha'')', 'select 1 from public.conta_erp10_gasto_sin_entrar_aviso', 'delete from public.conta_erp10_recibida_cola'] loop
    begin execute f; raise exception 'PRUEBA ESP7 · 7: una persona puede «%».', f;
    exception when insufficient_privilege then null; end;
  end loop;
  raise notice 'PRUEBA ESP7 · 7: lo del servidor, solo el servidor. OK';
end $$;
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000dead","role":"authenticated"}', true);
do $$ begin
  begin perform public.conta_erp10_recibidas_solas_poner('c0e20000-0000-4000-8000-0000000000e2', false); raise exception 'PRUEBA ESP7 · 7: alguien de fuera cambia el interruptor.';
  exception when no_data_found or insufficient_privilege then raise notice 'PRUEBA ESP7 · 7: el interruptor, solo un administrador de la cuenta. OK'; end;
end $$;
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);

-- 6 · La misma empresa, como sociedad: el asiento de un abono de proveedor parado.
do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2'; e constant uuid := 'e5970000-0000-4000-8000-0000000000e1';
  v_y uuid; v_t uuid; v_400 uuid; v_629 uuid; v_472 uuid;
begin
  delete from public.conta_erp10_libro_ingresos where company_id = emp;
  select id into v_y from public.fiscal_year where company_id = emp and date '2026-12-01' between starts_on and ends_on;
  select id into v_t from public.tax_rate where company_id is null and rate = 21 and treatment = 'taxed' order by id limit 1;
  v_400 := public._conta_cobro_cuenta(emp, '40000397', 'Proveedor de Prueba ESP7, S.L.', 'prueba ESP7');
  v_629 := public._conta_cobro_cuenta(emp, '62900000', 'Otros servicios', 'prueba ESP7');
  v_472 := public._conta_cobro_cuenta(emp, '47200021', 'IVA soportado 21', 'prueba ESP7');
  insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, entry_date, concept, source_type, source_id, document_ref, document_date, status, confidence, reason)
  values (e, a, emp, v_y, 2, '2026-12-01', 'ESP7 abono', 'supplier_invoice', 'e5970000-0000-4000-8000-0000000000c6', 'AB-97', '2026-12-01', 'propuesto', 'seguro', 'Prueba ESP7');
  insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, concept) values
    (a, emp, e, 1, v_629, 0, 100, 'ESP7'), (a, emp, e, 3, v_400, 121, 0, 'ESP7');
  insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, concept, tax_rate_id, tax_base, vat_book, vat_deductible) values (a, emp, e, 2, v_472, 0, 21, 'ESP7', v_t, -100, 'received', 'yes');
  update public.journal_entry set status = 'validado', number = 9597, validated_at = now() - interval '5 hours', hash = md5('esp7'), chain_seq = 95970 where id = e;
  insert into public.conta_erp10_envio (account_id, company_id, entry_id, clase, estado, como, intentos, motivo) values (a, emp, e, 'recibida', 'no_pudo', 'excel', 2, 'Es un abono');
end $$;
select pg_temp.espera('6 · una sociedad que aún no ha hecho su prueba no avisa', pg_temp.faltan(), 'nada');
do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2'; e2 constant uuid := 'e5970000-0000-4000-8000-0000000000e2';
begin
  insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, entry_date, concept, source_type, status, confidence, reason)
  select e2, a, emp, id, 1, '2026-12-01', 'ESP7 la primera que salió', 'manual', 'propuesto', 'seguro', 'Prueba ESP7' from public.fiscal_year where company_id = emp and date '2026-12-01' between starts_on and ends_on;
  insert into public.conta_erp10_envio (account_id, company_id, entry_id, clase, estado, erp10_ejercicio, erp10_serie, erp10_documento, creado_en) values (a, emp, e2, 'asiento', 'en_erp10', '2026', '1', 9001, now() - interval '2 days');
  insert into public.conta_erp10_igualado (account_id, company_id, mes, fichero, fecha_saldos, cuentas, con_diferencia, igualado_en) values (a, emp, '2026-12-01', 'prueba ESP7', '2026-12-31', 1, 0, now() - interval '1 day');
end $$;
select pg_temp.espera('6 · el abono parado, con su signo y su porqué', pg_temp.faltan(), 'ESP7-6 -121.00 Es un abono');
insert into public.conta_erp10_a_mano (account_id, company_id, entry_id) values ('c0e20000-0000-4000-8000-0000000000e0', 'c0e20000-0000-4000-8000-0000000000e2', 'e5970000-0000-4000-8000-0000000000e1');
select pg_temp.espera('6 · metido a mano, no avisa', pg_temp.faltan(), 'nada');

-- 7 · La vuelta atrás
\i supabase/vuelta-atras/20261222T2330_40ly9y_gastos_solos_a_erp10.down.sql
select pg_temp.espera('7 · la vuelta atrás no deja nada', (select count(*)::text from (
  select proname::text from pg_proc where pronamespace = 'public'::regnamespace and proname in ('conta_erp10_recibidas_solas_poner', 'conta_erp10_recibida_cola_marcar', 'conta_erp10_recibidas_pendientes', 'conta_erp10_recibidas_sin_pdf', 'conta_erp10_recibidas_despertar', '_conta_erp10_gastos_sin_entrar', 'conta_erp10_gastos_sin_entrar_avisar')
  union all select column_name::text from information_schema.columns where table_schema = 'public' and table_name = 'conta_erp10_salida_empresa' and column_name in ('recibidas_solas', 'abonos_solos')
  union all select relname::text from pg_class where relnamespace = 'public'::regnamespace and relname in ('conta_erp10_recibida_cola', 'conta_erp10_gasto_sin_entrar_aviso')) q), '0');
rollback;
