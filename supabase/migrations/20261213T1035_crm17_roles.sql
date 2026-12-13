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
-- supabase/migrations/20261213T1035_crm17_roles.sql
--
-- CRM17 · Módulo 2 del mapa del CRM (Organización), PR 3: Roles y permisos (Julio, 13/12/2026: «si me vale»). Hasta
-- hoy había cuatro papeles fijos (administrador, encargado, empleado, lectura) y «lo de mi equipo» no funcionaba: el
-- equipo era un texto que nadie ponía (0 filas en producción). Ahora:
--
--   conta_crm_rol_def: los roles de cada despacho. Cinco de serie (Administrador, Responsable de departamento,
--     Comercial, Técnico y Solo lectura; el Administrador no se cambia) y los propios que se creen. Cada uno dice qué
--     ve de fichas, tareas y conversaciones (lo suyo, lo de su departamento o todo), qué puede cambiar (nada, lo suyo,
--     lo de su departamento o todo) y si puede borrar (archivar), exportar, ver importes y cambiar ajustes. Una fila
--     de serie solo existe si el despacho la cambia; si no, mandan los valores de serie de _conta_crm_rol_serie.
--   «Lo de su departamento» = lo que tiene de responsable alguien de su departamento (el propio, de CRM16, o el que le
--     toca por Bitrix24) o de un departamento que dirige, con todos los que cuelgan de él (_conta_crm_mi_gente).
--   _conta_crm_mi_rol() sigue devolviendo uno de los cuatro niveles de siempre (el «parecido» del rol), para que todo
--     lo que ya lo mira siga igual: ajustes → administrador; no cambia nada → lectura; cambia lo de su departamento o
--     todo → encargado; lo demás → empleado.
--   Las políticas de conta_crm_registro (ver, crear, cambiar), conta_crm_tarea (ver, cambiar) y de los resúmenes de
--     informes (conta_crm_inf_ficha, conta_crm_inf_respuesta), y las funciones _conta_crm_puede y
--     _conta_crm_tarea_permiso, miran ahora el alcance del rol (_conta_crm_alcance, _conta_crm_cambio) y la gente del
--     departamento, en la forma rápida (una vez por consulta). Con los roles de serie, quien no tiene rol ve y cambia
--     exactamente lo mismo que antes; solo el Responsable de departamento ve más (lo de su departamento).
--   conta_crm_rol.rol admite cualquier clave de rol (la comprueba conta_crm_persona_guardar contra los del despacho).
--   Lo que NO cumple aún la base: qué conversaciones ve cada rol (las conversaciones no miran roles hoy; lo cumple el
--     PR 4, Colas y reparto, que decide a quién llega cada una), exportar (aún no hay exportar), importes (los informes
--     con importes llegan con el módulo 7) y borrar (hoy archiva solo el administrador; llega con el módulo 3, Fichas). Se guardan ya para que la pantalla los enseñe y los PR siguientes los usen.
--
-- Vuelta atrás: supabase/vuelta-atras/20261213T1035_crm17_roles.down.sql (vuelve a dejar las políticas y funciones de
-- antes).

-- ── 1 · Los roles del despacho ───────────────────────────────────────────────────────────────────────────────────
create table if not exists public.conta_crm_rol_def (
  account_id uuid not null references public.accounts(id) on delete cascade,
  clave text not null check (clave ~ '^[a-z][a-z0-9_]{1,39}$'),
  nombre text not null check (length(btrim(nombre)) between 1 and 40),
  que text check (que is null or length(que) <= 140),
  fichas text not null check (fichas in ('suyo', 'departamento', 'todo')),
  tareas text not null check (tareas in ('suyo', 'departamento', 'todo')),
  conversaciones text not null check (conversaciones in ('suyo', 'departamento', 'todo')),
  cambiar text not null check (cambiar in ('nada', 'suyo', 'departamento', 'todo')),
  borrar boolean not null default false,
  exportar boolean not null default false,
  importes boolean not null default false,
  ajustes boolean not null default false,
  orden int not null default 100,
  cambiado_at timestamptz not null default now(),
  cambiado_por uuid,
  primary key (account_id, clave)
);
comment on table public.conta_crm_rol_def is
  'CRM17 · Los roles del CRM de cada despacho: los de serie que el despacho ha cambiado y los propios. Solo se escribe con conta_crm_rol_guardar / conta_crm_rol_borrar.';
