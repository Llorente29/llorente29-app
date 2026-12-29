-- supabase/migrations/20261229T1000_pfqogm_chb6_clave_de_los_directos.sql
--
-- CHB6 · Una clave de Bitrix24 aparte, la de cada uno, para traer sus mensajes directos. Rama claude/project-thread-pfqogm.
-- La conexión de las tareas es de otra persona: con ella saldrían sus conversaciones y no las de Julio (29/12). SOLO AÑADE: tres columnas que
-- admiten nulos y cuatro funciones. No toca la conexión, ni la clave de las tareas (tareas_ref), ni enciende nada al aplicarse.
--   · conta_bitrix_directos_guardar(cuenta, usuario, dirección, bitrix): solo el servidor. La llama conta-bitrix-leer con el usuario que la ha
--     pegado y el número que Bitrix24 dice que es el dueño de esa clave. Si no son la misma persona, no se guarda.
--   · conta_bitrix_directos_mio(cuenta): lo que ve cada uno de lo suyo. Nunca la dirección, ni de quién es la de otro.
--   · conta_bitrix_directos_quitar(cuenta): la quita quien la puso, también de Vault. Lo copiado se queda.
--   · conta_bitrix_directos_secreto(cuenta): la dirección, solo para el servidor.
-- Se puede pasar dos veces. Nada en el camino del pedido. Prueba: supabase/staging/sql/20261229_chb6_clave_directos_prueba.sql
-- Vuelta atrás: supabase/vuelta-atras/20261229T1000_pfqogm_chb6_clave_de_los_directos.down.sql

alter table public.conta_bitrix_chats_ajuste add column if not exists directos_ref uuid;
alter table public.conta_bitrix_chats_ajuste add column if not exists directos_bitrix text;
alter table public.conta_bitrix_chats_ajuste add column if not exists directos_at timestamptz;
comment on column public.conta_bitrix_chats_ajuste.directos_ref is 'CHB6 · La clave de Bitrix24 de quien copia sus directos (directos_de), en Vault. Nunca sale a la pantalla.';

create or replace function public.conta_bitrix_directos_guardar(p_cuenta uuid, p_user uuid, p_url text, p_bitrix text)
returns void language plpgsql security definer set search_path = public, vault as $$
declare v_portal text; v_ref uuid; v_nombre text := 'conta_crm:bitrix24:' || p_cuenta::text || ':directos'; v_url text := coalesce(btrim(p_url), '');
  v_dueno uuid; a public.conta_bitrix_chats_ajuste;
begin
  select lower(c.portal) into v_portal from public.conta_crm c where c.account_id = p_cuenta and c.crm = 'bitrix24';
  if v_portal is null then raise exception 'Primero conecta Bitrix24.' using errcode = 'P0002'; end if;
  if v_url !~ '^https://[A-Za-z0-9.-]+/rest/[0-9]+/[A-Za-z0-9]+/?$' or lower(substring(v_url from '^https://([A-Za-z0-9.-]+)/rest/')) <> v_portal then
    raise exception 'La dirección tiene que ser del Bitrix24 conectado: https://%/rest/<número>/<clave>/.', v_portal using errcode = '22023';
  end if;
  if not exists (select 1 from public.user_profiles p where p.account_id = p_cuenta and p.user_id = p_user and p.active and p.role = 'admin' and p.suspended_at is null) then
    raise exception 'Solo un administrador de la cuenta.' using errcode = '42501';
  end if;
  -- La persona de Bitrix24 dueña de la clave tiene que ser quien la pega: con la de otro saldrían las conversaciones de otro.
  v_dueno := public._conta_crm_unido_final(p_cuenta, public._conta_crm_usuario_de_bitrix(p_cuenta, p_bitrix));
  if v_dueno is null then
    raise exception 'No se ha guardado. Esa clave es de un usuario de Bitrix24 que en Sumied no está unido a nadie: únelo al tuyo en «Responsables de Bitrix24».' using errcode = '22023';
  end if;
  if v_dueno <> p_user then
    raise exception 'No se ha guardado. Esa clave es de otra persona: créala en Bitrix24 con tu propio usuario.' using errcode = '22023';
  end if;
  insert into public.conta_bitrix_chats_ajuste (account_id) values (p_cuenta) on conflict (account_id) do nothing;
  select * into a from public.conta_bitrix_chats_ajuste x where x.account_id = p_cuenta for update;
  if a.directos_de is not null and a.directos_de <> p_user then
    raise exception 'No se ha guardado. Otra persona de la cuenta ya copia sus mensajes directos, y de momento solo puede hacerlo una.' using errcode = '23505';
  end if;
  v_ref := a.directos_ref;
  if v_ref is null or not exists (select 1 from vault.secrets s where s.id = v_ref) then
    select s.id into v_ref from vault.secrets s where s.name = v_nombre;
  end if;
  if v_ref is not null then perform vault.update_secret(v_ref, v_url, v_nombre, 'Clave de Bitrix24 de quien copia sus mensajes directos a Sumied');
  else v_ref := vault.create_secret(v_url, v_nombre, 'Clave de Bitrix24 de quien copia sus mensajes directos a Sumied'); end if;
  update public.conta_bitrix_chats_ajuste x set directos_ref = v_ref, directos_bitrix = p_bitrix, directos_de = p_user, directos_at = now(), cambiado_at = now()
   where x.account_id = p_cuenta;
