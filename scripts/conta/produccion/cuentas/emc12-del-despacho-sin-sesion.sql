-- scripts/conta/produccion/cuentas/emc12-del-despacho-sin-sesion.sql
--
-- EMC12 (0430) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. Cambia una función; al aplicarse no apunta nada: lo hace el cron después, a los 19.
-- Sin nombres ni N.I.F.: solo cuentas.
with de as materialized (
  select v.id, v.grand_total total, a.estado, a.at
    from public.conta_emitida_a_cliente e
    join public.supplier_invoice v on v.id = e.recibida_id and v.company_id = e.company_id
    left join public.supplier_invoice_auto a on a.invoice_id = v.id
   where e.creado_en < timestamptz '2026-12-28 22:00:00+00' and v.invoice_date >= date '2026-10-01' and not public._conta_303_estimacion(v.company_id)
)
select clave, valor from (
  -- quieta: corte fijo por el día en que se enlazaron
  select 1 o, 'Del despacho a sociedades, desde el 01/10' clave, count(*)::text || ' · ' || coalesce(sum(total), 0)::text valor from de
  union all
  -- quieta: corte fijo, la hora en que se midió
  select 2, 'De ellas, apuntadas solas antes de la tanda', count(*)::text from de where estado = 'apuntada' and at < timestamptz '2026-12-28 23:20:00+00'
) x order by o, clave;
