-- cambia: public.conta_bitrix_chat_gente · prueba: supabase/staging/sql/20261229_chb2_directos_prueba.sql
-- cambia: public.conta_bitrix_chats_estado · prueba: supabase/staging/sql/20261229_chb2_directos_prueba.sql
--
-- CHB2 · Los mensajes directos de Bitrix24 de UNA persona, la dueña de la conexión, en su chat de Sumied. Rama claude/project-thread-pfqogm.
-- Julio, 29/12: que se traigan los suyos, sin que nadie reciba avisos. Sigue en un solo sentido: en Bitrix24 no se escribe nada.
--   · Solo los de quien diga conta_bitrix_chats_ajuste.directos_de, y nace vacío. La función comprueba en cada pasada que la conexión es
--     suya; si no lo es, no pide ninguno. Los directos entre otros no están a su alcance ni se piden.
--   · Cada conversación la ven esa persona y la otra. Si la otra no tiene usuario activo en Sumied, solo ella.
--   · Va al directo que ya tuvieran en Sumied, o a uno nuevo. Lo antiguo no cuenta como sin leer; lo que ya hubiera sin leer, se queda así.
--   · conta_bitrix_chat_gente: igual que estaba, pero la copia ya no manda un «te ha puesto en el chat» a quien entra en un grupo.
--   · conta_bitrix_chats_estado: las cifras de antes y las de los directos.
-- Nada en el camino del pedido. Vuelta atrás: supabase/vuelta-atras/20261229T0740_pfqogm_chb2_directos_de_su_dueno.down.sql

select public._respaldar_funcion('public.conta_bitrix_chat_gente(uuid,bigint,text[])', '20261229T0740_pfqogm_chb2_directos_de_su_dueno');
select public._respaldar_funcion('public.conta_bitrix_chats_estado(uuid)', '20261229T0740_pfqogm_chb2_directos_de_su_dueno');

alter table public.conta_bitrix_chats_ajuste add column if not exists directos_de uuid;
comment on column public.conta_bitrix_chats_ajuste.directos_de is 'CHB2 · De quién se copian los mensajes directos: el usuario de Sumied dueño de la conexión. Vacío, de nadie.';
alter table public.conta_bitrix_chat add column if not exists directo_con text;
comment on column public.conta_bitrix_chat.directo_con is 'CHB2 · En un directo, el número en Bitrix24 de la otra persona. Vacío en un grupo. El bitrix_id de un directo es 1000000000000 más ese número.';

create or replace function public.conta_bitrix_chat_gente(p_cuenta uuid, p_bitrix bigint, p_gente text[])
returns integer language plpgsql security definer set search_path = public as $$
declare v_chat uuid; v_antes text[]; v_primera boolean; v_n integer;
begin
  -- Una lista vacía es un fallo de Bitrix24, no un grupo sin nadie: no se saca a nadie.
  if coalesce(cardinality(p_gente), 0) = 0 then raise exception 'CHB1: Bitrix24 no ha dicho quién está en el chat.' using errcode = '22023'; end if;
  -- CHB2 · Lo pone la copia, no una persona: nadie recibe un «te ha puesto en el chat».
  perform set_config('conta_crm.sin_avisos', '1', true);
  v_chat := public._conta_bitrix_chat_destino(p_cuenta, p_bitrix);
  select x.gente, x.gente_at is null into v_antes, v_primera from public.conta_bitrix_chat x where x.account_id = p_cuenta and x.bitrix_id = p_bitrix;
  delete from public.conta_crm_chat_miembro m
   where m.chat_id = v_chat
     and not exists (select 1 from unnest(p_gente) g where public._conta_crm_usuario_de_bitrix(p_cuenta, g) = m.user_id)
     and ((v_primera and m.unido_at = timestamptz '2026-12-28 19:50:00.433+00')
          or exists (select 1 from unnest(v_antes) g where public._conta_crm_usuario_de_bitrix(p_cuenta, g) = m.user_id));
  with n as (
    insert into public.conta_crm_chat_miembro (chat_id, user_id, account_id, admin, puesto_por)
    select distinct v_chat, up.user_id, p_cuenta, up.role = 'admin', null::uuid
      from unnest(p_gente) g join public.user_profiles up on up.user_id = public._conta_crm_usuario_de_bitrix(p_cuenta, g) and up.account_id = p_cuenta and up.active
     where not exists (select 1 from public.conta_crm_persona b where b.account_id = p_cuenta and b.user_id = up.user_id and b.baja_at is not null)
    on conflict (chat_id, user_id) do nothing returning user_id)
  -- Quien entra no se encuentra años de mensajes sin leer.
  insert into public.conta_crm_lectura (user_id, objeto, objeto_id, account_id, leido_at)
  select n.user_id, 'chat', v_chat, p_cuenta, now() from n
  on conflict (user_id, objeto, objeto_id) do update set leido_at = greatest(public.conta_crm_lectura.leido_at, excluded.leido_at);
  if v_primera then
    insert into public.conta_crm_lectura (user_id, objeto, objeto_id, account_id, leido_at)
    select m.user_id, 'chat', v_chat, p_cuenta, now() from public.conta_crm_chat_miembro m where m.chat_id = v_chat
    on conflict (user_id, objeto, objeto_id) do update set leido_at = greatest(public.conta_crm_lectura.leido_at, excluded.leido_at);
  end if;
  perform set_config('conta_crm.sin_avisos', '', true);
  update public.conta_bitrix_chat x set gente = p_gente, gente_at = now() where x.account_id = p_cuenta and x.bitrix_id = p_bitrix;
  select count(*) into v_n from public.conta_crm_chat_miembro m where m.chat_id = v_chat;
  return v_n;
