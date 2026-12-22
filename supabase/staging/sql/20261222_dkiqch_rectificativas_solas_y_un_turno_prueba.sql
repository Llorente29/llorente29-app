-- supabase/staging/sql/20261222_dkiqch_rectificativas_solas_y_un_turno_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261222T2230 (ESP5 · rectificativas solas a ERP10 y un solo turno), con \i dentro de la transacción
-- y ROLLBACK: staging no cambia. En la gestoría del núcleo (semilla K02), todo inventado (T11): una factura de 121 € que ya salió
-- y su rectificativa de −36,30 €, que lleva una persona a ERP10.
--   1. Con el interruptor apagado (las empresas que ya estaban), la rectificativa no lleva la factura que corrige.
--   2. Encendido y con la conexión: lleva su número y su fecha, y va en la serie 1; si la que corrige aún no está en ERP10, espera.
--   3. La cola la coge; metida a mano y soltada, ya no; y apuntada como metida a mano, tampoco.
--   4. El aviso «se corrigió con la…», solo mientras la rectificativa no está en ERP10.
--   5. El turno: el segundo no lo coge, al soltarlo sí, y uno caducado se puede coger.
--   6. El PDF que falta no se le sube a la que metió una persona.
--   7. Una empresa nueva nace con el interruptor encendido. Y la vuelta atrás.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA ESP5: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);

do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2'; v_y uuid;
begin
  update public.conta_erp10_salida_empresa set encendida = false where company_id <> emp;
  select id into v_y from public.fiscal_year where company_id = emp and date '2026-12-04' between starts_on and ends_on;
  insert into public.conta_erp10_salida_empresa (company_id, account_id, encendida, codigo_erp10, largo_subcuenta, desde, cambiado_por_nombre, facturas_al_emitir, series_erp10)
  values (emp, a, true, '99999', 8, '2026-12-01', 'prueba ESP5', true, '{"emitidas":{"3":"1"}}')
  on conflict (company_id) do update set encendida = true, desde = '2026-12-01', facturas_al_emitir = true, series_erp10 = '{"emitidas":{"3":"1"}}';
  delete from public.conta_erp10_facturas_fuera where company_id = emp;
  delete from public.conta_erp10_libro_ingresos where company_id = emp;
end $$;
\i supabase/migrations/20261222T2230_dkiqch_rectificativas_solas_y_un_turno.sql

do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2';
  lote constant uuid := 'e5950000-0000-4000-8000-0000000000a1'; v_y uuid; v_430 uuid; v_705 uuid; v_477 uuid; v_t uuid; r record;
