-- supabase/migrations/20261228T2200_8ir6t0_qbo_solred_octubre.sql
--
-- QBO · LA FACTURA DE SOLRED DE OCTUBRE (CX/26/00844745, 31/10/2026, 74,25 + 15,60 = 89,85) Y SU ANTICIPO. Solo la empresa de QBO (58e574ec-…).
-- Julio, 28/12 21:36: «haz tu el movimiento de la 407 cuando esté contabilizada o contabiliza tu en cuanto tengas conexion con cegid».
--
-- Qué hace:
--   1 · Contesta «es nueva» a la pregunta de antes del inicio (es del 31/10 y QBO empezó en Sumied el 01/11), con octubre leído en Cegid antes de aplicar.
--   2 · Apunta la factura el 01/11, el primer día abierto (su fecha de factura no cambia): 62800004 y 47200021 contra 40000031. La 62800004 es la de su
--       ficha y la de sus seis facturas de febrero a julio.
--   3 · Cancela su anticipo: 40000031 contra 40700000, 89,85. Es lo pagado el 24/10 (95,35) menos los dos descuentos del 27/10 (3,59 y 1,91).
--   4 · Deja la factura pagada el 24/10 con tarjeta, con su pago enlazado a ese asiento.
-- Los dos asientos salen después solos a ERP10, la factura con su PDF.
--
-- PARA, sin tocar nada, si la factura no es la medida o ya tiene asiento; si el freno de Cegid dice algo (repetida, parecida, o Cegid sin leer en 45 min);
-- si el anticipo no está como se midió o alguien ya lo ha cancelado; o si al acabar la 40000031 no queda como estaba.
--
-- autorizo: 20261228T2200_8ir6t0_qbo_solred_octubre.sql (el encargo de Julio, 28/12).
-- destruye: update en supplier_invoice (solo esta factura: su respuesta y su pago). Nada en el camino del pedido.
-- SIN VUELTA ATRÁS, a propósito: un asiento validado no se borra, y a los minutos está en ERP10. Uno mal puesto se anula con su contraasiento.

select pg_advisory_xact_lock(hashtextextended('conta_traer:58e574ec-012a-4483-9f5b-3501cc023ba4', 0));

do $$
declare
  v_e      constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_f      constant uuid := 'a67d96e3-5e52-426f-98ab-d580725ab0ed';
  v_quien  constant text := 'Claude (encargo de Julio, 28/12)';
  v_fecha  constant date := date '2026-11-01';
  v_porque constant text := 'Factura de Solred de octubre, a la cuenta de su ficha, como las de febrero a julio.';
  v_porque2 constant text := 'Ya estaba pagada: 95,35 del 24/10 menos los descuentos de 3,59 y 1,91 del 27/10, que estaban en anticipos.';
  v public.supplier_invoice; v_party uuid; v_tipo uuid; v_n int; v_antes numeric; v_407 numeric; v_suma numeric; v_mal text; v_r jsonb; v_fac uuid; v_ant uuid;