end $$;

-- Dónde va un directo y quién lo ve: su dueño y la otra persona, nadie más. Una vez por conversación, antes del primer mensaje.
create or replace function public.conta_bitrix_directo_gente(p_cuenta uuid, p_bitrix bigint)
returns integer language plpgsql security definer set search_path = public as $$
declare b public.conta_bitrix_chat; v_yo uuid; v_otro uuid; v_par text; v_chat uuid; v_n integer;
begin
  select a.directos_de into v_yo from public.conta_bitrix_chats_ajuste a where a.account_id = p_cuenta;
  if v_yo is null then raise exception 'CHB2: los directos no están encendidos.' using errcode = '55000'; end if;
  select * into b from public.conta_bitrix_chat x where x.account_id = p_cuenta and x.bitrix_id = p_bitrix for update;
  if b.directo_con is null then raise exception 'CHB2: ese chat no es un directo.' using errcode = '22023'; end if;
  if b.chat_id is not null then return 0; end if;
  select up.user_id into v_otro from public.user_profiles up
   where up.user_id = public._conta_crm_usuario_de_bitrix(p_cuenta, b.directo_con) and up.account_id = p_cuenta and up.active and up.user_id <> v_yo
     and not exists (select 1 from public.conta_crm_persona p where p.account_id = p_cuenta and p.user_id = up.user_id and p.baja_at is not null);
  perform set_config('conta_crm.sin_avisos', '1', true);
  if v_otro is not null then
    v_par := least(v_yo::text, v_otro::text) || ':' || greatest(v_yo::text, v_otro::text);
    insert into public.conta_crm_chat (account_id, tipo, pareja, creado_por, ultimo_at) values (p_cuenta, 'directo', v_par, null, coalesce(b.ultimo_at, now()))
    on conflict (account_id, pareja) where pareja is not null do nothing;
    select c.id into v_chat from public.conta_crm_chat c where c.account_id = p_cuenta and c.pareja = v_par;
    -- La misma persona con dos usuarios en Bitrix24: el segundo va aparte, entre los dos.
    if exists (select 1 from public.conta_bitrix_chat x where x.chat_id = v_chat) then v_chat := null; end if;
  end if;
  if v_chat is null then
    insert into public.conta_crm_chat (account_id, tipo, nombre, descripcion, creado_por, ultimo_at)
    values (p_cuenta, 'grupo', coalesce(nullif(btrim(left(btrim(b.titulo), 80)), ''), 'Conversación de Bitrix24'),
            case when v_otro is null then 'Conversación privada de Bitrix24. Solo la ves tú.' else 'Conversación privada de Bitrix24. Solo la veis vosotros dos.' end, null, coalesce(b.ultimo_at, now()))
    returning id into v_chat;
  end if;
  insert into public.conta_crm_chat_miembro (chat_id, user_id, account_id, admin)
  select v_chat, u, p_cuenta, false from unnest(array[v_yo, v_otro]) u where u is not null on conflict (chat_id, user_id) do nothing;
  -- Lo antiguo, leído; pero lo que alguien tuviera ya sin leer en Sumied no se le da por leído.
  insert into public.conta_crm_lectura (user_id, objeto, objeto_id, account_id, leido_at)
  select m.user_id, 'chat', v_chat, p_cuenta, coalesce((
      select min(c.creado_at) - interval '1 microsecond' from public.conta_crm_comentario c
       where c.objeto = 'chat' and c.objeto_id = v_chat and c.tipo = 'mensaje' and c.borrado_at is null and c.autor_id is distinct from m.user_id
         and c.creado_at > coalesce((select l.leido_at from public.conta_crm_lectura l where l.user_id = m.user_id and l.objeto = 'chat' and l.objeto_id = v_chat), '-infinity')), now())
    from public.conta_crm_chat_miembro m where m.chat_id = v_chat
  on conflict (user_id, objeto, objeto_id) do update set leido_at = greatest(public.conta_crm_lectura.leido_at, excluded.leido_at);
  perform set_config('conta_crm.sin_avisos', '', true);
  update public.conta_bitrix_chat x set chat_id = v_chat, gente = array[b.directo_con], gente_at = now() where x.account_id = p_cuenta and x.bitrix_id = p_bitrix;
  select count(*) into v_n from public.conta_crm_chat_miembro m where m.chat_id = v_chat;
  return v_n;
