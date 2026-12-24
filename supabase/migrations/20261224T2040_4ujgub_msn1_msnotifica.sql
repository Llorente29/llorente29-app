-- supabase/migrations/20261224T2040_4ujgub_msn1_msnotifica.sql
--
-- MSN1 · Lo que manda MsNotifica entra en Sumied (Julio, 23 y 24/12). Va detrás del buzón (NOT1, 2030). MsNotifica recoge las notificaciones electrónicas de los clientes
-- del despacho y, por cada una, hace un POST a una dirección web con un JSON y un ZIP en base64 con los documentos; espera un 200,
-- reintenta hasta cinco veces (una por hora) y deja reenviar a mano (https://msnotifica.com/integraciones/).
--
--   1. conta_msnotifica_direccion: la dirección que se pega en MsNotifica. Una viva por despacho. Solo se guarda la huella de su
--      clave: la dirección entera se enseña una vez, al crearla. Crear otra anula la anterior.
--   2. conta_msnotifica_entrada: cada envío, tal como llegó (sin el ZIP, que va al bucket privado). Uno repetido no se duplica:
--      suma en «veces».
--   3. conta_msnotifica_apuntar: en UNA transacción, el envío, la notificación en el buzón y sus documentos. Si algo falla no queda nada a
--      medias, la función contesta 500 y MsNotifica lo repite.
--
-- Los campos son los del ejemplo que MsNotifica enseña en esa página (una simulación de 2024; captura de Julio, 23/12):
--   {"mensaje": {"ID", "Emisor", "Notificado", "Asunto", "Cuerpo", "Fecha", "Estado", "Plataforma"}, "adjunto": {"Base64", "Extension"}}
-- No trae el NIF ni el plazo. El cliente se busca por un NIF, si viene en alguna parte, y si no por el nombre de «Notificado»: solo vale
-- si es de un cliente del despacho y de uno solo.
--
-- En el buzón entra «por revisar»: Sumied no la abre ni le pone plazo. «ACEPTADA» y la fecha se guardan como las dice MsNotifica; una persona
-- mira el documento, dice qué día se abrió y pone el plazo. Mientras no lo haga, el aviso sale cada día hábil (NOT1).
--
-- APAGADO: hasta que el administrador cree la dirección (conta_msnotifica_direccion_crear) no hay clave viva y todo envío recibe un 401.
--
-- Solo añade. Nada se envía a clientes. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261224T2040_4ujgub_msn1_msnotifica.down.sql

-- ── 1 · La dirección ─────────────────────────────────────────────────────────────────────────────────────────────────

create table if not exists public.conta_msnotifica_direccion (
  id            uuid primary key default gen_random_uuid(),
  account_id    uuid not null references public.accounts(id) on delete cascade,
  clave_huella  text not null unique check (clave_huella ~ '^[0-9a-f]{64}$'),
  creada_at     timestamptz not null default now(),
  creada_por    uuid,
  anulada_at    timestamptz
);
create unique index if not exists conta_msnotifica_direccion_viva on public.conta_msnotifica_direccion (account_id) where anulada_at is null;
comment on table public.conta_msnotifica_direccion is
  'MSN1 · La dirección a la que MsNotifica manda las notificaciones de un despacho: una viva por cuenta. clave_huella es el sha256 de la clave; la clave no se guarda.';

-- ── 2 · Lo recibido ──────────────────────────────────────────────────────────────────────────────────────────────────

create table if not exists public.conta_msnotifica_entrada (
  id            uuid primary key default gen_random_uuid(),
  account_id    uuid not null references public.accounts(id) on delete cascade,
  huella        text not null check (huella ~ '^[0-9a-f]{64}$'),
  cuerpo        jsonb not null,
  nifs          text[] not null default '{}',
  party_id      uuid,
  notificacion_id uuid references public.conta_cyn_notificacion(id) on delete set null,
  recibida_at   timestamptz not null default now(),
  veces         integer not null default 1,
  ultima_at     timestamptz not null default now(),
  unique (account_id, huella)
);
create index if not exists conta_msnotifica_entrada_notif_idx on public.conta_msnotifica_entrada (notificacion_id);
create index if not exists conta_msnotifica_entrada_fecha_idx on public.conta_msnotifica_entrada (account_id, recibida_at desc);
comment on table public.conta_msnotifica_entrada is
  'MSN1 · Cada envío de MsNotifica, tal como llegó y sin el ZIP (sus documentos cuelgan de la notificación). huella: sha256 del envío sin el ZIP (con el ID del mensaje dentro); el mismo otra vez solo suma en veces.';

-- Las dos son del servidor: los envíos llevan datos fiscales y se ven por su notificación, con los permisos de la notificación.
alter table public.conta_msnotifica_direccion enable row level security;
alter table public.conta_msnotifica_entrada enable row level security;
revoke all on public.conta_msnotifica_direccion, public.conta_msnotifica_entrada from anon, authenticated;
grant all on public.conta_msnotifica_direccion, public.conta_msnotifica_entrada to service_role;

-- ── 3 · Crear la dirección (quien cambia los ajustes del despacho) ───────────────────────────────────────────────────

-- Devuelve la clave UNA vez. La pantalla compone la dirección con ella.
create or replace function public.conta_msnotifica_direccion_crear(p_cuenta uuid) returns text
language plpgsql security definer set search_path = public as $$
declare v_clave text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if not coalesce(public._conta_crm_admin_de(p_cuenta), false) then
    raise exception 'Solo quien cambia los ajustes del despacho crea la dirección de MsNotifica.' using errcode = '42501';
  end if;
  update public.conta_msnotifica_direccion set anulada_at = now() where account_id = p_cuenta and anulada_at is null;
  insert into public.conta_msnotifica_direccion (account_id, clave_huella, creada_por)
  values (p_cuenta, encode(sha256(convert_to(v_clave, 'UTF8')), 'hex'), auth.uid());
  return v_clave;
end $$;

-- ── 4 · Apuntar un envío (solo el servidor) ──────────────────────────────────────────────────────────────────────────

-- El cliente del despacho al que apuntan los NIF del envío: uno y solo uno. Solo clientes (conta_gestoria_cliente), no proveedores ni
-- organismos, y nunca una empresa de la propia cuenta: el NIF del despacho puede venir como apoderado.
create or replace function public._conta_msnotifica_cliente(p_cuenta uuid, p_nifs text[]) returns uuid
language sql stable security definer set search_path = public as $$
  select min(x.party_id::text)::uuid from (
    select distinct g.party_id
      from public.conta_gestoria_cliente g
      join public.party p on p.id = g.party_id and p.account_id = g.account_id
     where g.account_id = p_cuenta
       and public.conta_nif_normal(p.tax_id) = any (select public.conta_nif_normal(n) from unnest(p_nifs) n)
       and not exists (select 1 from public.company c where c.account_id = p_cuenta
                          and public.conta_nif_normal(c.tax_id) = public.conta_nif_normal(p.tax_id))) x
  having count(*) = 1
$$;

-- El cliente del despacho que se llama como el notificado: uno y solo uno. Sin tildes, sin la forma jurídica y sin mirar el orden de las
-- palabras: los organismos escriben «APELLIDOS NOMBRE».
create or replace function public._conta_msnotifica_clave_nombre(p text) returns text
language sql stable set search_path = public as $$
  select string_agg(w, ' ' order by w) from regexp_split_to_table(public.compras_nombre_norm(p), ' +') w
$$;
create or replace function public._conta_msnotifica_cliente_nombre(p_cuenta uuid, p_nombre text) returns uuid
language sql stable security definer set search_path = public as $$
  select min(x.party_id::text)::uuid from (
    select distinct g.party_id
      from public.conta_gestoria_cliente g
      join public.party p on p.id = g.party_id and p.account_id = g.account_id
     where g.account_id = p_cuenta
       and public._conta_msnotifica_clave_nombre(p.name) = public._conta_msnotifica_clave_nombre(p_nombre)) x
  having count(*) = 1
$$;

-- Cuelga de la notificación los documentos que todavía no estén.
create or replace function public._conta_msnotifica_colgar(p_cuenta uuid, p_notificacion uuid, p_archivos jsonb) returns void
language sql security definer set search_path = public as $$
  insert into public.conta_crm_archivo (account_id, objeto, objeto_id, ruta, nombre, tipo_mime, bytes)
  select p_cuenta, 'notificacion', p_notificacion, a ->> 'ruta', left(a ->> 'nombre', 255), a ->> 'tipo_mime', (a ->> 'bytes')::bigint
    from jsonb_array_elements(p_archivos) with ordinality x(a, orden)
   where not exists (select 1 from public.conta_crm_archivo y where y.ruta = a ->> 'ruta')
   order by orden
$$;

-- «05/05/2024 10:56:28», hora de Madrid. Si no se entiende, nulo.
create or replace function public._conta_msnotifica_fecha(p text) returns timestamptz
language plpgsql stable set search_path = public as $$
begin
  if p !~ '^\s*\d{1,2}/\d{1,2}/\d{4}( \d{1,2}:\d{2}(:\d{2})?)?\s*$' then return null; end if;
  return to_timestamp(btrim(p), 'DD/MM/YYYY HH24:MI:SS')::timestamp at time zone 'Europe/Madrid';
exception when others then return null;
end $$;

-- p_archivos: [{"ruta", "nombre", "tipo_mime", "bytes"}], ya subidos al bucket conta-crm. p_avisos: lo que no se ha podido abrir.
create or replace function public.conta_msnotifica_apuntar(p_cuenta uuid, p_huella text, p_cuerpo jsonb, p_nifs text[],
                                                          p_archivos jsonb, p_avisos text[] default '{}') returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid; v_nueva boolean; v_party uuid; v_notif uuid; v_resp uuid; v_n int := jsonb_array_length(p_archivos); v_fecha timestamptz; v_por text := 'NIF';
  v_m jsonb := case when jsonb_typeof(p_cuerpo -> 'mensaje') = 'object' then p_cuerpo -> 'mensaje' else '{}'::jsonb end;
  v_notificado text := left(nullif(btrim(v_m ->> 'Notificado'), ''), 200); v_emisor text := left(nullif(btrim(v_m ->> 'Emisor'), ''), 120);
  v_via text := case when v_emisor ~* '(seguridad social|tgss|inss)' then 'seg_social' else 'otra' end;
begin
  if auth.uid() is not null then raise exception 'Solo el servidor apunta lo que manda MsNotifica.' using errcode = '42501'; end if;
  if exists (select 1 from jsonb_array_elements(p_archivos) a where coalesce(a ->> 'ruta', '') not like p_cuenta::text || '/%') then
    raise exception 'La ruta de un documento no es de esta cuenta.' using errcode = '42501';
  end if;

  insert into public.conta_msnotifica_entrada as e (account_id, huella, cuerpo, nifs)
  values (p_cuenta, p_huella, p_cuerpo, coalesce(p_nifs, '{}'))
  on conflict (account_id, huella) do update set veces = e.veces + 1, ultima_at = now()
  returning e.id, e.veces = 1, e.notificacion_id into v_id, v_nueva, v_notif;
  if not v_nueva then
    -- El mismo envío otra vez: si ahora trae un documento que no llegó, se cuelga de su notificación.
    if v_notif is not null then perform public._conta_msnotifica_colgar(p_cuenta, v_notif, p_archivos); end if;
    return jsonb_build_object('resultado', 'repetida', 'notificacion_id', v_notif);
  end if;

  v_party := public._conta_msnotifica_cliente(p_cuenta, p_nifs);
  if v_party is null then
    v_party := public._conta_msnotifica_cliente_nombre(p_cuenta, v_notificado); v_por := 'nombre';
  end if;
  v_resp := public._conta_cyn_responsable(p_cuenta, v_party, v_via);
  -- Sin fecha que se entienda, o del futuro: la de recepción.
  v_fecha := coalesce(least(public._conta_msnotifica_fecha(v_m ->> 'Fecha'), now()), now());

  insert into public.conta_cyn_notificacion (account_id, party_id, organismo, via, asunto, detalle, puesta_at, abrir_hasta, responsable_id, origen, origen_ref, notificado, estado_origen)
  values (p_cuenta, v_party, coalesce(v_emisor, 'Organismo sin decir'), v_via, coalesce(left(nullif(btrim(v_m ->> 'Asunto'), ''), 300), 'Notificación sin asunto'),
          left(concat_ws(E'\n\n',
            'La ha mandado MsNotifica con ' || case v_n when 0 then 'ningún documento' when 1 then '1 documento' else v_n || ' documentos' end
              || coalesce(' y la fecha ' || left(nullif(v_m ->> 'Fecha', ''), 40), '') || '.',
            case when v_party is null then 'Sumied no ha podido saber de qué cliente es: míralo en el documento.'
                 else 'Cliente encontrado por su ' || v_por || ': compruébalo con el documento.' end,
            nullif(array_to_string(p_avisos, E'\n'), ''),
            -- Lo último: si no cabe, se corta (entero está en la entrada). La tabla no admite un certificado pegado.
            replace(nullif(btrim(v_m ->> 'Cuerpo'), ''), '-----BEGIN', '')), 1000),
          v_fecha, v_fecha + interval '10 days', v_resp, 'msnotifica', p_huella, v_notificado, left(nullif(btrim(v_m ->> 'Estado'), ''), 60))
  returning id into v_notif;
  perform public._conta_msnotifica_colgar(p_cuenta, v_notif, p_archivos);
  update public.conta_msnotifica_entrada set party_id = v_party, notificacion_id = v_notif where id = v_id;
  return jsonb_build_object('resultado', 'creada', 'notificacion_id', v_notif, 'party_id', v_party, 'responsable_id', v_resp);
end $$;

-- ── 5 · Cómo está la conexión, y apagarla ────────────────────────────────────────────────────────────────────────────

create or replace function public.conta_msnotifica_estado(p_cuenta uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not coalesce(p_cuenta = any (public.current_user_account_ids()::uuid[]), false) then raise exception 'Esta cuenta no es tuya.' using errcode = '42501'; end if;
  return jsonb_build_object(
    'puede', coalesce(public._conta_crm_admin_de(p_cuenta), false),
    'encendida_desde', (select creada_at from public.conta_msnotifica_direccion where account_id = p_cuenta and anulada_at is null),
    'recibidas', (select count(*) from public.conta_msnotifica_entrada where account_id = p_cuenta),
    'ultima_at', (select max(ultima_at) from public.conta_msnotifica_entrada where account_id = p_cuenta));
end $$;

create or replace function public.conta_msnotifica_apagar(p_cuenta uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not coalesce(public._conta_crm_admin_de(p_cuenta), false) then
    raise exception 'Solo quien cambia los ajustes del despacho apaga MsNotifica.' using errcode = '42501';
  end if;
  update public.conta_msnotifica_direccion set anulada_at = now() where account_id = p_cuenta and anulada_at is null;
  return found;
end $$;

revoke all on function public.conta_msnotifica_direccion_crear(uuid), public.conta_msnotifica_estado(uuid), public.conta_msnotifica_apagar(uuid) from public, anon;
grant execute on function public.conta_msnotifica_direccion_crear(uuid), public.conta_msnotifica_estado(uuid), public.conta_msnotifica_apagar(uuid) to authenticated;
revoke all on function public._conta_msnotifica_cliente(uuid, text[]), public._conta_msnotifica_clave_nombre(text), public._conta_msnotifica_cliente_nombre(uuid, text),
  public._conta_msnotifica_colgar(uuid, uuid, jsonb), public._conta_msnotifica_fecha(text) from public, anon, authenticated;
revoke all on function public.conta_msnotifica_apuntar(uuid, text, jsonb, text[], jsonb, text[]) from public, anon, authenticated;
grant execute on function public._conta_msnotifica_cliente(uuid, text[]), public._conta_msnotifica_clave_nombre(text), public._conta_msnotifica_cliente_nombre(uuid, text),
  public._conta_msnotifica_colgar(uuid, uuid, jsonb), public._conta_msnotifica_fecha(text) to service_role;
grant execute on function public.conta_msnotifica_apuntar(uuid, text, jsonb, text[], jsonb, text[]) to service_role;

do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
