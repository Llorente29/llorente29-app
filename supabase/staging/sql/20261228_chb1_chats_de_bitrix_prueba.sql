-- supabase/staging/sql/20261228_chb1_chats_de_bitrix_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba del CHB1: public._conta_bitrix_chat_destino(uuid,bigint),
-- public.conta_bitrix_chat_gente(uuid,bigint,text[]), public.conta_bitrix_chat_traer(uuid,bigint,jsonb,bigint),
-- public.conta_bitrix_chats_estado(uuid) y public.conta_bitrix_chats_tomar(). Todo en ROLLBACK. Cuenta A de la semilla C01.
--   1 · Un directo no cabe en la lista. Sin la gente, no entra ningún mensaje.
--   2 · «RESUMEN DIARO…» va al «Resumen diario» que ya hay, y saca a quien metió CHG1 sin estar en el de Bitrix24.
--   3 · Autor, fecha, respuesta y nombre de quien no tiene usuario; dos veces no repite; nadie recibe avisos.
--   4 · Como usuario: quien está lo ve, y lo antiguo no cuenta como sin leer; quien no está, no lo ve.
--   5 · Quien sale en Bitrix24 sale aquí; a quien se añadió a mano no se le toca. Un segundo «RESUMEN…» va a un grupo suyo.
--   6 · Nace apagado: no se coge ninguna cuenta.
begin;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
        a1 constant uuid := 'c01a0000-0000-4000-8000-0000000000a1'; a6 constant uuid := 'c01a0000-0000-4000-8000-0000000000a6';
        a7 constant uuid := 'c01a0000-0000-4000-8000-0000000000a7'; a8 constant uuid := 'c01a0000-0000-4000-8000-0000000000a8';
        v_chat uuid; v_avisos int; v_n int; v_ok boolean;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CHB1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  update public.conta_crm_chat set archivado_at = now() where account_id = a and archivado_at is null;
  update public.user_profiles set active = true where account_id = a and user_id in (a1, a6, a7, a8);
  insert into public.conta_crm_persona (account_id, user_id) values (a, a1), (a, a6), (a, a7), (a, a8) on conflict do nothing;
  update public.conta_crm_persona set baja_at = null, bitrix_id = null where account_id = a;
  update public.conta_crm_persona set bitrix_id = case user_id when a6 then '9906' when a7 then '9907' end where account_id = a and user_id in (a6, a7);

  begin insert into public.conta_bitrix_chat (account_id, bitrix_id, titulo, clase) values (a, 1, 'Directo', 'P'); v_ok := true;
  exception when check_violation then v_ok := false; end;
  if v_ok then raise exception 'CHB1 · 1: ha entrado un directo'; end if;

  -- El grupo que dejó CHG1, con a6 y a8 metidos de golpe y a1 a mano.
  insert into public.conta_crm_chat (account_id, tipo, nombre, creado_por) values (a, 'grupo', 'Resumen diario', null) returning id into v_chat;
  insert into public.conta_crm_chat_miembro (chat_id, user_id, account_id, unido_at) values (v_chat, a6, a, '2026-12-28 19:50:00.433+00'), (v_chat, a8, a, '2026-12-28 19:50:00.433+00'), (v_chat, a1, a, now());
  insert into public.conta_bitrix_chat (account_id, bitrix_id, titulo, clase) values (a, 501, 'RESUMEN DIARO A PARTIR 22 11 2024', 'C'), (a, 502, 'RESUMEN DIARIO viejo', 'C');
  begin perform public.conta_bitrix_chat_traer(a, 501, '[]', 5); v_ok := true; exception when object_not_in_prerequisite_state then v_ok := false; end;
  if v_ok then raise exception 'CHB1 · 1: entran mensajes sin saber quién está'; end if;

  perform public.conta_bitrix_chat_gente(a, 501, array['9906', '9907', '9999']);
  if (select chat_id from public.conta_bitrix_chat where account_id = a and bitrix_id = 501) <> v_chat then raise exception 'CHB1 · 2: no va al grupo que ya hay'; end if;
  if (select count(*) from public.conta_crm_chat_miembro where chat_id = v_chat and user_id in (a1, a6, a7)) <> 3
     or exists (select 1 from public.conta_crm_chat_miembro where chat_id = v_chat and user_id = a8) then raise exception 'CHB1 · 2: la gente'; end if;

  select count(*) into v_avisos from public.conta_crm_aviso where account_id = a;
  for i in 1..2 loop
    v_n := public.conta_bitrix_chat_traer(a, 501, '[
      {"id":"12","autor":"9999","nombre":"Persona Inventada","texto":"De quien ya no está","at":"2025-02-03T09:00:00+01:00","sistema":false,"respuesta_a":"11","archivos":[{"id":"77","nombre":"nota.pdf"}]},
      {"id":"11","autor":"9906","nombre":"Seis Inventada","texto":"El primero","at":"2025-02-03T08:00:00+01:00","sistema":false,"respuesta_a":null,"archivos":[]},
      {"id":"13","autor":null,"nombre":null,"texto":"Alguien salió del chat","at":"2025-02-03T09:30:00+01:00","sistema":true,"respuesta_a":null,"archivos":[]}]', 14);
    if v_n <> (case i when 1 then 3 else 0 end) then raise exception 'CHB1 · 3: vuelta %, entran %', i, v_n; end if;
  end loop;
  if (select count(*) from public.conta_crm_comentario where objeto = 'chat' and objeto_id = v_chat) <> 3 then raise exception 'CHB1 · 3: no son 3'; end if;
  if not exists (select 1 from public.conta_crm_comentario c join public.conta_crm_comentario r on r.id = c.respuesta_a and r.texto = 'El primero' and r.autor_id = a6
                  where c.objeto_id = v_chat and c.autor_id is null and c.datos ->> 'bitrix_autor' = 'Persona Inventada' and c.creado_at = '2025-02-03 08:00:00+00') then
    raise exception 'CHB1 · 3: autor, fecha o respuesta'; end if;
  if (select count(*) from public.conta_crm_aviso where account_id = a) <> v_avisos then raise exception 'CHB1 · 3: ha avisado a alguien'; end if;
  if (select leido_hasta from public.conta_bitrix_chat where account_id = a and bitrix_id = 501) <> 14 then raise exception 'CHB1 · 3: hasta dónde'; end if;
  if (public.conta_bitrix_chats_estado(a) ->> 'archivos_pendientes')::int <> 1 or (public.conta_bitrix_chats_estado(a) ->> 'mensajes_copiados')::int <> 3 then raise exception 'CHB1 · 3: el estado'; end if;