alter table public.conta_crm_rol_def enable row level security;
drop policy if exists conta_crm_rol_def_ver on public.conta_crm_rol_def;
create policy conta_crm_rol_def_ver on public.conta_crm_rol_def for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));
revoke all on public.conta_crm_rol_def from anon;
revoke insert, update, delete on public.conta_crm_rol_def from authenticated;
grant select on public.conta_crm_rol_def to authenticated;
grant all on public.conta_crm_rol_def to service_role;

-- El rol de una persona puede ser cualquiera del despacho (antes, solo los cuatro fijos).
alter table public.conta_crm_rol drop constraint if exists conta_crm_rol_rol_check;
alter table public.conta_crm_rol drop constraint if exists conta_crm_rol_clave_check;
alter table public.conta_crm_rol add constraint conta_crm_rol_clave_check check (rol ~ '^[a-z][a-z0-9_]{1,39}$');

-- Los cinco de serie (los mismos para todos los despachos; lo que cambie un despacho va en conta_crm_rol_def).
create or replace function public._conta_crm_rol_serie()
returns table (clave text, nombre text, que text, fichas text, tareas text, conversaciones text, cambiar text,
               borrar boolean, exportar boolean, importes boolean, ajustes boolean, orden int)
language sql immutable set search_path = public as $$
  values
    ('administrador', 'Administrador', 'Ve y cambia todo, monta el equipo y los ajustes.', 'todo', 'todo', 'todo', 'todo', true, true, true, true, 10),
    ('encargado', 'Responsable de departamento', 'Ve y cambia lo de su departamento; exporta y ve importes.', 'departamento', 'departamento', 'departamento', 'departamento', true, true, true, false, 20),
    ('comercial', 'Comercial', 'Ve y cambia lo suyo y lo que no tiene dueño; ve importes.', 'suyo', 'suyo', 'suyo', 'suyo', false, false, true, false, 30),
    ('empleado', 'Técnico', 'Ve y cambia lo suyo y lo que no tiene dueño.', 'suyo', 'suyo', 'suyo', 'suyo', false, false, false, false, 40),
    ('lectura', 'Solo lectura', 'Ve todo y no cambia nada.', 'todo', 'todo', 'todo', 'nada', false, false, true, false, 50)
$$;

-- Los roles de un despacho: los de serie (con lo que el despacho haya cambiado) y los propios.
create or replace function public._conta_crm_roles_de(p_cuenta uuid)
returns table (clave text, nombre text, que text, fichas text, tareas text, conversaciones text, cambiar text,
               borrar boolean, exportar boolean, importes boolean, ajustes boolean, orden int, de_serie boolean)
language sql stable security definer set search_path = public as $$
  select s.clave, coalesce(d.nombre, s.nombre), coalesce(d.que, s.que), coalesce(d.fichas, s.fichas), coalesce(d.tareas, s.tareas),
         coalesce(d.conversaciones, s.conversaciones), coalesce(d.cambiar, s.cambiar), coalesce(d.borrar, s.borrar),
         coalesce(d.exportar, s.exportar), coalesce(d.importes, s.importes), coalesce(d.ajustes, s.ajustes), s.orden, true
    from public._conta_crm_rol_serie() s
    left join public.conta_crm_rol_def d on d.account_id = p_cuenta and d.clave = s.clave
  union all
  select d.clave, d.nombre, d.que, d.fichas, d.tareas, d.conversaciones, d.cambiar, d.borrar, d.exportar, d.importes, d.ajustes, d.orden, false
    from public.conta_crm_rol_def d
   where d.account_id = p_cuenta and d.clave not in (select s.clave from public._conta_crm_rol_serie() s)
$$;
revoke all on function public._conta_crm_rol_serie() from public, anon;
revoke all on function public._conta_crm_roles_de(uuid) from public, anon, authenticated;
grant execute on function public._conta_crm_rol_serie() to authenticated, service_role;
grant execute on function public._conta_crm_roles_de(uuid) to service_role;

