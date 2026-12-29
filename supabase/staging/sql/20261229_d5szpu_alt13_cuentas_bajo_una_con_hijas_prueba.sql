-- supabase/staging/sql/20261229_d5szpu_alt13_cuentas_bajo_una_con_hijas_prueba.sql
--
-- PRUEBA de ALT13 (20261229T1730_d5szpu_alt13_cuentas_bajo_una_con_hijas.sql). Todo dentro de una transacción que se deshace. Datos inventados.
--   1 · se aplica dos veces: respaldos
--   2 · una sociedad que usa la 28100000 y la 43011111 entra entera: cuelgan de la 281 y de la 430, propias y traídas, y el plan sigue siendo el de pymes
--   3 · una cuenta sin madre de 3 dígitos para, como antes; y una que solo tiene hoja en el plan normal pide el normal, como antes
--   4 · lo nuevo de cada día: una cuenta nueva bajo la 430 entra
--   5 · la vuelta atrás
--
-- sin usuario: lo del servidor se llama como service_role, dentro del bloque.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA ALT13: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if not exists (select 1 from public.accounts where id = 'd5ac0000-0000-4000-8000-0000000000a0' and tax_advisor_since is not null) then
    raise exception 'PRUEBA ALT13: falta la asesoría de la semilla P01 (despacho). Pasa la semilla antes.';
  end if;
end $$;
set local statement_timeout = '180s';

-- 1 ─────────────────────────────────────────────────────────────────
create temp table _f on commit drop as select f, coalesce((select r.huella from public.funcion_respaldo r where r.migracion = '20261229T1730' and r.firma::regprocedure = f::regprocedure),
                                                          md5(pg_get_functiondef(f::regprocedure))) antes
  from unnest(array['public.conta_alta_sociedad_comprobar(uuid,uuid)', 'public.conta_traer_cargar(uuid,text,jsonb,text)', 'public._conta_traer_lo_nuevo(uuid,date,date,jsonb,text,boolean)']) f;
\i supabase/migrations/20261229T1730_d5szpu_alt13_cuentas_bajo_una_con_hijas.sql
create temp table _g on commit drop as select f, md5(pg_get_functiondef(f::regprocedure)) nueva from _f;
\i supabase/migrations/20261229T1730_d5szpu_alt13_cuentas_bajo_una_con_hijas.sql
do $$ begin
  if exists (select 1 from _g where nueva <> md5(pg_get_functiondef(f::regprocedure))) then raise exception 'PRUEBA ALT13 · 1: la segunda vez cambia algo.'; end if;
  if (select count(*) from public.funcion_respaldo r join _f on r.firma::regprocedure = _f.f::regprocedure and r.huella = _f.antes where r.migracion = '20261229T1730') <> 3 then
    raise exception 'PRUEBA ALT13 · 1: los respaldos no son las funciones de antes.'; end if;
  raise notice 'PRUEBA ALT13 · 1: dos veces y respaldos. OK';
end $$;

-- 2 y 3 ─────────────────────────────────────────────────────────────
delete from public.conta_alta_sociedad;
insert into public.conta_despacho_empresa (account_id, codigo, erp10) values ('d5ac0000-0000-4000-8000-0000000000a0', '99411', '{"nif":"B00000000","nombre":"SOCIEDAD INVENTADA ALT13","contabilidad":"general"}');
-- Un asiento por pareja de cuentas: 10,00 € de la primera a la segunda.
create function pg_temp.lineas(p_debe text, p_haber text) returns jsonb language sql as $f$
  select jsonb_build_array(jsonb_build_object('cuenta', p_debe, 'debe', 1000, 'haber', 0), jsonb_build_object('cuenta', p_haber, 'debe', 0, 'haber', 1000)) $f$;
