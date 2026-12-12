-- supabase/staging/sql/20261210_a22_banco_sin_justificante_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261210T0100 (A22), con \i dentro de la transacción y ROLLBACK: staging no cambia.
-- Lo que cambia (todo nuevo): conta_banco_justificantes_datos, conta_justificante_no_lleva, conta_justificante_deshacer,
-- conta_justificante_regla_poner, conta_justificante_tarea_poner, conta_justificante_correo_poner, conta_justificante_parte_guardar,
-- conta_justificantes_empresas y conta_justificantes_despertar, y sus cuatro tablas.
--
-- En una empresa de la cuenta A con movimientos del banco, como el administrador a1. Los caminos:
--   1. Sin sesión de la cuenta, la lectura no deja; las tablas no se leen directamente; lo del servidor, solo el servidor.
--   2. La lectura: trae los movimientos (y su forma) y no trae tarea.
--   3. «No lleva factura» con regla: la decisión y la regla, y la frase lo dice; sin motivo, no deja; deshacer la quita.
--   4. Las reglas: apagar una de serie queda guardado como apagada.
--   5. La tarea: el responsable se guarda apagada; encenderla, solo un administrador de la plataforma; un número raro, no.
--      La dirección de facturas: se guarda en minúsculas, una mala no entra, y sale en la lectura.
--   6. El parte: solo el servidor lo guarda; el de ayer sale en la lectura como el último; el de hoy escrito, «hoy_escrito».
--   7. La vuelta atrás: todo fuera.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA A22: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
\i supabase/migrations/20261210T0100_a22_banco_sin_justificante.sql
set local statement_timeout = '120s';
create temp table _a22 (k text primary key, v text) on commit drop;
grant all on _a22 to authenticated, service_role;
create function pg_temp.p(k text) returns text language sql as $$ select v from _a22 where _a22.k = $1 $$;
grant execute on function pg_temp.p(text) to authenticated, service_role;

-- La empresa: una de la cuenta A con movimientos del banco (si no hay ninguno, uno inventado en una caja, que se va con
-- el ROLLBACK).
do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; c uuid; m uuid; t uuid; e uuid;
begin
  select bm.company_id, bm.id into c, m from public.bank_movement bm
   where bm.account_id = v_acc and not coalesce(bm.before_cutover, false)
   order by bm.op_date desc, bm.id limit 1;
  if c is null then
    select co.id into c from public.company co where co.account_id = v_acc order by co.created_at, co.id limit 1;
    if c is null then raise exception 'PRUEBA A22: la cuenta A no tiene empresas.'; end if;
    insert into public.treasury_account (account_id, company_id, kind, name) values (v_acc, c, 'cash', 'Caja de prueba A22') returning id into t;
    insert into public.bank_statement (account_id, company_id, treasury_account_id, source, format, period_from, period_to, movements_count, new_count, repeated_count,
                                       continuity, unchecked_reason)
    values (v_acc, c, t, 'fichero', 'csv', current_date - 3, current_date - 3, 1, 1, 0, 'sin_saldo', 'Prueba A22') returning id into e;
    insert into public.bank_movement (account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, bank_concept, clean_concept, fingerprint, soft_fingerprint)
    values (v_acc, c, t, e, current_date - 3, current_date - 3, -60, 'XAMACH PRUEBA A22', 'XAMACH PRUEBA A22', 'a22-prueba', 'a22-prueba') returning id into m;
  end if;
  insert into _a22 values ('empresa', c::text), ('mov', m::text),
    ('fecha', (select op_date::text from public.bank_movement where id = m));
end $$;

