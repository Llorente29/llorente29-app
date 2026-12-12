-- supabase/staging/sql/20261211_crm05_tareas_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba del CRM05 (20261211T2010_crm05_tareas), que el ensayo pone delante
-- en la misma sesión. Todo en una transacción con ROLLBACK. Nombra lo que cambia y lo nuevo: public.conta_crm_tarea
-- (sus dos políticas y sus disparadores conta_crm_tarea_b_estado y conta_crm_tarea_c_despues),
-- public.conta_crm_tarea_persona, public.conta_crm_tarea_punto, public.conta_crm_tarea_dependencia,
-- public.conta_crm_tarea_tiempo, public.conta_crm_tarea_recordatorio, public.conta_crm_tarea_plantilla,
-- public.conta_crm_comentario, public.conta_crm_lectura, public.conta_crm_archivo, public.conta_crm_aviso,
-- public.conta_crm_tarea_crear(uuid,jsonb), public.conta_crm_tareas(uuid,text,jsonb,integer),
-- public.conta_crm_tareas_repasar(integer) y las demás conta_crm_tarea_* / conta_crm_comentarios / conta_crm_sin_leer.
--
-- En la cuenta A de la semilla C01: a1 administrador; a7 (norte), a6 (sur) y x6 (sur) empleados. Por sus CAMINOS:
--   1. a1 encarga a a7 una tarea con lista (un punto para a6), aprobación y repetir; a6 entra como colaborador.
--   2. Lo de siempre sigue: el servidor cierra con hecha_at (como CW2/CW5) y el estado cuadra; reabrir, cancelar.
--   3. Quién ve qué: x6 no la ve ni la comenta; a7 la comenta y menciona a x6, que pasa a observador y la ve, pero
--      no la cambia ni edita lo ajeno (sí reacciona); a6 (colaborador) marca su punto y cambia la prioridad.
--   4. a7 la da por hecha → en revisión (aviso a a1); a1 la devuelve, a7 otra vez, a1 la acepta → hecha, nace la
--      siguiente de la serie con la lista sin marcar, y la que dependía de ella avisa «ya puedes empezar».
--   5. Dependencias sin círculos; un empleado encarga a otro (y la ve en «Encargué»).
--   6. Notas de una conversación de la bandeja: sin leer, leído, y en la ficha.
--   7. El repaso: recordatorio, vencida (una vez) y espera que acaba. Cronómetro. Plantillas de serie.
--   8. Archivos: la fila la ve quien ve la tarea.
--   9. La vuelta atrás, con datos dentro.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CRM05: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_tarea_crear(uuid,jsonb)') is null then raise exception 'PRUEBA CRM05 · 0: falta la 2010 delante.'; end if;
end $$;

create temp table _p (clave text primary key, id uuid) on commit drop;
grant all on _p to authenticated;

-- 0 · La preparación, como el servidor.
insert into public.conta_crm_rol (account_id, user_id, rol, equipo) values
  ('c01a0000-0000-4000-8000-00000000000a', 'c01a0000-0000-4000-8000-0000000000a1', 'administrador', null),
  ('c01a0000-0000-4000-8000-00000000000a', 'c01a0000-0000-4000-8000-0000000000a7', 'empleado', 'norte'),
  ('c01a0000-0000-4000-8000-00000000000a', 'c01a0000-0000-4000-8000-0000000000a6', 'empleado', 'sur'),
  ('c01a0000-0000-4000-8000-00000000000a', 'e2e0000a-0000-4000-8000-0000000000a6', 'empleado', 'sur')
on conflict (account_id, user_id) do update set rol = excluded.rol, equipo = excluded.equipo;
insert into _p values ('ficha', gen_random_uuid()), ('conv', gen_random_uuid());
select public.conta_crm_aplicar_plantilla('c01a0000-0000-4000-8000-00000000000a', 'asesoria');
insert into public.conta_crm_registro (id, account_id, objeto_id, titulo, responsable_id, origen)
select (select id from _p where clave = 'ficha'), 'c01a0000-0000-4000-8000-00000000000a', o.id, 'Prueba CRM05 · Sociedad Inventada SL', null, 'pantalla'
  from public.conta_crm_objeto o where o.account_id = 'c01a0000-0000-4000-8000-00000000000a' order by o.creado_at limit 1;