create function pg_temp.datos(p_fecha text, p_parejas text[], p_desde int default 0) returns jsonb language sql as $f$
  select jsonb_build_object('version', 1, 'programa', 'erp10', 'ficheros', '[]'::jsonb, 'largos', '[]'::jsonb, 'facturas', '[]'::jsonb, 'terceros', '[]'::jsonb,
    'asientos', (select jsonb_agg(jsonb_build_object('clave', '3.' || (n + p_desde), 'serie', '3', 'documento', (n + p_desde)::text, 'fecha', p_fecha, 'concepto', 'Inventado ALT13', 'apuntesLeidos', 2,
                   'apuntes', pg_temp.lineas(split_part(p, '>', 1), split_part(p, '>', 2)))) from unnest(p_parejas) with ordinality u(p, n)),
    'cuentas', (select jsonb_agg(distinct jsonb_build_object('codigo', c, 'nombre', 'INVENTADA ' || c)) from unnest(p_parejas) p, unnest(string_to_array(p, '>')) c)) $f$;
create function pg_temp.leida(i uuid, t uuid, p_parejas text[]) returns jsonb language plpgsql as $f$
declare v_filas jsonb; v_cuentas jsonb;
begin
  delete from public.conta_alta_sociedad;
  insert into public.conta_alta_sociedad (id, account_id, codigo, orden, estado, turno, reservada_en, inicio, ejercicios, ok_por, ok_por_nombre, ok_texto)
  values (i, 'd5ac0000-0000-4000-8000-0000000000a0', '99411', 1, 'en_curso', t, now(), '2026-10-01', '{2026}', 'd5ac0000-0000-4000-8000-0000000000a1', 'Prueba', 'Prueba');
  select jsonb_agg(jsonb_build_object('serie', '3', 'documento', n, 'fecha', 20260110, 'lineas', pg_temp.lineas(split_part(p, '>', 1), split_part(p, '>', 2)))) into v_filas from unnest(p_parejas) with ordinality u(p, n);
  select jsonb_agg(distinct jsonb_build_object('codigo', c)) into v_cuentas from unnest(p_parejas) p, unnest(string_to_array(p, '>')) c;
  perform public.conta_alta_sociedad_empezar(i, t, jsonb_build_array(jsonb_build_object('ejercicio', 2026, 'mes', 1, 'lineas', cardinality(p_parejas) * 2)), '{"nif":"B00000000","nombre":"SOCIEDAD INVENTADA ALT13","digitosPlan":8}');
  perform public.conta_alta_sociedad_pagina_guardar(i, t, jsonb_build_object('que', 'subcuentas', 'mes', null, 'ejercicio', '2026', 'pagina', 0, 'filas', v_cuentas), '{"que":"apuntes","mes":"2026-01","pagina":0}');
  perform public.conta_alta_sociedad_pagina_guardar(i, t, jsonb_build_object('que', 'apuntes', 'mes', '2026-01', 'ejercicio', '2026', 'pagina', 0, 'filas', v_filas), '{"que":"facturas","mes":"2026-01","pagina":0}');
  perform public.conta_alta_sociedad_pagina_guardar(i, t, '{"que":"facturas","mes":"2026-01","ejercicio":"2026","pagina":0,"filas":[]}', null);
  return public.conta_alta_sociedad_comprobar(i, t);
end $f$;

create temp table _e (empresa uuid) on commit drop;
do $$ declare
  i constant uuid := 'a1130000-0000-4000-8000-000000000001'; t constant uuid := 'a1130000-0000-4000-8000-0000000000f1'; r jsonb; v_carga text; v text; v_empresa uuid; v_solo text;
  v_parejas constant text[] := array['68100000>28100000', '43011111>70000000', '43000001>70000000'];
