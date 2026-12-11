-- cambia: public.conta_crm_tarea · prueba: supabase/staging/sql/20261211_crm05_tareas_prueba.sql
-- supabase/migrations/20261211T2010_crm05_tareas.sql
--
-- CRM05 · Las tareas buenas del CRM y los comentarios internos (proyecto «CRM y Renta», Julio 11/12/2026; diseño:
-- /mnt/project-files/crm_motor/diseno_tareas_crm.md). Entrega 1: la base. Multi-despacho: nada a medida de nadie.
--
--   1. conta_crm_tarea gana columnas (todas admiten nulos o traen valor por defecto): estado, prioridad, empieza,
--      subtarea de (padre_id), etiquetas, tiempo estimado, aprobación, plantilla, repetir, conversación de origen,
--      esperando (motivo y hasta), orden y aviso de vencida. «estado» y hecha_at / archivado_at quedan SIEMPRE
--      cuadrados por un disparador nuevo: quien escribe solo hecha_at (las automatizaciones, «Contestar a…» de CW2,
--      el cierre de CW5) sigue funcionando sin cambiar nada. Las filas de antes tienen estado nulo y se leen con
--      _conta_crm_tarea_estado() (no se reescribe ninguna fila).
--   2. Personas de la tarea (colaborador, observador), listas de verificación, dependencias, tiempo dedicado,
--      recordatorios y plantillas (por despacho; las de serie del sector se ponen con un botón).
--   3. LA PIEZA COMÚN: conta_crm_comentario (comentarios internos de una tarea, de una conversación de la bandeja o
--      de una ficha; con menciones, respuestas, reacciones, editar y borrar), conta_crm_lectura (lo leído por cada
--      persona) y conta_crm_archivo + bucket privado «conta-crm». Las notas de una conversación salen también en su
--      ficha (se buscan al leer: al clasificarla a ficha, sus notas van con ella sin copiar nada).
--   4. Los avisos van a conta_crm_aviso (CRM03), que gana objeto / objeto_id para abrir lo avisado: asignada,
--      mención, comentario nuevo, pide revisión, devuelta, ya puedes empezar, recordatorio y vencida.
--   5. Los cambios de la tarea salen como líneas de sistema en su chat (estado, responsable, fecha, prioridad,
--      título). La ficha sigue recibiendo «tarea creada / hecha» por el disparador de la 1830, que no se toca.
--   6. CAMBIA EN CALIENTE conta_crm_tarea: sus dos políticas suman «la encargué yo» y «colaboro / observo» (con la
--      lista de mis tareas calculada UNA vez por consulta, no fila a fila), y dos disparadores nuevos. Prueba:
--      supabase/staging/sql/20261211_crm05_tareas_prueba.sql.
--   7. pg_cron «conta-crm-tareas» cada minuto: recordatorios, vencidas y esperas que acaban.
--
-- Nada en el camino del pedido. Vuelta atrás: supabase/vuelta-atras/20261211T2010_crm05_tareas.down.sql

-- ── 1 · La tarea, ampliada ─────────────────────────────────────────────────────────────────────────────────────────

alter table public.conta_crm_tarea add column if not exists estado text
  check (estado is null or estado in ('pendiente', 'en_curso', 'esperando', 'revision', 'hecha', 'cancelada'));
alter table public.conta_crm_tarea add column if not exists prioridad smallint not null default 0 check (prioridad between 0 and 4);
alter table public.conta_crm_tarea add column if not exists empieza_at timestamptz;
alter table public.conta_crm_tarea add column if not exists padre_id uuid references public.conta_crm_tarea(id) on delete cascade;
alter table public.conta_crm_tarea add column if not exists etiquetas text[] not null default '{}'::text[];
alter table public.conta_crm_tarea add column if not exists estimado_min integer check (estimado_min is null or estimado_min between 1 and 100000);
alter table public.conta_crm_tarea add column if not exists pide_aprobacion boolean not null default false;
alter table public.conta_crm_tarea add column if not exists aprobada_por uuid;
alter table public.conta_crm_tarea add column if not exists aprobada_at timestamptz;
alter table public.conta_crm_tarea add column if not exists plantilla_id uuid;
alter table public.conta_crm_tarea add column if not exists repetir jsonb check (repetir is null or jsonb_typeof(repetir) = 'object');
alter table public.conta_crm_tarea add column if not exists serie_id uuid;
alter table public.conta_crm_tarea add column if not exists conversacion_id uuid;
alter table public.conta_crm_tarea add column if not exists esperando_motivo text check (esperando_motivo is null or length(esperando_motivo) <= 300);
alter table public.conta_crm_tarea add column if not exists esperando_hasta timestamptz;
alter table public.conta_crm_tarea add column if not exists orden double precision;
alter table public.conta_crm_tarea add column if not exists vencida_avisada_at timestamptz;
alter table public.conta_crm_tarea add column if not exists cambiado_at timestamptz;

comment on column public.conta_crm_tarea.estado is
  'CRM05 · pendiente, en_curso, esperando, revision, hecha, cancelada. Cuadrado con hecha_at (hecha) y archivado_at (cancelada) por conta_crm_tarea_b_estado. Nulo en las de antes: se lee con _conta_crm_tarea_estado().';
comment on column public.conta_crm_tarea.repetir is
  'CRM05 · {"cada": "dia|semana|mes|anio", "intervalo": 1, "hasta": "2027-12-31"}: al cerrarla nace la siguiente, con la fecha corrida.';
comment on column public.conta_crm_tarea.conversacion_id is 'CRM05 · La conversación de la bandeja (correo o WhatsApp) desde la que se creó.';

create index if not exists conta_crm_tarea_padre_idx on public.conta_crm_tarea (padre_id) where padre_id is not null;
create index if not exists conta_crm_tarea_creada_por_idx on public.conta_crm_tarea (account_id, creada_por) where hecha_at is null and archivado_at is null;
create index if not exists conta_crm_tarea_conversacion_idx on public.conta_crm_tarea (conversacion_id) where conversacion_id is not null;
create index if not exists conta_crm_tarea_vence_idx on public.conta_crm_tarea (vence_at)
  where hecha_at is null and archivado_at is null and vencida_avisada_at is null and vence_at is not null;

-- El estado de una tarea, también de las de antes (estado nulo).
create or replace function public._conta_crm_tarea_estado(p_estado text, p_hecha timestamptz, p_archivada timestamptz)
returns text language sql immutable as $$
  select coalesce(p_estado, case when p_hecha is not null then 'hecha' when p_archivada is not null then 'cancelada' else 'pendiente' end)
$$;

-- El nombre de una persona en una cuenta (para avisos y líneas de sistema).
create or replace function public._conta_crm_persona_nombre(p_cuenta uuid, p_user uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select coalesce(nullif(btrim(p.display_name), ''), u.email::text)
                     from public.user_profiles p join auth.users u on u.id = p.user_id
                    where p.account_id = p_cuenta and p.user_id = p_user
                      and (auth.uid() is null or p_cuenta = any (public.current_user_account_ids()::uuid[])) limit 1),
                  case when p_user is null then 'Sumied' else 'Alguien' end)
$$;

-- ── 2 · Personas, listas, dependencias, tiempo, recordatorios y plantillas ─────────────────────────────────────────

create table if not exists public.conta_crm_tarea_persona (
  tarea_id uuid not null references public.conta_crm_tarea(id) on delete cascade,
  user_id uuid not null,
  account_id uuid not null references public.accounts(id) on delete cascade,
  papel text not null check (papel in ('colaborador', 'observador')),
  puesto_por uuid,
  at timestamptz not null default now(),
  primary key (tarea_id, user_id)
);
create index if not exists conta_crm_tarea_persona_user_idx on public.conta_crm_tarea_persona (user_id, account_id);
comment on table public.conta_crm_tarea_persona is 'CRM05 · Quién más está en una tarea: colaboradores (la cambian) y observadores (la leen y comentan).';

create table if not exists public.conta_crm_tarea_punto (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  tarea_id uuid not null references public.conta_crm_tarea(id) on delete cascade,
  lista text not null default 'Lista de verificación' check (length(btrim(lista)) between 1 and 80),
  orden double precision not null default 0,
  texto text not null check (length(btrim(texto)) between 1 and 500),
  responsable_id uuid,
  vence_at timestamptz,
  hecho_at timestamptz,
  hecho_por uuid,
  creado_at timestamptz not null default now()
);
create index if not exists conta_crm_tarea_punto_tarea_idx on public.conta_crm_tarea_punto (tarea_id, lista, orden);
comment on table public.conta_crm_tarea_punto is 'CRM05 · Las listas de verificación de una tarea; cada punto con su responsable y su fecha.';

