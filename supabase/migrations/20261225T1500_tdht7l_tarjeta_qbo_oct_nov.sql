-- supabase/migrations/20261225T1500_tdht7l_tarjeta_qbo_oct_nov.sql
--
-- QBO · LA TARJETA DE CRÉDITO, extractos de octubre y de noviembre de 2026. Solo la empresa de QBO (58e574ec-…). Ni nombres de personas ni datos de la
-- tarjeta aquí (T11). Encargo de Julio, 25/12: el 4T completo, conciliado y preparado para el cierre.
--
-- Qué hace:
--   1 · CARGA los dos extractos en su cuenta de Bancos, que ya existía vacía: 14 movimientos. Octubre acaba en −108,89 y noviembre en −1.256,83, que es
--       lo que el banco dice que queda aplazado.
--   2 · APUNTA y concilia 12, uno a uno, como se viene haciendo en ERP10: la operación contra la 57200001, y cada recibo que paga el banco, de la
--       52010001 (donde ya está, pagado por el banco) a la 57200001:
--       F · la compra de Apple, contra su factura, que ya estaba en los libros y sin pagar (−1.403,00).
--       P · dos cargos de OpenAI, a su cuenta de proveedor (−36,90). Sus dos facturas van aparte: son de fuera de la UE y se meten en ERP10.
--       A · cuatro cargos de facturas que son de la autónoma, a la 55100001, igual que las de TeamViewer que aprobó Julio el 23/12 (−188,40).
--       D · la devolución de OpenAI, a su gasto (+3,62).
--       G · los intereses de aplazar y la comisión del cajero (−41,04).
--       R · los dos recibos que ya pagó el banco (+908,89).
--   3 · DEJA «por aclarar» 2, diciendo qué falta: una retirada de efectivo de 50,00 y un cargo de viajes de 450,00.
--
-- LA FECHA: el movimiento lleva la suya. El asiento también, salvo en los seis de antes del 26/10, que van al 01/11 (el día del recibo): ERP10 no recibe
-- lo anterior al 26/10, y lo de septiembre es de un trimestre presentado. La operación y su día van en el concepto.
--
-- PARA, sin tocar nada, si algo no es lo medido el 25/12: la cuenta de la tarjeta ya tiene movimientos; hay apuntes de más en la 57200001 desde el 01/10
-- (la regla de oro, Julio 22/12); no están los dos recibos del banco; la factura de Apple ya está pagada; o si no suma.
--
-- autorizo: 20261225T1500_tdht7l_tarjeta_qbo_oct_nov.sql (encargo de Julio, 25/12).
-- destruye: update en supplier_invoice (el asiento del pago de una factura) y en bank_movement (los dos por aclarar, recién cargados). Con su respaldo
-- (conta_respaldo_tdht7l_tarjeta). Nada en el camino del pedido.
-- SIN VUELTA ATRÁS, a propósito: un asiento validado no se borra, y a los minutos está en ERP10. Uno mal puesto se deshace en Bancos.

create table if not exists public.conta_respaldo_tdht7l_tarjeta (
  movement_id uuid primary key,
  n           int not null unique,
  grupo       text not null check (grupo in ('F', 'P', 'A', 'D', 'G', 'R', 'X')),
  factura     jsonb,
  entry_id    uuid,
  at          timestamptz not null default now()
);
comment on table public.conta_respaldo_tdht7l_tarjeta is
  'QBO · la tarjeta de crédito, octubre y noviembre de 2026 (25/12): los 14 movimientos que cargó la 20261225T1500, su asiento y la factura que paga, como estaba. Se puede borrar cuando el 4T de 2026 esté presentado.';
alter table public.conta_respaldo_tdht7l_tarjeta enable row level security;
revoke all on public.conta_respaldo_tdht7l_tarjeta from public, anon, authenticated;

select pg_advisory_xact_lock(hashtextextended('conta_traer:58e574ec-012a-4483-9f5b-3501cc023ba4', 0));

do $$
declare
  v_e       constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_tarjeta constant uuid := 'd3d695e6-4fec-4ccf-a39a-92074c80ac23';
  v_quien   constant text := 'Claude (encargo de Julio, 25/12)';
  v_c public.company; v_f public.supplier_invoice; r record; v_n int; v_suma numeric; v_banco numeric; v_r jsonb; v_movs jsonb; v_entry uuid; v_openai uuid; v_apple uuid;
  v_porque text; v_agencia text;
