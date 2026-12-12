-- scripts/conta/produccion/cuentas/a20p-gc-reparto.sql
-- A20p (1600) · LO QUE CUENTA LA TANDA. SOLO LEE. La tanda solo cambia dos funciones: lo que cuenta son ellas.
select clave, valor from (
  -- quieta: solo la cambia esta tanda
  select 1 o, 'Huella de _conta_gc_asientos_plan' clave,
         md5((select prosrc from pg_proc where oid = 'public._conta_gc_asientos_plan(uuid,date)'::regprocedure)) valor
  union all
  -- quieta: solo la cambia esta tanda
  select 2, 'Huella de conta_gc_asientos_preparar',
         md5((select prosrc from pg_proc where oid = 'public.conta_gc_asientos_preparar(uuid,date,text)'::regprocedure))
) q order by o;
