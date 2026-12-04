-- scripts/conta/produccion/cuentas/a20l-gc-preparar-sin-factura.sql
-- A20l (1200) · LO QUE CUENTA LA TANDA. SOLO LEE. La tanda solo cambia una función: lo que cuenta es esa función.
select clave, valor from (
  -- quieta: solo la cambia esta tanda
  select 1 o, 'Huella de conta_gc_asientos_preparar' clave,
         md5((select prosrc from pg_proc where oid = 'public.conta_gc_asientos_preparar(uuid,date,text)'::regprocedure)) valor
) q order by o;
