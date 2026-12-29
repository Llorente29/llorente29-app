-- supabase/migrations/20261229T1300_lfbg0u_cobrado_sin_factura.sql
--
-- LO COBRADO SIN FACTURA DEL 4T: 55 FACTURAS PARA 57 COBROS, 7.918,50 €. QBO, 47 (6.988,70 €); Anny, 8 (929,80 €). Encargo de Julio, 29/12, 8:30: a la pregunta
-- «¿Emito las facturas de los 59 cobros claros, 8.208,90 €?», «Sí, emítelas sin enviarlas». De los 59 sale uno de 24,20 €: su clienta no tiene N.I.F.
-- Ni nombres de personas ni N.I.F. aquí (T11): el cliente y el trabajador se leen de la base.
--
-- Qué hace:
--   1 · Emite cada factura con las piezas de «Facturar el mes» (conta_qbo_emitir), con la fecha de hoy: la serie no deja una anterior a su última factura. Antes pone
--       lo que le falta a la dirección de tres clientes (la que dieron en GoCardless) y el código de cuatro que ya tienen su 430.
--   2 · Ata cada una a su cobro (conta_gc_cobro_factura) y lo dice en «Facturar el mes» (conta_cegid_incidencia y conta_banco_decision).
--   3 · Apunta el cobro de las de QBO: 28 ingresos del banco (_bank_casar_nucleo, como el botón de Bancos); los siete de GoCardless de octubre, con fecha 01/11 (octubre
--       está cerrado, como en la 20261228T2130); 2 de tarjeta; y 1.000,00 € que estaban en la cuenta de suplidos de su cliente. Los de GoCardless de diciembre los
--       apunta solo el proceso de cada día, y los de Anny aún no se apuntan en sus libros.
--       Una de las facturas lleva 711,70 € de suplidos; en la 52100080 hay pagados 686,40: faltan por pasar 25,30. Con los 400,00 del modelo 600, quedan los −425,30.
--   4 · De paso, lo que hacía falta para que esas 430 queden a cero: dos devoluciones de noviembre sin apuntar (302,50 €) y un cobro que ya tenía su factura (84,70 €).
--
-- NO envía ningún correo ni nada a Hacienda, ni toca una factura ya emitida, ni un asiento que ya esté, ni nada de antes del 01/10.
--
-- PARA, sin tocar nada, si algo no es lo medido el 29/12: un cobro que cambia o ya tiene factura, un movimiento ya conciliado, un cliente con una factura posterior a la
-- medida (en Sumied o en Cegid: la regla de oro, Julio 22/12), un saldo que no es el que era, o si no suma.
--
-- autorizo: 20261229T1300_lfbg0u_cobrado_sin_factura.sql (encargo de Julio, 29/12).
-- destruye: update en customer_fiscal (lo que les faltaba a tres direcciones), conta_cegid_incidencia (seis líneas preparadas se deshacen), conta_banco_decision (tres que decían otra cosa; lo de antes queda en «antes»),
--           conta_factura_correccion (una se deshace) y conta_factura_pendiente (una se resuelve). No borra nada. Nada en el camino del pedido.
-- SIN VUELTA ATRÁS, a propósito: una factura emitida no se borra; se corrige con su rectificativa.

create table if not exists public.conta_respaldo_lfbg0u_cobrado (
  n          int primary key,
  company_id uuid not null,
  invoice_id uuid not null,
  numero     text not null,
  cent       bigint not null,
  claves     text[] not null,
  at         timestamptz not null default now()
);
comment on table public.conta_respaldo_lfbg0u_cobrado is
  'Lo cobrado sin factura del 4T (29/12): las 55 facturas que emitió la 20261229T1300, con sus cobros. Se puede borrar cuando el 4T de 2026 esté presentado.';
alter table public.conta_respaldo_lfbg0u_cobrado enable row level security;
revoke all on public.conta_respaldo_lfbg0u_cobrado from public, anon, authenticated;

-- Los mismos cerrojos que toman la traída de Cegid, «Facturar el mes» y el proceso de cobros: ninguno trabaja a la vez.
select pg_advisory_xact_lock(hashtextextended('conta_traer:58e574ec-012a-4483-9f5b-3501cc023ba4', 0));
select pg_advisory_xact_lock(hashtextextended('conta_qbo_emitir:58e574ec-012a-4483-9f5b-3501cc023ba4:2026-12', 0));
select pg_advisory_xact_lock(hashtextextended('conta_gc_asientos:58e574ec-012a-4483-9f5b-3501cc023ba4:2026-11', 0));
select pg_advisory_xact_lock(hashtextextended('conta_gc_asientos:58e574ec-012a-4483-9f5b-3501cc023ba4:2026-12', 0));

do $$
declare
  v_q      constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_a      constant uuid := 'dc43e21d-2992-4eb3-a378-c867f86d6644';
  v_julio  constant uuid := 'e298629b-9d34-4d62-9a00-ff7c3fa29a1a';
  v_quien  constant text := 'Claude (encargo de Julio, 29/12)';
  v_que    constant text := 'Cobrado sin factura 29/12';
  v_hoy    constant date := (now() at time zone 'Europe/Madrid')::date;
  v_cuenta uuid; v_antes jsonb; r record; l record; v_n int; v_dev int := 0; v_s numeric; v_mal text; v_lin jsonb; v_iva jsonb; v_fil jsonb; v_sup jsonb; v_g jsonb; v_e jsonb; v_r jsonb;
  v_id uuid; v_num text; v_total numeric; v_iva21 uuid; v_ret15 uuid; v_cod int; v_con text; v_430 text; v_entry uuid; v_banco numeric; v_cta uuid; v_3125 uuid; v_2681 uuid;
  v_paso int := 0; v_ctx text; v_msg text; v_lin_n int; v_b36 constant text := '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
