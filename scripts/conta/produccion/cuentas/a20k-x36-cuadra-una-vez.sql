-- scripts/conta/produccion/cuentas/a20k-x36-cuadra-una-vez.sql
-- A20k (1100) · LO QUE CUENTA LA TANDA. SOLO LEE. La tanda solo cambia una función: lo que cuenta es esa función.
--   1. Huella de _conta_x36_cuadra (cambia con la tanda, y vuelve con la vuelta atrás).

select clave, valor from (
  -- quieta: solo la cambia esta tanda
  select 1 o, 'Huella de _conta_x36_cuadra' clave, md5(pg_get_functiondef('public._conta_x36_cuadra(uuid,date)'::regprocedure)) valor
) q order by o;
