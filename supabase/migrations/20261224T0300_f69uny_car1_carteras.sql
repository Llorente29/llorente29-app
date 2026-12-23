-- supabase/migrations/20261224T0300_f69uny_car1_carteras.sql
--
-- CAR1 · Carteras en Equipo, la base (Julio, 23/12). Una cartera es un grupo de clientes con nombre fijo y un titular que
-- puede cambiar. SOLO AÑADE: cuatro tablas, las columnas cartera_id y cartera_adoptada (nulas) de conta_crm_cliente_responsable y sus permisos.
-- Las funciones y lo que cambia en caliente van en la 0301. Nada del camino del pedido, ni cobros, ni recibos.
--
-- Vuelta atrás: supabase/vuelta-atras/20261224T0300_f69uny_car1_carteras.down.sql

set local lock_timeout = '20s';

create table if not exists public.conta_crm_cartera (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  nombre text not null check (nombre = btrim(nombre) and length(nombre) between 1 and 40),
  area text not null check (area in ('contable', 'fiscal', 'laboral', 'renta', 'mercantil')),
  titular_id uuid references public.conta_crm_persona(id),
  lleva_general boolean not null default true,
  orden integer not null default 0,
  borrado_at timestamptz,
  creado_at timestamptz not null default now(),
  creado_por uuid,
  cambiado_at timestamptz not null default now(),
  cambiado_por uuid,
  constraint conta_crm_cartera_para_fk unique (id, account_id, area)
);
create unique index if not exists conta_crm_cartera_nombre_key on public.conta_crm_cartera (account_id, area, lower(nombre)) where borrado_at is null;
create index if not exists conta_crm_cartera_titular_idx on public.conta_crm_cartera (titular_id) where borrado_at is null;
comment on table public.conta_crm_cartera is
  'CAR1 · Cartera: un grupo de clientes de un área con nombre fijo y un titular que puede cambiar. El suplente es el de la persona titular. Se escribe solo con conta_crm_cartera_*.';

create table if not exists public.conta_crm_cartera_cliente (
  account_id uuid not null references public.accounts(id) on delete cascade,
  party_id uuid not null references public.party(id) on delete cascade,
  area text not null,
  cartera_id uuid not null,
  desde_at timestamptz not null default now(),
  puesto_por uuid,
  primary key (account_id, party_id, area),
  constraint conta_crm_cartera_cliente_cartera_fk foreign key (cartera_id, account_id, area)
    references public.conta_crm_cartera (id, account_id, area) on delete cascade
);
create index if not exists conta_crm_cartera_cliente_cartera_idx on public.conta_crm_cartera_cliente (cartera_id);
comment on table public.conta_crm_cartera_cliente is 'CAR1 · En qué cartera está cada cliente: una como mucho por área.';

create table if not exists public.conta_crm_cartera_ajuste (
  account_id uuid primary key references public.accounts(id) on delete cascade,
  area_general text not null default 'contable' check (area_general in ('contable', 'fiscal', 'laboral', 'renta', 'mercantil')),
  sociedades_a uuid references public.conta_crm_cartera(id) on delete set null,
  resto_a text not null default 'menos_clientes' check (resto_a in ('menos_cobro', 'menos_clientes', 'nadie')),
  cambiado_at timestamptz not null default now(),
  cambiado_por uuid
);
comment on table public.conta_crm_cartera_ajuste is
  'CAR1 · Ajustes de las carteras de un despacho: qué área lleva también el responsable general y a qué cartera se sugieren los clientes nuevos. Sin fila, los valores por defecto.';

