-- supabase/migrations/20261217T1630_2kf1vh_drive_gastos.sql
--
-- DRV1 · LA CARPETA DE DRIVE DE CADA EMPRESA (Julio, 17/12 16:08: «crear un proceso para que lea y lo suba
-- constantemente, no solo hoy»). Una carpeta de Google Drive por empresa; cada 15 minutos la función
-- conta-drive-gastos la recorre (con sus subcarpetas) y lo nuevo entra por la MISMA puerta que el correo de
-- entrada: el bucket receipt-uploads, la bandeja (document_inbox, como una llegada por correo de «Google Drive»),
-- la lectura de ocr-albaran en modo factura y conta_factura_desde_lectura, que la deja «en revisión» como
-- cualquier otra. Nada se apunta solo.
--
-- Por qué como una llegada por correo y no con un canal nuevo: así la tratan igual todos los que ya miran lo que
-- llega por correo (los avisos del 303 y del 111 de «recibidas por correo sin apuntar», la lista de recibidas, su
-- canal en supplier_invoice.arrival_channel) sin cambiar ninguna regla ni función de las que ya están. Se distingue
-- por su email_id («drive:<id del fichero>»), su remitente («Google Drive») y su historia («desde la carpeta de Drive»).
--
--   · Leer Drive: una cuenta de servicio de Google (secreto GOOGLE_DRIVE_LECTOR). Solo ve las carpetas que se
--     compartan con ella, y solo como lectora. Sumied no escribe nunca en Drive.
--   · Interruptor por carpeta, APAGADO de serie (activa = false): solo un administrador o un encargado lo enciende.
--   · «Desde» por carpeta: un fichero subido a Drive antes de esa fecha no se baja; una factura fechada antes
--     no se apunta (queda «descartado» en la bandeja, con su porqué). Anny: desde el 01/11/2026.
--   · Nunca dos veces: (1) cada fichero de Drive por su id y su md5 (conta_drive_fichero); (2) el mismo contenido
--     por su huella sha256, venga por donde venga (como la puerta); (3) la misma factura por proveedor, número,
--     fecha y total (supplier_invoice_repetida, dentro de conta_factura_desde_lectura).
--   · Una factura de un mes bloqueado (fiscal_period_lock sin reabrir: trimestre presentado, migrado o cerrado a
--     mano) entra en revisión como todas, con una nota en su historia que lo dice. Nunca se valida sola.
--   · Cada pasada queda apuntada (conta_drive_pasada) y la Puerta enseña la última, con lo que trajo.
--
-- Solo AÑADE: tres tablas nuevas, funciones nuevas y un reloj de pg_cron nuevo. No cambia ninguna regla, función ni
-- fila de lo que existe. Nada en el camino del pedido. No lee nada al aplicarse (no hay carpetas y nacen apagadas).

-- 1 · Las carpetas ------------------------------------------------------------------------------------------------------------
create table if not exists public.conta_drive_carpeta (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  folder_id text not null check (folder_id ~ '^[A-Za-z0-9_-]{10,100}$'),
  nombre text,
  desde date not null,
  activa boolean not null default false,
  creada_at timestamptz not null default now(),
  creada_por text,
  cambiada_at timestamptz not null default now(),
  cambiada_por text,
  ultima_pasada_at timestamptz,
  ultimo_texto text,
  ultimo_fallo text,
  pasando_at timestamptz,
  unique (company_id, folder_id)
);
comment on table public.conta_drive_carpeta is
  'DRV1 · Carpeta de Google Drive de una empresa: conta-drive-gastos la recorre cada 15 min y lo nuevo entra por la puerta (canal drive). Nace apagada.';
alter table public.conta_drive_carpeta enable row level security;
-- Sin políticas: se lee y se escribe por las funciones de abajo (y la edge, con la clave de servicio).

