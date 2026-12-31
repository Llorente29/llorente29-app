-- scripts/conta/produccion/cuentas/vex4-partes-sin-iva-4t.sql
--
-- VEX4 (20261231T0740) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. Sin nombres ni N.I.F.: solo cuentas.
-- Tienen que cambiar la [122] de la 955 (+680,35) y las exentas de las tres (955 −680,35; 1489 +414,00; 677 −1.133,04); los asientos, los saldos, la cuota y lo anterior al 01/10/2026, no.
-- Solo lo de los asientos que ya estaban el 31/12 a las 7:00 (los cuatro de la tanda, entre ellos): lo que entre mientras tanto por la traída de cada día no cuenta.
with c(id, codigo) as (values ('a84e17f9-8d06-4ef8-a54e-f8e73bc71c24'::uuid, '955'), ('838663cb-56a1-4373-a377-100eda2084bb', '1489'), ('65a9ee53-cfea-4df8-84dc-8d92ebcb2b08', '677')),
-- Una fila por sociedad aunque no tenga nada: en staging no están, y la cuenta tiene que dar sus medidas igual.
v as (select c.codigo, b.* from c left join (public.vat_book_entry b join public.journal_entry j on j.id = b.entry_id and j.created_at < timestamptz '2026-12-31 06:00+00')
        on b.company_id = c.id and b.book = 'issued' and b.voided_at is null)
select clave, valor from (
  select 1 o, codigo || ' · 4T 2026 · ventas a la casilla 122' clave, coalesce(sum(tax_base) filter (where issue_date >= date '2026-10-01' and qualification = 'S2'), 0)::text valor from v group by codigo
  union all select 2, codigo || ' · 4T 2026 · ventas a la casilla 59', coalesce(sum(tax_base) filter (where issue_date >= date '2026-10-01' and exempt_cause = 'E5'), 0)::text from v group by codigo
  union all select 3, codigo || ' · 4T 2026 · ventas exentas sin casilla', coalesce(sum(tax_base) filter (where issue_date >= date '2026-10-01' and exempt_cause = 'E1'), 0)::text from v group by codigo
  union all select 4, codigo || ' · 4T 2026 · base y cuota al 21, 10 y 4 %', coalesce(sum(tax_base) filter (where issue_date >= date '2026-10-01' and qualification = 'S1'), 0) || ' / ' || coalesce(sum(tax_amount) filter (where issue_date >= date '2026-10-01'), 0) from v group by codigo
  union all select 5, codigo || ' · antes del 01/10/2026 · líneas y base del libro de emitidas', count(*) filter (where issue_date < date '2026-10-01') || ' / ' || coalesce(sum(tax_base) filter (where issue_date < date '2026-10-01'), 0) from v group by codigo
  union all select 6, c.codigo || ' · asientos, suma del debe y del haber', count(distinct l.entry_id) || ' / ' || coalesce(sum(l.debit), 0) || ' / ' || coalesce(sum(l.credit), 0) from c left join (public.journal_line l join public.journal_entry j on j.id = l.entry_id and j.created_at < timestamptz '2026-12-31 06:00+00') on l.company_id = c.id group by c.codigo
) t order by o, clave;
