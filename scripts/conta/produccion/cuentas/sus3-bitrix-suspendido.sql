-- scripts/conta/produccion/cuentas/sus3-bitrix-suspendido.sql
--
-- SUS3 · Reflejar en Bitrix24 al cliente suspendido (1700 y 1701) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La
-- tanda añade dos tablas y funciones y pone un disparador en conta_cliente_suspension: no cambia ninguna fila. Se mide que
-- las suspensiones y su línea de tiempo no se mueven, en toda la base (etiquetado así, regla 9). Corte fijo: lo creado
-- antes del 18/12/2026 a las 17:00 de Madrid.
select clave, valor from (
  select 1 o, 'toda la base (todas las cuentas) · suspensiones vivas' clave, count(*)::text valor
    from public.conta_cliente_suspension where desde_at < timestamptz '2026-12-18 17:00:00+01' and levantada_at is null
  union all
  select 2, 'toda la base (todas las cuentas) · suspensiones levantadas', count(*)::text
    from public.conta_cliente_suspension where desde_at < timestamptz '2026-12-18 17:00:00+01' and levantada_at is not null
  union all
  select 3, 'toda la base (todas las cuentas) · línea de tiempo de suspensiones por tipo: ' || tipo, count(*)::text
    from public.conta_cliente_suspension_evento where cuando < timestamptz '2026-12-18 17:00:00+01' group by tipo
  union all
  select 4, 'toda la base (todas las cuentas) · ajustes de cliente suspendido', count(*)::text
    from public.conta_recobro_suspension_ajuste where cambiado_at < timestamptz '2026-12-18 17:00:00+01'
) t order by o, clave;
