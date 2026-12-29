-- scripts/conta/produccion/cuentas/vex3-ventas-de-fuera-4t.sql
--
-- VEX3 (1000 y 1010) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. Sin nombres ni N.I.F.: solo cuentas.
-- Tienen que cambiar las tres casillas y las facturas de la 955 (+1); los asientos, los saldos, la cuota y lo anterior al 01/10/2026, no.
-- Solo lo de los asientos que ya estaban el 29/12 a las 14:00 (los 13 de la tanda, entre ellos): lo que entre mientras tanto por la traída de cada día no cuenta.
with c(id, codigo) as (values ('7bdb5c53-ed23-4a54-9a8c-717705042a55'::uuid, '1441'), ('981eeb5f-6bd4-4546-b69d-5b94267128c0', '1006'), ('a84e17f9-8d06-4ef8-a54e-f8e73bc71c24', '955'), ('838663cb-56a1-4373-a377-100eda2084bb', '1489')),
v as (select c.codigo, b.* from c join public.vat_book_entry b on b.company_id = c.id and b.book = 'issued' and b.voided_at is null
        join public.journal_entry j on j.id = b.entry_id and j.created_at < timestamptz '2026-12-29 13:00+00')
select clave, valor from (
  select 1 o, codigo || ' · 4T 2026 · ventas a la casilla 122' clave, coalesce(sum(tax_base) filter (where issue_date >= date '2026-10-01' and qualification = 'S2'), 0)::text valor from v group by codigo
  union all select 2, codigo || ' · 4T 2026 · ventas a la casilla 59', coalesce(sum(tax_base) filter (where issue_date >= date '2026-10-01' and exempt_cause = 'E5'), 0)::text from v group by codigo
  union all select 3, codigo || ' · 4T 2026 · ventas exentas sin casilla', coalesce(sum(tax_base) filter (where issue_date >= date '2026-10-01' and exempt_cause = 'E1'), 0)::text from v group by codigo
  union all select 4, codigo || ' · 4T 2026 · cuota repercutida', coalesce(sum(tax_amount) filter (where issue_date >= date '2026-10-01'), 0)::text from v group by codigo
  union all select 5, codigo || ' · antes del 01/10/2026 · líneas y base del libro de emitidas', count(*) filter (where issue_date < date '2026-10-01') || ' / ' || coalesce(sum(tax_base) filter (where issue_date < date '2026-10-01'), 0) from v group by codigo
  union all select 6, c.codigo || ' · asientos y suma del debe', count(distinct l.entry_id) || ' / ' || sum(l.debit) from c join public.journal_line l on l.company_id = c.id join public.journal_entry j on j.id = l.entry_id and j.created_at < timestamptz '2026-12-29 13:00+00' group by c.codigo
  union all select 7, c.codigo || ' · facturas emitidas con su asiento', count(j.id)::text from c left join public.customer_invoice i on i.company_id = c.id left join public.journal_entry j on j.id = i.entry_id and j.created_at < timestamptz '2026-12-29 13:00+00' group by c.codigo
) t order by o, clave;
