-- scripts/conta/produccion/cuentas/bancos-quitar-validar-de-la-base.sql
--
-- Bancos sin «Por validar», también en la base (0100) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 0100 solo cambia conta_pendientes (que solo lee): no toca ningún asiento ni movimiento. Se mide que no se mueven,
-- por cuenta (regla 9): los asientos del banco por estado (los propuestos son los que el contador deja de apartar:
-- 0 el 08/12) y los movimientos casados.
-- Corte fijo: lo creado antes del 09/12/2026 a las 00:00 de Madrid.
select clave, valor from (
  select 1 o, 'cuenta ' || e.account_id || ' · asientos del banco ' || e.status clave, count(*)::text valor
    from public.journal_entry e
   where e.source_type = 'bank' and e.created_at < timestamptz '2026-12-09 00:00:00+01'
   group by e.account_id, e.status
  union all
  select 2, 'cuenta ' || m.account_id || ' · movimientos casados', count(*)::text
    from public.bank_movement m
   where m.status = 'casado' and m.created_at < timestamptz '2026-12-09 00:00:00+01'
   group by m.account_id
) t order by o, clave;
