-- supabase/migrations/20261230T0130_jtwfd0_qbo_diciembre_conciliar.sql
--
-- QBO · CERRAR DICIEMBRE hasta el 24/12, el último día que hay del banco. Solo la empresa de QBO (58e574ec-…). Encargo de Julio, con el método de octubre y noviembre:
-- todo lo que se movió, contabilizado, y el saldo del banco igual al de la contabilidad. Ni nombres de personas ni NIF aquí (T11).
--
-- Qué hace:
--   1 · Veinticuatro asientos, uno por cada movimiento sin apuntar (1.276,38 en neto), y se concilia cada uno con el suyo:
--       · 11 de proveedores sin factura (Repsol Waylet y sus descuentos, HUB y 6 viajes de Uber): a anticipos de proveedores (40700000). Sin gasto ni IVA.
--       · 12 cobros sin factura, a la cuenta del cliente (o a clientes varios, si aún no tiene). Sin ingreso ni IVA. No se emite ninguna factura.
--       · 1 cobro que es de la autónoma del despacho (85,60): a su cuenta corriente (55100001).
--   2 · Cinco cobros (1.048,34) que ya estaban en los libros con su factura: se concilian con ese asiento, sin apuntar otro. La factura está por corregir y lo dice.
--   3 · Dos asientos que no tocan el banco: el recibo de Intesa del 04/12, de seguros (62500000) a la inversión (25000000), y la compra de Zara del 02/12 menos sus dos
--       devoluciones (164,70 - 27,95 - 39,95 = 96,80), de la 62900010 a gastos no deducibles (62980001), como dice el Excel del equipo.
--   4 · Qué documento le falta a cada uno de esos 29 y a otros cuatro, y tres que no lo llevan.
-- El banco a 24/12 pasa de 81.085,72 a 82.362,10, que es lo que dice el extracto.
--
-- PARA, sin tocar nada, si un movimiento, un asiento o el saldo no es lo medido el 30/12.
--
-- autorizo: 20261230T0130_jtwfd0_qbo_diciembre_conciliar.sql (el encargo de Julio, 30/12).
-- destruye: update en bank_movement (el estado de 29 movimientos, por el núcleo de conciliar), con su respaldo (conta_respaldo_jtwfd0_diciembre). No borra nada, no cambia ningún asiento que ya
--           estuviera ni ninguna factura. Nada en el camino del pedido.
-- SIN VUELTA ATRÁS, a propósito: un asiento validado no se borra, y a los minutos está en ERP10. Uno mal puesto se anula con su contraasiento.

create table if not exists public.conta_respaldo_jtwfd0_diciembre (
  id       uuid primary key,
  antes    jsonb not null,
  at       timestamptz not null default now()
);
comment on table public.conta_respaldo_jtwfd0_diciembre is
  'QBO · cerrar diciembre (30/12): cómo estaban 29 movimientos del banco antes de la 20261230T0130. Se puede borrar cuando el 4T de 2026 esté presentado.';
alter table public.conta_respaldo_jtwfd0_diciembre enable row level security;
revoke all on public.conta_respaldo_jtwfd0_diciembre from public, anon, authenticated;

select pg_advisory_xact_lock(hashtextextended('conta_traer:58e574ec-012a-4483-9f5b-3501cc023ba4', 0));

do $$
declare
  v_e       constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_banco   constant uuid := '0094f430-89a8-45b4-b115-bbae8f4cbda1';
  v_hasta   constant date := '2026-12-24';
  v_quien   constant text := 'Claude (encargo de Julio, 30/12)';
  v_c public.company; r record; v_n int; v_r jsonb; v_id uuid; v_libro numeric; v_mal text;
