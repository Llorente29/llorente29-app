-- supabase/staging/sql/20261218_crmt2_plantillas_versiones_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de T2 (20261218T2330_crmt2_plantillas_versiones), que el ensayo pone
-- delante en la misma sesión. Todo en una transacción con ROLLBACK. Nombra lo que añade:
-- public.conta_crm_plantilla_version, public.conta_crm_plantilla_publicar(uuid, text, uuid, text),
-- public.conta_crm_plantilla_estado(uuid, text, uuid), public.conta_crm_plantilla_pasar(uuid, uuid, boolean),
-- public.conta_crm_tarea_lanzar(uuid, uuid, jsonb) y las columnas nuevas de public.conta_crm_tarea_plantilla y
-- public.conta_crm_tarea.
--
-- Cuenta A de la semilla C01 (administradora a1, a6 de encargada, a7 de empleada) y la B (b1). Datos inventados.
--   1 · Publicar: la empleada no puede (J8); la encargada publica v1 («no hay nada en curso»); otra vez sin cambios,
--       no publica (pasar dos veces).
--   2 · Lanzar con una versión: va a la responsable fiscal de la ficha, con su motivo; vence 3 hábiles antes del plazo
--       del 28/12, saltando el fin de semana y Navidad (J4) → 22/12 a las 18:00.
--   3 · Lanzar con el suplente: la titular de vacaciones ese día → a su suplente; sin suplente → al responsable de su
--       departamento. La tarea dice por qué.
--   4 · Publicar v2 con lo de v1 en curso: el aviso dice «sigue en v1: 3 tareas» (regla 8, J5). Pasar lo no empezado:
--       vista previa, confirmar, y otra vez (0).
--   5 · Variables: sin valor, error que lo nombra; con valor, el título sale relleno.
--   6 · Cuenta ajena (42501): la B no publica, no lanza, no mira ni pasa en la A; con su cuenta, la versión de la A no existe.
--   7 · La versión no se escribe a mano; un ancla mal hecha no se publica; conta_crm_tarea_desde_plantilla sigue igual.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA T2: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_tarea_lanzar(uuid,uuid,jsonb)') is null then raise exception 'PRUEBA T2 · 0: falta la 2330 delante.'; end if;
end $$;

create temporary table t2 (k text primary key, ref uuid, j jsonb) on commit drop;
grant all on t2 to authenticated, anon;

-- ── Preparación (como dueño): ficha, responsable fiscal, departamento, roles y dos plantillas ────────────────────
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; p uuid; dep uuid; pl uuid; pl2 uuid;
begin
  insert into public.party (account_id, name, tax_id, source) values (a, 'Cliente Prueba Plantillas SL', public.party_nif('B00000022'), 'manual') returning id into p;
  insert into public.conta_crm_cliente_responsable (account_id, party_id, area, user_id, estado, origen)
    values (a, p, 'fiscal', 'c01a0000-0000-4000-8000-0000000000a7', 'vigente', 'sumied');
  insert into public.conta_crm_departamento (account_id, nombre) values (a, 'Fiscal Prueba') returning id into dep;
  insert into public.conta_crm_persona (account_id, nombre, user_id, departamento_id) values
    (a, 'Ana Ficticia', 'c01a0000-0000-4000-8000-0000000000a7', dep),
    (a, 'Rosa Ficticia', 'c01a0000-0000-4000-8000-0000000000a6', dep),
    (a, 'Luis Prueba', 'c01a0000-0000-4000-8000-0000000000a1', dep);
  -- El responsable del departamento es una persona del CRM (su id), no un usuario.
  update public.conta_crm_departamento set responsable_id = (select id from public.conta_crm_persona where account_id = a and nombre = 'Luis Prueba')
   where id = dep;
  insert into public.conta_crm_rol (account_id, user_id, rol) values
    (a, 'c01a0000-0000-4000-8000-0000000000a6', 'encargado'), (a, 'c01a0000-0000-4000-8000-0000000000a7', 'empleado')
  on conflict (account_id, user_id) do update set rol = excluded.rol;
  insert into public.conta_crm_tarea_plantilla (account_id, nombre, titulo, detalle, prioridad, area, ancla, listas)
    values (a, 'Prueba T2 · Preparar el 303', 'Preparar el 303', 'Revisar facturas del trimestre', 2, 'fiscal',
            '{"desde":"plazo","dias":-3,"habiles":true}', '[{"nombre":"Antes","puntos":["Pedir extractos"]}]') returning id into pl;
  insert into public.conta_crm_tarea_plantilla (account_id, nombre, titulo, detalle, variables)
    values (a, 'Prueba T2 · Pedir un documento', 'Pedir {{documento}}', 'Para el {{documento}} del cliente', true) returning id into pl2;
  insert into t2 values ('party', p, null), ('dep', dep, null), ('pl', pl, null), ('pl2', pl2, null);
