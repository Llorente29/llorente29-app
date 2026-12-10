-- supabase/migrations/20261210T1830_crm01_nucleo.sql
--
-- CRM01 · El núcleo del CRM de Sumied, sus permisos y el contrato con WhatsApp y correo (proyecto «CRM y Renta»,
-- encargo 1, Julio 10/12/2026; diseño: «Motor del CRM de Sumied: diseño técnico»). SOLO AÑADE: tablas y funciones
-- nuevas, todas conta_crm_* (las conta_crm y conta_crm_bitrix de la conexión con un CRM externo no se tocan).
--
--   1. Las piezas genéricas, por cuenta y con RLS: objeto (tipo de ficha), atributo (sus campos), embudo y paso,
--      registro (cada ficha: los campos fijos en columnas con índice y los de la plantilla en «datos», jsonb con
--      índice), actividad (el historial único: solo se añade), tarea, vista (guardada) y evento (la tabla de salida de
--      las automatizaciones: cada cambio escribe su evento en la MISMA transacción, por disparador).
--   2. Los permisos del CRM, aplicados en la base: Administrador (todo), Encargado (su equipo), Empleado (lo suyo y lo
--      que no tiene dueño) y Solo lectura (ve todo, no cambia nada), en conta_crm_rol. Sin fila: Administrador quien
--      es admin de la cuenta y Empleado el resto. Son los usuarios de Sumied (user_profiles / conta_usuario): esto no
--      es un segundo sistema de usuarios, es el papel de cada uno dentro del CRM.
--   3. El registro de cambios inmutable: cada cambio de una ficha deja una actividad «cambio» con quién, cuándo, antes,
--      después y origen (pantalla, móvil, automatización, importación, módulo…). La actividad no se cambia ni se borra.
--   4. Borrar es archivar: la ficha archivada se recupera 30 días; borrar del todo solo un administrador, y queda
--      constancia en conta_crm_borrado.
--   5. EL CONTRATO con el hilo «WhatsApp y correo» (no se cambia sin avisarle):
--        conta_crm_registrar_actividad(p_cuenta uuid, p_registro uuid, p_tipo text, p_datos jsonb, p_origen text) → uuid
--        conta_crm_buscar_registro_por_contacto(p_cuenta uuid, p_telefono text, p_email text) → uuid
--      y cada actividad registrada escribe su evento en conta_crm_evento.
--   6. La API interna para módulos (Renta, Impagados): crear objeto, crear embudo, crear ficha, mover, archivar.
--
-- Encaja con los permisos de ERP10 (20261211T0200/0210): conta_crm_* casa con la regla 51 (despacho · clientes), así
-- que se clasifica y sus tablas (solo las de este fichero, por su nombre) llevan acc_limite como las demás tablas de
-- clientes del despacho. Si esas funciones no están, no se llaman.
-- No lee ni escribe nada que exista. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261210T1830_crm01_nucleo.down.sql

-- ── 0 · Ayudas puras ───────────────────────────────────────────────────────────────────────────────────────────────

-- Un teléfono en E.164: solo dígitos y «+»; «00» delante es «+»; 9 cifras españolas (6, 7, 8, 9) llevan +34; de 10 a
-- 15 cifras sin «+» ya traen su país (así los da Meta: 34600000000, 447700900000) y llevan «+». Lo que no se entiende
-- se devuelve con sus dígitos (nunca se inventa un país). Vacío → null.
create or replace function public._conta_crm_tel(p text) returns text
language plpgsql immutable set search_path = public as $$
declare
  v text;
begin
  if p is null then return null; end if;
  v := regexp_replace(p, '[^0-9+]', '', 'g');
  v := case when left(v, 1) = '+' then '+' || replace(substr(v, 2), '+', '') else replace(v, '+', '') end;
  if v like '00%' then v := '+' || substr(v, 3); end if;
  if v ~ '^[6789][0-9]{8}$' then return '+34' || v; end if;
  if v ~ '^[1-9][0-9]{9,14}$' then return '+' || v; end if;
  if v ~ '^\+[0-9]{6,15}$' then return v; end if;
  return nullif(v, '');
end $$;
comment on function public._conta_crm_tel(text) is 'CRM01 · Un teléfono en E.164 (+34 por defecto para 9 cifras españolas).';

create or replace function public._conta_crm_correo(p text) returns text
language sql immutable set search_path = public as $$
  select nullif(lower(trim(p)), '')
$$;
comment on function public._conta_crm_correo(text) is 'CRM01 · Un correo en minúsculas y sin espacios.';

-- ── 1 · Los papeles del CRM ────────────────────────────────────────────────────────────────────────────────────────

create table if not exists public.conta_crm_rol (
  account_id uuid not null references public.accounts(id) on delete cascade,
  user_id uuid not null,
  rol text not null check (rol in ('administrador', 'encargado', 'empleado', 'lectura')),
  equipo text check (equipo is null or length(trim(equipo)) between 1 and 60),
  cambiado_por uuid,
  cambiado_at timestamptz not null default now(),
  primary key (account_id, user_id)
);
comment on table public.conta_crm_rol is
  'CRM01 · El papel de cada usuario de Sumied en el CRM de su despacho y su equipo. Sin fila: administrador si es admin de la cuenta, empleado si no.';
alter table public.conta_crm_rol enable row level security;

-- El papel de quien llama en la cuenta abierta. Una vez por consulta (las políticas lo llaman como (select …)).
create or replace function public._conta_crm_mi_rol() returns text
language sql stable security definer set search_path = public as $$
  select case
    when auth.uid() is null then null
    when public.current_user_is_admin() then 'administrador'
    else coalesce(
      (select r.rol from public.conta_crm_rol r where r.account_id = public._cuenta_activa() and r.user_id = auth.uid()),
      case when public.current_user_is_admin_of(public._cuenta_activa()) then 'administrador' else 'empleado' end)
  end
$$;
comment on function public._conta_crm_mi_rol() is 'CRM01 · El papel en el CRM de quien llama, en su cuenta abierta.';

create or replace function public._conta_crm_mi_equipo() returns text
language sql stable security definer set search_path = public as $$
  select r.equipo from public.conta_crm_rol r where r.account_id = public._cuenta_activa() and r.user_id = auth.uid()
$$;

-- El equipo de una persona en una cuenta (para sellar el de la ficha).
create or replace function public._conta_crm_equipo_de(p_cuenta uuid, p_user uuid) returns text
language sql stable security definer set search_path = public as $$
  select r.equipo from public.conta_crm_rol r where r.account_id = p_cuenta and r.user_id = p_user
$$;

-- ¿Puede quien llama ver / cambiar una ficha con este responsable y este equipo? Para las funciones (las políticas
-- repiten la misma expresión en línea para que el planificador la resuelva una vez).
create or replace function public._conta_crm_puede(p_cuenta uuid, p_responsable uuid, p_equipo text, p_cambiar boolean)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare
  v_rol text;
begin
  if auth.uid() is null then return true; end if;  -- el servidor (service_role, funciones, el trabajador)
  if not public.belongs_to_account(p_cuenta) then return false; end if;
  v_rol := public._conta_crm_mi_rol();
  if v_rol = 'administrador' then return true; end if;
  if v_rol = 'lectura' then return not p_cambiar; end if;
  if p_responsable is null or p_responsable = auth.uid() then return true; end if;
  return v_rol = 'encargado' and p_equipo is not null and p_equipo = public._conta_crm_mi_equipo();
end $$;

