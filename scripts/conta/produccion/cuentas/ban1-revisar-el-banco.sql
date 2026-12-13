-- scripts/conta/produccion/cuentas/ban1-revisar-el-banco.sql
--
-- BAN1 · «Revisar el banco» de los autónomos · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La 1217 añade tres
-- tablas y funciones nuevas, y no escribe ningún dato: se mide que no se mueve nada de lo que ya hay (los movimientos del
-- banco, los libros de estimación y lo casado del plan general) (las tablas nuevas no se cuentan aquí: antes del real no
-- existen, y nada las rellena hasta que alguien abre la pantalla). Siempre una fila con todas las cuentas juntas (huella de
-- tabla entera, regla 9) y una por cuenta.
select clave, valor from (
  select 0 o, null::uuid account_id, 'todas las cuentas · movimientos del banco: filas · huella (id, importe, estado)' clave,
         count(*) || ' · ' || coalesce(left(md5(string_agg(concat_ws('|', b.id, b.amount, b.status), ';' order by b.id)), 12), 'ninguno') valor
    from public.bank_movement b
  union all
  select 0, null, 'todas las cuentas · lo casado del plan general: filas vivas',
         count(*)::text from public.bank_match where status = 'vivo'
  union all
  select 0, null, 'todas las cuentas · otros ingresos / gastos: filas · suma de líneas',
         (select count(*) from public.conta_otro_movimiento) || ' · ' || coalesce((select sum(importe) from public.conta_otro_movimiento_linea), 0)::text
  union all
  select 0, null, 'todas las cuentas · facturas guardadas en los libros: filas · huella',
         count(*) || ' · ' || coalesce(left(md5(string_agg(concat_ws('|', g.id, g.grupo, g.numero, g.cobro_fecha), ';' order by g.id)), 12), 'ninguna')
    from public.conta_estimacion_grupo g
  union all
  select 1, b.account_id, 'cuenta ' || b.account_id || ' · movimientos del banco', count(*)::text
    from public.bank_movement b group by b.account_id
) t order by o, account_id, clave;