begin
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  -- 3
  r := pg_temp.leida(i, t, v_parejas || array['99990000>70000000']);
  if (r->>'ok')::boolean or r->>'causa' <> 'cuenta_fuera' or r->'cuentas_fuera' <> '["99990000"]' then raise exception 'PRUEBA ALT13 · 3: una cuenta sin madre no para: %', r; end if;
  select rpad(g.code, 8, '0') into v_solo from public.pgc_account g where g.plan = 'general' and g.is_leaf and g.valid_to is null and length(g.code) >= 4
     and exists (select 1 from public.pgc_account p where p.plan = 'pymes' and p.valid_to is null and length(p.code) >= 3 and g.code like p.code || '%')
     and not exists (select 1 from public.pgc_account p where p.plan = 'pymes' and p.is_leaf and p.valid_to is null and g.code like p.code || '%') order by 1 limit 1;
  if v_solo is not null then
    r := pg_temp.leida(i, t, array[v_solo || '>70000000']);
    if (r->>'ok')::boolean is not true or r->>'plan' <> 'normal' then raise exception 'PRUEBA ALT13 · 3: la % ya no pide el plan normal: %', v_solo, r; end if;
  end if;
  raise notice 'PRUEBA ALT13 · 3: sin madre, para; y el plan normal se pide como antes (%). OK', coalesce(v_solo, 'sin caso en este catálogo');
  -- 2
  r := pg_temp.leida(i, t, v_parejas);
  if (r->>'ok')::boolean is not true or r->>'plan' <> 'pymes' then raise exception 'PRUEBA ALT13 · 2: no pasa la comprobación: %', r; end if;
  v_empresa := (public.conta_alta_sociedad_empresa(i, t)->>'company_id')::uuid;
  insert into _e values (v_empresa);
  r := public.conta_alta_sociedad_traer(i, t, 'cargar', jsonb_build_object('ejercicio', '2026', 'datos', pg_temp.datos('2026-01-10', v_parejas)));
  v_carga := r->>'carga';
  if (r->>'acabado')::boolean is not true then raise exception 'PRUEBA ALT13 · 2: la carga: %', r; end if;
  r := public.conta_alta_sociedad_traer(i, t, 'comparar', jsonb_build_object('carga', v_carga));
  if (r->>'comparado')::boolean is not true or jsonb_array_length(r->'diferencias') <> 0 then raise exception 'PRUEBA ALT13 · 2: no cuadra con ERP10: %', r; end if;
  perform public.conta_alta_sociedad_traer(i, t, 'dar_por_bueno', jsonb_build_object('carga', v_carga));
  perform public.conta_traer_dar_trabajar(v_carga::uuid);
  r := public.conta_alta_sociedad_activar(i, t, '[{"ejercicio":2026,"mes":1,"lineas":6}]');
  if (r->>'hecho')::boolean is not true then raise exception 'PRUEBA ALT13 · 2: no se activa: %', r; end if;
  select string_agg(concat_ws(':', code, template_code, kind, source, name), ' · ' order by code) into v from public.company_account where company_id = v_empresa and code in ('28100000', '43011111', '43000001');
  if v is distinct from '28100000:281:own:migrated:INVENTADA 28100000 · 43000001:4300:own:migrated:INVENTADA 43000001 · 43011111:430:own:migrated:INVENTADA 43011111' then
    raise exception 'PRUEBA ALT13 · 2: las cuentas quedan así: %', v; end if;
  raise notice 'PRUEBA ALT13 · 2: %. OK', v;
end $$;

-- 4 ─────────────────────────────────────────────────────────────────
do $$ declare e uuid := (select empresa from _e); r jsonb; v text; begin
  perform set_config('request.jwt.claims', '{"sub":"d5ac0000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
  r := public._conta_traer_lo_nuevo(e, '2026-10-01', '2026-12-31', pg_temp.datos('2026-11-10', array['43011112>70000000', '43000002>70000000'], 10), 'Prueba', false);
  select string_agg(concat_ws(':', code, template_code), ' ' order by code) into v from public.company_account where company_id = e and code in ('43011112', '43000002');
  if v is distinct from '43000002:4300 43011112:430' then raise exception 'PRUEBA ALT13 · 4: lo nuevo: % · %', v, r; end if;
  begin
    perform public._conta_traer_lo_nuevo(e, '2026-10-01', '2026-12-31', pg_temp.datos('2026-11-11', array['99990000>70000000'], 20), 'Prueba', false);
    raise exception 'PRUEBA ALT13 · 4: una cuenta sin madre entra.' using errcode = 'D5000';
  exception when check_violation then null; end;
  raise notice 'PRUEBA ALT13 · 4: lo nuevo de cada día. OK';
end $$;

-- 5 ─────────────────────────────────────────────────────────────────
\i supabase/vuelta-atras/20261229T1730_d5szpu_alt13_cuentas_bajo_una_con_hijas.down.sql
do $$ begin
  if exists (select 1 from _f where antes <> md5(pg_get_functiondef(f::regprocedure))) then raise exception 'PRUEBA ALT13 · 5: la vuelta atrás no deja las funciones como estaban.'; end if;
  raise notice 'PRUEBA ALT13 · 5: la vuelta atrás. OK';
end $$;
rollback;
