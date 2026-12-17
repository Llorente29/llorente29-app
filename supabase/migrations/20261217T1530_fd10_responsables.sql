-- cambia: public.conta_crm_cartera_de · prueba: supabase/staging/sql/20261217_fd10_responsables_prueba.sql
--
-- supabase/migrations/20261217T1530_fd10_responsables.sql
--
-- FD10 · Ficha de gestoría: «Quién lo lleva», un responsable por área (F3 del plan «Ficha de cliente de gestoría»).
-- Para qué (Julio, 17/12): cada correo, WhatsApp y llamada se asocia al cliente y al responsable de su cartera, y del
-- análisis de cada uno se crean tareas solas para ese responsable. La base tiene que contestar sin ambigüedad «¿quién
-- lleva a este cliente en esta área?», nunca «el primero que salga».
--
--   · conta_crm_cliente_responsable: una fila por (cliente, área) y estado. Áreas: general (el responsable por defecto
--     del cliente), fiscal, contable, laboral y renta. Estados: vigente (una como mucho por cliente y área, índice
--     único), propuesta (de Bitrix24, para revisar), anterior (el historial de cada cambio) y descartada.
--     Lo cambiado en Sumied manda: una propuesta de Bitrix24 nunca pisa una vigente.
--   · conta_crm_bitrix_campo_area: el mapa de campos de Bitrix24 → áreas (ASSIGNED_BY_ID → general y los campos
--     propios de tipo usuario cuya etiqueta nombra un área). Propuesto, revisable por el administrador.
--   · conta_crm_responsable_de(cuenta, cliente, área) → LA consulta: el responsable del área; si no tiene, el general;
--     si tampoco, el de las fichas del CRM del cliente solo si todas dicen el mismo. Salta a quien está de baja y lo
--     dice en «aviso». Devuelve siempre una fila (user_id nulo = nadie) con su «fuente».
--   · conta_crm_cliente_responsables(cuenta, cliente) → lo que pinta la ficha: cada área con su vigente, su propuesta
--     y quién lo lleva de verdad (por la misma regla).
--   · conta_crm_cliente_responsable_poner / _aceptar / _descartar → cambiar (o quitar), aceptar o descartar la
--     propuesta. Quien cambia: quien puede cambiar la ficha (la regla de _conta_crm_puede con el general de hoy).
--   · conta_crm_bitrix_campo_area_proponer / _guardar y conta_crm_cliente_responsable_proponer → el mapa y las
--     propuestas (solo el administrador). Al final de este fichero se proponen una vez para cada cuenta con Bitrix24.
--     Bitrix24 es SOLO LECTURA: se lee la copia (conta_crm_bitrix_crudo), nunca se escribe allí.
-- Sin clave ajena a party (como conta_crm_registro.party_id: no se toma ningún cierre sobre party).
-- AÑADE (dos tablas nuevas con sus filas, funciones nuevas) y CAMBIA EN CALIENTE una (declarada arriba, con su prueba):
-- conta_crm_cartera_de(cuenta, responsable), el enganche que dejó FD12a (20261217T1340), con la MISMA firma: la cartera
-- pasa a salir de los responsables por área. Va DESPUÉS de la tanda de FD12a. Nada en el camino del pedido. El real lo lanza Julio.
-- Vuelta atrás: supabase/vuelta-atras/20261217T1530_fd10_responsables.down.sql


-- ── 1 · Las tablas ───────────────────────────────────────────────────────────────────────────────────────────────

create table if not exists public.conta_crm_cliente_responsable (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  party_id uuid not null,
  area text not null check (area in ('general', 'fiscal', 'contable', 'laboral', 'renta')),
  user_id uuid,
  estado text not null check (estado in ('vigente', 'propuesta', 'anterior', 'descartada')),
  origen text not null check (origen in ('sumied', 'bitrix')),
  bitrix_usuario text,
  bitrix_campo text,
  desde_at timestamptz not null default now(),
  hasta_at timestamptz,
  cambiado_por uuid,
  creado_at timestamptz not null default now(),
  constraint conta_crm_cliente_responsable_vigente_con_usuario check (estado not in ('vigente', 'anterior') or user_id is not null),
  constraint conta_crm_cliente_responsable_bitrix_con_campo check (origen <> 'bitrix' or bitrix_campo is not null)
);
comment on table public.conta_crm_cliente_responsable is
  'FD10 · Quién lleva a cada cliente en cada área (general = el responsable por defecto). vigente: una como mucho por cliente y área; propuesta: de Bitrix24, para revisar; anterior: historial; descartada. Se lee con conta_crm_responsable_de; se escribe solo con las funciones conta_crm_cliente_responsable_*.';
