-- supabase/staging/sql/20261226_hoy3_sin_tareas_de_mensajes_prueba.sql
--
-- SOLO STAGING. Prueba de 20261226T1440 y T1441 (HOY3), con datos inventados y en ROLLBACK: un mensaje sin contestar no crea tarea; la que ya existía
-- se cierra al contestar; se archivan solo las que tocan (ni las de Bitrix24, ni las del espejo, ni las escritas a mano, ni las de otra cuenta) y vuelven
-- todas; y el análisis queda apagado aunque la edge lo toque.
-- sin usuario: son funciones y ajustes que solo usa el servidor; lo que ve cada usuario no cambia.
begin;
do $$
declare
  a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; b constant uuid := 'c01b0000-0000-4000-8000-00000000000b';
  corte constant timestamptz := now() - interval '1 hour'; marca constant timestamptz := '2026-12-26 10:00:00.155+00';
  ob uuid; em uuid; pa uuid; reg uuid; conv uuid; vieja uuid; ts uuid[] := '{}'; x uuid; n int; antes int; h timestamptz := now() - interval '3 hours';
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA HOY3: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  set local session_replication_role = replica;
  -- 1 · Una conversación que espera desde hace tres horas, con ficha: antes habría creado su «Contestar a…».
  select o.id into ob from public.conta_crm_objeto o where o.account_id = a limit 1;
  if ob is null then insert into public.conta_crm_objeto (account_id, clave, nombre, nombre_plural) values (a, 'hoy3', 'Prueba', 'Pruebas') returning id into ob; end if;
  insert into public.conta_crm_registro (account_id, objeto_id, embudo_id, paso_id, titulo) values (a, ob, gen_random_uuid(), gen_random_uuid(), 'Ficha inventada') returning id into reg;
  insert into public.conta_crm_canal_conversacion (account_id, canal, contacto, estado, ultima_entrada_at, registro_id)
  values (a, 'correo', 'hoy3@ejemplo.test', 'sin_contestar', h, reg) returning id into conv;
  set local session_replication_role = origin;
  select count(*) into antes from public.conta_crm_tarea where account_id = a;
  if public.conta_crm_canal_avisar() <> 0 or (select count(*) from public.conta_crm_tarea where account_id = a) <> antes then raise exception 'PRUEBA HOY3 · 1: sigue creando la tarea.'; end if;
  insert into public.conta_crm_tarea (account_id, titulo, conversacion_id, vence_at) values (a, 'Contestar a Prueba (correo)', conv, now()) returning id into vieja;
  update public.conta_crm_canal_conversacion set estado = 'contestada', aviso_tarea_id = vieja where id = conv;
  perform public.conta_crm_canal_avisar();
  if (select hecha_at from public.conta_crm_tarea where id = vieja) is null then raise exception 'PRUEBA HOY3 · 1: no cierra la que ya se contestó.'; end if;

  -- 2 · Archivar: 1 y 2 sí; 3 traída de Bitrix24, 4 en el espejo, 5 a mano, 6 aún no vence, 7 hecha y 8 de otra cuenta, no.
  for i in 1..8 loop
    insert into public.conta_crm_tarea (account_id, titulo, origen, creado_at, vence_at, hecha_at, externo_crm, externo_id)
    values (case when i = 8 then b else a end, case when i = 1 then 'Contestar a Prueba 1 (correo)' when i = 5 then 'Contestar a mano' else 'Tarea inventada ' || i end,
            case when i in (1, 3, 5) then null else 'automatica' end, h, case when i = 6 then now() + interval '1 day' else h end, case when i = 7 then now() end,
            case when i = 3 then 'bitrix24' end, case when i = 3 then 'hoy3-inventada' end) returning id into x;
    ts := ts || x;
  end loop;
  update public.conta_crm_tarea set origen = 'automatica' where id = ts[3];
  set local session_replication_role = replica;
  insert into public.conta_crm_tarea_espejo (tarea_id, account_id, gente) values (ts[4], a, array['responsable']);
  set local session_replication_role = origin;
  perform public._conta_crm_sueltas_archivar(a, corte, marca);
  select count(*) into n from public.conta_crm_tarea where id = any (ts) and archivado_at = marca and estado = 'cancelada';
  if n <> 2 or exists (select 1 from public.conta_crm_tarea where id = any (ts[3:8]) and archivado_at is not null) then raise exception 'PRUEBA HOY3 · 2: archiva las que no tocan (%).', n; end if;

  -- 3 · Y vuelven, abiertas.
  perform public._conta_crm_sueltas_devolver(a, marca);
  if (select count(*) from public.conta_crm_tarea where id = any (ts[1:2]) and archivado_at is null and estado = 'pendiente') <> 2 then raise exception 'PRUEBA HOY3 · 3: no vuelven.'; end if;

  -- 4 · El análisis, apagado: ni el reloj ni la edge lo encienden.
  update public.conta_crm_analisis_ajuste set activo = false, activado_at = coalesce(activado_at, now()) where id;
  perform public.conta_crm_analisis_activar();
  if (select activo from public.conta_crm_analisis_ajuste where id) or public.conta_crm_analisis_minuto() <> 0 then raise exception 'PRUEBA HOY3 · 4: se vuelve a encender.'; end if;
  if has_function_privilege('authenticated', 'public._conta_crm_sueltas_archivar(uuid, timestamptz, timestamptz)', 'execute') then raise exception 'PRUEBA HOY3 · 4: la puede llamar un usuario.'; end if;
  raise notice 'PRUEBA HOY3: bien.';
end $$;
rollback;
