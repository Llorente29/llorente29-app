-- supabase/migrations/20261213T0905_crm16_departamentos.sql
--
-- CRM16 · Módulo 2 del mapa del CRM (Organización), PR 2: Departamentos (Julio, 13/12/2026: «si me vale», mantiene
-- el orden). Hasta hoy solo se veían los departamentos copiados de Bitrix24, que no se pueden cambiar en Sumied. Un
-- despacho sin Bitrix24 no tenía ninguno, y uno con Bitrix24 no podía ordenar el suyo sin tocar Bitrix24.
--
--   conta_crm_departamento: el árbol propio del despacho (nombre, de qué departamento cuelga, responsable y orden).
--     Borrar nunca borra: apunta cuándo, quién, adónde pasó su gente y qué pasó exactamente, para poder deshacerlo.
--   conta_crm_departamento_bitrix: a qué departamento propio corresponde cada uno de Bitrix24. Así la gente que la
--     copia trae en un departamento de Bitrix24 sale en el propio sin tocar nada en Bitrix24 (lo copiado sigue de
--     solo lectura).
--   conta_crm_persona.departamento_id: el departamento propio de una persona, que manda sobre el que le toca por
--     Bitrix24.
--   conta_crm_departamentos(cuenta) y conta_crm_persona_departamentos(cuenta) (quien es de la cuenta): el árbol con su
--     responsable y lo de Bitrix24 que le corresponde, y el departamento que le toca a cada persona.
--   conta_crm_departamento_guardar / _borrar / _deshacer_borrar, conta_crm_departamento_bitrix,
--   conta_crm_persona_departamento y conta_crm_departamentos_empezar (desde la plantilla de asesoría o copiando el
--     árbol de Bitrix24): solo el administrador del CRM (_conta_crm_admin_de, de CRM15).
--
-- Solo añade: dos tablas, una columna que admite nulos en una tabla de CRM15 y funciones nuevas. No cambia ni destruye
-- nada que exista. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261213T0905_crm16_departamentos.down.sql

-- ── 1 · El árbol propio ──────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.conta_crm_departamento (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  nombre text not null check (length(btrim(nombre)) between 1 and 60),
  padre_id uuid references public.conta_crm_departamento(id) on delete set null,
  responsable_id uuid references public.conta_crm_persona(id) on delete set null,
  orden int not null default 0,
  borrado_at timestamptz,
  borrado_por uuid,
  borrado_traspaso jsonb,
  creado_at timestamptz not null default now(),
  creado_por uuid,
  cambiado_at timestamptz not null default now(),
  cambiado_por uuid
);
create unique index if not exists conta_crm_departamento_nombre_key on public.conta_crm_departamento
  (account_id, coalesce(padre_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(btrim(nombre))) where borrado_at is null;
create index if not exists conta_crm_departamento_cuenta_idx on public.conta_crm_departamento (account_id) where borrado_at is null;
comment on table public.conta_crm_departamento is
  'CRM16 · Los departamentos propios del despacho, en árbol. Borrar nunca borra (borrado_at). Solo se escribe con conta_crm_departamento_guardar / _borrar / _deshacer_borrar / conta_crm_departamentos_empezar.';
comment on column public.conta_crm_departamento.borrado_traspaso is
  'CRM16 · Lo que movió el borrado: {pasar_a, personas:[persona], bitrix:[bitrix_id], hijos:[departamento]}. Para deshacerlo.';
alter table public.conta_crm_departamento enable row level security;
drop policy if exists conta_crm_departamento_ver on public.conta_crm_departamento;
create policy conta_crm_departamento_ver on public.conta_crm_departamento for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));
revoke all on public.conta_crm_departamento from anon;
revoke insert, update, delete on public.conta_crm_departamento from authenticated;
grant select on public.conta_crm_departamento to authenticated;
grant all on public.conta_crm_departamento to service_role;

