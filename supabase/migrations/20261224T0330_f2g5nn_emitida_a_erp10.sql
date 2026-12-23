-- supabase/migrations/20261224T0330_f2g5nn_emitida_a_erp10.sql
--
-- EMC2 · Las facturas que emite el despacho, a la contabilidad de ERP10 de cada cliente. SOLO AÑADE una tabla, vacía: por cada emitida, qué se ha
-- visto o hecho en ERP10. Impide escribir la misma dos veces (ERP10 no deja borrar por la conexión). Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261224T0330_f2g5nn_emitida_a_erp10.down.sql
create table if not exists public.conta_emitida_a_erp10 (
  emitida_id uuid primary key references public.customer_invoice(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  -- El código del cliente en ERP10.
  codigo text not null check (codigo ~ '^[0-9A-Za-z]{1,10}$'),
  -- falta: mirado, no está; esta: ya estaba en ERP10; escrita: la metió Sumied; duda: hay una parecida; fallo: ERP10 no contesta.
  estado text not null check (estado in ('falta', 'esta', 'escrita', 'duda', 'fallo')),
  clave_erp10 text,
  con_pdf boolean,
  motivo text,
  intentos integer not null default 1 check (intentos > 0),
  creado_en timestamptz not null default now(),
  cambiado_en timestamptz not null default now(),
  check (estado not in ('esta', 'escrita') or clave_erp10 is not null)
);
create index if not exists conta_emitida_a_erp10_cuenta on public.conta_emitida_a_erp10 (account_id);
alter table public.conta_emitida_a_erp10 enable row level security;
revoke all on table public.conta_emitida_a_erp10 from public, anon, authenticated;
grant select, insert, update on table public.conta_emitida_a_erp10 to service_role;
comment on table public.conta_emitida_a_erp10 is
  'EMC2 · Por cada factura emitida del despacho, qué se ha visto o hecho en la contabilidad de ERP10 de su cliente. Solo servicio.';