-- El rol (clave) de una persona: el que tiene puesto, o Administrador si administra la cuenta, o Técnico.
create or replace function public._conta_crm_rol_de(p_cuenta uuid, p_user uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select r.rol from public.conta_crm_rol r where r.account_id = p_cuenta and r.user_id = p_user
        and exists (select 1 from public._conta_crm_roles_de(p_cuenta) x where x.clave = r.rol)),
    -- Como current_user_is_admin_of (DM1): para quien llama, administrador solo en su cuenta abierta.
    case when exists (select 1 from public.user_profiles p where p.account_id = p_cuenta and p.user_id = p_user and p.role = 'admin'
                         and (p_user is distinct from auth.uid() or p_cuenta = public._cuenta_activa()))
         then 'administrador' else 'empleado' end)
$$;
revoke all on function public._conta_crm_rol_de(uuid, uuid) from public, anon, authenticated;
grant execute on function public._conta_crm_rol_de(uuid, uuid) to service_role;

-- Los permisos de quien llama en su cuenta abierta (una vez por consulta). El administrador de la plataforma, todo.
create or replace function public._conta_crm_mis_permisos() returns jsonb
language sql stable security definer set search_path = public as $$
  select case
    when auth.uid() is null then null
    when public.current_user_is_admin() then
      (select to_jsonb(x) from public._conta_crm_roles_de(public._cuenta_activa()) x where x.clave = 'administrador')
    else (select to_jsonb(x) from public._conta_crm_roles_de(public._cuenta_activa()) x
           where x.clave = public._conta_crm_rol_de(public._cuenta_activa(), auth.uid()))
  end
$$;
revoke all on function public._conta_crm_mis_permisos() from public, anon;
grant execute on function public._conta_crm_mis_permisos() to authenticated, service_role;

-- El nivel de siempre (lo que miran las políticas y funciones que no cambian aquí).
create or replace function public._conta_crm_nivel(p jsonb) returns text
language sql immutable set search_path = public as $$
  select case
    when p is null then null
    when (p ->> 'ajustes')::boolean then 'administrador'
    when p ->> 'cambiar' = 'nada' then 'lectura'
    when p ->> 'cambiar' in ('departamento', 'todo') then 'encargado'
    else 'empleado' end
$$;
grant execute on function public._conta_crm_nivel(jsonb) to authenticated, service_role;

create or replace function public._conta_crm_mi_rol() returns text
language sql stable security definer set search_path = public as $$
  select public._conta_crm_nivel(public._conta_crm_mis_permisos())
$$;
comment on function public._conta_crm_mi_rol() is
  'CRM01 · CRM17: el nivel en el CRM de quien llama (administrador, encargado, empleado o lectura), el «parecido» de su rol.';

-- Qué ve de cada cosa ('fichas', 'tareas', 'conversaciones') y qué puede cambiar. Sin sesión (el servidor), todo.
create or replace function public._conta_crm_alcance(p_objeto text) returns text
language sql stable security definer set search_path = public as $$
  select case when auth.uid() is null then 'todo' else coalesce(public._conta_crm_mis_permisos() ->> p_objeto, 'suyo') end
$$;
create or replace function public._conta_crm_cambio() returns text
language sql stable security definer set search_path = public as $$
  select case when auth.uid() is null then 'todo' else coalesce(public._conta_crm_mis_permisos() ->> 'cambiar', 'nada') end
$$;
revoke all on function public._conta_crm_alcance(text) from public, anon;
revoke all on function public._conta_crm_cambio() from public, anon;
grant execute on function public._conta_crm_alcance(text) to authenticated, service_role;
grant execute on function public._conta_crm_cambio() to authenticated, service_role;

-- ── 2 · La gente de mi departamento ──────────────────────────────────────────────────────────────────────────────
-- El departamento (propio) de cada usuario de Sumied de una cuenta: el suyo, o el que corresponde a su departamento de
-- Bitrix24 (por la unión a mano o la de la copia).
create or replace function public._conta_crm_departamento_usuarios(p_cuenta uuid)
returns table (user_id uuid, departamento_id uuid)
language sql stable security definer set search_path = public as $$
  with propio as (
    select pe.user_id, pe.departamento_id from public.conta_crm_persona pe
      join public.conta_crm_departamento d on d.id = pe.departamento_id and d.borrado_at is null
     where pe.account_id = p_cuenta and pe.user_id is not null and pe.baja_at is null
  ),
  bx as (
    select coalesce(pe.user_id, b.user_id) as user_id,
           (select m.departamento_id from public.conta_crm_departamento_bitrix m
             where m.account_id = p_cuenta and m.bitrix_id = any (b.departamentos)
             order by array_position(b.departamentos, m.bitrix_id) limit 1) as departamento_id
      from public.conta_crm_bitrix_usuario b
      left join public.conta_crm_persona pe on pe.account_id = b.account_id and pe.bitrix_id = b.bitrix_id
     where b.account_id = p_cuenta and b.activo is not false and coalesce(pe.baja_at, null) is null
  )
  select user_id, departamento_id from propio
  union
  select bx.user_id, bx.departamento_id from bx
   where bx.user_id is not null and bx.departamento_id is not null
     and not exists (select 1 from propio p where p.user_id = bx.user_id)
     and not exists (select 1 from public.conta_crm_persona pe where pe.account_id = p_cuenta and pe.user_id = bx.user_id
                        and pe.departamento_id is not null)
