-- supabase/staging/sql/20261224_tfiyy6_soc2_alta_sociedades_proceso_prueba.sql
--
-- PRUEBA de SOC2 (20261224T1200_tfiyy6_soc2_alta_sociedades_proceso.sql). Todo dentro de una transacción que se deshace. Datos inventados.
--   1 · se aplica dos veces: el respaldo es el de antes, permisos y los 55 segundos
--   2 · cargar: una factura de diciembre apuntada en enero entra con su asiento de enero; lo que no es del año, o es del día de inicio en adelante, no pasa;
--       y un proveedor y un cliente sin NIF que salen en los dos ejercicios son UNA ficha cada uno, con su cuenta
--   3 · despertar: con la cola vacía, con el turno dado o fuera de hora no llama; con una esperando, sí
--   4 · la vuelta atrás
--
-- sin usuario: lo del servidor se llama como service_role, dentro del bloque.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA SOC2: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if not exists (select 1 from public.accounts where id = 'd5ac0000-0000-4000-8000-0000000000a0' and tax_advisor_since is not null) then
    raise exception 'PRUEBA SOC2: falta la asesoría de la semilla P01 (despacho). Pasa la semilla antes.';
  end if;
end $$;
set local statement_timeout = '180s';

-- 1 ─────────────────────────────────────────────────────────────────────────────────────
create temp table _s2 on commit drop as
  select coalesce((select r.huella from public.funcion_respaldo r where r.migracion = '20261224T1200_tfiyy6_soc2_alta_sociedades_proceso' and r.firma like 'public.conta_alta_sociedad_traer%'),
                  md5(pg_get_functiondef('public.conta_alta_sociedad_traer(uuid, uuid, text, jsonb)'::regprocedure))) as antes,
         coalesce((select r.huella from public.funcion_respaldo r where r.migracion = '20261224T1200_tfiyy6_soc2_alta_sociedades_proceso' and r.firma like 'public.conta_traer_cargar%'),
                  md5(pg_get_functiondef('public.conta_traer_cargar(uuid,text,jsonb,text)'::regprocedure))) as antes_cargar;
\i supabase/migrations/20261224T1200_tfiyy6_soc2_alta_sociedades_proceso.sql
\i supabase/migrations/20261224T1200_tfiyy6_soc2_alta_sociedades_proceso.sql
do $$ declare f text; begin
  if (select r.huella from public.funcion_respaldo r where r.migracion = '20261224T1200_tfiyy6_soc2_alta_sociedades_proceso' and r.firma like 'public.conta_alta_sociedad_traer%')
     is distinct from (select antes from _s2) then raise exception 'PRUEBA SOC2 · 1: el respaldo no es la función de antes.'; end if;
  if not exists (select 1 from pg_proc where oid = 'public.conta_alta_sociedad_traer(uuid, uuid, text, jsonb)'::regprocedure and 'statement_timeout=55s' = any (proconfig)) then
    raise exception 'PRUEBA SOC2 · 1: cargar sigue con los 8 segundos.'; end if;
  foreach f in array array['public.conta_alta_sociedad_traer(uuid, uuid, text, jsonb)', 'public.conta_alta_sociedad_despertar()'] loop
    if has_function_privilege('anon', f, 'execute') or has_function_privilege('authenticated', f, 'execute') or not has_function_privilege('service_role', f, 'execute') then
      raise exception 'PRUEBA SOC2 · 1: % la puede llamar quien no debe, o no el servidor.', f; end if;
  end loop;
  raise notice 'PRUEBA SOC2 · 1: dos veces, respaldo y permisos. OK';
end $$;

-- 2 ─────────────────────────────────────────────────────────────────────────────────────
-- Una sociedad con el turno dado: un asiento de 2025 y otro del 10 de enero de 2026 con una factura del 28 de diciembre, leídos y comprobados.
delete from public.conta_alta_sociedad;
insert into public.conta_despacho_empresa (account_id, codigo, erp10) values ('d5ac0000-0000-4000-8000-0000000000a0', '99301', '{"nif":"B00000000","nombre":"SOCIEDAD INVENTADA SOC2","contabilidad":"general"}');
insert into public.conta_alta_sociedad (id, account_id, codigo, orden, estado, turno, reservada_en, inicio, ejercicios, ok_por, ok_por_nombre, ok_texto)
values ('50c20000-0000-4000-8000-000000000001', 'd5ac0000-0000-4000-8000-0000000000a0', '99301', 1, 'en_curso', '50c20000-0000-4000-8000-0000000000f1', now(), '2026-10-01', '{2025,2026}',
        'd5ac0000-0000-4000-8000-0000000000a1', 'Prueba', 'Prueba');
