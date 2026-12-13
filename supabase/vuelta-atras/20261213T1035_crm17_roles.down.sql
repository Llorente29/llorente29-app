-- supabase/vuelta-atras/20261213T1035_crm17_roles.down.sql
--
-- CRM17 · Vuelta atrás de la 1035: deja las políticas de conta_crm_registro, conta_crm_tarea, conta_crm_inf_ficha y
-- conta_crm_inf_respuesta, y las funciones _conta_crm_mi_rol, _conta_crm_puede, _conta_crm_tarea_permiso,
-- _conta_crm_admin_de y conta_crm_persona_guardar, como estaban antes (sacadas de la base con CRM16, byte a byte con
-- pg_get_functiondef y pg_policies). Las personas con un rol que antes no existía (comercial o uno propio) pasan a
-- empleado, para poder volver a poner la comprobación de los cuatro de antes. Quita los roles del despacho
-- (conta_crm_rol_def) y las funciones nuevas. Antes, el front tiene que dejar de leerlos (la versión sin CRM17).

-- Primero las políticas (dejan de usar las funciones nuevas).
drop policy if exists conta_crm_inf_ficha_ver on public.conta_crm_inf_ficha;
create policy conta_crm_inf_ficha_ver on public.conta_crm_inf_ficha as PERMISSIVE for SELECT to authenticated using (((account_id = ANY (( SELECT current_user_account_ids() AS current_user_account_ids)::uuid[])) AND ((( SELECT _conta_crm_mi_rol() AS _conta_crm_mi_rol) = ANY (ARRAY['administrador'::text, 'lectura'::text])) OR (responsable_id IS NULL) OR (responsable_id = ( SELECT auth.uid() AS uid)) OR ((( SELECT _conta_crm_mi_rol() AS _conta_crm_mi_rol) = 'encargado'::text) AND (equipo = ( SELECT _conta_crm_mi_equipo() AS _conta_crm_mi_equipo))))));
drop policy if exists conta_crm_inf_respuesta_ver on public.conta_crm_inf_respuesta;
create policy conta_crm_inf_respuesta_ver on public.conta_crm_inf_respuesta as PERMISSIVE for SELECT to authenticated using (((account_id = ANY (( SELECT current_user_account_ids() AS current_user_account_ids)::uuid[])) AND ((( SELECT _conta_crm_mi_rol() AS _conta_crm_mi_rol) = ANY (ARRAY['administrador'::text, 'lectura'::text])) OR (responsable_id IS NULL) OR (responsable_id = ( SELECT auth.uid() AS uid)) OR ((( SELECT _conta_crm_mi_rol() AS _conta_crm_mi_rol) = 'encargado'::text) AND (equipo = ( SELECT _conta_crm_mi_equipo() AS _conta_crm_mi_equipo))))));
drop policy if exists conta_crm_registro_cambiar on public.conta_crm_registro;
create policy conta_crm_registro_cambiar on public.conta_crm_registro as PERMISSIVE for UPDATE to authenticated using (((account_id = ANY (( SELECT current_user_account_ids() AS current_user_account_ids)::uuid[])) AND ((( SELECT _conta_crm_mi_rol() AS _conta_crm_mi_rol) = 'administrador'::text) OR ((( SELECT _conta_crm_mi_rol() AS _conta_crm_mi_rol) = ANY (ARRAY['encargado'::text, 'empleado'::text])) AND ((responsable_id IS NULL) OR (responsable_id = ( SELECT auth.uid() AS uid)) OR ((( SELECT _conta_crm_mi_rol() AS _conta_crm_mi_rol) = 'encargado'::text) AND (equipo = ( SELECT _conta_crm_mi_equipo() AS _conta_crm_mi_equipo)))))))) with check (((account_id = ANY (( SELECT current_user_account_ids() AS current_user_account_ids)::uuid[])) AND ((( SELECT _conta_crm_mi_rol() AS _conta_crm_mi_rol) = 'administrador'::text) OR ((( SELECT _conta_crm_mi_rol() AS _conta_crm_mi_rol) = ANY (ARRAY['encargado'::text, 'empleado'::text])) AND ((responsable_id IS NULL) OR (responsable_id = ( SELECT auth.uid() AS uid)) OR ((( SELECT _conta_crm_mi_rol() AS _conta_crm_mi_rol) = 'encargado'::text) AND (equipo = ( SELECT _conta_crm_mi_equipo() AS _conta_crm_mi_equipo))))))));
drop policy if exists conta_crm_registro_crear on public.conta_crm_registro;
create policy conta_crm_registro_crear on public.conta_crm_registro as PERMISSIVE for INSERT to authenticated with check (((account_id = ANY (( SELECT current_user_account_ids() AS current_user_account_ids)::uuid[])) AND ((( SELECT _conta_crm_mi_rol() AS _conta_crm_mi_rol) = 'administrador'::text) OR ((( SELECT _conta_crm_mi_rol() AS _conta_crm_mi_rol) = ANY (ARRAY['encargado'::text, 'empleado'::text])) AND ((responsable_id IS NULL) OR (responsable_id = ( SELECT auth.uid() AS uid)) OR ((( SELECT _conta_crm_mi_rol() AS _conta_crm_mi_rol) = 'encargado'::text) AND (equipo = ( SELECT _conta_crm_mi_equipo() AS _conta_crm_mi_equipo))))))));
drop policy if exists conta_crm_registro_ver on public.conta_crm_registro;
create policy conta_crm_registro_ver on public.conta_crm_registro as PERMISSIVE for SELECT to authenticated using (((account_id = ANY (( SELECT current_user_account_ids() AS current_user_account_ids)::uuid[])) AND ((( SELECT _conta_crm_mi_rol() AS _conta_crm_mi_rol) = ANY (ARRAY['administrador'::text, 'lectura'::text])) OR (responsable_id IS NULL) OR (responsable_id = ( SELECT auth.uid() AS uid)) OR ((( SELECT _conta_crm_mi_rol() AS _conta_crm_mi_rol) = 'encargado'::text) AND (equipo = ( SELECT _conta_crm_mi_equipo() AS _conta_crm_mi_equipo))))));
drop policy if exists conta_crm_tarea_cambiar on public.conta_crm_tarea;
create policy conta_crm_tarea_cambiar on public.conta_crm_tarea as PERMISSIVE for ALL to authenticated using (((account_id = ANY (( SELECT current_user_account_ids() AS current_user_account_ids)::uuid[])) AND ((( SELECT _conta_crm_mi_rol() AS _conta_crm_mi_rol) = 'administrador'::text) OR ((( SELECT _conta_crm_mi_rol() AS _conta_crm_mi_rol) = ANY (ARRAY['encargado'::text, 'empleado'::text])) AND ((responsable_id IS NULL) OR (responsable_id = ( SELECT auth.uid() AS uid)) OR (creada_por = ( SELECT auth.uid() AS uid)) OR ((( SELECT _conta_crm_mi_rol() AS _conta_crm_mi_rol) = 'encargado'::text) AND (equipo = ( SELECT _conta_crm_mi_equipo() AS _conta_crm_mi_equipo))) OR (id IN ( SELECT _conta_crm_mis_tareas(true) AS _conta_crm_mis_tareas))))))) with check (((account_id = ANY (( SELECT current_user_account_ids() AS current_user_account_ids)::uuid[])) AND ((( SELECT _conta_crm_mi_rol() AS _conta_crm_mi_rol) = 'administrador'::text) OR ((( SELECT _conta_crm_mi_rol() AS _conta_crm_mi_rol) = ANY (ARRAY['encargado'::text, 'empleado'::text])) AND ((responsable_id IS NULL) OR (responsable_id = ( SELECT auth.uid() AS uid)) OR (creada_por = ( SELECT auth.uid() AS uid)) OR ((( SELECT _conta_crm_mi_rol() AS _conta_crm_mi_rol) = 'encargado'::text) AND (equipo = ( SELECT _conta_crm_mi_equipo() AS _conta_crm_mi_equipo))) OR (id IN ( SELECT _conta_crm_mis_tareas(true) AS _conta_crm_mis_tareas)))))));
drop policy if exists conta_crm_tarea_ver on public.conta_crm_tarea;
create policy conta_crm_tarea_ver on public.conta_crm_tarea as PERMISSIVE for SELECT to authenticated using (((account_id = ANY (( SELECT current_user_account_ids() AS current_user_account_ids)::uuid[])) AND ((( SELECT _conta_crm_mi_rol() AS _conta_crm_mi_rol) = ANY (ARRAY['administrador'::text, 'lectura'::text])) OR (responsable_id IS NULL) OR (responsable_id = ( SELECT auth.uid() AS uid)) OR (creada_por = ( SELECT auth.uid() AS uid)) OR ((( SELECT _conta_crm_mi_rol() AS _conta_crm_mi_rol) = 'encargado'::text) AND (equipo = ( SELECT _conta_crm_mi_equipo() AS _conta_crm_mi_equipo))) OR (id IN ( SELECT _conta_crm_mis_tareas(false) AS _conta_crm_mis_tareas)))));

