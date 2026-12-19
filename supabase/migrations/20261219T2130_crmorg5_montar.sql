-- supabase/migrations/20261219T2130_crmorg5_montar.sql
--
-- CRMORG5 · Organigrama, PR 5 (rediseñado, 19/12): «Montar el organigrama» en tres pasos (crm/equipo/empezar).
-- SOLO AÑADE: una tabla y tres funciones nuevas, cada una con su revoke y su grant explícitos (el baseline da
-- GRANT ALL ON FUNCTIONS a anon y authenticated).
--   1 · conta_crm_montaje: cada montaje, con lo que había antes, para deshacerlo.
--   2 · conta_crm_montar_datos: lo que pinta el asistente (personas, departamentos de Bitrix24, clientes por área).
--   3 · conta_crm_montar: monta todo en UNA transacción (áreas, quién está en cada una, jefes, capacidad y, con
--       Bitrix24, a qué área corresponde cada departamento suyo) y devuelve «Listo: N áreas, N personas, N clientes».
--   4 · conta_crm_montar_deshacer: vuelve al antes del último montaje.
-- Lo que se propone (qué área es «Contabilidad», la capacidad sugerida) se calcula en la pantalla, en un núcleo puro
-- (src/modules/conta/crm/equipo/montar.ts, con sus pruebas): la base solo da los datos y aplica el plan.
-- Ninguna cambia una función que ya existe. No toca usuarios de auth, user_profiles, roles ni conta_acceso*. Nada en
-- el camino del pedido; nada de cobros, recibos ni party (solo se cuentan clientes). Toda consulta ancla por
-- account_id (regla 9).
--
-- Vuelta atrás: supabase/vuelta-atras/20261219T2130_crmorg5_montar.down.sql

set local lock_timeout = '20s';

-- ── 1 · Los montajes ─────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.conta_crm_montaje (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  plan jsonb not null,
  antes jsonb not null,
  resumen jsonb not null,
  hecho_at timestamptz not null default now(),
  hecho_por uuid,
  deshecho_at timestamptz,
  deshecho_por uuid
);
create index if not exists conta_crm_montaje_cuenta_idx on public.conta_crm_montaje (account_id, hecho_at desc);
comment on table public.conta_crm_montaje is
  'CRMORG5 · Cada «Montar el organigrama»: el plan, lo que había antes (para deshacerlo) y su resumen. Solo lo escriben conta_crm_montar y conta_crm_montar_deshacer.';
alter table public.conta_crm_montaje enable row level security;
drop policy if exists conta_crm_montaje_ver on public.conta_crm_montaje;
create policy conta_crm_montaje_ver on public.conta_crm_montaje for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));
revoke all on public.conta_crm_montaje from anon;
revoke insert, update, delete on public.conta_crm_montaje from authenticated;
grant select on public.conta_crm_montaje to authenticated;
grant all on public.conta_crm_montaje to service_role;