end $$;

-- ── 1 · Publicar: la empleada no (J8) ────────────────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a7', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$ begin
  begin
    perform public.conta_crm_plantilla_publicar('c01a0000-0000-4000-8000-00000000000a', 'tarea', (select ref from t2 where k = 'pl'), 'Primera');
    raise exception 'PRUEBA T2 · 1a: una empleada no publica';
  exception when sqlstate '42501' then null; end;
end $$;
reset role; select set_config('request.jwt.claims', '', true);

-- La encargada publica v1; otra vez, sin cambios, no publica otra.
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a6', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; r jsonb;
begin
  r := public.conta_crm_plantilla_publicar(a, 'tarea', (select ref from t2 where k = 'pl'), 'Primera versión');
  if not (r ->> 'publicada')::boolean or (r ->> 'numero')::int <> 1 or r ->> 'mensaje' <> 'Publicada v1. No hay nada en curso con esta plantilla.' then
    raise exception 'PRUEBA T2 · 1b: publica v1 con su aviso. Sale %', r;
  end if;
  insert into t2 values ('v1', (r ->> 'version_id')::uuid, r);
  r := public.conta_crm_plantilla_publicar(a, 'tarea', (select ref from t2 where k = 'pl'), 'Otra vez');
  if (r ->> 'publicada')::boolean or r ->> 'mensaje' <> 'Sin cambios desde v1: no se publica otra versión.' then
    raise exception 'PRUEBA T2 · 1c: sin cambios no publica. Sale %', r;
  end if;
  if (select count(*) from public.conta_crm_plantilla_version where plantilla_id = (select ref from t2 where k = 'pl')) <> 1 then
    raise exception 'PRUEBA T2 · 1d: una sola versión';
  end if;
  if (select version_actual from public.conta_crm_tarea_plantilla where id = (select ref from t2 where k = 'pl')) <> 1 then
    raise exception 'PRUEBA T2 · 1e: la plantilla apunta a v1';
  end if;
  r := public.conta_crm_plantilla_publicar(a, 'tarea', (select ref from t2 where k = 'pl2'), null);
  insert into t2 values ('v2_pl2', (r ->> 'version_id')::uuid, r);
end $$;
reset role; select set_config('request.jwt.claims', '', true);

-- ── 2 y 3 · Lanzar: con la versión, con el suplente y con el departamento ───────────────────────────────────────
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; r jsonb; t record; p uuid := (select ref from t2 where k = 'party');
        v1 uuid := (select ref from t2 where k = 'v1');