insert into public.conta_crm_canal_conversacion (id, account_id, canal, contacto, nombre, registro_id, responsable, estado)
values ((select id from _p where clave = 'conv'), 'c01a0000-0000-4000-8000-00000000000a', 'correo', 'prueba-crm05@example.com', 'Cliente Inventado',
        (select id from _p where clave = 'ficha'), 'c01a0000-0000-4000-8000-0000000000a7', 'sin_contestar');
-- Una tarea «de antes» (sin estado), como las escribe CW2.
insert into _p values ('vieja', gen_random_uuid());
insert into public.conta_crm_tarea (id, account_id, registro_id, titulo, responsable_id)
values ((select id from _p where clave = 'vieja'), 'c01a0000-0000-4000-8000-00000000000a', (select id from _p where clave = 'ficha'),
        'Contestar a Cliente Inventado (correo)', 'c01a0000-0000-4000-8000-0000000000a7');

-- 2 · Lo de siempre sigue: el servidor solo escribe hecha_at / archivado_at.
update public.conta_crm_tarea set hecha_at = now() where id = (select id from _p where clave = 'vieja');
do $$ begin
  if (select estado from public.conta_crm_tarea where id = (select id from _p where clave = 'vieja')) <> 'hecha' then
    raise exception 'PRUEBA CRM05 · 2: cerrar con hecha_at no deja la tarea en «hecha».';
  end if;
  if not exists (select 1 from public.conta_crm_actividad where registro_id = (select id from _p where clave = 'ficha') and tipo = 'tarea' and datos ->> 'accion' = 'hecha') then
    raise exception 'PRUEBA CRM05 · 2: la ficha ya no recibe «tarea hecha» (1830).';
  end if;
end $$;
update public.conta_crm_tarea set hecha_at = null where id = (select id from _p where clave = 'vieja');
update public.conta_crm_tarea set archivado_at = now() where id = (select id from _p where clave = 'vieja');
do $$ begin
  if (select estado || '/' || (hecha_at is null)::text from public.conta_crm_tarea where id = (select id from _p where clave = 'vieja')) <> 'cancelada/true' then
    raise exception 'PRUEBA CRM05 · 2: reabrir y archivar no da «cancelada».';
  end if;
end $$;
update public.conta_crm_tarea set estado = 'pendiente' where id = (select id from _p where clave = 'vieja');
do $$ begin
  if (select archivado_at from public.conta_crm_tarea where id = (select id from _p where clave = 'vieja')) is not null then
    raise exception 'PRUEBA CRM05 · 2: sacar de «cancelada» no la desarchiva.';
  end if;
end $$;

-- 1 · a1 encarga a a7.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
insert into _p select 't1', public.conta_crm_tarea_crear('c01a0000-0000-4000-8000-00000000000a', jsonb_build_object(
  'titulo', 'Cambio de asesoría · Sociedad Inventada', 'registro_id', (select id from _p where clave = 'ficha'),
  'responsable_id', 'c01a0000-0000-4000-8000-0000000000a7', 'vence_at', now() - interval '1 hour', 'prioridad', 3,
  'pide_aprobacion', true, 'repetir', jsonb_build_object('cada', 'semana'),
  'puntos', jsonb_build_array('Revisar escritura', jsonb_build_object('texto', 'Pedir los mayores', 'responsable_id', 'c01a0000-0000-4000-8000-0000000000a6')),
  'recordatorio_at', now() - interval '1 minute'));
insert into _p select 't2', public.conta_crm_tarea_crear('c01a0000-0000-4000-8000-00000000000a', jsonb_build_object(
  'titulo', 'Presentar el primer trimestre', 'responsable_id', 'c01a0000-0000-4000-8000-0000000000a7',
  'depende_de', jsonb_build_array((select id from _p where clave = 't1'))));
