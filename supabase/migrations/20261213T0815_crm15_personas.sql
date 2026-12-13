-- supabase/migrations/20261213T0815_crm15_personas.sql
--
-- CRM15 · Módulo 2 del mapa del CRM (Organización), PR 1: Personas (Julio, 13/12/2026: «si me vale»). Hasta hoy el
-- equipo solo se leía: las personas salían de los usuarios de Sumied y de la copia de Bitrix24, y no se podía dar de
-- alta a nadie, ni de baja, ni unir una persona de Bitrix24 con su usuario de Sumied a mano (1 de 25 unidas).
--
--   conta_crm_persona: la persona del equipo en el CRM. Puede tener usuario de Sumied (user_id) o no (una persona sin
--     acceso: se le asignan cosas cuando lo tenga, y se ve con su cara), y puede estar unida a mano con su usuario de
--     Bitrix24 (bitrix_id). Lo de Bitrix24 manda y no se cambia aquí: lo propio rellena lo que Bitrix24 no trae.
--     La baja nunca borra: apunta cuándo, quién, a quién pasó lo suyo y qué pasó exactamente (baja_traspaso), para
--     poder deshacerla.
--   conta_crm_personas(cuenta) (quien es de la cuenta): el equipo entero, como conta_crm_equipo pero con las personas
--     propias, las bajas, el rol en el CRM, de dónde sale cada dato y cómo está unida a Bitrix24 (a mano, por el correo
--     de Bitrix24 igual que el de su usuario, o por el correo propio). conta_crm_equipo se queda como estaba (la deja de
--     leer la pantalla; se quitará en otra tanda).
--   conta_crm_puedo_equipo(cuenta): ¿puede quien llama montar el equipo? (administrador del CRM de esa cuenta).
--   conta_crm_persona_guardar(cuenta, persona, datos): alta y cambios (nombre, correo, móvil, cargo, foto, usuario de
--     Sumied, usuario de Bitrix24 y rol en el CRM si tiene usuario). Solo el administrador del CRM.
--   conta_crm_persona_lo_suyo(cuenta, usuario): lo que pasaría a otra persona con la baja (tareas abiertas, fichas
--     propias, conversaciones abiertas, colas y colas que encarga).
--   conta_crm_persona_baja(cuenta, clave, a) / conta_crm_persona_deshacer_baja(cuenta, persona): la baja con el
--     traspaso en un solo paso, y deshacerla (vuelve lo que sigue en manos de quien lo recibió). Lo copiado de Bitrix24
--     no se mueve: no se edita en Sumied. Nadie recibe un correo: solo los avisos internos que ya dan las tareas.
--   Política nueva en storage.objects: el administrador del CRM sube fotos a <cuenta>/equipo/ (la de leer ya estaba).
--
-- Solo añade: una tabla, funciones y una política nuevas. No cambia ni destruye nada que exista. Nada en el camino del
-- pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261213T0815_crm15_personas.down.sql

-- ── 1 · La persona ───────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.conta_crm_persona (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  nombre text check (nombre is null or length(btrim(nombre)) between 1 and 80),
  correo text,
  movil text,
  cargo text check (cargo is null or length(cargo) <= 80),
  foto_ruta text,
  user_id uuid,
  bitrix_id text,
  baja_at timestamptz,
  baja_por uuid,
  baja_a uuid,
  baja_traspaso jsonb,
  creado_at timestamptz not null default now(),
  creado_por uuid,
  cambiado_at timestamptz not null default now(),
  cambiado_por uuid
);
create unique index if not exists conta_crm_persona_usuario_key on public.conta_crm_persona (account_id, user_id) where user_id is not null;
create unique index if not exists conta_crm_persona_bitrix_key on public.conta_crm_persona (account_id, bitrix_id) where bitrix_id is not null;
comment on table public.conta_crm_persona is
  'CRM15 · Las personas del equipo en el CRM: con o sin usuario de Sumied, unidas a mano con Bitrix24 si hace falta. La baja nunca borra. Solo se escribe con conta_crm_persona_guardar / _baja / _deshacer_baja.';
