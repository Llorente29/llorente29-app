-- cambia: public.user_profiles · prueba: supabase/staging/sql/20261201_p01f_permiso_facturacion_prueba.sql
-- cambia: public.current_user_account_ids · prueba: supabase/staging/sql/20261201_p01f_permiso_facturacion_prueba.sql
-- cambia: public._conta_pago_de_la_cuenta · prueba: supabase/staging/sql/20261201_p01f_permiso_facturacion_prueba.sql
-- cambia: public.current_user_ve_laboral · prueba: supabase/staging/sql/20261201_p01f_permiso_facturacion_prueba.sql
-- cambia: public._conta_gestoria_puede · prueba: supabase/staging/sql/20261201_p01f_permiso_facturacion_prueba.sql
--
-- supabase/migrations/20261201T0710_p01f_permiso_facturacion_cierra.sql
--
-- P01f · El permiso «Facturación y cobros» (Julio, 01/12), segundo fichero:
-- CAMBIA EN CALIENTE. Va con «autorizo»: current_user_account_ids la usan más
-- de 500 políticas, también las del camino del pedido.
--
-- Qué cambia, y para quién:
--   1. user_profiles.role admite 'facturacion' (el CHECK solo amplía).
--   2. Nadie cambia SU PROPIO permiso por la API. Hasta hoy, la política
--      user_profiles_update dejaba a cualquiera escribir su fila entera
--      (user_id = auth.uid()), también role: un encargado o un trabajador podía
--      ponerse 'admin' con una llamada. Desde aquí, role, account_id, user_id,
--      employee_id, active y la suspensión solo los cambia un administrador de
--      esa empresa (o el servidor, sin persona). Lo demás de su fila (la
--      bienvenida, su nombre) lo sigue cambiando cada uno.
--   3. current_user_account_ids, _conta_pago_de_la_cuenta y
--      current_user_ve_laboral: a quien tiene 'facturacion' en la empresa
--      abierta le dicen que no (vacío / falso), salvo dentro de una función de
--      la lista (la marca de la puerta, 0720). Con current_user_account_ids caen
--      belongs_to_account, conta_impuesto_puede_ver y todo lo que las usa.
--   4. _conta_gestoria_puede: además de administrador o encargado, deja pasar a
--      'facturacion' SOLO dentro de una función de la lista (revisar,
--      corregir, resolver pendientes). Las de bancos que la usan
--      (conta_banco_*) no están en la lista: la puerta no las deja llamar.
-- Para todas las demás personas (admin, manager, worker, sin sesión, la clave
-- de servicio), el resultado es el mismo que antes: lo comprueba la prueba,
-- con el administrador del núcleo antes y después.
--
-- Vuelta atrás: supabase/vuelta-atras/20261201T0710_p01f_permiso_facturacion_cierra.down.sql

select public._respaldar_funcion('public.current_user_account_ids()', '20261201T0710_p01f_permiso_facturacion_cierra');
select public._respaldar_funcion('public._conta_pago_de_la_cuenta(uuid)', '20261201T0710_p01f_permiso_facturacion_cierra');
select public._respaldar_funcion('public.current_user_ve_laboral(uuid)', '20261201T0710_p01f_permiso_facturacion_cierra');
select public._respaldar_funcion('public._conta_gestoria_puede(uuid)', '20261201T0710_p01f_permiso_facturacion_cierra');

-- 1. El permiso nuevo.
alter table public.user_profiles drop constraint valid_role, add constraint valid_role check (role = any (array['admin', 'manager', 'worker', 'facturacion']));

-- 2. Nadie se da permisos a sí mismo.
create or replace function public._p01f_perfil_guardado()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;   -- el servidor (service_role, tareas): como antes
  if new.role is not distinct from old.role and new.account_id is not distinct from old.account_id
     and new.user_id is not distinct from old.user_id and new.employee_id is not distinct from old.employee_id
     and new.active is not distinct from old.active and new.suspended_at is not distinct from old.suspended_at
     and new.suspended_by is not distinct from old.suspended_by then
    return new;
  end if;
  if public.current_user_is_admin_of(old.account_id) or public.current_user_is_admin() then return new; end if;
  raise exception 'Solo un administrador de la empresa cambia el permiso de una persona.' using errcode = '42501';
end $$;
create trigger p01f_perfil_guardado before update on public.user_profiles
  for each row execute function public._p01f_perfil_guardado();

-- 3. Las funciones con las que deciden las políticas.
create or replace function public.current_user_account_ids()
returns uuid[] language sql stable security definer set search_path = public as $$
  select case
    when public.current_user_is_admin() then
      -- Superadmin de plataforma: ve todas las cuentas.
      (select coalesce(array_agg(id), '{}') from public.accounts)
    when public._p01f_se_niega() then
      -- P01f (01/12): «Facturación y cobros» no ve nada de la cuenta fuera de su zona.
      '{}'::uuid[]
    else
      -- DM1 (30/10): la cuenta abierta (con una sola cuenta, esa).
      coalesce(array_remove(array[public._cuenta_activa()], null), '{}')
  end;
$$;

create or replace function public._conta_pago_de_la_cuenta(p_account uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select (exists (select 1 from public.user_profiles u
                   where u.user_id = auth.uid() and u.account_id = p_account and u.active
                     and u.account_id = public._cuenta_activa())
          and not public._p01f_se_niega())   -- P01f: «Facturación y cobros», no
      or public.current_user_is_admin()
$$;

create or replace function public.current_user_ve_laboral(p_account_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.current_user_is_admin_of(p_account_id)
      or (exists (
        select 1
          from public.lab_permiso p
          join public.user_profiles up on up.user_id = p.user_id and up.account_id = p.account_id and up.active
         where p.account_id = p_account_id
           and p.user_id = auth.uid()
           and p.account_id = public._cuenta_activa())
          and not public.current_user_es_facturacion());   -- P01f: nunca lo laboral
$$;

-- 4. Revisar, corregir y resolver pendientes, dentro de la zona.
create or replace function public._conta_gestoria_puede(p_company uuid)
returns uuid language plpgsql stable security definer set search_path = public as $$
declare v_cuenta uuid;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null then raise exception 'La empresa no existe.' using errcode = 'P0002'; end if;
  if not (public.current_user_is_admin_or_manager_of(v_cuenta)
          -- P01f: «Facturación y cobros», solo desde una función de la lista y en su empresa abierta.
          or (public._p01f_dentro_de_la_zona() and public.current_user_es_facturacion_de(v_cuenta))) then
    raise exception 'Solo un administrador o un encargado de la cuenta cambia lo que se cobra a un cliente.' using errcode = '42501';
  end if;
  return v_cuenta;
end $$;
