-- supabase/migrations/20261221T2200_mit2px_fc3_datos_cliente_gocardless.sql
--
-- FC3 · Dónde se guarda la dirección y el teléfono que GoCardless tiene de cada cliente (Julio, 21/12: «¿ni en ERP10, ni en
-- Bitrix, ni en GoCardless?»). La lectura (conta-gocardless-leer) ya los recibía de /customers y los tiraba. Va en su propia
-- tabla y no en conta_gc_cliente para que la copia de cada noche (conta_gc_copia_fila) no repita estos datos cada día.
-- Solo la escribe y la lee el servidor: nadie con sesión la ve. Solo añade. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261221T2200_mit2px_fc3_datos_cliente_gocardless.down.sql
create table if not exists public.conta_gc_cliente_datos (
  company_id uuid not null references public.company(id) on delete cascade,
  gc_id      text not null,
  account_id uuid not null references public.accounts(id) on delete cascade,
  calle      text,
  cp         text,
  ciudad     text,
  provincia  text,
  pais       text,
  telefono   text,
  leido_at   timestamptz not null default now(),
  primary key (company_id, gc_id)
);
comment on table public.conta_gc_cliente_datos is
  'FC3 · La dirección y el teléfono de cada cliente de GoCardless, tal cual los da /customers. Solo la escribe conta-gocardless-leer; sirve para rellenar los huecos de las fichas.';
alter table public.conta_gc_cliente_datos enable row level security;
revoke all on public.conta_gc_cliente_datos from public, anon, authenticated;
grant select, insert, update, delete on public.conta_gc_cliente_datos to service_role;