begin
  r := public.conta_crm_tarea_lanzar(a, v1, jsonb_build_object('party_id', p, 'fecha_base', '2026-12-28'));
  select * into t from public.conta_crm_tarea where id = (r ->> 'tarea_id')::uuid;
  if t.responsable_id is distinct from 'c01a0000-0000-4000-8000-0000000000a7'::uuid or t.responsable_motivo <> 'Lleva el área fiscal de este cliente.' then
    raise exception 'PRUEBA T2 · 2a: va a la responsable fiscal con su motivo. Sale % / %', t.responsable_id, t.responsable_motivo;
  end if;
  if t.vence_at <> timestamptz '2026-12-22 18:00:00 Europe/Madrid' then
    raise exception 'PRUEBA T2 · 2b: 3 hábiles antes del 28/12 sin fin de semana ni Navidad = 22/12 18:00. Sale %', t.vence_at;
  end if;
  if t.plantilla_version_id is distinct from v1 or t.party_id is distinct from p or (t.vence_regla ->> 'base') <> '2026-12-28'
     or (t.vence_regla ->> 'vence_at')::timestamptz <> t.vence_at or t.titulo <> 'Preparar el 303' then
    raise exception 'PRUEBA T2 · 2c: versión, cliente y regla en la tarea. Sale %', to_jsonb(t);
  end if;
  if (select count(*) from public.conta_crm_tarea_punto where tarea_id = t.id) <> 1 then raise exception 'PRUEBA T2 · 2d: su lista'; end if;
  if r ->> 'mensaje' not like 'Creada con la v1 · Lleva el área fiscal%Vence el 22/12 18:00.' then raise exception 'PRUEBA T2 · 2e: mensaje. Sale %', r; end if;
  insert into t2 values ('t1', t.id, null);

  -- Sin fecha base, un ancla de plazo no se inventa la fecha.
  begin
    perform public.conta_crm_tarea_lanzar(a, v1, jsonb_build_object('party_id', p));
    raise exception 'PRUEBA T2 · 2f: sin fecha base, error';
  exception when sqlstate '22023' then
    if sqlerrm not like '%falta la fecha de su plazo%' then raise exception 'PRUEBA T2 · 2f: el error lo dice. Sale %', sqlerrm; end if;
  end;
end $$;
reset role; select set_config('request.jwt.claims', '', true);

-- La titular, de vacaciones el 22/12 con suplente a6.
insert into public.conta_crm_ausencia (account_id, user_id, tipo, desde, hasta, suplente)
values ('c01a0000-0000-4000-8000-00000000000a', 'c01a0000-0000-4000-8000-0000000000a7', 'vacaciones', '2026-12-21', '2026-12-23', 'c01a0000-0000-4000-8000-0000000000a6');
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; r jsonb; t record; p uuid := (select ref from t2 where k = 'party');
begin
  r := public.conta_crm_tarea_lanzar(a, (select ref from t2 where k = 'v1'), jsonb_build_object('party_id', p, 'fecha_base', '2026-12-28'));
  select * into t from public.conta_crm_tarea where id = (r ->> 'tarea_id')::uuid;
  if t.responsable_id is distinct from 'c01a0000-0000-4000-8000-0000000000a6'::uuid
     or t.responsable_motivo <> 'Ana Ficticia está de vacaciones hasta el 23/12: va a su suplente, Rosa Ficticia.' then
    raise exception 'PRUEBA T2 · 3a: va a la suplente con su motivo. Sale % / %', t.responsable_id, t.responsable_motivo;
  end if;
  insert into t2 values ('t2', t.id, null);
end $$;
reset role; select set_config('request.jwt.claims', '', true);

-- Sin suplente: al responsable de su departamento (a1).
update public.conta_crm_ausencia set suplente = null where account_id = 'c01a0000-0000-4000-8000-00000000000a' and user_id = 'c01a0000-0000-4000-8000-0000000000a7';
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; r jsonb; t record; p uuid := (select ref from t2 where k = 'party');
begin
  r := public.conta_crm_tarea_lanzar(a, (select ref from t2 where k = 'v1'), jsonb_build_object('party_id', p, 'fecha_base', '2026-12-28'));
  select * into t from public.conta_crm_tarea where id = (r ->> 'tarea_id')::uuid;
  if t.responsable_id is distinct from 'c01a0000-0000-4000-8000-0000000000a1'::uuid
     or t.responsable_motivo <> 'Ana Ficticia está de vacaciones hasta el 23/12 y no tiene suplente: va al responsable de Fiscal Prueba.' then
    raise exception 'PRUEBA T2 · 3b: al responsable del departamento. Sale % / %', t.responsable_id, t.responsable_motivo;
  end if;
  -- El vencimiento fuera de la ausencia: se queda con la titular.
  r := public.conta_crm_tarea_lanzar(a, (select ref from t2 where k = 'v1'), jsonb_build_object('party_id', p, 'fecha_base', '2027-01-15'));
  if (r ->> 'responsable_id')::uuid is distinct from 'c01a0000-0000-4000-8000-0000000000a7'::uuid then
    raise exception 'PRUEBA T2 · 3c: vence cuando ya ha vuelto, se queda con ella. Sale %', r;
  end if;
  insert into t2 values ('t4', (r ->> 'tarea_id')::uuid, null);