-- Los administradores del CRM de la cuenta reparten los papeles.
drop policy if exists conta_crm_rol_leer on public.conta_crm_rol;
create policy conta_crm_rol_leer on public.conta_crm_rol for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));
drop policy if exists conta_crm_rol_admin on public.conta_crm_rol;
create policy conta_crm_rol_admin on public.conta_crm_rol for all to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]) and (select public._conta_crm_mi_rol()) = 'administrador')
  with check (account_id = any ((select public.current_user_account_ids())::uuid[]) and (select public._conta_crm_mi_rol()) = 'administrador');

-- ── 2 · La configuración: objeto, atributo, embudo, paso, vista ─────────────────────────────────────────────────────

create table if not exists public.conta_crm_objeto (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  clave text not null check (clave ~ '^[a-z][a-z0-9_]{0,39}$'),
  nombre text not null check (length(trim(nombre)) between 1 and 60),
  nombre_plural text not null check (length(trim(nombre_plural)) between 1 and 60),
  icono text,
  -- El módulo dueño (renta, impagados…): lo crea y lo mantiene él. Null = de la cuenta.
  modulo text check (modulo is null or modulo ~ '^[a-z][a-z0-9_]{0,39}$'),
  plantilla text,
  orden int not null default 0,
  creado_at timestamptz not null default now(),
  archivado_at timestamptz,
  constraint conta_crm_objeto_clave_key unique (account_id, clave)
);
comment on table public.conta_crm_objeto is 'CRM01 · Los tipos de ficha de cada cuenta (prospecto, expediente de renta, solicitud de viaje…).';

create table if not exists public.conta_crm_atributo (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  objeto_id uuid not null references public.conta_crm_objeto(id) on delete cascade,
  clave text not null check (clave ~ '^[a-z][a-z0-9_]{0,39}$'),
  nombre text not null check (length(trim(nombre)) between 1 and 60),
  tipo text not null check (tipo in ('texto', 'texto_largo', 'numero', 'importe', 'fecha', 'fecha_hora', 'si_no', 'lista',
                                     'lista_multiple', 'persona', 'enlace', 'telefono', 'correo', 'archivo')),
  -- lista: {"opciones": [{"clave": "renta", "nombre": "Renta", "precio": 78.65}]}; enlace: {"objeto": "cliente"}.
  opciones jsonb not null default '{}'::jsonb check (jsonb_typeof(opciones) = 'object'),
  obligatorio boolean not null default false,
  -- Campo sensible (IBAN, datos de renta): la pantalla lo oculta a quien no deba verlo (permisos por campo, fase 2).
  sensible boolean not null default false,
  orden int not null default 0,
  creado_at timestamptz not null default now(),
  archivado_at timestamptz,
  constraint conta_crm_atributo_clave_key unique (objeto_id, clave)
);
create index if not exists conta_crm_atributo_objeto_idx on public.conta_crm_atributo (account_id, objeto_id, orden);
comment on table public.conta_crm_atributo is 'CRM01 · Los campos de cada objeto. Su valor vive en conta_crm_registro.datos ->> clave.';

create table if not exists public.conta_crm_embudo (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  objeto_id uuid not null references public.conta_crm_objeto(id) on delete cascade,
  clave text not null check (clave ~ '^[a-z][a-z0-9_]{0,39}$'),
  nombre text not null check (length(trim(nombre)) between 1 and 60),
  orden int not null default 0,
  creado_at timestamptz not null default now(),
  archivado_at timestamptz,
  constraint conta_crm_embudo_clave_key unique (objeto_id, clave)
);
create index if not exists conta_crm_embudo_cuenta_idx on public.conta_crm_embudo (account_id, objeto_id);
comment on table public.conta_crm_embudo is 'CRM01 · Los embudos de cada objeto.';

create table if not exists public.conta_crm_paso (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  embudo_id uuid not null references public.conta_crm_embudo(id) on delete cascade,
  clave text not null check (clave ~ '^[a-z][a-z0-9_]{0,39}$'),
  nombre text not null check (length(trim(nombre)) between 1 and 60),
  orden int not null default 0,
  color text check (color is null or color ~ '^#[0-9A-Fa-f]{6}$'),
  -- Días que una ficha debería estar como mucho en este paso (aviso de atasco). Null = sin límite.
  dias_max int check (dias_max is null or dias_max between 1 and 3650),
  -- El paso cierra la ficha: ganado o perdido. Null = sigue abierta.
  cierre text check (cierre is null or cierre in ('ganado', 'perdido')),
  creado_at timestamptz not null default now(),
  archivado_at timestamptz,
  constraint conta_crm_paso_clave_key unique (embudo_id, clave)
);
create index if not exists conta_crm_paso_embudo_idx on public.conta_crm_paso (embudo_id, orden);
comment on table public.conta_crm_paso is 'CRM01 · Los pasos de cada embudo, en orden, con su límite de días y si cierran (ganado o perdido).';

create table if not exists public.conta_crm_vista (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  objeto_id uuid not null references public.conta_crm_objeto(id) on delete cascade,
  -- Null = compartida con la cuenta (la crea un administrador); si no, de esa persona.
  dueno_id uuid,
  nombre text not null check (length(trim(nombre)) between 1 and 60),
  -- {"tipo": "embudo"|"tabla", "embudo": "<clave>", "filtros": [...], "orden": [...], "columnas": [...]}
  config jsonb not null default '{}'::jsonb check (jsonb_typeof(config) = 'object'),
  orden int not null default 0,
  creado_at timestamptz not null default now()
);
create index if not exists conta_crm_vista_objeto_idx on public.conta_crm_vista (account_id, objeto_id);
comment on table public.conta_crm_vista is 'CRM01 · Las vistas guardadas: compartidas (dueño null) o de una persona.';

-- La configuración la lee toda la cuenta y la cambia solo un administrador del CRM (o el servidor).
alter table public.conta_crm_objeto enable row level security;
drop policy if exists conta_crm_objeto_leer on public.conta_crm_objeto;
create policy conta_crm_objeto_leer on public.conta_crm_objeto for select to authenticated using (account_id = any ((select public.current_user_account_ids())::uuid[]));
drop policy if exists conta_crm_objeto_admin on public.conta_crm_objeto;
create policy conta_crm_objeto_admin on public.conta_crm_objeto for all to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]) and (select public._conta_crm_mi_rol()) = 'administrador')
  with check (account_id = any ((select public.current_user_account_ids())::uuid[]) and (select public._conta_crm_mi_rol()) = 'administrador');
alter table public.conta_crm_atributo enable row level security;
drop policy if exists conta_crm_atributo_leer on public.conta_crm_atributo;
create policy conta_crm_atributo_leer on public.conta_crm_atributo for select to authenticated using (account_id = any ((select public.current_user_account_ids())::uuid[]));
drop policy if exists conta_crm_atributo_admin on public.conta_crm_atributo;
create policy conta_crm_atributo_admin on public.conta_crm_atributo for all to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]) and (select public._conta_crm_mi_rol()) = 'administrador')
  with check (account_id = any ((select public.current_user_account_ids())::uuid[]) and (select public._conta_crm_mi_rol()) = 'administrador');
alter table public.conta_crm_embudo enable row level security;
drop policy if exists conta_crm_embudo_leer on public.conta_crm_embudo;
create policy conta_crm_embudo_leer on public.conta_crm_embudo for select to authenticated using (account_id = any ((select public.current_user_account_ids())::uuid[]));
drop policy if exists conta_crm_embudo_admin on public.conta_crm_embudo;
create policy conta_crm_embudo_admin on public.conta_crm_embudo for all to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]) and (select public._conta_crm_mi_rol()) = 'administrador')
  with check (account_id = any ((select public.current_user_account_ids())::uuid[]) and (select public._conta_crm_mi_rol()) = 'administrador');
