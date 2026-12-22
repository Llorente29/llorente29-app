-- scripts/conta/produccion/cuentas/qbo-recibidas-z4r10c.sql
--
-- QBO · Las 91 compras de 2025 y 2026 que no estaban como en ERP10 (1240) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y
-- después. SOLO LEE. Solo números, códigos y huellas (T11: ni nombres ni NIF). Todo hasta el 31/10/2026, el día antes del de inicio.
--   1. El libro de recibidas por trimestre: líneas, base, cuota y, de ella, la autoliquidada. Con la tanda sube 6.990,70 € de cuota (3.219,04 €
--      autoliquidados), lo que ERP10 ya liquidó hasta septiembre de 2026 y 74,30 € netos de octubre.
--   2. Los asientos de esos años: cuántos, sus apuntes y su debe. No se mueven.
--   3. Las facturas recibidas traídas: con asiento (77 más con la tanda) y sueltas (72 menos).
--   4. Los asientos de recibida de ERP10 sin su factura y los que tienen IVA fuera del libro: con la tanda queda el 2/390 (borrado en ERP10).
--   5. La cadena de huellas: eslabones que no cuadran (0 siempre).
select clave, valor from (
  select 1 o, 'libro de recibidas · ' || to_char(date_trunc('quarter', v.issue_date), 'YYYY "T"Q') || ' · líneas · base · cuota · autoliquidada' clave,
         count(*) || ' · ' || sum(v.tax_base) || ' · ' || sum(v.tax_amount) || ' · ' || coalesce(sum(v.tax_amount) filter (where v.reverse_charge), 0) valor
    from public.vat_book_entry v
   where v.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and v.book = 'received' and v.voided_at is null and v.issue_date between date '2025-01-01' and date '2026-10-31'
   group by date_trunc('quarter', v.issue_date)
  union all
  select 2, 'asientos ' || extract(year from j.entry_date) || ' · cuántos · apuntes · debe', count(distinct j.id) || ' · ' || count(l.id) || ' · ' || sum(l.debit)
    from public.journal_entry j join public.journal_line l on l.entry_id = j.id
   where j.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and j.status = 'validado' and j.entry_date between date '2025-01-01' and date '2026-10-31'
   group by extract(year from j.entry_date)
  union all
  select 3, 'facturas recibidas traídas · con asiento · sueltas', count(i.journal_entry_id) || ' · ' || count(*) filter (where i.journal_entry_id is null)
    from public.supplier_invoice i
   where i.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and i.source = 'traida' and i.invoice_date between date '2025-01-01' and date '2026-10-31'
  union all
  select 4, 'recibidas de ERP10 · asientos sin su factura · con IVA fuera del libro',
         count(*) filter (where not exists (select 1 from public.supplier_invoice i where i.journal_entry_id = j.id)) || ' · ' ||
         count(*) filter (where exists (select 1 from public.journal_line l join public.company_account c on c.id = l.company_account_id
                                         where l.entry_id = j.id and c.code like '472%' and l.debit <> l.credit and l.vat_book is null))
    from public.journal_entry j
   where j.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and j.status = 'validado' and j.source_type = 'migrated' and j.external_series = '2'
     and j.entry_date between date '2025-01-01' and date '2026-10-31'
  union all
  -- quieta: un asiento nuevo de QBO se encadena bien al validarse; solo cambia el número si se rompe un eslabón
  select 5, 'QBO · eslabones de la cadena que no cuadran',
         case when exists (select 1 from public.company where id = '58e574ec-012a-4483-9f5b-3501cc023ba4')
              then public._conta_cadena_rota('58e574ec-012a-4483-9f5b-3501cc023ba4')::text else 'sin la empresa de QBO' end
) z order by o, clave;
