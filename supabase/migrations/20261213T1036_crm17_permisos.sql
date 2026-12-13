-- cambia: public.conta_crm_rol · prueba: supabase/staging/sql/20261213_crm17_roles_prueba.sql
-- cambia: public.conta_crm_registro · prueba: supabase/staging/sql/20261213_crm17_roles_prueba.sql
-- cambia: public.conta_crm_tarea · prueba: supabase/staging/sql/20261213_crm17_roles_prueba.sql
-- cambia: public.conta_crm_inf_ficha · prueba: supabase/staging/sql/20261213_crm17_roles_prueba.sql
-- cambia: public.conta_crm_inf_respuesta · prueba: supabase/staging/sql/20261213_crm17_roles_prueba.sql
-- cambia: public._conta_crm_mi_rol · prueba: supabase/staging/sql/20261213_crm17_roles_prueba.sql
-- cambia: public._conta_crm_puede · prueba: supabase/staging/sql/20261213_crm17_roles_prueba.sql
-- cambia: public._conta_crm_tarea_permiso · prueba: supabase/staging/sql/20261213_crm17_roles_prueba.sql
-- cambia: public._conta_crm_admin_de · prueba: supabase/staging/sql/20261213_crm17_roles_prueba.sql
-- cambia: public.conta_crm_persona_guardar · prueba: supabase/staging/sql/20261213_crm17_roles_prueba.sql
--
-- supabase/migrations/20261213T1036_crm17_permisos.sql
--
-- CRM17 · Módulo 2 del mapa del CRM (Organización), PR 3: Roles y permisos, la parte que CAMBIA EN CALIENTE. La 1035
-- (que solo añade: la tabla de roles del despacho y las funciones que los leen y montan) va antes. Aquí: la
-- comprobación de conta_crm_rol.rol (amplía a cualquier clave de rol), _conta_crm_mi_rol (el «parecido» del rol),
-- las políticas de conta_crm_registro, conta_crm_tarea y de los resúmenes de informes, _conta_crm_puede,
-- _conta_crm_tarea_permiso, _conta_crm_admin_de y conta_crm_persona_guardar. Con los roles de serie, quien no tiene
-- rol ve y cambia lo mismo que antes; solo el Responsable de departamento ve más (lo de su departamento). Lo explica
-- entero la cabecera de la 1035.
--
-- Vuelta atrás: supabase/vuelta-atras/20261213T1036_crm17_permisos.down.sql.

-- Las cinco funciones que se reemplazan, guardadas tal cual están (la vuelta atrás las restaura byte a byte).
select public._respaldar_funcion('public._conta_crm_mi_rol()', '20261213T1036_crm17_permisos');
select public._respaldar_funcion('public._conta_crm_puede(uuid,uuid,text,boolean)', '20261213T1036_crm17_permisos');
select public._respaldar_funcion('public._conta_crm_tarea_permiso(uuid,boolean)', '20261213T1036_crm17_permisos');
select public._respaldar_funcion('public._conta_crm_admin_de(uuid)', '20261213T1036_crm17_permisos');
select public._respaldar_funcion('public.conta_crm_persona_guardar(uuid,uuid,jsonb)', '20261213T1036_crm17_permisos');

-- ── 1 · El rol de una persona y el nivel ─────────────────────────────────────────────────────────────────────────
-- El rol de una persona puede ser cualquiera del despacho (antes, solo los cuatro fijos).
alter table public.conta_crm_rol drop constraint if exists conta_crm_rol_rol_check;
alter table public.conta_crm_rol drop constraint if exists conta_crm_rol_clave_check;
alter table public.conta_crm_rol add constraint conta_crm_rol_clave_check check (rol ~ '^[a-z][a-z0-9_]{1,39}$');

create or replace function public._conta_crm_mi_rol() returns text
language sql stable security definer set search_path = public as $$
  select public._conta_crm_nivel(public._conta_crm_mis_permisos())
$$;
comment on function public._conta_crm_mi_rol() is
  'CRM01 · CRM17: el nivel en el CRM de quien llama (administrador, encargado, empleado o lectura), el «parecido» de su rol.';

