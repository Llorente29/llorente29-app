-- supabase/migrations/20261229T1530_o8phjc_qbo_siete_propuestas.sql
--
-- QBO · LAS 7 PROPUESTAS DE LA CONCILIACIÓN DEL 4T, Y 2 COBROS. Solo la empresa de QBO (58e574ec-…). Ni nombres de personas ni NIF aquí (T11).
-- Encargo de Julio, 29/12 («QBO: ¿aplico las 7 propuestas de una vez?» «Sí a las siete»).
--
-- Qué hace con 34 movimientos del banco y de la tarjeta (del 22/10 al 23/12):
--   G · 9 compras pequeñas sin factura, a su gasto de siempre, sin descontar el IVA (418,18).
--   Z · 4 de ropa, dos compras y dos devoluciones, a uniformes, sin descontar el IVA (126,75).
--   P · 8 compras personales, a la cuenta de la socia (551), nada a gasto (591,18). Tres son de octubre, que está cerrado (P4): su asiento va con fecha 01/11.
--   F · 1 pago de una factura que ya estaba en los libros (94,60).
--   C · 2 certificados de nombre, cada uno a la cuenta de suplidos de su cliente (27,27 y 27,27). Les falta la factura.
--   N · 1 cargo de la notaría sin su factura (465,21), a partidas pendientes hasta que la notaría diga de qué es.
--   S · 7 pagos hechos por clientes, sin saber aún de cuál: 5 a partidas pendientes (270,42) y 2 de octubre que se enlazan con el asiento que ya vino de ERP10 (560,82).
--   K · 2 cobros: uno de un cliente de la autónoma del despacho (247,80), a la cuenta de la socia; otro del TPV (1.048,40): 48,40 de una factura ya cobrada por tarjeta y 1.000,00
--       de un cliente para suplidos.
-- Quedan cerrados 24; los 10 de C, N y S quedan apuntados y diciendo qué les falta.
--
-- NO toca nada de antes del 01/10, ni ningún asiento traído de ERP10, ni las facturas a clientes, ni el IVA.
--
-- PARA, sin tocar nada, si algo no es lo medido el 29/12: un movimiento que falta, cambia o ya está conciliado; un asiento suelto del mismo importe por el banco a
-- diez días o menos, o una factura de proveedor sin pagar de ese importe (la regla de oro, Julio 22/12); la factura que se paga; o si no suma.
--
-- autorizo: 20261229T1530_o8phjc_qbo_siete_propuestas.sql (Julio, 29/12: «Sí a las siete»).
-- destruye: update en conta_justificante_revision (uno que decía «falta»), en journal_entry y en supplier_invoice (los del núcleo de conciliar). Con su respaldo
--           (conta_respaldo_o8phjc_siete). No borra nada. Nada en el camino del pedido.
-- SIN VUELTA ATRÁS, a propósito: un asiento validado no se borra, y a los minutos está en ERP10. Uno mal puesto se deshace en Bancos.
-- OJO: también los de cuentas de suplidos suben a ERP10 a los minutos. Solo espera a «Facturas del mes» lo marcado como suplido recibido, y aquí no se marca nada.

create table if not exists public.conta_respaldo_o8phjc_siete (
  id       uuid primary key references public.bank_movement(id) on delete cascade,
  antes    jsonb not null,
  revision jsonb,
  entry_id uuid,
  at       timestamptz not null default now()
);
comment on table public.conta_respaldo_o8phjc_siete is
  'QBO · las 7 propuestas del 4T (29/12): 34 movimientos y lo que decían de su documento antes de la 20261229T1530, y el asiento de cada uno. Se puede borrar cuando el 4T de 2026 esté presentado.';
alter table public.conta_respaldo_o8phjc_siete enable row level security;
revoke all on public.conta_respaldo_o8phjc_siete from public, anon, authenticated;

select pg_advisory_xact_lock(hashtextextended('conta_traer:58e574ec-012a-4483-9f5b-3501cc023ba4', 0));

