-- supabase/staging/sql/20261225_espj_tarea_espejo_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261225T1230 (ESPJ). Todo en una transacción con ROLLBACK, con la cuenta A de las semillas (c01a…).
--    1. la copia la pone solo el servidor, y no si en la tarea hay alguien que no está entre la gente permitida;
--    2. el turno: solo con la conexión que deja actualizar; una tarea no la cogen dos; tras un fallo, se espera;
--    3. lo que llega se guarda una vez, con la firma y la fecha de allí, y avisa a los demás y no a quien lo hizo;
--    4. si en Sumied ha cambiado entre medias, no se pisa;
--    5. parada, no entra nada; la para quien puede cambiar la tarea; las tablas no las lee nadie;
--    6. las demás tareas no se tocan.
begin;
do $$
declare
  c constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; yo constant uuid := 'c01a0000-0000-4000-8000-0000000000a1'; otro constant uuid := 'c01a0000-0000-4000-8000-0000000000a6';
  t uuid; t2 uuid; p1 uuid; m1 uuid; j jsonb; n int; x text; antes text; r record;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA ESPJ: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  update public.conta_crm_regla set activa = false where account_id = c;
  delete from public.conta_crm_bitrix_usuario where account_id = c and bitrix_id in ('9003', '9027', '9050');
  insert into public.conta_crm_bitrix_usuario (account_id, bitrix_id, nombre, user_id) values (c, '9003', 'Uno', yo), (c, '9027', 'Dos', otro), (c, '9050', 'Sin Usuario', null);
  insert into public.conta_crm_tarea (account_id, titulo, responsable_id, creada_por, prioridad) values (c, 'ESPJ inventada', otro, yo, 3) returning id into t;
  insert into public.conta_crm_tarea (account_id, titulo, responsable_id, creada_por) values (c, 'ESPJ la de al lado', otro, yo) returning id into t2;
  insert into public.conta_crm_tarea_punto (account_id, tarea_id, texto, orden) values (c, t, 'Paso uno', 1) returning id into p1;
  select md5(row_to_json(k)::text) into antes from public.conta_crm_tarea k where k.id = t2;

  -- 1
  begin perform public.conta_crm_tarea_espejo_crear(t, array['9003', '9050']); raise exception 'PRUEBA ESPJ · 1: entra alguien sin usuario.'; exception when others then if sqlerrm not like '%no tiene usuario%' then raise; end if; end;
  begin perform public.conta_crm_tarea_espejo_crear(t, array['9003']); raise exception 'PRUEBA ESPJ · 1: hay alguien de fuera.'; exception when others then if sqlerrm not like '%no están entre las permitidas%' then raise; end if; end;
  if not (public.conta_crm_tarea_espejo_crear(t, array['9003', '9027']) ->> 'puesta')::boolean or (public.conta_crm_tarea_espejo_crear(t, array['9003', '9027']) ->> 'puesta')::boolean then raise exception 'PRUEBA ESPJ · 1: no se pone, o se pone dos veces.'; end if;
  for r in select f from unnest(array['conta_crm_tarea_espejo_crear(uuid,text[])', 'conta_crm_tarea_espejo_tomar(integer)', 'conta_crm_tarea_espejo_leer(uuid)', 'conta_crm_tarea_espejo_aplicar(uuid,jsonb)', 'conta_crm_tarea_espejo_despertar()']) f loop
    if has_function_privilege('authenticated', 'public.' || r.f, 'execute') or has_function_privilege('anon', 'public.' || r.f, 'execute') then raise exception 'PRUEBA ESPJ · 1: % la puede llamar cualquiera.', r.f; end if;
  end loop;

  -- 2
  delete from public.conta_crm where account_id = c and crm = 'bitrix24';
  insert into public.conta_crm (account_id, crm, entorno, portal, conectada_at, conectada_por_name, actualizar, tareas_ref) values (c, 'bitrix24', 'pruebas', 'portal.example', now(), 'Prueba ESPJ', false, gen_random_uuid());
  select count(*) into n from public.conta_crm_tarea_espejo_tomar(5) z where z.tarea_id = t; if n <> 0 then raise exception 'PRUEBA ESPJ · 2: sale con «Actualizar Bitrix24» apagado.'; end if;
  update public.conta_crm set actualizar = true where account_id = c and crm = 'bitrix24';
  select count(*) into n from public.conta_crm_tarea_espejo_tomar(5) z where z.tarea_id = t and z.portal = 'portal.example'; if n <> 1 then raise exception 'PRUEBA ESPJ · 2: no la coge.'; end if;
  select count(*) into n from public.conta_crm_tarea_espejo_tomar(5) z where z.tarea_id = t; if n <> 0 then raise exception 'PRUEBA ESPJ · 2: la cogen dos.'; end if;
  update public.conta_crm_tarea_espejo set tomada_hasta = null, fallos = 3, error_at = now() - interval '2 minutes' where tarea_id = t;
  select count(*) into n from public.conta_crm_tarea_espejo_tomar(5) z where z.tarea_id = t; if n <> 0 then raise exception 'PRUEBA ESPJ · 2: tras 3 fallos no espera.'; end if;
  update public.conta_crm_tarea_espejo set error_at = now() - interval '4 minutes' where tarea_id = t;
  select count(*) into n from public.conta_crm_tarea_espejo_tomar(5) z where z.tarea_id = t; if n <> 1 then raise exception 'PRUEBA ESPJ · 2: tras esperar no vuelve.'; end if;

  -- 3 · la tarea
  delete from public.conta_crm_aviso where objeto_id = t;
  j := public.conta_crm_tarea_espejo_aplicar(t, jsonb_build_object('que', 'tarea', 'autor', '9027', 'antes', '{"titulo": "ESPJ inventada", "prioridad": 3, "vence_at": null}'::jsonb, 'cambios', '{"titulo": "ESPJ cambiada", "prioridad": 0, "vence_at": "2027-01-30T17:00:00Z"}'::jsonb));
  if not (j ->> 'hecho')::boolean or not exists (select 1 from public.conta_crm_tarea where id = t and titulo = 'ESPJ cambiada' and prioridad = 0 and vence_at = '2027-01-30T17:00:00Z') then raise exception 'PRUEBA ESPJ · 3: %', j; end if;
  if (select count(*) from public.conta_crm_comentario where objeto_id = t and tipo = 'sistema' and datos ->> 'accion' = 'cambio' and autor_id = otro) <> 3 then raise exception 'PRUEBA ESPJ · 3: no firma quien lo cambió.'; end if;
  if nullif(current_setting('request.jwt.claims', true), '') is not null then raise exception 'PRUEBA ESPJ · 3: se queda con la firma puesta.'; end if;
  j := public.conta_crm_tarea_espejo_aplicar(t, '{"que": "tarea", "autor": "9027", "antes": {"estado": "pendiente"}, "cambios": {"estado": "hecha"}}');
  if (select hecha_por from public.conta_crm_tarea where id = t) is distinct from otro or not exists (select 1 from public.conta_crm_aviso where objeto_id = t and user_id = yo and texto like '%ha terminado%') then raise exception 'PRUEBA ESPJ · 3: hecha, sin quién o sin aviso.'; end if;
  perform public.conta_crm_tarea_espejo_aplicar(t, '{"que": "tarea", "autor": "9027", "antes": {"estado": "hecha"}, "cambios": {"estado": "en_curso"}}');
  -- los pasos
  j := public.conta_crm_tarea_espejo_aplicar(t, '{"que": "punto_nuevo", "bitrix_id": "501", "autor": "9003", "lista": "Banco", "texto": "Paso de allí", "hecho": true, "base": {"s": 1}}');
  if (public.conta_crm_tarea_espejo_aplicar(t, '{"que": "punto_nuevo", "bitrix_id": "501", "autor": "9003", "lista": "Banco", "texto": "Paso de allí", "hecho": true, "base": {}}') ->> 'hecho')::boolean then raise exception 'PRUEBA ESPJ · 3: el paso, dos veces.'; end if;
  if not exists (select 1 from public.conta_crm_tarea_punto where id = (j ->> 'id')::uuid and hecho_por = yo and orden = 2) or not exists (select 1 from public.conta_crm_tarea_espejo_par where tarea_id = t and tipo = 'punto' and bitrix_id = '501' and sumied_id = j ->> 'id' and base = '{"s": 1}') then raise exception 'PRUEBA ESPJ · 3: el paso o su pareja.'; end if;
  insert into public.conta_crm_tarea_espejo_par (tarea_id, tipo, sumied_id, bitrix_id) values (t, 'punto', p1::text, '502');
  delete from public.conta_crm_aviso where objeto_id = t;
  perform public.conta_crm_tarea_espejo_aplicar(t, jsonb_build_object('que', 'punto', 'sumied_id', p1, 'autor', '9027', 'antes', jsonb_build_object('texto', 'Paso uno', 'lista', 'Lista de verificación', 'hecho', false), 'cambios', '{"hecho": true, "texto": "Paso 1"}'::jsonb, 'base', '{"s": 2}'::jsonb));
  if not exists (select 1 from public.conta_crm_tarea_punto where id = p1 and texto = 'Paso 1' and hecho_por = otro and hecho_at is not null) then raise exception 'PRUEBA ESPJ · 3: marcar un paso.'; end if;
  if (select string_agg(user_id::text, ',') from public.conta_crm_aviso where objeto_id = t) is distinct from yo::text then raise exception 'PRUEBA ESPJ · 3: el aviso del paso, a quien no es.'; end if;
  -- los mensajes
  delete from public.conta_crm_aviso where objeto_id = t;
  j := public.conta_crm_tarea_espejo_aplicar(t, '{"que": "comentario_nuevo", "bitrix_id": "601", "autor": "9027", "nombre": "Dos", "texto": "Hola desde allí", "at": "2026-12-24T09:00:00+03:00", "base": {"s": "x"}}');
  m1 := (j ->> 'id')::uuid;
  if not exists (select 1 from public.conta_crm_comentario where id = m1 and autor_id = otro and creado_at = '2026-12-24T06:00:00Z' and tipo = 'mensaje' and datos ->> 'bitrix_id' = '601') then raise exception 'PRUEBA ESPJ · 3: el mensaje, sin su autor o su fecha.'; end if;
  if (select string_agg(user_id::text || texto, ',') from public.conta_crm_aviso where objeto_id = t) not like yo::text || '%comentó en «ESPJ cambiada»: Hola desde allí' then raise exception 'PRUEBA ESPJ · 3: el aviso del mensaje.'; end if;
  if (public.conta_crm_tarea_espejo_aplicar(t, '{"que": "comentario_nuevo", "bitrix_id": "601", "autor": "9027", "texto": "Hola desde allí", "base": {}}') ->> 'hecho')::boolean then raise exception 'PRUEBA ESPJ · 3: el mensaje, dos veces.'; end if;
  j := public.conta_crm_tarea_espejo_aplicar(t, jsonb_build_object('que', 'comentario_nuevo', 'bitrix_id', '602', 'autor', '9999', 'nombre', 'De Fuera', 'texto', 'Respuesta', 'respuesta_a', m1, 'base', '{}'::jsonb));
  if not exists (select 1 from public.conta_crm_comentario where id = (j ->> 'id')::uuid and autor_id is null and datos ->> 'bitrix_autor' = 'De Fuera' and respuesta_a = m1) then raise exception 'PRUEBA ESPJ · 3: el de fuera o su respuesta.'; end if;
  if (select count(*) from public.conta_crm_aviso where objeto_id = t and texto like 'De Fuera comentó%') <> 2 then raise exception 'PRUEBA ESPJ · 3: el de fuera avisa a los dos.'; end if;
  -- un mensaje de una persona en Sumied sigue avisando como siempre: no se queda nada encendido.
  delete from public.conta_crm_aviso where objeto_id = t;
  insert into public.conta_crm_comentario (account_id, objeto, objeto_id, autor_id, texto) values (c, 'tarea', t, yo, 'De aquí');
  if (select count(*) from public.conta_crm_aviso where objeto_id = t and user_id = otro) <> 1 then raise exception 'PRUEBA ESPJ · 3: se queda callado para lo demás.'; end if;
  -- los archivos
  j := public.conta_crm_tarea_espejo_aplicar(t, jsonb_build_object('que', 'archivo_nuevo', 'bitrix_id', '701', 'autor', '9027', 'comentario_id', m1, 'ruta', c || '/tarea/' || t || '/b24-701-a.pdf', 'nombre', 'a.pdf', 'tipo_mime', 'application/pdf', 'bytes', 3));
  if not exists (select 1 from public.conta_crm_archivo where id = (j ->> 'id')::uuid and comentario_id = m1 and subido_por = otro) then raise exception 'PRUEBA ESPJ · 3: el archivo.'; end if;
  perform public.conta_crm_tarea_espejo_aplicar(t, jsonb_build_object('que', 'archivo_borrar', 'sumied_id', j ->> 'id', 'bitrix_id', '701'));
  if not exists (select 1 from public.conta_crm_archivo where id = (j ->> 'id')::uuid and borrado_at is not null) then raise exception 'PRUEBA ESPJ · 3: quitar el archivo.'; end if;

  -- 4
  j := public.conta_crm_tarea_espejo_aplicar(t, '{"que": "tarea", "autor": "9027", "antes": {"titulo": "Otro que ya no es"}, "cambios": {"titulo": "Pisado"}}');
  if (j ->> 'hecho')::boolean or j -> 'saltados' <> '["titulo"]' or (select titulo from public.conta_crm_tarea where id = t) <> 'ESPJ cambiada' then raise exception 'PRUEBA ESPJ · 4: pisa el título. %', j; end if;
  j := public.conta_crm_tarea_espejo_aplicar(t, jsonb_build_object('que', 'comentario', 'sumied_id', m1, 'antes', '{"texto": "no era esto"}'::jsonb, 'cambios', '{"texto": "Pisado"}'::jsonb, 'base', '{}'::jsonb));
  if (j ->> 'hecho')::boolean then raise exception 'PRUEBA ESPJ · 4: pisa el mensaje.'; end if;
  j := public.conta_crm_tarea_espejo_aplicar(t, jsonb_build_object('que', 'punto_borrar', 'sumied_id', p1, 'autor', '9027', 'antes', jsonb_build_object('texto', 'Paso uno', 'lista', 'Lista de verificación', 'hecho', true)));
  if (j ->> 'hecho')::boolean or not exists (select 1 from public.conta_crm_tarea_punto where id = p1) then raise exception 'PRUEBA ESPJ · 4: quita un paso cambiado.'; end if;
  j := public.conta_crm_tarea_espejo_aplicar(t, jsonb_build_object('que', 'punto_borrar', 'sumied_id', p1, 'autor', '9027', 'antes', jsonb_build_object('texto', 'Paso 1', 'lista', 'Lista de verificación', 'hecho', true)));
  if exists (select 1 from public.conta_crm_tarea_punto where id = p1) or exists (select 1 from public.conta_crm_tarea_espejo_par where tarea_id = t and sumied_id = p1::text) then raise exception 'PRUEBA ESPJ · 4: no quita el paso.'; end if;
  perform public.conta_crm_tarea_espejo_aplicar(t, jsonb_build_object('que', 'comentario', 'sumied_id', m1, 'antes', '{"texto": "Hola desde allí"}'::jsonb, 'cambios', '{"texto": "Hola, corregido"}'::jsonb, 'base', '{}'::jsonb));
  if not exists (select 1 from public.conta_crm_comentario where id = m1 and texto = 'Hola, corregido' and editado_at is not null) then raise exception 'PRUEBA ESPJ · 4: no cambia el mensaje.'; end if;
  perform public.conta_crm_tarea_espejo_aplicar(t, jsonb_build_object('que', 'comentario_borrar', 'sumied_id', m1, 'antes', '{"texto": "Hola, corregido"}'::jsonb));
  if not exists (select 1 from public.conta_crm_comentario where id = m1 and borrado_at is not null) then raise exception 'PRUEBA ESPJ · 4: no borra el mensaje.'; end if;
  j := public.conta_crm_tarea_espejo_leer(t);
  if j #>> '{tarea,estado}' <> 'en_curso' or jsonb_array_length(j -> 'puntos') <> 1 or jsonb_array_length(j -> 'comentarios') <> 3 or jsonb_array_length(j -> 'personas') <> 2 or jsonb_array_length(j -> 'pares') <> 4 then raise exception 'PRUEBA ESPJ · 4: la lectura. %', j; end if;

  -- 5
  perform set_config('request.jwt.claims', jsonb_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
  if public.conta_crm_tarea_espejo_ver(t) is not null then raise exception 'PRUEBA ESPJ · 5: lo ve cualquiera.'; end if;
  begin perform public.conta_crm_tarea_espejo_poner(t, false); raise exception 'PRUEBA ESPJ · 5: la para cualquiera.'; exception when others then if sqlerrm not like '%No puedes cambiar esta tarea%' then raise; end if; end;
  begin perform public.conta_crm_tarea_espejo_aplicar(t, '{"que": "nota", "texto": "x"}'); raise exception 'PRUEBA ESPJ · 5: aplica una persona.'; exception when others then if sqlerrm not like '%lo hace el servidor%' then raise; end if; end;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', yo, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  if not (public.conta_crm_tarea_espejo_ver(t) ->> 'encendido')::boolean then raise exception 'PRUEBA ESPJ · 5: no se ve.'; end if;
  perform public.conta_crm_tarea_espejo_poner(t, false); perform public.conta_crm_tarea_espejo_poner(t, false);
  execute 'reset role';
  if (select count(*) from public.conta_crm_comentario where objeto_id = t and texto like '%paró la copia%') <> 1 then raise exception 'PRUEBA ESPJ · 5: parar no se apunta una vez.'; end if;
  perform set_config('request.jwt.claims', '', true);
  if (public.conta_crm_tarea_espejo_aplicar(t, '{"que": "nota", "texto": "x"}') ->> 'hecho')::boolean then raise exception 'PRUEBA ESPJ · 5: parada, entra.'; end if;
  update public.conta_crm_tarea_espejo set tomada_hasta = null, fallos = 0 where tarea_id = t;
  select count(*) into n from public.conta_crm_tarea_espejo_tomar(5) z where z.tarea_id = t; if n <> 0 then raise exception 'PRUEBA ESPJ · 5: parada, la coge.'; end if;
  for x in select unnest(array['conta_crm_tarea_espejo', 'conta_crm_tarea_espejo_par']) loop
    if has_table_privilege('authenticated', 'public.' || x, 'select') or has_table_privilege('anon', 'public.' || x, 'select') or not (select relrowsecurity from pg_class where oid = ('public.' || x)::regclass) then raise exception 'PRUEBA ESPJ · 5: % se lee.', x; end if;
  end loop;

  -- 6
  if (select md5(row_to_json(k)::text) from public.conta_crm_tarea k where k.id = t2) <> antes or exists (select 1 from public.conta_crm_tarea_espejo where tarea_id = t2) then raise exception 'PRUEBA ESPJ · 6: se ha tocado otra tarea.'; end if;
  raise notice 'PRUEBA ESPJ: todo bien.';
end $$;

-- Como entra una persona: la ficha pregunta por su función, y las tablas no se leen ni se escriben.
select set_config('request.jwt.claims', '{"sub": "c01a0000-0000-4000-8000-0000000000a1", "role": "authenticated"}', true);
set local role authenticated;
do $$
begin
  if public.conta_crm_tarea_espejo_ver('00000000-0000-4000-8000-00000000e5b1') is not null then raise exception 'PRUEBA ESPJ · 5: ve la copia de una tarea que no existe.'; end if;
  begin perform 1 from public.conta_crm_tarea_espejo; raise exception 'PRUEBA ESPJ · 5: lee la tabla.'; exception when insufficient_privilege then null; end;
  begin insert into public.conta_crm_tarea_espejo (tarea_id, account_id, gente) values (gen_random_uuid(), gen_random_uuid(), '{1}'); raise exception 'PRUEBA ESPJ · 5: pone una copia.'; exception when insufficient_privilege then null; end;
  begin perform public.conta_crm_tarea_espejo_crear(gen_random_uuid(), '{1}'); raise exception 'PRUEBA ESPJ · 5: pone una copia por la función.'; exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