-- 1 · Sin sesión de la cuenta, y lo que no se lee directamente.
set local role authenticated;
do $$
declare ok1 boolean := false; ok2 boolean := false; ok3 boolean := false;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000a2200', 'role', 'authenticated')::text, true);
  begin perform public.conta_banco_justificantes_datos(pg_temp.p('empresa')::uuid); exception when others then ok1 := sqlerrm = 'Esa empresa no está.'; end;
  begin perform public.conta_justificante_no_lleva(pg_temp.p('mov')::uuid, 'Nómina', null, 'X'); exception when others then ok2 := sqlerrm = 'Ese movimiento no está.'; end;
  begin perform 1 from public.conta_justificante_decision limit 1; exception when insufficient_privilege then ok3 := true; end;
  if not (ok1 and ok2 and ok3) then raise exception 'PRUEBA A22 · 1: sin sesión de la cuenta no para (% % %).', ok1, ok2, ok3; end if;
  raise notice 'PRUEBA A22 · 1: sin sesión de la cuenta, nada; las tablas, cerradas. OK';
end $$;
reset role;
do $$ begin
  if has_function_privilege('authenticated', 'public.conta_justificante_parte_guardar(uuid,date,jsonb)', 'execute')
     or has_function_privilege('authenticated', 'public.conta_justificantes_empresas()', 'execute')
     or has_function_privilege('anon', 'public.conta_banco_justificantes_datos(uuid,date,date)', 'execute') then
    raise exception 'PRUEBA A22 · 1: lo del servidor lo puede llamar una sesión.';
  end if;
end $$;

