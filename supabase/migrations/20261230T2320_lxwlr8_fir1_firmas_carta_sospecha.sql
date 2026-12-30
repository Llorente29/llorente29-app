-- supabase/migrations/20261230T2320_lxwlr8_fir1_firmas_carta_sospecha.sql
--
-- FIR1, CAR1 y VER1 · Lo que rodea al buzón de notificaciones (Julio, 30/12: «que crees todos los procesos… que no envíes nada a nadie»).
--
--   1. conta_cyn_dehu_receptor: a nombre de quién se piden las autorizaciones de la DEHú. conta_cyn_dehu_peticion: el texto para pedírsela a cada
--      cliente, en borrador hasta que una persona lo da por bueno. Pedida, firmada y retirada siguen en conta_cyn_dehu (DEH1).
--   2. conta_cyn_carta: la notificación contada en sencillo, para el cliente. Igual: borrador hasta que una persona la revisa.
--   3. conta_cyn_sospecha: el correo o el SMS que un cliente no sabe si es de verdad, lo que Sumied ha visto y lo que ha decidido una persona.
--
-- NADA SE ENVÍA: aquí no hay ni una cola, ni un aviso, ni una tarea. Los textos se copian a mano.
-- Solo añade tablas y funciones nuevas. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261230T2320_lxwlr8_fir1_firmas_carta_sospecha.down.sql

create table if not exists public.conta_cyn_dehu_receptor (
  account_id   uuid primary key references public.accounts(id) on delete cascade,
  nombre       text not null check (length(btrim(nombre)) between 1 and 200),
  nif          text not null check (length(btrim(nif)) between 1 and 20),
  contacto     text not null check (length(btrim(contacto)) between 1 and 300),
  cambiado_at  timestamptz not null default now(),
  cambiado_por uuid
);
comment on table public.conta_cyn_dehu_receptor is 'FIR1 · Quién recoge las notificaciones de la DEHú: la empresa a la que autoriza cada cliente, y a quién preguntar. Sin claves ni certificados.';

create table if not exists public.conta_cyn_dehu_peticion (
  account_id    uuid not null references public.accounts(id) on delete cascade,
  party_id      uuid not null,
  quien         text not null check (quien in ('cliente', 'despacho')),
  texto         text not null check (length(btrim(texto)) between 1 and 6000),
  preparada_at  timestamptz not null default now(),
  preparada_por uuid,
  revisada_at   timestamptz,
  revisada_por  uuid,
  primary key (account_id, party_id)
);
comment on table public.conta_cyn_dehu_peticion is
  'FIR1 · El texto para pedir a un cliente que autorice al despacho en la DEHú. quien: firma el cliente, o el despacho con el certificado que ya custodia y su permiso. Sin revisada_at es un borrador. Sumied no lo envía.';

create table if not exists public.conta_cyn_carta (
  notificacion_id uuid primary key references public.conta_cyn_notificacion(id) on delete cascade,
  account_id      uuid not null references public.accounts(id) on delete cascade,
  -- Lo que propuso Sumied cuando se guardó: si hoy propondría otra cosa, la notificación ha cambiado y se dice.
  propuesta       text not null check (length(propuesta) <= 6000),
  texto           text not null check (length(btrim(texto)) between 1 and 6000),
  cambiada_at     timestamptz not null default now(),
  cambiada_por    uuid,
  revisada_at     timestamptz,
  revisada_por    uuid
);
comment on table public.conta_cyn_carta is 'CAR1 · Una notificación explicada en sencillo para el cliente. Sin revisada_at es un borrador. Sumied no la envía.';

create table if not exists public.conta_cyn_sospecha (
  id              uuid primary key default gen_random_uuid(),
  account_id      uuid not null references public.accounts(id) on delete cascade,
  party_id        uuid,
  notificacion_id uuid references public.conta_cyn_notificacion(id) on delete set null,
  recibido_el     date not null,
  remitente       text check (length(remitente) <= 300),
  texto           text not null check (length(btrim(texto)) between 1 and 8000),
  senales         jsonb not null default '[]' check (jsonb_typeof(senales) = 'array'),
  propuesta       text not null check (propuesta in ('falsa', 'en_buzon', 'sin_confirmar')),
  decision        text check (decision in ('falsa', 'verdadera')),
  decidida_at     timestamptz,
  decidida_por    uuid,
  creado_at       timestamptz not null default now(),
  creado_por      uuid,
  check ((decision is null) = (decidida_at is null))
);
create index if not exists conta_cyn_sospecha_cuenta_idx on public.conta_cyn_sospecha (account_id, creado_at desc);
comment on table public.conta_cyn_sospecha is 'VER1 · Un correo o SMS que dice venir de un organismo y del que se duda: lo que Sumied ha visto (propuesta) y lo que decide una persona (decision).';

