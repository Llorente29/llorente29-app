-- supabase/migrations/20261210T2150_r02_renta_tablas.sql
--
-- R02 · Las tablas del módulo de Renta (proyecto «CRM y Renta», motor de IRPF, diseño aprobado por Julio el 10/12/2026:
-- «Motor de Renta, fase 1: diseño para aprobar»). SOLO AÑADE: tablas y funciones nuevas, todas conta_renta_*.
--
--   1. Dos catálogos GLOBALES, sin account_id a propósito (como vat_rate; excepción de la regla 9):
--      conta_renta_parametro (escalas, mínimos, límites… por ejercicio y ámbito, cada valor con su cita) y
--      conta_renta_casilla (el diccionario de casillas del modelo 100 por ejercicio). Los lee cualquiera con sesión;
--      solo los escribe una migración.
--   2. Por cuenta y con RLS (account_id = any(current_user_account_ids()), como el CRM):
--      declaracion (una por ejercicio y ficha del CRM), persona (la unidad familiar), dato (cada hecho con su origen,
--      y su historial en dato_cambio), inmueble y valor_operacion (por titular, entre años: el FIFO necesita las
--      compras de años anteriores), arrastre (pérdidas, bases negativas y deducciones pendientes), calculo (cada
--      cálculo del motor, inmutable) y caso_prueba (validación contra Renta WEB).
--
-- Una declaración es una ficha del CRM (conta_crm_registro, objeto «renta»): aquí solo se guarda su id. No toca
-- ninguna tabla del CRM. Encaja con los permisos de ERP10 si están (solo estas tablas, por su nombre).
-- No lee ni escribe nada que exista. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261210T2150_r02_renta_tablas.down.sql

-- ── 1 · Catálogos globales ─────────────────────────────────────────────────────────────────────────────────────────

create table if not exists public.conta_renta_parametro (
  ejercicio int not null check (ejercicio between 2020 and 2100),
  -- 'estatal' o la comunidad en mayúsculas ('MADRID').
  ambito text not null check (ambito ~ '^[A-Z_]{3,40}$'),
  clave text not null check (clave ~ '^[a-z][a-zA-Z0-9_.]{0,79}$'),
  valor jsonb not null,
  cita text not null check (length(trim(cita)) between 3 and 300),
  creado_at timestamptz not null default now(),
  primary key (ejercicio, ambito, clave)
);
comment on table public.conta_renta_parametro is 'R02 · Parámetros del IRPF por ejercicio y ámbito, con su cita. Global: los escribe una migración.';

create table if not exists public.conta_renta_casilla (
  ejercicio int not null check (ejercicio between 2020 and 2100),
  casilla text not null check (casilla ~ '^[0-9]{4}$'),
  descripcion text not null check (length(trim(descripcion)) between 1 and 300),
  ruta_xsd text,
  primary key (ejercicio, casilla)
);
comment on table public.conta_renta_casilla is 'R02 · Diccionario de casillas del modelo 100 por ejercicio (de los .properties de la AEAT).';

-- ── 2 · Por cuenta ─────────────────────────────────────────────────────────────────────────────────────────────────

create table if not exists public.conta_renta_declaracion (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  ejercicio int not null check (ejercicio between 2020 and 2100),
  -- La ficha del embudo de Renta en el CRM.
  crm_registro_id uuid references public.conta_crm_registro(id) on delete set null,
  -- El cliente del despacho (party es de «Migrar Cegid»: sin clave ajena, como el CRM).
  titular_party_id uuid,
  modalidad text not null default 'individual' check (modalidad in ('individual', 'conjunta')),
  estado text not null default 'borrador'
    check (estado in ('borrador', 'datos_completos', 'calculada', 'revisada', 'presentada', 'rectificada')),
  resultado_cents bigint,
  presentada_at timestamptz,
  justificante text,
  creado_por uuid default auth.uid(),
  creado_at timestamptz not null default now(),
  cambiado_at timestamptz not null default now()
);
create index if not exists conta_renta_declaracion_cuenta_idx on public.conta_renta_declaracion (account_id, ejercicio);
create unique index if not exists conta_renta_declaracion_ficha_key on public.conta_renta_declaracion (crm_registro_id, ejercicio)
  where crm_registro_id is not null;
