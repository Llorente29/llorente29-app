-- supabase/staging/sql/20261214_crm21_chat2_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba del CRM21 (20261214T1605_crm21_chat2 y 20261214T1606_crm21_chat2_comun),
-- que el ensayo pone delante en la misma sesión. Todo en una transacción con ROLLBACK. Nombra lo que cambia o añade:
-- public._conta_crm_comentario_despues (las respuestas en hilo avisan) y lo nuevo: public.conta_crm_chat_guardado,
-- public.conta_crm_chat_programado, public.conta_crm_chat_voto, public._conta_crm_chat_mensaje_mio(uuid),
-- public._conta_crm_chat_cuando(timestamptz), public.conta_crm_chat_guardar(uuid,timestamptz,text),
-- public.conta_crm_chat_guardado_quitar(uuid), public.conta_crm_chat_guardado_hecho(uuid,boolean),
-- public.conta_crm_chat_guardados(uuid), public.conta_crm_chat_programar(uuid,text,timestamptz,jsonb),
-- public.conta_crm_chat_programado_cambiar(uuid,text,timestamptz), public.conta_crm_chat_programado_cancelar(uuid,boolean),
-- public._conta_crm_chat_programado_salir(uuid), public.conta_crm_chat_programado_enviar_ya(uuid),
-- public.conta_crm_chat_programados(uuid,uuid), public.conta_crm_chat_minuto(integer), public.conta_crm_chat_hilos(uuid),
-- public.conta_crm_chat_hilo(uuid), public._conta_crm_chat_encuesta(jsonb), public.conta_crm_chat_votar(uuid,integer[]),
-- public.conta_crm_chat_encuesta_cerrar(uuid,boolean) y public.conta_crm_chat_encuestas(uuid).
--
-- Cuenta A de la semilla C01 (a1 administrador, a6, a7 y a8 sin más) y la B (b1). a1 crea un grupo con a6 y a7.
--   1 · Hilos: las respuestas en hilo avisan a quien escribió y a quien ya respondió; se cuentan y se leen; a8 no.
--   2 · Guardados: cada uno los suyos; el recordatorio llega UNA vez a su hora; hecho y quitar; hora pasada, no.
--   3 · Programados: solo los ve su autor; cambiar, cancelar y volver; salen a su hora como mensaje suyo, con sus
--       avisos; si ya no está en el grupo, no salen y se le avisa; «enviar ya».
--   4 · Encuestas: votar, cambiar, una sola opción, quién falta; la cierra solo quien la creó; cerrada no se vota.
--   5 · Nadie escribe a mano en las tablas; la otra cuenta no ve nada; el reloj no lo llama cualquiera.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CRM21: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_chat_votar(uuid,integer[])') is null then raise exception 'PRUEBA CRM21 · 0: falta la 1605 delante.'; end if;
end $$;

create temporary table crm21 (k text primary key, ref uuid) on commit drop;
grant all on crm21 to authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
begin
  update public.user_profiles set active = true where account_id = a
     and user_id in ('c01a0000-0000-4000-8000-0000000000a1', 'c01a0000-0000-4000-8000-0000000000a6',
                     'c01a0000-0000-4000-8000-0000000000a7', 'c01a0000-0000-4000-8000-0000000000a8');
end $$;

