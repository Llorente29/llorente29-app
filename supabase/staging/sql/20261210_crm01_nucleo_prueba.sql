-- supabase/staging/sql/20261210_crm01_nucleo_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba del CRM01 y el CRM02 (20261210T1830_crm01_nucleo y
-- 20261210T1832_crm02_plantillas), que el ensayo pone delante en la misma sesión. Todo en una transacción con ROLLBACK.
-- Nombra lo nuevo: public.conta_crm_registro, public.conta_crm_actividad, public.conta_crm_evento, public.conta_crm_rol,
-- public.conta_crm_registrar_actividad(uuid,uuid,text,jsonb,text), public.conta_crm_buscar_registro_por_contacto(uuid,text,text),
-- public.conta_crm_aplicar_plantilla(uuid,text), public.conta_crm_mover(uuid,uuid,text), public.conta_crm_purgar(uuid,uuid).
--
-- En la cuenta A de la semilla C01 (Taberna de Prueba Norte), con sus usuarios de prueba: a1 (admin), a6 (manager),
-- a7 (trabajador) y a8 (admin); y la cuenta B (b1) como extraña. Las fichas son inventadas (T11). Por sus CAMINOS:
--   1. La plantilla de asesoría, dos veces: un objeto, sus campos y su embudo de 5 pasos, sin duplicar.
--   2. Los papeles: a6 encargado del equipo «norte», a7 empleado del «norte», a8 solo lectura (manda sobre su admin).
--   3. Ver y cambiar: cada uno ve y mueve lo que le toca y nada más; B no ve nada de A.
--   4. El registro de cambios: mover deja «cambio» con antes, después, quién y origen, y su evento, en la misma
--      transacción; el historial no se cambia ni se borra.
--   5. El contrato: registrar una actividad (con su evento y la última actividad) y buscar por teléfono o correo
--      normalizados; un tipo desconocido no entra.
--   6. Borrar = archivar: archivar, recuperar, y borrar del todo solo un administrador, con constancia.
--   7. La vuelta atrás, con las fichas de arriba dentro: quita lo nuevo y deja la conexión con Bitrix24 como estaba.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CRM01: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_registrar_actividad(uuid,uuid,text,jsonb,text)') is null then raise exception 'PRUEBA CRM01 · 0: falta la 1830 delante.'; end if;
  if to_regprocedure('public.conta_crm_aplicar_plantilla(uuid,text)') is null then raise exception 'PRUEBA CRM01 · 0: falta la 1832 delante.'; end if;
  if not exists (select 1 from public.user_profiles where user_id = 'c01a0000-0000-4000-8000-0000000000a7' and account_id = 'c01a0000-0000-4000-8000-00000000000a') then
    raise exception 'PRUEBA CRM01 · 0: falta la cuenta A con sus usuarios (seed C01).';
  end if;
end $$;

create temp table _p (clave text primary key, id uuid) on commit drop;
grant all on _p to authenticated;

-- 1 · La plantilla, como a1 (admin), dos veces.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
select public.conta_crm_aplicar_plantilla('c01a0000-0000-4000-8000-00000000000a', 'asesoria');
select public.conta_crm_aplicar_plantilla('c01a0000-0000-4000-8000-00000000000a', 'asesoria');
do $$
declare
  n_obj int; n_atr int; n_pasos int;
begin
  select count(*) into n_obj from public.conta_crm_objeto where account_id = 'c01a0000-0000-4000-8000-00000000000a';
  select count(*) into n_atr from public.conta_crm_atributo a join public.conta_crm_objeto o on o.id = a.objeto_id
   where o.account_id = 'c01a0000-0000-4000-8000-00000000000a' and o.clave = 'prospecto';
  select count(*) into n_pasos from public.conta_crm_paso p join public.conta_crm_embudo e on e.id = p.embudo_id
   where e.account_id = 'c01a0000-0000-4000-8000-00000000000a' and e.clave = 'ventas';
  if (n_obj, n_atr, n_pasos) <> (1, 6, 5) then
    raise exception 'PRUEBA CRM01 · 1: la plantilla dos veces deja % objetos, % campos y % pasos (se esperaban 1, 6 y 5).', n_obj, n_atr, n_pasos;
  end if;
