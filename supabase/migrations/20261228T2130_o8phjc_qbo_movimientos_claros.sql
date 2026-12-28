-- supabase/migrations/20261228T2130_o8phjc_qbo_movimientos_claros.sql
--
-- QBO · 28 MOVIMIENTOS CLAROS DEL 4T Y UN INGRESO DE 1.000,00 APUNTADO DOS VECES. Solo la empresa de QBO (58e574ec-…). Ni nombres de personas ni NIF aquí
-- (T11): se leen de la base. Encargo de Julio, 28/12 («¿Cierro los 29 movimientos claros y quito los 1.000 € repetidos?» «Sí, hazlo»).
-- De los 29 sale uno: el cobro de 62,50 del 17/12, que no tiene factura (la de noviembre de ese cliente ya estaba cobrada). Va con los que esperan factura.
--
-- Qué hace:
--   1 · Contabiliza una factura de proveedor con IVA (100,76) y concilia 10 movimientos de noviembre y diciembre con _bank_casar_nucleo, lo mismo que hace
--       el botón de Bancos: 1 cobro con su factura, 2 devoluciones a clientes con sus rectificativas, 4 pagos de facturas y 3 tiques de comida (al gasto entero).
--   2 · Octubre está cerrado (P4): 7 movimientos se enlazan con el asiento que ya vino de ERP10, y 2 que nadie apuntó (la fianza devuelta, 2.753,56, y
--       0,55 devueltos) entran con fecha 01/11, como los de la tarjeta (20261225T1500). Uno de 0,55 va dentro del asiento de otro cargo: se aparta diciéndolo.
--       Otros 2 asientos del 01/11 llevan a su proveedor lo que octubre dejó en la 555 (258,74) y en gasto dos veces (17,54). Las 3 facturas quedan pagadas.
--   3 · ANULA el 4/658 (1.000,00, un ingreso del TPV que ya estaba en el 4/297; no ha subido a ERP10), con su contraasiento, y pasa esos 1.000,00 de la 521 a
--       la cuenta de suplidos de su cliente. Lo aprobó Julio con su número en la misma tarjeta.
--   4 · Aparta los 4 tiques (su gasto ya va con su pago), quita la propuesta de asiento de uno y dice el documento de 22 movimientos (8 ya estaban conciliados).
--
-- NO toca nada de antes del 01/10, ni ningún asiento traído de ERP10, ni las facturas a clientes, ni las compras repetidas de octubre (se borran en ERP10).
--
-- PARA, sin tocar nada, si algo no es lo medido el 28/12: un movimiento que falta, cambia o ya está conciliado; un asiento suelto del mismo importe por el
-- banco a menos de una semana (la regla de oro, Julio 22/12); una factura que ya esté en ERP10, en Sumied o pagada; o si no suma.
--
-- autorizo: 20261228T2130_o8phjc_qbo_movimientos_claros.sql (encargo de Julio, 28/12).
-- destruye: update en supplier_invoice (cuatro tiques se apartan y una factura se aprueba), journal_entry (el 4/658, anulado), bank_movement (uno se aparta) y
--           conta_banco_decision; borra UNA propuesta de asiento sin validar y lo anota en journal_dismissal. Con su respaldo (conta_respaldo_o8phjc_claros). Nada en el camino del pedido.
-- SIN VUELTA ATRÁS, a propósito: un asiento validado no se borra, y a los minutos está en ERP10. Uno mal puesto se deshace en Bancos.
-- OJO: el que lleva los 1.000,00 a la cuenta de suplidos espera, como esperaba el 4/658, a que cuadre noviembre en «Facturas del mes» (_conta_erp10_factura_frenada).

create table if not exists public.conta_respaldo_o8phjc_claros (
  id       uuid primary key,
  que      text not null check (que in ('movimiento', 'factura', 'asiento')),
  antes    jsonb not null,
  entry_id uuid,
  at       timestamptz not null default now()
);
comment on table public.conta_respaldo_o8phjc_claros is
  'QBO · movimientos claros del 4T (28/12): 28 movimientos, 11 facturas y 2 asientos como estaban antes de la 20261228T2130, y el asiento de cada movimiento. Se puede borrar cuando el 4T de 2026 esté presentado.';
alter table public.conta_respaldo_o8phjc_claros enable row level security;
revoke all on public.conta_respaldo_o8phjc_claros from public, anon, authenticated;

select pg_advisory_xact_lock(hashtextextended('conta_traer:58e574ec-012a-4483-9f5b-3501cc023ba4', 0));

do $$
declare
  v_e     constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_banco constant uuid := '0094f430-89a8-45b4-b115-bbae8f4cbda1';
  v_quien constant text := 'Claude (encargo de Julio, 28/12)';
  v_doble constant uuid := 'd7ba631a-7eb8-4d73-b226-680af2fc085b';   -- el 4/658
  v_boston constant uuid := '047151e1-197a-4718-8a77-9d65fa192bed';
  v_tique constant uuid := 'b07ce724-2542-4c76-9a81-c75181cece92';   -- el que tiene una propuesta de asiento
  v_c public.company; v_d public.journal_entry; r record; v_n int; v_suma numeric; v_saldo numeric; v_iva numeric; v_r jsonb; v_porque text; v_concepto text;
  v_mal text; v_id uuid; v_match uuid;
