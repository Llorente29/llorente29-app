-- supabase/staging/sql/20261229_chb2_directos_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba del CHB2: public.conta_bitrix_directo_gente(uuid,bigint), public.conta_bitrix_directos_de(uuid,text,boolean),
-- public.conta_bitrix_chat_gente(uuid,bigint,text[]) y public.conta_bitrix_chats_estado(uuid). Todo en ROLLBACK. Cuenta A de la semilla C01.
--   1 · Sin encender, un directo no entra. Se enciende solo si la conexión es de Julio.
--   2 · Con alguien que tiene usuario: su directo de siempre, los dos y nadie más. Con quien no lo tiene, solo su dueño.
--   3 · Ni la conversación ni los mensajes avisan a nadie; tampoco entrar en un grupo copiado.
--   4 · Como usuario: la otra persona lo lee, sin nada nuevo sin leer salvo lo que ya tenía; una tercera, administradora, no lo ve.
begin;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
        a1 constant uuid := 'c01a0000-0000-4000-8000-0000000000a1'; a6 constant uuid := 'c01a0000-0000-4000-8000-0000000000a6';
        a7 constant uuid := 'c01a0000-0000-4000-8000-0000000000a7'; a8 constant uuid := 'c01a0000-0000-4000-8000-0000000000a8';
        d constant bigint := 1000000000000; v_chat uuid; v_solo uuid; v_ok boolean; v_n int; e jsonb;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CHB2: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  update public.conta_crm_chat set archivado_at = now(), pareja = null, tipo = 'grupo', nombre = coalesce(nombre, 'De antes') where account_id = a and tipo = 'directo';
  update public.user_profiles set active = true where account_id = a and user_id in (a1, a6, a7, a8);
  update public.user_profiles set display_name = 'Persona ' || right(user_id::text, 2) where account_id = a;
  update public.user_profiles set role = 'admin' where account_id = a and user_id in (a6, a8);
  insert into public.conta_crm_persona (account_id, user_id) values (a, a1), (a, a6), (a, a7), (a, a8) on conflict do nothing;
  update public.conta_crm_persona set baja_at = null, bitrix_id = null where account_id = a;
  update public.conta_crm_persona set bitrix_id = case user_id when a6 then '9906' when a7 then '9907' end where account_id = a and user_id in (a6, a7);
  insert into public.conta_bitrix_chats_ajuste (account_id) values (a) on conflict do nothing;
  insert into public.conta_bitrix_chat (account_id, bitrix_id, titulo, clase, directo_con) values (a, d + 9907, 'Siete Inventada', 'directo', '9907'), (a, d + 9999, 'Persona Inventada', 'directo', '9999');
  insert into public.conta_bitrix_chat (account_id, bitrix_id, titulo, clase) values (a, 601, 'Grupo inventado', 'C');

  begin perform public.conta_bitrix_directo_gente(a, d + 9907); v_ok := true; exception when object_not_in_prerequisite_state then v_ok := false; end;
  if v_ok then raise exception 'CHB2 · 1: entra un directo sin encender'; end if;
  e := public.conta_bitrix_directos_de(a, '9906', true);
  if (e ->> 'la_conexion_es_de_julio')::int <> 0 or (select directos_de from public.conta_bitrix_chats_ajuste where account_id = a) is not null then raise exception 'CHB2 · 1: se enciende sin ser de Julio'; end if;
  update public.user_profiles set display_name = 'Julio Inventado' where account_id = a and user_id = a6;
  e := public.conta_bitrix_directos_de(a, '9907', true);
  if (e ->> 'la_conexion_es_de_julio')::int <> 0 or (select directos_de from public.conta_bitrix_chats_ajuste where account_id = a) is not null then raise exception 'CHB2 · 1: se enciende con la conexión de otra persona'; end if;
  perform public.conta_bitrix_directos_de(a, '9906', false);
  if (select directos_de from public.conta_bitrix_chats_ajuste where account_id = a) is not null then raise exception 'CHB2 · 1: mirar enciende'; end if;
  perform public.conta_bitrix_directos_de(a, '9906', true);
  if (select directos_de from public.conta_bitrix_chats_ajuste where account_id = a) is distinct from a6 then raise exception 'CHB2 · 1: no se enciende con Julio'; end if;

  -- El directo que ya tenían en Sumied, con un mensaje de a6 que a7 no ha leído.
  insert into public.conta_crm_chat (account_id, tipo, pareja, creado_por) values (a, 'directo', a6::text || ':' || a7::text, null) returning id into v_chat;
  insert into public.conta_crm_chat_miembro (chat_id, user_id, account_id) values (v_chat, a6, a), (v_chat, a7, a);
  insert into public.conta_crm_comentario (account_id, objeto, objeto_id, autor_id, texto) values (a, 'chat', v_chat, a6, 'Escrito en Sumied');
  set constraints all immediate;
  delete from public.conta_crm_aviso where account_id = a;

  if public.conta_bitrix_directo_gente(a, d + 9907) <> 2 or (select chat_id from public.conta_bitrix_chat where account_id = a and bitrix_id = d + 9907) <> v_chat then raise exception 'CHB2 · 2: no va al directo que ya había, con los dos'; end if;
  if public.conta_bitrix_directo_gente(a, d + 9999) <> 1 then raise exception 'CHB2 · 2: el de quien no tiene usuario no es solo de su dueño'; end if;
  select chat_id into v_solo from public.conta_bitrix_chat where account_id = a and bitrix_id = d + 9999;
  if (select array_agg(user_id) from public.conta_crm_chat_miembro where chat_id = v_solo) is distinct from array[a6] then raise exception 'CHB2 · 2: lo ve otro'; end if;

  for i in 1..2 loop
    v_n := public.conta_bitrix_chat_traer(a, d + 9907, '[
      {"id":"21","autor":"9906","nombre":"Seis","texto":"Directo antiguo de ida","at":"2025-02-03T08:00:00+01:00","sistema":false,"respuesta_a":null,"archivos":[]},
      {"id":"22","autor":"9907","nombre":"Siete","texto":"Directo antiguo de vuelta","at":"2025-02-03T09:00:00+01:00","sistema":false,"respuesta_a":"21","archivos":[]}]', 22);
    if v_n <> (case i when 1 then 2 else 0 end) then raise exception 'CHB2 · 3: vuelta %, entran %', i, v_n; end if;
  end loop;
  -- Uno de ahora mismo tampoco avisa.
  perform public.conta_bitrix_chat_traer(a, d + 9999, jsonb_build_array(jsonb_build_object('id', '31', 'autor', '9999', 'nombre', 'Persona Inventada', 'texto', 'De ahora', 'at', now(), 'sistema', false, 'archivos', '[]'::jsonb)), 31);
  perform public.conta_bitrix_chat_gente(a, 601, array['9906', '9907']);
  set constraints all immediate;
  if exists (select 1 from public.conta_crm_aviso where account_id = a) then raise exception 'CHB2 · 3: ha avisado: %', (select string_agg(texto, ' | ') from public.conta_crm_aviso where account_id = a); end if;
  e := public.conta_bitrix_chats_estado(a);
  if (e ->> 'chats')::int <> 1 or (e ->> 'directos')::int <> 2 or (e ->> 'directos_que_solo_ve_su_dueno')::int <> 1 or (e ->> 'directos_mensajes')::int <> 3 then raise exception 'CHB2 · 3: el estado, %', e; end if;
