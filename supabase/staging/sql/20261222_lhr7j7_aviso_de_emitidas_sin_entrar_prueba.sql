-- supabase/staging/sql/20261222_lhr7j7_aviso_de_emitidas_sin_entrar_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261222T1900 (ESP4 · aviso de las emitidas que no han entrado en ERP10), con \i dentro de la
-- transacción y ROLLBACK: staging no cambia. En la gestoría del núcleo (semilla K02), todo
-- inventado (T11): seis emitidas de diciembre (con PDF, sin PDF, de prueba, en ERP10, que no pudo y de hace un rato).
--   1. Se cuentan las tres que faltan, con su porqué; ni la de prueba, ni la que está en ERP10, ni la reciente.
--   2. El correo: uno, y la segunda vez no se repite; con una nueva, otro; pasado un día, otra vez.
--   3. La metida a mano deja de contar. La salida sola apagada en un autónomo, se dice.
--   4. Un PDF que falta sale en conta_erp10_pdf_pendientes a la media hora; el subido, no.
--   5. El interruptor: lo cambia un administrador, con su frase; sin la salida encendida, no.
--   6. La vuelta atrás.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA ESP4: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
\i supabase/migrations/20261222T1900_lhr7j7_aviso_de_emitidas_sin_entrar.sql

do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2';
  lote constant uuid := 'e5940000-0000-4000-8000-0000000000a1'; v_y uuid; v_430 uuid; v_705 uuid; r record;
begin
  -- Solo cuenta esta empresa: las demás con la salida encendida en staging, apagadas (rollback).
  update public.conta_erp10_salida_empresa set encendida = false where company_id <> emp;
  select id into v_y from public.fiscal_year where company_id = emp and date '2026-12-04' between starts_on and ends_on;
  insert into public.conta_erp10_salida_empresa (company_id, account_id, encendida, codigo_erp10, largo_subcuenta, desde, cambiado_por_nombre, facturas_al_emitir)
  values (emp, a, true, '99999', 8, '2026-12-01', 'prueba ESP4', true)
  on conflict (company_id) do update set encendida = true, desde = '2026-12-01', facturas_al_emitir = true;
  delete from public.conta_erp10_facturas_fuera where company_id = emp;
  delete from public.conta_erp10_libro_ingresos where company_id = emp;
  insert into public.party (id, account_id, name) values ('e5940000-0000-4000-8000-0000000000b1', a, 'Cliente de Prueba ESP4, S.L.');
  v_430 := public._conta_cobro_cuenta(emp, '43000394', 'Cliente de Prueba ESP4, S.L.', 'prueba ESP4');
  v_705 := public._conta_cobro_cuenta(emp, '70500000', 'Prestaciones de servicios', 'prueba ESP4');
  for r in select * from (values (1, 'p/1.pdf', 5), (2, null, 5), (3, 'p/3.pdf', 5), (4, 'p/4.pdf', 5), (5, 'p/5.pdf', 5), (6, 'p/6.pdf', 1)) t(n, pdf, horas) loop
    insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, entry_date, concept, source_type, status, confidence, reason) values
      (('e5940000-0000-4000-8000-0000000000e' || r.n)::uuid, a, emp, v_y, 1, '2026-12-04', 'ESP4/' || r.n, 'customer_invoice', 'propuesto', 'seguro', 'Prueba ESP4');
    insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, concept) values
      (a, emp, ('e5940000-0000-4000-8000-0000000000e' || r.n)::uuid, 1, v_430, 10, 0, 'ESP4/' || r.n),
      (a, emp, ('e5940000-0000-4000-8000-0000000000e' || r.n)::uuid, 2, v_705, 0, 10, 'ESP4/' || r.n);
    update public.journal_entry set status = 'validado', number = 9400 + r.n, validated_at = now() - make_interval(hours => r.horas), hash = md5('esp4' || r.n), chain_seq = 94000 + r.n where id = ('e5940000-0000-4000-8000-0000000000e' || r.n)::uuid;
    insert into public.customer_invoice (id, account_id, company_id, status, doc_type, origin, series_code, fiscal_year, number, number_text,
                                         issue_date, party_id, base, tax, total, entry_id, pdf_path, issued_at) values
      (('e5940000-0000-4000-8000-0000000000c' || r.n)::uuid, a, emp, 'emitida', 'factura', 'automatica', 'ESP4', 2026, r.n, 'ESP4/' || r.n,
       '2026-12-04', 'e5940000-0000-4000-8000-0000000000b1', 10, 0, 10, ('e5940000-0000-4000-8000-0000000000e' || r.n)::uuid, r.pdf, now() - make_interval(hours => r.horas));
  end loop;
  insert into public.conta_factura_sumied_emitida (company_id, account_id, mes, serie, cliente, invoice_id, emitida_por, prueba) values
    (emp, a, '2026-12', 'ESP4', 394, 'e5940000-0000-4000-8000-0000000000c3', 'prueba ESP4', true);
  insert into public.conta_erp10_salida_lote (id, account_id, company_id, mes, emitidas, recibidas, asientos, ficheros) values (lote, a, emp, '2026-12-01', 1, 0, 0, '[{"nombre": "prueba ESP4", "filas": 1, "huella": "prueba-esp4"}]'::jsonb);
  insert into public.conta_erp10_salida_partida (account_id, company_id, lote_id, entry_id, clase, huella) values (a, emp, lote, 'e5940000-0000-4000-8000-0000000000e4', 'emitida', 'prueba-esp4');
  insert into public.conta_erp10_envio (account_id, company_id, entry_id, clase, estado, erp10_ejercicio, erp10_serie, erp10_documento, lote_id, pdf, cambiado_en) values
    (a, emp, 'e5940000-0000-4000-8000-0000000000e4', 'emitida', 'en_erp10', '2026', '1', 9004, lote, null, now() - interval '1 hour');
  insert into public.conta_erp10_envio (account_id, company_id, entry_id, clase, estado, motivo, como) values
    (a, emp, 'e5940000-0000-4000-8000-0000000000e5', 'emitida', 'no_pudo', 'Es una rectificativa (inventado)', 'excel');