-- ── 2 · A qué departamento propio corresponde cada uno de Bitrix24 ──────────────────────────────────────────────
create table if not exists public.conta_crm_departamento_bitrix (
  account_id uuid not null references public.accounts(id) on delete cascade,
  bitrix_id text not null,
  departamento_id uuid not null references public.conta_crm_departamento(id) on delete cascade,
  cambiado_at timestamptz not null default now(),
  cambiado_por uuid,
  primary key (account_id, bitrix_id)
);
comment on table public.conta_crm_departamento_bitrix is
  'CRM16 · Departamento de Bitrix24 (conta_crm_bitrix_departamento.bitrix_id) → departamento propio. No toca la copia de Bitrix24.';
alter table public.conta_crm_departamento_bitrix enable row level security;
drop policy if exists conta_crm_departamento_bitrix_ver on public.conta_crm_departamento_bitrix;
create policy conta_crm_departamento_bitrix_ver on public.conta_crm_departamento_bitrix for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));
revoke all on public.conta_crm_departamento_bitrix from anon;
revoke insert, update, delete on public.conta_crm_departamento_bitrix from authenticated;
grant select on public.conta_crm_departamento_bitrix to authenticated;
grant all on public.conta_crm_departamento_bitrix to service_role;

-- ── 3 · El departamento propio de una persona ────────────────────────────────────────────────────────────────────
alter table public.conta_crm_persona
  add column if not exists departamento_id uuid references public.conta_crm_departamento(id) on delete set null;
comment on column public.conta_crm_persona.departamento_id is
  'CRM16 · Su departamento propio. Manda sobre el que le toca por Bitrix24 (conta_crm_departamento_bitrix).';