begin
  select id into v_y from public.fiscal_year where company_id = emp and date '2026-12-04' between starts_on and ends_on;
  select id into v_t from public.tax_rate where rate = 21 and treatment is null or (rate = 21 and treatment not in ('intra_eu', 'reverse_charge', 'exempt', 'not_subject')) order by id limit 1;
  insert into public.party (id, account_id, name) values ('e5950000-0000-4000-8000-0000000000b1', a, 'Cliente de Prueba ESP5, S.L.');
  v_430 := public._conta_cobro_cuenta(emp, '43000395', 'Cliente de Prueba ESP5, S.L.', 'prueba ESP5');
  v_705 := public._conta_cobro_cuenta(emp, '70500000', 'Prestaciones de servicios', 'prueba ESP5');
  v_477 := public._conta_cobro_cuenta(emp, '47700021', 'IVA repercutido 21', 'prueba ESP5');
  for r in select * from (values (1, 100, 21, 'factura', 'ESP5', null, null), (2, -30, -6.30, 'rectificativa', '2', 1, 'importes')) t(n, base, iva, tipo, serie, corrige, como) loop
    insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, entry_date, concept, source_type, status, confidence, reason) values
      (('e5950000-0000-4000-8000-0000000000e' || r.n)::uuid, a, emp, v_y, 1, '2026-12-04', 'ESP5/' || r.n, 'customer_invoice', 'propuesto', 'seguro', 'Prueba ESP5');
    insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, concept) values
      (a, emp, ('e5950000-0000-4000-8000-0000000000e' || r.n)::uuid, 1, v_430, greatest(r.base + r.iva, 0), greatest(-(r.base + r.iva), 0), 'ESP5/' || r.n),
      (a, emp, ('e5950000-0000-4000-8000-0000000000e' || r.n)::uuid, 2, v_705, greatest(-r.base, 0), greatest(r.base, 0), 'ESP5/' || r.n);
    insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, concept, tax_rate_id, tax_base, vat_book) values
      (a, emp, ('e5950000-0000-4000-8000-0000000000e' || r.n)::uuid, 3, v_477, greatest(-r.iva, 0), greatest(r.iva, 0), 'ESP5/' || r.n, v_t, r.base, 'issued');
    update public.journal_entry set status = 'validado', number = 9500 + r.n, validated_at = now() - interval '5 hours', hash = md5('esp5' || r.n), chain_seq = 95000 + r.n where id = ('e5950000-0000-4000-8000-0000000000e' || r.n)::uuid;
    insert into public.customer_invoice (id, account_id, company_id, status, doc_type, origin, series_code, fiscal_year, number, number_text,
                                         issue_date, party_id, base, tax, total, entry_id, pdf_path, issued_at, corrects_id, correction_kind) values
      (('e5950000-0000-4000-8000-0000000000c' || r.n)::uuid, a, emp, 'emitida', r.tipo, 'automatica', r.serie, 2026, r.n, 'ESP5/' || r.n,
       date '2026-12-01' + r.n, 'e5950000-0000-4000-8000-0000000000b1', r.base, r.iva, r.base + r.iva, ('e5950000-0000-4000-8000-0000000000e' || r.n)::uuid, 'p/' || r.n || '.pdf', now() - interval '5 hours',
       case when r.corrige is not null then ('e5950000-0000-4000-8000-0000000000c' || r.corrige)::uuid end, r.como);
  end loop;
  -- La factura ya salió.
  insert into public.conta_erp10_salida_lote (id, account_id, company_id, mes, emitidas, recibidas, asientos, ficheros) values (lote, a, emp, '2026-12-01', 1, 0, 0, '[{"nombre": "prueba ESP5", "filas": 1, "huella": "prueba-esp5"}]'::jsonb);
  insert into public.conta_erp10_salida_partida (account_id, company_id, lote_id, entry_id, clase, huella) values (a, emp, lote, 'e5950000-0000-4000-8000-0000000000e1', 'emitida', 'prueba-esp5');
  insert into public.conta_erp10_envio (account_id, company_id, entry_id, clase, estado, erp10_ejercicio, erp10_serie, erp10_documento, lote_id, pdf, creado_en, cambiado_en) values
    (a, emp, 'e5950000-0000-4000-8000-0000000000e1', 'emitida', 'en_erp10', '2026', '1', 9001, lote, 'subido', now() - interval '4 hours', now() - interval '4 hours');
end $$;

create function pg_temp.espera(p_paso text, p_es text, p_que text) returns void language plpgsql as $$
begin
  if p_es is distinct from p_que then raise exception 'PRUEBA ESP5 · %: sale «%», y se esperaba «%».', p_paso, p_es, p_que; end if;
  raise notice 'PRUEBA ESP5 · %: %. OK', p_paso, coalesce(p_que, 'nada');
