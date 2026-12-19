-- scripts/conta/produccion/cuentas/cuo1-igualar-cuotas.sql
--
-- CUO1 (2300) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 2300 añade una función de persona. Ninguna fila se mueve al aplicarla.
select clave, valor from (
  select 1 o, 'conta_cobro_igualar_cuotas · función (1 = existe)' clave, count(*)::text valor from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname = 'conta_cobro_igualar_cuotas'   -- 0 antes, 1 después
) t order by o, clave;
