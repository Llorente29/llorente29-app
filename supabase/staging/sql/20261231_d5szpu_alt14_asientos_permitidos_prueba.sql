-- supabase/staging/sql/20261231_d5szpu_alt14_asientos_permitidos_prueba.sql
--
-- PRUEBA de ALT14 (20261231T0130_d5szpu_alt14_asientos_permitidos.sql). Todo dentro de una transacción que se deshace. Datos inventados.
--   1 · se aplica dos veces: respaldos, permisos y la lista, que en una base sin esas sociedades queda vacía
--   2 · un asiento descuadrado por 2,00 € y otro con una línea sin cuenta, los dos sin permiso: paran en la comprobación
--   3 · con permiso, la sociedad entra entera: el descuadrado, tal cual y marcado; la línea sin cuenta, en la 555 y dicho en su concepto. Con otra diferencia, vuelve a parar
--   4 · un asiento que no es de la lista no se puede validar aunque alguien le ponga la marca con su diferencia; ni el de la lista, con otra diferencia
--   5 · la vuelta atrás
--
-- sin usuario: lo del servidor se llama como service_role, dentro del bloque.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA ALT14: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if not exists (select 1 from public.accounts where id = 'd5ac0000-0000-4000-8000-0000000000a0' and tax_advisor_since is not null) then
    raise exception 'PRUEBA ALT14: falta la asesoría de la semilla P01 (despacho). Pasa la semilla antes.';
  end if;
end $$;
set local statement_timeout = '180s';

-- Lo que ya está en producción y a esta base puede faltarle.
select to_regprocedure('public._conta_traer_marcar_descuadre(uuid)') is null as sin_alt12 \gset
\if :sin_alt12
\i supabase/migrations/20261229T1630_d5szpu_alt12_centimos_de_erp10.sql
\endif

-- 1 ─────────────────────────────────────────────────────────────────
create temp table _f on commit drop as select f, md5(pg_get_functiondef(f::regprocedure)) antes
  from unnest(array['public.conta_alta_sociedad_comprobar(uuid,uuid)', 'public.conta_traer_cargar(uuid,text,jsonb,text)', 'public._conta_traer_marcar_descuadre(uuid)', 'public.conta_motivos_para_validar(uuid)']) f;
update _f set antes = r.huella from public.funcion_respaldo r where r.migracion = '20261231T0130' and r.firma::regprocedure = _f.f::regprocedure;
\i supabase/migrations/20261231T0130_d5szpu_alt14_asientos_permitidos.sql
create temp table _g on commit drop as select f, md5(pg_get_functiondef(f::regprocedure)) nueva from _f;
\i supabase/migrations/20261231T0130_d5szpu_alt14_asientos_permitidos.sql
do $$ begin
  if exists (select 1 from _g where nueva <> md5(pg_get_functiondef(f::regprocedure))) then raise exception 'PRUEBA ALT14 · 1: la segunda vez cambia algo.'; end if;
  if (select count(*) from public.funcion_respaldo r join _f on r.firma::regprocedure = _f.f::regprocedure and r.huella = _f.antes where r.migracion = '20261231T0130') <> 4 then
    raise exception 'PRUEBA ALT14 · 1: los respaldos no son las funciones de antes.'; end if;
  if has_table_privilege('authenticated', 'public.conta_alta_asiento_permitido', 'select') or has_table_privilege('service_role', 'public.conta_alta_asiento_permitido', 'insert')
     or has_function_privilege('authenticated', 'public._conta_alta_linea_sin_cuenta(uuid)', 'execute') or has_function_privilege('authenticated', 'public._conta_alta_cuenta_permitida(uuid,text,jsonb)', 'execute')
     or has_function_privilege('anon', 'public._conta_descuadre_permitido_de(uuid,text,text,date,numeric)', 'execute') or not has_function_privilege('authenticated', 'public._conta_descuadre_permitido_de(uuid,text,text,date,numeric)', 'execute') then
    raise exception 'PRUEBA ALT14 · 1: la lista la puede tocar o leer quien no debe.'; end if;
  if exists (select 1 from public.conta_alta_asiento_permitido) then raise exception 'PRUEBA ALT14 · 1: la lista no está vacía.'; end if;
  raise notice 'PRUEBA ALT14 · 1: dos veces, respaldos y permisos. OK';
end $$;

