-- Vuelta atrás de 20261211T1100_b_qbo_caixabank_agregador.sql: Foodint, encendida otra vez; la fila de QBO
-- Integrity, fuera; y la columna read_from, fuera. Lo que la conexión de QBO haya traído ya (movimientos,
-- extractos, cuentas conectadas) se queda: son datos del banco, no de esta tanda.
update public.bank_aggregator_connection set enabled = true
 where id = '43980b99-55b8-4cc1-bf29-fd7009bebaf9' and company_id = '658728c0-fcd7-46ef-a860-d4e5e6eb21d9' and not enabled;
delete from public.bank_aggregator_connection
 where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and provider = 'open-banking-io';
alter table public.bank_aggregator_connection drop column if exists read_from;