create table if not exists public.conta_crm_tarea_dependencia (
  tarea_id uuid not null references public.conta_crm_tarea(id) on delete cascade,
  depende_de uuid not null references public.conta_crm_tarea(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  at timestamptz not null default now(),
  primary key (tarea_id, depende_de),
  check (tarea_id <> depende_de)
);
create index if not exists conta_crm_tarea_dependencia_de_idx on public.conta_crm_tarea_dependencia (depende_de);
comment on table public.conta_crm_tarea_dependencia is 'CRM05 · «No se puede empezar hasta que esté hecha…». Al cerrarse la última, aviso al responsable.';

create table if not exists public.conta_crm_tarea_tiempo (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  tarea_id uuid not null references public.conta_crm_tarea(id) on delete cascade,
  user_id uuid not null default auth.uid(),
  inicio_at timestamptz not null default now(),
  fin_at timestamptz,
  minutos integer check (minutos is null or minutos between 0 and 100000),
  nota text check (nota is null or length(nota) <= 300),
  check (fin_at is null or fin_at >= inicio_at)
);
create index if not exists conta_crm_tarea_tiempo_tarea_idx on public.conta_crm_tarea_tiempo (tarea_id);
create unique index if not exists conta_crm_tarea_tiempo_en_marcha on public.conta_crm_tarea_tiempo (user_id) where fin_at is null;
comment on table public.conta_crm_tarea_tiempo is 'CRM05 · Tiempo dedicado: cronómetro (fin nulo = en marcha, uno por persona) o apunte a mano.';

create table if not exists public.conta_crm_tarea_recordatorio (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  tarea_id uuid not null references public.conta_crm_tarea(id) on delete cascade,
  user_id uuid not null default auth.uid(),
  at timestamptz not null,
  enviado_at timestamptz
);
create index if not exists conta_crm_tarea_recordatorio_pendiente on public.conta_crm_tarea_recordatorio (at) where enviado_at is null;
comment on table public.conta_crm_tarea_recordatorio is 'CRM05 · «Avísame el lunes a las 9»: cada persona los suyos.';

create table if not exists public.conta_crm_tarea_plantilla (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  nombre text not null check (length(btrim(nombre)) between 1 and 120),
  sector text,
  titulo text not null check (length(btrim(titulo)) between 1 and 200),
  detalle text,
  prioridad smallint not null default 0 check (prioridad between 0 and 4),
  dias_vence integer check (dias_vence is null or dias_vence between 0 and 3650),
  estimado_min integer check (estimado_min is null or estimado_min between 1 and 100000),
  pide_aprobacion boolean not null default false,
  etiquetas text[] not null default '{}'::text[],
  -- [{"nombre": "Lista", "puntos": ["…", "…"]}]
  listas jsonb not null default '[]'::jsonb check (jsonb_typeof(listas) = 'array'),
  -- [{"titulo": "…", "dias_vence": 3}]
  subtareas jsonb not null default '[]'::jsonb check (jsonb_typeof(subtareas) = 'array'),
  creado_at timestamptz not null default now(),
  archivado_at timestamptz,
  unique (account_id, nombre)
);
comment on table public.conta_crm_tarea_plantilla is 'CRM05 · Plantillas de tarea de cada despacho (listas, subtareas, plazo). Las de serie del sector se añaden con conta_crm_tarea_plantillas_de_serie.';

-- ── 3 · La pieza común: comentarios, leídos y archivos ─────────────────────────────────────────────────────────────

create table if not exists public.conta_crm_comentario (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  objeto text not null check (objeto in ('tarea', 'conversacion', 'registro')),
  objeto_id uuid not null,
  tipo text not null default 'mensaje' check (tipo in ('mensaje', 'sistema')),
  autor_id uuid default auth.uid(),
  texto text not null check (length(texto) between 1 and 20000),
  menciones uuid[] not null default '{}'::uuid[],
  menciona_equipos text[] not null default '{}'::text[],
  respuesta_a uuid references public.conta_crm_comentario(id) on delete set null,
  -- {"👍": ["<user>", …]}
  reacciones jsonb not null default '{}'::jsonb check (jsonb_typeof(reacciones) = 'object'),
  datos jsonb not null default '{}'::jsonb check (jsonb_typeof(datos) = 'object'),
  editado_at timestamptz,
  borrado_at timestamptz,
  creado_at timestamptz not null default now()
);
create index if not exists conta_crm_comentario_objeto_idx on public.conta_crm_comentario (objeto, objeto_id, creado_at desc);
comment on table public.conta_crm_comentario is
  'CRM05 · Comentarios internos (nunca salen al cliente) de una tarea, una conversación de la bandeja o una ficha: menciones, respuestas, reacciones; y las líneas de sistema de la tarea.';

create table if not exists public.conta_crm_lectura (
  user_id uuid not null default auth.uid(),
  objeto text not null check (objeto in ('tarea', 'conversacion', 'registro')),
  objeto_id uuid not null,
  account_id uuid not null references public.accounts(id) on delete cascade,
  leido_at timestamptz not null default now(),
  primary key (user_id, objeto, objeto_id)
);
comment on table public.conta_crm_lectura is 'CRM05 · Hasta cuándo ha leído cada persona los comentarios de cada cosa (la raya «Nuevos» y las cifras sin leer).';

create table if not exists public.conta_crm_archivo (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  objeto text not null check (objeto in ('tarea', 'conversacion', 'registro')),
  objeto_id uuid not null,
  comentario_id uuid references public.conta_crm_comentario(id) on delete set null,
  ruta text not null unique check (ruta ~ '^[0-9a-f-]{36}/'),
  nombre text not null check (length(nombre) between 1 and 255),
  tipo_mime text,
  bytes bigint check (bytes is null or bytes >= 0),
  subido_por uuid default auth.uid(),
  creado_at timestamptz not null default now(),
  borrado_at timestamptz
);
create index if not exists conta_crm_archivo_objeto_idx on public.conta_crm_archivo (objeto, objeto_id) where borrado_at is null;
comment on table public.conta_crm_archivo is
  'CRM05 · Archivos de una tarea, conversación o ficha (también los que van en un comentario), en el bucket privado conta-crm: <cuenta>/<objeto>/<id>/<uuid>-<nombre>.';

-- ── 4 · Los avisos saben qué abrir ─────────────────────────────────────────────────────────────────────────────────

alter table public.conta_crm_aviso add column if not exists objeto text check (objeto is null or objeto in ('tarea', 'conversacion', 'registro'));
alter table public.conta_crm_aviso add column if not exists objeto_id uuid;
comment on column public.conta_crm_aviso.objeto is 'CRM05 · Qué abre el aviso (con objeto_id): una tarea, una conversación o una ficha.';

create or replace function public._conta_crm_avisar(p_cuenta uuid, p_user uuid, p_texto text, p_objeto text, p_objeto_id uuid,
                                                    p_registro uuid default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_user is null or p_user is not distinct from auth.uid() then return; end if;
  insert into public.conta_crm_aviso (account_id, user_id, registro_id, texto, objeto, objeto_id)
  values (p_cuenta, p_user, p_registro, left(p_texto, 1000), p_objeto, p_objeto_id);
end $$;

-- ── 5 · ¿Veo / puedo cambiar esto? ─────────────────────────────────────────────────────────────────────────────────

-- Mis tareas compartidas (colaboro u observo) en mis cuentas: una vez por consulta en las políticas.
-- Devuelve filas (no un array): en la política va como «id in (select …)», que Postgres resuelve con una tabla hash
-- una vez por consulta. Con «id = any(array)» comparaba cada fila con todo el array (5 s con 100.000 tareas).
create or replace function public._conta_crm_mis_tareas(p_solo_colaboro boolean default false) returns setof uuid
language sql stable security definer set search_path = public rows 100 as $$
  select p.tarea_id from public.conta_crm_tarea_persona p
   where p.user_id = auth.uid() and p.account_id = any (public.current_user_account_ids()::uuid[])
     and (not p_solo_colaboro or p.papel = 'colaborador')
$$;

-- Mis papeles (colaborador / observador) en las tareas de una cuenta: solo las filas de quien llama, sin RLS fila a fila.
create or replace function public._conta_crm_mis_papeles(p_cuenta uuid) returns table (tarea_id uuid, papel text)
language sql stable security definer set search_path = public rows 100 as $$
  select p.tarea_id, p.papel from public.conta_crm_tarea_persona p
   where p.user_id = auth.uid() and p.account_id = p_cuenta and p_cuenta = any (public.current_user_account_ids()::uuid[])
$$;

-- La tarea, para las tablas que cuelgan de ella (la misma regla que sus políticas, escrita una vez).
create or replace function public._conta_crm_tarea_permiso(p_tarea uuid, p_cambiar boolean) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  t record; v_rol text; v_yo uuid := auth.uid();
begin
  if v_yo is null then return true; end if;
  select account_id, responsable_id, equipo, creada_por into t from public.conta_crm_tarea where id = p_tarea;
  if t.account_id is null or not (t.account_id = any (public.current_user_account_ids()::uuid[])) then return false; end if;
  v_rol := public._conta_crm_mi_rol();
  if v_rol = 'administrador' then return true; end if;
  if v_rol = 'lectura' then return not p_cambiar; end if;
  if t.responsable_id is null or t.responsable_id = v_yo or t.creada_por = v_yo then return true; end if;
  if v_rol = 'encargado' and t.equipo is not null and t.equipo = public._conta_crm_mi_equipo() then return true; end if;
  return exists (select 1 from public.conta_crm_tarea_persona p where p.tarea_id = p_tarea and p.user_id = v_yo
                    and (not p_cambiar or p.papel = 'colaborador'));
end $$;

-- ¿Veo esta tarea, conversación o ficha? La misma regla que la RLS de cada una, escrita aquí (security definer) para
-- que una política fila a fila no vuelva a evaluar la RLS de la tarea entera en cada comentario (medido: 3 s → ms).
--   tarea         _conta_crm_tarea_permiso (la de sus políticas)
--   conversacion  belongs_to_account (la de conta_crm_canal_conversacion, CW1)
--   registro      _conta_crm_puede (la de conta_crm_registro, 1830)
create or replace function public._conta_crm_veo(p_objeto text, p_id uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare r record;
begin
  if p_objeto = 'tarea' then return public._conta_crm_tarea_permiso(p_id, false); end if;
  if p_objeto = 'conversacion' then
    select account_id into r from public.conta_crm_canal_conversacion where id = p_id;
    return r.account_id is not null and (auth.uid() is null or public.belongs_to_account(r.account_id));
  end if;
  if p_objeto = 'registro' then
    select account_id, responsable_id, equipo into r from public.conta_crm_registro where id = p_id;
    return r.account_id is not null and public._conta_crm_puede(r.account_id, r.responsable_id, r.equipo, false);
  end if;
  return false;
end $$;

-- La cuenta de una tarea, conversación o ficha (para sellar la de lo que cuelga de ella).
create or replace function public._conta_crm_cuenta_de(p_objeto text, p_id uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select case p_objeto
    when 'tarea' then (select account_id from public.conta_crm_tarea where id = p_id)
    when 'conversacion' then (select account_id from public.conta_crm_canal_conversacion where id = p_id)
    when 'registro' then (select account_id from public.conta_crm_registro where id = p_id)
  end
$$;

-- ── 6 · Las políticas (la tarea cambia en caliente; lo nuevo, con la RLS rápida) ───────────────────────────────────

drop policy if exists conta_crm_tarea_ver on public.conta_crm_tarea;
create policy conta_crm_tarea_ver on public.conta_crm_tarea for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]) and (
    (select public._conta_crm_mi_rol()) in ('administrador', 'lectura')
    or responsable_id is null or responsable_id = (select auth.uid()) or creada_por = (select auth.uid())
    or ((select public._conta_crm_mi_rol()) = 'encargado' and equipo = (select public._conta_crm_mi_equipo()))
    or id in (select public._conta_crm_mis_tareas(false))));
drop policy if exists conta_crm_tarea_cambiar on public.conta_crm_tarea;
create policy conta_crm_tarea_cambiar on public.conta_crm_tarea for all to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]) and (
    (select public._conta_crm_mi_rol()) = 'administrador'
    or ((select public._conta_crm_mi_rol()) in ('encargado', 'empleado')
        and (responsable_id is null or responsable_id = (select auth.uid()) or creada_por = (select auth.uid())
             or ((select public._conta_crm_mi_rol()) = 'encargado' and equipo = (select public._conta_crm_mi_equipo()))
             or id in (select public._conta_crm_mis_tareas(true))))))
  with check (account_id = any ((select public.current_user_account_ids())::uuid[]) and (
    (select public._conta_crm_mi_rol()) = 'administrador'
    or ((select public._conta_crm_mi_rol()) in ('encargado', 'empleado')
        and (responsable_id is null or responsable_id = (select auth.uid()) or creada_por = (select auth.uid())
             or ((select public._conta_crm_mi_rol()) = 'encargado' and equipo = (select public._conta_crm_mi_equipo()))
             or id in (select public._conta_crm_mis_tareas(true))))));