alter table public.conta_crm_paso enable row level security;
drop policy if exists conta_crm_paso_leer on public.conta_crm_paso;
create policy conta_crm_paso_leer on public.conta_crm_paso for select to authenticated using (account_id = any ((select public.current_user_account_ids())::uuid[]));
drop policy if exists conta_crm_paso_admin on public.conta_crm_paso;
create policy conta_crm_paso_admin on public.conta_crm_paso for all to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]) and (select public._conta_crm_mi_rol()) = 'administrador')
  with check (account_id = any ((select public.current_user_account_ids())::uuid[]) and (select public._conta_crm_mi_rol()) = 'administrador');

alter table public.conta_crm_vista enable row level security;
drop policy if exists conta_crm_vista_leer on public.conta_crm_vista;
create policy conta_crm_vista_leer on public.conta_crm_vista for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]) and (dueno_id is null or dueno_id = (select auth.uid())));
drop policy if exists conta_crm_vista_cambiar on public.conta_crm_vista;
create policy conta_crm_vista_cambiar on public.conta_crm_vista for all to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[])
         and (dueno_id = (select auth.uid()) or (dueno_id is null and (select public._conta_crm_mi_rol()) = 'administrador')))
  with check (account_id = any ((select public.current_user_account_ids())::uuid[])
         and (dueno_id = (select auth.uid()) or (dueno_id is null and (select public._conta_crm_mi_rol()) = 'administrador')));

-- ── 3 · Las fichas ─────────────────────────────────────────────────────────────────────────────────────────────────

create table if not exists public.conta_crm_registro (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  objeto_id uuid not null references public.conta_crm_objeto(id),
  embudo_id uuid references public.conta_crm_embudo(id),
  paso_id uuid references public.conta_crm_paso(id),
  titulo text not null check (length(trim(titulo)) between 1 and 200),
  responsable_id uuid,
  -- El equipo del responsable, sellado al asignar (lo usa el permiso del Encargado).
  equipo text,
  telefono text,
  correo text,
  nif text,
  importe numeric(14, 2),
  origen text,
  -- El cliente de Sumied en que se convierte (un solo cliente: la ficha de party que ya existe). Sin clave ajena para
  -- no tomar ningún cierre sobre party (es del proyecto «Migrar Cegid»); lo comprueba quien lo escribe.
  party_id uuid,
  datos jsonb not null default '{}'::jsonb check (jsonb_typeof(datos) = 'object'),
  -- Lo que se busca con ⌘K: título, teléfono, correo y NIF, en minúsculas y sin acentos (lo escribe el disparador).
  busca text not null default '',
  paso_desde timestamptz not null default now(),
  ultima_actividad_at timestamptz not null default now(),
  creado_at timestamptz not null default now(),
  creado_por uuid,
  actualizado_at timestamptz not null default now(),
  archivado_at timestamptz,
  archivado_por uuid,
  constraint conta_crm_registro_paso_con_embudo check (paso_id is null or embudo_id is not null)
);
comment on table public.conta_crm_registro is
  'CRM01 · Las fichas del CRM. Campos fijos en columnas con índice; los de la plantilla en datos (jsonb). Borrar = archivar (30 días).';
-- El embudo: las tarjetas vivas de un embudo, por paso y por orden de llegada al paso.
create index if not exists conta_crm_registro_embudo_idx on public.conta_crm_registro (account_id, embudo_id, paso_id, paso_desde desc)
  where archivado_at is null;
create index if not exists conta_crm_registro_objeto_idx on public.conta_crm_registro (account_id, objeto_id, actualizado_at desc)
  where archivado_at is null;
create index if not exists conta_crm_registro_responsable_idx on public.conta_crm_registro (account_id, responsable_id)
  where archivado_at is null;
create index if not exists conta_crm_registro_telefono_idx on public.conta_crm_registro (account_id, telefono) where telefono is not null;
create index if not exists conta_crm_registro_correo_idx on public.conta_crm_registro (account_id, correo) where correo is not null;
create index if not exists conta_crm_registro_nif_idx on public.conta_crm_registro (account_id, nif) where nif is not null;
create index if not exists conta_crm_registro_party_idx on public.conta_crm_registro (party_id) where party_id is not null;
create index if not exists conta_crm_registro_archivado_idx on public.conta_crm_registro (archivado_at) where archivado_at is not null;
create index if not exists conta_crm_registro_datos_idx on public.conta_crm_registro using gin (datos jsonb_path_ops);
create index if not exists conta_crm_registro_busca_idx on public.conta_crm_registro using gin (busca public.gin_trgm_ops);

-- ── 4 · El historial único (solo se añade) ─────────────────────────────────────────────────────────────────────────

create table if not exists public.conta_crm_actividad (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  registro_id uuid not null references public.conta_crm_registro(id) on delete cascade,
  tipo text not null check (tipo in ('wa_entrada', 'wa_salida', 'correo_entrada', 'correo_salida', 'llamada', 'nota',
                                     'tarea', 'pago', 'cambio', 'sistema')),
  datos jsonb not null default '{}'::jsonb check (jsonb_typeof(datos) = 'object'),
  -- Desde dónde: pantalla, movil, automatizacion, importacion, whatsapp, correo, modulo:<nombre>, servidor…
  origen text not null default 'pantalla' check (length(origen) between 1 and 60),
  autor_id uuid,
  -- La automatización que lo hizo (rastro en la ficha). Sin clave ajena: las reglas llegan con las automatizaciones.
  regla_id uuid,
  at timestamptz not null default now()
);
create index if not exists conta_crm_actividad_registro_idx on public.conta_crm_actividad (registro_id, at desc);
create index if not exists conta_crm_actividad_cuenta_idx on public.conta_crm_actividad (account_id, at desc);
comment on table public.conta_crm_actividad is
  'CRM01 · El historial único de cada ficha: mensajes, llamadas, correos, notas, tareas, pagos y cambios (quién, cuándo, antes, después, origen). Solo se añade.';

-- ── 5 · Tareas ─────────────────────────────────────────────────────────────────────────────────────────────────────

create table if not exists public.conta_crm_tarea (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  registro_id uuid references public.conta_crm_registro(id) on delete cascade,
  titulo text not null check (length(trim(titulo)) between 1 and 200),
  detalle text,
  vence_at timestamptz,
  responsable_id uuid,
  equipo text,
  hecha_at timestamptz,
  hecha_por uuid,
  regla_id uuid,
  creada_por uuid,
  creado_at timestamptz not null default now(),
  archivado_at timestamptz
);
create index if not exists conta_crm_tarea_responsable_idx on public.conta_crm_tarea (account_id, responsable_id, vence_at)
  where hecha_at is null and archivado_at is null;
create index if not exists conta_crm_tarea_registro_idx on public.conta_crm_tarea (registro_id) where registro_id is not null;
comment on table public.conta_crm_tarea is 'CRM01 · Las tareas: de una ficha o sueltas, con responsable y vencimiento.';

-- ── 6 · La tabla de salida ─────────────────────────────────────────────────────────────────────────────────────────

