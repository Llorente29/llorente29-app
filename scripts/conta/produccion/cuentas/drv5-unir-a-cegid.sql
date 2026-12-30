-- scripts/conta/produccion/cuentas/drv5-unir-a-cegid.sql
--
-- DRV5 · La compra que ya está en Cegid se une a su papel (20261230T1500) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La sociedad 677 de Cegid.
with e as (select '65a9ee53-cfea-4df8-84dc-8d92ebcb2b08'::uuid id)
select clave, valor from (
  -- quieta: solo lo que une esta tanda (por su clase); de 0 a 12
  select 1 o, 'unidas a su asiento de Cegid' clave, (select count(*)::text from public.document_activity a, e where a.company_id = e.id and a.action = 'descartada' and a.detail ->> 'clase' = 'unida_a_cegid') valor
  union all
  -- quieta: corte fijo por el día en que entraron; de 10 a 22
  select 2, 'traídas de Cegid con papel', (select count(*)::text from public.supplier_invoice i, e where i.company_id = e.id and i.source = 'traida' and i.raw_document_url is not null and i.created_at < timestamptz '2026-12-30 11:00:00+00')
  union all
  -- quieta: corte fijo por el día en que entraron; la tanda no cambia ningún importe
  select 3, 'compras contabilizadas · cuántas · céntimos', (select count(*) || ' · ' || coalesce(round(sum(i.grand_total) * 100), 0)::bigint from public.supplier_invoice i, e
    where i.company_id = e.id and i.source = 'traida' and i.status in ('aprobada', 'pagada') and i.created_at < timestamptz '2026-12-30 11:00:00+00')
  union all
  -- quieta: corte fijo por el día en que se crearon; la tanda no toca el libro
  select 4, 'libro · líneas · debe en céntimos', (select count(*) || ' · ' || coalesce(round(sum(l.debit) * 100), 0)::bigint from public.journal_line l join public.journal_entry j on j.id = l.entry_id, e
    where j.company_id = e.id and j.created_at < timestamptz '2026-12-30 11:00:00+00')
) x order by o;
