-- supabase/staging/sql/20261221_8lziwk_avi1_aviso_al_incluir_prueba.sql
--
-- SOLO STAGING. Prueba de la 2215 (AVI1). Todo en una transacción con ROLLBACK, con la cuenta A de las semillas (c01a…): el administrador
-- incluye al encargado en cada sitio y se mira qué le llega. «set constraints … immediate» hace aquí lo que en la vida real hace el commit.
--    1. los doce disparadores están; la tabla de paso y las funciones internas no son de nadie con sesión;
--    2. responsable de una tarea: UN aviso (el de siempre, sin repetir) y un correo;
--    3. colaborador y observador, y el paso de una lista: aviso y correo; el paso no avisa dos veces;
--    4. ficha de un embudo, cliente (sin su nombre en el correo), conversación, chat, cola y su encargado, empresa, notificación y quien aprueba;
--    5. uno mismo no se avisa; quien no tiene perfil activo, tampoco; una tarea hecha, tampoco;
--    6. muchas a la vez: un aviso con las cuentas y un correo;
--    7. sin persona (lo hace Sumied): aviso, sin correo; la copia de Bitrix24 y las cargas con «sin_avisos», nada;
--    8. la preferencia personal y la del despacho apagan el correo, no el aviso; una pantalla de antes no pisa el ajuste nuevo;
--    9. al móvil (_conta_crm_aviso_al_movil): sale una vez y abre la pantalla de lo que es;
--   10. si avisar falla, lo que se guardaba se guarda.
begin;
create function pg_temp.cierra() returns void language plpgsql as $$ begin set constraints all immediate; set constraints all deferred; end $$;
create function pg_temp.limpia() returns void language plpgsql as $$ begin
  perform pg_temp.cierra();
  delete from public.conta_crm_aviso where account_id = 'c01a0000-0000-4000-8000-00000000000a';
  delete from public.conta_crm_correo_cola where account_id = 'c01a0000-0000-4000-8000-00000000000a';
end $$;
-- Lo que le ha llegado a una persona: se cuenta, se mira y se limpia.
create function pg_temp.mira(p_paso text, p_user uuid, p_avisos int, p_correos int, p_aviso text default null, p_correo text default null) returns void
language plpgsql as $$
declare a int; c int; ta text; tc text;
begin
  perform pg_temp.cierra();
  select count(*), string_agg(texto, ' | ') into a, ta from public.conta_crm_aviso where account_id = 'c01a0000-0000-4000-8000-00000000000a' and user_id = p_user;
  select count(*), string_agg(asunto || ' ## ' || texto, ' | ') into c, tc from public.conta_crm_correo_cola where account_id = 'c01a0000-0000-4000-8000-00000000000a' and user_id = p_user and tipo = 'alta';
  if a <> p_avisos or c <> p_correos then raise exception 'PRUEBA AVI1 · %: esperaba % avisos y % correos y hay % y %. Avisos: %. Correos: %', p_paso, p_avisos, p_correos, a, c, ta, tc; end if;
  if p_aviso is not null and ta not like p_aviso then raise exception 'PRUEBA AVI1 · %: el aviso no dice lo esperado: %', p_paso, ta; end if;
  if p_correo is not null and tc not like p_correo then raise exception 'PRUEBA AVI1 · %: el correo no dice lo esperado: %', p_paso, tc; end if;
  if (select count(*) from public.conta_crm_alta_pendiente where tx = txid_current()) <> 0 then raise exception 'PRUEBA AVI1 · %: quedan altas sin avisar.', p_paso; end if;
  perform pg_temp.limpia();
end $$;