create table if not exists public.conta_crm_evento (
  id bigint generated always as identity primary key,
  account_id uuid not null references public.accounts(id) on delete cascade,
  registro_id uuid,
  tipo text not null check (tipo in ('registro_creado', 'paso_cambiado', 'campo_cambiado', 'registro_archivado',
                                     'registro_recuperado', 'actividad')),
  datos jsonb not null default '{}'::jsonb,
  at timestamptz not null default now(),
  -- Lo rellena el trabajador de las automatizaciones (encargo 1, segundo paso).
  procesado_at timestamptz,
  intentos int not null default 0
);
create index if not exists conta_crm_evento_pendiente_idx on public.conta_crm_evento (id) where procesado_at is null;
create index if not exists conta_crm_evento_registro_idx on public.conta_crm_evento (registro_id, id);
comment on table public.conta_crm_evento is
  'CRM01 · La tabla de salida: cada cambio de una ficha y cada actividad escriben aquí su evento en la misma transacción. La lee el trabajador de las automatizaciones.';
alter table public.conta_crm_evento enable row level security;
revoke all on public.conta_crm_evento from anon, authenticated;

-- La constancia de lo borrado del todo (la ficha y su historial ya no están).
create table if not exists public.conta_crm_borrado (
  id bigint generated always as identity primary key,
  account_id uuid not null references public.accounts(id) on delete cascade,
  registro_id uuid not null,
  objeto_id uuid,
  titulo text,
  por uuid,
  motivo text not null check (motivo in ('administrador', 'caducado')),
  at timestamptz not null default now()
);
comment on table public.conta_crm_borrado is 'CRM01 · Constancia de cada ficha borrada del todo: quién, cuándo y por qué.';
alter table public.conta_crm_borrado enable row level security;
drop policy if exists conta_crm_borrado_leer on public.conta_crm_borrado;
create policy conta_crm_borrado_leer on public.conta_crm_borrado for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]) and (select public._conta_crm_mi_rol()) = 'administrador');
revoke insert, update, delete on public.conta_crm_borrado from anon, authenticated;

-- ── 7 · Permisos de las fichas, el historial y las tareas ───────────────────────────────────────────────────────────
-- Ver: administrador y lectura, todo; encargado, lo de su equipo, lo suyo y lo sin dueño; empleado, lo suyo y lo sin
-- dueño. Cambiar: lo mismo sin lectura. Nadie borra por la API (borrar = archivar; el borrado del todo, por función).

alter table public.conta_crm_registro enable row level security;
drop policy if exists conta_crm_registro_ver on public.conta_crm_registro;
create policy conta_crm_registro_ver on public.conta_crm_registro for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]) and (
    (select public._conta_crm_mi_rol()) in ('administrador', 'lectura')
    or responsable_id is null or responsable_id = (select auth.uid())
    or ((select public._conta_crm_mi_rol()) = 'encargado' and equipo = (select public._conta_crm_mi_equipo()))));
drop policy if exists conta_crm_registro_crear on public.conta_crm_registro;
create policy conta_crm_registro_crear on public.conta_crm_registro for insert to authenticated
  with check (account_id = any ((select public.current_user_account_ids())::uuid[]) and (
    (select public._conta_crm_mi_rol()) = 'administrador'
    or ((select public._conta_crm_mi_rol()) in ('encargado', 'empleado')
        and (responsable_id is null or responsable_id = (select auth.uid())
             or ((select public._conta_crm_mi_rol()) = 'encargado' and equipo = (select public._conta_crm_mi_equipo()))))));
drop policy if exists conta_crm_registro_cambiar on public.conta_crm_registro;
create policy conta_crm_registro_cambiar on public.conta_crm_registro for update to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]) and (
    (select public._conta_crm_mi_rol()) = 'administrador'
    or ((select public._conta_crm_mi_rol()) in ('encargado', 'empleado')
        and (responsable_id is null or responsable_id = (select auth.uid())
             or ((select public._conta_crm_mi_rol()) = 'encargado' and equipo = (select public._conta_crm_mi_equipo()))))))
  with check (account_id = any ((select public.current_user_account_ids())::uuid[]) and (
    (select public._conta_crm_mi_rol()) = 'administrador'
    or ((select public._conta_crm_mi_rol()) in ('encargado', 'empleado')
        and (responsable_id is null or responsable_id = (select auth.uid())
             or ((select public._conta_crm_mi_rol()) = 'encargado' and equipo = (select public._conta_crm_mi_equipo()))))));
revoke delete on public.conta_crm_registro from anon, authenticated;

-- El historial: se ve si se ve su ficha; se añade por conta_crm_registrar_actividad (y los disparadores). Nunca se
-- cambia ni se borra por la API.
alter table public.conta_crm_actividad enable row level security;
drop policy if exists conta_crm_actividad_ver on public.conta_crm_actividad;
create policy conta_crm_actividad_ver on public.conta_crm_actividad for select to authenticated
  using (exists (select 1 from public.conta_crm_registro r where r.id = registro_id));
revoke insert, update, delete on public.conta_crm_actividad from anon, authenticated;

alter table public.conta_crm_tarea enable row level security;
drop policy if exists conta_crm_tarea_ver on public.conta_crm_tarea;
create policy conta_crm_tarea_ver on public.conta_crm_tarea for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]) and (
    (select public._conta_crm_mi_rol()) in ('administrador', 'lectura')
    or responsable_id is null or responsable_id = (select auth.uid())
    or ((select public._conta_crm_mi_rol()) = 'encargado' and equipo = (select public._conta_crm_mi_equipo()))));
drop policy if exists conta_crm_tarea_cambiar on public.conta_crm_tarea;
create policy conta_crm_tarea_cambiar on public.conta_crm_tarea for all to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]) and (
    (select public._conta_crm_mi_rol()) = 'administrador'
    or ((select public._conta_crm_mi_rol()) in ('encargado', 'empleado')
        and (responsable_id is null or responsable_id = (select auth.uid())
             or ((select public._conta_crm_mi_rol()) = 'encargado' and equipo = (select public._conta_crm_mi_equipo()))))))
  with check (account_id = any ((select public.current_user_account_ids())::uuid[]) and (
    (select public._conta_crm_mi_rol()) = 'administrador'
    or ((select public._conta_crm_mi_rol()) in ('encargado', 'empleado')
        and (responsable_id is null or responsable_id = (select auth.uid())
             or ((select public._conta_crm_mi_rol()) = 'encargado' and equipo = (select public._conta_crm_mi_equipo()))))));
revoke delete on public.conta_crm_tarea from anon, authenticated;

-- ── 8 · Los disparadores: coherencia, registro de cambios y eventos en la misma transacción ──────────────────────────

-- Quién y desde dónde: lo fijan las funciones con set_config('conta_crm.origen' / 'conta_crm.regla', …, true).
create or replace function public._conta_crm_origen() returns text language sql stable set search_path = public as $$
  select coalesce(nullif(current_setting('conta_crm.origen', true), ''),
                  case when auth.uid() is null then 'servidor' else 'pantalla' end)
$$;
create or replace function public._conta_crm_regla() returns uuid language sql stable set search_path = public as $$
  select nullif(current_setting('conta_crm.regla', true), '')::uuid
$$;

