-- scripts/conta/produccion/cuentas/claude-project-thread-dpboid.sql
--
-- BANCOS · Un movimiento enlazado con varios asientos, y los 12 cobros de QBO (20261225T1400 y T1410) · LO QUE CUENTA LA TANDA, antes, en el ensayo y después.
-- SOLO LEE. Solo números (T11). En staging, que no tiene la empresa, todo a 0.
with e as (select '58e574ec-012a-4483-9f5b-3501cc023ba4'::uuid id),
-- quieta: los cobros del 01/11 al 24/12/2026 que ya están en el libro en varios asientos; solo cambian con esta tanda o si una persona los toca en Bancos.
-- (Los asientos validados y sin enlazar del mismo día que tocan el banco y UNA cuenta más, juntos por esa cuenta: lo de bank_asientos_juntos, escrito aquí porque antes de la tanda no existe.)
sueltos as (
  select j.id, t.id banco, j.entry_date, sum(l.debit - l.credit) filter (where l.company_account_id = k.company_account_id) importe,
         count(distinct l.company_account_id) filter (where l.company_account_id <> k.company_account_id) otras,
         min(l.company_account_id::text) filter (where l.company_account_id <> k.company_account_id) cuenta
    from e join public.treasury_account t on t.company_id = e.id
    join public.company_account_link k on k.entity = 'bank_account' and k.entity_id = t.id::text and k.role = 'principal'
    join public.journal_entry j on j.company_id = e.id and j.status = 'validado' and j.series <> 9 and j.source_type not in ('bank', 'opening', 'closing', 'migrated', 'reversal')
                               and j.entry_date between date '2026-11-01' and date '2026-12-24'
    join public.journal_line l on l.entry_id = j.id
   where exists (select 1 from public.journal_line b where b.entry_id = j.id and b.company_account_id = k.company_account_id)
     and not exists (select 1 from public.bank_match b where b.journal_entry_id = j.id and b.status = 'vivo')
   group by j.id, t.id),
grupos as (select banco, entry_date, sum(importe) importe, count(*) asientos from sueltos where importe > 0 and otras = 1 group by banco, entry_date, cuenta having count(*) > 1),
faltan as (select b.id, b.amount, g.asientos from grupos g join public.bank_movement b on b.treasury_account_id = g.banco and b.op_date = g.entry_date and b.amount = g.importe and b.status in ('por_aclarar', 'propuesto'))
select clave, valor from (
  select 1 o, 'cobros sin conciliar que ya están en varios asientos' clave, count(*)::text valor from faltan
  union all select 2, 'su importe', coalesce(sum(amount), 0)::numeric(14, 2)::text from faltan
  union all select 3, 'sus asientos sin enlazar', coalesce(sum(asientos), 0)::text from faltan
  -- quieta: lo que ya estaba conciliado antes de esta tanda (corte fijo: 25/12/2026 a las 13:00 de Madrid) sigue igual, con el mismo asiento y el mismo importe.
  union all select 4, 'conciliados de antes en QBO · cuántos · suma', count(*)::text || ' · ' || coalesce(sum(m.amount), 0)::text from e join public.bank_match m on m.company_id = e.id and m.status = 'vivo' and m.created_at < timestamptz '2026-12-25 13:00:00+01'
  -- quieta: los asientos apuntados antes de ese corte (los de esos cobros, entre ellos).
  union all select 5, 'asientos de QBO validados antes del 25/12 a las 13:00 · cuántos', count(*)::text from e join public.journal_entry j on j.company_id = e.id and j.status = 'validado' and j.created_at < timestamptz '2026-12-25 13:00:00+01'
) x order by o;