create unique index if not exists conta_crm_cliente_responsable_vigente_key
  on public.conta_crm_cliente_responsable (account_id, party_id, area) where estado = 'vigente';
create unique index if not exists conta_crm_cliente_responsable_propuesta_key
  on public.conta_crm_cliente_responsable (account_id, party_id, area) where estado = 'propuesta';
create index if not exists conta_crm_cliente_responsable_cartera_idx
  on public.conta_crm_cliente_responsable (account_id, user_id) where estado = 'vigente';
create index if not exists conta_crm_cliente_responsable_cliente_idx
  on public.conta_crm_cliente_responsable (account_id, party_id, creado_at desc);

create table if not exists public.conta_crm_bitrix_campo_area (
  account_id uuid not null references public.accounts(id) on delete cascade,
  campo text not null check (campo ~ '^[A-Z][A-Z0-9_]{1,79}$'),
  area text check (area is null or area in ('general', 'fiscal', 'contable', 'laboral', 'renta')),
  etiqueta text,
  estado text not null default 'propuesto' check (estado in ('propuesto', 'confirmado', 'descartado')),
  cambiado_por uuid,
  cambiado_at timestamptz not null default now(),
  primary key (account_id, campo),
  constraint conta_crm_bitrix_campo_area_con_area check (estado = 'descartado' or area is not null)
);
comment on table public.conta_crm_bitrix_campo_area is
  'FD10 · El mapa de campos de usuario de Bitrix24 (empresa) → área del responsable. propuesto: por la etiqueta (o ASSIGNED_BY_ID → general); confirmado o descartado: lo decidió el administrador. Bitrix24 solo se lee.';

alter table public.conta_crm_cliente_responsable enable row level security;
alter table public.conta_crm_bitrix_campo_area enable row level security;
drop policy if exists conta_crm_cliente_responsable_ver on public.conta_crm_cliente_responsable;
create policy conta_crm_cliente_responsable_ver on public.conta_crm_cliente_responsable for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));
drop policy if exists conta_crm_bitrix_campo_area_ver on public.conta_crm_bitrix_campo_area;
create policy conta_crm_bitrix_campo_area_ver on public.conta_crm_bitrix_campo_area for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));
revoke insert, update, delete on public.conta_crm_cliente_responsable from anon, authenticated;
revoke insert, update, delete on public.conta_crm_bitrix_campo_area from anon, authenticated;
grant select on public.conta_crm_cliente_responsable to authenticated;
grant select on public.conta_crm_bitrix_campo_area to authenticated;


-- ── 2 · Piezas ───────────────────────────────────────────────────────────────────────────────────────────────────

-- Un usuario de Sumied que sigue en la cuenta (activo y sin suspender).
create or replace function public._conta_crm_usuario_activo(p_cuenta uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_user is not null and exists (select 1 from public.user_profiles p
    where p.account_id = p_cuenta and p.user_id = p_user and p.active is true and p.suspended_at is null)
$$;

-- El usuario de Sumied de un usuario de Bitrix24: la unión a mano (conta_crm_persona) y, si no, la de la copia (correo).
create or replace function public._conta_crm_usuario_de_bitrix(p_cuenta uuid, p_bitrix text) returns uuid
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select p.user_id from public.conta_crm_persona p where p.account_id = p_cuenta and p.bitrix_id = p_bitrix and p.user_id is not null
      order by p.creado_at limit 1),
    (select u.user_id from public.conta_crm_bitrix_usuario u where u.account_id = p_cuenta and u.bitrix_id = p_bitrix))
$$;

