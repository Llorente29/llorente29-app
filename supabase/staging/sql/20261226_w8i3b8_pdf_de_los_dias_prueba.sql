-- supabase/staging/sql/20261226_w8i3b8_pdf_de_los_dias_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261226T2230 (PAP3 · los PDF de los días de caja y de Just Eat), con \i dentro de la transacción y ROLLBACK.
-- La cola, en la gestoría del núcleo (semilla K02); Just Eat, en la cuenta A. Todo inventado (T11).
-- sin usuario: la cola y la lista de dentro solo las llama el servidor (service_role); la de la persona se prueba con el administrador de A.
--   1. Un día de caja que entró sin su resumen sale en la lista, una vez; con otra clase de documento, no; una compra sigue saliendo.
--   2. Pasado el mes sigue saliendo, una vez al día.
--   3. La factura de Just Eat creada después del correo sale por su liquidación, una vez aunque el correo llegara dos; otra cuenta no la ve.
--   4. La vuelta atrás deja las funciones como estaban.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA PAP3: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
create temp table _antes on commit drop as select pg_get_functiondef('public.conta_erp10_pdf_pendientes(integer)'::regprocedure) || pg_get_functiondef('public.conta_correo_papeles_que_faltan(uuid)'::regprocedure) as f;
\i supabase/migrations/20261226T2230_w8i3b8_pdf_de_los_dias_y_de_just_eat.sql

do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2';
  ent constant uuid := 'fa920000-0000-4000-8000-0000000000e1'; dia constant uuid := 'fa920000-0000-4000-8000-0000000000e2'; lote constant uuid := 'fa920000-0000-4000-8000-0000000000a1'; v_y uuid;
begin
  update public.conta_erp10_salida_empresa set encendida = false where company_id <> emp;
  insert into public.conta_erp10_salida_empresa (company_id, account_id, encendida, codigo_erp10, largo_subcuenta, desde, cambiado_por_nombre)
  values (emp, a, true, '99999', 8, '2026-12-01', 'prueba PAP3') on conflict (company_id) do update set encendida = true, desde = '2026-12-01';
  delete from public.conta_erp10_envio where company_id = emp;
  select id into v_y from public.fiscal_year where company_id = emp and date '2026-12-04' between starts_on and ends_on;
  insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, entry_date, concept, source_type, status, confidence, reason)
  values (ent, a, emp, v_y, 2, '2026-12-04', 'Compra PAP3', 'manual', 'propuesto', 'seguro', 'Prueba PAP3'),
         (dia, a, emp, v_y, 1, '2026-12-05', 'Ventas del día PAP3', 'sales_day', 'propuesto', 'seguro', 'Prueba PAP3');
  insert into public.journal_entry_document (account_id, company_id, entry_id, kind, storage_path, file_name, sha256, size_bytes) values
    (a, emp, ent, 'factura_recibida', a || '/pap3/uno.pdf', 'Proveedor-PAP3-7.pdf', md5('pap3') || md5('pap3'), 100),
    (a, emp, dia, 'resumen_ventas', a || '/pap3/dia.pdf', 'Resumen-PAP3.pdf', md5('dia3') || md5('dia3'), 100);
  insert into public.conta_erp10_salida_lote (id, account_id, company_id, mes, emitidas, recibidas, asientos, ficheros)
  values (lote, a, emp, '2026-12-01', 1, 1, 0, '[{"nombre": "prueba PAP3", "filas": 1, "huella": "prueba-pap3"}]'::jsonb);
  insert into public.conta_erp10_envio (account_id, company_id, entry_id, clase, estado, erp10_ejercicio, erp10_serie, erp10_documento, lote_id, pdf, creado_en, cambiado_en)
  values (a, emp, ent, 'recibida', 'en_erp10', '2026', '2', 9007, lote, 'fallo', now() - interval '4 hours', now() - interval '4 hours'),
         (a, emp, dia, 'emitida', 'en_erp10', '2026', '1', 9008, lote, null, now() - interval '4 hours', now() - interval '3 hours');
end $$;

create function pg_temp.espera(p_paso text, p_que text) returns void language plpgsql as $$
declare v text := (select string_agg(concat_ws(' ', p.serie || '/' || p.documento, p.numero, split_part(p.ruta, '/', 3)), '|') from public.conta_erp10_pdf_pendientes(20) p);
begin
  if v is distinct from p_que then raise exception 'PRUEBA PAP3 · %: sale «%», y se esperaba «%».', p_paso, v, p_que; end if;
  raise notice 'PRUEBA PAP3 · %: %. OK', p_paso, coalesce(p_que, 'nada');
end $$;
create function pg_temp.pon(p_pdf text, p_creado interval, p_hace interval) returns void language sql as $$
  update public.conta_erp10_envio set pdf = p_pdf, creado_en = now() - p_creado, cambiado_en = now() - p_hace where entry_id = 'fa920000-0000-4000-8000-0000000000e2' $$;