begin
  select * into v_c from public.company where id = v_e;
  if v_c.id is null then raise notice 'QBO · tarjeta 25/12: aquí no está la empresa de QBO: nada que hacer.'; return; end if;
  if exists (select 1 from public.conta_respaldo_tdht7l_tarjeta) then raise exception 'QBO · tarjeta 25/12: el respaldo ya tiene filas (¿ya aplicada?). No se toca nada.'; end if;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);

  -- Los 14. «extracto»: 1, el de octubre; 2, el de noviembre. «dia»: el del asiento, si no es el del movimiento.
  create temp table _td on commit drop as
  select * from (values
    ( 1, 1, date '2026-09-25', -18.31,   'P', '40000033', date '2026-11-01', 'OpenAI, 20,00 USD',            'Tarjeta: OpenAI, factura 826035E6-0024 (20,00 USD, cargo del 25/09)', 'Factura 826035E6-0024, en la carpeta de Drive', 'con_documento'),
    ( 2, 1, date '2026-09-26',   3.62,   'D', '62900007', date '2026-11-01', 'OpenAI, devolución de 4,20 USD', 'Tarjeta: OpenAI devuelve el IVA de la factura 826035E6-0022 (4,20 USD, 26/09)', 'Extracto de la tarjeta de octubre y factura 826035E6-0022', 'con_documento'),
    ( 3, 1, date '2026-10-01', -55.00,   'A', '55100001', date '2026-11-01', 'Fiscalidad desde 1',            'Fiscalidad desde 1, factura 1514 de la autónoma pagada por QBO (cargo del 01/10)', 'Factura 1514, en los libros de la autónoma', 'con_documento'),
    ( 4, 1, date '2026-10-01', -39.20,   'A', '55100001', date '2026-11-01', 'Google Workspace',              'Google Workspace de septiembre, factura de la autónoma pagada por QBO (cargo del 01/10)', 'Factura 5694591152, a nombre de la autónoma, en la carpeta de Drive', 'con_documento'),
    ( 5, 2, date '2026-10-25', -50.00,   'X', null,       null,              'Retirada de efectivo en cajero', null, 'Falta saber en qué se usó el efectivo, y su tique', 'falta'),
    ( 6, 2, date '2026-10-25', -1403.00, 'F', '40000018', date '2026-11-01', 'Apple Store',                   'Pago con tarjeta de la factura 4471 de Apple (cargo del 25/10)', null, null),
    ( 7, 2, date '2026-10-25', -18.59,   'P', '40000033', date '2026-11-01', 'OpenAI, 20,00 USD',             'Tarjeta: OpenAI, factura 826035E6-0025 (20,00 USD, cargo del 25/10)', 'Factura 826035E6-0025', 'con_documento'),
    ( 8, 2, date '2026-11-01', 108.89,   'R', '52010001', null,              'Recibo de octubre, pagado por el banco', 'Tarjeta: recibo de octubre', 'Extracto de la tarjeta de octubre', 'no_lleva'),
    ( 9, 2, date '2026-11-01', -55.00,   'A', '55100001', null,              'Fiscalidad desde 1',            'Fiscalidad desde 1, factura 1735 de la autónoma pagada por QBO', 'Factura 1735, en los libros de la autónoma', 'con_documento'),
    (10, 2, date '2026-11-01', -39.20,   'A', '55100001', null,              'Google Workspace',              'Google Workspace de octubre, factura de la autónoma pagada por QBO', 'Factura 5732046202, a nombre de la autónoma, en la carpeta de Drive', 'con_documento'),
    (11, 2, date '2026-11-11', -450.00,  'X', null,       null,              'Agencia de viajes',             null, 'Falta la factura y saber de quién es el viaje', 'falta'),
    (12, 2, date '2026-12-01', -37.04,   'G', '66230000', null,              'Intereses por aplazar el pago', 'Tarjeta: intereses de aplazar el recibo de noviembre', 'Extracto de la tarjeta de noviembre', 'no_lleva'),
    (13, 2, date '2026-12-01', -4.00,    'G', '66900000', null,              'Comisión de la retirada de efectivo', 'Tarjeta: comisión de la retirada de efectivo', 'Extracto de la tarjeta de noviembre', 'no_lleva'),
    (14, 2, date '2026-12-01', 800.00,   'R', '52010001', null,              'Recibo de noviembre, pagado por el banco', 'Tarjeta: recibo de noviembre', 'Extracto de la tarjeta de noviembre', 'no_lleva')
  ) t(n, extracto, fecha, importe, grupo, cuenta, dia, texto, concepto, documento, estado);

  -- LA GUARDA: lo medido el 25/12. ---------------------------------------------------------------------------------------
  if not exists (select 1 from public.treasury_account t where t.id = v_tarjeta and t.company_id = v_e and t.kind = 'card') or public._bank_cuenta_572(v_tarjeta) is distinct from '57200001' then
    raise exception 'QBO · tarjeta 25/12: la cuenta de la tarjeta no es la medida.';
  end if;
  if exists (select 1 from public.bank_movement b where b.treasury_account_id = v_tarjeta) or exists (select 1 from public.bank_statement s where s.treasury_account_id = v_tarjeta) then
    raise exception 'QBO · tarjeta 25/12: la tarjeta ya tiene movimientos cargados.';
  end if;
  -- La regla de oro: en la 57200001, desde el 01/10, solo los tres apuntes de ERP10 del recibo de septiembre, y ninguno esperando. En la 52010001, solo los dos recibos.
  select count(*) filter (where j.entry_date >= date '2026-10-01'), coalesce(sum(l.debit - l.credit), 0) into v_n, v_suma
    from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
   where j.company_id = v_e and j.status in ('propuesto', 'borrador', 'validado') and a.code = '57200001';
  if v_n <> 3 or v_suma <> 0 then raise exception 'QBO · tarjeta 25/12: en la 57200001 hay % apuntes desde el 01/10 y su saldo es %: puede que algo ya esté apuntado.', v_n, v_suma; end if;
  select count(*) filter (where j.entry_date >= date '2026-11-01'), coalesce(sum(l.debit - l.credit), 0) into v_n, v_suma
    from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
   where j.company_id = v_e and j.status in ('propuesto', 'borrador', 'validado') and a.code = '52010001';
  if v_n <> 2 or v_suma <> 908.89 then raise exception 'QBO · tarjeta 25/12: en la 52010001 hay % recibos desde el 01/11 y su saldo es %, no 908,89.', v_n, v_suma; end if;
  -- Por si alguno se apuntó sin la tarjeta: nada del mismo importe en su cuenta desde el 25/09, fuera de lo ya apuntado por la 57200001.
  select string_agg(k.fecha || ' ' || k.importe, ', ') into v_porque from _td k
   where k.grupo in ('P', 'A', 'D', 'G', 'F') and exists (
     select 1 from public.journal_entry j join public.journal_line l on l.entry_id = j.id join public.company_account a on a.id = l.company_account_id
      where j.company_id = v_e and j.status in ('propuesto', 'borrador', 'validado') and j.entry_date >= date '2026-09-25' and a.code = k.cuenta
        and case when k.importe < 0 then l.debit else l.credit end = abs(k.importe)
        and not exists (select 1 from public.journal_line l2 join public.company_account a2 on a2.id = l2.company_account_id where l2.entry_id = j.id and a2.code = '57200001'));
  if v_porque is not null then raise exception 'QBO · tarjeta 25/12: puede que ya estén apuntados: %.', v_porque; end if;
  select * into v_f from public.supplier_invoice where id = 'f35ddbd4-9417-44e9-a976-eee7c5a44515' and company_id = v_e for update;
  if v_f.id is null or v_f.status <> 'aprobada' or v_f.grand_total <> 1403 or v_f.paid_at is not null or v_f.payment_entry_id is not null or public._bank_recibida_pagado(v_f.id) <> 0 then
    raise exception 'QBO · tarjeta 25/12: la factura de Apple no está como se midió (sin pagar, 1.403,00).';
  end if;
  select pr.party_id into v_openai from public.party_role pr where pr.role = 'supplier' and pr.account_id = v_c.account_id and pr.supplier_id = 'c6075f48-5dec-410b-9cb2-ea44adb425b0' limit 1;
  select pr.party_id into v_apple from public.party_role pr where pr.role = 'supplier' and pr.account_id = v_c.account_id and pr.supplier_id = v_f.supplier_id limit 1;
  if v_openai is null or v_apple is null then raise exception 'QBO · tarjeta 25/12: falta la ficha de un proveedor.'; end if;
  select sum(l.debit - l.credit) into v_banco from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
   where j.company_id = v_e and j.status = 'validado' and a.code = '57200000';

  -- El nombre de la agencia, de la base.
  select a.name into v_agencia from public.company_account a where a.company_id = v_e and a.code = '40000335';
  update _td set texto = coalesce(v_agencia, texto) where n = 11;

  -- 1 · LOS DOS EXTRACTOS -------------------------------------------------------------------------------------------------
  for r in select * from (values (1, 'Extracto de la tarjeta de crédito, octubre de 2026', date '2026-09-22', date '2026-10-21', 0.00, -108.89),
                                 (2, 'Extracto de la tarjeta de crédito, noviembre de 2026', date '2026-10-22', date '2026-12-01', -108.89, -1256.83)) x(extracto, nombre, desde, hasta, inicial, final) loop
    select jsonb_agg(jsonb_build_object('fecha', k.fecha, 'importe', k.importe, 'concepto_banco', k.texto, 'concepto_limpio', k.texto, 'tipo', case when k.grupo in ('G', 'R') then null else 'tarjeta' end,
                       'huella', format('%s|%s||||1', k.fecha, (k.importe * 100)::int), 'huella_suave', format('%s|%s|1', k.fecha, (k.importe * 100)::int))
                     || case when k.n in (1, 7) then jsonb_build_object('divisa_origen', 'USD', 'importe_origen', -20.00)
                             when k.n = 2 then jsonb_build_object('divisa_origen', 'USD', 'importe_origen', 4.20) else '{}'::jsonb end order by k.n)
      into v_movs from _td k where k.extracto = r.extracto;
    v_r := public.bank_importar(v_tarjeta, 'fichero', 'pdf:tarjeta', r.nombre, null, r.desde, r.hasta, r.inicial, r.final, null, null, v_movs);
    if (v_r ->> 'nuevos')::int <> jsonb_array_length(v_movs) or (v_r ->> 'posibles_repetidos')::int <> 0 then raise exception 'QBO · tarjeta 25/12: el extracto % no ha entrado entero: %.', r.extracto, v_r; end if;
  end loop;
  insert into public.conta_respaldo_tdht7l_tarjeta (movement_id, n, grupo, factura)
  select b.id, k.n, k.grupo, case when k.grupo = 'F' then to_jsonb(v_f) end
    from _td k join public.bank_movement b on b.treasury_account_id = v_tarjeta and b.op_date = k.fecha and b.amount = k.importe;
  if (select count(*) from public.conta_respaldo_tdht7l_tarjeta) <> 14 then raise exception 'QBO · tarjeta 25/12: no están los 14 movimientos.'; end if;

  -- 2 · LOS 12 -----------------------------------------------------------------------------------------------------------
  for r in select k.*, b.movement_id id, case k.grupo when 'P' then v_openai when 'F' then v_apple end tercero
             from _td k join public.conta_respaldo_tdht7l_tarjeta b on b.n = k.n where k.grupo <> 'X' order by k.n loop
    v_porque := case r.grupo when 'F' then 'Paga su factura, que ya estaba en los libros.' when 'P' then 'A la cuenta de su proveedor; su factura va aparte.'
                             when 'A' then 'Factura de la autónoma pagada por QBO: a la 55100001, como las aprobadas por Julio el 23/12.' when 'D' then 'Menos gasto: devuelve el IVA que cobró de más.'
                             when 'G' then 'Lo cobra el banco en el recibo de la tarjeta.' else 'El recibo que ya pagó el banco.' end;
    if r.dia is not null then
      v_r := public._journal_entry_proponer(v_e,
        jsonb_strip_nulls(jsonb_build_object('fecha', r.dia, 'series', 3, 'concepto', r.concepto, 'source_type', 'manual', 'confianza', 'seguro', 'porque', v_porque, 'razones', '[]'::jsonb, 'party_id', r.tercero)),
        jsonb_build_array(jsonb_build_object('cuenta', '57200001', 'debe', greatest(r.importe, 0), 'haber', greatest(-r.importe, 0), 'concepto', r.concepto, 'comun', true),
                          jsonb_strip_nulls(jsonb_build_object('cuenta', r.cuenta, 'debe', greatest(-r.importe, 0), 'haber', greatest(r.importe, 0), 'concepto', r.concepto, 'comun', true, 'tercero_id', r.tercero))),
        '{}'::jsonb, v_quien, null);
      v_entry := (v_r ->> 'id')::uuid;
      perform public._journal_entry_validar(v_entry, v_quien);
      v_r := public._bank_casar_nucleo(r.id, jsonb_build_object('tipo', 'asiento', 'entry_id', v_entry), 'seguro', v_porque, '[]'::jsonb, 'folvy', null);
      if r.grupo = 'F' then
        insert into public.bank_match_item (account_id, match_id, supplier_invoice_id, amount, marked_by_bank) values (v_c.account_id, (v_r ->> 'match')::uuid, v_f.id, -r.importe, true);
        perform public._mark_supplier_invoice_paid_nucleo(v_f.id, r.fecha, 'card', v_quien);
        update public.supplier_invoice set payment_entry_id = v_entry where id = v_f.id;
      end if;
    else
      v_r := public._bank_casar_nucleo(r.id, jsonb_build_object('tipo', 'cuenta', 'concepto', r.concepto, 'lineas', jsonb_build_array(jsonb_build_object('cuenta', r.cuenta, 'importe', abs(r.importe)))),
               'seguro', v_porque, '[]'::jsonb, 'folvy', null);
      v_entry := (v_r ->> 'asiento')::uuid;
    end if;
    update public.conta_respaldo_tdht7l_tarjeta set entry_id = v_entry where movement_id = r.id;
  end loop;

  -- 3 · LOS DOS QUE FALTAN, Y QUÉ DOCUMENTO TIENE CADA UNO ---------------------------------------------------------------------
  update public.bank_movement b set status = 'por_aclarar', reason = k.documento || '.', updated_at = now()
    from _td k join public.conta_respaldo_tdht7l_tarjeta x on x.n = k.n where b.id = x.movement_id and k.grupo = 'X';
  insert into public.conta_justificante_revision (movement_id, account_id, company_id, estado, documento, motivo, asiento, quien, el)
  select x.movement_id, v_c.account_id, v_e, k.estado, k.documento,
         case when k.grupo = 'G' then 'Lo cobra el banco: basta el extracto' when k.grupo = 'R' then 'Es el pago de la propia tarjeta: basta el extracto' end, x.entry_id, v_quien, now()
    from _td k join public.conta_respaldo_tdht7l_tarjeta x on x.n = k.n where k.estado is not null;

  -- Lo que ha salido. -----------------------------------------------------------------------------------------------------
  select count(distinct j.id), sum(l.debit - l.credit) into v_n, v_suma from public.conta_respaldo_tdht7l_tarjeta x join public.journal_entry j on j.id = x.entry_id and j.status = 'validado'
    join public.bank_movement b on b.id = x.movement_id and b.status = 'casado'
    join public.bank_match m on m.movement_id = x.movement_id and m.status = 'vivo' and m.journal_entry_id = j.id
    join public.journal_line l on l.entry_id = j.id join public.company_account a on a.id = l.company_account_id where a.code = '57200001';
  if v_n <> 12 or v_suma <> -756.83 then raise exception 'QBO · tarjeta 25/12: los asientos son % y suman % en la tarjeta.', v_n, v_suma; end if;
  -- El cuadre: el recibo del banco se queda a 0, y la tarjeta en lo aplazado (1.256,83) menos los dos que faltan (500,00).
  select coalesce(sum(l.debit - l.credit), 0) into v_suma from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
   where j.company_id = v_e and j.status = 'validado' and a.code = '52010001';
  if v_suma <> 0 then raise exception 'QBO · tarjeta 25/12: la 52010001 se queda en % y no en 0.', v_suma; end if;
  select sum(l.debit - l.credit) into v_suma from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
   where j.company_id = v_e and j.status = 'validado' and a.code = '57200001';
  if v_suma <> -1256.83 + 500.00 then raise exception 'QBO · tarjeta 25/12: la 57200001 se queda en % y no en −756,83.', v_suma; end if;
  select sum(l.debit - l.credit) into v_suma from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
   where j.company_id = v_e and j.status = 'validado' and a.code = '57200000';
  if v_suma <> v_banco then raise exception 'QBO · tarjeta 25/12: ha movido el saldo del banco.'; end if;
  if (select status from public.supplier_invoice where id = v_f.id) <> 'pagada' then raise exception 'QBO · tarjeta 25/12: la factura de Apple no ha quedado pagada.'; end if;
  -- Los doce salen solos a ERP10: ninguno se queda frenado.
  select count(*) into v_n from jsonb_array_elements(public.conta_erp10_por_salir(v_e, date '2026-12-01') -> 'partidas') p
    join public.conta_respaldo_tdht7l_tarjeta x on x.entry_id = (p ->> 'entry_id')::uuid where (p ->> 'sale')::boolean and p ->> 'clase' = 'asiento';
  if v_n <> 12 then raise exception 'QBO · tarjeta 25/12: a ERP10 saldrían % y no 12.', v_n; end if;
  raise notice 'QBO · tarjeta 25/12: 14 movimientos cargados, 12 apuntados y conciliados (−756,83) y 2 por aclarar (−500,00).';
end $$;

-- Lo que esos cambios dejan para el final (disparadores aplazados), aquí: así el ensayo también lo ve.
set constraints all immediate;
