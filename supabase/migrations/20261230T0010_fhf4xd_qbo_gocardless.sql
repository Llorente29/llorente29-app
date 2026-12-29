-- supabase/migrations/20261230T0010_fhf4xd_qbo_gocardless.sql
--
-- QBO · CERRAR NOVIEMBRE, última parte: las comisiones de GOCARDLESS de septiembre, octubre y noviembre. Solo la empresa de QBO (58e574ec-…).
-- Julio, 29/12 23:07 y 23:16: las tres facturas están en su carpeta de gastos. Ni nombres de personas ni NIF aquí (T11).
--
--   Cada PDF trae la factura y, en la segunda página, su nota de crédito; lo que GoCardless descuenta es la diferencia:
--     septiembre · factura del 08/10 · 320,42 − 39,38 = 281,04 · IVA que se autoliquida, 59,02
--     octubre    · factura del 08/11 · 343,49 − 38,69 = 304,80 · 64,01
--     noviembre  · factura del 08/12 · 337,58 − 43,85 = 293,73 · 61,68
--   1 · Pone las tres por su neto y como intracomunitarias de servicios (Francia, sin IVA).
--   2 · Apunta cada una como la de agosto: 62900007 y 47200021 contra 47700021 y su subcuenta. La de septiembre va el 01/11, con su fecha de documento: octubre está
--       cerrado y no se toca. Es el mismo trimestre de IVA.
--   3 · Las da por pagadas contra 57200002, porque GoCardless ya las había descontado: 01/11, 08/11 y 30/11. El banco no se toca.
--   4 · Del Excel de cargos por sociedad (segundo bloque): 152,13 del Registro Mercantil del 20/11, a gasto de registro.
-- A ERP10 salen solos los tres pagos y ese asiento. Las tres facturas no: la conexión todavía no manda intracomunitarias, y se meten a mano.
--
-- PARA, sin tocar nada, si algo no es lo medido el 29/12, si alguna puede estar ya aquí o en ERP10, o si ERP10 no se ha leído esa tarde.
--
-- autorizo: 20261230T0010_fhf4xd_qbo_gocardless.sql (Julio, 29/12 23:07).
-- destruye: update en supplier_invoice y en supplier_invoice_tax (solo estas tres: su importe, su operación, su estado y su pago) y en conta_justificante_revision (dos filas). No borra nada.
--           Nada en el camino del pedido.
-- SIN VUELTA ATRÁS, a propósito: un asiento validado no se borra, y a los minutos está en ERP10. Uno mal puesto se anula con su contraasiento.

select pg_advisory_xact_lock(hashtextextended('conta_traer:58e574ec-012a-4483-9f5b-3501cc023ba4', 0));

do $$
declare
  v_e     constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_s     constant uuid := 'ca0a69d6-226a-4121-97cd-d0bf7c685aa4';
  v_quien constant text := 'Claude (encargo de Julio, 29/12, GoCardless)';
  v_facs  constant jsonb := '[
    {"id":"1afac01f-8201-4ea1-89ef-b75835b42a31","n":"GCSAS0000944343Y","nc":"GCSAS0000944344Y","mes":"septiembre","doc":"2026-10-08","fecha":"2026-11-01","pago":"2026-11-01","bruto":320.42,"abono":39.38,"neto":281.04,"iva":59.02},
    {"id":"591cc296-a3c9-40a1-9dcb-a9bfe9c62330","n":"GCSAS0000964289Y","nc":"GCSAS0000964290Y","mes":"octubre","doc":"2026-11-08","fecha":"2026-11-08","pago":"2026-11-08","bruto":343.49,"abono":38.69,"neto":304.80,"iva":64.01},
    {"id":"5be2e6e0-cf0a-43d0-b28d-294fd16f051b","n":"GCSAS0000984396Y","nc":"GCSAS0000984397Y","mes":"noviembre","doc":"2026-12-08","fecha":"2026-12-08","pago":"2026-11-30","bruto":337.58,"abono":43.85,"neto":293.73,"iva":61.68}]';
  f jsonb; v public.supplier_invoice; v_r jsonb; v_id uuid; v_party uuid; v_tipo uuid; v_fac uuid; v_pago uuid; v_facturas uuid[] := '{}'; v_pagos uuid[] := '{}';
  v_nota text; v_n int; v_x numeric; v_banco numeric; v_puente numeric; v_mal text;