do $$
declare
  v_e     constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_banco constant uuid := '0094f430-89a8-45b4-b115-bbae8f4cbda1';
  v_tarj  constant uuid := 'd3d695e6-4fec-4ccf-a39a-92074c80ac23';
  v_rit   constant uuid := 'b8f3cc51-548c-40fe-b76e-94b2c0c52fe7';   -- la factura que se paga
  v_quien constant text := 'Claude (encargo de Julio, 29/12)';
  v_c public.company; r record; v_n int; v_suma numeric; v_mal text; v_r jsonb; v_id uuid; v_porque text;
begin
  select * into v_c from public.company where id = v_e;
  if v_c.id is null then raise notice 'QBO · siete 29/12: aquí no está la empresa de QBO: nada que hacer.'; return; end if;
  if exists (select 1 from public.conta_respaldo_o8phjc_siete) then raise exception 'QBO · siete 29/12: el respaldo ya tiene filas (¿ya aplicada?). No se toca nada.'; end if;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);

  -- «cuenta»: donde va; el importe entero, salvo el del TPV, que lleva dos. «asiento»: el que ya estaba (dos de octubre).
  create temp table _os on commit drop as
  select * from (values
    ('22688d94-5e62-424e-85c9-a7b04787d041'::uuid, date '2026-11-04',  -22.60, 'G', '62900016', null::uuid, 'Comida de empleados', 'Ninguno: se lleva a gasto sin factura', 'no_lleva'),
    ('85b97233-5f81-4394-9a26-00126917b9a5', '2026-11-10',  -20.00, 'G', '62900015', null, 'Taxi', 'Ninguno: se lleva a gasto sin factura', 'no_lleva'),
    ('a86d25cf-2b55-4a28-81a1-d44fa0cd40a2', '2026-11-12',  -38.98, 'G', '62900012', null, 'Compra en Decathlon', 'Ninguno: se lleva a gasto sin factura', 'no_lleva'),
    ('2184a6fd-7013-4cae-9b50-4d4724af11da', '2026-11-15',  -78.75, 'G', '62900016', null, 'Compra en Carrefour', 'Ninguno: se lleva a gasto sin factura', 'no_lleva'),
    ('6c55c975-afe2-41b4-809a-06cd9dc7fbae', '2026-11-18',  -68.95, 'G', '62900012', null, 'Feria en IFEMA', 'Ninguno: se lleva a gasto sin factura', 'no_lleva'),
    ('f67d6dd7-e0e5-4612-ac9f-f147caa0cdbd', '2026-11-20',  -14.85, 'G', '62900008', null, 'Compra en Hiper Suerte', 'Ninguno: se lleva a gasto sin factura', 'no_lleva'),
    ('40e6e55e-7490-47e7-a278-d114b3c48eff', '2026-11-21',  -95.00, 'G', '62900013', null, 'Aportación a una asociación, noviembre', 'Ninguno: se lleva a gasto sin factura', 'no_lleva'),
    ('88836c9b-9712-42a2-a474-9f5f1b85c31d', '2026-11-25',  -67.85, 'G', '62900016', null, 'Comida en Sushi Land', 'Ninguno: se lleva a gasto sin factura', 'no_lleva'),
    ('a7e68b3b-fb1d-4192-9556-7d7ee85f07c1', '2026-12-21',  -11.20, 'G', '62900015', null, 'Taxi', 'Ninguno: se lleva a gasto sin factura', 'no_lleva'),
    ('0cd15dc9-a62e-41e5-911e-6cad02f466fb', '2026-12-02', -164.70, 'Z', '62900010', null, 'Ropa de trabajo, Zara', 'Ninguno: se lleva a gasto sin factura', 'no_lleva'),
    ('f2dedd57-a3c3-4c2b-9ce6-f1cb40f0cd5e', '2026-12-06',  -29.95, 'Z', '62900010', null, 'Ropa de trabajo, Zara', 'Ninguno: se lleva a gasto sin factura', 'no_lleva'),
    ('8231bf2d-ebcf-4753-885d-2ede7bf56e56', '2026-12-11',   27.95, 'Z', '62900010', null, 'Devolución de ropa de trabajo, Zara', 'Ninguno: devuelve una compra sin factura', 'no_lleva'),
    ('2a67899a-fc60-4d42-aa8c-37ec0ad7cb3c', '2026-12-18',   39.95, 'Z', '62900010', null, 'Devolución de ropa de trabajo, Zara', 'Ninguno: devuelve una compra sin factura', 'no_lleva'),
    ('e8e8f6c7-6bd4-481c-9e61-14cabceef5c1', '2026-10-25',  -50.00, 'P', '55100001', null, 'Efectivo del cajero, para uso personal (25/10)', 'Ninguno: no es un gasto de la empresa', 'no_lleva'),
    ('4d61a973-2ab0-4b44-8cc1-981cb07822ae', '2026-10-26',  -62.90, 'P', '55100001', null, 'Compra personal, Zzen Labs (26/10)', 'Ninguno: no es un gasto de la empresa', 'no_lleva'),
    ('df933dfc-c6b6-4de7-baf9-f2124ea2aaff', '2026-10-30',  -68.90, 'P', '55100001', null, 'Compra personal, Zzen Labs (30/10)', 'Ninguno: no es un gasto de la empresa', 'no_lleva'),
    ('501d43ef-5080-4fe8-8ad8-d8111270fa3a', '2026-12-02',  -66.98, 'P', '55100001', null, 'Compra personal, Sascha Fitness', 'Ninguno: no es un gasto de la empresa', 'no_lleva'),
    ('83d5d460-c314-48dc-a23b-79f1520799da', '2026-12-08', -174.00, 'P', '55100001', null, 'Compra personal, Ticketmaster', 'Ninguno: no es un gasto de la empresa', 'no_lleva'),
    ('4439eb31-910e-457b-97e4-7d87d1701c01', '2026-12-14',  -49.75, 'P', '55100001', null, 'Compra personal, Ticketmaster', 'Ninguno: no es un gasto de la empresa', 'no_lleva'),
    ('618d1f24-c632-4907-9909-8a9c97fe272f', '2026-12-14',  -49.75, 'P', '55100001', null, 'Compra personal, Ticketmaster', 'Ninguno: no es un gasto de la empresa', 'no_lleva'),
    ('0d98d0bc-0c43-431a-8975-56239ad00c27', '2026-12-18',  -68.90, 'P', '55100001', null, 'Compra personal, Zzen Labs', 'Ninguno: no es un gasto de la empresa', 'no_lleva'),
    ('0b6a312b-9ec4-4c8b-8923-a1295e65cf99', '2026-12-13',  -94.60, 'F', '40000081', null, null, null, null),   -- la factura es su documento
    ('c4123fc1-dea6-40c3-9db2-38bd4463e31d', '2026-11-05',  -27.27, 'C', '55500024', null, 'Suplido: certificado de nombre', 'Registro Mercantil Central: falta la factura del certificado', 'falta'),
    ('2ed3cb9f-511c-4183-acc3-8c800dfd6126', '2026-11-05',  -27.27, 'C', '55500025', null, 'Suplido: certificado de nombre', 'Registro Mercantil Central: falta la factura del certificado', 'falta'),
    ('1a28131d-edcb-4e68-9386-ec09dceb7dbf', '2026-12-21', -465.21, 'N', '55500000', null, 'Notaría: cargo sin su factura', 'Notaría: falta la factura; hay que preguntar a la notaría de qué es', 'falta'),
    ('17540af6-45da-48fa-9a70-5ff025c9a269', '2026-10-22', -484.25, 'S', '55500000', '32635c93-0175-4546-affc-d9bb073905e0', null, 'Notaría: falta saber de qué cliente es, y su factura', 'falta'),
    ('f0b1388e-cb8a-479e-bf8c-345eba7e790f', '2026-10-22',  -76.57, 'S', '55500000', '38a5a91a-0dfc-41dc-aad3-a52704e916f2', null, 'Notaría: falta saber de qué cliente es, y su factura', 'falta'),
    ('a66e34a9-bec6-4c02-9000-a925b5d2ccbc', '2026-11-13',  -60.21, 'S', '55500000', null, 'Suplido sin cliente: Registro Mercantil', 'Registro Mercantil: falta saber de qué cliente es, y su factura', 'falta'),
    ('6f9f5065-0122-4b82-94a0-6916b0eb085e', '2026-11-20',  -14.51, 'S', '55500000', null, 'Suplido sin cliente: Registro Mercantil', 'Registro Mercantil: falta saber de qué cliente es, y su factura', 'falta'),
    ('7e84ca01-1415-400e-9888-2c556e8dcad7', '2026-11-20', -137.62, 'S', '55500000', null, 'Suplido sin cliente: Registro Mercantil', 'Registro Mercantil: falta saber de qué cliente es, y su factura', 'falta'),
    ('e62572c6-4579-4d31-ad80-a2c098974efa', '2026-12-23',  -29.04, 'S', '55500000', null, 'Suplido sin cliente: certificado digital', 'FNMT: falta saber de qué cliente es, y su factura', 'falta'),
    ('69052acf-32c4-4f34-87da-e05d20b2314a', '2026-12-23',  -29.04, 'S', '55500000', null, 'Suplido sin cliente: certificado digital', 'FNMT: falta saber de qué cliente es, y su factura', 'falta'),
    ('91dc9390-59b5-4e98-bf2a-90067e196472', '2026-12-04',  247.80, 'K', '55100001', null, 'Cobro de un cliente de la socia, ingresado en QBO', 'Factura 2026/1/697 de la autónoma del despacho', 'con_documento'),
    ('419b4ab6-a1dd-4909-b5ae-2d68d2c043cc', '2026-12-16', 1048.40, 'K', null, null, 'Ingreso del TPV del 15/12', 'Factura 2026/1/3157 (48,40 €) y dinero de un cliente para suplidos (1.000,00 €)', 'con_documento')
  ) t(id, fecha, importe, grupo, cuenta, asiento, concepto, documento, estado);

  -- LA GUARDA: lo medido el 29/12. ---------------------------------------------------------------------------------------
  perform 1 from public.bank_movement b where b.id in (select id from _os) order by b.id for update;
  perform 1 from public.supplier_invoice i where i.id = v_rit for update;
  select count(*), sum(b.amount) into v_n, v_suma from _os k join public.bank_movement b on b.id = k.id
   where b.company_id = v_e and b.treasury_account_id = case when k.importe = -50 then v_tarj else v_banco end and b.op_date = k.fecha and b.amount = k.importe
     and b.before_cutover = (k.fecha < date '2026-11-01')
     and case when b.before_cutover then b.status = 'antes_corte_sin_pareja' else b.status in ('por_aclarar', 'propuesto') end
     and not exists (select 1 from public.bank_match m where m.movement_id = b.id and m.status = 'vivo');
  if v_n <> 34 or v_suma <> -1285.50 then raise exception 'QBO · siete 29/12: de los 34 movimientos están como se midieron % (%).', v_n, v_suma; end if;
  select count(*) into v_n from public.conta_justificante_revision x where x.movement_id in (select id from _os);
  if v_n <> 1 or not exists (select 1 from public.conta_justificante_revision x where x.movement_id = 'e8e8f6c7-6bd4-481c-9e61-14cabceef5c1' and x.estado = 'falta') then
    raise exception 'QBO · siete 29/12: hay % que ya dicen su documento, y tenía que ser solo el del cajero.', v_n;
  end if;
  -- Los dos de octubre que ya vinieron de ERP10: por el mismo importe, en partidas pendientes, y sin conciliar.
  select count(*) into v_n from _os k join public.journal_entry j on j.id = k.asiento and j.company_id = v_e and j.status = 'validado' and j.source_type = 'migrated' and j.entry_date = k.fecha
   where not exists (select 1 from public.bank_match m where m.journal_entry_id = j.id and m.status = 'vivo')
     and (select string_agg(a.code || ' ' || (l.debit - l.credit), ' · ' order by a.code) from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id = j.id)
         = '55500000 ' || (-k.importe) || ' · 57200000 ' || k.importe;
  if v_n <> 2 then raise exception 'QBO · siete 29/12: de los 2 asientos de octubre están como se midieron %.', v_n; end if;
  -- La regla de oro (Julio, 22/12): ningún asiento suelto del mismo importe por el banco o la tarjeta, en su lado, a diez días o menos…
  select string_agg(k.fecha || ' ' || k.importe, ', ') into v_mal from _os k
   where k.asiento is null
     and exists (select 1 from public.journal_entry j join public.journal_line l on l.entry_id = j.id join public.company_account a on a.id = l.company_account_id
                  where j.company_id = v_e and j.status in ('propuesto', 'borrador', 'validado') and a.code in ('57200000', '57200001')
                    and j.entry_date between k.fecha - 10 and k.fecha + 10 and l.debit - l.credit = k.importe
                    and not exists (select 1 from public.bank_match m where m.journal_entry_id = j.id and m.status = 'vivo'));
  if v_mal is not null then raise exception 'QBO · siete 29/12: puede que ya estén apuntados: %.', v_mal; end if;
  -- … ni una factura de proveedor sin pagar por ese importe (la de 94,60 es la que se paga aquí; las 826035E6, de 20,00, son una suscripción y no el taxi).
  select string_agg(distinct i.invoice_number || ' ' || i.grand_total, ', ') into v_mal from _os k join public.supplier_invoice i on i.company_id = v_e and i.grand_total = -k.importe
   where i.discarded_at is null and i.status not in ('anulada', 'pagada', 'descartada') and i.paid_at is null and i.id <> v_rit and i.invoice_number not like '826035E6-%' and i.invoice_date between k.fecha - 60 and k.fecha + 60;
  if v_mal is not null then raise exception 'QBO · siete 29/12: hay facturas sin pagar por el mismo importe: %.', v_mal; end if;
  if not exists (select 1 from public.supplier_invoice i join public.journal_entry j on j.id = i.journal_entry_id and j.status = 'validado'
                  where i.id = v_rit and i.company_id = v_e and i.status = 'aprobada' and i.grand_total = 94.60 and i.discarded_at is null and i.paid_at is null and i.payment_entry_id is null
                    and public._bank_recibida_pagado(i.id) = 0)
     or (select sum(l.debit - l.credit) from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
          where j.company_id = v_e and j.status in ('validado', 'anulado') and a.code = '40000081') <> -94.60 then
    raise exception 'QBO · siete 29/12: la factura de 94,60 no está como se midió.';
  end if;
  -- El cobro por tarjeta de los 48,40, que espera su ingreso en el banco: 3/203.
  if not exists (select 1 from public.journal_entry j join public.journal_line l on l.entry_id = j.id join public.company_account a on a.id = l.company_account_id
                  where j.company_id = v_e and j.series = 3 and j.number = 203 and j.entry_date = date '2026-12-16' and j.status = 'validado' and a.code = '57200003' and l.debit = 48.40) then
    raise exception 'QBO · siete 29/12: el cobro por tarjeta 3/203 no está como se midió.';
  end if;
  -- Las cuentas, todas de QBO, y su saldo de antes.
  create temp table _os_saldo on commit drop as
  select v.code, v.cambia, a.id, (select coalesce(sum(l.debit - l.credit), 0) from public.journal_line l join public.journal_entry j on j.id = l.entry_id
                                   where l.company_account_id = a.id and j.status in ('validado', 'anulado')) antes
    from (values ('57200000', -674.68), ('57200001', -50.00), ('57200003', -48.40), ('62900016', 169.20), ('62900015', 31.20), ('62900012', 107.93), ('62900008', 14.85), ('62900013', 95.00),
                 ('62900010', 126.75), ('55100001', 343.38), ('40000081', 94.60), ('55500024', 27.27), ('55500025', 27.27), ('55500000', 735.63), ('52100060', -1000.00)) v(code, cambia)
    join public.company_account a on a.company_id = v_e and a.code = v.code;
  if (select count(*) from _os_saldo) <> 15 or (select sum(cambia) from _os_saldo) <> 0 then raise exception 'QBO · siete 29/12: falta alguna cuenta o no suma.'; end if;

  insert into public.conta_respaldo_o8phjc_siete (id, antes, revision, entry_id)
  select b.id, to_jsonb(b), (select to_jsonb(x) from public.conta_justificante_revision x where x.movement_id = b.id), k.asiento from _os k join public.bank_movement b on b.id = k.id;

  -- 1 · LO QUE SE APUNTA CON SU PROPIA FECHA, Y LOS DOS DE OCTUBRE QUE SOLO SE ENLAZAN ---------------------------------------
  for r in select k.*, i.invoice_number, s.name from _os k left join public.supplier_invoice i on i.id = v_rit and k.grupo = 'F' left join public.supplier s on s.id = i.supplier_id
            where k.fecha >= date '2026-11-01' or k.asiento is not null order by k.fecha, k.id loop
    v_porque := case r.grupo
      when 'G' then 'Gasto sin factura: a la ' || r.cuenta || ', el importe entero, sin descontar el IVA. Lo decidió Julio el 29/12.'
      when 'Z' then 'Uniformes: a la 62900010, el importe entero, sin descontar el IVA. Lo decidió Julio el 29/12.'
      when 'P' then 'Compra personal: a la cuenta de la socia, nada a gasto. Lo decidió Julio el 29/12.'
      when 'F' then 'Pago de una factura que ya estaba en los libros.'
      when 'C' then 'Certificado de nombre: a la cuenta de suplidos de su cliente.'
      when 'N' then 'Falta su factura: en partidas pendientes hasta que la notaría diga de qué es.'
      when 'S' then case when r.asiento is not null then 'Ya estaba apuntado por el mismo importe: se enlaza, no se apunta otra vez.' else 'Pagado por un cliente que falta identificar: en partidas pendientes.' end
      else case when r.importe = 247.80 then 'Es dinero de una factura de la socia: a su cuenta.' else 'El ingreso del TPV junta un cobro por tarjeta (48,40) y dinero de un cliente para suplidos (1.000,00).' end end;
    v_r := public._bank_casar_nucleo(r.id,
      case
        when r.asiento is not null then jsonb_build_object('tipo', 'asiento', 'entry_id', r.asiento)
        when r.grupo = 'F' then jsonb_build_object('tipo', 'factura_recibida', 'cuenta_tercero', r.cuenta, 'concepto', format('Pago de la factura %s de %s', r.invoice_number, r.name), 'metodo', 'card',
                                                   'facturas', jsonb_build_array(jsonb_build_object('id', v_rit, 'importe', -r.importe)))
        when r.cuenta is null then jsonb_build_object('tipo', 'cuenta', 'concepto', r.concepto, 'lineas', jsonb_build_array(
               jsonb_build_object('cuenta', '57200003', 'importe', 48.40), jsonb_build_object('cuenta', '52100060', 'importe', 1000.00)))
        else jsonb_build_object('tipo', 'cuenta', 'concepto', r.concepto, 'lineas', jsonb_build_array(jsonb_build_object('cuenta', r.cuenta, 'importe', abs(r.importe)))) end,
      'seguro', v_porque, '[]'::jsonb, 'folvy', null);
    update public.conta_respaldo_o8phjc_siete set entry_id = (v_r ->> 'asiento')::uuid where id = r.id;
  end loop;

  -- 2 · LAS TRES PERSONALES DE OCTUBRE, con fecha 01/11 ----------------------------------------------------------------------
  for r in select k.*, case when k.importe = -50 then '57200001' else '57200000' end banco from _os k where k.fecha < date '2026-11-01' and k.asiento is null order by k.fecha, k.id loop
    v_porque := 'Compra personal: a la cuenta de la socia, nada a gasto. Octubre está cerrado: va al 01/11. Lo decidió Julio el 29/12.';
    v_r := public._journal_entry_proponer(v_e,
      jsonb_build_object('fecha', date '2026-11-01', 'series', 3, 'concepto', r.concepto, 'source_type', 'manual', 'confianza', 'seguro', 'porque', v_porque, 'razones', '[]'::jsonb),
      jsonb_build_array(jsonb_build_object('cuenta', r.cuenta, 'debe', -r.importe, 'haber', 0, 'concepto', r.concepto, 'comun', true),
                        jsonb_build_object('cuenta', r.banco, 'debe', 0, 'haber', -r.importe, 'concepto', r.concepto, 'comun', true)),
      '{}'::jsonb, v_quien, null);
    v_id := (v_r ->> 'id')::uuid;
    perform public._journal_entry_validar(v_id, v_quien);
    perform public._bank_casar_nucleo(r.id, jsonb_build_object('tipo', 'asiento', 'entry_id', v_id), 'seguro', v_porque, '[]'::jsonb, 'folvy', null);
    update public.conta_respaldo_o8phjc_siete set entry_id = v_id where id = r.id;
  end loop;

  -- 3 · QUÉ DOCUMENTO TIENE CADA UNO, O CUÁL LE FALTA --------------------------------------------------------------------------
  insert into public.conta_justificante_revision (movement_id, account_id, company_id, estado, documento, motivo, asiento, quien, el)
  select k.id, v_c.account_id, v_e, k.estado, k.documento,
         case when k.estado = 'no_lleva' then case when k.grupo = 'P' then 'Es una compra personal, en la cuenta de la socia (Julio, 29/12)' else 'Gasto pequeño sin factura, sin descontar el IVA (Julio, 29/12)' end end,
         m.journal_entry_id, v_quien, now()
    from _os k join public.bank_match m on m.movement_id = k.id and m.status = 'vivo' where k.estado is not null
  on conflict (movement_id) do update set estado = excluded.estado, documento = excluded.documento, motivo = excluded.motivo, asiento = excluded.asiento, quien = excluded.quien, el = excluded.el;

  -- Lo que ha salido. -----------------------------------------------------------------------------------------------------
  select count(*) into v_n from _os k join public.conta_respaldo_o8phjc_siete b on b.id = k.id join public.bank_movement x on x.id = k.id and x.status = 'casado'
    join public.journal_entry j on j.id = b.entry_id and j.status = 'validado' and j.entry_date = case when k.fecha < date '2026-11-01' and k.asiento is null then date '2026-11-01' else k.fecha end
    join public.bank_match m on m.movement_id = k.id and m.status = 'vivo' and m.journal_entry_id = j.id
   where exists (select 1 from public.journal_line l join public.company_account a on a.id = l.company_account_id
                  where l.entry_id = j.id and a.code = case when k.importe = -50 then '57200001' else '57200000' end and l.debit - l.credit = k.importe);
  if v_n <> 34 then raise exception 'QBO · siete 29/12: quedan conciliados % de 34.', v_n; end if;
  select string_agg(z.code || ' ' || (z.hay - z.antes), ', ') into v_mal from (
    select s.*, (select coalesce(sum(l.debit - l.credit), 0) from public.journal_line l join public.journal_entry j on j.id = l.entry_id
                  where l.company_account_id = s.id and j.status in ('validado', 'anulado')) hay from _os_saldo s) z where z.hay - z.antes <> z.cambia;
  if v_mal is not null then raise exception 'QBO · siete 29/12: hay cuentas que cambian otra cosa: %.', v_mal; end if;
  if exists (select 1 from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
              where j.id in (select entry_id from public.conta_respaldo_o8phjc_siete) and a.code ~ '^47') then raise exception 'QBO · siete 29/12: ha tocado una cuenta de impuestos.'; end if;
  if not exists (select 1 from public.supplier_invoice i where i.id = v_rit and i.status = 'pagada' and i.payment_entry_id is not null) then raise exception 'QBO · siete 29/12: la factura de 94,60 no queda pagada.'; end if;
  select count(*) filter (where x.estado in ('no_lleva', 'con_documento')), count(*) filter (where x.estado = 'falta') into v_n, v_suma
    from public.conta_justificante_revision x where x.movement_id in (select id from _os);
  if v_n <> 23 or v_suma <> 10 then raise exception 'QBO · siete 29/12: cerrados % de 23 y con algo por traer % de 10.', v_n, v_suma; end if;
  raise notice 'QBO · siete 29/12: 34 movimientos conciliados: 24 cerrados (uno, con su factura) y 10 que dicen lo que les falta.';
end $$;

-- Lo que esos cambios dejan para el final (disparadores aplazados), aquí: así el ensayo también lo ve.
set constraints all immediate;
