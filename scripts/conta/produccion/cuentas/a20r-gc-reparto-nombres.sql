-- scripts/conta/produccion/cuentas/a20r-gc-reparto-nombres.sql
-- A20r (1800) · LO QUE CUENTA LA TANDA. SOLO LEE. La tanda solo cambia una función: lo que cuenta es esa función.
select clave, valor from (
  -- quieta: solo la cambia esta tanda
  select 1 o, 'Huella de _conta_gc_asientos_plan' clave,
         md5((select prosrc from pg_proc where oid = 'public._conta_gc_asientos_plan(uuid,date)'::regprocedure)) valor
) q order by o;
