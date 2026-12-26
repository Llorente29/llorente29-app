-- scripts/conta/produccion/cuentas/claude-project-thread-d5szpu.sql
--
-- SOC4 · La 1476 antes y después: asientos, saldos, libro de I.V.A. y las emitidas que ya tenía. SOLO LEE. Con corte de fecha (su alta acabó el 26/12 a las 10:57 UTC), para que lo que entra solo no pare el ensayo.
with e as materialized (select s.company_id c from public.conta_alta_sociedad s where s.codigo = '1476' and s.estado = 'dentro'),
j as materialized (select j.id, j.hash from public.journal_entry j join e on e.c = j.company_id where j.created_at < timestamptz '2026-12-26 11:00:00+00')
select clave, valor from (
  select 1 o, 'asientos y la huella de su cadena' clave, count(*) || ' · ' || md5(string_agg(j.id || coalesce(j.hash, ''), ',' order by j.id)) valor from j
  union all select 2, 'su debe y su haber', sum(l.debit) || ' · ' || sum(l.credit) from public.journal_line l join j on j.id = l.entry_id
  union all select 3, 'su libro de I.V.A.', count(*) || ' · ' || sum(b.tax_base) || ' · ' || sum(b.tax_amount) from public.vat_book_entry b join j on j.id = b.entry_id
  union all select 4, 'las emitidas que ya tenía', count(*) || ' · ' || sum(i.total) from public.customer_invoice i join e on e.c = i.company_id where i.created_at < timestamptz '2026-12-26 11:00:00+00'
) t order by o;
