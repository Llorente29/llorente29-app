-- scripts/conta/produccion/cuentas/claude-project-thread-8qqymt.sql
--
-- 8qqymt (1930) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1930 cambia en caliente conta_impagados (misma firma). No toca filas. Se mide que lo devuelto de GoCardless y lo
-- cobrado por otra vía no se mueven durante el ensayo (por cuenta, regla 9, con corte fijo: cuotas hasta el 16/12/2026).
select 'cuenta ' || c.id || ' · cuotas devueltas de GoCardless hasta el 16/12' as clave, count(g.gc_id)::text as valor
  from public.accounts c
  left join public.conta_gc_cobro g on g.account_id = c.id and g.fecha <= date '2026-12-16'
       and g.estado in ('failed', 'charged_back', 'late_failure_settled', 'chargeback_settled', 'customer_approval_denied')
 group by c.id
union all
select 'cuenta ' || c.id || ' · cobrado por otra vía', count(o.gc_id)::text
  from public.accounts c
  left join public.conta_gc_cobro_otra_via o on o.account_id = c.id and o.cuando < timestamptz '2026-12-16 00:00:00+01'
 group by c.id
 order by 1;
