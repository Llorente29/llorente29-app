-- scripts/conta/produccion/cuentas/a20q-cobro-cliente-de-la-factura.sql
-- A20q (1700) · LO QUE CUENTA LA TANDA. SOLO LEE. La tanda solo cambia una función: lo que cuenta es esa función.
select clave, valor from (
  -- quieta: solo la cambia esta tanda
  select 1 o, 'Huella de _conta_x36_cobros_plan' clave,
         md5((select prosrc from pg_proc where oid = 'public._conta_x36_cobros_plan(uuid,date)'::regprocedure)) valor
) q order by o;
