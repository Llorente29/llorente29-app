-- supabase/migrations/20261225T1100_qv2k2g_banco_qbo_diciembre.sql
--
-- QBO · 72 MOVIMIENTOS CLAROS DEL BANCO (26/10 al 24/12). Solo la empresa de QBO (58e574ec-…). Ni nombres de personas ni NIF aquí (T11): se leen de la base.
-- Julio, 25/12: encargo de tener QBO contabilizado, al día y con el banco conciliado.
--
-- Qué hace:
--   1 · ENLAZA 35 (−7.466,39) con el asiento que ya tienen en el libro. No apunta nada: el saldo del libro no se mueve por ellos.
--   2 · APUNTA y concilia 37 (−13.991,05), con _bank_casar_nucleo, lo mismo que hace el botón de Bancos:
--       A ·  7 pagos contra su factura (−9.800,09). Cuatro facturas de colaboradores estaban por revisar solo por llevar retención: se contabilizan
--            aquí, con las mismas cuentas que las suyas de noviembre (gasto, 472, 47510001 y proveedor).
--       B ·  3 a su cuenta de siempre: dos nóminas (465) y el modelo 202 (473) (−3.157,72).
--       T · 13 con ticket, o con una factura cuyo IVA no se deduce (−291,20). Un ticket sin el NIF de QBO no deja descontar el IVA (RD 1619/2012,
--            art. 7.2), y ERP10 no admite por la conexión una recibida con el IVA sin deducir: el gasto va entero con el pago. Sus 12 lecturas por
--            revisar se apartan diciendo dónde está el gasto, para que nadie las contabilice otra vez.
--       C ·  8 suplidos, cada uno a la cuenta de su cliente, que ya existe (−2.142,04). Sus 7 papeles leídos y por revisar también se apartan: no son un gasto de QBO.
--       S ·  2 ingresos a cuenta de suplidos, a la cuenta de su cliente (+1.400,00). No son ventas.
--       Z ·  4 ajustes de Uber que se anulan (0,00).
--   3 · Dice en «Sin justificante» qué documento tiene cada uno de T, C, S y Z, y que los 28 que se anulaban el 23/12 no lo necesitan.
--
-- NO toca los cobros sin factura ni las facturas emitidas por corregir (en espera, Julio 24/12): los asientos de esas facturas se quedan sin enlazar.
--
-- PARA, sin tocar nada, si algo no es lo medido el 25/12: un movimiento que falta, cambia o ya está conciliado; un asiento que ya no está; otro asiento
-- del mismo importe por el banco a menos de una semana (la regla de oro, Julio 22/12); una factura que ya esté en ERP10, en Sumied o pagada; o si no suma.
--
-- autorizo: 20261225T1100_qv2k2g_banco_qbo_diciembre.sql (encargo de Julio, 25/12).
-- destruye: update en supplier_invoice (cuatro se aprueban y diecinueve se apartan). Con su respaldo (conta_respaldo_qv2k2g_banco). Nada en el camino del pedido.
-- SIN VUELTA ATRÁS, a propósito: un asiento validado no se borra, y a los minutos está en ERP10. Uno mal puesto se deshace en Bancos.

create table if not exists public.conta_respaldo_qv2k2g_banco (
  movement_id uuid primary key,
  grupo       text not null check (grupo in ('L', 'A', 'B', 'T', 'C', 'S', 'Z')),
  antes       jsonb not null,
  factura     jsonb,
  entry_id    uuid,
  at          timestamptz not null default now()
);
comment on table public.conta_respaldo_qv2k2g_banco is
  'QBO · 72 movimientos claros del banco (25/12): cada uno, y su factura si la tiene, como estaban antes de la 20261225T1100, y su asiento. Se puede borrar cuando el 4T de 2026 esté presentado.';
alter table public.conta_respaldo_qv2k2g_banco enable row level security;
revoke all on public.conta_respaldo_qv2k2g_banco from public, anon, authenticated;

select pg_advisory_xact_lock(hashtextextended('conta_traer:58e574ec-012a-4483-9f5b-3501cc023ba4', 0));

do $$
declare
  v_e     constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_banco constant uuid := '0094f430-89a8-45b4-b115-bbae8f4cbda1';
  v_quien constant text := 'Claude (encargo de Julio, 25/12)';
  v_c public.company; r record; v_n int; v_suma numeric; v_saldo numeric; v_iva numeric; v_ret numeric; v_r jsonb; v_entry uuid; v_porque text; v_concepto text;
