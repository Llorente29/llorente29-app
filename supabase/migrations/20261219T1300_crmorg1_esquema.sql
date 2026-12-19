-- supabase/migrations/20261219T1300_crmorg1_esquema.sql
--
-- CRMORG1 · Organigrama, PR 1: el esquema (docs/conta/crm/organigrama_diseno.md §11.1, §16 D2, §17).
-- Tablas y columnas nuevas, y los permisos de cada una. SIN funciones, SIN disparadores, SIN trabajos y SIN pantallas:
-- nada cambia de comportamiento. Los check de FD10 (cliente_responsable.area y bitrix_campo_area.area) NO se tocan: van
-- en el PR 2. Las columnas nuevas de área nacen ya admitiendo 'mercantil' (D2).
--
--   Tablas: conta_crm_persona_area, conta_crm_traspaso, conta_crm_traspaso_linea (con RLS: leer, los de su cuenta;
--           escribir, solo service_role y las funciones security definer de los PR siguientes).
--   Columnas: conta_crm_departamento.area, conta_crm_persona.suplente_id, conta_crm_canal_buzon.area,
--             conta_crm_tarea.area y .para_persona_id, conta_crm_cliente_responsable.persona_id, .motivo, .aceptada_at,
--             .aceptada_por y .descartada_por. Todas nulas, sin valor por defecto.
--   conta_crm_traspaso_linea lleva además account_id (el diseño no lo nombra): la regla 9 y su política de lectura.
--
-- Solo añade. Nada en el camino del pedido; nada de cobros, recibos, party ni conta_acceso*.
-- Vuelta atrás: supabase/vuelta-atras/20261219T1300_crmorg1_esquema.down.sql

-- ── 1 · Columnas nuevas (todas nulas) ────────────────────────────────────────────────────────────────────────────
alter table public.conta_crm_departamento
  add column if not exists area text check (area is null or area in ('general', 'fiscal', 'contable', 'laboral', 'renta', 'mercantil'));

alter table public.conta_crm_canal_buzon
  add column if not exists area text check (area is null or area in ('general', 'fiscal', 'contable', 'laboral', 'renta', 'mercantil'));

alter table public.conta_crm_tarea
  add column if not exists area text check (area is null or area in ('general', 'fiscal', 'contable', 'laboral', 'renta', 'mercantil')),
  add column if not exists para_persona_id uuid references public.conta_crm_persona(id);

alter table public.conta_crm_persona
  add column if not exists suplente_id uuid references public.conta_crm_persona(id) on delete set null;

alter table public.conta_crm_cliente_responsable
  add column if not exists persona_id uuid references public.conta_crm_persona(id),
  add column if not exists motivo jsonb,
  add column if not exists aceptada_at timestamptz,
  add column if not exists aceptada_por uuid,
  add column if not exists descartada_por text check (descartada_por is null or descartada_por in ('usuario', 'sustituida'));

comment on column public.conta_crm_departamento.area is
  'CRMORG1 · El área que lleva este equipo (varios equipos por área: sin índice único). Nula = sin área.';
comment on column public.conta_crm_canal_buzon.area is
  'CRMORG1 · El área a cuya cola va lo que llega a este buzón. Nula = sin área.';
comment on column public.conta_crm_tarea.area is
  'CRMORG1 · El área de la tarea (su cola cuando no tiene responsable). Nula = sin área.';
comment on column public.conta_crm_tarea.para_persona_id is
  'CRMORG1 · Tarea apartada para una persona que aún no tiene usuario; pasa a su nombre cuando lo tenga.';
comment on column public.conta_crm_persona.suplente_id is
  'CRMORG1 · Quien cubre a esta persona cuando falta.';
comment on column public.conta_crm_cliente_responsable.persona_id is
  'CRMORG1 · La persona del equipo (con o sin usuario) a la que se propone o se asigna el cliente en el área.';
comment on column public.conta_crm_cliente_responsable.motivo is
  'CRMORG1 · Por qué el reparto propuso a esa persona (jsonb).';
comment on column public.conta_crm_cliente_responsable.aceptada_at is
  'CRMORG1 · Cuándo se aceptó la propuesta.';
comment on column public.conta_crm_cliente_responsable.aceptada_por is
  'CRMORG1 · Quién aceptó la propuesta.';
comment on column public.conta_crm_cliente_responsable.descartada_por is
  'CRMORG1 · Quién descartó la propuesta: usuario (a mano) o sustituida (otra fila la reemplazó).';

