-- supabase/migrations/20261229T2230_fhf4xd_qbo_noviembre_conciliar.sql
--
-- QBO · CERRAR NOVIEMBRE: lo que falta por apuntar y por conciliar del banco. Solo la empresa de QBO (58e574ec-…). Encargo de Julio, 29/12 («ok, pues a por noviembre»), con
-- el método de octubre: todo lo que se movió, contabilizado, y a 30/11 el saldo del banco igual al de la contabilidad. Ni nombres de personas ni NIF aquí (T11).
--
-- Qué hace:
--   1 · Cuatro asientos, uno por cada cargo del banco sin apuntar (593,14), y se concilia cada uno con el suyo:
--       · 03/11 355,82, 11/11 94,96 y 13/11 117,96: tres pagos a proveedores cuya factura no ha llegado, a anticipos de proveedores (40700000), que es la cuenta que QBO
--         usa para lo pagado a falta de factura. Sin gasto ni IVA: los llevará la factura.
--       · 11/11 24,40: devolución a un cliente de un cobro indebido, a su cuenta. No se emite ningún abono.
--   2 · Dos asientos que no tocan el banco:
--       · 04/11 150,00: el recibo de Intesa, de seguros (62500000) a la inversión (25000000), como de enero a octubre.
--       · 18/11 0,61: el viaje se cobró por 18,97 y su factura es de 19,58. La diferencia, a la 62900015, y la factura queda pagada.
--   3 · Qué documento le falta a ocho movimientos del mes.
-- El banco a 30/11 pasa de 70.372,16 a 69.779,02, que es lo que dice el extracto.
--
-- PARA, sin tocar nada, si un movimiento, un asiento o el saldo no es lo medido el 29/12.
--
-- autorizo: 20261229T2230_fhf4xd_qbo_noviembre_conciliar.sql (el encargo de Julio, 29/12).
-- destruye: update en bank_movement (el estado de 4 movimientos, por el núcleo de conciliar) y en supplier_invoice (una factura de 19,58 pasa a pagada). Con su respaldo
--           (conta_respaldo_fhf4xd_noviembre). No borra nada, no cambia ningún asiento que ya estuviera. Nada en el camino del pedido.
-- SIN VUELTA ATRÁS, a propósito: un asiento validado no se borra, y a los minutos está en ERP10. Uno mal puesto se anula con su contraasiento.

create table if not exists public.conta_respaldo_fhf4xd_noviembre (
  id       uuid primary key,
  que      text not null,
  antes    jsonb not null,
  at       timestamptz not null default now()
);
comment on table public.conta_respaldo_fhf4xd_noviembre is
  'QBO · cerrar noviembre (29/12): cómo estaban 8 movimientos del banco y una factura antes de la 20261229T2230. Se puede borrar cuando el 4T de 2026 esté presentado.';
alter table public.conta_respaldo_fhf4xd_noviembre enable row level security;
revoke all on public.conta_respaldo_fhf4xd_noviembre from public, anon, authenticated;

select pg_advisory_xact_lock(hashtextextended('conta_traer:58e574ec-012a-4483-9f5b-3501cc023ba4', 0));

do $$
declare
  v_e       constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_banco   constant uuid := '0094f430-89a8-45b4-b115-bbae8f4cbda1';
  v_viaje   constant uuid := 'b92b5d31-444a-46ce-8be1-b1f578048e8b';   -- la factura de 19,58
  v_intesa  constant uuid := '82457afe-c22a-4482-8a94-e451ed754342';   -- el asiento de los 150,00
  v_quien   constant text := 'Claude (encargo de Julio, 29/12)';
  v_c public.company; r record; v_n int; v_r jsonb; v_id uuid; v_libro numeric; v_mal text;
