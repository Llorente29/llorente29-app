-- supabase/migrations/20261217T2100_y9pfug_gdr1_drive_guardar.sql
--
-- GDR1 · GUARDAR EN DRIVE LO QUE MANDAN LOS CLIENTES (Julio, 17/12). Lo que un cliente reconocido manda por correo con
-- facturas (compra o venta) se copia a SU carpeta de Drive, «pase lo que pase con la tarea». Diseño:
-- /mnt/project-files/autonomos/drive_guardar/GDR_diseno.md.
--
--   · Escribir en Drive: OAuth de la cuenta del despacho (contacto@…), como el Gmail del CRM. El permiso que dura, al Vault
--     (drive_guardar:<cuenta>:renovacion). El lector de DRV1 (cuenta de servicio) sigue siendo de solo lectura.
--   · Carpeta de cada cliente (conta_drive_cliente): la ya apuntada; si no, una subcarpeta de CLIENTES con el NIF en el
--     nombre o el mismo nombre normalizado; solo si no hay ninguna, se CREA «CLIENTES/<NOMBRE> (<NIF>)» y se apunta,
--     con quién y cuándo (origen 'creada'). La carpeta madre CLIENTES es un ajuste de la cuenta (carpeta_madre_id).
--   · Lo guardado (conta_drive_guardado): único por (carpeta, sha256): el mismo PDF reenviado se copia una vez. Es
--     también la cola de lo que llega por WhatsApp: conta_drive_guardar(...) encola desde otra función.
--   · Los correos ya revisados (conta_drive_mensaje): cada mensaje se mira una sola vez.
--   · Si el contenido copiado ya entró en la bandeja (document_inbox.sha256), se apunta en conta_drive_fichero como visto
--     y el lector de DRV1 no lo baja otra vez.
--
-- Solo AÑADE: cuatro tablas, funciones nuevas y un reloj nuevo (cada 5 min). No cambia nada de lo que existe. Nada en el
-- camino del pedido. La conexión nace sin conectar y apagada: no copia nada hasta que alguien la conecte y la encienda.

-- 1 · La conexión de Drive de la cuenta ------------------------------------------------------------------------------------
create table if not exists public.conta_drive_conexion (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null unique references public.accounts(id) on delete cascade,
  correo text,
  estado text not null default 'sin_conectar' check (estado in ('sin_conectar', 'conectada', 'reconectar')),
  motivo text,
  estado_oauth_huella text,
  estado_oauth_at timestamptz,
  vuelta text,
  carpeta_madre_id text check (carpeta_madre_id is null or carpeta_madre_id ~ '^[A-Za-z0-9_-]{10,100}$'),
  carpeta_madre_nombre text,
  activa boolean not null default false,
  guardar_desde timestamptz not null default now(),
  conectado_at timestamptz,
  ultima_pasada_at timestamptz,
  ultimo_texto text,
  ultimo_fallo text,
  pasando_at timestamptz,
  cambiada_at timestamptz not null default now(),
  cambiada_por text
);
comment on table public.conta_drive_conexion is
  'GDR1 · Drive de la cuenta con permiso de escritura (OAuth del despacho). Nace sin conectar y apagada. guardar_desde: los correos anteriores no se copian.';
alter table public.conta_drive_conexion enable row level security;

-- 2 · La carpeta de cada cliente --------------------------------------------------------------------------------------------
create table if not exists public.conta_drive_cliente (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  party_id uuid not null references public.party(id) on delete cascade,
  folder_id text not null check (folder_id ~ '^[A-Za-z0-9_-]{10,100}$'),
  nombre text,
  origen text not null check (origen in ('apuntada', 'nif', 'nombre', 'creada')),
  activa boolean not null default true,
  desde date,
  creada_at timestamptz not null default now(),
  creada_por text not null default 'Sumied',
  unique (account_id, party_id)
);
comment on table public.conta_drive_cliente is
  'GDR1 · Carpeta de Drive de un cliente. origen: apuntada (la había), nif o nombre (hallada en CLIENTES) o creada (la creó Sumied: queda quién y cuándo).';
