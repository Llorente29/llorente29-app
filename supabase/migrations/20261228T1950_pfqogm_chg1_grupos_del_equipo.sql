-- CHG1 · Los grupos de Bitrix24 «Resumen diario», «General» y «Cobros», en el chat de Sumied, con el equipo dentro. Rama claude/project-thread-pfqogm.
-- Julio, 28/12: «si hazlo», a la pregunta de preparar el paso de esos tres grupos.
--
-- SOLO AÑADE: dos funciones del servidor y, en Asesoría QBO, los grupos que falten y su gente. No quita ni cambia a nadie, no
-- escribe mensajes, no avisa a nadie y no toca Bitrix24. El historial no va aquí. Nada en el camino del pedido.
--   · Quién entra: la gente del equipo con usuario activo en Sumied y sin baja, y los administradores de la cuenta (que administran el grupo).
--   · «Cobros» puede existir ya: es donde Sumied escribe solo las suspensiones y reactivaciones (SUS1). Se busca como lo busca
--     SUS1 (el del ajuste y, si no, por su nombre) y se le añade quien falte: nunca hay dos.
--   · Lo que pone la tanda lleva la marca 2026-12-28 19:50:00.433Z en creado_at y unido_at: por ella lo reconoce la vuelta atrás.
-- Donde no está esa cuenta (staging), solo quedan las funciones. Se puede pasar dos veces.
-- Prueba: supabase/staging/sql/20261228_chg1_grupos_del_equipo_prueba.sql
-- Vuelta atrás: supabase/vuelta-atras/20261228T1950_pfqogm_chg1_grupos_del_equipo.down.sql

create or replace function public._conta_crm_chat_equipo_poner(p_cuenta uuid, p_nombre text, p_descripcion text, p_marca timestamptz)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_chat uuid;
begin
  if lower(btrim(p_nombre)) = 'cobros' then
    select c.id into v_chat from public.conta_recobro_suspension_ajuste a
      join public.conta_crm_chat c on c.id = a.chat_id and c.account_id = p_cuenta and c.archivado_at is null
     where a.account_id = p_cuenta order by c.creado_at limit 1;
  end if;
  if v_chat is null then
    select c.id into v_chat from public.conta_crm_chat c
     where c.account_id = p_cuenta and c.tipo = 'grupo' and lower(btrim(c.nombre)) = lower(btrim(p_nombre)) and c.archivado_at is null
     order by c.creado_at limit 1;
  end if;
  if v_chat is null then
    insert into public.conta_crm_chat (account_id, tipo, nombre, descripcion, creado_por, creado_at, ultimo_at)
    values (p_cuenta, 'grupo', btrim(p_nombre), p_descripcion, null, p_marca, p_marca) returning id into v_chat;
  end if;
  insert into public.conta_crm_chat_miembro (chat_id, user_id, account_id, admin, puesto_por, unido_at)
  select v_chat, up.user_id, p_cuenta, bool_or(up.role = 'admin'), null, p_marca
    from public.user_profiles up
   where up.account_id = p_cuenta and up.active and up.user_id is not null
     and not exists (select 1 from public.conta_crm_persona b where b.account_id = p_cuenta and b.user_id = up.user_id and b.baja_at is not null)
     and (up.role = 'admin' or exists (select 1 from public.conta_crm_persona p where p.account_id = p_cuenta and p.user_id = up.user_id))
   group by up.user_id
  on conflict (chat_id, user_id) do nothing;
  return v_chat;
end $$;
revoke all on function public._conta_crm_chat_equipo_poner(uuid, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public._conta_crm_chat_equipo_poner(uuid, text, text, timestamptz) to service_role;
comment on function public._conta_crm_chat_equipo_poner(uuid, text, text, timestamptz) is
  'CHG1 · Un grupo del chat interno con todo el equipo dentro: el que ya hay con ese nombre o uno nuevo. Solo añade. Solo el servidor.';

-- Deshace lo de una marca: fuera quien entró con ella; el grupo que nació con ella se borra si nadie ha escrito y, si no, se archiva.
create or replace function public._conta_crm_chat_equipo_quitar(p_cuenta uuid, p_marca timestamptz)
returns integer language plpgsql security definer set search_path = public as $$
declare v_n integer;
begin
  update public.conta_crm_chat c set archivado_at = now()
   where c.account_id = p_cuenta and c.tipo = 'grupo' and c.creado_at = p_marca and c.archivado_at is null
     and exists (select 1 from public.conta_crm_comentario x where x.objeto = 'chat' and x.objeto_id = c.id);
  -- Un grupo con mensajes conserva a su gente: archivado, se sigue pudiendo leer.
  delete from public.conta_crm_chat_miembro m using public.conta_crm_chat c
   where c.id = m.chat_id and c.account_id = p_cuenta and m.unido_at = p_marca and c.creado_at <> p_marca;
  get diagnostics v_n = row_count;
  delete from public.conta_crm_chat c
   where c.account_id = p_cuenta and c.tipo = 'grupo' and c.creado_at = p_marca
     and not exists (select 1 from public.conta_crm_comentario x where x.objeto = 'chat' and x.objeto_id = c.id);
  return v_n;
end $$;
revoke all on function public._conta_crm_chat_equipo_quitar(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public._conta_crm_chat_equipo_quitar(uuid, timestamptz) to service_role;
comment on function public._conta_crm_chat_equipo_quitar(uuid, timestamptz) is
  'CHG1 · Vuelta atrás de _conta_crm_chat_equipo_poner por su marca. Un grupo con mensajes no se borra: se archiva. Solo el servidor.';

do $$
declare k constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655'; m constant timestamptz := '2026-12-28 19:50:00.433+00';
begin
  if not exists (select 1 from public.accounts where id = k) then raise notice 'CHG1: aquí no está la cuenta; solo quedan las funciones.'; return; end if;
  perform public._conta_crm_chat_equipo_poner(k, 'Resumen diario', 'El resumen de cada día del equipo. Antes, en Bitrix24.', m);
  perform public._conta_crm_chat_equipo_poner(k, 'General', 'Lo de todo el equipo. Antes, en Bitrix24.', m);
  perform public._conta_crm_chat_equipo_poner(k, 'Cobros', 'Clientes suspendidos por impago y reactivados. Lo escribe Sumied solo.', m);
end $$;
