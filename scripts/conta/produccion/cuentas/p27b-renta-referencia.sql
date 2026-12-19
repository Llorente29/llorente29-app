-- scripts/conta/produccion/cuentas/p27b-renta-referencia.sql
--
-- P27b (1600) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1600 añade cinco columnas vacías a conta_estimacion_ejercicio y una función. Ninguna fila se mueve al aplicarla; no se
-- cuentan filas porque la tabla no tiene created_at y la ficha del 130 puede escribir en ella durante el ensayo (el #241).
select clave, valor from (
  select 1 o, 'conta_estimacion_ejercicio · columnas renta_*' clave, count(*)::text valor from information_schema.columns
   where table_schema = 'public' and table_name = 'conta_estimacion_ejercicio' and column_name like 'renta\_%'   -- 0 antes, 5 después
  union all
  select 2, 'conta_estimacion_renta_referencia · funciones', count(*)::text from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname = 'conta_estimacion_renta_referencia'   -- 0 antes, 1 después
) t order by o, clave;