-- Lo que cuelga de una tarea: lo ve quien ve la tarea y lo cambia quien la cambia. Políticas por orden (no «for all»):
-- así leer evalúa una sola regla por fila.
do $$
declare t text; c text;
begin
  foreach t in array array['conta_crm_tarea_persona', 'conta_crm_tarea_punto', 'conta_crm_tarea_dependencia'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_ver', t);
    execute format('create policy %I on public.%I for select to authenticated using (account_id = any ((select public.current_user_account_ids())::uuid[]) and %s public._conta_crm_tarea_permiso(tarea_id, false))',
                   t || '_ver', t, case when t = 'conta_crm_tarea_persona' then 'user_id = (select auth.uid()) or' else '' end);
    execute format('drop policy if exists %I on public.%I', t || '_cambiar', t);
    foreach c in array array['insert', 'update', 'delete'] loop
      execute format('drop policy if exists %I on public.%I', t || '_' || c, t);
      execute format('create policy %I on public.%I for %s to authenticated %s %s',
                     t || '_' || c, t, c,
                     case when c = 'insert' then '' else 'using (account_id = any ((select public.current_user_account_ids())::uuid[]) and public._conta_crm_tarea_permiso(tarea_id, true))' end,
                     case when c = 'delete' then '' else 'with check (account_id = any ((select public.current_user_account_ids())::uuid[]) and public._conta_crm_tarea_permiso(tarea_id, true))' end);
    end loop;
  end loop;
end $$;

-- Tiempo y recordatorios: cada uno los suyos, en las tareas que ve.
alter table public.conta_crm_tarea_tiempo enable row level security;
drop policy if exists conta_crm_tarea_tiempo_ver on public.conta_crm_tarea_tiempo;
create policy conta_crm_tarea_tiempo_ver on public.conta_crm_tarea_tiempo for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]) and public._conta_crm_tarea_permiso(tarea_id, false));
drop policy if exists conta_crm_tarea_tiempo_mio on public.conta_crm_tarea_tiempo;
create policy conta_crm_tarea_tiempo_mio on public.conta_crm_tarea_tiempo for all to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]) and user_id = (select auth.uid()))
  with check (account_id = any ((select public.current_user_account_ids())::uuid[]) and user_id = (select auth.uid())
              and public._conta_crm_tarea_permiso(tarea_id, false));

alter table public.conta_crm_tarea_recordatorio enable row level security;
drop policy if exists conta_crm_tarea_recordatorio_mio on public.conta_crm_tarea_recordatorio;
create policy conta_crm_tarea_recordatorio_mio on public.conta_crm_tarea_recordatorio for all to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]) and user_id = (select auth.uid()))
  with check (account_id = any ((select public.current_user_account_ids())::uuid[]) and user_id = (select auth.uid())
              and public._conta_crm_tarea_permiso(tarea_id, false));

-- Plantillas: las lee el despacho; las cambian administradores y encargados.
alter table public.conta_crm_tarea_plantilla enable row level security;
drop policy if exists conta_crm_tarea_plantilla_leer on public.conta_crm_tarea_plantilla;
create policy conta_crm_tarea_plantilla_leer on public.conta_crm_tarea_plantilla for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));
drop policy if exists conta_crm_tarea_plantilla_cambiar on public.conta_crm_tarea_plantilla;
create policy conta_crm_tarea_plantilla_cambiar on public.conta_crm_tarea_plantilla for all to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]) and (select public._conta_crm_mi_rol()) in ('administrador', 'encargado'))
  with check (account_id = any ((select public.current_user_account_ids())::uuid[]) and (select public._conta_crm_mi_rol()) in ('administrador', 'encargado'));

-- Comentarios: los ve quien ve la cosa; escribe cada uno los suyos; los de otros solo para reaccionar (lo vigila el
-- disparador). Las líneas de sistema las escribe solo la base.
alter table public.conta_crm_comentario enable row level security;
drop policy if exists conta_crm_comentario_ver on public.conta_crm_comentario;
create policy conta_crm_comentario_ver on public.conta_crm_comentario for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]) and public._conta_crm_veo(objeto, objeto_id));
drop policy if exists conta_crm_comentario_escribir on public.conta_crm_comentario;
create policy conta_crm_comentario_escribir on public.conta_crm_comentario for insert to authenticated
  with check (account_id = any ((select public.current_user_account_ids())::uuid[]) and tipo = 'mensaje'
              and autor_id = (select auth.uid()) and (select public._conta_crm_mi_rol()) <> 'lectura'
              and public._conta_crm_veo(objeto, objeto_id));
drop policy if exists conta_crm_comentario_cambiar on public.conta_crm_comentario;
create policy conta_crm_comentario_cambiar on public.conta_crm_comentario for update to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]) and tipo = 'mensaje' and public._conta_crm_veo(objeto, objeto_id))
  with check (account_id = any ((select public.current_user_account_ids())::uuid[]) and tipo = 'mensaje');

alter table public.conta_crm_lectura enable row level security;
drop policy if exists conta_crm_lectura_mia on public.conta_crm_lectura;
create policy conta_crm_lectura_mia on public.conta_crm_lectura for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()) and account_id = any ((select public.current_user_account_ids())::uuid[]));

alter table public.conta_crm_archivo enable row level security;
drop policy if exists conta_crm_archivo_ver on public.conta_crm_archivo;
create policy conta_crm_archivo_ver on public.conta_crm_archivo for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]) and public._conta_crm_veo(objeto, objeto_id));
drop policy if exists conta_crm_archivo_subir on public.conta_crm_archivo;
create policy conta_crm_archivo_subir on public.conta_crm_archivo for insert to authenticated
  with check (account_id = any ((select public.current_user_account_ids())::uuid[]) and subido_por = (select auth.uid())
              and (select public._conta_crm_mi_rol()) <> 'lectura' and ruta like account_id::text || '/%'
              and public._conta_crm_veo(objeto, objeto_id));
drop policy if exists conta_crm_archivo_borrar on public.conta_crm_archivo;
create policy conta_crm_archivo_borrar on public.conta_crm_archivo for update to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[])
         and (subido_por = (select auth.uid()) or (select public._conta_crm_mi_rol()) = 'administrador'))
  with check (account_id = any ((select public.current_user_account_ids())::uuid[]));

-- ── 7 · Los disparadores ───────────────────────────────────────────────────────────────────────────────────────────

-- El estado y las columnas de siempre, cuadrados; la aprobación; la subtarea en su cuenta. Corre DESPUÉS de
-- conta_crm_tarea_antes (1830), por orden alfabético del nombre del disparador.
create or replace function public._conta_crm_tarea_b_estado() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_ant text; v_yo uuid := auth.uid(); v_admin boolean;
begin
  if new.padre_id is not null then
    if new.padre_id = new.id then raise exception 'CRM: una tarea no puede ser subtarea de sí misma.' using errcode = '23514'; end if;
    if not exists (select 1 from public.conta_crm_tarea p where p.id = new.padre_id and p.account_id = new.account_id) then
      raise exception 'CRM: esa tarea madre no es de esta cuenta.' using errcode = '23503';
    end if;
  end if;
  if new.conversacion_id is not null and (tg_op = 'INSERT' or new.conversacion_id is distinct from old.conversacion_id) and not exists (
       select 1 from public.conta_crm_canal_conversacion c where c.id = new.conversacion_id and c.account_id = new.account_id) then
    raise exception 'CRM: esa conversación no es de esta cuenta.' using errcode = '23503';
  end if;
  if new.etiquetas is null then new.etiquetas := '{}'; end if;

  if tg_op = 'INSERT' then
    new.estado := public._conta_crm_tarea_estado(new.estado, new.hecha_at, new.archivado_at);
    v_ant := null;
  else
    v_ant := public._conta_crm_tarea_estado(old.estado, old.hecha_at, old.archivado_at);
    if new.estado is null or new.estado is not distinct from old.estado then
      -- Nadie tocó el estado: lo dicen las columnas de siempre (quien solo escribe hecha_at o archivado_at).
      new.estado := v_ant;
      if new.hecha_at is not null and old.hecha_at is null then new.estado := 'hecha';
      elsif new.hecha_at is null and old.hecha_at is not null and v_ant = 'hecha' then new.estado := 'pendiente';
      elsif new.archivado_at is not null and old.archivado_at is null and v_ant <> 'hecha' then new.estado := 'cancelada';
      elsif new.archivado_at is null and old.archivado_at is not null and v_ant = 'cancelada' then new.estado := 'pendiente';
      end if;
    end if;
  end if;

  -- La aprobación: si la pide, «hecha» de quien no la encargó pasa a revisión; «hecha» de quien la encargó (o de un
  -- administrador) la aprueba. El servidor (sin usuario) cierra sin más.
  if new.estado = 'hecha' and new.pide_aprobacion and new.aprobada_at is null and v_yo is not null then
    v_admin := coalesce(public._conta_crm_mi_rol() = 'administrador', false);
    if v_yo is distinct from new.creada_por and not v_admin then
      new.estado := 'revision';
    else
      new.aprobada_at := now(); new.aprobada_por := v_yo;
    end if;
  end if;
  if new.estado <> 'hecha' then new.aprobada_at := null; new.aprobada_por := null; end if;

  -- Del estado a las columnas.
  if new.estado = 'hecha' then
    new.hecha_at := coalesce(new.hecha_at, now());
    new.hecha_por := coalesce(new.hecha_por, v_yo);
    if v_ant = 'cancelada' then new.archivado_at := null; end if;
  elsif new.estado = 'cancelada' then
    new.hecha_at := null; new.hecha_por := null;
    new.archivado_at := coalesce(new.archivado_at, now());
  else
    new.hecha_at := null; new.hecha_por := null;
    if v_ant = 'cancelada' then new.archivado_at := null; end if;
  end if;
  if new.estado <> 'esperando' then new.esperando_motivo := null; new.esperando_hasta := null; end if;
  if tg_op = 'UPDATE' and new.vence_at is distinct from old.vence_at then new.vencida_avisada_at := null; end if;
  new.cambiado_at := now();
  return new;
