-- supabase/migrations/20261221T2200_lzr0vh_btar_clave_tareas.sql
--
-- BTAR · La clave para leer las TAREAS de Bitrix24 (Julio, 21/12: «Un webhook nuevo solo para tareas»). SOLO AÑADE: cuatro
-- columnas que admiten nulos en conta_crm y cuatro funciones nuevas. No cambia nada de lo que existe: ni la clave de leer
-- (url_ref, la de la copia de cada 5 minutos) ni la de escribir (escribir_ref).
--
--   · conta_crm.tareas_ref: el webhook entrante de un administrador de Bitrix24 (permisos task, im y disk), en Vault
--     («conta_crm:bitrix24:<cuenta>:tareas»), con quién lo puso, cuándo y qué permisos tenía al ponerlo.
--   · conta_crm_tareas_clave_guardar(cuenta, dirección, permisos, quién): solo service_role. La llama conta-bitrix-leer
--     después de comprobar quién la pega (administrador o encargado) y de preguntar a Bitrix24 sus permisos.
--   · conta_crm_tareas_clave_quitar(cuenta): el administrador o el encargado la borra, también de Vault.
--   · conta_crm_tareas_clave_estado(cuenta): lo que ve «Copia de Bitrix24». Nunca la dirección.
--   · conta_crm_tareas_clave_secreto(cuenta): la dirección, solo para service_role.
-- Se puede pasar dos veces. Vuelta atrás: supabase/vuelta-atras/20261221T2200_lzr0vh_btar_clave_tareas.down.sql

alter table public.conta_crm add column if not exists tareas_ref uuid;
alter table public.conta_crm add column if not exists tareas_por_name text;
alter table public.conta_crm add column if not exists tareas_at timestamptz;
alter table public.conta_crm add column if not exists tareas_permisos jsonb;
comment on column public.conta_crm.tareas_ref is 'BTAR · La clave para leer las tareas del CRM, en Vault (aparte de url_ref y de escribir_ref). Nunca sale a la pantalla.';

create or replace function public.conta_crm_tareas_clave_guardar(p_account uuid, p_url text, p_permisos jsonb, p_quien text)
returns void language plpgsql volatile security definer set search_path = public, vault as $$
declare v_fila public.conta_crm; v_ref uuid; v_nombre text := 'conta_crm:bitrix24:' || p_account::text || ':tareas';
  v_url text := coalesce(trim(p_url), '');
  v_portal text := lower(substring(coalesce(trim(p_url), '') from '^https://([A-Za-z0-9.-]+)/rest/'));
begin
  select * into v_fila from public.conta_crm where account_id = p_account and crm = 'bitrix24' for update;
  if v_fila.account_id is null then raise exception 'Primero conecta Bitrix24.' using errcode = 'P0002'; end if;
  if v_url !~ '^https://[A-Za-z0-9.-]+/rest/[0-9]+/[A-Za-z0-9]+/?$' then
    raise exception 'La dirección es como https://<tu portal>/rest/<número>/<clave>/.' using errcode = '22023';
  end if;
  if v_portal is distinct from lower(v_fila.portal) then
    raise exception 'Esa dirección es de otro portal (%), no del conectado (%).', v_portal, v_fila.portal using errcode = '22023';
  end if;
  v_ref := v_fila.tareas_ref;
  if v_ref is null or not exists (select 1 from vault.secrets where id = v_ref) then
    select id into v_ref from vault.secrets where name = v_nombre;
  end if;
  if v_ref is not null then perform vault.update_secret(v_ref, v_url, v_nombre, 'Clave para leer las tareas del CRM de una cuenta de Sumied');
  else v_ref := vault.create_secret(v_url, v_nombre, 'Clave para leer las tareas del CRM de una cuenta de Sumied'); end if;
  update public.conta_crm set tareas_ref = v_ref, tareas_por_name = coalesce(nullif(trim(p_quien), ''), 'una persona de la cuenta'),
         tareas_at = now(), tareas_permisos = p_permisos
   where account_id = p_account and crm = 'bitrix24';
end $$;
revoke all on function public.conta_crm_tareas_clave_guardar(uuid, text, jsonb, text) from public, anon, authenticated;
grant execute on function public.conta_crm_tareas_clave_guardar(uuid, text, jsonb, text) to service_role;

create or replace function public.conta_crm_tareas_clave_quitar(p_account uuid)
returns jsonb language plpgsql volatile security definer set search_path = public, vault as $$
declare v_ref uuid;
begin
  if not public.current_user_is_admin_or_manager_of(p_account) then
    raise exception 'Solo un administrador o un encargado de la cuenta.' using errcode = '42501';
  end if;
  select tareas_ref into v_ref from public.conta_crm where account_id = p_account and crm = 'bitrix24' for update;
  if v_ref is null then return jsonb_build_object('frase', 'No había ninguna clave de tareas guardada.'); end if;
  update public.conta_crm set tareas_ref = null, tareas_por_name = null, tareas_at = null, tareas_permisos = null
   where account_id = p_account and crm = 'bitrix24';
  delete from vault.secrets where id = v_ref and name = 'conta_crm:bitrix24:' || p_account::text || ':tareas';
  return jsonb_build_object('frase', 'Clave de tareas borrada de Sumied. Bórrala también en Bitrix24. La copia de clientes y chats sigue igual.');
end $$;
revoke all on function public.conta_crm_tareas_clave_quitar(uuid) from public, anon;
grant execute on function public.conta_crm_tareas_clave_quitar(uuid) to authenticated, service_role;

create or replace function public.conta_crm_tareas_clave_estado(p_account uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when public.current_user_is_admin_or_manager_of(p_account) then (
    select jsonb_build_object('portal', c.portal, 'clave', c.tareas_ref is not null, 'quien', c.tareas_por_name, 'cuando', c.tareas_at)
      from public.conta_crm c where c.account_id = p_account and c.crm = 'bitrix24') end
$$;
revoke all on function public.conta_crm_tareas_clave_estado(uuid) from public, anon;
grant execute on function public.conta_crm_tareas_clave_estado(uuid) to authenticated, service_role;

create or replace function public.conta_crm_tareas_clave_secreto(p_account uuid)
returns text language sql stable security definer set search_path = public, vault as $$
  select s.decrypted_secret::text from public.conta_crm c join vault.decrypted_secrets s on s.id = c.tareas_ref
   where c.account_id = p_account and c.crm = 'bitrix24'
$$;
revoke all on function public.conta_crm_tareas_clave_secreto(uuid) from public, anon, authenticated;
grant execute on function public.conta_crm_tareas_clave_secreto(uuid) to service_role;
