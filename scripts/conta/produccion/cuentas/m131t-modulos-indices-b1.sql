-- scripts/conta/produccion/cuentas/m131t-modulos-indices-b1.sql
--
-- M131T (1800) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1800 añade dos columnas vacías a conta_estimacion_modulos y cambia en caliente conta_estimacion_modulos_guardar (misma firma). No toca filas.
select clave, valor from (
  select 1 o, 'todas las cuentas · filas de datos-base de módulos' clave, count(*)::text valor
    from public.conta_estimacion_modulos m -- quieta: solo la cambia quien teclea datos-base, no durante el ensayo
  union all
  select 2, 'todas las cuentas · funciones conta_estimacion_modulos_guardar', count(*)::text from pg_proc where proname = 'conta_estimacion_modulos_guardar'
) t order by o, clave;