begin
  select * into v_c from public.company where id = v_e;
  if v_c.id is null then raise notice 'QBO · claros 28/12: aquí no está la empresa de QBO: nada que hacer.'; return; end if;
  if exists (select 1 from public.conta_respaldo_o8phjc_claros) then raise exception 'QBO · claros 28/12: el respaldo ya tiene filas (¿ya aplicada?). No se toca nada.'; end if;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);

  -- Grupos: E cobro de una factura emitida · R devolución con su rectificativa · P pago de una factura · T tique, al gasto entero · O octubre, con el asiento que
  -- vino de ERP10 · N octubre sin apuntar, con fecha 01/11 · I se aparta (va dentro del asiento de otro) · D ya conciliado: solo dice su documento.
  -- «asiento»: el que tiene que estar (O y D). «factura»: la que cobra o paga, o el tique leído. «estado» nulo: la factura casada ya es su documento.
  create temp table _oc on commit drop as
  select * from (values
    ('b84ed489-9125-49f4-8c24-3296c167d7d0'::uuid, date '2026-12-20',   300.00, 'E', '43000756', null::uuid, '3b4ba58d-c922-48ba-88fd-d499e0f307cf'::uuid, 'Cobro de la factura 2026/1/3137', null, null),
    ('81953af2-0ed5-4558-a585-07466e1510c5', '2026-12-10',   -48.40, 'R', '43000447', null, null, 'Devolución a un cliente: rectificativa 2026/2/37', 'Factura rectificativa 2026/2/37', 'con_documento'),
    ('9a4ef62d-1598-41fd-a554-a1f6be2e2d11', '2026-12-22',   -72.60, 'R', '43000780', null, null, 'Devolución a un cliente: rectificativas 2026/2/38, 39 y 40', 'Facturas rectificativas 2026/2/38, 2026/2/39 y 2026/2/40', 'con_documento'),
    ('4ccc615b-d3a1-4517-bc1d-5e7b4bef019a', '2026-11-28',  -255.00, 'P', '40000012', null, 'c576480d-64cb-45c5-82dc-89df89b949f0', null, null, null),
    ('dada9dd1-cef1-4900-a3b8-2a139c610e01', '2026-12-03',   -23.97, 'P', '41000022', null, 'b7d2ac55-1b30-4ac1-86f6-3a7f1cb64d37', null, null, null),
    ('369c58ec-089c-4bb2-a03d-ac7faca84d08', '2026-12-10', -1038.97, 'P', '40000037', null, 'c9c47346-b900-429c-814a-3130ef3e72cd', null, null, null),
    ('b1f76026-7dff-47cc-aebe-90e5856b8dbd', '2026-12-24',  -100.76, 'P', '41000019', null, '047151e1-197a-4718-8a77-9d65fa192bed', null, null, null),
    ('c7a6d91c-1744-4e73-a6e2-5fc728a923f6', '2026-12-16',   -19.10, 'T', '62900016', null, '6e8b733a-f629-4eb6-ac27-7a07fe0ce01d', 'Comida a domicilio, pedido 101868787020', 'Tique del pedido 101868787020', 'con_documento'),
    ('d073a888-d55f-4e81-ac50-ecb3f29acb9a', '2026-12-23',   -41.98, 'T', '62900016', null, '6951ce10-d586-4011-8434-7dfac910d0c1', 'Comida a domicilio, pedido SMAD90452827 (primer cargo)', 'Tique del pedido SMAD90452827: 61,97 € en dos cargos (41,98 € y 19,99 €)', 'con_documento'),
    ('2110cf9d-bfa4-4dc1-91c3-07d67c9f6095', '2026-12-23',   -19.99, 'T', '62900016', null, 'b1ce24b4-722b-4620-bed3-25ecaa61165a', 'Comida a domicilio, pedido SMAD90452827 (segundo cargo)', 'Tique del pedido SMAD90452827: 61,97 € en dos cargos (41,98 € y 19,99 €)', 'con_documento'),
    -- Octubre. Los importes de los asientos 8/… ya están en el libro del banco.
    ('e5097031-3c16-4691-a229-1b76c9fdbcc0', '2026-10-02',   -27.94, 'O', null, '7aba5e3f-7900-4e7d-818c-d1f3538b59cc', null, null, 'Factura 5157 del conductor, con su PDF. Está dos veces en los libros: falta quitar la copia en ERP10', 'con_documento'),
    ('f7982fd6-4c90-4dd3-9fec-aed7bc454bbd', '2026-10-14',   -21.42, 'O', null, 'dca224ee-b3c9-492a-96ff-c1fa25f5933e', null, null, 'Factura 3151 del conductor (20,42 €), con su PDF, y 1,00 € de propina. Está dos veces: falta quitar la copia en ERP10', 'con_documento'),
    ('675c0f2e-4e97-4211-940f-fa6aec9f6453', '2026-10-17',  -152.79, 'O', null, '3236ba29-397c-4943-8a77-064cddf52336', null, null, 'Factura 0006, con su PDF. Está dos veces: falta quitar la copia (4518) en ERP10', 'con_documento'),
    ('65057e8f-1abc-4219-bfc0-bd57696a7e0a', '2026-10-17',   -17.54, 'O', null, null, '3538c391-5d9e-4cbe-a174-733d0b6c5560', null, 'Factura 9297 del conductor, con su PDF', 'con_documento'),
    ('02f458c4-f61a-40c2-99a2-6b255ff5c96e', '2026-10-21',   500.00, 'O', null, '2704885e-6710-433b-8cda-d16489e67c0a', null, null, 'Dinero de un cliente para suplidos', 'no_lleva'),
    ('26b4f1a8-3839-4765-b66f-d6f7d9cadd3d', '2026-10-22',  -200.00, 'O', null, null, '98ee6e43-5910-4be8-852c-ebec0f894a98', null, 'Registro Mercantil, provisión de la factura D/2026/114909', 'con_documento'),
    ('1de7f447-a2ba-4a0c-8766-deeb655ed1d8', '2026-10-22',   -58.74, 'O', null, null, null, null, 'Registro Mercantil, resto de la factura D/2026/114909 (199,63 €) y anuncio del BORME (59,11 €)', 'con_documento'),
    ('4349b778-33ab-4e25-a16a-36a1c23b4518', '2026-10-14',    -0.55, 'I', null, null, null, null, null, null),
    ('e526d93b-878d-4313-a0a9-1c61da47e41d', '2026-10-30',  2753.56, 'N', null, null, '7d02948f-0942-4d78-8fdc-8d11692e26b4', null, 'Devolución de la fianza FI-0026/161296 (2.830,00 €), menos la factura 4748 (76,44 €)', 'con_documento'),
    ('b951f30d-dbd1-40d1-8b5e-df603b8cc6a8', '2026-10-30',     0.55, 'N', null, null, null, null, 'Devuelve el cargo de 0,55 € del 14/10', 'no_lleva'),
    -- Ya conciliados. Su PDF está en Sumied, apartado porque no es una factura de compra.
    ('9512114b-d439-4da9-8c9c-15bb34539a43', '2026-11-24',    -1.20, 'D', null, '92c072c3-37d2-4654-9146-3a5c0c110c48', 'b07ce724-2542-4c76-9a81-c75181cece92', null, 'Tique de aparcamiento 26005013355', 'con_documento'),
    ('824c7319-9f1e-4591-a7a7-ed74e5aed71d', '2026-11-01',  -108.89, 'D', null, '3a555d34-c10b-4c45-97d5-fb7bedba4e84', null, null, 'Extracto de la tarjeta de crédito, octubre de 2026', 'con_documento'),
    ('7f1c687d-0c9c-40b2-83e3-2d6f2df17566', '2026-12-01',  -800.00, 'D', null, '3171d22e-8893-4433-a196-2d64463d9393', null, null, 'Extracto de la tarjeta de crédito, noviembre de 2026', 'con_documento'),
    ('5a15c0cf-96e9-47d6-8efe-12ee11221391', '2026-11-03',  -223.16, 'D', null, '2e6106d8-a406-425a-8816-4a191089fea3', null, null, 'Recibo del seguro, noviembre de 2026', 'con_documento'),
    ('098b47e1-0a5e-40a7-abf0-763e9676d2e1', '2026-12-02',  -167.37, 'D', null, 'b4d7e0d6-26b2-4a9f-aa56-90745f70e5ef', null, null, 'Recibo del seguro, diciembre de 2026', 'con_documento'),
    ('725ac186-7398-493c-b328-b2e64156dd49', '2026-11-30',  -607.35, 'D', null, 'be4bfb16-52ec-4a5f-a150-dffae11d7807', null, null, 'Recibo de la Seguridad Social, autónomos, noviembre de 2026', 'con_documento'),
    ('e20b930b-0f39-46b6-82e7-33f90322111d', '2026-11-30',  -608.54, 'D', null, '61e93822-a443-48d5-a1da-48d3a4278e78', null, null, 'Recibo de la Seguridad Social, empleados', 'con_documento'),
    ('51d577ee-1f8f-49df-b855-e796322fd7ac', '2026-11-30', -1303.42, 'D', null, 'a5396cb3-fa4d-4474-972d-e55fda3778fc', null, null, 'Nómina de noviembre de 2026 y justificante de la transferencia', 'con_documento')
  ) t(id, fecha, importe, grupo, cuenta, asiento, factura, concepto, documento, estado);
  -- Los tres de octubre que se buscan por su número: el 8/6911 (dos cargos en un asiento), el 8/7329 y el 8/7330.
  update _oc k set asiento = j.id from public.journal_entry j
   where j.company_id = v_e and j.series = 8 and j.entry_date between date '2026-10-01' and date '2026-10-31' and j.status = 'validado'
     and j.number = case k.id when '65057e8f-1abc-4219-bfc0-bd57696a7e0a' then 6911 when '26b4f1a8-3839-4765-b66f-d6f7d9cadd3d' then 7329 when '1de7f447-a2ba-4a0c-8766-deeb655ed1d8' then 7330 end;

  -- LA GUARDA: lo medido el 28/12. ---------------------------------------------------------------------------------------
  perform 1 from public.bank_movement b where b.id in (select id from _oc) order by b.id for update;
  perform 1 from public.supplier_invoice i where i.id in (select factura from _oc) order by i.id for update;
  select count(*), sum(b.amount) into v_n, v_suma from _oc k join public.bank_movement b on b.id = k.id
   where b.company_id = v_e and b.treasury_account_id = v_banco and b.op_date = k.fecha and b.amount = k.importe and b.before_cutover = (k.grupo in ('O', 'N', 'I'))
     and case when k.grupo = 'D' then b.status = 'casado' when k.grupo in ('O', 'N', 'I') then b.status = 'antes_corte_sin_pareja' else b.status in ('por_aclarar', 'propuesto') end
     and (k.grupo = 'D') = exists (select 1 from public.bank_match m where m.movement_id = b.id and m.status = 'vivo');
  if v_n <> 28 or v_suma <> -2365.57 then raise exception 'QBO · claros 28/12: de los 28 movimientos están como se midieron % (%).', v_n, v_suma; end if;
  if exists (select 1 from public.conta_justificante_revision x where x.movement_id in (select id from _oc)) then raise exception 'QBO · claros 28/12: alguno ya dice qué documento tiene.'; end if;
  -- Los de octubre y los ya conciliados: su asiento, validado, con ese importe justo en el banco, y conciliado solo si es de los ya conciliados.
  select count(*) into v_n from _oc k join public.journal_entry j on j.id = k.asiento and j.company_id = v_e and j.status = 'validado'
   where k.grupo in ('O', 'D')
     and exists (select 1 from public.journal_line l join public.company_account a on a.id = l.company_account_id
                  where l.entry_id = j.id and a.code = '57200000' and l.debit - l.credit = k.importe)
     and case when k.grupo = 'D' then exists (select 1 from public.bank_match m where m.movement_id = k.id and m.status = 'vivo' and m.journal_entry_id = j.id)
              else not exists (select 1 from public.bank_match m where m.journal_entry_id = j.id and m.status = 'vivo') end;
  if v_n <> 15 then raise exception 'QBO · claros 28/12: de los 15 asientos que ya estaban, valen %.', v_n; end if;
  -- La regla de oro (Julio, 22/12): de los que se apuntan, ningún asiento suelto del mismo importe por el banco, en su lado, a siete días o menos.
  select string_agg(k.fecha || ' ' || k.importe, ', ') into v_mal from _oc k
   where k.grupo in ('E', 'R', 'P', 'T', 'N')
     and exists (select 1 from public.journal_entry j join public.journal_line l on l.entry_id = j.id join public.company_account a on a.id = l.company_account_id
                  where j.company_id = v_e and j.status in ('propuesto', 'borrador', 'validado') and a.code = '57200000'
                    and j.entry_date between k.fecha - 7 and k.fecha + 7 and case when k.importe > 0 then l.debit else l.credit end = abs(k.importe)
                    and not exists (select 1 from public.bank_match m where m.journal_entry_id = j.id and m.status = 'vivo'));
  if v_mal is not null then raise exception 'QBO · claros 28/12: puede que ya estén apuntados: %.', v_mal; end if;
  -- La factura que se cobra, sin cobrar; las rectificativas, sin devolver: son todo el saldo de su cliente.
  if not exists (select 1 from public.customer_invoice c where c.id = '3b4ba58d-c922-48ba-88fd-d499e0f307cf' and c.company_id = v_e and c.status = 'emitida' and c.total = 300
                    and not exists (select 1 from public.customer_invoice_payment p where p.invoice_id = c.id))
     or exists (select 1 from public.conta_banco_decision d where d.company_id = v_e and d.clave = 'mov:b84ed489-9125-49f4-8c24-3296c167d7d0') then
    raise exception 'QBO · claros 28/12: la factura 2026/1/3137 no está como se midió (emitida, 300,00, sin cobrar).';
  end if;
  select count(*) into v_n from (values ('43000756', 300.00), ('43000447', -48.40), ('43000780', -72.60), ('40000012', -255.00), ('41000022', -23.97), ('40000037', -1038.97), ('41000019', 0.00),
                                        ('40000044', -76.44), ('40000337', -17.54), ('26000000', 2430.00), ('52100082', -1000.00), ('55500024', -249.79), ('40000002', 411.27), ('55500000', 2747.28)) x(code, saldo)
   where x.saldo = (select coalesce(sum(l.debit - l.credit), 0) from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
                     where j.company_id = v_e and j.status in ('validado', 'anulado') and a.code = x.code);
  if v_n <> 14 then raise exception 'QBO · claros 28/12: de las 14 cuentas que se saldan o se mueven, % tienen el saldo medido.', v_n; end if;
  -- Las facturas de proveedor: 6 aprobadas y sin pagar, una por revisar, y 4 tiques (3 por revisar y uno aprobado, con su propuesta de asiento).
  select count(*) into v_n from _oc k join public.supplier_invoice i on i.id = k.factura
   where k.grupo in ('P', 'O', 'N') and i.id <> v_boston and i.company_id = v_e and i.status = 'aprobada' and i.journal_entry_id is not null and i.discarded_at is null and i.paid_at is null
     and i.payment_entry_id is null and public._bank_recibida_pagado(i.id) = 0
     and i.grand_total = case k.grupo when 'P' then -k.importe else case i.id when '3538c391-5d9e-4cbe-a174-733d0b6c5560' then 17.54 when '98ee6e43-5910-4be8-852c-ebec0f894a98' then 199.63 else 76.44 end end;
  if v_n <> 6 then raise exception 'QBO · claros 28/12: de las 6 facturas aprobadas están como se midieron %.', v_n; end if;
  select count(*) into v_n from _oc k join public.supplier_invoice i on i.id = k.factura
   where k.grupo in ('T', 'D') and i.company_id = v_e and i.discarded_at is null and i.paid_at is null and public._bank_recibida_pagado(i.id) = 0
     and i.grand_total = case when i.id = 'b1ce24b4-722b-4620-bed3-25ecaa61165a' then 61.97 else -k.importe end
     and case when i.id = v_tique then i.status = 'aprobada' else i.status = 'en_revision' and i.journal_entry_id is null and public.conta_recibida_repetida(i.id) is null end
     and not exists (select 1 from public.journal_entry j where j.source_type = 'supplier_invoice' and j.source_id = i.id and j.status not in ('propuesto', 'borrador'));
  if v_n <> 4 then raise exception 'QBO · claros 28/12: de los 4 tiques están como se midieron %.', v_n; end if;
  if (select count(*) from public.journal_entry j where j.source_type = 'supplier_invoice' and j.source_id in (select factura from _oc where grupo in ('T', 'D'))) <> 1 then
    raise exception 'QBO · claros 28/12: los tiques no tienen una sola propuesta de asiento.';
  end if;
  if not exists (select 1 from public.supplier_invoice i where i.id = v_boston and i.company_id = v_e and i.status = 'en_revision' and i.journal_entry_id is null and i.discarded_at is null
                    and i.grand_total = 100.76 and i.tax_base_total = 83.27 and i.tax_total = 17.49 and i.reading ->> 'confianza' = 'seguro' and i.vat_non_deductible is not true
                    and public.conta_recibida_repetida(i.id) is null and public._bank_recibida_pagado(i.id) = 0
                    and not exists (select 1 from public.journal_entry j where j.source_type = 'supplier_invoice' and j.source_id = i.id)) then
    raise exception 'QBO · claros 28/12: la factura de 100,76 no está como se midió.';
  end if;
  -- El 4/658: validado, sin conciliar, 1.000,00 del banco a la cuenta de suplidos, y sin subir a ERP10. Y el 4/297, el bueno, conciliado.
  select * into v_d from public.journal_entry where id = v_doble and company_id = v_e for update;
  if v_d.id is null or v_d.status <> 'validado' or v_d.series <> 4 or v_d.number <> 658 or v_d.entry_date <> date '2026-11-06'
     or exists (select 1 from public.bank_match m where m.journal_entry_id = v_doble)
     or exists (select 1 from public.conta_erp10_envio x where x.entry_id = v_doble) or exists (select 1 from public.conta_erp10_salida_partida x where x.entry_id = v_doble)
     or exists (select 1 from public.customer_invoice_payment x where x.entry_id = v_doble) or exists (select 1 from public.supplier_invoice_payment x where x.entry_id = v_doble)
     or (select string_agg(a.code || ' ' || (l.debit - l.credit), ' · ' order by a.code) from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id = v_doble)
        is distinct from '55500024 -1000.00 · 57200000 1000.00' then
    raise exception 'QBO · claros 28/12: el asiento 4/658 no está como se midió.';
  end if;
  if not exists (select 1 from public.journal_entry j join public.journal_line l on l.entry_id = j.id join public.company_account a on a.id = l.company_account_id
                  join public.bank_match m on m.journal_entry_id = j.id and m.status = 'vivo'
                  where j.id = 'd74f27c0-3b0a-4425-ba9d-b88bae963ddd' and j.company_id = v_e and j.status = 'validado' and a.code = '52100082' and l.credit = 1000) then
    raise exception 'QBO · claros 28/12: el asiento 4/297 no está como se midió.';
  end if;

  insert into public.conta_respaldo_o8phjc_claros (id, que, antes, entry_id)
  select b.id, 'movimiento', to_jsonb(b), case when k.grupo in ('O', 'D') then k.asiento end from _oc k join public.bank_movement b on b.id = k.id
  union all select i.id, 'factura', to_jsonb(i), null from public.supplier_invoice i where i.id in (select factura from _oc)
  union all select j.id, 'asiento', to_jsonb(j) || jsonb_build_object('apuntes', (select jsonb_agg(to_jsonb(l) order by l.position) from public.journal_line l where l.entry_id = j.id),
                                                                       'decision', (select to_jsonb(d) from public.conta_banco_decision d where d.company_id = v_e and d.asiento_id = j.id)), null
    from public.journal_entry j where j.id = v_doble or (j.source_type = 'supplier_invoice' and j.source_id = v_tique);
  -- «anulado» cuenta en el libro: su contraasiento lo deja a cero.
  select sum(l.debit - l.credit) into v_saldo from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
   where j.company_id = v_e and j.status in ('validado', 'anulado') and a.code = '57200000';

  -- 1 · LA FACTURA CON IVA, a uniformes (62900010) ------------------------------------------------------------------------
  select i.id, i.invoice_number, i.invoice_date, i.tax_base_total base, i.tax_total cuota, i.grand_total total, s.name, t.id tipo_id,
         (select pr.party_id from public.party_role pr where pr.account_id = i.account_id and pr.role = 'supplier' and pr.supplier_id = i.supplier_id limit 1) tercero,
         (select a.code from public.company_account_link k join public.company_account a on a.id = k.company_account_id
           where k.company_id = v_e and k.entity = 'supplier' and k.entity_id = i.supplier_id::text and k.role = 'principal') c4
    into r
    from public.supplier_invoice i join public.supplier s on s.id = i.supplier_id
    join public.supplier_invoice_tax x on x.supplier_invoice_id = i.id and x.vat_pct = 21 and x.base = i.tax_base_total and x.vat_amount = i.tax_total
    join public.tax_rate t on t.tax_system = 'iva' and t.code like 'iva\_%' and t.rate = 21 and t.valid_to is null and t.is_system
   where i.id = v_boston;
  if r.id is null or r.c4 is distinct from '41000019' or r.tercero is null then raise exception 'QBO · claros 28/12: a la ficha del proveedor de la factura de 100,76 le falta algo.'; end if;
  v_porque := 'Factura completa a nombre de QBO: ropa de trabajo, como las anteriores de uniformes.';
  update public.supplier_invoice set status = 'aprobada', approved_at = now(), approved_by = null, approved_by_name = v_quien, updated_at = now() where id = r.id;
  v_r := public._journal_entry_proponer(v_e,
    jsonb_build_object('series', 2, 'fecha', r.invoice_date, 'concepto', format('Factura %s · %s', r.name, r.invoice_number), 'source_type', 'supplier_invoice', 'source_id', r.id,
                       'confianza', 'seguro', 'porque', v_porque, 'razones', '[]'::jsonb, 'party_id', r.tercero, 'documento', r.invoice_number),
    jsonb_build_array(
      jsonb_build_object('cuenta', '62900010', 'debe', r.base, 'haber', 0, 'comun', true, 'documento', r.invoice_number),
      jsonb_build_object('cuenta', '47200021', 'debe', r.cuota, 'haber', 0, 'comun', true, 'documento', r.invoice_number,
                         'iva', jsonb_build_object('tipo_id', r.tipo_id, 'base', r.base, 'libro', 'received', 'deducible', 'yes', 'facturas', 1)),
      jsonb_build_object('cuenta', r.c4, 'debe', 0, 'haber', r.total, 'comun', true, 'documento', r.invoice_number, 'tercero_id', r.tercero)),
    '{}'::jsonb, v_quien, null);
  perform public._journal_entry_validar((v_r ->> 'id')::uuid, v_quien);
  insert into public.document_activity (account_id, company_id, inbox_id, supplier_invoice_id, actor, actor_name, action, text)
  select i.account_id, i.company_id, i.inbox_id, i.id, 'folvy', v_quien, 'apuntada', v_porque from public.supplier_invoice i where i.id = r.id;

  -- 2 · NOVIEMBRE Y DICIEMBRE: los 10 ---------------------------------------------------------------------------------------
  for r in select k.*, i.invoice_number, s.name, c.party_id
             from _oc k left join public.supplier_invoice i on i.id = k.factura and k.grupo = 'P' left join public.supplier s on s.id = i.supplier_id
             left join public.customer_invoice c on c.id = k.factura and k.grupo = 'E'
            where k.grupo in ('E', 'R', 'P', 'T') order by k.fecha, k.id loop
    v_concepto := coalesce(r.concepto, format('Pago de la factura %s de %s', r.invoice_number, r.name));
    v_porque := case r.grupo when 'T' then 'A la ' || r.cuenta || ', con su tique; el IVA no se descuenta.' when 'R' then 'A la ' || r.cuenta || ', devuelve lo que rectifica su factura.' else v_concepto || '.' end;
    v_r := public._bank_casar_nucleo(r.id,
      case r.grupo
        when 'P' then jsonb_build_object('tipo', 'factura_recibida', 'cuenta_tercero', r.cuenta, 'concepto', v_concepto, 'metodo', case when r.importe in (-23.97, -100.76) then 'card' else 'transfer' end,
                                         'facturas', jsonb_build_array(jsonb_build_object('id', r.factura, 'importe', -r.importe)))
        when 'E' then jsonb_build_object('tipo', 'factura_emitida', 'concepto', v_concepto, 'tercero_id', r.party_id, 'lineas', jsonb_build_array(jsonb_build_object('cuenta', r.cuenta, 'importe', r.importe)),
                                         'facturas', jsonb_build_array(jsonb_build_object('id', r.factura, 'importe', r.importe)))
        else jsonb_build_object('tipo', 'cuenta', 'concepto', v_concepto, 'lineas', jsonb_build_array(jsonb_build_object('cuenta', r.cuenta, 'importe', abs(r.importe)))) end,
      'seguro', v_porque, '[]'::jsonb, 'folvy', null);
    update public.conta_respaldo_o8phjc_claros set entry_id = (v_r ->> 'asiento')::uuid where id = r.id;
  end loop;

  -- El cobro de la 2026/1/3137, también en «Facturas del mes», donde seguía «falta saber qué paga» (como la 20261203T0910).
  insert into public.conta_banco_decision (company_id, account_id, clave, decision, cliente, factura, quien, antes)
  select v_e, v_c.account_id, 'mov:b84ed489-9125-49f4-8c24-3296c167d7d0', 'paga_factura',
         (select min(k.codigo_cliente) from public.conta_cobro_cliente k where k.company_id = v_e and k.party_id = c.party_id), '1/3137', v_quien, jsonb_build_object('tanda', '20261228T2130_o8phjc')
    from public.customer_invoice c where c.id = '3b4ba58d-c922-48ba-88fd-d499e0f307cf';

  -- 3 · OCTUBRE -----------------------------------------------------------------------------------------------------------
  -- Los que ya estaban apuntados en ERP10: se enlazan, sin ningún asiento nuevo.
  for r in select * from _oc where grupo = 'O' order by fecha, id loop
    perform public._bank_casar_nucleo(r.id, jsonb_build_object('tipo', 'asiento', 'entry_id', r.asiento), 'seguro',
      'Ya estaba apuntado por el mismo importe: se enlaza, no se apunta otra vez.', '[]'::jsonb, 'folvy', null);
  end loop;
  -- El cargo de 0,55 va en el mismo asiento que el de 17,54, y un asiento se concilia una vez.
  update public.bank_movement set status = 'ignorado', ignored_reason = 'Está apuntado en el asiento 8/6911, junto con el cargo de 17,54 € del 17/10, que es el que lo lleva conciliado', updated_at = now()
   where id = '4349b778-33ab-4e25-a16a-36a1c23b4518';
  perform public._bank_log(v_c.account_id, v_e, '4349b778-33ab-4e25-a16a-36a1c23b4518'::uuid, null, null, 'ignorado', 'folvy', 'Apartado: está en el asiento 8/6911, junto con otro cargo', '{}'::jsonb);
  -- Los asientos con fecha 01/11: dos por el banco (la fianza y los 0,55) y dos que llevan a su proveedor lo que octubre dejó en otra cuenta.
  -- Los 400,00 de la fianza que faltan en la 260 salieron el 14/02/2025 como alquiler (asiento 8/755 de 2025). 2025 no se toca: vuelven a la misma cuenta, como menos gasto.
  for r in
    select x.*, i.payment_entry_id,
           (select pr.party_id from public.party_role pr where pr.account_id = i.account_id and pr.role = 'supplier' and pr.supplier_id = i.supplier_id limit 1) tercero
      from (values
        (1, 'e526d93b-878d-4313-a0a9-1c61da47e41d'::uuid, '7d02948f-0942-4d78-8fdc-8d11692e26b4'::uuid,  76.44, 'transfer', 'Devolución de la fianza del alquiler, menos la factura 4748 (30/10)',
          '[["57200000",2753.56,0],["40000044",76.44,0],["26000000",0,2430.00],["62100000",0,400.00]]'::jsonb, 'La fianza eran 2.830,00: 2.430,00 en la 260 y 400,00 apuntados como alquiler el 14/02/2025.'),
        (2, 'b951f30d-dbd1-40d1-8b5e-df603b8cc6a8', null, null, null, 'Devolución de un viaje de 0,55 (30/10)', '[["57200000",0.55,0],["62900015",0,0.55]]', 'Devuelve el cargo del 14/10: menos gasto.'),
        (3, '26b4f1a8-3839-4765-b66f-d6f7d9cadd3d', '98ee6e43-5910-4be8-852c-ebec0f894a98', 199.63, 'card', 'Registro Mercantil: factura D/2026/114909 y anuncio del BORME, pagados el 22/10',
          '[["40000002",199.63,0],["62900011",59.11,0],["55500000",0,258.74]]', 'Son de QBO: 200,00 y 58,74 del 22/10 (asientos 8/7329 y 8/7330).'),
        (4, '65057e8f-1abc-4219-bfc0-bd57696a7e0a', '3538c391-5d9e-4cbe-a174-733d0b6c5560',  17.54, 'card', 'Pago de la factura 9297, que estaba en gasto dos veces (17/10)',
          '[["40000337",17.54,0],["62900015",0,17.54]]', 'El asiento 8/6911 llevó el pago al gasto, y la factura ya lo tenía.')
      ) x(n, mov, factura, importe, metodo, concepto, apuntes, porque) left join public.supplier_invoice i on i.id = x.factura order by x.n
  loop
    if r.factura is not null and r.tercero is null then raise exception 'QBO · claros 28/12: falta la ficha del proveedor del asiento %.', r.n; end if;
    v_r := public._journal_entry_proponer(v_e,
      jsonb_strip_nulls(jsonb_build_object('fecha', date '2026-11-01', 'series', 3, 'concepto', r.concepto, 'source_type', 'manual', 'confianza', 'seguro', 'porque', r.porque, 'razones', '[]'::jsonb, 'party_id', r.tercero)),
      (select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('cuenta', a ->> 0, 'debe', (a ->> 1)::numeric, 'haber', (a ->> 2)::numeric, 'concepto', r.concepto, 'comun', true,
                                                             'tercero_id', case when a ->> 0 like '400%' then r.tercero end)) order by o)
         from jsonb_array_elements(r.apuntes) with ordinality t(a, o)),
      '{}'::jsonb, v_quien, null);
    v_id := (v_r ->> 'id')::uuid;
    perform public._journal_entry_validar(v_id, v_quien);
    if r.n <= 2 then
      v_r := public._bank_casar_nucleo(r.mov, jsonb_build_object('tipo', 'asiento', 'entry_id', v_id), 'seguro', r.porque, '[]'::jsonb, 'folvy', null);
      update public.conta_respaldo_o8phjc_claros set entry_id = v_id where id = r.mov;
    end if;
    if r.factura is not null then
      select m.id into v_match from public.bank_match m where m.movement_id = r.mov and m.status = 'vivo';
      insert into public.bank_match_item (account_id, match_id, supplier_invoice_id, amount, marked_by_bank) values (v_c.account_id, v_match, r.factura, r.importe, true);
      perform public._mark_supplier_invoice_paid_nucleo(r.factura, (select fecha from _oc where id = r.mov), r.metodo, v_quien);
      update public.supplier_invoice set payment_entry_id = v_id where id = r.factura;
    end if;
  end loop;

  -- 4 · LOS 1.000,00 REPETIDOS: lo mismo que journal_entry_anular, que solo la deja a un administrador con su sesión; el sí es de Julio (28/12). --------
  insert into public.journal_entry (account_id, company_id, fiscal_year_id, series, entry_date, concept, source_type, source_id, status, party_id, document_ref, document_date, reverses_entry_id, created_by_name)
  values (v_d.account_id, v_d.company_id, v_d.fiscal_year_id, v_d.series, v_d.entry_date, 'Anula General nº 658: el mismo ingreso del TPV ya está en el asiento 4/297', 'reversal', v_d.id,
          'borrador', v_d.party_id, v_d.document_ref, v_d.document_date, v_d.id, v_quien)
  returning id into v_id;
  insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, concept, location_id, is_common, brand_id, party_id, document_ref, document_date, channel_id)
  select account_id, company_id, v_id, position, company_account_id, credit, debit, concept, location_id, is_common, brand_id, party_id, document_ref, document_date, channel_id
    from public.journal_line where entry_id = v_d.id;
  perform public._journal_entry_validar(v_id, v_quien);
  update public.journal_entry set status = 'anulado', voided_by_entry_id = v_id, voided_at = now(), voided_by_name = v_quien, void_reason = 'El mismo ingreso del TPV ya está en el asiento 4/297'
   where id = v_d.id;
  -- Y el bueno, a la cuenta de suplidos de su cliente.
  v_r := public._journal_entry_proponer(v_e,
    jsonb_build_object('fecha', v_d.entry_date, 'series', 3, 'concepto', 'Suplido recibido por el TPV: a la cuenta de su cliente', 'source_type', 'manual', 'confianza', 'seguro',
                       'porque', 'El ingreso está en el asiento 4/297, en una cuenta de deudas sin nombre.', 'razones', '[]'::jsonb),
    jsonb_build_array(jsonb_build_object('cuenta', '52100082', 'debe', 1000, 'haber', 0, 'concepto', 'Suplido recibido por el TPV', 'comun', true),
                      jsonb_build_object('cuenta', '55500024', 'debe', 0, 'haber', 1000, 'concepto', 'Suplido recibido por el TPV', 'comun', true)),
    '{}'::jsonb, v_quien, null);
  perform public._journal_entry_validar((v_r ->> 'id')::uuid, v_quien);
  update public.conta_banco_decision set asiento_id = (v_r ->> 'id')::uuid where company_id = v_e and asiento_id = v_doble;

  -- 5 · LOS 4 TIQUES: apartados, con dónde está su gasto. La propuesta de asiento de uno se quita, como conta_factura_descartar. ---------------------
  insert into public.journal_dismissal (account_id, company_id, source_type, source_key, reason, created_by_name)
  values (v_c.account_id, v_e, 'supplier_invoice', v_tique::text, 'Ya está contabilizado con su pago', v_quien) on conflict (company_id, source_type, source_key) do update set reason = excluded.reason;
  delete from public.journal_entry where company_id = v_e and source_type = 'supplier_invoice' and source_id = v_tique and status in ('propuesto', 'borrador');
  update public.supplier_invoice i
     set status_before_discard = i.status, status = 'descartada', discarded_at = now(), discarded_by_name = v_quien, updated_at = now(),
         discard_reason = format('Ya está contabilizada con su pago del %s, sin descontar el IVA', to_char(k.fecha, 'DD/MM/YYYY'))
    from _oc k where k.factura = i.id and k.grupo in ('T', 'D');
  insert into public.document_activity (account_id, company_id, inbox_id, supplier_invoice_id, actor, actor_name, action, text, detail)
  select i.account_id, i.company_id, i.inbox_id, i.id, 'folvy', v_quien, 'descartada', i.discard_reason || '.', jsonb_build_object('antes', i.status_before_discard)
    from _oc k join public.supplier_invoice i on i.id = k.factura where k.grupo in ('T', 'D');

  -- 6 · QUÉ DOCUMENTO TIENE CADA UNO ----------------------------------------------------------------------------------------
  insert into public.conta_justificante_revision (movement_id, account_id, company_id, estado, documento, motivo, asiento, quien, el)
  select k.id, v_c.account_id, v_e, k.estado, k.documento,
         case when k.estado = 'no_lleva' then case when k.importe = 500 then 'Es un ingreso de un cliente: basta el extracto' else 'Se anula con su pareja' end end, m.journal_entry_id, v_quien, now()
    from _oc k join public.bank_match m on m.movement_id = k.id and m.status = 'vivo' where k.estado is not null;

  -- Lo que ha salido. -----------------------------------------------------------------------------------------------------
  select count(*) into v_n from _oc k join public.conta_respaldo_o8phjc_claros b on b.id = k.id join public.bank_movement x on x.id = k.id
    join public.journal_entry j on j.id = b.entry_id and j.status = 'validado' and (k.grupo in ('O', 'D', 'N') or j.entry_date = k.fecha)
    join public.bank_match m on m.movement_id = k.id and m.status = 'vivo' and m.journal_entry_id = j.id
   where x.status = 'casado' and exists (select 1 from public.journal_line l join public.company_account a on a.id = l.company_account_id
                                          where l.entry_id = j.id and a.code = '57200000' and l.debit - l.credit = k.importe);
  if v_n <> 27 then raise exception 'QBO · claros 28/12: quedan conciliados % de 27.', v_n; end if;
  -- El banco del libro: +1.433,34 de lo apuntado y −1.000,00 del ingreso repetido.
  select sum(l.debit - l.credit) - v_saldo into v_suma from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
   where j.company_id = v_e and j.status in ('validado', 'anulado') and a.code = '57200000';
  if v_suma <> 433.34 then raise exception 'QBO · claros 28/12: el saldo del libro cambia % y no 433,34.', v_suma; end if;
  select string_agg(x.code || ' ' || x.hay, ', ') into v_mal from (
    select v.code, v.saldo, (select coalesce(sum(l.debit - l.credit), 0) from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
                              where j.company_id = v_e and j.status in ('validado', 'anulado') and a.code = v.code) hay
      from (values ('43000756', 0.00), ('43000447', 0.00), ('43000780', 0.00), ('40000012', 0.00), ('41000022', 0.00), ('40000037', 0.00), ('41000019', 0.00), ('40000044', 0.00), ('40000337', 0.00),
                   ('26000000', 0.00), ('52100082', 0.00), ('55500024', -249.79), ('40000002', 610.90), ('55500000', 2488.54)) v(code, saldo)) x where x.hay <> x.saldo;
  if v_mal is not null then raise exception 'QBO · claros 28/12: hay cuentas con otro saldo del esperado: %.', v_mal; end if;
  -- El IVA nuevo es solo el de la factura.
  select coalesce(sum(l.debit - l.credit), 0) into v_iva from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
   where j.company_id = v_e and j.validated_at = now() and a.code ~ '^47[27]';
  if v_iva <> 17.49 then raise exception 'QBO · claros 28/12: el IVA que entra es % y no 17,49.', v_iva; end if;
  select count(*) filter (where i.status = 'pagada'), count(*) filter (where i.status = 'descartada') into v_n, v_suma from _oc k join public.supplier_invoice i on i.id = k.factura;
  if v_n <> 7 or v_suma <> 4 then raise exception 'QBO · claros 28/12: quedan pagadas % y apartadas %.', v_n, v_suma; end if;
  select count(*) into v_n from public.conta_justificante_revision x where x.movement_id in (select id from _oc);
  if v_n <> 22 then raise exception 'QBO · claros 28/12: dicen su documento % de 22.', v_n; end if;
  raise notice 'QBO · claros 28/12: 19 movimientos conciliados y uno apartado, 8 que ya lo estaban con su documento, 7 facturas pagadas, 4 tiques apartados y el 4/658 anulado.';
end $$;

-- Lo que esos cambios dejan para el final (disparadores aplazados), aquí: así el ensayo también lo ve.
set constraints all immediate;