select pg_temp.espera('1 · la compra y el día', '2/9007 Proveedor-PAP3-7 uno.pdf|1/9008 Resumen-PAP3 dia.pdf');
update public.conta_erp10_envio set pdf = 'subido' where entry_id = 'fa920000-0000-4000-8000-0000000000e1';
select pg_temp.espera('1 · solo el día', '1/9008 Resumen-PAP3 dia.pdf');
update public.journal_entry_document set kind = 'factura_recibida' where entry_id = 'fa920000-0000-4000-8000-0000000000e2';
select pg_temp.espera('1 · con otra clase de documento', null);
update public.journal_entry_document set kind = 'resumen_ventas' where entry_id = 'fa920000-0000-4000-8000-0000000000e2';
select pg_temp.pon('fallo', '10 days', '10 minutes');
select pg_temp.espera('2 · recién intentado', null);
select pg_temp.pon('fallo', '10 days', '40 minutes');
select pg_temp.espera('2 · el primer mes, cada media hora', '1/9008 Resumen-PAP3 dia.pdf');
select pg_temp.pon('fallo', '40 days', '40 minutes');
select pg_temp.espera('2 · pasado el mes, hoy ya se ha probado', null);
select pg_temp.pon('fallo', '40 days', '25 hours');
select pg_temp.espera('2 · pasado el mes, una vez al día', '1/9008 Resumen-PAP3 dia.pdf');
select pg_temp.pon('subido', '40 days', '25 hours');
select pg_temp.espera('2 · ya subido', null);

-- 3 · Just Eat, en la cuenta A.
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; e uuid; s uuid; v text;
  fac constant uuid := 'fa920000-0000-4000-8000-0000000000f1'; liq constant uuid := 'fa920000-0000-4000-8000-0000000000f2';
begin
  select id into e from public.company where account_id = a order by created_at, id limit 1;
  select id into s from public.supplier where account_id = a order by name, id limit 1;
  insert into public.supplier_invoice (id, account_id, company_id, supplier_id, invoice_number, invoice_date, status) values (fac, a, e, s, '0000093', '2026-12-05', 'en_revision');
  insert into public.channel_settlement (id, account_id, import_key, commission_invoice_id) values (liq, a, 'prueba-pap3', fac);
  insert into public.inbound_email_log (email_id, to_address, from_address, subject, company_id, account_id, outcome, detail, received_at)
  select 'prueba-pap3-' || n, 'facturas-prueba@entrada.folvy.app', 'reenvio@prueba.test', 'Fwd: Just-eat invoice: 0000093', e, a, 'liquidacion',
         jsonb_build_object('plataforma', 'justeat', 'factura_id', null, 'liquidacion_id', liq), now() + n * interval '1 minute' from generate_series(1, 2) n;
  select string_agg(f.email_id || ' ' || f.numero, '|') into v from public._conta_correo_papeles_que_faltan(e) f where f.email_id like 'prueba-pap3-%';
  if v is distinct from 'prueba-pap3-2 0000093' then raise exception 'PRUEBA PAP3 · 3: sale «%».', v; end if;
  perform set_config('request.jwt.claims', '{"sub":"c01a0000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
  select string_agg(f.email_id || ' ' || f.numero, '|') into v from public.conta_correo_papeles_que_faltan(e) f where f.email_id like 'prueba-pap3-%';
  if v is distinct from 'prueba-pap3-2 0000093' then raise exception 'PRUEBA PAP3 · 3: a su administrador le sale «%».', v; end if;
  begin
    perform public.conta_correo_papeles_que_faltan('c0e20000-0000-4000-8000-0000000000e2');
    raise exception 'PRUEBA PAP3 · 3: ve las de otra cuenta.';
  exception when insufficient_privilege then null; end;
  if has_function_privilege('authenticated', 'public._conta_correo_papeles_que_faltan(uuid)', 'execute') then raise exception 'PRUEBA PAP3 · 3: una persona llama a la de dentro.'; end if;
  if not has_function_privilege('authenticated', 'public.conta_correo_papeles_que_faltan(uuid)', 'execute') then raise exception 'PRUEBA PAP3 · 3: la persona ha perdido la suya.'; end if;
  update public.supplier_invoice set raw_document_url = a || '/pap3/je.pdf' where id = fac;
  if exists (select 1 from public._conta_correo_papeles_que_faltan(e) f where f.factura_id = fac) then raise exception 'PRUEBA PAP3 · 3: con su PDF sigue saliendo.'; end if;
  raise notice 'PRUEBA PAP3 · 3: Just Eat por su liquidación, una vez; con su PDF, no; la de otra cuenta, no. OK';
end $$;

\i supabase/vuelta-atras/20261226T2230_w8i3b8_pdf_de_los_dias_y_de_just_eat.down.sql
do $$ begin
  if (select f from _antes) is distinct from pg_get_functiondef('public.conta_erp10_pdf_pendientes(integer)'::regprocedure) || pg_get_functiondef('public.conta_correo_papeles_que_faltan(uuid)'::regprocedure)
     or to_regprocedure('public._conta_correo_papeles_que_faltan(uuid)') is not null then raise exception 'PRUEBA PAP3 · 4: la vuelta atrás tiene que dejarlas como estaban.'; end if;
  raise notice 'PRUEBA PAP3 · 4: la vuelta atrás, como estaba. OK';
end $$;
rollback;
