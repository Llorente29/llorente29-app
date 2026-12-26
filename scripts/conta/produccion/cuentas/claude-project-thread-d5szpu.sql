-- scripts/conta/produccion/cuentas/claude-project-thread-d5szpu.sql
--
-- SOC4 · La 717, la 1407 y la 1476 antes y después: asientos, saldos, libro de I.V.A. y las facturas que ya tenían. SOLO LEE. Con corte de fecha (sus altas acabaron el
-- 26/12 antes de las 11:10 UTC), para que lo que entra solo no pare el ensayo.
with e as materialized (select s.company_id c, s.codigo from public.conta_alta_sociedad s where s.codigo in ('717', '1407', '1476') and s.estado = 'dentro'),
j as materialized (select j.id, j.hash, e.codigo from public.journal_entry j join e on e.c = j.company_id where j.created_at < timestamptz '2026-12-26 11:10:00+00')
select clave, valor from (
  select codigo || ' 1' o, 'asientos de la ' || codigo || ' y la huella de su cadena' clave, count(*) || ' · ' || md5(string_agg(j.id || coalesce(j.hash, ''), ',' order by j.id)) valor from j group by codigo
  union all select j.codigo || ' 2', 'su debe y su haber', sum(l.debit) || ' · ' || sum(l.credit) from public.journal_line l join j on j.id = l.entry_id where l.created_at < timestamptz '2026-12-26 11:10:00+00' group by j.codigo
  union all select j.codigo || ' 3', 'su libro de I.V.A.', count(*) || ' · ' || sum(b.tax_base) || ' · ' || sum(b.tax_amount) from public.vat_book_entry b join j on j.id = b.entry_id where b.created_at < timestamptz '2026-12-26 11:10:00+00' group by j.codigo
  union all select e.codigo || ' 4', 'las emitidas que ya tenía', count(*) || ' · ' || sum(i.total) from public.customer_invoice i join e on e.c = i.company_id where i.created_at < timestamptz '2026-12-26 11:10:00+00' group by e.codigo
  union all select e.codigo || ' 5', 'las recibidas que ya tenía', count(*) || ' · ' || sum(i.grand_total) from public.supplier_invoice i join e on e.c = i.company_id where i.created_at < timestamptz '2026-12-26 11:10:00+00' group by e.codigo
) t order by o;
