-- supabase/staging/sql/20261226_5mwsfb_permiso_trimestre_pasado_prueba.sql
--
-- SOLO STAGING. Prueba del PER1 (las 20261226T0900 y T0910 de 5mwsfb): dos veces dentro de la transacción y ROLLBACK. Un autónomo INVENTADO (T11) en la
-- gestoría de ejemplo del núcleo. Nombra lo cambiado: public.conta_erp10_traida_libros_reservar, public.conta_erp10_traida_libros_meter,
-- public.conta_erp10_traida_libros_acabar, public._conta_traida_libros_mal_casado y public.conta_impuesto_303_apuntes.
--   1. sin permiso, la emitida del 3T de 2025 no entra;
--   2. con él, la reserva lo dice, lo que espera no se aparta al acabar, y la emitida entra; la del 4T de 2025, que no lo tiene, no;
--   3. es solo de emitidas; caducado, no vale; ni con el 130 de ese trimestre o de uno posterior del año presentado en Sumied;
--   4. el 303: la recibida 8 va a la intracomunitaria y la 11, a la inversión del sujeto pasivo, sea de donde sea el proveedor;
--   5. la tabla no se ve con sesión; la vuelta atrás deja las funciones como estaban.
-- sin usuario: todo lo hace el servicio, que no tiene sesión.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA PER1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';
create temporary table per1_antes as select f, md5(pg_get_functiondef(f::regprocedure)) huella, strpos(pg_get_functiondef(f::regprocedure), '/* PER1 */') > 0 ya
  from unnest(array['public.conta_erp10_traida_libros_reservar()', 'public.conta_erp10_traida_libros_meter(uuid,text,jsonb,jsonb,text[])', 'public._conta_traida_libros_mal_casado(uuid,text,date,uuid)',
    'public.conta_erp10_traida_libros_acabar(uuid,text,text[],text[],jsonb,boolean,jsonb)', 'public.conta_impuesto_303_apuntes(uuid,integer,text)']) f;
\i supabase/migrations/20261226T0900_5mwsfb_permiso_trimestre_pasado.sql
\i supabase/migrations/20261226T0910_5mwsfb_traer_emitidas_que_faltan.sql
\i supabase/migrations/20261226T0900_5mwsfb_permiso_trimestre_pasado.sql
\i supabase/migrations/20261226T0910_5mwsfb_traer_emitidas_que_faltan.sql

insert into public.conta_grupo_estimacion (tipo, codigo, descripcion, tipo_oficial) values ('ingresos', '01', 'VENTAS', 'Ingresos'), ('gastos', '14', 'GASTO DE PRUEBA', 'Otros gastos') on conflict do nothing;

create function pg_temp.emitida(p_num int, p_fecha date) returns jsonb language sql as $f$
  select jsonb_build_object('ejercicio', extract(year from p_fecha)::int, 'actividad', 1, 'numero', p_num, 'fecha', p_fecha, 'nif', 'B00000000', 'cliente', 'CLIENTE INVENTADO', 'factura', 'P-' || p_num, 'grupo', '01',
    'concepto', 'x', 'tramos', '[{"base":100,"pct":21,"cuota":21}]'::jsonb, 'recargo', 0, 'retencion', null, 'total', 121, 'suplido', 0, 'cobrada', null, 'importe_cobrado', null) $f$;
create function pg_temp.pasa(d jsonb) returns jsonb language plpgsql as $f$
declare emp constant uuid := 'c0e2a1a1-0000-4000-8000-0000000000f1'; k text := concat_ws('|', 'emitida', d->>'ejercicio', d->>'actividad', d->>'numero');
begin
  perform public.conta_erp10_traida_libros_vistos(emp, jsonb_build_array(jsonb_build_object('clave', k, 'fecha', d->>'fecha', 'factura', d->>'factura', 'tercero', 'INVENTADO', 'importe', 121)));
  update public.conta_erp10_traida_libros_doc set primero_en = now() - interval '9 minutes' where company_id = emp and clave = k;
  return public.conta_erp10_traida_libros_meter(emp, k, d, '[{"numero":1,"actividad_id":"c0e2a1a1-0000-4000-8000-0000000000f2"}]', array[k]);