end $$;

-- 2 · Los papeles (los pone un administrador).
insert into public.conta_crm_rol (account_id, user_id, rol, equipo) values
  ('c01a0000-0000-4000-8000-00000000000a', 'c01a0000-0000-4000-8000-0000000000a6', 'encargado', 'norte'),
  ('c01a0000-0000-4000-8000-00000000000a', 'c01a0000-0000-4000-8000-0000000000a7', 'empleado', 'norte'),
  ('c01a0000-0000-4000-8000-00000000000a', 'c01a0000-0000-4000-8000-0000000000a8', 'lectura', null);

-- Tres fichas: F1 de a7, F2 sin dueño, F3 de a1.
insert into _p select 'f1', public.conta_crm_crear_registro('c01a0000-0000-4000-8000-00000000000a', 'prospecto',
  '{"titulo": "Prospecto Inventado Uno", "telefono": "600 111 222", "correo": "Uno@Ejemplo.TEST", "importe": 48.40,
    "responsable_id": "c01a0000-0000-4000-8000-0000000000a7", "datos": {"servicio": "alta_autonomo"}}', 'pantalla');
insert into _p select 'f2', public.conta_crm_crear_registro('c01a0000-0000-4000-8000-00000000000a', 'prospecto',
  '{"titulo": "Prospecto Inventado Dos", "correo": "dos@ejemplo.test"}', 'whatsapp');
insert into _p select 'f3', public.conta_crm_crear_registro('c01a0000-0000-4000-8000-00000000000a', 'prospecto',
  '{"titulo": "Prospecto Inventado Tres", "responsable_id": "c01a0000-0000-4000-8000-0000000000a1"}', null);
do $$
declare
  v record;
begin
  select g.telefono, g.correo, g.equipo, s.clave as paso into v
    from public.conta_crm_registro g join public.conta_crm_paso s on s.id = g.paso_id where g.id = (select id from _p where clave = 'f1');
  if v.telefono is distinct from '+34600111222' or v.correo is distinct from 'uno@ejemplo.test' or v.equipo is distinct from 'norte' or v.paso <> 'nuevos' then
    raise exception 'PRUEBA CRM01 · 2: F1 quedó con %, %, equipo % y paso % (se esperaban +34600111222, uno@ejemplo.test, norte y nuevos).',
      v.telefono, v.correo, v.equipo, v.paso;
  end if;
  if (select count(*) from public.conta_crm_registro where account_id = 'c01a0000-0000-4000-8000-00000000000a') <> 3 then
    raise exception 'PRUEBA CRM01 · 2: el administrador no ve las tres fichas.';
  end if;
end $$;

-- 3 · Como a7 (empleado del «norte»): lo suyo y lo sin dueño; no lo de a1.
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a7', 'role', 'authenticated')::text, true);
do $$
declare
  v_ve text;
  v_paso uuid;
