-- supabase/migrations/20261229T2000_pckqu4_qbo_documentos_bitrix.sql
--
-- QBO · LO QUE CIERRA LA TAREA DE BITRIX Y LA CARPETA DE DRIVE. Solo la empresa de QBO (58e574ec-…). Ni nombres de personas o clientes ni NIF aquí (T11): el
-- nombre de cada cliente se saca de su cuenta. Encargo de Julio, 29/12 («Hay estan casi todo lo que falta de qbo para cuadrar»).
--
-- Qué hace:
--   1 · 3 certificados de nombre (27,27 cada uno), ya apuntados en la cuenta de su cliente: su factura está en la tarea de Bitrix. Quedan con su documento.
--   2 · La factura C26/1675 (450,00, sin IVA) de la agencia: se apunta su gasto (62800005, como la de 180,00 del 05/10) y queda pagada con el cargo de la tarjeta
--       del 11/11, que ya estaba en la 40000335. El asiento es «manual», no «de factura»: ERP10 no admite por la conexión una recibida sin IVA y así entra solo.
--   3 · La provisión de la factura D/2026/114909 es el cargo del 02/10 (200,00, «entrada de QBO», en la 40000003), no el del 22/10, que es de otra minuta. El del
--       02/10 se enlaza con su asiento y su factura; el del 22/10 dice lo que le falta; y un asiento del 01/11 devuelve los 200,00 a partidas pendientes.
--   4 · 8 cargos sin cliente ya dicen de quién son. 4 siguen sin su factura y en partidas pendientes. Los otros 4 (821,03) son de una constitución y sus facturas las dio
--       Julio el 29/12, en un PDF de Drive: 3 quedan con su documento. El cuarto, 484,25, lleva una factura de 407,94: los otros 76,31 no tienen la suya, y sigue abierto.
--       Dos asientos pasan los cuatro a la cuenta de suplidos de su cliente: lo pagado en octubre, al 31/10 (760,82), para que octubre cierre bien, y lo del 13/11,
--       a su día (60,21). Los 76,31 van también («ponlo como los otros», Julio, 29/12). No se factura nada.
--   5 · 14 compras pequeñas (329,16), en el segundo bloque: 12 (314,04) a gasto sin factura, con el sí de Julio, y 2 (15,12) contra la factura que ya estaba apuntada
--       y sin pagar: el Uber del 04/11 (1441) y el aparcamiento del 24/11 (1781). Apuntarlas como gasto las habría contado dos veces.
-- Cierra 21 y no reabre ninguno: el del 22/10 (200,00) cambia su documento por el bueno.
--
-- NO toca nada de antes del 01/10, ni ningún asiento traído de ERP10, ni las facturas a clientes, ni el IVA.
--
-- PARA, sin tocar nada, si algo no es lo medido el 29/12: un movimiento, un asiento, un documento o la factura; si la factura puede estar ya en ERP10 o en Sumied
-- (la regla de oro, Julio 22/12) o ERP10 no se ha leído en 45 minutos; o si no suma.
--
-- autorizo: 20261229T2000_pckqu4_qbo_documentos_bitrix.sql (el encargo de Julio, 29/12, y su «Sí, a gasto sin factura»).
-- destruye: update en conta_justificante_revision (lo que decían 12 movimientos), en supplier_invoice (solo la C26/1675) y en bank_movement (el núcleo de conciliar). Con su
--           respaldo (conta_respaldo_pckqu4_bitrix). No borra nada. Nada en el camino del pedido.
-- SIN VUELTA ATRÁS, a propósito: un asiento validado no se borra, y a los minutos está en ERP10. Uno mal puesto se anula con su contraasiento.

create table if not exists public.conta_respaldo_pckqu4_bitrix (
  id       uuid primary key references public.bank_movement(id) on delete cascade,
  antes    jsonb not null,
  revision jsonb,
  factura  jsonb,
  entry_id uuid,
  at       timestamptz not null default now()
);
comment on table public.conta_respaldo_pckqu4_bitrix is
  'QBO · documentos de Bitrix y Drive (29/12): 13 movimientos y lo que decían de su documento antes de la 20261229T2000, y la factura C26/1675 como estaba. Se puede borrar cuando el 4T de 2026 esté presentado.';
alter table public.conta_respaldo_pckqu4_bitrix enable row level security;
revoke all on public.conta_respaldo_pckqu4_bitrix from public, anon, authenticated;

select pg_advisory_xact_lock(hashtextextended('conta_traer:58e574ec-012a-4483-9f5b-3501cc023ba4', 0));

do $$
declare
  v_e     constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_f     constant uuid := 'bd5253da-e060-47dd-afb9-8883260fbefe';   -- la C26/1675
  v_viaje constant uuid := 'd8b453fe-6886-43bc-b9c7-fa380f683d69';   -- su cargo en la tarjeta
  v_pago  constant uuid := '6f57a1cb-056e-49b8-a7dd-ff1a5d09e83d';   -- 3/173
  v_reg   constant uuid := '05ccc06d-5055-4bf2-a356-3131851189cd';   -- el Registro del 02/10
  v_quien constant text := 'Claude (encargo de Julio, 29/12)';
  v_c public.company; v public.supplier_invoice; v_n int; v_suma numeric; v_mal text; v_r jsonb; v_gasto uuid; v_pase uuid; v_suplido uuid; v_resto uuid; v_match uuid; v_agencia uuid; v_registro uuid;
