-- scripts/conta/produccion/cuentas/ban1-revisar-el-banco.sql
--
-- BAN1 · «Revisar el banco» de los autónomos · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La 1217 añade tres
-- tablas y funciones nuevas, y no escribe ningún dato: se mide que no se mueve nada de lo que ya hay (los movimientos del
-- banco, los libros de estimación y lo casado del plan general), con un corte de fecha fijo para que lo que otro proceso
-- escriba a mitad del ensayo no lo pare (el #241). Las tablas nuevas no se cuentan aquí: antes del real no existen, y nada
-- las rellena hasta que alguien abre la pantalla. Del movimiento se mide id e importe, no su estado: el agente de
-- conciliación del plan general lo cambia solo. Siempre una fila con todas las cuentas juntas (huella de tabla entera,
-- regla 9) y una por cuenta.
select clave, valor from (
  select 0 o, null::uuid account_id, 'todas las cuentas · movimientos del banco: filas · huella (id, importe)' clave,
         count(*) || ' · ' || coalesce(left(md5(string_agg(concat_ws('|', b.id, b.amount), ';' order by b.id)), 12), 'ninguno') valor
    from public.bank_movement b where b.created_at < timestamptz '2026-12-13 12:17:00+01'
  union all
  select 0, null, 'todas las cuentas · lo casado del plan general: filas',
         count(*)::text from public.bank_match where created_at < timestamptz '2026-12-13 12:17:00+01'
  union all
  select 0, null, 'todas las cuentas · otros ingresos / gastos: filas · suma de líneas',
         count(distinct m.id) || ' · ' || coalesce(sum(l.importe), 0)::text
    from public.conta_otro_movimiento m left join public.conta_otro_movimiento_linea l on l.movimiento_id = m.id
   where m.creado_en < timestamptz '2026-12-13 12:17:00+01'
  union all
  select 0, null, 'todas las cuentas · facturas guardadas en los libros: filas · huella',
         count(*) || ' · ' || coalesce(left(md5(string_agg(concat_ws('|', g.id, g.grupo, g.numero, g.cobro_fecha), ';' order by g.id)), 12), 'ninguna')
    from public.conta_estimacion_grupo g where g.cambiado_en < timestamptz '2026-12-13 12:17:00+01'
  union all
  select 1, b.account_id, 'cuenta ' || b.account_id || ' · movimientos del banco', count(*)::text
    from public.bank_movement b where b.created_at < timestamptz '2026-12-13 12:17:00+01' group by b.account_id
) t order by o, account_id, clave;