end $$;

set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_sin int; v_n int;
begin
  perform set_config('request.jwt.claims', '{"sub":"c01a0000-0000-4000-8000-0000000000a7","role":"authenticated"}', true);
  select x.sin_leer into v_sin from public.conta_crm_chats(a) x where x.nombre = 'Resumen diario' and x.archivado_at is null;
  if v_sin is distinct from 0 then raise exception 'CHB1 · 4: a7 tiene % sin leer', v_sin; end if;
  select count(*) into v_n from public.conta_crm_comentario where objeto = 'chat' and texto = 'El primero';
  if v_n <> 1 then raise exception 'CHB1 · 4: a7 no lo lee'; end if;
  perform set_config('request.jwt.claims', '{"sub":"c01a0000-0000-4000-8000-0000000000a8","role":"authenticated"}', true);
  select count(*) into v_n from public.conta_crm_comentario where objeto = 'chat' and texto = 'El primero';
  if v_n <> 0 then raise exception 'CHB1 · 4: a8, que no está, lo lee'; end if;
end $$;
reset role;

do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
        a1 constant uuid := 'c01a0000-0000-4000-8000-0000000000a1'; a6 constant uuid := 'c01a0000-0000-4000-8000-0000000000a6';
        v_chat uuid;
begin
  select chat_id into v_chat from public.conta_bitrix_chat where account_id = a and bitrix_id = 501;
  perform public.conta_bitrix_chat_gente(a, 501, array['9906']);
  if (select array_agg(user_id order by user_id) from public.conta_crm_chat_miembro where chat_id = v_chat) is distinct from array[a1, a6] then raise exception 'CHB1 · 5: quién queda'; end if;
  perform public.conta_bitrix_chat_gente(a, 502, array['9906']);
  if (select chat_id from public.conta_bitrix_chat where account_id = a and bitrix_id = 502) = v_chat then raise exception 'CHB1 · 5: dos chats en un grupo'; end if;
  if exists (select 1 from public.conta_bitrix_chats_tomar()) then raise exception 'CHB1 · 6: no nace apagado'; end if;
  if has_function_privilege('authenticated', 'public.conta_bitrix_chat_traer(uuid,bigint,jsonb,bigint)', 'execute')
     or has_table_privilege('authenticated', 'public.conta_bitrix_chat', 'select') then raise exception 'CHB1 · 6: lo alcanza un usuario'; end if;
  raise notice 'CHB1 · los 6 pasos, bien.';
end $$;
rollback;