-- ── 2 · conta_crm_persona_area: en qué áreas está cada persona ───────────────────────────────────────────────────
create table if not exists public.conta_crm_persona_area (
  account_id uuid not null references public.accounts(id) on delete cascade,
  persona_id uuid not null references public.conta_crm_persona(id) on delete cascade,
  area text not null check (area in ('general', 'fiscal', 'contable', 'laboral', 'renta', 'mercantil')),
  papel text not null check (papel in ('miembro', 'apoyo')),
  capacidad int check (capacidad is null or capacidad > 0),
  cambiado_at timestamptz not null default now(),
  cambiado_por uuid,
  primary key (persona_id, area)
);
create index if not exists conta_crm_persona_area_cuenta_idx on public.conta_crm_persona_area (account_id, area);
comment on table public.conta_crm_persona_area is
  'CRMORG1 · Las áreas de cada persona, con su papel (miembro o apoyo) y su capacidad de clientes. Solo se escribe con funciones de los PR siguientes.';

-- ── 3 · conta_crm_traspaso y sus líneas ──────────────────────────────────────────────────────────────────────────
create table if not exists public.conta_crm_traspaso (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  causa text not null check (causa in ('baja', 'ausencia', 'reparto')),
  persona_id uuid not null references public.conta_crm_persona(id),
  a_persona_id uuid references public.conta_crm_persona(id),
  ausencia_id uuid references public.conta_crm_ausencia(id),
  aplicar_el date,
  estado text not null default 'preparado' check (estado in ('preparado', 'programado', 'aplicado', 'fallido', 'deshecho', 'vuelto')),
  resumen jsonb,
  creado_at timestamptz not null default now(),
  programado_por uuid,
  aplicado_at timestamptz,
  aplicado_por uuid,
  deshecho_at timestamptz,
  deshecho_por uuid
);
create index if not exists conta_crm_traspaso_cuenta_idx on public.conta_crm_traspaso (account_id, estado, aplicar_el);
create index if not exists conta_crm_traspaso_persona_idx on public.conta_crm_traspaso (persona_id);
comment on table public.conta_crm_traspaso is
  'CRMORG1 · Un traspaso de clientes, fichas y tareas de una persona a otras (baja, ausencia o reparto), con su estado para poder deshacerlo.';

create table if not exists public.conta_crm_traspaso_linea (
  traspaso_id uuid not null references public.conta_crm_traspaso(id) on delete cascade,
  orden int not null,
  account_id uuid not null references public.accounts(id) on delete cascade,
  que text not null check (que in ('cliente', 'ficha', 'tarea')),
  party_id uuid,
  registro_id uuid,
  tarea_id uuid,
  area text check (area is null or area in ('general', 'fiscal', 'contable', 'laboral', 'renta', 'mercantil')),
  de_persona uuid references public.conta_crm_persona(id),
  a_persona uuid references public.conta_crm_persona(id),
  a_cola boolean not null default false,
  motivo text,
  temporal boolean not null default false,
  primary key (traspaso_id, orden)
);
create index if not exists conta_crm_traspaso_linea_cuenta_idx on public.conta_crm_traspaso_linea (account_id);
comment on table public.conta_crm_traspaso_linea is
  'CRMORG1 · Cada cosa que pasa en un traspaso: un cliente en un área, una ficha o una tarea, de quién a quién (o a la cola).';

-- ── 4 · Permisos: leer, los de su cuenta; escribir, solo service_role ───────────────────────────────────────────
alter table public.conta_crm_persona_area enable row level security;
alter table public.conta_crm_traspaso enable row level security;
alter table public.conta_crm_traspaso_linea enable row level security;

drop policy if exists conta_crm_persona_area_ver on public.conta_crm_persona_area;
create policy conta_crm_persona_area_ver on public.conta_crm_persona_area for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));
drop policy if exists conta_crm_traspaso_ver on public.conta_crm_traspaso;
create policy conta_crm_traspaso_ver on public.conta_crm_traspaso for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));
drop policy if exists conta_crm_traspaso_linea_ver on public.conta_crm_traspaso_linea;
create policy conta_crm_traspaso_linea_ver on public.conta_crm_traspaso_linea for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));

revoke all on public.conta_crm_persona_area from anon, authenticated;
revoke all on public.conta_crm_traspaso from anon, authenticated;
revoke all on public.conta_crm_traspaso_linea from anon, authenticated;
grant select on public.conta_crm_persona_area to authenticated;
grant select on public.conta_crm_traspaso to authenticated;
grant select on public.conta_crm_traspaso_linea to authenticated;
grant all on public.conta_crm_persona_area to service_role;
grant all on public.conta_crm_traspaso to service_role;
grant all on public.conta_crm_traspaso_linea to service_role;