end $$;

create function pg_temp.faltan() returns text language sql as $$
  select string_agg(s.numero || ' ' || s.porque, ' | ' order by s.numero) from public._conta_erp10_emitidas_sin_entrar() s where s.company_id = 'c0e20000-0000-4000-8000-0000000000e2' $$;
create function pg_temp.espera(p_paso text, p_es text, p_que text) returns void language plpgsql as $$
begin
  if p_es is distinct from p_que then raise exception 'PRUEBA ESP4 · %: sale «%», y se esperaba «%».', p_paso, p_es, p_que; end if;
  raise notice 'PRUEBA ESP4 · %: %. OK', p_paso, coalesce(p_que, 'nada');
end $$;

select pg_temp.espera('1', pg_temp.faltan(), 'ESP4/1 sigue en la cola de salida | ESP4/2 le falta su PDF en Sumied | ESP4/5 Es una rectificativa (inventado)');

delete from public.system_alert_queue where kind = 'facturas_sin_entrar_erp10';
select pg_temp.espera('2 · el primer correo', (select concat_ws(' ', x->>'enviado', x->>'facturas', x->>'importe') from public.conta_erp10_sin_entrar_avisar() x), 'true 3 30.00');
select pg_temp.espera('2 · su asunto', (select string_agg(subject, '|') from public.system_alert_queue where kind = 'facturas_sin_entrar_erp10'), '3 facturas emitidas sin entrar en ERP10 (30,00 €)');
select pg_temp.espera('2 · no se repite', public.conta_erp10_sin_entrar_avisar()->>'motivo', 'ya avisado');
update public.system_alert_queue set status = 'sent', debounce_kind = debounce_kind || '-antes' where kind = 'facturas_sin_entrar_erp10';
update public.customer_invoice set issued_at = now() - interval '3 hours' where id = 'e5940000-0000-4000-8000-0000000000c6';
select pg_temp.espera('2 · con una nueva, otro', (select concat_ws(' ', x->>'enviado', x->>'facturas', x->>'nuevas') from public.conta_erp10_sin_entrar_avisar() x), 'true 4 1');
update public.system_alert_queue set status = 'sent', debounce_kind = debounce_kind || '-antes' where kind = 'facturas_sin_entrar_erp10';
update public.conta_erp10_sin_entrar_aviso set ultimo_en = now() - interval '24 hours';
select pg_temp.espera('2 · pasado un día, otra vez', (select concat_ws(' ', x->>'enviado', x->>'nuevas') from public.conta_erp10_sin_entrar_avisar() x), 'true 0');