create or replace function public._conta_crm_registro_antes() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- La ficha es de un objeto de su cuenta; el embudo, de su objeto; el paso, de su embudo.
  if tg_op = 'INSERT' or new.objeto_id is distinct from old.objeto_id or new.embudo_id is distinct from old.embudo_id
     or new.paso_id is distinct from old.paso_id or new.account_id is distinct from old.account_id then
    if not exists (select 1 from public.conta_crm_objeto o where o.id = new.objeto_id and o.account_id = new.account_id) then
      raise exception 'CRM: ese tipo de ficha no es de esta cuenta.' using errcode = '23503';
    end if;
    if new.embudo_id is not null and not exists (
         select 1 from public.conta_crm_embudo e where e.id = new.embudo_id and e.objeto_id = new.objeto_id) then
      raise exception 'CRM: ese embudo no es de este tipo de ficha.' using errcode = '23503';
    end if;
    if new.paso_id is not null and not exists (
         select 1 from public.conta_crm_paso p where p.id = new.paso_id and p.embudo_id = new.embudo_id) then
      raise exception 'CRM: ese paso no es de este embudo.' using errcode = '23503';
    end if;
  end if;
  if tg_op = 'UPDATE' and new.account_id is distinct from old.account_id then
    raise exception 'CRM: una ficha no cambia de cuenta.' using errcode = '42501';
  end if;
  new.telefono := public._conta_crm_tel(new.telefono);
  new.correo := public._conta_crm_correo(new.correo);
  new.nif := nullif(upper(regexp_replace(coalesce(new.nif, ''), '[^0-9A-Za-z]', '', 'g')), '');
  new.titulo := trim(new.titulo);
  new.busca := lower(public.unaccent(concat_ws(' ', new.titulo, new.telefono, new.correo, new.nif)));
  if tg_op = 'INSERT' then
    new.creado_por := coalesce(new.creado_por, auth.uid());
    new.paso_desde := now();
    new.equipo := case when new.responsable_id is null then null else public._conta_crm_equipo_de(new.account_id, new.responsable_id) end;
  else
    if new.responsable_id is distinct from old.responsable_id then
      new.equipo := case when new.responsable_id is null then null else public._conta_crm_equipo_de(new.account_id, new.responsable_id) end;
    end if;
    if new.paso_id is distinct from old.paso_id then new.paso_desde := now(); end if;
    if new.archivado_at is not null and old.archivado_at is null then new.archivado_por := auth.uid(); end if;
    if new.archivado_at is null then new.archivado_por := null; end if;
    new.actualizado_at := now();
  end if;
  return new;
end $$;

-- Lo que cuenta como cambio: todo menos lo que sella la base.
create or replace function public._conta_crm_registro_despues() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_antes jsonb;
  v_despues jsonb;
  v_cambios jsonb := '{}'::jsonb;
  k text;
  v_origen text := public._conta_crm_origen();
  v_regla uuid := public._conta_crm_regla();
begin
  if tg_op = 'INSERT' then
    insert into public.conta_crm_actividad (account_id, registro_id, tipo, datos, origen, autor_id, regla_id)
    values (new.account_id, new.id, 'sistema', jsonb_build_object('accion', 'creada', 'titulo', new.titulo), v_origen, auth.uid(), v_regla);
    insert into public.conta_crm_evento (account_id, registro_id, tipo, datos)
    values (new.account_id, new.id, 'registro_creado',
            jsonb_build_object('objeto_id', new.objeto_id, 'embudo_id', new.embudo_id, 'paso_id', new.paso_id, 'origen', v_origen,
                               'regla_id', v_regla));
    return null;
  end if;
  v_antes := to_jsonb(old) - array['busca', 'actualizado_at', 'ultima_actividad_at', 'paso_desde', 'archivado_por', 'equipo', 'datos'];
  v_despues := to_jsonb(new) - array['busca', 'actualizado_at', 'ultima_actividad_at', 'paso_desde', 'archivado_por', 'equipo', 'datos'];
  for k in select jsonb_object_keys(v_despues) loop
    if v_antes -> k is distinct from v_despues -> k then
      v_cambios := v_cambios || jsonb_build_object(k, jsonb_build_object('antes', v_antes -> k, 'despues', v_despues -> k));
    end if;
  end loop;
  -- Los campos de la plantilla, uno a uno («datos.<clave>»).
  for k in select x from jsonb_object_keys(old.datos) x union select y from jsonb_object_keys(new.datos) y loop
    if old.datos -> k is distinct from new.datos -> k then
      v_cambios := v_cambios || jsonb_build_object('datos.' || k, jsonb_build_object('antes', old.datos -> k, 'despues', new.datos -> k));
    end if;
  end loop;
  if v_cambios = '{}'::jsonb then return null; end if;
  insert into public.conta_crm_actividad (account_id, registro_id, tipo, datos, origen, autor_id, regla_id)
  values (new.account_id, new.id, 'cambio', jsonb_build_object('cambios', v_cambios), v_origen, auth.uid(), v_regla);
  if v_cambios ? 'paso_id' then
    insert into public.conta_crm_evento (account_id, registro_id, tipo, datos)
    values (new.account_id, new.id, 'paso_cambiado',
            jsonb_build_object('embudo_id', new.embudo_id, 'de', old.paso_id, 'a', new.paso_id, 'origen', v_origen, 'regla_id', v_regla));
  end if;
  if v_cambios ? 'archivado_at' then
    insert into public.conta_crm_evento (account_id, registro_id, tipo, datos)
    values (new.account_id, new.id, case when new.archivado_at is null then 'registro_recuperado' else 'registro_archivado' end,
            jsonb_build_object('origen', v_origen));
  end if;
  if (v_cambios - 'paso_id' - 'archivado_at') <> '{}'::jsonb then
    insert into public.conta_crm_evento (account_id, registro_id, tipo, datos)
    values (new.account_id, new.id, 'campo_cambiado',
            jsonb_build_object('campos', (select jsonb_agg(c) from jsonb_object_keys(v_cambios - 'paso_id' - 'archivado_at') c),
                               'cambios', v_cambios - 'paso_id' - 'archivado_at', 'origen', v_origen, 'regla_id', v_regla));
  end if;
  return null;
end $$;

drop trigger if exists conta_crm_registro_antes on public.conta_crm_registro;
create trigger conta_crm_registro_antes before insert or update on public.conta_crm_registro
  for each row execute function public._conta_crm_registro_antes();
drop trigger if exists conta_crm_registro_despues on public.conta_crm_registro;
create trigger conta_crm_registro_despues after insert or update on public.conta_crm_registro
  for each row execute function public._conta_crm_registro_despues();

-- Cada actividad (que no sea la de la propia base) escribe su evento y despierta la fecha de «última actividad».
create or replace function public._conta_crm_actividad_despues() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.tipo not in ('cambio', 'sistema') then
    insert into public.conta_crm_evento (account_id, registro_id, tipo, datos)
    values (new.account_id, new.registro_id, 'actividad',
            jsonb_build_object('actividad_id', new.id, 'tipo', new.tipo, 'origen', new.origen, 'regla_id', new.regla_id));
  end if;
  if new.tipo <> 'sistema' then
    update public.conta_crm_registro set ultima_actividad_at = new.at
     where id = new.registro_id and ultima_actividad_at < new.at;
  end if;
  return null;
end $$;
drop trigger if exists conta_crm_actividad_despues on public.conta_crm_actividad;
create trigger conta_crm_actividad_despues after insert on public.conta_crm_actividad
  for each row execute function public._conta_crm_actividad_despues();

-- Inmutable: ni el dueño cambia una actividad. Solo se va con su ficha, al borrarla del todo (conta_crm_purgar).
create or replace function public._conta_crm_actividad_inmutable() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'DELETE' and current_setting('conta_crm.purga', true) = 'si' then return old; end if;
  raise exception 'CRM: el historial no se cambia ni se borra.' using errcode = '42501';