-- 2 y 3 ─────────────────────────────────────────────────────────────
delete from public.conta_alta_sociedad;
insert into public.conta_despacho_empresa (account_id, codigo, erp10)
select 'd5ac0000-0000-4000-8000-0000000000a0', c, '{"nif":"B00000000","nombre":"SOCIEDAD INVENTADA ALT14","contabilidad":"general"}' from unnest(array['99401']) c;
-- La compra n.º p_doc: 100,00 + 21,00 al debe y 121,00 + p_de_mas céntimos al haber.
create function pg_temp.lineas(p_de_mas int, p_iva boolean) returns jsonb language sql as $f$
  select jsonb_build_array('{"cuenta":"62900000","debe":10000,"haber":0}'::jsonb,
    '{"cuenta":"47200000","debe":2100,"haber":0}'::jsonb || case when p_iva then '{"iva":{"tipo":21,"base":10000,"libro":"received"}}'::jsonb else '{}' end,
    jsonb_build_object('cuenta', '41000911', 'debe', 0, 'haber', 12100 + p_de_mas)) $f$;
create function pg_temp.datos(p_fecha text, p_de_mas int[], p_desde int default 0) returns jsonb language sql as $f$
  select jsonb_build_object('version', 1, 'programa', 'erp10', 'ficheros', '[]'::jsonb, 'largos', '[]'::jsonb,
    'asientos', jsonb_agg(jsonb_build_object('clave', '2.' || n, 'serie', '2', 'documento', n::text, 'fecha', p_fecha, 'concepto', 'Inventado ALT14', 'apuntesLeidos', 3, 'apuntes', pg_temp.lineas(d, true))),
    'facturas', jsonb_agg(jsonb_build_object('libro', 'recibidas', 'numero', 'A14-' || n, 'fecha', p_fecha, 'nif', 'B00000000', 'nombre', 'INVENTADO',
      'tramos', '[{"base":10000,"tipo":21,"cuota":2100}]'::jsonb, 'base', 10000, 'cuota', 2100, 'total', 12100, 'retencion', null, 'asiento', '2.' || n || '|' || p_fecha, 'pendiente', 0)),
    'cuentas', '[{"codigo":"41000911","nombre":"PROVEEDOR INVENTADO ALT14"},{"codigo":"62900000","nombre":"Otros servicios"},{"codigo":"47200000","nombre":"IVA soportado"}]'::jsonb,
    'terceros', '[{"clase":"proveedor","codigo":"41000911","nombre":"PROVEEDOR INVENTADO ALT14","nombreComercial":"","nif":"B00000000"}]'::jsonb)
    from (select d, o + p_desde n from unnest(p_de_mas) with ordinality u(d, o)) u $f$;
-- Que falle, y con ese aviso (hint).
create function pg_temp.falla(p_sql text, p_que text) returns void language plpgsql as $f$
declare v_hint text; v_msg text;
begin
  begin execute p_sql;
  exception when others then
    get stacked diagnostics v_hint = pg_exception_hint, v_msg = message_text;
    if p_que = v_hint or v_msg like p_que then return; end if;
    raise exception 'PRUEBA ALT14: debía fallar por %, y falla por % · %', p_que, v_hint, v_msg;
  end;
  raise exception 'PRUEBA ALT14: debía fallar por %, y ha pasado.', p_que;
end $f$;
-- Lee y comprueba: tres compras en enero de 2026, la segunda con esos céntimos de más, y un asiento con una línea sin cuenta.
create function pg_temp.sin_cuenta(p_cuenta text, p_concepto text) returns jsonb language sql as $f$
  select jsonb_build_array('{"cuenta":"62900000","debe":1000,"haber":0,"concepto":"x"}'::jsonb, jsonb_build_object('cuenta', p_cuenta, 'debe', 403, 'haber', 0, 'concepto', p_concepto),
                           '{"cuenta":"41000911","debe":0,"haber":1403,"concepto":"x"}'::jsonb, '{"cuenta":"","debe":0,"haber":0,"concepto":"x"}'::jsonb) $f$;