comment on table public.conta_renta_declaracion is 'R02 · Una declaración de la renta: ejercicio, ficha del CRM, modalidad y estado.';

create table if not exists public.conta_renta_persona (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  declaracion_id uuid not null references public.conta_renta_declaracion(id) on delete cascade,
  papel text not null check (papel in ('declarante', 'conyuge', 'descendiente', 'ascendiente')),
  party_id uuid,
  nombre text check (nombre is null or length(trim(nombre)) between 1 and 200),
  fecha_nacimiento date,
  fecha_fallecimiento date,
  discapacidad int check (discapacidad is null or discapacidad between 0 and 100),
  -- Lo que pide el mínimo familiar (convivencia, otro progenitor, adopción…) y la comunidad de residencia.
  datos jsonb not null default '{}'::jsonb,
  orden int not null default 0,
  creado_at timestamptz not null default now()
);
create index if not exists conta_renta_persona_decl_idx on public.conta_renta_persona (declaracion_id, orden);

create table if not exists public.conta_renta_dato (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  declaracion_id uuid not null references public.conta_renta_declaracion(id) on delete cascade,
  persona_id uuid references public.conta_renta_persona(id) on delete cascade,
  fuente text not null check (fuente in ('trabajo', 'actividad', 'capital_mobiliario', 'inmueble', 'imputacion', 'ganancia',
                                         'reduccion', 'minimo', 'deduccion', 'pago_cuenta', 'otro')),
  -- La casilla del modelo 100 a la que va, si es una casilla.
  casilla text check (casilla is null or casilla ~ '^[0-9]{4}$'),
  importe_cents bigint,
  detalle jsonb not null default '{}'::jsonb,
  origen text not null check (origen in ('datos_fiscales', 'sumied', 'documento', 'manual', 'renta_web')),
  origen_ref text,
  creado_por uuid default auth.uid(),
  creado_at timestamptz not null default now(),
  cambiado_at timestamptz not null default now()
);
create index if not exists conta_renta_dato_decl_idx on public.conta_renta_dato (declaracion_id, fuente);

-- El historial de cada dato: lo escribe un disparador, no se cambia ni se borra.
create table if not exists public.conta_renta_dato_cambio (
  id bigint generated always as identity primary key,
  account_id uuid not null references public.accounts(id) on delete cascade,
  dato_id uuid not null,
  declaracion_id uuid not null,
  antes jsonb,
  despues jsonb,
  quien uuid default auth.uid(),
  cuando timestamptz not null default now()
);
create index if not exists conta_renta_dato_cambio_dato_idx on public.conta_renta_dato_cambio (dato_id, cuando);

create table if not exists public.conta_renta_inmueble (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  titular_party_id uuid not null,
  referencia_catastral text,
  titularidad_pct numeric(5, 2) not null default 100 check (titularidad_pct > 0 and titularidad_pct <= 100),
  valor_catastral_cents bigint,
  valor_construccion_cents bigint,
  catastral_revisado boolean,
  adquisicion_fecha date,
  adquisicion_cents bigint,
  -- Contratos de alquiler, días de uso, mejoras… lo que cambia de un año a otro.
  datos jsonb not null default '{}'::jsonb,
  creado_at timestamptz not null default now(),
  cambiado_at timestamptz not null default now()
);
create index if not exists conta_renta_inmueble_titular_idx on public.conta_renta_inmueble (account_id, titular_party_id);

create table if not exists public.conta_renta_valor_operacion (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  titular_party_id uuid not null,
  fecha date not null,
  tipo text not null check (tipo in ('compra', 'venta', 'traspaso_salida', 'traspaso_entrada')),
  isin text check (isin is null or isin ~ '^[A-Z]{2}[A-Z0-9]{9}[0-9]$'),
  denominacion text,
  titulos numeric(20, 6) not null check (titulos > 0),
  importe_cents bigint not null,
  gastos_cents bigint not null default 0,
  -- Un traspaso de fondos enlaza su salida con su entrada.
  enlace_id uuid references public.conta_renta_valor_operacion(id) on delete set null,
  creado_at timestamptz not null default now()
);
create index if not exists conta_renta_valor_titular_idx on public.conta_renta_valor_operacion (account_id, titular_party_id, isin, fecha);