end $$;
drop trigger if exists conta_crm_actividad_inmutable on public.conta_crm_actividad;
create trigger conta_crm_actividad_inmutable before update or delete on public.conta_crm_actividad
  for each row execute function public._conta_crm_actividad_inmutable();

-- La tarea sella el equipo de su responsable y deja su rastro en la ficha.
create or replace function public._conta_crm_tarea_antes() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.registro_id is not null and not exists (
       select 1 from public.conta_crm_registro r where r.id = new.registro_id and r.account_id = new.account_id) then
    raise exception 'CRM: esa ficha no es de esta cuenta.' using errcode = '23503';
  end if;
  if tg_op = 'INSERT' or new.responsable_id is distinct from old.responsable_id then
    new.equipo := case when new.responsable_id is null then null else public._conta_crm_equipo_de(new.account_id, new.responsable_id) end;
  end if;
  if tg_op = 'INSERT' then
    new.creada_por := coalesce(new.creada_por, auth.uid());
    new.regla_id := coalesce(new.regla_id, public._conta_crm_regla());
  end if;
  if new.hecha_at is not null and (tg_op = 'INSERT' or old.hecha_at is null) then new.hecha_por := coalesce(new.hecha_por, auth.uid()); end if;
  return new;
end $$;
drop trigger if exists conta_crm_tarea_antes on public.conta_crm_tarea;
create trigger conta_crm_tarea_antes before insert or update on public.conta_crm_tarea
  for each row execute function public._conta_crm_tarea_antes();

create or replace function public._conta_crm_tarea_despues() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.registro_id is null then return null; end if;
  if tg_op = 'INSERT' then
    insert into public.conta_crm_actividad (account_id, registro_id, tipo, datos, origen, autor_id, regla_id)
    values (new.account_id, new.registro_id, 'tarea',
            jsonb_build_object('accion', 'creada', 'tarea_id', new.id, 'titulo', new.titulo, 'vence_at', new.vence_at,
                               'responsable_id', new.responsable_id),
            public._conta_crm_origen(), auth.uid(), new.regla_id);
  elsif new.hecha_at is not null and old.hecha_at is null then
    insert into public.conta_crm_actividad (account_id, registro_id, tipo, datos, origen, autor_id, regla_id)
    values (new.account_id, new.registro_id, 'tarea',
            jsonb_build_object('accion', 'hecha', 'tarea_id', new.id, 'titulo', new.titulo),
            public._conta_crm_origen(), auth.uid(), public._conta_crm_regla());
  end if;
  return null;
end $$;
drop trigger if exists conta_crm_tarea_despues on public.conta_crm_tarea;
create trigger conta_crm_tarea_despues after insert or update on public.conta_crm_tarea
  for each row execute function public._conta_crm_tarea_despues();

-- ── 9 · EL CONTRATO con «WhatsApp y correo» ────────────────────────────────────────────────────────────────────────

create or replace function public.conta_crm_registrar_actividad(
  p_cuenta uuid, p_registro uuid, p_tipo text, p_datos jsonb, p_origen text)
returns uuid language plpgsql volatile security definer set search_path = public as $$
declare
  r record;
  v_id uuid;
begin
  if p_tipo is null or p_tipo not in ('wa_entrada', 'wa_salida', 'correo_entrada', 'correo_salida', 'llamada', 'nota',
                                      'tarea', 'pago', 'cambio', 'sistema') then
    raise exception 'CRM: tipo de actividad desconocido: %.', coalesce(p_tipo, '(vacío)') using errcode = '22023';
  end if;
  if p_datos is not null and jsonb_typeof(p_datos) <> 'object' then
    raise exception 'CRM: los datos de una actividad son un objeto JSON.' using errcode = '22023';
  end if;
  select g.id, g.account_id, g.responsable_id, g.equipo into r
    from public.conta_crm_registro g where g.id = p_registro and g.account_id = p_cuenta;
  if not found then
    raise exception 'CRM: esa ficha no existe en esta cuenta.' using errcode = 'P0002';
  end if;
  if not public._conta_crm_puede(r.account_id, r.responsable_id, r.equipo, true) then
    raise exception 'CRM: no puedes apuntar nada en esta ficha.' using errcode = '42501';
  end if;
  insert into public.conta_crm_actividad (account_id, registro_id, tipo, datos, origen, autor_id, regla_id)
  values (p_cuenta, p_registro, p_tipo, coalesce(p_datos, '{}'::jsonb),
          coalesce(nullif(trim(p_origen), ''), public._conta_crm_origen()), auth.uid(), public._conta_crm_regla())
  returning id into v_id;
  return v_id;
end $$;
comment on function public.conta_crm_registrar_actividad(uuid, uuid, text, jsonb, text) is
  'CRM01 · CONTRATO con «WhatsApp y correo» (no cambiar sin avisar). Apunta una actividad en una ficha y escribe su evento en conta_crm_evento en la misma transacción. Devuelve su id.';

create or replace function public.conta_crm_buscar_registro_por_contacto(p_cuenta uuid, p_telefono text, p_email text)
returns uuid language plpgsql stable security definer set search_path = public as $$
declare
  v_tel text := public._conta_crm_tel(p_telefono);
  v_correo text := public._conta_crm_correo(p_email);
  v_id uuid;
begin
  if auth.uid() is not null and not public.belongs_to_account(p_cuenta) then
    raise exception 'CRM: esa cuenta no es la tuya.' using errcode = '42501';
  end if;
  if v_tel is not null then
    select g.id into v_id from public.conta_crm_registro g
     where g.account_id = p_cuenta and g.telefono = v_tel and g.archivado_at is null
       and public._conta_crm_puede(g.account_id, g.responsable_id, g.equipo, false)
     order by g.ultima_actividad_at desc, g.creado_at desc limit 1;
    if v_id is not null then return v_id; end if;
  end if;
  if v_correo is not null then
    select g.id into v_id from public.conta_crm_registro g
     where g.account_id = p_cuenta and g.correo = v_correo and g.archivado_at is null
       and public._conta_crm_puede(g.account_id, g.responsable_id, g.equipo, false)
     order by g.ultima_actividad_at desc, g.creado_at desc limit 1;
  end if;
  return v_id;
end $$;
comment on function public.conta_crm_buscar_registro_por_contacto(uuid, text, text) is
  'CRM01 · CONTRATO con «WhatsApp y correo» (no cambiar sin avisar). La ficha viva de un teléfono (normalizado a E.164, +34 por defecto) o, si no, de un correo (minúsculas). La de actividad más reciente. Null si no hay.';

-- ── 10 · La API interna para módulos y pantallas ───────────────────────────────────────────────────────────────────