-- Escrito uno a uno, sin «execute»: así el análisis de la tanda ve que solo añade.
alter table public.conta_cyn_dehu_receptor enable row level security;
drop policy if exists conta_cyn_dehu_receptor_ver on public.conta_cyn_dehu_receptor;
create policy conta_cyn_dehu_receptor_ver on public.conta_cyn_dehu_receptor for select to authenticated using (account_id = any ((select public.current_user_account_ids())::uuid[]));
revoke all on public.conta_cyn_dehu_receptor from anon, authenticated;
grant select on public.conta_cyn_dehu_receptor to authenticated;
grant all on public.conta_cyn_dehu_receptor to service_role;
alter table public.conta_cyn_dehu_peticion enable row level security;
drop policy if exists conta_cyn_dehu_peticion_ver on public.conta_cyn_dehu_peticion;
create policy conta_cyn_dehu_peticion_ver on public.conta_cyn_dehu_peticion for select to authenticated using (account_id = any ((select public.current_user_account_ids())::uuid[]));
revoke all on public.conta_cyn_dehu_peticion from anon, authenticated;
grant select on public.conta_cyn_dehu_peticion to authenticated;
grant all on public.conta_cyn_dehu_peticion to service_role;
alter table public.conta_cyn_carta enable row level security;
drop policy if exists conta_cyn_carta_ver on public.conta_cyn_carta;
create policy conta_cyn_carta_ver on public.conta_cyn_carta for select to authenticated using (account_id = any ((select public.current_user_account_ids())::uuid[]));
revoke all on public.conta_cyn_carta from anon, authenticated;
grant select on public.conta_cyn_carta to authenticated;
grant all on public.conta_cyn_carta to service_role;
alter table public.conta_cyn_sospecha enable row level security;
drop policy if exists conta_cyn_sospecha_ver on public.conta_cyn_sospecha;
create policy conta_cyn_sospecha_ver on public.conta_cyn_sospecha for select to authenticated using (account_id = any ((select public.current_user_account_ids())::uuid[]));
revoke all on public.conta_cyn_sospecha from anon, authenticated;
grant select on public.conta_cyn_sospecha to authenticated;
grant all on public.conta_cyn_sospecha to service_role;
-- Una petición se descarta para volver a escribirla, y una duda se borra: lleva lo que ha reenviado un cliente.
drop policy if exists conta_cyn_dehu_peticion_borrar on public.conta_cyn_dehu_peticion;
create policy conta_cyn_dehu_peticion_borrar on public.conta_cyn_dehu_peticion for delete to authenticated using (account_id = any ((select public.current_user_account_ids())::uuid[]));
grant delete on public.conta_cyn_dehu_peticion to authenticated;
drop policy if exists conta_cyn_sospecha_borrar on public.conta_cyn_sospecha;
create policy conta_cyn_sospecha_borrar on public.conta_cyn_sospecha for delete to authenticated using (account_id = any ((select public.current_user_account_ids())::uuid[]));
grant delete on public.conta_cyn_sospecha to authenticated;

-- ── Las acciones: siempre una persona del despacho ───────────────────────────────────────────────────────────────────

create or replace function public._conta_cyn_soy(p_cuenta uuid) returns uuid
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not coalesce(p_cuenta = any (public.current_user_account_ids()::uuid[]), false) then
    raise exception 'Esta cuenta no es tuya.' using errcode = '42501';
  end if;
  return auth.uid();
end $$;