create function pg_temp.leida(i uuid, t uuid, p_de_mas int, p_sin boolean) returns jsonb language plpgsql as $f$
declare v_filas jsonb;
begin
  delete from public.conta_alta_sociedad_pagina where item_id = i;
  update public.conta_alta_sociedad set paso = 'leer', resumen = null, comprobacion = null, cursor_lectura = null where id = i;
  select jsonb_agg(jsonb_build_object('serie', '2', 'documento', n, 'fecha', 20260110, 'concepto', 'x', 'tipo', 2, 'lineas', pg_temp.lineas(d, false))) into v_filas from unnest(array[0, p_de_mas, 0]) with ordinality u(d, n);
  if p_sin then v_filas := v_filas || jsonb_build_array(jsonb_build_object('serie', '9', 'documento', 3, 'fecha', 20260110, 'concepto', 'x', 'tipo', 0, 'lineas', pg_temp.sin_cuenta('', 'Recargo'))); end if;
  perform public.conta_alta_sociedad_empezar(i, t, jsonb_build_array(jsonb_build_object('ejercicio', 2026, 'mes', 1, 'lineas', case when p_sin then 12 else 9 end)), '{"nif":"B00000000","nombre":"SOCIEDAD INVENTADA ALT14","digitosPlan":8}');
  perform public.conta_alta_sociedad_pagina_guardar(i, t, '{"que":"subcuentas","mes":null,"ejercicio":"2026","pagina":0,"filas":[{"codigo":"62900000"},{"codigo":"47200000"},{"codigo":"41000911"},{"codigo":"55500000"}]}', '{"que":"apuntes","mes":"2026-01","pagina":0}');
  perform public.conta_alta_sociedad_pagina_guardar(i, t, jsonb_build_object('que', 'apuntes', 'mes', '2026-01', 'ejercicio', '2026', 'pagina', 0, 'filas', v_filas), '{"que":"facturas","mes":"2026-01","pagina":0}');
  perform public.conta_alta_sociedad_pagina_guardar(i, t, jsonb_build_object('que', 'facturas', 'mes', '2026-01', 'ejercicio', '2026', 'pagina', 0, 'filas', v_filas - 3), null);
  return public.conta_alta_sociedad_comprobar(i, t);
end $f$;

create temp table _e (empresa uuid) on commit drop; grant all on _e to service_role;
do $$ declare
  i constant uuid := 'a1140000-0000-4000-8000-000000000001'; t constant uuid := 'a1140000-0000-4000-8000-0000000000f1'; a constant uuid := 'd5ac0000-0000-4000-8000-0000000000a0';
  r jsonb; d jsonb; v_carga text; v text; v_empresa uuid;
