-- supabase/migrations/20261223T2300_kk3jeb_banco_qbo_claros.sql
--
-- QBO · LOS 103 MOVIMIENTOS CLAROS DEL BANCO (26/10 al 16/12). Solo la empresa de QBO (58e574ec-…). Ni nombres ni NIF aquí (T11): se leen de la base.
-- Julio, 23/12 14:38 (tarjeta «¿Contabilizo los 103 movimientos claros del banco de QBO (−18.388,12 €)?»): «Sí, los 103».
--
-- Qué hace:
--   1 · Abre las tres subcuentas de suplido (555) que faltan, con el nombre de su cliente.
--   2 · Concilia los 103 con _bank_casar_nucleo, lo mismo que hace el botón de Bancos, con todas sus guardas (una vez cada uno, la factura no se pasa):
--       A · 33 pagos contra su factura (−9.388,11). Tres no son justos: dos con 1,20 y 0,01 de diferencia y uno con 2,00 de más.
--       B · 30 a su cuenta de siempre (−6.055,84).
--       C · 12 suplidos, cada uno a la cuenta de su cliente (−2.944,17).
--       Z · 28 cargos y devoluciones que se anulan (0,00), los dos a la misma cuenta, como se ha hecho siempre.
--   3 · Doce son del 26 al 31/10, antes del corte: ahí Bancos solo enlaza. Su asiento entra como apuntado por una persona (lo es: lo aprueba Julio;
--       no llevan IVA) y el movimiento se enlaza con él. Para que suban a ERP10 como los demás, la salida de QBO pasa de «desde el 01/11» a «desde el
--       26/10». Nada más sale por eso: el resto de octubre está traído de ERP10, y se comprueba.
--
-- PARA, sin tocar nada, si algo no es lo medido el 23/12: un movimiento que falta, cambia o ya está conciliado; un asiento del mismo importe por el
-- banco a menos de una semana que pudiera ser él (la regla de oro); una factura ya pagada; o si los 103 no suman −18.388,12 €.
--
-- autorizo: 20261223T2300_kk3jeb_banco_qbo_claros.sql (el sí de Julio, 23/12 14:38).
-- destruye: update en conta_erp10_salida_empresa (solo «desde», de QBO). Con su respaldo (conta_respaldo_kk3jeb_banco). Nada en el camino del pedido.
-- SIN VUELTA ATRÁS, a propósito: un asiento validado no se borra, y a los minutos está en ERP10. Uno mal puesto se deshace en Bancos.

create table if not exists public.conta_respaldo_kk3jeb_banco (
  movement_id uuid primary key,
  grupo       text not null check (grupo in ('A', 'B', 'C', 'Z')),
  antes       jsonb not null,
  entry_id    uuid,
  at          timestamptz not null default now()
);
comment on table public.conta_respaldo_kk3jeb_banco is
  'QBO · los 103 movimientos claros del banco (23/12): cada uno como estaba antes de la 20261223T2300, y su asiento. Se puede borrar cuando el 4T de 2026 esté presentado.';
alter table public.conta_respaldo_kk3jeb_banco enable row level security;
revoke all on public.conta_respaldo_kk3jeb_banco from public, anon, authenticated;

select pg_advisory_xact_lock(hashtextextended('conta_traer:58e574ec-012a-4483-9f5b-3501cc023ba4', 0));

do $$
declare
  v_e     constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_banco constant uuid := '0094f430-89a8-45b4-b115-bbae8f4cbda1';
  v_quien constant text := 'Claude (aprobado por Julio, 23/12)';
  v_c public.company; r record; f record; v_n int; v_suma numeric; v_r jsonb; v_entry uuid; v_code text; v_num int; v_plan text; v_nombre text;
  v_dest jsonb; v_porque text; v_abs numeric; v_facturas numeric; v_match uuid; v_concepto text;