create or replace function public._conta_crm_es_admin(p_cuenta uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is null or (public.belongs_to_account(p_cuenta) and public._conta_crm_mi_rol() = 'administrador')
$$;

-- Crea (o devuelve, si ya existe con esa clave) un tipo de ficha con sus campos:
--   p_atributos = [{"clave","nombre","tipo","opciones"?,"obligatorio"?,"sensible"?}, …]. Los que ya existen no se pisan.
create or replace function public.conta_crm_crear_objeto(
  p_cuenta uuid, p_clave text, p_nombre text, p_nombre_plural text, p_modulo text default null,
  p_atributos jsonb default '[]'::jsonb, p_icono text default null)
returns uuid language plpgsql volatile security definer set search_path = public as $$
declare
  v_id uuid;
  a jsonb;
  i int := 0;
begin
  if not public._conta_crm_es_admin(p_cuenta) then
    raise exception 'CRM: solo un administrador crea tipos de ficha.' using errcode = '42501';
  end if;
  insert into public.conta_crm_objeto (account_id, clave, nombre, nombre_plural, modulo, icono)
  values (p_cuenta, p_clave, p_nombre, p_nombre_plural, p_modulo, p_icono)
  on conflict (account_id, clave) do nothing
  returning id into v_id;
  if v_id is null then
    select o.id into v_id from public.conta_crm_objeto o where o.account_id = p_cuenta and o.clave = p_clave;
  end if;
  for a in select x from jsonb_array_elements(coalesce(p_atributos, '[]'::jsonb)) x loop
    i := i + 1;
    insert into public.conta_crm_atributo (account_id, objeto_id, clave, nombre, tipo, opciones, obligatorio, sensible, orden)
    values (p_cuenta, v_id, a ->> 'clave', a ->> 'nombre', a ->> 'tipo', coalesce(a -> 'opciones', '{}'::jsonb),
            coalesce((a ->> 'obligatorio')::boolean, false), coalesce((a ->> 'sensible')::boolean, false), i * 10)
    on conflict (objeto_id, clave) do nothing;
  end loop;
  return v_id;
end $$;

-- Crea (o devuelve) un embudo de un objeto, con sus pasos: [{"clave","nombre","color"?,"dias_max"?,"cierre"?}, …].
create or replace function public.conta_crm_crear_embudo(
  p_cuenta uuid, p_objeto text, p_clave text, p_nombre text, p_pasos jsonb)
returns uuid language plpgsql volatile security definer set search_path = public as $$
declare
  v_objeto uuid;
  v_id uuid;
  p jsonb;
  i int := 0;
begin
  if not public._conta_crm_es_admin(p_cuenta) then
    raise exception 'CRM: solo un administrador crea embudos.' using errcode = '42501';
  end if;
  select o.id into v_objeto from public.conta_crm_objeto o where o.account_id = p_cuenta and o.clave = p_objeto;
  if v_objeto is null then raise exception 'CRM: no hay un tipo de ficha «%» en esta cuenta.', p_objeto using errcode = 'P0002'; end if;
  insert into public.conta_crm_embudo (account_id, objeto_id, clave, nombre)
  values (p_cuenta, v_objeto, p_clave, p_nombre)
  on conflict (objeto_id, clave) do nothing
  returning id into v_id;
  if v_id is null then
    select e.id into v_id from public.conta_crm_embudo e where e.objeto_id = v_objeto and e.clave = p_clave;
  end if;
  for p in select x from jsonb_array_elements(coalesce(p_pasos, '[]'::jsonb)) x loop
    i := i + 1;
    insert into public.conta_crm_paso (account_id, embudo_id, clave, nombre, orden, color, dias_max, cierre)
    values (p_cuenta, v_id, p ->> 'clave', p ->> 'nombre', i * 10, p ->> 'color', (p ->> 'dias_max')::int, p ->> 'cierre')
    on conflict (embudo_id, clave) do nothing;
  end loop;
  return v_id;
end $$;

-- Crea una ficha. p_ficha: {"titulo", "telefono"?, "correo"?, "nif"?, "importe"?, "origen"?, "responsable_id"?,
-- "embudo"? (clave; sin él, el primero del objeto), "paso"? (clave; sin él, el primero), "party_id"?, "datos"?}.
-- Con los permisos de quien llama (RLS): un empleado crea fichas suyas o sin dueño.
create or replace function public.conta_crm_crear_registro(p_cuenta uuid, p_objeto text, p_ficha jsonb, p_origen text default null)
returns uuid language plpgsql volatile security invoker set search_path = public as $$
declare
  v_objeto uuid;
  v_embudo uuid;
  v_paso uuid;
  v_id uuid;
begin
  if p_origen is not null then perform set_config('conta_crm.origen', p_origen, true); end if;
  select o.id into v_objeto from public.conta_crm_objeto o
   where o.account_id = p_cuenta and o.clave = p_objeto and o.archivado_at is null;
  if v_objeto is null then raise exception 'CRM: no hay un tipo de ficha «%» en esta cuenta.', p_objeto using errcode = 'P0002'; end if;
  select e.id into v_embudo from public.conta_crm_embudo e
   where e.objeto_id = v_objeto and e.archivado_at is null and (p_ficha ->> 'embudo' is null or e.clave = p_ficha ->> 'embudo')
   order by e.orden, e.creado_at limit 1;
  if p_ficha ->> 'embudo' is not null and v_embudo is null then
    raise exception 'CRM: no hay un embudo «%».', p_ficha ->> 'embudo' using errcode = 'P0002';
  end if;
  if v_embudo is not null then
    select s.id into v_paso from public.conta_crm_paso s
     where s.embudo_id = v_embudo and s.archivado_at is null and (p_ficha ->> 'paso' is null or s.clave = p_ficha ->> 'paso')
     order by s.orden limit 1;
    if p_ficha ->> 'paso' is not null and v_paso is null then
      raise exception 'CRM: no hay un paso «%».', p_ficha ->> 'paso' using errcode = 'P0002';
    end if;
  end if;
  insert into public.conta_crm_registro (account_id, objeto_id, embudo_id, paso_id, titulo, telefono, correo, nif, importe,
                                         origen, responsable_id, party_id, datos)
  values (p_cuenta, v_objeto, v_embudo, v_paso, p_ficha ->> 'titulo', p_ficha ->> 'telefono', p_ficha ->> 'correo',
          p_ficha ->> 'nif', (p_ficha ->> 'importe')::numeric, p_ficha ->> 'origen', (p_ficha ->> 'responsable_id')::uuid,
          (p_ficha ->> 'party_id')::uuid, coalesce(p_ficha -> 'datos', '{}'::jsonb))
  returning id into v_id;
  return v_id;
end $$;

-- Mueve una ficha a un paso (de su embudo o de otro de su objeto). Con los permisos de quien llama.
create or replace function public.conta_crm_mover(p_registro uuid, p_paso uuid, p_origen text default null)
returns void language plpgsql volatile security invoker set search_path = public as $$
declare
  v_embudo uuid;
begin
  if p_origen is not null then perform set_config('conta_crm.origen', p_origen, true); end if;
  select s.embudo_id into v_embudo from public.conta_crm_paso s where s.id = p_paso and s.archivado_at is null;
  if v_embudo is null then raise exception 'CRM: ese paso no existe.' using errcode = 'P0002'; end if;
  update public.conta_crm_registro set embudo_id = v_embudo, paso_id = p_paso where id = p_registro;
  if not found then raise exception 'CRM: no puedes mover esa ficha.' using errcode = '42501'; end if;
end $$;

-- Borrar = archivar. Recuperar = desarchivar (durante 30 días). Con los permisos de quien llama.
create or replace function public.conta_crm_archivar(p_registro uuid, p_origen text default null)
returns void language plpgsql volatile security invoker set search_path = public as $$
begin
  if p_origen is not null then perform set_config('conta_crm.origen', p_origen, true); end if;
  update public.conta_crm_registro set archivado_at = now() where id = p_registro and archivado_at is null;
  if not found then raise exception 'CRM: no puedes archivar esa ficha (o ya lo está).' using errcode = '42501'; end if;
end $$;

create or replace function public.conta_crm_recuperar(p_registro uuid, p_origen text default null)
returns void language plpgsql volatile security invoker set search_path = public as $$
begin
  if p_origen is not null then perform set_config('conta_crm.origen', p_origen, true); end if;
  update public.conta_crm_registro set archivado_at = null
   where id = p_registro and archivado_at is not null and archivado_at > now() - interval '30 days';
  if not found then raise exception 'CRM: esa ficha no se puede recuperar (no está archivada, no puedes o pasaron 30 días).' using errcode = '42501'; end if;
end $$;

-- Borrar del todo: un administrador, una ficha archivada; o el servidor, las archivadas hace más de 30 días
-- (p_registro null). Deja constancia en conta_crm_borrado. Devuelve cuántas.
create or replace function public.conta_crm_purgar(p_cuenta uuid, p_registro uuid default null)
returns int language plpgsql volatile security definer set search_path = public as $$
declare
  v_n int;
begin
  if p_registro is null and auth.uid() is not null then
    raise exception 'CRM: la purga de lo caducado la hace el servidor.' using errcode = '42501';
  end if;
  if p_registro is not null and not public._conta_crm_es_admin(p_cuenta) then
    raise exception 'CRM: solo un administrador borra del todo.' using errcode = '42501';
  end if;
  perform set_config('conta_crm.purga', 'si', true);
  with fuera as (
    delete from public.conta_crm_registro g
     where g.account_id = p_cuenta and g.archivado_at is not null
       and (case when p_registro is null then g.archivado_at <= now() - interval '30 days' else g.id = p_registro end)
    returning g.id, g.objeto_id, g.titulo)
  insert into public.conta_crm_borrado (account_id, registro_id, objeto_id, titulo, por, motivo)
  select p_cuenta, f.id, f.objeto_id, f.titulo, auth.uid(), case when p_registro is null then 'caducado' else 'administrador' end
    from fuera f;
  get diagnostics v_n = row_count;
  perform set_config('conta_crm.purga', '', true);
  if p_registro is not null and v_n = 0 then
    raise exception 'CRM: esa ficha no está archivada en esta cuenta.' using errcode = 'P0002';
  end if;
  return v_n;
end $$;

-- Las de dentro, cerradas; las de la API, a authenticated (y service_role).
revoke all on function public._conta_crm_mi_rol() from public, anon;
revoke all on function public._conta_crm_mi_equipo() from public, anon;
revoke all on function public._conta_crm_equipo_de(uuid, uuid) from public, anon, authenticated;
revoke all on function public._conta_crm_puede(uuid, uuid, text, boolean) from public, anon, authenticated;
revoke all on function public._conta_crm_es_admin(uuid) from public, anon, authenticated;
grant execute on function public._conta_crm_mi_rol() to authenticated;
grant execute on function public._conta_crm_mi_equipo() to authenticated;
revoke all on function public.conta_crm_registrar_actividad(uuid,uuid,text,jsonb,text) from public, anon;
grant execute on function public.conta_crm_registrar_actividad(uuid,uuid,text,jsonb,text) to authenticated, service_role;
revoke all on function public.conta_crm_buscar_registro_por_contacto(uuid,text,text) from public, anon;
grant execute on function public.conta_crm_buscar_registro_por_contacto(uuid,text,text) to authenticated, service_role;
revoke all on function public.conta_crm_crear_objeto(uuid,text,text,text,text,jsonb,text) from public, anon;
grant execute on function public.conta_crm_crear_objeto(uuid,text,text,text,text,jsonb,text) to authenticated, service_role;
revoke all on function public.conta_crm_crear_embudo(uuid,text,text,text,jsonb) from public, anon;
grant execute on function public.conta_crm_crear_embudo(uuid,text,text,text,jsonb) to authenticated, service_role;
revoke all on function public.conta_crm_crear_registro(uuid,text,jsonb,text) from public, anon;
grant execute on function public.conta_crm_crear_registro(uuid,text,jsonb,text) to authenticated, service_role;
revoke all on function public.conta_crm_mover(uuid,uuid,text) from public, anon;
grant execute on function public.conta_crm_mover(uuid,uuid,text) to authenticated, service_role;
revoke all on function public.conta_crm_archivar(uuid,text) from public, anon;
grant execute on function public.conta_crm_archivar(uuid,text) to authenticated, service_role;
revoke all on function public.conta_crm_recuperar(uuid,text) from public, anon;
grant execute on function public.conta_crm_recuperar(uuid,text) to authenticated, service_role;
revoke all on function public.conta_crm_purgar(uuid, uuid) from public, anon;
grant execute on function public.conta_crm_purgar(uuid, uuid) to authenticated, service_role;

-- Las tablas, explícitas (sin fiarse de los privilegios por defecto): nadie borra por la API (borrar = archivar);
-- el historial y la constancia solo se leen; la tabla de salida, solo el servidor.
revoke all on public.conta_crm_rol from anon, authenticated;
grant all on public.conta_crm_rol to service_role;
revoke all on public.conta_crm_objeto from anon, authenticated;
grant all on public.conta_crm_objeto to service_role;
revoke all on public.conta_crm_atributo from anon, authenticated;
grant all on public.conta_crm_atributo to service_role;
revoke all on public.conta_crm_embudo from anon, authenticated;
grant all on public.conta_crm_embudo to service_role;
revoke all on public.conta_crm_paso from anon, authenticated;
grant all on public.conta_crm_paso to service_role;
revoke all on public.conta_crm_vista from anon, authenticated;
grant all on public.conta_crm_vista to service_role;
revoke all on public.conta_crm_registro from anon, authenticated;
grant all on public.conta_crm_registro to service_role;
revoke all on public.conta_crm_actividad from anon, authenticated;
grant all on public.conta_crm_actividad to service_role;
revoke all on public.conta_crm_tarea from anon, authenticated;
grant all on public.conta_crm_tarea to service_role;
revoke all on public.conta_crm_evento from anon, authenticated;
grant all on public.conta_crm_evento to service_role;
revoke all on public.conta_crm_borrado from anon, authenticated;
grant all on public.conta_crm_borrado to service_role;
grant select, insert, update on public.conta_crm_objeto, public.conta_crm_atributo, public.conta_crm_embudo, public.conta_crm_paso,
  public.conta_crm_registro, public.conta_crm_tarea to authenticated;
-- Los papeles y las vistas propias sí se quitan (no son historia).
grant select, insert, update, delete on public.conta_crm_rol, public.conta_crm_vista to authenticated;
grant select on public.conta_crm_actividad, public.conta_crm_borrado to authenticated;

-- ── 11 · Encaje con los permisos de ERP10 (si están) ───────────────────────────────────────────────────────────────
do $$
declare
  t text;
begin
  if to_regprocedure('public._acc_clasificar()') is not null then
    perform public._acc_clasificar();
  end if;
  -- Solo en las tablas de ESTE fichero, por su nombre: otras conta_crm_* (las de «WhatsApp y correo») ponen la suya.
  if to_regprocedure('public._acc_politica_poner(text)') is not null then
    for t in select r.recurso from public.conta_acceso_recurso r
              where r.tipo = 'tabla' and r.propia
                and r.recurso in ('conta_crm_rol', 'conta_crm_objeto', 'conta_crm_atributo', 'conta_crm_embudo', 'conta_crm_paso',
                                  'conta_crm_vista', 'conta_crm_registro', 'conta_crm_actividad', 'conta_crm_tarea',
                                  'conta_crm_evento', 'conta_crm_borrado') loop
      perform public._acc_politica_poner(t);
    end loop;
  end if;
end $$;