-- El valor de un campo de usuario de Bitrix24: un id, o nulo si está vacío. Una lista de varios cuenta como «varios».
create or replace function public._conta_crm_bitrix_un_usuario(p_valor jsonb) returns text
language sql immutable set search_path = public as $$
  select case
    when p_valor is null or jsonb_typeof(p_valor) = 'null' then null
    when jsonb_typeof(p_valor) = 'array' then case jsonb_array_length(p_valor)
      when 0 then null when 1 then nullif(btrim(p_valor ->> 0), '') else '*varios*' end
    else nullif(nullif(btrim(p_valor #>> '{}'), ''), '0') end
$$;

-- El responsable de las fichas del CRM del cliente, solo si todas las vivas que lo tienen dicen el mismo.
-- Devuelve (user_id, cuantos distintos).
create or replace function public._conta_crm_responsable_fichas(p_cuenta uuid, p_party uuid)
returns table (user_id uuid, distintos integer)
language sql stable security definer set search_path = public as $$
  select case when count(distinct r.responsable_id) = 1 then min(r.responsable_id::text)::uuid end,
         count(distinct r.responsable_id)::integer
    from public.conta_crm_registro r
   where r.account_id = p_cuenta and r.party_id = p_party and r.archivado_at is null and r.responsable_id is not null
$$;


-- ── 3 · LA consulta: ¿quién lleva a este cliente en esta área? ────────────────────────────────────────────────────
-- Orden fijo: 1) el vigente del área; 2) el vigente general; 3) el de las fichas del CRM si todas dicen el mismo.
-- Quien está de baja o suspendido se salta y se dice en «aviso». fuente: 'area', 'general', 'fichas' o 'nadie'.
create or replace function public.conta_crm_responsable_de(p_cuenta uuid, p_party uuid, p_area text)
returns table (user_id uuid, area text, fuente text, aviso text)
language plpgsql stable security definer set search_path = public as $$
declare
  v_area text := coalesce(nullif(btrim(p_area), ''), 'general');
  v_user uuid; v_avisos text[] := '{}'; f record;
begin
  if auth.uid() is not null and not coalesce(p_cuenta = any (public.current_user_account_ids()::uuid[]), false) then
    raise exception 'Este cliente no es de tu cuenta.' using errcode = '42501';
  end if;
  -- El cliente tiene que ser de esa cuenta (si no, alguien de A podría colgar un responsable de un cliente de B).
  if not exists (select 1 from public.party pa where pa.id = p_party and pa.account_id = p_cuenta) then
    raise exception 'Este cliente no es de tu cuenta.' using errcode = '42501';
  end if;
  if v_area not in ('general', 'fiscal', 'contable', 'laboral', 'renta') then
    raise exception 'Área desconocida: %. Son general, fiscal, contable, laboral y renta.', v_area using errcode = '22023';
  end if;
  if v_area <> 'general' then
    select r.user_id into v_user from public.conta_crm_cliente_responsable r
     where r.account_id = p_cuenta and r.party_id = p_party and r.area = v_area and r.estado = 'vigente';
    if v_user is not null then
      if public._conta_crm_usuario_activo(p_cuenta, v_user) then
        return query select v_user, v_area, 'area'::text, null::text; return;
      end if;
      v_avisos := v_avisos || ('El de ' || v_area || ' ya no está activo en la cuenta.');
    end if;
  end if;
  select r.user_id into v_user from public.conta_crm_cliente_responsable r
   where r.account_id = p_cuenta and r.party_id = p_party and r.area = 'general' and r.estado = 'vigente';
  if v_user is not null then
    if public._conta_crm_usuario_activo(p_cuenta, v_user) then
      return query select v_user, v_area, 'general'::text, nullif(array_to_string(v_avisos, ' '), ''); return;
    end if;
    v_avisos := v_avisos || 'El general ya no está activo en la cuenta.'::text;
  end if;
  select * into f from public._conta_crm_responsable_fichas(p_cuenta, p_party);
  if f.user_id is not null and public._conta_crm_usuario_activo(p_cuenta, f.user_id) then
    return query select f.user_id, v_area, 'fichas'::text, nullif(array_to_string(v_avisos, ' '), ''); return;
  end if;
  if coalesce(f.distintos, 0) > 1 then
    v_avisos := v_avisos || ('Sus fichas del CRM tienen ' || f.distintos || ' responsables distintos: falta el general.');
  elsif f.user_id is not null then
    v_avisos := v_avisos || 'El responsable de sus fichas del CRM ya no está activo.'::text;
  end if;
  return query select null::uuid, v_area, 'nadie'::text, coalesce(nullif(array_to_string(v_avisos, ' '), ''), 'Nadie lo lleva todavía.');
end $$;
comment on function public.conta_crm_responsable_de(uuid, uuid, text) is
  'FD10 · Quién lleva al cliente en un área: el vigente del área, si no el general, si no el de sus fichas del CRM (solo si todas dicen el mismo). Salta a quien no está activo. Siempre una fila; user_id nulo = nadie (fuente «nadie», con el porqué en aviso).';


