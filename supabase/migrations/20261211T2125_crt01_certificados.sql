-- supabase/migrations/20261211T2125_crt01_certificados.sql
--
-- CRT01 · Certificados y notificaciones, la base de la fase 1 (proyecto «CRM y Renta», Julio 11/12/2026; plan y
-- revisión en /mnt/project-files/certificados/). Módulo de Despacho, no del CRM: usa sus tareas (y con ellas sus
-- avisos). Multi-despacho: todo lo que cambia de un despacho a otro va en conta_cyn_ajuste.
-- Prefijo conta_cyn_ («certificados y notificaciones»): conta_cert_* ya es del almacén de certificados para presentar
-- impuestos (I01, tax_certificate, 20261122T0130), que esto no toca. conta_cert_abrir(token, persona) existe: con el
-- mismo nombre habría sido una sobrecarga (regla 2).
--
-- REGLA DE LA CASA: Sumied NUNCA guarda la clave privada, el fichero ni la contraseña de ningún certificado. Solo
-- apunta cuál es, de quién, cuándo caduca y dónde está. Ninguna tabla tiene dónde ponerlos, y los textos libres
-- rechazan un bloque PEM.
--
--   1. conta_cyn_ajuste          por despacho: avisos de caducidad (60 y 30 días), margen de la tarea, plazos para
--                                 contestar por tipo de notificación, qué servicios del catálogo son «vigilancia» y
--                                 «emisión y renovación» (el precio lo pone cada despacho en sus tarifas, como siempre:
--                                 se cobra en una línea aparte, conta_linea, que aquí solo se LEE).
--   2. conta_cyn_certificado     los certificados de cada cliente (party).
--   3. conta_cyn_apoderamiento   los apoderamientos del cliente al despacho: AEAT (GENERALNOT y otros), REA, Seguridad
--                                 Social, autorizado RED.
--   4. conta_cyn_notificacion    las notificaciones: hoy se dan de alta a mano; mañana las traerá el agente del
--                                 despacho (decisión de Julio 11/12: el certificado del despacho vive en un PC suyo).
--                                 NADA SE ABRE SOLO: «abrir» solo lo hace una persona (auth.uid()), y crea la tarea.
--   5. conta_cyn_aviso           los avisos de caducidad ya dados (uno por certificado y umbral).
--   6. Las funciones de las pantallas (ficha, caducidades, apoderamientos pendientes, bandeja) y las acciones.
--   7. pg_cron «conta-cyn-noche» cada día a las 05:10 UTC (06:10 de Madrid en invierno): avisos de caducidad y tarea de renovación, apoderamientos
--      caducados.
--
-- Solo añade: tablas y funciones conta_cyn_* nuevas y un trabajo de pg_cron. De lo común (party, conta_linea,
-- conta_servicio) solo lee, sin claves ajenas (no toma cierres sobre tablas de «Migrar Cegid»). Del CRM usa
-- conta_crm_tarea_crear. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261211T2125_crt01_certificados.down.sql

-- ── 0 · Texto libre sin claves ─────────────────────────────────────────────────────────────────────────────────────

create or replace function public._conta_cyn_texto_ok(p text) returns boolean language sql immutable as $$
  select p is null or (length(p) <= 1000 and p !~* '-----BEGIN [A-Z ]*(PRIVATE KEY|CERTIFICATE)')
$$;

-- ── 1 · Ajuste por despacho ────────────────────────────────────────────────────────────────────────────────────────

