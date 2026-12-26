-- supabase/staging/sql/20261226_chw1_chat_web_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261226T1930 (CHW1). Todo en una transacción con ROLLBACK, con la cuenta A de las semillas (c01a…).
--    1. solo un administrador hace el chat, y solo si está bien; uno por empresa; otra cuenta no lo ve;
--    2. apagado no se abre; encendido, saluda según la hora y no enseña nada del despacho;
--    3. escribir sin sesión: ficha nueva, conversación, aviso; con los datos de una ficha abierta, a ella y sin cambiarla;
--    4. cada visita ve lo suyo y nada más, aunque dé el mismo correo;
--    5. el despacho contesta, el visitante lo ve y queda leído; otra cuenta no contesta;
--    6. los límites, el robot, y nadie lee las tablas.
begin;
do $$
declare
  c constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; yo constant uuid := 'c01a0000-0000-4000-8000-0000000000a1'; anon constant text := '{"role": "anon"}';
  em uuid; o uuid; e_id uuid; p1 uuid; p2 uuid; ch uuid; tk text; ella text; j jsonb; base jsonb; m record; l1 text; l2 text; cv uuid; reg uuid; n int; q text; hoy int := extract(isodow from now() at time zone 'Europe/Madrid');
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA CHW1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  ella := jsonb_build_object('sub', yo, 'role', 'authenticated')::text;
  update public.conta_crm_regla set activa = false where account_id = c;
  update public.conta_crm_chat_web set archivado_at = now(), activo = false where account_id = c;
  update public.conta_crm_ausencia set quitada_at = now() where account_id = c and quitada_at is null;
  delete from public.tax_holiday where day = (now() at time zone 'Europe/Madrid')::date;
  select id into em from public.company where account_id = c limit 1;
  perform set_config('request.jwt.claims', ella, true);
  o := public.conta_crm_crear_objeto(c, 'prospecto', 'Prospecto', 'Prospectos');
  perform public.conta_crm_crear_embudo(c, 'prospecto', 'chw1', 'Prueba CHW1', '[{"clave": "uno", "nombre": "Uno"}, {"clave": "dos", "nombre": "Dos"}, {"clave": "fin", "nombre": "Fin", "cierre": "ganado"}]');
  select id into e_id from public.conta_crm_embudo where objeto_id = o and clave = 'chw1';
  select id into p1 from public.conta_crm_paso where embudo_id = e_id and clave = 'uno'; select id into p2 from public.conta_crm_paso where embudo_id = e_id and clave = 'dos';

  -- 1
  base := jsonb_build_object('empresa_id', em, 'embudo_id', e_id, 'paso_id', p1, 'titulo', 'Habla con nosotros', 'saludo', 'Hola, ¿en qué te ayudamos?', 'fuera', 'Ahora no estamos. Te contestamos mañana.', 'privacidad', 'https://ejemplo.test/privacidad',
    'responsable_id', yo, 'horario', jsonb_build_array(jsonb_build_object('dia', hoy, 'desde', '00:00', 'hasta', '23:59')));
  for m in select * from (values (base || '{"titulo": " "}', '%título%'), (base || '{"saludo": ""}', '%saludo%'), (base || '{"fuera": ""}', '%fuera de horas%'), (base || '{"privacidad": "ejemplo"}', '%https://%'), (base || jsonb_build_object('paso_id', gen_random_uuid()), '%a qué paso%'),
      (base || jsonb_build_object('responsable_id', gen_random_uuid()), '%de esta cuenta%'), (base || '{"horario": [{"dia": 1, "desde": "12:00", "hasta": "11:00"}]}', '%Revisa las horas%'),
      (base || '{"horario": [{"dia": 1, "desde": "09:00", "hasta": "11:00"}, {"dia": 1, "desde": "10:00", "hasta": "12:00"}]}', '%se pisan%')) x(d, e) loop
    begin perform public.conta_crm_chat_web_guardar(c, m.d); raise exception 'PRUEBA CHW1 · 1: entra %', m.d; exception when others then if sqlerrm not like m.e then raise; end if; end;
  end loop;
  ch := public.conta_crm_chat_web_guardar(c, base); j := public.conta_crm_chats_web(c) -> 0; tk := j ->> 'token';
  if (j ->> 'activo')::boolean or not (j ->> 'abierto')::boolean then raise exception 'PRUEBA CHW1 · 1: nace encendido o sin horario: %', j; end if;
  begin perform public.conta_crm_chat_web_guardar(c, base); raise exception 'PRUEBA CHW1 · 1: dos de la misma empresa.'; exception when others then if sqlerrm not like '%ya tiene su chat%' then raise; end if; end;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
  begin perform public.conta_crm_chat_web_guardar(c, base); raise exception 'PRUEBA CHW1 · 1: lo hace cualquiera.'; exception when others then if sqlerrm not like '%Solo un administrador%' then raise; end if; end;
  begin perform public.conta_crm_chats_web(c); raise exception 'PRUEBA CHW1 · 1: lo ve otra cuenta.'; exception when others then if sqlerrm not like '%no es la tuya%' then raise; end if; end;

  -- 2
  perform set_config('request.jwt.claims', anon, true);
  if public.conta_crm_chat_web_ver(tk) <> '{"estado": "cerrado"}' or public.conta_crm_chat_web_ver('x') <> '{"estado": "cerrado"}' then raise exception 'PRUEBA CHW1 · 2: apagado y se abre.'; end if;
  begin perform public.conta_crm_chat_web_empezar(tk, 'Ana Inventada', 'ana.chw1@example.org', 'Hola', true); raise exception 'PRUEBA CHW1 · 2: apagado y entra.'; exception when others then if sqlerrm not like '%ya no está abierto%' then raise; end if; end;
  perform set_config('request.jwt.claims', ella, true); perform public.conta_crm_chat_web_guardar(c, base || jsonb_build_object('id', ch, 'activo', true)); perform set_config('request.jwt.claims', anon, true);
  j := public.conta_crm_chat_web_ver(tk);
  if j ->> 'saludo' <> 'Hola, ¿en qué te ayudamos?' or not (j ->> 'hay_alguien')::boolean or j::text like '%' || yo || '%' then raise exception 'PRUEBA CHW1 · 2: %', j; end if;
  update public.conta_crm_chat_web set horario = '[]' where id = ch;
  if public.conta_crm_chat_web_ver(tk) ->> 'saludo' <> 'Ahora no estamos. Te contestamos mañana.' then raise exception 'PRUEBA CHW1 · 2: fuera de horas saluda igual.'; end if;

  -- 3
  for m in select * from (values ('A', 'ana.chw1@example.org', 'Hola', true, '%tu nombre%'), ('Ana', 'x@', 'Hola', true, '%Revisa el correo%'), ('Ana', '12', 'Hola', true, '%tu correo o tu teléfono%'), ('Ana', '', 'Hola', true, '%tu correo o tu teléfono%'),
      ('Ana', 'ana.chw1@example.org', ' ', true, '%tu mensaje%'), ('Ana', 'ana.chw1@example.org', 'Hola', false, '%Marca que aceptas%')) x(no, co, te, a, e) loop
    begin perform public.conta_crm_chat_web_empezar(tk, m.no, m.co, m.te, m.a); raise exception 'PRUEBA CHW1 · 3: entra %', m; exception when others then if sqlerrm not like m.e then raise; end if; end;
  end loop;
  l1 := public.conta_crm_chat_web_empezar(tk, 'Ana  Inventada', 'Ana.CHW1@example.org', '¿Lleváis autónomos?', true, 'https://ejemplo.test/servicios') ->> 'llave';
  select v.conversacion_id, k.registro_id into cv, reg from public.conta_crm_chat_visita v join public.conta_crm_canal_conversacion k on k.id = v.conversacion_id where v.chat_id = ch;
  if not exists (select 1 from public.conta_crm_registro where id = reg and titulo = 'Ana Inventada' and correo = 'ana.chw1@example.org' and paso_id = p1 and responsable_id = yo and origen = 'chat web')
     or not exists (select 1 from public.conta_crm_canal_conversacion where id = cv and canal = 'web' and estado = 'sin_contestar' and nombre = 'Ana Inventada' and contacto like 'ana.chw1@example.org #%')
     or not exists (select 1 from public.conta_crm_aviso where user_id = yo and objeto = 'conversacion' and objeto_id = cv and texto like 'Ana Inventada escribe por el chat de la web: ¿Lleváis%')
     or exists (select 1 from public.conta_crm_chat_visita where llave = l1) then raise exception 'PRUEBA CHW1 · 3: ficha, conversación, aviso o llave.'; end if;
  update public.conta_crm_registro set paso_id = p2 where id = reg;
  l2 := public.conta_crm_chat_web_empezar(tk, 'Otra Persona', 'ana.chw1@example.org', 'Soy yo otra vez', true) ->> 'llave';
  if (select count(*) from public.conta_crm_canal_conversacion where registro_id = reg and canal = 'web') <> 2 or (select titulo || paso_id from public.conta_crm_registro where id = reg) <> 'Ana Inventada' || p2 then raise exception 'PRUEBA CHW1 · 3: con el mismo correo no va a su ficha, o la cambia.'; end if;

  -- 4
  j := public.conta_crm_chat_web_seguir(l2);
  if jsonb_array_length(j -> 'mensajes') <> 1 or j::text like '%autónomos%' then raise exception 'PRUEBA CHW1 · 4: la segunda visita ve la primera: %', j; end if;
  if public.conta_crm_chat_web_seguir('nada') <> '{"estado": "cerrado"}' or public.conta_crm_chat_web_seguir(null) <> '{"estado": "cerrado"}' then raise exception 'PRUEBA CHW1 · 4: sin llave ve algo.'; end if;
  select count(*) into n from public.conta_crm_aviso where objeto_id = cv;
  j := public.conta_crm_chat_web_seguir(l1, 'Y también nóminas');
  if jsonb_array_length(j -> 'mensajes') <> 2 or (select count(*) from public.conta_crm_aviso where objeto_id = cv) <> n then raise exception 'PRUEBA CHW1 · 4: el segundo mensaje, o avisa dos veces: %', j; end if;

  -- 5
  begin perform public.conta_crm_chat_web_responder(cv, 'Hola'); raise exception 'PRUEBA CHW1 · 5: contesta sin sesión.'; exception when others then if sqlerrm not like '%no es de tu cuenta%' then raise; end if; end;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
  begin perform public.conta_crm_chat_web_responder(cv, 'Hola'); raise exception 'PRUEBA CHW1 · 5: contesta otra cuenta.'; exception when others then if sqlerrm not like '%no es de tu cuenta%' then raise; end if; end;
  if public.conta_crm_chat_web_estado(cv) is not null then raise exception 'PRUEBA CHW1 · 5: otra cuenta ve su estado.'; end if;
  perform set_config('request.jwt.claims', ella, true);
  begin perform public.conta_crm_chat_web_responder(cv, '  '); raise exception 'PRUEBA CHW1 · 5: contesta vacío.'; exception when others then if sqlerrm not like '%Escribe la respuesta%' then raise; end if; end;
  perform public.conta_crm_chat_web_responder(cv, 'Sí, las dos cosas.');
  j := public.conta_crm_chat_web_estado(cv);
  if not (j ->> 'en_linea')::boolean or j ->> 'pagina' <> 'https://ejemplo.test/servicios' or not (j ->> 'por_correo')::boolean then raise exception 'PRUEBA CHW1 · 5: estado %', j; end if;
  if (select estado from public.conta_crm_canal_conversacion where id = cv) <> 'contestada' or not exists (select 1 from public.conta_crm_canal_bandeja(c) b where b.id = cv and b.canal = 'web' and b.ultimo_texto = 'Sí, las dos cosas.') then raise exception 'PRUEBA CHW1 · 5: no queda contestada en la Bandeja.'; end if;
  perform set_config('request.jwt.claims', anon, true);
  perform public.conta_crm_chat_web_seguir(l1, null, false);
  if exists (select 1 from public.conta_crm_canal_mensaje where conversacion_id = cv and estado = 'leido') then raise exception 'PRUEBA CHW1 · 5: leído con el chat cerrado.'; end if;
  j := public.conta_crm_chat_web_seguir(l1) -> 'mensajes' -> 2;
  if j ->> 'texto' <> 'Sí, las dos cosas.' or (j ->> 'mio')::boolean or j ->> 'quien' is null or j ->> 'quien' like '% %' then raise exception 'PRUEBA CHW1 · 5: lo que ve el visitante: %', j; end if;
  if not exists (select 1 from public.conta_crm_canal_mensaje where conversacion_id = cv and direccion = 'salida' and estado = 'leido' and leido_at is not null) then raise exception 'PRUEBA CHW1 · 5: no queda leído.'; end if;

  -- 6
  perform set_config('request.headers', '{"x-forwarded-for": "192.0.2.7"}', true);
  for n in 1..6 loop perform public.conta_crm_chat_web_empezar(tk, 'Visita', 'v' || n || '.chw1@example.org', 'Hola', true); end loop;
  begin perform public.conta_crm_chat_web_empezar(tk, 'Visita', 'v7.chw1@example.org', 'Hola', true); raise exception 'PRUEBA CHW1 · 6: siete desde el mismo sitio.'; exception when others then if sqlerrm not like '%dentro de una hora%' then raise; end if; end;
  select count(*) into n from public.conta_crm_chat_visita;
  perform public.conta_crm_chat_web_empezar(tk, 'Robot', 'r.chw1@example.org', 'Hola', true, null, 'soy un robot');
  if (select count(*) from public.conta_crm_chat_visita) <> n then raise exception 'PRUEBA CHW1 · 6: entra el robot.'; end if;
  for n in 1..18 loop perform public.conta_crm_chat_web_seguir(l1, 'm' || n); end loop;
  begin perform public.conta_crm_chat_web_seguir(l1, 'uno más'); raise exception 'PRUEBA CHW1 · 6: sin límite de mensajes.'; exception when others then if sqlerrm not like '%muy deprisa%' then raise; end if; end;
  update public.conta_crm_chat_visita set visto_at = now() - interval '31 days' where conversacion_id = cv;
  if public.conta_crm_chat_web_seguir(l1) <> '{"estado": "cerrado"}' then raise exception 'PRUEBA CHW1 · 6: sigue abierta al mes.'; end if;
  foreach q in array array['conta_crm_chat_web', 'conta_crm_chat_visita'] loop
    if has_table_privilege('anon', 'public.' || q, 'select') or has_table_privilege('authenticated', 'public.' || q, 'select') then raise exception 'PRUEBA CHW1 · 6: % se lee.', q; end if;
  end loop;
  if has_function_privilege('anon', 'public.conta_crm_chat_web_responder(uuid, text)', 'execute') or has_function_privilege('anon', 'public.conta_crm_chat_web_guardar(uuid, jsonb)', 'execute')
     or has_function_privilege('authenticated', 'public._chw1_entra(uuid, text, uuid)', 'execute') then raise exception 'PRUEBA CHW1 · 6: permisos de más.'; end if;
  raise notice 'PRUEBA CHW1: bien.';
end $$;
rollback;
