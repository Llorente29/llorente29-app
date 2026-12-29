-- supabase/migrations/20261229T2330_fhf4xd_qbo_legalitas.sql
--
-- QBO · CERRAR NOVIEMBRE, tercera parte: LEGÁLITAS, 03/11/2026, 294,07 + 61,75 = 355,82. Solo la empresa de QBO (58e574ec-…).
-- Julio, 29/12 21:54: «legalitas usa ese extracto como factura, viene el iva desglosado». Ni nombres de personas ni NIF aquí (T11).
--
--   1 · El documento es el recibo del banco, que trae la base, el IVA y al emisor. Su proveedor es una ficha que ya está en la cuenta: se le abre su subcuenta en QBO.
--   2 · Apunta la factura el 03/11: 62900021 (la cuenta del recibo de Legálitas de febrero) y 47200021, contra su subcuenta.
--   3 · Cancela su anticipo del 03/11 (3/290): su subcuenta contra 40700000. El banco no se toca. La factura queda pagada, y el movimiento, con documento.
-- Los dos asientos salen después solos a ERP10, la factura con su PDF.
--
-- PARA, sin tocar nada, si algo no es lo medido el 29/12, si la factura puede estar ya aquí o en ERP10, o si ERP10 no se ha leído esa tarde.
--
-- autorizo: 20261229T2330_fhf4xd_qbo_legalitas.sql (Julio, 29/12 21:54).
-- destruye: update en supplier_invoice (solo esta: su lectura, su estado y su pago) y en conta_justificante_revision (una fila que puso la 20261229T2230). No borra nada.
--           Nada en el camino del pedido.
-- SIN VUELTA ATRÁS, a propósito: un asiento validado no se borra, y a los minutos está en ERP10. Uno mal puesto se anula con su contraasiento.

select pg_advisory_xact_lock(hashtextextended('conta_traer:58e574ec-012a-4483-9f5b-3501cc023ba4', 0));

do $$
declare
  v_e     constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_f     constant uuid := '9fff8cf2-6c63-4c5c-8c25-2989cb89c658';
  v_s     constant uuid := '195f4f7b-6e7c-4ca8-a100-26de01c925b4';
  v_mov   constant uuid := '47873d02-f221-495b-9b38-6137e23b50ea';
  v_ant0  constant uuid := '79728ce1-489b-43ab-a3ec-76159ff48be5';
  v_quien constant text := 'Claude (encargo de Julio, 29/12, Legálitas)';
  v_porque constant text := 'El recibo del banco vale como factura (Julio, 29/12): trae la base y el IVA. A la cuenta del recibo de febrero.';
  v_porque2 constant text := 'Ya estaba pagada por el banco el 03/11, y ese pago estaba en anticipos.';
  v public.supplier_invoice; s public.supplier; v_r jsonb; v_party uuid; v_tipo uuid; v_sub text; v_fac uuid; v_ant uuid; v_n int; v_x numeric; v_banco numeric; v_mal text;