end $$;
reset role; select set_config('request.jwt.claims', '', true);

-- ── 4 · Publicar v2 con lo de v1 en curso; pasar lo no empezado ────────────────────────────────────────────────
update public.conta_crm_tarea_plantilla set titulo = 'Preparar el modelo 303', prioridad = 3 where id = (select ref from t2 where k = 'pl');
update public.conta_crm_tarea set estado = 'en_curso' where id = (select ref from t2 where k = 't4');
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a6', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; r jsonb; v2 uuid; t record;
begin
  r := public.conta_crm_plantilla_estado(a, 'tarea', (select ref from t2 where k = 'pl'));
  if not (r ->> 'sin_publicar')::boolean or (r ->> 'en_curso')::int <> 4 or (r ->> 'no_empezadas')::int <> 3 then
    raise exception 'PRUEBA T2 · 4a: el estado antes de publicar. Sale %', r;
  end if;
  r := public.conta_crm_plantilla_publicar(a, 'tarea', (select ref from t2 where k = 'pl'), 'Título más claro');
  if r ->> 'mensaje' <> 'Publicada v2. Lo que está en curso sigue en v1: 4 tareas.' then raise exception 'PRUEBA T2 · 4b: el aviso. Sale %', r; end if;
  v2 := (r ->> 'version_id')::uuid;
  if (select titulo from public.conta_crm_tarea where id = (select ref from t2 where k = 't1')) <> 'Preparar el 303' then
    raise exception 'PRUEBA T2 · 4c: lo que está en curso no cambia al publicar (J5)';
  end if;
  r := public.conta_crm_plantilla_pasar(a, v2, false);
  if (r ->> 'pasarian')::int <> 3 or (r ->> 'siguen')::int <> 1 or (r ->> 'confirmado')::boolean
     or r ->> 'mensaje' <> 'Pasarían a v2: 3 tareas sin empezar. Siguen en su versión: 1, porque ya han empezado.' then
    raise exception 'PRUEBA T2 · 4d: vista previa. Sale %', r;
  end if;
  if (select titulo from public.conta_crm_tarea where id = (select ref from t2 where k = 't1')) <> 'Preparar el 303' then
    raise exception 'PRUEBA T2 · 4e: la vista previa no cambia nada';
  end if;
  r := public.conta_crm_plantilla_pasar(a, v2, true);
  if (r ->> 'pasadas')::int <> 3 or r ->> 'mensaje' <> 'Pasadas a v2: 3 tareas. Siguen en su versión: 1, porque ya habían empezado.' then
    raise exception 'PRUEBA T2 · 4f: pasar. Sale %', r;
  end if;
  select * into t from public.conta_crm_tarea where id = (select ref from t2 where k = 't1');
  if t.titulo <> 'Preparar el modelo 303' or t.prioridad <> 3 or t.plantilla_version_id is distinct from v2
     or t.vence_at <> timestamptz '2026-12-22 18:00:00 Europe/Madrid' then
    raise exception 'PRUEBA T2 · 4g: pasada con lo de v2, sin mover la fecha. Sale %', to_jsonb(t);
  end if;
  if (select plantilla_version_id from public.conta_crm_tarea where id = (select ref from t2 where k = 't4')) is distinct from (select ref from t2 where k = 'v1') then
    raise exception 'PRUEBA T2 · 4h: la empezada sigue en v1';
  end if;
  r := public.conta_crm_plantilla_pasar(a, v2, true);
  if (r ->> 'pasadas')::int <> 0 or r ->> 'mensaje' <> 'No había tareas sin empezar que pasar a v2.' then raise exception 'PRUEBA T2 · 4i: dos veces. Sale %', r; end if;
end $$;
reset role; select set_config('request.jwt.claims', '', true);