create function pg_temp.asiento(p_doc int, p_fecha text) returns jsonb language sql as $f$
  select jsonb_build_object('serie', '2', 'documento', p_doc, 'fecha', replace(p_fecha, '-', '')::int, 'lineas',
    '[{"cuenta":"62900000","debe":10000,"haber":0},{"cuenta":"47200000","debe":2100,"haber":0},{"cuenta":"41000911","debe":0,"haber":12100}]'::jsonb) $f$;
create function pg_temp.datos(p_doc int, p_fecha text, p_fecha_factura text) returns jsonb language sql as $f$
  select jsonb_build_object('version', 1, 'programa', 'erp10', 'ficheros', '[]'::jsonb, 'largos', '[]'::jsonb,
    'asientos', jsonb_build_array(jsonb_build_object('clave', '2.' || p_doc, 'serie', '2', 'documento', p_doc::text, 'fecha', p_fecha, 'concepto', 'Inventado SOC2', 'apuntesLeidos', 3,
      'apuntes', '[{"cuenta":"62900000","debe":10000,"haber":0},{"cuenta":"47200000","debe":2100,"haber":0,"iva":{"tipo":21,"base":10000,"libro":"received"}},{"cuenta":"41000911","debe":0,"haber":12100}]'::jsonb)),
    'facturas', jsonb_build_array(jsonb_build_object('libro', 'recibidas', 'numero', 'S2-' || left(p_fecha, 4) || p_doc, 'fecha', p_fecha_factura, 'nif', 'B00000000', 'nombre', 'INVENTADO',
      'tramos', '[{"base":10000,"tipo":21,"cuota":2100}]'::jsonb, 'base', 10000, 'cuota', 2100, 'total', 12100, 'retencion', null, 'asiento', '2.' || p_doc || '|' || p_fecha, 'pendiente', 0)),
    'cuentas', '[{"codigo":"41000911","nombre":"PROVEEDOR INVENTADO SOC2"},{"codigo":"41000912","nombre":"PROVEEDOR INVENTADO SIN NIF"},{"codigo":"43000912","nombre":"CLIENTE INVENTADO SIN NIF"},{"codigo":"62900000","nombre":"Otros servicios"},{"codigo":"47200000","nombre":"IVA soportado"}]'::jsonb,
    'terceros', '[{"clase":"proveedor","codigo":"41000911","nombre":"PROVEEDOR INVENTADO SOC2","nombreComercial":"","nif":"B00000000"},
      {"clase":"proveedor","codigo":"41000912","nombre":"PROVEEDOR INVENTADO SIN NIF","nombreComercial":"","nif":""},{"clase":"cliente","codigo":"43000912","nombre":"CLIENTE INVENTADO SIN NIF","nombreComercial":"","nif":null}]'::jsonb) $f$;
-- Que falle, y con ese aviso (hint) o ese código.
create function pg_temp.falla(p_sql text, p_que text) returns void language plpgsql as $f$
declare v_hint text; v_estado text; v_msg text;
begin
  begin execute p_sql;
  exception when others then
    get stacked diagnostics v_hint = pg_exception_hint, v_estado = returned_sqlstate, v_msg = message_text;
    if p_que in (v_hint, v_estado) then return; end if;
    raise exception 'PRUEBA SOC2: «%» debía fallar por %, y falla por % % %', p_sql, p_que, v_estado, v_hint, v_msg;
  end;
  raise exception 'PRUEBA SOC2: «%» debía fallar por %, y ha pasado.', p_sql, p_que;
end $f$;

set local request.jwt.claims = '{"role":"service_role"}';
do $$ declare
  i constant uuid := '50c20000-0000-4000-8000-000000000001'; t constant uuid := '50c20000-0000-4000-8000-0000000000f1'; r jsonb; v_carga text; v text; v_empresa uuid;
  v_ej text; d jsonb; v_partes constant jsonb := '[{"que":"apuntes","mes":"2025-05"},{"que":"facturas","mes":"2025-05"},{"que":"apuntes","mes":"2026-01"},{"que":"facturas","mes":"2026-01"}]';