-- 2 · Cada fichero visto -------------------------------------------------------------------------------------------------------
create table if not exists public.conta_drive_fichero (
  id uuid primary key default gen_random_uuid(),
  carpeta_id uuid not null references public.conta_drive_carpeta(id) on delete cascade,
  account_id uuid not null,
  company_id uuid not null,
  drive_id text not null,
  md5 text not null default '',
  nombre text,
  ruta text,
  creado_en_drive timestamptz,
  inbox_id uuid references public.document_inbox(id) on delete set null,
  estado text not null check (estado in ('factura', 'repetida', 'repetido', 'fuera', 'no_es_factura', 'error', 'antiguo', 'no_se_lee')),
  texto text,
  intentos integer not null default 1,
  visto_at timestamptz not null default now(),
  unique (carpeta_id, drive_id, md5)
);
comment on table public.conta_drive_fichero is
  'DRV1 · Un fichero de Drive ya visto (por su id y su md5: si se cambia el fichero, se vuelve a mirar). «error» se reintenta en las pasadas siguientes hasta 3 intentos.';
alter table public.conta_drive_fichero enable row level security;
create index if not exists conta_drive_fichero_carpeta on public.conta_drive_fichero (carpeta_id, visto_at desc);

-- 3 · Cada pasada --------------------------------------------------------------------------------------------------------------
create table if not exists public.conta_drive_pasada (
  id uuid primary key default gen_random_uuid(),
  carpeta_id uuid not null references public.conta_drive_carpeta(id) on delete cascade,
  por text not null check (por in ('reloj', 'persona')),
  empezada_at timestamptz not null default now(),
  acabada_at timestamptz,
  en_drive integer, nuevos integer, facturas integer, repetidas integer, fuera integer, otros integer, fallos integer, quedan integer,
  texto text,
  fallo text
);
alter table public.conta_drive_pasada enable row level security;
create index if not exists conta_drive_pasada_carpeta on public.conta_drive_pasada (carpeta_id, empezada_at desc);

-- 4 · Lo que ve una persona: las carpetas de la empresa con su última pasada ------------------------------------------------
create or replace function public.conta_drive_carpetas(p_company uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_acc uuid;
begin
  select account_id into v_acc from public.company where id = p_company;
  if v_acc is null or not public.current_user_is_admin_or_manager_of(v_acc) then
    raise exception 'Solo un administrador o un encargado de la cuenta.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', c.id, 'folder_id', c.folder_id, 'nombre', c.nombre, 'desde', c.desde, 'activa', c.activa,
      'ultima_pasada_at', c.ultima_pasada_at, 'ultimo_texto', c.ultimo_texto, 'ultimo_fallo', c.ultimo_fallo,
      'facturas', (select count(*) from public.conta_drive_fichero f where f.carpeta_id = c.id and f.estado = 'factura'),
      'vistos', (select count(*) from public.conta_drive_fichero f where f.carpeta_id = c.id)
    ) order by c.creada_at)
      from public.conta_drive_carpeta c where c.company_id = p_company), '[]'::jsonb);
end $$;
revoke all on function public.conta_drive_carpetas(uuid) from public, anon;
grant execute on function public.conta_drive_carpetas(uuid) to authenticated, service_role;

