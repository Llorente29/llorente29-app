-- supabase/migrations/20261211T1100_b_qbo_caixabank_agregador.sql
--
-- B·QBO (06/12) · El CaixaBank de QBO Integrity entra solo cada noche, por la misma cuenta de open-banking.io
-- (el mismo secreto, OPEN_BANKING_IO_CREDENTIALS) que tenía Foodint. Foodint ha cesado la actividad: Julio quita
-- sus tres BBVA de open-banking.io y una persona de QBO conecta allí el CaixaBank (07/12).
--   1. bank_aggregator_connection.read_from (NUEVA, admite nulos): el primer día que se lee de esa conexión, y
--      nunca antes (ni la primera vez ni al releer los últimos 7 días). Null: como hasta hoy.
--   2. La fila de QBO Integrity: open-banking.io, CaixaBank, el mismo secreto, renovar en open-banking.io,
--      encendida, desde el 01/12/2026 (noviembre ya está entero por fichero hasta el 30/11: la primera lectura
--      sigue a ese extracto y su continuidad se mide contra él). Anclada por el id de la empresa y de su cuenta.
--      Cada empresa solo mete las cuentas cuyo IBAN es de uno de SUS bancos (el CaixaBank ···7181).
--   3. Foodint, APAGADA (enabled = false). No se borra nada: ni su fila, ni sus cuentas conectadas, ni un solo
--      movimiento ni extracto.
-- En staging no entra nada de 2 y 3 (no existen esas empresas).
--
-- Vuelta atrás: supabase/vuelta-atras/20261211T1100_b_qbo_caixabank_agregador.down.sql
-- Prueba: supabase/staging/sql/20261211_b_qbo_caixabank_agregador_prueba.sql

-- ── 1 · El primer día de cada conexión ─────────────────────────────────────
alter table public.bank_aggregator_connection add column if not exists read_from date;
comment on column public.bank_aggregator_connection.read_from is
  'B·QBO. El primer día que se lee de esta conexión, y nunca antes: ni la primera vez ni al releer los últimos días. Null: sin suelo (desde el último extracto subido, como siempre).';

-- ── 2 · QBO Integrity: su CaixaBank, desde el 01/12/2026 ───────────────────
insert into public.bank_aggregator_connection (account_id, company_id, provider, bank_name, secret_name, renew_url, enabled, read_from)
select c.account_id, c.id, 'open-banking-io', 'CaixaBank', 'OPEN_BANKING_IO_CREDENTIALS', 'https://open-banking.io/app', true, date '2026-12-01'
  from public.company c
 where c.id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and c.account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655'
on conflict (company_id, provider) do nothing;

-- ── 3 · Foodint, apagada (ha cesado la actividad) ──────────────────────────
update public.bank_aggregator_connection set enabled = false
 where id = '43980b99-55b8-4cc1-bf29-fd7009bebaf9' and company_id = '658728c0-fcd7-46ef-a860-d4e5e6eb21d9' and enabled;
