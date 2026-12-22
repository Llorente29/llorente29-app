-- supabase/staging/sql/20261223_wdpn13_cn5c_faltan_en_los_dos_prueba.sql
--
-- SOLO STAGING (y una base local, con la CN5b). Prueba de la 20261223T0920_wdpn13_cn5c_faltan_en_los_dos (CN5c · las emitidas que faltan en los dos lados),
-- con \i dentro de la transacción y ROLLBACK: staging no cambia. En la gestoría del núcleo (semilla K02), todo inventado (T11).
--   1. Las facturas copiadas de Cegid, en corto: las de su empresa y sus años, en céntimos; una fecha que no es una fecha, sin ella.
--   2. El correo de la noche dice las dos clases nuevas con su nombre y sus números, y suman con las demás emitidas.
--   3. La función nueva es solo del servicio, y la vuelta atrás deja el correo como estaba.
-- sin usuario: las funciones son solo del servicio, y el punto 3 comprueba que authenticated no las puede ejecutar.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA CN5c: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
-- El correo, como está antes (si ya se aplicó, el de su respaldo).
create temp table cn5c_antes as
  select coalesce((select r.huella from public.funcion_respaldo r where r.migracion = '20261223T0920_wdpn13_cn5c_faltan_en_los_dos' and r.firma like '%conta_erp10_cuadre_avisar%'),
                  md5(pg_get_functiondef('public.conta_erp10_cuadre_avisar(date, boolean)'::regprocedure))) as huella;
\i supabase/migrations/20261223T0920_wdpn13_cn5c_faltan_en_los_dos.sql
\i supabase/migrations/20261223T0920_wdpn13_cn5c_faltan_en_los_dos.sql

do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2';
  bco constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; d1 constant date := '2026-12-04'; n constant date := '2026-12-11';
  v_y uuid; v_430 uuid; v_700 uuid; v jsonb; m text;