begin
  select * into v_c from public.company where id = v_e;
  if v_c.id is null then raise notice 'QBO · noviembre: aquí no está la empresa de QBO: nada que hacer.'; return; end if;
  if exists (select 1 from public.conta_respaldo_fhf4xd_noviembre) then raise exception 'QBO · noviembre: el respaldo ya tiene filas (¿ya aplicada?). No se toca nada.' using errcode = 'NV001'; end if;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);

  create temp table _nv (n int primary key, mov uuid, fecha date not null, importe numeric not null, debe text not null, haber text not null, tercero uuid,
                         concepto text not null, porque text not null) on commit drop;
  insert into _nv values
    (1, '47873d02-f221-495b-9b38-6137e23b50ea', '2026-11-03', 355.82, '40700000', '57200000', null, 'Legálitas, pagado a falta de factura (03/11)',
        'Cargo del banco sin apuntar. Lo que hay es el recibo del banco, no la factura: a anticipos de proveedores, sin gasto ni IVA, hasta que llegue.'),
    (2, '66dee2e9-a19a-45f7-8291-0709aa8400b3', '2026-11-11', 24.40, '43000167', '57200000', 'd710f449-0b81-4689-a953-afd05ee63003', 'Devolución de un cobro indebido (11/11)',
        'Se devolvió por el banco un cobro del 04/11 (24,20, y 0,20 de más). A la cuenta del cliente, hasta que se decida su abono.'),
    (3, '9048c72b-645d-4cb5-b5e3-d585c0b33b8a', '2026-11-11', 94.96, '40700000', '57200000', null, 'Repsol Waylet, pagado a falta de factura (11/11)',
        'Cargo del banco sin apuntar. Como los demás de Repsol Waylet, a anticipos de proveedores hasta la factura de Solred del mes, junto con sus dos descuentos (1,90 y 3,77).'),
    (4, '05685160-c021-4e77-a498-d331582a900e', '2026-11-13', 117.96, '40700000', '57200000', null, 'National Pen, pagado a falta de factura (13/11)',
        'Cargo del banco sin apuntar. Lo que hay es el pedido, no la factura: a anticipos de proveedores, sin gasto ni IVA, hasta que llegue.'),
    (5, null, '2026-11-04', 150.00, '25000000', '62500000', null, 'Intesa Sanpaolo: de seguros a inversión (04/11)',
        'El recibo mensual de Intesa es una inversión, a la 25000000, como en los meses anteriores. El de noviembre se había apuntado como seguro. No cambia el banco ni el IVA.'),
    (6, null, '2026-11-18', 0.61, '40000091', '62900015', 'db5b2b1a-bf7d-4015-877e-8bfe671965d4', 'Viaje del 18/11: cobraron 0,61 menos que la factura',
        'La factura es de 19,58 y el cargo del banco, de 18,97. La diferencia, a menos gasto, y la factura queda pagada.');

  -- LA GUARDA: lo medido el 29/12. --------------------------------------------------------------------------------------------
  perform 1 from public.bank_movement b where b.id in (select mov from _nv) order by b.id for update;
  select count(*) into v_n from _nv k join public.bank_movement b on b.id = k.mov and b.company_id = v_e and b.treasury_account_id = v_banco and b.op_date = k.fecha and b.amount = -k.importe
     and b.status = 'por_aclarar' and not exists (select 1 from public.bank_match m where m.movement_id = b.id and m.status = 'vivo');
  if v_n <> 4 then raise exception 'QBO · noviembre: de los 4 movimientos sin apuntar, % están como se midieron.', v_n using errcode = 'NV002'; end if;
  select count(*) into v_n from public.bank_movement b where b.company_id = v_e and b.treasury_account_id = v_banco and b.op_date between date '2026-11-01' and date '2026-11-30'
     and b.status not in ('casado', 'ignorado') and b.id not in (select mov from _nv where mov is not null);
  if v_n <> 0 then raise exception 'QBO · noviembre: hay % movimientos más sin conciliar.', v_n using errcode = 'NV003'; end if;
  -- Nadie los ha apuntado a mano: ningún asiento de esos días saca del banco ese importe, suelto.
  select string_agg(k.concepto, ' · ') into v_mal from _nv k where k.mov is not null and exists (
    select 1 from public.journal_line l join public.journal_entry j on j.id = l.entry_id and j.status = 'validado' and j.company_id = v_e join public.company_account a on a.id = l.company_account_id
     where a.code = '57200000' and l.credit = k.importe and j.entry_date between k.fecha - 10 and k.fecha + 30
       and not exists (select 1 from public.bank_match m where m.journal_entry_id = j.id and m.status = 'vivo'));
  if v_mal is not null then raise exception 'QBO · noviembre: puede que ya estén apuntados: %.', v_mal using errcode = 'NV004'; end if;
  if (select string_agg(a.code || ' ' || (l.debit - l.credit), ' · ' order by a.code) from public.journal_line l join public.company_account a on a.id = l.company_account_id
        join public.journal_entry j on j.id = l.entry_id and j.status = 'validado' and j.company_id = v_e where l.entry_id = v_intesa) is distinct from '57200000 -150.00 · 62500000 150.00' then
    raise exception 'QBO · noviembre: el recibo de Intesa no está como se midió.' using errcode = 'NV005'; end if;
  perform 1 from public.supplier_invoice i where i.id = v_viaje for update;
  if not exists (select 1 from public.supplier_invoice i where i.id = v_viaje and i.company_id = v_e and i.grand_total = 19.58 and i.status = 'aprobada' and i.paid_at is null
                    and public._bank_recibida_pagado(i.id) = 18.97)
     or (select sum(l.debit - l.credit) from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
          where j.company_id = v_e and j.status in ('validado', 'anulado') and a.code = '40000091' and j.entry_date <= date '2026-11-30') is distinct from -0.61 then
    raise exception 'QBO · noviembre: la factura de 19,58 o su proveedor no están como se midieron.' using errcode = 'NV006'; end if;
  select coalesce(sum(l.debit - l.credit), 0) into v_libro from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
   where j.company_id = v_e and j.status in ('validado', 'anulado') and a.code = '57200000' and j.entry_date <= date '2026-11-30';
  if v_libro <> 70372.16 then raise exception 'QBO · noviembre: el banco a 30/11 da % y se midió 70.372,16.', v_libro using errcode = 'NV007'; end if;

  -- 3 · QUÉ DOCUMENTO FALTA: los cuatro de arriba y otros cuatro, ya conciliados. ------------------------------------------------
  create temp table _nv_doc (mov uuid primary key, documento text not null) on commit drop;
  insert into _nv_doc values
    ('47873d02-f221-495b-9b38-6137e23b50ea', 'Legálitas: falta la factura LNPP0007817 (lo que hay es el recibo del banco)'),
    ('66dee2e9-a19a-45f7-8291-0709aa8400b3', 'Devolución de un cobro indebido: falta decidir el abono de 24,20 de la factura 2026/1/2775'),
    ('9048c72b-645d-4cb5-b5e3-d585c0b33b8a', 'Solred: falta la factura de noviembre (89,29, con sus descuentos)'),
    ('0d18faf6-fdc0-4f8d-b9f9-3efa233687df', 'Solred: descuento de la factura de noviembre, que falta'),
    ('d3208a53-1da2-4d2d-8bc3-cef2ab8d4633', 'Solred: descuento de la factura de noviembre, que falta'),
    ('05685160-c021-4e77-a498-d331582a900e', 'National Pen: falta la factura (lo que hay es el pedido)'),
    ('e005bc06-302a-4b58-9421-227f0c476393', 'Intesa Sanpaolo: falta el recibo de noviembre'),
    ('91912bd7-f579-4ed7-a9fe-868d92c057fe', 'Dos citas de 96,80 pagadas con tarjeta el 25/11: falta facturarlas');
  select count(*) into v_n from _nv_doc d join public.bank_movement b on b.id = d.mov and b.company_id = v_e
     and (b.status = 'casado' or d.mov in (select mov from _nv where mov is not null))
     and not exists (select 1 from public.conta_justificante_revision x where x.movement_id = b.id);
  if v_n <> 8 then raise exception 'QBO · noviembre: de los 8 movimientos sin documento, % están como se midieron.', v_n using errcode = 'NV008'; end if;

  insert into public.conta_respaldo_fhf4xd_noviembre (id, que, antes) select b.id, 'movimiento', to_jsonb(b) from public.bank_movement b where b.id in (select mov from _nv_doc);
  insert into public.conta_respaldo_fhf4xd_noviembre (id, que, antes) select i.id, 'factura', to_jsonb(i) from public.supplier_invoice i where i.id = v_viaje;

  -- 1 y 2 · LOS SEIS ASIENTOS --------------------------------------------------------------------------------------------------
  for r in select * from _nv order by fecha, n loop
    v_r := public._journal_entry_proponer(v_e,
      jsonb_build_object('fecha', r.fecha, 'series', 3, 'concepto', r.concepto, 'source_type', 'manual', 'confianza', 'seguro', 'porque', r.porque, 'razones', '[]'::jsonb),
      jsonb_build_array(jsonb_build_object('cuenta', r.debe, 'debe', r.importe, 'haber', 0, 'concepto', r.concepto, 'comun', true, 'tercero_id', r.tercero),
                        jsonb_build_object('cuenta', r.haber, 'debe', 0, 'haber', r.importe, 'concepto', r.concepto, 'comun', true)),
      '{}'::jsonb, v_quien, null);
    v_id := (v_r ->> 'id')::uuid;
    perform public._journal_entry_validar(v_id, v_quien);
    if not exists (select 1 from public.journal_entry j where j.id = v_id and j.status = 'validado' and j.entry_date = r.fecha) then
      raise exception 'QBO · noviembre: el asiento % no queda validado en su fecha.', r.n using errcode = 'NV009'; end if;
    if r.mov is not null then
      perform public._bank_casar_nucleo(r.mov, jsonb_build_object('tipo', 'asiento', 'entry_id', v_id), 'seguro', r.porque, '[]'::jsonb, 'folvy', null);
    end if;
    if r.n = 6 then
      insert into public.supplier_invoice_payment (account_id, company_id, invoice_id, paid_on, amount, method, note, entry_id, created_by_name)
      values (v_c.account_id, v_e, v_viaje, r.fecha, r.importe, null, 'Cobraron 0,61 menos que la factura', v_id, v_quien);
      update public.supplier_invoice set status = 'pagada', paid_at = r.fecha where id = v_viaje;
    end if;
  end loop;

  insert into public.conta_justificante_revision (movement_id, account_id, company_id, estado, documento, asiento, quien, el)
  select d.mov, v_c.account_id, v_e, 'falta', d.documento, m.journal_entry_id, v_quien, now() from _nv_doc d join public.bank_match m on m.movement_id = d.mov and m.status = 'vivo';

  -- Lo que ha salido. ----------------------------------------------------------------------------------------------------------
  select count(*) into v_n from public.bank_movement b where b.company_id = v_e and b.treasury_account_id = v_banco and b.op_date between date '2026-11-01' and date '2026-11-30' and b.status not in ('casado', 'ignorado');
  if v_n <> 0 then raise exception 'QBO · noviembre: quedan % movimientos sin conciliar.', v_n using errcode = 'NV010'; end if;
  select count(*) into v_n from _nv_doc d join public.conta_justificante_revision x on x.movement_id = d.mov and x.estado = 'falta' and x.quien = v_quien;
  if v_n <> 8 then raise exception 'QBO · noviembre: dicen qué documento les falta % de 8.', v_n using errcode = 'NV011'; end if;
  select string_agg(q.code || ' ' || q.s, ' · ' order by q.code) into v_mal from (
    select a.code, sum(l.debit - l.credit) s from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
     where j.company_id = v_e and j.status in ('validado', 'anulado') and j.entry_date <= date '2026-11-30' and a.code in ('57200000', '40000091') group by a.code) q;
  if v_mal is distinct from '40000091 0.00 · 57200000 69779.02' then raise exception 'QBO · noviembre: a 30/11 queda % y tenía que dar 69.779,02 en el banco y 0 en el proveedor.', v_mal using errcode = 'NV012'; end if;
  if not exists (select 1 from public.supplier_invoice i where i.id = v_viaje and i.status = 'pagada' and public._bank_recibida_pagado(i.id) = 19.58) then
    raise exception 'QBO · noviembre: la factura de 19,58 no queda pagada.' using errcode = 'NV013'; end if;
  raise notice 'QBO · noviembre: 6 asientos y 4 movimientos conciliados. Banco a 30/11, 69.779,02.';
end $$;

-- Lo que esos cambios dejan para el final (disparadores aplazados), aquí: así el ensayo también lo ve.
set constraints all immediate;
