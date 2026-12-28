-- supabase/migrations/20261229T0300_o8phjc_qbo_repetidas_octubre.sql
--
-- QBO · LAS 5 COMPRAS DE OCTUBRE QUE ESTABAN DOS VECES (278,59). Solo la empresa de QBO (58e574ec-…). Ni nombres de personas ni NIF aquí (T11).
-- Encargo de Julio, 28/12: las borró él en ERP10 («borradas las 5 facturas»), y esto deja Sumied igual, con sus pagos bien puestos.
--
-- ERP10 se ha llevado con ellas 3 de sus pagos (27,94, 21,42 y 152,79 por el banco: 202,15). El dinero salió de verdad, y es el pago de las 3 facturas que se quedan.
--
-- Qué hace:
--   1 · Apunta esos 3 pagos otra vez, con fecha 01/11 (octubre está cerrado, P4), ya con el proveedor de la factura que se queda. Suben solos a ERP10, que no los tiene.
--   2 · Pasa a ellos los 3 movimientos del banco que estaban conciliados con los pagos borrados.
--   3 · Quita de Sumied los 8 asientos que ya no están en ERP10 (5 compras y 3 pagos) por el camino de siempre, conta_erp10_cambio_igualar: con su copia en
--       conta_erp10_cambio_hecho, la serie seguida, la cadena de huellas rehecha y el borrador del 303 del 4T recalculado. Es el sí a «Consultar» que daría una persona.
--   4 · Da por pagadas las 3 facturas que se quedan, y corrige lo que dice de su documento cada movimiento.
--
-- Lo que cambia: gasto −261,15 · IVA soportado −17,44 (y 32,09 menos en los dos lados de una autoliquidada) · proveedores: a cero, menos 0,61 que ya
-- se debían de otra factura en la 40000091. El banco, igual al céntimo.
-- NO toca nada de antes del 01/10, ni ninguna factura a clientes.
--
-- PARA, sin tocar nada, si algo no es lo medido el 28/12, y al final si cambia el saldo de cualquier otra cuenta o cualquier otra factura de proveedor.
--
-- OJO: tiene cerrados a escritura los asientos y las facturas emitidas de todas las empresas mientras rehace la cadena 8 veces (unos 8 s en local): se lanza de noche.
--
-- autorizo: 20261229T0300_o8phjc_qbo_repetidas_octubre.sql (encargo de Julio, 28/12).
-- destruye: borra 8 asientos de octubre de QBO (5 compras y 3 pagos que ya no están en ERP10), sus 5 facturas y sus líneas de IVA, con conta_erp10_cambio_igualar.
--           Con su copia en conta_erp10_cambio_hecho y en conta_respaldo_o8phjc_repetidas. Nada en el camino del pedido.
-- SIN VUELTA ATRÁS, a propósito: los 3 pagos nuevos están en ERP10 a los minutos, y las compras ya no existen allí. Las copias guardan cómo estaban.

create table if not exists public.conta_respaldo_o8phjc_repetidas (
  id    uuid primary key,
  que   text not null check (que in ('asiento', 'factura', 'conciliacion', 'documento')),
  antes jsonb not null,
  at    timestamptz not null default now()
);
comment on table public.conta_respaldo_o8phjc_repetidas is
  'QBO · compras de octubre repetidas (28/12): los 8 asientos quitados, las 3 facturas que se quedan, y la conciliación y el documento de 3 movimientos, como estaban antes de la 20261229T0300. Se puede borrar cuando el 4T de 2026 esté presentado.';
alter table public.conta_respaldo_o8phjc_repetidas enable row level security;
revoke all on public.conta_respaldo_o8phjc_repetidas from public, anon, authenticated;

select pg_advisory_xact_lock(hashtextextended('conta_traer:58e574ec-012a-4483-9f5b-3501cc023ba4', 0));

do $$
declare
  v_e     constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_quien constant text := 'Claude (encargo de Julio, 28/12)';
  v_c public.company; r record; v_n int; v_asientos int; v_r jsonb; v_id uuid; v_mal text; v_clave text; v_huella text; v_huella2 text; v_espera text := current_setting('lock_timeout');
