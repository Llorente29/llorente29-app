-- supabase/migrations/20261216T0600_xu1tmt_firma_correo_facturas.sql
--
-- FIRMA CON LOGO EN EL CORREO DE ENVÍO DE FACTURAS (16/12), configurable por empresa (Ajustes › Ejercicio, junto al asunto
-- y el cuerpo). SOLO AÑADE: una tabla y dos funciones. No toca ninguna función ni fila existente.
--   1. conta_envio_firma: una fila por empresa (apagada al nacer): nombre, empresa, lema, dirección, teléfonos, correo, aviso
--      legal y el logo (png o jpeg, 300 KB como mucho, en base64). Solo lo escriben las funciones de abajo y el servidor.
--   2. conta_envio_firma_leer(empresa): lo que ve la pantalla (cualquiera de la cuenta).
--   3. conta_envio_firma_guardar(empresa, datos, quien): un administrador o un encargado de la cuenta.
-- Vuelta atrás: supabase/vuelta-atras/20261216T0600_xu1tmt_firma_correo_facturas.down.sql

create table if not exists public.conta_envio_firma (
  company_id uuid primary key references public.company(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  activa boolean not null default false,
  nombre text check (nombre is null or char_length(nombre) <= 80),
  empresa text check (empresa is null or char_length(empresa) <= 120),
  lema text check (lema is null or char_length(lema) <= 120),
  direccion text check (direccion is null or char_length(direccion) <= 300),
  telefonos text check (telefonos is null or char_length(telefonos) <= 120),
  correo text check (correo is null or char_length(correo) <= 120),
  aviso text check (aviso is null or char_length(aviso) <= 3000),
  logo_tipo text check (logo_tipo is null or logo_tipo in ('image/png', 'image/jpeg')),
  logo_b64 text check (logo_b64 is null or char_length(logo_b64) <= 420000),
  cambiado_at timestamptz not null default now(),
  cambiado_por text
);
comment on table public.conta_envio_firma is
  'Firma con logo del correo de envío de facturas, por empresa. Apagada al nacer. Solo la escribe conta_envio_firma_guardar.';
alter table public.conta_envio_firma enable row level security;
revoke all on public.conta_envio_firma from anon, authenticated;
grant all on public.conta_envio_firma to service_role;

create or replace function public.conta_envio_firma_leer(p_company uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_cuenta uuid; f public.conta_envio_firma;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  select * into f from public.conta_envio_firma where company_id = p_company;
  return jsonb_build_object('activa', coalesce(f.activa, false), 'nombre', f.nombre, 'empresa', f.empresa, 'lema', f.lema, 'direccion', f.direccion,
    'telefonos', f.telefonos, 'correo', f.correo, 'aviso', f.aviso, 'logo_tipo', f.logo_tipo, 'logo_b64', f.logo_b64,
    'cambiado_at', f.cambiado_at, 'cambiado_por', f.cambiado_por);
end $$;

-- p_datos: activa, nombre, empresa, lema, direccion, telefonos, correo, aviso y, si cambia, logo_tipo + logo_b64 («quitar_logo»: true lo borra).
create or replace function public.conta_envio_firma_guardar(p_company uuid, p_datos jsonb, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid; v_quien text := coalesce(p_quien_nombre, public.conta_nombre_actor()); v_tipo text; v_b64 text; v_activa boolean;
  v_correo text;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_cuenta) then
    raise exception 'Solo un administrador o un encargado de la cuenta cambia la firma del correo.' using errcode = '42501';
  end if;
  v_activa := coalesce((p_datos->>'activa')::boolean, false);
  v_correo := nullif(btrim(coalesce(p_datos->>'correo', '')), '');
  if v_correo is not null and v_correo !~ '^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$' then raise exception 'El correo de la firma no vale.' using errcode = '22023'; end if;
  if coalesce(p_datos->>'nombre', '') ~ '[\r\n]' or coalesce(p_datos->>'empresa', '') ~ '[\r\n]' or coalesce(p_datos->>'lema', '') ~ '[\r\n]'
     or coalesce(p_datos->>'telefonos', '') ~ '[\r\n]' then
    raise exception 'El nombre, la empresa, el lema y los teléfonos van cada uno en una sola línea.' using errcode = '22023';
  end if;
  v_tipo := nullif(p_datos->>'logo_tipo', ''); v_b64 := nullif(p_datos->>'logo_b64', '');
  if v_b64 is not null then
    if v_tipo is null or v_tipo not in ('image/png', 'image/jpeg') then raise exception 'El logo tiene que ser una imagen png o jpeg.' using errcode = '22023'; end if;
    if char_length(v_b64) > 420000 then raise exception 'El logo pesa demasiado (300 KB como mucho).' using errcode = '22023'; end if;
    if v_b64 !~ '^[A-Za-z0-9+/]+=*$' then raise exception 'El logo no se ha leído bien: vuelve a subirlo.' using errcode = '22023'; end if;
  end if;
  insert into public.conta_envio_firma (company_id, account_id, activa, nombre, empresa, lema, direccion, telefonos, correo, aviso, logo_tipo, logo_b64, cambiado_at, cambiado_por)
  values (p_company, v_cuenta, v_activa, nullif(btrim(coalesce(p_datos->>'nombre', '')), ''), nullif(btrim(coalesce(p_datos->>'empresa', '')), ''),
    nullif(btrim(coalesce(p_datos->>'lema', '')), ''), nullif(btrim(coalesce(p_datos->>'direccion', '')), ''), nullif(btrim(coalesce(p_datos->>'telefonos', '')), ''),
    v_correo, nullif(btrim(coalesce(p_datos->>'aviso', '')), ''), v_tipo, v_b64, now(), v_quien)
  on conflict (company_id) do update set activa = excluded.activa, nombre = excluded.nombre, empresa = excluded.empresa, lema = excluded.lema,
    direccion = excluded.direccion, telefonos = excluded.telefonos, correo = excluded.correo, aviso = excluded.aviso,
    logo_tipo = case when coalesce((p_datos->>'quitar_logo')::boolean, false) then null when v_b64 is not null then v_tipo else conta_envio_firma.logo_tipo end,
    logo_b64 = case when coalesce((p_datos->>'quitar_logo')::boolean, false) then null when v_b64 is not null then v_b64 else conta_envio_firma.logo_b64 end,
    cambiado_at = now(), cambiado_por = v_quien;
  return jsonb_build_object('frase', case when v_activa then 'Guardada la firma: los correos de las facturas salen con ella.'
    else 'Guardada la firma, pero está apagada: los correos de las facturas salen sin ella.' end);
end $$;

revoke all on function public.conta_envio_firma_leer(uuid) from public, anon;
revoke all on function public.conta_envio_firma_guardar(uuid, jsonb, text) from public, anon;
grant execute on function public.conta_envio_firma_leer(uuid) to authenticated;
grant execute on function public.conta_envio_firma_guardar(uuid, jsonb, text) to authenticated;