create table if not exists public.conta_cyn_ajuste (
  account_id            uuid primary key references public.accounts(id) on delete cascade,
  aviso_dias            integer[] not null default '{60,30}' check (cardinality(aviso_dias) between 1 and 5 and 0 < all (aviso_dias)),
  correo_un_dia         boolean not null default true,
  margen_dias           integer not null default 3 check (margen_dias between 0 and 30),
  -- Tipo de notificación → {dias, habiles}. Sumied lo propone al abrir; quien abre lo confirma o lo cambia.
  plazos                jsonb not null default '{"requerimiento": {"dias": 10, "habiles": true},
                                                  "propuesta_liquidacion": {"dias": 10, "habiles": true},
                                                  "inicio_comprobacion": {"dias": 10, "habiles": true},
                                                  "providencia_apremio": {"dias": 0, "habiles": false},
                                                  "embargo": {"dias": 0, "habiles": false},
                                                  "sancion": {"dias": 30, "habiles": true},
                                                  "liquidacion": {"dias": 30, "habiles": true},
                                                  "otra": {"dias": 10, "habiles": true}}'::jsonb
                        check (jsonb_typeof(plazos) = 'object'),
  servicios_vigilancia  uuid[] not null default '{}',
  servicios_emision     uuid[] not null default '{}',
  responsable_id        uuid,
  updated_at            timestamptz not null default now(),
  updated_by            uuid
);
comment on table public.conta_cyn_ajuste is
  'CRT01 · Certificados y notificaciones, por despacho: avisos de caducidad (días antes), correo al responsable cuando queda 1 día para abrir, margen de la tarea antes del fin del plazo, plazos para contestar por tipo, qué servicios del catálogo (conta_servicio) son vigilancia y emisión/renovación (se cobran como línea aparte) y quién recibe las tareas sin responsable.';

-- ── 2 · Certificados ───────────────────────────────────────────────────────────────────────────────────────────────

create table if not exists public.conta_cyn_certificado (
  id              uuid primary key default gen_random_uuid(),
  account_id      uuid not null references public.accounts(id) on delete cascade,
  party_id        uuid not null,
  tipo            text not null check (tipo in ('persona_fisica', 'representante_pj', 'representante_sin_personalidad',
                                                'representante_unico', 'sello', 'empleado_publico', 'otro')),
  titular_nombre  text not null check (length(trim(titular_nombre)) between 1 and 200),
  titular_nif     text check (titular_nif is null or length(titular_nif) <= 20),
  emisor          text not null default 'FNMT' check (length(trim(emisor)) between 1 and 80),
  emitido_el      date,
  caduca_el       date not null,
  donde           text not null default 'no_se' check (donde in ('cliente', 'despacho', 'custodio', 'no_se')),
  donde_detalle   text check (public._conta_cyn_texto_ok(donde_detalle)),
  nota            text check (public._conta_cyn_texto_ok(nota)),
  baja            text check (baja is null or baja in ('renovado', 'revocado', 'no_se_usa')),
  baja_at         timestamptz,
  sustituido_por  uuid references public.conta_cyn_certificado(id) on delete set null,
  creado_at       timestamptz not null default now(),
  creado_por      uuid,
  check (emitido_el is null or emitido_el <= caduca_el),
  check ((baja is null) = (baja_at is null))
);
create index if not exists conta_cyn_certificado_cliente_idx on public.conta_cyn_certificado (account_id, party_id);
create index if not exists conta_cyn_certificado_caduca_idx on public.conta_cyn_certificado (account_id, caduca_el) where baja is null;
comment on table public.conta_cyn_certificado is
  'CRT01 · Un certificado de un cliente: tipo, titular, emisor, caducidad y dónde está (lo tiene el cliente, en el despacho, en un custodio, no se sabe). NUNCA la clave, el fichero ni la contraseña. baja: renovado (sustituido_por), revocado o ya no se usa.';

-- ── 3 · Apoderamientos ─────────────────────────────────────────────────────────────────────────────────────────────

create table if not exists public.conta_cyn_apoderamiento (
  id          uuid primary key default gen_random_uuid(),
  account_id  uuid not null references public.accounts(id) on delete cascade,
  party_id    uuid not null,
  organismo   text not null check (organismo in ('aeat', 'rea', 'seg_social', 'otro')),
  para        text not null check (para in ('notificaciones', 'tramites', 'red', 'otro')),
  codigo      text check (codigo is null or length(codigo) <= 40),
  estado      text not null default 'vigente' check (estado in ('pedido', 'vigente', 'caducado', 'revocado', 'rechazado')),
  desde       date,
  hasta       date,
  pedido_at   timestamptz,
  pedido_por  uuid,
  nota        text check (public._conta_cyn_texto_ok(nota)),
  creado_at   timestamptz not null default now(),
  creado_por  uuid,
  check (hasta is null or desde is null or hasta >= desde)
);
create index if not exists conta_cyn_apoderamiento_cliente_idx on public.conta_cyn_apoderamiento (account_id, party_id);
comment on table public.conta_cyn_apoderamiento is
  'CRT01 · Un apoderamiento del cliente al despacho. organismo: AEAT (GENERALNOT = recibir notificaciones), REA (el registro de apoderamientos de la Administración General del Estado: el resto de la DEHú), Seguridad Social. para: notificaciones, trámites, autorizado RED. Sin «hasta», no caduca.';

