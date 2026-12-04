-- scripts/conta/produccion/cuentas/a20n-gc-cliente-por-factura.sql
-- A20n/A20o (1400, 1500) · LO QUE CUENTA LA TANDA. SOLO LEE. Cambia dos funciones y crea una tabla con 4 filas.
select clave, valor from (
  -- quieta: solo la cambia esta tanda
  select 1 o, 'Huella de _conta_gc_asientos_plan' clave,
         md5((select prosrc from pg_proc where oid = 'public._conta_gc_asientos_plan(uuid,date)'::regprocedure)) valor
  union all
  -- quieta: solo la cambia esta tanda
  select 2, 'Huella de conta_gc_asientos_preparar',
         md5((select prosrc from pg_proc where oid = 'public.conta_gc_asientos_preparar(uuid,date,text)'::regprocedure))
  union all
  -- quieta: la tabla es nueva y solo la llena esta tanda
  select 3, 'Devoluciones con su día (conta_gc_devolucion)',
         case when to_regclass('public.conta_gc_devolucion') is null then 'no está'
              else (xpath('/row/n/text()', query_to_xml('select count(*) as n from public.conta_gc_devolucion', false, true, '')))[1]::text end
) q order by o;