end $$;
drop trigger if exists conta_crm_tarea_b_estado on public.conta_crm_tarea;
create trigger conta_crm_tarea_b_estado before insert or update on public.conta_crm_tarea
  for each row execute function public._conta_crm_tarea_b_estado();

-- Un texto corto de un estado, para las líneas de sistema.
create or replace function public._conta_crm_estado_texto(p text) returns text language sql immutable as $$
  select case p when 'pendiente' then 'Pendiente' when 'en_curso' then 'En curso' when 'esperando' then 'Esperando'
                when 'revision' then 'En revisión' when 'hecha' then 'Hecha' when 'cancelada' then 'Cancelada' else coalesce(p, '—') end
$$;

-- La siguiente de una repetida: la fecha corrida tantas veces como haga falta para que sea futura.
create or replace function public._conta_crm_tarea_siguiente(p_tarea public.conta_crm_tarea) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_paso interval; v_n int := 1; v_vence timestamptz; v_empieza timestamptz; v_hasta date; v_id uuid := gen_random_uuid();
  v_int int;
begin
  v_int := greatest(1, least(coalesce((p_tarea.repetir ->> 'intervalo')::int, 1), 365));
  v_paso := case p_tarea.repetir ->> 'cada'
    when 'dia' then make_interval(days => v_int) when 'semana' then make_interval(weeks => v_int)
    when 'mes' then make_interval(months => v_int) when 'anio' then make_interval(years => v_int) else null end;
  if v_paso is null then return null; end if;
  v_hasta := nullif(p_tarea.repetir ->> 'hasta', '')::date;
  v_vence := coalesce(p_tarea.vence_at, now());
  loop
    v_vence := v_vence + v_paso;
    exit when v_vence > now() or v_n > 1000;
    v_n := v_n + 1;
  end loop;
  if v_hasta is not null and (v_vence at time zone 'Europe/Madrid')::date > v_hasta then return null; end if;
  -- Una sola abierta por serie (si se reabre y se cierra otra vez, no nace otra).
  if exists (select 1 from public.conta_crm_tarea x where x.serie_id = coalesce(p_tarea.serie_id, p_tarea.id) and x.id <> p_tarea.id
                and x.hecha_at is null and x.archivado_at is null) then return null; end if;
  v_empieza := case when p_tarea.empieza_at is null then null else p_tarea.empieza_at + (v_vence - coalesce(p_tarea.vence_at, now())) end;
  insert into public.conta_crm_tarea (id, account_id, registro_id, titulo, detalle, vence_at, empieza_at, responsable_id, creada_por,
                                      prioridad, etiquetas, estimado_min, pide_aprobacion, plantilla_id, repetir, serie_id, padre_id)
  values (v_id, p_tarea.account_id, p_tarea.registro_id, p_tarea.titulo, p_tarea.detalle,
          case when p_tarea.vence_at is null then null else v_vence end, v_empieza, p_tarea.responsable_id, p_tarea.creada_por,
          p_tarea.prioridad, p_tarea.etiquetas, p_tarea.estimado_min, p_tarea.pide_aprobacion, p_tarea.plantilla_id,
          p_tarea.repetir, coalesce(p_tarea.serie_id, p_tarea.id), p_tarea.padre_id);
  insert into public.conta_crm_tarea_punto (account_id, tarea_id, lista, orden, texto, responsable_id)
  select account_id, v_id, lista, orden, texto, responsable_id from public.conta_crm_tarea_punto where tarea_id = p_tarea.id;
  insert into public.conta_crm_tarea_persona (tarea_id, user_id, account_id, papel, puesto_por)
  select v_id, user_id, account_id, papel, puesto_por from public.conta_crm_tarea_persona where tarea_id = p_tarea.id
  on conflict do nothing;
  return v_id;
end $$;

-- Después de escribir la tarea: líneas de sistema en su chat, avisos, dependencias liberadas y la siguiente repetida.
create or replace function public._conta_crm_tarea_c_despues() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_yo uuid := auth.uid(); v_quien text; v_lineas text[] := '{}'; v_l text; d record; v_sig uuid;
begin
  v_quien := public._conta_crm_persona_nombre(new.account_id, v_yo);
  if tg_op = 'INSERT' then
    insert into public.conta_crm_comentario (account_id, objeto, objeto_id, tipo, autor_id, texto, datos)
    values (new.account_id, 'tarea', new.id, 'sistema', v_yo, v_quien || ' creó la tarea', jsonb_build_object('accion', 'creada'));
    if new.responsable_id is not null then
      perform public._conta_crm_avisar(new.account_id, new.responsable_id, v_quien || ' te ha encargado «' || new.titulo || '»',
                                       'tarea', new.id, new.registro_id);
    end if;
    return null;
  end if;

  if new.estado is distinct from public._conta_crm_tarea_estado(old.estado, old.hecha_at, old.archivado_at) then
    v_lineas := v_lineas || (v_quien || ' cambió el estado: ' || public._conta_crm_estado_texto(public._conta_crm_tarea_estado(old.estado, old.hecha_at, old.archivado_at))
                             || ' → ' || public._conta_crm_estado_texto(new.estado)
                             || case when new.estado = 'esperando' and new.esperando_motivo is not null then ' (' || new.esperando_motivo || ')' else '' end);
  end if;
  if new.responsable_id is distinct from old.responsable_id then
    v_lineas := v_lineas || (v_quien || ' cambió el responsable: ' || coalesce(public._conta_crm_persona_nombre(new.account_id, old.responsable_id), '—')
                             || ' → ' || case when new.responsable_id is null then 'nadie' else public._conta_crm_persona_nombre(new.account_id, new.responsable_id) end);
    perform public._conta_crm_avisar(new.account_id, new.responsable_id, v_quien || ' te ha encargado «' || new.titulo || '»', 'tarea', new.id, new.registro_id);
  end if;
  if new.vence_at is distinct from old.vence_at then
    v_lineas := v_lineas || (v_quien || ' cambió la fecha límite: '
                             || coalesce(to_char(old.vence_at at time zone 'Europe/Madrid', 'DD/MM/YYYY HH24:MI'), 'sin fecha') || ' → '
                             || coalesce(to_char(new.vence_at at time zone 'Europe/Madrid', 'DD/MM/YYYY HH24:MI'), 'sin fecha'));
  end if;
  if new.prioridad is distinct from old.prioridad then
    v_lineas := v_lineas || (v_quien || ' cambió la prioridad a '
                             || (array['sin prioridad', 'baja', 'media', 'alta', 'urgente'])[new.prioridad + 1]);
  end if;
  if new.titulo is distinct from old.titulo then
    v_lineas := v_lineas || (v_quien || ' cambió el título: «' || old.titulo || '»');
  end if;
  foreach v_l in array v_lineas loop
    insert into public.conta_crm_comentario (account_id, objeto, objeto_id, tipo, autor_id, texto, datos)
    values (new.account_id, 'tarea', new.id, 'sistema', v_yo, left(v_l, 20000), jsonb_build_object('accion', 'cambio'));
  end loop;

  if new.estado = 'revision' and old.estado is distinct from 'revision' then
    perform public._conta_crm_avisar(new.account_id, new.creada_por, v_quien || ' pide que revises «' || new.titulo || '»', 'tarea', new.id, new.registro_id);
  end if;
  if old.estado = 'revision' and new.estado not in ('revision', 'hecha', 'cancelada') then
    perform public._conta_crm_avisar(new.account_id, new.responsable_id, v_quien || ' te ha devuelto «' || new.titulo || '»', 'tarea', new.id, new.registro_id);
  end if;
  if new.estado = 'hecha' and old.hecha_at is null then
    perform public._conta_crm_avisar(new.account_id, new.creada_por, v_quien || ' ha terminado «' || new.titulo || '»', 'tarea', new.id, new.registro_id);
    -- Las que esperaban a esta y ya no esperan a ninguna.
    for d in select t.id, t.titulo, t.responsable_id, t.registro_id from public.conta_crm_tarea_dependencia x
               join public.conta_crm_tarea t on t.id = x.tarea_id
              where x.depende_de = new.id and t.hecha_at is null and t.archivado_at is null
                and not exists (select 1 from public.conta_crm_tarea_dependencia y join public.conta_crm_tarea o on o.id = y.depende_de
                                 where y.tarea_id = t.id and o.hecha_at is null and o.archivado_at is null) loop
      perform public._conta_crm_avisar(new.account_id, d.responsable_id, 'Ya puedes empezar «' || d.titulo || '»: «' || new.titulo || '» está hecha',
                                       'tarea', d.id, d.registro_id);
    end loop;
    if new.repetir is not null then
      v_sig := public._conta_crm_tarea_siguiente(new);
      if v_sig is not null then
        insert into public.conta_crm_comentario (account_id, objeto, objeto_id, tipo, autor_id, texto, datos)
        values (new.account_id, 'tarea', new.id, 'sistema', null, 'Se ha creado la siguiente de la serie', jsonb_build_object('accion', 'repetida', 'tarea_id', v_sig));
      end if;
    end if;
  end if;
  return null;
end $$;
drop trigger if exists conta_crm_tarea_c_despues on public.conta_crm_tarea;
create trigger conta_crm_tarea_c_despues after insert or update on public.conta_crm_tarea
  for each row execute function public._conta_crm_tarea_c_despues();

