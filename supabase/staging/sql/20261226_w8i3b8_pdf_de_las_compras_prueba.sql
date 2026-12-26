-- supabase/staging/sql/20261226_w8i3b8_pdf_de_las_compras_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261226T2100 (PAP2 · el PDF de una compra que entró en ERP10 sin él), con \i dentro de la transacción y ROLLBACK.
-- En la gestoría del núcleo (semilla K02), todo inventado (T11).
-- sin usuario: la función solo la llama el servidor (service_role).
--   1. Una compra que entró sin su PDF sale en la lista, una vez, con el documento de su asiento y el nombre sin «.pdf».
--   2. Subido, metida a mano, recién intentada o de antes de «desde»: no sale.
--   3. La vuelta atrás deja la función como estaba.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA PAP2: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
create temp table _antes on commit drop as select pg_get_functiondef('public.conta_erp10_pdf_pendientes(integer)'::regprocedure) as f;
\i supabase/migrations/20261226T2100_w8i3b8_pdf_de_las_compras_a_erp10.sql

do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2';
  ent constant uuid := 'fa920000-0000-4000-8000-0000000000e1'; lote constant uuid := 'fa920000-0000-4000-8000-0000000000a1'; v_y uuid;
begin
  update public.conta_erp10_salida_empresa set encendida = false where company_id <> emp;
  insert into public.conta_erp10_salida_empresa (company_id, account_id, encendida, codigo_erp10, largo_subcuenta, desde, cambiado_por_nombre)
  values (emp, a, true, '99999', 8, '2026-12-01', 'prueba PAP2') on conflict (company_id) do update set encendida = true, desde = '2026-12-01';
  delete from public.conta_erp10_envio where company_id = emp;
  select id into v_y from public.fiscal_year where company_id = emp and date '2026-12-04' between starts_on and ends_on;
  insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, entry_date, concept, source_type, status, confidence, reason)
  values (ent, a, emp, v_y, 2, '2026-12-04', 'Compra PAP2', 'manual', 'propuesto', 'seguro', 'Prueba PAP2');
  insert into public.journal_entry_document (account_id, company_id, entry_id, kind, storage_path, file_name, sha256, size_bytes) values
    (a, emp, ent, 'factura_recibida', a || '/pap2/uno.pdf', 'Proveedor-PAP2-7.pdf', md5('pap2') || md5('pap2'), 100);
  insert into public.conta_erp10_salida_lote (id, account_id, company_id, mes, emitidas, recibidas, asientos, ficheros)
  values (lote, a, emp, '2026-12-01', 0, 1, 0, '[{"nombre": "prueba PAP2", "filas": 1, "huella": "prueba-pap2"}]'::jsonb);
  insert into public.conta_erp10_envio (account_id, company_id, entry_id, clase, estado, erp10_ejercicio, erp10_serie, erp10_documento, lote_id, pdf, creado_en, cambiado_en)
  values (a, emp, ent, 'recibida', 'en_erp10', '2026', '2', 9007, lote, 'fallo', now() - interval '4 hours', now() - interval '4 hours');
end $$;

create function pg_temp.espera(p_paso text, p_que text) returns void language plpgsql as $$
declare v text := (select string_agg(concat_ws(' ', p.serie || '/' || p.documento, p.numero, split_part(p.ruta, '/', 3)), '|') from public.conta_erp10_pdf_pendientes(20) p);
begin
  if v is distinct from p_que then raise exception 'PRUEBA PAP2 · %: sale «%», y se esperaba «%».', p_paso, v, p_que; end if;
  raise notice 'PRUEBA PAP2 · %: %. OK', p_paso, coalesce(p_que, 'nada');
end $$;
create function pg_temp.pon(p_pdf text, p_como text, p_hace interval) returns void language sql as $$
  update public.conta_erp10_envio set pdf = p_pdf, como = p_como, cambiado_en = now() - p_hace where entry_id = 'fa920000-0000-4000-8000-0000000000e1' $$;

select pg_temp.espera('1 · ERP10 no guardó su PDF', '2/9007 Proveedor-PAP2-7 uno.pdf');
select pg_temp.pon(null, 'sola', '1 hour');
select pg_temp.espera('1 · salió antes de tenerlo', '2/9007 Proveedor-PAP2-7 uno.pdf');
select pg_temp.pon('subido', 'sola', '1 hour');
select pg_temp.espera('2 · ya subido', null);
select pg_temp.pon('fallo', 'excel', '1 hour');
select pg_temp.espera('2 · metida a mano', null);
select pg_temp.pon('fallo', 'sola', '5 minutes');
select pg_temp.espera('2 · recién intentada', null);
select pg_temp.pon('fallo', 'sola', '1 hour');
update public.conta_erp10_salida_empresa set desde = '2026-12-05' where company_id = 'c0e20000-0000-4000-8000-0000000000e2';
select pg_temp.espera('2 · de antes de «desde»', null);

\i supabase/vuelta-atras/20261226T2100_w8i3b8_pdf_de_las_compras_a_erp10.down.sql
do $$ begin
  if (select f from _antes) is distinct from pg_get_functiondef('public.conta_erp10_pdf_pendientes(integer)'::regprocedure) then raise exception 'PRUEBA PAP2 · 3: la vuelta atrás tiene que dejarla como estaba.'; end if;
  raise notice 'PRUEBA PAP2 · 3: la vuelta atrás, como estaba. OK';
end $$;
rollback;