begin
  select * into v_c from public.company where id = v_e;
  if v_c.id is null then raise notice 'QBO · banco 25/12: aquí no está la empresa de QBO: nada que hacer.'; return; end if;
  if exists (select 1 from public.conta_respaldo_qv2k2g_banco) then raise exception 'QBO · banco 25/12: el respaldo ya tiene filas (¿ya aplicada?). No se toca nada.'; end if;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);

  -- Los 35 que ya tienen su asiento.
  create temp table _qv_l on commit drop as
  select * from (values
    ('0c1df1a3-4ecc-44a5-bbeb-df0f7efbd4cb'::uuid, date '2026-10-27', -3421.87, '3e906d12-f178-4518-bc70-7e6136f38cfd'::uuid),
    ('2e165061-2e9f-4387-aeda-6cb9af697761', '2026-10-27', -2760.00, 'ccc6dbc9-a589-4849-9c09-e909e9b9ff0d'),
    ('5819e9eb-739e-4678-abb3-fbd88d7ea482', '2026-10-27', -2427.00, '82efdc68-2deb-4480-97ee-72cc93c3e37f'),
    ('d5fc6656-ccb3-4d41-8268-b03fc7460b6e', '2026-10-29', -145.20, '5e31e3cd-883f-4526-94c4-41149f21ff8f'),
    ('73858985-d1cc-4716-a396-440c6f740099', '2026-11-02', -20.99, '013b95b1-8b6a-4005-a1c8-886b92274ca3'),
    ('ab33d3ed-d057-4fe4-95fc-575e1c9650cd', '2026-11-03', -60.00, 'e3139790-7911-4180-b694-6010c0e391c0'),
    ('3112c543-d4c8-4b1a-9843-1c64ae15b8f2', '2026-11-04', 84.70, 'ab69f491-b092-433e-87ed-514f1b2a5ee8'),
    ('54536810-aed2-4b36-95d5-b24c1ca831c1', '2026-11-05', -937.75, 'e9f6e856-0f69-476e-b707-c6cebca34437'),
    ('0ca5a8da-501a-4877-be7d-370cbb7b37f4', '2026-11-05', -30.09, '193cafef-4d42-40f6-9ce2-8688a6409cb2'),
    ('74c958cf-afb5-45ae-a1fc-cb89bd026702', '2026-11-06', -76.28, 'be3a123d-5332-4515-83c3-ec821d4ccf97'),
    ('4e5e630c-d517-4f7a-b3c7-1ee3ad698d90', '2026-11-06', -30.98, 'cc44e3f7-d68d-4f54-bc0c-177da08dbb7e'),
    ('8bb21f5e-bf7a-4c17-a431-1f1047376695', '2026-11-06', 60.00, '2250a0b2-ad51-4657-8a12-aa11f41f1928'),
    ('b474746a-81b0-472f-9ca5-51175cc887e4', '2026-11-06', 84.70, 'dd78690d-623a-438c-b7c8-acefccc72a4d'),
    ('3ca2208d-4d25-471c-849c-8a7a170b7a23', '2026-11-07', 60.50, '9167bd8d-c8b7-43e7-b133-e5960c143d7a'),
    ('af8fe8dc-d094-48f2-a13d-621bea68640f', '2026-11-10', -41.80, 'f8a951ba-8494-4725-a5ce-4e0686a54b7f'),
    ('3c47e3ce-8f37-429d-b3fa-08f1255b4096', '2026-11-10', -20.95, '069b51ad-2aff-449d-836e-65d57b6584d5'),
    ('8a650bd5-2479-4082-86f2-fcf8e23f75e5', '2026-11-10', 60.00, 'd4cbd227-e5bf-4a30-b1e5-ae382af86faa'),
    ('e99b91f6-a5cf-4e6f-8e8e-b0242187eaa9', '2026-11-10', 60.00, 'e5d07c9d-118f-43b2-8ef4-757085efc10d'),
    ('e7523470-cc5e-4611-a23e-267cb924d4f5', '2026-11-10', 84.70, 'a4336e4b-a0ef-406e-b2c9-88f29d298f51'),
    ('059b3963-9932-4bd3-b8fc-4d44e1cb643f', '2026-11-11', -19.98, '97b91b72-c435-4406-b96e-eae499ae43dc'),
    ('df086ac2-5153-4a8d-9101-20ef7ad2c581', '2026-11-11', 121.00, '9fa6fbf6-6bfc-487c-b968-05ea81d78d36'),
    ('bd58a3f0-4dd4-4928-8aec-5575f49c5eec', '2026-11-12', 48.40, '293ac8b0-8a6a-437b-b8c0-453323adc75f'),
    ('30dbef37-cc7c-40a8-94cb-a0a92b4db9cb', '2026-11-13', 60.50, '459786ef-ef90-435d-b675-f86a297c2fd3'),
    ('bc06c32a-8144-4f33-9f9f-43d310a4b934', '2026-11-14', 48.40, '9ba876f2-663b-43be-894a-f6c5392439a1'),
    ('93208169-ea6c-43af-80f4-889df78f8f82', '2026-11-17', 96.80, 'e9ca8608-bbca-4279-be46-bb1f083229b8'),
    ('2e336cd8-25aa-488c-97ad-1baa5625a662', '2026-11-20', 96.80, '5f2f46fd-0fc0-4ae0-97ed-09361ff4cd45'),
    ('93aeba59-7930-4ccc-9216-107319ff7291', '2026-11-21', 121.00, 'b72e5903-0cdf-4150-941d-0c66e28d4154'),
    ('3400d8ec-8cc4-474e-9e37-b0329999d87b', '2026-11-23', 60.50, '28d03483-dfeb-499b-97aa-5107f305edc4'),
    ('fe04ab8e-3dce-4852-83c9-7a30e3cb451d', '2026-11-23', 242.00, '5f100324-9a2c-421c-b632-0b9b9ae894d0'),
    ('489b6504-c321-4dc2-9519-99f5dca5eca9', '2026-11-24', 242.00, '9cd24a62-51a1-4422-8072-4b0bb8d6b327'),
    ('524c9f76-5b3b-4829-930a-f52392154d50', '2026-11-25', 72.60, 'f535aa79-90d7-4a6f-ae42-edef5ba335cf'),
    ('50598497-9c4a-4b4b-bcee-c43ac61816fd', '2026-11-30', 96.80, 'f299e739-9f39-4717-ad35-96e3f7f31946'),
    ('d342a78f-441f-4b7b-b94a-d83b61e4a4ea', '2026-12-10', 302.50, '5f2bbb05-b147-4b31-b75f-06ab690f9c95'),
    ('843d95d8-38b6-4ed3-9fe2-aed410b368aa', '2026-12-15', 72.60, '506e4fdf-5530-42c5-846f-8e8300cc1ba0'),
    ('6f0d4bbf-15b9-4ac4-9e05-b626b8542fa5', '2026-12-16', 350.00, '392a48fa-ffa7-487c-8561-54214885115d')
  ) t(id, fecha, importe, asiento);
  -- Los 37 que se apuntan. «factura»: la que se paga (A) o la lectura que se aparta (T y C).
  create temp table _qv_n on commit drop as
  select * from (values
    ('f213c98b-178e-4ced-b97a-5c096d36d9e3'::uuid, date '2026-12-23', -2293.20, 'A', null, null, '424fc2d9-f554-4bd1-9b82-ac999235cf9a'::uuid, null, null),
    ('55f0f8e8-f14b-4f54-9e44-585f1a1d883b', '2026-12-23', -2160.00, 'A', null, null, '59565aaa-ccf8-4a7d-95c4-44beb87806d0', null, null),
    ('21814e48-72ba-4186-82a5-4ad8a017c98c', '2026-12-23', -3235.80, 'A', null, null, '8af79e87-8eeb-49bf-aad9-8beb8856c0cf', null, null),
    ('dccb1980-3fa6-49be-ba46-ed672d854d64', '2026-12-23', -1920.00, 'A', null, null, '09086a22-21c0-4909-ac22-4b2d30f92394', null, null),
    ('cae6a442-414e-492e-8de9-52700632be1b', '2026-12-17', -152.79, 'A', null, null, '636d1c7c-65a4-4998-a5d3-5fdd9a61f8b1', null, null),
    ('13f3b30e-7ac4-48ed-bf43-6822910f2777', '2026-12-21', -36.30, 'A', null, null, '9642a063-f0ed-4f4a-8482-9cefba46b878', null, null),
    ('1efe1c14-a72f-460e-941b-370f3a56d0c6', '2026-11-19', -2.00, 'A', null, null, '8cbc0873-602a-454a-9afd-6c6f4ff788dd', null, null),
    ('ac78c82e-febf-494a-aecc-3677470ded68', '2026-12-23', -1663.42, 'B', '46500000', 'Pago de una nómina', null, null, null),
    ('35d76212-c03d-446d-ae3b-1a199622e136', '2026-12-23', -1291.12, 'B', '46500000', 'Pago de una nómina', null, null, null),
    ('bc4a579d-5e21-4353-80bf-5199fb90e01c', '2026-12-21', -203.18, 'B', '47300000', 'Modelo 202, pago de diciembre', null, null, null),
    ('35532e98-d5c7-4c88-877a-d597e44baa17', '2026-11-06', -35.55, 'T', '62900015', 'Taxi, ticket 5592', '5e8c40d3-c0f5-4a89-887a-2d54e2ad8c31', 'Ticket del taxi 5592', 'con_documento'),
    ('f035c976-1f33-418b-a71c-4be8e5fe7ea7', '2026-11-09', -18.00, 'T', '62900016', 'Starbucks, ticket 2688', '629e90e9-90b0-4037-89fe-bee9005a835e', 'Ticket 79979261109001/2688', 'con_documento'),
    ('2909d5d6-f4f7-4449-b25c-4e6844c382b5', '2026-11-18', -49.95, 'T', '62900016', 'Tierra GB52, ticket S000087', '17f96f21-03a1-4e94-a35f-e863338d8dc5', 'Ticket GA-75.1-2026-S000087', 'con_documento'),
    ('25102fb7-fdbe-497f-a534-61b1bb140270', '2026-12-03', -4.85, 'T', '62900016', 'Obrador de Goya, ticket T001/199299', 'f38e820b-cad0-4eae-acc5-faf4789741b7', 'Ticket T001/199299', 'con_documento'),
    ('1fc02960-5934-4a61-b019-fc175f2629e9', '2026-12-09', -12.00, 'T', '62900023', 'Aparcamiento Velázquez, ticket 26004026173', '3c94bbb8-6026-4069-8851-2f12f9eb37af', 'Ticket 26004026173', 'con_documento'),
    ('2f5830c7-a3f2-460e-898a-71883b32439b', '2026-12-09', -9.10, 'T', '62900016', 'Starbucks, ticket 3048', '098fa2bb-613f-4b43-9499-c7cb9aa59982', 'Ticket 48110261209002/3048', 'con_documento'),
    ('9477f241-2fc4-48fc-9a1e-46b611557235', '2026-12-09', -11.98, 'T', '62900008', 'Amazon, factura ES62MU79GAEUD (sin descontar el IVA)', '713fc4b8-1b1f-43a2-8d51-609747e989c8', 'Factura ES62MU79GAEUD', 'con_documento'),
    ('c3069c28-6246-4ead-a73d-e6c11596b595', '2026-12-11', -12.30, 'T', '62900023', 'Aparcamiento Las Cortes, ticket 0406713', 'b3ae257b-b63c-4457-bf35-a1ad3864bff8', 'Ticket 0406713', 'con_documento'),
    ('0913d06c-3044-42a6-8058-2903c69e4de1', '2026-12-13', -9.55, 'T', '62900023', 'Aparcamiento Alcalá-Sevilla, ticket 33726', null, 'Ticket 33726/703043503, en la carpeta de Drive', 'con_documento'),
    ('157f2256-8b41-4ad8-b729-9e25aa2241af', '2026-12-14', -4.20, 'T', '62900023', 'Aparcamiento Velázquez, ticket 26003013942', 'fb8f93c9-2d18-46bc-a8ba-63c9ecaffe1e', 'Ticket 26003013942', 'con_documento'),
    ('a0739e85-671b-4ac1-aadd-a8e84e569ef9', '2026-12-17', -35.10, 'T', '62900016', 'Pastelería Vannila, ticket T-579896', '94e8108c-976d-4b94-97ee-b3d21c279447', 'Ticket T-579896', 'con_documento'),
    ('a5de0aa2-a1d8-4631-a6b0-7741ca168c33', '2026-12-19', -62.34, 'T', '62900016', 'Burger King, ticket 368', '29d1b35d-c794-4fba-a73b-80166da97f90', 'Ticket 368', 'con_documento'),
    ('1ffbe002-ed9f-45b2-a6fc-3fee771187b7', '2026-12-22', -26.28, 'T', '62900016', 'Pastelería Vannila, ticket T-581707', 'dc5412b3-b301-4806-985e-e6bf8397937a', 'Ticket T-581707', 'con_documento'),
    ('7c5a19b5-4e22-478a-a9ed-c0c5d7fd71e1', '2026-12-21', -184.98, 'C', '55500017', 'Suplido: notaría, factura A-0002530', '12cae565-4133-4ada-8644-2c34e6ee7717', 'Notaría, factura A-0002530', 'con_documento'),
    ('2ea23fe6-6512-4bd5-bda3-ee49485a188f', '2026-12-21', -200.00, 'C', '55500017', 'Suplido: provisión del Registro Mercantil, entrada 211.530', null, 'Registro Mercantil, entrada 211.530', 'con_documento'),
    ('3e918a2b-565d-4a99-aa2b-f91bfe0b5b82', '2026-12-21', -601.48, 'C', '55500007', 'Suplido: notaría, facturas A-0002534, A-0002536 y A-0002537 y otra que falta', 'ea3d24dd-76f5-4efe-abce-8a5914157f9a', 'Notaría: están A-0002534, A-0002536 y A-0002537 (473,30 €); falta una factura de 128,18 €', 'falta'),
    ('1b68b648-7475-4133-ba2e-f4dfdd958fc3', '2026-12-21', -200.00, 'C', '55500007', 'Suplido: provisión del Registro Mercantil, entrada 211.534', '1d4bd394-6dfc-4eef-aa0d-a2904db36d92', 'Registro Mercantil, entrada 211.534', 'con_documento'),
    ('c5c1bbab-269c-444f-9b3d-8a41275fcc54', '2026-12-21', -465.20, 'C', '55500026', 'Suplido: notaría, facturas A-0002639 y A-0002640', '9ec5e8bf-06d3-4bcb-bdb8-2bfab161befe', 'Notaría, facturas A-0002639 y A-0002640', 'con_documento'),
    ('ea03a8d6-9a2e-48b9-8ee2-0dc4ab9b3d8c', '2026-12-21', -200.00, 'C', '55500026', 'Suplido: provisión del Registro Mercantil, entrada 211.526', '578abf89-0138-4581-9581-26909e389761', 'Registro Mercantil, entrada 211.526', 'con_documento'),
    ('1a196dfc-2bc3-4a5c-b34a-155b37e77a6a', '2026-12-21', -250.53, 'C', '52100052', 'Suplido: notaría, factura A-0002519', '6ed41887-ca5e-4229-93dd-1425d2dc0675', 'Notaría, factura A-0002519', 'con_documento'),
    ('15c52b64-7c99-4446-90f4-0bbdb78e4966', '2026-12-21', -39.85, 'C', '55500024', 'Suplido: Registro Mercantil, resto de la D/2026/143536', '7a915e63-b8de-4a68-95cb-3fc709c74771', 'Registro Mercantil, factura D/2026/143536', 'con_documento'),
    ('f64b3c28-69c3-4536-bc90-ec4d853d9dd2', '2026-12-11', 1000.00, 'S', '55500026', 'Suplido recibido por el TPV', null, 'Justificante del ingreso, en la carpeta de Drive', 'con_documento'),
    ('a044eb61-44a4-4a7a-ad0f-7fb16751ab9d', '2026-12-14', 400.00, 'S', '52100080', 'Suplido recibido para el modelo 600', null, 'Justificante del ingreso, en la carpeta de Drive', 'con_documento'),
    ('d2df6e27-a4a0-4db4-b1ee-24f3affb36c0', '2026-11-19', -0.30, 'Z', '62900015', 'Uber, ajuste que se devuelve', null, 'Cargo y devolución del mismo importe', 'no_lleva'),
    ('8e690e94-de8e-4ce4-b436-b59e36c24531', '2026-12-05', -0.27, 'Z', '62900015', 'Uber, ajuste que se devuelve', null, 'Cargo y devolución del mismo importe', 'no_lleva'),
    ('4e31607f-57d1-405d-b251-ce59f0b932f1', '2026-12-05', 0.30, 'Z', '62900015', 'Uber, devolución', null, 'Cargo y devolución del mismo importe', 'no_lleva'),
    ('e653ecf6-f3a2-4510-8593-511332c84098', '2026-12-20', 0.27, 'Z', '62900015', 'Uber, devolución', null, 'Cargo y devolución del mismo importe', 'no_lleva')
  ) t(id, fecha, importe, grupo, cuenta, concepto, factura, documento, estado);

  -- LA GUARDA: lo medido el 25/12. ---------------------------------------------------------------------------------------
  perform 1 from public.bank_movement b where b.id in (select id from _qv_l union all select id from _qv_n) order by b.id for update;
  perform 1 from public.supplier_invoice i where i.id in (select factura from _qv_n) order by i.id for update;
  select count(*), sum(b.amount) into v_n, v_suma
    from (select id, fecha, importe from _qv_l union all select id, fecha, importe from _qv_n) k join public.bank_movement b on b.id = k.id
   where b.company_id = v_e and b.treasury_account_id = v_banco and b.op_date = k.fecha and b.amount = k.importe
     and b.status in ('por_aclarar', 'propuesto', 'antes_corte_sin_pareja')
     and not exists (select 1 from public.bank_match m where m.movement_id = b.id and m.status = 'vivo');
  if v_n <> 72 or v_suma <> -21457.44 then raise exception 'QBO · banco 25/12: de los 72 están como se midieron % (%).', v_n, v_suma; end if;
  -- Los 35: su asiento lleva solo ese importe por el banco, está validado y nadie lo tiene; y es de ese día (uno, cuatro días antes: el de la factura).
  select count(distinct j.id) into v_n from _qv_l k join public.journal_entry j on j.id = k.asiento
   where j.company_id = v_e and j.status = 'validado' and j.voided_at is null and k.fecha - j.entry_date between 0 and 4
     and not exists (select 1 from public.bank_match m where m.journal_entry_id = j.id and m.status = 'vivo')
     and (select sum(l.debit - l.credit) from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id = j.id and a.code = '57200000') = k.importe;
  if v_n <> 35 then raise exception 'QBO · banco 25/12: de los 35 asientos que ya estaban, valen %.', v_n; end if;
  -- Las cuatro con retención, por revisar y sin estar en ERP10 ni en Sumied; las otras tres, aprobadas y con sitio justo para su pago.
  select count(*) into v_n from _qv_n k join public.supplier_invoice i on i.id = k.factura
   where k.grupo = 'A' and i.company_id = v_e and i.discarded_at is null and i.grand_total - public._bank_recibida_pagado(i.id) = -k.importe
     and case when i.withholding_rate_id is not null
              then i.status = 'en_revision' and i.journal_entry_id is null and i.reading_confidence = 'seguro' and public.conta_recibida_repetida(i.id) is null
                   and i.tax_base_total + i.tax_total - i.withholding_amount = i.grand_total and i.vat_non_deductible is not true
                   and not exists (select 1 from public.journal_entry j where j.source_type = 'supplier_invoice' and j.source_id = i.id)
              else i.status = 'aprobada' and i.journal_entry_id is not null end;
  if v_n <> 7 then raise exception 'QBO · banco 25/12: de las 7 facturas que se pagan están como se midieron %.', v_n; end if;
  select count(*) into v_n from _qv_n k join public.supplier_invoice i on i.id = k.factura
   where k.grupo = 'T' and i.company_id = v_e and i.status = 'en_revision' and i.journal_entry_id is null and i.grand_total = -k.importe and public.conta_recibida_repetida(i.id) is null
     and not exists (select 1 from public.journal_entry j where j.source_type = 'supplier_invoice' and j.source_id = i.id);
  if v_n <> 12 then raise exception 'QBO · banco 25/12: de los 12 tickets leídos están como se midieron %.', v_n; end if;
  -- Los 7 papeles de suplidos: por revisar y sin asiento. Dos son solo parte de su pago, que lleva varias facturas de la notaría.
  select count(*) into v_n from _qv_n k join public.supplier_invoice i on i.id = k.factura
   where k.grupo = 'C' and i.company_id = v_e and i.status = 'en_revision' and i.journal_entry_id is null and i.discarded_at is null
     and i.grand_total = case k.importe when -601.48 then 136.12 when -465.20 then 388.63 else -k.importe end and public.conta_recibida_repetida(i.id) is null
     and not exists (select 1 from public.journal_entry j where j.source_type = 'supplier_invoice' and j.source_id = i.id);
  if v_n <> 7 then raise exception 'QBO · banco 25/12: de los 7 papeles de suplidos están como se midieron %.', v_n; end if;

  insert into public.conta_respaldo_qv2k2g_banco (movement_id, grupo, antes, factura)
  select b.id, k.grupo, to_jsonb(b), to_jsonb(i)
    from (select id, 'L' grupo, null::uuid factura from _qv_l union all select id, grupo, factura from _qv_n) k
    join public.bank_movement b on b.id = k.id left join public.supplier_invoice i on i.id = k.factura;
  select sum(l.debit - l.credit) into v_saldo from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
   where j.company_id = v_e and j.status = 'validado' and a.code = '57200000';

  -- 1 · LOS 35 -----------------------------------------------------------------------------------------------------------
  for r in select * from _qv_l order by fecha, id loop
    perform public._bank_casar_nucleo(r.id, jsonb_build_object('tipo', 'asiento', 'entry_id', r.asiento), 'seguro',
      'Ya estaba apuntado por el mismo importe: se enlaza, no se apunta otra vez.', '[]'::jsonb, 'folvy', null);
    update public.conta_respaldo_qv2k2g_banco set entry_id = r.asiento where movement_id = r.id;
  end loop;
  if v_saldo <> (select sum(l.debit - l.credit) from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
                  where j.company_id = v_e and j.status = 'validado' and a.code = '57200000') then
    raise exception 'QBO · banco 25/12: enlazar ha movido el saldo del libro.';
  end if;

  -- La regla de oro (Julio, 22/12), ya con esos enlazados: de los 37 no hay ningún asiento suelto del mismo importe por el banco, en su lado, a siete
  -- días o menos.
  select string_agg(k.fecha || ' ' || k.importe, ', ') into v_porque from _qv_n k
   where exists (select 1 from public.journal_entry j join public.journal_line l on l.entry_id = j.id join public.company_account a on a.id = l.company_account_id
                  where j.company_id = v_e and j.status in ('propuesto', 'borrador', 'validado') and a.code = '57200000'
                    and j.entry_date between k.fecha - 7 and k.fecha + 7 and case when k.importe > 0 then l.debit else l.credit end = abs(k.importe)
                    and not exists (select 1 from public.bank_match m where m.journal_entry_id = j.id and m.status = 'vivo'));
  if v_porque is not null then raise exception 'QBO · banco 25/12: puede que ya estén apuntados: %.', v_porque; end if;

  -- 2 · LAS CUATRO FACTURAS CON RETENCIÓN ----------------------------------------------------------------------------------
  for r in
    select i.id, i.invoice_number, i.invoice_date, i.tax_base_total base, i.tax_total cuota, i.withholding_amount ret, i.withholding_rate_id, i.grand_total total, s.name,
           (select pr.party_id from public.party_role pr where pr.account_id = i.account_id and pr.role = 'supplier' and pr.supplier_id = i.supplier_id limit 1) tercero,
           (select a.code from public.company_account_link k join public.company_account a on a.id = k.company_account_id
             where k.company_id = v_e and k.entity = 'supplier' and k.entity_id = i.supplier_id::text and k.role = 'principal') c4,
           (select a.code from public.company_account_link k join public.company_account a on a.id = k.company_account_id
             where k.company_id = v_e and k.entity = 'supplier' and k.entity_id = i.supplier_id::text and k.role = 'gasto') c6,
           t.id tipo_id
      from _qv_n q join public.supplier_invoice i on i.id = q.factura join public.supplier s on s.id = i.supplier_id
      join public.supplier_invoice_tax x on x.supplier_invoice_id = i.id and x.vat_pct = 21 and x.base = i.tax_base_total and x.vat_amount = i.tax_total
      join public.tax_rate t on t.tax_system = 'iva' and t.code like 'iva\_%' and t.rate = 21 and t.valid_to is null and t.is_system
     where q.grupo = 'A' and i.withholding_rate_id is not null
     order by i.invoice_date, i.id
  loop
    if r.c4 is null or r.c6 is null or r.tercero is null then raise exception 'QBO · banco 25/12: a la ficha de la factura % le falta algo.', r.invoice_number; end if;
    v_porque := 'Factura de un colaborador, con su retención: las mismas cuentas que las suyas de noviembre.';
    update public.supplier_invoice set status = 'aprobada', approved_at = now(), approved_by = null, approved_by_name = v_quien, updated_at = now() where id = r.id;
    v_r := public._journal_entry_proponer(v_e,
      jsonb_build_object('series', 2, 'fecha', r.invoice_date, 'concepto', format('Factura %s · %s', r.name, r.invoice_number), 'source_type', 'supplier_invoice', 'source_id', r.id,
                         'confianza', 'seguro', 'porque', v_porque, 'razones', '[]'::jsonb, 'party_id', r.tercero, 'documento', r.invoice_number),
      jsonb_build_array(
        jsonb_build_object('cuenta', r.c6, 'debe', r.base, 'haber', 0, 'comun', true, 'documento', r.invoice_number),
        jsonb_build_object('cuenta', '47200021', 'debe', r.cuota, 'haber', 0, 'comun', true, 'documento', r.invoice_number,
                           'iva', jsonb_build_object('tipo_id', r.tipo_id, 'base', r.base, 'libro', 'received', 'deducible', 'yes', 'facturas', 1)),
        jsonb_build_object('cuenta', '47510001', 'debe', 0, 'haber', r.ret, 'comun', true, 'documento', r.invoice_number,
                           'retencion', jsonb_build_object('tipo_id', r.withholding_rate_id, 'base', r.base, 'modelo', '111')),
        jsonb_build_object('cuenta', r.c4, 'debe', 0, 'haber', r.total, 'comun', true, 'documento', r.invoice_number, 'tercero_id', r.tercero)),
      '{}'::jsonb, v_quien, null);
    perform public._journal_entry_validar((v_r ->> 'id')::uuid, v_quien);
    insert into public.document_activity (account_id, company_id, inbox_id, supplier_invoice_id, actor, actor_name, action, text)
    select i.account_id, i.company_id, i.inbox_id, i.id, 'folvy', v_quien, 'apuntada', v_porque from public.supplier_invoice i where i.id = r.id;
  end loop;

  -- 3 · LOS 37 -----------------------------------------------------------------------------------------------------------
  for r in select k.*, i.invoice_number, s.name, a.code c4
             from _qv_n k left join public.supplier_invoice i on i.id = k.factura and k.grupo = 'A' left join public.supplier s on s.id = i.supplier_id
             left join lateral (select ca.code from public.journal_entry j join public.journal_line l on l.entry_id = j.id join public.company_account ca on ca.id = l.company_account_id
                                 where j.source_type = 'supplier_invoice' and j.source_id = i.id and j.status = 'validado' and ca.code ~ '^4[01]' and l.credit > 0 limit 1) a on true
            order by k.fecha, k.id loop
    if r.grupo = 'A' then
      if r.c4 is null then raise exception 'QBO · banco 25/12: no está el asiento de la factura del pago del % (%).', r.fecha, r.importe; end if;
      v_concepto := format('Pago de la factura %s de %s', r.invoice_number, r.name);
      v_r := public._bank_casar_nucleo(r.id, jsonb_build_object('tipo', 'factura_recibida', 'cuenta_tercero', r.c4, 'concepto', v_concepto,
               'metodo', case when r.importe in (-152.79, -2.00) then 'card' else 'transfer' end,
               'facturas', jsonb_build_array(jsonb_build_object('id', r.factura, 'importe', -r.importe))),
               'seguro', v_concepto || '.', '[]'::jsonb, 'folvy', null);
    else
      v_porque := 'A la ' || r.cuenta || case r.grupo when 'C' then ', suplido de su cliente.' when 'S' then ', dinero de su cliente para suplidos.' when 'Z' then ', se anula con su pareja.'
                                              when 'T' then ', con su ticket; el IVA no se descuenta.' else ', la de siempre para este pago.' end;
      v_r := public._bank_casar_nucleo(r.id, jsonb_build_object('tipo', 'cuenta', 'concepto', r.concepto, 'lineas', jsonb_build_array(jsonb_build_object('cuenta', r.cuenta, 'importe', abs(r.importe)))),
               'seguro', v_porque, '[]'::jsonb, 'folvy', null);
    end if;
    update public.conta_respaldo_qv2k2g_banco set entry_id = (v_r ->> 'asiento')::uuid where movement_id = r.id;
  end loop;

  -- 4 · LOS 12 TICKETS LEÍDOS Y LOS 7 SUPLIDOS: apartados, con dónde están. -----------------------------------------------------------
  update public.supplier_invoice i
     set status_before_discard = i.status, status = 'descartada', discarded_at = now(), discarded_by_name = v_quien, updated_at = now(),
         discard_reason = format(case k.grupo when 'T' then 'Ya está contabilizada con su pago del %s (cuenta %s), sin descontar el IVA'
                                              else 'Es un suplido, no un gasto de QBO: su pago del %s está en la cuenta de su cliente (%s)' end, to_char(k.fecha, 'DD/MM/YYYY'), k.cuenta)
    from _qv_n k where k.factura = i.id and k.grupo in ('T', 'C');
  insert into public.document_activity (account_id, company_id, inbox_id, supplier_invoice_id, actor, actor_name, action, text, detail)
  select i.account_id, i.company_id, i.inbox_id, i.id, 'folvy', v_quien, 'descartada', i.discard_reason || '.', jsonb_build_object('antes', i.status_before_discard)
    from _qv_n k join public.supplier_invoice i on i.id = k.factura where k.grupo in ('T', 'C');

  -- 5 · QUÉ DOCUMENTO TIENE CADA UNO ----------------------------------------------------------------------------------------
  insert into public.conta_justificante_revision (movement_id, account_id, company_id, estado, documento, motivo, asiento, quien, el)
  select k.id, v_c.account_id, v_e, k.estado, k.documento, case when k.estado = 'no_lleva' then 'Se anula con su pareja' end, b.entry_id, v_quien, now()
    from _qv_n k join public.conta_respaldo_qv2k2g_banco b on b.movement_id = k.id where k.estado is not null
  union all
  select b.movement_id, v_c.account_id, v_e, 'no_lleva', 'Cargo y devolución del mismo importe', 'Se anula con su pareja', b.entry_id, v_quien, now()
    from public.conta_respaldo_kk3jeb_banco b where b.grupo = 'Z'
  on conflict (movement_id) do nothing;

  -- Lo que ha salido. -----------------------------------------------------------------------------------------------------
  select count(distinct j.id), sum(l.debit - l.credit) into v_n, v_suma from public.conta_respaldo_qv2k2g_banco b join public.journal_entry j on j.id = b.entry_id and j.status = 'validado'
    join public.bank_match m on m.movement_id = b.movement_id and m.status = 'vivo' and m.journal_entry_id = j.id
    join public.journal_line l on l.entry_id = j.id join public.company_account a on a.id = l.company_account_id where a.code = '57200000';
  if v_n <> 72 or v_suma <> -21457.44 then raise exception 'QBO · banco 25/12: los asientos son % y suman % en el banco.', v_n, v_suma; end if;
  select sum(l.debit - l.credit) - v_saldo into v_suma from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
   where j.company_id = v_e and j.status = 'validado' and a.code = '57200000';
  if v_suma <> -13991.05 then raise exception 'QBO · banco 25/12: el saldo del libro cambia % y no −13.991,05.', v_suma; end if;
  if exists (select 1 from _qv_n k join public.conta_respaldo_qv2k2g_banco b on b.movement_id = k.id join public.journal_entry j on j.id = b.entry_id where j.entry_date <> k.fecha) then
    raise exception 'QBO · banco 25/12: hay un asiento con otra fecha que la de su movimiento.';
  end if;
  select coalesce(sum(l.debit) filter (where a.code like '472%'), 0), coalesce(sum(l.credit) filter (where a.code = '47510001'), 0) into v_iva, v_ret
    from _qv_n k join public.journal_entry j on j.source_type = 'supplier_invoice' and j.source_id = k.factura and j.status = 'validado'
    join public.supplier_invoice i on i.id = k.factura and i.withholding_rate_id is not null
    join public.journal_line l on l.entry_id = j.id join public.company_account a on a.id = l.company_account_id where k.grupo = 'A';
  if v_iva <> 1681.58 or v_ret <> 80.08 then raise exception 'QBO · banco 25/12: el IVA de los colaboradores es % y su retención %.', v_iva, v_ret; end if;
  select count(*) filter (where i.status = 'pagada'), count(*) filter (where i.status = 'descartada') into v_n, v_suma from _qv_n k join public.supplier_invoice i on i.id = k.factura;
  if v_n <> 7 or v_suma <> 19 then raise exception 'QBO · banco 25/12: quedan pagadas % y apartadas %.', v_n, v_suma; end if;
  raise notice 'QBO · banco 25/12: 35 enlazados y 37 apuntados (−13.991,05), 7 facturas pagadas, 12 tickets y 7 papeles de suplidos apartados.';
end $$;

-- Lo que esos cambios dejan para el final (disparadores aplazados), aquí: así el ensayo también lo ve.
set constraints all immediate;