begin
  if not exists (select 1 from public.company where id = v_e) then raise notice 'QBO · Solred: aquí no está la empresa de QBO: nada que hacer.'; return; end if;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);

  -- LA GUARDA ------------------------------------------------------------------------------------------------------------
  select * into v from public.supplier_invoice where id = v_f for update;
  if v.id is null or v.company_id <> v_e or v.status <> 'aprobada' or v.journal_entry_id is not null or v.payment_entry_id is not null or v.paid_at is not null
     or v.invoice_number <> 'CX/26/00844745' or v.invoice_date <> date '2026-10-31' or v.tax_base_total <> 74.25 or v.tax_total <> 15.60 or v.grand_total <> 89.85
     or v.before_start_answer is not null or exists (select 1 from public.supplier_invoice_payment p where p.invoice_id = v_f)
     or exists (select 1 from public.journal_entry j where j.source_type = 'supplier_invoice' and j.source_id = v_f and j.status <> 'anulado') then
    raise exception 'QBO · Solred: la factura no está como se midió el 28/12 (¿ya contabilizada?). No se toca nada.';
  end if;
  -- El anticipo: sus tres apuntes, y nadie lo ha cancelado ya.
  select count(*), sum(l.debit - l.credit) into v_n, v_407
    from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
   where j.company_id = v_e and j.status = 'validado' and j.voided_at is null and a.code = '40700000'
     and ((j.id = '95fc9089-171d-4823-90a4-7383225e8016' and l.debit = 95.35) or (j.id = '5041a8e4-b8ef-4f2c-831d-3da6c2e750ad' and l.credit = 3.59)
       or (j.id = 'a080f0d9-65a5-4a60-ab8c-1d26e5d6d6c8' and l.credit = 1.91));
  if v_n <> 3 or v_407 <> 89.85 then raise exception 'QBO · Solred: el anticipo no está como se midió (% apuntes, %).', v_n, v_407; end if;
  if exists (select 1 from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
              where j.company_id = v_e and j.status in ('propuesto', 'borrador', 'validado') and j.entry_date >= date '2026-10-24'
                and ((a.code = '40700000' and l.credit in (89.85, 95.35)) or (a.code = '40000031' and 89.85 in (l.debit, l.credit)))) then
    raise exception 'QBO · Solred: ya hay un apunte de 89,85 en la 40000031 o que cancela el anticipo.';
  end if;
  -- Lo que Cegid tiene distinto y aún no se ha igualado.
  if exists (select 1 from public.conta_erp10_cambio c where c.company_id = v_e and c.estado <> 'igualado' and c.fecha between date '2026-10-01' and date '2026-12-31'
                and 89.85 in (abs(c.importe_erp10), abs(c.importe_sumied))) then
    raise exception 'QBO · Solred: Cegid tiene un asiento de 89,85 sin igualar: puede ser esta.';
  end if;
  -- El freno de siempre: ni en Cegid ni en Sumied, y Cegid leído hace menos de 45 minutos.
  v_mal := public._conta_factura_freno_cegid(v_f, '40000031', false);
  if v_mal is not null then raise exception 'QBO · Solred: %', v_mal; end if;
  select pr.party_id into v_party from public.party_role pr where pr.account_id = v.account_id and pr.role = 'supplier' and pr.supplier_id = v.supplier_id limit 1;
  select t.id into v_tipo from public.supplier_invoice_tax x join public.tax_rate t on t.tax_system = 'iva' and t.code like 'iva\_%' and t.rate = x.vat_pct and t.valid_to is null and t.is_system
   where x.supplier_invoice_id = v_f and x.vat_pct = 21 and x.base = 74.25 and x.vat_amount = 15.60;
  if v_party is null or v_tipo is null then raise exception 'QBO · Solred: falta su ficha o su línea de IVA.'; end if;
  select coalesce(sum(l.debit - l.credit), 0) into v_antes from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
   where j.company_id = v_e and j.status = 'validado' and a.code = '40000031';

  -- 1 y 2 · LA FACTURA ---------------------------------------------------------------------------------------------------
  update public.supplier_invoice set before_start_answer = 'es_nueva', before_start_answered_at = now(), before_start_answered_by_name = v_quien, updated_at = now() where id = v_f;
  v_r := public._journal_entry_proponer(v_e,
    jsonb_build_object('series', 2, 'fecha', v.invoice_date, 'concepto', 'Factura SOLRED SA · CX/26/00844745', 'source_type', 'supplier_invoice', 'source_id', v_f,
                       'confianza', 'seguro', 'porque', v_porque, 'razones', '[]'::jsonb, 'party_id', v_party, 'documento', v.invoice_number, 'fecha_documento', v.invoice_date),
    jsonb_build_array(
      jsonb_build_object('cuenta', '62800004', 'debe', 74.25, 'haber', 0, 'comun', true, 'documento', v.invoice_number),
      jsonb_build_object('cuenta', '47200021', 'debe', 15.60, 'haber', 0, 'comun', true, 'documento', v.invoice_number,
                         'iva', jsonb_build_object('tipo_id', v_tipo, 'base', 74.25, 'libro', 'received', 'deducible', 'yes', 'facturas', 1)),
      jsonb_build_object('cuenta', '40000031', 'debe', 0, 'haber', 89.85, 'comun', true, 'documento', v.invoice_number, 'tercero_id', v_party)),
    '{}'::jsonb, v_quien, null);
  v_fac := (v_r ->> 'id')::uuid;
  perform public._journal_entry_validar(v_fac, v_quien);
  insert into public.document_activity (account_id, company_id, inbox_id, supplier_invoice_id, actor, actor_name, action, text)
  values (v.account_id, v.company_id, v.inbox_id, v_f, 'folvy', v_quien, 'apuntada', v_porque);

  -- 3 y 4 · EL ANTICIPO --------------------------------------------------------------------------------------------------
  v_r := public._journal_entry_proponer(v_e,
    jsonb_build_object('series', 3, 'fecha', v_fecha, 'concepto', 'Solred: anticipo aplicado a la factura CX/26/00844745', 'source_type', 'manual',
                       'confianza', 'seguro', 'porque', v_porque2, 'razones', '[]'::jsonb, 'party_id', v_party, 'documento', v.invoice_number),
    jsonb_build_array(
      jsonb_build_object('cuenta', '40000031', 'debe', 89.85, 'haber', 0, 'comun', true, 'documento', v.invoice_number, 'tercero_id', v_party),
      jsonb_build_object('cuenta', '40700000', 'debe', 0, 'haber', 89.85, 'comun', true, 'documento', v.invoice_number)),
    '{}'::jsonb, v_quien, null);
  v_ant := (v_r ->> 'id')::uuid;
  perform public._journal_entry_validar(v_ant, v_quien);
  -- Su pago, como el de cualquier factura (el nucleo solo la marca pagada si un pago con asiento la cubre).
  insert into public.supplier_invoice_payment (account_id, company_id, invoice_id, paid_on, amount, method, note, entry_id, created_by_name)
  values (v.account_id, v_e, v_f, date '2026-10-24', 89.85, 'card', v_porque2, v_ant, v_quien);
  perform public._mark_supplier_invoice_paid_nucleo(v_f, date '2026-10-24', 'card', v_quien);
  update public.supplier_invoice set payment_entry_id = v_ant where id = v_f;

  -- Lo que ha salido. ----------------------------------------------------------------------------------------------------
  if not exists (select 1 from public.supplier_invoice i join public.journal_entry f on f.id = i.journal_entry_id join public.journal_entry p on p.id = i.payment_entry_id
                  where i.id = v_f and i.status = 'pagada' and f.id = v_fac and f.status = 'validado' and f.entry_date = v_fecha and p.id = v_ant and p.status = 'validado' and p.entry_date = v_fecha) then
    raise exception 'QBO · Solred: la factura no ha quedado contabilizada el 01/11 y pagada.';
  end if;
  select coalesce(sum(p.amount), 0) into v_suma from public.supplier_invoice_payment p where p.invoice_id = v_f;
  if v_suma <> 89.85 then raise exception 'QBO · Solred: su pago suma % y no 89,85.', v_suma; end if;
  select coalesce(sum(l.debit - l.credit), 0) into v_suma from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
   where j.company_id = v_e and j.status = 'validado' and a.code = '40000031';
  if v_suma <> v_antes then raise exception 'QBO · Solred: la 40000031 pasa de % a %.', v_antes, v_suma; end if;
  select count(*) into v_n from public.vat_book_entry b where b.entry_id = v_fac and b.voided_at is null and b.book = 'received' and b.tax_base = 74.25 and b.tax_amount = 15.60;
  if v_n <> 1 then raise exception 'QBO · Solred: su IVA no ha quedado en el libro de recibidas (%).', v_n; end if;
  select count(*) into v_n from jsonb_array_elements(public.conta_erp10_por_salir(v_e, date '2026-11-01') -> 'partidas') p
   where (p ->> 'sale')::boolean and (((p ->> 'entry_id')::uuid = v_fac and p ->> 'clase' = 'recibida') or ((p ->> 'entry_id')::uuid = v_ant and p ->> 'clase' = 'asiento'));
  if v_n <> 2 then raise exception 'QBO · Solred: a ERP10 saldrían % de los dos asientos.', v_n; end if;
  raise notice 'QBO · Solred: factura contabilizada y anticipo cancelado; la 40000031 sigue en %.', v_suma;
end $$;

-- Lo que esos cambios dejan para el final (disparadores aplazados), aquí: así el ensayo también lo ve.
set constraints all immediate;