begin
  select * into v_c from public.company where id = v_e;
  if v_c.id is null then raise notice 'QBO · repetidas de octubre: aquí no está la empresa de QBO: nada que hacer.'; return; end if;
  if exists (select 1 from public.conta_respaldo_o8phjc_repetidas) then raise exception 'QBO · repetidas de octubre: el respaldo ya tiene filas (¿ya aplicada?). No se toca nada.'; end if;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  -- El mismo candado que pide igualar, y en el mismo orden, antes de escribir nada: si se pidiera a medias, quien esté contabilizando y esto se esperarían el uno al otro.
  lock table public.journal_entry, public.journal_line, public.customer_invoice in share row exclusive mode;

  -- Los 8 que ya no están en ERP10. «apuntes»: debe menos haber de cada cuenta. En el orden en que se quitan: el pago antes que su compra, porque quitarlo deja la compra sin pagar.
  create temp table _oc_fuera on commit drop as
  select * from (values
    (1, '2026|3|3804', '7aba5e3f-7900-4e7d-818c-d1f3538b59cc'::uuid, null::uuid,                             '40000104 32.78 · 57200000 -27.94 · 62900015 -4.84'),
    (2, '2026|3|4057', 'dca224ee-b3c9-492a-96ff-c1fa25f5933e',       null,                                   '40000104 20.42 · 57200000 -21.42 · 62900015 1.00'),
    (3, '2026|3|3825', '3236ba29-397c-4943-8a77-064cddf52336',       null,                                   '40000241 152.79 · 57200000 -152.79'),
    (4, '2026|2|365',  '0948f35a-18ad-48fa-93cc-5cf76c466e4c',       'd9a990e5-2386-4955-9a35-908a7325a5c1', '40000104 -32.78 · 47200010 2.98 · 62900015 29.80'),
    (5, '2026|2|369',  'ff2b45bf-dac5-4fb7-bc31-8283d027658f',       'e8b693c4-83bc-45a9-85de-fe97be14f588', '40000104 -20.42 · 47200010 1.86 · 62900015 18.56'),
    (6, '2026|2|367',  '4dfb519d-64e7-45ee-80c8-554db36d2ab3',       'b7bf1e3a-e226-4f4d-a4f0-a41ac53e4f81', '40000241 -152.79 · 47200021 32.09 · 47700021 -32.09 · 62900002 152.79'),
    (7, '2026|2|397',  '7b7a4a1d-f117-4664-b90d-3982afb07fd2',       '61312a94-5273-4938-bc53-b59adf000a5c', '40000059 -36.30 · 47200021 6.30 · 62300001 30.00'),
    (8, '2026|2|396',  'a64e281b-e713-4352-b95c-a69723e7f11b',       '0d65ba25-7fb0-4595-b9fb-f29d10b1e916', '40000059 -36.30 · 47200021 6.30 · 62300001 30.00')
  ) t(n, clave, asiento, factura, apuntes);
  -- Los 3 pagos que se vuelven a apuntar, con la factura que se queda.
  create temp table _oc_pago on commit drop as
  select * from (values
    (1, '7aba5e3f-7900-4e7d-818c-d1f3538b59cc'::uuid, '15cc27df-fdde-4654-9e1e-e78c58a86b1c'::uuid, 'e5097031-3c16-4691-a229-1b76c9fdbcc0'::uuid, date '2026-10-02',  -27.94,
        '62a2f934-7acf-4698-acc8-d00c7bdbd9b7'::uuid,  32.78, '40000336', '5157', '[["40000336",32.78,0],["57200000",0,27.94],["62900015",0,4.84]]'::jsonb, 'Factura 5157 del conductor, con su PDF', null::uuid),
    (2, 'dca224ee-b3c9-492a-96ff-c1fa25f5933e', '17429d72-75ab-4329-8fb2-1a1383d7167c', 'f7982fd6-4c90-4dd3-9fec-aed7bc454bbd', '2026-10-14',  -21.42,
        'a45ad78d-2aff-453e-a9a3-e5ebe69a13de',  20.42, '40000091', '3151', '[["40000091",20.42,0],["62900015",1.00,0],["57200000",0,21.42]]', 'Factura 3151 del conductor (20,42 €), con su PDF, y 1,00 € de propina', null),
    (3, '3236ba29-397c-4943-8a77-064cddf52336', '54918aed-78c0-4cdd-9edc-5ec668882a3e', '675c0f2e-4e97-4211-940f-fa6aec9f6453', '2026-10-17', -152.79,
        '99d8a109-1443-44b5-93f5-0cdb5458068e', 152.79, '40000241', '0006', '[["40000241",152.79,0],["57200000",0,152.79]]', 'Factura 0006, con su PDF', null)
  ) t(n, viejo, conciliacion, mov, fecha, importe, factura, total, cuenta, numero, apuntes, documento, nuevo);

  -- LA GUARDA: lo medido el 28/12. ---------------------------------------------------------------------------------------
  -- Lo que ERP10 dice que falta son estos 8, ni uno más de octubre, y a las 5 compras y los 3 pagos no los frena otra cosa que su fecha (y, a los pagos, el banco).
  select count(*), count(*) filter (where k.clave is not null) into v_asientos, v_n
    from public.conta_erp10_cambio c left join _oc_fuera k on k.clave = c.clave and k.asiento = c.entry_id
   where c.company_id = v_e and c.estado in ('visto', 'consultar') and c.fecha between date '2026-10-01' and date '2026-10-31'
     and (k.clave is null or (c.estado = 'consultar' and c.tipo = 'borrado' and not c.de_sumied and not c.buscar and c.primero_en < now() - interval '10 minutes'));
  if v_n <> 8 or v_asientos <> 8 then raise exception 'QBO · repetidas de octubre: de los 8 cambios de ERP10 están como se midieron % (de octubre hay %).', v_n, v_asientos; end if;
  select count(*) into v_n from _oc_fuera k join public.journal_entry j on j.id = k.asiento
   where j.company_id = v_e and j.status = 'validado' and j.source_type = 'migrated' and j.external_program = 'ERP10' and j.entry_date between date '2026-10-01' and date '2026-10-31'
     and j.external_year || '|' || btrim(j.external_series) || '|' || j.external_number = k.clave
     and k.apuntes = (select string_agg(x.code || ' ' || x.n, ' · ' order by x.code) from (select a.code, sum(l.debit - l.credit) n from public.journal_line l join public.company_account a on a.id = l.company_account_id
                                                                                           where l.entry_id = j.id group by a.code) x)
     and k.factura is not distinct from (select s.id from public.supplier_invoice s where s.journal_entry_id = j.id);
  if v_n <> 8 then raise exception 'QBO · repetidas de octubre: de los 8 asientos están como se midieron %.', v_n; end if;
  if public.conta_iva_presentado(v_e, date '2026-10-17') is not null then raise exception 'QBO · repetidas de octubre: el IVA del 4T ya está presentado. No se toca.'; end if;
  -- Las 3 que se quedan: aprobadas, sin pagar, con su PDF, y con el mismo importe en su cuenta.
  perform 1 from public.supplier_invoice i where i.id in (select factura from _oc_pago) order by i.id for update;
  select count(*) into v_n from _oc_pago k join public.supplier_invoice i on i.id = k.factura
   where i.company_id = v_e and i.status = 'aprobada' and i.discarded_at is null and i.paid_at is null and i.payment_entry_id is null and i.grand_total = k.total and i.invoice_number = k.numero
     and i.raw_document_url is not null and public._bank_recibida_pagado(i.id) = 0
     and exists (select 1 from public.journal_entry j join public.journal_line l on l.entry_id = j.id join public.company_account a on a.id = l.company_account_id
                  where j.id = i.journal_entry_id and j.status = 'validado' and a.code = k.cuenta and l.credit = k.total);
  if v_n <> 3 then raise exception 'QBO · repetidas de octubre: de las 3 facturas que se quedan están como se midieron %.', v_n; end if;
  -- Los 3 movimientos: conciliados con esos pagos, y sin ninguna factura colgada.
  perform 1 from public.bank_movement b where b.id in (select mov from _oc_pago) order by b.id for update;
  select count(*) into v_n from _oc_pago k join public.bank_match m on m.id = k.conciliacion join public.bank_movement b on b.id = m.movement_id
    join public.conta_justificante_revision x on x.movement_id = b.id and x.asiento = k.viejo
   where b.id = k.mov and b.company_id = v_e and b.op_date = k.fecha and b.amount = k.importe and b.status = 'casado' and m.status = 'vivo' and m.kind = 'asiento' and m.journal_entry_id = k.viejo
     and not exists (select 1 from public.bank_match_item i where i.match_id = m.id)
     and (select count(*) from public.bank_match o where o.journal_entry_id = k.viejo) = 1;
  if v_n <> 3 then raise exception 'QBO · repetidas de octubre: de los 3 movimientos del banco están como se midieron %.', v_n; end if;
  -- La regla de oro (Julio, 22/12): esos pagos no están ya apuntados en noviembre o diciembre. Uno conciliado con su propio movimiento es de otra factura (el 3/60, del 17/11).
  if exists (select 1 from _oc_pago k join public.journal_entry j on j.company_id = v_e and j.entry_date >= date '2026-11-01' and j.status in ('propuesto', 'borrador', 'validado')
               join public.journal_line l on l.entry_id = j.id and l.debit = k.total join public.company_account a on a.id = l.company_account_id and a.code = k.cuenta
              where not exists (select 1 from public.bank_match m where m.journal_entry_id = j.id and m.status = 'vivo' and m.movement_id <> k.mov)) then
    raise exception 'QBO · repetidas de octubre: puede que alguno de los 3 pagos ya esté apuntado.';
  end if;
  -- Ni ERP10 los ha dado ya y están esperando para entrar en Sumied.
  if exists (select 1 from public.conta_erp10_traida_sola_doc d where d.company_id = v_e and d.estado not in ('resuelto', 'entrado') and d.fecha >= date '2026-10-01'
               and abs(d.importe) in (32.78, 27.94, 20.42, 21.42, 152.79)) then
    raise exception 'QBO · repetidas de octubre: hay algo de ERP10 por el mismo importe esperando para entrar.';
  end if;
  if exists (select 1 from public.fiscal_period_lock k where k.company_id = v_e and k.month = date '2026-11-01' and k.reopened_at is null) then
    raise exception 'QBO · repetidas de octubre: noviembre está cerrado, y los 3 pagos van con fecha 01/11.';
  end if;

  -- CÓMO ESTABA, para comparar al final. «anulado» cuenta en el libro: su contraasiento lo deja a cero. -------------------------
  create temp table _oc_antes on commit drop as
  select a.code, sum(l.debit - l.credit) saldo from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
   where j.company_id = v_e and j.status in ('validado', 'anulado') group by a.code;
  -- Y lo que se debe a cada proveedor es lo medido: si un pago ya estuviera, del mes que fuera, no lo sería.
  select count(*) into v_n from (values ('40000336', -32.78), ('40000091', -21.03), ('40000241', -152.79), ('40000059', -72.60), ('40000104', 0.00)) v(code, saldo) join _oc_antes a on a.code = v.code and a.saldo = v.saldo;
  if v_n <> 5 then raise exception 'QBO · repetidas de octubre: de los 5 proveedores, a % se les debe lo medido.', v_n; end if;
  select count(*) into v_asientos from public.journal_entry j where j.company_id = v_e and j.status in ('validado', 'anulado');
  select md5(string_agg(concat_ws('|', i.id, i.status, i.grand_total, i.import_pending, i.paid_at, i.payment_entry_id, i.journal_entry_id), ',' order by i.id)) into v_huella
    from public.supplier_invoice i where i.company_id = v_e and i.id not in (select factura from _oc_fuera where factura is not null union all select factura from _oc_pago);

  insert into public.conta_respaldo_o8phjc_repetidas (id, que, antes)
  select k.asiento, 'asiento', public._conta_erp10_cambio_copia(k.asiento) from _oc_fuera k
  union all select i.id, 'factura', to_jsonb(i) from _oc_pago k join public.supplier_invoice i on i.id = k.factura
  union all select m.id, 'conciliacion', to_jsonb(m) from _oc_pago k join public.bank_match m on m.id = k.conciliacion
  union all select x.movement_id, 'documento', to_jsonb(x) from _oc_pago k join public.conta_justificante_revision x on x.movement_id = k.mov;

  -- 1 y 2 · LOS 3 PAGOS, OTRA VEZ, Y EL BANCO CON ELLOS -----------------------------------------------------------------------
  for r in
    select k.*, format('Pago de la factura %s (%s)', k.numero, to_char(k.fecha, 'DD/MM')) concepto,
           (select pr.party_id from public.party_role pr where pr.account_id = i.account_id and pr.role = 'supplier' and pr.supplier_id = i.supplier_id limit 1) tercero
      from _oc_pago k join public.supplier_invoice i on i.id = k.factura order by k.n
  loop
    if r.tercero is null then raise exception 'QBO · repetidas de octubre: falta la ficha del proveedor de la factura %.', r.numero; end if;
    v_r := public._journal_entry_proponer(v_e,
      jsonb_build_object('fecha', date '2026-11-01', 'series', 3, 'concepto', r.concepto, 'source_type', 'manual', 'confianza', 'seguro', 'razones', '[]'::jsonb, 'party_id', r.tercero,
                         'porque', 'ERP10 borró este pago al borrar la compra repetida. Octubre está cerrado: va con fecha 01/11, a la factura que se queda.'),
      (select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('cuenta', a ->> 0, 'debe', (a ->> 1)::numeric, 'haber', (a ->> 2)::numeric, 'concepto', r.concepto, 'comun', true,
                                                             'tercero_id', case when a ->> 0 = r.cuenta then r.tercero end)) order by o)
         from jsonb_array_elements(r.apuntes) with ordinality t(a, o)),
      '{}'::jsonb, v_quien, null);
    v_id := (v_r ->> 'id')::uuid;
    perform public._journal_entry_validar(v_id, v_quien);
    update _oc_pago set nuevo = v_id where n = r.n;
    update public.bank_match set journal_entry_id = v_id, reason = 'Es el pago de la factura ' || r.numero || ', apuntado otra vez al quitar la compra repetida.' where id = r.conciliacion;
    update public.conta_justificante_revision set asiento = v_id, documento = r.documento, quien = v_quien, el = now() where movement_id = r.mov;
  end loop;
  -- Lo aplazado, ahora: lo que sigue cambia los candados de esas tablas, y no puede con avisos a medias.
  set constraints all immediate;
  set constraints public.trg_journal_entry_valida_con_pdf, public.conta_recibida_ue, public.e04_pasar_sola, public.r14_proveedor_solo deferred;

  -- 3 · FUERA LOS 8 QUE YA NO ESTÁN EN ERP10 --------------------------------------------------------------------------------
  update public.conta_erp10_cambio c set con_permiso = true, pedido_en = now(), pedido_por = v_quien
    from _oc_fuera k where c.company_id = v_e and c.clave = k.clave and public._conta_erp10_cambio_con_permiso(c);
  get diagnostics v_n = row_count;
  if v_n <> 8 then raise exception 'QBO · repetidas de octubre: solo % de 8 se pueden quitar diciendo que sí.', v_n; end if;
  -- Al quitar un pago traído, Sumied busca a qué factura se le restó. El de 152,79 no lo sabe: hay otra factura y otro pago por lo mismo (la 0005), y se para.
  -- Aquí sí se sabe: era de la repetida, que también se va. Mientras se quita ese pago, las pagadas de su cuenta se ponen sin pagar, y luego como estaban.
  create temp table _oc_pendiente on commit drop as
  select i.id, i.import_pending from public.supplier_invoice i join public.journal_line l on l.entry_id = i.journal_entry_id join public.company_account a on a.id = l.company_account_id and a.code = '40000241'
   where i.company_id = v_e and i.source = 'traida' and i.import_pending < i.grand_total group by i.id;
  for v_clave in select unnest(array(select clave from _oc_fuera order by n)) loop
    if v_clave = '2026|3|3825' then update public.supplier_invoice i set import_pending = i.grand_total from _oc_pendiente p where p.id = i.id; end if;
    v_r := public.conta_erp10_cambio_igualar(v_e, v_clave, null, null);
    if v_r ->> 'estado' is distinct from 'igualado' then raise exception 'QBO · repetidas de octubre: el % no se ha quitado: % (%).', v_clave, v_r ->> 'estado', v_r ->> 'motivo'; end if;
    if v_clave = '2026|3|3825' then update public.supplier_invoice i set import_pending = p.import_pending from _oc_pendiente p where p.id = i.id; end if;
  end loop;
  perform set_config('lock_timeout', v_espera, true);   -- igualar lo baja a 800 ms

  -- 4 · LAS 3 QUE SE QUEDAN, PAGADAS ---------------------------------------------------------------------------------------
  for r in select * from _oc_pago order by n loop
    insert into public.bank_match_item (account_id, match_id, supplier_invoice_id, amount, marked_by_bank) values (v_c.account_id, r.conciliacion, r.factura, r.total, true);
    perform public._mark_supplier_invoice_paid_nucleo(r.factura, r.fecha, 'card', v_quien);
    update public.supplier_invoice set payment_entry_id = r.nuevo where id = r.factura;
  end loop;

  -- Los de detrás bajan de número: un movimiento apartado ayer decía el suyo (8/6911). Ahora dice el de ERP10, que no cambia.
  update public.bank_movement set ignored_reason = replace(ignored_reason, 'el asiento 8/6911', 'el asiento 3/4058 de ERP10'), updated_at = now()
   where id = '4349b778-33ab-4e25-a16a-36a1c23b4518' and company_id = v_e and status = 'ignorado';

  -- Lo que ha salido. -----------------------------------------------------------------------------------------------------
  if exists (select 1 from public.journal_entry j where j.id in (select asiento from _oc_fuera)) or exists (select 1 from public.supplier_invoice i where i.id in (select factura from _oc_fuera))
     or exists (select 1 from public.vat_book_entry b where b.entry_id in (select asiento from _oc_fuera)) then
    raise exception 'QBO · repetidas de octubre: queda algo de los 8 asientos.';
  end if;
  select count(*) into v_n from public.journal_entry j where j.company_id = v_e and j.status in ('validado', 'anulado');
  if v_n <> v_asientos - 5 then raise exception 'QBO · repetidas de octubre: había % asientos y hay % (se quitan 8 y entran 3).', v_asientos, v_n; end if;
  -- TODAS las cuentas de la empresa: cambian estas, y ninguna más.
  select string_agg(x.code || ' ' || x.cambia, ', ') into v_mal from (
    select coalesce(d.code, v.code) code, coalesce(d.cambia, 0) cambia, coalesce(v.debe, 0) debe from (
      select coalesce(h.code, a.code) code, coalesce(h.saldo, 0) - coalesce(a.saldo, 0) cambia from _oc_antes a full join (
        select a.code, sum(l.debit - l.credit) saldo from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
         where j.company_id = v_e and j.status in ('validado', 'anulado') group by a.code) h on h.code = a.code) d
      full join (values ('40000336', 32.78), ('40000091', 20.42), ('40000241', 152.79), ('40000059', 72.60), ('47200010', -4.84), ('47200021', -44.69), ('47700021', 32.09),
                        ('62900015', -48.36), ('62300001', -60.00), ('62900002', -152.79)) v(code, debe) on v.code = d.code) x where x.cambia <> x.debe;
  if v_mal is not null then raise exception 'QBO · repetidas de octubre: hay cuentas que cambian otra cosa: %.', v_mal; end if;
  select md5(string_agg(concat_ws('|', i.id, i.status, i.grand_total, i.import_pending, i.paid_at, i.payment_entry_id, i.journal_entry_id), ',' order by i.id)) into v_huella2
    from public.supplier_invoice i where i.company_id = v_e and i.id not in (select factura from _oc_pago);
  if v_huella2 is distinct from v_huella then raise exception 'QBO · repetidas de octubre: ha cambiado otra factura de proveedor.'; end if;
  select count(*) into v_n from _oc_pago k join public.bank_movement b on b.id = k.mov and b.status = 'casado' join public.bank_match m on m.movement_id = b.id and m.status = 'vivo' and m.journal_entry_id = k.nuevo
    join public.journal_entry j on j.id = k.nuevo and j.status = 'validado' and j.entry_date = date '2026-11-01'
    join public.journal_line l on l.entry_id = j.id and l.debit - l.credit = k.importe join public.company_account a on a.id = l.company_account_id and a.code = '57200000'
    join public.supplier_invoice i on i.id = k.factura and i.status = 'pagada' and i.payment_entry_id = j.id and public._bank_recibida_pagado(i.id) = k.total
    join public.conta_justificante_revision x on x.movement_id = b.id and x.asiento = j.id and x.documento = k.documento;
  if v_n <> 3 then raise exception 'QBO · repetidas de octubre: de los 3 pagos han quedado bien %.', v_n; end if;
  if exists (select 1 from (select e.prev_hash, e.chain_seq, lag(e.hash) over w suya, lag(e.chain_seq) over w seq from public.journal_entry e where e.company_id = v_e and e.chain_seq is not null window w as (order by e.chain_seq)) q
              where q.seq is not null and (q.prev_hash is distinct from q.suya or q.chain_seq <> q.seq + 1)) then
    raise exception 'QBO · repetidas de octubre: la cadena de huellas no cuadra.';
  end if;
  raise notice 'QBO · repetidas de octubre: fuera 5 compras y 3 pagos, 3 pagos apuntados el 01/11 y 3 facturas pagadas. El banco, igual.';
end $$;

-- Lo que esos cambios dejan para el final (disparadores aplazados), aquí: así el ensayo también lo ve.
set constraints all immediate;