begin
  select id into v_y from public.fiscal_year where company_id = emp and d1 between starts_on and ends_on;
  if v_y is null then raise exception 'PRUEBA CN5c · 0: falta el ejercicio 2026 del núcleo (semilla K02).'; end if;

  -- 1 · Las de la facturación de Cegid
  delete from public.conta_cegid_factura where company_id in (emp, bco);
  insert into public.conta_cegid_factura (company_id, account_id, ejercicio, serie, codigo, fecha_cegid, total) values
    (emp, a, 2026, '4', 2, 20261127, 244.38), (emp, a, 2026, '1', 10, 20261117, 12.1), (emp, a, 2026, '1', 9, 0, null), (emp, a, 2025, '1', 1, 20250102, -5), (emp, a, 2024, '1', 1, 20240102, 1),
    (bco, a, 2026, '1', 77, 20261117, 1);
  v := public.conta_erp10_cuadre_sociedad_cegid(emp, array[2025, 2026]);
  if v <> '[[2025, "1", 1, -500, "2025-01-02"], [2026, "1", 9, null, null], [2026, "1", 10, 1210, "2026-11-17"], [2026, "4", 2, 24438, "2026-11-27"]]'::jsonb then raise exception 'PRUEBA CN5c · 1: %', v; end if;
  if public.conta_erp10_cuadre_sociedad_cegid(emp, array[2023]) <> '[]'::jsonb then raise exception 'PRUEBA CN5c · 1: de un año sin facturas, ninguna.'; end if;
  raise notice 'PRUEBA CN5c · 1 OK';

  -- 2 · El correo. Una sociedad que se cuadra es la que emite desde Sumied: con una emitida que haya pasado a ERP10.
  update public.conta_erp10_salida_empresa set encendida = false where company_id <> emp;
  insert into public.conta_erp10_salida_empresa (company_id, account_id, encendida, codigo_erp10, largo_subcuenta, desde, cambiado_por_nombre) values (emp, a, true, '99901', 8, '2026-11-01', 'prueba CN5c')
  on conflict (company_id) do update set encendida = true, codigo_erp10 = excluded.codigo_erp10;
  update public.conta_erp10_salida_empresa set es_pruebas = false where company_id = emp;
  insert into public.conta_erp10_libro_ingresos (company_id, account_id, modo) values (emp, a, 'plan_general') on conflict (company_id) do update set modo = 'plan_general';
  delete from public.conta_erp10_cuadre where company_id = emp;
  delete from public.conta_erp10_envio where company_id = emp;
  v_430 := public._conta_cobro_cuenta(emp, '43000396', 'Cliente de Prueba CN5c', 'prueba CN5c');
  v_700 := public._conta_cobro_cuenta(emp, '70500396', 'Servicios', 'prueba CN5c');
  insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, entry_date, document_date, document_ref, concept, source_type, status, confidence, reason)
  values ('c5c00000-0000-4000-8000-0000000000e1', a, emp, v_y, 1, d1, d1, 'CN5C/1', 'Prueba CN5c', 'manual', 'propuesto', 'seguro', 'Prueba CN5c');
  insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, concept) values
    (a, emp, 'c5c00000-0000-4000-8000-0000000000e1', 1, v_430, 10, 0, 'x'), (a, emp, 'c5c00000-0000-4000-8000-0000000000e1', 2, v_700, 0, 10, 'x');
  insert into public.conta_erp10_envio (account_id, company_id, entry_id, clase, estado, erp10_ejercicio, erp10_serie, erp10_documento) values (a, emp, 'c5c00000-0000-4000-8000-0000000000e1', 'emitida', 'en_erp10', '2026', '1', 905);
  insert into public.party (id, account_id, name, tax_id) values ('c5c00000-0000-4000-8000-0000000000b1', a, 'Cliente emitida CN5c', 'CN5C00001');
  insert into public.customer_invoice (id, account_id, company_id, status, doc_type, origin, series_code, fiscal_year, number, number_text, issue_date, party_id, base, tax, total)
  values ('c5c00000-0000-4000-8000-0000000000c9', a, emp, 'emitida', 'factura', 'automatica', 'CN5C', 2026, 1, 'CN5C/1', d1, 'c5c00000-0000-4000-8000-0000000000b1', 10, 2.1, 12.1);
  perform public.conta_erp10_cuadre_sociedad_cerrar(jsonb_build_object('company_id', emp, 'noche', n, 'origen', 'noche', 'ejercicios', '[2026]'::jsonb, 'niveles', '[1]'::jsonb,
      'libros', '["emitida", "recibida", "cobro", "asiento"]'::jsonb, 'recuentos', '{"cobro.iguales": 4}'::jsonb, 'saldos', '[]'::jsonb, 'esperan', '[]'::jsonb),
    (select jsonb_agg(jsonb_build_object('nivel', 1, 'libro', 'emitida', 'ejercicio', 2026, 'trimestre', t.q, 'clave', 'soc|' || t.f, 'campo', t.c, 'factura', t.f, 'detalle', t.d))
       from (values ('2026/4/2', 'solo_cegid', '244,38 €, del 27/11/2026', 4), ('2026/1/10', 'solo_cegid', '12,10 €, del 17/11/2026', 4), ('2026/1/8', 'salto', 'La siguiente que hay es la 2026/1/9', null),
                    ('2026/1/7', 'solo_erp10', null, 4), ('2026/1/6', 'sin_saber', null, 4)) t(f, c, d, q)));
  if (select count(*) from public.conta_erp10_cuadre_diferencia where company_id = emp and resuelta_en is null and campo in ('solo_cegid', 'salto') and detalle is not null) <> 3 then
    raise exception 'PRUEBA CN5c · 2: las tres se guardan, con lo que se sabe de cada una.'; end if;
  v := public.conta_erp10_cuadre_avisar(n);
  if not (v ->> 'enviado')::boolean or (v ->> 'facturas_sociedad')::int <> 5 then raise exception 'PRUEBA CN5c · 2: el correo sale con cinco: %', v; end if;
  select subject || E'\n' || message into m from public.system_alert_queue where kind = 'cuadre_erp10' and debounce_kind = 'cuadre_erp10-2026-12-11';
  if position('5 diferencias con ERP10: 5 facturas emitidas (nuevas 5,' in m) = 0
     or position('· Emitidas, están en la facturación de Cegid y ni en ERP10 ni en Sumied: 2 (2026/1/10, 2026/4/2)' in m) = 0
     or position('· Emitidas, faltan esos números en los dos lados: 1 (2026/1/8)' in m) = 0
     or position('· Emitidas, están en ERP10 y no en Sumied: 1 (2026/1/7)' in m) = 0
     or position('· Emitidas, de ERP10, sin saber si son emitidas: 1 (2026/1/6)' in m) = 0 then raise exception 'PRUEBA CN5c · 2: el texto del correo: %', m; end if;
  raise notice 'PRUEBA CN5c · 2 OK';

  -- 3 · Permisos
  if has_function_privilege('anon', 'public.conta_erp10_cuadre_sociedad_cegid(uuid, integer[])', 'execute') or has_function_privilege('authenticated', 'public.conta_erp10_cuadre_sociedad_cegid(uuid, integer[])', 'execute')
     or has_function_privilege('authenticated', 'public.conta_erp10_cuadre_avisar(date, boolean)', 'execute') or not has_function_privilege('service_role', 'public.conta_erp10_cuadre_sociedad_cegid(uuid, integer[])', 'execute') then
    raise exception 'PRUEBA CN5c · 3: solo del servicio.'; end if;
  raise notice 'PRUEBA CN5c · 3 OK';
end $$;

\i supabase/vuelta-atras/20261223T0920_wdpn13_cn5c_faltan_en_los_dos.down.sql
do $$ begin
  if md5(pg_get_functiondef('public.conta_erp10_cuadre_avisar(date, boolean)'::regprocedure)) is distinct from (select huella from cn5c_antes)
     or exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'conta_erp10_cuadre_sociedad_cegid') then
    raise exception 'PRUEBA CN5c · 3: la vuelta atrás tiene que dejar el correo como estaba y quitar lo nuevo.';
  end if;
  raise notice 'PRUEBA CN5c: comprobaciones en verde';
end $$;
rollback;
