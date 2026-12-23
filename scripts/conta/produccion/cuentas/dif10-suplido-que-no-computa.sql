-- scripts/conta/produccion/cuentas/dif10-suplido-que-no-computa.sql
--
-- DIF10 (2200 y 2210) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 2200 añade una columna a las emitidas traídas (falsa en todas) y la 2210 cambia en caliente una función (misma firma). Ninguna factura se mueve.
select clave, valor from (
  select 1 o, 'todas las cuentas · emitidas con un suplido que no computa' clave, count(*)::text valor
    from public.conta_estimacion_emitida e -- quieta: solo la marca la función de esta tanda, y nadie la llama con esa marca hasta fusionar
   where coalesce((to_jsonb(e)->>'suplido_no_computa')::boolean, false)
  union all
  select 2, 'todas las cuentas · funciones conta_estimacion_traer_erp10_ingresos', count(*)::text from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname = 'conta_estimacion_traer_erp10_ingresos'
) t order by o, clave;