begin
  select * into v_c from public.company where id = v_e;
  if v_c.id is null then raise notice 'QBO · Bitrix 29/12: aquí no está la empresa de QBO: nada que hacer.'; return; end if;
  if exists (select 1 from public.conta_respaldo_pckqu4_bitrix) then raise exception 'QBO · Bitrix 29/12: el respaldo ya tiene filas (¿ya aplicada?). No se toca nada.'; end if;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);

  -- «cuenta»: la contrapartida que tiene hoy. «cliente»: la cuenta de donde sale su nombre. «papel»: el archivo de Bitrix, guardado en Sumied.
  create temp table _pb on commit drop as
  select t.*, (select regexp_replace(a.name, '^Suplidos ', '') from public.company_account a where a.company_id = v_e and a.code = t.cliente) nombre from (values
    ('c4123fc1-dea6-40c3-9db2-38bd4463e31d'::uuid, date '2026-11-05', -27.27, '55500024', 'falta'::text, 'con_documento', null::text, '45f2cafa-7c26-4e48-9f61-707d494d6944'::uuid,
       'Registro Mercantil Central, factura B-26198188 (en la tarea de Bitrix de su cliente)'),
    ('2ed3cb9f-511c-4183-acc3-8c800dfd6126', '2026-11-05', -27.27, '55500025', 'falta', 'con_documento', null, 'b1cc3020-2f6b-440e-b6b7-9031c2a796f3',
       'Registro Mercantil Central, factura B-26198178 (en la tarea de Bitrix de su cliente)'),
    ('dea90d61-9908-41ff-9d2b-d3c6ce90bb18', '2026-11-30', -27.27, '55500028', 'falta', 'con_documento', null, 'fbbdecd6-bee8-402c-a02a-9afa6ce238db',
       'Registro Mercantil Central, factura B-26216145 (en la tarea de Bitrix de su cliente)'),
    ('d8b453fe-6886-43bc-b9c7-fa380f683d69', '2026-11-11', -450.00, '40000335', 'falta', 'con_documento', null, null, 'Factura C26/1675 de la agencia'),
    ('05ccc06d-5055-4bf2-a356-3131851189cd', '2026-10-02', -200.00, null, null, 'con_documento', null, null, 'Registro Mercantil, provisión de la factura D/2026/114909 (entrada 161.617)'),
    ('26b4f1a8-3839-4765-b66f-d6f7d9cadd3d', '2026-10-22', -200.00, '55500000', 'con_documento', 'con_documento', '55500021', null, 'Registro Mercantil, provisión de la factura D/2026/122012, de %s (en Drive)'),
    ('a66e34a9-bec6-4c02-9000-a925b5d2ccbc', '2026-11-13', -60.21, '55500000', 'falta', 'con_documento', '55500021', null, 'Registro Mercantil, resto de la factura D/2026/122012 y su BORME/2026/113123, de %s (en Drive)'),
    ('17540af6-45da-48fa-9a70-5ff025c9a269', '2026-10-22', -484.25, '55500000', 'falta', 'falta', '55500021', null, 'Notaría, factura A-0002117 (407,94 €) de %s, en Drive: falta la de los otros 76,31 €'),
    ('f0b1388e-cb8a-479e-bf8c-345eba7e790f', '2026-10-22', -76.57, '55500000', 'falta', 'con_documento', '55500021', null, 'Notaría, factura A-0002118 de %s (en Drive)'),
    ('6f9f5065-0122-4b82-94a0-6916b0eb085e', '2026-11-20', -14.51, '55500000', 'falta', 'falta', '43001274', null, 'Registro Mercantil, cuentas anuales de %s, gasto de QBO: falta su factura'),
    ('7e84ca01-1415-400e-9888-2c556e8dcad7', '2026-11-20', -137.62, '55500000', 'falta', 'falta', '43001274', null, 'Registro Mercantil, cuentas anuales de %s, gasto de QBO: falta su factura'),
    ('e62572c6-4579-4d31-ad80-a2c098974efa', '2026-12-23', -29.04, '55500000', 'falta', 'falta', '43000894', null, 'FNMT, certificado de %s: está el justificante del pago; falta su factura'),
    ('69052acf-32c4-4f34-87da-e05d20b2314a', '2026-12-23', -29.04, '55500000', 'falta', 'falta', '43000036', null, 'FNMT, certificado de %s: está el justificante del pago; falta su factura')
  ) t(id, fecha, importe, cuenta, antes, ahora, cliente, papel, documento);
  if exists (select 1 from _pb where cliente is not null and nombre is null) then raise exception 'QBO · Bitrix 29/12: falta la cuenta de un cliente.'; end if;

  -- LA GUARDA: lo medido el 29/12. ---------------------------------------------------------------------------------------
  perform 1 from public.bank_movement b where b.id in (select id from _pb) order by b.id for update;
  select * into v from public.supplier_invoice where id = v_f for update;
  -- Los 12 que ya están conciliados, contra su cuenta y por su importe; y lo que dicen hoy de su documento.
  select count(*), sum(b.amount) into v_n, v_suma from _pb k join public.bank_movement b on b.id = k.id and b.company_id = v_e and b.op_date = k.fecha and b.amount = k.importe and b.status = 'casado'
    join public.bank_match m on m.movement_id = k.id and m.status = 'vivo' join public.journal_entry j on j.id = m.journal_entry_id and j.status = 'validado'
    join public.conta_justificante_revision x on x.movement_id = k.id and x.estado = k.antes
   where exists (select 1 from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id = j.id and a.code = k.cuenta and l.debit - l.credit = -k.importe);
  if v_n <> 12 or v_suma <> -1563.05 then raise exception 'QBO · Bitrix 29/12: de los 12 movimientos conciliados están como se midieron % (%).', v_n, v_suma; end if;
  -- El del 02/10: sin conciliar, y su asiento de ERP10 (8/6779), suelto y a la 40000003, que solo tiene eso.
  if not exists (select 1 from public.bank_movement b where b.id = v_reg and b.company_id = v_e and b.op_date = date '2026-10-02' and b.amount = -200.00 and b.status = 'antes_corte_sin_pareja')
     or exists (select 1 from public.bank_match m where m.status = 'vivo' and (m.movement_id = v_reg or m.journal_entry_id = 'f5e939ee-f15e-43db-b932-2623bb135631'))
     or exists (select 1 from public.conta_justificante_revision x where x.movement_id = v_reg)
     or (select string_agg(a.code || ' ' || (l.debit - l.credit), ' · ' order by a.code) from public.journal_line l join public.company_account a on a.id = l.company_account_id
          join public.journal_entry j on j.id = l.entry_id and j.status = 'validado' and j.company_id = v_e where l.entry_id = 'f5e939ee-f15e-43db-b932-2623bb135631') is distinct from '40000003 200.00 · 57200000 -200.00'
     or (select sum(l.debit - l.credit) from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
          where j.company_id = v_e and j.status in ('validado', 'anulado') and a.code = '40000003') is distinct from 200.00 then
    raise exception 'QBO · Bitrix 29/12: el Registro del 02/10 no está como se midió.';
  end if;
  -- La D/2026/114909, apuntada con el del 22/10: el 3/187.
  if (select string_agg(a.code || ' ' || (l.debit - l.credit), ' · ' order by a.code) from public.journal_line l join public.company_account a on a.id = l.company_account_id
       join public.journal_entry j on j.id = l.entry_id and j.status = 'validado' and j.company_id = v_e where l.entry_id = '938d2a38-d3d0-47e4-8a0f-f5e3a9219023')
     is distinct from '40000002 199.63 · 55500000 -258.74 · 62900011 59.11' then
    raise exception 'QBO · Bitrix 29/12: el asiento de la D/2026/114909 no está como se midió.';
  end if;
  -- Los tres documentos de Bitrix, guardados.
  select count(*) into v_n from _pb k join public.conta_crm_archivo f on f.id = k.papel and f.account_id = v_c.account_id and f.borrado_at is null and f.bytes > 0;
  if v_n <> 3 then raise exception 'QBO · Bitrix 29/12: de los 3 certificados están guardados %.', v_n; end if;
  -- La factura de la agencia, y la regla de oro.
  if v.id is null or v.company_id <> v_e or v.status <> 'en_revision' or v.journal_entry_id is not null or v.payment_entry_id is not null or v.paid_at is not null or v.discarded_at is not null
     or v.invoice_number <> 'C26/1675' or v.invoice_date <> date '2026-11-11' or v.tax_base_total <> 450 or v.tax_total <> 0 or v.grand_total <> 450 or v.reading_confidence <> 'seguro'
     or v.raw_document_url is null or public._bank_recibida_pagado(v_f) <> 0
     or exists (select 1 from public.journal_entry j where j.source_type = 'supplier_invoice' and j.source_id = v_f)
     or exists (select 1 from public.bank_match_item i join public.bank_match m on m.id = i.match_id where m.movement_id = v_viaje and m.status = 'vivo') then
    raise exception 'QBO · Bitrix 29/12: la C26/1675 no está como se midió (¿ya contabilizada?).';
  end if;
  v_mal := public.conta_recibida_repetida(v_f) ->> 'texto';
  if v_mal is not null then raise exception 'QBO · Bitrix 29/12: %', v_mal; end if;
  if exists (select 1 from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
              where j.company_id = v_e and j.status in ('propuesto', 'borrador', 'validado') and j.entry_date >= date '2026-10-12' and l.credit - l.debit = 450 and a.code = '40000335')
     or exists (select 1 from public.conta_erp10_traida_sola_doc t where t.company_id = v_e and t.estado in ('espera', 'retenido', 'descartado')
                 and (public.conta_clave_numero(t.factura) = public.conta_clave_numero('C26/1675') or (abs(t.importe) = 450 and t.fecha between date '2026-10-22' and date '2026-12-31')))
     or exists (select 1 from public.conta_erp10_cambio c where c.company_id = v_e and c.estado <> 'igualado' and c.fecha between date '2026-10-22' and date '2026-12-31' and 450.00 in (abs(c.importe_erp10), abs(c.importe_sumied))) then
    raise exception 'QBO · Bitrix 29/12: la C26/1675 puede estar ya apuntada, aquí o en ERP10.';
  end if;
  if not exists (select 1 from public.conta_erp10_traida_sola t where t.company_id = v_e and t.encendida and t.error is null and t.ultima_bien_en > now() - interval '45 minutes') then
    raise exception 'QBO · Bitrix 29/12: ERP10 no consta leído en los últimos 45 minutos: hay que esperar.';
  end if;
  select pr.party_id into v_agencia from public.party_role pr where pr.account_id = v.account_id and pr.role = 'supplier' and pr.supplier_id = v.supplier_id limit 1;
  select l.party_id into v_registro from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id = 'f5e939ee-f15e-43db-b932-2623bb135631' and a.code = '40000003';
  if v_agencia is null or (select count(*) from public.company_account_link k join public.company_account a on a.id = k.company_account_id
       where k.company_id = v_e and k.entity = 'supplier' and k.entity_id = v.supplier_id::text and a.code in ('40000335', '62800005')) <> 2 then
    raise exception 'QBO · Bitrix 29/12: a la ficha de la agencia le falta algo.';
  end if;
  -- Las cuentas y su saldo de antes.
  create temp table _pb_saldo on commit drop as
  select z.code, z.cambia, a.id, (select coalesce(sum(l.debit - l.credit), 0) from public.journal_line l join public.journal_entry j on j.id = l.entry_id
                                   where l.company_account_id = a.id and j.status in ('validado', 'anulado')) antes
    from (values ('62800005', 450.00), ('40000335', -450.00), ('55500000', -621.03), ('55500021', 821.03), ('40000003', -200.00), ('57200000', 0.00), ('57200001', 0.00)) z(code, cambia)
    join public.company_account a on a.company_id = v_e and a.code = z.code;
  if (select count(*) from _pb_saldo) <> 7 or (select sum(cambia) from _pb_saldo) <> 0 then raise exception 'QBO · Bitrix 29/12: falta alguna cuenta o no suma.'; end if;

  insert into public.conta_respaldo_pckqu4_bitrix (id, antes, revision, factura, entry_id)
  select b.id, to_jsonb(b), (select to_jsonb(x) from public.conta_justificante_revision x where x.movement_id = b.id), case when b.id = v_viaje then to_jsonb(v) end,
         (select m.journal_entry_id from public.bank_match m where m.movement_id = b.id and m.status = 'vivo')
    from _pb k join public.bank_movement b on b.id = k.id;

  -- 1 · LA FACTURA DE LA AGENCIA -------------------------------------------------------------------------------------------
  update public.supplier_invoice set status = 'aprobada', approved_at = now(), approved_by = null, approved_by_name = v_quien, updated_at = now() where id = v_f;
  v_r := public._journal_entry_proponer(v_e,
    jsonb_build_object('series', 3, 'fecha', v.invoice_date, 'concepto', 'Factura C26/1675 de la agencia de viajes, sin IVA', 'source_type', 'manual', 'confianza', 'seguro',
                       'porque', 'Viaje de QBO, como el del 05/10. Va como asiento porque ERP10 no admite por la conexión una factura sin IVA.', 'razones', '[]'::jsonb,
                       'party_id', v_agencia, 'documento', v.invoice_number, 'fecha_documento', v.invoice_date),
    jsonb_build_array(jsonb_build_object('cuenta', '62800005', 'debe', 450.00, 'haber', 0, 'comun', true, 'documento', v.invoice_number),
                      jsonb_build_object('cuenta', '40000335', 'debe', 0, 'haber', 450.00, 'comun', true, 'documento', v.invoice_number, 'tercero_id', v_agencia)),
    '{}'::jsonb, v_quien, null);
  v_gasto := (v_r ->> 'id')::uuid;
  perform public._journal_entry_validar(v_gasto, v_quien);
  update public.supplier_invoice set journal_entry_id = v_gasto where id = v_f;
  insert into public.document_activity (account_id, company_id, inbox_id, supplier_invoice_id, actor, actor_name, action, text)
  values (v.account_id, v_e, v.inbox_id, v_f, 'folvy', v_quien, 'apuntada', 'Viaje de QBO, sin IVA: a su gasto, y pagada con el cargo de la tarjeta del 11/11.');
  -- Su pago: el cargo del 11/11, que ya estaba en su cuenta.
  select m.id into v_match from public.bank_match m where m.movement_id = v_viaje and m.status = 'vivo';
  insert into public.bank_match_item (account_id, match_id, supplier_invoice_id, amount, marked_by_bank) values (v.account_id, v_match, v_f, 450.00, true);
  perform public._mark_supplier_invoice_paid_nucleo(v_f, date '2026-11-11', 'card', v_quien);
  update public.supplier_invoice set payment_entry_id = v_pago where id = v_f;

  -- 2 · LA PROVISIÓN DEL REGISTRO ------------------------------------------------------------------------------------------
  perform public._bank_casar_nucleo(v_reg, jsonb_build_object('tipo', 'asiento', 'entry_id', 'f5e939ee-f15e-43db-b932-2623bb135631'), 'seguro',
    'Ya estaba apuntado por el mismo importe: se enlaza, no se apunta otra vez.', '[]'::jsonb, 'folvy', null);
  v_r := public._journal_entry_proponer(v_e,
    jsonb_build_object('series', 3, 'fecha', date '2026-11-01', 'concepto', 'Registro Mercantil: la provisión de la D/2026/114909 es la del 02/10', 'source_type', 'manual', 'confianza', 'seguro',
                       'porque', 'El 3/187 usó la provisión del 22/10, que es de otra minuta. Octubre está cerrado: va al 01/11.', 'razones', '[]'::jsonb, 'documento', 'D/2026/114909'),
    jsonb_build_array(jsonb_build_object('cuenta', '55500000', 'debe', 200.00, 'haber', 0, 'comun', true, 'concepto', 'Registro Mercantil: provisión del 22/10, de otra minuta'),
                      jsonb_build_object('cuenta', '40000003', 'debe', 0, 'haber', 200.00, 'comun', true, 'concepto', 'Registro Mercantil: provisión del 02/10, de la D/2026/114909', 'tercero_id', v_registro)),
    '{}'::jsonb, v_quien, null);
  v_pase := (v_r ->> 'id')::uuid;
  perform public._journal_entry_validar(v_pase, v_quien);
  update public.conta_respaldo_pckqu4_bitrix set entry_id = v_pase where id = v_reg;

  -- LOS 4 PAGOS DE LA CONSTITUCIÓN, a la cuenta de su cliente (484,25 + 76,57 + 200,00 + 60,21 = 821,03), cada parte en el mes en que se pagó.
  -- Lo de octubre va al 31/10: es un traspaso sin IVA ni retención, que entra con el mes cerrado, y la salida a ERP10 empieza el 26/10.
  v_r := public._journal_entry_proponer(v_e,
    jsonb_build_object('series', 3, 'fecha', date '2026-10-31', 'concepto', 'Suplidos de una constitución: a la cuenta de su cliente', 'source_type', 'manual', 'confianza', 'seguro',
                       'porque', 'Notaría y Registro pagados el 22/10, con sus facturas a nombre del cliente. De los 484,25 de la notaría, 76,31 no tienen aún su factura.', 'razones', '[]'::jsonb),
    jsonb_build_array(jsonb_build_object('cuenta', '55500021', 'debe', 407.94, 'haber', 0, 'comun', true, 'documento', 'A-0002117', 'concepto', 'Notaría, factura A-0002117'),
                      jsonb_build_object('cuenta', '55500021', 'debe', 76.31, 'haber', 0, 'comun', true, 'concepto', 'Notaría, resto del cobro del 22/10: falta su factura'),
                      jsonb_build_object('cuenta', '55500021', 'debe', 76.57, 'haber', 0, 'comun', true, 'documento', 'A-0002118', 'concepto', 'Notaría, factura A-0002118'),
                      jsonb_build_object('cuenta', '55500021', 'debe', 200.00, 'haber', 0, 'comun', true, 'documento', 'D/2026/122012', 'concepto', 'Registro Mercantil, provisión de la D/2026/122012'),
                      jsonb_build_object('cuenta', '55500000', 'debe', 0, 'haber', 760.82, 'comun', true, 'concepto', 'Notaría y Registro del 22/10: ya tienen cliente')),
    '{}'::jsonb, v_quien, null);
  v_suplido := (v_r ->> 'id')::uuid;
  perform public._journal_entry_validar(v_suplido, v_quien);
  v_r := public._journal_entry_proponer(v_e,
    jsonb_build_object('series', 3, 'fecha', date '2026-11-13', 'concepto', 'Registro Mercantil, resto de una constitución: a la cuenta de su cliente', 'source_type', 'manual', 'confianza', 'seguro',
                       'porque', 'El resto de la D/2026/122012 (1,10) y su anuncio, BORME/2026/113123 (59,11), pagados el 13/11.', 'razones', '[]'::jsonb, 'documento', 'D/2026/122012'),
    jsonb_build_array(jsonb_build_object('cuenta', '55500021', 'debe', 60.21, 'haber', 0, 'comun', true, 'documento', 'D/2026/122012', 'concepto', 'Registro Mercantil, resto de la D/2026/122012 y BORME/2026/113123'),
                      jsonb_build_object('cuenta', '55500000', 'debe', 0, 'haber', 60.21, 'comun', true, 'concepto', 'Registro Mercantil del 13/11: ya tiene cliente')),
    '{}'::jsonb, v_quien, null);
  v_resto := (v_r ->> 'id')::uuid;
  perform public._journal_entry_validar(v_resto, v_quien);
  if (select count(*) from public.journal_entry j where j.status = 'validado' and (j.id, j.entry_date) in ((v_suplido, date '2026-10-31'), (v_resto, date '2026-11-13'))) <> 2 then
    raise exception 'QBO · Bitrix 29/12: los suplidos no quedan cada uno en su mes.';
  end if;

  -- 3 · QUÉ DOCUMENTO TIENE CADA UNO, O CUÁL LE FALTA ------------------------------------------------------------------------
  insert into public.conta_justificante_revision (movement_id, account_id, company_id, estado, documento, asiento, quien, el)
  select k.id, v_c.account_id, v_e, k.ahora, case when k.cliente is null then k.documento else format(k.documento, k.nombre) end, m.journal_entry_id, v_quien, now()
    from _pb k join public.bank_match m on m.movement_id = k.id and m.status = 'vivo'
  on conflict (movement_id) do update set estado = excluded.estado, documento = excluded.documento, asiento = excluded.asiento, quien = excluded.quien, el = excluded.el;

  -- Lo que ha salido. -----------------------------------------------------------------------------------------------------
  select count(*) filter (where x.estado = 'con_documento'), count(*) filter (where x.estado = 'falta') into v_n, v_suma
    from _pb k join public.bank_movement b on b.id = k.id and b.status = 'casado' join public.conta_justificante_revision x on x.movement_id = k.id and x.estado = k.ahora and x.quien = v_quien;
  if v_n <> 8 or v_suma <> 5 then raise exception 'QBO · Bitrix 29/12: con su documento % de 8 y con algo por traer % de 5.', v_n, v_suma; end if;
  if not exists (select 1 from public.supplier_invoice i where i.id = v_f and i.status = 'pagada' and i.journal_entry_id = v_gasto and i.payment_entry_id = v_pago and public._bank_recibida_pagado(i.id) = 450) then
    raise exception 'QBO · Bitrix 29/12: la C26/1675 no queda contabilizada y pagada.';
  end if;
  select string_agg(z.code || ' ' || (z.hay - z.antes), ', ') into v_mal from (
    select s.*, (select coalesce(sum(l.debit - l.credit), 0) from public.journal_line l join public.journal_entry j on j.id = l.entry_id
                  where l.company_account_id = s.id and j.status in ('validado', 'anulado')) hay from _pb_saldo s) z where z.hay - z.antes <> z.cambia;
  if v_mal is not null then raise exception 'QBO · Bitrix 29/12: hay cuentas que cambian otra cosa: %.', v_mal; end if;
  select count(*) into v_n from jsonb_array_elements(public.conta_erp10_por_salir(v_e, date '2026-11-01') -> 'partidas') p
   where (p ->> 'entry_id')::uuid in (v_gasto, v_pase, v_suplido, v_resto) and (p ->> 'sale')::boolean and p ->> 'clase' = 'asiento';
  if v_n <> 4 then raise exception 'QBO · Bitrix 29/12: a ERP10 saldrían % de los 4 asientos.', v_n; end if;
  raise notice 'QBO · Bitrix 29/12: 8 con su documento y 5 que ya dicen de quién son y qué les falta.';