do $$ begin
  if (select estado from public.conta_crm_tarea where id = (select id from _p where clave = 't1')) <> 'pendiente' then
    raise exception 'PRUEBA CRM05 · 1: una tarea nueva no nace «pendiente».';
  end if;
  if not exists (select 1 from public.conta_crm_tarea_persona where tarea_id = (select id from _p where clave = 't1')
                    and user_id = 'c01a0000-0000-4000-8000-0000000000a6' and papel = 'colaborador') then
    raise exception 'PRUEBA CRM05 · 1: el responsable de un punto no entra como colaborador.';
  end if;
  if (select count(*) from public.conta_crm_comentario where objeto = 'tarea' and objeto_id = (select id from _p where clave = 't1') and tipo = 'sistema') <> 1 then
    raise exception 'PRUEBA CRM05 · 1: falta la línea «creó la tarea».';
  end if;
  -- Un círculo de dependencias no entra.
  begin
    insert into public.conta_crm_tarea_dependencia (tarea_id, depende_de, account_id)
    values ((select id from _p where clave = 't1'), (select id from _p where clave = 't2'), 'c01a0000-0000-4000-8000-00000000000a');
    raise exception 'PRUEBA CRM05 · 5: entró un círculo de dependencias.';
  exception when check_violation then null;
  end;
end $$;

-- 3 · x6 no la ve ni la comenta.
select set_config('request.jwt.claims', json_build_object('sub', 'e2e0000a-0000-4000-8000-0000000000a6', 'role', 'authenticated')::text, true);
do $$ begin
  if exists (select 1 from public.conta_crm_tarea where id = (select id from _p where clave = 't1')) then
    raise exception 'PRUEBA CRM05 · 3: x6 ve una tarea que no es suya.';
  end if;
  begin
    insert into public.conta_crm_comentario (account_id, objeto, objeto_id, texto)
    values ('c01a0000-0000-4000-8000-00000000000a', 'tarea', (select id from _p where clave = 't1'), 'hola');
    raise exception 'PRUEBA CRM05 · 3: x6 comenta una tarea que no ve.';
  exception when insufficient_privilege then null;
  end;
end $$;

-- a7 (responsable) la ve, comenta y menciona a x6.
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a7', 'role', 'authenticated')::text, true);
with x as (
  insert into public.conta_crm_comentario (account_id, objeto, objeto_id, texto, menciones)
  values ('c01a0000-0000-4000-8000-00000000000a', 'tarea', (select id from _p where clave = 't1'), 'Mira el banco doble, @x6',
          array['e2e0000a-0000-4000-8000-0000000000a6'::uuid]) returning id)
insert into _p select 'c1', id from x;
-- Un empleado encarga a otro: la ve en «Encargué».
insert into _p select 't3', public.conta_crm_tarea_crear('c01a0000-0000-4000-8000-00000000000a', jsonb_build_object(
  'titulo', 'Revisar el modelo 303', 'responsable_id', 'c01a0000-0000-4000-8000-0000000000a6'));
do $$ begin
  if not exists (select 1 from public.conta_crm_tareas('c01a0000-0000-4000-8000-00000000000a', 'encargue', '{"texto": "Revisar el modelo 303"}') where id = (select id from _p where clave = 't3')) then
    raise exception 'PRUEBA CRM05 · 5: a7 no ve en «Encargué» la que encargó a a6.';
  end if;
  if not exists (select 1 from public.conta_crm_tareas('c01a0000-0000-4000-8000-00000000000a', 'hago', '{"texto": "Presentar el primer trimestre"}') x
                  where x.id = (select id from _p where clave = 't2') and x.bloqueada) then
    raise exception 'PRUEBA CRM05 · 5: la que depende de otra abierta no sale bloqueada.';
  end if;
end $$;

-- x6, ya observador: la ve, no la cambia, comenta, reacciona y no edita lo ajeno.
select set_config('request.jwt.claims', json_build_object('sub', 'e2e0000a-0000-4000-8000-0000000000a6', 'role', 'authenticated')::text, true);
do $$
declare n int;
begin
  if not exists (select 1 from public.conta_crm_tareas('c01a0000-0000-4000-8000-00000000000a', 'observo', '{"texto": "Sociedad Inventada"}') where id = (select id from _p where clave = 't1')) then
    raise exception 'PRUEBA CRM05 · 3: mencionado, x6 no la ve en «Observo».';
  end if;
  if not exists (select 1 from public.conta_crm_aviso where user_id = 'e2e0000a-0000-4000-8000-0000000000a6' and objeto_id = (select id from _p where clave = 't1')) then
    raise exception 'PRUEBA CRM05 · 3: la mención no avisa.';
  end if;
  update public.conta_crm_tarea set prioridad = 0 where id = (select id from _p where clave = 't1');
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'PRUEBA CRM05 · 3: un observador cambia la tarea.'; end if;
  perform public.conta_crm_reaccionar((select id from _p where clave = 'c1'), '👍');
  begin
    update public.conta_crm_comentario set texto = 'otra cosa' where id = (select id from _p where clave = 'c1');
    raise exception 'PRUEBA CRM05 · 3: x6 edita el comentario de a7.';
  exception when insufficient_privilege then null;
  end;
  insert into public.conta_crm_comentario (account_id, objeto, objeto_id, texto, respuesta_a)
  values ('c01a0000-0000-4000-8000-00000000000a', 'tarea', (select id from _p where clave = 't1'), 'Visto', (select id from _p where clave = 'c1'));