begin
  if not exists (select 1 from public.company where id = v_e) then raise notice 'QBO · GoCardless: sin la empresa de QBO (staging): no hace nada.'; return; end if;
  if exists (select 1 from public.journal_entry where company_id = v_e and validated_by_name = v_quien) then raise notice 'QBO · GoCardless: ya estaba hecho.'; return; end if;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);

  -- LA GUARDA ------------------------------------------------------------------------------------------------------------
  if not exists (select 1 from public.conta_erp10_traida_sola t where t.company_id = v_e and t.encendida and t.error is null and t.ultima_bien_en > timestamptz '2026-12-29 19:30+00') then
    raise exception 'QBO · GoCardless: ERP10 no consta leído esta tarde.' using errcode = 'GC001'; end if;
  if (select string_agg(k.role || ' ' || a.code, ' · ' order by k.role) from public.company_account_link k join public.company_account a on a.id = k.company_account_id
       where k.company_id = v_e and k.entity = 'supplier' and k.entity_id = v_s::text) is distinct from 'gasto 62900007 · principal 40000015'
     or not exists (select 1 from public.supplier s where s.id = v_s and s.country_code = 'FR' and s.tax_id_type = 'vat_eu' and s.archived_at is null) then
    raise exception 'QBO · GoCardless: la ficha del proveedor o sus cuentas no están como se midieron.' using errcode = 'GC002'; end if;
  select pr.party_id into v_party from public.party_role pr where pr.role = 'supplier' and pr.supplier_id = v_s limit 1;
  select t.id into v_tipo from public.tax_rate t where t.code = 'ue_compra' and t.is_system and t.rate = 21 and t.treatment = 'intra_eu' and t.valid_to is null;   -- «Compra en otro país de la UE»
  if v_party is null or v_tipo is null then raise exception 'QBO · GoCardless: falta su tercero o el tipo de IVA.' using errcode = 'GC003'; end if;
  -- La regla de oro: su subcuenta no tiene nada desde el 01/10, ni aquí ni en lo traído de ERP10.
  if exists (select 1 from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
              where j.company_id = v_e and a.code = '40000015' and j.entry_date >= date '2026-10-01' and j.status in ('propuesto', 'borrador', 'validado')) then
    raise exception 'QBO · GoCardless: su subcuenta ya tiene apuntes desde el 01/10.' using errcode = 'GC004'; end if;
  for f in select * from jsonb_array_elements(v_facs) loop
    v_id := (f ->> 'id')::uuid;
    select * into v from public.supplier_invoice where id = v_id for update;
    if v.id is null or v.company_id <> v_e or v.supplier_id is distinct from v_s or v.status <> 'en_revision' or v.journal_entry_id is not null or v.payment_entry_id is not null or v.paid_at is not null
       or v.discarded_at is not null or v.invoice_number <> f ->> 'n' or v.invoice_date <> (f ->> 'doc')::date or v.grand_total <> (f ->> 'bruto')::numeric or v.tax_total <> 0 or v.raw_document_url is null
       or (f ->> 'bruto')::numeric - (f ->> 'abono')::numeric <> (f ->> 'neto')::numeric or round((f ->> 'neto')::numeric * 0.21, 2) <> (f ->> 'iva')::numeric
       or exists (select 1 from public.supplier_invoice_payment p where p.invoice_id = v_id)
       or exists (select 1 from public.journal_entry j where j.source_type = 'supplier_invoice' and j.source_id = v_id)
       or (select count(*) from public.supplier_invoice_tax x where x.supplier_invoice_id = v_id and x.vat_pct = 0) <> 1 then
      raise exception 'QBO · GoCardless: la de % no está como se midió (¿ya contabilizada?).', f ->> 'mes' using errcode = 'GC005'; end if;
    if exists (select 1 from public.supplier_invoice o where o.company_id = v_e and o.id <> v_id and o.status not in ('anulada', 'descartada')
                and public._conta_numero_clave(o.invoice_number) in (public._conta_numero_clave(f ->> 'n'), public._conta_numero_clave(f ->> 'nc')))
       or exists (select 1 from public.conta_erp10_traida_sola_doc t where t.company_id = v_e and t.estado in ('espera', 'retenido', 'descartado')
                   and (public.conta_clave_numero(t.factura) = public.conta_clave_numero(f ->> 'n') or (abs(t.importe) in ((f ->> 'bruto')::numeric, (f ->> 'neto')::numeric) and t.fecha >= date '2026-10-01')))
       or exists (select 1 from public.journal_line l join public.journal_entry j on j.id = l.entry_id where j.company_id = v_e and j.status in ('propuesto', 'borrador', 'validado')
                   and j.entry_date >= date '2026-10-01' and ((f ->> 'neto')::numeric in (l.debit, l.credit) or (f ->> 'bruto')::numeric in (l.debit, l.credit))) then
      raise exception 'QBO · GoCardless: la de % puede estar ya apuntada, aquí o en ERP10.', f ->> 'mes' using errcode = 'GC006'; end if;
  end loop;
  select coalesce(sum(l.debit - l.credit) filter (where a.code = '57200000'), 0), coalesce(sum(l.debit - l.credit) filter (where a.code = '57200002'), 0) into v_banco, v_puente
    from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
   where j.company_id = v_e and j.status in ('validado', 'anulado') and a.code in ('57200000', '57200002') and j.entry_date <= date '2026-11-30';

  for f in select * from jsonb_array_elements(v_facs) loop
    v_id := (f ->> 'id')::uuid;
    v_nota := format('Comisiones de %s: la %s, %s, menos su nota de crédito %s, %s, en el mismo PDF.', f ->> 'mes', f ->> 'n',
                     public.conta_euros_exactos((f ->> 'bruto')::numeric), f ->> 'nc', public.conta_euros_exactos((f ->> 'abono')::numeric));

    -- 1 · EL NETO Y LA OPERACIÓN --------------------------------------------------------------------------------------------
    update public.supplier_invoice_tax set base = (f ->> 'neto')::numeric where supplier_invoice_id = v_id;
    update public.supplier_invoice set tax_base_total = (f ->> 'neto')::numeric, grand_total = (f ->> 'neto')::numeric, vat_operation = 'intra_servicios', notes = v_nota, updated_at = now()
     where id = v_id returning * into v;
    insert into public.supplier_invoice_change (account_id, supplier_invoice_id, by_name, what, cambios)
    values (v.account_id, v_id, v_quien, 'guardar', jsonb_build_array(jsonb_build_object('campo', 'total', 'antes', (f ->> 'bruto')::numeric, 'ahora', (f ->> 'neto')::numeric)));
    -- La de septiembre lleva fecha de antes de que QBO empezara en Sumied (01/11): se dice que es nueva, porque la guarda ha visto que no está en ERP10.
    if v.invoice_date < date '2026-11-01' then
      update public.supplier_invoice set before_start_answer = 'es_nueva', before_start_answered_at = now(), before_start_answered_by_name = v_quien where id = v_id;
    end if;
    v_mal := public.conta_recibida_repetida(v_id) ->> 'texto';
    if v_mal is not null then raise exception 'QBO · GoCardless: %', v_mal using errcode = 'GC007'; end if;

    -- 2 · LA FACTURA -----------------------------------------------------------------------------------------------------
    update public.supplier_invoice set status = 'aprobada', approved_at = now(), approved_by = null, approved_by_name = v_quien, updated_at = now() where id = v_id;
    v_r := public._journal_entry_proponer(v_e,
      jsonb_build_object('series', 2, 'fecha', f ->> 'fecha', 'concepto', 'Factura GoCardless · ' || (f ->> 'n'), 'source_type', 'supplier_invoice', 'source_id', v_id,
                         'confianza', 'seguro', 'porque', v_nota || ' De Francia, sin IVA: lo declaras y lo deduces tú (472 y 477).', 'razones', '[]'::jsonb,
                         'party_id', v_party, 'documento', f ->> 'n', 'fecha_documento', f ->> 'doc'),
      jsonb_build_array(
        jsonb_build_object('cuenta', '62900007', 'debe', (f ->> 'neto')::numeric, 'haber', 0, 'comun', true, 'documento', f ->> 'n'),
        jsonb_build_object('cuenta', '47200021', 'debe', (f ->> 'iva')::numeric, 'haber', 0, 'comun', true, 'documento', f ->> 'n',
                           'iva', jsonb_build_object('tipo_id', v_tipo, 'base', (f ->> 'neto')::numeric, 'libro', 'received', 'deducible', 'yes', 'facturas', 1)),
        jsonb_build_object('cuenta', '47700021', 'debe', 0, 'haber', (f ->> 'iva')::numeric, 'comun', true, 'documento', f ->> 'n'),
        jsonb_build_object('cuenta', '40000015', 'debe', 0, 'haber', (f ->> 'neto')::numeric, 'comun', true, 'documento', f ->> 'n', 'tercero_id', v_party)),
      '{}'::jsonb, v_quien, null);
    v_fac := (v_r ->> 'id')::uuid;
    perform public._journal_entry_validar(v_fac, v_quien);
    insert into public.document_activity (account_id, company_id, inbox_id, supplier_invoice_id, actor, actor_name, action, text)
    values (v.account_id, v_e, v.inbox_id, v_id, 'folvy', v_quien, 'apuntada', v_nota);

    -- 3 · EL PAGO: GoCardless ya lo había descontado de lo que ingresa ---------------------------------------------------------
    v_r := public._journal_entry_proponer(v_e,
      jsonb_build_object('series', 3, 'fecha', f ->> 'pago', 'concepto', format('GoCardless: comisiones de %s, descontadas de lo cobrado', f ->> 'mes'), 'source_type', 'manual', 'confianza', 'seguro',
                         'porque', 'GoCardless las descuenta de cada ingreso: no salen del banco.', 'razones', '[]'::jsonb, 'party_id', v_party, 'documento', f ->> 'n'),
      jsonb_build_array(
        jsonb_build_object('cuenta', '40000015', 'debe', (f ->> 'neto')::numeric, 'haber', 0, 'comun', true, 'documento', f ->> 'n', 'tercero_id', v_party),
        jsonb_build_object('cuenta', '57200002', 'debe', 0, 'haber', (f ->> 'neto')::numeric, 'comun', true, 'documento', f ->> 'n')),
      '{}'::jsonb, v_quien, null);
    v_pago := (v_r ->> 'id')::uuid;
    perform public._journal_entry_validar(v_pago, v_quien);
    insert into public.supplier_invoice_payment (account_id, company_id, invoice_id, paid_on, amount, method, note, entry_id, created_by_name)
    values (v.account_id, v_e, v_id, (f ->> 'pago')::date, (f ->> 'neto')::numeric, 'direct_debit', 'Descontada por GoCardless de lo cobrado.', v_pago, v_quien);
    perform public._mark_supplier_invoice_paid_nucleo(v_id, (f ->> 'pago')::date, 'direct_debit', v_quien);
    update public.supplier_invoice set payment_entry_id = v_pago where id = v_id;
    v_facturas := v_facturas || v_fac; v_pagos := v_pagos || v_pago;

    -- LO QUE HA SALIDO, de cada una ---------------------------------------------------------------------------------------
    if not exists (select 1 from public.supplier_invoice i join public.journal_entry a on a.id = i.journal_entry_id join public.journal_entry p on p.id = i.payment_entry_id
                    where i.id = v_id and i.status = 'pagada' and i.grand_total = (f ->> 'neto')::numeric and a.id = v_fac and p.id = v_pago and a.status = 'validado' and p.status = 'validado'
                      and a.entry_date = (f ->> 'fecha')::date and p.entry_date = (f ->> 'pago')::date) then
      raise exception 'QBO · GoCardless: la de % no queda contabilizada y pagada.', f ->> 'mes' using errcode = 'GC008'; end if;
    if (select count(*) from public.vat_book_entry b where b.entry_id = v_fac and b.voided_at is null and b.book = 'received' and b.reverse_charge and b.issue_date = (f ->> 'doc')::date
          and b.tax_base = (f ->> 'neto')::numeric and b.tax_amount = (f ->> 'iva')::numeric) <> 1 then
      raise exception 'QBO · GoCardless: la de % no queda en el libro de recibidas como autoliquidada.', f ->> 'mes' using errcode = 'GC009'; end if;
  end loop;

  -- LO QUE HA SALIDO, todo ------------------------------------------------------------------------------------------------
  select coalesce(sum(l.debit - l.credit), 0) into v_x from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
   where a.company_id = v_e and a.code = '40000015' and j.status in ('validado', 'anulado');
  if v_x <> 0 then raise exception 'QBO · GoCardless: su subcuenta queda en %.', v_x using errcode = 'GC010'; end if;
  select coalesce(sum(l.debit - l.credit) filter (where a.code = '57200000'), 0) - v_banco, coalesce(sum(l.debit - l.credit) filter (where a.code = '57200002'), 0) - v_puente into v_x, v_puente
    from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
   where j.company_id = v_e and j.status in ('validado', 'anulado') and a.code in ('57200000', '57200002') and j.entry_date <= date '2026-11-30';
  if v_x <> 0 or v_puente <> -879.57 then raise exception 'QBO · GoCardless: a 30/11 el banco cambia % y la cuenta de GoCardless %.', v_x, v_puente using errcode = 'GC011'; end if;
  if exists (select 1 from public.journal_entry j where j.id = any (v_facturas || v_pagos) and j.entry_date < date '2026-11-01') then
    raise exception 'QBO · GoCardless: algo va a octubre.' using errcode = 'GC012'; end if;
  select count(distinct p ->> 'entry_id') into v_n from (select jsonb_array_elements(public.conta_erp10_por_salir(v_e, date '2026-11-01') -> 'partidas') p) q
   where (p ->> 'sale')::boolean and p ->> 'clase' = 'asiento' and (p ->> 'entry_id')::uuid = any (v_pagos);
  if v_n <> 3 then raise exception 'QBO · GoCardless: a ERP10 saldrían % de los tres pagos.', v_n using errcode = 'GC013'; end if;
  raise notice 'QBO · GoCardless: las tres, contabilizadas y pagadas: 879,57.';