end $$;

-- ==========================================================================================================================
-- LAS 14 COMPRAS PEQUEÑAS (329,16 €). Julio, 29/12, en la tarjeta: «Sí, a gasto sin factura». 12 van así (314,04); 2 resulta que sí tienen factura (15,12).
-- Comida 229,68 (5), taxi 30,50, Uber 42,70 (3 viajes y un ajuste de 1,36 a favor), música 23,98 (2) y Waylet 2,30 (2, aparcamiento).
--   E · 7 de octubre que el libro ya tenía por el total (traídos de ERP10): se enlazan con su asiento.
--   Y · 2 que ya estaban conciliados por el total: solo dicen que no llevan factura.
--   N · 3 que faltaba apuntar (31,24): 2 viajes a la 62900015 y 1 de Waylet a la 62900023, por el total, sin descontar el IVA.
--   F · 2 con su factura ya apuntada (traída de ERP10) y sin pagar (15,12): se pagan. La 1441 es de 16,43 y Uber cobró 13,97: los 2,46 bajan el gasto, como en la 5157
--       del 02/10 (3/191). De la 1781 el libro solo tiene los 0,15 del servicio: el 1,00 de la tasa municipal, que está en la misma factura, va a la 62900023.
do $$
declare
  v_e     constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_banco constant uuid := '0094f430-89a8-45b4-b115-bbae8f4cbda1';
  v_quien constant text := 'Claude (encargo de Julio, 29/12)';
  v_c public.company; r record; v_n int; v_suma numeric; v_mal text; v_res jsonb; v_asiento uuid; v_match uuid;
