-- scripts/conta/produccion/cuentas/claude-project-thread-5ddmlc.sql
--
-- M131d1 (2045) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 2045 añade cinco columnas a conta_estimacion_modulos y cambia en caliente conta_estimacion_modulos_guardar (misma firma). No toca filas.
-- Se mide, por cuenta (regla 9), las filas de datos-base de módulos (solo las cambia una persona desde la pantalla del 131) y que la función es una sola.
select clave, valor from (
  select 1 o, 'cuenta ' || m.account_id || ' · filas de datos-base de módulos' clave, count(*)::text valor
    from public.conta_estimacion_modulos m -- quieta: solo la cambia quien teclea datos-base, no durante el ensayo
   group by m.account_id
  union all
  select 2, 'todas las cuentas · funciones conta_estimacion_modulos_guardar', count(*)::text from pg_proc where proname = 'conta_estimacion_modulos_guardar'
) t order by o, clave;