create or replace function pg_temp.como(p_user text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000' || p_user, 'role', 'authenticated')::text, true)
$$;
grant execute on function pg_temp.como(text) to authenticated;
create or replace function pg_temp.avisos(p_user text, p_chat uuid, p_como text default '%') returns int language sql security definer as $$
  select count(*)::int from public.conta_crm_aviso
   where user_id = ('c01a0000-0000-4000-8000-0000000000' || p_user)::uuid and objeto_id = p_chat and texto like p_como
$$;
grant execute on function pg_temp.avisos(text, uuid, text) to authenticated;
create or replace function pg_temp.ref(p_k text) returns uuid language sql as $$ select ref from crm21 where k = p_k $$;
grant execute on function pg_temp.ref(text) to authenticated;
-- «Pasa el tiempo»: lo programado y lo guardado vencen ya (solo la prueba, como dueña de las tablas).
create or replace function pg_temp.pasa_el_tiempo() returns void language sql security definer as $$
  update public.conta_crm_chat_programado set enviar_at = now() - interval '1 second' where enviado_at is null and chat_id = (select ref from crm21 where k = 'grupo');
  update public.conta_crm_chat_guardado set recordar_at = now() - interval '1 second' where recordar_at is not null and chat_id = (select ref from crm21 where k = 'grupo');
$$;
grant execute on function pg_temp.pasa_el_tiempo() to authenticated;
create or replace function pg_temp.reloj() returns jsonb language sql security definer as $$ select public.conta_crm_chat_minuto() $$;
grant execute on function pg_temp.reloj() to authenticated;

set local role authenticated;

-- 1 · Hilos.
select pg_temp.como('a1');
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v uuid; r uuid;
begin
  v := public.conta_crm_chat_crear(a, jsonb_build_object('nombre', 'Cierre CRM21',
         'gente', jsonb_build_array('c01a0000-0000-4000-8000-0000000000a6', 'c01a0000-0000-4000-8000-0000000000a7')));
  insert into crm21 values ('grupo', v);
  insert into public.conta_crm_comentario (account_id, objeto, objeto_id, texto) values (a, 'chat', v, '¿Quién cierra el IVA de diciembre?') returning id into r;
  insert into crm21 values ('raiz', r);
end $$;
select pg_temp.como('a7');
do $$ begin
  insert into public.conta_crm_comentario (account_id, objeto, objeto_id, texto, respuesta_a, datos)
  values ('c01a0000-0000-4000-8000-00000000000a', 'chat', pg_temp.ref('grupo'), 'Yo me encargo', pg_temp.ref('raiz'), '{"en_hilo": true}');
  if pg_temp.avisos('a1', pg_temp.ref('grupo'), '%respondió en un hilo%') <> 1 then
    raise exception 'PRUEBA CRM21 · 1a: quien escribió el mensaje no recibe aviso de la respuesta en hilo (%).', pg_temp.avisos('a1', pg_temp.ref('grupo'), '%respondió en un hilo%');
  end if;
end $$;
select pg_temp.como('a6');
do $$
declare h record; n int;
begin
  insert into public.conta_crm_comentario (account_id, objeto, objeto_id, texto, respuesta_a, datos)
  values ('c01a0000-0000-4000-8000-00000000000a', 'chat', pg_temp.ref('grupo'), 'Te ayudo con los modelos', pg_temp.ref('raiz'), '{"en_hilo": true}');
  if pg_temp.avisos('a1', pg_temp.ref('grupo'), '%respondió en un hilo%') <> 2 or pg_temp.avisos('a7', pg_temp.ref('grupo'), '%respondió en un hilo%') <> 1 then
    raise exception 'PRUEBA CRM21 · 1b: la segunda respuesta no avisa a quien escribió y a quien ya respondió.';
  end if;
  if pg_temp.avisos('a6', pg_temp.ref('grupo'), '%respondió en un hilo%') <> 0 then raise exception 'PRUEBA CRM21 · 1c: se avisa a sí mismo.'; end if;
  -- Una respuesta normal (cita) no es de hilo: no avisa como hilo.
  insert into public.conta_crm_comentario (account_id, objeto, objeto_id, texto, respuesta_a)
  values ('c01a0000-0000-4000-8000-00000000000a', 'chat', pg_temp.ref('grupo'), 'Cito esto', pg_temp.ref('raiz'));
  if pg_temp.avisos('a1', pg_temp.ref('grupo'), '%respondió en un hilo%') <> 2 then raise exception 'PRUEBA CRM21 · 1d: una cita avisa como hilo.'; end if;
  select * into h from public.conta_crm_chat_hilos(pg_temp.ref('grupo')) x where x.raiz_id = pg_temp.ref('raiz');
  if h.respuestas <> 2 or cardinality(h.gente) <> 2 then raise exception 'PRUEBA CRM21 · 1e: el hilo cuenta % respuestas de % personas.', h.respuestas, cardinality(h.gente); end if;
  select count(*) into n from public.conta_crm_chat_hilo(pg_temp.ref('raiz'));
  if n <> 3 then raise exception 'PRUEBA CRM21 · 1f: el hilo entero trae % mensajes (esperaba 3).', n; end if;
end $$;
select pg_temp.como('a8');
do $$ begin
  if exists (select 1 from public.conta_crm_chat_hilo(pg_temp.ref('raiz'))) or exists (select 1 from public.conta_crm_chat_hilos(pg_temp.ref('grupo'))) then
    raise exception 'PRUEBA CRM21 · 1g: a8 (fuera del grupo) lee el hilo.';
  end if;
end $$;

-- 2 · Guardados con recordatorio.
select pg_temp.como('a7');
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; t text; g record;
begin
  t := public.conta_crm_chat_guardar(pg_temp.ref('raiz'), now() + interval '2 hours', 'Mirar antes del cierre');
  if t not like 'Guardado. Te lo recuerdo%' then raise exception 'PRUEBA CRM21 · 2a: guardar dice «%».', t; end if;
  select * into g from public.conta_crm_chat_guardados(a) x where x.comentario_id = pg_temp.ref('raiz');
  if g.nota <> 'Mirar antes del cierre' or g.texto is null or g.chat <> 'Cierre CRM21' then raise exception 'PRUEBA CRM21 · 2b: la lista de guardados: %.', row_to_json(g); end if;
  begin
    perform public.conta_crm_chat_guardar(pg_temp.ref('raiz'), now() - interval '1 hour');
    raise exception 'PRUEBA CRM21 · 2c: se guarda con un recordatorio ya pasado.';
  exception when invalid_parameter_value then null;
  end;
end $$;
select pg_temp.como('a1');
do $$ begin
  if exists (select 1 from public.conta_crm_chat_guardado) or exists (select 1 from public.conta_crm_chat_guardados('c01a0000-0000-4000-8000-00000000000a')) then
    raise exception 'PRUEBA CRM21 · 2d: a1 ve lo que guarda a7.';
  end if;
end $$;
select pg_temp.como('a8');
do $$ begin
  perform public.conta_crm_chat_guardar(pg_temp.ref('raiz'));
  raise exception 'PRUEBA CRM21 · 2e: a8 guarda un mensaje de un chat en el que no está.';
exception when no_data_found then null;
end $$;
select pg_temp.como('a7');
select pg_temp.pasa_el_tiempo();
do $$
declare r jsonb;
begin
  r := pg_temp.reloj();
  if (r ->> 'recordatorios')::int < 1 or pg_temp.avisos('a7', pg_temp.ref('grupo'), 'Recordatorio: Mirar antes del cierre%') <> 1 then
    raise exception 'PRUEBA CRM21 · 2f: el recordatorio no llega (%).', r;
  end if;
  perform pg_temp.reloj();
  if pg_temp.avisos('a7', pg_temp.ref('grupo'), 'Recordatorio:%') <> 1 then raise exception 'PRUEBA CRM21 · 2g: el recordatorio llega dos veces.'; end if;
  if public.conta_crm_chat_guardado_hecho(pg_temp.ref('raiz')) <> 'Marcado como hecho.' then raise exception 'PRUEBA CRM21 · 2h: hecho.'; end if;
  if (select x.hecho_at from public.conta_crm_chat_guardados('c01a0000-0000-4000-8000-00000000000a') x where x.comentario_id = pg_temp.ref('raiz')) is null then
    raise exception 'PRUEBA CRM21 · 2i: hecho no se ve en la lista.';
  end if;
  if public.conta_crm_chat_guardado_quitar(pg_temp.ref('raiz')) <> 'Quitado de «Guardados».' then raise exception 'PRUEBA CRM21 · 2j: quitar.'; end if;
end $$;

-- 3 · Programar envíos.
select pg_temp.como('a7');
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v uuid; t text;
begin
  v := public.conta_crm_chat_programar(pg_temp.ref('grupo'), 'Buenos días @a1, recuerda el IVA', now() + interval '1 day',
         jsonb_build_object('menciones', jsonb_build_array('c01a0000-0000-4000-8000-0000000000a1')));
  insert into crm21 values ('prog', v);
  if exists (select 1 from public.conta_crm_comentario where objeto_id = pg_temp.ref('grupo') and texto like 'Buenos días%') then
    raise exception 'PRUEBA CRM21 · 3a: lo programado sale antes de su hora.';
  end if;
  t := public.conta_crm_chat_programado_cambiar(v, 'Buenos días @a1, recuerda el IVA de diciembre', null);
  if t not like 'Cambiado. Saldrá mañana a las%' then raise exception 'PRUEBA CRM21 · 3b: cambiar dice «%».', t; end if;
  if public.conta_crm_chat_programado_cancelar(v) <> 'Cancelado: no saldrá.' then raise exception 'PRUEBA CRM21 · 3c: cancelar.'; end if;
  if public.conta_crm_chat_programado_cancelar(v, false) <> 'Vuelve a estar programado.' then raise exception 'PRUEBA CRM21 · 3d: deshacer la cancelación.'; end if;
  if (select x.estado from public.conta_crm_chat_programados(a, pg_temp.ref('grupo')) x where x.id = v) <> 'pendiente' then raise exception 'PRUEBA CRM21 · 3e: la lista no lo da pendiente.'; end if;
  begin
    perform public.conta_crm_chat_programar(pg_temp.ref('grupo'), 'Tarde', now());
    raise exception 'PRUEBA CRM21 · 3f: se programa para ya.';
  exception when invalid_parameter_value then null;
  end;
end $$;
select pg_temp.como('a1');
do $$ begin
  if exists (select 1 from public.conta_crm_chat_programado) or exists (select 1 from public.conta_crm_chat_programados('c01a0000-0000-4000-8000-00000000000a')) then
    raise exception 'PRUEBA CRM21 · 3g: a1 ve lo que a7 tiene programado.';
  end if;
  begin
    perform public.conta_crm_chat_programado_cancelar(pg_temp.ref('prog'));
    raise exception 'PRUEBA CRM21 · 3h: a1 cancela lo programado de a7.';
  exception when no_data_found then null;
  end;
end $$;
-- a6 programa uno y a1 le quita del grupo: a su hora no sale y se le avisa.
select pg_temp.como('a6');
do $$ begin
  insert into crm21 values ('prog6', public.conta_crm_chat_programar(pg_temp.ref('grupo'), 'Esto no debería salir', now() + interval '1 hour'));
end $$;
select pg_temp.como('a1');
do $$ begin
  perform public.conta_crm_chat_cambiar(pg_temp.ref('grupo'), jsonb_build_object('quitar', jsonb_build_array('c01a0000-0000-4000-8000-0000000000a6')));
end $$;
-- El reloj corre sin sesión; aquí, como a8 (ajeno), para que no se descuente a nadie de los avisos.
select pg_temp.como('a8');
select pg_temp.pasa_el_tiempo();
do $$
declare r jsonb; c record;
begin
  r := pg_temp.reloj();
  if (r ->> 'enviados')::int <> 1 or (r ->> 'fallidos')::int <> 1 then raise exception 'PRUEBA CRM21 · 3i: el reloj dice %.', r; end if;
  perform pg_temp.como('a7');
  select * into c from public.conta_crm_comentario where objeto_id = pg_temp.ref('grupo') and texto like 'Buenos días%';
  if c.autor_id <> 'c01a0000-0000-4000-8000-0000000000a7' or not coalesce((c.datos ->> 'programado')::boolean, false) then
    raise exception 'PRUEBA CRM21 · 3j: lo programado sale con autor % y datos %.', c.autor_id, c.datos;
  end if;
  if pg_temp.avisos('a1', pg_temp.ref('grupo'), '%te ha mencionado%') <> 1 then raise exception 'PRUEBA CRM21 · 3k: la mención de lo programado no avisa.'; end if;
  if pg_temp.avisos('a6', pg_temp.ref('grupo'), 'Tu mensaje programado no ha salido. Ya no estás en ese chat.%') <> 1 then
    raise exception 'PRUEBA CRM21 · 3l: a6 no recibe el aviso de que su mensaje no salió.';
  end if;
  if exists (select 1 from public.conta_crm_comentario where objeto_id = pg_temp.ref('grupo') and texto = 'Esto no debería salir') then
    raise exception 'PRUEBA CRM21 · 3m: sale lo de quien ya no está en el grupo.';
  end if;
end $$;
select pg_temp.como('a7');
do $$
declare v uuid;
begin
  v := public.conta_crm_chat_programar(pg_temp.ref('grupo'), 'Mejor ahora', now() + interval '3 hours');
  if public.conta_crm_chat_programado_enviar_ya(v) <> 'Enviado ahora.' then raise exception 'PRUEBA CRM21 · 3n: enviar ya.'; end if;
  if not exists (select 1 from public.conta_crm_comentario where objeto_id = pg_temp.ref('grupo') and texto = 'Mejor ahora') then
    raise exception 'PRUEBA CRM21 · 3o: «enviar ya» no lo pone en el chat.';
  end if;
end $$;

-- 4 · Encuestas rápidas.
select pg_temp.como('a1');
do $$
declare v uuid;
begin
  insert into public.conta_crm_comentario (account_id, objeto, objeto_id, texto, datos)
  values ('c01a0000-0000-4000-8000-00000000000a', 'chat', pg_temp.ref('grupo'), 'Encuesta: ¿Qué día cerramos?',
          '{"encuesta": {"pregunta": "¿Qué día cerramos?", "opciones": ["Lunes", "Martes", "Miércoles"], "multiple": false}}') returning id into v;
  insert into crm21 values ('enc', v);
end $$;
select pg_temp.como('a7');
do $$
declare t text; e record;
begin
  t := public.conta_crm_chat_votar(pg_temp.ref('enc'), array[1]);
  if t <> 'Votado: Martes.' then raise exception 'PRUEBA CRM21 · 4a: votar dice «%».', t; end if;
  t := public.conta_crm_chat_votar(pg_temp.ref('enc'), array[2]);
  begin
    perform public.conta_crm_chat_votar(pg_temp.ref('enc'), array[0, 1]);
    raise exception 'PRUEBA CRM21 · 4b: dos opciones en una encuesta de una sola.';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.conta_crm_chat_votar(pg_temp.ref('enc'), array[7]);
    raise exception 'PRUEBA CRM21 · 4c: se vota una opción que no existe.';
  exception when invalid_parameter_value then null;
  end;
  select * into e from public.conta_crm_chat_encuestas(pg_temp.ref('grupo')) x where x.comentario_id = pg_temp.ref('enc');
  if e.votantes <> 1 or e.mias <> array[2]::smallint[] or e.votos -> '2' ->> 0 <> 'c01a0000-0000-4000-8000-0000000000a7' then
    raise exception 'PRUEBA CRM21 · 4d: los votos: %.', row_to_json(e);
  end if;
  if not ('c01a0000-0000-4000-8000-0000000000a1'::uuid = any (e.faltan)) or 'c01a0000-0000-4000-8000-0000000000a7'::uuid = any (e.faltan) then
    raise exception 'PRUEBA CRM21 · 4e: quién falta: %.', e.faltan;
  end if;
  begin
    perform public.conta_crm_chat_encuesta_cerrar(pg_temp.ref('enc'));
    raise exception 'PRUEBA CRM21 · 4f: cierra la encuesta quien no la creó.';
  exception when insufficient_privilege then null;
  end;
end $$;
select pg_temp.como('a8');
do $$ begin
  perform public.conta_crm_chat_votar(pg_temp.ref('enc'), array[0]);
  raise exception 'PRUEBA CRM21 · 4g: vota quien no está en el grupo.';
exception when no_data_found then null;
end $$;
select pg_temp.como('a1');
do $$ begin
  if public.conta_crm_chat_encuesta_cerrar(pg_temp.ref('enc')) <> 'Encuesta cerrada: ya no se puede votar.' then raise exception 'PRUEBA CRM21 · 4h: cerrar.'; end if;
  begin
    perform public.conta_crm_chat_votar(pg_temp.ref('enc'), array[0]);
    raise exception 'PRUEBA CRM21 · 4i: se vota una encuesta cerrada.';
  exception when invalid_parameter_value then null;
  end;
  if public.conta_crm_chat_encuesta_cerrar(pg_temp.ref('enc'), false) <> 'Encuesta abierta otra vez.' then raise exception 'PRUEBA CRM21 · 4j: reabrir.'; end if;
end $$;

-- 5 · A mano no; la otra cuenta no; el reloj no lo llama cualquiera.
select pg_temp.como('a7');
do $$ begin
  begin
    insert into public.conta_crm_chat_voto (comentario_id, account_id, opciones) values (pg_temp.ref('enc'), 'c01a0000-0000-4000-8000-00000000000a', array[0]::smallint[]);
    raise exception 'PRUEBA CRM21 · 5a: se vota a mano.';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.conta_crm_chat_programado (account_id, chat_id, texto, enviar_at) values ('c01a0000-0000-4000-8000-00000000000a', pg_temp.ref('grupo'), 'x', now());
    raise exception 'PRUEBA CRM21 · 5b: se programa a mano.';
  exception when insufficient_privilege then null;
  end;
  if has_function_privilege('authenticated', 'public.conta_crm_chat_minuto(integer)', 'execute') then raise exception 'PRUEBA CRM21 · 5c: cualquiera mueve el reloj.'; end if;
  if has_function_privilege('authenticated', 'public._conta_crm_chat_programado_salir(uuid)', 'execute') then raise exception 'PRUEBA CRM21 · 5d: cualquiera envía lo programado de otro.'; end if;
  if has_table_privilege('anon', 'public.conta_crm_chat_guardado', 'select') then raise exception 'PRUEBA CRM21 · 5e: el anónimo lee los guardados.'; end if;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'c01b0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
do $$ begin
  if exists (select 1 from public.conta_crm_chat_voto) then raise exception 'PRUEBA CRM21 · 5f: la otra cuenta ve votos.'; end if;
  if exists (select 1 from public.conta_crm_chat_encuestas(pg_temp.ref('grupo'))) then raise exception 'PRUEBA CRM21 · 5g: la otra cuenta ve la encuesta.'; end if;
end $$;
select set_config('request.jwt.claims', '', true);
reset role;

rollback;