begin
  select * into v_c from public.company where id = v_e;
  if v_c.id is null then raise notice 'QBO · sin factura 29/12: aquí no está la empresa de QBO: nada que hacer.'; return; end if;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);

  create temp table _sf on commit drop as
  select * from (values
    ('bbeeccbe-37b4-4c29-af26-4e23cbbb04af'::uuid, date '2026-10-02', -25.65, 'E', '62900016', '31fcd5b9-8aaf-4a2b-8154-c607c40c314e'::uuid, null::text),
    ('2fbd9255-42c9-46e3-982c-6bb7cc582aa8', '2026-10-04', -54.69, 'E', '62900016', '2110843d-1f51-4fd4-8ff5-6b238b82d0b3', null),
    ('1634abc3-c86b-4d94-9122-0e57d5b3ec95', '2026-10-12', -55.99, 'E', '62900016', 'b702b645-4835-4df7-9615-8ffde5d1ec48', null),
    ('8f34acd0-679f-4984-9a22-1412b13f9088', '2026-10-13', -55.39, 'E', '62900016', '0cfc0fb7-4987-45e8-af72-9c7c625d43c0', null),
    ('ad3dd67f-3121-4fb8-802d-46fcf65692f7', '2026-10-14', -37.96, 'E', '62900016', '94bfdd31-1935-4ca3-8024-3b469bd92815', null),
    ('7929c240-4e34-42b2-a044-846ae86a14a6', '2026-10-13',   1.36, 'E', '62900015', '3b9a6d43-7d77-4b1e-a496-01b98510c24c', null),
    ('4ee39fc6-79ae-4b2c-9954-611addaa5e8b', '2026-10-16', -30.50, 'E', '62900015', '1906fc70-ca2a-40ed-bd86-e322b095742b', null),
    ('b7a818a4-378e-4a49-9d3d-dd279a317e4b', '2026-10-28', -11.99, 'Y', '62900007', 'd5b9b100-4b63-4ae4-80e4-5ceebcc4f0ae', null),
    ('e161e1a0-9b2c-4b12-a5bc-39b6773fe906', '2026-11-28', -11.99, 'Y', '62900007', 'a4eb4e92-82e3-42fb-bd6d-cc0af18158a8', null),
    ('601855e5-cb48-45a1-a768-f5fe2b36f89a', '2026-11-04', -13.97, 'F', '40000341', null, 'Pago de la factura 1441 de Uber'),
    ('a0cd2385-0f32-4644-812f-42973b439f22', '2026-11-21', -16.11, 'N', '62900015', null, 'Viaje de Uber'),
    ('b7fd8fcc-a0ff-4bff-a8d0-9a81ef3a19fc', '2026-12-15', -13.98, 'N', '62900015', null, 'Viaje de Uber'),
    ('a8877b74-c92c-4efa-874f-f8fe2d23ae54', '2026-11-24',  -1.15, 'F', '40000344', null, 'Pago de la factura 1781 de aparcamiento'),
    ('29ff7cc5-26ff-43a8-a652-fa543b8c47b4', '2026-11-25',  -1.15, 'N', '62900023', null, 'Aparcamiento, por Waylet')
  ) t(id, fecha, importe, grupo, cuenta, asiento, concepto);
  -- Las 2 facturas: cuál paga cada cargo, por cuánto, y la otra pata.
  create temp table _sf_fac on commit drop as
  select f.*, i.raw_document_url documento, (select l.party_id from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id = i.journal_entry_id and a.code = f.cuenta) tercero
    from (values
      ('601855e5-cb48-45a1-a768-f5fe2b36f89a'::uuid, '9c1e3f32-8b86-4ae9-b242-1ec24b2ff381'::uuid, '1441', 16.43, '40000341', '62900015', -2.46, 'Factura 1441 (FFDFJFAE-03-2026-0301441), de Drive: Uber cobró 13,97 de los 16,43'),
      ('a8877b74-c92c-4efa-874f-f8fe2d23ae54', '58d54cf6-b890-4f89-844c-7e96632a84ac', '1781', 0.15, '40000344', '62900023', 1.00, 'Factura 1781 (FER-A26-02291781), de Drive: 1,00 de tasa y 0,15 de servicio')
    ) f(mov, factura, numero, total, cuenta, otra, resto, texto)
    join public.supplier_invoice i on i.id = f.factura and i.company_id = v_e and i.invoice_number = f.numero and i.grand_total = f.total and i.status = 'aprobada'
     and i.paid_at is null and i.discarded_at is null and i.payment_entry_id is null and i.raw_document_url is not null and public._bank_recibida_pagado(i.id) = 0;

  -- LA GUARDA: lo medido el 29/12. ---------------------------------------------------------------------------------------
  perform 1 from public.bank_movement b where b.id in (select id from _sf) order by b.id for update;
  select count(*), sum(b.amount) into v_n, v_suma from _sf k join public.bank_movement b on b.id = k.id
   where b.company_id = v_e and b.treasury_account_id = v_banco and b.op_date = k.fecha and b.amount = k.importe
     and case k.grupo when 'E' then b.status = 'antes_corte_sin_pareja' when 'Y' then b.status = 'casado' else b.status in ('por_aclarar', 'propuesto') and not b.before_cutover end
     and case k.grupo when 'Y' then exists (select 1 from public.bank_match m where m.movement_id = b.id and m.status = 'vivo' and m.journal_entry_id = k.asiento)
              else not exists (select 1 from public.bank_match m where m.movement_id = b.id and m.status = 'vivo') end;
  if v_n <> 14 or v_suma <> -329.16 then raise exception 'QBO · sin factura 29/12: de los 14 movimientos están como se midieron % (%).', v_n, v_suma; end if;
  if exists (select 1 from public.conta_justificante_revision x where x.movement_id in (select id from _sf)) then
    raise exception 'QBO · sin factura 29/12: alguno ya dice qué documento tiene (¿ya aplicada?). No se toca nada.';
  end if;
  -- Las 2 facturas, sin pagar tampoco en su cuenta.
  perform 1 from public.supplier_invoice i where i.id in (select factura from _sf_fac) for update;
  if (select count(*) from _sf_fac f where f.tercero is not null
       and (select sum(l.debit - l.credit) from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
             where a.company_id = v_e and a.code = f.cuenta and j.status in ('validado', 'anulado')) = -f.total) <> 2 then
    raise exception 'QBO · sin factura 29/12: la 1441 o la 1781 no están apuntadas y sin pagar.';
  end if;
  -- Los 9 que ya estaban en los libros: por el total contra su gasto, sin IVA; y los 7 de octubre, sin conciliar con otro.
  select count(*) into v_n from _sf k join public.journal_entry j on j.id = k.asiento and j.company_id = v_e and j.status = 'validado' and j.entry_date = k.fecha
   where (select count(*) = 2 and bool_and(case a.code when '57200000' then l.debit - l.credit = k.importe when k.cuenta then l.debit - l.credit = -k.importe else false end)
            from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id = j.id)
     and (k.grupo = 'Y' or not exists (select 1 from public.bank_match m where m.journal_entry_id = j.id and m.status = 'vivo'));
  if v_n <> 9 then raise exception 'QBO · sin factura 29/12: de los 9 asientos que ya estaban valen %.', v_n; end if;
  -- La regla de oro, para los 5 que se apuntan (3 de gasto y 2 pagos): ni un asiento suelto por ese importe a diez días o menos, ni una factura sin pagar.
  select string_agg(k.fecha || ' ' || k.importe, ', ') into v_mal from _sf k where k.grupo in ('N', 'F') and (
       exists (select 1 from public.journal_entry j join public.journal_line l on l.entry_id = j.id join public.company_account a on a.id = l.company_account_id
                where j.company_id = v_e and j.status in ('propuesto', 'borrador', 'validado') and a.code in ('57200000', '57200001') and l.debit - l.credit = k.importe
                  and j.entry_date between k.fecha - 10 and k.fecha + 10 and not exists (select 1 from public.bank_match m where m.journal_entry_id = j.id and m.status = 'vivo'))
    or exists (select 1 from public.supplier_invoice i where i.company_id = v_e and i.grand_total = -k.importe and i.discarded_at is null and i.paid_at is null
                and i.status not in ('anulada', 'pagada', 'descartada') and i.invoice_date between k.fecha - 60 and k.fecha + 60));
  if v_mal is not null then raise exception 'QBO · sin factura 29/12: puede que ya estén apuntados: %.', v_mal; end if;
  create temp table _sf_saldo on commit drop as
  select z.code, z.cambia, a.id, (select coalesce(sum(l.debit - l.credit), 0) from public.journal_line l join public.journal_entry j on j.id = l.entry_id
                                   where l.company_account_id = a.id and j.status in ('validado', 'anulado')) antes
    from (values ('57200000', -46.36), ('62900015', 27.63), ('62900023', 2.15), ('40000341', 16.43), ('40000344', 0.15), ('62900016', 0.00), ('62900007', 0.00)) z(code, cambia)
    join public.company_account a on a.company_id = v_e and a.code = z.code;
  if (select count(*) from _sf_saldo) <> 7 or (select sum(cambia) from _sf_saldo) <> 0 then raise exception 'QBO · sin factura 29/12: falta alguna cuenta o no suma.'; end if;

  -- Cómo estaban los 14 y las 2 facturas.
  insert into public.conta_respaldo_pckqu4_bitrix (id, antes, factura, entry_id)
  select b.id, to_jsonb(b), (select to_jsonb(i) from _sf_fac f join public.supplier_invoice i on i.id = f.factura where f.mov = b.id),
         (select m.journal_entry_id from public.bank_match m where m.movement_id = b.id and m.status = 'vivo')
    from _sf k join public.bank_movement b on b.id = k.id;

  -- 1 · ENLAZAR LOS 7 DE OCTUBRE Y APUNTAR LOS 3 -----------------------------------------------------------------------------
  for r in select * from _sf where grupo in ('E', 'N') order by fecha, id loop
    perform public._bank_casar_nucleo(r.id,
      case when r.grupo = 'E' then jsonb_build_object('tipo', 'asiento', 'entry_id', r.asiento)
           else jsonb_build_object('tipo', 'cuenta', 'concepto', r.concepto, 'lineas', jsonb_build_array(jsonb_build_object('cuenta', r.cuenta, 'importe', abs(r.importe)))) end,
      'seguro',
      case when r.grupo = 'E' then 'Ya estaba apuntado por el mismo importe: se enlaza, no se apunta otra vez.'
           else 'Gasto sin factura: a la ' || r.cuenta || ', el importe entero, sin descontar el IVA. Lo decidió Julio el 29/12.' end,
      '[]'::jsonb, 'folvy', null);
  end loop;

  -- LOS 2 QUE PAGAN SU FACTURA.
  for r in select f.*, k.fecha, k.importe, k.concepto from _sf_fac f join _sf k on k.id = f.mov order by k.fecha loop
    v_res := public._journal_entry_proponer(v_e,
      jsonb_build_object('series', 3, 'fecha', r.fecha, 'concepto', r.concepto, 'source_type', 'manual', 'confianza', 'seguro', 'porque', r.texto, 'razones', '[]'::jsonb,
                         'party_id', r.tercero, 'documento', r.numero),
      jsonb_build_array(jsonb_build_object('cuenta', r.cuenta, 'debe', r.total, 'haber', 0, 'comun', true, 'documento', r.numero, 'tercero_id', r.tercero),
                        jsonb_build_object('cuenta', '57200000', 'debe', 0, 'haber', -r.importe, 'comun', true, 'documento', r.numero),
                        jsonb_build_object('cuenta', r.otra, 'debe', greatest(r.resto, 0), 'haber', greatest(-r.resto, 0), 'comun', true, 'documento', r.numero)),
      '{}'::jsonb, v_quien, null);
    v_asiento := (v_res ->> 'id')::uuid;
    perform public._journal_entry_validar(v_asiento, v_quien);
    perform public._bank_casar_nucleo(r.mov, jsonb_build_object('tipo', 'asiento', 'entry_id', v_asiento), 'seguro', 'Paga la factura ' || r.numero || ', que ya estaba apuntada y sin pagar.', '[]'::jsonb, 'folvy', null);
    select m.id into v_match from public.bank_match m where m.movement_id = r.mov and m.status = 'vivo';
    insert into public.bank_match_item (account_id, match_id, supplier_invoice_id, amount, marked_by_bank) values (v_c.account_id, v_match, r.factura, r.total, true);
    perform public._mark_supplier_invoice_paid_nucleo(r.factura, r.fecha, 'card', v_quien);
    update public.supplier_invoice set payment_entry_id = v_asiento where id = r.factura;
  end loop;

  -- 2 · POR QUÉ NO LLEVAN FACTURA, O CUÁL ES ------------------------------------------------------------------------------------------
  insert into public.conta_justificante_revision (movement_id, account_id, company_id, estado, documento, motivo, asiento, quien, el)
  select k.id, v_c.account_id, v_e, case when f.mov is null then 'no_lleva' else 'con_documento' end, coalesce(f.texto, 'Ninguno: se lleva a gasto sin factura'),
         case when f.mov is null then 'Gasto pequeño sin factura, sin descontar el IVA (Julio, 29/12)' end, m.journal_entry_id, v_quien, now()
    from _sf k join public.bank_match m on m.movement_id = k.id and m.status = 'vivo' left join _sf_fac f on f.mov = k.id;

  -- Lo que ha salido. -----------------------------------------------------------------------------------------------------
  select count(*) into v_n from _sf k join public.bank_movement b on b.id = k.id and b.status = 'casado' join public.bank_match m on m.movement_id = k.id and m.status = 'vivo'
    join public.journal_entry j on j.id = m.journal_entry_id and j.status = 'validado' and j.entry_date = k.fecha and (k.asiento is null or j.id = k.asiento)
    join public.conta_justificante_revision x on x.movement_id = k.id and x.estado = case k.grupo when 'F' then 'con_documento' else 'no_lleva' end and x.asiento = j.id;
  if v_n <> 14 then raise exception 'QBO · sin factura 29/12: quedan cerrados % de 14.', v_n; end if;
  select count(*) into v_n from _sf_fac f join public.supplier_invoice i on i.id = f.factura and i.status = 'pagada' and public._bank_recibida_pagado(i.id) = f.total;
  if v_n <> 2 then raise exception 'QBO · sin factura 29/12: quedan pagadas % de las 2 facturas.', v_n; end if;
  select string_agg(z.code || ' ' || (z.hay - z.antes), ', ') into v_mal from (
    select s.*, (select coalesce(sum(l.debit - l.credit), 0) from public.journal_line l join public.journal_entry j on j.id = l.entry_id
                  where l.company_account_id = s.id and j.status in ('validado', 'anulado')) hay from _sf_saldo s) z where z.hay - z.antes <> z.cambia;
  if v_mal is not null then raise exception 'QBO · sin factura 29/12: hay cuentas que cambian otra cosa: %.', v_mal; end if;
  raise notice 'QBO · sin factura 29/12: 14 movimientos cerrados (329,16): 12 sin factura y 2 que pagan la suya.';
end $$;

-- Lo que esos cambios dejan para el final (disparadores aplazados), aquí: así el ensayo también lo ve.
set constraints all immediate;