-- ── 5 · Variables ────────────────────────────────────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; r jsonb; v uuid := (select ref from t2 where k = 'v2_pl2');
begin
  begin
    perform public.conta_crm_tarea_lanzar(a, v, '{}');
    raise exception 'PRUEBA T2 · 5a: sin valor no se lanza';
  exception when sqlstate '22023' then
    if sqlerrm <> 'Falta el valor de {{documento}} para lanzar la tarea.' then raise exception 'PRUEBA T2 · 5a: lo nombra. Sale %', sqlerrm; end if;
  end;
  r := public.conta_crm_tarea_lanzar(a, v, '{"variables":{"documento":"certificado de prueba"}}');
  if (select titulo || ' / ' || detalle from public.conta_crm_tarea where id = (r ->> 'tarea_id')::uuid)
     <> 'Pedir certificado de prueba / Para el certificado de prueba del cliente' then
    raise exception 'PRUEBA T2 · 5b: relleno. Sale %', r;
  end if;
  if r ->> 'responsable_id' is not null or r ->> 'vence_at' is not null then raise exception 'PRUEBA T2 · 5c: sin área ni ancla, sin nadie ni fecha. Sale %', r; end if;
end $$;
reset role; select set_config('request.jwt.claims', '', true);

-- ── 6 · Cuenta ajena (42501) ─────────────────────────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', json_build_object('sub', 'c01b0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; b constant uuid := 'c01b0000-0000-4000-8000-00000000000b';
        v1 uuid := (select ref from t2 where k = 'v1'); pl uuid := (select ref from t2 where k = 'pl');
begin
  begin perform public.conta_crm_plantilla_publicar(a, 'tarea', pl, 'x'); raise exception 'PRUEBA T2 · 6a: la B no publica en la A';
  exception when sqlstate '42501' then null; end;
  begin perform public.conta_crm_tarea_lanzar(a, v1, '{}'); raise exception 'PRUEBA T2 · 6b: la B no lanza en la A';
  exception when sqlstate '42501' then null; end;
  begin perform public.conta_crm_plantilla_estado(a, 'tarea', pl); raise exception 'PRUEBA T2 · 6c: la B no mira la A';
  exception when sqlstate '42501' then null; end;
  begin perform public.conta_crm_plantilla_pasar(a, v1, true); raise exception 'PRUEBA T2 · 6d: la B no pasa en la A';
  exception when sqlstate '42501' then null; end;
  begin perform public._conta_crm_tarea_suplente(a, 'c01a0000-0000-4000-8000-0000000000a7', date '2026-12-22'); raise exception 'PRUEBA T2 · 6e: la B no mira ausencias de la A';
  exception when sqlstate '42501' then null; end;
  begin perform public.conta_crm_tarea_lanzar(b, v1, '{}'); raise exception 'PRUEBA T2 · 6f: con su cuenta, la versión de la A no existe';
  exception when sqlstate 'P0002' then null; end;
  if exists (select 1 from public.conta_crm_plantilla_version where account_id = a) then raise exception 'PRUEBA T2 · 6g: la B no ve versiones de la A'; end if;
end $$;
reset role; select set_config('request.jwt.claims', '', true);

-- ── 7 · Inmutable, ancla mal hecha y la función de la cobranza intacta ─────────────────────────────────────────
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; pl uuid := (select ref from t2 where k = 'pl'); t uuid;
begin
  begin
    update public.conta_crm_plantilla_version set cambios = 'retocada' where account_id = a;
    raise exception 'PRUEBA T2 · 7a: nadie cambia una versión';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.conta_crm_plantilla_version (account_id, tipo, plantilla_id, numero, contenido) values (a, 'tarea', pl, 9, '{}');
    raise exception 'PRUEBA T2 · 7b: nadie escribe una versión a mano';
  exception when insufficient_privilege then null; end;
  update public.conta_crm_tarea_plantilla set ancla = '{"desde":"cuando_sea"}' where id = pl;
  begin
    perform public.conta_crm_plantilla_publicar(a, 'tarea', pl, null);
    raise exception 'PRUEBA T2 · 7c: un ancla mal hecha no se publica';
  exception when sqlstate '22023' then null; end;
  update public.conta_crm_tarea_plantilla set ancla = null where id = pl;
  t := public.conta_crm_tarea_desde_plantilla(pl, '{}');
  if (select plantilla_id from public.conta_crm_tarea where id = t) is distinct from pl
     or (select plantilla_version_id from public.conta_crm_tarea where id = t) is not null then
    raise exception 'PRUEBA T2 · 7d: conta_crm_tarea_desde_plantilla sigue como antes';
  end if;
end $$;
reset role; select set_config('request.jwt.claims', '', true);

select 'PRUEBA T2: todo bien' as resultado;
rollback;