alter table public.conta_drive_cliente enable row level security;
create index if not exists conta_drive_cliente_carpeta on public.conta_drive_cliente (account_id, folder_id);

-- 3 · Lo guardado (y la cola de lo que llega por WhatsApp) ---------------------------------------------------------------------
create table if not exists public.conta_drive_guardado (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  party_id uuid not null references public.party(id) on delete cascade,
  origen text not null check (origen in ('correo', 'whatsapp')),
  mensaje_id uuid,
  nombre text not null,
  tipo text,
  bytes integer,
  sha256 text,
  ruta_storage text,
  estado text not null default 'pendiente' check (estado in ('pendiente', 'guardado', 'repetido', 'saltado', 'error')),
  motivo text,
  intentos integer not null default 0,
  folder_id text,
  drive_id text,
  ruta_drive text,
  creado_at timestamptz not null default now(),
  guardado_at timestamptz
);
comment on table public.conta_drive_guardado is
  'GDR1 · Cada fichero de un cliente copiado (o por copiar) a su carpeta de Drive. Único por (carpeta, sha256) mientras esté guardado.';
alter table public.conta_drive_guardado enable row level security;
create unique index if not exists conta_drive_guardado_unico on public.conta_drive_guardado (folder_id, sha256) where estado = 'guardado';
create unique index if not exists conta_drive_guardado_cola on public.conta_drive_guardado (account_id, party_id, sha256) where estado = 'pendiente' and sha256 is not null;
create index if not exists conta_drive_guardado_pend on public.conta_drive_guardado (account_id, creado_at) where estado in ('pendiente', 'error');