end $f$;

do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e2a1a1-0000-4000-8000-0000000000f1'; act constant uuid := 'c0e2a1a1-0000-4000-8000-0000000000f2';
  g jsonb; d jsonb; t text; v_inv uuid; r record;
begin
  delete from public.conta_erp10_traida_libros_cuenta;
  insert into public.company (id, account_id, legal_name, tax_id, tax_id_type, entity_kind, is_active) values (emp, a, 'AUTONOMO DE PRUEBA PER1', '00000000T', 'nif_es', 'self_employed', true);
  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (emp, a, 'directa_simplificada') on conflict (company_id) do update set tax_regime = 'directa_simplificada';
  insert into public.company_activity (id, account_id, company_id, kind, description, is_main, erp10_number, started_on, income_group, expense_group)
  values (act, a, emp, 'professional', 'ACTIVIDAD DE PRUEBA PER1', true, 1, '2020-01-01', '01', '14');
  insert into public.conta_erp10_salida_empresa (company_id, account_id, encendida, codigo_erp10, largo_subcuenta, desde) values (emp, a, true, '99011', 8, '2026-10-01');
  insert into public.conta_erp10_traida_libros_cuenta (account_id, modo) values (a, 'encendido') on conflict (account_id) do update set modo = 'encendido';
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);

  -- 1 · Sin permiso.
  g := pg_temp.pasa(pg_temp.emitida(1, '2025-08-10'));
  if g->>'estado' <> 'retenido' or g->>'motivo' not like 'Es de 2025%' then raise exception 'PRUEBA PER1 · 1: %', g; end if;

  -- 2 · Con permiso.
  insert into public.conta_erp10_traida_libros_permiso (company_id, account_id, ejercicio, trimestre, quien_nombre, motivo) values (emp, a, 2025, 3, 'Prueba', 'Prueba');
  g := public.conta_erp10_traida_libros_reservar();
  if g->>'company_id' <> emp::text or g->'permisos' <> '[{"tipos": ["emitida"], "ejercicio": 2025, "trimestre": 3}]'::jsonb then raise exception 'PRUEBA PER1 · 2, la reserva: %', g; end if;
  update public.conta_erp10_traida_libros_doc set estado = 'espera', mirado_en = null, motivo = null, retenido_en = null where company_id = emp and numero = '1';
  perform public.conta_erp10_traida_libros_acabar(emp, null, array['emitida|2025'], array['emitida|2025|1|1'], '{"emitida|2025": "1/1"}', true);
  if (select estado from public.conta_erp10_traida_libros_doc where company_id = emp and numero = '1') <> 'espera' then raise exception 'PRUEBA PER1 · 2: al acabar se aparta lo que tiene permiso.'; end if;
  if (select firmas ? 'emitida|2025' from public.conta_erp10_traida_libros where company_id = emp) then raise exception 'PRUEBA PER1 · 2: guarda la firma con algo esperando.'; end if;
  g := pg_temp.pasa(pg_temp.emitida(1, '2025-08-10'));
  if g->>'estado' <> 'entrado' or (select count(*) from public.conta_estimacion_emitida where company_id = emp and ejercicio = 2025 and total = 121) <> 1 then raise exception 'PRUEBA PER1 · 2: %', g; end if;
  g := pg_temp.pasa(pg_temp.emitida(2, '2025-11-10'));
  if g->>'estado' <> 'retenido' then raise exception 'PRUEBA PER1 · 2: entra la de otro trimestre: %', g; end if;

  -- 3 · Caducado.
  update public.conta_erp10_traida_libros_permiso set hasta = now() - interval '1 minute' where company_id = emp;
  g := pg_temp.pasa(pg_temp.emitida(3, '2025-09-10'));
  if g->>'estado' <> 'retenido' then raise exception 'PRUEBA PER1 · 3: entra con el permiso caducado: %', g; end if;
  update public.conta_erp10_traida_libros_permiso set hasta = now() + interval '1 day' where company_id = emp;
  if not public._conta_traida_libros_permiso(emp, '2025-09-10', 'emitida') or public._conta_traida_libros_permiso(emp, null, 'emitida')
     or public._conta_traida_libros_permiso(emp, '2025-09-10', 'recibida') then raise exception 'PRUEBA PER1 · 3: el permiso no se lee bien.'; end if;
  -- Presentado en Sumied el 130 del trimestre siguiente, que acumula: ni con permiso.
  set local session_replication_role = replica;
  insert into public.conta_modelo_fraccionado (account_id, company_id, modelo, ejercicio, trimestre, estado, casillas, presentado_el, presentado_en) values (a, emp, '130', 2025, 4, 'presentado', '{}', '2026-01-15', now());
  set local session_replication_role = origin;
  if public._conta_traida_libros_permiso(emp, '2025-09-10', 'emitida') then raise exception 'PRUEBA PER1 · 3: hay permiso con el 130 presentado en Sumied.'; end if;
  delete from public.conta_erp10_traida_libros_permiso where company_id = emp;

  -- 4 · La casilla de la 8 (proveedor sin letras de país) y la 11 (proveedor de Irlanda).
  for r in select * from (values (8, '862000000', 81), (11, 'IE0000000A', 82)) x(tipo, nif, n) loop
    insert into public.supplier_invoice (account_id, company_id, invoice_number, invoice_date, issuer_tax_id, tax_base_total, tax_total, grand_total, status, doc_kind)
    values (a, emp, 'EQ-' || r.n, '2025-05-13', r.nif, 1000, 210, 1000, 'aprobada', 'invoice') returning id into v_inv;
    insert into public.conta_estimacion_grupo (account_id, company_id, documento, documento_id, grupo, actividad_id) values (a, emp, 'recibida', v_inv, '14', act);
    insert into public.conta_estimacion_erp10 (account_id, company_id, tipo, ejercicio, actividad, numero, documento_id, como) values (a, emp, 'recibida', 2025, 1, r.n, v_inv, 'nueva');
    insert into public.conta_estimacion_erp10_tipo (account_id, company_id, ejercicio, actividad, numero, tipo_factura) values (a, emp, 2025, 1, r.n, r.tipo);
  end loop;
  select string_agg(format('%s:%s:%s', number, operation_key, coalesce(reverse_charge, false)), ' ' order by number) into t from public.conta_impuesto_303_apuntes(emp, 2025, '2T');
  if t is distinct from 'EQ-81:09:f EQ-82:01:t' then raise exception 'PRUEBA PER1 · 4: %', t; end if;

  -- 5 · Quién.
  if has_table_privilege('authenticated', 'public.conta_erp10_traida_libros_permiso', 'select') or has_function_privilege('authenticated', 'public._conta_traida_libros_permiso(uuid,date,text)', 'execute') then
    raise exception 'PRUEBA PER1 · 5: con sesión se ve o se llama.';
  end if;
end $$;

\i supabase/vuelta-atras/20261226T0910_5mwsfb_traer_emitidas_que_faltan.down.sql
\i supabase/vuelta-atras/20261226T0900_5mwsfb_permiso_trimestre_pasado.down.sql
do $$ declare v text; begin
  select string_agg(a.f, ', ') into v from per1_antes a where not a.ya and a.huella <> md5(pg_get_functiondef(a.f::regprocedure));
  if v is not null then raise exception 'PRUEBA PER1 · 5: la vuelta atrás no deja como estaba: %', v; end if;
  if to_regclass('public.conta_erp10_traida_libros_permiso') is not null and not (select bool_or(ya) from per1_antes) then raise exception 'PRUEBA PER1 · 5: la tabla sigue.'; end if;
  raise notice 'PRUEBA PER1: bien.';
end $$;
rollback;
