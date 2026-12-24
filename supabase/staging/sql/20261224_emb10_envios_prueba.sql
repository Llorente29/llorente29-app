-- supabase/staging/sql/20261224_emb10_envios_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261224T1200 (EMB10). Todo en una transacción con ROLLBACK, con la cuenta A de las semillas (c01a…).
--    1. solo un administrador; se ve quién lo recibe y quién no y por qué, y una dirección, una vez;
--    2. pulsar dos veces no lo manda dos veces; si la lista ha cambiado, no sale; otra cuenta no lo toca;
--    3. sale uno a uno con su nombre, su empresa y su baja, al ritmo pedido; parado no sale; cancelado, tampoco;
--    4. la baja, sin sesión, vale para los siguientes y para los que faltan, y se puede deshacer;
--    5. un envío no da por contestado a quien espera, y una respuesta de una persona sí; sin correo conectado se para solo y dice por qué;
--    6. nadie lee las tablas.
begin;
do $$
declare
  c constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; yo constant uuid := 'c01a0000-0000-4000-8000-0000000000a1'; otro constant uuid := 'c01a0000-0000-4000-8000-0000000000a6';
  em uuid; o uuid; e_id uuid; p1 uuid; p2 uuid; p3 uuid; ella text; j jsonb; base jsonb; ev constant uuid := 'e0b10000-0000-4000-8000-000000000001'; ev2 constant uuid := 'e0b10000-0000-4000-8000-000000000002'; n int; t text; m record; cv uuid; q text;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA EMB10: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  ella := jsonb_build_object('sub', yo, 'role', 'authenticated')::text;
  update public.conta_crm_regla set activa = false where account_id = c;
  select id into em from public.company where account_id = c limit 1;
  delete from public.conta_crm_canal_buzon where account_id = c;
  insert into public.conta_crm_canal_buzon (account_id, user_id, correo, estado, conectado_at) values (c, otro, 'asesora.emb10@example.org', 'conectada', now());
  perform set_config('request.jwt.claims', ella, true);
  o := public.conta_crm_crear_objeto(c, 'prospecto', 'Prospecto', 'Prospectos');
  perform public.conta_crm_crear_embudo(c, 'prospecto', 'emb10', 'Prueba EMB10', '[{"clave": "uno", "nombre": "Uno"}, {"clave": "dos", "nombre": "Dos"}, {"clave": "fin", "nombre": "Fin", "cierre": "ganado"}]');
  select id into e_id from public.conta_crm_embudo where objeto_id = o and clave = 'emb10';
  select id into p1 from public.conta_crm_paso where embudo_id = e_id and clave = 'uno'; select id into p2 from public.conta_crm_paso where embudo_id = e_id and clave = 'dos'; select id into p3 from public.conta_crm_paso where embudo_id = e_id and clave = 'fin';
  insert into public.conta_crm_registro (account_id, objeto_id, embudo_id, paso_id, titulo, correo, responsable_id) values
    (c, o, e_id, p1, 'Ana Inventada', 'Ana.emb10@example.org', otro), (c, o, e_id, p1, 'Beto Inventado', 'beto.emb10@example.org', otro), (c, o, e_id, p2, 'Carla Inventada', 'carla.emb10@example.org', otro),
    (c, o, e_id, p2, 'Dani Sincorreo', null, otro), (c, o, e_id, p2, 'Elsa Malcorreo', 'elsa arroba', otro), (c, o, e_id, p3, 'Fin Cerrado', 'fin.emb10@example.org', otro);
  insert into public.conta_crm_registro (account_id, objeto_id, embudo_id, paso_id, titulo, correo, responsable_id, ultima_actividad_at) values (c, o, e_id, p1, 'Ana Repetida', 'ana.emb10@example.org', otro, now() - interval '9 days');

  -- 1
  perform set_config('request.jwt.claims', jsonb_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
  begin perform public.conta_crm_envio_a_quien(c, '{}'); raise exception 'PRUEBA EMB10 · 1: lo ve cualquiera.'; exception when others then if sqlerrm not like '%Solo un administrador%' then raise; end if; end;
  begin perform public.conta_crm_envios(c); raise exception 'PRUEBA EMB10 · 1: ve los envíos cualquiera.'; exception when others then if sqlerrm not like '%Solo un administrador%' then raise; end if; end;
  perform set_config('request.jwt.claims', ella, true);
  j := public.conta_crm_envio_a_quien(c, jsonb_build_object('embudo_id', e_id));
  select string_agg((x ->> 'nombre') || ':' || coalesce(x ->> 'motivo', 'va'), ', ' order by x ->> 'nombre') into t from jsonb_array_elements(j) x;
  if t <> 'Ana Inventada:va, Ana Repetida:repetido, Beto Inventado:va, Carla Inventada:va, Dani Sincorreo:sin_correo, Elsa Malcorreo:mal_correo' then raise exception 'PRUEBA EMB10 · 1: %', t; end if;
  if jsonb_array_length(public.conta_crm_envio_a_quien(c, jsonb_build_object('embudo_id', e_id, 'pasos', jsonb_build_array(p3)))) <> 1 then raise exception 'PRUEBA EMB10 · 1: el paso de cierre, si se pide, sí.'; end if;
  if jsonb_array_length(public.conta_crm_envio_a_quien(c, jsonb_build_object('embudo_id', e_id, 'responsable_id', yo))) <> 0 then raise exception 'PRUEBA EMB10 · 1: no mira quién la lleva.'; end if;
  if public.conta_crm_envio_a_quien(c, '{}') <> '[]' then raise exception 'PRUEBA EMB10 · 1: sin decir a quién, van todos.'; end if;

  -- 2
  base := jsonb_build_object('id', ev, 'empresa_id', em, 'nombre', 'Campaña', 'asunto', 'Hola, {nombre}', 'texto', 'Buenos días, {nombre}.', 'base', 'https://ejemplo.test', 'por_hora', 60, 'en_horario', false, 'a', jsonb_build_object('embudo_id', e_id), 'cuantos', 3);
  for m in select * from (values (base || '{"asunto": " "}', '%Escribe el asunto%'), (base || '{"texto": ""}', '%Escribe el correo%'), (base || '{"por_hora": 900}', '%ritmo%'), (base || '{"base": "x"}', '%enlace de baja%'), (base || '{"cuantos": 7}', '%lista ha cambiado%'),
      (base || jsonb_build_object('empresa_id', gen_random_uuid()), '%qué empresa%'), (base || '{"a": {}}', '%No queda nadie%')) x(d, e) loop
    begin perform public.conta_crm_envio_mandar(c, m.d); raise exception 'PRUEBA EMB10 · 2: entra %', m.d; exception when others then if sqlerrm not like m.e then raise; end if; end;
  end loop;
  if exists (select 1 from public.conta_crm_envio where id = ev) then raise exception 'PRUEBA EMB10 · 2: ha quedado a medias.'; end if;
  if (public.conta_crm_envio_mandar(c, base) ->> 'van')::int <> 3 or not (public.conta_crm_envio_mandar(c, base) ->> 'repetido')::boolean then raise exception 'PRUEBA EMB10 · 2: no van 3, o va dos veces.'; end if;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
  begin perform public.conta_crm_envio_accion(ev, 'parar'); raise exception 'PRUEBA EMB10 · 2: lo para cualquiera.'; exception when others then if sqlerrm not like '%no eres administrador%' then raise; end if; end;

  -- 5a · Ana ha escrito y espera.
  insert into public.conta_crm_canal_conversacion (account_id, canal, contacto, registro_id, responsable, estado, ultima_entrada_at)
    select c, 'correo', 'ana.emb10@example.org', r.id, otro, 'sin_contestar', now() - interval '1 hour' from public.conta_crm_registro r where r.titulo = 'Ana Inventada' and r.embudo_id = e_id returning id into cv;

  -- 3
  perform set_config('request.jwt.claims', ella, true);
  perform public.conta_crm_envio_accion(ev, 'parar');
  perform set_config('request.jwt.claims', '', true);
  if public.conta_crm_envio_minuto() <> 0 then raise exception 'PRUEBA EMB10 · 3: parado, sale.'; end if;
  perform set_config('request.jwt.claims', ella, true); perform public.conta_crm_envio_accion(ev, 'seguir'); perform set_config('request.jwt.claims', '', true);
  if public.conta_crm_envio_minuto() <> 1 then raise exception 'PRUEBA EMB10 · 3: a 60 por hora es uno por minuto.'; end if;
  select k.*, d.token into m from public.conta_crm_envio_destino d join public.conta_crm_canal_mensaje k on k.id = d.mensaje_id where d.envio_id = ev;
  if m.asunto <> 'Hola, Ana Inventada' or m.texto not like 'Buenos días, Ana Inventada.%--%https://ejemplo.test/baja.html?t=' || m.token or m.origen <> 'envio' or m.conversacion_id <> cv then raise exception 'PRUEBA EMB10 · 3: sale %', to_jsonb(m); end if;
  if (public.conta_crm_envio_baja(m.token) ->> 'correo') <> 'an···@example.org' then raise exception 'PRUEBA EMB10 · 4: enseña el correo entero.'; end if;

  -- 5b · Sale: Ana sigue esperando. Le contesta una persona: ya no.
  perform public.conta_crm_canal_correo_resultado(m.id, 'prov-emb10-1', 'hilo-emb10');
  if (select estado from public.conta_crm_canal_conversacion where id = cv) <> 'sin_contestar' then raise exception 'PRUEBA EMB10 · 5: un envío la da por contestada.'; end if;
  insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, tipo, texto, estado, origen) values (c, cv, 'salida', 'correo', 'Te contesto', 'enviando', 'persona') returning id into m.id;
  perform public.conta_crm_canal_correo_resultado(m.id, 'prov-emb10-2', 'hilo-emb10');
  if (select estado from public.conta_crm_canal_conversacion where id = cv) <> 'contestada' then raise exception 'PRUEBA EMB10 · 5: contestada por una persona, sigue esperando.'; end if;

  -- 4 · Beto pide la baja antes de que le toque.
  perform set_config('request.jwt.claims', '{"role": "anon"}', true);
  select token into t from public.conta_crm_envio_destino where envio_id = ev and nombre = 'Beto Inventado';
  if public.conta_crm_envio_baja(repeat('0', 32)) <> '{"estado": "no_existe"}' or public.conta_crm_envio_baja(t) ->> 'estado' <> 'alta' or public.conta_crm_envio_baja(t, 'baja') ->> 'estado' <> 'baja' then raise exception 'PRUEBA EMB10 · 4: la baja.'; end if;
  perform set_config('request.jwt.claims', '', true);
  perform public.conta_crm_envio_minuto(); perform public.conta_crm_envio_minuto();
  select string_agg(estado, ',' order by nombre) into q from public.conta_crm_envio_destino where envio_id = ev;
  if q <> 'mandado,saltado,mandado' or (select estado from public.conta_crm_envio where id = ev) <> 'terminado' then raise exception 'PRUEBA EMB10 · 4: %', q; end if;
  perform set_config('request.jwt.claims', ella, true);
  j := public.conta_crm_envios(c) -> 'envios' -> 0;
  if (j ->> 'cuantos')::int <> 3 or (j ->> 'enviados')::int <> 1 or (j ->> 'faltan')::int <> 1 or (j ->> 'bajas')::int <> 1 or (j ->> 'contestados')::int <> 0 then raise exception 'PRUEBA EMB10 · 4: cuenta %', j; end if;
  insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, tipo, texto, estado, momento_at) values (c, cv, 'entrada', 'correo', 'Gracias', 'recibido', now() + interval '1 second');
  if (public.conta_crm_envios(c) -> 'envios' -> 0 ->> 'contestados')::int <> 1 or jsonb_array_length(public.conta_crm_envio_detalle(ev) -> 'destinos') <> 3 then raise exception 'PRUEBA EMB10 · 4: no ve la respuesta.'; end if;
  if not exists (select 1 from jsonb_array_elements(public.conta_crm_envio_a_quien(c, jsonb_build_object('embudo_id', e_id))) x where x ->> 'nombre' = 'Beto Inventado' and x ->> 'motivo' = 'baja') then raise exception 'PRUEBA EMB10 · 4: la baja no vale para el siguiente.'; end if;
  begin perform public.conta_crm_envio_accion(ev, 'seguir'); raise exception 'PRUEBA EMB10 · 3: sigue uno acabado.'; exception when others then if sqlerrm not like '%ya ha acabado%' then raise; end if; end;
  if public.conta_crm_envio_baja(t, 'volver') ->> 'estado' <> 'alta' then raise exception 'PRUEBA EMB10 · 4: no se puede volver.'; end if;

  -- 5c · Sin correo conectado se para y lo dice; cancelado, los que faltan no salen. Quitando a mano, no va.
  perform public.conta_crm_envio_mandar(c, (base - 'cuantos') || jsonb_build_object('id', ev2, 'quitados', (select jsonb_agg(id) from public.conta_crm_registro where embudo_id = e_id and titulo = 'Carla Inventada')));
  if (select count(*) from public.conta_crm_envio_destino where envio_id = ev2) <> 2 then raise exception 'PRUEBA EMB10 · 2: va quien se ha quitado.'; end if;
  update public.conta_crm_canal_buzon set estado = 'reconectar' where account_id = c;
  perform set_config('request.jwt.claims', '', true); perform public.conta_crm_envio_minuto(); perform set_config('request.jwt.claims', ella, true);
  if not exists (select 1 from public.conta_crm_envio where id = ev2 and estado = 'parado' and porque like '%correo conectado%') then raise exception 'PRUEBA EMB10 · 5: no se para sin correo.'; end if;
  if public.conta_crm_envio_accion(ev2, 'cancelar') <> 'cancelado' then raise exception 'PRUEBA EMB10 · 3: no cancela.'; end if;
  if exists (select 1 from public.conta_crm_envio_destino where envio_id = ev2 and estado = 'pendiente') then raise exception 'PRUEBA EMB10 · 3: cancelar.'; end if;
  begin perform public.conta_crm_envio_mandar(c, base || jsonb_build_object('id', gen_random_uuid())); raise exception 'PRUEBA EMB10 · 5: se pone en marcha sin correo.'; exception when others then if sqlerrm not like '%ningún correo conectado%' then raise; end if; end;
  if public._emb10_en_horario('2026-12-19 12:00+01') or public._emb10_en_horario('2026-12-21 20:00+01') or not public._emb10_en_horario('2026-12-21 09:00+01') or not public._emb10_en_horario('2026-07-01 19:59+02') then raise exception 'PRUEBA EMB10 · 3: el horario.'; end if;

  -- 6
  for q in select unnest(array['conta_crm_envio', 'conta_crm_envio_destino', 'conta_crm_no_escribir']) loop
    if has_table_privilege('anon', 'public.' || q, 'select') or has_table_privilege('authenticated', 'public.' || q, 'select') then raise exception 'PRUEBA EMB10 · 6: % se lee.', q; end if;
  end loop;
  if has_function_privilege('authenticated', 'public.conta_crm_envio_minuto()', 'execute') or has_function_privilege('anon', 'public.conta_crm_envio_mandar(uuid, jsonb)', 'execute') then raise exception 'PRUEBA EMB10 · 6: lo pone en marcha cualquiera.'; end if;
  raise notice 'PRUEBA EMB10: bien.';
end $$;
rollback;