-- ── 4 · Lo que pinta la ficha ────────────────────────────────────────────────────────────────────────────────────
create or replace function public.conta_crm_cliente_responsables(p_cuenta uuid, p_party uuid)
returns table (area text, user_id uuid, origen text, desde_at timestamptz, cambiado_por uuid,
               propuesta_user_id uuid, propuesta_bitrix text, propuesta_campo text,
               lleva_user_id uuid, lleva_fuente text, aviso text, puede_cambiar boolean, puede_mapa boolean)
language plpgsql stable security definer set search_path = public as $$
declare v_puede boolean; v_general uuid;
begin
  if auth.uid() is not null and not coalesce(p_cuenta = any (public.current_user_account_ids()::uuid[]), false) then
    raise exception 'Este cliente no es de tu cuenta.' using errcode = '42501';
  end if;
  -- El cliente tiene que ser de esa cuenta (si no, alguien de A podría colgar un responsable de un cliente de B).
  if not exists (select 1 from public.party pa where pa.id = p_party and pa.account_id = p_cuenta) then
    raise exception 'Este cliente no es de tu cuenta.' using errcode = '42501';
  end if;
  select d.user_id into v_general from public.conta_crm_responsable_de(p_cuenta, p_party, 'general') d;
  v_puede := public._conta_crm_puede(p_cuenta, v_general, null, true);
  return query
    select a.clave, v.user_id, v.origen, v.desde_at, v.cambiado_por, p.user_id, p.bitrix_usuario, p.bitrix_campo,
           d.user_id, d.fuente, d.aviso, v_puede, coalesce(public._conta_crm_admin_de(p_cuenta), false)
      from unnest(array['general', 'fiscal', 'contable', 'laboral', 'renta']) with ordinality as a(clave, orden)
      left join public.conta_crm_cliente_responsable v on v.account_id = p_cuenta and v.party_id = p_party and v.area = a.clave and v.estado = 'vigente'
      left join public.conta_crm_cliente_responsable p on p.account_id = p_cuenta and p.party_id = p_party and p.area = a.clave and p.estado = 'propuesta'
      cross join lateral public.conta_crm_responsable_de(p_cuenta, p_party, a.clave) d
     order by a.orden;
end $$;