-- 5 · Apuntar una carpeta, encenderla o apagarla -------------------------------------------------------------------------------
create or replace function public.conta_drive_carpeta_guardar(p_company uuid, p_folder_id text, p_nombre text, p_desde date,
                                                              p_activa boolean, p_quien_nombre text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_acc uuid; v_id uuid; v_ya boolean;
begin
  select account_id into v_acc from public.company where id = p_company;
  if v_acc is null or not public.current_user_is_admin_or_manager_of(v_acc) then
    raise exception 'Solo un administrador o un encargado de la cuenta.' using errcode = '42501';
  end if;
  if p_folder_id is null or p_folder_id !~ '^[A-Za-z0-9_-]{10,100}$' then
    raise exception 'Eso no es el enlace de una carpeta de Drive.' using errcode = '22023';
  end if;
  if p_desde is null then raise exception 'Falta desde qué fecha se cargan las facturas.' using errcode = '22023'; end if;
  select id into v_id from public.conta_drive_carpeta where company_id = p_company and folder_id = p_folder_id;
  v_ya := v_id is not null;
  if v_ya then
    update public.conta_drive_carpeta set nombre = coalesce(nullif(trim(p_nombre), ''), nombre), desde = p_desde,
           activa = coalesce(p_activa, activa), cambiada_at = now(), cambiada_por = p_quien_nombre
     where id = v_id;
  else
    insert into public.conta_drive_carpeta (account_id, company_id, folder_id, nombre, desde, activa, creada_por, cambiada_por)
    values (v_acc, p_company, p_folder_id, nullif(trim(p_nombre), ''), p_desde, coalesce(p_activa, false), p_quien_nombre, p_quien_nombre)
    returning id into v_id;
  end if;
  return jsonb_build_object('id', v_id, 'ya_estaba', v_ya,
    'texto', case when coalesce(p_activa, false) then 'Carpeta encendida: la leo cada 15 minutos, con las facturas desde el ' || to_char(p_desde, 'DD/MM/YYYY') || '.'
                  else 'Carpeta guardada y apagada: no se lee hasta que la enciendas.' end);
end $$;
revoke all on function public.conta_drive_carpeta_guardar(uuid, text, text, date, boolean, text) from public, anon;
grant execute on function public.conta_drive_carpeta_guardar(uuid, text, text, date, boolean, text) to authenticated, service_role;

-- 6 · Para la edge: ¿puede esta persona pasar esta carpeta ahora? (se llama con el token de la persona) ---------------------
create or replace function public.conta_drive_puede_pasar(p_carpeta uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.conta_drive_carpeta c where c.id = p_carpeta and public.current_user_is_admin_or_manager_of(c.account_id))
$$;
revoke all on function public.conta_drive_puede_pasar(uuid) from public, anon;
grant execute on function public.conta_drive_puede_pasar(uuid) to authenticated, service_role;

-- 7 · La llegada desde Drive: como conta_entrada_llegada (misma huella, mismo registro), con su remitente y su texto --------
create or replace function public._conta_drive_llegada(p_carpeta uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_c public.conta_drive_carpeta; v_id uuid; v_ya uuid;
begin
  select * into v_c from public.conta_drive_carpeta where id = p_carpeta;
  if v_c.id is null then raise exception 'Esa carpeta no está.' using errcode = 'P0002'; end if;
  if p->>'sha256' is null or p->>'ruta' is null then raise exception 'Falta el fichero.' using errcode = '22023'; end if;
  select id into v_ya from public.document_inbox
   where account_id = v_c.account_id and sha256 = p->>'sha256' and status <> 'descartado' limit 1;
  if v_ya is not null then
    return jsonb_build_object('id', v_ya, 'ya_estaba', true, 'estado', (select status from public.document_inbox where id = v_ya));
  end if;
  insert into public.document_inbox (account_id, company_id, channel, status, email_id, email_to, email_from, email_subject, email_received_at,
                                     file_path, file_name, mime_type, size_bytes, sha256)
  values (v_c.account_id, v_c.company_id, 'correo', 'recibido', 'drive:' || (p->>'drive_id'),
          left('Carpeta de Drive' || coalesce(' «' || v_c.nombre || '»', ''), 300), 'Google Drive',
          left(concat_ws(' / ', nullif(p->>'ruta_drive', ''), p->>'nombre'), 500), coalesce(nullif(p->>'creado', '')::timestamptz, now()),
          p->>'ruta', p->>'nombre', p->>'tipo', nullif(p->>'bytes', '')::int, p->>'sha256')
  returning id into v_id;
  insert into public.document_activity (account_id, company_id, inbox_id, actor, action, text, detail)
  values (v_c.account_id, v_c.company_id, v_id, 'folvy', 'recibida',
          'Ha llegado ' || coalesce(p->>'nombre', 'un documento') || ' desde la carpeta de Drive' ||
          coalesce(' «' || v_c.nombre || '»', '') || '.',
          jsonb_build_object('drive_id', p->>'drive_id', 'carpeta', coalesce(p->>'ruta_drive', '')));
  return jsonb_build_object('id', v_id, 'ya_estaba', false);
end $$;
revoke all on function public._conta_drive_llegada(uuid, jsonb) from public, anon, authenticated;
grant execute on function public._conta_drive_llegada(uuid, jsonb) to service_role;

-- 8 · De la lectura a la factura, con la fecha «desde» y el aviso de mes bloqueado ------------------------------------------
create or replace function public._conta_drive_factura_desde_lectura(p_carpeta uuid, p_inbox uuid, p_session uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_c public.conta_drive_carpeta; v_in public.document_inbox; v_fecha date; v_r jsonb; v_raw text;
begin
  select * into v_c from public.conta_drive_carpeta where id = p_carpeta;
  select * into v_in from public.document_inbox where id = p_inbox;
  if v_c.id is null or v_in.id is null or v_in.company_id is distinct from v_c.company_id then
    raise exception 'Esa llegada no es de esa carpeta.' using errcode = 'P0002';
  end if;
  select s.validation->'factura'->'factura'->>'fecha' into v_raw
    from public.goods_receipt_ai_session s where s.id = p_session and s.account_id = v_in.account_id;
  v_fecha := case when v_raw ~ '^\d{4}-\d{2}-\d{2}$' then v_raw::date end;
  if v_fecha is not null and v_fecha < v_c.desde then
    update public.document_inbox set status = 'descartado', ai_session_id = p_session, updated_at = now(),
           reason = 'Factura del ' || to_char(v_fecha, 'DD/MM/YYYY') || ': anterior al ' || to_char(v_c.desde, 'DD/MM/YYYY') ||
                    ', la fecha desde la que se cargan las facturas de esta carpeta. No se apunta.'
     where id = p_inbox;
    insert into public.document_activity (account_id, company_id, inbox_id, actor, action, text, detail)
    values (v_in.account_id, v_in.company_id, p_inbox, 'folvy', 'descartada',
            'No se apunta: es del ' || to_char(v_fecha, 'DD/MM/YYYY') || ' y esta carpeta carga desde el ' || to_char(v_c.desde, 'DD/MM/YYYY') || '.',
            jsonb_build_object('fecha', v_fecha, 'desde', v_c.desde));
    return jsonb_build_object('estado', 'fuera', 'texto', 'Es del ' || to_char(v_fecha, 'DD/MM/YYYY') || ', anterior al ' || to_char(v_c.desde, 'DD/MM/YYYY') || ': no se apunta.');
  end if;
  v_r := public.conta_factura_desde_lectura(p_inbox, p_session);
  if v_fecha is not null and v_r->>'estado' = 'factura' and exists (
       select 1 from public.fiscal_period_lock l
        where l.company_id = v_c.company_id and l.month = date_trunc('month', v_fecha)::date and l.reopened_at is null) then
    insert into public.document_activity (account_id, company_id, inbox_id, supplier_invoice_id, actor, action, text, detail)
    values (v_in.account_id, v_in.company_id, p_inbox, (v_r->>'factura_id')::uuid, 'folvy', 'leida',
            'Ojo: es del ' || to_char(v_fecha, 'DD/MM/YYYY') || ', un mes ya bloqueado (trimestre presentado o cerrado). Queda en revisión: mírala antes de validarla.',
            jsonb_build_object('fecha', v_fecha, 'factura_id', v_r->>'factura_id'));
    v_r := v_r || jsonb_build_object('mes_bloqueado', true,
             'texto', coalesce(v_r->>'texto', '') || ' Es de un mes ya bloqueado: mírala antes de validarla.');
  end if;
  return v_r;
end $$;
revoke all on function public._conta_drive_factura_desde_lectura(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public._conta_drive_factura_desde_lectura(uuid, uuid, uuid) to service_role;

-- 9 · La pasada: tomarla (una a la vez por carpeta), apuntar cada fichero y acabarla ----------------------------------------
create or replace function public._conta_drive_tomar(p_carpeta uuid, p_por text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  -- Una pasada a la vez por carpeta; una que lleve más de 10 minutos se da por caída.
  update public.conta_drive_carpeta set pasando_at = now()
   where id = p_carpeta and (pasando_at is null or pasando_at < now() - interval '10 minutes')
  returning id into v_id;
  if v_id is null then return null; end if;
  insert into public.conta_drive_pasada (carpeta_id, por) values (p_carpeta, p_por) returning id into v_id;
  return v_id;
end $$;
revoke all on function public._conta_drive_tomar(uuid, text) from public, anon, authenticated;
grant execute on function public._conta_drive_tomar(uuid, text) to service_role;

create or replace function public._conta_drive_apuntar(p_carpeta uuid, p jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into public.conta_drive_fichero (carpeta_id, account_id, company_id, drive_id, md5, nombre, ruta, creado_en_drive, inbox_id, estado, texto)
  select c.id, c.account_id, c.company_id, p->>'drive_id', coalesce(p->>'md5', ''), p->>'nombre', left(p->>'ruta', 500),
         nullif(p->>'creado', '')::timestamptz, nullif(p->>'inbox_id', '')::uuid, p->>'estado', left(p->>'texto', 1000)
    from public.conta_drive_carpeta c where c.id = p_carpeta
  on conflict (carpeta_id, drive_id, md5) do update
     set inbox_id = coalesce(excluded.inbox_id, conta_drive_fichero.inbox_id), estado = excluded.estado, texto = excluded.texto,
         intentos = conta_drive_fichero.intentos + 1, visto_at = now();
end $$;
revoke all on function public._conta_drive_apuntar(uuid, jsonb) from public, anon, authenticated;
grant execute on function public._conta_drive_apuntar(uuid, jsonb) to service_role;

create or replace function public._conta_drive_acabar(p_pasada uuid, p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v_carpeta uuid;
begin
  update public.conta_drive_pasada set acabada_at = now(),
         en_drive = (p->>'en_drive')::int, nuevos = (p->>'nuevos')::int, facturas = (p->>'facturas')::int,
         repetidas = (p->>'repetidas')::int, fuera = (p->>'fuera')::int, otros = (p->>'otros')::int,
         fallos = (p->>'fallos')::int, quedan = (p->>'quedan')::int, texto = left(p->>'texto', 1000), fallo = left(p->>'fallo', 1000)
   where id = p_pasada returning carpeta_id into v_carpeta;
  update public.conta_drive_carpeta set pasando_at = null, ultima_pasada_at = now(),
         ultimo_texto = left(p->>'texto', 1000), ultimo_fallo = left(p->>'fallo', 1000)
   where id = v_carpeta;
end $$;
revoke all on function public._conta_drive_acabar(uuid, jsonb) from public, anon, authenticated;
grant execute on function public._conta_drive_acabar(uuid, jsonb) to service_role;

-- 10 · El reloj -----------------------------------------------------------------------------------------------------------------
create or replace function public._conta_drive_despertar() returns void
language plpgsql security definer set search_path = public as $$
declare v_secreto text;
begin
  if not exists (select 1 from public.conta_drive_carpeta where activa) then return; end if;
  select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'cron_secret';
  if v_secreto is null or to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') is null then
    raise warning 'DRV1 · sin cron_secret o sin pg_net: no se despierta conta-drive-gastos';
    return;
  end if;
  perform net.http_post(url := public._project_url() || '/functions/v1/conta-drive-gastos',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secreto),
    body := jsonb_build_object('accion', 'reloj'), timeout_milliseconds := 300000);
end $$;
revoke all on function public._conta_drive_despertar() from public, anon, authenticated;
grant execute on function public._conta_drive_despertar() to service_role;

do $$
begin
  if to_regclass('cron.job') is not null and exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-drive-gastos') then perform cron.unschedule('conta-drive-gastos'); end if;
    perform cron.schedule('conta-drive-gastos', '*/15 * * * *', $cron$select public._conta_drive_despertar()$cron$);
  end if;
end $$;
