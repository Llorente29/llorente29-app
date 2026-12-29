-- scripts/conta/produccion/cuentas/vex2-cuadre-de-una-sociedad.sql
--
-- VEX2 (0830) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. Cambia el turno de una cola y añade cómo pedir una sociedad; no cuadra nada al aplicarse.
-- Sin nombres ni N.I.F.: solo cuentas.
select clave, valor from (
  -- quieta: corte fijo, noches ya cerradas
  select 1 o, 'Cuadres de noche del 27 y del 28/12' clave, count(*)::text valor from public.conta_erp10_cuadre where origen = 'noche' and noche in (date '2026-12-27', date '2026-12-28')
) x order by o, clave;