-- 2 a 5 · Como el administrador a1 de la cuenta A.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$
declare d jsonb; r jsonb; ok boolean := false; c uuid := pg_temp.p('empresa')::uuid; m uuid := pg_temp.p('mov')::uuid;
begin
  -- 2 · La lectura.
  d := public.conta_banco_justificantes_datos(c, pg_temp.p('fecha')::date - 30, pg_temp.p('fecha')::date);
  if jsonb_array_length(d->'movimientos') < 1 then raise exception 'PRUEBA A22 · 2: no trae movimientos.'; end if;
  if not ((d->'movimientos'->0) ?& array['id', 'banco', 'fecha', 'importe', 'concepto', 'estado']) then
    raise exception 'PRUEBA A22 · 2: a un movimiento le falta algo: %', d->'movimientos'->0;
  end if;
  if not (d ?& array['casados', 'apuntes', 'recibidas', 'emitidas', 'documentos', 'proveedores', 'recientes', 'historial', 'decisiones', 'reglas', 'hoy_escrito']) then
    raise exception 'PRUEBA A22 · 2: falta una parte de la lectura: %', (select jsonb_agg(k) from jsonb_object_keys(d) k);
  end if;
  if d->'tarea' <> 'null'::jsonb then raise exception 'PRUEBA A22 · 2: la empresa ya tenía tarea.'; end if;
  raise notice 'PRUEBA A22 · 2: la lectura, con sus % movimientos. OK', jsonb_array_length(d->'movimientos');

  -- 3 · «No lleva factura».
  begin perform public.conta_justificante_no_lleva(m, ' ', null, 'Prueba A22'); exception when others then ok := sqlerrm = 'Elige por qué no lleva factura.'; end;
  if not ok then raise exception 'PRUEBA A22 · 3: sin motivo, apunta.'; end if;
  r := public.conta_justificante_no_lleva(m, 'Nómina', 'prueba a22 regla', 'Prueba A22');
  if r->>'frase' not like 'Apuntado: el movimiento del % no lleva factura (Nómina). Y a partir de ahora, todo lo que diga «PRUEBA A22 REGLA», tampoco. No se ha creado ningún asiento.' then
    raise exception 'PRUEBA A22 · 3: la frase no es: %', r->>'frase';
  end if;
  d := public.conta_banco_justificantes_datos(c, pg_temp.p('fecha')::date - 30, pg_temp.p('fecha')::date);
  if not exists (select 1 from jsonb_array_elements(d->'decisiones') x where x->>'mov' = m::text and x->>'motivo' = 'Nómina' and x->>'quien' = 'Prueba A22') then
    raise exception 'PRUEBA A22 · 3: la decisión no está en la lectura.';
  end if;
  if not exists (select 1 from jsonb_array_elements(d->'reglas') x where x->>'contiene' = 'PRUEBA A22 REGLA' and (x->>'activa')::boolean) then
    raise exception 'PRUEBA A22 · 3: la regla no está en la lectura.';
  end if;
  r := public.conta_justificante_deshacer(m);
  d := public.conta_banco_justificantes_datos(c, pg_temp.p('fecha')::date - 30, pg_temp.p('fecha')::date);
  if exists (select 1 from jsonb_array_elements(d->'decisiones') x where x->>'mov' = m::text) then raise exception 'PRUEBA A22 · 3: deshacer no la quita.'; end if;
  raise notice 'PRUEBA A22 · 3: no lleva factura, con su regla, y deshacer. OK';

  -- 4 · Apagar una regla de serie.
  r := public.conta_justificante_regla_poner(c, 'tgss', 'Seguridad Social', false, 'Prueba A22');
  if r->>'frase' <> 'Regla apagada: lo que diga «TGSS» vuelve a pedir su factura.' then raise exception 'PRUEBA A22 · 4: %', r->>'frase'; end if;
  d := public.conta_banco_justificantes_datos(c, pg_temp.p('fecha')::date - 30, pg_temp.p('fecha')::date);
  if not exists (select 1 from jsonb_array_elements(d->'reglas') x where x->>'contiene' = 'TGSS' and not (x->>'activa')::boolean) then
    raise exception 'PRUEBA A22 · 4: la regla apagada no está.';
  end if;
  raise notice 'PRUEBA A22 · 4: la regla de serie, apagada. OK';

  -- 5 · La tarea.
  r := public.conta_justificante_tarea_poner(c, '7', 'Responsable de prueba', null, 'Prueba A22');
  if r->>'frase' not like 'Apagada: %Responsable: Responsable de prueba.' then raise exception 'PRUEBA A22 · 5: %', r->>'frase'; end if;
  ok := false;
  begin perform public.conta_justificante_tarea_poner(c, null, null, true, 'Prueba A22'); exception when others then ok := sqlerrm = 'Solo Julio enciende la tarea en Bitrix24.'; end;
  if not ok then raise exception 'PRUEBA A22 · 5: la encargada la enciende.'; end if;
  ok := false;
  begin perform public.conta_justificante_tarea_poner(c, 'doce', null, null, 'Prueba A22'); exception when others then ok := sqlerrm like 'El responsable es su número de usuario%'; end;
  if not ok then raise exception 'PRUEBA A22 · 5: un número raro de responsable entra.'; end if;
  d := public.conta_banco_justificantes_datos(c, pg_temp.p('fecha')::date - 30, pg_temp.p('fecha')::date);
  if (d->'tarea'->>'encendido')::boolean or d->'tarea'->>'responsable_id' <> '7' or (d->'tarea'->>'puede_encender')::boolean then
    raise exception 'PRUEBA A22 · 5: la tarea no es la de la prueba: %', d->'tarea';
  end if;
  -- La dirección de facturas.
  r := public.conta_justificante_correo_poner(c, ' Facturas@Ejemplo.TEST ', 'Prueba A22');
  if r->>'frase' <> 'Guardado: los proveedores enviarán las facturas a facturas@ejemplo.test.' then raise exception 'PRUEBA A22 · 5: %', r->>'frase'; end if;
  ok := false;
  begin perform public.conta_justificante_correo_poner(c, 'no es un correo', 'Prueba A22'); exception when others then ok := sqlerrm = 'Esa dirección de correo no es válida.'; end;
  if not ok then raise exception 'PRUEBA A22 · 5: una dirección mala entra.'; end if;
  d := public.conta_banco_justificantes_datos(c, pg_temp.p('fecha')::date - 30, pg_temp.p('fecha')::date);
  if d->'empresa'->>'correo' <> 'facturas@ejemplo.test' or d->'tarea'->>'correo_facturas' <> 'facturas@ejemplo.test' or d->'tarea'->>'responsable_id' <> '7' then
    raise exception 'PRUEBA A22 · 5: la dirección no está en la lectura: % / %', d->'empresa', d->'tarea';
  end if;
  raise notice 'PRUEBA A22 · 5: la tarea, apagada, con su responsable; encenderla, solo Julio; la dirección de facturas. OK';

  -- 6 · El parte: una sesión no lo guarda.
  ok := false;
  begin perform public.conta_justificante_parte_guardar(c, current_date, '{}'::jsonb); exception when others then ok := true; end;
  if not ok then raise exception 'PRUEBA A22 · 6: una sesión guarda el parte.'; end if;
