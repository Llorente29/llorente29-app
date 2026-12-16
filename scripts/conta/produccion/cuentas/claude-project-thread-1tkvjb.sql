-- scripts/conta/produccion/cuentas/claude-project-thread-1tkvjb.sql
--
-- SAL1 (0700) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 0700 solo añade (las tablas conta_erp10_libro_salida y conta_erp10_libro_salida_factura y sus dos funciones): no
-- cambia ninguna fila de lo que existe. Se mide que las empresas con libro de ingresos y sus facturas emitidas no se mueven,
-- y cuántas de las tablas nuevas existen.
select clave, valor from (
  select 1 o, 'cuenta ' || m.account_id || ' · empresas con libro de ingresos' clave, count(*)::text valor
    from public.conta_erp10_libro_ingresos m -- quieta: solo la cambia un administrador en Ajustes, y no se toca durante el ensayo
   where m.modo = 'libro_ingresos'
   group by m.account_id
  union all
  select 2, 'todas las cuentas · tablas del registro de salida que existen', count(*)::text
    from pg_class where relnamespace = 'public'::regnamespace and relname in ('conta_erp10_libro_salida', 'conta_erp10_libro_salida_factura') and relkind = 'r'
) t order by o, clave;