-- Lo que cuelga de una tarea lleva la cuenta de su tarea; asignar un punto mete a esa persona como colaboradora.
create or replace function public._conta_crm_tarea_hija_antes() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid;
begin
  select account_id into v_cuenta from public.conta_crm_tarea where id = new.tarea_id;
  if v_cuenta is null then raise exception 'CRM: esa tarea no existe.' using errcode = '23503'; end if;
  new.account_id := v_cuenta;
  if tg_table_name = 'conta_crm_tarea_punto' then
    if new.hecho_at is not null and (tg_op = 'INSERT' or old.hecho_at is null) then new.hecho_por := coalesce(new.hecho_por, auth.uid()); end if;
    if new.hecho_at is null then new.hecho_por := null; end if;
    if new.responsable_id is not null and (tg_op = 'INSERT' or new.responsable_id is distinct from old.responsable_id) then
      insert into public.conta_crm_tarea_persona (tarea_id, user_id, account_id, papel, puesto_por)
      select new.tarea_id, new.responsable_id, v_cuenta, 'colaborador', auth.uid()
       where not exists (select 1 from public.conta_crm_tarea t where t.id = new.tarea_id
                          and (t.responsable_id = new.responsable_id or t.creada_por = new.responsable_id))
      on conflict (tarea_id, user_id) do nothing;
    end if;
  elsif tg_table_name = 'conta_crm_tarea_dependencia' then
    if not exists (select 1 from public.conta_crm_tarea t where t.id = new.depende_de and t.account_id = v_cuenta) then
      raise exception 'CRM: esa tarea no es de esta cuenta.' using errcode = '23503';
    end if;
    -- Sin vueltas: si «depende_de» ya depende (directa o indirectamente) de esta, no.
    if exists (with recursive c(id) as (select new.depende_de union select x.depende_de from public.conta_crm_tarea_dependencia x join c on x.tarea_id = c.id)
               select 1 from c where id = new.tarea_id) then
      raise exception 'CRM: esa dependencia haría un círculo.' using errcode = '23514';
    end if;
  elsif tg_table_name = 'conta_crm_tarea_tiempo' then
    if new.fin_at is not null and new.minutos is null then
      new.minutos := least(100000, greatest(0, round(extract(epoch from new.fin_at - new.inicio_at) / 60)::int));
    end if;
  end if;
  return new;
