-- scripts/conta/produccion/cuentas/a20s-salida-rapida.sql
-- A20s (1900) · LO QUE CUENTA LA TANDA. SOLO LEE. La tanda solo cambia una función: lo que cuenta es esa función.
select clave, valor from (
  -- quieta: solo la cambia esta tanda
  select 1 o, 'Huella de conta_erp10_por_salir' clave,
         md5((select prosrc from pg_proc where oid = 'public.conta_erp10_por_salir(uuid,date)'::regprocedure)) valor
) q order by o;