begin
  if not exists (select 1 from public.company where id = v_e) then raise notice 'QBO · Legálitas: sin la empresa de QBO (staging): no hace nada.'; return; end if;
  if exists (select 1 from public.journal_entry where company_id = v_e and validated_by_name = v_quien) then raise notice 'QBO · Legálitas: ya estaba hecho.'; return; end if;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);

  -- LA GUARDA ------------------------------------------------------------------------------------------------------------
  select * into v from public.supplier_invoice where id = v_f for update;
  if v.id is null or v.company_id <> v_e or v.status <> 'en_revision' or v.supplier_id is not null or v.journal_entry_id is not null or v.payment_entry_id is not null or v.paid_at is not null
     or v.discarded_at is not null or v.invoice_number <> 'LNPP0007817' or v.invoice_date <> date '2026-11-03' or v.tax_base_total <> 294.07 or v.tax_total <> 61.75 or v.grand_total <> 355.82
     or v.raw_document_url is null or exists (select 1 from public.supplier_invoice_payment p where p.invoice_id = v_f)
     or exists (select 1 from public.journal_entry j where j.source_type = 'supplier_invoice' and j.source_id = v_f) then
    raise exception 'QBO · Legálitas: el documento no está como se midió (¿ya contabilizado?).' using errcode = 'LG001'; end if;
  select * into s from public.supplier where id = v_s and account_id = v.account_id and archived_at is null;
  if s.id is null or not coalesce(public._verifactu_nif_es_valido(public._conta_nif_clave(s.tax_id)), false)
     or public._r14_nombre_clave(v.reading #>> '{factura,proveedor,nombre}') is null
     or exists (select 1 from public.company_account_link k where k.company_id = v_e and k.entity = 'supplier' and k.entity_id = v_s::text) then
    raise exception 'QBO · Legálitas: la ficha del proveedor no está como se midió.' using errcode = 'LG002'; end if;
  if (select string_agg(a.code || ' ' || (l.debit - l.credit), ' · ' order by a.code) from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
       where j.id = v_ant0 and j.company_id = v_e and j.status = 'validado' and j.entry_date = date '2026-11-03') is distinct from '40700000 355.82 · 57200000 -355.82'
     or not exists (select 1 from public.bank_match m join public.bank_movement b on b.id = m.movement_id where b.id = v_mov and b.status = 'casado' and b.amount = -355.82 and m.status = 'vivo' and m.journal_entry_id = v_ant0)
     or not exists (select 1 from public.conta_justificante_revision x where x.movement_id = v_mov and x.estado = 'falta') then
    raise exception 'QBO · Legálitas: el anticipo o su movimiento no están como se midieron.' using errcode = 'LG003'; end if;
  -- La regla de oro: ni aquí ni en ERP10.
  v_mal := public.conta_recibida_repetida(v_f) ->> 'texto';
  if v_mal is not null then raise exception 'QBO · Legálitas: %', v_mal using errcode = 'LG004'; end if;
  if exists (select 1 from public.journal_line l join public.journal_entry j on j.id = l.entry_id
              where j.company_id = v_e and j.id <> v_ant0 and j.status in ('propuesto', 'borrador', 'validado') and j.entry_date between date '2026-10-01' and date '2026-12-31' and 355.82 in (l.debit, l.credit))
     or exists (select 1 from public.conta_erp10_traida_sola_doc t where t.company_id = v_e and t.estado in ('espera', 'retenido', 'descartado')
                 and (public.conta_clave_numero(t.factura) = public.conta_clave_numero(v.invoice_number) or (abs(t.importe) = 355.82 and t.fecha between date '2026-10-01' and date '2026-12-31')))
     or exists (select 1 from public.conta_erp10_cambio c where c.company_id = v_e and c.estado <> 'igualado' and c.fecha between date '2026-10-01' and date '2026-12-31'
                 and 355.82 in (abs(c.importe_erp10), abs(c.importe_sumied)) and abs(coalesce(c.importe_erp10, 0)) = 355.82 and c.importe_sumied is null) then
    raise exception 'QBO · Legálitas: puede estar ya apuntada, aquí o en ERP10.' using errcode = 'LG005'; end if;
  if not exists (select 1 from public.conta_erp10_traida_sola t where t.company_id = v_e and t.encendida and t.error is null and t.ultima_bien_en > timestamptz '2026-12-29 19:30+00') then
    raise exception 'QBO · Legálitas: ERP10 no consta leído esta tarde.' using errcode = 'LG006'; end if;
  select t.id into v_tipo from public.supplier_invoice_tax x join public.tax_rate t on t.tax_system = 'iva' and t.code like 'iva\_%' and t.rate = x.vat_pct and t.valid_to is null and t.is_system
   where x.supplier_invoice_id = v_f and x.vat_pct = 21 and x.base = 294.07 and x.vat_amount = 61.75;
  if v_tipo is null then raise exception 'QBO · Legálitas: falta su línea de IVA.' using errcode = 'LG007'; end if;
  select coalesce(sum(l.debit - l.credit), 0) into v_banco from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
   where j.company_id = v_e and j.status in ('validado', 'anulado') and a.code = '57200000' and j.entry_date <= date '2026-11-30';

  -- 1 · EL PROVEEDOR: el recibo lo trae en el identificador del emisor; es el de su ficha. ----------------------------------
  update public.supplier_invoice set reading = jsonb_set(reading, '{factura,proveedor,nif}', to_jsonb(public._conta_nif_clave(s.tax_id))), updated_at = now() where id = v_f;
  v_r := public._conta_proveedor_solo(v_f, 'al_aplicar');
  select a.code into v_sub from public.company_account_link k join public.company_account a on a.id = k.company_account_id
   where k.company_id = v_e and k.entity = 'supplier' and k.entity_id = v_s::text and k.role = 'principal';
  if v_sub is null or v_sub !~ '^4[01]0' or (select supplier_id from public.supplier_invoice where id = v_f) is distinct from v_s then
    raise exception 'QBO · Legálitas: el proveedor no ha salido como estaba (%).', v_r using errcode = 'LG008'; end if;
  insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source)
  select v.account_id, v_e, a.id, 'supplier', v_s::text, 'gasto', 'manual' from public.company_account a where a.company_id = v_e and a.code = '62900021'
  on conflict (company_id, entity, entity_id, role) do nothing;
  select pr.party_id into v_party from public.party_role pr where pr.account_id = v.account_id and pr.role = 'supplier' and pr.supplier_id = v_s limit 1;
  if v_party is null then raise exception 'QBO · Legálitas: a su ficha le falta el tercero.' using errcode = 'LG009'; end if;

  -- El recibo está a nombre de QBO, con su NIF; la lectura cogió el nombre y no el NIF, y sin contestar esto no se valida.
  perform public.conta_recibida_de_quien(v_f, 'es_de_esta', v_quien);

  -- 2 · LA FACTURA -------------------------------------------------------------------------------------------------------
  update public.supplier_invoice set status = 'aprobada', approved_at = now(), approved_by = null, approved_by_name = v_quien, updated_at = now() where id = v_f;
  v_r := public._journal_entry_proponer(v_e,
    jsonb_build_object('series', 2, 'fecha', v.invoice_date, 'concepto', 'Factura Legálitas · ' || v.invoice_number, 'source_type', 'supplier_invoice', 'source_id', v_f,
                       'confianza', 'seguro', 'porque', v_porque, 'razones', '[]'::jsonb, 'party_id', v_party, 'documento', v.invoice_number, 'fecha_documento', v.invoice_date),
    jsonb_build_array(
      jsonb_build_object('cuenta', '62900021', 'debe', 294.07, 'haber', 0, 'comun', true, 'documento', v.invoice_number),
      jsonb_build_object('cuenta', '47200021', 'debe', 61.75, 'haber', 0, 'comun', true, 'documento', v.invoice_number,
                         'iva', jsonb_build_object('tipo_id', v_tipo, 'base', 294.07, 'libro', 'received', 'deducible', 'yes', 'facturas', 1)),
      jsonb_build_object('cuenta', v_sub, 'debe', 0, 'haber', 355.82, 'comun', true, 'documento', v.invoice_number, 'tercero_id', v_party)),
    '{}'::jsonb, v_quien, null);
  v_fac := (v_r ->> 'id')::uuid;
  perform public._journal_entry_validar(v_fac, v_quien);
  insert into public.document_activity (account_id, company_id, inbox_id, supplier_invoice_id, actor, actor_name, action, text)
  values (v.account_id, v_e, v.inbox_id, v_f, 'folvy', v_quien, 'apuntada', v_porque);

  -- 3 · EL ANTICIPO ------------------------------------------------------------------------------------------------------
  v_r := public._journal_entry_proponer(v_e,
    jsonb_build_object('series', 3, 'fecha', date '2026-11-03', 'concepto', 'Legálitas: anticipo aplicado a la ' || v.invoice_number, 'source_type', 'manual', 'confianza', 'seguro',
                       'porque', v_porque2, 'razones', '[]'::jsonb, 'party_id', v_party, 'documento', v.invoice_number),
    jsonb_build_array(
      jsonb_build_object('cuenta', v_sub, 'debe', 355.82, 'haber', 0, 'comun', true, 'documento', v.invoice_number, 'tercero_id', v_party),
      jsonb_build_object('cuenta', '40700000', 'debe', 0, 'haber', 355.82, 'comun', true, 'documento', v.invoice_number)),
    '{}'::jsonb, v_quien, null);
  v_ant := (v_r ->> 'id')::uuid;
  perform public._journal_entry_validar(v_ant, v_quien);
  insert into public.supplier_invoice_payment (account_id, company_id, invoice_id, paid_on, amount, method, note, entry_id, created_by_name)
  values (v.account_id, v_e, v_f, date '2026-11-03', 355.82, 'direct_debit', v_porque2, v_ant, v_quien);
  perform public._mark_supplier_invoice_paid_nucleo(v_f, date '2026-11-03', 'direct_debit', v_quien);
  update public.supplier_invoice set payment_entry_id = v_ant where id = v_f;
  update public.conta_justificante_revision set estado = 'con_documento', quien = v_quien, el = now(), documento = 'Legálitas LNPP0007817: el recibo del banco vale como factura' where movement_id = v_mov;

  -- LO QUE HA SALIDO -----------------------------------------------------------------------------------------------------
  if not exists (select 1 from public.supplier_invoice i join public.journal_entry f on f.id = i.journal_entry_id join public.journal_entry p on p.id = i.payment_entry_id
                  where i.id = v_f and i.status = 'pagada' and f.id = v_fac and p.id = v_ant and f.status = 'validado' and p.status = 'validado' and f.entry_date = date '2026-11-03' and p.entry_date = date '2026-11-03') then
    raise exception 'QBO · Legálitas: no queda contabilizada el 03/11 y pagada.' using errcode = 'LG010'; end if;
  select coalesce(sum(p.amount), 0) into v_x from public.supplier_invoice_payment p where p.invoice_id = v_f;
  if v_x <> 355.82 then raise exception 'QBO · Legálitas: su pago suma %.', v_x using errcode = 'LG011'; end if;
  select coalesce(sum(l.debit - l.credit), 0) into v_x from public.journal_line l join public.company_account a on a.id = l.company_account_id where a.company_id = v_e and a.code = v_sub;
  if v_x <> 0 then raise exception 'QBO · Legálitas: su subcuenta queda en %.', v_x using errcode = 'LG012'; end if;
  select count(*) into v_n from public.vat_book_entry b where b.entry_id = v_fac and b.voided_at is null and b.book = 'received' and b.tax_base = 294.07 and b.tax_amount = 61.75;
  if v_n <> 1 then raise exception 'QBO · Legálitas: su IVA no queda en el libro de recibidas (%).', v_n using errcode = 'LG013'; end if;
  select coalesce(sum(l.debit - l.credit), 0) - v_banco into v_x from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
   where j.company_id = v_e and j.status in ('validado', 'anulado') and a.code = '57200000' and j.entry_date <= date '2026-11-30';
  if v_x <> 0 then raise exception 'QBO · Legálitas: el banco cambia %.', v_x using errcode = 'LG014'; end if;
  select count(*) into v_n from jsonb_array_elements(public.conta_erp10_por_salir(v_e, date '2026-11-01') -> 'partidas') p
   where (p ->> 'sale')::boolean and (((p ->> 'entry_id')::uuid = v_fac and p ->> 'clase' = 'recibida') or ((p ->> 'entry_id')::uuid = v_ant and p ->> 'clase' = 'asiento'));
  if v_n <> 2 then raise exception 'QBO · Legálitas: a ERP10 saldrían % de los dos asientos.', v_n using errcode = 'LG015'; end if;
  raise notice 'QBO · Legálitas: contabilizada y anticipo cancelado; subcuenta %.', v_sub;
end $$;

-- Lo que esos cambios dejan para el final (disparadores aplazados), aquí: así el ensayo también lo ve.
set constraints all immediate;
