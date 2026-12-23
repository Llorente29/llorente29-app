-- supabase/migrations/20261224T0230_f2g5nn_emitida_a_su_cliente.sql
--
-- EMC1 · Las facturas que emite el despacho (QBO y la autónoma) pasan, con su PDF, a los gastos de cada cliente (Julio, 23/12). SOLO AÑADE
-- una tabla: qué emitida del despacho es qué recibida del cliente. Impide pasar la misma dos veces. Vacía: no mueve ninguna factura.
-- Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261224T0230_f2g5nn_emitida_a_su_cliente.down.sql
create table if not exists public.conta_emitida_a_cliente (
  emitida_id uuid primary key references public.customer_invoice(id) on delete cascade,
  recibida_id uuid not null unique references public.supplier_invoice(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  -- nueva: la creó el pase; ya_estaba: el cliente ya la tenía y solo se unen.
  como text not null check (como in ('nueva', 'ya_estaba')),
  creado_en timestamptz not null default now()
);
create index if not exists conta_emitida_a_cliente_cuenta on public.conta_emitida_a_cliente (account_id);
create index if not exists conta_emitida_a_cliente_empresa on public.conta_emitida_a_cliente (company_id);
alter table public.conta_emitida_a_cliente enable row level security;
revoke all on table public.conta_emitida_a_cliente from public, anon, authenticated;
grant select, insert, update, delete on table public.conta_emitida_a_cliente to service_role;
comment on table public.conta_emitida_a_cliente is
  'EMC1 · Qué factura emitida por el despacho (emitida_id) es qué factura recibida de su cliente (recibida_id). company_id y account_id, los del cliente. Solo la usa el pase.';
