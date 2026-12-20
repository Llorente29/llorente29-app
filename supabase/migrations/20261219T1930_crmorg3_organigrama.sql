-- supabase/migrations/20261219T1930_crmorg3_organigrama.sql
--
-- CRMORG3 · Organigrama, PR 3: la pantalla del organigrama (árbol y lista) y la ficha de persona
-- (docs/conta/crm/organigrama_diseno.md §3, §4, §11.1, §13, §14 y §17 punto 3). SOLO AÑADE: cinco funciones nuevas,
-- cada una con su revoke y su grant explícitos (el baseline da GRANT ALL ON FUNCTIONS a anon y authenticated).
--   1 · _conta_crm_jefe_de_area (ayuda, solo service_role): si auth.uid() es el jefe de algún equipo de esa área.
--   2 · conta_crm_organigrama: lo que pinta la pantalla (equipos, personas con sus áreas, carga, tareas y ausencias, colas).
--   3 · conta_crm_organigrama_persona: lo que añade la ficha de una persona (tareas por semana, ritmo, clientes, cambios).
--   4 · conta_crm_persona_area_guardar: poner o quitar a una persona en un área, con papel y capacidad.
--   5 · conta_crm_departamento_area: decir de qué área es un equipo (departamento).
-- Ninguna cambia una función que ya existe (_conta_crm_mi_gente queda para el PR de Mi área). Nada en el camino del
-- pedido; nada de cobros, recibos, party (solo se lee su nombre), conta_acceso* ni conta_antes_de_cada_peticion.
-- Toda consulta ancla por account_id (regla 9).
--
-- Vuelta atrás: supabase/vuelta-atras/20261219T1930_crmorg3_organigrama.down.sql

set local lock_timeout = '20s';

-- ── 1 · ¿Es jefe de un equipo de esa área? (ayuda) ───────────────────────────────────────────────────────────────
-- El jefe de un equipo es su responsable_id (una persona). Lo es quien tiene ese user_id y no está de baja.
create or replace function public._conta_crm_jefe_de_area(p_cuenta uuid, p_area text)
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and p_area is not null and exists (
    select 1
      from public.conta_crm_departamento d
      join public.conta_crm_persona p on p.id = d.responsable_id and p.account_id = d.account_id
     where d.account_id = p_cuenta and d.area = p_area and d.borrado_at is null
       and p.user_id = auth.uid() and p.baja_at is null)
$$;
comment on function public._conta_crm_jefe_de_area(uuid, text) is
  'CRMORG3 · Si auth.uid() es el jefe (responsable_id) de algún equipo con esa área en la cuenta. Ayuda interna: solo service_role.';
revoke all on function public._conta_crm_jefe_de_area(uuid, text) from public, anon, authenticated;
grant execute on function public._conta_crm_jefe_de_area(uuid, text) to service_role;