end $$;
create function pg_temp.rect() returns text language sql as $$
  select string_agg(concat_ws(' ', x #>> '{factura,numero}', 'serie', x ->> 'serie', 'corrige', coalesce(x #>> '{rectifica,numero}', 'nada'), x #>> '{rectifica,fecha}', case when (x #>> '{rectifica,espera}')::boolean then 'espera' end), '|')
    from jsonb_array_elements(public.conta_erp10_emitidas_por_salir('c0e20000-0000-4000-8000-0000000000e2', '2026-12-01') -> 'emitidas') x where (x ->> 'rectificativa')::boolean $$;
create function pg_temp.corregidas() returns text language sql as $$
  select string_agg(x ->> 'queHacer', '|') from jsonb_array_elements(public.conta_erp10_emitidas_por_salir('c0e20000-0000-4000-8000-0000000000e2', '2026-12-01') -> 'corregidas') x $$;

select pg_temp.espera('1 · apagado', pg_temp.rect(), 'ESP5/2 serie 2 corrige nada');
select pg_temp.espera('1 · y dice que a mano', pg_temp.corregidas(), 'Salió a ERP10 y después se corrigió con la ESP5/2: métela a mano en ERP10. No se vuelve a mandar.');
update public.conta_erp10_salida_empresa set rectificativas_solas = true where company_id = 'c0e20000-0000-4000-8000-0000000000e2';
delete from public.account_connector where account_id = 'c0e20000-0000-4000-8000-0000000000e0' and company_id = 'c0e20000-0000-4000-8000-0000000000e2'
  and connector_id = (select id from public.connector where code = 'erp10');
select pg_temp.espera('2 · encendido, pero sin la conexión', pg_temp.rect(), 'ESP5/2 serie 2 corrige nada');
insert into public.account_connector (account_id, connector_id, scope, company_id, status, external_account_id)
  select 'c0e20000-0000-4000-8000-0000000000e0', id, 'company', 'c0e20000-0000-4000-8000-0000000000e2', 'connected', '99999' from public.connector where code = 'erp10';
select pg_temp.espera('2 · encendido', pg_temp.rect(), 'ESP5/2 serie 1 corrige ESP5/1 2026-12-02');
select pg_temp.espera('4 · y dice que sube sola', pg_temp.corregidas(), 'Salió a ERP10 y después se corrigió con la ESP5/2, que sube sola. Esta no se vuelve a mandar.');

-- La factura que corrige aún no está en ERP10 (ni envío ni salida): espera.
savepoint sin_la_suya;
delete from public.conta_erp10_envio where entry_id = 'e5950000-0000-4000-8000-0000000000e1';
delete from public.conta_erp10_salida_partida where entry_id = 'e5950000-0000-4000-8000-0000000000e1';
select pg_temp.espera('2 · la que corrige no ha entrado', pg_temp.rect(), 'ESP5/2 serie 1 corrige ESP5/1 2026-12-02 espera');
rollback to savepoint sin_la_suya;

-- Como la lee la pantalla: con la sesión de una persona. Y el turno, no.
grant execute on function pg_temp.rect(), pg_temp.espera(text, text, text) to authenticated;
set local role authenticated;
select pg_temp.espera('2 · con la sesión de una persona', pg_temp.rect(), 'ESP5/2 serie 1 corrige ESP5/1 2026-12-02');
do $$ begin
  begin
    perform public.conta_erp10_turno_tomar('c0e20000-0000-4000-8000-0000000000e2', 'boton', 120);
    raise exception 'PRUEBA ESP5 · 5: una persona no coge el turno.';
  exception when insufficient_privilege then raise notice 'PRUEBA ESP5 · 5: el turno, solo el servidor. OK'; end;
end $$;
reset role;

-- La cola, sin el igualado de verdad: se pone aquí.
do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2';
begin
  insert into public.conta_erp10_igualado (account_id, company_id, mes, fichero, fecha_saldos, cuentas, con_diferencia, igualado_en) values (a, emp, '2026-12-01', 'prueba ESP5', '2026-12-31', 1, 0, now());
end $$;
create function pg_temp.cola() returns text language sql as $$
  select coalesce(string_agg(e.concept, '|' order by e.concept), 'nada') from public.conta_erp10_cola(50) c join public.journal_entry e on e.id = c.entry_id where e.concept like 'ESP5/%' $$;
select pg_temp.espera('3 · la cola coge la rectificativa', pg_temp.cola(), 'ESP5/2');
insert into public.conta_erp10_envio (account_id, company_id, entry_id, clase, estado, erp10_ejercicio, erp10_serie, erp10_documento, como, intentos, creado_en, cambiado_en) values
  ('c0e20000-0000-4000-8000-0000000000e0', 'c0e20000-0000-4000-8000-0000000000e2', 'e5950000-0000-4000-8000-0000000000e2', 'emitida', 'en_erp10', '2026', '1', 9002, 'excel', 2, now() - interval '3 hours', now() - interval '3 hours');
select pg_temp.espera('3 · metida a mano, para apuntarla', pg_temp.cola(), 'ESP5/2');
update public.conta_erp10_envio set intentos = 3 where entry_id = 'e5950000-0000-4000-8000-0000000000e2';
select pg_temp.espera('3 · mirada y soltada', pg_temp.cola(), 'nada');
select pg_temp.espera('4 · ya está en ERP10: sin aviso', pg_temp.corregidas(), null);
update public.conta_erp10_envio set lote_id = 'e5950000-0000-4000-8000-0000000000a1' where entry_id = 'e5950000-0000-4000-8000-0000000000e2';
select pg_temp.espera('6 · a la metida a mano no se le sube el PDF', (select count(*)::text from public.conta_erp10_pdf_pendientes(5)), '0');
update public.conta_erp10_envio set como = 'sola' where entry_id = 'e5950000-0000-4000-8000-0000000000e2';
select pg_temp.espera('6 · a la que escribió Sumied, sí', (select string_agg(p.numero, '|') from public.conta_erp10_pdf_pendientes(5) p), 'ESP5/2');
delete from public.conta_erp10_envio where entry_id = 'e5950000-0000-4000-8000-0000000000e2';
insert into public.conta_erp10_a_mano (account_id, company_id, entry_id, metida_por_nombre) values
  ('c0e20000-0000-4000-8000-0000000000e0', 'c0e20000-0000-4000-8000-0000000000e2', 'e5950000-0000-4000-8000-0000000000e2', 'prueba ESP5');
select pg_temp.espera('3 · apuntada como metida a mano, tampoco', pg_temp.cola(), 'nada');

do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2'; t1 uuid; t2 uuid;
begin
  t1 := public.conta_erp10_turno_tomar(emp, 'cola', 240);
  if t1 is null then raise exception 'PRUEBA ESP5 · 5: el primero tiene que cogerlo.'; end if;
  if public.conta_erp10_turno_tomar(emp, 'boton', 120) is not null then raise exception 'PRUEBA ESP5 · 5: dos a la vez.'; end if;
  if public.conta_erp10_turno_soltar(emp, gen_random_uuid()) then raise exception 'PRUEBA ESP5 · 5: lo ha soltado otro.'; end if;
  if not public.conta_erp10_turno_soltar(emp, t1) then raise exception 'PRUEBA ESP5 · 5: no lo suelta.'; end if;
  t2 := public.conta_erp10_turno_tomar(emp, 'boton', 120);
  if t2 is null then raise exception 'PRUEBA ESP5 · 5: suelto, se tiene que poder coger.'; end if;
  update public.conta_erp10_salida_turno set hasta = clock_timestamp() - interval '1 second' where company_id = emp;
  t1 := public.conta_erp10_turno_tomar(emp, 'cola', 240);
  if t1 is null or t1 = t2 then raise exception 'PRUEBA ESP5 · 5: uno caducado se tiene que poder coger.'; end if;
  if public.conta_erp10_turno_soltar(emp, t2) then raise exception 'PRUEBA ESP5 · 5: el caducado no suelta el de otro.'; end if;
  if has_function_privilege('authenticated', 'public.conta_erp10_turno_tomar(uuid, text, integer)', 'execute') then raise exception 'PRUEBA ESP5 · 5: el turno es solo del servidor.'; end if;
  raise notice 'PRUEBA ESP5 · 5: el turno. OK';
end $$;
select pg_temp.espera('7 · una empresa nueva', (select column_default from information_schema.columns where table_schema = 'public' and table_name = 'conta_erp10_salida_empresa' and column_name = 'rectificativas_solas'), 'true');

\i supabase/vuelta-atras/20261222T2230_dkiqch_rectificativas_solas_y_un_turno.down.sql
do $$ begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_erp10_envio' and column_name = 'por_mirar') or to_regclass('public.conta_erp10_salida_turno') is not null or to_regprocedure('public.conta_erp10_turno_tomar(uuid,text,integer)') is not null
     or pg_get_functiondef('public.conta_erp10_cola(integer)'::regprocedure) like '%ESP5%' or pg_get_functiondef('public.conta_erp10_pdf_pendientes(integer)'::regprocedure) like '%ESP5%'
     or pg_get_functiondef('public.conta_erp10_emitidas_por_salir(uuid,date)'::regprocedure) like '%ESP5%' then
    raise exception 'PRUEBA ESP5 · 7: la vuelta atrás tiene que dejarlo como estaba.';
  end if;
  raise notice 'PRUEBA ESP5 · 7: la vuelta atrás, como estaba. OK';
end $$;
rollback;
