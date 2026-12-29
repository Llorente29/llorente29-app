-- supabase/staging/sql/20261229_d5szpu_alt12_centimos_de_erp10_prueba.sql
--
-- PRUEBA de ALT12 (20261229T1630_d5szpu_alt12_centimos_de_erp10.sql). Todo dentro de una transacción que se deshace. Datos inventados.
--   1 · se aplica dos veces: respaldos y permisos
--   2 · una sociedad con un asiento descuadrado en 0,01 € y otro en 0,10 € entra entera: importes tal cual, con su marca, y su mes no sale en rojo
--   3 · la misma con 0,11 € para en la comprobación, y la carga tampoco la deja
--   4 · lo nuevo de cada día: 0,01 € entra marcado; 0,11 €, no; y al cambiar en ERP10, la marca cambia con él
--   5 · un asiento hecho en Sumied sigue exigiendo el céntimo, también con la marca puesta a mano; y desde la API no se convierte en traído
--   6 · la vuelta atrás
--
-- sin usuario: lo del servidor se llama como service_role, dentro del bloque.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA ALT12: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if not exists (select 1 from public.accounts where id = 'd5ac0000-0000-4000-8000-0000000000a0' and tax_advisor_since is not null) then
    raise exception 'PRUEBA ALT12: falta la asesoría de la semilla P01 (despacho). Pasa la semilla antes.';
  end if;
end $$;
set local statement_timeout = '180s';

-- 1 ─────────────────────────────────────────────────────────────────
create temp table _f on commit drop as select f, coalesce((select r.huella from public.funcion_respaldo r where r.migracion = '20261229T1630' and r.firma::regprocedure = f::regprocedure),
                                                          md5(pg_get_functiondef(f::regprocedure))) antes
  from unnest(array['public.conta_alta_sociedad_comprobar(uuid,uuid)', 'public.conta_traer_cargar(uuid,text,jsonb,text)', 'public._conta_traer_seguir(uuid,timestamp with time zone)',
                    'public._conta_traer_lo_nuevo(uuid,date,date,jsonb,text,boolean)', 'public.conta_motivos_para_validar(uuid)', 'public.conta_erp10_cambio_igualar(uuid,text,jsonb,text)',
                    'public.journal_entry_inalterable()']) f;
\i supabase/migrations/20261229T1630_d5szpu_alt12_centimos_de_erp10.sql
create temp table _g on commit drop as select f, md5(pg_get_functiondef(f::regprocedure)) nueva from _f;
\i supabase/migrations/20261229T1630_d5szpu_alt12_centimos_de_erp10.sql
do $$ begin
  if exists (select 1 from _g where nueva <> md5(pg_get_functiondef(f::regprocedure))) then raise exception 'PRUEBA ALT12 · 1: la segunda vez cambia algo.'; end if;
  if (select count(*) from public.funcion_respaldo r join _f on r.firma::regprocedure = _f.f::regprocedure and r.huella = _f.antes where r.migracion = '20261229T1630') <> 7 then
    raise exception 'PRUEBA ALT12 · 1: los respaldos no son las funciones de antes.'; end if;
  if has_function_privilege('anon', 'public._conta_traer_marcar_descuadre(uuid)', 'execute') or has_function_privilege('authenticated', 'public._conta_traer_marcar_descuadre(uuid)', 'execute') then
    raise exception 'PRUEBA ALT12 · 1: la marca la puede poner quien no debe.'; end if;
  raise notice 'PRUEBA ALT12 · 1: dos veces, respaldos y permisos. OK';
end $$;

-- 2 y 3 ─────────────────────────────────────────────────────────────
delete from public.conta_alta_sociedad;
insert into public.conta_despacho_empresa (account_id, codigo, erp10)
select 'd5ac0000-0000-4000-8000-0000000000a0', c, '{"nif":"B00000000","nombre":"SOCIEDAD INVENTADA ALT12","contabilidad":"general"}' from unnest(array['99401', '99402']) c;
insert into public.conta_alta_sociedad (id, account_id, codigo, orden, estado, turno, reservada_en, inicio, ejercicios, ok_por, ok_por_nombre, ok_texto)
values ('a1120000-0000-4000-8000-000000000002', 'd5ac0000-0000-4000-8000-0000000000a0', '99402', 1, 'en_curso', 'a1120000-0000-4000-8000-0000000000f1', now(), '2026-10-01', '{2026}',
        'd5ac0000-0000-4000-8000-0000000000a1', 'Prueba', 'Prueba');