end $$;

-- a6 (colaborador): marca su punto y cambia la prioridad (línea de sistema).
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a6', 'role', 'authenticated')::text, true);
do $$
declare n int;
begin
  update public.conta_crm_tarea_punto set hecho_at = now() where tarea_id = (select id from _p where clave = 't1') and texto = 'Pedir los mayores';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'PRUEBA CRM05 · 3: el colaborador no marca su punto.'; end if;
  update public.conta_crm_tarea set prioridad = 4 where id = (select id from _p where clave = 't1');
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'PRUEBA CRM05 · 3: el colaborador no cambia la tarea.'; end if;
  if not exists (select 1 from public.conta_crm_comentario where objeto_id = (select id from _p where clave = 't1') and tipo = 'sistema' and texto like '%prioridad a urgente') then
    raise exception 'PRUEBA CRM05 · 3: falta la línea de sistema del cambio de prioridad.';
  end if;
  if (select puntos_hechos || '/' || puntos_total from public.conta_crm_tareas('c01a0000-0000-4000-8000-00000000000a', 'ayudo', '{"texto": "Sociedad Inventada"}') where id = (select id from _p where clave = 't1')) <> '1/2' then
    raise exception 'PRUEBA CRM05 · 3: el progreso de la lista no cuadra.';
  end if;
end $$;

-- 4 · a7 la da por hecha → en revisión; a1 la devuelve; a7 otra vez; a1 la acepta.
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a7', 'role', 'authenticated')::text, true);
update public.conta_crm_tarea set estado = 'hecha' where id = (select id from _p where clave = 't1');
do $$ begin
  if (select estado || '/' || (hecha_at is null)::text from public.conta_crm_tarea where id = (select id from _p where clave = 't1')) <> 'revision/true' then
    raise exception 'PRUEBA CRM05 · 4: «hecha» de quien no la encargó no pasa a revisión.';
  end if;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$ begin
  if not exists (select 1 from public.conta_crm_aviso where user_id = 'c01a0000-0000-4000-8000-0000000000a1' and objeto_id = (select id from _p where clave = 't1') and texto like '%pide que revises%') then
    raise exception 'PRUEBA CRM05 · 4: quien la encargó no recibe «pide que revises».';
  end if;
  if public.conta_crm_tarea_revisar((select id from _p where clave = 't1'), false, 'Falta el banco doble') <> 'en_curso' then
    raise exception 'PRUEBA CRM05 · 4: devolver no la deja en curso.';
  end if;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a7', 'role', 'authenticated')::text, true);
update public.conta_crm_tarea set estado = 'hecha' where id = (select id from _p where clave = 't1');
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
select public.conta_crm_tarea_revisar((select id from _p where clave = 't1'), true);
do $$
declare s record;
begin
  if (select estado || '/' || (aprobada_por = 'c01a0000-0000-4000-8000-0000000000a1')::text || '/' || (hecha_at is not null)::text
        from public.conta_crm_tarea where id = (select id from _p where clave = 't1')) <> 'hecha/true/true' then
    raise exception 'PRUEBA CRM05 · 4: aceptar no la deja hecha y aprobada.';
  end if;
  select * into s from public.conta_crm_tarea where serie_id = (select id from _p where clave = 't1') and hecha_at is null;
  if s.id is null or s.vence_at <= now() or s.responsable_id <> 'c01a0000-0000-4000-8000-0000000000a7' then
    raise exception 'PRUEBA CRM05 · 4: no nace la siguiente de la serie con su fecha futura.';
  end if;
  if (select count(*) || '/' || count(hecho_at) from public.conta_crm_tarea_punto where tarea_id = s.id) <> '2/0' then
    raise exception 'PRUEBA CRM05 · 4: la siguiente no lleva la lista sin marcar.';
  end if;
  if not exists (select 1 from public.conta_crm_tarea_persona where tarea_id = s.id and user_id = 'c01a0000-0000-4000-8000-0000000000a6') then
    raise exception 'PRUEBA CRM05 · 4: la siguiente no lleva a sus personas.';
  end if;
  insert into _p values ('t1b', s.id);
