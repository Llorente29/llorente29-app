-- supabase/migrations/20261231T1600_ub1x7q_orden_unica_cobro.sql
--
-- UB1 · COBRAR EL MES CON UN SOLO BOTÓN (Julio, 29/12: «un único paso manual al mes»). SOLO AÑADE; no cambia ninguna fila ni función.
--   · conta_cobro_orden: el «Sí». Quién, cuándo, cuántos y cuánto (céntimos). UNA por empresa y mes (el «Sí» sirve una sola vez y solo para ese mes).
--   · conta_cobro_orden_cliente: lo confirmado por cliente y su avance (pasos hechos, paso empezado, fuera con su motivo). Sin RLS de lectura abierta:
--     solo el servidor (clave de servicio) y quien ve la empresa en la pantalla.
-- Reanudar: el servidor mira esta tabla y no repite un paso hecho; un paso se apunta «empezado» ANTES de enviar. Vuelta atrás: borrar las dos tablas.

create table if not exists public.conta_cobro_orden (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.company(id) on delete cascade,
  account_id    uuid not null references public.accounts(id) on delete cascade,
  mes           text not null check (mes ~ '^[0-9]{4}-[0-9]{2}$'),
  dicho_por     uuid not null,
  dicho_por_name text not null,
  dicho_at      timestamptz not null default now(),
  n             integer not null check (n >= 0),
  total_cent    bigint not null check (total_cent >= 0),
  estado        text not null default 'en_marcha' check (estado in ('en_marcha','acabada','parada')),
  acabada_at    timestamptz,
  unique (company_id, mes)
);

create table if not exists public.conta_cobro_orden_cliente (
  orden_id      uuid not null references public.conta_cobro_orden(id) on delete cascade,
  party_id      uuid not null,
  cobrar_cent   bigint not null check (cobrar_cent >= 0),
  tiene_pausa   boolean not null default false,
  hechos        text[] not null default '{}' check (hechos <@ array['nota','aviso','pausa','cargo']),
  empezado      text check (empezado in ('nota','aviso','pausa','cargo')),
  fuera         text,
  actualizado_at timestamptz not null default now(),
  primary key (orden_id, party_id)
);

alter table public.conta_cobro_orden enable row level security;
alter table public.conta_cobro_orden_cliente enable row level security;
revoke all on public.conta_cobro_orden, public.conta_cobro_orden_cliente from anon, authenticated;
grant select on public.conta_cobro_orden, public.conta_cobro_orden_cliente to authenticated;

create policy conta_cobro_orden_ver on public.conta_cobro_orden for select to authenticated
  using (public.current_user_is_admin_or_manager_of(account_id));
create policy conta_cobro_orden_cliente_ver on public.conta_cobro_orden_cliente for select to authenticated
  using (exists (select 1 from public.conta_cobro_orden o where o.id = orden_id and public.current_user_is_admin_or_manager_of(o.account_id)));