begin
  select string_agg(titulo, ', ' order by titulo) into v_ve from public.conta_crm_registro;
  if v_ve is distinct from 'Prospecto Inventado Dos, Prospecto Inventado Uno' then
    raise exception 'PRUEBA CRM01 · 3: el empleado ve «%» (se esperaba Dos y Uno).', v_ve;
  end if;
  select s.id into v_paso from public.conta_crm_paso s join public.conta_crm_embudo e on e.id = s.embudo_id
   where e.account_id = 'c01a0000-0000-4000-8000-00000000000a' and s.clave = 'en_conversacion';
  perform public.conta_crm_mover((select id from _p where clave = 'f1'), v_paso, 'movil');
  begin
    perform public.conta_crm_mover((select id from _p where clave = 'f3'), v_paso, null);
    raise exception 'PRUEBA CRM01 · 3: el empleado ha movido la ficha de otro.';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.conta_crm_registrar_actividad('c01a0000-0000-4000-8000-00000000000a', (select id from _p where clave = 'f3'), 'nota', '{"texto": "x"}', null);
    raise exception 'PRUEBA CRM01 · 3: el empleado ha apuntado en la ficha de otro.';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.conta_crm_crear_registro('c01a0000-0000-4000-8000-00000000000a', 'prospecto',
      '{"titulo": "Para otro", "responsable_id": "c01a0000-0000-4000-8000-0000000000a1"}', null);
    raise exception 'PRUEBA CRM01 · 3: el empleado ha creado una ficha para otro.';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.conta_crm_objeto set nombre = 'Otro' where account_id = 'c01a0000-0000-4000-8000-00000000000a';
    if found then raise exception 'PRUEBA CRM01 · 3: el empleado ha cambiado la configuración.'; end if;
  end;
end $$;

-- Como a6 (encargado del «norte»): su equipo y lo sin dueño.
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a6', 'role', 'authenticated')::text, true);
do $$
declare
  v_ve text;
begin
  select string_agg(titulo, ', ' order by titulo) into v_ve from public.conta_crm_registro;
  if v_ve is distinct from 'Prospecto Inventado Dos, Prospecto Inventado Uno' then
    raise exception 'PRUEBA CRM01 · 3: el encargado ve «%» (se esperaba Dos y Uno, de su equipo y sin dueño).', v_ve;
  end if;
  update public.conta_crm_registro set importe = 60.50 where id = (select id from _p where clave = 'f1');
  if not found then raise exception 'PRUEBA CRM01 · 3: el encargado no puede cambiar una ficha de su equipo.'; end if;
end $$;

-- Como a8 (solo lectura, aunque es admin de la cuenta): ve todo y no cambia nada.
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a8', 'role', 'authenticated')::text, true);
do $$
begin
  if (select count(*) from public.conta_crm_registro) <> 3 then raise exception 'PRUEBA CRM01 · 3: solo lectura no ve las tres.'; end if;
  update public.conta_crm_registro set titulo = 'Cambiado' where account_id = 'c01a0000-0000-4000-8000-00000000000a';
  if found then raise exception 'PRUEBA CRM01 · 3: solo lectura ha cambiado una ficha.'; end if;
  begin
    perform public.conta_crm_registrar_actividad('c01a0000-0000-4000-8000-00000000000a', (select id from _p where clave = 'f2'), 'nota', '{}', null);
    raise exception 'PRUEBA CRM01 · 3: solo lectura ha apuntado una actividad.';
  exception when insufficient_privilege then null;
  end;
end $$;