end $$;
reset role;

-- 6 · El parte, como el servidor: el de ayer (ensayo) y el de hoy (escrito).
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;
do $$
declare c uuid := pg_temp.p('empresa')::uuid; hoy date := (now() at time zone 'Europe/Madrid')::date; d jsonb;
begin
  perform public.conta_justificante_parte_guardar(c, hoy - 1, jsonb_build_object('resumen', '{}'::jsonb,
    'pendientes', jsonb_build_array(jsonb_build_object('id', pg_temp.p('mov'), 'texto', 'X', 'importe', -1)), 'comentario', 'Hoy: 1 nuevo, 0 resueltos, quedan 1 · 1,00 €',
    'llamadas', '[]'::jsonb, 'escrito', false, 'porque', 'La tarea de Bitrix24 está apagada: es un ensayo. La enciende Julio.'));
  if (select count(*) from public.conta_justificantes_empresas() e where e.company_id = c) <> 1 then raise exception 'PRUEBA A22 · 6: la empresa no sale entre las de tarea.'; end if;
  d := public.conta_banco_justificantes_datos(c, null, null);
  if d->'ultimo_parte'->>'dia' <> (hoy - 1)::text or (d->'ultimo_parte'->>'escrito')::boolean or (d->>'hoy_escrito')::boolean then
    raise exception 'PRUEBA A22 · 6: el último parte no es el de ayer: % / %', d->'ultimo_parte', d->'hoy_escrito';
  end if;
  perform public.conta_justificante_parte_guardar(c, hoy, jsonb_build_object('resumen', '{}'::jsonb, 'pendientes', '[]'::jsonb, 'comentario', 'Todo al día',
    'llamadas', '[]'::jsonb, 'escrito', true, 'checklist', '{}'::jsonb, 'bitrix_tarea_id', '901'));
  d := public.conta_banco_justificantes_datos(c, null, null);
  if not (d->>'hoy_escrito')::boolean or d->'tarea'->>'bitrix_tarea_id' <> '901' or d->'ultimo_parte'->>'dia' <> (hoy - 1)::text then
    raise exception 'PRUEBA A22 · 6: el de hoy escrito no se ve: % / %', d->'hoy_escrito', d->'tarea';
  end if;
  raise notice 'PRUEBA A22 · 6: el parte, solo el servidor; el de ayer es el último, el de hoy escrito se sabe. OK';
end $$;
reset role;

-- 7 · La vuelta atrás.
\i supabase/vuelta-atras/20261210T0100_a22_banco_sin_justificante.down.sql
do $$ begin
  if to_regclass('public.conta_justificante_decision') is not null or to_regclass('public.conta_justificante_parte') is not null
     or to_regprocedure('public.conta_banco_justificantes_datos(uuid,date,date)') is not null
     or to_regprocedure('public.conta_justificante_correo_poner(uuid,text,text)') is not null then
    raise exception 'PRUEBA A22 · 7: la vuelta atrás no lo quita todo.';
  end if;
  raise notice 'PRUEBA A22 · 7: vuelta atrás. OK';
end $$;
rollback;