-- ── 2 · Los datos del asistente ──────────────────────────────────────────────────────────────────────────────────
-- Solo el administrador del CRM (monta el organigrama). Solo cifras de clientes: ningún nombre de cliente.
-- «llevaba»: clientes de esa persona en esa área (vigentes o propuestas sin descartar), por su persona, su usuario o
-- su usuario de Bitrix24. Es la base de la capacidad sugerida con Bitrix24 (§4: × 1,15, a la decena hacia arriba).
create or replace function public.conta_crm_montar_datos(p_cuenta uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  if not public._conta_crm_admin_de(p_cuenta) then
    raise exception 'El organigrama lo monta el administrador del CRM.' using errcode = '42501';
  end if;

  with gente as (
    select x.* from public.conta_crm_personas(p_cuenta) x where x.grupo = 'equipo'
  ), resp as (
    select r.party_id, r.area, r.persona_id, r.user_id, r.bitrix_usuario
      from public.conta_crm_cliente_responsable r
     where r.account_id = p_cuenta and r.estado in ('vigente', 'propuesta') and r.descartada_por is null
  ), lleva as (
    select g.clave, r.area, count(distinct r.party_id) as n
      from gente g join resp r
        on (g.persona_id is not null and r.persona_id = g.persona_id)
        or (r.persona_id is null and g.user_id is not null and r.user_id = g.user_id)
        or (r.persona_id is null and r.user_id is null and g.bitrix_id is not null and r.bitrix_usuario = g.bitrix_id)
     group by g.clave, r.area
  )
  select jsonb_build_object(
    'con_bitrix', exists (select 1 from public.conta_crm_bitrix_departamento b where b.account_id = p_cuenta),
    'despacho', (select a.name from public.accounts a where a.id = p_cuenta),
    'clientes_por_area', coalesce((select jsonb_object_agg(x.area, x.n) from (
        select r.area, count(distinct r.party_id) as n from resp r group by r.area) x), '{}'::jsonb),
    'clientes_total', (select count(distinct r.party_id) from resp r),
    'equipos', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'nombre', d.nombre, 'area', d.area,
        'responsable_id', d.responsable_id) order by d.orden, d.nombre)
      from public.conta_crm_departamento d where d.account_id = p_cuenta and d.borrado_at is null), '[]'::jsonb),
    'bitrix', coalesce((select jsonb_agg(jsonb_build_object(
        'bitrix_id', b.bitrix_id, 'nombre', b.nombre, 'jefe', b.jefe,
        'corresponde_a', m.departamento_id,
        'gente', (select count(*) from public.conta_crm_bitrix_usuario u
                   where u.account_id = p_cuenta and b.bitrix_id = any (u.departamentos) and u.activo is not false
                     and coalesce(u.tipo, 'employee') in ('employee', 'extranet'))) order by b.orden, b.nombre)
      from public.conta_crm_bitrix_departamento b
      left join public.conta_crm_departamento_bitrix m on m.account_id = p_cuenta and m.bitrix_id = b.bitrix_id
     where b.account_id = p_cuenta), '[]'::jsonb),
    'personas', coalesce((select jsonb_agg(jsonb_build_object(
        'clave', g.clave, 'persona_id', g.persona_id, 'user_id', g.user_id, 'bitrix_id', g.bitrix_id,
        'nombre', g.nombre, 'cargo', g.cargo, 'foto_ruta', g.foto_ruta, 'con_acceso', g.con_acceso,
        'ultima_conexion', g.ultima_conexion,
        'bitrix_departamentos', coalesce((select to_jsonb(u.departamentos) from public.conta_crm_bitrix_usuario u
                                           where u.account_id = p_cuenta and u.bitrix_id = g.bitrix_id), '[]'::jsonb),
        'areas', coalesce((select jsonb_agg(jsonb_build_object('area', pa.area, 'papel', pa.papel, 'capacidad', pa.capacidad) order by pa.area)
                             from public.conta_crm_persona_area pa
                            where pa.account_id = p_cuenta and pa.persona_id = g.persona_id), '[]'::jsonb),
        'jefe_de', coalesce((select jsonb_agg(distinct d.area) from public.conta_crm_departamento d
                              where d.account_id = p_cuenta and d.borrado_at is null and d.area is not null
                                and g.persona_id is not null and d.responsable_id = g.persona_id), '[]'::jsonb),
        'llevaba', coalesce((select jsonb_object_agg(l.area, l.n) from lleva l where l.clave = g.clave), '{}'::jsonb))
        order by g.nombre)
      from gente g), '[]'::jsonb),
    'ultimo', (select jsonb_build_object('id', m.id, 'hecho_at', m.hecho_at, 'resumen', m.resumen, 'deshecho_at', m.deshecho_at)
                 from public.conta_crm_montaje m where m.account_id = p_cuenta order by m.hecho_at desc limit 1)
  ) into v;
  return v;
end $$;
comment on function public.conta_crm_montar_datos(uuid) is
  'CRMORG5 · Lo que pinta «Montar el organigrama»: el equipo (con sus áreas, jefaturas y los clientes que llevaba por área), los departamentos de Bitrix24 con su correspondencia, los equipos, los clientes por área y el último montaje. Solo el administrador del CRM. Sin nombres de clientes.';
revoke all on function public.conta_crm_montar_datos(uuid) from public, anon;
grant execute on function public.conta_crm_montar_datos(uuid) to authenticated, service_role;