begin
  if not exists (select 1 from public.company where id = v_q) or not exists (select 1 from public.company where id = v_a) then
    raise notice '%: aquí no están QBO y Anny: nada que hacer.', v_que; return;
  end if;
  if exists (select 1 from public.conta_respaldo_lfbg0u_cobrado) then raise exception '%: ya hay facturas emitidas por esta tanda. No se toca nada.', v_que; end if;
  if v_hoy < date '2026-12-29' or v_hoy > date '2026-12-31' then raise exception '%: hoy es %, y estas facturas son de 2026.', v_que, v_hoy; end if;
  select account_id into v_cuenta from public.company where id = v_q;

  -- LAS FACTURAS: su número de orden, la empresa, el cliente, la serie, la nota y el total, en céntimos.
  create temp table _f on commit drop as select t.*, case t.e when 'Q' then v_q else v_a end company_id, null::uuid invoice_id, null::text numero, null::int codigo, null::text c430 from (values
    (1, 'Q', 'df52ac9d-e6ca-455a-b440-19c6a8b25bfc'::uuid, '1', 'Servicios de septiembre de 2026.', 8470),
    (2, 'Q', '496354c6-555c-4c49-a6db-6095084f6429', '1', 'Servicios de septiembre de 2026.', 7260),
    (3, 'Q', 'e042b746-bacd-4174-949e-0f4cf0c7e95c', '1', null, 18150),
    (4, 'Q', 'cdb778b5-e653-43a1-874c-0d6d65dc33b6', '1', 'Servicios de septiembre de 2026.', 24200),
    (5, 'Q', 'c823f64f-6713-4082-a3aa-a53aa11b4c25', '1', 'Servicios de septiembre de 2026.', 1210),
    (7, 'Q', '01cad2f5-5265-4838-807b-8c0c757be629', '3', 'Servicios de septiembre de 2026.', 3630),
    (8, 'Q', 'c0147306-f5e2-46a0-82bb-91128e7841a3', '1', 'Servicios de septiembre de 2026.', 12100),
    (9, 'Q', '198dc23e-072a-4257-8c3c-130ea35065a7', '1', null, 24200),
    (10, 'Q', 'f7ffc4c8-0152-428e-97b0-adc84ddded75', '1', 'Servicios de noviembre de 2026.', 2400),
    (11, 'Q', 'cdb778b5-e653-43a1-874c-0d6d65dc33b6', '1', 'Servicios de noviembre de 2026.', 24200),
    (12, 'Q', '4c8a18c2-6243-4f01-aad2-c649d9e85d2a', '1', 'Servicios de noviembre de 2026.', 8470),
    (13, 'Q', '48b025fd-6029-4899-889c-4f37857e10a2', '1', 'Servicios de noviembre de 2026.', 8470),
    (14, 'Q', 'e9619c04-e050-4406-be2c-8cb36a4cf7a5', '1', null, 18150),
    (15, 'Q', 'c6b6f7a8-949e-40e4-a9c3-a5f50fe30229', '1', null, 77440),
    (16, 'Q', 'a08f9787-5ec1-4b5c-a498-5e1f82a288f5', '1', null, 1210),
    (17, 'Q', 'ec3ffee4-659d-4cce-a696-55cfdb78039a', '1', null, 24200),
    (18, 'Q', 'fcc24466-529c-48e7-bfc8-3f7b2a85febd', '1', null, 4840),
    (19, 'Q', 'eef6899b-7d56-4872-9747-abe17f281ca9', '1', null, 140140),
    (20, 'Q', '7acd7cc2-d8ac-4be9-b23b-c5055a905047', '1', 'Servicios de octubre de 2026.', 37510),
    (21, 'Q', '7acd7cc2-d8ac-4be9-b23b-c5055a905047', '3', 'Servicios de octubre de 2026.', 3630),
    (22, 'Q', '3359d7bb-3299-48a4-aa9c-b4837814fea0', '1', null, 24600),
    (23, 'Q', '3359d7bb-3299-48a4-aa9c-b4837814fea0', '1', null, 24600),
    (24, 'Q', '3f1d2c1e-ce96-4140-9a82-58ed0e93089e', '1', 'Servicios de noviembre de 2026.', 8870),
    (25, 'Q', '944a5e29-d52d-4685-b0a4-983d3091b9ee', '1', 'Servicios de noviembre de 2026.', 6050),
    (26, 'Q', '2064f859-03ac-4925-bfd2-b6021da68aa0', '1', null, 26410),
    (27, 'Q', 'b693d406-63f2-4917-afcf-be7e3ee81f58', '3', 'Servicios de octubre de 2026.', 2420),
    (28, 'Q', 'b693d406-63f2-4917-afcf-be7e3ee81f58', '1', 'Servicios de noviembre de 2026.', 31460),
    (29, 'Q', 'b693d406-63f2-4917-afcf-be7e3ee81f58', '3', 'Servicios de noviembre de 2026.', 2420),
    (30, 'Q', 'b693d406-63f2-4917-afcf-be7e3ee81f58', '1', null, 13500),
    (31, 'Q', '9b93233e-e465-4d1c-bd8b-a884650af420', '1', null, 4000),
    (32, 'Q', 'eb168ada-176b-4c42-85b7-90044cf41b74', '1', 'Servicios de octubre de 2026.', 18350),
    (33, 'Q', '89f7a51b-c23e-4a64-9edb-b304b7b2c6a6', '1', 'Servicios de noviembre de 2026.', 6250),
    (34, 'Q', '19ff7742-1a0b-4b0f-bf4f-8f6c3fb57f91', '1', null, 200),
    (35, 'Q', '6923a1b5-8e78-4c2d-a5e1-8c9b79b876c6', '1', null, 6050),
    (36, 'Q', '8d979ef2-58b4-4c43-b3c7-3610a5b34f70', '1', null, 6050),
    (37, 'Q', '03a65221-6f4c-433c-ae13-3db07dbfe3ce', '1', null, 6050),
    (38, 'Q', 'ceedbcb3-c612-400e-9522-ac225d783847', '1', null, 6050),
    (39, 'Q', '496354c6-555c-4c49-a6db-6095084f6429', '1', null, 6050),
    (40, 'Q', 'e568c1cc-caa1-403e-b150-1604d65a32bd', '1', null, 6050),
    (41, 'Q', 'c333e07b-07a0-4710-80d3-eeabeeaafe3e', '1', null, 6050),
    (42, 'Q', '267e7396-1a11-4247-8169-bb7aa515f146', '1', null, 6050),
    (43, 'Q', 'e0e018c1-3f83-4a31-b624-cbf7e0c8255b', '1', null, 6050),
    (44, 'Q', '56358f56-862f-4496-94f7-168c2b986fda', '1', null, 6050),
    (45, 'Q', '8d24fe09-df4d-4283-bcdb-ec495de5b035', '1', null, 4840),
    (46, 'Q', '63e9f115-ade6-4f15-aea6-ce0f42554b63', '1', null, 4840),
    (47, 'Q', 'a739a1c6-1f67-4ddc-bb70-e9edd17e781b', '1', null, 4840),
    (48, 'Q', '90027f52-dcd4-4515-ae8a-f9ca3688dcbb', '1', null, 4840),
    (49, 'A', 'a8f56ee1-5885-4e60-9fad-24ca252694a4', '1', 'Servicios de septiembre de 2026.', 5300),
    (50, 'A', '95839b75-b8b4-4e22-b4b3-1e066d626872', '1', 'Servicios de septiembre de 2026.', 1210),
    (51, 'A', '3abb2fce-c523-4df5-85ea-b696b0ead0d6', '1', 'Servicios de septiembre de 2026.', 2420),
    (52, 'A', '9e4bc691-cdae-4862-a0c1-4824f8521875', '1', 'Servicios de septiembre de 2026.', 7720),
    (53, 'A', 'aaa5f746-e7c6-4852-8532-eea28e3bf7f4', '1', 'Servicios de noviembre de 2026.', 6910),
    (54, 'A', '649c7384-a75f-4de2-a3a7-00983f11e82e', '1', 'Servicios de noviembre de 2026.', 6360),
    (55, 'A', 'f8938378-aad9-4ba8-8806-583ab50fb640', '1', null, 38280),
    (56, 'A', 'febc32a5-cba2-4b29-b83b-6a9e34d47062', '1', null, 24780)
  ) t(n, e, party_id, serie, nota, cent);
  -- Sus líneas: concepto, cantidad y precio (con cuatro decimales, para que el I.V.A. salga de la línea), y base, I.V.A. y retención, en céntimos. «%»: el trabajador, de la descripción de ese recibo de GoCardless.
  create temp table _l on commit drop as select * from (values
    (1, 1, 'Gestoría mensual · septiembre 2026', 1, 70, 7000, 1470, 0, null::text),
    (2, 1, 'Gestoría mensual · septiembre 2026', 1, 60, 6000, 1260, 0, null),
    (3, 1, 'Declaraciones del tercer trimestre de 2026', 1, 150, 15000, 3150, 0, null),
    (4, 1, 'Gestoría mensual · septiembre 2026', 1, 200, 20000, 4200, 0, null),
    (5, 1, 'Vigilancia de notificaciones · septiembre 2026', 1, 10, 1000, 210, 0, null),
    (7, 1, 'Contasimple · septiembre 2026', 1, 30, 3000, 630, 0, null),
    (8, 1, 'Gestoría mensual · septiembre 2026', 1, 100, 10000, 2100, 0, null),
    (9, 1, 'Registro de marca', 1, 200, 20000, 4200, 0, null),
    (10, 1, 'Gestión laboral · noviembre 2026 · %', 1, 19.8347, 1983, 417, 0, 'PM01Y1VN9WXXVQFH78NJ8MRYHVB4'),
    (11, 1, 'Gestoría mensual · noviembre 2026', 1, 200, 20000, 4200, 0, null),
    (12, 1, 'Gestoría mensual · noviembre 2026', 1, 70, 7000, 1470, 0, null),
    (13, 1, 'Gestoría mensual · noviembre 2026', 1, 20, 2000, 420, 0, null),
    (13, 2, 'Gestoría mensual · noviembre 2026 · importe corregido', 1, 50, 5000, 1050, 0, null),
    (14, 1, 'Presentación del modelo 600, préstamo entre socio y sociedad', 1, 150, 15000, 3150, 0, null),
    (15, 1, 'Requerimiento del IVA de 2025', 1, 640, 64000, 13440, 0, null),
    (16, 1, 'Gestión laboral · %', 1, 10, 1000, 210, 0, 'PM01Y2PS4MKS5FG58CN5358HNABC'),
    (17, 1, 'Otros trámites', 1, 200, 20000, 4200, 0, null),
    (18, 1, 'Alta de autónomo', 1, 40, 4000, 840, 0, null),
    (19, 1, 'Constitución de la sociedad', 1, 570, 57000, 11970, 0, null),
    (20, 1, 'Gestoría mensual · octubre 2026', 1, 150, 15000, 3150, 0, null),
    (20, 2, 'Gestoría mensual · octubre 2026', 1, 60, 6000, 1260, 0, null),
    (20, 3, 'Gestoría mensual · octubre 2026', 1, 100, 10000, 2100, 0, null),
    (21, 1, 'Contasimple · octubre 2026', 1, 30, 3000, 630, 0, null),
    (22, 1, 'Gestoría mensual · agosto 2026', 1, 100, 10000, 2100, 0, null),
    (22, 2, 'Gestoría mensual · septiembre 2026', 1, 100, 10000, 2100, 0, null),
    (22, 3, 'Recargo aplicado cobro devuelto', 2, 1.6529, 331, 69, 0, null),
    (23, 1, 'Gestoría mensual · octubre 2026', 1, 100, 10000, 2100, 0, null),
    (23, 2, 'Gestoría mensual · noviembre 2026', 1, 100, 10000, 2100, 0, null),
    (23, 3, 'Recargo aplicado cobro devuelto', 2, 1.6529, 331, 69, 0, null),
    (24, 1, 'Gestoría mensual · noviembre 2026', 1, 50, 5000, 1050, 0, null),
    (24, 2, 'Gestión laboral · noviembre 2026 · %', 1, 20, 2000, 420, 0, 'PM01Y139CM556G4HYHM65TF2SH4V'),
    (24, 3, 'Recargo aplicado cobro devuelto', 2, 1.6529, 331, 69, 0, null),
    (25, 1, 'Gestoría mensual · noviembre 2026', 1, 50, 5000, 1050, 0, null),
    (26, 1, 'Gestoría mensual · septiembre 2026', 1, 70, 7000, 1470, 0, null),
    (26, 2, 'Gestoría mensual · octubre 2026', 1, 70, 7000, 1470, 0, null),
    (26, 3, 'Gestoría mensual · noviembre 2026', 1, 70, 7000, 1470, 0, null),
    (26, 4, 'Recargo aplicado cobro devuelto', 5, 1.6529, 826, 174, 0, null),
    (27, 1, 'Contasimple · octubre 2026', 1, 20, 2000, 420, 0, null),
    (28, 1, 'Gestoría mensual · noviembre 2026', 1, 100, 10000, 2100, 0, null),
    (28, 2, 'Gestión laboral · noviembre 2026 · Tarifa única hasta 10 empleados', 1, 160, 16000, 3360, 0, null),
    (29, 1, 'Contasimple · noviembre 2026', 1, 20, 2000, 420, 0, null),
    (30, 1, 'Requerimiento de inspección de la AEAT (2022 a 2024)', 1, 100, 10000, 2100, 0, null),
    (30, 2, 'Recargo aplicado cobro devuelto', 1, 11.57, 1157, 243, 0, null),
    (31, 1, 'Declaración anual de la renta', 1, 33.06, 3306, 694, 0, null),
    (32, 1, 'Gestoría mensual · octubre 2026', 1, 150, 15000, 3150, 0, null),
    (32, 2, 'Recargo aplicado cobro devuelto', 1, 1.65, 165, 35, 0, null),
    (33, 1, 'Gestoría mensual · noviembre 2026', 1, 50, 5000, 1050, 0, null),
    (33, 2, 'Recargo aplicado cobro devuelto', 1, 1.65, 165, 35, 0, null),
    (34, 1, 'Recargo aplicado cobro devuelto', 1, 1.65, 165, 35, 0, null),
    (35, 1, 'Declaraciones anuales de 2026', 1, 50, 5000, 1050, 0, null),
    (36, 1, 'Declaraciones anuales de 2026', 1, 50, 5000, 1050, 0, null),
    (37, 1, 'Declaraciones anuales de 2026', 1, 50, 5000, 1050, 0, null),
    (38, 1, 'Declaraciones anuales de 2026', 1, 50, 5000, 1050, 0, null),
    (39, 1, 'Declaraciones anuales de 2026', 1, 50, 5000, 1050, 0, null),
    (40, 1, 'Declaraciones anuales de 2026', 1, 50, 5000, 1050, 0, null),
    (41, 1, 'Declaraciones anuales de 2026', 1, 50, 5000, 1050, 0, null),
    (42, 1, 'Declaraciones anuales de 2026', 1, 50, 5000, 1050, 0, null),
    (43, 1, 'Declaraciones anuales de 2026', 1, 50, 5000, 1050, 0, null),
    (44, 1, 'Declaraciones anuales de 2026', 1, 50, 5000, 1050, 0, null),
    (45, 1, 'Cambio de tramo de la cuota de autónomos', 1, 40, 4000, 840, 0, null),
    (46, 1, 'Cambio de tramo de la cuota de autónomos', 1, 40, 4000, 840, 0, null),
    (47, 1, 'Cambio de tramo de la cuota de autónomos', 1, 40, 4000, 840, 0, null),
    (48, 1, 'Cambio de tramo de la cuota de autónomos', 1, 40, 4000, 840, 0, null),
    (49, 1, 'Asesoría Emprendimiento · septiembre 2026', 1, 50, 5000, 1050, 750, null),
    (50, 1, 'Vigilancia de notificaciones · septiembre 2026', 1, 10, 1000, 210, 0, null),
    (51, 1, 'Gestión laboral · septiembre 2026 · %', 1, 20, 2000, 420, 0, 'PM01XW3KQMNXEQJW5BXE3FTCX7K6'),
    (52, 1, 'Asesoría Emprendimiento · septiembre 2026', 1, 50, 5000, 1050, 750, null),
    (52, 2, 'Gestión laboral · septiembre 2026 · %', 1, 20, 2000, 420, 0, 'PM01XW3KZ7F278XC84HY976KM4X3'),
    (53, 1, 'Asesoría Emprendimiento · noviembre 2026', 1, 50, 5000, 1050, 750, null),
    (53, 2, 'Vigilancia de notificaciones · noviembre 2026', 1, 10, 1000, 210, 0, null),
    (53, 3, 'Recargo por cobro devuelto', 2, 1.6529, 331, 69, 0, null),
    (54, 1, 'Asesoría Emprendimiento · noviembre 2026', 1, 60, 6000, 1260, 900, null),
    (55, 1, 'Asesoría Emprendimiento · noviembre 2026', 1, 150, 15000, 3150, 2250, null),
    (55, 2, 'Regularización del segundo trimestre de 2026', 1, 100, 10000, 2100, 0, null),
    (55, 3, 'Vigilancia de notificaciones · noviembre 2026', 1, 80, 8000, 1680, 0, null),
    (55, 4, 'Recargo por cobro devuelto', 1, 4.96, 496, 104, 0, null),
    (56, 1, 'Asesoría Emprendimiento · agosto 2026', 1, 70, 7000, 1470, 1050, null),
    (56, 2, 'Asesoría Emprendimiento · septiembre 2026', 1, 70, 7000, 1470, 1050, null),
    (56, 3, 'Asesoría Emprendimiento · octubre 2026', 1, 70, 7000, 1470, 1050, null),
    (56, 4, 'Gestión laboral · octubre 2026 · %', 1, 20, 2000, 420, 300, 'PM01XYP1QAKDY8YK5T01YBEW8SGA'),
    (56, 5, 'Recargo por cobro devuelto', 2, 1.6529, 331, 69, 0, null)
  ) t(n, pos, concepto, cantidad, precio, base, iva, ret, gc);
  -- Sus cobros. gc: GoCardless de diciembre (lo apunta el proceso del día) · oct: GoCardless de octubre · banco: noviembre y diciembre · banco_oct: octubre ·
  -- tpv: tarjeta · apuntado: su ingreso ya tiene asiento · anny: de Anny, solo se ata.
  create temp table _c on commit drop as select * from (values
    (1, 'PM01XW3P7YJ4W68SZ48113JGD0RK', 8470, 'oct', date '2026-10-05', null::uuid),
    (2, 'PM01XW3M4BGZPYZ3EMC9HZZAF89K', 7260, 'oct', '2026-10-05', null),
    (3, 'PM01XTVBEE7BZQ1J0CFFT01CAHM9', 18150, 'oct', '2026-10-22', null),
    (4, 'PM01XX61Q1PJA0DVTEMPJFR0YMSP', 24200, 'oct', '2026-10-16', null),
    (5, 'PM01XW3MT79MV4KPQY9D24VAXYRJ', 1210, 'oct', '2026-10-05', null),
    (7, 'PM01XW3MZC0AWBX7ND2AAQJWJ8BQ', 3630, 'oct', '2026-10-05', null),
    (8, 'PM01XW3M2RFBRZTTJG3VAF80F2SA', 12100, 'oct', '2026-10-23', null),
    (9, 'PM01Y1VZF8SX689734P9CNJ1FHR0', 24200, 'gc', '2026-12-17', null),
    (10, 'PM01Y1VN9WXXVQFH78NJ8MRYHVB4', 2400, 'gc', '2026-12-15', null),
    (11, 'PM01Y138PHG841K3EGQ5Z139479N', 24200, 'gc', '2026-12-04', null),
    (12, 'PM01Y139SNQHYFESXNEMMJ1GCQS7', 8470, 'gc', '2026-12-04', null),
    (13, 'PM01Y13AMXW7J2SY6JWWQ9ZNA5T7', 2420, 'gc', '2026-12-04', null),
    (13, 'PM01Y1VN61AEGJAQD0P0XYBW2QSA', 6050, 'gc', '2026-12-15', null),
    (14, 'PM01Y28184VQNE578J9MMDZH05TE', 18150, 'gc', '2026-12-18', null),
    (15, 'PM01Y2NZT0GTXG6CK31V654D9M9W', 77440, 'gc', '2026-12-23', null),
    (16, 'PM01Y2PS4MKS5FG58CN5358HNABC', 1210, 'gc', '2026-12-24', null),
    (17, 'mov:97755e3f-5438-4efb-99e6-d766d3f19af4', 24200, 'tpv', '2026-10-27', null),
    (18, 'mov:419b4ab6-a1dd-4909-b5ae-2d68d2c043cc:l2', 4840, 'tpv', '2026-12-16', null),
    (19, 'mov:a7fc18f5-05b7-4f78-a6f8-1fcafc1ef07d', 40140, 'banco', '2026-12-03', 'a7fc18f5-05b7-4f78-a6f8-1fcafc1ef07d'),
    (20, 'mov:78f0223e-dc07-4e4f-a81f-96efd16440ad', 37510, 'banco', '2026-12-01', '78f0223e-dc07-4e4f-a81f-96efd16440ad'),
    (21, 'mov:78f0223e-dc07-4e4f-a81f-96efd16440ad:l2', 3630, 'banco', '2026-12-01', '78f0223e-dc07-4e4f-a81f-96efd16440ad'),
    (22, 'mov:afc66377-10de-42dd-9510-c885c2891d9a', 24600, 'banco_oct', '2026-10-30', 'afc66377-10de-42dd-9510-c885c2891d9a'),
    (23, 'mov:9239742e-3dd6-4280-bdcc-68a97c3642ae', 24600, 'banco', '2026-12-17', '9239742e-3dd6-4280-bdcc-68a97c3642ae'),
    (24, 'mov:3b51f7f7-5b43-4d7a-b2b6-e26cb1a15d92', 8870, 'banco', '2026-12-14', '3b51f7f7-5b43-4d7a-b2b6-e26cb1a15d92'),
    (25, 'mov:b6d4bd3b-f722-4e42-9162-1d4f4f15e398', 6050, 'banco', '2026-12-16', 'b6d4bd3b-f722-4e42-9162-1d4f4f15e398'),
    (26, 'mov:adaab203-0c81-492c-aae4-bbcc54fad86a', 26410, 'banco', '2026-12-16', 'adaab203-0c81-492c-aae4-bbcc54fad86a'),
    (27, 'mov:d026732c-0bdf-49ed-a3ab-9b8ccef46931:l3', 2420, 'apuntado', '2026-11-13', null),
    (28, 'mov:389895b5-c8c0-4ac1-a42b-f7e5461157cf', 31460, 'banco', '2026-12-15', '389895b5-c8c0-4ac1-a42b-f7e5461157cf'),
    (29, 'mov:389895b5-c8c0-4ac1-a42b-f7e5461157cf:l2', 2420, 'banco', '2026-12-15', '389895b5-c8c0-4ac1-a42b-f7e5461157cf'),
    (30, 'mov:9f7c5fb2-7f00-4c74-99a9-2055dcfb8f66', 12800, 'banco', '2026-12-16', '9f7c5fb2-7f00-4c74-99a9-2055dcfb8f66'),
    (30, 'mov:49cb002b-111a-4678-998b-2befd7fc621d', 700, 'banco', '2026-12-18', '49cb002b-111a-4678-998b-2befd7fc621d'),
    (31, 'mov:be638db2-db56-47b7-b0ff-96ec3d1a7f41', 4000, 'banco', '2026-12-14', 'be638db2-db56-47b7-b0ff-96ec3d1a7f41'),
    (32, 'mov:71d35e7a-1fe4-463f-b636-9b1c192a52c7', 18350, 'banco', '2026-12-17', '71d35e7a-1fe4-463f-b636-9b1c192a52c7'),
    (33, 'mov:a4c28334-0d50-4ae4-99c5-3d5e42ddc6a3', 6250, 'banco', '2026-12-17', 'a4c28334-0d50-4ae4-99c5-3d5e42ddc6a3'),
    (34, 'mov:078b3632-c19c-4b5c-8f78-9a4e2717419f:recargo', 200, 'banco', '2026-12-17', '078b3632-c19c-4b5c-8f78-9a4e2717419f'),
    (35, 'mov:7e71f957-7125-41ab-88f1-b1650b6ed9f1', 6050, 'banco', '2026-12-18', '7e71f957-7125-41ab-88f1-b1650b6ed9f1'),
    (36, 'mov:5a7b0a69-5140-406f-9ff1-a225dbe21b65', 6050, 'banco', '2026-12-18', '5a7b0a69-5140-406f-9ff1-a225dbe21b65'),
    (37, 'mov:dff155d4-e159-43d1-9ca4-6b14e149809f', 6050, 'banco', '2026-12-18', 'dff155d4-e159-43d1-9ca4-6b14e149809f'),
    (38, 'mov:cae65d19-d9f1-46f6-b2db-683c081787a9', 6050, 'banco', '2026-12-18', 'cae65d19-d9f1-46f6-b2db-683c081787a9'),
    (39, 'mov:793a8716-234c-4a3c-b3e1-cd6c69f322ce', 6050, 'banco', '2026-12-18', '793a8716-234c-4a3c-b3e1-cd6c69f322ce'),
    (40, 'mov:63b83b6e-928f-42b6-beef-d793f433fb61', 6050, 'banco', '2026-12-19', '63b83b6e-928f-42b6-beef-d793f433fb61'),
    (41, 'mov:c1e3278a-4730-400b-87da-959da032280f', 6050, 'banco', '2026-12-21', 'c1e3278a-4730-400b-87da-959da032280f'),
    (42, 'mov:96e19566-6c3f-4542-8f7e-17b6bc3b5763', 6050, 'banco', '2026-12-22', '96e19566-6c3f-4542-8f7e-17b6bc3b5763'),
    (43, 'mov:431d68f9-4635-4ff3-80fa-1ac41ee19861', 6050, 'banco', '2026-12-22', '431d68f9-4635-4ff3-80fa-1ac41ee19861'),
    (44, 'mov:152b9d18-9f17-44ed-9bbb-26b92c54c3ca', 6050, 'banco', '2026-12-23', '152b9d18-9f17-44ed-9bbb-26b92c54c3ca'),
    (45, 'mov:7f8bb684-e38f-4297-aac3-38c419ede6df', 4840, 'banco', '2026-12-17', '7f8bb684-e38f-4297-aac3-38c419ede6df'),
    (46, 'mov:808072da-0cd7-4e5e-93cf-2c11ac66df5c', 4840, 'banco', '2026-12-17', '808072da-0cd7-4e5e-93cf-2c11ac66df5c'),
    (47, 'mov:2954b883-dcbc-41d9-a590-87f39bc56723', 4840, 'banco', '2026-12-22', '2954b883-dcbc-41d9-a590-87f39bc56723'),
    (48, 'mov:d0821114-1654-4753-b277-f372ed6b7e78', 4840, 'banco', '2026-12-23', 'd0821114-1654-4753-b277-f372ed6b7e78'),
    (49, 'PM01XW3P87NFX3XCV9YP4AKM27T5', 5300, 'anny', '2026-10-05', null),
    (50, 'PM01XW3N273ZXVHM5N04QEZX55Z3', 1210, 'anny', '2026-10-05', null),
    (51, 'PM01XW3KQMNXEQJW5BXE3FTCX7K6', 2420, 'anny', '2026-10-05', null),
    (52, 'PM01XW3KVDKQ1BK6DX6WYKGKKPBE', 5300, 'anny', '2026-10-05', null),
    (52, 'PM01XW3KZ7F278XC84HY976KM4X3', 2420, 'anny', '2026-10-05', null),
    (53, 'mov:2985972f-75cf-4d1f-b2ea-22d27d9b6336', 6910, 'anny', '2026-12-03', null),
    (54, 'mov:7005b980-ddd0-4342-955d-2c5375cde708', 6360, 'anny', '2026-12-07', null),
    (55, 'mov:6c07f440-6147-4b6d-8049-83e0d9a1b950', 38280, 'anny', '2026-12-18', null),
    (56, 'mov:91dc9390-59b5-4e98-bf2a-90067e196472', 24780, 'anny', '2026-12-04', null)
  ) t(n, clave, cent, via, dia, mov);

  -- LA GUARDA: lo medido el 29/12 ------------------------------------------------------------------------------------------
  select count(*), sum(cent) into v_n, v_s from _f;
  if v_n <> 55 or v_s <> 791850 then raise exception '%: la lista tiene % facturas por % céntimos.', v_que, v_n, v_s; end if;
  select string_agg(f.n::text, ', ') into v_mal from _f f
   where f.cent <> (select sum(x.base + x.iva - x.ret) from _l x where x.n = f.n) + case f.n when 19 then 71170 else 0 end
      or f.cent <> (select sum(x.cent) from _c x where x.n = f.n) + case f.n when 19 then 100000 else 0 end;
  if v_mal is not null then raise exception '%: no suman lo suyo: %.', v_que, v_mal; end if;
  select string_agg(x.n || '.' || x.pos, ', ') into v_mal from _l x
   where round(x.cantidad * x.precio * 100) <> x.base or round(x.cantidad * x.precio * 21) <> x.iva or x.ret not in (0, round(x.cantidad * x.precio * 15));
  if v_mal is not null then raise exception '%: líneas que no llevan su I.V.A. al 21 %% o su retención al 15 %%: %.', v_que, v_mal; end if;
  -- El cliente, de la cuenta, con su N.I.F.
  select count(*) into v_n from _f f join public.party p on p.id = f.party_id and p.account_id = v_cuenta and coalesce(btrim(p.tax_id), '') <> '';
  if v_n <> 55 then raise exception '%: con cliente y N.I.F. hay % de 55.', v_que, v_n; end if;
  -- Los cobros, sin factura; los de GoCardless, como se midieron; los movimientos del banco, con su día, su importe y sin conciliar.
  select string_agg(c.clave, ', ') into v_mal from _c c join _f f using (n) where exists (select 1 from public.conta_gc_cobro_factura x where x.company_id = f.company_id and x.gc_id = c.clave);
  if v_mal is not null then raise exception '%: ya tienen factura: %.', v_que, v_mal; end if;
  select string_agg(c.clave, ', ') into v_mal from _c c join _f f using (n)
   where c.via in ('gc', 'oct', 'anny') and c.clave like 'PM%'
     and not exists (select 1 from public.conta_gc_cobro g where g.company_id = f.company_id and g.gc_id = c.clave and g.fecha = c.dia and g.estado in ('confirmed', 'paid_out') and g.devuelto_el is null
                       and round(g.importe * 100) = case c.clave when 'PM01XX61Q1PJA0DVTEMPJFR0YMSP' then 26620 else c.cent end);
  if v_mal is not null then raise exception '%: no están cobrados como se midieron: %.', v_que, v_mal; end if;
  perform 1 from public.bank_movement b where b.id in (select mov from _c) order by b.id for update;
  create temp table _m on commit drop as
  select c.mov, min(c.dia) dia, sum(c.cent) + case c.mov when '078b3632-c19c-4b5c-8f78-9a4e2717419f' then 8470 when '78f0223e-dc07-4e4f-a81f-96efd16440ad' then 30250 else 0 end cent, bool_or(c.via = 'banco_oct') oct, min(f.party_id::text)::uuid party_id
    from _c c join _f f using (n) where c.mov is not null group by c.mov;
  select count(*) into v_n from _m m join public.bank_movement b on b.id = m.mov and b.company_id = v_q and b.op_date = m.dia and round(b.amount * 100) = m.cent and b.before_cutover = m.oct
     and b.status in ('por_aclarar', 'propuesto', 'antes_corte_sin_pareja') and not exists (select 1 from public.bank_match x where x.movement_id = b.id and x.status = 'vivo');
  if v_n <> 28 or (select count(*) from _m) <> 28 then raise exception '%: de los 28 ingresos del banco están como se midieron %.', v_que, v_n; end if;
  select count(*) into v_n from (values ('97755e3f-5438-4efb-99e6-d766d3f19af4'::uuid, date '2026-10-27', 242.00, v_q), ('419b4ab6-a1dd-4909-b5ae-2d68d2c043cc', '2026-12-16', 1048.40, v_q),
      ('91dc9390-59b5-4e98-bf2a-90067e196472', '2026-12-04', 247.80, v_q), ('2985972f-75cf-4d1f-b2ea-22d27d9b6336', '2026-12-03', 69.10, v_a), ('7005b980-ddd0-4342-955d-2c5375cde708', '2026-12-07', 63.60, v_a),
      ('6c07f440-6147-4b6d-8049-83e0d9a1b950', '2026-12-18', 382.80, v_a)) x(id, dia, importe, empresa)
    join public.bank_movement b on b.id = x.id and b.company_id = x.empresa and b.op_date = x.dia and b.amount = x.importe and b.status <> 'ignorado';
  if v_n <> 6 then raise exception '%: de los otros 6 ingresos (tarjeta y Anny) están como se midieron %.', v_que, v_n; end if;
  -- La regla de oro: ninguna factura de estos clientes posterior a la medida, ni en Sumied ni en Cegid.
  select string_agg(distinct i.number_text, ', ') into v_mal from public.customer_invoice i join _f f on f.company_id = i.company_id and f.party_id = i.party_id
   where i.doc_type = 'factura' and (i.created_at >= timestamptz '2026-12-29 06:00+00' or (i.status = 'emitida' and i.issue_date > date '2026-12-24'));
  if v_mal is not null then raise exception '%: hay facturas nuevas de estos clientes: %. Hay que volver a medir.', v_que, v_mal; end if;
  select string_agg(distinct x.serie || '/' || x.codigo, ', ') into v_mal from public.conta_cegid_factura x join _f f on f.company_id = x.company_id
    join public.party p on p.id = f.party_id left join public.conta_cobro_cliente k on k.company_id = f.company_id and k.party_id = f.party_id
   where x.fecha_cegid >= 20261201 and coalesce(x.total, 0) > 0
     and (k.codigo_cliente = x.cliente or upper(regexp_replace(x.nif, '[^A-Za-z0-9]', '', 'g')) = upper(regexp_replace(p.tax_id, '[^A-Za-z0-9]', '', 'g')));
  if v_mal is not null then raise exception '%: Cegid tiene facturas de diciembre de estos clientes: %.', v_que, v_mal; end if;
  -- Ninguno de los ingresos que se apuntan está ya en el libro, suelto, con el mismo importe y a siete días o menos.
  select string_agg(m.dia || ' ' || m.cent, ', ') into v_mal from _m m
   where exists (select 1 from public.journal_entry j join public.journal_line x on x.entry_id = j.id join public.company_account a on a.id = x.company_account_id
                  where j.company_id = v_q and j.status in ('propuesto', 'borrador', 'validado') and a.code = '57200000' and j.entry_date between m.dia - 7 and m.dia + 7
                    and round(x.debit * 100) = m.cent and not exists (select 1 from public.bank_match b where b.journal_entry_id = j.id and b.status = 'vivo'));
  if v_mal is not null then raise exception '%: puede que ya estén apuntados: %.', v_que, v_mal; end if;
  -- Ni los de GoCardless de octubre ni los de tarjeta, en su cuenta y sin la 430 de nadie enfrente.
  select string_agg(c.clave, ', ') into v_mal from _c c
   where c.via in ('oct', 'tpv')
     and exists (select 1 from public.journal_entry j join public.journal_line x on x.entry_id = j.id join public.company_account a on a.id = x.company_account_id
                  where j.company_id = v_q and j.status in ('propuesto', 'borrador', 'validado') and a.code = case c.via when 'oct' then '57200002' else '57200003' end
                    and j.entry_date between c.dia - 7 and v_hoy and round(x.debit * 100) = case c.clave when 'PM01XX61Q1PJA0DVTEMPJFR0YMSP' then 26620 else c.cent end
                    and not exists (select 1 from public.journal_line y join public.company_account z on z.id = y.company_account_id where y.entry_id = j.id and z.code like '43%'));
  if v_mal is not null then raise exception '%: puede que ya estén apuntados sin su cliente: %.', v_que, v_mal; end if;
  -- Los saldos de partida: todos a cero menos dos (84,70 que cobra ahora la 2026/1/3125, y 24,20 cobrados sin su factura) y la cuenta de suplidos.
  create temp table _s on commit drop as
  select f.party_id, coalesce(a.id, null) cuenta_id, coalesce((select sum(x.debit - x.credit) from public.journal_line x join public.journal_entry j on j.id = x.entry_id
                                                               where x.company_account_id = a.id and j.status in ('validado', 'anulado')), 0) saldo
    from (select distinct party_id from _f where e = 'Q') f
    left join public.company_account_link k on k.company_id = v_q and k.entity = 'customer' and k.entity_id = f.party_id::text and k.role = 'principal'
    left join public.company_account a on a.id = k.company_account_id;
  select count(*) into v_n from _s where saldo = case party_id when '19ff7742-1a0b-4b0f-bf4f-8f6c3fb57f91' then 84.70 when 'b693d406-63f2-4917-afcf-be7e3ee81f58' then -24.20 else 0 end;
  if v_n <> (select count(*) from _s) then raise exception '%: % de las % cuentas de cliente no tienen el saldo medido.', v_que, (select count(*) from _s) - v_n, (select count(*) from _s); end if;
  select a.id into v_cta from public.company_account a where a.id = '48cc7cf1-5e02-4896-a8d7-e8724eea2e0c' and a.company_id = v_q and a.code = '52100080';
  select coalesce(sum(x.debit - x.credit), 0) into v_s from public.journal_line x join public.journal_entry j on j.id = x.entry_id where x.company_account_id = v_cta and j.status in ('validado', 'anulado');
  if v_cta is null or v_s <> -713.60 then raise exception '%: la 52100080 no tiene el saldo medido (%).', v_que, v_s; end if;
  select i.id into v_3125 from public.customer_invoice i where i.company_id = v_q and i.number_text = '2026/1/3125' and i.status = 'emitida' and i.total = 84.70 and i.party_id = '19ff7742-1a0b-4b0f-bf4f-8f6c3fb57f91'
     and (select coalesce(sum(p.amount), 0) from public.customer_invoice_payment p where p.invoice_id = i.id) = 0;
  select i.id into v_2681 from public.customer_invoice i where i.company_id = v_q and i.number_text = '2026/1/2681' and i.status = 'emitida' and i.total = 375.10 and i.party_id = '7acd7cc2-d8ac-4be9-b23b-c5055a905047';
  if v_3125 is null or v_2681 is null or exists (select 1 from public.conta_gc_cobro_factura x where x.company_id = v_q and x.gc_id in ('mov:78f0223e-dc07-4e4f-a81f-96efd16440ad:l3')) then
    raise exception '%: la 2026/1/3125 o la 2026/1/2681 no están como se midieron.', v_que;
  end if;

  -- 1 · LAS FACTURAS -------------------------------------------------------------------------------------------------------
  v_antes := public._conta_cobro_como(v_julio, v_cuenta);
  -- La dirección de tres clientes: lo que les falta (a uno, todo; a dos, la ciudad o el código postal), de la que dieron en GoCardless. Lo que ya tienen no se cambia.
  with d(party_id, gc_id) as (values ('ec3ffee4-659d-4cce-a696-55cfdb78039a'::uuid, 'CU001K0PQHZP9P'), ('fcc24466-529c-48e7-bfc8-3f7b2a85febd', 'CU01MMKJRDBHQ22F7A9B2PTE2X7Z'), ('9b93233e-e465-4d1c-bd8b-a884650af420', 'CU000K7X4H7BHR')),
  x as (select distinct on (d.party_id) d.party_id, g.calle, g.cp, g.ciudad, g.provincia from d join public.conta_gc_cliente_datos g on g.gc_id = d.gc_id and g.account_id = v_cuenta order by d.party_id, g.leido_at desc)
  update public.customer_fiscal c set fiscal_street = coalesce(nullif(btrim(c.fiscal_street), ''), x.calle), fiscal_postal_code = coalesce(nullif(btrim(c.fiscal_postal_code), ''), x.cp),
         fiscal_city = coalesce(nullif(btrim(c.fiscal_city), ''), x.ciudad), fiscal_province = coalesce(c.fiscal_province, x.provincia)
    from x where c.party_id = x.party_id and coalesce(nullif(btrim(c.fiscal_postal_code), ''), x.cp) = x.cp;
  select string_agg(distinct f.n::text, ', ') into v_mal from _f f left join public.customer_fiscal c on c.party_id = f.party_id
   where coalesce(btrim(c.fiscal_street), '') = '' or coalesce(btrim(c.fiscal_postal_code), '') = '' or coalesce(btrim(c.fiscal_city), '') = '';
  if v_mal is not null then raise exception '%: sin dirección: %.', v_que, v_mal; end if;
  -- Cuatro clientes tienen su 430 y no su código: el código es el de su 430. A los demás se lo da _conta_cobro_cuenta_cliente.
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente, updated_by_name)
  select v_q, s.party_id, v_cuenta, substr(a.code, 4)::int, v_quien from _s s join public.company_account a on a.id = s.cuenta_id
   where a.code ~ '^430\d{5}$' and not exists (select 1 from public.conta_cobro_cliente k where k.company_id = v_q and k.party_id = s.party_id and k.codigo_cliente is not null)
     and not exists (select 1 from public.conta_cobro_cliente k where k.company_id = v_q and k.codigo_cliente = substr(a.code, 4)::int)
  on conflict (company_id, party_id) do update set codigo_cliente = excluded.codigo_cliente where public.conta_cobro_cliente.codigo_cliente is null;
  for r in select distinct company_id, party_id from _f order by company_id, party_id loop
    v_430 := public._conta_cobro_cuenta_cliente(r.company_id, r.party_id, v_quien);
    select codigo_cliente into v_cod from public.conta_cobro_cliente where company_id = r.company_id and party_id = r.party_id;
    if v_cod is null or v_430 is distinct from '430' || lpad(v_cod::text, 5, '0') then raise exception '%: el código % no es el de la %.', v_que, v_cod, v_430; end if;
    update _f set codigo = v_cod, c430 = v_430 where company_id = r.company_id and party_id = r.party_id;
  end loop;
  select id into strict v_iva21 from public.tax_rate where is_system and code = 'iva_general' and rate = 21;
  select id into strict v_ret15 from public.withholding_rate where is_system and code = 'profesional' and rate = 15;
  -- La línea que «Facturar el mes» lee de cada cobro de GoCardless de diciembre, en los que aún no la tienen: antes de atarlos, porque después no se toca.
  insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, concepto, serie, texto, base, total, estado, mandada_por, solo_sumied)
  select v_q, v_cuenta, c.clave, '2026-12', f.codigo, case f.n when 13 then '00001' when 16 then '0008' else '0039' end, f.serie, replace(x.concepto, '%', coalesce(initcap(regexp_replace((select g.descripcion from public.conta_gc_cobro g where g.company_id = v_q and g.gc_id = c.clave), '^GESTION LABORAL ', '', 'i')), '')), x.base / 100.0, c.cent / 100.0, 'mandada', v_quien, true
    from _c c join _f f using (n) join lateral (select * from _l y where y.n = f.n and y.base + y.iva = c.cent order by y.pos limit 1) x on true
   where c.via = 'gc' and not exists (select 1 from public.conta_cegid_incidencia i where i.company_id = v_q and i.gc_cobro_id = c.clave and i.estado in ('mandando', 'mandada', 'facturada'));
  -- Tres ingresos (17 y 22/12) tenían preparada la línea de un recibo devuelto que no es el que pagan: uno de marzo ya facturado (el banco dice «declaración anual»), uno de
  -- septiembre que está en la 2026/1/2293, y uno a nombre de la persona y no de su sociedad. Se deshacen: lo que paga cada uno va en su factura y en su decisión.
  update public.conta_cegid_incidencia set estado = 'deshecha', deshecha_at = now(), deshecha_por = v_quien
   where company_id = v_q and mes = '2026-12' and estado = 'mandada' and solo_sumied
     and origen_clave in ('mov:078b3632-c19c-4b5c-8f78-9a4e2717419f', 'mov:a4c28334-0d50-4ae4-99c5-3d5e42ddc6a3', 'mov:431d68f9-4635-4ff3-80fa-1ac41ee19861');
  get diagnostics v_n = row_count;
  if v_n <> 6 then raise exception '%: las líneas preparadas de tres ingresos no están como se midieron: hay % de 6.', v_que, v_n; end if;
  -- Un cobro de 24,20 € se dio por facturado en la 2026/3/123, que ya estaba pagada: no lo estaba.
  update public.conta_factura_correccion set deshecho_at = now(), deshecho_por = v_quien, deshecho_por_id = v_julio
   where company_id = v_q and id = '3a365938-c880-42aa-97e3-9789eb19d4c3' and clave = 'mov:d026732c-0bdf-49ed-a3ab-9b8ccef46931:l3' and deshecho_at is null;
  get diagnostics v_n = row_count;
  if v_n <> 1 then raise exception '%: la corrección del cobro de 24,20 no está como se midió.', v_que; end if;

  for r in select * from _f order by n loop
    v_paso := r.n;
    v_lin := '[]'; v_iva := '[]'; v_fil := '[]';
    for l in select x.*, case when x.gc is not null then (select initcap(regexp_replace(g.descripcion, '^GESTION LABORAL ', '', 'i')) from public.conta_gc_cobro g where g.company_id = r.company_id and g.gc_id = x.gc) end trabajador
               from _l x where x.n = r.n order by x.pos loop
      if l.gc is not null and coalesce(btrim(l.trabajador), '') = '' then raise exception '%: falta el trabajador de la factura %.', v_que, r.n; end if;
      v_con := replace(l.concepto, '%', coalesce(btrim(l.trabajador), ''));
      v_lin := v_lin || jsonb_build_object('concepto', v_con, 'cantidad', l.cantidad, 'precio', l.precio, 'descuento', 0, 'tipo_id', v_iva21,
        'cuenta_id', public._conta_cobro_cuenta(r.company_id, case when r.company_id = v_q and r.serie = '3' then '70500001' else '70500000' end, 'Prestaciones de servicios', v_quien),
        'retencion_id', case when l.ret > 0 then v_ret15 end);
      v_iva := v_iva || jsonb_build_object('ivaCent', l.iva);
      v_fil := v_fil || jsonb_build_object('mes', null, 'tipo', 'linea', 'nombre', v_con, 'cantidad', l.cantidad, 'precioCent', l.precio * 100, 'explicacion', null, 'importeCent', l.base);
    end loop;
    v_g := public.conta_venta_guardar(r.company_id, null, jsonb_build_object('cliente_id', r.party_id, 'fecha', v_hoy, 'serie', r.serie, 'notas', r.nota), v_lin, v_quien);
    v_id := (v_g ->> 'id')::uuid;
    v_total := public._conta_cobro_cuota_exacta(v_id, jsonb_build_object('lineas', v_iva), (v_g ->> 'total')::numeric);
    v_sup := '[]';
    if r.n = 19 then
      v_sup := '[{"frase": "Notaría", "cent": 48640}, {"frase": "Registro Mercantil", "cent": 16619}, {"frase": "Anuncio en el BORME", "cent": 5911}]';
      insert into public.customer_invoice_suplido (account_id, company_id, invoice_id, position, concept, amount, company_account_id)
      select v_cuenta, r.company_id, v_id, x.i, x.s ->> 'frase', (x.s ->> 'cent')::numeric / 100, v_cta from jsonb_array_elements(v_sup) with ordinality x(s, i);
      v_total := v_total + 711.70;
    end if;
    if round(v_total * 100) <> r.cent then raise exception '%: la factura % saldría por % y no por %.', v_que, r.n, v_total, r.cent / 100.0; end if;
    if coalesce((public.verifactu_comprobar(v_id) ->> 'va')::boolean, false) then raise exception '%: la empresa envía sus facturas a Verifactu. No se emite nada.', v_que; end if;
    v_e := public.conta_venta_emitir(v_id, v_quien);
    if round((v_e ->> 'total')::numeric * 100) <> r.cent then raise exception '%: la factura % ha salido por %.', v_que, r.n, v_e ->> 'total'; end if;
    select number_text into v_num from public.customer_invoice where id = v_id;
    insert into public.conta_factura_sumied_emitida (company_id, account_id, mes, serie, cliente, invoice_id, prueba, emitida_por, pdf_datos)
    select r.company_id, v_cuenta, '2026-12', r.serie, r.codigo, v_id, false, v_quien,
           jsonb_build_object('filas', v_fil, 'codigo', r.codigo, 'suplidos', v_sup, 'mes_servicio', nullif(regexp_replace(coalesce(r.nota, ''), '^Servicios de (\w+) de (\d{4})\.$', '\1 \2'), ''),
             'pago', jsonb_build_object('detalle', null, 'forma', case when bool_or(c.via = 'tpv') then 'Tarjeta' when bool_or(c.clave like 'PM%' and c.mov is null) then 'Domiciliación bancaria SEPA' else 'Transferencia bancaria' end),
             'pagado', jsonb_build_object('cent', r.cent, 'fecha', max(c.dia)))
      from _c c where c.n = r.n;
    insert into public.conta_gc_cobro_factura (company_id, account_id, gc_id, invoice_id) select r.company_id, v_cuenta, c.clave, v_id from _c c where c.n = r.n;
    update _f set invoice_id = v_id, numero = v_num where n = r.n;
    insert into public.conta_respaldo_lfbg0u_cobrado (n, company_id, invoice_id, numero, cent, claves) select r.n, r.company_id, v_id, v_num, r.cent, array_agg(c.clave order by c.clave) from _c c where c.n = r.n;
  end loop;
  -- La parte de un ingreso que paga una factura que ya estaba sin su cobro: 302,50 de la 2026/1/2681. (La 2026/1/3125 ya tiene atado su recibo.)
  insert into public.conta_gc_cobro_factura (company_id, account_id, gc_id, invoice_id) values (v_q, v_cuenta, 'mov:78f0223e-dc07-4e4f-a81f-96efd16440ad:l3', v_2681);

  -- 2 · QUÉ PAGA CADA INGRESO, para «Facturar el mes». ------------
  create temp table _d on commit drop as
  select f.company_id, 'mov:' || k.mov clave, min(f.codigo) cliente, (array_agg(f.serie || '/' || split_part(f.numero, '/', 3) order by f.n))[1] factura,
         jsonb_object_agg(f.serie || '/' || split_part(f.numero, '/', 3), k.cent) partes
    from (select n, coalesce(mov, substr(clave, 5, 36)::uuid) mov, sum(cent) cent from _c where mov is not null or (via = 'anny' and clave like 'mov:%') group by 1, 2) k join _f f using (n)
   where k.mov <> '91dc9390-59b5-4e98-bf2a-90067e196472'
   group by f.company_id, k.mov;
  update _d set partes = partes || '{"1/2681": 30250}' where clave = 'mov:78f0223e-dc07-4e4f-a81f-96efd16440ad';
  update _d set partes = partes || '{"1/3125": 8470}' where clave = 'mov:078b3632-c19c-4b5c-8f78-9a4e2717419f';
  insert into public.conta_banco_decision as d (company_id, account_id, clave, decision, cliente, factura, quien, antes)
  select x.company_id, v_cuenta, x.clave, 'paga_factura', x.cliente, x.factura, v_quien, jsonb_build_object('tanda', '20261229T1300_lfbg0u') from _d x
  on conflict (company_id, clave) do update set decision = excluded.decision, cliente = excluded.cliente, factura = excluded.factura, quien = excluded.quien, at = now(), concepto = null, texto = null,
    antes = excluded.antes || jsonb_build_object('era', to_jsonb(d) - 'antes');
  insert into public.conta_banco_decision_parte (company_id, account_id, clave, factura, cent, quien)
  select x.company_id, v_cuenta, x.clave, p.key, p.value::bigint, v_quien from _d x, jsonb_each_text(x.partes) p where (select count(*) from jsonb_object_keys(x.partes)) > 1;
  -- El ingreso de un cliente de Anny en el banco de QBO: no es un cobro de QBO.
  insert into public.conta_banco_decision (company_id, account_id, clave, decision, quien, nota, antes)
  values (v_q, v_cuenta, 'mov:91dc9390-59b5-4e98-bf2a-90067e196472', 'no_es_cobro', v_quien,
          (select format('Es de un cliente de Anny que pagó en la cuenta de QBO: su factura es la %s de Anny.', numero) from _f where n = 56), jsonb_build_object('tanda', '20261229T1300_lfbg0u'));
  update public.conta_factura_pendiente set resuelto_at = now(), resuelto_por = v_quien, resuelto_por_id = v_julio, resuelto_mes = date '2026-12-01'
   where company_id = v_q and clave = 'mov:78f0223e-dc07-4e4f-a81f-96efd16440ad' and deshecho_at is null and resuelto_at is null;

  -- 3 · LOS COBROS DE QBO, EN SUS LIBROS -----------------------------------------------------------------------------------
  select coalesce(sum(x.debit - x.credit), 0) into v_banco from public.journal_line x join public.journal_entry j on j.id = x.entry_id join public.company_account a on a.id = x.company_account_id
   where j.company_id = v_q and j.status in ('validado', 'anulado') and a.code = '57200000';
  -- Los que llevan un asiento suelto: octubre (01/11), la tarjeta y los 1.000,00 € de la cuenta de suplidos.
  for r in
    select x.*, f.invoice_id, f.numero, f.party_id, f.c430 from (
      select c.n, case when c.via = 'tpv' and c.dia >= date '2026-11-01' then c.dia else date '2026-11-01' end fecha, c.dia, c.cent, case c.via when 'oct' then '57200002' when 'tpv' then '57200003' else '57200000' end cuenta,
             case c.via when 'oct' then 'GoCardless' when 'tpv' then 'Tarjeta' else 'Banco' end forma, c.clave, c.mov
        from _c c where c.via in ('oct', 'tpv', 'banco_oct')
      union all select 19, v_hoy, date '2026-10-15', 100000, '52100080', 'Tarjeta', 'asiento 8/6883', null) x join _f f using (n) order by x.fecha, x.n
  loop
    v_paso := r.n;
    v_con := format('Cobro de la factura %s (%s del %s)', r.numero, case r.forma when 'GoCardless' then 'recibo' when 'Tarjeta' then 'tarjeta' else 'transferencia' end, to_char(r.dia, 'DD/MM'));
    v_r := public._journal_entry_proponer(v_q,
      jsonb_build_object('fecha', r.fecha, 'series', 3, 'concepto', v_con, 'source_type', 'manual', 'confianza', 'seguro', 'razones', '[]'::jsonb, 'party_id', r.party_id,
        'porque', case when r.cuenta = '52100080' then 'Se cobró con tarjeta el 15/10 y quedó en la cuenta de suplidos de su cliente.' when r.dia < date '2026-11-01' then 'Se cobró en octubre, que está cerrado, y no se apuntó.' else 'Se cobró con tarjeta y no se apuntó.' end),
      jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('cuenta', r.cuenta, 'debe', r.cent / 100.0, 'haber', 0, 'concepto', v_con, 'comun', true, 'tercero_id', case when r.cuenta = '52100080' then r.party_id end)),
                        jsonb_build_object('cuenta', r.c430, 'debe', 0, 'haber', r.cent / 100.0, 'concepto', v_con, 'comun', true, 'tercero_id', r.party_id)),
      '{}'::jsonb, v_quien, null);
    v_entry := (v_r ->> 'id')::uuid;
    perform public._journal_entry_validar(v_entry, v_quien);
    if r.mov is not null then
      perform public._bank_casar_nucleo(r.mov, jsonb_build_object('tipo', 'asiento', 'entry_id', v_entry), 'seguro', v_con || '.', '[]'::jsonb, 'folvy', null);
    end if;
    insert into public.customer_invoice_payment (account_id, company_id, invoice_id, paid_on, amount, method, note, created_by, created_by_name, entry_id)
    values (v_cuenta, v_q, r.invoice_id, r.dia, r.cent / 100.0, r.forma, 'cobro:' || r.clave, v_julio, v_quien, v_entry);
  end loop;
  -- El de 24,20: su ingreso del 13/11 ya está en el asiento 4/325.
  select j.id into strict v_entry from public.journal_entry j join public.bank_match m on m.journal_entry_id = j.id and m.status = 'vivo' and m.movement_id = 'd026732c-0bdf-49ed-a3ab-9b8ccef46931'
   where j.company_id = v_q and j.series = 4 and j.number = 325 and j.status = 'validado';
  insert into public.customer_invoice_payment (account_id, company_id, invoice_id, paid_on, amount, method, note, created_by, created_by_name, entry_id)
  select v_cuenta, v_q, f.invoice_id, date '2026-11-13', 24.20, 'Banco', 'cobro:mov:d026732c-0bdf-49ed-a3ab-9b8ccef46931:l3', v_julio, v_quien, v_entry from _f f where f.n = 27;
  -- Dos recibos devueltos en noviembre de un cobro de octubre: el proceso del día no los apunta («apunta allí la devolución»), y ese dinero vuelve ahora por el banco.
  for r in select x.* from public._conta_gc_asientos_plan(v_q, date '2026-11-01') x where x.clase = 'devolucion' and x.gc_id in ('PM01XW3MAG1ZC0TPZG0EZBVSR8B4', 'PM01XW3MAGF3WRX3NV94AHJTC9GT') loop
    perform public._conta_gc_asiento_soltar(v_q, to_jsonb(r), v_quien);
    v_dev := v_dev + 1;
  end loop;
  if v_dev <> 2 then raise exception '%: de las dos devoluciones de noviembre se han apuntado %.', v_que, v_dev; end if;
  -- Y los ingresos del banco de noviembre y diciembre, cada uno con lo que paga.
  for r in
    select m.*, f.c430, x.facturas, x.numeros from _m m join (select distinct party_id, c430 from _f where e = 'Q') f using (party_id)
      join lateral (select jsonb_agg(jsonb_build_object('id', y.id, 'importe', y.cent / 100.0)) facturas, string_agg(y.numero, ' y ' order by y.numero) numeros
                      from (select f2.invoice_id id, f2.numero, sum(c.cent) cent from _c c join _f f2 using (n) where c.mov = m.mov group by 1, 2
                            union all select v_3125, '2026/1/3125', 8470 where m.mov = '078b3632-c19c-4b5c-8f78-9a4e2717419f') y) x on true
     where not m.oct order by m.dia, m.mov
  loop
    v_paso := 90;
    v_con := format('Cobro de %s%s', r.numeros, case when r.mov = '78f0223e-dc07-4e4f-a81f-96efd16440ad' then ' y de lo devuelto de la 2026/1/2681' else '' end);
    perform public._bank_casar_nucleo(r.mov, jsonb_build_object('tipo', 'factura_emitida', 'concepto', v_con, 'tercero_id', r.party_id,
      'lineas', jsonb_build_array(jsonb_build_object('cuenta', r.c430, 'importe', r.cent / 100.0)), 'facturas', r.facturas), 'seguro', v_con || '.', '[]'::jsonb, 'folvy', null);
  end loop;

  -- LO QUE HA SALIDO -------------------------------------------------------------------------------------------------------
  select count(*), sum(i.total) into v_n, v_s from public.conta_respaldo_lfbg0u_cobrado x join public.customer_invoice i on i.id = x.invoice_id and i.company_id = x.company_id
   where i.status = 'emitida' and i.issue_date = v_hoy and i.sent_at is null and round(i.total * 100) = x.cent
     and exists (select 1 from public.journal_entry j where j.id = i.entry_id and j.status = 'validado');
  if v_n <> 55 or v_s <> 7918.50 then raise exception '%: han salido bien % facturas por %.', v_que, v_n, v_s; end if;
  -- La 430 de cada cliente de QBO: a cero, salvo lo que el proceso del día aún tiene que apuntar (GoCardless de diciembre).
  select string_agg(t.c430 || ' ' || t.saldo, ', ') into v_mal from (
    select f.c430, coalesce(sum(x.debit - x.credit), 0) saldo, (select coalesce(sum(c.cent), 0) / 100.0 from _c c join _f g using (n) where g.party_id = f.party_id and c.via = 'gc') queda
      from (select distinct party_id, c430 from _f where e = 'Q') f join public.company_account a on a.company_id = v_q and a.code = f.c430
      left join (public.journal_line x join public.journal_entry j on j.id = x.entry_id and j.status in ('validado', 'anulado')) on x.company_account_id = a.id
     group by f.party_id, f.c430) t where t.saldo <> t.queda;
  if v_mal is not null then raise exception '%: no quedan a cero: %.', v_que, v_mal; end if;
  select coalesce(sum(x.debit - x.credit), 0) into v_s from public.journal_line x join public.journal_entry j on j.id = x.entry_id where x.company_account_id = v_cta and j.status in ('validado', 'anulado');
  if v_s <> -425.30 then raise exception '%: la 52100080 queda en % y no en −425,30.', v_que, v_s; end if;
  -- El banco del libro sube justo lo de los 28 ingresos, y todos quedan conciliados.
  select coalesce(sum(x.debit - x.credit), 0) - v_banco into v_s from public.journal_line x join public.journal_entry j on j.id = x.entry_id join public.company_account a on a.id = x.company_account_id
   where j.company_id = v_q and j.status in ('validado', 'anulado') and a.code = '57200000';
  select count(*) into v_n from _m m join public.bank_movement b on b.id = m.mov and b.status = 'casado' join public.bank_match x on x.movement_id = b.id and x.status = 'vivo';
  if v_n <> 28 or v_s <> (select sum(cent) / 100.0 from _m) then raise exception '%: quedan conciliados % de 28 y el banco sube %.', v_que, v_n, v_s; end if;
  -- Las cobradas en los libros de QBO, cobradas enteras; ninguno de estos cobros sigue en la lista de «cobrado sin factura»; y diciembre cuadra.
  select string_agg(f.numero, ', ') into v_mal from _f f where f.e = 'Q' and f.n not between 9 and 16
     and f.cent <> (select coalesce(round(sum(p.amount) * 100), 0) from public.customer_invoice_payment p where p.invoice_id = f.invoice_id);
  if v_mal is not null then raise exception '%: sin cobrar enteras: %.', v_que, v_mal; end if;
  select string_agg(x.clave || ' ' || x.cent, ', ') into v_mal from (select * from public._conta_cobrado_sin_factura(v_q, date '2026-11-01') union all select * from public._conta_cobrado_sin_factura(v_a, date '2026-11-01')) x
   where x.cent > 0 and x.clave in (select clave from _c union select 'mov:' || mov from _m);
  if v_mal is not null then raise exception '%: siguen sin factura: %.', v_que, v_mal; end if;
  if not coalesce((public.conta_qbo_relacion_del_mes(v_q, date '2026-12-01') ->> 'cuadra')::boolean, false) then raise exception '%: los cobros y las facturas de diciembre de QBO dejan de cuadrar.', v_que; end if;
  perform public._conta_cobro_dejar(v_antes);
  raise notice '%: % facturas, de la % a la % en QBO y de la % a la % en Anny; 7.918,50 €.', v_que, 55,
    (select numero from _f where n = 1), (select numero from _f where e = 'Q' and serie = '1' order by n desc limit 1), (select numero from _f where n = 49), (select numero from _f where n = 56);
exception when raise_exception then
  -- El registro del ensayo solo enseña el código del error, nunca su texto (el repositorio es público). El código dice dónde: S si para una guarda de aquí o F si es de una
  -- función; la factura (90, los ingresos del banco); y la línea, en base 36. Se sigue parando igual.
  get stacked diagnostics v_ctx = pg_exception_context, v_msg = message_text;
  v_lin_n := least(coalesce(substring(v_ctx from ' (\d+) at ')::int, 0), 1295);
  raise exception '%', v_msg using errcode = case when starts_with(v_msg, v_que) then 'S' else 'F' end || lpad(v_paso::text, 2, '0') || substr(v_b36, v_lin_n / 36 + 1, 1) || substr(v_b36, v_lin_n % 36 + 1, 1);
end $$;

set constraints all immediate;
