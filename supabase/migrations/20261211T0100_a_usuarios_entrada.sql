-- supabase/migrations/20261211T0100_a_usuarios_entrada.sql
--
-- Usuarios y entrada, como ERP10 (Julio, 05/12 20:13: «un usuario, su clave y a funcionar; en Administración les das de
-- alta»; 20:26: «me gusta lo de la dirección por despacho»). Maqueta 18a2 (PR #992), plan
-- claude/plan_usuarios_y_entrada_erp10_05-12.md. SOLO AÑADE: una columna vacía, tres tablas nuevas y cinco funciones
-- nuevas. No cambia ninguna fila ni ninguna función que exista. Nada en el camino del pedido.
--
--   1. accounts.despacho_direccion: la dirección propia del despacho (qbo → qbo.sumied.com). Vacía en todas; la pone
--      su administrador en Administración › Usuarios (conta_despacho_direccion_poner).
--   2. conta_usuario: los usuarios del despacho, como «Mantenimiento de usuarios» de ERP10: número (1, 2, 3…, por
--      despacho), nombre, apellidos, NIF, correo (el suyo, opcional: para «¿No sabes tu despacho?»), categoría, cargo,
--      área, clave temporal, caducidad, fecha de alta y de baja, notas de agenda. Por dentro, su usuario de Supabase
--      (user_id) con un correo interno que nadie ve. Lo ven los de su despacho; lo escriben solo las funciones de borde
--      conta-usuarios y conta-entrar (con la clave de servicio, después de comprobar que quien pide es administrador).
--   3. conta_entrada_intento: cada intento de entrar (para el bloqueo por fallos y por conexión). Sin políticas: solo la
--      función de borde. No guarda la clave ni la dirección IP: su huella.
--   4. conta_entrada_enlace: el enlace o QR de primera entrada (un solo uso, 48 h). Solo la huella del código.
--   5. Funciones:
--      · conta_despacho_por_direccion(dirección): el nombre del despacho de una dirección, para la pantalla de entrada
--        sin sesión. Solo el nombre: ningún usuario, ninguna empresa.
--      · conta_despacho_direccion_poner(cuenta, dirección): la pone o la cambia su administrador.
--      · conta_usuario_clave_cambiada(): el propio usuario, al poner su clave la primera vez, quita la marca de temporal.
--      · current_user_es_admin_de(cuenta): administrador activo de esa cuenta (user_profiles).
--      · conta_usuarios_del_despacho(cuenta): la lista para «Mantenimiento de usuarios».
--
-- Vuelta atrás: supabase/vuelta-atras/20261211T0100_a_usuarios_entrada.down.sql

-- 1 · La dirección del despacho ────────────────────────────────────────────────────────────────────────────────────────
alter table public.accounts add column if not exists despacho_direccion text
  constraint accounts_despacho_direccion_check check (
    despacho_direccion is null
    or (despacho_direccion ~ '^[a-z0-9]([a-z0-9-]{0,28}[a-z0-9])?$' and length(despacho_direccion) >= 2));
create unique index if not exists accounts_despacho_direccion_key on public.accounts (despacho_direccion) where despacho_direccion is not null;
comment on column public.accounts.despacho_direccion is
  'Usuarios y entrada · La dirección propia del despacho: <dirección>.sumied.com. Vacía = sin dirección (se entra por app.sumied.com con correo).';

-- 2 · Los usuarios del despacho ────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.conta_usuario (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  numero integer not null check (numero >= 1),
  user_id uuid not null references auth.users(id) on delete cascade,
  nombre text not null check (length(trim(nombre)) between 1 and 80),
  apellidos text,
  nif text,
  correo text,
  categoria text,
  cargo text,
  area text,
  clave_temporal boolean not null default true,
  clave_cambiada_at timestamptz,
  caduca_el date,
  alta_el date not null default (now() at time zone 'Europe/Madrid')::date,
  baja_el date,
  notas_agenda boolean not null default false,
  creado_at timestamptz not null default now(),
  creado_por uuid,
  creado_por_nombre text,
  actualizado_at timestamptz not null default now(),
  constraint conta_usuario_numero_key unique (account_id, numero),
  constraint conta_usuario_user_key unique (account_id, user_id)
);
create index if not exists conta_usuario_nombre_idx on public.conta_usuario (account_id, lower(nombre));
comment on table public.conta_usuario is
  'Usuarios y entrada · Los usuarios del despacho, como «Mantenimiento de usuarios» de ERP10. Entran con su número o su nombre y su clave. Lo escriben solo las funciones de borde conta-usuarios y conta-entrar.';
alter table public.conta_usuario enable row level security;
drop policy if exists conta_usuario_leer on public.conta_usuario;
create policy conta_usuario_leer on public.conta_usuario for select to authenticated
  using (public.belongs_to_account(account_id));

-- 3 · Los intentos de entrar ───────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.conta_entrada_intento (
  id bigint generated always as identity primary key,
  account_id uuid references public.accounts(id) on delete cascade,
  usuario_huella text,
  conexion_huella text,
  ok boolean not null,
  motivo text,
  at timestamptz not null default now()
);
create index if not exists conta_entrada_intento_usuario_idx on public.conta_entrada_intento (account_id, usuario_huella, at desc);
create index if not exists conta_entrada_intento_conexion_idx on public.conta_entrada_intento (conexion_huella, at desc);
comment on table public.conta_entrada_intento is
  'Usuarios y entrada · Cada intento de entrar con usuario y clave, para el bloqueo (5 fallos por usuario o 20 por conexión en 15 minutos). Sin la clave ni la IP: sus huellas. Solo la función de borde conta-entrar.';
alter table public.conta_entrada_intento enable row level security;

-- 4 · El enlace o QR de primera entrada ─────────────────────────────────────────────────────────────────────────────────
create table if not exists public.conta_entrada_enlace (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  usuario_id uuid not null references public.conta_usuario(id) on delete cascade,
  codigo_huella text not null unique,
  caduca_at timestamptz not null,
  usado_at timestamptz,
  creado_at timestamptz not null default now(),
  creado_por uuid
);
comment on table public.conta_entrada_enlace is
  'Usuarios y entrada · El enlace o QR de primera entrada: un solo uso y 48 horas. Solo la huella del código. Solo las funciones de borde.';
alter table public.conta_entrada_enlace enable row level security;

-- 5 · Funciones ────────────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.current_user_es_admin_de(p_account uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and exists (
    select 1 from public.user_profiles p
     where p.user_id = auth.uid() and p.account_id = p_account and p.role = 'admin'
       and coalesce(p.active, true) and p.suspended_at is null)
$$;
comment on function public.current_user_es_admin_de(uuid) is
  'Usuarios y entrada · ¿Es quien llama administrador activo de esa cuenta? (user_profiles, rol admin, activo, sin suspender).';
revoke all on function public.current_user_es_admin_de(uuid) from public, anon;
grant execute on function public.current_user_es_admin_de(uuid) to authenticated;

create or replace function public.conta_despacho_por_direccion(p_direccion text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_d text := lower(trim(coalesce(p_direccion, ''))); v_a public.accounts;
begin
  if v_d !~ '^[a-z0-9]([a-z0-9-]{0,28}[a-z0-9])?$' then return null; end if;
  select * into v_a from public.accounts a
   where a.despacho_direccion = v_d and a.deleted_at is null and a.archived_at is null and coalesce(a.status, 'active') <> 'suspended';
  if v_a.id is null then return null; end if;
  return jsonb_build_object('direccion', v_a.despacho_direccion, 'nombre', coalesce(nullif(trim(v_a.name), ''), v_a.legal_name));
end $$;
comment on function public.conta_despacho_por_direccion(text) is
  'Usuarios y entrada · El nombre del despacho de una dirección (<dirección>.sumied.com), para la pantalla de entrada sin sesión. Nada más: ni usuarios ni empresas. Null si no hay.';
revoke all on function public.conta_despacho_por_direccion(text) from public;
grant execute on function public.conta_despacho_por_direccion(text) to anon, authenticated;

create or replace function public.conta_despacho_direccion_poner(p_account uuid, p_direccion text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_d text := nullif(lower(trim(coalesce(p_direccion, ''))), ''); v_otra uuid;
begin
  if not public.current_user_es_admin_de(p_account) then
    raise exception 'La dirección del despacho la cambia su administrador.' using errcode = '42501';
  end if;
  if v_d is not null then
    if v_d !~ '^[a-z0-9]([a-z0-9-]{0,28}[a-z0-9])?$' or length(v_d) < 2 then
      raise exception 'Solo letras sin tildes, cifras y guiones, de 2 a 30 (por ejemplo «qbo»).' using errcode = '22023';
    end if;
    if v_d in ('app','www','staging','entrada','api','mail','correo','admin','soporte','ayuda','blog','static','cdn','demo','pruebas','test','dev','sumied','folvy') then
      raise exception '«%» está reservada: elige otra.', v_d using errcode = '22023';
    end if;
    select id into v_otra from public.accounts where despacho_direccion = v_d and id <> p_account;
    if v_otra is not null then raise exception '«%» ya la usa otro despacho: elige otra.', v_d using errcode = '23505'; end if;
  end if;
  update public.accounts set despacho_direccion = v_d, updated_at = now() where id = p_account;
  return jsonb_build_object('direccion', v_d,
    'texto', case when v_d is null then 'El despacho ya no tiene dirección propia: se entra por app.sumied.com con correo.'
                  else 'Desde ahora tu despacho entra por ' || v_d || '.sumied.com.' end);
end $$;
comment on function public.conta_despacho_direccion_poner(uuid, text) is
  'Usuarios y entrada · Pone, cambia o quita (vacía) la dirección propia del despacho. Solo su administrador. Reservadas y repetidas, no.';
revoke all on function public.conta_despacho_direccion_poner(uuid, text) from public, anon;
grant execute on function public.conta_despacho_direccion_poner(uuid, text) to authenticated;

create or replace function public.conta_usuario_clave_cambiada()
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_n int;
begin
  if auth.uid() is null then raise exception 'Sin sesión.' using errcode = '42501'; end if;
  update public.conta_usuario set clave_temporal = false, clave_cambiada_at = now(), actualizado_at = now()
   where user_id = auth.uid();
  get diagnostics v_n = row_count;
  return jsonb_build_object('hecho', v_n > 0);
end $$;
comment on function public.conta_usuario_clave_cambiada() is
  'Usuarios y entrada · El propio usuario, después de poner su clave (la primera vez o al cambiarla), quita la marca de clave temporal.';
revoke all on function public.conta_usuario_clave_cambiada() from public, anon;
grant execute on function public.conta_usuario_clave_cambiada() to authenticated;

create or replace function public.conta_usuarios_del_despacho(p_account uuid)
returns table (id uuid, numero int, nombre text, apellidos text, nif text, correo text, categoria text, cargo text,
               area text, clave_temporal boolean, caduca_el date, alta_el date, baja_el date, notas_agenda boolean,
               rol text, ultima_entrada timestamptz)
language sql stable security definer set search_path = public as $$
  select u.id, u.numero, u.nombre, u.apellidos, u.nif, u.correo, u.categoria, u.cargo, u.area, u.clave_temporal,
         u.caduca_el, u.alta_el, u.baja_el, u.notas_agenda, p.role, p.last_login_at
    from public.conta_usuario u
    left join public.user_profiles p on p.user_id = u.user_id and p.account_id = u.account_id
   where u.account_id = p_account and public.belongs_to_account(p_account)
   order by u.numero
$$;
comment on function public.conta_usuarios_del_despacho(uuid) is
  'Usuarios y entrada · La lista de «Mantenimiento de usuarios» del despacho (los de su cuenta), con su rol y su última entrada.';
revoke all on function public.conta_usuarios_del_despacho(uuid) from public, anon;
grant execute on function public.conta_usuarios_del_despacho(uuid) to authenticated;
