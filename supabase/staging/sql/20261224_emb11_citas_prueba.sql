-- supabase/staging/sql/20261224_emb11_citas_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261224T1210 (EMB11). Todo en una transacción con ROLLBACK, con la cuenta A de las semillas (c01a…).
--    1. solo un administrador hace una agenda, y solo si está bien; otra cuenta no la ve;
--    2. los huecos: en su horario, ni en festivo, ni ocupada, ni de vacaciones, ni con otra cita (contando el margen);
--    3. reservar sin sesión: ficha, cita, tarea, aviso y correo; el mismo hueco no se da dos veces; con quien ya lo lleva;
--    4. el cliente la cambia y la anula: el hueco vuelve; lo pasado, no;
--    5. el despacho pone, avisa de que está ocupada, cambia y anula; quien no puede, no;
--    6. el calendario: solo Google, Outlook o iCloud; no devuelve el enlace; lo leído ocupa; su enlace da sus citas;
--    7. el recordatorio, una vez; y nadie lee las tablas.
begin;
do $$
declare
  c constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; yo constant uuid := 'c01a0000-0000-4000-8000-0000000000a1'; otro constant uuid := 'c01a0000-0000-4000-8000-0000000000a6'; anon constant text := '{"role": "anon"}';
  em uuid; o uuid; e_id uuid; p1 uuid; p2 uuid; ag uuid; tk text; ella text; j jsonb; base jsonb; dia date; h1 timestamptz; h2 timestamptz; m record; t text; ci uuid; reg uuid; q text; n int;
  ok constant jsonb := '{"nombre": "Ana Inventada", "correo": "Ana.emb11@example.org", "telefono": "600 000 011", "nota": "Una duda"}';
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA EMB11: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  ella := jsonb_build_object('sub', yo, 'role', 'authenticated')::text;
  update public.conta_crm_regla set activa = false where account_id = c;
  delete from public.conta_crm_horario where account_id = c; delete from public.conta_crm_horario_cuenta where account_id = c; update public.conta_crm_ausencia set quitada_at = now() where account_id = c and quitada_at is null;
  select id into em from public.company where account_id = c limit 1;
  delete from public.conta_crm_canal_buzon where account_id = c;
  insert into public.conta_crm_canal_buzon (account_id, user_id, correo, estado, conectado_at, compartido) values (c, yo, 'despacho.emb11@example.org', 'conectada', now(), true);
  perform set_config('request.jwt.claims', ella, true);
  o := public.conta_crm_crear_objeto(c, 'prospecto', 'Prospecto', 'Prospectos');
  perform public.conta_crm_crear_embudo(c, 'prospecto', 'emb11', 'Prueba EMB11', '[{"clave": "uno", "nombre": "Uno"}, {"clave": "dos", "nombre": "Dos"}, {"clave": "fin", "nombre": "Fin", "cierre": "ganado"}]');
  select id into e_id from public.conta_crm_embudo where objeto_id = o and clave = 'emb11';
  select id into p1 from public.conta_crm_paso where embudo_id = e_id and clave = 'uno'; select id into p2 from public.conta_crm_paso where embudo_id = e_id and clave = 'dos';
  -- Un miércoles sin fiesta de dentro de unas dos semanas, y todos los días en la agenda.
  select x::date into dia from generate_series(current_date + 10, current_date + 40, interval '1 day') x where extract(isodow from x) = 3 and not exists (select 1 from public.tax_holiday h where h.day = x::date) limit 1;
  h1 := (dia + time '09:00') at time zone 'Europe/Madrid'; h2 := (dia + time '10:20') at time zone 'Europe/Madrid';

  -- 1
  base := jsonb_build_object('empresa_id', em, 'embudo_id', e_id, 'paso_id', p2, 'nombre', 'Consulta', 'titulo', 'Reserva tu consulta', 'minutos', 30, 'margen', 10, 'antelacion_horas', 12, 'dias_vista', 45, 'sitio', 'llamada',
    'personas', jsonb_build_array(yo, otro), 'horario', '[{"dia": 3, "desde": "09:00", "hasta": "11:00"}]'::jsonb, 'base', 'https://ejemplo.test');
  for m in select * from (values (base || '{"minutos": 5}', '%dura entre%'), (base || '{"personas": []}', '%con quién%'), (base || '{"horario": []}', '%al menos un día%'), (base || '{"sitio": "video"}', '%enlace de la videollamada%'),
      (base || '{"horario": [{"dia": 3, "desde": "09:00", "hasta": "09:20"}]}', '%no cabe%'), (base || '{"horario": [{"dia": 3, "desde": "09:00", "hasta": "11:00"}, {"dia": 3, "desde": "10:00", "hasta": "12:00"}]}', '%se pisan%'),
      (base || '{"horario": [{"dia": 3, "desde": "9", "hasta": "11:00"}]}', '%Revisa las horas%'), (base || jsonb_build_object('personas', jsonb_build_array(gen_random_uuid())), '%de esta cuenta%')) x(d, e) loop
    begin perform public.conta_crm_agenda_guardar(c, m.d); raise exception 'PRUEBA EMB11 · 1: entra %', m.d; exception when others then if sqlerrm not like m.e then raise; end if; end;
  end loop;
  ag := public.conta_crm_agenda_guardar(c, base); tk := public.conta_crm_agendas(c) -> 0 ->> 'token';
  perform set_config('request.jwt.claims', jsonb_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
  begin perform public.conta_crm_agenda_guardar(c, base); raise exception 'PRUEBA EMB11 · 1: la hace cualquiera.'; exception when others then if sqlerrm not like '%Solo un administrador%' then raise; end if; end;
  begin perform public.conta_crm_agendas(c); raise exception 'PRUEBA EMB11 · 1: la ve otra cuenta.'; exception when others then if sqlerrm not like '%no es la tuya%' then raise; end if; end;

  -- 2 · De 9 a 11, cada 40 minutos: 9:00, 9:40 y 10:20.
  perform set_config('request.jwt.claims', anon, true);
  j := public.conta_crm_cita_ver(tk);
  select count(*) into n from jsonb_array_elements_text(j -> 'huecos') x where (x::timestamptz at time zone 'Europe/Madrid')::date = dia;
  if j ->> 'estado' <> 'abierta' or n <> 3 or j::text like '%' || yo || '%' or not j -> 'huecos' ? (select x from jsonb_array_elements_text(j -> 'huecos') x where x::timestamptz = h1) then raise exception 'PRUEBA EMB11 · 2: % huecos en %.', n, j; end if;
  if public.conta_crm_cita_ver(repeat('0', 32)) ->> 'estado' <> 'no_existe' or public.conta_crm_cita_ver(null, 'x') ->> 'estado' <> 'no_existe' then raise exception 'PRUEBA EMB11 · 2: abre lo que no es.'; end if;
  insert into public.conta_crm_ausencia (account_id, user_id, tipo, desde, hasta) values (c, otro, 'vacaciones', dia, dia);
  insert into public.conta_crm_calendario (account_id, user_id, url) values (c, yo, 'https://calendar.google.com/calendar/ical/x/basic.ics') on conflict (account_id, user_id) do update set url = excluded.url;
  perform public.conta_crm_calendario_leido(c, yo, 'https://calendar.google.com/calendar/ical/x/basic.ics', jsonb_build_array(jsonb_build_array(h1 + interval '5 minutes', h1 + interval '15 minutes')));
  select string_agg(to_char(x.desde at time zone 'Europe/Madrid', 'HH24:MI'), ',' order by x.desde) into t from public._emb11_huecos(ag) x where (x.desde at time zone 'Europe/Madrid')::date = dia;
  if t is distinct from '09:40,10:20' then raise exception 'PRUEBA EMB11 · 2: con vacaciones y ocupada, %.', t; end if;
  update public.conta_crm_ausencia set user_id = null, tipo = 'otra' where account_id = c and user_id = otro and quitada_at is null;
  if exists (select 1 from public._emb11_huecos(ag) x where (x.desde at time zone 'Europe/Madrid')::date = dia) then raise exception 'PRUEBA EMB11 · 2: despacho cerrado y da hueco.'; end if;
  update public.conta_crm_ausencia set user_id = otro, tipo = 'vacaciones' where account_id = c and user_id is null and quitada_at is null and desde = dia;
  delete from public.conta_crm_ocupado where account_id = c;

  -- 3
  for m in select * from (values (ok - 'nombre', true, '%tu nombre%'), (ok || '{"correo": "x"}', true, '%tu correo%'), (ok - 'telefono', true, '%al que te llamamos%'), (ok || '{"telefono": "12"}', true, '%tu teléfono%'), (ok, false, '%Marca que aceptas%')) x(d, a, e) loop
    begin perform public.conta_crm_cita_reservar(tk, h1, m.d, m.a); raise exception 'PRUEBA EMB11 · 3: entra %', m.d; exception when others then if sqlerrm not like m.e then raise; end if; end;
  end loop;
  begin perform public.conta_crm_cita_reservar(tk, h1 + interval '7 minutes', ok, true); raise exception 'PRUEBA EMB11 · 3: a una hora que no hay.'; exception when others then if sqlerrm not like '%acaba de ocupar%' then raise; end if; end;
  j := public.conta_crm_cita_reservar(tk, h1, ok, true);
  select * into m from public.conta_crm_cita where token = j ->> 'cita'; ci := m.id; reg := m.registro_id;
  if m.user_id <> yo or m.hasta <> h1 + interval '30 minutes' or not (j ->> 'correo')::boolean then raise exception 'PRUEBA EMB11 · 3: % %', j, to_jsonb(m); end if;
  if not exists (select 1 from public.conta_crm_registro where id = reg and titulo = 'Ana Inventada' and correo = 'ana.emb11@example.org' and telefono = '+34600000011' and paso_id = p2 and responsable_id = yo and origen = 'cita')
     or not exists (select 1 from public.conta_crm_tarea where id = m.tarea_id and vence_at = h1 and responsable_id = yo and registro_id = reg)
     or not exists (select 1 from public.conta_crm_aviso where user_id = yo and registro_id = reg and texto like '%ha reservado cita%Es una ficha nueva%')
     or not exists (select 1 from public.conta_crm_canal_mensaje k join public.conta_crm_canal_conversacion v on v.id = k.conversacion_id where v.registro_id = reg and k.asunto like 'Tu cita: miércoles % a las 09:00' and k.texto like '%Te llamamos al +34600000011.%/cita.html?c=' || m.token) then
    raise exception 'PRUEBA EMB11 · 3: falta la ficha, la tarea, el aviso o el correo.'; end if;
  begin perform public.conta_crm_cita_reservar(tk, h1, ok || '{"nombre": "Beto Inventado", "correo": "beto.emb11@example.org", "telefono": "600000012"}', true); raise exception 'PRUEBA EMB11 · 3: el mismo hueco, dos veces.'; exception when others then if sqlerrm not like '%acaba de ocupar%' then raise; end if; end;
  -- Otra vez Ana, con otro correo: va a su ficha por el teléfono, no le cambia el correo, y el enlace no sale a la dirección de la ficha.
  j := public.conta_crm_cita_reservar(tk, h2, ok || '{"correo": "otra.emb11@example.org"}', true);
  if (select registro_id from public.conta_crm_cita where token = j ->> 'cita') <> reg or (select correo from public.conta_crm_registro where id = reg) <> 'ana.emb11@example.org' or (j ->> 'correo')::boolean
     or exists (select 1 from public.conta_crm_canal_mensaje where texto like '%' || (j ->> 'cita') || '%') then raise exception 'PRUEBA EMB11 · 3: %', j; end if;

  -- 4
  t := j ->> 'cita';
  if public.conta_crm_cita_ver(null, t) ->> 'estado' <> 'puesta' or public.conta_crm_cita_ver(null, t) -> 'huecos' = '[]' or public.conta_crm_cita_ver(null, t)::text like '%emb11@%' then raise exception 'PRUEBA EMB11 · 4: ver la suya.'; end if;
  begin perform public.conta_crm_cita_cambiar(t, h1); raise exception 'PRUEBA EMB11 · 4: la pone encima de otra.'; exception when others then if sqlerrm not like '%acaba de ocupar%' then raise; end if; end;
  perform public.conta_crm_cita_cambiar(t, h1 + interval '40 minutes');
  if not exists (select 1 from public.conta_crm_cita k join public.conta_crm_tarea w on w.id = k.tarea_id where k.token = t and k.desde = h1 + interval '40 minutes' and w.vence_at = k.desde) then raise exception 'PRUEBA EMB11 · 4: no cambia.'; end if;
  if public.conta_crm_cita_cambiar(t) ->> 'estado' <> 'anulada' then raise exception 'PRUEBA EMB11 · 4: no anula.'; end if;
  if public.conta_crm_cita_ver(null, t) ->> 'estado' <> 'anulada' or not exists (select 1 from public.conta_crm_cita k join public.conta_crm_tarea w on w.id = k.tarea_id where k.token = t and k.anulada_por = 'cliente' and w.archivado_at is not null)
     or not exists (select 1 from public._emb11_huecos(ag) x where x.desde = h1 + interval '40 minutes') then raise exception 'PRUEBA EMB11 · 4: el hueco no vuelve.'; end if;
  begin perform public.conta_crm_cita_cambiar(t); raise exception 'PRUEBA EMB11 · 4: anula dos veces.'; exception when others then if sqlerrm not like '%ya está anulada%' then raise; end if; end;

  -- 5
  perform set_config('request.jwt.claims', ella, true);
  if public.conta_crm_cita_guardar(c, jsonb_build_object('registro_id', reg, 'desde', h1 + interval '10 minutes', 'minutos', 30)) ->> 'ocupada' is null then raise exception 'PRUEBA EMB11 · 5: no dice que está ocupada.'; end if;
  if public.conta_crm_cita_guardar(c, jsonb_build_object('registro_id', reg, 'desde', h2, 'user_id', otro)) ->> 'ocupada' not like 'De vacaciones%' then raise exception 'PRUEBA EMB11 · 5: no dice que está de vacaciones.'; end if;
  j := public.conta_crm_cita_guardar(c, jsonb_build_object('registro_id', reg, 'desde', h2, 'user_id', otro, 'encima', true));
  if not exists (select 1 from public.conta_crm_cita where id = (j ->> 'id')::uuid and origen = 'despacho' and titulo = 'Ana Inventada') or not exists (select 1 from public.conta_crm_aviso where user_id = otro and texto like '%tienes cita%') then raise exception 'PRUEBA EMB11 · 5: no la pone.'; end if;
  perform public.conta_crm_cita_guardar(c, jsonb_build_object('id', ci, 'desde', h1 + interval '1 day', 'minutos', 45, 'nota', 'Llamar antes'));
  if not exists (select 1 from public.conta_crm_cita k join public.conta_crm_tarea w on w.id = k.tarea_id where k.id = ci and k.desde = h1 + interval '1 day' and k.hasta = k.desde + interval '45 minutes' and w.vence_at = k.desde and k.nota = 'Llamar antes') then raise exception 'PRUEBA EMB11 · 5: no la cambia.'; end if;
  if jsonb_array_length(public.conta_crm_citas(c, h1 - interval '1 day', h1 + interval '3 days')) < 3 then raise exception 'PRUEBA EMB11 · 5: no salen.'; end if;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
  begin perform public.conta_crm_citas(c, h1, h2); raise exception 'PRUEBA EMB11 · 5: las ve otra cuenta.'; exception when others then if sqlerrm not like '%no es la tuya%' then raise; end if; end;

  -- 6
  perform set_config('request.jwt.claims', ella, true);
  begin perform public.conta_crm_calendario_mio(c, '{"url": "https://169.254.169.254/latest"}'); raise exception 'PRUEBA EMB11 · 6: abre cualquier dirección.'; exception when others then if sqlerrm not like '%no es el de un calendario%' then raise; end if; end;
  j := public.conta_crm_calendario_mio(c, '{"url": "webcal://outlook.office365.com/owa/calendar/abc/def/reachcalendar.ics"}');
  if j ->> 'de' <> 'Outlook' or j::text like '%reachcalendar%' then raise exception 'PRUEBA EMB11 · 6: %', j; end if;
  t := j ->> 'token'; perform set_config('request.jwt.claims', '', true);
  if not exists (select 1 from public.conta_crm_calendario_por_leer(100) x where x.persona = yo and x.url like 'https://outlook%') or exists (select 1 from public.conta_crm_calendario_por_leer(100) x where x.persona = yo) then raise exception 'PRUEBA EMB11 · 6: lo que toca leer.'; end if;
  if public.conta_crm_calendario_citas(t) -> 'citas' -> 0 ->> 'titulo' is distinct from 'Ana Inventada' or public.conta_crm_calendario_citas('x') is not null then raise exception 'PRUEBA EMB11 · 6: el enlace del calendario.'; end if;
  perform public.conta_crm_calendario_leido(c, yo, 'https://otro', '[]', 'x');
  if (select error from public.conta_crm_calendario where account_id = c and user_id = yo) is not null then raise exception 'PRUEBA EMB11 · 6: guarda lo de un enlace que ya no es.'; end if;

  -- 7
  update public.conta_crm_cita set desde = now() + interval '20 hours', hasta = now() + interval '21 hours', creado_at = now() - interval '2 days' where id = ci;
  select count(*) into n from public.conta_crm_canal_mensaje where asunto like 'Recordatorio: %';
  perform public.conta_crm_citas_minuto(); perform public.conta_crm_citas_minuto();
  if (select count(*) from public.conta_crm_canal_mensaje where asunto like 'Recordatorio: %') - n <> (case when extract(hour from now() at time zone 'Europe/Madrid') between 9 and 19 then 1 else 0 end) then raise exception 'PRUEBA EMB11 · 7: el recordatorio no sale una vez.'; end if;
  for q in select unnest(array['conta_crm_agenda', 'conta_crm_cita', 'conta_crm_calendario', 'conta_crm_ocupado']) loop
    if has_table_privilege('anon', 'public.' || q, 'select') or has_table_privilege('authenticated', 'public.' || q, 'select') then raise exception 'PRUEBA EMB11 · 7: % se lee.', q; end if;
  end loop;
  if has_function_privilege('authenticated', 'public.conta_crm_calendario_por_leer(int)', 'execute') or has_function_privilege('anon', 'public.conta_crm_cita_guardar(uuid, jsonb)', 'execute') then raise exception 'PRUEBA EMB11 · 7: permisos.'; end if;
  raise notice 'PRUEBA EMB11: bien.';
end $$;
rollback;