comment on column public.conta_crm_persona.user_id is
  'CRM15 · Su usuario de Sumied (user_profiles de la cuenta), sin clave ajena a auth.users: quitar esa clave en la vuelta atrás cerraba auth.users y chocaba con otras sesiones (40P01 en staging). Lo comprueba conta_crm_persona_guardar.';
comment on column public.conta_crm_persona.baja_traspaso is
  'CRM15 · Lo que pasó a baja_a con la baja: {tareas:[id], fichas:[id], conversaciones:[id], colas:[{cola, puede, anadida}], encarga:[id]}. Para deshacerla.';
alter table public.conta_crm_persona enable row level security;
drop policy if exists conta_crm_persona_ver on public.conta_crm_persona;
create policy conta_crm_persona_ver on public.conta_crm_persona for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));
revoke all on public.conta_crm_persona from anon;
revoke insert, update, delete on public.conta_crm_persona from authenticated;
grant select on public.conta_crm_persona to authenticated;
grant all on public.conta_crm_persona to service_role;

-- ── 2 · Quién monta el equipo ────────────────────────────────────────────────────────────────────────────────────
-- El administrador del CRM de esa cuenta: el de toda la plataforma, quien tiene rol «administrador» en conta_crm_rol,
-- o el administrador de la cuenta si no tiene rol puesto (como _conta_crm_mi_rol, pero de la cuenta que se nombra).
create or replace function public._conta_crm_admin_de(p_cuenta uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null
     and p_cuenta = any (public.current_user_account_ids()::uuid[])
     and (public.current_user_is_admin()
          or coalesce((select r.rol from public.conta_crm_rol r where r.account_id = p_cuenta and r.user_id = auth.uid()),
                      case when public.current_user_is_admin_of(p_cuenta) then 'administrador' end) is not distinct from 'administrador')
$$;
revoke all on function public._conta_crm_admin_de(uuid) from public, anon;
grant execute on function public._conta_crm_admin_de(uuid) to authenticated, service_role;

create or replace function public.conta_crm_puedo_equipo(p_cuenta uuid) returns boolean
language sql stable security definer set search_path = public as $$ select public._conta_crm_admin_de(p_cuenta) $$;
revoke all on function public.conta_crm_puedo_equipo(uuid) from public, anon;
grant execute on function public.conta_crm_puedo_equipo(uuid) to authenticated;

-- ── 3 · El equipo entero (quien es de la cuenta) ─────────────────────────────────────────────────────────────────
-- Una fila por persona. clave: 'u:<usuario de Sumied>' si lo tiene, si no 'p:<persona>' y si solo está en Bitrix24
-- 'b:<id de Bitrix24>' (las tareas, la bandeja y las fichas guardan el usuario: la clave 'u:' no cambia al crear la
-- persona). grupo: 'equipo', 'baja' (de baja en Sumied), 'desactivado' (en Bitrix24) y 'sistema' (bots y conectores).
-- union_bitrix: 'manual', 'usuario' (la copia la unió por el correo del usuario) o 'correo' (el correo propio casa con
-- uno solo de Bitrix24). de_bitrix: los datos que vienen de Bitrix24 (no se cambian aquí).
create or replace function public.conta_crm_personas(p_cuenta uuid)
returns table (clave text, persona_id uuid, user_id uuid, usuario_id uuid, bitrix_id text, union_bitrix text,
               nombre text, correo text, cargo text, departamento_id text, departamento text, telefono text, movil text,
               foto_ruta text, con_acceso boolean, es_jefe boolean, grupo text, ultima_conexion timestamptz,
               rol text, de_bitrix text[], baja_at timestamptz, baja_a uuid)
language sql stable security definer set search_path = public as $$
  with yo as (select (auth.uid() is null or p_cuenta = any (public.current_user_account_ids()::uuid[])) as puede),
  su as (
    select p.user_id, p.role,
           coalesce(nullif(btrim(concat_ws(' ', cu.nombre, cu.apellidos)), ''), nullif(btrim(p.display_name), ''),
                    case when u.email::text not like '%@usuario.sumied.app' then u.email::text end) as nombre,
           lower(coalesce(cu.correo, case when u.email::text not like '%@usuario.sumied.app' then u.email::text end)) as correo,
           cu.cargo, cu.id as usuario_id
      from public.user_profiles p join auth.users u on u.id = p.user_id
      left join public.conta_usuario cu on cu.account_id = p.account_id and cu.user_id = p.user_id
     where p.account_id = p_cuenta and p.active is true and p.suspended_at is null
  ),
  -- La gente propia: las personas y los usuarios de Sumied que aún no tienen persona.
  gente as (
    select 'p:' || pe.id::text as nodo, pe.id as persona_id, coalesce(pe.user_id, null) as user_id, pe.bitrix_id as manual,
           lower(coalesce(pe.correo, s.correo)) as correo
      from public.conta_crm_persona pe left join su s on s.user_id = pe.user_id
     where pe.account_id = p_cuenta
    union all
    select 'u:' || s.user_id::text, null, s.user_id, null, s.correo
      from su s
     where not exists (select 1 from public.conta_crm_persona pe where pe.account_id = p_cuenta and pe.user_id = s.user_id)
  ),
  bx as (
    select b.*, (select d.bitrix_id from public.conta_crm_bitrix_departamento d
                  where d.account_id = b.account_id and d.bitrix_id = any (b.departamentos)
                  order by array_position(b.departamentos, d.bitrix_id) limit 1) as dep
      from public.conta_crm_bitrix_usuario b where b.account_id = p_cuenta
  ),
  -- Las uniones posibles, de más a menos segura; cada usuario de Bitrix24 y cada persona, con una sola.
  candidatos as (
    select g.nodo, b.bitrix_id, 1 as prio, 'manual' as como from gente g join bx b on b.bitrix_id = g.manual
    union all
    select g.nodo, b.bitrix_id, 2, 'usuario' from gente g join bx b on b.user_id = g.user_id where g.manual is null
    union all
    select g.nodo, b.bitrix_id, 3, 'correo' from gente g join bx b on b.correo = g.correo
     where g.manual is null and g.correo is not null
       and (select count(*) from gente g2 where g2.correo = g.correo) = 1
       and (select count(*) from bx b2 where b2.correo = b.correo) = 1
  ),
  por_bitrix as (select distinct on (c.bitrix_id) c.* from candidatos c order by c.bitrix_id, c.prio, c.nodo),
  uniones as (select distinct on (c.nodo) c.* from por_bitrix c order by c.nodo, c.prio, c.bitrix_id),
  -- Ningún usuario de Bitrix24 unido a mano a una persona se une además a otra.
  filas as (
    select g.nodo, g.persona_id, g.user_id, un.bitrix_id as bx_id, un.como from gente g left join uniones un on un.nodo = g.nodo
    union all
    select null, null, null, b.bitrix_id, null from bx b
     where not exists (select 1 from uniones un where un.bitrix_id = b.bitrix_id)
       and not exists (select 1 from gente g where g.manual = b.bitrix_id)
  )
  select case when f.user_id is not null then 'u:' || f.user_id::text
              when f.persona_id is not null then 'p:' || f.persona_id::text
              else 'b:' || b.bitrix_id end,
         f.persona_id, f.user_id, s.usuario_id, b.bitrix_id, f.como,
         coalesce(nullif(btrim(b.nombre), ''), pe.nombre, s.nombre, b.correo, pe.correo),
         coalesce(b.correo, pe.correo, s.correo),
         coalesce(b.cargo, pe.cargo, s.cargo),
         b.dep, d.nombre, b.telefono, coalesce(b.movil, pe.movil),
         coalesce(b.foto_ruta, pe.foto_ruta),
         s.user_id is not null,
         b.bitrix_id is not null and exists (select 1 from public.conta_crm_bitrix_departamento j where j.account_id = p_cuenta and j.jefe = b.bitrix_id),
         case when pe.baja_at is not null then 'baja'
              when f.nodo is not null then 'equipo'
              when b.tipo is not null and b.tipo not in ('employee', 'extranet') then 'sistema'
              when b.activo is false then 'desactivado'
              else 'equipo' end,
         b.ultima_conexion,
         case when f.user_id is null then null
              else coalesce((select r.rol from public.conta_crm_rol r where r.account_id = p_cuenta and r.user_id = f.user_id),
                            case when s.role = 'admin' then 'administrador' else 'empleado' end) end,
         array_remove(array[case when nullif(btrim(b.nombre), '') is not null then 'nombre' end,
                            case when b.correo is not null then 'correo' end,
                            case when b.cargo is not null then 'cargo' end,
                            case when b.movil is not null then 'movil' end,
                            case when b.foto_ruta is not null then 'foto' end], null),
         pe.baja_at, pe.baja_a
    from filas f
    left join public.conta_crm_persona pe on pe.id = f.persona_id
    left join su s on s.user_id = f.user_id
    left join bx b on b.bitrix_id = f.bx_id
    left join public.conta_crm_bitrix_departamento d on d.account_id = p_cuenta and d.bitrix_id = b.dep
   where (select puede from yo)
   order by 17, 7
$$;
revoke all on function public.conta_crm_personas(uuid) from public, anon;
grant execute on function public.conta_crm_personas(uuid) to authenticated, service_role;

-- ── 4 · Alta y cambios (el administrador del CRM) ────────────────────────────────────────────────────────────────
-- p_persona null = alta (o la persona de ese usuario de Sumied / de Bitrix24, si ya la tiene). p_datos: solo las
-- claves que vienen se cambian: nombre, correo, movil, cargo, foto_ruta, user_id, bitrix_id ('' = deshacer la unión)
-- y rol (administrador | encargado | empleado | lectura; solo con usuario de Sumied).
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
end $$;
revoke all on function public.conta_crm_persona_guardar(uuid, uuid, jsonb) from public, anon;
grant execute on function public.conta_crm_persona_guardar(uuid, uuid, jsonb) to authenticated;

-- ── 5 · Lo suyo (lo que pasa a otra persona con la baja) ─────────────────────────────────────────────────────────
-- Tareas abiertas de las que es responsable, fichas propias de Sumied sin archivar (las de Bitrix24 no: no se editan
-- aquí), conversaciones abiertas de Sumied, colas en las que está y colas que encarga.
create or replace function public._conta_crm_lo_suyo(p_cuenta uuid, p_user uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'tareas', (select count(*) from public.conta_crm_tarea t where t.account_id = p_cuenta and t.responsable_id = p_user
                  and t.hecha_at is null and t.archivado_at is null),
    'fichas', (select count(*) from public.conta_crm_registro r where r.account_id = p_cuenta and r.responsable_id = p_user
                  and r.archivado_at is null and r.externo_crm is null),
    'conversaciones', (select count(*) from public.conta_crm_canal_conversacion c where c.account_id = p_cuenta and c.responsable = p_user
                  and c.estado <> 'cerrada' and c.externo_crm is null),
    'colas', (select count(*) from public.conta_crm_canal_cola_persona q where q.account_id = p_cuenta and q.user_id = p_user),
    'encarga', (select count(*) from public.conta_crm_canal_cola q where q.account_id = p_cuenta and q.encargado = p_user))
$$;
revoke all on function public._conta_crm_lo_suyo(uuid, uuid) from public, anon, authenticated;

create or replace function public.conta_crm_persona_lo_suyo(p_cuenta uuid, p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public._conta_crm_admin_de(p_cuenta) then
    raise exception 'El equipo lo monta el administrador del CRM.' using errcode = '42501';
  end if;
  return public._conta_crm_lo_suyo(p_cuenta, p_user);
end $$;
revoke all on function public.conta_crm_persona_lo_suyo(uuid, uuid) from public, anon;
grant execute on function public.conta_crm_persona_lo_suyo(uuid, uuid) to authenticated;

-- ── 6 · La baja, con el traspaso en el mismo paso ────────────────────────────────────────────────────────────────
-- p_clave: la de conta_crm_personas ('u:' o 'p:'; una persona solo de Bitrix24 se desactiva en Bitrix24). p_a: el
-- usuario de Sumied que recibe lo suyo (obligatorio si tiene algo). No quita la entrada a Sumied: eso es
-- Administración › Usuarios (la pantalla lo ofrece en el mismo panel).
create or replace function public.conta_crm_persona_baja(p_cuenta uuid, p_clave text, p_a uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v public.conta_crm_persona;
  v_user uuid;
  v_suyo jsonb;
  v_total int;
  v_tareas jsonb := '[]'; v_fichas jsonb := '[]'; v_conv jsonb := '[]'; v_colas jsonb := '[]'; v_encarga jsonb := '[]';
  v_nombre text; v_a_nombre text;
  q record;
begin
  if not public._conta_crm_admin_de(p_cuenta) then
    raise exception 'El equipo lo monta el administrador del CRM.' using errcode = '42501';
  end if;
  if p_clave like 'b:%' then
    raise exception 'Esta persona solo está en Bitrix24: se desactiva en Bitrix24.' using errcode = '22023';
  elsif p_clave like 'p:%' then
    select * into v from public.conta_crm_persona where id = substr(p_clave, 3)::uuid and account_id = p_cuenta for update;
  elsif p_clave like 'u:%' then
    v_user := substr(p_clave, 3)::uuid;
    select * into v from public.conta_crm_persona where account_id = p_cuenta and user_id = v_user for update;
    if v.id is null then
      if not exists (select 1 from public.user_profiles p where p.account_id = p_cuenta and p.user_id = v_user) then
        raise exception 'Esa persona no es de este despacho.' using errcode = 'P0002';
      end if;
      insert into public.conta_crm_persona (account_id, user_id, creado_por, cambiado_por) values (p_cuenta, v_user, auth.uid(), auth.uid()) returning * into v;
    end if;
  end if;
  if v.id is null then raise exception 'Esa persona no es de este despacho.' using errcode = 'P0002'; end if;
  if v.baja_at is not null then raise exception 'Ya está de baja.' using errcode = '22023'; end if;
  if v.user_id is not null and v.user_id = auth.uid() then raise exception 'No puedes darte de baja a ti mismo.' using errcode = '22023'; end if;

  select n.nombre into v_nombre from public.conta_crm_personas(p_cuenta) n where n.persona_id = v.id or (v.user_id is not null and n.user_id = v.user_id) limit 1;
  v_nombre := coalesce(v_nombre, v.nombre, 'La persona');

  if v.user_id is not null then
    v_suyo := public._conta_crm_lo_suyo(p_cuenta, v.user_id);
    v_total := (v_suyo ->> 'tareas')::int + (v_suyo ->> 'fichas')::int + (v_suyo ->> 'conversaciones')::int
             + (v_suyo ->> 'colas')::int + (v_suyo ->> 'encarga')::int;
  else
    v_total := 0;
  end if;

  if v_total > 0 then
    if p_a is null then raise exception 'Elige a quién pasa lo suyo.' using errcode = '22023'; end if;
    if p_a = v.user_id then raise exception 'Lo suyo tiene que pasar a otra persona.' using errcode = '22023'; end if;
    if not exists (select 1 from public.user_profiles p where p.account_id = p_cuenta and p.user_id = p_a and p.active is true and p.suspended_at is null)
       or exists (select 1 from public.conta_crm_persona o where o.account_id = p_cuenta and o.user_id = p_a and o.baja_at is not null) then
      raise exception 'Lo suyo solo puede pasar a alguien del equipo que entre en Sumied.' using errcode = '22023';
    end if;

    with m as (update public.conta_crm_tarea t set responsable_id = p_a
                where t.account_id = p_cuenta and t.responsable_id = v.user_id and t.hecha_at is null and t.archivado_at is null
               returning t.id)
    select coalesce(jsonb_agg(m.id), '[]') into v_tareas from m;
    with m as (update public.conta_crm_registro r set responsable_id = p_a
                where r.account_id = p_cuenta and r.responsable_id = v.user_id and r.archivado_at is null and r.externo_crm is null
               returning r.id)
    select coalesce(jsonb_agg(m.id), '[]') into v_fichas from m;
    with m as (update public.conta_crm_canal_conversacion c set responsable = p_a, asignado_motivo = 'baja', asignado_at = now()
                where c.account_id = p_cuenta and c.responsable = v.user_id and c.estado <> 'cerrada' and c.externo_crm is null
               returning c.id)
    select coalesce(jsonb_agg(m.id), '[]') into v_conv from m;
    for q in select * from public.conta_crm_canal_cola_persona x where x.account_id = p_cuenta and x.user_id = v.user_id loop
      if exists (select 1 from public.conta_crm_canal_cola_persona y where y.cola_id = q.cola_id and y.user_id = p_a) then
        delete from public.conta_crm_canal_cola_persona where cola_id = q.cola_id and user_id = v.user_id;
        v_colas := v_colas || jsonb_build_array(jsonb_build_object('cola', q.cola_id, 'puede', q.puede, 'anadida', false));
      else
        update public.conta_crm_canal_cola_persona set user_id = p_a where cola_id = q.cola_id and user_id = v.user_id;
        v_colas := v_colas || jsonb_build_array(jsonb_build_object('cola', q.cola_id, 'puede', q.puede, 'anadida', true));
      end if;
    end loop;
    with m as (update public.conta_crm_canal_cola q2 set encargado = p_a where q2.account_id = p_cuenta and q2.encargado = v.user_id returning q2.id)
    select coalesce(jsonb_agg(m.id), '[]') into v_encarga from m;
  end if;

  update public.conta_crm_persona
     set baja_at = now(), baja_por = auth.uid(), baja_a = case when v_total > 0 then p_a end,
         baja_traspaso = jsonb_build_object('tareas', v_tareas, 'fichas', v_fichas, 'conversaciones', v_conv, 'colas', v_colas, 'encarga', v_encarga),
         cambiado_at = now(), cambiado_por = auth.uid()
   where id = v.id;

  if v_total > 0 then
    select n.nombre into v_a_nombre from public.conta_crm_personas(p_cuenta) n where n.user_id = p_a limit 1;
  end if;
  return jsonb_build_object('id', v.id,
    'tareas', jsonb_array_length(v_tareas), 'fichas', jsonb_array_length(v_fichas), 'conversaciones', jsonb_array_length(v_conv),
    'colas', jsonb_array_length(v_colas), 'encarga', jsonb_array_length(v_encarga),
    'a', p_a, 'a_nombre', v_a_nombre, 'nombre', v_nombre);
end $$;
revoke all on function public.conta_crm_persona_baja(uuid, text, uuid) from public, anon;
grant execute on function public.conta_crm_persona_baja(uuid, text, uuid) to authenticated;

-- ── 7 · Deshacer la baja ─────────────────────────────────────────────────────────────────────────────────────────
-- Vuelve lo que sigue en manos de quien lo recibió; lo que ya se ha movido otra vez (o se ha hecho, o se ha cerrado)
-- se queda donde está, y se dice cuántas.
create or replace function public.conta_crm_persona_deshacer_baja(p_cuenta uuid, p_persona uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v public.conta_crm_persona;
  t jsonb;
  v_vuelven int := 0; v_n int; v_total int := 0;
  q jsonb;
begin
  if not public._conta_crm_admin_de(p_cuenta) then
    raise exception 'El equipo lo monta el administrador del CRM.' using errcode = '42501';
  end if;
  select * into v from public.conta_crm_persona where id = p_persona and account_id = p_cuenta for update;
  if v.id is null then raise exception 'Esa persona no es de este despacho.' using errcode = 'P0002'; end if;
  if v.baja_at is null then raise exception 'No está de baja.' using errcode = '22023'; end if;
  t := coalesce(v.baja_traspaso, '{}');

  if v.baja_a is not null and v.user_id is not null then
    v_total := jsonb_array_length(coalesce(t -> 'tareas', '[]')) + jsonb_array_length(coalesce(t -> 'fichas', '[]'))
             + jsonb_array_length(coalesce(t -> 'conversaciones', '[]')) + jsonb_array_length(coalesce(t -> 'colas', '[]'))
             + jsonb_array_length(coalesce(t -> 'encarga', '[]'));
    update public.conta_crm_tarea x set responsable_id = v.user_id
     where x.account_id = p_cuenta and x.responsable_id = v.baja_a and x.hecha_at is null and x.archivado_at is null
       and x.id in (select (e #>> '{}')::uuid from jsonb_array_elements(coalesce(t -> 'tareas', '[]')) e);
    get diagnostics v_n = row_count; v_vuelven := v_vuelven + v_n;
    update public.conta_crm_registro x set responsable_id = v.user_id
     where x.account_id = p_cuenta and x.responsable_id = v.baja_a and x.externo_crm is null
       and x.id in (select (e #>> '{}')::uuid from jsonb_array_elements(coalesce(t -> 'fichas', '[]')) e);
    get diagnostics v_n = row_count; v_vuelven := v_vuelven + v_n;
    update public.conta_crm_canal_conversacion x set responsable = v.user_id, asignado_motivo = 'baja_deshecha', asignado_at = now()
     where x.account_id = p_cuenta and x.responsable = v.baja_a and x.estado <> 'cerrada'
       and x.id in (select (e #>> '{}')::uuid from jsonb_array_elements(coalesce(t -> 'conversaciones', '[]')) e);
    get diagnostics v_n = row_count; v_vuelven := v_vuelven + v_n;
    for q in select * from jsonb_array_elements(coalesce(t -> 'colas', '[]')) loop
      if not exists (select 1 from public.conta_crm_canal_cola c where c.id = (q ->> 'cola')::uuid and c.account_id = p_cuenta) then continue; end if;
      if (q ->> 'anadida')::boolean then
        delete from public.conta_crm_canal_cola_persona where cola_id = (q ->> 'cola')::uuid and user_id = v.baja_a;
      end if;
      insert into public.conta_crm_canal_cola_persona (cola_id, user_id, account_id, puede)
      values ((q ->> 'cola')::uuid, v.user_id, p_cuenta, q ->> 'puede') on conflict do nothing;
      get diagnostics v_n = row_count; v_vuelven := v_vuelven + v_n;
    end loop;
    update public.conta_crm_canal_cola x set encargado = v.user_id
     where x.account_id = p_cuenta and x.encargado = v.baja_a
       and x.id in (select (e #>> '{}')::uuid from jsonb_array_elements(coalesce(t -> 'encarga', '[]')) e);
    get diagnostics v_n = row_count; v_vuelven := v_vuelven + v_n;
  end if;

  update public.conta_crm_persona
     set baja_at = null, baja_por = null, baja_a = null, baja_traspaso = null, cambiado_at = now(), cambiado_por = auth.uid()
   where id = v.id;
  return jsonb_build_object('id', v.id, 'vuelven', v_vuelven, 'se_quedan', greatest(v_total - v_vuelven, 0));
end $$;
revoke all on function public.conta_crm_persona_deshacer_baja(uuid, uuid) from public, anon;
grant execute on function public.conta_crm_persona_deshacer_baja(uuid, uuid) to authenticated;

-- ── 8 · Subir fotos (el administrador del CRM; si existe storage: la base local no lo tiene) ─────────────────────
do $$
begin
  if to_regclass('storage.objects') is null then return; end if;
  if exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'conta_crm_equipo_subir') then return; end if;
  create policy conta_crm_equipo_subir on storage.objects for insert to authenticated
    with check (bucket_id = 'conta-crm' and (storage.foldername(name))[2] = 'equipo'
                and (storage.foldername(name))[1] = any (select a::text from unnest(current_user_account_ids()) a)
                and _conta_crm_admin_de(((storage.foldername(name))[1])::uuid));
end $$;