-- ── 4 · Notificaciones ─────────────────────────────────────────────────────────────────────────────────────────────

create table if not exists public.conta_cyn_notificacion (
  id               uuid primary key default gen_random_uuid(),
  account_id       uuid not null references public.accounts(id) on delete cascade,
  party_id         uuid not null,
  organismo        text not null check (length(trim(organismo)) between 1 and 200),
  via              text not null default 'dehu' check (via in ('dehu', 'seg_social', 'otra')),
  tipo             text not null default 'otra' check (length(tipo) between 1 and 60),
  asunto           text not null check (length(trim(asunto)) between 1 and 300),
  detalle          text check (public._conta_cyn_texto_ok(detalle)),
  referencia       text check (referencia is null or length(referencia) <= 120),
  puesta_at        timestamptz not null,
  -- Hasta cuándo se puede abrir: 10 días naturales desde la puesta a disposición (art. 43 de la Ley 39/2015).
  abrir_hasta      timestamptz not null,
  estado           text not null default 'sin_abrir' check (estado in ('sin_abrir', 'abierta', 'contestada', 'archivada')),
  abierta_at       timestamptz,
  abierta_por      uuid,
  plazo_hasta      date,
  plazo_origen     text check (plazo_origen is null or plazo_origen in ('leido', 'tabla', 'persona')),
  contestada_at    timestamptz,
  contestada_por   uuid,
  responsable_id   uuid,
  tarea_id         uuid references public.conta_crm_tarea(id) on delete set null,
  origen           text not null default 'manual' check (origen in ('manual', 'agente')),
  origen_ref       text check (origen_ref is null or length(origen_ref) <= 200),
  creado_at        timestamptz not null default now(),
  creado_por       uuid,
  -- Nada se abre solo: abierta (o después) siempre con quién y cuándo.
  check (estado = 'sin_abrir' or estado = 'archivada' or (abierta_at is not null and abierta_por is not null)),
  check (estado <> 'contestada' or contestada_at is not null),
  check (abrir_hasta >= puesta_at)
);
create unique index if not exists conta_cyn_notificacion_ref_idx on public.conta_cyn_notificacion (account_id, origen, origen_ref)
  where origen_ref is not null;
create index if not exists conta_cyn_notificacion_bandeja_idx on public.conta_cyn_notificacion (account_id, estado, abrir_hasta);
create index if not exists conta_cyn_notificacion_cliente_idx on public.conta_cyn_notificacion (account_id, party_id, puesta_at desc);
comment on table public.conta_cyn_notificacion is
  'CRT01 · Una notificación de un cliente. Entra a mano (fase 1) o por el agente del despacho (origen_ref: su id en la DEHú). abrir_hasta: 10 días naturales desde la puesta a disposición; pasado sin abrir, se dio por notificada (se ve, no se esconde). Abrirla la hace SIEMPRE una persona (conta_cyn_abrir): queda quién y cuándo, el plazo para contestar (leído del documento, de la tabla del despacho o puesto a mano) y la tarea del CRM.';

-- ── 5 · Avisos de caducidad dados ──────────────────────────────────────────────────────────────────────────────────

create table if not exists public.conta_cyn_aviso (
  certificado_id  uuid not null references public.conta_cyn_certificado(id) on delete cascade,
  umbral          integer not null,
  account_id      uuid not null references public.accounts(id) on delete cascade,
  tarea_id        uuid references public.conta_crm_tarea(id) on delete set null,
  creado_at       timestamptz not null default now(),
  primary key (certificado_id, umbral)
);
comment on table public.conta_cyn_aviso is 'CRT01 · Los avisos de caducidad ya dados: uno por certificado y umbral (60, 30… días antes).';