end $$;

-- 6 · Notas de una conversación: a1 escribe; a7 (responsable de la conversación) tiene 1 sin leer y la ve en la ficha.
insert into public.conta_crm_comentario (account_id, objeto, objeto_id, texto)
values ('c01a0000-0000-4000-8000-00000000000a', 'conversacion', (select id from _p where clave = 'conv'), 'Ojo: este cliente ya pagó por transferencia');
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a7', 'role', 'authenticated')::text, true);
do $$ begin
  if coalesce((select sin_leer from public.conta_crm_sin_leer('conversacion', array[(select id from _p where clave = 'conv')])), 0) <> 1 then
    raise exception 'PRUEBA CRM05 · 6: la nota no sale sin leer.';
  end if;
  perform public.conta_crm_marcar_leido('conversacion', (select id from _p where clave = 'conv'));
  if exists (select 1 from public.conta_crm_sin_leer('conversacion', array[(select id from _p where clave = 'conv')])) then
    raise exception 'PRUEBA CRM05 · 6: marcar leído no la quita.';
  end if;
  if not exists (select 1 from public.conta_crm_notas_de_ficha((select id from _p where clave = 'ficha')) where objeto = 'conversacion') then
    raise exception 'PRUEBA CRM05 · 6: la nota de la conversación no sale en la ficha.';
  end if;
  if not exists (select 1 from public.conta_crm_aviso where user_id = 'c01a0000-0000-4000-8000-0000000000a7' and objeto_id = (select id from _p where clave = 't2') and texto like 'Ya puedes empezar%') then
    raise exception 'PRUEBA CRM05 · 4: la que dependía no avisa «ya puedes empezar».';
  end if;
  if not exists (select 1 from public.conta_crm_aviso where user_id = 'c01a0000-0000-4000-8000-0000000000a7' and objeto_id = (select id from _p where clave = 't1') and texto like '%te ha devuelto%') then
    raise exception 'PRUEBA CRM05 · 4: devolver no avisa al responsable.';
  end if;
  if not exists (select 1 from public.conta_crm_aviso where user_id = 'c01a0000-0000-4000-8000-0000000000a7' and objeto = 'conversacion') then
    raise exception 'PRUEBA CRM05 · 6: el responsable de la conversación no recibe aviso de la nota.';
  end if;
end $$;

-- 7 · Cronómetro: empezar en dos (la primera se para sola) y parar.
do $$ begin
  perform public.conta_crm_tarea_cronometro((select id from _p where clave = 't1b'), 'empezar');
  perform public.conta_crm_tarea_cronometro((select id from _p where clave = 't2'), 'empezar');
  if (select count(*) from public.conta_crm_tarea_tiempo where user_id = 'c01a0000-0000-4000-8000-0000000000a7' and fin_at is null) <> 1 then
    raise exception 'PRUEBA CRM05 · 7: hay dos cronómetros en marcha.';
  end if;
  if public.conta_crm_tarea_cronometro(null, 'parar') is null then raise exception 'PRUEBA CRM05 · 7: parar no apunta minutos.'; end if;
end $$;

-- 8 · Archivos: a7 sube uno a t2; x6 (que no está en t2) no lo ve.
insert into public.conta_crm_archivo (account_id, objeto, objeto_id, ruta, nombre, tipo_mime, bytes)
values ('c01a0000-0000-4000-8000-00000000000a', 'tarea', (select id from _p where clave = 't2'),
        'c01a0000-0000-4000-8000-00000000000a/tarea/' || (select id from _p where clave = 't2') || '/x-prueba.pdf', 'prueba.pdf', 'application/pdf', 36000);