$$;
revoke all on function public._conta_crm_departamento_usuarios(uuid) from public, anon, authenticated;
grant execute on function public._conta_crm_departamento_usuarios(uuid) to service_role;

-- Los usuarios de «lo de mi departamento» en una cuenta: los de mi departamento, y los de los departamentos que dirijo
-- con todos los que cuelgan de ellos. Me incluye a mí.
create or replace function public._conta_crm_gente_de(p_cuenta uuid, p_user uuid) returns uuid[]
language sql stable security definer set search_path = public as $$
  with recursive du as (select * from public._conta_crm_departamento_usuarios(p_cuenta)),
  base as (
    select du.departamento_id as id from du where du.user_id = p_user
    union
    select d.id from public.conta_crm_departamento d join public.conta_crm_persona r on r.id = d.responsable_id
     where d.account_id = p_cuenta and d.borrado_at is null and r.user_id = p_user
  ),
  dirijo as (
    select d.id from public.conta_crm_departamento d join public.conta_crm_persona r on r.id = d.responsable_id
     where d.account_id = p_cuenta and d.borrado_at is null and r.user_id = p_user
    union
    select h.id from public.conta_crm_departamento h join dirijo on h.padre_id = dirijo.id where h.borrado_at is null
  ),
  todos as (select id from base union select id from dirijo)
  select coalesce(array_agg(distinct du.user_id) filter (where du.user_id is not null), '{}') || array[p_user]
    from du where du.departamento_id in (select id from todos)
$$;
revoke all on function public._conta_crm_gente_de(uuid, uuid) from public, anon, authenticated;
grant execute on function public._conta_crm_gente_de(uuid, uuid) to service_role;

-- Para las políticas: los usuarios cuyo trabajo veo (p_objeto) o cambio (p_objeto = 'cambiar') por ser de mi
-- departamento. Vacío si mi rol no mira el departamento (ahí basta con «lo suyo» o «todo»). Una vez por consulta.
create or replace function public._conta_crm_mi_gente(p_objeto text) returns uuid[]
language sql stable security definer set search_path = public as $$
  select case
    when auth.uid() is null then '{}'::uuid[]
    when coalesce(public._conta_crm_mis_permisos() ->> p_objeto, '') <> 'departamento' then '{}'::uuid[]
    else public._conta_crm_gente_de(public._cuenta_activa(), auth.uid()) end
$$;
revoke all on function public._conta_crm_mi_gente(text) from public, anon;
grant execute on function public._conta_crm_mi_gente(text) to authenticated, service_role;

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

-- ── 5 · Leer y montar los roles ──────────────────────────────────────────────────────────────────────────────────
-- Los roles del despacho con cuánta gente tiene cada uno (quien es de la cuenta).
create or replace function public.conta_crm_roles(p_cuenta uuid)
returns table (clave text, nombre text, que text, fichas text, tareas text, conversaciones text, cambiar text,
               borrar boolean, exportar boolean, importes boolean, ajustes boolean, orden int, de_serie boolean, personas int)
language sql stable security definer set search_path = public as $$
  select x.*, (select count(*)::int from public.user_profiles p
                where p.account_id = p_cuenta and p.active is true and p.suspended_at is null
                  and public._conta_crm_rol_de(p_cuenta, p.user_id) = x.clave)
    from public._conta_crm_roles_de(p_cuenta) x
   where auth.uid() is null or p_cuenta = any (public.current_user_account_ids()::uuid[])
   order by x.orden, x.nombre
$$;
revoke all on function public.conta_crm_roles(uuid) from public, anon;
grant execute on function public.conta_crm_roles(uuid) to authenticated, service_role;