-- ── 2 · El organigrama ───────────────────────────────────────────────────────────────────────────────────────────
-- Todos los de la cuenta lo ven entero (§13): quién lleva qué es información de trabajo. Solo cifras: ningún nombre de
-- cliente sale de aquí.
-- Clientes de una persona en un área = vigentes (por persona_id, o por su usuario si la fila aún no tiene persona) +
-- aceptados a la espera (propuesta con aceptada_at y persona_id, sin usuario). La carga se calcula en la pantalla con la
-- capacidad de conta_crm_persona_area (§4, una sola definición).
create or replace function public.conta_crm_organigrama(p_cuenta uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_hoy date := (now() at time zone 'Europe/Madrid')::date; v jsonb;
begin
  if auth.uid() is null or not coalesce(p_cuenta = any (public.current_user_account_ids()::uuid[]), false) then
    raise exception 'Este despacho no es de tu cuenta.' using errcode = '42501';
  end if;

  with per as (
    select p.* from public.conta_crm_persona p where p.account_id = p_cuenta and p.baja_at is null
  ), cli as (
    -- Cada fila de responsable, atribuida a una persona de la cuenta.
    select coalesce(r.persona_id, pu.id) as persona_id, r.area,
           count(*) filter (where r.estado = 'vigente') as vigentes,
           count(*) filter (where r.estado = 'propuesta') as a_la_espera
      from public.conta_crm_cliente_responsable r
      left join per pu on r.persona_id is null and pu.user_id = r.user_id
     where r.account_id = p_cuenta
       and (r.estado = 'vigente' or (r.estado = 'propuesta' and r.aceptada_at is not null and r.persona_id is not null))
     group by 1, 2
  ), areas_de as (
    select pa.persona_id, pa.area from public.conta_crm_persona_area pa where pa.account_id = p_cuenta
    union
    select c.persona_id, c.area from cli c where c.persona_id is not null
  ), tar as (
    select t.id, t.responsable_id, t.para_persona_id, t.area from public.conta_crm_tarea t
     where t.account_id = p_cuenta and t.hecha_at is null and t.archivado_at is null
       and coalesce(t.estado, 'pendiente') not in ('hecha', 'cancelada')
  ), aus as (
    select distinct on (a.user_id) a.user_id, a.tipo, a.desde, a.hasta, a.suplente
      from public.conta_crm_ausencia a
     where a.account_id = p_cuenta and a.quitada_at is null and a.hasta >= v_hoy
     order by a.user_id, a.desde
  )
  select jsonb_build_object(
    'hoy', v_hoy,
    'despacho', (select a.name from public.accounts a where a.id = p_cuenta),
    'puedo', jsonb_build_object(
      'admin', public._conta_crm_admin_de(p_cuenta),
      'jefe_de', coalesce((select jsonb_agg(x.area order by x.area) from (
          select distinct d.area from public.conta_crm_departamento d
            join per p on p.id = d.responsable_id
           where d.account_id = p_cuenta and d.area is not null and d.borrado_at is null and p.user_id = auth.uid()) x), '[]'::jsonb)),
    'equipos', coalesce((select jsonb_agg(jsonb_build_object(
        'id', d.id, 'nombre', d.nombre, 'area', d.area, 'padre_id', d.padre_id, 'responsable_id', d.responsable_id, 'orden', d.orden)
        order by d.orden, d.nombre)
      from public.conta_crm_departamento d where d.account_id = p_cuenta and d.borrado_at is null), '[]'::jsonb),
    'personas', coalesce((select jsonb_agg(jsonb_build_object(
        'id', p.id, 'nombre', p.nombre, 'cargo', p.cargo, 'foto_ruta', p.foto_ruta, 'correo', p.correo,
        'user_id', p.user_id,
        'con_usuario', public._conta_crm_usuario_activo(p_cuenta, p.user_id),
        'usuario_desde', (select (up.created_at at time zone 'Europe/Madrid')::date from public.user_profiles up
                           where up.account_id = p_cuenta and up.user_id = p.user_id order by up.created_at limit 1),
        'departamento_id', p.departamento_id, 'suplente_id', p.suplente_id, 'bitrix_id', p.bitrix_id,
        'areas', coalesce((select jsonb_agg(jsonb_build_object(
            'area', ad.area,
            'papel', pa.papel,
            'capacidad', pa.capacidad,
            'vigentes', coalesce(c.vigentes, 0),
            'a_la_espera', coalesce(c.a_la_espera, 0)) order by ad.area)
          from areas_de ad
          left join public.conta_crm_persona_area pa on pa.persona_id = ad.persona_id and pa.area = ad.area and pa.account_id = p_cuenta
          left join cli c on c.persona_id = ad.persona_id and c.area = ad.area
          where ad.persona_id = p.id), '[]'::jsonb),
        'tareas_abiertas', (select count(*) from tar t where p.user_id is not null and t.responsable_id = p.user_id),
        'apartadas', (select count(*) from tar t where t.para_persona_id = p.id and t.responsable_id is null),
        'ausencia', (select jsonb_build_object('tipo', a.tipo, 'desde', a.desde, 'hasta', a.hasta, 'suplente', a.suplente)
                       from aus a where p.user_id is not null and a.user_id = p.user_id))
        order by p.nombre)
      from per p), '[]'::jsonb),
    -- Las colas: tareas abiertas sin responsable, por área (nula = sin área). Es un badge: aquí sí se cuenta (regla 7).
    'colas', coalesce((select jsonb_agg(jsonb_build_object('area', x.area, 'tareas', x.n) order by x.area nulls last)
      from (select t.area, count(*) as n from tar t where t.responsable_id is null group by t.area) x), '[]'::jsonb)
  ) into v;
  return v;
end $$;
comment on function public.conta_crm_organigrama(uuid) is
  'CRMORG3 · El organigrama de la cuenta: equipos (con su área y su jefe), personas activas con sus áreas (papel, capacidad, clientes vigentes y a la espera), tareas abiertas y apartadas, su próxima ausencia, y las colas por área. Lo ve cualquiera de la cuenta. Sin nombres de clientes.';
revoke all on function public.conta_crm_organigrama(uuid) from public, anon;
grant execute on function public.conta_crm_organigrama(uuid) to authenticated, service_role;

-- ── 3 · La ficha de una persona ──────────────────────────────────────────────────────────────────────────────────
-- Las cifras las ve cualquiera de la cuenta. Los NOMBRES de sus clientes, solo el administrador, ella misma o el jefe de
-- un área suya (para los demás, la lista llega vacía y se dice por qué).
-- semanas: sus tareas abiertas por la semana en que vencen, de esta semana a 7 más (sin fecha, en la de hoy); despues: las que
-- vencen más tarde, para decirlo en pantalla.
-- ritmo: las que cerró por semana, de media, en las 8 semanas anteriores (§4, sin columna).
create or replace function public.conta_crm_organigrama_persona(p_cuenta uuid, p_persona uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_hoy date := (now() at time zone 'Europe/Madrid')::date;
  v_lunes date := date_trunc('week', (now() at time zone 'Europe/Madrid'))::date;
  p public.conta_crm_persona;
  v_nombres boolean;
begin
  if auth.uid() is null or not coalesce(p_cuenta = any (public.current_user_account_ids()::uuid[]), false) then
    raise exception 'Este despacho no es de tu cuenta.' using errcode = '42501';
  end if;
  select * into p from public.conta_crm_persona x where x.id = p_persona and x.account_id = p_cuenta;
  if p.id is null then raise exception 'Esa persona no es de este despacho.' using errcode = 'P0002'; end if;

  v_nombres := public._conta_crm_admin_de(p_cuenta)
    or (p.user_id is not null and p.user_id = auth.uid())
    or exists (select 1 from public.conta_crm_persona_area pa
                where pa.account_id = p_cuenta and pa.persona_id = p.id and public._conta_crm_jefe_de_area(p_cuenta, pa.area));

  return jsonb_build_object(
    'id', p.id,
    'hoy', v_hoy,
    'lunes', v_lunes,
    've_nombres', v_nombres,
    'semanas', (select jsonb_agg(jsonb_build_object('lunes', s.lunes, 'tareas', (
        select count(*) from public.conta_crm_tarea t
         where t.account_id = p_cuenta and p.user_id is not null and t.responsable_id = p.user_id
           and t.hecha_at is null and t.archivado_at is null and coalesce(t.estado, 'pendiente') not in ('hecha', 'cancelada')
           and greatest(date_trunc('week', coalesce(t.vence_at, now()) at time zone 'Europe/Madrid')::date, v_lunes) = s.lunes))
        order by s.lunes)
      from (select (v_lunes + 7 * g)::date as lunes from generate_series(0, 7) g) s),
    -- Las abiertas que vencen después de la octava semana (las semanas solo enseñan ocho).
    'despues', (select count(*) from public.conta_crm_tarea t
                 where t.account_id = p_cuenta and p.user_id is not null and t.responsable_id = p.user_id
                   and t.hecha_at is null and t.archivado_at is null and coalesce(t.estado, 'pendiente') not in ('hecha', 'cancelada')
                   and t.vence_at >= (v_lunes + 56)::timestamp at time zone 'Europe/Madrid'),
    'ritmo', (select round(count(*)::numeric / 8, 1) from public.conta_crm_tarea t
               where t.account_id = p_cuenta and p.user_id is not null and t.responsable_id = p.user_id
                 and t.hecha_at >= (v_lunes - 56)::timestamp at time zone 'Europe/Madrid'
                 and t.hecha_at < v_lunes::timestamp at time zone 'Europe/Madrid'),
    'clientes', case when not v_nombres then '[]'::jsonb else coalesce((select jsonb_agg(c order by c ->> 'nombre') from (
        select jsonb_build_object('party_id', r.party_id, 'nombre', pa.name, 'area', r.area,
                 'a_la_espera', r.estado = 'propuesta',
                 -- Sus tareas abiertas de ese cliente (las de esta persona, no las de cualquiera).
                 'tareas', (select count(*) from public.conta_crm_tarea t
                             where t.account_id = p_cuenta and t.party_id = r.party_id and p.user_id is not null and t.responsable_id = p.user_id
                               and t.hecha_at is null and t.archivado_at is null
                               and coalesce(t.estado, 'pendiente') not in ('hecha', 'cancelada'))) as c
          from public.conta_crm_cliente_responsable r
          join public.party pa on pa.id = r.party_id and pa.account_id = p_cuenta
         where r.account_id = p_cuenta
           and ((r.estado = 'vigente' and (r.persona_id = p.id or (r.persona_id is null and p.user_id is not null and r.user_id = p.user_id)))
             or (r.estado = 'propuesta' and r.aceptada_at is not null and r.persona_id = p.id))
         order by pa.name limit 8) x), '[]'::jsonb) end,
    'ausencias', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'tipo', a.tipo, 'desde', a.desde, 'hasta', a.hasta,
        'suplente', a.suplente, 'nota', a.nota) order by a.desde)
      from public.conta_crm_ausencia a
      where a.account_id = p_cuenta and p.user_id is not null and a.user_id = p.user_id and a.quitada_at is null and a.hasta >= v_hoy), '[]'::jsonb),
    'cambios', coalesce((select jsonb_agg(e order by e ->> 'cuando' desc) from (
        select jsonb_build_object('que', 'alta', 'cuando', p.creado_at, 'bitrix', p.bitrix_id is not null) as e
        union all
        select jsonb_build_object('que', 'usuario', 'cuando', min(up.created_at))
          from public.user_profiles up where up.account_id = p_cuenta and p.user_id is not null and up.user_id = p.user_id
         having min(up.created_at) is not null
        union all
        select jsonb_build_object('que', 'aceptadas', 'cuando', max(r.aceptada_at), 'area', r.area, 'clientes', count(*),
                 'por', (select x.nombre from public.conta_crm_persona x where x.account_id = p_cuenta and x.user_id = (array_agg(r.aceptada_por order by r.aceptada_at desc))[1] limit 1))
          from public.conta_crm_cliente_responsable r
         where r.account_id = p_cuenta and r.persona_id = p.id and r.aceptada_at is not null
         group by r.area
        union all
        select jsonb_build_object('que', 'area', 'cuando', pa.cambiado_at, 'area', pa.area, 'papel', pa.papel, 'capacidad', pa.capacidad,
                 'por', (select x.nombre from public.conta_crm_persona x where x.account_id = p_cuenta and x.user_id = pa.cambiado_por limit 1))
          from public.conta_crm_persona_area pa where pa.account_id = p_cuenta and pa.persona_id = p.id
      ) y), '[]'::jsonb)
  );