-- Como b1 (otra cuenta): nada de A.
select set_config('request.jwt.claims', json_build_object('sub', 'c01b0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
do $$
begin
  if exists (select 1 from public.conta_crm_registro) or exists (select 1 from public.conta_crm_objeto) then
    raise exception 'PRUEBA CRM01 · 3: la cuenta B ve el CRM de A.';
  end if;
  begin
    perform public.conta_crm_buscar_registro_por_contacto('c01a0000-0000-4000-8000-00000000000a', '600111222', null);
    raise exception 'PRUEBA CRM01 · 3: la cuenta B busca en A.';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.conta_crm_registrar_actividad('c01a0000-0000-4000-8000-00000000000a', (select id from _p where clave = 'f2'), 'nota', '{}', null);
    raise exception 'PRUEBA CRM01 · 3: la cuenta B apunta en A.';
  exception when insufficient_privilege then null;
  end;
end $$;

-- 4 y 5 · El registro de cambios y el contrato, como a7.
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a7', 'role', 'authenticated')::text, true);
insert into _p select 'act', public.conta_crm_registrar_actividad('c01a0000-0000-4000-8000-00000000000a',
  (select id from _p where clave = 'f1'), 'wa_entrada', '{"texto": "Hola, ¿cuánto cuesta?"}', 'whatsapp');
do $$
declare
  v_f1 uuid := (select id from _p where clave = 'f1');
  v record;
begin
  if public.conta_crm_buscar_registro_por_contacto('c01a0000-0000-4000-8000-00000000000a', '0034 600-111-222', null) is distinct from v_f1
     or public.conta_crm_buscar_registro_por_contacto('c01a0000-0000-4000-8000-00000000000a', '+34600111222', null) is distinct from v_f1
     or public.conta_crm_buscar_registro_por_contacto('c01a0000-0000-4000-8000-00000000000a', '34600111222', null) is distinct from v_f1
     or public.conta_crm_buscar_registro_por_contacto('c01a0000-0000-4000-8000-00000000000a', null, ' UNO@ejemplo.test ') is distinct from v_f1
     or public.conta_crm_buscar_registro_por_contacto('c01a0000-0000-4000-8000-00000000000a', '699999999', 'nadie@ejemplo.test') is not null then
    raise exception 'PRUEBA CRM01 · 5: buscar por contacto no encuentra F1 con el teléfono o el correo escritos de otra forma.';
  end if;
  if public._conta_crm_tel('447700900123') is distinct from '+447700900123' or public._conta_crm_tel('600 11 12 22') is distinct from '+34600111222'
     or public._conta_crm_tel('+34 (600) 111-222') is distinct from '+34600111222' or public._conta_crm_tel('  ') is not null then
    raise exception 'PRUEBA CRM01 · 5: el teléfono no se normaliza a E.164 (con Meta: solo cifras y el país).';
  end if;
  begin
    perform public.conta_crm_registrar_actividad('c01a0000-0000-4000-8000-00000000000a', v_f1, 'fax', '{}', null);
    raise exception 'PRUEBA CRM01 · 5: entró un tipo de actividad desconocido.';
  exception when invalid_parameter_value then null;
  end;
  select a.datos, a.origen, a.autor_id into v from public.conta_crm_actividad a
   where a.registro_id = v_f1 and a.tipo = 'cambio' and a.datos -> 'cambios' ? 'paso_id';
  if v.origen is distinct from 'movil' or v.autor_id is distinct from 'c01a0000-0000-4000-8000-0000000000a7'
     or v.datos #>> '{cambios,paso_id,antes}' is null or v.datos #>> '{cambios,paso_id,despues}' is null then
    raise exception 'PRUEBA CRM01 · 4: el cambio de paso no dejó quién, origen, antes y después: %.', v;
  end if;
  if not exists (select 1 from public.conta_crm_actividad a where a.registro_id = v_f1 and a.tipo = 'cambio'
                  and a.datos #>> '{cambios,importe,antes}' = '48.40' and a.datos #>> '{cambios,importe,despues}' = '60.50'
                  and a.autor_id = 'c01a0000-0000-4000-8000-0000000000a6') then
    raise exception 'PRUEBA CRM01 · 4: el cambio de importe del encargado no está en el historial.';
  end if;
  if not exists (select 1 from public.conta_crm_registro g join public.conta_crm_actividad a on a.id = (select id from _p where clave = 'act')
                  where g.id = v_f1 and g.ultima_actividad_at = a.at) then
    raise exception 'PRUEBA CRM01 · 5: la actividad no movió la última actividad de la ficha.';
  end if;
end $$;

-- Los eventos (la tabla de salida no se lee por la API: como el servidor).
reset role;
select set_config('request.jwt.claims', '', true);
do $$
declare
  v_f1 uuid := (select id from _p where clave = 'f1');
  v_tipos text;
begin
  select string_agg(tipo, ',' order by id) into v_tipos from public.conta_crm_evento where registro_id = v_f1;
  if v_tipos is distinct from 'registro_creado,paso_cambiado,campo_cambiado,actividad' then
    raise exception 'PRUEBA CRM01 · 4: los eventos de F1 son «%» (se esperaba registro_creado, paso_cambiado, campo_cambiado y actividad).', v_tipos;
  end if;
  begin
    update public.conta_crm_actividad set datos = '{}' where registro_id = v_f1;
    raise exception 'PRUEBA CRM01 · 4: el historial se ha podido cambiar.';
  exception when insufficient_privilege then null;
  end;
  begin
    delete from public.conta_crm_actividad where registro_id = v_f1;
    raise exception 'PRUEBA CRM01 · 4: el historial se ha podido borrar.';
  exception when insufficient_privilege then null;
  end;
end $$;

-- 6 · Borrar = archivar. a7 archiva y recupera F2 (sin dueño); no puede borrar del todo; a1 sí, con constancia.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a7', 'role', 'authenticated')::text, true);
do $$
declare
  v_f2 uuid := (select id from _p where clave = 'f2');
begin
  perform public.conta_crm_archivar(v_f2, null);
  if public.conta_crm_buscar_registro_por_contacto('c01a0000-0000-4000-8000-00000000000a', null, 'dos@ejemplo.test') is not null then
    raise exception 'PRUEBA CRM01 · 6: una ficha archivada sigue saliendo al buscar.';
  end if;
  perform public.conta_crm_recuperar(v_f2, null);
  perform public.conta_crm_archivar(v_f2, null);
  begin
    perform public.conta_crm_purgar('c01a0000-0000-4000-8000-00000000000a', v_f2);
    raise exception 'PRUEBA CRM01 · 6: un empleado ha borrado del todo.';
  exception when insufficient_privilege then null;
  end;
  begin
    delete from public.conta_crm_registro where id = v_f2;
    raise exception 'PRUEBA CRM01 · 6: se ha podido borrar una ficha por la API.';
  exception when insufficient_privilege then null;
  end;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$
declare
  v_f2 uuid := (select id from _p where clave = 'f2');
begin
  if public.conta_crm_purgar('c01a0000-0000-4000-8000-00000000000a', v_f2) <> 1 then
    raise exception 'PRUEBA CRM01 · 6: el administrador no ha borrado la ficha archivada.';
  end if;
  if exists (select 1 from public.conta_crm_registro where id = v_f2)
     or not exists (select 1 from public.conta_crm_borrado where registro_id = v_f2 and motivo = 'administrador'
                     and por = 'c01a0000-0000-4000-8000-0000000000a1') then
    raise exception 'PRUEBA CRM01 · 6: borrar del todo no dejó constancia (o no borró).';
  end if;
end $$;

-- 7 · La vuelta atrás, con datos dentro (como el servidor).
reset role;
select set_config('request.jwt.claims', '', true);
create temp table _bitrix_antes on commit drop as select count(*) n from public.conta_crm;
\i supabase/vuelta-atras/20261210T1832_crm02_plantillas.down.sql
\i supabase/vuelta-atras/20261210T1830_crm01_nucleo.down.sql
do $$ begin
  if to_regclass('public.conta_crm_registro') is not null or to_regclass('public.conta_crm_plantilla') is not null
     or to_regprocedure('public.conta_crm_registrar_actividad(uuid,uuid,text,jsonb,text)') is not null
     or to_regprocedure('public._conta_crm_tel(text)') is not null then
    raise exception 'PRUEBA CRM01 · 7: la vuelta atrás no quita lo nuevo.';
  end if;
  if (select count(*) from public.conta_crm) <> (select n from _bitrix_antes) or to_regprocedure('public._conta_crm_nombre(text)') is null then
    raise exception 'PRUEBA CRM01 · 7: la vuelta atrás ha tocado la conexión con un CRM externo.';
  end if;
end $$;

select 'PRUEBA CRM01: todo en verde' as resultado;
rollback;