end $$;

-- De quién es la conexión, y si es de Julio. Con p_encender y solo si lo es, se encienden sus directos. Contesta en números.
create or replace function public.conta_bitrix_directos_de(p_cuenta uuid, p_dueno text, p_encender boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_user uuid; v_julio boolean; v_julios integer;
begin
  select up.user_id into v_user from public.user_profiles up
   where up.user_id = public._conta_crm_usuario_de_bitrix(p_cuenta, p_dueno) and up.account_id = p_cuenta and up.active;
  select count(*), coalesce(bool_or(up.user_id = v_user), false) into v_julios, v_julio from public.user_profiles up
   where up.account_id = p_cuenta and up.active and up.role = 'admin' and public._conta_crm_persona_nombre(p_cuenta, up.user_id) ~* '^\s*julio\M';
  if p_encender and v_julio and v_julios = 1 then
    update public.conta_bitrix_chats_ajuste a set directos_de = v_user, cambiado_at = now() where a.account_id = p_cuenta;
  end if;
  return jsonb_build_object('la_conexion_tiene_usuario_en_sumied', (v_user is not null)::int, 'la_conexion_es_de_julio', (v_julio and v_julios = 1)::int, 'cuantos_julios', v_julios);
end $$;

create or replace function public.conta_bitrix_chats_estado(p_cuenta uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'encendido', coalesce((select a.encendido::int from public.conta_bitrix_chats_ajuste a where a.account_id = p_cuenta), 0),
    'chats', count(*) filter (where not c.excluido and c.directo_con is null), 'chats_excluidos', count(*) filter (where c.excluido),
    'mensajes_en_bitrix', coalesce(sum(c.mensajes) filter (where not c.excluido), 0),
    'chats_al_dia', count(*) filter (where not c.excluido and c.completo_at is not null),
    'chats_con_fallo', count(*) filter (where c.error is not null),
    'chats_sin_nadie_en_sumied', count(*) filter (where c.gente_at is not null and not exists (select 1 from public.conta_crm_chat_miembro m where m.chat_id = c.chat_id)),
    'directos_encendidos', coalesce((select (a.directos_de is not null)::int from public.conta_bitrix_chats_ajuste a where a.account_id = p_cuenta), 0),
    'directos', count(*) filter (where not c.excluido and c.directo_con is not null),
    'directos_al_dia', count(*) filter (where not c.excluido and c.directo_con is not null and c.completo_at is not null),
    'directos_que_solo_ve_su_dueno', count(*) filter (where c.directo_con is not null and c.chat_id is not null and (select count(*) from public.conta_crm_chat_miembro m where m.chat_id = c.chat_id) = 1),
    'directos_mensajes', (select count(*) from public.conta_bitrix_chat_par p join public.conta_bitrix_chat d on d.account_id = p.account_id and d.bitrix_id = p.bitrix_id where p.account_id = p_cuenta and d.directo_con is not null),
    'mensajes_copiados', (select count(*) from public.conta_bitrix_chat_par p where p.account_id = p_cuenta),
    'mensajes_de_quien_no_tiene_usuario', (select count(*) from public.conta_bitrix_chat_par p join public.conta_crm_comentario x on x.id = p.comentario_id
                                            where p.account_id = p_cuenta and x.tipo = 'mensaje' and x.autor_id is null),
    'archivos_hechos', (select count(*) from public.conta_bitrix_chat_archivo f where f.account_id = p_cuenta and f.estado = 'hecho'),
    'archivos_pendientes', (select count(*) from public.conta_bitrix_chat_archivo f where f.account_id = p_cuenta and f.estado = 'pendiente'),
    'archivos_que_no_se_pueden', (select count(*) from public.conta_bitrix_chat_archivo f where f.account_id = p_cuenta and f.estado = 'no_se_puede'))
    from public.conta_bitrix_chat c where c.account_id = p_cuenta
$$;

revoke all on function public.conta_bitrix_directo_gente(uuid, bigint) from public, anon, authenticated;
revoke all on function public.conta_bitrix_directos_de(uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.conta_bitrix_directo_gente(uuid, bigint) to service_role;
grant execute on function public.conta_bitrix_directos_de(uuid, text, boolean) to service_role;

do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