begin
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  insert into public.conta_alta_sociedad (id, account_id, codigo, orden, estado, turno, reservada_en, inicio, ejercicios, ok_por, ok_por_nombre, ok_texto)
  values (i, a, '99401', 1, 'en_curso', t, now(), '2026-10-01', '{2026}', 'd5ac0000-0000-4000-8000-0000000000a1', 'Prueba', 'Prueba');
  -- 2 · Sin permiso.
  r := pg_temp.leida(i, t, 200, false);
  if (r->>'ok')::boolean or r->>'causa' <> 'descuadrada' then raise exception 'PRUEBA ALT14 · 2: con 2,00 € y sin permiso no para: %', r; end if;
  r := pg_temp.leida(i, t, 0, true);
  if (r->>'ok')::boolean or r->>'causa' <> 'sin_cuenta' then raise exception 'PRUEBA ALT14 · 2: con una línea sin cuenta y sin permiso no para: %', r; end if;
  raise notice 'PRUEBA ALT14 · 2: sin permiso, para. OK';
  -- 3 · Con permiso para -2,00 € en el 2/2 y para la línea del 9/3. Con -2,01 €, para.
  insert into public.conta_alta_asiento_permitido (account_id, codigo, serie, documento, fecha, descuadre, cuenta, importe, permiso)
  values (a, '99401', '2', '2', '2026-01-10', -200, null, null, 'Prueba'), (a, '99401', '9', '3', '2026-01-10', null, '55500000', 402, 'Prueba');
  r := pg_temp.leida(i, t, 200, true);
  if (r->>'ok')::boolean or r->>'causa' <> 'sin_cuenta' then raise exception 'PRUEBA ALT14 · 3: con otro importe en la línea sin cuenta no para: %', r; end if;
  if public._conta_alta_cuenta_permitida(a, '99401', '{"serie":"9","documento":3,"fecha":20260110,"lineas":[{"cuenta":"","debe":201,"haber":0},{"cuenta":"","debe":201,"haber":0}]}') is not null then
    raise exception 'PRUEBA ALT14 · 3: valen dos líneas sin cuenta.'; end if;
  update public.conta_alta_asiento_permitido set importe = 403 where serie = '9';
  r := pg_temp.leida(i, t, 201, true);
  if (r->>'ok')::boolean or r->>'causa' <> 'descuadrada' then raise exception 'PRUEBA ALT14 · 3: con otra diferencia que la permitida no para: %', r; end if;
  set local role service_role;
  r := pg_temp.leida(i, t, 200, true);
  if (r->>'ok')::boolean is not true or (r->>'descuadrados')::int <> 1 or (r->>'sin_cuenta')::int <> 0 then raise exception 'PRUEBA ALT14 · 3: con permiso no pasa la comprobación: %', r; end if;
  reset role;
  select string_agg(concat_ws('/', l->>'cuenta', l->>'debe', l->>'concepto'), ' ' order by n) into v from public.conta_alta_sociedad_pagina g, jsonb_array_elements(g.filas) f, jsonb_array_elements(f->'lineas') with ordinality x(l, n)
   where g.item_id = i and g.que = 'apuntes' and f->>'serie' = '9';
  if v is distinct from '62900000/1000/x 55500000/403/Recargo (en ERP10, sin cuenta) 41000911/0/x /0/x' then raise exception 'PRUEBA ALT14 · 3: la línea sin cuenta queda así: %', v; end if;
  if public._conta_alta_linea_sin_cuenta(i) <> 0 or v is distinct from (select string_agg(concat_ws('/', l->>'cuenta', l->>'debe', l->>'concepto'), ' ' order by n) from public.conta_alta_sociedad_pagina g, jsonb_array_elements(g.filas) f, jsonb_array_elements(f->'lineas') with ordinality x(l, n)
   where g.item_id = i and g.que = 'apuntes' and f->>'serie' = '9') then raise exception 'PRUEBA ALT14 · 3: la segunda vez cambia la línea.'; end if;
  set local role service_role;
  v_empresa := (public.conta_alta_sociedad_empresa(i, t)->>'company_id')::uuid;
  insert into _e values (v_empresa);
  perform pg_temp.falla(format('select public.conta_alta_sociedad_traer(%L, %L, ''cargar'', %L)', i, t, jsonb_build_object('ejercicio', '2026', 'datos', pg_temp.datos('2026-01-10', array[0, 201, 0]))), 'no_cuadra');
  perform pg_temp.falla(format('select public.conta_alta_sociedad_traer(%L, %L, ''cargar'', %L)', i, t, jsonb_build_object('ejercicio', '2026', 'datos', pg_temp.datos('2026-01-10', array[200, 0, 0]))), 'no_cuadra');
  d := pg_temp.datos('2026-01-10', array[0, 200, 0]);
  d := jsonb_set(d, '{asientos}', (d->'asientos') || jsonb_build_array(jsonb_build_object('clave', '9.3', 'serie', '9', 'documento', '3', 'fecha', '2026-01-10', 'concepto', 'Inventado ALT14', 'apuntesLeidos', 3,
         'apuntes', (pg_temp.sin_cuenta('55500000', 'Recargo (en ERP10, sin cuenta)') - 3))));
  d := jsonb_set(d, '{cuentas}', (d->'cuentas') || '[{"codigo":"55500000","nombre":"PARTIDAS PENDIENTES DE APLICACIÓN"}]');
  r := public.conta_alta_sociedad_traer(i, t, 'cargar', jsonb_build_object('ejercicio', '2026', 'datos', d));
  v_carga := r->>'carga';
  if (r->>'acabado')::boolean is not true then raise exception 'PRUEBA ALT14 · 3: la carga: %', r; end if;
  r := public.conta_alta_sociedad_traer(i, t, 'comparar', jsonb_build_object('carga', v_carga));
  if (r->>'comparado')::boolean is not true or jsonb_array_length(r->'diferencias') <> 0 then raise exception 'PRUEBA ALT14 · 3: no cuadra con ERP10: %', r; end if;
  perform public.conta_alta_sociedad_traer(i, t, 'dar_por_bueno', jsonb_build_object('carga', v_carga));
  reset role;
  perform public.conta_traer_dar_trabajar(v_carga::uuid);
  set local role service_role;
  if public.conta_alta_sociedad_traer(i, t, 'avance', jsonb_build_object('carga', v_carga))->>'estado' <> 'hecho' then raise exception 'PRUEBA ALT14 · 3: no se da por bueno.'; end if;
  r := public.conta_alta_sociedad_activar(i, t, '[{"ejercicio":2026,"mes":1,"lineas":12}]');
  if (r->>'hecho')::boolean is not true then raise exception 'PRUEBA ALT14 · 3: no se activa: %', r; end if;
  reset role;
  select string_agg(concat_ws(':', external_series || '/' || external_number, status, (select sum(l.debit) || '/' || sum(l.credit) from public.journal_line l where l.entry_id = j.id),
           (select x->>'diferencia' || '/' || (x->>'permitido') from jsonb_array_elements(j.reasons) x where x->>'decision' = 'descuadre-de-diez'),
           (select x->>'porque' from jsonb_array_elements(j.reasons) x where x->>'decision' = 'linea-sin-cuenta-de-diez'),
           (select l.concept from public.journal_line l join public.company_account c on c.id = l.company_account_id and c.code = '55500000' where l.entry_id = j.id)), ' ' order by external_series, external_number) into v
    from public.journal_entry j where j.company_id = v_empresa;
  if v is distinct from '2/1:validado:121.00/121.00 2/2:validado:121.00/123.00:-2.00/true 2/3:validado:121.00/121.00 9/3:validado:14.03/14.03:En ERP10 tiene una línea de 4.03 € sin cuenta; aquí está en la 55500000:Recargo (en ERP10, sin cuenta)' then raise exception 'PRUEBA ALT14 · 3: los asientos: %', v; end if;
  raise notice 'PRUEBA ALT14 · 3: con permiso entran tal cual y marcados: %. OK', v;
