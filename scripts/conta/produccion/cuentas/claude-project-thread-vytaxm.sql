-- scripts/conta/produccion/cuentas/claude-project-thread-vytaxm.sql
--
-- PCF2 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. No crea ni borra cuotas ni precios, solo cambia su ficha: todo tiene que salir igual. De TABLA ENTERA, con corte fijo de fecha.
select clave, valor from (
  select 1 o, 'tabla entera · cuotas de Sumied creadas antes del 31/12/2026' clave, count(*)::text valor from public.conta_linea where created_at < timestamptz '2026-12-31 00:00:00+01'
  union all select 2, 'tabla entera · importes puestos a mano en esas cuotas', coalesce(sum(importe_propio), 0)::text from public.conta_linea where created_at < timestamptz '2026-12-31 00:00:00+01'
  union all select 3, 'tabla entera · precios que empiezan antes del 31/12/2026', count(*)::text || ' · ' || coalesce(sum(importe), 0)::text from public.conta_tarifa where desde < date '2026-12-31'
) t order by o, clave;