select set_config('request.jwt.claims', json_build_object('sub', 'e2e0000a-0000-4000-8000-0000000000a6', 'role', 'authenticated')::text, true);
do $$ begin
  if exists (select 1 from public.conta_crm_archivo where objeto_id = (select id from _p where clave = 't2')) then
    raise exception 'PRUEBA CRM05 · 8: x6 ve un archivo de una tarea que no ve.';
  end if;
end $$;

-- 7 · Plantillas de serie (a1) y una tarea desde «Cambio de asesoría».
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$
declare v uuid;
begin
  perform public.conta_crm_tarea_plantillas_de_serie('c01a0000-0000-4000-8000-00000000000a', 'asesoria');
  v := public.conta_crm_tarea_desde_plantilla((select id from public.conta_crm_tarea_plantilla
                                                  where account_id = 'c01a0000-0000-4000-8000-00000000000a' and nombre = 'Cambio de asesoría'),
                                               jsonb_build_object('responsable_id', 'c01a0000-0000-4000-8000-0000000000a7'));
  if (select count(*) from public.conta_crm_tarea_punto where tarea_id = v) <> 14 or (select vence_at from public.conta_crm_tarea where id = v) is null then
    raise exception 'PRUEBA CRM05 · 7: la tarea de la plantilla no trae sus 14 puntos y su plazo.';
  end if;
end $$;

-- 7 · El repaso, como el servidor: recordatorio (de a1, en t1), vencida (t2, una sola vez) y una espera que acaba.
reset role;
select set_config('request.jwt.claims', '{}', true);
update public.conta_crm_tarea set vence_at = now() - interval '1 minute' where id = (select id from _p where clave = 't2');
update public.conta_crm_tarea set estado = 'esperando', esperando_motivo = 'Que conteste la otra gestoría', esperando_hasta = now() - interval '1 minute'
 where id = (select id from _p where clave = 't3');
do $$
declare r jsonb; r2 jsonb;
begin
  r := public.conta_crm_tareas_repasar();
  r2 := public.conta_crm_tareas_repasar();
  if (r ->> 'recordatorios')::int < 1 or (r ->> 'vencidas')::int < 1 or (r ->> 'esperas')::int < 1 then
    raise exception 'PRUEBA CRM05 · 7: el repaso no avisa: %', r;
  end if;
  if exists (select 1 from public.conta_crm_tarea where id in (select id from _p where clave in ('t2', 't1b')) and vencida_avisada_at is not null)
     and (r2 ->> 'vencidas')::int > 0 and exists (select 1 from public.conta_crm_aviso where objeto_id = (select id from _p where clave = 't2') and texto like 'Vencida%' group by objeto_id having count(*) > 1) then
    raise exception 'PRUEBA CRM05 · 7: una vencida avisa dos veces.';
  end if;
  if (select estado from public.conta_crm_tarea where id = (select id from _p where clave = 't3')) <> 'pendiente' then
    raise exception 'PRUEBA CRM05 · 7: la espera que acaba no vuelve a pendiente.';
  end if;
end $$;

-- 9 · La vuelta atrás, con datos dentro (como el servidor).
\i supabase/vuelta-atras/20261211T2010_crm05_tareas.down.sql
do $$ begin
  if to_regclass('public.conta_crm_comentario') is not null or to_regprocedure('public.conta_crm_tarea_crear(uuid,jsonb)') is not null
     or exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_crm_tarea' and column_name = 'estado') then
    raise exception 'PRUEBA CRM05 · 9: la vuelta atrás no quita lo nuevo.';
  end if;
  if not exists (select 1 from public.conta_crm_tarea where id = (select id from _p where clave = 't1')) then
    raise exception 'PRUEBA CRM05 · 9: la vuelta atrás se ha llevado las tareas.';
  end if;
  if (select qual from pg_policies where tablename = 'conta_crm_tarea' and policyname = 'conta_crm_tarea_ver') like '%creada_por%' then
    raise exception 'PRUEBA CRM05 · 9: la política de la tarea no vuelve a la de la 1830.';
  end if;
end $$;

select 'PRUEBA CRM05: todo en verde' as resultado;
rollback;