begin
  set local role service_role;
  perform public.conta_alta_sociedad_empezar(i, t, '[{"ejercicio":2025,"mes":5,"lineas":3},{"ejercicio":2026,"mes":1,"lineas":3}]', '{"nif":"B00000000","nombre":"SOCIEDAD INVENTADA SOC2","digitosPlan":8}');
  perform public.conta_alta_sociedad_pagina_guardar(i, t, '{"que":"subcuentas","mes":null,"ejercicio":"2025","pagina":0,"filas":[{"codigo":"62900000"},{"codigo":"47200000"},{"codigo":"41000911"}]}', v_partes->0 || '{"pagina":0}');
  for n in 0..3 loop
    d := case when n < 2 then pg_temp.asiento(1, '2025-05-12') else pg_temp.asiento(1, '2026-01-10') end;
    perform public.conta_alta_sociedad_pagina_guardar(i, t, v_partes->n || jsonb_build_object('ejercicio', left(v_partes->n->>'mes', 4), 'pagina', 0, 'filas', jsonb_build_array(d)),
      (v_partes->(n + 1)) || '{"pagina":0}');
  end loop;
  r := public.conta_alta_sociedad_comprobar(i, t);
  if (r->>'ok')::boolean is not true then raise exception 'PRUEBA SOC2 · 2: la inventada no pasa la comprobación: %', r; end if;
  v_empresa := (public.conta_alta_sociedad_empresa(i, t)->>'company_id')::uuid;
  -- Lo que no es del ejercicio que se dice.
  perform pg_temp.falla(format('select public.conta_alta_sociedad_traer(%L, %L, ''cargar'', %L)', i, t, jsonb_build_object('ejercicio', '2025', 'datos', pg_temp.datos(1, '2026-01-10', '2025-12-28'))), 'otro_ejercicio');
  perform pg_temp.falla(format('select public.conta_alta_sociedad_traer(%L, %L, ''cargar'', %L)', i, t, jsonb_build_object('ejercicio', '2026', 'datos', pg_temp.datos(9, '2026-10-01', '2026-10-01'))), 'otro_ejercicio');
  foreach v_ej in array array['2025', '2026'] loop
    r := public.conta_alta_sociedad_traer(i, t, 'cargar', jsonb_build_object('ejercicio', v_ej, 'datos', case v_ej when '2025' then pg_temp.datos(1, '2025-05-12', '2025-05-10') else pg_temp.datos(1, '2026-01-10', '2025-12-28') end));
    v_carga := r->>'carga';
    if (r->>'acabado')::boolean is not true or (r#>>'{cuentas,facturas_recibidas}')::int <> 1 or (r#>>'{cuentas,casadas}')::int <> 1 or (r#>>'{cuentas,fuera_facturas}')::int <> 0 then
      raise exception 'PRUEBA SOC2 · 2: la factura de % no entra con su asiento: %', v_ej, r->'cuentas'; end if;
    r := public.conta_alta_sociedad_traer(i, t, 'comparar', jsonb_build_object('carga', v_carga));
    if (r->>'comparado')::boolean is not true or jsonb_array_length(r->'diferencias') <> 0 then raise exception 'PRUEBA SOC2 · 2: % no cuadra: %', v_ej, r; end if;
    perform public.conta_alta_sociedad_traer(i, t, 'dar_por_bueno', jsonb_build_object('carga', v_carga));
    reset role;
    perform public.conta_traer_dar_trabajar(v_carga::uuid);
    set local role service_role;
    if public.conta_alta_sociedad_traer(i, t, 'avance', jsonb_build_object('carga', v_carga))->>'estado' <> 'hecho' then raise exception 'PRUEBA SOC2 · 2: % no se da por bueno.', v_ej; end if;
  end loop;
  -- Con las dos dentro, entra entera, sin ningún motivo que dar.
  r := public.conta_alta_sociedad_activar(i, t, '[{"ejercicio":2025,"mes":5,"lineas":3},{"ejercicio":2026,"mes":1,"lineas":3}]');
  if (r->>'hecho')::boolean is not true then raise exception 'PRUEBA SOC2 · 2: no se activa: %', r; end if;
  reset role;
  select concat_ws(' ', f.invoice_date, j.entry_date) into v from public.supplier_invoice f join public.journal_entry j on j.id = f.journal_entry_id where f.company_id = v_empresa and j.entry_date >= '2026-01-01';
  if v is distinct from '2025-12-28 2026-01-10' then raise exception 'PRUEBA SOC2 · 2: la de diciembre no está en enero: %', v; end if;
  select concat_ws(' ', (select count(*) from public.supplier where legal_name = 'PROVEEDOR INVENTADO SIN NIF'), (select count(*) from public.party where name = 'CLIENTE INVENTADO SIN NIF'),
    (select count(*) from public.company_account_link k join public.company_account c on c.id = k.company_account_id where k.company_id = v_empresa and k.role = 'principal' and c.code in ('41000912', '43000912'))) into v;
  if v <> '1 1 2' then raise exception 'PRUEBA SOC2 · 2: los que no tienen NIF se repiten o se quedan sin cuenta (proveedores, clientes, enlaces): %', v; end if;
  raise notice 'PRUEBA SOC2 · 2: %. OK', r->>'texto';
end $$;

-- 3 ─────────────────────────────────────────────────────────────────────────────────────
-- La llamada de verdad va en la cola de net.http_post, que se deshace con la transacción: no sale nada. Depende de la hora y del secreto del Vault, que en
-- local no están: ahí llega a pedirlo, que es lo que se mira.
create function pg_temp.despierta() returns boolean language plpgsql as $f$ begin
  return public.conta_alta_sociedad_despertar();
exception when undefined_table or invalid_schema_name or undefined_function or object_not_in_prerequisite_state then return true;
end $f$;
do $$ declare v_ventana boolean := public._conta_alta_bloque_en_ventana(now()); begin
  if pg_temp.despierta() then raise exception 'PRUEBA SOC2 · 3: despierta sin nada que hacer.'; end if;
  insert into public.conta_alta_sociedad (account_id, codigo, orden, inicio, ejercicios, ok_por, ok_por_nombre, ok_texto)
  values ('d5ac0000-0000-4000-8000-0000000000a0', '99302', 2, '2026-10-01', '{2025,2026}', 'd5ac0000-0000-4000-8000-0000000000a1', 'Prueba', 'Prueba');
  if pg_temp.despierta() <> v_ventana then raise exception 'PRUEBA SOC2 · 3: con una esperando, al revés de lo que toca a esta hora.'; end if;
  update public.conta_alta_sociedad set siguiente_intento = now() + interval '2 minutes' where codigo = '99302';
  if pg_temp.despierta() then raise exception 'PRUEBA SOC2 · 3: no espera al siguiente intento.'; end if;
  update public.conta_alta_sociedad set siguiente_intento = null, estado = 'en_curso', turno = gen_random_uuid(), reservada_en = now() where codigo = '99302';
  if pg_temp.despierta() then raise exception 'PRUEBA SOC2 · 3: despierta con el turno dado.'; end if;
  update public.conta_alta_sociedad set reservada_en = now() - interval '6 minutes' where codigo = '99302';
  if pg_temp.despierta() <> v_ventana then raise exception 'PRUEBA SOC2 · 3: no recoge una pasada que se cortó.'; end if;
  raise notice 'PRUEBA SOC2 · 3: despertar (a esta hora %). OK', case when v_ventana then 'toca' else 'no toca' end;
end $$;

-- 4 ─────────────────────────────────────────────────────────────────────────────────────
\i supabase/vuelta-atras/20261224T1200_tfiyy6_soc2_alta_sociedades_proceso.down.sql
do $$ begin
  if to_regprocedure('public.conta_alta_sociedad_despertar()') is not null then raise exception 'PRUEBA SOC2 · 4: la vuelta atrás deja la que despierta.'; end if;
  if md5(pg_get_functiondef('public.conta_alta_sociedad_traer(uuid, uuid, text, jsonb)'::regprocedure)) is distinct from (select antes from _s2) then raise exception 'PRUEBA SOC2 · 4: traer no vuelve a ser la de antes.'; end if;
  if md5(pg_get_functiondef('public.conta_traer_cargar(uuid,text,jsonb,text)'::regprocedure)) is distinct from (select antes_cargar from _s2) then raise exception 'PRUEBA SOC2 · 4: cargar no vuelve a ser la de antes.'; end if;
  if has_function_privilege('authenticated', 'public.conta_alta_sociedad_traer(uuid, uuid, text, jsonb)', 'execute') then raise exception 'PRUEBA SOC2 · 4: la vuelta atrás la abre.'; end if;
  raise notice 'PRUEBA SOC2 · 4: la vuelta atrás. OK';
end $$;
rollback;