end $$;
comment on function public.conta_crm_organigrama_persona(uuid, uuid) is
  'CRMORG3 · Lo que añade la ficha de una persona al organigrama: sus tareas abiertas por semana (8, y cuántas vencen después), su ritmo (cerradas por semana, media de 8), sus clientes con sus tareas de cada uno (solo nombres para el administrador, ella misma o su jefe de área; 8 primeros), sus próximas ausencias y sus cambios.';
revoke all on function public.conta_crm_organigrama_persona(uuid, uuid) from public, anon;
grant execute on function public.conta_crm_organigrama_persona(uuid, uuid) to authenticated, service_role;

-- ── 4 · Poner a una persona en un área ───────────────────────────────────────────────────────────────────────────
-- p_datos: {papel: 'miembro'|'apoyo', capacidad: int|null} o {quitar: true}.
-- El administrador, todo. El jefe de un equipo de esa área, solo el papel y la capacidad de quien ya está en su área
-- (no pone ni quita gente). Devuelve {persona, area, antes, despues}.
create or replace function public.conta_crm_persona_area_guardar(p_cuenta uuid, p_persona uuid, p_area text, p_datos jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_admin boolean; v_antes public.conta_crm_persona_area; v_papel text; v_cap int; v_txt text; v_despues jsonb;
begin
  if auth.uid() is null or not coalesce(p_cuenta = any (public.current_user_account_ids()::uuid[]), false) then
    raise exception 'Este despacho no es de tu cuenta.' using errcode = '42501';
  end if;
  if p_area is null or p_area not in ('general', 'fiscal', 'contable', 'laboral', 'renta', 'mercantil') then
    raise exception 'Esa área no existe.' using errcode = '22023';
  end if;
  if p_datos is null or jsonb_typeof(p_datos) <> 'object' then raise exception 'Faltan los datos.' using errcode = '22023'; end if;
  if not exists (select 1 from public.conta_crm_persona x where x.id = p_persona and x.account_id = p_cuenta and x.baja_at is null) then
    raise exception 'Esa persona no es de este despacho o está de baja.' using errcode = 'P0002';
  end if;

  v_admin := public._conta_crm_admin_de(p_cuenta);
  select * into v_antes from public.conta_crm_persona_area pa
   where pa.persona_id = p_persona and pa.area = p_area and pa.account_id = p_cuenta for update;

  if not v_admin then
    if not public._conta_crm_jefe_de_area(p_cuenta, p_area) then
      raise exception 'Solo el administrador o el jefe de esta área cambian quién está en ella.' using errcode = '42501';
    end if;
    if v_antes.persona_id is null or coalesce((p_datos ->> 'quitar')::boolean, false) then
      raise exception 'Poner o quitar a alguien de un área lo hace el administrador. Tú cambias el papel y la capacidad de tu gente.' using errcode = '42501';
    end if;
  end if;

  if coalesce((p_datos ->> 'quitar')::boolean, false) then
    delete from public.conta_crm_persona_area where persona_id = p_persona and area = p_area and account_id = p_cuenta;
    return jsonb_build_object('persona', p_persona, 'area', p_area,
      'antes', case when v_antes.persona_id is null then null else jsonb_build_object('papel', v_antes.papel, 'capacidad', v_antes.capacidad) end,
      'despues', null);
  end if;

  v_papel := coalesce(p_datos ->> 'papel', v_antes.papel, 'miembro');
  if v_papel not in ('miembro', 'apoyo') then raise exception 'El papel es «miembro» o «apoyo».' using errcode = '22023'; end if;
  if p_datos ? 'capacidad' then
    v_txt := nullif(btrim(coalesce(p_datos ->> 'capacidad', '')), '');
    if v_txt is not null and v_txt !~ '^\d{1,5}$' then raise exception 'La capacidad es un número de clientes.' using errcode = '22023'; end if;
    v_cap := v_txt::int;
    if v_cap is not null and v_cap <= 0 then raise exception 'La capacidad tiene que ser mayor que cero.' using errcode = '22023'; end if;
  else
    v_cap := v_antes.capacidad;
  end if;
  -- El apoyo no recibe clientes: no tiene capacidad (§4).
  if v_papel = 'apoyo' then v_cap := null; end if;

  insert into public.conta_crm_persona_area as pa (account_id, persona_id, area, papel, capacidad, cambiado_at, cambiado_por)
  values (p_cuenta, p_persona, p_area, v_papel, v_cap, now(), auth.uid())
  on conflict (persona_id, area) do update
     set papel = excluded.papel, capacidad = excluded.capacidad, cambiado_at = now(), cambiado_por = auth.uid()
   where pa.account_id = p_cuenta;

  v_despues := jsonb_build_object('papel', v_papel, 'capacidad', v_cap);
  return jsonb_build_object('persona', p_persona, 'area', p_area,
    'antes', case when v_antes.persona_id is null then null else jsonb_build_object('papel', v_antes.papel, 'capacidad', v_antes.capacidad) end,
    'despues', v_despues);
end $$;
comment on function public.conta_crm_persona_area_guardar(uuid, uuid, text, jsonb) is
  'CRMORG3 · Pone a una persona en un área con su papel (miembro o apoyo) y su capacidad, o la quita ({quitar: true}). El administrador, todo; el jefe de un equipo del área, solo el papel y la capacidad de quien ya está. Devuelve {persona, area, antes, despues}.';
revoke all on function public.conta_crm_persona_area_guardar(uuid, uuid, text, jsonb) from public, anon;
grant execute on function public.conta_crm_persona_area_guardar(uuid, uuid, text, jsonb) to authenticated, service_role;

-- ── 5 · El área de un equipo ─────────────────────────────────────────────────────────────────────────────────────
-- Solo el administrador (los equipos los monta él, como conta_crm_departamento_guardar). p_area nula = sin área.
create or replace function public.conta_crm_departamento_area(p_cuenta uuid, p_departamento uuid, p_area text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_antes text; v_nombre text;
begin
  if not public._conta_crm_admin_de(p_cuenta) then
    raise exception 'Los equipos los monta el administrador del CRM.' using errcode = '42501';
  end if;
  if p_area is not null and p_area not in ('general', 'fiscal', 'contable', 'laboral', 'renta', 'mercantil') then
    raise exception 'Esa área no existe.' using errcode = '22023';
  end if;
  select d.area, d.nombre into v_antes, v_nombre from public.conta_crm_departamento d
   where d.id = p_departamento and d.account_id = p_cuenta and d.borrado_at is null for update;
  if v_nombre is null then raise exception 'Ese equipo no es de este despacho.' using errcode = 'P0002'; end if;
  update public.conta_crm_departamento set area = p_area, cambiado_at = now(), cambiado_por = auth.uid()
   where id = p_departamento and account_id = p_cuenta;
  return jsonb_build_object('id', p_departamento, 'nombre', v_nombre, 'antes', v_antes, 'despues', p_area);
end $$;
comment on function public.conta_crm_departamento_area(uuid, uuid, text) is
  'CRMORG3 · Dice de qué área es un equipo (departamento); nula = sin área. Solo el administrador del CRM. Devuelve {id, nombre, antes, despues}.';
revoke all on function public.conta_crm_departamento_area(uuid, uuid, text) from public, anon;
grant execute on function public.conta_crm_departamento_area(uuid, uuid, text) to authenticated, service_role;