end $$;

-- 4 ─────────────────────────────────────────────────────────────────
do $$ declare e uuid := (select empresa from _e); x uuid; begin
  x := (public._journal_entry_proponer(e, '{"source_type":"manual","fecha":"2026-11-11","series":1,"concepto":"Inventado ALT14","confianza":"seguro","porque":"Prueba","razones":[{"decision":"descuadre-de-diez","permitido":true,"diferencia":2}]}',
         '[{"cuenta":"62900000","debe":3,"haber":0,"concepto":"x"},{"cuenta":"41000911","debe":0,"haber":1,"concepto":"x"}]', '{}'::jsonb, 'Prueba', null)->>'id')::uuid;
  if not exists (select 1 from public.conta_motivos_para_validar(x) where codigo = 'no_cuadra') then raise exception 'PRUEBA ALT14 · 4: un asiento hecho en Sumied, descuadrado, se puede validar.'; end if;
  if exists (select 1 from public.journal_entry j, public.conta_motivos_para_validar(j.id) m where j.company_id = e and j.source_type = 'migrated' and m.codigo = 'no_cuadra') then raise exception 'PRUEBA ALT14 · 4: el permitido no vale.'; end if;
  set constraints all immediate;
  alter table public.journal_entry disable trigger user;
  alter table public.journal_line disable trigger user;
  -- La marca puesta a mano, con su diferencia y todo, en uno que no está en la lista.
  update public.journal_entry set reasons = '[{"decision":"descuadre-de-diez","permitido":true,"diferencia":-500}]' where company_id = e and external_series = '2' and external_number = '1';
  update public.journal_line l set credit = credit + 500 from public.journal_entry j where j.id = l.entry_id and j.company_id = e and j.external_series = '2' and j.external_number = '1' and l.credit > 0;
  -- Y el de la lista, con un céntimo más.
  update public.journal_line l set credit = credit + 0.01 from public.journal_entry j where j.id = l.entry_id and j.company_id = e and j.external_series = '2' and j.external_number = '2' and l.credit > 0;
  alter table public.journal_line enable trigger user;
  alter table public.journal_entry enable trigger user;
  if (select count(*) from public.journal_entry j, public.conta_motivos_para_validar(j.id) m where j.company_id = e and j.external_series = '2' and j.external_number in ('1', '2') and m.codigo = 'no_cuadra') <> 2 then
    raise exception 'PRUEBA ALT14 · 4: vale una marca puesta a mano o un permiso de otra diferencia.'; end if;
  raise notice 'PRUEBA ALT14 · 4: solo lo traído y solo por su diferencia. OK';
end $$;

-- 5 ─────────────────────────────────────────────────────────────────
\i supabase/vuelta-atras/20261231T0130_d5szpu_alt14_asientos_permitidos.down.sql
do $$ begin
  if exists (select 1 from _f where antes <> md5(pg_get_functiondef(f::regprocedure))) or to_regprocedure('public._conta_descuadre_permitido(uuid,text,text,text,date,numeric)') is not null
     or to_regprocedure('public._conta_alta_linea_sin_cuenta(uuid)') is not null or to_regprocedure('public._conta_alta_cuenta_permitida(uuid,text,jsonb)') is not null or to_regclass('public.conta_alta_asiento_permitido') is not null then
    raise exception 'PRUEBA ALT14 · 5: la vuelta atrás no lo deja como estaba.'; end if;
  raise notice 'PRUEBA ALT14 · 5: la vuelta atrás. OK';
end $$;
rollback;