-- ── 6 · Permisos: cada despacho ve y cambia lo suyo ───────────────────────────────────────────────────────────────

do $$
declare t text;
begin
  foreach t in array array['conta_cyn_ajuste', 'conta_cyn_certificado', 'conta_cyn_apoderamiento',
                           'conta_cyn_notificacion', 'conta_cyn_aviso'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_ver', t);
    execute format('create policy %I on public.%I for select to authenticated using (account_id = any ((select public.current_user_account_ids())::uuid[]))', t || '_ver', t);
    execute format('drop policy if exists %I on public.%I', t || '_cambiar', t);
    execute format('create policy %I on public.%I for all to authenticated using (account_id = any ((select public.current_user_account_ids())::uuid[])) with check (account_id = any ((select public.current_user_account_ids())::uuid[]))', t || '_cambiar', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

-- ── 7 · Lo contratado: se LEE de las líneas del cliente (conta_linea), nunca se escribe ────────────────────────────

create or replace function public._conta_cyn_contratado(p_cuenta uuid)
returns table (party_id uuid, vigilancia boolean, emision boolean, vigilancia_desde date)
language sql stable security invoker set search_path = public as $$
  with a as (select coalesce(servicios_vigilancia, '{}') sv, coalesce(servicios_emision, '{}') se
               from public.conta_cyn_ajuste where account_id = p_cuenta),
       mes as (select date_trunc('month', (now() at time zone 'Europe/Madrid'))::date m)
  select l.party_id,
         bool_or(l.servicio_id = any (a.sv)), bool_or(l.servicio_id = any (a.se)),
         min(l.desde) filter (where l.servicio_id = any (a.sv))
    from public.conta_linea l, a, mes
   where l.account_id = p_cuenta
     and (l.servicio_id = any (a.sv) or l.servicio_id = any (a.se))
     and l.desde <= mes.m and (l.hasta is null or l.hasta >= mes.m)
   group by l.party_id
$$;

-- El estado que se enseña: la que pasó de su fecha sin abrir se dio por notificada («caducada»), sin escribir nada.
create or replace function public._conta_cyn_estado(p_estado text, p_abrir_hasta timestamptz) returns text
language sql stable as $$
  select case when p_estado = 'sin_abrir' and p_abrir_hasta < now() then 'caducada' else p_estado end
$$;

-- Sumar días hábiles (lunes a viernes; los festivos los ajusta quien abre).
create or replace function public._conta_cyn_sumar_dias(p_desde date, p_dias integer, p_habiles boolean) returns date
language plpgsql immutable as $$
declare d date := p_desde; n int := 0;
begin
  if not p_habiles then return p_desde + p_dias; end if;
  while n < p_dias loop
    d := d + 1;
    if extract(isodow from d) < 6 then n := n + 1; end if;
  end loop;
  return d;
end $$;

-- ── 8 · Lo que leen las pantallas ──────────────────────────────────────────────────────────────────────────────────

-- La pestaña «Certificados y notificaciones» de la ficha del cliente.
create or replace function public.conta_cyn_ficha(p_cuenta uuid, p_party uuid) returns jsonb
language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    'certificados', coalesce((select jsonb_agg(to_jsonb(c) || jsonb_build_object('quedan', c.caduca_el - (now() at time zone 'Europe/Madrid')::date)
                                               order by c.baja nulls first, c.caduca_el)
                                from public.conta_cyn_certificado c where c.account_id = p_cuenta and c.party_id = p_party), '[]'),
    'apoderamientos', coalesce((select jsonb_agg(to_jsonb(a) order by a.organismo, a.para)
                                  from public.conta_cyn_apoderamiento a where a.account_id = p_cuenta and a.party_id = p_party), '[]'),
    'servicio', coalesce((select to_jsonb(s) from public._conta_cyn_contratado(p_cuenta) s where s.party_id = p_party),
                         jsonb_build_object('vigilancia', false, 'emision', false)),
    'notificaciones', coalesce((select jsonb_agg(to_jsonb(n) || jsonb_build_object('estado_ver', public._conta_cyn_estado(n.estado, n.abrir_hasta))
                                                 order by n.puesta_at desc)
                                  from (select * from public.conta_cyn_notificacion
                                         where account_id = p_cuenta and party_id = p_party order by puesta_at desc limit 20) n), '[]'));
$$;

-- Certificados que caducan: los de los próximos p_dias y TODOS los ya caducados sin dar de baja (no se esconden).
create or replace function public.conta_cyn_caducidades(p_cuenta uuid, p_dias integer default 90)
returns table (id uuid, party_id uuid, cliente text, nif text, tipo text, titular_nombre text, caduca_el date, quedan integer,
               donde text, donde_detalle text, emision_contratada boolean, renovacion_tarea uuid, renovacion_estado text)
language sql stable security invoker set search_path = public as $$
  select c.id, c.party_id, p.name, p.tax_id, c.tipo, c.titular_nombre, c.caduca_el,
         c.caduca_el - (now() at time zone 'Europe/Madrid')::date, c.donde, c.donde_detalle,
         coalesce(s.emision, false), t.id, case when t.id is null then null else public._conta_crm_tarea_estado(t.estado, t.hecha_at, t.archivado_at) end
    from public.conta_cyn_certificado c
    left join public.party p on p.id = c.party_id
    left join public._conta_cyn_contratado(p_cuenta) s on s.party_id = c.party_id
    left join lateral (select av.tarea_id from public.conta_cyn_aviso av where av.certificado_id = c.id and av.tarea_id is not null
                        order by av.creado_at desc limit 1) a on true
    left join public.conta_crm_tarea t on t.id = a.tarea_id
   where c.account_id = p_cuenta and c.baja is null
     and c.caduca_el <= (now() at time zone 'Europe/Madrid')::date + p_dias
   order by c.caduca_el
$$;

-- Clientes con la vigilancia contratada que no tienen vigente el apoderamiento para recibir notificaciones.
create or replace function public.conta_cyn_apoderamientos_pendientes(p_cuenta uuid)
returns table (party_id uuid, cliente text, nif text, vigilancia_desde date, que_pasa text, pedido_at timestamptz)
language sql stable security invoker set search_path = public as $$
  with hoy as (select (now() at time zone 'Europe/Madrid')::date d),
  ap as (
    select a.party_id,
           bool_or(a.estado = 'vigente' and (a.hasta is null or a.hasta >= hoy.d)) vigente,
           max(a.hasta) filter (where a.estado in ('vigente', 'caducado') and a.hasta < hoy.d) caduco,
           max(a.pedido_at) filter (where a.estado = 'pedido') pedido
      from public.conta_cyn_apoderamiento a, hoy
     where a.account_id = p_cuenta and a.para = 'notificaciones' and a.organismo in ('aeat', 'rea')
     group by a.party_id)
  select s.party_id, p.name, p.tax_id, s.vigilancia_desde,
         case when ap.pedido is not null then 'pedido'
              when ap.caduco is not null then 'caduco:' || to_char(ap.caduco, 'DD/MM/YYYY')
              else 'nunca' end,
         ap.pedido
    from public._conta_cyn_contratado(p_cuenta) s
    left join ap on ap.party_id = s.party_id
    left join public.party p on p.id = s.party_id
   where s.vigilancia and not coalesce(ap.vigente, false)
   order by p.name
$$;

-- La bandeja del despacho: todas, con el estado que se enseña (la caducada sin abrir sale, en gris).
create or replace function public.conta_cyn_bandeja(p_cuenta uuid, p_desde timestamptz default now() - interval '90 days')
returns table (id uuid, party_id uuid, cliente text, nif text, organismo text, via text, tipo text, asunto text, referencia text,
               puesta_at timestamptz, abrir_hasta timestamptz, estado text, abierta_at timestamptz, abierta_por text,
               plazo_hasta date, responsable_id uuid, responsable text, tarea_id uuid, origen text)
language sql stable security invoker set search_path = public as $$
  select n.id, n.party_id, p.name, p.tax_id, n.organismo, n.via, n.tipo, n.asunto, n.referencia, n.puesta_at, n.abrir_hasta,
         public._conta_cyn_estado(n.estado, n.abrir_hasta), n.abierta_at,
         public._conta_crm_persona_nombre(n.account_id, n.abierta_por), n.plazo_hasta, n.responsable_id,
         public._conta_crm_persona_nombre(n.account_id, n.responsable_id), n.tarea_id, n.origen
    from public.conta_cyn_notificacion n
    left join public.party p on p.id = n.party_id
   where n.account_id = p_cuenta
     and (n.estado = 'sin_abrir' or n.puesta_at >= p_desde or (n.estado = 'abierta'))
   order by (n.estado = 'sin_abrir' and n.abrir_hasta >= now()) desc, n.abrir_hasta, n.puesta_at desc
$$;

-- ── 9 · Las acciones ───────────────────────────────────────────────────────────────────────────────────────────────

-- Alta de una notificación (a mano hoy; el agente, mañana, con origen «agente» y su referencia: no se duplica).
create or replace function public.conta_cyn_notificacion_alta(p_cuenta uuid, p_datos jsonb) returns uuid
language plpgsql security invoker set search_path = public as $$
declare v_id uuid; v_puesta timestamptz := coalesce(nullif(p_datos ->> 'puesta_at', '')::timestamptz, now());
        v_origen text := coalesce(nullif(p_datos ->> 'origen', ''), 'manual');
begin
  if nullif(p_datos ->> 'origen_ref', '') is not null then
    select id into v_id from public.conta_cyn_notificacion
     where account_id = p_cuenta and origen = v_origen and origen_ref = p_datos ->> 'origen_ref';
    if v_id is not null then return v_id; end if;
  end if;
  insert into public.conta_cyn_notificacion (account_id, party_id, organismo, via, tipo, asunto, detalle, referencia, puesta_at,
                                              abrir_hasta, responsable_id, origen, origen_ref, creado_por)
  values (p_cuenta, (p_datos ->> 'party_id')::uuid, p_datos ->> 'organismo', coalesce(nullif(p_datos ->> 'via', ''), 'dehu'),
          coalesce(nullif(p_datos ->> 'tipo', ''), 'otra'), p_datos ->> 'asunto', p_datos ->> 'detalle', p_datos ->> 'referencia',
          v_puesta, coalesce(nullif(p_datos ->> 'abrir_hasta', '')::timestamptz, v_puesta + interval '10 days'),
          coalesce(nullif(p_datos ->> 'responsable_id', '')::uuid,
                   (select responsable_id from public.conta_cyn_ajuste where account_id = p_cuenta)),
          v_origen, nullif(p_datos ->> 'origen_ref', ''), auth.uid())
  returning id into v_id;
  return v_id;
end $$;

-- El plazo que Sumied propone para contestar, desde hoy, según el tipo y la tabla del despacho.
create or replace function public.conta_cyn_plazo_propuesto(p_notificacion uuid) returns jsonb
language sql stable security invoker set search_path = public as $$
  select jsonb_build_object('dias', (x ->> 'dias')::int, 'habiles', (x ->> 'habiles')::boolean,
                            'hasta', public._conta_cyn_sumar_dias((now() at time zone 'Europe/Madrid')::date, (x ->> 'dias')::int, (x ->> 'habiles')::boolean))
    from public.conta_cyn_notificacion n
    left join public.conta_cyn_ajuste a on a.account_id = n.account_id
    cross join lateral (select coalesce(a.plazos -> n.tipo, a.plazos -> 'otra', '{"dias": 10, "habiles": true}'::jsonb) x) z
   where n.id = p_notificacion
$$;

-- ABRIR: solo una persona. Apunta quién y cuándo, fija el plazo para contestar y crea la tarea del CRM. Devuelve una
-- frase con contenido para el aviso de la pantalla.
create or replace function public.conta_cyn_abrir(p_notificacion uuid, p_plazo_hasta date, p_plazo_origen text,
                                                   p_responsable uuid default null) returns text
language plpgsql security invoker set search_path = public as $$
declare n public.conta_cyn_notificacion; v_tarea uuid; v_resp uuid; v_margen int; v_cliente text; v_quien text;
begin
  if auth.uid() is null then
    raise exception 'Una notificación solo la abre una persona: nada se abre solo.' using errcode = '42501';
  end if;
  if p_plazo_origen not in ('leido', 'tabla', 'persona') then raise exception 'Origen del plazo desconocido: %', p_plazo_origen; end if;
  select * into n from public.conta_cyn_notificacion where id = p_notificacion for update;
  if n.id is null then raise exception 'No existe esa notificación o no es de tu despacho.'; end if;
  if n.estado <> 'sin_abrir' then raise exception 'Esta notificación ya estaba abierta (%).', n.estado; end if;
  v_resp := coalesce(p_responsable, n.responsable_id, auth.uid());
  select coalesce(margen_dias, 3) into v_margen from public.conta_cyn_ajuste where account_id = n.account_id;
  select name into v_cliente from public.party where id = n.party_id;
  if p_plazo_hasta is not null then
    v_tarea := public.conta_crm_tarea_crear(n.account_id, jsonb_build_object(
      'titulo', left('Contestar · ' || n.asunto || coalesce(' · ' || v_cliente, ''), 200),
      'detalle', 'Notificación de ' || n.organismo || ' puesta a disposición el ' || to_char(n.puesta_at at time zone 'Europe/Madrid', 'DD/MM/YYYY')
                 || '. Plazo para contestar hasta el ' || to_char(p_plazo_hasta, 'DD/MM/YYYY') || '.',
      'vence_at', ((greatest(p_plazo_hasta - coalesce(v_margen, 3), (now() at time zone 'Europe/Madrid')::date))::timestamp + time '18:00') at time zone 'Europe/Madrid',
      'responsable_id', v_resp, 'prioridad', 3, 'etiquetas', jsonb_build_array('notificación')));
  end if;
  update public.conta_cyn_notificacion
     set estado = 'abierta', abierta_at = now(), abierta_por = auth.uid(), plazo_hasta = p_plazo_hasta,
         plazo_origen = p_plazo_origen, responsable_id = v_resp, tarea_id = v_tarea
   where id = n.id;
  v_quien := public._conta_crm_persona_nombre(n.account_id, auth.uid());
  return 'Abierta por ' || coalesce(v_quien, 'ti') || ' a las ' || to_char(now() at time zone 'Europe/Madrid', 'HH24:MI') || '. '
         || case when p_plazo_hasta is null then 'Sin plazo para contestar: no se crea tarea.'
                 else 'Plazo para contestar hasta el ' || to_char(p_plazo_hasta, 'DD/MM/YYYY') || '. Tarea creada para '
                      || coalesce(public._conta_crm_persona_nombre(n.account_id, v_resp), 'el responsable') || '.' end;
end $$;

-- CONTESTADA: cierra la tarea.
create or replace function public.conta_cyn_contestar(p_notificacion uuid) returns text
language plpgsql security invoker set search_path = public as $$
declare n public.conta_cyn_notificacion;
begin
  if auth.uid() is null then raise exception 'Solo una persona marca una notificación como contestada.' using errcode = '42501'; end if;
  select * into n from public.conta_cyn_notificacion where id = p_notificacion for update;
  if n.id is null then raise exception 'No existe esa notificación o no es de tu despacho.'; end if;
  if n.estado <> 'abierta' then raise exception 'Solo se contesta una notificación abierta (está %).', n.estado; end if;
  update public.conta_cyn_notificacion set estado = 'contestada', contestada_at = now(), contestada_por = auth.uid() where id = n.id;
  if n.tarea_id is not null then
    update public.conta_crm_tarea set hecha_at = now(), hecha_por = auth.uid() where id = n.tarea_id and hecha_at is null;
  end if;
  return 'Contestada el ' || to_char(now() at time zone 'Europe/Madrid', 'DD/MM/YYYY') || '.'
         || case when n.tarea_id is not null then ' Tarea cerrada.' else '' end;
end $$;

-- Pedir el apoderamiento al cliente: queda apuntado como «pedido» (el correo lo manda la pantalla, con su botón).
create or replace function public.conta_cyn_pedir_apoderamiento(p_cuenta uuid, p_party uuid, p_organismo text default 'aeat')
returns uuid language plpgsql security invoker set search_path = public as $$
declare v_id uuid;
begin
  select id into v_id from public.conta_cyn_apoderamiento
   where account_id = p_cuenta and party_id = p_party and organismo = p_organismo and para = 'notificaciones' and estado = 'pedido';
  if v_id is not null then
    update public.conta_cyn_apoderamiento set pedido_at = now(), pedido_por = auth.uid() where id = v_id;
    return v_id;
  end if;
  insert into public.conta_cyn_apoderamiento (account_id, party_id, organismo, para, codigo, estado, pedido_at, pedido_por, creado_por)
  values (p_cuenta, p_party, p_organismo, 'notificaciones', case when p_organismo = 'aeat' then 'GENERALNOT' end, 'pedido', now(), auth.uid(), auth.uid())
  returning id into v_id;
  return v_id;
end $$;

-- ── 10 · La pasada de cada mañana ──────────────────────────────────────────────────────────────────────────────────
-- Para cada certificado vivo que entra en un umbral de aviso (60, 30… días): apunta el aviso y, la primera vez, crea
-- la tarea de renovación (al responsable del despacho, si lo hay). Los apoderamientos vigentes con «hasta» pasado
-- quedan caducados. Devuelve cuántas tareas creó.

create or replace function public.conta_cyn_pasada() returns integer
language plpgsql security definer set search_path = public as $$
declare r record; v_tarea uuid; v_n int := 0; v_hoy date := (now() at time zone 'Europe/Madrid')::date;
begin
  for r in
    select c.*, u.umbral, a.responsable_id resp, p.name cliente,
           exists (select 1 from public.conta_cyn_aviso x where x.certificado_id = c.id and x.tarea_id is not null) ya_tarea
      from public.conta_cyn_certificado c
      left join public.conta_cyn_ajuste a on a.account_id = c.account_id
      left join public.party p on p.id = c.party_id
      cross join lateral (select min(d) umbral from unnest(coalesce(a.aviso_dias, '{60,30}')) d where c.caduca_el - v_hoy <= d) u
     where c.baja is null and u.umbral is not null
       and not exists (select 1 from public.conta_cyn_aviso x where x.certificado_id = c.id and x.umbral = u.umbral)
  loop
    v_tarea := null;
    if not r.ya_tarea then
      v_tarea := public.conta_crm_tarea_crear(r.account_id, jsonb_build_object(
        'titulo', left('Renovar certificado · ' || r.titular_nombre || coalesce(' · ' || r.cliente, ''), 200),
        'detalle', 'Caduca el ' || to_char(r.caduca_el, 'DD/MM/YYYY') || '. Emisor: ' || r.emisor || '.',
        'vence_at', ((greatest(r.caduca_el - 7, v_hoy))::timestamp + time '18:00') at time zone 'Europe/Madrid',
        'responsable_id', r.resp, 'prioridad', 2, 'etiquetas', jsonb_build_array('certificado')));
      v_n := v_n + 1;
    end if;
    insert into public.conta_cyn_aviso (certificado_id, umbral, account_id, tarea_id) values (r.id, r.umbral, r.account_id, v_tarea)
    on conflict do nothing;
  end loop;
  update public.conta_cyn_apoderamiento set estado = 'caducado' where estado = 'vigente' and hasta < v_hoy;
  return v_n;
end $$;
revoke all on function public.conta_cyn_pasada() from public, anon, authenticated;

do $$
begin
  if to_regclass('cron.job') is not null and exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-cyn-noche') then perform cron.unschedule('conta-cyn-noche'); end if;
    perform cron.schedule('conta-cyn-noche', '10 5 * * *', $cron$select public.conta_cyn_pasada()$cron$);
  end if;
end $$;
