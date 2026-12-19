-- scripts/conta/produccion/cuentas/p27b-renta-referencia.sql
--
-- P27b (1600) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1600 añade cinco columnas vacías a conta_estimacion_ejercicio y una función. Ninguna fila se mueve al aplicarla.
select clave, valor from (
  select 1 o, 'conta_estimacion_ejercicio · filas' clave, count(*)::text valor from public.conta_estimacion_ejercicio   -- igual antes y después
  union all
  select 2, 'conta_estimacion_ejercicio · columnas renta_*', count(*)::text from information_schema.columns
   where table_schema = 'public' and table_name = 'conta_estimacion_ejercicio' and column_name like 'renta\_%'   -- 0 antes, 5 después
  union all
  select 3, 'conta_estimacion_renta_referencia · funciones', count(*)::text from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname = 'conta_estimacion_renta_referencia'   -- 0 antes, 1 después
  union all
  select 4, 'conta_estimacion_ejercicio · rendimiento_anterior puestos', count(rendimiento_anterior)::text from public.conta_estimacion_ejercicio   -- igual antes y después
) t order by o, clave;
