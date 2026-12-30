-- scripts/conta/produccion/cuentas/qbo-diciembre-claras-lfbg0u.sql
--
-- QBO · las 10 facturas claras de diciembre y las cuatro rectificativas en borrador (20261230T1030). Solo lectura.
select clave, valor from (
  -- quieta: 11 cobros por su clave; de 0 a 11 (en staging, 0)
  select 1 o, 'cobros con su factura, de 11' clave, (select count(*)::text from public.conta_gc_cobro_factura f where f.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
    and f.gc_id in ('mov:a52991b1-d353-4fe9-ac16-650b3002c94a', 'mov:a579fb9e-5c71-450a-82fc-29aea97c499c', 'mov:838d776c-b965-4d7a-8a1b-16c547641b39', 'mov:9b5908dd-16f0-4281-ae3c-e261857fdf4d',
      'mov:748678f1-db46-4ef8-94f1-a85e4843aea6', 'mov:34f74814-7477-4a0e-99de-e158e911394a', 'PM01Y0N99RQ6BV1CFX8JJP4PHB3A', 'PM01Y0QHG6FZFGTMQBFAR6V09AH4', 'PM01Y2TNKJ2E2GW289NVF5XHTZWQ',
      'PM01Y2TNG21P4HS5BA345KJRNKA3', 'PM01Y2TNHVXNAHABB10D1HRVKM16')) valor
  union all
  -- quieta: solo las que hace esta tanda (por su autor); de 0 a 10 · 136090
  select 2, 'facturas de esta tanda · cuántas · céntimos', (select count(*) || ' · ' || coalesce(round(sum(i.total) * 100), 0)::bigint from public.customer_invoice i
    where i.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and i.created_by_name = 'Claude (encargo de Julio, 30/12, diciembre)' and i.doc_type = 'factura' and i.status = 'emitida')
  union all
  -- quieta: cuatro facturas por su id; de 0 a 4 · -38134
  select 3, 'rectificativas de esas cuatro · cuántas · céntimos', (select count(*) || ' · ' || coalesce(round(sum(i.total) * 100), 0)::bigint from public.customer_invoice i
    where i.corrects_id in ('3b966321-725e-47f6-a31d-46f793e395cc', '34246dd7-57e4-46b5-9762-98891395cd2a', '39176620-cfc5-415c-a71c-2e4c3cd8a9db', 'e5b65a60-8687-4903-9c98-29cb7c41dff2'))
  union all
  -- quieta: de las que hace esta tanda; ninguna se envía
  select 4, 'facturas de esta tanda enviadas', (select count(*)::text from public.customer_invoice i
    where i.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and i.created_by_name = 'Claude (encargo de Julio, 30/12, diciembre)' and i.sent_at is not null)
  union all
  -- quieta: el banco de QBO entre dos fechas fijas (cuadrado con el extracto); la tanda no lo toca
  select 5, 'banco de QBO del 01/12 al 24/12, en céntimos', (select coalesce(round(sum(l.debit - l.credit) * 100), 0)::bigint::text from public.journal_line l join public.journal_entry j on j.id = l.entry_id
    join public.company_account a on a.id = l.company_account_id where j.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and j.status in ('validado', 'anulado') and a.code = '57200000'
     and j.entry_date between date '2026-12-01' and date '2026-12-24')
  union all
  -- quieta: las emitidas hasta el 28/12 (corte fijo); la tanda no toca ninguna
  select 6, 'facturas de QBO emitidas hasta el 28/12/2026 · cuántas · total', (select count(*) || ' · ' || coalesce(sum(i.total), 0) from public.customer_invoice i
    where i.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and i.status = 'emitida' and i.issue_date <= date '2026-12-28')
) x order by o;