do $$
declare
  c constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; yo constant uuid := 'c01a0000-0000-4000-8000-0000000000a1'; el constant uuid := 'c01a0000-0000-4000-8000-0000000000a6';
  v_n int; v_t uuid; v_t2 uuid; v_p uuid; v_obj uuid; v_emb uuid; v_reg uuid; v_party uuid; v_conv uuid; v_chat uuid; v_cola uuid; v_emp uuid; v_company uuid; r jsonb;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA AVI1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  -- 1
  select count(*) into v_n from pg_trigger where tgname = 'conta_crm_z_alta' and tgenabled = 'O';
  if v_n <> 12 then raise exception 'PRUEBA AVI1 · 1: esperaba 12 disparadores y hay %.', v_n; end if;
  if has_table_privilege('authenticated', 'public.conta_crm_alta_pendiente', 'select') or has_table_privilege('anon', 'public.conta_crm_alta_pendiente', 'insert')
     or has_function_privilege('authenticated', 'public._conta_crm_correo_poner(uuid,uuid,text,text,text,text)', 'execute')
     or has_function_privilege('anon', 'public.conta_crm_correo_alta_guardar(uuid,boolean)', 'execute') then raise exception 'PRUEBA AVI1 · 1: hay permisos de más.'; end if;
  delete from public.conta_crm_correo_ajuste where account_id = c; delete from public.conta_crm_correo_pref where account_id = c;
  delete from public.conta_crm_ausencia where account_id = c and user_id = el;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', yo, 'role', 'authenticated')::text, true);
  perform pg_temp.limpia();

  -- 2 · responsable, como lo hace la pantalla
  set local role authenticated;
  v_t := public.conta_crm_tarea_crear(c, jsonb_build_object('titulo', 'PRUEBA AVI1 tarea', 'responsable_id', el));
  reset role;
  perform pg_temp.mira('2 responsable', el, 1, 1, '%te ha encargado «PRUEBA AVI1 tarea»%', '%de responsable de la tarea «PRUEBA AVI1 tarea»%/conta/crm/tareas?tarea=' || v_t || '%');

  -- 3 · colaborador, observador y paso (la pantalla escribe estas tablas con la sesión de la persona)
  insert into public.conta_crm_tarea (account_id, titulo, responsable_id, creada_por) values (c, 'PRUEBA AVI1 mía', yo, yo) returning id into v_t2;
  perform pg_temp.limpia();
  insert into public.conta_crm_tarea_persona (tarea_id, user_id, account_id, papel, puesto_por) values (v_t2, el, c, 'observador', yo);
  perform pg_temp.mira('3 observador', el, 1, 1, '%te ha puesto de observador en la tarea «PRUEBA AVI1 mía»%', '%de observador en la tarea%');
  update public.conta_crm_tarea_persona set papel = 'colaborador' where tarea_id = v_t2 and user_id = el;
  perform pg_temp.mira('3 pasa a colaborador', el, 1, 1, '%de colaborador en la tarea%');
  delete from public.conta_crm_tarea_persona where tarea_id = v_t2 and user_id = el;
  insert into public.conta_crm_tarea_punto (account_id, tarea_id, texto, responsable_id) values (c, v_t2, 'PRUEBA paso', el) returning id into v_p;
  perform pg_temp.mira('3 paso', el, 1, 1, '%en el paso «PRUEBA paso» de la tarea «PRUEBA AVI1 mía»%');
  update public.conta_crm_tarea_punto set texto = 'PRUEBA paso cambiado' where id = v_p;
  update public.conta_crm_tarea set titulo = 'PRUEBA AVI1 mía 2' where id = v_t2;
  perform pg_temp.mira('3 cambiar otra cosa no avisa', el, 0, 0);

  -- 4 · ficha de un embudo
  insert into public.conta_crm_objeto (account_id, clave, nombre, nombre_plural) values (c, 'prueba_avi1', 'Trámite', 'Trámites') returning id into v_obj;
  insert into public.conta_crm_embudo (account_id, objeto_id, clave, nombre) values (c, v_obj, 'prueba_avi1', 'Altas de prueba') returning id into v_emb;
  insert into public.conta_crm_registro (account_id, objeto_id, embudo_id, titulo) values (c, v_obj, v_emb, 'PRUEBA ficha') returning id into v_reg;
  perform pg_temp.limpia();
  update public.conta_crm_registro set responsable_id = el where id = v_reg;
  perform pg_temp.mira('4 ficha', el, 1, 1, '%de responsable de «PRUEBA ficha» (Altas de prueba)%', '%una ficha de «Altas de prueba»%/conta/crm?ficha=' || v_reg || '%');
  -- cliente
  insert into public.party (account_id, name) values (c, 'PRUEBA CLIENTE AVI1') returning id into v_party;
  insert into public.conta_crm_cliente_responsable (account_id, party_id, area, user_id, estado, origen) values (c, v_party, 'fiscal', el, 'vigente', 'sumied');
  if exists (select 1 from public.conta_crm_correo_cola where account_id = c and texto like '%PRUEBA CLIENTE%') then raise exception 'PRUEBA AVI1 · 4: el correo lleva el nombre del cliente.'; end if;
  perform pg_temp.mira('4 cliente', el, 1, 1, '%del cliente «PRUEBA CLIENTE AVI1» (fiscal)%', '%de responsable de un cliente (fiscal)%');
  insert into public.conta_crm_cliente_responsable (account_id, party_id, area, user_id, estado, origen) values (c, v_party, 'laboral', el, 'propuesta', 'sumied');
  perform pg_temp.mira('4 una propuesta no avisa', el, 0, 0);
  -- conversación
  insert into public.conta_crm_canal_conversacion (account_id, canal, contacto, nombre, estado) values (c, 'whatsapp', '+34600000000', 'PRUEBA contacto', 'sin_contestar') returning id into v_conv;
  perform pg_temp.limpia();
  update public.conta_crm_canal_conversacion set responsable = el where id = v_conv;
  perform pg_temp.mira('4 conversación', el, 1, 1, '%de responsable de la conversación con PRUEBA contacto%', '%una conversación de la bandeja%');
  -- chat de grupo (y uno a uno, que no)
  set local role authenticated;
  v_chat := public.conta_crm_chat_crear(c, jsonb_build_object('nombre', 'PRUEBA grupo', 'gente', jsonb_build_array(el)));
  reset role;
  perform pg_temp.mira('4 chat', el, 1, 1, '%en el chat «PRUEBA grupo»%');
  insert into public.conta_crm_chat (account_id, tipo, pareja) values (c, 'directo', 'prueba:avi1') returning id into v_chat;
  insert into public.conta_crm_chat_miembro (chat_id, user_id, account_id) values (v_chat, el, c);
  perform pg_temp.mira('4 chat uno a uno', el, 0, 0);
  -- cola: persona y encargado
  insert into public.conta_crm_canal_cola (account_id, nombre) values (c, 'PRUEBA cola') returning id into v_cola;
  insert into public.conta_crm_canal_cola_persona (cola_id, user_id, account_id, puede) values (v_cola, el, c, 'escribir');
  perform pg_temp.mira('4 cola', el, 1, 1, '%en la cola «PRUEBA cola»%');
  update public.conta_crm_canal_cola set encargado = el where id = v_cola;
  perform pg_temp.mira('4 encargado de cola', el, 1, 1, '%de encargado de la cola «PRUEBA cola»%');
  -- empresa del despacho
  insert into public.conta_despacho_empresa (account_id, codigo, party_id) values (c, 'PRAVI1', v_party) returning id into v_emp;
  update public.conta_despacho_empresa set responsable_id = el where id = v_emp;
  perform pg_temp.mira('4 empresa', el, 1, 1, '%de la empresa «PRUEBA CLIENTE AVI1»%', '%una empresa del despacho%');
  -- notificación
  insert into public.conta_cyn_notificacion (account_id, party_id, organismo, asunto, puesta_at, abrir_hasta, responsable_id)
  values (c, v_party, 'AEAT', 'PRUEBA requerimiento', now(), now() + interval '10 days', el);
  perform pg_temp.mira('4 notificación', el, 1, 1, '%de la notificación de AEAT «PRUEBA requerimiento»%', '%una notificación de AEAT%');
  -- quien aprueba las cuotas
  select id into v_company from public.company where account_id = c limit 1;
  if v_company is not null then
    delete from public.conta_cobro_aprobador where company_id = v_company and user_id = el;
    insert into public.conta_cobro_aprobador (company_id, account_id, user_id, puesto_por) values (v_company, c, el, yo);
    perform pg_temp.mira('4 aprobar cuotas', el, 1, 1, '%para aprobar las cuotas de%');
  end if;

  -- 5 · uno mismo, inactivo y tarea hecha
  insert into public.conta_crm_tarea_persona (tarea_id, user_id, account_id, papel, puesto_por) values (v_t, yo, c, 'observador', yo);
  perform pg_temp.mira('5 uno mismo', yo, 0, 0);
  update public.user_profiles set active = false where account_id = c and user_id = el;
  insert into public.conta_crm_tarea_persona (tarea_id, user_id, account_id, papel, puesto_por) values (v_t2, el, c, 'observador', yo) on conflict (tarea_id, user_id) do update set papel = 'observador';
  perform pg_temp.mira('5 inactivo', el, 0, 0);
  update public.user_profiles set active = true where account_id = c and user_id = el;
  delete from public.conta_crm_tarea_persona where tarea_id = v_t2 and user_id = el;
  update public.conta_crm_tarea set estado = 'hecha' where id = v_t2;
  perform pg_temp.limpia();
  insert into public.conta_crm_tarea_persona (tarea_id, user_id, account_id, papel, puesto_por) values (v_t2, el, c, 'observador', yo);
  perform pg_temp.mira('5 tarea hecha', el, 0, 0);

  -- 6 · cincuenta fichas de golpe (el traspaso de una baja)
  insert into public.conta_crm_registro (account_id, objeto_id, embudo_id, titulo) select c, v_obj, v_emb, 'PRUEBA masa ' || i from generate_series(1, 50) i;
  perform pg_temp.limpia();
  update public.conta_crm_registro set responsable_id = el where account_id = c and titulo like 'PRUEBA masa %';
  perform pg_temp.mira('6 en masa', el, 1, 1, '%te ha puesto en 50 sitios: 50 fichas%', '%en 50 sitios%Y 10 más%');

  -- 7 · sin persona, copia de Bitrix24 y carga callada
  perform set_config('request.jwt.claims', '', true);
  update public.conta_crm_registro set responsable_id = null where id = v_reg;
  update public.conta_crm_registro set responsable_id = el where id = v_reg;
  perform pg_temp.mira('7 lo hace Sumied', el, 1, 0, 'Sumied te ha puesto de responsable de «PRUEBA ficha»%');
  update public.conta_crm_registro set responsable_id = null where id = v_reg;
  perform set_config('conta_crm.origen', 'copia_bitrix', true);
  update public.conta_crm_registro set responsable_id = el where id = v_reg;
  perform set_config('conta_crm.origen', '', true);
  perform pg_temp.mira('7 copia de Bitrix24', el, 0, 0);
  update public.conta_crm_registro set responsable_id = null where id = v_reg;
  perform set_config('conta_crm.sin_avisos', '1', true);
  update public.conta_crm_registro set responsable_id = el where id = v_reg;
  perform set_config('conta_crm.sin_avisos', '', true);
  perform pg_temp.mira('7 carga callada', el, 0, 0);

  -- 8 · preferencias
  perform set_config('request.jwt.claims', jsonb_build_object('sub', el, 'role', 'authenticated')::text, true);
  set local role authenticated;
  r := public.conta_crm_correo_alta_guardar(c, false);
  reset role;
  if (r ->> 'mi_alta')::boolean or not (r ->> 'mi_vencida')::boolean then raise exception 'PRUEBA AVI1 · 8: la preferencia no se guardó bien: %', r; end if;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', yo, 'role', 'authenticated')::text, true);
  insert into public.conta_crm_tarea_persona (tarea_id, user_id, account_id, papel) select id, el, c, 'observador' from public.conta_crm_tarea where id = v_t;
  perform pg_temp.mira('8 correo apagado por la persona', el, 1, 0);
  delete from public.conta_crm_correo_pref where account_id = c;
  set local role authenticated;
  r := public.conta_crm_correo_ajuste_guardar(c, '{"alta_inmediata": false}'::jsonb);
  r := public.conta_crm_correo_ajuste_guardar(c, '{"hora": 9}'::jsonb);
  reset role;
  if (r ->> 'alta_inmediata')::boolean then raise exception 'PRUEBA AVI1 · 8: una pantalla de antes enciende lo que el despacho apagó.'; end if;
  if (public.conta_crm_correo_ajuste_leer(c) ->> 'alta_inmediata')::boolean then raise exception 'PRUEBA AVI1 · 8: la pantalla no lee el ajuste del despacho.'; end if;
  update public.conta_crm_tarea_persona set papel = 'colaborador' where tarea_id = v_t and user_id = el;
  perform pg_temp.mira('8 correo apagado por el despacho', el, 1, 0);

  -- 9 · al móvil, con un dispositivo encendido (en orden de bytes: el de staging pone «?» antes que «/»)
  insert into public.conta_crm_push_suscripcion (user_id, account_id, endpoint, p256dh, auth) values (el, c, 'https://prueba.invalid/avi1', 'x', 'x');
  delete from public.conta_crm_push_cola where account_id = c and user_id = el;
  update public.conta_crm_registro set responsable_id = null where id = v_reg;
  update public.conta_crm_registro set responsable_id = el where id = v_reg;
  update public.conta_crm_cliente_responsable set estado = 'anterior', hasta_at = now() where account_id = c and party_id = v_party and estado = 'vigente';
  insert into public.conta_crm_cliente_responsable (account_id, party_id, area, user_id, estado, origen) values (c, v_party, 'fiscal', el, 'vigente', 'sumied');
  perform pg_temp.cierra();
  if (select array_agg(url order by url collate "C") from public.conta_crm_push_cola where account_id = c and user_id = el)
     is distinct from array['/conta/crm/clientes/' || v_party, '/conta/crm?ficha=' || v_reg] then
    raise exception 'PRUEBA AVI1 · 9: al móvil no sale lo esperado: %', (select jsonb_agg(to_jsonb(q)) from public.conta_crm_push_cola q where account_id = c and user_id = el);
  end if;
  perform pg_temp.limpia();

  -- 10 · avisar falla y lo guardado se queda
  alter table public.conta_crm_aviso add constraint prueba_avi1_falla check (texto not like '%PRUEBA falla%') not valid;
  insert into public.conta_crm_registro (account_id, objeto_id, embudo_id, titulo, responsable_id) values (c, v_obj, v_emb, 'PRUEBA falla', el) returning id into v_reg;
  perform pg_temp.cierra();
  if not exists (select 1 from public.conta_crm_registro where id = v_reg and responsable_id = el) then raise exception 'PRUEBA AVI1 · 10: se perdió la ficha.'; end if;
  raise notice 'PRUEBA AVI1: bien.';
end $$;
rollback;