-- ── 3 · Montar ───────────────────────────────────────────────────────────────────────────────────────────────────
-- p_plan: {areas: [area], personas: [{clave, areas: [{area, capacidad}], jefe_de: [area]}], bitrix: [{bitrix_id, area}]}
-- Por cada área elegida, su equipo: el primero que ya tiene esa área; si no, el que le corresponde por Bitrix24 sin
-- área; si no, uno nuevo con el nombre del área. Su jefe, el de la corona. Cada persona del plan queda exactamente en
-- sus áreas (las demás filas suyas se quitan), como miembro (o con el papel que ya tenía) y con su capacidad. Su
-- departamento, el del área, si el que tenía no es de ninguna de sus áreas. Todo lo de antes, en conta_crm_montaje.
create or replace function public.conta_crm_montar(p_cuenta uuid, p_plan jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  c_areas constant text[] := array['general', 'fiscal', 'contable', 'laboral', 'renta', 'mercantil'];
  c_nombre constant jsonb := '{"general":"General","fiscal":"Fiscal","contable":"Contable","laboral":"Laboral","renta":"Renta","mercantil":"Mercantil"}';
  v_areas text[]; v_area text; v_dep uuid; v_eq jsonb := '{}'; v_x jsonb; v_y jsonb; v_persona uuid; v_existia boolean;
  v_jefe uuid; v_nombre text; v_cap int; v_txt text; v_mis text[]; v_dep_actual uuid; v_area_dep text;
  a_dep_creados jsonb := '[]'; a_deps jsonb := '[]'; a_per_creadas jsonb := '[]'; a_per jsonb := '[]';
  a_pa jsonb := '[]'; a_bx jsonb := '[]';
  v_personas int := 0; v_clientes int; v_id uuid; v_resumen jsonb; v_frase text;
begin
  if not public._conta_crm_admin_de(p_cuenta) then
    raise exception 'El organigrama lo monta el administrador del CRM.' using errcode = '42501';
  end if;
  if p_plan is null or jsonb_typeof(p_plan) <> 'object' or jsonb_typeof(p_plan -> 'areas') <> 'array' then
    raise exception 'Falta el plan.' using errcode = '22023';
  end if;
  select coalesce(array_agg(distinct a), '{}') into v_areas from jsonb_array_elements_text(p_plan -> 'areas') a;
  if cardinality(v_areas) = 0 then raise exception 'Elige al menos un área.' using errcode = '22023'; end if;
  if not v_areas <@ c_areas then raise exception 'Esa área no existe.' using errcode = '22023'; end if;
  -- Dos montajes a la vez en la misma cuenta, no: el segundo espera.
  perform pg_advisory_xact_lock(hashtext('conta_crm_montar:' || p_cuenta::text));

  -- El equipo de cada área.
  foreach v_area in array (select array_agg(a order by array_position(c_areas, a)) from unnest(v_areas) a) loop
    select d.id into v_dep from public.conta_crm_departamento d
     where d.account_id = p_cuenta and d.borrado_at is null and d.area = v_area order by d.orden, d.nombre limit 1;
    if v_dep is null then
      -- El que le corresponde por Bitrix24 y aún no tiene área.
      select d.id into v_dep
        from jsonb_array_elements(coalesce(p_plan -> 'bitrix', '[]')) b
        join public.conta_crm_departamento_bitrix m on m.account_id = p_cuenta and m.bitrix_id = b ->> 'bitrix_id'
        join public.conta_crm_departamento d on d.id = m.departamento_id and d.account_id = p_cuenta and d.borrado_at is null
       where b ->> 'area' = v_area and d.area is null
       order by d.orden, d.nombre limit 1;
      if v_dep is null then
        -- Uno sin área que ya se llama como el área.
        select d.id into v_dep from public.conta_crm_departamento d
         where d.account_id = p_cuenta and d.borrado_at is null and d.area is null and d.padre_id is null
           and lower(btrim(d.nombre)) = lower(c_nombre ->> v_area) limit 1;
      end if;
      if v_dep is not null then
        select a_deps || jsonb_build_object('id', d.id, 'area', d.area, 'responsable_id', d.responsable_id) into a_deps
          from public.conta_crm_departamento d where d.id = v_dep;
        update public.conta_crm_departamento set area = v_area, cambiado_at = now(), cambiado_por = auth.uid() where id = v_dep;
      else
        insert into public.conta_crm_departamento (account_id, nombre, area, orden, creado_por, cambiado_por)
        values (p_cuenta, c_nombre ->> v_area, v_area, 1000 + array_position(c_areas, v_area), auth.uid(), auth.uid())
        returning id into v_dep;
        a_dep_creados := a_dep_creados || to_jsonb(v_dep);
      end if;
    end if;
    v_eq := v_eq || jsonb_build_object(v_area, v_dep);
  end loop;

  -- Con Bitrix24: cada departamento suyo, a su área (los que ya correspondían a un equipo de esa área, se quedan).
  for v_x in select * from jsonb_array_elements(coalesce(p_plan -> 'bitrix', '[]')) loop
    v_area := v_x ->> 'area';
    continue when v_area is null or not (v_area = any (v_areas));
    if not exists (select 1 from public.conta_crm_bitrix_departamento b where b.account_id = p_cuenta and b.bitrix_id = v_x ->> 'bitrix_id') then
      raise exception 'Ese departamento de Bitrix24 no está en la copia de este despacho.' using errcode = 'P0002';
    end if;
    select m.departamento_id, d.area into v_dep_actual, v_area_dep
      from public.conta_crm_departamento_bitrix m
      left join public.conta_crm_departamento d on d.id = m.departamento_id and d.borrado_at is null
     where m.account_id = p_cuenta and m.bitrix_id = v_x ->> 'bitrix_id';
    continue when v_area_dep is not distinct from v_area;
    a_bx := a_bx || jsonb_build_object('bitrix_id', v_x ->> 'bitrix_id', 'departamento_id', v_dep_actual);
    insert into public.conta_crm_departamento_bitrix (account_id, bitrix_id, departamento_id, cambiado_por)
    values (p_cuenta, v_x ->> 'bitrix_id', (v_eq ->> v_area)::uuid, auth.uid())
    on conflict (account_id, bitrix_id) do update set departamento_id = excluded.departamento_id, cambiado_at = now(), cambiado_por = excluded.cambiado_por;
  end loop;

  -- Las personas.
  for v_x in select * from jsonb_array_elements(coalesce(p_plan -> 'personas', '[]')) loop
    v_existia := true;
    if v_x ->> 'clave' like 'p:%' then
      v_persona := public._conta_crm_persona_de_clave(p_cuenta, v_x ->> 'clave');
    else
      -- u: y b: crean su persona si aún no la tienen: se apunta, para deshacerlo.
      select pe.id into v_persona from public.conta_crm_persona pe where pe.account_id = p_cuenta
         and ((v_x ->> 'clave' like 'u:%' and pe.user_id::text = substr(v_x ->> 'clave', 3))
           or (v_x ->> 'clave' like 'b:%' and pe.bitrix_id = substr(v_x ->> 'clave', 3)));
      if v_persona is null then
        v_existia := false;
        v_persona := public._conta_crm_persona_de_clave(p_cuenta, v_x ->> 'clave');
        a_per_creadas := a_per_creadas || to_jsonb(v_persona);
      end if;
    end if;
    if exists (select 1 from public.conta_crm_persona pe where pe.id = v_persona and pe.baja_at is not null) then
      continue;
    end if;
    v_personas := v_personas + 1;
    if v_existia then
      a_pa := a_pa || jsonb_build_object('persona_id', v_persona, 'filas', coalesce((select jsonb_agg(to_jsonb(pa) - 'account_id')
                        from public.conta_crm_persona_area pa where pa.account_id = p_cuenta and pa.persona_id = v_persona), '[]'));
    end if;

    v_mis := '{}';
    for v_y in select * from jsonb_array_elements(coalesce(v_x -> 'areas', '[]')) loop
      v_area := v_y ->> 'area';
      if not (v_area = any (v_areas)) then raise exception 'Una persona va en un área que no has elegido.' using errcode = '22023'; end if;
      v_txt := nullif(btrim(coalesce(v_y ->> 'capacidad', '')), '');
      if v_txt is not null and v_txt !~ '^\d{1,5}$' then raise exception 'La capacidad es un número de clientes.' using errcode = '22023'; end if;
      v_cap := nullif(v_txt::int, 0);
      v_mis := v_mis || v_area;
      insert into public.conta_crm_persona_area as pa (account_id, persona_id, area, papel, capacidad, cambiado_at, cambiado_por)
      values (p_cuenta, v_persona, v_area, 'miembro', v_cap, now(), auth.uid())
      on conflict (persona_id, area) do update
         set capacidad = case when pa.papel = 'apoyo' then null else excluded.capacidad end, cambiado_at = now(), cambiado_por = auth.uid()
       where pa.account_id = p_cuenta;
    end loop;
    delete from public.conta_crm_persona_area pa
     where pa.account_id = p_cuenta and pa.persona_id = v_persona and not (pa.area = any (v_mis));

    -- Su departamento: si el que tiene no es de ninguna de sus áreas, el de su primera área.
    if cardinality(v_mis) > 0 then
      select pe.departamento_id, d.area into v_dep_actual, v_area_dep from public.conta_crm_persona pe
        left join public.conta_crm_departamento d on d.id = pe.departamento_id and d.borrado_at is null
       where pe.id = v_persona;
      if v_area_dep is null or not (v_area_dep = any (v_mis)) then
        a_per := a_per || jsonb_build_object('id', v_persona, 'departamento_id', v_dep_actual);
        update public.conta_crm_persona set departamento_id = (v_eq ->> v_mis[1])::uuid, cambiado_at = now(), cambiado_por = auth.uid()
         where id = v_persona and account_id = p_cuenta;
      end if;
    end if;

    -- Jefe (la corona): del equipo de esa área.
    for v_area in select jsonb_array_elements_text(coalesce(v_x -> 'jefe_de', '[]')) loop
      if not (v_area = any (v_mis)) then raise exception 'El jefe de un área tiene que estar en ella.' using errcode = '22023'; end if;
      v_dep := (v_eq ->> v_area)::uuid;
      select d.responsable_id into v_jefe from public.conta_crm_departamento d where d.id = v_dep;
      if v_jefe is distinct from v_persona then
        if not exists (select 1 from jsonb_array_elements(a_deps) e where (e ->> 'id')::uuid = v_dep)
           and not exists (select 1 from jsonb_array_elements(a_dep_creados) e where (e #>> '{}')::uuid = v_dep) then
          select a_deps || jsonb_build_object('id', d.id, 'area', d.area, 'responsable_id', d.responsable_id) into a_deps
            from public.conta_crm_departamento d where d.id = v_dep;
        end if;
        update public.conta_crm_departamento set responsable_id = v_persona, cambiado_at = now(), cambiado_por = auth.uid() where id = v_dep;
      end if;
    end loop;
  end loop;

  -- Las fichas sin nombre de la cuenta (las que se crean al poner en un sitio a un usuario de Sumied o de Bitrix24)
  -- toman el que se ve en Equipo: si no, el organigrama las pinta «Sin nombre». No se deshace: es el nombre que faltaba.
  update public.conta_crm_persona pe set nombre = left(btrim(x.nombre), 80), cambiado_at = now(), cambiado_por = auth.uid()
    from public.conta_crm_personas(p_cuenta) x
   where pe.account_id = p_cuenta and pe.nombre is null and pe.baja_at is null and x.persona_id = pe.id
     and nullif(btrim(x.nombre), '') is not null;

  -- Clientes repartidos: los que ya tienen, en un área elegida, a alguien que está en esa área.
  select count(distinct r.party_id) into v_clientes
    from public.conta_crm_cliente_responsable r
    join public.conta_crm_persona pe on pe.account_id = p_cuenta
     and (pe.id = r.persona_id or (r.persona_id is null and pe.user_id = r.user_id)
          or (r.persona_id is null and r.user_id is null and pe.bitrix_id = r.bitrix_usuario))
    join public.conta_crm_persona_area pa on pa.account_id = p_cuenta and pa.persona_id = pe.id and pa.area = r.area
   where r.account_id = p_cuenta and r.estado in ('vigente', 'propuesta') and r.descartada_por is null
     and r.area = any (v_areas);

  v_frase := 'Listo: ' || cardinality(v_areas) || case when cardinality(v_areas) = 1 then ' área, ' else ' áreas, ' end
    || v_personas || case when v_personas = 1 then ' persona y ' else ' personas y ' end
    || v_clientes || case when v_clientes = 1 then ' cliente repartido.' else ' clientes repartidos.' end;
  v_resumen := jsonb_build_object('areas', cardinality(v_areas), 'personas', v_personas, 'clientes', v_clientes,
    'equipos_nuevos', jsonb_array_length(a_dep_creados), 'frase', v_frase);
  -- clock_timestamp: dos montajes en la misma transacción se ordenan igual (deshacer «el último»).
  insert into public.conta_crm_montaje (account_id, plan, antes, resumen, hecho_por, hecho_at)
  values (p_cuenta, p_plan, jsonb_build_object('departamentos_creados', a_dep_creados, 'departamentos', a_deps,
            'personas_creadas', a_per_creadas, 'personas', a_per, 'persona_area', a_pa, 'bitrix', a_bx), v_resumen, auth.uid(), clock_timestamp())
  returning id into v_id;
  return v_resumen || jsonb_build_object('id', v_id);
end $$;
comment on function public.conta_crm_montar(uuid, jsonb) is
  'CRMORG5 · Monta el organigrama en una transacción: un equipo por área elegida (con su jefe), cada persona del plan en sus áreas con su capacidad, y la correspondencia de los departamentos de Bitrix24. Guarda el antes en conta_crm_montaje. Solo el administrador del CRM. Devuelve {id, areas, personas, clientes, frase}.';
revoke all on function public.conta_crm_montar(uuid, jsonb) from public, anon;
grant execute on function public.conta_crm_montar(uuid, jsonb) to authenticated, service_role;

-- ── 4 · Deshacer el último montaje ───────────────────────────────────────────────────────────────────────────────
-- Solo el último de la cuenta, sin deshacer y de los 7 días siguientes. Vuelve todo a como estaba: las filas de áreas
-- de cada persona, su departamento, el área y el jefe de cada equipo y la correspondencia de Bitrix24. Los equipos
-- que creó se borran como siempre (borrado_at); las fichas de persona que creó (vacías: solo su usuario) se quitan si
-- nada las usa, y salen igual que antes en Equipo (como usuario de Sumied o de Bitrix24).
create or replace function public.conta_crm_montar_deshacer(p_cuenta uuid, p_montaje uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v public.conta_crm_montaje; v_x jsonb; v_y jsonb; v_ult uuid;
begin
  if not public._conta_crm_admin_de(p_cuenta) then
    raise exception 'El organigrama lo monta el administrador del CRM.' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('conta_crm_montar:' || p_cuenta::text));
  select * into v from public.conta_crm_montaje m where m.id = p_montaje and m.account_id = p_cuenta for update;
  if v.id is null then raise exception 'Ese montaje no es de este despacho.' using errcode = 'P0002'; end if;
  if v.deshecho_at is not null then raise exception 'Ese montaje ya está deshecho.' using errcode = '22023'; end if;
  select m.id into v_ult from public.conta_crm_montaje m where m.account_id = p_cuenta and m.deshecho_at is null order by m.hecho_at desc limit 1;
  if v_ult is distinct from v.id then raise exception 'Solo se deshace el último montaje.' using errcode = '22023'; end if;
  if v.hecho_at < now() - interval '7 days' then raise exception 'Ese montaje tiene más de 7 días: cámbialo a mano en Ajustes avanzados.' using errcode = '22023'; end if;

  -- Las áreas de cada persona, como estaban.
  for v_x in select * from jsonb_array_elements(v.antes -> 'persona_area') loop
    delete from public.conta_crm_persona_area where account_id = p_cuenta and persona_id = (v_x ->> 'persona_id')::uuid;
    for v_y in select * from jsonb_array_elements(v_x -> 'filas') loop
      insert into public.conta_crm_persona_area (account_id, persona_id, area, papel, capacidad, cambiado_at, cambiado_por)
      values (p_cuenta, (v_y ->> 'persona_id')::uuid, v_y ->> 'area', v_y ->> 'papel', (v_y ->> 'capacidad')::int, now(), auth.uid());
    end loop;
  end loop;
  -- Las personas que creó: sin áreas.
  delete from public.conta_crm_persona_area pa where pa.account_id = p_cuenta
     and pa.persona_id in (select (e #>> '{}')::uuid from jsonb_array_elements(v.antes -> 'personas_creadas') e);
  -- El departamento de cada persona.
  for v_x in select * from jsonb_array_elements(v.antes -> 'personas') loop
    update public.conta_crm_persona set departamento_id = (v_x ->> 'departamento_id')::uuid, cambiado_at = now(), cambiado_por = auth.uid()
     where id = (v_x ->> 'id')::uuid and account_id = p_cuenta;
  end loop;
  -- La correspondencia de Bitrix24.
  for v_x in select * from jsonb_array_elements(v.antes -> 'bitrix') loop
    if v_x ->> 'departamento_id' is null then
      delete from public.conta_crm_departamento_bitrix where account_id = p_cuenta and bitrix_id = v_x ->> 'bitrix_id';
    else
      update public.conta_crm_departamento_bitrix set departamento_id = (v_x ->> 'departamento_id')::uuid, cambiado_at = now(), cambiado_por = auth.uid()
       where account_id = p_cuenta and bitrix_id = v_x ->> 'bitrix_id';
    end if;
  end loop;
  -- El área y el jefe de cada equipo.
  for v_x in select * from jsonb_array_elements(v.antes -> 'departamentos') loop
    update public.conta_crm_departamento set area = v_x ->> 'area', responsable_id = (v_x ->> 'responsable_id')::uuid,
           cambiado_at = now(), cambiado_por = auth.uid()
     where id = (v_x ->> 'id')::uuid and account_id = p_cuenta;
  end loop;
  -- Los equipos que creó: fuera (borrado_at), sin nadie dentro.
  update public.conta_crm_persona set departamento_id = null, cambiado_at = now(), cambiado_por = auth.uid()
   where account_id = p_cuenta
     and departamento_id in (select (e #>> '{}')::uuid from jsonb_array_elements(v.antes -> 'departamentos_creados') e);
  delete from public.conta_crm_departamento_bitrix where account_id = p_cuenta
     and departamento_id in (select (e #>> '{}')::uuid from jsonb_array_elements(v.antes -> 'departamentos_creados') e);
  update public.conta_crm_departamento set borrado_at = now(), borrado_por = auth.uid()
   where account_id = p_cuenta and borrado_at is null
     and id in (select (e #>> '{}')::uuid from jsonb_array_elements(v.antes -> 'departamentos_creados') e);
  -- Las fichas que creó, si nada las usa: fuera, para que Equipo quede exactamente como estaba.
  delete from public.conta_crm_persona pe
   where pe.account_id = p_cuenta
     and pe.id in (select (e #>> '{}')::uuid from jsonb_array_elements(v.antes -> 'personas_creadas') e)
     and not exists (select 1 from public.conta_crm_persona_area pa where pa.persona_id = pe.id)
     and not exists (select 1 from public.conta_crm_departamento d where d.responsable_id = pe.id)
     and not exists (select 1 from public.conta_crm_persona s where s.suplente_id = pe.id)
     and not exists (select 1 from public.conta_crm_cliente_responsable r where r.persona_id = pe.id)
     and not exists (select 1 from public.conta_crm_tarea t where t.para_persona_id = pe.id)
     and not exists (select 1 from public.conta_crm_traspaso t where t.persona_id = pe.id or t.a_persona_id = pe.id)
     and not exists (select 1 from public.conta_crm_traspaso_linea l where l.de_persona = pe.id or l.a_persona = pe.id);

  update public.conta_crm_montaje set deshecho_at = now(), deshecho_por = auth.uid() where id = v.id;
  return jsonb_build_object('id', v.id, 'frase', 'Deshecho: el organigrama vuelve a como estaba antes de montarlo.');
end $$;
comment on function public.conta_crm_montar_deshacer(uuid, uuid) is
  'CRMORG5 · Deshace el último «Montar el organigrama» de la cuenta (7 días como mucho): áreas de cada persona, departamentos, jefes y correspondencia de Bitrix24, como estaban. Solo el administrador del CRM.';
revoke all on function public.conta_crm_montar_deshacer(uuid, uuid) from public, anon;
grant execute on function public.conta_crm_montar_deshacer(uuid, uuid) to authenticated, service_role;