end $$;
do $$
declare t text;
begin
  foreach t in array array['conta_crm_tarea_persona', 'conta_crm_tarea_punto', 'conta_crm_tarea_dependencia', 'conta_crm_tarea_tiempo',
                           'conta_crm_tarea_recordatorio'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_antes', t);
    execute format('create trigger %I before insert or update on public.%I for each row execute function public._conta_crm_tarea_hija_antes()', t || '_antes', t);
  end loop;
end $$;

-- El comentario: la cuenta de su cosa; al cambiar uno ajeno, solo mi reacción; editar deja la marca.
create or replace function public._conta_crm_comentario_antes() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_yo uuid := auth.uid(); v_cuenta uuid; k text;
begin
  if tg_op = 'INSERT' then
    v_cuenta := public._conta_crm_cuenta_de(new.objeto, new.objeto_id);
    if v_cuenta is null or v_cuenta <> new.account_id then raise exception 'CRM: eso no es de esta cuenta.' using errcode = '23503'; end if;
    if new.respuesta_a is not null and not exists (select 1 from public.conta_crm_comentario c where c.id = new.respuesta_a
                                                      and c.objeto = new.objeto and c.objeto_id = new.objeto_id) then
      raise exception 'CRM: esa respuesta no es de este hilo.' using errcode = '23503';
    end if;
    new.menciones := coalesce((select array_agg(distinct m) from unnest(new.menciones) m where m is not null), '{}');
    new.editado_at := null; new.borrado_at := null; new.reacciones := '{}';
    new.creado_at := now();
    return new;
  end if;
  -- UPDATE: lo fijo no se mueve.
  new.id := old.id; new.account_id := old.account_id; new.objeto := old.objeto; new.objeto_id := old.objeto_id;
  new.tipo := old.tipo; new.autor_id := old.autor_id; new.creado_at := old.creado_at; new.respuesta_a := old.respuesta_a;
  if v_yo is not null and v_yo is distinct from old.autor_id then
    -- De otro: solo cambia mi nombre dentro de las reacciones.
    if new.texto is distinct from old.texto or new.borrado_at is distinct from old.borrado_at or new.menciones is distinct from old.menciones
       or new.menciona_equipos is distinct from old.menciona_equipos or new.datos is distinct from old.datos then
      raise exception 'CRM: solo quien lo escribió puede cambiar un comentario.' using errcode = '42501';
    end if;
    for k in select distinct key from (select jsonb_object_keys(old.reacciones) key union select jsonb_object_keys(new.reacciones)) x loop
      if (select coalesce(array_agg(e) filter (where e <> v_yo::text), '{}') from jsonb_array_elements_text(coalesce(old.reacciones -> k, '[]')) e)
         is distinct from
         (select coalesce(array_agg(e) filter (where e <> v_yo::text), '{}') from jsonb_array_elements_text(coalesce(new.reacciones -> k, '[]')) e) then
        raise exception 'CRM: solo puedes cambiar tu reacción.' using errcode = '42501';
      end if;
    end loop;
  end if;
  if new.borrado_at is not null and old.borrado_at is null then new.texto := '(borrado)'; new.menciones := '{}'; end if;
  if new.texto is distinct from old.texto and new.borrado_at is null then new.editado_at := now(); end if;
  return new;
end $$;
drop trigger if exists conta_crm_comentario_antes on public.conta_crm_comentario;
create trigger conta_crm_comentario_antes before insert or update on public.conta_crm_comentario
  for each row execute function public._conta_crm_comentario_antes();

-- Después de un comentario: avisos (menciones y quien está en la cosa), mencionado en una tarea = observador, y lo
-- mío queda leído.
create or replace function public._conta_crm_comentario_despues() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_yo uuid := new.autor_id; v_quien text; v_titulo text; v_registro uuid; v_mencion uuid[]; u uuid; v_otros uuid[];
begin
  if new.tipo <> 'mensaje' then return null; end if;
  v_quien := public._conta_crm_persona_nombre(new.account_id, v_yo);
  -- Las menciones de equipo son sus personas.
  v_mencion := coalesce((select array_agg(distinct x) from (
      select unnest(new.menciones) x
      union select r.user_id from public.conta_crm_rol r where r.account_id = new.account_id and r.equipo = any (new.menciona_equipos)) s
    where x is distinct from v_yo), '{}');
  if new.objeto = 'tarea' then
    select t.titulo, t.registro_id into v_titulo, v_registro from public.conta_crm_tarea t where t.id = new.objeto_id;
    foreach u in array v_mencion loop
      insert into public.conta_crm_tarea_persona (tarea_id, user_id, account_id, papel, puesto_por)
      select new.objeto_id, u, new.account_id, 'observador', v_yo
       where not exists (select 1 from public.conta_crm_tarea t where t.id = new.objeto_id and (t.responsable_id = u or t.creada_por = u))
      on conflict (tarea_id, user_id) do nothing;
    end loop;
    select coalesce(array_agg(distinct x), '{}') into v_otros from (
      select t.responsable_id x from public.conta_crm_tarea t where t.id = new.objeto_id
      union select t.creada_por from public.conta_crm_tarea t where t.id = new.objeto_id
      union select p.user_id from public.conta_crm_tarea_persona p where p.tarea_id = new.objeto_id) s
     where x is not null and x is distinct from v_yo and not (x = any (v_mencion));
  elsif new.objeto = 'conversacion' then
    select coalesce(nullif(btrim(c.nombre), ''), c.contacto), c.registro_id into v_titulo, v_registro
      from public.conta_crm_canal_conversacion c where c.id = new.objeto_id;
    select coalesce(array_agg(c.responsable), '{}') into v_otros from public.conta_crm_canal_conversacion c
     where c.id = new.objeto_id and c.responsable is not null and c.responsable is distinct from v_yo and not (c.responsable = any (v_mencion));
  else
    select r.titulo, r.id into v_titulo, v_registro from public.conta_crm_registro r where r.id = new.objeto_id;
    select coalesce(array_agg(r.responsable_id), '{}') into v_otros from public.conta_crm_registro r
     where r.id = new.objeto_id and r.responsable_id is not null and r.responsable_id is distinct from v_yo and not (r.responsable_id = any (v_mencion));
  end if;
  foreach u in array v_mencion loop
    perform public._conta_crm_avisar(new.account_id, u, v_quien || ' te ha mencionado en «' || coalesce(v_titulo, '…') || '»: ' || left(new.texto, 200),
                                     new.objeto, new.objeto_id, v_registro);
  end loop;
  foreach u in array v_otros loop
    perform public._conta_crm_avisar(new.account_id, u, v_quien || ' comentó en «' || coalesce(v_titulo, '…') || '»: ' || left(new.texto, 200),
                                     new.objeto, new.objeto_id, v_registro);
  end loop;
  if v_yo is not null then
    insert into public.conta_crm_lectura (user_id, objeto, objeto_id, account_id, leido_at)
    values (v_yo, new.objeto, new.objeto_id, new.account_id, new.creado_at)
    on conflict (user_id, objeto, objeto_id) do update set leido_at = greatest(public.conta_crm_lectura.leido_at, excluded.leido_at);
  end if;
  return null;
end $$;
drop trigger if exists conta_crm_comentario_despues on public.conta_crm_comentario;
create trigger conta_crm_comentario_despues after insert on public.conta_crm_comentario
  for each row execute function public._conta_crm_comentario_despues();

-- El archivo lleva la cuenta de su cosa.
create or replace function public._conta_crm_archivo_antes() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if public._conta_crm_cuenta_de(new.objeto, new.objeto_id) is distinct from new.account_id then
      raise exception 'CRM: eso no es de esta cuenta.' using errcode = '23503';
    end if;
    new.subido_por := coalesce(new.subido_por, auth.uid());
  else
    new.id := old.id; new.account_id := old.account_id; new.objeto := old.objeto; new.objeto_id := old.objeto_id;
    new.ruta := old.ruta; new.subido_por := old.subido_por; new.creado_at := old.creado_at;
  end if;
  return new;
end $$;
drop trigger if exists conta_crm_archivo_antes on public.conta_crm_archivo;
create trigger conta_crm_archivo_antes before insert or update on public.conta_crm_archivo
  for each row execute function public._conta_crm_archivo_antes();

-- ── 8 · Las funciones de la pantalla (con los permisos de quien llama) ─────────────────────────────────────────────

-- Crear una tarea con todo de una vez: puntos, personas, dependencias, recordatorio. Desde una conversación de la
-- bandeja, la ficha sale de la conversación.
create or replace function public.conta_crm_tarea_crear(p_cuenta uuid, p_datos jsonb) returns uuid
language plpgsql security invoker set search_path = public as $$
declare
  v_id uuid := gen_random_uuid(); v_registro uuid; v_conv uuid; p jsonb; v_i int := 0; u text;
begin
  v_registro := nullif(p_datos ->> 'registro_id', '')::uuid;
  v_conv := nullif(p_datos ->> 'conversacion_id', '')::uuid;
  if v_conv is not null and v_registro is null then
    select c.registro_id into v_registro from public.conta_crm_canal_conversacion c where c.id = v_conv;
  end if;
  insert into public.conta_crm_tarea (id, account_id, registro_id, conversacion_id, padre_id, titulo, detalle, vence_at, empieza_at,
                                      responsable_id, estado, prioridad, etiquetas, estimado_min, pide_aprobacion, repetir, plantilla_id)
  values (v_id, p_cuenta, v_registro, v_conv, nullif(p_datos ->> 'padre_id', '')::uuid, p_datos ->> 'titulo', p_datos ->> 'detalle',
          nullif(p_datos ->> 'vence_at', '')::timestamptz, nullif(p_datos ->> 'empieza_at', '')::timestamptz,
          nullif(p_datos ->> 'responsable_id', '')::uuid, nullif(p_datos ->> 'estado', ''),
          coalesce((p_datos ->> 'prioridad')::smallint, 0),
          coalesce((select array_agg(e) from jsonb_array_elements_text(coalesce(p_datos -> 'etiquetas', '[]')) e), '{}'),
          nullif(p_datos ->> 'estimado_min', '')::int, coalesce((p_datos ->> 'pide_aprobacion')::boolean, false),
          case when jsonb_typeof(p_datos -> 'repetir') = 'object' then p_datos -> 'repetir' end,
          nullif(p_datos ->> 'plantilla_id', '')::uuid);
  for p in select * from jsonb_array_elements(coalesce(p_datos -> 'puntos', '[]')) loop
    v_i := v_i + 1;
    insert into public.conta_crm_tarea_punto (account_id, tarea_id, lista, orden, texto, responsable_id, vence_at)
    values (p_cuenta, v_id, coalesce(nullif(p ->> 'lista', ''), 'Lista de verificación'), v_i,
            case when jsonb_typeof(p) = 'string' then p #>> '{}' else p ->> 'texto' end,
            nullif(p ->> 'responsable_id', '')::uuid, nullif(p ->> 'vence_at', '')::timestamptz);
  end loop;
  for u in select jsonb_array_elements_text(coalesce(p_datos -> 'colaboradores', '[]')) loop
    insert into public.conta_crm_tarea_persona (tarea_id, user_id, account_id, papel, puesto_por)
    values (v_id, u::uuid, p_cuenta, 'colaborador', auth.uid()) on conflict (tarea_id, user_id) do update set papel = 'colaborador';
  end loop;
  for u in select jsonb_array_elements_text(coalesce(p_datos -> 'observadores', '[]')) loop
    insert into public.conta_crm_tarea_persona (tarea_id, user_id, account_id, papel, puesto_por)
    values (v_id, u::uuid, p_cuenta, 'observador', auth.uid()) on conflict (tarea_id, user_id) do nothing;
  end loop;
  for u in select jsonb_array_elements_text(coalesce(p_datos -> 'depende_de', '[]')) loop
    insert into public.conta_crm_tarea_dependencia (tarea_id, depende_de, account_id) values (v_id, u::uuid, p_cuenta) on conflict do nothing;
  end loop;
  if nullif(p_datos ->> 'recordatorio_at', '') is not null then
    insert into public.conta_crm_tarea_recordatorio (account_id, tarea_id, at) values (p_cuenta, v_id, (p_datos ->> 'recordatorio_at')::timestamptz);
  end if;
  return v_id;
end $$;

-- Una tarea desde una plantilla: título, listas, subtareas y plazo. p_datos admite lo mismo que conta_crm_tarea_crear
-- (manda sobre la plantilla).
create or replace function public.conta_crm_tarea_desde_plantilla(p_plantilla uuid, p_datos jsonb default '{}'::jsonb) returns uuid
language plpgsql security invoker set search_path = public as $$
declare
  pl record; v_id uuid; v_puntos jsonb := '[]'; l jsonb; s jsonb; v_vence timestamptz;
begin
  select * into pl from public.conta_crm_tarea_plantilla where id = p_plantilla and archivado_at is null;
  if pl.id is null then raise exception 'CRM: esa plantilla no existe.' using errcode = 'P0002'; end if;
  for l in select * from jsonb_array_elements(pl.listas) loop
    v_puntos := v_puntos || coalesce((select jsonb_agg(jsonb_build_object('lista', coalesce(l ->> 'nombre', 'Lista de verificación'), 'texto', x))
                                        from jsonb_array_elements_text(coalesce(l -> 'puntos', '[]')) x), '[]');
  end loop;
  v_vence := coalesce(nullif(p_datos ->> 'vence_at', '')::timestamptz,
                      case when pl.dias_vence is null then null
                           else ((now() at time zone 'Europe/Madrid')::date + pl.dias_vence + time '18:00') at time zone 'Europe/Madrid' end);
  v_id := public.conta_crm_tarea_crear(pl.account_id,
    jsonb_build_object('titulo', pl.titulo, 'detalle', pl.detalle, 'prioridad', pl.prioridad, 'etiquetas', to_jsonb(pl.etiquetas),
                       'estimado_min', pl.estimado_min, 'pide_aprobacion', pl.pide_aprobacion, 'puntos', v_puntos,
                       'plantilla_id', pl.id, 'vence_at', v_vence)
    || (p_datos - 'puntos' - 'vence_at'));
  for s in select * from jsonb_array_elements(pl.subtareas) loop
    perform public.conta_crm_tarea_crear(pl.account_id, jsonb_build_object(
      'titulo', s ->> 'titulo', 'padre_id', v_id, 'registro_id', p_datos ->> 'registro_id',
      'responsable_id', coalesce(s ->> 'responsable_id', p_datos ->> 'responsable_id'),
      'vence_at', case when s ? 'dias_vence' then ((now() at time zone 'Europe/Madrid')::date + (s ->> 'dias_vence')::int + time '18:00') at time zone 'Europe/Madrid' end));
  end loop;
  return v_id;
end $$;

-- Las plantillas de serie de un sector (se añaden las que falten, por nombre; el despacho luego las cambia).
create or replace function public.conta_crm_tarea_plantillas_de_serie(p_cuenta uuid, p_sector text) returns integer
language plpgsql security invoker set search_path = public as $$
declare v_n int;
begin
  if p_sector <> 'asesoria' then return 0; end if;
  with n as (
    insert into public.conta_crm_tarea_plantilla (account_id, nombre, sector, titulo, detalle, prioridad, dias_vence, listas, subtareas)
    select p_cuenta, x.nombre, 'asesoria', x.titulo, x.detalle, x.prioridad, x.dias, x.listas, x.subtareas from (values
      ('Cambio de asesoría', 'Cambio de asesoría', 'Traer la documentación de la asesoría anterior y dar de alta al cliente.', 2, 30,
       '[{"nombre": "Documentación", "puntos": ["Revisar escritura y estatutos registrados", "Pedir a la asesoría anterior el diario y los mayores", "Pedir los modelos presentados de los últimos 4 años", "Pedir las cuentas anuales depositadas", "Pedir el certificado de estar al corriente (AEAT y Seguridad Social)", "Comprobar libros registrados en el Registro Mercantil"]},
         {"nombre": "Alta en el despacho", "puntos": ["Firmar el encargo profesional", "Dar de alta la apoderación o colaboración social", "Dar de alta la empresa y sus cuentas bancarias", "Cargar los saldos de apertura", "Configurar el calendario fiscal", "Avisar al cliente de qué enviar cada mes", "Comprobar el primer trimestre completo", "Cerrar con el cliente"]}]'::jsonb,
       '[]'::jsonb),
      ('Alta de autónomo', 'Alta de autónomo', 'Alta en Hacienda (036/037) y en la Seguridad Social (RETA).', 2, 5,
       '[{"nombre": "Alta", "puntos": ["Recibir DNI o NIE y datos bancarios", "Elegir epígrafe de IAE", "Presentar el alta censal", "Presentar el alta en el RETA y pedir la tarifa plana si procede", "Mandar al cliente los justificantes", "Explicar al cliente las obligaciones trimestrales"]}]'::jsonb,
       '[]'::jsonb),
      ('Constitución de sociedad', 'Constitución de sociedad', 'Desde la denominación hasta el alta en Hacienda.', 3, 30,
       '[{"nombre": "Constitución", "puntos": ["Pedir la certificación negativa de denominación", "Abrir la cuenta y depositar el capital", "Redactar los estatutos", "Cita y firma en notaría", "Pedir el NIF provisional", "Liquidar el ITP-AJD (exento)", "Inscribir en el Registro Mercantil", "Pedir el NIF definitivo", "Alta censal y en la Seguridad Social si hay trabajadores"]}]'::jsonb,
       '[]'::jsonb)
    ) as x(nombre, titulo, detalle, prioridad, dias, listas, subtareas)
    on conflict (account_id, nombre) do nothing
    returning 1)
  select count(*) into v_n from n;
  return v_n;
end $$;

-- Revisar (aprobar o devolver) una tarea en revisión: quien la encargó o un administrador.
create or replace function public.conta_crm_tarea_revisar(p_tarea uuid, p_acepta boolean, p_comentario text default null) returns text
language plpgsql security invoker set search_path = public as $$
declare t record;
begin
  select x.id, x.account_id, x.creada_por, public._conta_crm_tarea_estado(x.estado, x.hecha_at, x.archivado_at) estado into t
    from public.conta_crm_tarea x where x.id = p_tarea;
  if t.id is null then raise exception 'CRM: esa tarea no existe o no la ves.' using errcode = 'P0002'; end if;
  if t.estado <> 'revision' then raise exception 'CRM: esa tarea no está en revisión.' using errcode = '22023'; end if;
  if t.creada_por is distinct from auth.uid() and public._conta_crm_mi_rol() <> 'administrador' then
    raise exception 'CRM: la revisa quien la encargó.' using errcode = '42501';
  end if;
  if nullif(btrim(p_comentario), '') is not null then
    insert into public.conta_crm_comentario (account_id, objeto, objeto_id, texto) values (t.account_id, 'tarea', t.id, p_comentario);
  end if;
  update public.conta_crm_tarea set estado = case when p_acepta then 'hecha' else 'en_curso' end where id = p_tarea;
  return case when p_acepta then 'hecha' else 'en_curso' end;
