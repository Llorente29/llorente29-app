-- scripts/conta/produccion/cuentas/claude-project-thread-f2g5nn-dos.sql
--
-- EMC4 · SOLO LEE. Las dos facturas del despacho que están mal en los libros de su cliente: cómo están en Compras, en el diario y en el libro de I.V.A. Sin nombres ni N.I.F. (T11). Importes en céntimos.
with du as (
  select i.number n, i.id eid, i.base ebase, i.tax etax, i.total etotal, i.number_text ntxt, h.company_id cid, s.*
    from public.conta_emitida_a_cliente h join public.customer_invoice i on i.id = h.emitida_id join public.supplier_invoice s on s.id = h.recibida_id
   where h.account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655' and i.number in (2795, 2804) and i.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
asi as (select du.n, e.* from du join public.journal_entry e on e.company_id = du.cid and (e.id = du.journal_entry_id or e.source_id = du.id)),
lib as (select du.n, b.* from du join public.vat_book_entry b on b.company_id = du.cid and (b.source_id = du.id or b.entry_id in (select a.id from asi a where a.n = du.n)
          or (public._conta_numero_final(coalesce(b.received_number, b.number)) in (du.n, public._conta_numero_final(du.invoice_number)) and b.book in ('received', 'investment') and extract(year from b.issue_date) = 2026)))
select clave, valor from (
  select n, 0 k, 0 j, n || ' · recibida' clave, replace(id::text, '-', '') valor from du
  union all select n, 1, 0, n || ' · empresa', replace(cid::text, '-', '') from du
  union all select n, 2, 0, n || ' · traída, con tanda de traída, aprobada, contabilizada, pagada, con asiento, por mirar, con lectura, papel (de una cifra)',
     concat('1', (source = 'traida')::int, (import_run_id is not null)::int, (status = 'aprobada')::int, (status = 'contabilizada')::int, (paid_at is not null)::int, (journal_entry_id is not null)::int, needs_review::int, (reading is not null)::int, (raw_document_url is not null)::int) from du
  union all select n, 3, 0, n || ' · huella del estado', md5(status) from du
  union all select n, 4, 0, n || ' · base, en céntimos', round(coalesce(tax_base_total, 0) * 100)::bigint::text from du
  union all select n, 5, 0, n || ' · cuota', round(coalesce(tax_total, 0) * 100)::bigint::text from du
  union all select n, 6, 0, n || ' · total', round(coalesce(grand_total, 0) * 100)::bigint::text from du
  union all select n, 7, 0, n || ' · base de la emitida', round(ebase * 100)::bigint::text from du
  union all select n, 8, 0, n || ' · cuota de la emitida', round(etax * 100)::bigint::text from du
  union all select n, 9, 0, n || ' · total de la emitida', round(etotal * 100)::bigint::text from du
  union all select n, 10, 0, n || ' · filas de I.V.A.', (select count(*) from public.supplier_invoice_tax t where t.supplier_invoice_id = du.id)::text from du
  union all select n, 11, 0, n || ' · retención, en céntimos', round(coalesce(withholding_amount, 0) * 100)::bigint::text from du
  union all select n, 12, 0, n || ' · mes cerrado y trimestre cerrado', concat('1', public.conta_mes_cerrado(cid, invoice_date)::int, (public._conta_iva_trimestre_cerrado(cid, invoice_date) is not null)::int) from du
  union all select n, 13, 0, n || ' · código de ERP10', coalesce((select codigo from public.conta_despacho_empresa d where d.company_id = du.cid limit 1), '0') from du
  union all select n, 14, 0, n || ' · huella del número', md5(invoice_number) from du
  union all select n, 15, 0, n || ' · largo del número de la recibida y de la emitida', length(invoice_number)::text || lpad(length(ntxt)::text, 2, '0') from du
  union all select n, 15, 1, n || ' · en ERP10: ejercicio, actividad y número', coalesce((select ejercicio || lpad(actividad::text, 2, '0') || lpad(numero::text, 5, '0') from public.conta_estimacion_erp10 k where k.documento_id = du.id limit 1), '0') from du
  union all select n, 15, 2, n || ' · líneas en el libro de gastos', (select count(*) from public.conta_estimacion_linea l join public.conta_estimacion_grupo g on g.id = l.grupo_id where g.documento = 'recibida' and g.documento_id = du.id)::text from du
  union all select n, 15, 3, n || ' · base en el libro de gastos', coalesce((select round(sum(l.base) * 100)::bigint from public.conta_estimacion_linea l join public.conta_estimacion_grupo g on g.id = l.grupo_id where g.documento = 'recibida' and g.documento_id = du.id), 0)::text from du
  union all select n, 16, 0, n || ' · asientos', (select count(*) from asi a where a.n = du.n)::text from du
  union all select n, 17, 0, n || ' · filas en el libro', (select count(*) from lib b where b.n = du.n)::text from du
  union all select n, 20, row_number() over (partition by n order by id)::int, n || ' · asiento: validado, propuesto, anulado, traído, de esta factura, de un programa', concat('1', (status = 'validado')::int, (status = 'propuesto')::int, (voided_at is not null)::int, (import_run_id is not null)::int, (source_type = 'supplier_invoice')::int, (external_program is not null)::int) from asi
  union all select a.n, 21, row_number() over (partition by a.n order by l.entry_id, l.position)::int, a.n || ' · apunte de la cuenta ' || left(c.code, 3) || ': debe', left(c.code, 3) || lpad(round(coalesce(l.debit, 0) * 100)::bigint::text, 8, '0') from asi a join public.journal_line l on l.entry_id = a.id join public.company_account c on c.id = l.company_account_id
  union all select a.n, 22, row_number() over (partition by a.n order by l.entry_id, l.position)::int, a.n || ' · apunte de la cuenta ' || left(c.code, 3) || ': haber', left(c.code, 3) || lpad(round(coalesce(l.credit, 0) * 100)::bigint::text, 8, '0') from asi a join public.journal_line l on l.entry_id = a.id join public.company_account c on c.id = l.company_account_id
  union all select n, 23, row_number() over (partition by n order by id)::int, n || ' · libro: número', coalesce(public._conta_numero_final(coalesce(received_number, number)), 0)::text from lib
  union all select n, 24, row_number() over (partition by n order by id)::int, n || ' · libro: base', round(coalesce(tax_base, 0) * 100)::bigint::text from lib
  union all select n, 25, row_number() over (partition by n order by id)::int, n || ' · libro: cuota', round(coalesce(tax_amount, 0) * 100)::bigint::text from lib
  union all select n, 26, row_number() over (partition by n order by id)::int, n || ' · libro: de esta factura, de su asiento, traído, anulado', concat('1', (source_id = (select id from du where du.n = lib.n))::int, (entry_id in (select id from asi))::int, (import_run_id is not null)::int, (voided_at is not null)::int) from lib
) t order by n, k, j;