create table if not exists public.conta_crm_cartera_cambio (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  que text not null check (que in ('crear', 'editar', 'titular', 'clientes', 'borrar', 'carga')),
  cartera_id uuid references public.conta_crm_cartera(id) on delete cascade,
  antes jsonb not null default '{}'::jsonb,
  despues jsonb not null default '{}'::jsonb,
  resumen jsonb not null default '{}'::jsonb,
  orden bigint generated always as identity,
  hecho_at timestamptz not null default now(),
  hecho_por uuid,
  deshecho_at timestamptz,
  deshecho_por uuid
);
create index if not exists conta_crm_cartera_cambio_ultimo_idx on public.conta_crm_cartera_cambio (account_id, orden desc) where deshecho_at is null;
comment on table public.conta_crm_cartera_cambio is 'CAR1 · Historial de las carteras, con lo de antes y lo de después de cada cambio para deshacerlo.';

alter table public.conta_crm_cliente_responsable add column if not exists cartera_id uuid references public.conta_crm_cartera(id);
alter table public.conta_crm_cliente_responsable add column if not exists cartera_adoptada boolean;
comment on column public.conta_crm_cliente_responsable.cartera_adoptada is
  'CAR1 · Cierto si la fila ya estaba y la cartera la hizo suya: al dejar de llevarla, se queda como estaba.';
create index if not exists conta_crm_cliente_responsable_de_cartera_idx on public.conta_crm_cliente_responsable (cartera_id) where cartera_id is not null;
comment on column public.conta_crm_cliente_responsable.cartera_id is
  'CAR1 · La cartera que puso esta fila. Nula = puesta a mano (o anterior a las carteras): la cartera la respeta como excepción.';

-- ── Permisos: leer, los de su cuenta; escribir, solo las funciones de la 0301 ───────────────────────────────────
alter table public.conta_crm_cartera enable row level security;
alter table public.conta_crm_cartera_cliente enable row level security;
alter table public.conta_crm_cartera_ajuste enable row level security;
alter table public.conta_crm_cartera_cambio enable row level security;

drop policy if exists conta_crm_cartera_ver on public.conta_crm_cartera;
create policy conta_crm_cartera_ver on public.conta_crm_cartera for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));
drop policy if exists conta_crm_cartera_cliente_ver on public.conta_crm_cartera_cliente;
create policy conta_crm_cartera_cliente_ver on public.conta_crm_cartera_cliente for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));
drop policy if exists conta_crm_cartera_ajuste_ver on public.conta_crm_cartera_ajuste;
create policy conta_crm_cartera_ajuste_ver on public.conta_crm_cartera_ajuste for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));
drop policy if exists conta_crm_cartera_cambio_ver on public.conta_crm_cartera_cambio;
create policy conta_crm_cartera_cambio_ver on public.conta_crm_cartera_cambio for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));

revoke all on public.conta_crm_cartera from public, anon, authenticated;
revoke all on public.conta_crm_cartera_cliente from public, anon, authenticated;
revoke all on public.conta_crm_cartera_ajuste from public, anon, authenticated;
revoke all on public.conta_crm_cartera_cambio from public, anon, authenticated;
grant select on public.conta_crm_cartera to authenticated;
grant select on public.conta_crm_cartera_cliente to authenticated;
grant select on public.conta_crm_cartera_ajuste to authenticated;
grant select on public.conta_crm_cartera_cambio to authenticated;
grant all on public.conta_crm_cartera to service_role;
grant all on public.conta_crm_cartera_cliente to service_role;
grant all on public.conta_crm_cartera_ajuste to service_role;
grant all on public.conta_crm_cartera_cambio to service_role;

-- La restrictiva acc_limite (quien tiene un perfil con límites), en las cuatro.
do $$
declare t text;
begin
  if to_regprocedure('public._acc_clasificar()') is not null then
    perform public._acc_clasificar();
    foreach t in array array['conta_crm_cartera', 'conta_crm_cartera_cliente', 'conta_crm_cartera_ajuste', 'conta_crm_cartera_cambio'] loop
      -- Solo si ha quedado clasificada como de Sumied (una base sin las reglas, como la local, no tiene nada que poner).
      if exists (select 1 from public.conta_acceso_recurso r where r.tipo = 'tabla' and r.recurso = t and r.propia) then
        perform public._acc_politica_poner(t);
      end if;
    end loop;
  end if;
end $$;