-- ── 5 · Cambiar, aceptar y descartar ─────────────────────────────────────────────────────────────────────────────
-- p_user nulo = quitar el del área (vuelve a mandar el general). Devuelve {area, antes, despues} para la frase.
create or replace function public._conta_crm_responsable_poner(p_cuenta uuid, p_party uuid, p_area text, p_user uuid, p_origen text, p_campo text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_antes uuid; v_general uuid; v_id uuid;
begin
  if auth.uid() is not null and not coalesce(p_cuenta = any (public.current_user_account_ids()::uuid[]), false) then
    raise exception 'Este cliente no es de tu cuenta.' using errcode = '42501';
  end if;
  -- El cliente tiene que ser de esa cuenta (si no, alguien de A podría colgar un responsable de un cliente de B).
  if not exists (select 1 from public.party pa where pa.id = p_party and pa.account_id = p_cuenta) then
    raise exception 'Este cliente no es de tu cuenta.' using errcode = '42501';
  end if;
  if p_area is null or p_area not in ('general', 'fiscal', 'contable', 'laboral', 'renta') then
    raise exception 'Área desconocida: %.', p_area using errcode = '22023';
  end if;
  select d.user_id into v_general from public.conta_crm_responsable_de(p_cuenta, p_party, 'general') d;
  if not public._conta_crm_puede(p_cuenta, v_general, null, true) then
    raise exception 'No puedes cambiar quién lleva a este cliente.' using errcode = '42501';
  end if;
  if p_user is not null and not public._conta_crm_usuario_activo(p_cuenta, p_user) then
    raise exception 'Esa persona no tiene usuario activo en la cuenta: no puede llevar clientes.' using errcode = '22023';
  end if;
  -- Bloquea el par (cliente, área) para que dos cambios a la vez no dejen dos vigentes.
  perform pg_advisory_xact_lock(hashtextextended(p_cuenta::text || p_party::text || p_area, 0));
  select r.id, r.user_id into v_id, v_antes from public.conta_crm_cliente_responsable r
   where r.account_id = p_cuenta and r.party_id = p_party and r.area = p_area and r.estado = 'vigente' for update;
  if v_antes is not distinct from p_user then
    return jsonb_build_object('area', p_area, 'antes', v_antes, 'despues', p_user, 'igual', true);
  end if;
  if v_id is not null then
    update public.conta_crm_cliente_responsable set estado = 'anterior', hasta_at = now() where id = v_id;
  end if;
  if p_user is not null then
    insert into public.conta_crm_cliente_responsable (account_id, party_id, area, user_id, estado, origen, bitrix_campo, cambiado_por)
    values (p_cuenta, p_party, p_area, p_user, 'vigente', p_origen, p_campo, auth.uid());
  end if;
  -- Lo decidido en Sumied manda: la propuesta del área deja de estar pendiente.
  update public.conta_crm_cliente_responsable set estado = 'descartada', hasta_at = now(), cambiado_por = auth.uid()
   where account_id = p_cuenta and party_id = p_party and area = p_area and estado = 'propuesta';
  return jsonb_build_object('area', p_area, 'antes', v_antes, 'despues', p_user, 'igual', false);
end $$;

create or replace function public.conta_crm_cliente_responsable_poner(p_cuenta uuid, p_party uuid, p_area text, p_user uuid)
returns jsonb language sql security definer set search_path = public as $$
  select public._conta_crm_responsable_poner(p_cuenta, p_party, p_area, p_user, 'sumied', null)
$$;
comment on function public.conta_crm_cliente_responsable_poner(uuid, uuid, text, uuid) is
  'FD10 · Cambia quién lleva al cliente en un área (p_user nulo = quitar; vuelve a mandar el general). Guarda el anterior en el historial y descarta la propuesta de Bitrix24 del área. Devuelve {area, antes, despues, igual}.';

create or replace function public.conta_crm_cliente_responsable_aceptar(p_cuenta uuid, p_party uuid, p_area text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare p record;
begin
  if auth.uid() is not null and not coalesce(p_cuenta = any (public.current_user_account_ids()::uuid[]), false) then
    raise exception 'Este cliente no es de tu cuenta.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.party pa where pa.id = p_party and pa.account_id = p_cuenta) then
    raise exception 'Este cliente no es de tu cuenta.' using errcode = '42501';
  end if;
  select r.user_id, r.bitrix_campo into p from public.conta_crm_cliente_responsable r
   where r.account_id = p_cuenta and r.party_id = p_party and r.area = p_area and r.estado = 'propuesta';
  if not found then raise exception 'No hay propuesta de Bitrix24 para esta área.' using errcode = 'P0002'; end if;
  if p.user_id is null then
    raise exception 'La persona de Bitrix24 no tiene usuario en Sumied: únela en Equipo o elige a otra.' using errcode = '22023';
  end if;
  return public._conta_crm_responsable_poner(p_cuenta, p_party, p_area, p.user_id, 'bitrix', p.bitrix_campo);
end $$;

create or replace function public.conta_crm_cliente_responsable_descartar(p_cuenta uuid, p_party uuid, p_area text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_general uuid; v_n integer;
begin
  if auth.uid() is not null and not coalesce(p_cuenta = any (public.current_user_account_ids()::uuid[]), false) then
    raise exception 'Este cliente no es de tu cuenta.' using errcode = '42501';
  end if;
  -- El cliente tiene que ser de esa cuenta (si no, alguien de A podría colgar un responsable de un cliente de B).
  if not exists (select 1 from public.party pa where pa.id = p_party and pa.account_id = p_cuenta) then
    raise exception 'Este cliente no es de tu cuenta.' using errcode = '42501';
  end if;
  select d.user_id into v_general from public.conta_crm_responsable_de(p_cuenta, p_party, 'general') d;
  if not public._conta_crm_puede(p_cuenta, v_general, null, true) then
    raise exception 'No puedes cambiar quién lleva a este cliente.' using errcode = '42501';
  end if;
  update public.conta_crm_cliente_responsable set estado = 'descartada', hasta_at = now(), cambiado_por = auth.uid()
   where account_id = p_cuenta and party_id = p_party and area = p_area and estado = 'propuesta';
  get diagnostics v_n = row_count;
  return jsonb_build_object('area', p_area, 'descartadas', v_n);
end $$;


-- ── 6 · El mapa de Bitrix24 y las propuestas (solo el administrador; Bitrix24 solo se lee) ─────────────────────────
-- Propone el mapa con lo medido del portal (conta_crm.campos_medidos de crm = 'bitrix24', de crm.company.fields): ASSIGNED_BY_ID →
-- general y cada campo propio de tipo usuario («employee») cuya etiqueta nombra un área, si es el único de esa área.
-- No toca lo que el administrador ya confirmó o descartó.
create or replace function public.conta_crm_bitrix_campo_area_proponer(p_cuenta uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_medidos jsonb; v_n integer := 0;
begin
  if auth.uid() is not null and not public._conta_crm_admin_de(p_cuenta) then
    raise exception 'Solo el administrador cambia el mapa de Bitrix24.' using errcode = '42501';
  end if;
  select b.campos_medidos into v_medidos from public.conta_crm b where b.account_id = p_cuenta and b.crm = 'bitrix24';
  with candidatos as (
    select k.key as campo,
           coalesce(nullif(btrim(k.value ->> 'formLabel'), ''), nullif(btrim(k.value ->> 'listLabel'), ''), nullif(btrim(k.value ->> 'title'), ''), k.key) as etiqueta
      from jsonb_each(case when jsonb_typeof(v_medidos) = 'object' then v_medidos else '{}'::jsonb end) k
     where k.key like 'UF\_CRM\_%' and k.value ->> 'type' in ('employee', 'user')
  ), con_area as (
    select c.campo, c.etiqueta,
           case
             when upper(translate(c.etiqueta, 'áéíóúÁÉÍÓÚ', 'aeiouAEIOU')) ~ '(LABORAL|NOMINA|SEGUROS? SOCIAL)' then 'laboral'
             when upper(translate(c.etiqueta, 'áéíóúÁÉÍÓÚ', 'aeiouAEIOU')) ~ '(RENTA|IRPF)' then 'renta'
             when upper(translate(c.etiqueta, 'áéíóúÁÉÍÓÚ', 'aeiouAEIOU')) ~ '(CONTAB)' then 'contable'
             when upper(translate(c.etiqueta, 'áéíóúÁÉÍÓÚ', 'aeiouAEIOU')) ~ '(FISCAL|IMPUEST|TRIBUT)' then 'fiscal'
           end as area
      from candidatos c
  ), unicos as (
    select a.* from con_area a
     where a.area is not null and (select count(*) from con_area b where b.area = a.area) = 1
    union all
    select 'ASSIGNED_BY_ID', 'Responsable (de serie)', 'general'
  ), ins as (
    insert into public.conta_crm_bitrix_campo_area (account_id, campo, area, etiqueta, estado, cambiado_por)
    select p_cuenta, u.campo, u.area, u.etiqueta, 'propuesto', auth.uid() from unicos u
    on conflict (account_id, campo) do nothing
    returning 1
  ) select count(*) into v_n from ins;
  return jsonb_build_object('nuevos', v_n,
    'mapa', (select coalesce(jsonb_agg(jsonb_build_object('campo', m.campo, 'area', m.area, 'etiqueta', m.etiqueta, 'estado', m.estado) order by m.campo), '[]')
               from public.conta_crm_bitrix_campo_area m where m.account_id = p_cuenta));
end $$;

-- Confirma (o descarta, p_area nulo) un campo del mapa.
create or replace function public.conta_crm_bitrix_campo_area_guardar(p_cuenta uuid, p_campo text, p_area text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public._conta_crm_admin_de(p_cuenta) then
    raise exception 'Solo el administrador cambia el mapa de Bitrix24.' using errcode = '42501';
  end if;
  if p_area is not null and p_area not in ('general', 'fiscal', 'contable', 'laboral', 'renta') then
    raise exception 'Área desconocida: %.', p_area using errcode = '22023';
  end if;
  insert into public.conta_crm_bitrix_campo_area as m (account_id, campo, area, estado, cambiado_por, cambiado_at)
  values (p_cuenta, p_campo, p_area, case when p_area is null then 'descartado' else 'confirmado' end, auth.uid(), now())
  on conflict (account_id, campo) do update set area = excluded.area, estado = excluded.estado,
    cambiado_por = excluded.cambiado_por, cambiado_at = excluded.cambiado_at;
  return jsonb_build_object('campo', p_campo, 'area', p_area, 'estado', case when p_area is null then 'descartado' else 'confirmado' end);
end $$;

-- Lo que dice cada campo del mapa (no descartado) en las empresas vivas de Bitrix24 de cada cliente.
create or replace function public._conta_crm_bitrix_valores_area(p_cuenta uuid)
returns table (party_id uuid, area text, campo text, valor text)
language sql stable security definer set search_path = public as $$
  select f.party_id, m.area, m.campo, public._conta_crm_bitrix_un_usuario(c.datos -> m.campo)
    from public.conta_crm_fuente f
    join public.conta_crm_bitrix_crudo c on c.account_id = f.account_id and c.tipo = 'company' and c.bitrix_id = f.externo_id and c.borrado_bitrix_at is null
    join public.conta_crm_bitrix_campo_area m on m.account_id = f.account_id and m.estado <> 'descartado' and m.area is not null
   where f.account_id = p_cuenta and f.tipo = 'company' and f.party_id is not null and f.borrado_externo_at is null
$$;

-- Rehace las propuestas de la cuenta desde la copia de Bitrix24: para cada cliente con fichas de empresa vivas y cada
-- área del mapa (no descartada), el usuario del campo si TODAS sus empresas dicen el mismo. Nunca propone donde ya hay
-- vigente (lo de Sumied manda) ni lo que se descartó para ese cliente y área. Devuelve los recuentos.
create or replace function public.conta_crm_cliente_responsable_proponer(p_cuenta uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_prop integer := 0; v_sin integer := 0; v_varios integer := 0; v_quitadas integer := 0;
begin
  if auth.uid() is not null and not public._conta_crm_admin_de(p_cuenta) then
    raise exception 'Solo el administrador rehace las propuestas de Bitrix24.' using errcode = '42501';
  end if;
  delete from public.conta_crm_cliente_responsable where account_id = p_cuenta and estado = 'propuesta' and origen = 'bitrix';
  get diagnostics v_quitadas = row_count;
  -- Dos campos del mapa para la misma área cuentan juntos: si no dicen lo mismo, «varios».
  with agrupado as (
    select v.party_id, v.area, min(v.campo) as campo, count(distinct v.valor) as n, min(v.valor) as valor
      from public._conta_crm_bitrix_valores_area(p_cuenta) v where v.valor is not null group by v.party_id, v.area
  ), buenos as (
    select a.*, public._conta_crm_usuario_de_bitrix(p_cuenta, a.valor) as user_id from agrupado a
     where a.n = 1 and a.valor <> '*varios*'
       and not exists (select 1 from public.conta_crm_cliente_responsable r where r.account_id = p_cuenta and r.party_id = a.party_id and r.area = a.area and r.estado = 'vigente')
       and not exists (select 1 from public.conta_crm_cliente_responsable r where r.account_id = p_cuenta and r.party_id = a.party_id and r.area = a.area
                         and r.estado = 'descartada' and r.origen = 'bitrix' and r.bitrix_usuario = a.valor)
  ), ins as (
    insert into public.conta_crm_cliente_responsable (account_id, party_id, area, user_id, estado, origen, bitrix_usuario, bitrix_campo, cambiado_por)
    select p_cuenta, b.party_id, b.area, b.user_id, 'propuesta', 'bitrix', b.valor, b.campo, auth.uid() from buenos b
    returning user_id
  ) select count(*), count(*) filter (where user_id is null) into v_prop, v_sin from ins;
  select count(*) into v_varios from (select v.party_id, v.area from public._conta_crm_bitrix_valores_area(p_cuenta) v where v.valor is not null
    group by v.party_id, v.area having count(distinct v.valor) > 1 or bool_or(v.valor = '*varios*')) x;
  return jsonb_build_object('propuestas', v_prop, 'sin_usuario', v_sin, 'varios', v_varios, 'quitadas', v_quitadas);
end $$;


-- ── 6b · La cartera de una persona (enganche de FD12a, misma firma: regla 2) ──────────────────────────────────────
-- Los clientes que lleva p_responsable en ALGUNA área, por la misma regla que conta_crm_responsable_de (el del área, si no el
-- general, si no el de sus fichas del CRM si todas dicen el mismo; quien no está activo no lleva nada). Los candidatos son los
-- clientes de la cuenta donde aparece (responsable vigente de un área o de sus fichas del CRM); solo filas de p_cuenta.
select public._respaldar_funcion('public.conta_crm_cartera_de(uuid,uuid)', '20261217T1530_fd10_responsables');
create or replace function public.conta_crm_cartera_de(p_cuenta uuid, p_responsable uuid) returns setof uuid
language sql stable set search_path = public as $$
  select c.party_id from (
    select r.party_id from public.conta_crm_cliente_responsable r
     where r.account_id = p_cuenta and r.estado = 'vigente' and r.user_id = p_responsable
    union
    select g.party_id from public.conta_crm_registro g
     where g.account_id = p_cuenta and g.responsable_id = p_responsable and g.party_id is not null and g.archivado_at is null
  ) c
  join public.party pa on pa.id = c.party_id and pa.account_id = p_cuenta
  where p_responsable is not null
    and exists (select 1 from unnest(array['general', 'fiscal', 'contable', 'laboral', 'renta']) as a(clave)
                cross join lateral public.conta_crm_responsable_de(p_cuenta, c.party_id, a.clave) d
                where d.user_id = p_responsable)
$$;
comment on function public.conta_crm_cartera_de(uuid, uuid) is
  'FD10 (antes FD12a, provisional) · Los clientes que lleva un responsable en alguna área, por la regla de conta_crm_responsable_de. Misma firma que la de FD12a.';


-- ── 7 · Permisos ─────────────────────────────────────────────────────────────────────────────────────────────────
revoke all on function public._conta_crm_usuario_activo(uuid, uuid) from public, anon;
revoke all on function public._conta_crm_usuario_de_bitrix(uuid, text) from public, anon;
revoke all on function public._conta_crm_bitrix_un_usuario(jsonb) from public, anon;
revoke all on function public._conta_crm_responsable_fichas(uuid, uuid) from public, anon;
revoke all on function public._conta_crm_bitrix_valores_area(uuid) from public, anon, authenticated;
revoke all on function public._conta_crm_responsable_poner(uuid, uuid, text, uuid, text, text) from public, anon, authenticated;
revoke all on function public.conta_crm_responsable_de(uuid, uuid, text) from public, anon;
revoke all on function public.conta_crm_cliente_responsables(uuid, uuid) from public, anon;
revoke all on function public.conta_crm_cliente_responsable_poner(uuid, uuid, text, uuid) from public, anon;
revoke all on function public.conta_crm_cliente_responsable_aceptar(uuid, uuid, text) from public, anon;
revoke all on function public.conta_crm_cliente_responsable_descartar(uuid, uuid, text) from public, anon;
revoke all on function public.conta_crm_bitrix_campo_area_proponer(uuid) from public, anon;
revoke all on function public.conta_crm_bitrix_campo_area_guardar(uuid, text, text) from public, anon;
revoke all on function public.conta_crm_cliente_responsable_proponer(uuid) from public, anon;
grant execute on function public._conta_crm_usuario_activo(uuid, uuid) to authenticated, service_role;
grant execute on function public._conta_crm_usuario_de_bitrix(uuid, text) to authenticated, service_role;
grant execute on function public._conta_crm_bitrix_un_usuario(jsonb) to authenticated, service_role;
grant execute on function public._conta_crm_responsable_fichas(uuid, uuid) to authenticated, service_role;
grant execute on function public._conta_crm_bitrix_valores_area(uuid) to service_role;
grant execute on function public._conta_crm_responsable_poner(uuid, uuid, text, uuid, text, text) to service_role;
grant execute on function public.conta_crm_responsable_de(uuid, uuid, text) to authenticated, service_role;
grant execute on function public.conta_crm_cliente_responsables(uuid, uuid) to authenticated, service_role;
grant execute on function public.conta_crm_cliente_responsable_poner(uuid, uuid, text, uuid) to authenticated, service_role;
grant execute on function public.conta_crm_cliente_responsable_aceptar(uuid, uuid, text) to authenticated, service_role;
grant execute on function public.conta_crm_cliente_responsable_descartar(uuid, uuid, text) to authenticated, service_role;
grant execute on function public.conta_crm_bitrix_campo_area_proponer(uuid) to authenticated, service_role;
grant execute on function public.conta_crm_bitrix_campo_area_guardar(uuid, text, text) to authenticated, service_role;
grant execute on function public.conta_crm_cliente_responsable_proponer(uuid) to authenticated, service_role;


-- ── 8 · Una vez: el mapa y las propuestas de cada cuenta con Bitrix24 (solo filas nuevas en las tablas nuevas) ──────
select public.conta_crm_bitrix_campo_area_proponer(b.account_id) from public.conta_crm b where b.crm = 'bitrix24';
select public.conta_crm_cliente_responsable_proponer(b.account_id) from public.conta_crm b where b.crm = 'bitrix24';