create table if not exists public.conta_renta_arrastre (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  titular_party_id uuid not null,
  ejercicio_origen int not null check (ejercicio_origen between 2000 and 2100),
  tipo text not null check (tipo in ('base_general_negativa', 'perdida_ahorro', 'rcm_negativo', 'gasto_inmueble', 'deduccion')),
  pendiente_cents bigint not null check (pendiente_cents >= 0),
  detalle jsonb not null default '{}'::jsonb,
  creado_at timestamptz not null default now(),
  cambiado_at timestamptz not null default now(),
  constraint conta_renta_arrastre_key unique (account_id, titular_party_id, ejercicio_origen, tipo)
);

create table if not exists public.conta_renta_calculo (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  declaracion_id uuid not null references public.conta_renta_declaracion(id) on delete cascade,
  modalidad text not null check (modalidad in ('individual', 'conjunta')),
  -- Qué persona, en individual (null en conjunta).
  persona_id uuid references public.conta_renta_persona(id) on delete cascade,
  version_motor text not null,
  huella_parametros text not null,
  casillas jsonb not null,
  traza jsonb not null default '[]'::jsonb,
  calculado_por uuid default auth.uid(),
  calculado_at timestamptz not null default now()
);
create index if not exists conta_renta_calculo_decl_idx on public.conta_renta_calculo (declaracion_id, calculado_at desc);

create table if not exists public.conta_renta_caso_prueba (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  declaracion_id uuid references public.conta_renta_declaracion(id) on delete set null,
  ejercicio int not null check (ejercicio between 2020 and 2100),
  -- De dónde sale (p. ej. la tarjeta de Bitrix) y su tipo de renta.
  origen text,
  tipo text,
  casillas_renta_web jsonb not null,
  diferencias jsonb,
  comparado_at timestamptz,
  version_motor text,
  creado_at timestamptz not null default now()
);

-- ── 3 · Disparadores ───────────────────────────────────────────────────────────────────────────────────────────────

create or replace function public._conta_renta_tocar() returns trigger
language plpgsql set search_path = public as $$
begin
  new.cambiado_at := now();
  return new;
end $$;

create or replace function public._conta_renta_dato_historial() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    insert into public.conta_renta_dato_cambio (account_id, dato_id, declaracion_id, antes, despues)
    values (old.account_id, old.id, old.declaracion_id, to_jsonb(old), null);
    return old;
  end if;
  insert into public.conta_renta_dato_cambio (account_id, dato_id, declaracion_id, antes, despues)
  values (new.account_id, new.id, new.declaracion_id, case when tg_op = 'UPDATE' then to_jsonb(old) end, to_jsonb(new));
  return new;
end $$;
revoke all on function public._conta_renta_dato_historial() from public, anon, authenticated;

create or replace function public._conta_renta_inmutable() returns trigger
language plpgsql set search_path = public as $$
begin
  raise exception 'R02 · % no se cambia ni se borra: es la historia.', tg_table_name using errcode = '42501';
end $$;

drop trigger if exists conta_renta_declaracion_tocar on public.conta_renta_declaracion;
create trigger conta_renta_declaracion_tocar before update on public.conta_renta_declaracion
  for each row execute function public._conta_renta_tocar();
drop trigger if exists conta_renta_dato_tocar on public.conta_renta_dato;
create trigger conta_renta_dato_tocar before update on public.conta_renta_dato
  for each row execute function public._conta_renta_tocar();
drop trigger if exists conta_renta_inmueble_tocar on public.conta_renta_inmueble;
create trigger conta_renta_inmueble_tocar before update on public.conta_renta_inmueble
  for each row execute function public._conta_renta_tocar();
drop trigger if exists conta_renta_arrastre_tocar on public.conta_renta_arrastre;
create trigger conta_renta_arrastre_tocar before update on public.conta_renta_arrastre
  for each row execute function public._conta_renta_tocar();
drop trigger if exists conta_renta_dato_historial on public.conta_renta_dato;
create trigger conta_renta_dato_historial after insert or update or delete on public.conta_renta_dato
  for each row execute function public._conta_renta_dato_historial();