-- ── 3 · Las políticas (cambian en caliente: lo mismo de antes con los roles de serie) ────────────────────────────
drop policy if exists conta_crm_registro_ver on public.conta_crm_registro;
create policy conta_crm_registro_ver on public.conta_crm_registro for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]) and (
    (select public._conta_crm_alcance('fichas')) = 'todo'
    or responsable_id is null or responsable_id = (select auth.uid())
    or responsable_id = any ((select public._conta_crm_mi_gente('fichas'))::uuid[])));
drop policy if exists conta_crm_registro_crear on public.conta_crm_registro;
create policy conta_crm_registro_crear on public.conta_crm_registro for insert to authenticated
  with check (account_id = any ((select public.current_user_account_ids())::uuid[]) and (
    (select public._conta_crm_cambio()) = 'todo'
    or ((select public._conta_crm_cambio()) in ('suyo', 'departamento')
        and (responsable_id is null or responsable_id = (select auth.uid())
             or responsable_id = any ((select public._conta_crm_mi_gente('cambiar'))::uuid[])))));
drop policy if exists conta_crm_registro_cambiar on public.conta_crm_registro;
create policy conta_crm_registro_cambiar on public.conta_crm_registro for update to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]) and (
    (select public._conta_crm_cambio()) = 'todo'
    or ((select public._conta_crm_cambio()) in ('suyo', 'departamento')
        and (responsable_id is null or responsable_id = (select auth.uid())
             or responsable_id = any ((select public._conta_crm_mi_gente('cambiar'))::uuid[])))))
  with check (account_id = any ((select public.current_user_account_ids())::uuid[]) and (
    (select public._conta_crm_cambio()) = 'todo'
    or ((select public._conta_crm_cambio()) in ('suyo', 'departamento')
        and (responsable_id is null or responsable_id = (select auth.uid())
             or responsable_id = any ((select public._conta_crm_mi_gente('cambiar'))::uuid[])))));

drop policy if exists conta_crm_tarea_ver on public.conta_crm_tarea;
create policy conta_crm_tarea_ver on public.conta_crm_tarea for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]) and (
    (select public._conta_crm_alcance('tareas')) = 'todo'
    or responsable_id is null or responsable_id = (select auth.uid()) or creada_por = (select auth.uid())
    or responsable_id = any ((select public._conta_crm_mi_gente('tareas'))::uuid[])
    or id in (select public._conta_crm_mis_tareas(false))));
drop policy if exists conta_crm_tarea_cambiar on public.conta_crm_tarea;
create policy conta_crm_tarea_cambiar on public.conta_crm_tarea for all to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]) and (
    (select public._conta_crm_cambio()) = 'todo'
    or ((select public._conta_crm_cambio()) in ('suyo', 'departamento')
        and (responsable_id is null or responsable_id = (select auth.uid()) or creada_por = (select auth.uid())
             or responsable_id = any ((select public._conta_crm_mi_gente('cambiar'))::uuid[])
             or id in (select public._conta_crm_mis_tareas(true))))))
  with check (account_id = any ((select public.current_user_account_ids())::uuid[]) and (
    (select public._conta_crm_cambio()) = 'todo'
    or ((select public._conta_crm_cambio()) in ('suyo', 'departamento')
        and (responsable_id is null or responsable_id = (select auth.uid()) or creada_por = (select auth.uid())
             or responsable_id = any ((select public._conta_crm_mi_gente('cambiar'))::uuid[])
             or id in (select public._conta_crm_mis_tareas(true))))));

drop policy if exists conta_crm_inf_ficha_ver on public.conta_crm_inf_ficha;
create policy conta_crm_inf_ficha_ver on public.conta_crm_inf_ficha for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]) and (
    (select public._conta_crm_alcance('fichas')) = 'todo'
    or responsable_id is null or responsable_id = (select auth.uid())
    or responsable_id = any ((select public._conta_crm_mi_gente('fichas'))::uuid[])));
drop policy if exists conta_crm_inf_respuesta_ver on public.conta_crm_inf_respuesta;
create policy conta_crm_inf_respuesta_ver on public.conta_crm_inf_respuesta for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]) and (
    (select public._conta_crm_alcance('fichas')) = 'todo'
    or responsable_id is null or responsable_id = (select auth.uid())
    or responsable_id = any ((select public._conta_crm_mi_gente('fichas'))::uuid[])));