-- El rol de cada persona con usuario de la cuenta (el puesto, o el que le toca sin ninguno): para la pestaña Roles.
create or replace function public.conta_crm_rol_personas(p_cuenta uuid)
returns table (user_id uuid, clave text, puesto boolean)
language sql stable security definer set search_path = public as $$
  select p.user_id, public._conta_crm_rol_de(p_cuenta, p.user_id),
         exists (select 1 from public.conta_crm_rol r where r.account_id = p_cuenta and r.user_id = p.user_id)
    from public.user_profiles p
   where p.account_id = p_cuenta and p.active is true and p.suspended_at is null
     and (auth.uid() is null or p_cuenta = any (public.current_user_account_ids()::uuid[]))
$$;
revoke all on function public.conta_crm_rol_personas(uuid) from public, anon;
grant execute on function public.conta_crm_rol_personas(uuid) to authenticated, service_role;

-- Crear un rol propio (p_clave null) o cambiar uno (el Administrador de serie no se cambia). p_datos: solo las claves
-- que vienen: nombre, que, fichas, tareas, conversaciones, cambiar, borrar, exportar, importes, ajustes. Un rol nuevo
-- parte de p_datos.como (otro rol del despacho) o de Técnico.
create or replace function public.conta_crm_rol_guardar(p_cuenta uuid, p_clave text, p_datos jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v record;
  v_nueva boolean := p_clave is null;
  v_clave text := p_clave;
  v_txt text;
  v_base text;
  v_n int := 0;
begin
  if not public._conta_crm_admin_de(p_cuenta) then
    raise exception 'Los roles los monta el administrador del CRM.' using errcode = '42501';
  end if;
  if p_datos is null or jsonb_typeof(p_datos) <> 'object' then raise exception 'Faltan los datos.' using errcode = '22023'; end if;
  if v_clave = 'administrador' then raise exception 'El rol de Administrador no se cambia: siempre lo ve y lo puede todo.' using errcode = '22023'; end if;

  if v_nueva then
    v_txt := regexp_replace(btrim(coalesce(p_datos ->> 'nombre', '')), '\s+', ' ', 'g');
    if v_txt = '' then raise exception 'Escribe el nombre del rol.' using errcode = '22023'; end if;
    v_base := coalesce(nullif(p_datos ->> 'como', ''), 'empleado');
    select * into v from public._conta_crm_roles_de(p_cuenta) x where x.clave = v_base;
    if v.clave is null then raise exception 'Ese rol no es de este despacho.' using errcode = 'P0002'; end if;
    -- La clave sale del nombre, sin tildes ni espacios, y con un número si ya existe.
    v_clave := left(regexp_replace(lower(translate(v_txt, 'ÁÉÍÓÚÜÑáéíóúüñ', 'aeiouunaeiouun')), '[^a-z0-9]+', '_', 'g'), 30);
    v_clave := 'p_' || trim(both '_' from v_clave);
    while exists (select 1 from public._conta_crm_roles_de(p_cuenta) x where x.clave = v_clave || case when v_n = 0 then '' else '_' || v_n end) loop
      v_n := v_n + 1;
    end loop;
    if v_n > 0 then v_clave := v_clave || '_' || v_n; end if;
  else
    select * into v from public._conta_crm_roles_de(p_cuenta) x where x.clave = v_clave;
    if v.clave is null then raise exception 'Ese rol no es de este despacho.' using errcode = 'P0002'; end if;
  end if;

  if exists (select 1 from public._conta_crm_roles_de(p_cuenta) x
              where lower(x.nombre) = lower(coalesce(regexp_replace(btrim(p_datos ->> 'nombre'), '\s+', ' ', 'g'), v.nombre))
                and x.clave <> v_clave) then
    raise exception 'Ya hay un rol que se llama «%».', coalesce(btrim(p_datos ->> 'nombre'), v.nombre) using errcode = '23505';
  end if;

  insert into public.conta_crm_rol_def (account_id, clave, nombre, que, fichas, tareas, conversaciones, cambiar,
                                        borrar, exportar, importes, ajustes, orden, cambiado_por)
  values (p_cuenta, v_clave,
          coalesce(nullif(regexp_replace(btrim(p_datos ->> 'nombre'), '\s+', ' ', 'g'), ''), v.nombre),
          case when p_datos ? 'que' then nullif(btrim(p_datos ->> 'que'), '') else v.que end,
          coalesce(p_datos ->> 'fichas', v.fichas), coalesce(p_datos ->> 'tareas', v.tareas),
          coalesce(p_datos ->> 'conversaciones', v.conversaciones), coalesce(p_datos ->> 'cambiar', v.cambiar),
          coalesce((p_datos ->> 'borrar')::boolean, v.borrar), coalesce((p_datos ->> 'exportar')::boolean, v.exportar),
          coalesce((p_datos ->> 'importes')::boolean, v.importes), coalesce((p_datos ->> 'ajustes')::boolean, v.ajustes),
          case when v_nueva then 100 + (select count(*)::int from public.conta_crm_rol_def d where d.account_id = p_cuenta) else v.orden end,
          auth.uid())
  on conflict (account_id, clave) do update set
     nombre = excluded.nombre, que = excluded.que, fichas = excluded.fichas, tareas = excluded.tareas,
     conversaciones = excluded.conversaciones, cambiar = excluded.cambiar, borrar = excluded.borrar,
     exportar = excluded.exportar, importes = excluded.importes, ajustes = excluded.ajustes,
     cambiado_at = now(), cambiado_por = excluded.cambiado_por;

  -- Quien lo cambia no se puede quedar sin poder montar el CRM.
  if not public._conta_crm_admin_de(p_cuenta) then
    raise exception 'Con ese cambio te quedarías sin poder montar el CRM: deja «Cambiar ajustes» en tu rol.' using errcode = '22023';
  end if;

  return jsonb_build_object('clave', v_clave, 'nueva', v_nueva,
    'texto', case when v_nueva then 'Rol «' || coalesce(nullif(btrim(p_datos ->> 'nombre'), ''), v.nombre) || '» creado.' else 'Guardado.' end);
exception when invalid_text_representation then
  raise exception 'Algún dato del rol no es válido.' using errcode = '22023';
end $$;
revoke all on function public.conta_crm_rol_guardar(uuid, text, jsonb) from public, anon;
grant execute on function public.conta_crm_rol_guardar(uuid, text, jsonb) to authenticated;

-- Un rol de serie vuelve a sus valores de serie; uno propio se quita (si alguien lo tiene, pasa a p_pasar_a).
create or replace function public.conta_crm_rol_borrar(p_cuenta uuid, p_clave text, p_pasar_a text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v record; v_n int := 0; v_serie boolean;
begin
  if not public._conta_crm_admin_de(p_cuenta) then
    raise exception 'Los roles los monta el administrador del CRM.' using errcode = '42501';
  end if;
  select * into v from public._conta_crm_roles_de(p_cuenta) x where x.clave = p_clave;
  if v.clave is null then raise exception 'Ese rol no es de este despacho.' using errcode = 'P0002'; end if;
  v_serie := v.de_serie;
  if not v_serie then
    if p_pasar_a is null or p_pasar_a = p_clave or not exists (select 1 from public._conta_crm_roles_de(p_cuenta) x where x.clave = p_pasar_a) then
      if exists (select 1 from public.conta_crm_rol r where r.account_id = p_cuenta and r.rol = p_clave) then
        raise exception 'Hay gente con el rol «%»: di qué rol pasa a tener.', v.nombre using errcode = '22023';
      end if;
    end if;
    update public.conta_crm_rol set rol = p_pasar_a, cambiado_por = auth.uid(), cambiado_at = now()
     where account_id = p_cuenta and rol = p_clave and p_pasar_a is not null;
    get diagnostics v_n = row_count;
  end if;
  delete from public.conta_crm_rol_def where account_id = p_cuenta and clave = p_clave;
  if not public._conta_crm_admin_de(p_cuenta) then
    raise exception 'Con ese cambio te quedarías sin poder montar el CRM.' using errcode = '22023';
  end if;
  return jsonb_build_object('personas', v_n,
    'texto', case when v_serie then '«' || v.nombre || '» vuelve a como viene de serie.'
                  else 'Rol «' || v.nombre || '» quitado.' || case when v_n > 0 then ' ' || v_n || case when v_n = 1 then ' persona pasa' else ' personas pasan' end || ' a otro rol.' else '' end end);
end $$;
revoke all on function public.conta_crm_rol_borrar(uuid, text, text) from public, anon;
grant execute on function public.conta_crm_rol_borrar(uuid, text, text) to authenticated;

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