create or replace function public.conta_cyn_dehu_receptor_guardar(p_cuenta uuid, p_nombre text, p_nif text, p_contacto text) returns text
language plpgsql security definer set search_path = public as $$
declare v_yo uuid := public._conta_cyn_soy(p_cuenta);
begin
  if not public.conta_cyn_dehu_puede(p_cuenta) then raise exception 'Solo quien administra los ajustes del despacho dice quién recoge.' using errcode = '42501'; end if;
  if coalesce(btrim(p_nombre), '') = '' or coalesce(btrim(p_nif), '') = '' or coalesce(btrim(p_contacto), '') = '' then
    raise exception 'Faltan datos: el nombre, el NIF y a quién preguntar.' using errcode = '22023'; end if;
  insert into public.conta_cyn_dehu_receptor (account_id, nombre, nif, contacto, cambiado_por) values (p_cuenta, btrim(p_nombre), upper(btrim(p_nif)), btrim(p_contacto), v_yo)
  on conflict (account_id) do update set nombre = excluded.nombre, nif = excluded.nif, contacto = excluded.contacto, cambiado_at = now(), cambiado_por = v_yo;
  return format('Guardado: recoge %s.', btrim(p_nombre));
end $$;

-- Prepara o rehace borradores: [{"party_id", "quien", "texto"}]. Lo ya revisado, y a quien ya se le ha pedido o ha firmado, no se toca.
create or replace function public.conta_cyn_dehu_preparar(p_cuenta uuid, p_peticiones jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare v_yo uuid := public._conta_cyn_soy(p_cuenta); v_n integer;
begin
  if exists (select 1 from jsonb_array_elements(p_peticiones) x where not exists (select 1 from public.party p where p.id = (x ->> 'party_id')::uuid and p.account_id = p_cuenta)) then
    raise exception 'Hay un cliente que no es de esta cuenta.' using errcode = '42501'; end if;
  insert into public.conta_cyn_dehu_peticion as d (account_id, party_id, quien, texto, preparada_por)
  select distinct on (x ->> 'party_id') p_cuenta, (x ->> 'party_id')::uuid, x ->> 'quien', x ->> 'texto', v_yo
    from jsonb_array_elements(p_peticiones) x
   where not exists (select 1 from public.conta_cyn_dehu c where c.account_id = p_cuenta and c.party_id = (x ->> 'party_id')::uuid and c.estado in ('pedida', 'firmada'))
  on conflict (account_id, party_id) do update set quien = excluded.quien, texto = excluded.texto, preparada_at = now(), preparada_por = v_yo where d.revisada_at is null;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- Guarda el texto de uno, y lo da por bueno o lo devuelve a borrador.
create or replace function public.conta_cyn_dehu_peticion_guardar(p_cuenta uuid, p_party uuid, p_texto text, p_revisada boolean) returns text
language plpgsql security definer set search_path = public as $$
declare v_yo uuid := public._conta_cyn_soy(p_cuenta);
begin
  if coalesce(btrim(p_texto), '') = '' then raise exception 'La petición está vacía.' using errcode = '22023'; end if;
  update public.conta_cyn_dehu_peticion set texto = btrim(p_texto), revisada_at = case when p_revisada then now() end, revisada_por = case when p_revisada then v_yo end
   where account_id = p_cuenta and party_id = p_party;
  if not found then raise exception 'Esa petición no está preparada.' using errcode = 'P0002'; end if;
  return case when p_revisada then 'Petición revisada. No se ha enviado: cópiala o descárgala.' else 'Guardada como borrador.' end;
end $$;

-- Da por buenas varias a la vez, las que se han enseñado: cada una con el texto que se vio. Una que ha cambiado mientras tanto se queda en borrador.
create or replace function public.conta_cyn_dehu_peticiones_revisar(p_cuenta uuid, p_vistas jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare v_yo uuid := public._conta_cyn_soy(p_cuenta); v_n integer;
begin
  update public.conta_cyn_dehu_peticion d set revisada_at = now(), revisada_por = v_yo
    from jsonb_array_elements(p_vistas) x
   where d.account_id = p_cuenta and d.party_id = (x ->> 'party_id')::uuid and d.revisada_at is null and md5(d.texto) = md5(x ->> 'texto');
  get diagnostics v_n = row_count;
  return v_n;
end $$;

create or replace function public.conta_cyn_carta_guardar(p_notificacion uuid, p_propuesta text, p_texto text, p_revisada boolean) returns text
language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid; v_party uuid; v_yo uuid;
begin
  select account_id, party_id into v_cuenta, v_party from public.conta_cyn_notificacion where id = p_notificacion;
  v_yo := public._conta_cyn_soy(v_cuenta);
  if v_party is null then raise exception 'Di primero de qué cliente es la notificación.' using errcode = '22023'; end if;
  if coalesce(btrim(p_texto), '') = '' then raise exception 'La carta está vacía.' using errcode = '22023'; end if;
  insert into public.conta_cyn_carta (notificacion_id, account_id, propuesta, texto, cambiada_por, revisada_at, revisada_por)
  values (p_notificacion, v_cuenta, p_propuesta, btrim(p_texto), v_yo, case when p_revisada then now() end, case when p_revisada then v_yo end)
  on conflict (notificacion_id) do update set propuesta = excluded.propuesta, texto = excluded.texto, cambiada_at = now(), cambiada_por = v_yo,
    revisada_at = excluded.revisada_at, revisada_por = excluded.revisada_por;
  return case when p_revisada then 'Carta revisada. No se ha enviado: cópiala para el cliente.' else 'Carta guardada como borrador.' end;
end $$;

create or replace function public.conta_cyn_sospecha_apuntar(p_cuenta uuid, p_datos jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_yo uuid := public._conta_cyn_soy(p_cuenta); v_party uuid := nullif(p_datos ->> 'party_id', '')::uuid; v_not uuid := nullif(p_datos ->> 'notificacion_id', '')::uuid; v_id uuid;
begin
  if v_party is not null and not exists (select 1 from public.party p where p.id = v_party and p.account_id = p_cuenta) then raise exception 'Ese cliente no es de esta cuenta.' using errcode = '42501'; end if;
  if v_not is not null and not exists (select 1 from public.conta_cyn_notificacion n where n.id = v_not and n.account_id = p_cuenta) then raise exception 'Esa notificación no es de esta cuenta.' using errcode = '42501'; end if;
  insert into public.conta_cyn_sospecha (account_id, party_id, notificacion_id, recibido_el, remitente, texto, senales, propuesta, creado_por)
  values (p_cuenta, v_party, v_not, (p_datos ->> 'recibido_el')::date, nullif(btrim(p_datos ->> 'remitente'), ''), p_datos ->> 'texto', coalesce(p_datos -> 'senales', '[]'), p_datos ->> 'propuesta', v_yo)
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.conta_cyn_sospecha_decidir(p_sospecha uuid, p_decision text) returns text
language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid; v_yo uuid;
begin
  select account_id into v_cuenta from public.conta_cyn_sospecha where id = p_sospecha;
  v_yo := public._conta_cyn_soy(v_cuenta);
  if coalesce(p_decision, '') not in ('falsa', 'verdadera') then raise exception 'Di si es falsa o verdadera.' using errcode = '22023'; end if;
  update public.conta_cyn_sospecha set decision = p_decision, decidida_at = now(), decidida_por = v_yo where id = p_sospecha;
  return case p_decision when 'falsa' then 'Apuntada como falsa.' else 'Apuntada como verdadera.' end || ' Al cliente no se le ha escrito.';
end $$;

revoke all on function public.conta_cyn_dehu_receptor_guardar(uuid, text, text, text),
  public.conta_cyn_dehu_preparar(uuid, jsonb),
  public.conta_cyn_dehu_peticion_guardar(uuid, uuid, text, boolean),
  public.conta_cyn_dehu_peticiones_revisar(uuid, jsonb),
  public.conta_cyn_carta_guardar(uuid, text, text, boolean),
  public.conta_cyn_sospecha_apuntar(uuid, jsonb),
  public.conta_cyn_sospecha_decidir(uuid, text) from public, anon;
grant execute on function public.conta_cyn_dehu_receptor_guardar(uuid, text, text, text),
  public.conta_cyn_dehu_preparar(uuid, jsonb),
  public.conta_cyn_dehu_peticion_guardar(uuid, uuid, text, boolean),
  public.conta_cyn_dehu_peticiones_revisar(uuid, jsonb),
  public.conta_cyn_carta_guardar(uuid, text, text, boolean),
  public.conta_cyn_sospecha_apuntar(uuid, jsonb),
  public.conta_cyn_sospecha_decidir(uuid, text) to authenticated;
revoke all on function public._conta_cyn_soy(uuid) from public, anon, authenticated;

do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