begin
  select * into v_c from public.company where id = v_e;
  if v_c.id is null then raise notice 'QBO · banco: aquí no está la empresa de QBO: nada que hacer.'; return; end if;
  if exists (select 1 from public.conta_respaldo_kk3jeb_banco) then raise exception 'QBO · banco: el respaldo ya tiene filas (¿ya aplicada?). No se toca nada.'; end if;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);

  create temp table _kk_mov on commit drop as
  select * from (values
    ('1ff874e6-8e68-4190-b7b8-c5d24068a558'::uuid, '2026-11-02'::date,   -327.99, 'A', null::text, null::text, 'direct_debit', true),
    ('ef0eabd2-f579-4b6c-8ea3-e5eb37a23088', '2026-11-07',    -40.00, 'A', null, null, 'direct_debit', true),
    ('732d3575-a3ff-4d89-b7ed-8f45037ebc4d', '2026-11-07',    -20.04, 'A', null, null, 'card', true),
    ('d8a929f6-08f2-46a2-a466-8d6f0b4abaed', '2026-11-11',    -72.60, 'A', null, null, 'transfer', true),
    ('6a31070b-176b-4008-8595-c9947c313bad', '2026-11-12',   -300.00, 'A', null, null, 'card', true),
    ('6be36f8a-641f-4557-b30d-703c836b1594', '2026-11-12',    -39.84, 'A', null, null, 'transfer', true),
    ('568e1f23-a0c7-42b4-aa46-54a78b894f03', '2026-11-14',    -12.65, 'A', null, null, 'card', true),
    ('b4c36029-891a-41df-8e4f-a836bf658c6f', '2026-11-17',   -152.79, 'A', null, null, 'card', true),
    ('992fa5bc-90b4-46ff-a2f8-a780857d6c91', '2026-11-17',    -24.98, 'A', null, null, 'card', true),
    ('f0acd8b5-1fb0-4995-a610-888460e4d588', '2026-11-18',   -314.60, 'A', null, null, 'direct_debit', true),
    ('35e48b9b-6065-47b9-b687-29539b29e0b6', '2026-11-18',    -30.97, 'A', null, null, 'card', true),
    ('cfe5afe3-595f-4643-bcd9-aa19d5b325dd', '2026-11-18',    -18.97, 'A', null, null, 'card', false),
    ('35d5832c-d55e-4112-8455-a54eb9881b93', '2026-11-19',    -14.98, 'A', null, null, 'card', true),
    ('4e9f63d2-5326-4e9f-b8da-4290b98d923b', '2026-11-22',    -59.96, 'A', null, null, 'card', true),
    ('194dbc2f-77e5-4dcb-8037-ad9100e0e7cd', '2026-11-22',    -27.29, 'A', null, null, 'card', true),
    ('fe456ba4-c1bf-4444-884d-fb835612bb1b', '2026-11-25',    -26.71, 'A', null, null, 'card', true),
    ('75d170ab-7292-4056-8228-c27d1933af42', '2026-11-25',    -23.98, 'A', null, null, 'card', false),
    ('ffac0138-aeb8-42f0-afe7-0c5663e5de48', '2026-11-26',    -49.63, 'A', null, null, 'card', true),
    ('b72a9bf9-9f77-417d-9487-3f2a728f3560', '2026-11-29',    -58.25, 'A', null, null, 'card', true),
    ('4d23bb72-2f80-4205-adde-e735d1a0848b', '2026-11-30',  -2137.76, 'A', null, null, 'transfer', true),
    ('058691cf-d778-435e-af18-e528ef3e6f20', '2026-11-30',  -1920.00, 'A', null, null, 'transfer', true),
    ('aa7d8aa7-fb64-48e8-b8bf-c2335c79898c', '2026-11-30',  -1884.00, 'A', null, null, 'transfer', true),
    ('e4e465e9-5a85-40e2-bff5-66646cd00a8f', '2026-12-01',   -327.99, 'A', null, null, 'direct_debit', true),
    ('0e30c924-5209-44ab-b356-cf46b0b4a8e0', '2026-12-01',    -36.30, 'A', null, null, 'transfer', true),
    ('44f9dadd-ab36-483b-948a-c3f81c434d0d', '2026-12-03',    -22.99, 'A', null, null, 'card', true),
    ('03b255b5-e9fa-4e95-a913-bc1bf5f0da26', '2026-12-03',    -14.99, 'A', null, null, 'card', true),
    ('b263cb52-2d70-4fdb-acfc-cbeaaa9ef630', '2026-12-04',   -300.00, 'A', null, null, 'card', true),
    ('262b3fa3-bbb0-4d00-b836-3683354be4f2', '2026-12-07',   -937.75, 'A', null, null, 'direct_debit', true),
    ('ddf16724-6f53-4b79-b4ea-51851cff8960', '2026-12-07',    -76.28, 'A', null, null, 'direct_debit', true),
    ('be332983-320a-4dde-8f7b-8520f152ea5f', '2026-12-07',    -14.24, 'A', null, null, 'card', true),
    ('c785d204-e938-44e4-bd4e-f5e93ca212ea', '2026-12-09',     -9.98, 'A', null, null, 'card', true),
    ('4a143ca2-da08-467e-a7b6-cd4e168fdbc4', '2026-12-13',    -73.85, 'A', null, null, 'card', false),
    ('7768eaa3-a5fd-4d02-95e1-2ba81f0e4f55', '2026-12-14',    -15.75, 'A', null, null, 'card', true),
    ('e72dcd52-2a3a-406e-bb1c-25608a529c7e', '2026-10-26',    389.59, 'B', '57200002', 'Ingreso de GoCardless', null, true),
    ('0198ae17-7d3a-42f4-878e-2d874e52b7ad', '2026-10-27',  -1440.68, 'B', '46500000', 'Pago de la nómina de octubre', null, true),
    ('b40b9f81-7454-478a-9c07-81c34f76fa51', '2026-10-27',   -201.83, 'B', '55100001', 'TeamViewer, factura de la autónoma pagada por QBO', null, true),
    ('93cfd480-7745-49dd-a37d-afd33c0e76bf', '2026-10-27',      1.91, 'B', '40700000', 'Descuento de Repsol Waylet', null, true),
    ('6770acdc-3131-4ba8-8b76-5d15472266f2', '2026-10-27',      3.59, 'B', '40700000', 'Descuento de Repsol Waylet', null, true),
    ('06132355-0b43-4cb0-9c3a-5b69d770a9d6', '2026-10-27',    179.28, 'B', '57200002', 'Ingreso de GoCardless', null, true),
    ('97755e3f-5438-4efb-99e6-d766d3f19af4', '2026-10-27',    242.00, 'B', '57200003', 'Abono del TPV', null, true),
    ('b7a818a4-378e-4a49-9d3d-dd279a317e4b', '2026-10-28',    -11.99, 'B', '62900007', 'Spotify', null, true),
    ('de945b9d-cb83-4181-9d9d-6519bafc05a6', '2026-10-28',     60.50, 'B', '57200003', 'Abono del TPV', null, true),
    ('a283303c-63f2-4716-bb57-0f4f75b933d3', '2026-10-29',    240.00, 'B', '57200002', 'Ingreso de GoCardless', null, true),
    ('a445d9aa-35b5-4776-b5ce-495ad9319764', '2026-10-30',   -607.35, 'B', '47100000', 'Seguridad Social, autónomos', null, true),
    ('9ac039b9-a8e4-4f8b-8d90-60610a8adc37', '2026-10-30',   -550.57, 'B', '47600000', 'Seguridad Social de septiembre', null, true),
    ('824c7319-9f1e-4591-a7a7-ed74e5aed71d', '2026-11-01',   -108.89, 'B', '52010001', 'Recibo de la tarjeta de crédito, octubre', null, true),
    ('c3b2c2dc-c38f-40d6-b085-0454e58c9b91', '2026-11-02',    -24.00, 'B', '66900000', 'Cuota del TPV', null, true),
    ('5a15c0cf-96e9-47d6-8efe-12ee11221391', '2026-11-03',   -223.16, 'B', '62500000', 'Seguro SegurCaixa', null, true),
    ('e005bc06-302a-4b58-9421-227f0c476393', '2026-11-04',   -150.00, 'B', '62500000', 'Seguro Intesa Sanpaolo', null, true),
    ('0d18faf6-fdc0-4f8d-b9f9-3efa233687df', '2026-11-14',      1.90, 'B', '40700000', 'Descuento de Repsol Waylet', null, true),
    ('d3208a53-1da2-4d2d-8bc3-cef2ab8d4633', '2026-11-14',      3.77, 'B', '40700000', 'Descuento de Repsol Waylet', null, true),
    ('e161e1a0-9b2c-4b12-a5bc-39b6773fe906', '2026-11-28',    -11.99, 'B', '62900007', 'Spotify', null, true),
    ('51d577ee-1f8f-49df-b855-e796322fd7ac', '2026-11-30',  -1303.42, 'B', '46500000', 'Pago de la nómina de noviembre', null, true),
    ('e20b930b-0f39-46b6-82e7-33f90322111d', '2026-11-30',   -608.54, 'B', '47600000', 'Seguridad Social de octubre', null, true),
    ('725ac186-7398-493c-b328-b2e64156dd49', '2026-11-30',   -607.35, 'B', '47100000', 'Seguridad Social, autónomos', null, true),
    ('7f1c687d-0c9c-40b2-83e3-2d6f2df17566', '2026-12-01',   -800.00, 'B', '52010001', 'Recibo de la tarjeta de crédito, noviembre', null, true),
    ('5b659a8a-3c35-4110-b721-c13b003c924f', '2026-12-01',      0.96, 'B', '66900000', 'Bonificación multidivisa', null, true),
    ('098b47e1-0a5e-40a7-abf0-763e9676d2e1', '2026-12-02',   -167.37, 'B', '62500000', 'Seguro SegurCaixa', null, true),
    ('36b5323b-7d95-4328-b662-ccf3998e410e', '2026-12-02',    -24.00, 'B', '66900000', 'Cuota del TPV', null, true),
    ('27686f37-cdab-42ab-b048-8e1b05b7e611', '2026-12-03',   -193.48, 'B', '55100001', 'TeamViewer, factura de la autónoma pagada por QBO', null, true),
    ('9ae909ad-4e19-448b-b13c-175699668112', '2026-12-04',   -150.00, 'B', '62500000', 'Seguro Intesa Sanpaolo', null, true),
    ('cc28338a-2dfe-4962-9956-47bdc4706abf', '2026-12-05',      1.64, 'B', '40700000', 'Descuento de Repsol Waylet', null, true),
    ('e62f38ad-bbf0-473e-b155-b067cc902f66', '2026-12-05',      3.64, 'B', '40700000', 'Descuento de Repsol Waylet', null, true),
    ('dbbf9073-d11d-43a7-84a6-76caf5a83c43', '2026-11-13',   -486.40, 'C', '52100080', 'Suplido: notaría', null, true),
    ('31d49ee8-c1d4-4659-84ef-42ad28de9f42', '2026-11-13',   -200.00, 'C', '52100080', 'Suplido: provisión del Registro Mercantil, entrada 187.568', null, true),
    ('a2a5c5b0-abc8-44b1-8661-c4c8a90a5437', '2026-11-13',   -357.96, 'C', '52100081', 'Suplido: notaría, factura A-0002233', null, true),
    ('93c710cd-79ed-4390-9411-8b41588d80b8', '2026-11-13',   -200.00, 'C', '52100081', 'Suplido: provisión del Registro Mercantil, entrada 187.572', null, true),
    ('1a31b4f1-48ca-4c94-aeb8-ce0345a2443d', '2026-11-13',   -200.00, 'C', '52100032', 'Suplido: provisión del Registro Mercantil, entrada 187.573', null, true),
    ('41ea9968-bd3e-4bf1-bb09-50be7a2fd4a3', '2026-11-24',   -525.10, 'C', 'nueva1', 'Suplido: notaría', null, true),
    ('f3c18b9b-1c25-40c6-8a1b-581173590712', '2026-11-24',   -200.00, 'C', 'nueva1', 'Suplido: provisión del Registro Mercantil, entrada 193.908', null, true),
    ('0cb54d71-5b70-4f93-b31d-3d78410cddbd', '2026-12-05',    -37.08, 'C', 'nueva1', 'Suplido: Registro Mercantil, resto de la D/2026/137642', null, true),
    ('214044e0-5efa-4317-bd61-9950bec78bbb', '2026-12-09',   -481.32, 'C', '55500024', 'Suplido: notaría, facturas A-0002326 y A-0002327', null, true),
    ('d003eba5-0bb4-419b-9f2b-31842e77c7a2', '2026-12-09',   -200.00, 'C', '55500024', 'Suplido: provisión del Registro Mercantil, entrada 202.712', null, true),
    ('e36380be-4204-4b15-a5ab-1561fde7da6a', '2026-12-11',    -27.27, 'C', 'nueva2', 'Suplido: certificado de nombre, factura B-26224200', null, true),
    ('c843810b-3d73-4164-a11f-29b6cc37883d', '2026-12-14',    -29.04, 'C', 'nueva3', 'Suplido: certificado digital', null, true),
    ('2ae46fef-0afd-4457-ade9-c3185d0de68b', '2026-11-01',    -28.99, 'Z', '62900015', 'Uber, cargo retenido que se devuelve', null, true),
    ('6e32aab5-8de9-4b59-9172-8473e1ebde9e', '2026-11-02',     -1.10, 'Z', '62900015', 'Uber, ajuste que se devuelve', null, true),
    ('e0a6d832-6f65-4fee-84c6-97ef068b0e36', '2026-11-04',    -19.97, 'Z', '62900015', 'Uber, cargo retenido que se devuelve', null, true),
    ('c2ae1507-6aa2-4361-9fe6-88f07a2a09c3', '2026-11-05',     -0.07, 'Z', '62900015', 'Uber, ajuste que se devuelve', null, true),
    ('6725745d-0e71-4882-a187-0f7ef1f4de67', '2026-11-05',     28.99, 'Z', '62900015', 'Uber, devolución', null, true),
    ('43680c69-562a-47ef-9416-3c1534e420ab', '2026-11-07',     19.97, 'Z', '62900015', 'Uber, devolución', null, true),
    ('3154d902-26d3-4f69-9372-fdc759967419', '2026-11-09',   -734.60, 'Z', '40000036', 'DEH, cargo devuelto el mismo día', null, true),
    ('a7434fbc-03f9-40b6-88a9-441ec18aa64f', '2026-11-09',    734.60, 'Z', '40000036', 'DEH, devolución del mismo día', null, true),
    ('6a939403-bb39-4663-992b-a9f84f79a844', '2026-11-10',    -22.98, 'Z', '62900015', 'Uber, cargo retenido que se devuelve', null, true),
    ('1c80871a-533c-465a-b12c-0715b2759821', '2026-11-10',    -11.98, 'Z', '62900015', 'Uber, cargo retenido que se devuelve', null, true),
    ('79ed069e-172d-49d6-82ff-aece00effd83', '2026-11-11',     -0.67, 'Z', '62900015', 'Uber, ajuste que se devuelve', null, true),
    ('5f78267a-1d5b-4f3b-80a8-1ee5245c77f8', '2026-11-11',     22.98, 'Z', '62900015', 'Uber, devolución', null, true),
    ('9c940846-89e1-4384-ad48-bd96688b3d87', '2026-11-12',    -34.99, 'Z', '40700000', 'Decathlon, compra que se devuelve', null, true),
    ('d035257b-9462-4334-8265-4a16e9c7e651', '2026-11-14',    -19.98, 'Z', '62900015', 'Uber, cargo que se devuelve', null, true),
    ('662e4188-5edd-4f03-8c7f-3fc29631b03a', '2026-11-14',     11.98, 'Z', '62900015', 'Uber, devolución', null, true),
    ('6e22f426-4a09-48c0-9ae4-da22effac5b4', '2026-11-15',     34.99, 'Z', '40700000', 'Decathlon, devolución', null, true),
    ('c4670293-ac18-4f13-a42a-10ccef2a03bd', '2026-11-18',    -26.99, 'Z', '62900015', 'Uber, cargo retenido que se devuelve', null, true),
    ('d87dc07c-9ad9-4fff-9bc2-38e69be99445', '2026-11-18',      1.10, 'Z', '62900015', 'Uber, devolución', null, true),
    ('bfae13ab-433f-4933-a290-167378c4e31c', '2026-11-21',    -25.98, 'Z', '62900015', 'Uber, cargo retenido que se devuelve', null, true),
    ('c5948d88-37f0-421d-bb83-5f372c8c7bdf', '2026-11-21',      0.07, 'Z', '62900015', 'Uber, devolución', null, true),
    ('39ee473c-8757-4ed6-a933-053298c3d682', '2026-11-22',     -0.73, 'Z', '62900015', 'Uber, ajuste que se devuelve', null, true),
    ('0f024cbf-babf-4d0c-9ce9-db8a9f5b052f', '2026-11-22',     19.98, 'Z', '62900015', 'Uber, devolución', null, true),
    ('b4c5db5b-d5cb-44d4-977b-84b770556782', '2026-11-22',     26.99, 'Z', '62900015', 'Uber, devolución', null, true),
    ('91c1562b-6f55-4e82-81a2-c032552f598a', '2026-11-25',     25.98, 'Z', '62900015', 'Uber, devolución', null, true),
    ('30d4ff59-d996-4f6f-b384-f0e07c7b2a32', '2026-11-27',      0.67, 'Z', '62900015', 'Uber, devolución', null, true),
    ('c35aa053-4ea1-40a5-bf4a-67f2e921301a', '2026-12-04',    -13.97, 'Z', '62900015', 'Uber, cargo retenido que se devuelve', null, true),
    ('0bf2a879-b85b-4950-b4a5-37f6eef6d4e9', '2026-12-07',     13.97, 'Z', '62900015', 'Uber, devolución', null, true),
    ('e912171e-0d8f-4805-98d2-db351aa9850a', '2026-12-08',      0.73, 'Z', '62900015', 'Uber, devolución', null, true)
  ) t(id, fecha, importe, grupo, cuenta, concepto, metodo, seguro);
  -- De los 33 pagos, qué factura pagan y cuánto.
  create temp table _kk_fac on commit drop as
  select * from (values
    ('1ff874e6-8e68-4190-b7b8-c5d24068a558'::uuid, 'e4d262df-2ccf-4422-90ad-d491cc0cb82a'::uuid, 327.99),
    ('ef0eabd2-f579-4b6c-8ea3-e5eb37a23088', 'ad5cadb6-a8a0-4eb2-a09a-4fb55caff864', 40.00),
    ('732d3575-a3ff-4d89-b7ed-8f45037ebc4d', '410a016d-3023-4874-b566-5c8eec59907d', 20.04),
    ('d8a929f6-08f2-46a2-a466-8d6f0b4abaed', 'ae4c7941-9d4f-4136-a16f-5a68f6a6039b', 36.30),
    ('d8a929f6-08f2-46a2-a466-8d6f0b4abaed', 'f4c262e7-1f17-4e94-b105-e2fd0eb67ba0', 36.30),
    ('6a31070b-176b-4008-8595-c9947c313bad', '561c18da-aee7-4139-ad39-350fbfc31891', 298.80),
    ('6be36f8a-641f-4557-b30d-703c836b1594', '2a6f0d57-266d-497d-9817-8d495c0ceee9', 39.85),
    ('568e1f23-a0c7-42b4-aa46-54a78b894f03', 'bf170e5f-dada-4c4e-b733-335328e02fd2', 12.65),
    ('b4c36029-891a-41df-8e4f-a836bf658c6f', '7cb564d0-2622-459d-97e1-f9d254ada46e', 152.79),
    ('992fa5bc-90b4-46ff-a2f8-a780857d6c91', '02df535f-ac05-415f-b2da-a4d9700bec74', 24.98),
    ('f0acd8b5-1fb0-4995-a610-888460e4d588', '3d232f77-a4b3-4aec-8276-57f635ff2e73', 314.60),
    ('35e48b9b-6065-47b9-b687-29539b29e0b6', '39586306-a5a2-4cd5-91e3-dfa74df6185d', 30.97),
    ('cfe5afe3-595f-4643-bcd9-aa19d5b325dd', 'b92b5d31-444a-46ce-8be1-b1f578048e8b', 18.97),
    ('35d5832c-d55e-4112-8455-a54eb9881b93', '8cbc0873-602a-454a-9afd-6c6f4ff788dd', 14.98),
    ('4e9f63d2-5326-4e9f-b8da-4290b98d923b', 'bc502981-a7c6-4a90-8d54-41217903a3af', 59.96),
    ('194dbc2f-77e5-4dcb-8037-ad9100e0e7cd', '58104269-baaf-472d-b467-058fd73d26e1', 27.29),
    ('fe456ba4-c1bf-4444-884d-fb835612bb1b', '979fce95-7146-4cbe-b36b-62a091d301c8', 26.71),
    ('75d170ab-7292-4056-8228-c27d1933af42', 'db803c3f-e821-45da-bcf2-06481b951ea2', 21.98),
    ('ffac0138-aeb8-42f0-afe7-0c5663e5de48', '3ea28f98-5501-4359-b481-0ee30a984469', 49.63),
    ('b72a9bf9-9f77-417d-9487-3f2a728f3560', '050ec908-b17d-472e-b24f-13c22f15ea44', 58.25),
    ('4d23bb72-2f80-4205-adde-e735d1a0848b', '44dadccd-5545-41f7-9bf2-511587b7e9b9', 2137.76),
    ('058691cf-d778-435e-af18-e528ef3e6f20', '61f3afdb-5a5a-44c5-ba03-4db91112edbd', 1920.00),
    ('aa7d8aa7-fb64-48e8-b8bf-c2335c79898c', '5b437a4e-e359-4923-84e6-490757c51b96', 1884.00),
    ('e4e465e9-5a85-40e2-bff5-66646cd00a8f', '340df13a-0846-4974-88e5-3b2c5d235d5b', 327.99),
    ('0e30c924-5209-44ab-b356-cf46b0b4a8e0', '4f4fc5cb-87e3-4b7a-8403-aab491453dc2', 36.30),
    ('44f9dadd-ab36-483b-948a-c3f81c434d0d', '6c521bfa-9ad5-4393-aff4-e4337495c543', 22.99),
    ('03b255b5-e9fa-4e95-a913-bc1bf5f0da26', 'd7245011-123b-49fd-b384-c134ac6e6dab', 14.99),
    ('b263cb52-2d70-4fdb-acfc-cbeaaa9ef630', '0e310e8b-cfda-47a9-8a97-545d4ddf7311', 300.00),
    ('262b3fa3-bbb0-4d00-b836-3683354be4f2', '03e38b28-2ef5-4398-bcae-92b3d06c7878', 937.75),
    ('ddf16724-6f53-4b79-b4ea-51851cff8960', 'b7ba1f92-735e-47c5-be2b-7fe51d2e0316', 76.28),
    ('be332983-320a-4dde-8f7b-8520f152ea5f', 'cf229c36-baab-4035-bf9b-3171cec7f092', 14.24),
    ('c785d204-e938-44e4-bd4e-f5e93ca212ea', '17df65ab-3d76-4da6-8c53-df8aa3bad298', 9.98),
    ('4a143ca2-da08-467e-a7b6-cd4e168fdbc4', '6318db57-5bd6-4372-ac9c-dbe8c9a8e7c9', 73.85),
    ('7768eaa3-a5fd-4d02-95e1-2ba81f0e4f55', 'f154cd24-3723-4012-950c-ef51f10967ce', 15.75)
  ) t(mov, factura, importe);
  -- Las subcuentas de suplido que faltan: su cliente.
  create temp table _kk_555 on commit drop as
  select * from (values
    ('nueva1', '44a12de7-4539-4579-bed0-82cca3ad2104'::uuid), ('nueva2', 'f7ffc4c8-0152-428e-97b0-adc84ddded75'), ('nueva3', 'e9619c04-e050-4406-be2c-8cb36a4cf7a5')
  ) t(cual, party);

  -- LA GUARDA: lo medido el 23/12. ---------------------------------------------------------------------------------------
  perform 1 from public.bank_movement b where b.id in (select id from _kk_mov) order by b.id for update;
  select count(*), sum(b.amount) into v_n, v_suma from _kk_mov k join public.bank_movement b on b.id = k.id
   where b.company_id = v_e and b.treasury_account_id = v_banco and b.op_date = k.fecha and b.amount = k.importe
     and b.status in ('por_aclarar', 'propuesto', 'antes_corte_sin_pareja') and b.before_cutover = (k.fecha < date '2026-11-01')
     and not exists (select 1 from public.bank_match m where m.movement_id = b.id and m.status = 'vivo');
  if v_n <> 103 or v_suma <> -18388.12 then raise exception 'QBO · banco: de los 103 están como el 23/12 % (%).', v_n, v_suma; end if;
  select count(*), sum(k.importe) into v_n, v_suma from _kk_mov k where k.grupo = 'Z';
  if v_n <> 28 or v_suma <> 0 then raise exception 'QBO · banco: los que se anulan son % y suman %.', v_n, v_suma; end if;
  -- La regla de oro (Julio, 22/12): ninguno está ya apuntado. Un asiento que lleve ese importe por el banco, en su lado, a siete días o menos y sin
  -- conciliar, solo vale si es, por su día, el de otro movimiento que tampoco está conciliado y no es de los 103.
  select string_agg(k.fecha || ' ' || k.importe, ', ') into v_porque from _kk_mov k
   where exists (select 1 from public.journal_entry j join public.journal_line l on l.entry_id = j.id join public.company_account a on a.id = l.company_account_id
                  where j.company_id = v_e and j.status in ('propuesto', 'borrador', 'validado') and a.code = '57200000'
                    and j.entry_date between k.fecha - 7 and k.fecha + 7 and case when k.importe > 0 then l.debit else l.credit end = abs(k.importe)
                    and not exists (select 1 from public.bank_match m where m.journal_entry_id = j.id and m.status = 'vivo')
                    and not exists (select 1 from public.bank_movement o where o.company_id = v_e and o.treasury_account_id = v_banco and o.op_date = j.entry_date and o.amount = k.importe
                                       and o.id not in (select id from _kk_mov) and not exists (select 1 from public.bank_match m where m.movement_id = o.id and m.status = 'vivo')));
  if v_porque is not null then raise exception 'QBO · banco: puede que ya estén apuntados: %.', v_porque; end if;
  -- Las facturas: aprobadas, sin nada pagado y con sitio para lo que se les pone.
  select count(*) into v_n from _kk_fac k join public.supplier_invoice i on i.id = k.factura
   where i.company_id = v_e and i.status = 'aprobada' and i.discarded_at is null and public._bank_recibida_pagado(i.id) = 0 and k.importe <= i.grand_total;
  if v_n <> 34 then raise exception 'QBO · banco: de las 34 facturas están como el 23/12 %.', v_n; end if;
  -- Antes del corte, todo lo de la ventana que se abre viene de ERP10: al abrirla no sale nada que no sea de estos.
  if exists (select 1 from public.journal_entry j where j.company_id = v_e and j.entry_date between date '2026-10-26' and date '2026-10-31' and j.source_type <> 'migrated')
     or exists (select 1 from public.customer_invoice ci where ci.company_id = v_e and ci.issue_date between date '2026-10-26' and date '2026-10-31' and ci.origin <> 'traida') then
    raise exception 'QBO · banco: del 26 al 31/10 hay algo que no vino de ERP10.';
  end if;
  if not exists (select 1 from public.conta_erp10_salida_empresa z where z.company_id = v_e and z.encendida and z.desde = date '2026-11-01') then
    raise exception 'QBO · banco: la salida a ERP10 no está como el 23/12 (encendida, desde el 01/11/2026).';
  end if;

  insert into public.conta_respaldo_kk3jeb_banco (movement_id, grupo, antes)
  select b.id, k.grupo, to_jsonb(b) from _kk_mov k join public.bank_movement b on b.id = k.id;

  -- 1 · LAS SUBCUENTAS DE SUPLIDO: la siguiente 555 libre, como company_account_add. ---------------------------------------
  select a.plan into v_plan from public.company_account a where a.company_id = v_e limit 1;
  for r in select * from _kk_555 order by cual loop
    select btrim(regexp_replace(p.name, '\s*\(.*$', '')) into v_nombre from public.party p where p.id = r.party and p.account_id = v_c.account_id;
    if coalesce(v_nombre, '') = '' then raise exception 'QBO · banco: falta el cliente de %.', r.cual; end if;
    select max(substr(a.code, 4)::int) + 1 into v_num from public.company_account a where a.company_id = v_e and a.code ~ '^555[0-9]{5}$';
    v_code := '555' || lpad(v_num::text, 5, '0');
    insert into public.company_account (account_id, company_id, plan, code, template_code, name, plain_name, kind, source, created_by_name)
    values (v_c.account_id, v_e, v_plan, v_code, '555', 'Suplidos ' || v_nombre, null, 'own', 'manual', v_quien);
    insert into public.company_account_log (account_id, company_id, que, code, detalle, despues, source, done_by_name)
    values (v_c.account_id, v_e, 'subcuenta_creada', v_code, format('Subcuenta %s · Suplidos %s, bajo la 555.', v_code, v_nombre), jsonb_build_object('code', v_code, 'name', 'Suplidos ' || v_nombre), 'manual', v_quien);
    update _kk_mov set cuenta = v_code where cuenta = r.cual;
  end loop;

  -- 2 · LOS 103 ----------------------------------------------------------------------------------------------------------
  for r in select k.* from _kk_mov k order by k.fecha, k.id loop
    v_abs := abs(r.importe); v_entry := null;
    if r.grupo = 'A' then
      select sum(k.importe), string_agg(distinct a.code, ','), jsonb_agg(jsonb_build_object('id', k.factura, 'importe', k.importe) order by i.invoice_number),
             'Pago de la factura ' || string_agg(distinct i.invoice_number, ' y ') || ' de ' || min(s.name)
        into v_facturas, v_code, v_dest, v_concepto
        from _kk_fac k join public.supplier_invoice i on i.id = k.factura join public.supplier s on s.id = i.supplier_id
        join lateral (select a.code from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id = i.journal_entry_id and a.code ~ '^4[01]' and l.credit > 0 limit 1) a on true
       where k.mov = r.id;
      if v_code is null or v_code like '%,%' then raise exception 'QBO · banco: la cuenta del proveedor del % (%) no está clara.', r.fecha, r.importe; end if;
      v_porque := 'Aprobado por Julio el 23/12: ' || lower(left(v_concepto, 1)) || substr(v_concepto, 2) || '.';
      if v_abs - v_facturas = 2.00 then
        -- El cargo lleva 2,00 más que la factura, y Bancos solo admite una diferencia de hasta el 3 %: va por líneas, y se ata a su factura igual.
        v_r := public._bank_casar_nucleo(r.id, jsonb_build_object('tipo', 'cuenta', 'concepto', v_concepto, 'lineas', jsonb_build_array(
                 jsonb_build_object('cuenta', v_code, 'importe', v_facturas), jsonb_build_object('cuenta', '62900015', 'importe', 2.00, 'concepto', v_concepto || ', lo que se cobró de más'))),
                 'probable', v_porque || ' El cargo lleva 2,00 € más.', '[]'::jsonb, 'folvy', null);
        v_match := (v_r ->> 'match')::uuid;
        for f in select * from _kk_fac k where k.mov = r.id loop
          insert into public.bank_match_item (account_id, match_id, supplier_invoice_id, amount, marked_by_bank) values (v_c.account_id, v_match, f.factura, f.importe, true);
          perform public._mark_supplier_invoice_paid_nucleo(f.factura, r.fecha, r.metodo, v_quien);
          update public.supplier_invoice set payment_entry_id = coalesce(payment_entry_id, (v_r ->> 'asiento')::uuid) where id = f.factura;
        end loop;
      else
        v_dest := jsonb_build_object('tipo', 'factura_recibida', 'cuenta_tercero', v_code, 'facturas', v_dest, 'concepto', v_concepto, 'metodo', r.metodo);
        if v_abs <> v_facturas then
          v_dest := v_dest || jsonb_build_object('diferencia', jsonb_build_object('importe', v_abs - v_facturas, 'concepto', v_concepto || ', diferencia',
                                'cuenta', case when v_abs > v_facturas then '62900016' else '66900000' end));
        end if;
        -- Una diferencia, por pequeña que sea, no la pone Sumied sola: la aprueba una persona (Julio, en su tarjeta).
        v_r := public._bank_casar_nucleo(r.id, v_dest, case when r.seguro then 'seguro' else 'probable' end, v_porque, '[]'::jsonb, case when v_abs <> v_facturas then 'persona' else 'folvy' end, null);
      end if;
      v_entry := (v_r ->> 'asiento')::uuid;
    else
      v_porque := 'Aprobado por Julio el 23/12: a la ' || r.cuenta || case r.grupo when 'C' then ', suplido de su cliente.' when 'Z' then ', se anula con su pareja.' else ', como los meses anteriores.' end;
      if r.fecha < date '2026-11-01' then
        v_r := public._journal_entry_proponer(v_e,
          jsonb_build_object('fecha', r.fecha, 'series', 3, 'concepto', r.concepto, 'source_type', 'manual', 'confianza', 'seguro', 'porque', v_porque, 'razones', '[]'::jsonb),
          jsonb_build_array(jsonb_build_object('cuenta', '57200000', 'debe', greatest(r.importe, 0), 'haber', greatest(-r.importe, 0), 'concepto', r.concepto, 'comun', true),
                            jsonb_build_object('cuenta', r.cuenta, 'debe', greatest(-r.importe, 0), 'haber', greatest(r.importe, 0), 'concepto', r.concepto, 'comun', true)),
          '{}'::jsonb, v_quien, null);
        v_entry := (v_r ->> 'id')::uuid;
        perform public._journal_entry_validar(v_entry, v_quien);
        v_r := public._bank_casar_nucleo(r.id, jsonb_build_object('tipo', 'asiento', 'entry_id', v_entry), 'seguro', v_porque, '[]'::jsonb, 'folvy', null);
      else
        v_r := public._bank_casar_nucleo(r.id, jsonb_build_object('tipo', 'cuenta', 'concepto', r.concepto, 'lineas', jsonb_build_array(jsonb_build_object('cuenta', r.cuenta, 'importe', v_abs))),
                 'seguro', v_porque, '[]'::jsonb, 'folvy', null);
        v_entry := (v_r ->> 'asiento')::uuid;
      end if;
    end if;
    update public.conta_respaldo_kk3jeb_banco set entry_id = v_entry where movement_id = r.id;
  end loop;

  -- 3 · LA SALIDA A ERP10: desde el primer día de estos. ---------------------------------------------------------------------
  update public.conta_erp10_salida_empresa set desde = date '2026-10-26', cambiado_en = now(), cambiado_por_nombre = v_quien where company_id = v_e;

  -- Lo que ha salido. -----------------------------------------------------------------------------------------------------
  select count(distinct j.id), sum(l.debit - l.credit) into v_n, v_suma from public.conta_respaldo_kk3jeb_banco b join public.journal_entry j on j.id = b.entry_id and j.status = 'validado'
    join public.bank_match m on m.movement_id = b.movement_id and m.status = 'vivo' and m.journal_entry_id = j.id
    join public.journal_line l on l.entry_id = j.id join public.company_account a on a.id = l.company_account_id where a.code = '57200000';
  if v_n <> 103 or v_suma <> -18388.12 then raise exception 'QBO · banco: los asientos son % y suman % en el banco.', v_n, v_suma; end if;
  if exists (select 1 from _kk_mov k join public.conta_respaldo_kk3jeb_banco b on b.movement_id = k.id join public.journal_entry j on j.id = b.entry_id where j.entry_date <> k.fecha) then
    raise exception 'QBO · banco: hay un asiento con otra fecha que la de su movimiento.';
  end if;
  select count(*) into v_n from public.supplier_invoice i where i.id in (select factura from _kk_fac) and i.status = 'pagada';
  if v_n <> 30 then raise exception 'QBO · banco: quedan pagadas % facturas y no 30.', v_n; end if;
  select count(*) into v_n from public.journal_entry j where j.company_id = v_e and j.entry_date between date '2026-10-26' and date '2026-10-31' and j.source_type <> 'migrated';
  if v_n <> 12 then raise exception 'QBO · banco: del 26 al 31/10 salen % asientos y no 12.', v_n; end if;
  raise notice 'QBO · banco: 103 movimientos conciliados (−18.388,12), 30 facturas pagadas.';
end $$;

-- Lo que esos cambios dejan para el final (disparadores aplazados), aquí: así el ensayo también lo ve.
set constraints all immediate;