begin
  select * into v_c from public.company where id = v_e;
  if v_c.id is null then raise notice 'QBO · diciembre: aquí no está la empresa de QBO: nada que hacer.'; return; end if;
  if exists (select 1 from public.conta_respaldo_jtwfd0_diciembre) then raise exception 'QBO · diciembre: el respaldo ya tiene filas (¿ya aplicada?). No se toca nada.' using errcode = 'QD001'; end if;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);

  -- El importe, con el signo del banco. La cuenta, la contraria a la 57200000.
  create temp table _qd (n int primary key, mov uuid not null unique, fecha date not null, importe numeric not null, cuenta text not null, tercero uuid,
                         concepto text not null, porque text not null, documento text not null) on commit drop;
  insert into _qd (n, mov, fecha, importe, cuenta, tercero, concepto, porque, documento)
  select v.n, v.mov, v.fecha::date, v.importe, v.cuenta, v.tercero::uuid, v.concepto, v.porque, v.documento from (values
    (1, '570736d0-e611-4171-b04d-b6e147779881'::uuid, '2026-12-02', -82.00, '40700000', null, 'Repsol Waylet, pagado a falta de factura (02/12)',
        'Cargo del banco sin apuntar. Como los demás de Repsol Waylet, a anticipos de proveedores hasta la factura de Solred de enero, junto con sus descuentos.', 'Solred: falta la factura de diciembre, que llega en enero (76,72 con sus descuentos)'),
    (2, '98f19e2d-76b1-45a1-8190-844a9430ee5e', '2026-12-19', -69.07, '40700000', null, 'Repsol Waylet, pagado a falta de factura (19/12)',
        'Cargo del banco sin apuntar. Como los demás de Repsol Waylet, a anticipos de proveedores hasta la factura de Solred de enero, junto con sus descuentos.', 'Solred: falta la factura de diciembre, que llega en enero (64,78 con sus descuentos)'),
    (3, '8c122cef-0a8b-4929-a773-bdf554059c4e', '2026-12-22', 1.31, '40700000', null, 'Descuento de Repsol Waylet (22/12)',
        'Cargo del banco sin apuntar. Como los demás de Repsol Waylet, a anticipos de proveedores hasta la factura de Solred de enero, junto con sus descuentos.', 'Solred: descuento de la factura de diciembre, que falta'),
    (4, '801e2c93-b5c4-4687-97c9-fcff5e333e4e', '2026-12-22', 2.98, '40700000', null, 'Descuento de Repsol Waylet (22/12)',
        'Cargo del banco sin apuntar. Como los demás de Repsol Waylet, a anticipos de proveedores hasta la factura de Solred de enero, junto con sus descuentos.', 'Solred: descuento de la factura de diciembre, que falta'),
    (5, '48969e94-9690-4259-b915-2bece4b4951e', '2026-12-07', -40.00, '40700000', null, 'HUB, pagado a falta de factura (07/12)',
        'Cuota mensual sin su factura de diciembre. A anticipos de proveedores, sin gasto ni IVA, hasta que llegue.', 'HUB: falta la factura de la cuota de diciembre (40,00)'),
    (6, '477a153d-2752-4567-b5f6-96381ef90c30', '2026-12-19', -48.98, '40700000', null, 'Viaje de Uber, pagado a falta de factura (19/12)',
        'Viaje sin factura todavía, y Uber lo puede devolver. A anticipos de proveedores, sin gasto ni IVA, hasta que llegue la factura o la devolución.', 'Uber: falta la factura del viaje de 48,98, o su devolución'),
    (7, 'd499c91a-7b94-4ef3-a6e0-0b4fbebf6366', '2026-12-20', -17.99, '40700000', null, 'Viaje de Uber, pagado a falta de factura (20/12)',
        'Viaje sin factura todavía, y Uber lo puede devolver. A anticipos de proveedores, sin gasto ni IVA, hasta que llegue la factura o la devolución.', 'Uber: falta la factura del viaje de 17,99, o su devolución'),
    (8, 'c125064a-9083-4ce2-887d-3e25cb387454', '2026-12-21', -20.98, '40700000', null, 'Viaje de Uber, pagado a falta de factura (21/12)',
        'Viaje sin factura todavía, y Uber lo puede devolver. A anticipos de proveedores, sin gasto ni IVA, hasta que llegue la factura o la devolución.', 'Uber: falta la factura del viaje de 20,98, o su devolución'),
    (9, 'ce89aaeb-6bc0-46f2-a8be-35c535014329', '2026-12-21', -19.98, '40700000', null, 'Viaje de Uber, pagado a falta de factura (21/12)',
        'Viaje sin factura todavía, y Uber lo puede devolver. A anticipos de proveedores, sin gasto ni IVA, hasta que llegue la factura o la devolución.', 'Uber: falta la factura del viaje de 19,98, o su devolución'),
    (10, '09c76646-aa91-46b4-8e2e-3cd4628ca415', '2026-12-22', -20.99, '40700000', null, 'Viaje de Uber, pagado a falta de factura (22/12)',
        'Viaje sin factura todavía, y Uber lo puede devolver. A anticipos de proveedores, sin gasto ni IVA, hasta que llegue la factura o la devolución.', 'Uber: falta la factura del viaje de 20,99, o su devolución'),
    (11, 'd02202f0-5a69-489a-bc9c-57f4d325a2d2', '2026-12-22', -13.99, '40700000', null, 'Viaje de Uber, pagado a falta de factura (22/12)',
        'Viaje sin factura todavía, y Uber lo puede devolver. A anticipos de proveedores, sin gasto ni IVA, hasta que llegue la factura o la devolución.', 'Uber: falta la factura del viaje de 13,99, o su devolución'),
    (12, '7b1f61da-8a92-4eba-89eb-6f80f14dbab4', '2026-12-02', 85.60, '55100001', null, 'Cobro de un recibo de la autónoma del despacho (02/12)',
        'Lo pagó en el banco de QBO una clienta de la autónoma del despacho: no es ingreso de QBO. A su cuenta corriente, como los otros cobros así.', 'Recibo de septiembre de la autónoma del despacho y su recargo: falta saber de qué son 20,00'),
    (13, 'e4dcdb2a-73b7-4545-a2ef-b3f439222d72', '2026-12-10', 121.00, '43000504', '242fcf06-2b5d-41ea-b076-f20108836115', 'Pagos con tarjeta del 09/12, sin factura',
        'Cobro del banco sin factura todavía, de quien aún no tiene cuenta propia. A clientes varios, sin ingreso ni IVA: los llevará la factura cuando se emita.', 'Pagos con tarjeta del 09/12 (96,80 y 24,20): falta facturarlos'),
    (14, 'f28d9a5f-e6c0-4629-bb82-ff6309520946', '2026-12-10', 170.00, '43000542', '69d555fa-a0b3-4858-86f8-9c485c15713d', 'Cobro de dos declaraciones de la renta, sin factura (10/12)',
        'Cobro del banco sin factura todavía. A la cuenta del cliente, sin ingreso ni IVA: los llevará la factura cuando se emita.', 'Rentas de 2023 y 2025 (170,00): falta la factura, a nombre de la persona'),
    (15, 'a52991b1-d353-4fe9-ac16-650b3002c94a', '2026-12-14', 161.00, '43000504', '242fcf06-2b5d-41ea-b076-f20108836115', 'Cobro de dos recibos devueltos de diciembre, sin factura (14/12)',
        'Cobro del banco sin factura todavía, de quien aún no tiene cuenta propia. A clientes varios, sin ingreso ni IVA: los llevará la factura cuando se emita.', 'Regularización de autónomo y vigilancia (161,00): falta la factura'),
    (16, 'b29053d1-7b6e-4a7f-b024-48cf370618d2', '2026-12-15', 41.00, '43000712', '01cad2f5-5265-4838-807b-8c0c757be629', 'Cobro de un saldo reclamado, sin factura (15/12)',
        'Cobro del banco sin factura todavía. A la cuenta del cliente, sin ingreso ni IVA: los llevará la factura cuando se emita.', 'Saldo reclamado el 12/12 (41,00): falta saber de qué es y su factura'),
    (17, 'd13de5e7-ba39-40bc-8c05-7bb53a8789fc', '2026-12-17', 48.00, '43000504', '242fcf06-2b5d-41ea-b076-f20108836115', 'Cobro de un alta de autónomo, sin factura (17/12)',
        'Cobro del banco sin factura todavía, de quien aún no tiene cuenta propia. A clientes varios, sin ingreso ni IVA: los llevará la factura cuando se emita.', 'Alta de autónomo, presupuesto de 48,40: falta la factura'),
    (18, 'a579fb9e-5c71-450a-82fc-29aea97c499c', '2026-12-17', 135.10, '43000300', 'da90c736-9180-4444-8e2c-b2d7e379917d', 'Cobro de la gestoría de noviembre y su recargo, sin factura (17/12)',
        'Cobro del banco sin factura todavía. A la cuenta del cliente, sin ingreso ni IVA: los llevará la factura cuando se emita.', 'Gestoría de noviembre y recargo (135,10): falta la factura'),
    (19, '4a564fa1-f510-4a2b-841b-2283ba671bb8', '2026-12-17', 471.32, '43000049', 'dcb22a74-a8cd-487a-a5ee-ced5f0ed7542', 'Cobro de recibos, recargos, notaría y gestión, sin factura (17/12)',
        'Cobro del banco sin factura todavía. A la cuenta del cliente, sin ingreso ni IVA: los llevará la factura cuando se emita.', 'Recibos de diciembre, recargos y gestión (322,60) y notaría (148,72): falta la factura'),
    (20, '838d776c-b965-4d7a-8a1b-16c547641b39', '2026-12-18', 22.15, '43000470', '3f1d2c1e-ce96-4140-9a82-58ed0e93089e', 'Cobro de una baja de autónomo, sin factura (18/12)',
        'Cobro del banco sin factura todavía. A la cuenta del cliente, sin ingreso ni IVA: los llevará la factura cuando se emita.', 'Baja de autónomo (18,15) y un recargo de 4,00 ya pagado: falta la factura'),
    (21, '9b5908dd-16f0-4281-ae3c-e261857fdf4d', '2026-12-19', 48.40, '43000701', '34ea56b3-f258-44dc-a478-b026ab6d14e9', 'Cobro de un cambio de tramo de autónomo, sin factura (19/12)',
        'Cobro del banco sin factura todavía. A la cuenta del cliente, sin ingreso ni IVA: los llevará la factura cuando se emita.', 'Cambio de tramo de autónomo (48,40): falta la factura'),
    (22, '748678f1-db46-4ef8-94f1-a85e4843aea6', '2026-12-21', 60.50, '43000186', '76865927-c107-4290-8f37-28f17f50d840', 'Cobro de las declaraciones anuales, sin factura (21/12)',
        'Cobro del banco sin factura todavía. A la cuenta del cliente, sin ingreso ni IVA: los llevará la factura cuando se emita.', 'Declaraciones anuales (60,50): falta la factura'),
    (23, '34f74814-7477-4a0e-99de-e158e911394a', '2026-12-21', 60.50, '43000501', '59861496-51bf-4664-b304-32d13847a613', 'Cobro de las declaraciones anuales, sin factura (21/12)',
        'Cobro del banco sin factura todavía. A la cuenta del cliente, sin ingreso ni IVA: los llevará la factura cuando se emita.', 'Declaraciones anuales (60,50): falta la factura'),
    (24, 'd710e659-da1c-4a89-a8e1-340050809808', '2026-12-22', 181.50, '43000961', 'e042b746-bacd-4174-949e-0f4cf0c7e95c', 'Cobro repetido de la declaración del 3T (22/12)',
        'Ya lo había cobrado GoCardless el 22/10. A la cuenta del cliente hasta que se devuelva o se compense.', 'Cobro repetido de la 2026/1/3144 (181,50): falta devolverlo o compensarlo')
  ) v(n, mov, fecha, importe, cuenta, tercero, concepto, porque, documento);

  create temp table _qd_en (mov uuid primary key, asiento uuid not null unique, importe numeric not null, documento text not null) on commit drop;
  insert into _qd_en values
    ('c08eacb5-9b7f-4b73-bde6-cd60c7b79e47', 'f56f52c8-c157-424b-bc69-ad495b7fcf98', 15.00,
        'Baja de autónomo (15,00): la 2026/1/3120 se hizo a otra persona; falta corregirla'),
    ('6319e4d0-ad26-4a6a-940f-2b9a63a312d9', 'ce5fb07e-ab34-432f-85af-74e3c0f30f4a', 29.22,
        'Devolución de Repsol (29,22): la 2026/1/3126 se hizo a un cliente por error; falta corregirla y el abono de Repsol'),
    ('9be893bc-6b8f-41a3-b370-ca3c206e78be', '1c9316ef-ea15-4430-bbc1-17d7e2cab8c9', 125.03,
        'Comisión de seguros (125,03): la 2026/1/3127 se hizo a un cliente por error; falta corregirla'),
    ('5edd3a16-edbe-402f-848e-f39eb240db27', 'e6969f46-df8a-43ab-ac3b-163a5ca5cbc3', 667.00,
        'Pago a cuenta de una deuda (667,00): la 2026/1/3130 se hizo a otra clienta; falta corregirla'),
    ('8e4faa3b-5941-4827-8b71-54acb4a42134', '5af432ee-cd5f-4183-a1ff-cb91c4273420', 212.09,
        'Cobro repetido (212,09), en la 2026/1/3134: falta devolverlo o compensarlo');

  create temp table _qd_doc (mov uuid primary key, estado text not null, documento text not null) on commit drop;
  insert into _qd_doc values
    ('cc28338a-2dfe-4962-9956-47bdc4706abf', 'falta', 'Solred: descuento de la factura de diciembre, que falta'),
    ('e62f38ad-bbf0-473e-b155-b067cc902f66', 'falta', 'Solred: descuento de la factura de diciembre, que falta'),
    ('bc4a579d-5e21-4353-80bf-5199fb90e01c', 'falta', 'Modelo 202 de diciembre: falta el justificante de la presentación'),
    ('ac78c82e-febf-494a-aecc-3677470ded68', 'falta', 'Nómina de diciembre: está el justificante de la transferencia; falta la nómina'),
    ('9ae909ad-4e19-448b-b13c-175699668112', 'no_lleva', 'Ninguno: es una inversión mensual'),
    ('36b5323b-7d95-4328-b662-ccf3998e410e', 'no_lleva', 'Ninguno: es la cuota del TPV que cobra el banco'),
    ('5b659a8a-3c35-4110-b721-c13b003c924f', 'no_lleva', 'Ninguno: es una bonificación del banco');
  insert into _qd_doc select mov, 'falta', documento from _qd union all select mov, 'falta', documento from _qd_en;

  -- LA GUARDA: lo medido el 30/12. --------------------------------------------------------------------------------------------
  perform 1 from public.bank_movement b where b.id in (select mov from _qd union select mov from _qd_en) order by b.id for update;
  select count(*) into v_n from (select mov, importe, fecha from _qd union all select mov, importe, null from _qd_en) k
    join public.bank_movement b on b.id = k.mov and b.company_id = v_e and b.treasury_account_id = v_banco and b.op_date = coalesce(k.fecha, b.op_date) and b.amount = k.importe
     and b.status in ('por_aclarar', 'propuesto') and not exists (select 1 from public.bank_match m where m.movement_id = b.id and m.status = 'vivo');
  if v_n <> 29 then raise exception 'QBO · diciembre: de los 29 movimientos sin conciliar, % están como se midieron.', v_n using errcode = 'QD002'; end if;
  select count(*) into v_n from public.bank_movement b where b.company_id = v_e and b.treasury_account_id = v_banco and b.op_date between date '2026-12-01' and v_hasta
     and b.status not in ('casado', 'ignorado') and b.id not in (select mov from _qd union select mov from _qd_en);
  if v_n <> 0 then raise exception 'QBO · diciembre: hay % movimientos más sin conciliar.', v_n using errcode = 'QD003'; end if;
  select count(*) into v_n from _qd_en k join public.bank_movement b on b.id = k.mov
    join public.journal_entry j on j.id = k.asiento and j.company_id = v_e and j.status = 'validado' and j.source_type = 'customer_payment' and j.entry_date = b.op_date
   where (select sum(l.debit - l.credit) from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id = j.id and a.code = '57200000') = k.importe
     and not exists (select 1 from public.bank_match m where m.journal_entry_id = j.id and m.status = 'vivo');
  if v_n <> 5 then raise exception 'QBO · diciembre: de los 5 cobros ya apuntados, % están como se midieron.', v_n using errcode = 'QD004'; end if;
  -- Los 24: nadie los ha apuntado ya, ni a mano ni desde ERP10.
  select string_agg(k.concepto, ' · ') into v_mal from _qd k where exists (
    select 1 from public.journal_line l join public.journal_entry j on j.id = l.entry_id and j.status = 'validado' and j.company_id = v_e join public.company_account a on a.id = l.company_account_id
     where a.code = '57200000' and l.debit - l.credit = k.importe and j.entry_date between k.fecha - 10 and k.fecha + 30
       and not exists (select 1 from public.bank_match m where m.journal_entry_id = j.id and m.status = 'vivo'));
  if v_mal is not null then raise exception 'QBO · diciembre: puede que ya estén apuntados: %.', v_mal using errcode = 'QD005'; end if;
  -- Los cuatro asientos que se corrigen, en la cuenta que se midió, y sin corregir ya.
  select count(*) into v_n from (values ('883d5cc2-8768-4a8b-af8e-5ed2d446ce15'::uuid, '62500000', 150.00), ('e6c7cd5e-7ca4-447c-8a90-7385f555f767', '62900010', 164.70),
      ('aa87c0dc-d980-4e90-9b6c-0ed24a9d280c', '62900010', -27.95), ('cd49e5e7-e75e-494c-b559-265dde097ed9', '62900010', -39.95)) k(id, cuenta, importe)
    join public.journal_entry j on j.id = k.id and j.company_id = v_e and j.status = 'validado'
   where (select sum(l.debit - l.credit) from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id = j.id and a.code = k.cuenta) = k.importe;
  if v_n <> 4 or (select coalesce(sum(l.debit - l.credit), 0) from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
        where j.company_id = v_e and j.status in ('validado', 'anulado') and a.code in ('25000000', '62980001') and j.entry_date between date '2026-12-01' and v_hasta) <> 0 then
    raise exception 'QBO · diciembre: Intesa o Zara no están como se midieron.' using errcode = 'QD006'; end if;
  select coalesce(sum(l.debit - l.credit), 0) into v_libro from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
   where j.company_id = v_e and j.status in ('validado', 'anulado') and a.code = '57200000' and j.entry_date <= v_hasta;
  if v_libro <> 81085.72 then raise exception 'QBO · diciembre: el banco a 24/12 da % y se midió 81.085,72.', v_libro using errcode = 'QD007'; end if;
  select count(*) into v_n from _qd_doc d join public.bank_movement b on b.id = d.mov and b.company_id = v_e
   where not exists (select 1 from public.conta_justificante_revision x where x.movement_id = b.id);
  if v_n <> 36 then raise exception 'QBO · diciembre: de los 36 movimientos sin revisar, % están como se midieron.', v_n using errcode = 'QD008'; end if;

  insert into public.conta_respaldo_jtwfd0_diciembre (id, antes) select b.id, to_jsonb(b) from public.bank_movement b where b.id in (select mov from _qd union select mov from _qd_en);

  -- 1 · LOS 24 ASIENTOS, cada uno con su movimiento ----------------------------------------------------------------------------
  for r in select * from _qd order by fecha, n loop
    v_r := public._journal_entry_proponer(v_e,
      jsonb_build_object('fecha', r.fecha, 'series', 3, 'concepto', r.concepto, 'source_type', 'manual', 'confianza', 'seguro', 'porque', r.porque, 'razones', '[]'::jsonb),
      jsonb_build_array(jsonb_build_object('cuenta', '57200000', 'debe', greatest(r.importe, 0), 'haber', greatest(-r.importe, 0), 'concepto', r.concepto, 'comun', true),
                        jsonb_build_object('cuenta', r.cuenta, 'debe', greatest(-r.importe, 0), 'haber', greatest(r.importe, 0), 'concepto', r.concepto, 'comun', true, 'tercero_id', r.tercero)),
      '{}'::jsonb, v_quien, null);
    v_id := (v_r ->> 'id')::uuid;
    perform public._journal_entry_validar(v_id, v_quien);
    if not exists (select 1 from public.journal_entry j where j.id = v_id and j.status = 'validado' and j.entry_date = r.fecha) then
      raise exception 'QBO · diciembre: el asiento % no queda validado en su fecha.', r.n using errcode = 'QD009'; end if;
    perform public._bank_casar_nucleo(r.mov, jsonb_build_object('tipo', 'asiento', 'entry_id', v_id), 'seguro', r.porque, '[]'::jsonb, 'folvy', null);
  end loop;

  -- 2 · LOS CINCO YA APUNTADOS --------------------------------------------------------------------------------------------------
  for r in select * from _qd_en order by mov loop
    perform public._bank_casar_nucleo(r.mov, jsonb_build_object('tipo', 'asiento', 'entry_id', r.asiento), 'seguro',
      'El cobro ya estaba en los libros con su factura. La factura está por corregir.', '[]'::jsonb, 'folvy', null);
  end loop;

  -- 3 · LOS DOS QUE NO TOCAN EL BANCO -------------------------------------------------------------------------------------------
  for r in select * from (values
      (date '2026-12-04', 150.00, '25000000', '62500000', 'Intesa Sanpaolo: de seguros a inversión (04/12)',
       'El recibo mensual de Intesa es una inversión, a la 25000000, como en los meses anteriores. El de diciembre se había apuntado como seguro. No cambia el banco ni el IVA.'),
      (date '2026-12-18', 96.80, '62980001', '62900010', 'Zara: gasto sin factura, no deducible (diciembre)',
       'La compra del 02/12 (164,70) menos sus devoluciones del 11/12 (27,95) y del 18/12 (39,95). El equipo de QBO la marca como gasto no deducible. No cambia el banco ni el IVA.')
    ) z(fecha, importe, debe, haber, concepto, porque) order by fecha loop
    v_r := public._journal_entry_proponer(v_e,
      jsonb_build_object('fecha', r.fecha, 'series', 3, 'concepto', r.concepto, 'source_type', 'manual', 'confianza', 'seguro', 'porque', r.porque, 'razones', '[]'::jsonb),
      jsonb_build_array(jsonb_build_object('cuenta', r.debe, 'debe', r.importe, 'haber', 0, 'concepto', r.concepto, 'comun', true),
                        jsonb_build_object('cuenta', r.haber, 'debe', 0, 'haber', r.importe, 'concepto', r.concepto, 'comun', true)),
      '{}'::jsonb, v_quien, null);
    v_id := (v_r ->> 'id')::uuid;
    perform public._journal_entry_validar(v_id, v_quien);
    if not exists (select 1 from public.journal_entry j where j.id = v_id and j.status = 'validado' and j.entry_date = r.fecha) then
      raise exception 'QBO · diciembre: la corrección del % no queda validada en su fecha.', r.fecha using errcode = 'QD010'; end if;
  end loop;

  -- 4 · QUÉ DOCUMENTO FALTA -----------------------------------------------------------------------------------------------------
  insert into public.conta_justificante_revision (movement_id, account_id, company_id, estado, documento, motivo, asiento, quien, el)
  select d.mov, v_c.account_id, v_e, d.estado, d.documento, case when d.estado = 'no_lleva' then 'Movimiento del banco o inversión de todos los meses: no lleva factura' end, m.journal_entry_id, v_quien, now() from _qd_doc d join public.bank_match m on m.movement_id = d.mov and m.status = 'vivo';

  -- Lo que ha salido. ----------------------------------------------------------------------------------------------------------
  select count(*) into v_n from public.bank_movement b where b.company_id = v_e and b.treasury_account_id = v_banco and b.op_date between date '2026-12-01' and v_hasta and b.status not in ('casado', 'ignorado');
  if v_n <> 0 then raise exception 'QBO · diciembre: quedan % movimientos sin conciliar.', v_n using errcode = 'QD011'; end if;
  select count(*) into v_n from _qd_doc d join public.conta_justificante_revision x on x.movement_id = d.mov and x.estado = d.estado and x.quien = v_quien;
  if v_n <> 36 then raise exception 'QBO · diciembre: dicen su documento % de 36.', v_n using errcode = 'QD012'; end if;
  select string_agg(q.code || ' ' || q.s, ' · ' order by q.code) into v_mal from (
    select a.code, sum(l.debit - l.credit) s from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
     where j.company_id = v_e and j.status in ('validado', 'anulado') and ((a.code = '57200000' and j.entry_date <= v_hasta)
        or (a.code in ('25000000', '62980001', '62500000', '62900010') and j.validated_by_name = v_quien)) group by a.code) q;
  if v_mal is distinct from '25000000 150.00 · 57200000 82362.10 · 62500000 -150.00 · 62900010 -96.80 · 62980001 96.80' then
    raise exception 'QBO · diciembre: queda % y tenía que dar 82.362,10 en el banco a 24/12.', v_mal using errcode = 'QD013'; end if;
  raise notice 'QBO · diciembre: 26 asientos y 29 movimientos conciliados. Banco a 24/12, 82.362,10.';
end $$;

-- Lo que esos cambios dejan para el final (disparadores aplazados), aquí: así el ensayo también lo ve.
set constraints all immediate;
