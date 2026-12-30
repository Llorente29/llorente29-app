-- scripts/conta/produccion/cuentas/qbo-rentas-a-su-nombre-lfbg0u.sql
--
-- QBO · la factura de dos rentas a nombre de quien las pidió y su cobro (20261230T1600). Solo lectura.
select clave, valor from (
  -- quieta: solo la que hace esta tanda (por su autor); de 0 a 1 · 17000
  select 1 o, 'facturas de esta tanda · cuántas · céntimos' clave, (select count(*) || ' · ' || coalesce(round(sum(i.total) * 100), 0)::bigint from public.customer_invoice i
    where i.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and i.created_by_name = 'Claude (encargo de Julio, 30/12, las rentas a su nombre)' and i.status = 'emitida') valor
  union all
  -- quieta: de las que hace esta tanda; ninguna se envía
  select 2, 'facturas de esta tanda enviadas', (select count(*)::text from public.customer_invoice i
    where i.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and i.created_by_name = 'Claude (encargo de Julio, 30/12, las rentas a su nombre)' and i.sent_at is not null)
  union all
  -- quieta: el saldo de la cuenta de la empresa que pagó; de -17000 a 0
  select 3, 'saldo de la 43000542 de QBO, en céntimos', (select coalesce(round(sum(l.debit - l.credit) * 100), 0)::bigint::text from public.journal_line l
    join public.journal_entry j on j.id = l.entry_id and j.status in ('validado', 'anulado') join public.company_account a on a.id = l.company_account_id
   where a.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and a.code = '43000542')
  union all
  -- quieta: el banco de QBO entre dos fechas fijas (cuadrado con el extracto); la tanda no lo toca
  select 4, 'banco de QBO del 01/10 al 24/12, en céntimos', (select coalesce(round(sum(l.debit - l.credit) * 100), 0)::bigint::text from public.journal_line l join public.journal_entry j on j.id = l.entry_id
    join public.company_account a on a.id = l.company_account_id where j.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and j.status in ('validado', 'anulado') and a.code = '57200000'
     and j.entry_date between date '2026-10-01' and date '2026-12-24')
  union all
  -- quieta: las emitidas hasta el 28/12 (corte fijo); la tanda no toca ninguna
  select 5, 'facturas de QBO emitidas hasta el 28/12/2026 · cuántas · total', (select count(*) || ' · ' || coalesce(sum(i.total), 0) from public.customer_invoice i
    where i.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and i.status = 'emitida' and i.issue_date <= date '2026-12-28')
) x order by o;