-- Las funciones de antes.
CREATE OR REPLACE FUNCTION public._conta_crm_admin_de(p_cuenta uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select auth.uid() is not null
     and p_cuenta = any (public.current_user_account_ids()::uuid[])
     and (public.current_user_is_admin()
          or coalesce((select r.rol from public.conta_crm_rol r where r.account_id = p_cuenta and r.user_id = auth.uid()),
                      case when public.current_user_is_admin_of(p_cuenta) then 'administrador' end) is not distinct from 'administrador')
$function$
;
CREATE OR REPLACE FUNCTION public._conta_crm_mi_rol()
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select case
    when auth.uid() is null then null
    when public.current_user_is_admin() then 'administrador'
    else coalesce(
      (select r.rol from public.conta_crm_rol r where r.account_id = public._cuenta_activa() and r.user_id = auth.uid()),
      case when public.current_user_is_admin_of(public._cuenta_activa()) then 'administrador' else 'empleado' end)
  end
$function$
;
CREATE OR REPLACE FUNCTION public._conta_crm_puede(p_cuenta uuid, p_responsable uuid, p_equipo text, p_cambiar boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_rol text;
begin
  if auth.uid() is null then return true; end if;  -- el servidor (service_role, funciones, el trabajador)
  if not public.belongs_to_account(p_cuenta) then return false; end if;
  v_rol := public._conta_crm_mi_rol();
  if v_rol = 'administrador' then return true; end if;
  if v_rol = 'lectura' then return not p_cambiar; end if;
  if p_responsable is null or p_responsable = auth.uid() then return true; end if;
  return v_rol = 'encargado' and p_equipo is not null and p_equipo = public._conta_crm_mi_equipo();
end $function$
;
CREATE OR REPLACE FUNCTION public._conta_crm_tarea_permiso(p_tarea uuid, p_cambiar boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  t record; v_rol text; v_yo uuid := auth.uid();
begin
  if v_yo is null then return true; end if;
  select account_id, responsable_id, equipo, creada_por into t from public.conta_crm_tarea where id = p_tarea;
  if t.account_id is null or not (t.account_id = any (public.current_user_account_ids()::uuid[])) then return false; end if;
  v_rol := public._conta_crm_mi_rol();
  if v_rol = 'administrador' then return true; end if;
  if v_rol = 'lectura' then return not p_cambiar; end if;
  if t.responsable_id is null or t.responsable_id = v_yo or t.creada_por = v_yo then return true; end if;
  if v_rol = 'encargado' and t.equipo is not null and t.equipo = public._conta_crm_mi_equipo() then return true; end if;
  return exists (select 1 from public.conta_crm_tarea_persona p where p.tarea_id = p_tarea and p.user_id = v_yo
                    and (not p_cambiar or p.papel = 'colaborador'));
end $function$
;
CREATE OR REPLACE FUNCTION public.conta_crm_persona_guardar(p_cuenta uuid, p_persona uuid, p_datos jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v public.conta_crm_persona;
  v_nueva boolean := false;
  v_txt text;
  v_user uuid;
  v_bx text;
  v_rol text;
  v_otra text;
begin
  if not public._conta_crm_admin_de(p_cuenta) then
    raise exception 'El equipo lo monta el administrador del CRM.' using errcode = '42501';
  end if;
  if p_datos is null or jsonb_typeof(p_datos) <> 'object' then raise exception 'Faltan los datos.' using errcode = '22023'; end if;

  if p_datos ? 'user_id' then v_user := nullif(p_datos ->> 'user_id', '')::uuid; end if;
  if p_datos ? 'bitrix_id' then v_bx := nullif(btrim(p_datos ->> 'bitrix_id'), ''); end if;

  if p_persona is not null then
    select * into v from public.conta_crm_persona where id = p_persona and account_id = p_cuenta for update;
    if v.id is null then raise exception 'Esa persona no es de este despacho.' using errcode = 'P0002'; end if;
  elsif v_user is not null then
    select * into v from public.conta_crm_persona where account_id = p_cuenta and user_id = v_user for update;
  elsif v_bx is not null then
    select * into v from public.conta_crm_persona where account_id = p_cuenta and bitrix_id = v_bx for update;
  end if;
  if v.id is null then
    v_nueva := true;
    insert into public.conta_crm_persona (account_id, creado_por, cambiado_por) values (p_cuenta, auth.uid(), auth.uid()) returning * into v;
  end if;

  if p_datos ? 'nombre' then
    v_txt := nullif(btrim(p_datos ->> 'nombre'), '');
    if v_txt is not null and length(v_txt) > 80 then raise exception 'El nombre, hasta 80 letras.' using errcode = '22023'; end if;
    v.nombre := v_txt;
  end if;
  if p_datos ? 'correo' then
    v_txt := lower(nullif(btrim(p_datos ->> 'correo'), ''));
    if v_txt is not null and v_txt !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'El correo no es válido.' using errcode = '22023'; end if;
    v.correo := v_txt;
  end if;
  if p_datos ? 'movil' then
    v_txt := nullif(btrim(p_datos ->> 'movil'), '');
    v.movil := case when v_txt is null then null else coalesce(public._conta_crm_tel(v_txt), v_txt) end;
    if v_txt is not null and length(regexp_replace(v_txt, '\D', '', 'g')) < 6 then raise exception 'El móvil no es válido.' using errcode = '22023'; end if;
  end if;
  if p_datos ? 'cargo' then
    v_txt := nullif(btrim(p_datos ->> 'cargo'), '');
    if v_txt is not null and length(v_txt) > 80 then raise exception 'El cargo, hasta 80 letras.' using errcode = '22023'; end if;
    v.cargo := v_txt;
  end if;
  if p_datos ? 'foto_ruta' then
    v_txt := nullif(btrim(p_datos ->> 'foto_ruta'), '');
    if v_txt is not null and v_txt not like p_cuenta::text || '/equipo/%' then raise exception 'Esa foto no es de este despacho.' using errcode = '22023'; end if;
    v.foto_ruta := v_txt;
  end if;
  if p_datos ? 'user_id' then
    if v_user is not null and not exists (select 1 from public.user_profiles p where p.account_id = p_cuenta and p.user_id = v_user) then
      raise exception 'Ese usuario no es de este despacho.' using errcode = '22023';
    end if;
    if v_user is not null and exists (select 1 from public.conta_crm_persona o where o.account_id = p_cuenta and o.user_id = v_user and o.id <> v.id) then
      raise exception 'Ese usuario de Sumied ya es de otra persona del equipo.' using errcode = '23505';
    end if;
    v.user_id := v_user;
  end if;
  if p_datos ? 'bitrix_id' then
    if v_bx is not null and not exists (select 1 from public.conta_crm_bitrix_usuario b where b.account_id = p_cuenta and b.bitrix_id = v_bx) then
      raise exception 'Ese usuario de Bitrix24 no está en la copia de este despacho.' using errcode = '22023';
    end if;
    select coalesce(o.nombre, 'otra persona') into v_otra from public.conta_crm_persona o
     where o.account_id = p_cuenta and o.bitrix_id = v_bx and o.id <> v.id;
    if found then raise exception 'Ese usuario de Bitrix24 ya está unido a %.', v_otra using errcode = '23505'; end if;
    v.bitrix_id := v_bx;
  end if;

  -- Sin nombre propio solo vale si lo trae Bitrix24 o su usuario de Sumied.
  if v.nombre is null and v.bitrix_id is null and v.user_id is null then
    raise exception 'Escribe el nombre.' using errcode = '22023';
  end if;

  update public.conta_crm_persona
     set nombre = v.nombre, correo = v.correo, movil = v.movil, cargo = v.cargo, foto_ruta = v.foto_ruta,
         user_id = v.user_id, bitrix_id = v.bitrix_id, cambiado_at = now(), cambiado_por = auth.uid()
   where id = v.id;

  if p_datos ? 'rol' and nullif(p_datos ->> 'rol', '') is not null then
    v_rol := p_datos ->> 'rol';
    if v_rol not in ('administrador', 'encargado', 'empleado', 'lectura') then raise exception 'Rol desconocido.' using errcode = '22023'; end if;
    if v.user_id is null then raise exception 'El rol es para quien tiene usuario de Sumied.' using errcode = '22023'; end if;
    if v.user_id = auth.uid() and v_rol <> 'administrador' then
      raise exception 'No puedes quitarte a ti mismo el papel de administrador.' using errcode = '22023';
    end if;
    insert into public.conta_crm_rol (account_id, user_id, rol, cambiado_por, cambiado_at)
    values (p_cuenta, v.user_id, v_rol, auth.uid(), now())
    on conflict (account_id, user_id) do update set rol = excluded.rol, cambiado_por = excluded.cambiado_por, cambiado_at = now();
  end if;

  return jsonb_build_object('id', v.id, 'clave', case when v.user_id is not null then 'u:' || v.user_id::text else 'p:' || v.id::text end,
    'nueva', v_nueva,
    'texto', case when v_nueva then coalesce(v.nombre, 'La persona') || ' ya está en el equipo.' else 'Guardado.' end);
end $function$
;
revoke all on function public._conta_crm_puede(uuid, uuid, text, boolean) from public, anon, authenticated;
grant execute on function public._conta_crm_puede(uuid, uuid, text, boolean) to service_role;

-- Los roles de las personas, a los cuatro de antes.
update public.conta_crm_rol set rol = 'empleado'
 where rol not in ('administrador', 'encargado', 'empleado', 'lectura');
alter table public.conta_crm_rol drop constraint if exists conta_crm_rol_clave_check;
alter table public.conta_crm_rol drop constraint if exists conta_crm_rol_rol_check;
alter table public.conta_crm_rol add constraint conta_crm_rol_rol_check
  check (rol = any (array['administrador'::text, 'encargado'::text, 'empleado'::text, 'lectura'::text]));

-- Lo nuevo, fuera.
drop function if exists public.conta_crm_rol_borrar(uuid, text, text);
drop function if exists public.conta_crm_rol_guardar(uuid, text, jsonb);
drop function if exists public.conta_crm_rol_personas(uuid);
drop function if exists public.conta_crm_roles(uuid);
drop function if exists public._conta_crm_mi_gente(text);
drop function if exists public._conta_crm_gente_de(uuid, uuid);
drop function if exists public._conta_crm_departamento_usuarios(uuid);
drop function if exists public._conta_crm_cambio();
drop function if exists public._conta_crm_alcance(text);
drop function if exists public._conta_crm_nivel(jsonb);
drop function if exists public._conta_crm_mis_permisos();
drop function if exists public._conta_crm_rol_de(uuid, uuid);
drop function if exists public._conta_crm_roles_de(uuid);
drop function if exists public._conta_crm_rol_serie();
drop table if exists public.conta_crm_rol_def;