end $$;

-- El cronómetro: empezar (para el que tuviera en marcha) o parar. Devuelve los minutos apuntados al parar.
create or replace function public.conta_crm_tarea_cronometro(p_tarea uuid, p_accion text) returns integer
language plpgsql security invoker set search_path = public as $$
declare v_min int; v_cuenta uuid;
begin
  update public.conta_crm_tarea_tiempo set fin_at = now() where user_id = auth.uid() and fin_at is null
  returning minutos into v_min;
  if p_accion = 'empezar' then
    select account_id into v_cuenta from public.conta_crm_tarea where id = p_tarea;
    if v_cuenta is null then raise exception 'CRM: esa tarea no existe o no la ves.' using errcode = 'P0002'; end if;
    insert into public.conta_crm_tarea_tiempo (account_id, tarea_id) values (v_cuenta, p_tarea);
  end if;
  return v_min;
end $$;

-- Las tareas de una vista. p_vista: hago, ayudo, encargue, observo, todas, ficha, conversacion, subtareas.
-- p_filtro: {"registro_id", "conversacion_id", "padre_id", "estados": [...], "hechas": bool, "desde", "hasta",
-- "texto", "etiqueta", "responsable_id"}. Con su progreso, lo que la bloquea, archivos y comentarios sin leer.
create or replace function public.conta_crm_tareas(p_cuenta uuid, p_vista text default 'hago', p_filtro jsonb default '{}'::jsonb,
                                                   p_limite integer default 500)
returns table (id uuid, titulo text, estado text, prioridad smallint, vence_at timestamptz, empieza_at timestamptz,
               responsable_id uuid, creada_por uuid, registro_id uuid, registro_titulo text, conversacion_id uuid, padre_id uuid,
               etiquetas text[], pide_aprobacion boolean, repetir jsonb, orden double precision, creado_at timestamptz,
               hecha_at timestamptz, esperando_motivo text, esperando_hasta timestamptz, mi_papel text,
               puntos_total integer, puntos_hechos integer, subtareas_total integer, subtareas_hechas integer,
               bloqueada boolean, archivos integer, sin_leer integer, minutos integer, estimado_min integer)
-- force_custom_plan: con el plan genérico (a partir de la 6.ª llamada en una sesión) la consulta, que cambia según la
-- vista, pasaba de 0,3 s a más de 40 s con 100.000 tareas.
language plpgsql stable security invoker set search_path = public set plan_cache_mode = force_custom_plan as $$
#variable_conflict use_column
declare
  v_yo uuid := auth.uid();
  v_hechas boolean := coalesce((p_filtro ->> 'hechas')::boolean, false);
  v_estados text[] := (select array_agg(e) from jsonb_array_elements_text(p_filtro -> 'estados') e);
  v_texto text := nullif(btrim(p_filtro ->> 'texto'), '');
begin
  return query
  with mias as (select m.tarea_id, m.papel from public._conta_crm_mis_papeles(p_cuenta) m),
  t as (
    select t.*, public._conta_crm_tarea_estado(t.estado, t.hecha_at, t.archivado_at) est,
           case when t.responsable_id = v_yo then 'responsable' when m.papel is not null then m.papel
                when t.creada_por = v_yo then 'encargo' else null end papel
      from public.conta_crm_tarea t left join mias m on m.tarea_id = t.id
     where t.account_id = p_cuenta
       and case p_vista
             when 'hago' then t.responsable_id = v_yo
             when 'ayudo' then m.papel = 'colaborador'
             when 'encargue' then t.creada_por = v_yo and t.responsable_id is distinct from v_yo
             when 'observo' then m.papel = 'observador'
             when 'ficha' then t.registro_id = (p_filtro ->> 'registro_id')::uuid
             when 'conversacion' then t.conversacion_id = (p_filtro ->> 'conversacion_id')::uuid
             when 'subtareas' then t.padre_id = (p_filtro ->> 'padre_id')::uuid
             else true end
       and (p_vista in ('subtareas') or v_hechas or (t.hecha_at is null and t.archivado_at is null)
            or t.hecha_at > now() - interval '1 day')
       and (v_estados is null or public._conta_crm_tarea_estado(t.estado, t.hecha_at, t.archivado_at) = any (v_estados))
       and (p_filtro ->> 'desde' is null or coalesce(t.vence_at, t.empieza_at) >= (p_filtro ->> 'desde')::timestamptz)
       and (p_filtro ->> 'hasta' is null or coalesce(t.empieza_at, t.vence_at) < (p_filtro ->> 'hasta')::timestamptz)
       and (p_filtro ->> 'responsable_id' is null or t.responsable_id = (p_filtro ->> 'responsable_id')::uuid)
       and (p_filtro ->> 'etiqueta' is null or (p_filtro ->> 'etiqueta') = any (t.etiquetas))
       and (v_texto is null or t.titulo ilike '%' || v_texto || '%')
     order by (t.hecha_at is not null or t.archivado_at is not null), t.vence_at nulls last, t.prioridad desc, t.creado_at desc
     limit greatest(1, least(p_limite, 2000)))
  select t.id, t.titulo, t.est, t.prioridad, t.vence_at, t.empieza_at, t.responsable_id, t.creada_por, t.registro_id,
         r.titulo, t.conversacion_id, t.padre_id, t.etiquetas, t.pide_aprobacion, t.repetir, t.orden, t.creado_at, t.hecha_at,
         t.esperando_motivo, t.esperando_hasta, t.papel,
         coalesce(pu.n, 0), coalesce(pu.h, 0), coalesce(st.n, 0), coalesce(st.h, 0),
         exists (select 1 from public.conta_crm_tarea_dependencia d join public.conta_crm_tarea o on o.id = d.depende_de
                  where d.tarea_id = t.id and o.hecha_at is null and o.archivado_at is null),
         (select count(*)::int from public.conta_crm_archivo a where a.objeto = 'tarea' and a.objeto_id = t.id and a.borrado_at is null),
         (select count(*)::int from public.conta_crm_comentario c
           where c.objeto = 'tarea' and c.objeto_id = t.id and c.tipo = 'mensaje' and c.borrado_at is null and c.autor_id is distinct from v_yo
             and c.creado_at > coalesce((select l.leido_at from public.conta_crm_lectura l where l.user_id = v_yo and l.objeto = 'tarea' and l.objeto_id = t.id), '-infinity')),
         (select coalesce(sum(coalesce(x.minutos, round(extract(epoch from now() - x.inicio_at) / 60)::int)), 0)::int
            from public.conta_crm_tarea_tiempo x where x.tarea_id = t.id),
         t.estimado_min
    from t
    left join public.conta_crm_registro r on r.id = t.registro_id
    left join lateral (select count(*)::int n, count(*) filter (where p.hecho_at is not null)::int h
                         from public.conta_crm_tarea_punto p where p.tarea_id = t.id) pu on true
    left join lateral (select count(*)::int n, count(*) filter (where s.hecha_at is not null)::int h
                         from public.conta_crm_tarea s where s.padre_id = t.id and s.archivado_at is null) st on true;
end $$;

-- Los comentarios de una cosa, del más nuevo hacia atrás, con sus archivos; y hasta dónde había leído yo.
create or replace function public.conta_crm_comentarios(p_objeto text, p_id uuid, p_antes timestamptz default null, p_limite integer default 100)
returns table (id uuid, tipo text, autor_id uuid, autor text, texto text, menciones uuid[], menciona_equipos text[], respuesta_a uuid,
               reacciones jsonb, datos jsonb, editado_at timestamptz, borrado_at timestamptz, creado_at timestamptz, archivos jsonb,
               objeto text, objeto_id uuid, leido_hasta timestamptz)
language sql stable security invoker set search_path = public as $$
  select c.id, c.tipo, c.autor_id, public._conta_crm_persona_nombre(c.account_id, c.autor_id), c.texto, c.menciones, c.menciona_equipos,
         c.respuesta_a, c.reacciones, c.datos, c.editado_at, c.borrado_at, c.creado_at,
         coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'nombre', a.nombre, 'ruta', a.ruta, 'tipo_mime', a.tipo_mime, 'bytes', a.bytes) order by a.creado_at)
                     from public.conta_crm_archivo a where a.comentario_id = c.id and a.borrado_at is null), '[]'),
         c.objeto, c.objeto_id,
         (select l.leido_at from public.conta_crm_lectura l where l.user_id = auth.uid() and l.objeto = p_objeto and l.objeto_id = p_id)
    from public.conta_crm_comentario c
   where c.objeto = p_objeto and c.objeto_id = p_id and (p_antes is null or c.creado_at < p_antes)
   order by c.creado_at desc
   limit greatest(1, least(p_limite, 500))
$$;

-- Las notas de una ficha: las suyas, las de sus conversaciones y las de sus tareas (sin las líneas de sistema).
create or replace function public.conta_crm_notas_de_ficha(p_registro uuid, p_limite integer default 200)
returns table (id uuid, objeto text, objeto_id uuid, autor_id uuid, autor text, texto text, creado_at timestamptz, archivos integer)
language sql stable security invoker set search_path = public as $$
  select c.id, c.objeto, c.objeto_id, c.autor_id, public._conta_crm_persona_nombre(c.account_id, c.autor_id), c.texto, c.creado_at,
         (select count(*)::int from public.conta_crm_archivo a where a.comentario_id = c.id and a.borrado_at is null)
    from public.conta_crm_comentario c
   where c.tipo = 'mensaje' and c.borrado_at is null
     and ((c.objeto = 'registro' and c.objeto_id = p_registro)
       or (c.objeto = 'conversacion' and c.objeto_id in (select v.id from public.conta_crm_canal_conversacion v where v.registro_id = p_registro))
       or (c.objeto = 'tarea' and c.objeto_id in (select t.id from public.conta_crm_tarea t where t.registro_id = p_registro)))
   order by c.creado_at desc
   limit greatest(1, least(p_limite, 1000))
$$;

-- Marcar como leído hasta ahora.
create or replace function public.conta_crm_marcar_leido(p_objeto text, p_id uuid) returns void
language plpgsql security invoker set search_path = public as $$
declare v_cuenta uuid;
begin
  if not public._conta_crm_veo(p_objeto, p_id) then return; end if;
  v_cuenta := public._conta_crm_cuenta_de(p_objeto, p_id);
  insert into public.conta_crm_lectura (user_id, objeto, objeto_id, account_id, leido_at) values (auth.uid(), p_objeto, p_id, v_cuenta, now())
  on conflict (user_id, objeto, objeto_id) do update set leido_at = now();
