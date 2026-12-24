-- supabase/staging/sql/20261224_emb8_formularios_y_repetir_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261224T1000 (EMB8). Todo en una transacción con ROLLBACK, con la cuenta A de las semillas (c01a…).
--    1. solo un administrador guarda un formulario, y solo con el nombre y cómo contestar; otra cuenta no lo ve;
--    2. la página lo lee sin sesión, sin precios y sin nada de ninguna ficha; no se envía a medias, sin aceptar ni con un dato mal puesto;
--    3. por el enlace de cualquiera nace la ficha en su paso, con historial y aviso; al repetir va a la misma, sin pisar lo que ya estaba;
--    4. por el enlace de una ficha, va a ella y sus datos mandan; no retrocede; apagado no deja; un robot no guarda nada; hay tope;
--    5. el correo se repite por el reloj, con su asunto y su enlace, y se para en cuanto contesta;
--    6. con los mensajes apagados no sale nada; el tope por hora cuenta; nadie lee las tablas.
-- Las tres del motor que cambian: _conta_crm_regla_antes (5: no deja guardar un mensaje que pide un formulario sin decir cuál), _conta_crm_hacer
-- (5 y 6: manda con su asunto y su enlace, y respeta el interruptor y el tope) y _conta_crm_ejecutar (5: repite por el reloj y para al contestar).
begin;
do $$
declare
  c constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; yo constant uuid := 'c01a0000-0000-4000-8000-0000000000a1'; otro constant uuid := 'c01a0000-0000-4000-8000-0000000000a6';
  em uuid; o uuid; em_id uuid; p1 uuid; p2 uuid; p3 uuid; f uuid; t text; r uuid; r2 uuid; j jsonb; base jsonb; ella text; anon constant text := '{"role": "anon"}'; enl text; reg uuid; ej uuid; n int; m record; ok constant jsonb := '{"titulo": "Persona Inventada", "telefono": "600 000 001", "correo": "Persona.EMB8@example.org", "datos.emb8_tipo": "renta", "datos.emb8_socios": "3"}';
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA EMB8: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  ella := jsonb_build_object('sub', yo, 'role', 'authenticated')::text;
  update public.conta_crm_regla set activa = false where account_id = c;
  update public.conta_crm_evento set procesado_at = now() where procesado_at is null;
  select id into em from public.company where account_id = c limit 1;
  delete from public.conta_crm_canal_buzon where account_id = c;
  insert into public.conta_crm_canal_buzon (account_id, user_id, correo, estado, conectado_at) values (c, otro, 'asesora.emb8@example.org', 'conectada', now());
  o := public.conta_crm_crear_objeto(c, 'prospecto', 'Prospecto', 'Prospectos');
  perform public.conta_crm_crear_embudo(c, 'prospecto', 'emb8', 'Prueba EMB8', '[{"clave": "uno", "nombre": "Uno"}, {"clave": "dos", "nombre": "Dos"}, {"clave": "tres", "nombre": "Tres"}, {"clave": "fin", "nombre": "Fin", "cierre": "ganado"}]');
  select id into em_id from public.conta_crm_embudo where objeto_id = o and clave = 'emb8';
  select id into p1 from public.conta_crm_paso where embudo_id = em_id and clave = 'uno'; select id into p2 from public.conta_crm_paso where embudo_id = em_id and clave = 'dos'; select id into p3 from public.conta_crm_paso where embudo_id = em_id and clave = 'tres';
  insert into public.conta_crm_atributo (account_id, objeto_id, clave, nombre, tipo, opciones) values (c, o, 'emb8_tipo', 'Servicio', 'lista', '{"opciones": [{"clave": "renta", "nombre": "Renta", "precio": 78.65}, {"clave": "sociedad", "nombre": "Sociedad"}, {"clave": "vieja", "nombre": "Retirada", "fuera": true}]}'), (c, o, 'emb8_socios', 'Socios', 'numero', '{}');

  -- 1
  base := jsonb_build_object('nombre', 'Alta', 'titulo', 'Cuéntanos', 'gracias', 'Te llamamos.', 'empresa_id', em, 'embudo_id', em_id, 'paso_id', p2, 'responsable_id', otro, 'campos',
    '[{"campo": "titulo", "etiqueta": "Tu nombre"}, {"campo": "telefono", "etiqueta": "Tu teléfono"}, {"campo": "correo", "etiqueta": "Tu correo", "obligatorio": true}, {"campo": "datos.emb8_tipo", "etiqueta": "Qué necesitas", "obligatorio": true}, {"campo": "datos.emb8_socios", "etiqueta": "Cuántos socios"}, {"campo": "mensaje", "etiqueta": "Algo más"}]'::jsonb);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
  begin perform public.conta_crm_formulario_guardar(c, base); raise exception 'PRUEBA EMB8 · 1: lo guarda cualquiera.'; exception when others then if sqlerrm not like '%Solo un administrador%' then raise; end if; end;
  begin perform public.conta_crm_formularios(c); raise exception 'PRUEBA EMB8 · 1: lo ve otra cuenta.'; exception when others then if sqlerrm not like '%no es la tuya%' then raise; end if; end;
  perform set_config('request.jwt.claims', ella, true);
  begin perform public.conta_crm_formulario_guardar(c, base || '{"campos": [{"campo": "titulo", "etiqueta": "Nombre"}]}'); raise exception 'PRUEBA EMB8 · 1: vale sin correo ni teléfono.'; exception when others then if sqlerrm not like '%sin eso no se sabe%' then raise; end if; end;
  begin perform public.conta_crm_formulario_guardar(c, base || jsonb_build_object('campos', (base -> 'campos') || '[{"campo": "datos.no_existe", "etiqueta": "X"}]'::jsonb)); raise exception 'PRUEBA EMB8 · 1: pregunta un dato que no hay.'; exception when others then if sqlerrm not like '%ya no está en la ficha%' then raise; end if; end;
  f := public.conta_crm_formulario_guardar(c, base);
  t := (select x ->> 'token' from jsonb_array_elements(public.conta_crm_formularios(c)) x where x ->> 'id' = f::text);

  -- 2
  perform set_config('request.jwt.claims', anon, true);
  j := public.conta_crm_formulario_ver(t);
  if j ->> 'estado' <> 'abierto' or jsonb_array_length(j -> 'campos') <> 6 or j::text like '%78.65%' or j::text like '%responsable%' or j::text like '%Retirada%' or j::text not like '%Sociedad%' then raise exception 'PRUEBA EMB8 · 2: %', j; end if;
  if public.conta_crm_formulario_ver(repeat('0', 32)) ->> 'estado' <> 'no_existe' or public.conta_crm_formulario_ver(t, 'x') ->> 'estado' <> 'no_existe' then raise exception 'PRUEBA EMB8 · 2: abre lo que no es.'; end if;
  for m in select * from (values (ok - 'titulo', '%Falta contestar: Tu nombre%'), (ok - 'datos.emb8_tipo', '%Falta contestar: Qué necesitas%'), (ok || '{"correo": "nada"}', '%Revisa el correo%'), (ok || '{"telefono": "12"}', '%Revisa el teléfono%'),
      (ok || '{"datos.emb8_tipo": "otra"}', '%Elige una de las opciones%'), (ok || '{"datos.emb8_tipo": "vieja"}', '%Elige una de las opciones%'), (ok || '{"datos.emb8_socios": "tres"}', '%Tiene que ser un número%'), (ok || '{"datos.emb8_tipo": {"a": 1}}', '%Revisa esto%')) v(d, e) loop
    begin perform public.conta_crm_formulario_enviar(t, m.d, true); raise exception 'PRUEBA EMB8 · 2: entra %', m.d; exception when others then if sqlerrm not like m.e then raise; end if; end;
  end loop;
  begin perform public.conta_crm_formulario_enviar(t, ok, false); raise exception 'PRUEBA EMB8 · 2: entra sin aceptar.'; exception when others then if sqlerrm not like '%Marca que aceptas%' then raise; end if; end;
  if exists (select 1 from public.conta_crm_formulario_envio where formulario_id = f) then raise exception 'PRUEBA EMB8 · 2: ha guardado algo.'; end if;

  -- 3
  if public.conta_crm_formulario_enviar(t, ok || '{"datos.colado": "x", "importe": "9"}', true) <> '{"gracias": "Te llamamos."}' then raise exception 'PRUEBA EMB8 · 3: contesta otra cosa.'; end if;
  select id into r from public.conta_crm_registro where embudo_id = em_id;
  if not exists (select 1 from public.conta_crm_registro where id = r and paso_id = p2 and telefono = '+34600000001' and correo = 'persona.emb8@example.org' and responsable_id = otro and origen = 'formulario' and importe is null
      and datos = '{"emb8_tipo": "renta", "emb8_socios": 3}') then raise exception 'PRUEBA EMB8 · 3: la ficha: %', (select to_jsonb(x) from public.conta_crm_registro x where id = r); end if;
  if not exists (select 1 from public.conta_crm_actividad where registro_id = r and origen = 'formulario' and datos -> 'respuestas' @> '[{"pregunta": "Qué necesitas", "dice": "Renta"}]')
     or not exists (select 1 from public.conta_crm_aviso where registro_id = r and user_id = otro and texto like '%ficha nueva%') then raise exception 'PRUEBA EMB8 · 3: sin historial o sin aviso.'; end if;
  update public.conta_crm_registro set paso_id = p1 where id = r;
  perform public.conta_crm_formulario_enviar(t, '{"titulo": "Otra Persona", "correo": "persona.emb8@example.org", "telefono": "600000009", "datos.emb8_tipo": "sociedad"}', true);
  if (select count(*) from public.conta_crm_registro where embudo_id = em_id) <> 1 then raise exception 'PRUEBA EMB8 · 3: hace otra ficha.'; end if;
  if not exists (select 1 from public.conta_crm_registro where id = r and paso_id = p2 and titulo = 'Persona Inventada' and telefono = '+34600000001' and datos ->> 'emb8_tipo' = 'renta') then raise exception 'PRUEBA EMB8 · 3: ha pisado lo que había, o no ha pasado de paso.'; end if;

  -- 4
  perform set_config('request.jwt.claims', ella, true);
  enl := public.conta_crm_formulario_para(f, r);
  if enl !~ ('^/formulario\.html\?t=' || t || '&f=[0-9a-f]{32}$') or enl <> public.conta_crm_formulario_para(f, r) then raise exception 'PRUEBA EMB8 · 4: el enlace: %', enl; end if;
  update public.conta_crm_registro set paso_id = p3 where id = r;
  perform set_config('request.jwt.claims', anon, true);
  if public.conta_crm_formulario_ver(t, right(enl, 32))::text ~* 'inventada|600000' then raise exception 'PRUEBA EMB8 · 4: enseña datos de la ficha.'; end if;
  perform public.conta_crm_formulario_enviar(t, '{"titulo": "Persona Inventada", "correo": "nuevo.emb8@example.org", "datos.emb8_tipo": "sociedad"}', true, right(enl, 32));
  if not exists (select 1 from public.conta_crm_registro where id = r and paso_id = p3 and correo = 'persona.emb8@example.org' and datos ->> 'emb8_tipo' = 'sociedad') then raise exception 'PRUEBA EMB8 · 4: retrocede, o no ha guardado lo suyo.'; end if;
  select count(*) into n from public.conta_crm_formulario_envio where formulario_id = f;
  perform public.conta_crm_formulario_enviar(t, ok, true, null, 'soy un robot');
  if (select count(*) from public.conta_crm_formulario_envio where formulario_id = f) <> n then raise exception 'PRUEBA EMB8 · 4: guarda lo de un robot.'; end if;
  perform set_config('request.headers', '{"x-forwarded-for": "203.0.113.7"}', true);
  for n in 1..10 loop perform public.conta_crm_formulario_enviar(t, ok, true); end loop;
  begin perform public.conta_crm_formulario_enviar(t, ok, true); raise exception 'PRUEBA EMB8 · 4: no hay tope.'; exception when others then if sqlerrm not like '%no podemos recibir más%' then raise; end if; end;
  perform set_config('request.headers', '', true);
  perform set_config('request.jwt.claims', ella, true);
  perform public.conta_crm_formulario_guardar(c, base || jsonb_build_object('id', f, 'activo', false));
  begin perform public.conta_crm_formulario_enviar(t, ok, true); raise exception 'PRUEBA EMB8 · 4: apagado, entra.'; exception when others then if sqlerrm not like '%ya no está abierto%' then raise; end if; end;
  if public.conta_crm_formulario_ver(t) ->> 'estado' <> 'cerrado' then raise exception 'PRUEBA EMB8 · 4: apagado, se ve.'; end if;
  perform public.conta_crm_formulario_guardar(c, base || jsonb_build_object('id', f, 'activo', true));

  -- 5 · Al entrar en «Uno»: correo, y otros dos cada 4 días, hasta que conteste.
  begin insert into public.conta_crm_regla (account_id, objeto_id, nombre, disparador, acciones) values (c, o, 'X', jsonb_build_object('tipo', 'entra_paso', 'paso_id', p1), '[{"tipo": "mandar_mensaje", "canal": "correo", "texto": "Hola {formulario}"}]');
    raise exception 'PRUEBA EMB8 · 5: vale sin decir qué formulario.'; exception when others then if sqlerrm not like '%qué formulario%' then raise; end if; end;
  j := jsonb_build_object('tipo', 'mandar_mensaje', 'canal', 'correo', 'asunto', 'Faltan tus datos, {nombre}', 'texto', E'Hola:\n{formulario}', 'formulario_id', f, 'base', 'https://app.sumied.com');
  insert into public.conta_crm_regla (account_id, objeto_id, nombre, disparador, acciones, activa) values (c, o, 'Pedir datos', jsonb_build_object('tipo', 'entra_paso', 'paso_id', p1, 'solo_si_sigue', true, 'hasta_que_conteste', true),
    jsonb_build_array(j, '{"tipo": "esperar", "dias": 4}'::jsonb, j, '{"tipo": "esperar", "dias": 4}'::jsonb, j), true) returning id into reg;
  insert into public.conta_crm_ajuste (account_id, mensajes_encendido) values (c, false) on conflict (account_id) do update set mensajes_encendido = false, pausadas = false, tope_mensajes_hora = 60;
  perform set_config('request.jwt.claims', '', true);  -- el reloj: sin sesión
  r2 := public.conta_crm_crear_registro(c, 'prospecto', jsonb_build_object('titulo', 'Empresa Inventada', 'correo', 'empresa.emb8@example.org', 'embudo', 'emb8', 'paso', 'uno', 'responsable_id', otro));
  perform public.conta_crm_trabajar();
  select id into ej from public.conta_crm_ejecucion where regla_id = reg and registro_id = r2;
  if not exists (select 1 from public.conta_crm_ejecucion where id = ej and estado = 'esperando' and rastro::text like '%apagados%') or exists (select 1 from public.conta_crm_canal_mensaje where account_id = c and origen = 'automatizacion') then
    raise exception 'PRUEBA EMB8 · 6: con los mensajes apagados: %', (select to_jsonb(x) from public.conta_crm_ejecucion x where id = ej); end if;
  update public.conta_crm_ajuste set mensajes_encendido = true where account_id = c;
  update public.conta_crm_ejecucion set estado = 'pendiente', paso = 0, despertar_at = now(), creado_at = now() - interval '1 minute' where id = ej;
  perform public.conta_crm_trabajar();
  select * into m from public.conta_crm_canal_mensaje where account_id = c and origen = 'automatizacion';
  if m.id is null then raise exception 'PRUEBA EMB8 · 5: no sale: %', (select to_jsonb(x) from public.conta_crm_ejecucion x where id = ej); end if;
  if m.texto !~ 'https://app\.sumied\.com/formulario\.html\?t=[0-9a-f]{32}&f=[0-9a-f]{32}' or m.asunto not like '%Empresa Inventada%' or m.estado <> 'pendiente' then raise exception 'PRUEBA EMB8 · 5: sale mal: %', to_jsonb(m); end if;
  update public.conta_crm_ejecucion set despertar_at = now() where id = ej;
  perform public.conta_crm_trabajar();
  if (select count(*) from public.conta_crm_canal_mensaje where account_id = c and origen = 'automatizacion') <> 2 then raise exception 'PRUEBA EMB8 · 5: no se repite: %', (select to_jsonb(x) from public.conta_crm_ejecucion x where id = ej); end if;
  -- El tope por hora.
  update public.conta_crm_ajuste set tope_mensajes_hora = 2 where account_id = c;
  update public.conta_crm_ejecucion set despertar_at = now() where id = ej;
  perform public.conta_crm_trabajar();
  if not exists (select 1 from public.conta_crm_ejecucion where id = ej and error like '%Tope de 2%') then raise exception 'PRUEBA EMB8 · 6: el tope no cuenta.'; end if;
  update public.conta_crm_ajuste set tope_mensajes_hora = 60 where account_id = c;
  -- Contesta por su enlace: no se le escribe más.
  perform set_config('request.jwt.claims', anon, true);
  perform public.conta_crm_formulario_enviar(t, '{"titulo": "Empresa Inventada", "correo": "empresa.emb8@example.org", "datos.emb8_tipo": "renta"}', true, right(m.texto, 32));
  perform set_config('request.jwt.claims', '', true);
  update public.conta_crm_registro set paso_id = p1 where id = r2;  -- aunque siga en el paso
  update public.conta_crm_ejecucion set despertar_at = now() where id = ej;
  perform public.conta_crm_trabajar();
  if not exists (select 1 from public.conta_crm_ejecucion where id = ej and estado = 'cancelada' and error = 'Ya ha contestado.') then raise exception 'PRUEBA EMB8 · 5: sigue escribiendo: %', (select to_jsonb(x) from public.conta_crm_ejecucion x where id = ej); end if;
  perform set_config('request.jwt.claims', ella, true);
  begin perform public.conta_crm_formulario_guardar(c, jsonb_build_object('id', f, 'quitar', true)); raise exception 'PRUEBA EMB8 · 5: se quita uno en uso.'; exception when others then if sqlerrm not like '%automatización encendida%' then raise; end if; end;
  update public.conta_crm_regla set activa = false where id = reg;
  perform public.conta_crm_formulario_guardar(c, jsonb_build_object('id', f, 'quitar', true));
  if public.conta_crm_formulario_ver(t) ->> 'estado' <> 'no_existe' then raise exception 'PRUEBA EMB8 · 5: quitado, se abre.'; end if;

  -- 6
  if has_table_privilege('authenticated', 'public.conta_crm_formulario', 'select') or has_table_privilege('anon', 'public.conta_crm_formulario_envio', 'select') or has_table_privilege('authenticated', 'public.conta_crm_formulario_enlace', 'select')
     or has_function_privilege('anon', 'public.conta_crm_formularios(uuid)', 'execute') or has_function_privilege('authenticated', 'public._emb8_enlace(uuid, uuid)', 'execute') then raise exception 'PRUEBA EMB8 · 6: permisos de más.'; end if;
  raise notice 'PRUEBA EMB8: bien.';
end $$;
rollback;