-- 4 · Los correos ya revisados --------------------------------------------------------------------------------------------------
create table if not exists public.conta_drive_mensaje (
  mensaje_id uuid primary key references public.conta_crm_canal_mensaje(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  resultado text not null check (resultado in ('hecho', 'sin_adjuntos', 'sin_cliente', 'error')),
  guardados integer not null default 0,
  intentos integer not null default 1,
  visto_at timestamptz not null default now()
);
alter table public.conta_drive_mensaje enable row level security;

-- 5 · Encolar un fichero (la pieza común: la usará WhatsApp desde la cuenta B) --------------------------------------------------
-- Siempre dentro de la cuenta (regla 9). p_ruta_storage: ruta del fichero en el bucket receipt-uploads.
create or replace function public.conta_drive_guardar(p_cuenta uuid, p_party uuid, p_origen text, p_ruta_storage text,
                                                       p_nombre text, p_tipo text, p_sha256 text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_ya uuid;
begin
  if p_origen not in ('correo', 'whatsapp') then raise exception 'Origen que no vale: %.', p_origen using errcode = '22023'; end if;
  if coalesce(btrim(p_ruta_storage), '') = '' or coalesce(btrim(p_nombre), '') = '' then
    raise exception 'Falta el fichero.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.party where id = p_party and account_id = p_cuenta) then
    raise exception 'Ese cliente no es de esta cuenta.' using errcode = 'P0002';
  end if;
  if p_sha256 is not null then
    select id into v_ya from public.conta_drive_guardado
     where account_id = p_cuenta and party_id = p_party and sha256 = p_sha256 and estado in ('pendiente', 'guardado') limit 1;
    if v_ya is not null then return jsonb_build_object('id', v_ya, 'ya_estaba', true); end if;
  end if;
  insert into public.conta_drive_guardado (account_id, party_id, origen, nombre, tipo, sha256, ruta_storage)
  values (p_cuenta, p_party, p_origen, left(p_nombre, 300), p_tipo, p_sha256, p_ruta_storage) returning id into v_id;
  return jsonb_build_object('id', v_id, 'ya_estaba', false);
end $$;
revoke all on function public.conta_drive_guardar(uuid, uuid, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.conta_drive_guardar(uuid, uuid, text, text, text, text, text) to service_role;

-- 6 · El permiso de Drive en el Vault (solo el servidor) ------------------------------------------------------------------------
create or replace function public._conta_drive_secreto(p_cuenta uuid) returns text
language plpgsql stable security definer set search_path = public, vault as $$
declare v text;
begin
  select decrypted_secret into v from vault.decrypted_secrets where name = 'drive_guardar:' || p_cuenta::text || ':renovacion';
  return v;
end $$;

create or replace function public._conta_drive_conectado(p_cuenta uuid, p_correo text, p_renovacion text) returns void
language plpgsql security definer set search_path = public, vault as $$
declare v_nombre text := 'drive_guardar:' || p_cuenta::text || ':renovacion'; v_id uuid;
begin
  if nullif(btrim(coalesce(p_renovacion, '')), '') is null then raise exception 'Falta el permiso de Google.' using errcode = '22023'; end if;
  select id into v_id from vault.secrets where name = v_nombre;
  if v_id is null then perform vault.create_secret(p_renovacion, v_nombre, 'GDR1 · Drive del despacho (escribir en las carpetas de clientes)');
  else perform vault.update_secret(v_id, p_renovacion, v_nombre, 'GDR1 · Drive del despacho (escribir en las carpetas de clientes)'); end if;
  update public.conta_drive_conexion
     set estado = 'conectada', correo = lower(btrim(p_correo)), motivo = null, estado_oauth_huella = null, estado_oauth_at = null,
         ultimo_fallo = null, conectado_at = now(), cambiada_at = now()
   where account_id = p_cuenta;
end $$;

create or replace function public._conta_drive_quitar(p_cuenta uuid, p_estado text, p_motivo text default null) returns void
language plpgsql security definer set search_path = public, vault as $$
begin
  if p_estado not in ('sin_conectar', 'reconectar') then raise exception 'Estado que no vale: %.', p_estado using errcode = '22023'; end if;
  delete from vault.secrets where name = 'drive_guardar:' || p_cuenta::text || ':renovacion';
  update public.conta_drive_conexion set estado = p_estado, motivo = left(p_motivo, 500), estado_oauth_huella = null,
         estado_oauth_at = null, cambiada_at = now() where account_id = p_cuenta;
end $$;
revoke all on function public._conta_drive_secreto(uuid), public._conta_drive_conectado(uuid, text, text), public._conta_drive_quitar(uuid, text, text) from public, anon, authenticated;
grant execute on function public._conta_drive_secreto(uuid), public._conta_drive_conectado(uuid, text, text), public._conta_drive_quitar(uuid, text, text) to service_role;

-- 7 · Lo que ve una administradora o un encargado ------------------------------------------------------------------------------
create or replace function public.conta_drive_conexion_estado(p_cuenta uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.current_user_is_admin_or_manager_of(p_cuenta) then
    raise exception 'Solo un administrador o un encargado de la cuenta.' using errcode = '42501';
  end if;
  return coalesce((select jsonb_build_object(
      'estado', c.estado, 'correo', c.correo, 'motivo', c.motivo, 'activa', c.activa, 'carpeta_madre_id', c.carpeta_madre_id,
      'carpeta_madre_nombre', c.carpeta_madre_nombre, 'guardar_desde', c.guardar_desde, 'ultima_pasada_at', c.ultima_pasada_at,
      'ultimo_texto', c.ultimo_texto, 'ultimo_fallo', c.ultimo_fallo,
      'guardados', (select count(*) from public.conta_drive_guardado g where g.account_id = c.account_id and g.estado = 'guardado'),
      'pendientes', (select count(*) from public.conta_drive_guardado g where g.account_id = c.account_id and g.estado in ('pendiente', 'error')),
      'carpetas_creadas', (select count(*) from public.conta_drive_cliente d where d.account_id = c.account_id and d.origen = 'creada'))
    from public.conta_drive_conexion c where c.account_id = p_cuenta),
    jsonb_build_object('estado', 'sin_conectar', 'activa', false));
end $$;
revoke all on function public.conta_drive_conexion_estado(uuid) from public, anon;
grant execute on function public.conta_drive_conexion_estado(uuid) to authenticated, service_role;

-- Ajustes: la carpeta madre CLIENTES (su enlace o id) y el interruptor. Solo administrador o encargado.
create or replace function public.conta_drive_conexion_ajustar(p_cuenta uuid, p_carpeta_madre text, p_nombre text, p_activa boolean,
                                                               p_quien_nombre text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.current_user_is_admin_or_manager_of(p_cuenta) then
    raise exception 'Solo un administrador o un encargado de la cuenta.' using errcode = '42501';
  end if;
  if p_carpeta_madre is not null and p_carpeta_madre !~ '^[A-Za-z0-9_-]{10,100}$' then
    raise exception 'Eso no es el id de una carpeta de Drive.' using errcode = '22023';
  end if;
  insert into public.conta_drive_conexion (account_id, carpeta_madre_id, carpeta_madre_nombre, activa, cambiada_por)
  values (p_cuenta, p_carpeta_madre, nullif(btrim(p_nombre), ''), coalesce(p_activa, false), p_quien_nombre)
  on conflict (account_id) do update set
    carpeta_madre_id = coalesce(excluded.carpeta_madre_id, conta_drive_conexion.carpeta_madre_id),
    carpeta_madre_nombre = case when excluded.carpeta_madre_id is not null then excluded.carpeta_madre_nombre else conta_drive_conexion.carpeta_madre_nombre end,
    activa = case when p_activa is null then conta_drive_conexion.activa else p_activa end,
    -- Al encender por primera vez, lo anterior a ese momento no se copia.
    guardar_desde = case when p_activa is true and not conta_drive_conexion.activa then now() else conta_drive_conexion.guardar_desde end,
    cambiada_at = now(), cambiada_por = p_quien_nombre;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.conta_drive_conexion_ajustar(uuid, text, text, boolean, text) from public, anon;
grant execute on function public.conta_drive_conexion_ajustar(uuid, text, text, boolean, text) to authenticated, service_role;

-- Para la edge, con el token de la persona.
create or replace function public.conta_drive_puede_ajustar(p_cuenta uuid) returns boolean
language sql stable security definer set search_path = public as $$ select public.current_user_is_admin_or_manager_of(p_cuenta) $$;
revoke all on function public.conta_drive_puede_ajustar(uuid) from public, anon;
grant execute on function public.conta_drive_puede_ajustar(uuid) to authenticated, service_role;

-- 8 · Para la pasada (solo la clave de servicio) -------------------------------------------------------------------------------
-- Los correos de un cliente reconocido, con adjuntos, de un buzón compartido conectado, posteriores a guardar_desde y sin revisar.
create or replace function public._conta_drive_correos_pendientes(p_cuenta uuid, p_limite integer default 20) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by x.momento_at), '[]'::jsonb) from (
    select m.id as mensaje_id, m.buzon_id, m.gmail_id, m.momento_at, m.asunto,
           public._conta_crm_conversacion_cliente(m.conversacion_id) as party_id
      from public.conta_crm_canal_mensaje m
      join public.conta_crm_canal_buzon b on b.id = m.buzon_id and b.account_id = m.account_id
      join public.conta_drive_conexion c on c.account_id = m.account_id
     where m.account_id = p_cuenta and m.direccion = 'entrada' and m.adjuntos is true and m.gmail_id is not null
       and b.compartido is true and b.estado = 'conectada' and m.momento_at >= c.guardar_desde
       and not exists (select 1 from public.conta_drive_mensaje d where d.mensaje_id = m.id and (d.resultado <> 'error' or d.intentos >= 3))
     order by m.momento_at limit greatest(1, least(coalesce(p_limite, 20), 100))
  ) x
$$;

create or replace function public._conta_drive_mensaje_hecho(p_mensaje uuid, p_resultado text, p_guardados integer default 0) returns void
language sql security definer set search_path = public as $$
  insert into public.conta_drive_mensaje (mensaje_id, account_id, resultado, guardados)
  select m.id, m.account_id, p_resultado, coalesce(p_guardados, 0) from public.conta_crm_canal_mensaje m where m.id = p_mensaje
  on conflict (mensaje_id) do update set resultado = excluded.resultado, guardados = excluded.guardados,
    intentos = conta_drive_mensaje.intentos + 1, visto_at = now()
$$;

-- El cliente y su carpeta: nombre, NIF y carpeta apuntada (si la hay).
create or replace function public._conta_drive_cliente_de(p_cuenta uuid, p_party uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('party_id', p.id, 'nombre', p.name, 'nif', p.tax_id, 'folder_id', d.folder_id, 'activa', coalesce(d.activa, true))
    from public.party p left join public.conta_drive_cliente d on d.party_id = p.id and d.account_id = p.account_id
   where p.id = p_party and p.account_id = p_cuenta
$$;

-- Todas las carpetas ya apuntadas de la cuenta (para no apuntar dos clientes a la misma por error al buscar por nombre).
create or replace function public._conta_drive_cliente_apuntar(p_cuenta uuid, p_party uuid, p_folder text, p_nombre text, p_origen text, p_quien text default 'Sumied') returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.party where id = p_party and account_id = p_cuenta) then
    raise exception 'Ese cliente no es de esta cuenta.' using errcode = 'P0002';
  end if;
  insert into public.conta_drive_cliente (account_id, party_id, folder_id, nombre, origen, creada_por)
  values (p_cuenta, p_party, p_folder, left(p_nombre, 300), p_origen, coalesce(p_quien, 'Sumied'))
  on conflict (account_id, party_id) do nothing;
end $$;

-- Un fichero copiado: se apunta, y si su contenido ya estaba en la bandeja, el lector de DRV1 lo da por visto.
create or replace function public._conta_drive_guardado_apuntar(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid := (p->>'cuenta')::uuid; v_id uuid; v_ya uuid; v_carp record;
begin
  if p->>'sha256' is not null then
    select id into v_ya from public.conta_drive_guardado
     where folder_id = p->>'folder_id' and sha256 = p->>'sha256' and estado = 'guardado' limit 1;
    if v_ya is not null and p->>'id' is not null then
      update public.conta_drive_guardado set estado = 'repetido', motivo = 'Ya estaba guardado en la carpeta.', sha256 = p->>'sha256',
             folder_id = p->>'folder_id', guardado_at = now() where id = (p->>'id')::uuid and account_id = v_cuenta;
      return jsonb_build_object('estado', 'repetido');
    elsif v_ya is not null then
      insert into public.conta_drive_guardado (account_id, party_id, origen, mensaje_id, nombre, tipo, bytes, sha256, estado, motivo, folder_id, guardado_at)
      values (v_cuenta, (p->>'party')::uuid, p->>'origen', nullif(p->>'mensaje', '')::uuid, left(p->>'nombre', 300), p->>'tipo',
              nullif(p->>'bytes', '')::int, p->>'sha256', 'repetido', 'Ya estaba guardado en la carpeta.', p->>'folder_id', now());
      return jsonb_build_object('estado', 'repetido');
    end if;
  end if;
  if p->>'id' is not null then
    update public.conta_drive_guardado set estado = 'guardado', sha256 = coalesce(p->>'sha256', sha256), folder_id = p->>'folder_id', drive_id = p->>'drive_id', ruta_drive = p->>'ruta_drive',
           guardado_at = now(), motivo = null where id = (p->>'id')::uuid and account_id = v_cuenta returning id into v_id;
  end if;
  if v_id is null then
    insert into public.conta_drive_guardado (account_id, party_id, origen, mensaje_id, nombre, tipo, bytes, sha256, estado, folder_id, drive_id, ruta_drive, guardado_at)
    values (v_cuenta, (p->>'party')::uuid, p->>'origen', nullif(p->>'mensaje', '')::uuid, left(p->>'nombre', 300), p->>'tipo',
            nullif(p->>'bytes', '')::int, p->>'sha256', 'guardado', p->>'folder_id', p->>'drive_id', p->>'ruta_drive', now()) returning id into v_id;
  end if;
  -- Si ese contenido ya entró en la bandeja por otro lado, el lector de esa carpeta no lo baja otra vez (id + md5).
  if p->>'sha256' is not null and coalesce(p->>'drive_id', '') <> '' and exists (
       select 1 from public.document_inbox i where i.account_id = v_cuenta and i.sha256 = p->>'sha256' and i.status <> 'descartado') then
    for v_carp in select id, company_id, account_id from public.conta_drive_carpeta where account_id = v_cuenta and folder_id = p->>'folder_id' loop
      insert into public.conta_drive_fichero (carpeta_id, account_id, company_id, drive_id, md5, nombre, ruta, estado, texto)
      values (v_carp.id, v_carp.account_id, v_carp.company_id, p->>'drive_id', coalesce(p->>'md5', ''), left(p->>'nombre', 300),
              p->>'ruta_drive', 'repetido', 'Copiado por GDR1: ya estaba en la bandeja.')
      on conflict (carpeta_id, drive_id, md5) do nothing;
    end loop;
  end if;
  return jsonb_build_object('estado', 'guardado', 'id', v_id);
end $$;

-- Un fallo al guardar (la cola de WhatsApp y los reintentos).
create or replace function public._conta_drive_guardado_fallo(p_id uuid, p_motivo text) returns void
language sql security definer set search_path = public as $$
  update public.conta_drive_guardado set intentos = intentos + 1, motivo = left(p_motivo, 500),
         estado = case when intentos + 1 >= 3 then 'error' else 'pendiente' end where id = p_id
$$;

-- Apuntar la pasada (con un candado de 10 minutos para que no se pisen dos).
create or replace function public._conta_drive_guardar_tomar(p_cuenta uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare v int;
begin
  update public.conta_drive_conexion set pasando_at = now()
   where account_id = p_cuenta and (pasando_at is null or pasando_at < now() - interval '10 minutes');
  get diagnostics v = row_count;
  return v = 1;
end $$;

create or replace function public._conta_drive_guardar_acabar(p_cuenta uuid, p_texto text, p_fallo text) returns void
language sql security definer set search_path = public as $$
  update public.conta_drive_conexion set pasando_at = null, ultima_pasada_at = now(), ultimo_texto = left(p_texto, 500), ultimo_fallo = left(p_fallo, 500)
   where account_id = p_cuenta
$$;
revoke all on function public._conta_drive_correos_pendientes(uuid, integer), public._conta_drive_mensaje_hecho(uuid, text, integer),
  public._conta_drive_cliente_de(uuid, uuid), public._conta_drive_cliente_apuntar(uuid, uuid, text, text, text, text),
  public._conta_drive_guardado_apuntar(jsonb), public._conta_drive_guardado_fallo(uuid, text),
  public._conta_drive_guardar_tomar(uuid), public._conta_drive_guardar_acabar(uuid, text, text) from public, anon, authenticated;
grant execute on function public._conta_drive_correos_pendientes(uuid, integer), public._conta_drive_mensaje_hecho(uuid, text, integer),
  public._conta_drive_cliente_de(uuid, uuid), public._conta_drive_cliente_apuntar(uuid, uuid, text, text, text, text),
  public._conta_drive_guardado_apuntar(jsonb), public._conta_drive_guardado_fallo(uuid, text),
  public._conta_drive_guardar_tomar(uuid), public._conta_drive_guardar_acabar(uuid, text, text) to service_role;

-- 9 · El reloj: cada 5 minutos, solo si hay una cuenta encendida ---------------------------------------------------------------
create or replace function public._conta_drive_guardar_despertar() returns void
language plpgsql security definer set search_path = public as $$
declare v_secreto text;
begin
  if not exists (select 1 from public.conta_drive_conexion where activa and estado = 'conectada') then return; end if;
  select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'cron_secret';
  if v_secreto is null or to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') is null then
    raise warning 'GDR1 · sin cron_secret o sin pg_net: no se despierta conta-drive-guardar';
    return;
  end if;
  perform net.http_post(url := public._project_url() || '/functions/v1/conta-drive-guardar',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secreto),
    body := jsonb_build_object('accion', 'reloj'), timeout_milliseconds := 300000);
end $$;
revoke all on function public._conta_drive_guardar_despertar() from public, anon, authenticated;
grant execute on function public._conta_drive_guardar_despertar() to service_role;

do $$
begin
  if to_regclass('cron.job') is not null and exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-drive-guardar') then perform cron.unschedule('conta-drive-guardar'); end if;
    perform cron.schedule('conta-drive-guardar', '*/5 * * * *', $cron$select public._conta_drive_guardar_despertar()$cron$);
  end if;
end $$;