end $$;

-- Cuántos comentarios sin leer tengo en cada una de estas cosas (para la cifra de la lista de la bandeja).
create or replace function public.conta_crm_sin_leer(p_objeto text, p_ids uuid[])
returns table (objeto_id uuid, sin_leer integer)
language sql stable security invoker set search_path = public as $$
  select c.objeto_id, count(*)::int
    from public.conta_crm_comentario c
    left join public.conta_crm_lectura l on l.user_id = auth.uid() and l.objeto = c.objeto and l.objeto_id = c.objeto_id
   where c.objeto = p_objeto and c.objeto_id = any (p_ids) and c.tipo = 'mensaje' and c.borrado_at is null
     and c.autor_id is distinct from auth.uid() and c.creado_at > coalesce(l.leido_at, '-infinity')
   group by c.objeto_id
$$;

-- Reaccionar (o quitar la reacción) a un comentario.
create or replace function public.conta_crm_reaccionar(p_comentario uuid, p_emoji text) returns jsonb
language plpgsql security invoker set search_path = public as $$
declare v jsonb; v_lista jsonb; v_yo text := auth.uid()::text;
begin
  if p_emoji is null or length(p_emoji) not between 1 and 16 then raise exception 'CRM: reacción no válida.' using errcode = '22023'; end if;
  select reacciones into v from public.conta_crm_comentario where id = p_comentario;
  if v is null then raise exception 'CRM: ese comentario no existe o no lo ves.' using errcode = 'P0002'; end if;
  v_lista := coalesce(v -> p_emoji, '[]');
  if v_lista ? v_yo then v_lista := v_lista - v_yo; else v_lista := v_lista || to_jsonb(v_yo); end if;
  v := case when jsonb_array_length(v_lista) = 0 then v - p_emoji else jsonb_set(v, array[p_emoji], v_lista) end;
  update public.conta_crm_comentario set reacciones = v where id = p_comentario;
  return v;
end $$;

-- ── 9 · El repaso de cada minuto: recordatorios, vencidas y esperas que acaban ─────────────────────────────────────

create or replace function public.conta_crm_tareas_repasar(p_lote integer default 500) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r record; v_rec int := 0; v_ven int := 0; v_esp int := 0;
begin
  for r in select x.id, x.user_id, t.id tarea_id, t.account_id, t.titulo, t.registro_id from public.conta_crm_tarea_recordatorio x
             join public.conta_crm_tarea t on t.id = x.tarea_id
            where x.enviado_at is null and x.at <= now() order by x.at limit p_lote for update of x skip locked loop
    perform public._conta_crm_avisar(r.account_id, r.user_id, 'Recordatorio: «' || r.titulo || '»', 'tarea', r.tarea_id, r.registro_id);
    update public.conta_crm_tarea_recordatorio set enviado_at = now() where id = r.id;
    v_rec := v_rec + 1;
  end loop;
  for r in select t.id, t.account_id, t.titulo, t.registro_id, coalesce(t.responsable_id, t.creada_por) quien, t.creada_por, t.responsable_id
             from public.conta_crm_tarea t
            where t.hecha_at is null and t.archivado_at is null and t.vencida_avisada_at is null and t.vence_at is not null and t.vence_at < now()
            order by t.vence_at limit p_lote for update skip locked loop
    perform public._conta_crm_avisar(r.account_id, r.quien, 'Vencida: «' || r.titulo || '»', 'tarea', r.id, r.registro_id);
    update public.conta_crm_tarea set vencida_avisada_at = now() where id = r.id;
    v_ven := v_ven + 1;
  end loop;
  for r in select t.id, t.account_id, t.titulo, t.registro_id, t.responsable_id from public.conta_crm_tarea t
            where t.estado = 'esperando' and t.esperando_hasta is not null and t.esperando_hasta <= now() and t.hecha_at is null
            limit p_lote for update skip locked loop
    perform public._conta_crm_avisar(r.account_id, r.responsable_id, 'Se acabó la espera: «' || r.titulo || '»', 'tarea', r.id, r.registro_id);
    update public.conta_crm_tarea set estado = 'pendiente' where id = r.id;
    v_esp := v_esp + 1;
  end loop;
  return jsonb_build_object('recordatorios', v_rec, 'vencidas', v_ven, 'esperas', v_esp);
end $$;

-- ── 10 · Permisos ──────────────────────────────────────────────────────────────────────────────────────────────────

revoke all on public.conta_crm_tarea_persona, public.conta_crm_tarea_punto, public.conta_crm_tarea_dependencia,
  public.conta_crm_tarea_tiempo, public.conta_crm_tarea_recordatorio, public.conta_crm_tarea_plantilla,
  public.conta_crm_comentario, public.conta_crm_lectura, public.conta_crm_archivo from anon, authenticated;
grant all on public.conta_crm_tarea_persona, public.conta_crm_tarea_punto, public.conta_crm_tarea_dependencia,
  public.conta_crm_tarea_tiempo, public.conta_crm_tarea_recordatorio, public.conta_crm_tarea_plantilla,
  public.conta_crm_comentario, public.conta_crm_lectura, public.conta_crm_archivo to service_role;
grant select, insert, update, delete on public.conta_crm_tarea_persona, public.conta_crm_tarea_punto, public.conta_crm_tarea_dependencia,
  public.conta_crm_tarea_tiempo, public.conta_crm_tarea_recordatorio, public.conta_crm_tarea_plantilla, public.conta_crm_lectura to authenticated;
-- Los comentarios y los archivos no se borran: se marcan.
grant select, insert, update on public.conta_crm_comentario, public.conta_crm_archivo to authenticated;

revoke all on function public._conta_crm_persona_nombre(uuid, uuid) from public, anon;
revoke all on function public._conta_crm_avisar(uuid, uuid, text, text, uuid, uuid) from public, anon, authenticated;
revoke all on function public._conta_crm_cuenta_de(text, uuid) from public, anon;
revoke all on function public._conta_crm_mis_tareas(boolean) from public, anon;
revoke all on function public._conta_crm_mis_papeles(uuid) from public, anon;
revoke all on function public._conta_crm_tarea_permiso(uuid, boolean) from public, anon;
revoke all on function public._conta_crm_veo(text, uuid) from public, anon;
revoke all on function public._conta_crm_tarea_siguiente(public.conta_crm_tarea) from public, anon, authenticated;
revoke all on function public._conta_crm_tarea_b_estado() from public, anon, authenticated;
revoke all on function public._conta_crm_tarea_c_despues() from public, anon, authenticated;
revoke all on function public._conta_crm_tarea_hija_antes() from public, anon, authenticated;
revoke all on function public._conta_crm_comentario_antes() from public, anon, authenticated;
revoke all on function public._conta_crm_comentario_despues() from public, anon, authenticated;
revoke all on function public._conta_crm_archivo_antes() from public, anon, authenticated;
revoke all on function public.conta_crm_tareas_repasar(integer) from public, anon, authenticated;
grant execute on function public._conta_crm_persona_nombre(uuid, uuid), public._conta_crm_cuenta_de(text, uuid), public._conta_crm_mis_tareas(boolean), public._conta_crm_mis_papeles(uuid),
  public._conta_crm_tarea_permiso(uuid, boolean), public._conta_crm_veo(text, uuid) to authenticated;
grant execute on function public.conta_crm_tareas_repasar(integer) to service_role;
do $$
declare f text;
begin
  foreach f in array array['public.conta_crm_tarea_crear(uuid, jsonb)', 'public.conta_crm_tarea_desde_plantilla(uuid, jsonb)',
                           'public.conta_crm_tarea_plantillas_de_serie(uuid, text)', 'public.conta_crm_tarea_revisar(uuid, boolean, text)',
                           'public.conta_crm_tarea_cronometro(uuid, text)', 'public.conta_crm_tareas(uuid, text, jsonb, integer)',
                           'public.conta_crm_comentarios(text, uuid, timestamptz, integer)', 'public.conta_crm_notas_de_ficha(uuid, integer)',
                           'public.conta_crm_marcar_leido(text, uuid)', 'public.conta_crm_sin_leer(text, uuid[])',
                           'public.conta_crm_reaccionar(uuid, text)'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;

-- ── 11 · El bucket privado y sus políticas (si existe storage: la base local no lo tiene) ──────────────────────────
-- Leer: solo lo que tiene su fila en conta_crm_archivo y se ve (la RLS de esa tabla hace el resto). Subir: en la
-- carpeta de una de mis cuentas.
do $$
begin
  if to_regclass('storage.buckets') is null then return; end if;
  insert into storage.buckets (id, name, public, file_size_limit) values ('conta-crm', 'conta-crm', false, 26214400) on conflict (id) do nothing;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'conta_crm_archivo_leer') then
    create policy conta_crm_archivo_leer on storage.objects for select to authenticated
      using (bucket_id = 'conta-crm' and exists (select 1 from public.conta_crm_archivo a where a.ruta = name and a.borrado_at is null));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'conta_crm_archivo_subir') then
    create policy conta_crm_archivo_subir on storage.objects for insert to authenticated
      with check (bucket_id = 'conta-crm'
                  and (storage.foldername(name))[1] = any (select a::text from unnest(public.current_user_account_ids()) a));
  end if;
end $$;

-- ── 12 · pg_cron y el encaje con los permisos de ERP10 ─────────────────────────────────────────────────────────────

do $$
begin
  if to_regclass('cron.job') is not null and exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-crm-tareas') then perform cron.unschedule('conta-crm-tareas'); end if;
    perform cron.schedule('conta-crm-tareas', '* * * * *', $cron$select public.conta_crm_tareas_repasar()$cron$);
  end if;
end $$;

do $$
declare t text;
begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
  if to_regprocedure('public._acc_politica_poner(text)') is not null then
    for t in select r.recurso from public.conta_acceso_recurso r
              where r.tipo = 'tabla' and r.propia
                and r.recurso in ('conta_crm_tarea_persona', 'conta_crm_tarea_punto', 'conta_crm_tarea_dependencia', 'conta_crm_tarea_tiempo',
                                  'conta_crm_tarea_recordatorio', 'conta_crm_tarea_plantilla', 'conta_crm_comentario', 'conta_crm_lectura',
                                  'conta_crm_archivo') loop
      perform public._acc_politica_poner(t);
    end loop;
  end if;
end $$;