-- ── 4 · La persona de una clave del equipo ──────────────────────────────────────────────────────────────────────
-- 'u:<usuario>', 'p:<persona>' o 'b:<id de Bitrix24>' (las claves de conta_crm_personas). Crea la persona si hace
-- falta (como conta_crm_persona_guardar). Quien solo está en Bitrix24, solo si está activo y es del equipo (un bot o
-- alguien desactivado no se convierte en persona del equipo por ponerle un departamento).
create or replace function public._conta_crm_persona_de_clave(p_cuenta uuid, p_clave text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_ref text := substr(p_clave, 3); v_user uuid;
begin
  if p_clave like 'p:%' then
    select id into v_id from public.conta_crm_persona where account_id = p_cuenta and id = v_ref::uuid;
  elsif p_clave like 'u:%' then
    v_user := v_ref::uuid;
    if not exists (select 1 from public.user_profiles p where p.account_id = p_cuenta and p.user_id = v_user) then
      raise exception 'Ese usuario no es de este despacho.' using errcode = '22023';
    end if;
    select id into v_id from public.conta_crm_persona where account_id = p_cuenta and user_id = v_user;
    if v_id is null then
      insert into public.conta_crm_persona (account_id, user_id, creado_por, cambiado_por)
      values (p_cuenta, v_user, auth.uid(), auth.uid()) returning id into v_id;
    end if;
  elsif p_clave like 'b:%' then
    select id into v_id from public.conta_crm_persona where account_id = p_cuenta and bitrix_id = v_ref;
    if v_id is null then
      if not exists (select 1 from public.conta_crm_bitrix_usuario b where b.account_id = p_cuenta and b.bitrix_id = v_ref
                        and b.activo is not false and coalesce(b.tipo, 'employee') in ('employee', 'extranet')) then
        raise exception 'Esa persona no está activa en el equipo.' using errcode = '22023';
      end if;
      insert into public.conta_crm_persona (account_id, bitrix_id, creado_por, cambiado_por)
      values (p_cuenta, v_ref, auth.uid(), auth.uid()) returning id into v_id;
    end if;
  end if;
  if v_id is null then raise exception 'Esa persona no es de este despacho.' using errcode = 'P0002'; end if;
  return v_id;
exception when invalid_text_representation then
  raise exception 'Esa persona no es de este despacho.' using errcode = 'P0002';
end $$;
revoke all on function public._conta_crm_persona_de_clave(uuid, text) from public, anon, authenticated;
grant execute on function public._conta_crm_persona_de_clave(uuid, text) to service_role;

-- ── 5 · Leer (quien es de la cuenta) ─────────────────────────────────────────────────────────────────────────────
-- El árbol vivo. responsable_clave: la clave con la que sale en conta_crm_personas.
create or replace function public.conta_crm_departamentos(p_cuenta uuid)
returns table (id uuid, nombre text, padre_id uuid, orden int, responsable_clave text, bitrix_ids text[])
language sql stable security definer set search_path = public as $$
  select d.id, d.nombre, d.padre_id, d.orden,
         case when r.user_id is not null then 'u:' || r.user_id::text when r.id is not null then 'p:' || r.id::text end,
         coalesce((select array_agg(m.bitrix_id order by m.bitrix_id) from public.conta_crm_departamento_bitrix m
                    where m.account_id = p_cuenta and m.departamento_id = d.id), '{}')
    from public.conta_crm_departamento d
    left join public.conta_crm_persona r on r.id = d.responsable_id
   where d.account_id = p_cuenta and d.borrado_at is null
     and (auth.uid() is null or p_cuenta = any (public.current_user_account_ids()::uuid[]))
   order by d.orden, lower(d.nombre)
$$;
revoke all on function public.conta_crm_departamentos(uuid) from public, anon;
grant execute on function public.conta_crm_departamentos(uuid) to authenticated, service_role;

-- El departamento que le toca a cada persona: el propio, y si no tiene, el que corresponde a su departamento de
-- Bitrix24. por_bitrix: true cuando sale de la correspondencia.
create or replace function public.conta_crm_persona_departamentos(p_cuenta uuid)
returns table (clave text, departamento_id uuid, por_bitrix boolean)
language sql stable security definer set search_path = public as $$
  select r.clave, coalesce(pd.id, m.departamento_id), pd.id is null
    from public.conta_crm_personas(p_cuenta) r
    left join public.conta_crm_persona pe on pe.id = r.persona_id
    left join public.conta_crm_departamento pd on pd.id = pe.departamento_id and pd.borrado_at is null
    left join public.conta_crm_departamento_bitrix m on m.account_id = p_cuenta and m.bitrix_id = r.departamento_id
   where coalesce(pd.id, m.departamento_id) is not null
$$;
revoke all on function public.conta_crm_persona_departamentos(uuid) from public, anon;
grant execute on function public.conta_crm_persona_departamentos(uuid) to authenticated, service_role;

-- ── 6 · Crear y cambiar (el administrador del CRM) ──────────────────────────────────────────────────────────────
-- p_id null = nuevo. p_datos: solo las claves que vienen se cambian: nombre, padre_id ('' = arriba del todo),
-- responsable (una clave del equipo; '' = sin responsable) y orden.
create or replace function public.conta_crm_departamento_guardar(p_cuenta uuid, p_id uuid, p_datos jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v public.conta_crm_departamento;
  v_nuevo boolean := false;
  v_txt text;
  v_padre uuid;
  v_paso uuid;
  v_vueltas int := 0;
begin
  if not public._conta_crm_admin_de(p_cuenta) then
    raise exception 'Los departamentos los monta el administrador del CRM.' using errcode = '42501';
  end if;
  if p_datos is null or jsonb_typeof(p_datos) <> 'object' then raise exception 'Faltan los datos.' using errcode = '22023'; end if;

  if p_id is not null then
    select * into v from public.conta_crm_departamento where id = p_id and account_id = p_cuenta and borrado_at is null for update;
    if v.id is null then raise exception 'Ese departamento no es de este despacho.' using errcode = 'P0002'; end if;
  else
    v_nuevo := true;
    v.account_id := p_cuenta;
  end if;

  if p_datos ? 'nombre' or v_nuevo then
    v_txt := regexp_replace(btrim(coalesce(p_datos ->> 'nombre', '')), '\s+', ' ', 'g');
    if v_txt = '' then raise exception 'Escribe el nombre del departamento.' using errcode = '22023'; end if;
    if length(v_txt) > 60 then raise exception 'El nombre, hasta 60 letras.' using errcode = '22023'; end if;
    v.nombre := v_txt;
  end if;

  if p_datos ? 'padre_id' then
    v_padre := nullif(p_datos ->> 'padre_id', '')::uuid;
    if v_padre is not null then
      if not exists (select 1 from public.conta_crm_departamento d where d.id = v_padre and d.account_id = p_cuenta and d.borrado_at is null) then
        raise exception 'Ese departamento no es de este despacho.' using errcode = 'P0002';
      end if;
      -- Que no cuelgue de sí mismo ni de uno de los suyos.
      v_paso := v_padre;
      while v_paso is not null loop
        if v_paso = v.id then raise exception 'Un departamento no puede ir dentro de sí mismo ni de uno de los suyos.' using errcode = '22023'; end if;
        v_vueltas := v_vueltas + 1;
        if v_vueltas > 50 then exit; end if;
        select d.padre_id into v_paso from public.conta_crm_departamento d where d.id = v_paso;
      end loop;
    end if;
    v.padre_id := v_padre;
  end if;

  if p_datos ? 'responsable' then
    v_txt := nullif(btrim(p_datos ->> 'responsable'), '');
    v.responsable_id := case when v_txt is null then null else public._conta_crm_persona_de_clave(p_cuenta, v_txt) end;
  end if;

  if p_datos ? 'orden' then
    v.orden := coalesce(nullif(p_datos ->> 'orden', '')::int, 0);
  elsif v_nuevo then
    select coalesce(max(d.orden), 0) + 10 into v.orden from public.conta_crm_departamento d
     where d.account_id = p_cuenta and d.borrado_at is null and d.padre_id is not distinct from v.padre_id;
  end if;

  if exists (select 1 from public.conta_crm_departamento d where d.account_id = p_cuenta and d.borrado_at is null
                and d.id is distinct from v.id and d.padre_id is not distinct from v.padre_id
                and lower(btrim(d.nombre)) = lower(v.nombre)) then
    raise exception 'Ya hay un departamento «%» en ese mismo sitio.', v.nombre using errcode = '23505';
  end if;

  if v_nuevo then
    insert into public.conta_crm_departamento (account_id, nombre, padre_id, responsable_id, orden, creado_por, cambiado_por)
    values (p_cuenta, v.nombre, v.padre_id, v.responsable_id, v.orden, auth.uid(), auth.uid()) returning id into v.id;
  else
    update public.conta_crm_departamento
       set nombre = v.nombre, padre_id = v.padre_id, responsable_id = v.responsable_id, orden = v.orden,
           cambiado_at = now(), cambiado_por = auth.uid()
     where id = v.id;
  end if;

  return jsonb_build_object('id', v.id, 'nuevo', v_nuevo,
    'texto', case when v_nuevo then 'Departamento «' || v.nombre || '» creado.' else 'Guardado.' end);
exception when invalid_text_representation then
  raise exception 'Ese departamento no es de este despacho.' using errcode = 'P0002';
end $$;
revoke all on function public.conta_crm_departamento_guardar(uuid, uuid, jsonb) from public, anon;
grant execute on function public.conta_crm_departamento_guardar(uuid, uuid, jsonb) to authenticated;

-- ── 7 · Borrar y deshacerlo ──────────────────────────────────────────────────────────────────────────────────────
-- Vacío se borra sin más. Con gente (la suya o la que le corresponde por Bitrix24) hay que decir a qué departamento
-- pasa (p_pasar_a). Los departamentos que cuelgan de él suben a su sitio. Nunca borra: se puede deshacer.
create or replace function public.conta_crm_departamento_borrar(p_cuenta uuid, p_id uuid, p_pasar_a uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v public.conta_crm_departamento;
  v_personas uuid[];
  v_bitrix text[];
  v_hijos uuid[];
  v_gente int;
  v_destino text;
  v_destino_hijo text;
begin
  if not public._conta_crm_admin_de(p_cuenta) then
    raise exception 'Los departamentos los monta el administrador del CRM.' using errcode = '42501';
  end if;
  select * into v from public.conta_crm_departamento where id = p_id and account_id = p_cuenta and borrado_at is null for update;
  if v.id is null then raise exception 'Ese departamento no es de este despacho.' using errcode = 'P0002'; end if;
  if p_pasar_a is not null then
    if p_pasar_a = p_id then raise exception 'Elige otro departamento.' using errcode = '22023'; end if;
    select nombre into v_destino from public.conta_crm_departamento where id = p_pasar_a and account_id = p_cuenta and borrado_at is null;
    if v_destino is null then raise exception 'Ese departamento no es de este despacho.' using errcode = 'P0002'; end if;
  end if;

  select coalesce(array_agg(pe.id), '{}') into v_personas from public.conta_crm_persona pe
   where pe.account_id = p_cuenta and pe.departamento_id = p_id;
  select coalesce(array_agg(m.bitrix_id), '{}') into v_bitrix from public.conta_crm_departamento_bitrix m
   where m.account_id = p_cuenta and m.departamento_id = p_id;
  select coalesce(array_agg(d.id), '{}') into v_hijos from public.conta_crm_departamento d
   where d.account_id = p_cuenta and d.padre_id = p_id and d.borrado_at is null;
  select count(*) into v_gente from public.conta_crm_persona_departamentos(p_cuenta) x where x.departamento_id = p_id;

  if v_gente > 0 and p_pasar_a is null then
    raise exception 'En «%» hay % persona(s): di a qué departamento pasan.', v.nombre, v_gente using errcode = '22023';
  end if;
  -- Lo que cuelga de él sube a su sitio: si allí ya hay uno con el mismo nombre, se dice antes de tocar nada.
  select h.nombre into v_destino_hijo from public.conta_crm_departamento h
   where h.id = any (v_hijos)
     and exists (select 1 from public.conta_crm_departamento o where o.account_id = p_cuenta and o.borrado_at is null
                    and o.id <> h.id and o.id <> p_id and o.padre_id is not distinct from v.padre_id
                    and lower(btrim(o.nombre)) = lower(btrim(h.nombre)))
   limit 1;
  if v_destino_hijo is not null then
    raise exception 'Dentro de «%» está «%», y al subir chocaría con otro del mismo nombre: cámbiale el nombre antes.', v.nombre, v_destino_hijo using errcode = '23505';
  end if;
  update public.conta_crm_persona set departamento_id = p_pasar_a, cambiado_at = now(), cambiado_por = auth.uid()
   where id = any (v_personas);
  if p_pasar_a is null then
    delete from public.conta_crm_departamento_bitrix where account_id = p_cuenta and departamento_id = p_id;
  else
    update public.conta_crm_departamento_bitrix set departamento_id = p_pasar_a, cambiado_at = now(), cambiado_por = auth.uid()
     where account_id = p_cuenta and departamento_id = p_id;
  end if;
  update public.conta_crm_departamento set padre_id = v.padre_id, cambiado_at = now(), cambiado_por = auth.uid()
   where id = any (v_hijos);
  update public.conta_crm_departamento
     set borrado_at = now(), borrado_por = auth.uid(),
         borrado_traspaso = jsonb_build_object('pasar_a', p_pasar_a, 'personas', to_jsonb(v_personas),
                                               'bitrix', to_jsonb(v_bitrix), 'hijos', to_jsonb(v_hijos))
   where id = p_id;

  return jsonb_build_object('id', p_id, 'personas', v_gente, 'hijos', cardinality(v_hijos),
    'texto', 'Departamento «' || v.nombre || '» quitado.'
             || case when v_gente > 0 then ' ' || v_gente || case when v_gente = 1 then ' persona pasa' else ' personas pasan' end
                                           || ' a «' || v_destino || '».' else '' end
             || case when cardinality(v_hijos) > 0 then ' Lo que colgaba de él sube un nivel.' else '' end);
end $$;
revoke all on function public.conta_crm_departamento_borrar(uuid, uuid, uuid) from public, anon;
grant execute on function public.conta_crm_departamento_borrar(uuid, uuid, uuid) to authenticated;

-- Vuelve el departamento, y vuelve a él lo que sigue donde lo dejó el borrado (lo que alguien ya movió, se queda).
create or replace function public.conta_crm_departamento_deshacer_borrar(p_cuenta uuid, p_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v public.conta_crm_departamento;
  t jsonb;
  v_pasar uuid;
  v_vuelven int := 0;
  n int;
begin
  if not public._conta_crm_admin_de(p_cuenta) then
    raise exception 'Los departamentos los monta el administrador del CRM.' using errcode = '42501';
  end if;
  select * into v from public.conta_crm_departamento where id = p_id and account_id = p_cuenta and borrado_at is not null for update;
  if v.id is null then raise exception 'Ese departamento no está quitado.' using errcode = 'P0002'; end if;
  if v.padre_id is not null and exists (select 1 from public.conta_crm_departamento d where d.id = v.padre_id and d.borrado_at is not null) then
    v.padre_id := null;
  end if;
  if exists (select 1 from public.conta_crm_departamento d where d.account_id = p_cuenta and d.borrado_at is null
                and d.padre_id is not distinct from v.padre_id and lower(btrim(d.nombre)) = lower(btrim(v.nombre))) then
    raise exception 'Ya hay otro departamento «%» en ese sitio.', v.nombre using errcode = '23505';
  end if;
  t := coalesce(v.borrado_traspaso, '{}');
  v_pasar := nullif(t ->> 'pasar_a', '')::uuid;

  update public.conta_crm_departamento set borrado_at = null, borrado_por = null, borrado_traspaso = null, padre_id = v.padre_id,
         cambiado_at = now(), cambiado_por = auth.uid()
   where id = p_id;
  update public.conta_crm_persona set departamento_id = p_id, cambiado_at = now(), cambiado_por = auth.uid()
   where account_id = p_cuenta and departamento_id is not distinct from v_pasar
     and id in (select (x)::uuid from jsonb_array_elements_text(coalesce(t -> 'personas', '[]')) x);
  get diagnostics n = row_count; v_vuelven := v_vuelven + n;
  if v_pasar is null then
    insert into public.conta_crm_departamento_bitrix (account_id, bitrix_id, departamento_id, cambiado_por)
    select p_cuenta, x, p_id, auth.uid() from jsonb_array_elements_text(coalesce(t -> 'bitrix', '[]')) x
    on conflict (account_id, bitrix_id) do nothing;
  else
    update public.conta_crm_departamento_bitrix set departamento_id = p_id, cambiado_at = now(), cambiado_por = auth.uid()
     where account_id = p_cuenta and departamento_id = v_pasar
       and bitrix_id in (select x from jsonb_array_elements_text(coalesce(t -> 'bitrix', '[]')) x);
  end if;
  update public.conta_crm_departamento set padre_id = p_id, cambiado_at = now(), cambiado_por = auth.uid()
   where account_id = p_cuenta and borrado_at is null and padre_id is not distinct from v.padre_id and id <> p_id
     and id in (select (x)::uuid from jsonb_array_elements_text(coalesce(t -> 'hijos', '[]')) x);

  return jsonb_build_object('id', p_id, 'vuelven', v_vuelven, 'texto', 'Departamento «' || v.nombre || '» de vuelta.');
end $$;
revoke all on function public.conta_crm_departamento_deshacer_borrar(uuid, uuid) from public, anon;
grant execute on function public.conta_crm_departamento_deshacer_borrar(uuid, uuid) to authenticated;

-- ── 8 · Departamento de una persona y correspondencia con Bitrix24 ──────────────────────────────────────────────
-- p_departamento null = sin departamento propio (le vuelve a tocar el de Bitrix24, si lo tiene).
create or replace function public.conta_crm_persona_departamento(p_cuenta uuid, p_clave text, p_departamento uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_persona uuid; v_nombre text;
begin
  if not public._conta_crm_admin_de(p_cuenta) then
    raise exception 'Los departamentos los monta el administrador del CRM.' using errcode = '42501';
  end if;
  if p_departamento is not null then
    select nombre into v_nombre from public.conta_crm_departamento where id = p_departamento and account_id = p_cuenta and borrado_at is null;
    if v_nombre is null then raise exception 'Ese departamento no es de este despacho.' using errcode = 'P0002'; end if;
  end if;
  v_persona := public._conta_crm_persona_de_clave(p_cuenta, p_clave);
  update public.conta_crm_persona set departamento_id = p_departamento, cambiado_at = now(), cambiado_por = auth.uid()
   where id = v_persona;
  return jsonb_build_object('persona', v_persona,
    'texto', case when v_nombre is null then 'Sin departamento propio.' else 'Ahora está en «' || v_nombre || '».' end);
end $$;
revoke all on function public.conta_crm_persona_departamento(uuid, text, uuid) from public, anon;
grant execute on function public.conta_crm_persona_departamento(uuid, text, uuid) to authenticated;

-- p_departamento null = ese departamento de Bitrix24 no corresponde a ninguno propio.
create or replace function public.conta_crm_departamento_bitrix(p_cuenta uuid, p_bitrix text, p_departamento uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_nombre text;
begin
  if not public._conta_crm_admin_de(p_cuenta) then
    raise exception 'Los departamentos los monta el administrador del CRM.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.conta_crm_bitrix_departamento b where b.account_id = p_cuenta and b.bitrix_id = p_bitrix) then
    raise exception 'Ese departamento de Bitrix24 no está en la copia de este despacho.' using errcode = 'P0002';
  end if;
  if p_departamento is null then
    delete from public.conta_crm_departamento_bitrix where account_id = p_cuenta and bitrix_id = p_bitrix;
    return jsonb_build_object('texto', 'Ya no corresponde a ninguno.');
  end if;
  select nombre into v_nombre from public.conta_crm_departamento where id = p_departamento and account_id = p_cuenta and borrado_at is null;
  if v_nombre is null then raise exception 'Ese departamento no es de este despacho.' using errcode = 'P0002'; end if;
  insert into public.conta_crm_departamento_bitrix (account_id, bitrix_id, departamento_id, cambiado_por)
  values (p_cuenta, p_bitrix, p_departamento, auth.uid())
  on conflict (account_id, bitrix_id) do update set departamento_id = excluded.departamento_id, cambiado_at = now(), cambiado_por = excluded.cambiado_por;
  return jsonb_build_object('texto', 'Corresponde a «' || v_nombre || '».');
end $$;
revoke all on function public.conta_crm_departamento_bitrix(uuid, text, uuid) from public, anon;
grant execute on function public.conta_crm_departamento_bitrix(uuid, text, uuid) to authenticated;

-- ── 9 · Empezar: plantilla de asesoría o el árbol de Bitrix24 ───────────────────────────────────────────────────
-- Solo si el despacho aún no tiene ninguno. 'sector': los departamentos habituales de una asesoría. 'bitrix': copia el
-- árbol de Bitrix24 (sin la raíz si es una sola, que es la empresa), deja cada uno correspondiendo a su copia y pone
-- de responsable al jefe que trae Bitrix24. En Bitrix24 no se toca nada.
create or replace function public.conta_crm_departamentos_empezar(p_cuenta uuid, p_desde text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_n int := 0;
  v_raiz text;
  r record;
  v_id uuid;
  v_padre uuid;
  v_clave text;
  v_resp uuid;
  v_nombre text;
  v_quedan int;
  v_vueltas int := 0;
begin
  if not public._conta_crm_admin_de(p_cuenta) then
    raise exception 'Los departamentos los monta el administrador del CRM.' using errcode = '42501';
  end if;
  if exists (select 1 from public.conta_crm_departamento d where d.account_id = p_cuenta and d.borrado_at is null) then
    raise exception 'Este despacho ya tiene departamentos.' using errcode = '22023';
  end if;

  if p_desde = 'sector' then
    insert into public.conta_crm_departamento (account_id, nombre, orden, creado_por, cambiado_por)
    select p_cuenta, x.nombre, x.orden * 10, auth.uid(), auth.uid()
      from (values ('Dirección', 1), ('Comercial', 2), ('Altas y trámites', 3), ('Fiscal', 4), ('Contabilidad', 5),
                   ('Laboral', 6), ('Facturación y cobros', 7), ('Renta', 8)) as x(nombre, orden);
    get diagnostics v_n = row_count;
    return jsonb_build_object('creados', v_n, 'texto', v_n || ' departamentos creados. Cámbialos a tu gusto.');
  elsif p_desde <> 'bitrix' then
    raise exception 'Desde la plantilla o desde Bitrix24.' using errcode = '22023';
  end if;

  if not exists (select 1 from public.conta_crm_bitrix_departamento b where b.account_id = p_cuenta) then
    raise exception 'Este despacho no tiene departamentos en Bitrix24.' using errcode = 'P0002';
  end if;
  if (select count(*) from public.conta_crm_bitrix_departamento b where b.account_id = p_cuenta and b.padre is null) = 1 then
    select b.bitrix_id into v_raiz from public.conta_crm_bitrix_departamento b where b.account_id = p_cuenta and b.padre is null;
  end if;

  create temp table if not exists _crm16_copia (bitrix_id text primary key, id uuid) on commit drop;
  truncate _crm16_copia;
  -- Por niveles: cada vuelta copia los que ya tienen copiado su padre (o cuelgan de la raíz o de nada).
  loop
    v_vueltas := v_vueltas + 1;
    v_quedan := 0;
    for r in
      select b.* from public.conta_crm_bitrix_departamento b
       where b.account_id = p_cuenta and b.bitrix_id is distinct from v_raiz
         and not exists (select 1 from _crm16_copia c where c.bitrix_id = b.bitrix_id)
         and (b.padre is null or b.padre = v_raiz
              or exists (select 1 from _crm16_copia c where c.bitrix_id = b.padre)
              or not exists (select 1 from public.conta_crm_bitrix_departamento p where p.account_id = p_cuenta and p.bitrix_id = b.padre))
       order by b.orden, b.nombre
    loop
      select c.id into v_padre from _crm16_copia c where c.bitrix_id = r.padre;
      v_nombre := left(regexp_replace(btrim(r.nombre), '\s+', ' ', 'g'), 60);
      -- Dos con el mismo nombre en el mismo sitio: el segundo lleva su número de Bitrix24.
      if exists (select 1 from public.conta_crm_departamento d where d.account_id = p_cuenta and d.borrado_at is null
                    and d.padre_id is not distinct from v_padre and lower(btrim(d.nombre)) = lower(v_nombre)) then
        v_nombre := left(v_nombre, 50) || ' (' || r.bitrix_id || ')';
      end if;
      v_resp := null;
      if r.jefe is not null then
        select x.clave into v_clave from public.conta_crm_personas(p_cuenta) x where x.bitrix_id = r.jefe and x.grupo = 'equipo' limit 1;
        if v_clave is not null then v_resp := public._conta_crm_persona_de_clave(p_cuenta, v_clave); end if;
      end if;
      insert into public.conta_crm_departamento (account_id, nombre, padre_id, responsable_id, orden, creado_por, cambiado_por)
      values (p_cuenta, v_nombre, v_padre, v_resp, r.orden, auth.uid(), auth.uid()) returning id into v_id;
      insert into _crm16_copia values (r.bitrix_id, v_id);
      insert into public.conta_crm_departamento_bitrix (account_id, bitrix_id, departamento_id, cambiado_por)
      values (p_cuenta, r.bitrix_id, v_id, auth.uid())
      on conflict (account_id, bitrix_id) do update set departamento_id = excluded.departamento_id, cambiado_at = now();
      v_n := v_n + 1;
      v_quedan := v_quedan + 1;
    end loop;
    exit when v_quedan = 0 or v_vueltas > 20;
  end loop;

  return jsonb_build_object('creados', v_n,
    'texto', v_n || ' departamentos copiados de Bitrix24, cada uno con su gente. En Bitrix24 no ha cambiado nada.');
end $$;
revoke all on function public.conta_crm_departamentos_empezar(uuid, text) from public, anon;
grant execute on function public.conta_crm_departamentos_empezar(uuid, text) to authenticated;