-- La compra n.º p_doc: 100,00 + 21,00 al debe y 121,00 + p_de_mas céntimos al haber.
create function pg_temp.lineas(p_de_mas int, p_iva boolean) returns jsonb language sql as $f$
  select jsonb_build_array('{"cuenta":"62900000","debe":10000,"haber":0}'::jsonb,
    '{"cuenta":"47200000","debe":2100,"haber":0}'::jsonb || case when p_iva then '{"iva":{"tipo":21,"base":10000,"libro":"received"}}'::jsonb else '{}' end,
    jsonb_build_object('cuenta', '41000911', 'debe', 0, 'haber', 12100 + p_de_mas)) $f$;
create function pg_temp.datos(p_fecha text, p_de_mas int[], p_desde int default 0) returns jsonb language sql as $f$
  select jsonb_build_object('version', 1, 'programa', 'erp10', 'ficheros', '[]'::jsonb, 'largos', '[]'::jsonb,
    'asientos', jsonb_agg(jsonb_build_object('clave', '2.' || n, 'serie', '2', 'documento', n::text, 'fecha', p_fecha, 'concepto', 'Inventado ALT12', 'apuntesLeidos', 3, 'apuntes', pg_temp.lineas(d, true))),
    'facturas', jsonb_agg(jsonb_build_object('libro', 'recibidas', 'numero', 'A12-' || n, 'fecha', p_fecha, 'nif', 'B00000000', 'nombre', 'INVENTADO',
      'tramos', '[{"base":10000,"tipo":21,"cuota":2100}]'::jsonb, 'base', 10000, 'cuota', 2100, 'total', 12100, 'retencion', null, 'asiento', '2.' || n || '|' || p_fecha, 'pendiente', 0)),
    'cuentas', '[{"codigo":"41000911","nombre":"PROVEEDOR INVENTADO ALT12"},{"codigo":"62900000","nombre":"Otros servicios"},{"codigo":"47200000","nombre":"IVA soportado"}]'::jsonb,
    'terceros', '[{"clase":"proveedor","codigo":"41000911","nombre":"PROVEEDOR INVENTADO ALT12","nombreComercial":"","nif":"B00000000"}]'::jsonb)
    from (select d, o + p_desde n from unnest(p_de_mas) with ordinality u(d, o)) u $f$;
-- Que falle, y con ese aviso (hint).
create function pg_temp.falla(p_sql text, p_que text) returns void language plpgsql as $f$
declare v_hint text; v_msg text;
begin
  begin execute p_sql;
  exception when others then
    get stacked diagnostics v_hint = pg_exception_hint, v_msg = message_text;
    if p_que = v_hint or v_msg like p_que then return; end if;
    raise exception 'PRUEBA ALT12: debía fallar por %, y falla por % · %', p_que, v_hint, v_msg;
  end;
  raise exception 'PRUEBA ALT12: debía fallar por %, y ha pasado.', p_que;
end $f$;
-- Lee y comprueba: tres compras en enero de 2026, con esos céntimos de más.
create function pg_temp.leida(i uuid, t uuid, p_de_mas int[]) returns jsonb language plpgsql as $f$
declare v_n int := cardinality(p_de_mas) * 3; v_filas jsonb;
begin
  select jsonb_agg(jsonb_build_object('serie', '2', 'documento', n, 'fecha', 20260110, 'lineas', pg_temp.lineas(d, false))) into v_filas from unnest(p_de_mas) with ordinality u(d, n);
  perform public.conta_alta_sociedad_empezar(i, t, jsonb_build_array(jsonb_build_object('ejercicio', 2026, 'mes', 1, 'lineas', v_n)), '{"nif":"B00000000","nombre":"SOCIEDAD INVENTADA ALT12","digitosPlan":8}');
  perform public.conta_alta_sociedad_pagina_guardar(i, t, '{"que":"subcuentas","mes":null,"ejercicio":"2026","pagina":0,"filas":[{"codigo":"62900000"},{"codigo":"47200000"},{"codigo":"41000911"}]}', '{"que":"apuntes","mes":"2026-01","pagina":0}');
  perform public.conta_alta_sociedad_pagina_guardar(i, t, jsonb_build_object('que', 'apuntes', 'mes', '2026-01', 'ejercicio', '2026', 'pagina', 0, 'filas', v_filas), '{"que":"facturas","mes":"2026-01","pagina":0}');
  perform public.conta_alta_sociedad_pagina_guardar(i, t, jsonb_build_object('que', 'facturas', 'mes', '2026-01', 'ejercicio', '2026', 'pagina', 0, 'filas', v_filas), null);
  return public.conta_alta_sociedad_comprobar(i, t);