end $$;

create or replace function public.conta_bitrix_directos_quitar(p_cuenta uuid)
returns jsonb language plpgsql security definer set search_path = public, vault as $$
declare v_ref uuid;
begin
  if auth.uid() is null then raise exception 'Hay que entrar.' using errcode = '42501'; end if;
  select x.directos_ref into v_ref from public.conta_bitrix_chats_ajuste x where x.account_id = p_cuenta and x.directos_de = auth.uid() for update;
  if v_ref is null then return jsonb_build_object('frase', 'No tenías ninguna clave guardada.'); end if;
  update public.conta_bitrix_chats_ajuste x set directos_ref = null, directos_bitrix = null, directos_de = null, directos_at = null, cambiado_at = now() where x.account_id = p_cuenta;
  delete from vault.secrets s where s.id = v_ref and s.name = 'conta_crm:bitrix24:' || p_cuenta::text || ':directos';
  return jsonb_build_object('frase', 'Clave borrada de Sumied. Bórrala también en Bitrix24. Las conversaciones ya copiadas se quedan.');
end $$;

-- Solo lo de quien pregunta. Si la tiene puesta otra persona, se dice que está ocupado y nada más.
create or replace function public.conta_bitrix_directos_mio(p_cuenta uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when public.current_user_es_admin_de(p_cuenta) then (
    select jsonb_build_object('portal', c.portal, 'clave', coalesce(a.directos_de = auth.uid() and a.directos_ref is not null, false),
             'ocupado', coalesce(a.directos_de <> auth.uid(), false), 'encendido', coalesce(a.encendido, false),
             'cuando', case when a.directos_de = auth.uid() then a.directos_at end,
             'conversaciones', case when a.directos_de = auth.uid() then (select count(*) from public.conta_bitrix_chat d where d.account_id = p_cuenta and d.directo_con is not null and not d.excluido) else 0 end,
             'al_dia', case when a.directos_de = auth.uid() then (select count(*) from public.conta_bitrix_chat d where d.account_id = p_cuenta and d.directo_con is not null and not d.excluido and d.completo_at is not null) else 0 end)
      from public.conta_crm c left join public.conta_bitrix_chats_ajuste a on a.account_id = c.account_id
     where c.account_id = p_cuenta and c.crm = 'bitrix24') end
$$;

create or replace function public.conta_bitrix_directos_secreto(p_cuenta uuid)
returns text language sql stable security definer set search_path = public, vault as $$
  select s.decrypted_secret::text from public.conta_bitrix_chats_ajuste a join vault.decrypted_secrets s on s.id = a.directos_ref
   where a.account_id = p_cuenta and a.directos_de is not null
$$;

revoke all on function public.conta_bitrix_directos_guardar(uuid, uuid, text, text) from public, anon, authenticated;
revoke all on function public.conta_bitrix_directos_secreto(uuid) from public, anon, authenticated;
revoke all on function public.conta_bitrix_directos_quitar(uuid) from public, anon;
revoke all on function public.conta_bitrix_directos_mio(uuid) from public, anon;
grant execute on function public.conta_bitrix_directos_guardar(uuid, uuid, text, text) to service_role;
grant execute on function public.conta_bitrix_directos_secreto(uuid) to service_role;
grant execute on function public.conta_bitrix_directos_quitar(uuid) to authenticated, service_role;
grant execute on function public.conta_bitrix_directos_mio(uuid) to authenticated, service_role;

do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
