-- scripts/conta/produccion/cuentas/cn5f-fichas-como-erp10.sql
--
-- CN5f · QBO, 41 fichas de recibidas como en ERP10 (1910) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después. SOLO LEE.
-- Solo números y huellas (T11). Todo hasta el 31/10/2026, el día antes del de inicio.
--   1. Las recibidas traídas con retención en su asiento: cuántas la llevan en la ficha y cuántas no (37 menos con la tanda), y su suma.
--   2. Las recibidas traídas cuya fecha no es la de su asiento (4 más con la tanda).
--   3 y 4. El libro de recibidas y el 347 de cada año: NO se mueven.
select clave, valor from (
  select 1 o, 'recibidas traídas con retención · en la ficha · sin ella en la ficha · suma en la ficha' clave,
         count(*) filter (where coalesce(i.withholding_amount, 0) <> 0) || ' · ' || count(*) filter (where coalesce(i.withholding_amount, 0) = 0) || ' · ' || coalesce(sum(i.withholding_amount), 0) valor
    from public.supplier_invoice i join public.journal_entry j on j.id = i.journal_entry_id
   where i.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and i.source = 'traida' and i.discarded_at is null and j.status = 'validado' and j.entry_date <= date '2026-10-31'
     and (select coalesce(sum(l.credit - l.debit), 0) from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id = j.id and a.code like '4751%') <> 0
  union all
  select 2, 'recibidas traídas con otra fecha que su asiento', count(*)::text
    from public.supplier_invoice i join public.journal_entry j on j.id = i.journal_entry_id
   where i.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and i.source = 'traida' and i.discarded_at is null and j.entry_date <= date '2026-10-31' and i.invoice_date <> j.entry_date
  union all
  select 3, 'libro de recibidas ' || extract(year from v.issue_date) || ' · líneas · base · cuota', count(*) || ' · ' || sum(v.tax_base) || ' · ' || sum(v.tax_amount)
    from public.vat_book_entry v
   where v.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and v.book = 'received' and v.voided_at is null and v.issue_date between date '2025-01-01' and date '2026-10-31'
   group by extract(year from v.issue_date)
  union all
  select 4, '347 de ' || y || ' · apuntes · total · fuera por retención',
         case when exists (select 1 from public.company where id = '58e574ec-012a-4483-9f5b-3501cc023ba4')
              then (select count(*) || ' · ' || coalesce(sum(x.total), 0) || ' · ' || count(*) filter (where x.fuera = 'con_retencion')
                      from public._conta_347_clasificados('58e574ec-012a-4483-9f5b-3501cc023ba4', y) x where x.dia <= date '2026-10-31') else 'sin la empresa de QBO' end
    from generate_series(2025, 2026) y
) z order by o, clave;