end $f$;

create temp table _e (empresa uuid) on commit drop; grant all on _e to service_role;
do $$ declare
  i uuid := 'a1120000-0000-4000-8000-000000000002'; t constant uuid := 'a1120000-0000-4000-8000-0000000000f1'; r jsonb; v_carga text; v text; v_empresa uuid; b jsonb;
begin
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  -- 3 · Con 0,11 € en uno, para.
  r := pg_temp.leida(i, t, array[0, 1, 11]);
  if (r->>'ok')::boolean or r->>'causa' <> 'descuadrada' or (r->>'descuadrados')::int <> 2 then raise exception 'PRUEBA ALT12 · 3: con 0,11 € no para: %', r; end if;
  delete from public.conta_alta_sociedad where id = i;
  raise notice 'PRUEBA ALT12 · 3: con 0,11 € para: %. OK', r->>'texto';
  -- 2 · Con 0,01 € y 0,10 €, entra.
  i := 'a1120000-0000-4000-8000-000000000001';
  insert into public.conta_alta_sociedad (id, account_id, codigo, orden, estado, turno, reservada_en, inicio, ejercicios, ok_por, ok_por_nombre, ok_texto)
  values (i, 'd5ac0000-0000-4000-8000-0000000000a0', '99401', 1, 'en_curso', t, now(), '2026-10-01', '{2026}', 'd5ac0000-0000-4000-8000-0000000000a1', 'Prueba', 'Prueba');
  set local role service_role;
  r := pg_temp.leida(i, t, array[0, 1, -10]);
  if (r->>'ok')::boolean is not true or (r->>'descuadrados')::int <> 2 or (r->>'descuadre_mayor')::int <> 10 then raise exception 'PRUEBA ALT12 · 2: no pasa la comprobación: %', r; end if;
  v_empresa := (public.conta_alta_sociedad_empresa(i, t)->>'company_id')::uuid;
  insert into _e values (v_empresa);
  perform pg_temp.falla(format('select public.conta_alta_sociedad_traer(%L, %L, ''cargar'', %L)', i, t, jsonb_build_object('ejercicio', '2026', 'datos', pg_temp.datos('2026-01-10', array[0, 11]))), 'no_cuadra');
  perform pg_temp.falla(format('select public.conta_alta_sociedad_traer(%L, %L, ''cargar'', %L)', i, t,
    jsonb_build_object('ejercicio', '2026', 'datos', pg_temp.datos('2026-01-10', array[0, 1, -10]) || '{"programa":"otro"}')), 'no_cuadra');
  r := public.conta_alta_sociedad_traer(i, t, 'cargar', jsonb_build_object('ejercicio', '2026', 'datos', pg_temp.datos('2026-01-10', array[0, 1, -10])));
  v_carga := r->>'carga';
  if (r->>'acabado')::boolean is not true or (r#>>'{cuentas,casadas}')::int <> 3 then raise exception 'PRUEBA ALT12 · 2: la carga: %', r; end if;
  r := public.conta_alta_sociedad_traer(i, t, 'comparar', jsonb_build_object('carga', v_carga));
  if (r->>'comparado')::boolean is not true or jsonb_array_length(r->'diferencias') <> 0 then raise exception 'PRUEBA ALT12 · 2: no cuadra con ERP10: %', r; end if;
  perform public.conta_alta_sociedad_traer(i, t, 'dar_por_bueno', jsonb_build_object('carga', v_carga));
  reset role;
  perform public.conta_traer_dar_trabajar(v_carga::uuid);
  set local role service_role;
  if public.conta_alta_sociedad_traer(i, t, 'avance', jsonb_build_object('carga', v_carga))->>'estado' <> 'hecho' then raise exception 'PRUEBA ALT12 · 2: no se da por bueno.'; end if;
  r := public.conta_alta_sociedad_activar(i, t, '[{"ejercicio":2026,"mes":1,"lineas":9}]');
  if (r->>'hecho')::boolean is not true then raise exception 'PRUEBA ALT12 · 2: no se activa: %', r; end if;
  reset role;
  select string_agg(concat_ws(':', external_number, status, (select sum(l.debit) || '/' || sum(l.credit) from public.journal_line l where l.entry_id = j.id),
           (select x->>'diferencia' from jsonb_array_elements(j.reasons) x where x->>'decision' = 'descuadre-de-diez')), ' ' order by external_number) into v from public.journal_entry j where j.company_id = v_empresa;
  if v is distinct from '1:validado:121.00/121.00 2:validado:121.00/121.01:-0.01 3:validado:121.00/120.90:0.10' then raise exception 'PRUEBA ALT12 · 2: los asientos: %', v; end if;
  b := to_jsonb(public.conta_cierre_bloque_asientos(v_empresa, '2026-01-01'));
  raise notice 'PRUEBA ALT12 · 2: entra tal cual, con su marca: %. Cierre: %. OK', v, left(b::text, 400);
end $$;

-- 4 ─────────────────────────────────────────────────────────────────
do $$ declare e uuid := (select empresa from _e); r jsonb; v text; begin
  perform set_config('request.jwt.claims', '{"sub":"d5ac0000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
  perform pg_temp.falla(format('select public._conta_traer_lo_nuevo(%L, ''2026-10-01'', ''2026-12-31'', %L, ''Prueba'', false)', e, pg_temp.datos('2026-11-10', array[11], 10) || '{"facturas":[]}'), 'no_cuadra');
  r := public._conta_traer_lo_nuevo(e, '2026-10-01', '2026-12-31', pg_temp.datos('2026-11-10', array[-1], 11) || '{"facturas":[]}', 'Prueba', false);
  select string_agg(concat_ws(':', status, (select x->>'diferencia' from jsonb_array_elements(j.reasons) x where x->>'decision' = 'descuadre-de-diez')), ' ') into v
    from public.journal_entry j where j.company_id = e and j.entry_date = '2026-11-10';
  if v is distinct from 'validado:0.01' then raise exception 'PRUEBA ALT12 · 4: lo nuevo entra así: % · %', v, r; end if;
  raise notice 'PRUEBA ALT12 · 4: lo nuevo de cada día, con su marca hasta 0,10 €. OK';
end $$;

-- El mismo asiento cambia en ERP10: la marca es siempre la de lo que hay allí.
do $$ declare e uuid := (select empresa from _e); a uuid; r jsonb; v text; x record; begin
  select account_id into a from public.company where id = e;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  insert into public.conta_erp10_traida_sola (company_id, account_id, encendida, igualar_cambios) values (e, a, true, true)
    on conflict (company_id) do update set encendida = true, igualar_cambios = true;
  for x in select * from (values (1, 0, ''), (2, 3, '-0.03')) t(vuelta, de_mas, marca) order by vuelta loop
    insert into public.conta_erp10_cambio (company_id, account_id, clave, tipo, fecha, numero, huella, se_puede, primero_en, entry_id)
    select e, a, '2026|2|12', 'cambiado', '2026-11-10', '2/12', 'x' || x.vuelta, true, now() - interval '9 minutes', j.id from public.journal_entry j where j.company_id = e and j.external_number = '12'
      on conflict (company_id, clave) do update set estado = 'visto', se_puede = true, primero_en = excluded.primero_en, huella = excluded.huella;
    r := public.conta_erp10_cambio_igualar(e, '2026|2|12', pg_temp.datos('2026-11-10', array[x.de_mas], 11) || '{"facturas":[]}', null);
    if r->>'estado' <> 'igualado' then raise exception 'PRUEBA ALT12 · 4: no se iguala: %', r; end if;
    select concat_ws(':', (select sum(l.debit) - sum(l.credit) from public.journal_line l where l.entry_id = j.id),
             (select string_agg(m->>'diferencia', '+') from jsonb_array_elements(j.reasons) m where m->>'decision' = 'descuadre-de-diez')) into v
      from public.journal_entry j where j.company_id = e and j.external_number = '12';
    if v is distinct from concat_ws(':', (x.de_mas / -100.0)::numeric(12,2), nullif(x.marca, '')) then raise exception 'PRUEBA ALT12 · 4: al igualar, la marca no es la de ERP10 (vuelta %): %', x.vuelta, v; end if;
  end loop;
  raise notice 'PRUEBA ALT12 · 4: al igualar un cambio, la marca se quita o se pone. OK';
end $$;

-- 5 ─────────────────────────────────────────────────────────────────
do $$ declare e uuid := (select empresa from _e); x uuid; v text; begin
  -- Hecho en Sumied, con la marca puesta a mano.
  x := (public._journal_entry_proponer(e, '{"source_type":"manual","fecha":"2026-11-11","series":1,"concepto":"Inventado ALT12","confianza":"seguro","porque":"Prueba","razones":[{"decision":"descuadre-de-diez"}]}',
         '[{"cuenta":"62900000","debe":1.01,"haber":0,"concepto":"x"},{"cuenta":"41000911","debe":0,"haber":1,"concepto":"x"}]', '{}'::jsonb, 'Prueba', null)->>'id')::uuid;
  if not exists (select 1 from public.conta_motivos_para_validar(x) where codigo = 'no_cuadra') then raise exception 'PRUEBA ALT12 · 5: un asiento hecho en Sumied, descuadrado, se puede validar.'; end if;
  update public.journal_entry set reasons = '[]' where id = x;
  perform public._conta_traer_marcar_descuadre(x);
  if (select reasons::text from public.journal_entry where id = x) <> '[]' then raise exception 'PRUEBA ALT12 · 5: marca un asiento hecho en Sumied.'; end if;
  -- Y desde la API no se convierte en traído para saltarse el céntimo.
  update public.journal_entry set reasons = '[{"decision":"descuadre-de-diez"}]' where id = x;
  perform set_config('request.jwt.claims', '{"sub":"d5ac0000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
  perform set_config('role', 'authenticated', true);
  perform pg_temp.falla(format('update public.journal_entry set source_type = ''migrated'', external_program = ''ERP10'' where id = %L', x), 'Un asiento es traído%');
  update public.journal_entry set concept = 'Inventado ALT12, cambiado' where id = x;
  perform set_config('role', 'none', true);
  if (select source_type || concept from public.journal_entry where id = x) <> 'manualInventado ALT12, cambiado' then raise exception 'PRUEBA ALT12 · 5: un asiento por validar ya no se puede cambiar.'; end if;
  -- Los traídos, con su marca o cuadrados: valen.
  select string_agg(external_number || ':' || (select count(*) from public.conta_motivos_para_validar(j.id) m where m.codigo = 'no_cuadra'), ' ' order by external_number) into v
    from public.journal_entry j where j.company_id = e and j.source_type = 'migrated' and j.entry_date = '2026-01-10';
  if v is distinct from '1:0 2:0 3:0' then raise exception 'PRUEBA ALT12 · 5: los traídos: %', v; end if;
  raise notice 'PRUEBA ALT12 · 5: lo hecho en Sumied, al céntimo, también con la marca puesta a mano. OK';
end $$;

-- 6 ─────────────────────────────────────────────────────────────────
\i supabase/vuelta-atras/20261229T1630_d5szpu_alt12_centimos_de_erp10.down.sql
do $$ begin
  if exists (select 1 from _f where antes <> md5(pg_get_functiondef(f::regprocedure))) or to_regprocedure('public._conta_traer_marcar_descuadre(uuid)') is not null then
    raise exception 'PRUEBA ALT12 · 6: la vuelta atrás no deja las funciones como estaban.'; end if;
  raise notice 'PRUEBA ALT12 · 6: la vuelta atrás. OK';
end $$;
rollback;