drop trigger if exists conta_renta_calculo_inmutable on public.conta_renta_calculo;
create trigger conta_renta_calculo_inmutable before update or delete on public.conta_renta_calculo
  for each row execute function public._conta_renta_inmutable();
drop trigger if exists conta_renta_dato_cambio_inmutable on public.conta_renta_dato_cambio;
create trigger conta_renta_dato_cambio_inmutable before update or delete on public.conta_renta_dato_cambio
  for each row execute function public._conta_renta_inmutable();

-- ── 4 · RLS y permisos ─────────────────────────────────────────────────────────────────────────────────────────────

alter table public.conta_renta_parametro enable row level security;
drop policy if exists conta_renta_parametro_leer on public.conta_renta_parametro;
create policy conta_renta_parametro_leer on public.conta_renta_parametro for select to authenticated using (true);
alter table public.conta_renta_casilla enable row level security;
drop policy if exists conta_renta_casilla_leer on public.conta_renta_casilla;
create policy conta_renta_casilla_leer on public.conta_renta_casilla for select to authenticated using (true);

do $$
declare
  t text;
begin
  foreach t in array array['conta_renta_declaracion', 'conta_renta_persona', 'conta_renta_dato', 'conta_renta_inmueble',
                           'conta_renta_valor_operacion', 'conta_renta_arrastre', 'conta_renta_calculo',
                           'conta_renta_caso_prueba'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_cuenta', t);
    execute format('create policy %I on public.%I for all to authenticated '
                   'using (account_id = any ((select public.current_user_account_ids())::uuid[])) '
                   'with check (account_id = any ((select public.current_user_account_ids())::uuid[]))', t || '_cuenta', t);
  end loop;
end $$;
-- El historial de los datos: se lee, no se escribe a mano (lo escribe el disparador).
alter table public.conta_renta_dato_cambio enable row level security;
drop policy if exists conta_renta_dato_cambio_leer on public.conta_renta_dato_cambio;
create policy conta_renta_dato_cambio_leer on public.conta_renta_dato_cambio for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));

revoke all on public.conta_renta_parametro, public.conta_renta_casilla, public.conta_renta_declaracion, public.conta_renta_persona,
  public.conta_renta_dato, public.conta_renta_dato_cambio, public.conta_renta_inmueble, public.conta_renta_valor_operacion,
  public.conta_renta_arrastre, public.conta_renta_calculo, public.conta_renta_caso_prueba from anon, authenticated;
grant all on public.conta_renta_parametro, public.conta_renta_casilla, public.conta_renta_declaracion, public.conta_renta_persona,
  public.conta_renta_dato, public.conta_renta_dato_cambio, public.conta_renta_inmueble, public.conta_renta_valor_operacion,
  public.conta_renta_arrastre, public.conta_renta_calculo, public.conta_renta_caso_prueba to service_role;
grant select on public.conta_renta_parametro, public.conta_renta_casilla, public.conta_renta_dato_cambio to authenticated;
grant select, insert, update, delete on public.conta_renta_declaracion, public.conta_renta_persona, public.conta_renta_dato,
  public.conta_renta_inmueble, public.conta_renta_valor_operacion, public.conta_renta_arrastre, public.conta_renta_caso_prueba
  to authenticated;
-- Un cálculo se guarda y se lee; no se cambia (lo para también el disparador).
grant select, insert on public.conta_renta_calculo to authenticated;

-- ── 5 · Encaje con los permisos de ERP10 (si están) ────────────────────────────────────────────────────────────────
do $$
declare
  t text;
begin
  if to_regprocedure('public._acc_clasificar()') is not null then
    perform public._acc_clasificar();
  end if;
  if to_regprocedure('public._acc_politica_poner(text)') is not null then
    for t in select r.recurso from public.conta_acceso_recurso r
              where r.tipo = 'tabla' and r.propia
                and r.recurso in ('conta_renta_declaracion', 'conta_renta_persona', 'conta_renta_dato', 'conta_renta_dato_cambio',
                                  'conta_renta_inmueble', 'conta_renta_valor_operacion', 'conta_renta_arrastre',
                                  'conta_renta_calculo', 'conta_renta_caso_prueba') loop
      perform public._acc_politica_poner(t);
    end loop;
  end if;
end $$;