-- ── 4 · Las funciones que repiten la regla (misma firma) ─────────────────────────────────────────────────────────
create or replace function public._conta_crm_puede(p_cuenta uuid, p_responsable uuid, p_equipo text, p_cambiar boolean)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare v_alc text;
begin
  if auth.uid() is null then return true; end if;  -- el servidor (service_role, funciones, el trabajador)
  if not (p_cuenta = any (public.current_user_account_ids()::uuid[])) then return false; end if;
  v_alc := case when p_cambiar then public._conta_crm_cambio() else public._conta_crm_alcance('fichas') end;
  if v_alc = 'todo' then return true; end if;
  if v_alc = 'nada' then return false; end if;
  if p_responsable is null or p_responsable = auth.uid() then return true; end if;
  return v_alc = 'departamento' and p_responsable = any (public._conta_crm_mi_gente(case when p_cambiar then 'cambiar' else 'fichas' end));
end $$;

create or replace function public._conta_crm_tarea_permiso(p_tarea uuid, p_cambiar boolean) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  t record; v_alc text; v_yo uuid := auth.uid();
begin
  if v_yo is null then return true; end if;
  select account_id, responsable_id, equipo, creada_por into t from public.conta_crm_tarea where id = p_tarea;
  if t.account_id is null or not (t.account_id = any (public.current_user_account_ids()::uuid[])) then return false; end if;
  v_alc := case when p_cambiar then public._conta_crm_cambio() else public._conta_crm_alcance('tareas') end;
  if v_alc = 'todo' then return true; end if;
  if v_alc = 'nada' then return false; end if;
  if t.responsable_id is null or t.responsable_id = v_yo or t.creada_por = v_yo then return true; end if;
  if v_alc = 'departamento' and t.responsable_id = any (public._conta_crm_mi_gente(case when p_cambiar then 'cambiar' else 'tareas' end)) then
    return true;
  end if;
  return exists (select 1 from public.conta_crm_tarea_persona p where p.tarea_id = p_tarea and p.user_id = v_yo
                    and (not p_cambiar or p.papel = 'colaborador'));
end $$;

-- _conta_crm_admin_de (CRM15) mira «administrador» literal en conta_crm_rol: ahora, cualquier rol con «Cambiar ajustes».
create or replace function public._conta_crm_admin_de(p_cuenta uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null
     and p_cuenta = any (public.current_user_account_ids()::uuid[])
     and (public.current_user_is_admin()
          or coalesce((select x.ajustes from public._conta_crm_roles_de(p_cuenta) x
                        where x.clave = public._conta_crm_rol_de(p_cuenta, auth.uid())), false))
$$;

-- conta_crm_persona_guardar (CRM15): el rol puede ser cualquiera del despacho; nadie se quita a sí mismo «Cambiar ajustes».
create or replace function public.conta_crm_persona_guardar(p_cuenta uuid, p_persona uuid, p_datos jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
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
    if not exists (select 1 from public._conta_crm_roles_de(p_cuenta) x where x.clave = v_rol) then raise exception 'Rol desconocido.' using errcode = '22023'; end if;
    if v.user_id is null then raise exception 'El rol es para quien tiene usuario de Sumied.' using errcode = '22023'; end if;
    if v.user_id = auth.uid() and not coalesce((select x.ajustes from public._conta_crm_roles_de(p_cuenta) x where x.clave = v_rol), false) then
      raise exception 'No puedes quitarte a ti mismo un rol que monta el CRM.' using errcode = '22023';
    end if;
    insert into public.conta_crm_rol (account_id, user_id, rol, cambiado_por, cambiado_at)
    values (p_cuenta, v.user_id, v_rol, auth.uid(), now())
    on conflict (account_id, user_id) do update set rol = excluded.rol, cambiado_por = excluded.cambiado_por, cambiado_at = now();
  end if;

  return jsonb_build_object('id', v.id, 'clave', case when v.user_id is not null then 'u:' || v.user_id::text else 'p:' || v.id::text end,
    'nueva', v_nueva,
    'texto', case when v_nueva then coalesce(v.nombre, 'La persona') || ' ya está en el equipo.' else 'Guardado.' end);
end $$;
revoke all on function public.conta_crm_persona_guardar(uuid, uuid, jsonb) from public, anon;
grant execute on function public.conta_crm_persona_guardar(uuid, uuid, jsonb) to authenticated;
