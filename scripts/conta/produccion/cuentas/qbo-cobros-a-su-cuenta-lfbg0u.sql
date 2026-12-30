-- scripts/conta/produccion/cuentas/qbo-cobros-a-su-cuenta-lfbg0u.sql
--
-- QBO · cinco facturas más de lo cobrado en diciembre, tres cobros a su cuenta y el recibo del 22/10 (20261230T1300). Solo lectura.
select clave, valor from (
  -- quieta: solo las que hace esta tanda (por su autor); de 0 a 5 · 30903
  select 1 o, 'facturas de esta tanda · cuántas · céntimos' clave, (select count(*) || ' · ' || coalesce(round(sum(i.total) * 100), 0)::bigint from public.customer_invoice i
    where i.company_id in ('58e574ec-012a-4483-9f5b-3501cc023ba4', 'dc43e21d-2992-4eb3-a378-c867f86d6644') and i.created_by_name = 'Claude (encargo de Julio, 30/12, cada cobro a su cuenta)' and i.status = 'emitida') valor
  union all
  -- quieta: de las que hace esta tanda; ninguna se envía
  select 2, 'facturas de esta tanda enviadas', (select count(*)::text from public.customer_invoice i
    where i.company_id in ('58e574ec-012a-4483-9f5b-3501cc023ba4', 'dc43e21d-2992-4eb3-a378-c867f86d6644') and i.created_by_name = 'Claude (encargo de Julio, 30/12, cada cobro a su cuenta)' and i.sent_at is not null)
  union all
  -- quieta: tres rectificativas por su id; de 0 a -16925
  select 3, 'saldado de las 2026/2/42, 43 y 44, en céntimos', (select coalesce(round(sum(p.amount) * 100), 0)::bigint::text from public.customer_invoice_payment p
    where p.invoice_id in ('34fd1bdc-429b-47bb-8a9c-da534c14388f', '1e564f62-2968-4ccd-b856-e4316b6078c4', '178dfef4-67a9-4cdc-ad8f-b52ab75cf6af'))
  union all
  -- quieta: un recibo por su id; de 0 a 21209
  select 4, 'recibo del 22/10 apuntado, en céntimos', (select coalesce(round(sum(p.amount) * 100), 0)::bigint::text from public.customer_invoice_payment p where p.invoice_id = '8429c830-d657-4dfa-a91e-e6cfca95fe80')
  union all
  -- quieta: el banco de QBO entre dos fechas fijas (cuadrado con el extracto); la tanda no lo toca
  select 5, 'banco de QBO del 01/10 al 24/12, en céntimos', (select coalesce(round(sum(l.debit - l.credit) * 100), 0)::bigint::text from public.journal_line l join public.journal_entry j on j.id = l.entry_id
    join public.company_account a on a.id = l.company_account_id where j.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and j.status in ('validado', 'anulado') and a.code = '57200000'
     and j.entry_date between date '2026-10-01' and date '2026-12-24')
  union all
  -- quieta: las emitidas hasta el 28/12 (corte fijo); la tanda no toca ninguna
  select 6, 'facturas de QBO emitidas hasta el 28/12/2026 · cuántas · total', (select count(*) || ' · ' || coalesce(sum(i.total), 0) from public.customer_invoice i
    where i.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and i.status = 'emitida' and i.issue_date <= date '2026-12-28')
) x order by o;
