-- supabase/staging/sql/20261228_chg1_grupos_del_equipo_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba del CHG1: public._conta_crm_chat_equipo_poner(uuid,text,text,timestamptz) y
-- public._conta_crm_chat_equipo_quitar(uuid,timestamptz). Todo en una transacción con ROLLBACK. Cuenta A de la semilla C01.
--   1 · Entran el administrador (administra) y la gente del equipo; no quien está de baja, inactivo o no es del equipo.
--   2 · Dos veces: ni otro grupo ni gente repetida.
--   3 · «Cobros»: usa el del ajuste aunque tenga otro nombre, y no quita a quien estaba.
--   3b · Como usuario: a6 ve los tres grupos en su lista; a7, de baja, ninguno.
--   4 · La vuelta atrás: borra el vacío, archiva (con su gente) el que tiene mensajes y deja «Cobros» como estaba.
begin;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
        a1 constant uuid := 'c01a0000-0000-4000-8000-0000000000a1'; a6 constant uuid := 'c01a0000-0000-4000-8000-0000000000a6';
        a7 constant uuid := 'c01a0000-0000-4000-8000-0000000000a7'; a8 constant uuid := 'c01a0000-0000-4000-8000-0000000000a8';
        m constant timestamptz := '2026-12-28 19:50:00.433+00';
        g uuid; r uuid; c uuid; v uuid; e uuid; n int;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CHG1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  update public.conta_crm_chat set archivado_at = now() where account_id = a and archivado_at is null;
  update public.user_profiles set active = true where account_id = a and user_id in (a1, a6, a7);
  update public.user_profiles set active = false where account_id = a and user_id = a8;
  insert into public.conta_crm_persona (account_id, user_id) values (a, a6), (a, a7), (a, a8) on conflict do nothing;
  update public.conta_crm_persona set baja_at = null where account_id = a and user_id in (a1, a6, a8);
  update public.conta_crm_persona set baja_at = now() where account_id = a and user_id = a7;

  g := public._conta_crm_chat_equipo_poner(a, 'General', 'x', m);
  if not exists (select 1 from public.conta_crm_chat_miembro where chat_id = g and user_id = a1 and admin) then raise exception 'CHG1 · 1: falta el administrador'; end if;
  if not exists (select 1 from public.conta_crm_chat_miembro where chat_id = g and user_id = a6) then raise exception 'CHG1 · 1: falta a6'; end if;
  if exists (select 1 from public.conta_crm_chat_miembro where chat_id = g and user_id in (a7, a8)) then raise exception 'CHG1 · 1: entró alguien de baja o inactivo'; end if;
  if exists (select 1 from public.conta_crm_chat_miembro x join public.user_profiles up on up.user_id = x.user_id and up.account_id = a
              where x.chat_id = g and up.role <> 'admin' and not exists (select 1 from public.conta_crm_persona p where p.account_id = a and p.user_id = x.user_id)) then
    raise exception 'CHG1 · 1: entró quien no es del equipo';
  end if;

  select count(*) into n from public.conta_crm_chat_miembro where chat_id = g;
  if public._conta_crm_chat_equipo_poner(a, ' general ', 'x', m) <> g then raise exception 'CHG1 · 2: otro grupo'; end if;
  if (select count(*) from public.conta_crm_chat_miembro where chat_id = g) <> n then raise exception 'CHG1 · 2: gente repetida'; end if;

  insert into public.conta_crm_chat (account_id, tipo, nombre, creado_por) values (a, 'grupo', 'Impagados', null) returning id into c;
  insert into public.conta_crm_chat_miembro (chat_id, user_id, account_id) values (c, a8, a);
  select id into e from public.company where account_id = a limit 1;
  insert into public.conta_recobro_suspension_ajuste (company_id, account_id, chat_id) values (e, a, c)
  on conflict (company_id) do update set chat_id = excluded.chat_id;
  update public.conta_recobro_suspension_ajuste set chat_id = c where account_id = a;
  v := public._conta_crm_chat_equipo_poner(a, 'Cobros', 'x', m);
  if v <> c then raise exception 'CHG1 · 3: no usa el del ajuste'; end if;
  if (select count(*) from public.conta_crm_chat_miembro where chat_id = c and user_id in (a1, a6, a8)) <> 3 then raise exception 'CHG1 · 3: la gente de Cobros'; end if;

  r := public._conta_crm_chat_equipo_poner(a, 'Resumen diario', 'x', m);
  insert into public.conta_crm_comentario (account_id, objeto, objeto_id, tipo, autor_id, texto) values (a, 'chat', r, 'sistema', null, 'Prueba CHG1');
end $$;

set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_vistos int;
begin
  perform set_config('request.jwt.claims', '{"sub":"c01a0000-0000-4000-8000-0000000000a6","role":"authenticated"}', true);
  select count(*) into v_vistos from public.conta_crm_chats(a) x where x.tipo = 'grupo' and x.archivado_at is null and x.nombre in ('General', 'Resumen diario', 'Impagados');
  if v_vistos <> 3 then raise exception 'CHG1 · 3b: a6 ve % grupos y son 3', v_vistos; end if;
  perform set_config('request.jwt.claims', '{"sub":"c01a0000-0000-4000-8000-0000000000a7","role":"authenticated"}', true);
  select count(*) into v_vistos from public.conta_crm_chats(a) x where x.tipo = 'grupo' and x.archivado_at is null and x.nombre in ('General', 'Resumen diario', 'Impagados');
  if v_vistos <> 0 then raise exception 'CHG1 · 3b: a7, de baja, ve % grupos', v_vistos; end if;
end $$;
reset role;

do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
        a6 constant uuid := 'c01a0000-0000-4000-8000-0000000000a6'; a8 constant uuid := 'c01a0000-0000-4000-8000-0000000000a8';
        m constant timestamptz := '2026-12-28 19:50:00.433+00'; g uuid; r uuid; c uuid;
begin
  select id into g from public.conta_crm_chat where account_id = a and nombre = 'General' and creado_at = m;
  select id into r from public.conta_crm_chat where account_id = a and nombre = 'Resumen diario' and creado_at = m;
  select id into c from public.conta_crm_chat where account_id = a and nombre = 'Impagados' and archivado_at is null;
  if g is null or r is null or c is null then raise exception 'CHG1 · 4: falta un grupo de los de antes'; end if;
  perform public._conta_crm_chat_equipo_quitar(a, m);
  if exists (select 1 from public.conta_crm_chat where id = g) then raise exception 'CHG1 · 4: el vacío sigue'; end if;
  if not exists (select 1 from public.conta_crm_chat where id = r and archivado_at is not null) then raise exception 'CHG1 · 4: el que tiene mensajes no se archivó'; end if;
  if not exists (select 1 from public.conta_crm_chat_miembro where chat_id = r and user_id = a6) then raise exception 'CHG1 · 4: el archivado perdió a su gente'; end if;
  if (select array_agg(user_id) from public.conta_crm_chat_miembro where chat_id = c) is distinct from array[a8] then raise exception 'CHG1 · 4: Cobros no quedó como estaba'; end if;
  if has_function_privilege('authenticated', 'public._conta_crm_chat_equipo_poner(uuid,text,text,timestamptz)', 'execute') then raise exception 'CHG1 · 5: la puede llamar cualquiera'; end if;
  raise notice 'CHG1 · los 4 pasos, bien.';
end $$;
rollback;
