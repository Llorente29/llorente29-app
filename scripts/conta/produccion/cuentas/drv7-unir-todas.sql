-- scripts/conta/produccion/cuentas/drv7-unir-todas.sql
--
-- DRV7 · Las compras que ya están en Cegid se unen a su papel, en todas las sociedades traídas (20261230T1700) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
with e as (select distinct s.company_id id from public.conta_alta_sociedad s where s.company_id is not null)
select clave, valor from (
  -- quieta: solo lo que une esta tanda y la DRV5 (por su clase); de 12 a unas 122
  select 1 o, 'unidas a su asiento de Cegid' clave, (select count(*)::text from public.document_activity a join e on e.id = a.company_id where a.action = 'descartada' and a.detail ->> 'clase' = 'unida_a_cegid') valor
  union all
  -- quieta: corte fijo por el día en que entraron; la tanda no cambia ningún importe
  select 2, 'compras traídas · cuántas · céntimos', (select count(*) || ' · ' || coalesce(round(sum(i.grand_total) * 100), 0)::bigint from public.supplier_invoice i join e on e.id = i.company_id
    where i.source = 'traida' and i.status in ('aprobada', 'pagada') and i.created_at < timestamptz '2026-12-30 11:00:00+00')
  union all
  -- quieta: corte fijo por el día en que se crearon; la tanda no toca el libro
  select 3, 'libro · líneas · debe en céntimos', (select count(*) || ' · ' || coalesce(round(sum(l.debit) * 100), 0)::bigint from public.journal_line l join public.journal_entry j on j.id = l.entry_id
    join e on e.id = j.company_id where j.created_at < timestamptz '2026-12-30 11:00:00+00')
) x order by o;
