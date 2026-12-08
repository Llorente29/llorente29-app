-- scripts/conta/produccion/cuentas/bancos-deshacer-misma-fecha.sql
--
-- Bancos · deshacer con el contraasiento en la fecha del anulado (0200) · LO QUE CUENTA LA TANDA, antes y después.
-- SOLO LEE. La 0200 solo cambia bank_deshacer: no toca ningún asiento ni casado al aplicarse. Se mide que no se
-- mueven, por cuenta (regla 9): los asientos del banco por estado, los contraasientos de asientos del banco y los
-- casados vivos.
-- Corte fijo: lo creado antes del 09/12/2026 a las 00:00 de Madrid.
select clave, valor from (
  select 1 o, 'cuenta ' || e.account_id || ' · asientos del banco ' || e.status clave, count(*)::text valor
    from public.journal_entry e
   where e.source_type = 'bank' and e.created_at < timestamptz '2026-12-09 00:00:00+01'
   group by e.account_id, e.status
  union all
  select 2, 'cuenta ' || r.account_id || ' · contraasientos de asientos del banco', count(*)::text
    from public.journal_entry r join public.journal_entry o on o.id = r.reverses_entry_id
   where o.source_type = 'bank' and r.created_at < timestamptz '2026-12-09 00:00:00+01'
   group by r.account_id
  union all
  select 3, 'cuenta ' || b.account_id || ' · casados vivos', count(*)::text
    from public.bank_match b
   where b.status = 'vivo' and b.created_at < timestamptz '2026-12-09 00:00:00+01'
   group by b.account_id
) t order by o, clave;