end $$;

set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_sin int; v_n int;
begin
  perform set_config('request.jwt.claims', '{"sub":"c01a0000-0000-4000-8000-0000000000a7","role":"authenticated"}', true);
  select x.sin_leer into v_sin from public.conta_crm_chats(a) x where x.tipo = 'directo' and x.archivado_at is null;
  if v_sin is distinct from 1 then raise exception 'CHB2 · 4: a7 tiene % sin leer, y era solo el de Sumied', v_sin; end if;
  select count(*) into v_n from public.conta_crm_comentario where objeto = 'chat' and texto like 'Directo antiguo%';
  if v_n <> 2 then raise exception 'CHB2 · 4: a7 lee %', v_n; end if;
  select count(*) into v_n from public.conta_crm_comentario where objeto = 'chat' and texto = 'De ahora';
  if v_n <> 0 then raise exception 'CHB2 · 4: a7 lee el de otra persona'; end if;
  perform set_config('request.jwt.claims', '{"sub":"c01a0000-0000-4000-8000-0000000000a8","role":"authenticated"}', true);
  select count(*) into v_n from public.conta_crm_comentario where objeto = 'chat' and (texto like 'Directo antiguo%' or texto = 'De ahora');
  if v_n <> 0 then raise exception 'CHB2 · 4: una tercera persona, administradora, lo lee'; end if;
end $$;
reset role;
do $$ begin
  if has_function_privilege('authenticated', 'public.conta_bitrix_directo_gente(uuid,bigint)', 'execute')
     or has_function_privilege('authenticated', 'public.conta_bitrix_directos_de(uuid,text,boolean)', 'execute') then raise exception 'CHB2 · 4: lo alcanza un usuario'; end if;
  raise notice 'CHB2 · los 4 pasos, bien.';
end $$;
rollback;
