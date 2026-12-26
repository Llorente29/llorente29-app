-- supabase/staging/sql/20261225_espj3_sin_usuario_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261225T2000 (ESPJ3). Todo en una transacción con ROLLBACK, con la cuenta A de las semillas (c01a…).
--    1. entra en la copia quien no tiene usuario, si sigue en activo en el equipo de Bitrix24; no quien está de baja, no es del equipo
--       o no se conoce; y sigue sin entrar una tarea con alguien que no esté entre la gente, haya o no alguien sin usuario;
--    2. lo que hace allí se firma y se avisa con su nombre, y avisa a los demás;
--    3. después, lo de siempre vuelve a decir «Sumied», también en la misma transacción;
--    4. en Sumied no se le ha dado nada: ni usuario, ni sitio en la tarea.
begin;
do $$
declare
  c constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; yo constant uuid := 'c01a0000-0000-4000-8000-0000000000a1'; otro constant uuid := 'c01a0000-0000-4000-8000-0000000000a6';
  t uuid; p1 uuid; p2 uuid; j jsonb; n int; g text;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA ESPJ3: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  update public.conta_crm_regla set activa = false where account_id = c;
  insert into public.conta_crm_bitrix_usuario (account_id, bitrix_id, nombre, user_id, activo, tipo) values
    (c, '99003', 'Uno', yo, true, 'employee'), (c, '99027', 'Dos', otro, true, 'employee'), (c, '99043', 'Persona Inventada', null, true, 'employee'),
    (c, '99044', 'De Baja', null, false, 'employee'), (c, '99045', 'De Fuera', null, true, 'extranet');
  insert into public.conta_crm_tarea (account_id, titulo, responsable_id, creada_por) values (c, 'ESPJ3 inventada', yo, yo) returning id into t;
  insert into public.conta_crm_tarea_persona (tarea_id, user_id, account_id, papel) values (t, otro, c, 'colaborador');
  insert into public.conta_crm_tarea_punto (account_id, tarea_id, lista, texto, orden) values (c, t, 'Preparar', 'Paso uno', 1) returning id into p1;
  insert into public.conta_crm_tarea_punto (account_id, tarea_id, lista, texto, orden) values (c, t, 'Preparar', 'Paso dos', 2) returning id into p2;

  -- 1
  foreach g in array array['99044', '99045', '99999'] loop
    begin perform public.conta_crm_tarea_espejo_crear(t, array['99003', '99027', g]); raise exception 'PRUEBA ESPJ3 · 1: entra %.', g; exception when others then if sqlerrm not like '%no tiene usuario en Sumied ni está en activo%' then raise; end if; end;
  end loop;
  begin perform public.conta_crm_tarea_espejo_crear(t, array['99003', '99043']); raise exception 'PRUEBA ESPJ3 · 1: falta un colaborador y se pone.'; exception when others then if sqlerrm not like '%no están entre las permitidas%' then raise; end if; end;
  begin perform public.conta_crm_tarea_espejo_crear(t, array['99043']); raise exception 'PRUEBA ESPJ3 · 1: solo gente sin usuario.'; exception when others then if sqlerrm not like '%no están entre las permitidas%' then raise; end if; end;
  begin perform public.conta_crm_tarea_espejo_crear(t, '{}'); raise exception 'PRUEBA ESPJ3 · 1: sin nadie.'; exception when others then if sqlerrm not like '%quién participa%' then raise; end if; end;
  if not (public.conta_crm_tarea_espejo_crear(t, array['99003', '99027', '99043']) ->> 'puesta')::boolean then raise exception 'PRUEBA ESPJ3 · 1: no se pone.'; end if;
  j := public.conta_crm_tarea_espejo_leer(t) -> 'personas' -> 2;
  if j ->> 'nombre' <> 'Persona Inventada' or j ->> 'user_id' is not null or j ->> 'bitrix_id' <> '99043' then raise exception 'PRUEBA ESPJ3 · 1: la lectura: %', j; end if;

  -- 2
  insert into public.conta_crm_tarea_espejo_par (tarea_id, tipo, sumied_id, bitrix_id) values (t, 'punto', p1::text, '99502'), (t, 'punto', p2::text, '99503');
  delete from public.conta_crm_aviso where objeto_id = t;
  j := public.conta_crm_tarea_espejo_aplicar(t, jsonb_build_object('que', 'punto', 'sumied_id', p1, 'autor', '99043', 'antes', '{"texto": "Paso uno", "lista": "Preparar", "hecho": false}'::jsonb, 'cambios', '{"hecho": true}'::jsonb, 'base', '{}'::jsonb));
  if not (j ->> 'hecho')::boolean or not exists (select 1 from public.conta_crm_tarea_punto where id = p1 and hecho_at is not null and hecho_por is null) then raise exception 'PRUEBA ESPJ3 · 2: no se marca. %', j; end if;
  if not exists (select 1 from public.conta_crm_comentario where objeto_id = t and tipo = 'sistema' and texto = 'Persona Inventada marcó hecho el paso 1: Paso uno') then raise exception 'PRUEBA ESPJ3 · 2: no lo firma con su nombre: %', (select string_agg(texto, ' | ') from public.conta_crm_comentario where objeto_id = t); end if;
  select count(distinct user_id) into n from public.conta_crm_aviso where objeto_id = t and texto like 'Persona Inventada marcó hecho%' and user_id in (yo, otro);
  if n <> 2 then raise exception 'PRUEBA ESPJ3 · 2: avisa a % de 2.', n; end if;
  j := public.conta_crm_tarea_espejo_aplicar(t, '{"que": "tarea", "autor": "99043", "antes": {"prioridad": 0}, "cambios": {"prioridad": 3}}');
  if not (j ->> 'hecho')::boolean or not exists (select 1 from public.conta_crm_comentario where objeto_id = t and tipo = 'sistema' and texto like 'Persona Inventada %prioridad%') then raise exception 'PRUEBA ESPJ3 · 2: el cambio de la tarea, sin su nombre. %', j; end if;
  perform public.conta_crm_tarea_espejo_aplicar(t, jsonb_build_object('que', 'punto_borrar', 'sumied_id', p2, 'autor', '99043', 'antes', '{"texto": "Paso dos", "lista": "Preparar", "hecho": false}'::jsonb));
  if not exists (select 1 from public.conta_crm_comentario where objeto_id = t and texto = 'Persona Inventada quitó en Bitrix24 el paso: Paso dos') then raise exception 'PRUEBA ESPJ3 · 2: el paso quitado, sin su nombre.'; end if;
  perform public.conta_crm_tarea_espejo_aplicar(t, '{"que": "comentario_nuevo", "bitrix_id": "99601", "autor": "99043", "nombre": "Persona Inventada", "texto": "Hecho en GoCardless", "base": {}}');
  if not exists (select 1 from public.conta_crm_comentario where objeto_id = t and tipo = 'mensaje' and autor_id is null and datos ->> 'bitrix_autor' = 'Persona Inventada') then raise exception 'PRUEBA ESPJ3 · 2: el mensaje.'; end if;

  -- 3
  if coalesce(current_setting('conta_crm.firma', true), '') <> '' or public._conta_crm_persona_nombre(c, null) <> 'Sumied' or public._conta_crm_persona_nombre(c, gen_random_uuid()) <> 'Alguien' then raise exception 'PRUEBA ESPJ3 · 3: se queda con la firma puesta.'; end if;
  update public.conta_crm_tarea_punto set hecho_at = null where id = p1;
  if not exists (select 1 from public.conta_crm_comentario where objeto_id = t and texto = 'Sumied volvió a abrir el paso 1: Paso uno') then raise exception 'PRUEBA ESPJ3 · 3: lo de Sumied ya no lo firma Sumied.'; end if;
  -- alguien que ni se conoce no deja la firma de otro
  perform public.conta_crm_tarea_espejo_aplicar(t, '{"que": "punto_nuevo", "bitrix_id": "99504", "autor": "99999", "lista": "Preparar", "texto": "Tres", "hecho": false, "base": {}}');
  if public._conta_crm_persona_nombre(c, null) <> 'Sumied' then raise exception 'PRUEBA ESPJ3 · 3: queda una firma.'; end if;

  -- 4
  if (select user_id from public.conta_crm_bitrix_usuario where account_id = c and bitrix_id = '99043') is not null or (select count(*) from public.conta_crm_tarea_persona where tarea_id = t) <> 1 then raise exception 'PRUEBA ESPJ3 · 4: se le ha dado algo en Sumied.'; end if;
  if has_function_privilege('authenticated', 'public.conta_crm_tarea_espejo_crear(uuid,text[])', 'execute') or has_function_privilege('authenticated', 'public._conta_crm_bitrix_nombre(uuid,text)', 'execute')
     or has_function_privilege('anon', 'public._conta_crm_persona_nombre(uuid,uuid)', 'execute') or not has_function_privilege('authenticated', 'public._conta_crm_persona_nombre(uuid,uuid)', 'execute') then raise exception 'PRUEBA ESPJ3 · 4: los permisos.'; end if;
  raise notice 'PRUEBA ESPJ3: todo bien.';
end $$;

-- Como entra una persona: el nombre de siempre, y poner una copia sigue sin ser cosa suya.
select set_config('request.jwt.claims', '{"sub": "c01a0000-0000-4000-8000-0000000000a1", "role": "authenticated"}', true);
set local role authenticated;
do $$
begin
  if public._conta_crm_persona_nombre('c01a0000-0000-4000-8000-00000000000a', null) <> 'Sumied' then raise exception 'PRUEBA ESPJ3 · 3: una persona no lee «Sumied».'; end if;
  begin perform public.conta_crm_tarea_espejo_crear(gen_random_uuid(), '{1}'); raise exception 'PRUEBA ESPJ3 · 4: una persona pone una copia.'; exception when insufficient_privilege then null; end;
  begin perform public._conta_crm_bitrix_nombre('c01a0000-0000-4000-8000-00000000000a', '99043'); raise exception 'PRUEBA ESPJ3 · 4: una persona pregunta por el equipo de Bitrix24.'; exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