insert into public.conta_erp10_a_mano (account_id, company_id, entry_id, metida_por_nombre) values
  ('c0e20000-0000-4000-8000-0000000000e0', 'c0e20000-0000-4000-8000-0000000000e2', 'e5940000-0000-4000-8000-0000000000e5', 'prueba ESP4');
select pg_temp.espera('3 · la metida a mano ya no cuenta', pg_temp.faltan(), 'ESP4/1 sigue en la cola de salida | ESP4/2 le falta su PDF en Sumied | ESP4/6 sigue en la cola de salida');
insert into public.conta_erp10_libro_ingresos (company_id, account_id, modo, actividad, grupos, cambiado_por_nombre)
values ('c0e20000-0000-4000-8000-0000000000e2', 'c0e20000-0000-4000-8000-0000000000e0', 'libro_ingresos', '1', '{"*":"01"}'::jsonb, 'prueba ESP4');
select pg_temp.espera('3 · un autónomo con la salida sola apagada', (select string_agg(distinct s.porque, '|') || ' ' || count(*) from public._conta_erp10_emitidas_sin_entrar() s), 'la salida sola está apagada en esta empresa 5');
delete from public.conta_erp10_libro_ingresos where company_id = 'c0e20000-0000-4000-8000-0000000000e2';

select pg_temp.espera('4 · el PDF que falta', (select string_agg(p.numero || ' ' || p.documento || ' ' || p.ruta, '|') from public.conta_erp10_pdf_pendientes(5) p), 'ESP4/4 9004 p/4.pdf');
update public.conta_erp10_envio set pdf = 'fallo', cambiado_en = now() where entry_id = 'e5940000-0000-4000-8000-0000000000e4';
select pg_temp.espera('4 · recién fallado, espera', (select count(*)::text from public.conta_erp10_pdf_pendientes(5)), '0');
update public.conta_erp10_envio set pdf = 'subido', cambiado_en = now() - interval '1 hour' where entry_id = 'e5940000-0000-4000-8000-0000000000e4';
select pg_temp.espera('4 · subido, ya no', (select count(*)::text from public.conta_erp10_pdf_pendientes(5)), '0');

select public.conta_erp10_sin_pdf_despertar(); -- sin PDF por reponer no llama a nadie

select pg_temp.espera('5 · apagar', left(public.conta_erp10_facturas_al_emitir_poner('c0e20000-0000-4000-8000-0000000000e2', false)->>'texto', 8), 'Apagado:');
select pg_temp.espera('5 · encender', left(public.conta_erp10_facturas_al_emitir_poner('c0e20000-0000-4000-8000-0000000000e2', true)->>'texto', 10), 'Encendido:');
do $$ begin
  update public.conta_erp10_salida_empresa set encendida = false where company_id = 'c0e20000-0000-4000-8000-0000000000e2';
  begin
    perform public.conta_erp10_facturas_al_emitir_poner('c0e20000-0000-4000-8000-0000000000e2', true);
    raise exception 'PRUEBA ESP4 · 5: sin la salida encendida no se puede.';
  exception when check_violation then raise notice 'PRUEBA ESP4 · 5: sin la salida encendida, no. OK'; end;
end $$;

\i supabase/vuelta-atras/20261222T1900_lhr7j7_aviso_de_emitidas_sin_entrar.down.sql
do $$ begin
  if to_regprocedure('public.conta_erp10_sin_entrar_avisar()') is not null or to_regclass('public.conta_erp10_sin_entrar_aviso') is not null
     or to_regprocedure('public.conta_erp10_pdf_pendientes(integer)') is not null or to_regprocedure('public.conta_erp10_sin_pdf_despertar()') is not null then
    raise exception 'PRUEBA ESP4 · 6: la vuelta atrás tiene que dejarlo como estaba.';
  end if;
  raise notice 'PRUEBA ESP4 · 6: la vuelta atrás, como estaba. OK';
end $$;
rollback;