end $$;

-- DEL EXCEL DE CARGOS POR SOCIEDAD (Julio, 29/12 23:43): 137,62 y 14,51 del Registro Mercantil del 20/11 no son un suplido, porque a ese cliente se le facturó todo sin
-- suplido. De la 55500000 a gastos de registro (62900011), con fecha 30/11. Sin IVA.
do $$
declare
  v_e     constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_quien constant text := 'Claude (Excel de cargos por sociedad, Julio 29/12)';
  v_movs  constant uuid[] := array['7e84ca01-1415-400e-9888-2c556e8dcad7', '6f9f5065-0122-4b82-94a0-6916b0eb085e'];
  v_con   constant text := 'Registro Mercantil del 20/11: gasto de registro';
  v_r jsonb; v_id uuid; v_n int; v_a jsonb; v_b jsonb;
begin
  if not exists (select 1 from public.company where id = v_e) then raise notice 'QBO · Registro: sin la empresa de QBO (staging): no hace nada.'; return; end if;
  if exists (select 1 from public.journal_entry where company_id = v_e and validated_by_name = v_quien) then raise notice 'QBO · Registro: ya estaba hecho.'; return; end if;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);

  -- LA GUARDA: los dos movimientos, casados con el asiento que los lleva a la 55500000, y nadie los ha sacado ya de ahí.
  select count(*) into v_n from public.bank_movement b join public.bank_match m on m.movement_id = b.id and m.status = 'vivo'
    join public.journal_entry j on j.id = m.journal_entry_id and j.status = 'validado' join public.journal_line l on l.entry_id = j.id and l.debit = -b.amount
    join public.company_account a on a.id = l.company_account_id and a.code = '55500000'
    join public.conta_justificante_revision x on x.movement_id = b.id and x.estado = 'falta'
   where b.id = any (v_movs) and b.company_id = v_e and b.amount in (-137.62, -14.51) and b.status = 'casado';
  if v_n <> 2 then raise exception 'QBO · Registro: de los 2 movimientos, % están como se midieron.', v_n using errcode = 'GC020'; end if;
  if (select count(*) from public.company_account a where a.company_id = v_e and a.code = '62900011' and a.status = 'activa') <> 1
     or exists (select 1 from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
                 where a.company_id = v_e and a.code = '55500000' and j.status in ('propuesto', 'borrador', 'validado') and l.credit in (152.13, 137.62, 14.51) and j.entry_date >= date '2026-11-20') then
    raise exception 'QBO · Registro: ya se han sacado de la 55500000, o la 62900011 no está activa.' using errcode = 'GC021'; end if;
  select jsonb_object_agg(q.code, q.s) into v_a from (select a.code, sum(l.debit - l.credit) s from public.journal_line l join public.journal_entry j on j.id = l.entry_id
     join public.company_account a on a.id = l.company_account_id where a.company_id = v_e and j.status in ('validado', 'anulado') and j.entry_date <= date '2026-11-30'
      and a.code in ('57200000', '55500000', '62900011') group by a.code) q;

  v_r := public._journal_entry_proponer(v_e,
    jsonb_build_object('fecha', '2026-11-30', 'series', 3, 'concepto', v_con, 'source_type', 'manual', 'confianza', 'seguro',
                       'porque', 'A ese cliente se le facturó todo sin suplido: los 137,62 y los 14,51 son gasto (Julio, 29/12). Sin IVA.', 'razones', '[]'::jsonb),
    jsonb_build_array(jsonb_build_object('cuenta', '62900011', 'debe', 137.62, 'haber', 0, 'concepto', v_con, 'comun', true),
                      jsonb_build_object('cuenta', '62900011', 'debe', 14.51, 'haber', 0, 'concepto', v_con, 'comun', true),
                      jsonb_build_object('cuenta', '55500000', 'debe', 0, 'haber', 152.13, 'concepto', v_con, 'comun', true)),
    '{}'::jsonb, v_quien, null);
  v_id := (v_r ->> 'id')::uuid;
  perform public._journal_entry_validar(v_id, v_quien);
  if not exists (select 1 from public.journal_entry j where j.id = v_id and j.status = 'validado' and j.entry_date = date '2026-11-30') then
    raise exception 'QBO · Registro: no queda validado en su fecha.' using errcode = 'GC022'; end if;
  update public.conta_justificante_revision set estado = 'no_lleva', quien = v_quien, el = now(), documento = 'Registro Mercantil, cuentas anuales de un cliente: solo consta el ticket del datáfono',
         motivo = 'Gasto de registro, facturado al cliente sin suplido (Julio, 29/12)' where movement_id = any (v_movs);

  select jsonb_object_agg(q.code, q.s) into v_b from (select a.code, sum(l.debit - l.credit) s from public.journal_line l join public.journal_entry j on j.id = l.entry_id
     join public.company_account a on a.id = l.company_account_id where a.company_id = v_e and j.status in ('validado', 'anulado') and j.entry_date <= date '2026-11-30'
      and a.code in ('57200000', '55500000', '62900011') group by a.code) q;
  if (v_b ->> '57200000')::numeric <> (v_a ->> '57200000')::numeric or (v_a ->> '55500000')::numeric - (v_b ->> '55500000')::numeric <> 152.13
     or (v_b ->> '62900011')::numeric - (v_a ->> '62900011')::numeric <> 152.13 then
    raise exception 'QBO · Registro: no sale lo previsto (% y %).', v_a, v_b using errcode = 'GC023'; end if;
  raise notice 'QBO · Registro: 1 asiento, 152,13.';
end $$;

-- Lo que esos cambios dejan para el final (disparadores aplazados), aquí: así el ensayo también lo ve.
set constraints all immediate;
