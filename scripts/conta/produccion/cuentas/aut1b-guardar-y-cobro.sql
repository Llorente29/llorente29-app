-- scripts/conta/produccion/cuentas/aut1b-guardar-y-cobro.sql
--
-- AUT1b · El número y el cobro de las facturas guardadas · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La 1016 añade
-- columnas que admiten nulos y dos funciones nuevas: se mide que no se mueve nada de lo que ya hay (las facturas guardadas
-- con su grupo y su actividad, y los otros ingresos / gastos con sus líneas), sin las columnas nuevas. Siempre una fila con
-- todas las cuentas juntas (huella de tabla entera, regla 9) y una por cuenta.
select clave, valor from (
  select 0 o, null::uuid account_id, 'todas las cuentas · facturas guardadas: filas · huella (sin las columnas del AUT1b)' clave,
         count(*) || ' · ' || coalesce(left(md5(string_agg(concat_ws('|', g.id, g.account_id, g.company_id, g.documento, g.documento_id, g.actividad_id, g.grupo), ';' order by g.id)), 12), 'ninguna') valor
    from public.conta_estimacion_grupo g where g.cambiado_en < timestamptz '2026-12-13 10:16:00+01'
  union all
  select 0, null, 'todas las cuentas · otros ingresos / gastos: filas · huella (sin las columnas del AUT1b)',
         count(*) || ' · ' || coalesce(left(md5(string_agg(concat_ws('|', m.id, m.company_id, m.tipo, m.ejercicio, m.numero, m.fecha, m.cobro_fecha, m.cobro_medio), ';' order by m.id)), 12), 'ninguna')
    from public.conta_otro_movimiento m where m.creado_en < timestamptz '2026-12-13 10:16:00+01'
  union all
  select 0, null, 'todas las cuentas · líneas de otros: filas · suma',
         count(*) || ' · ' || coalesce(sum(l.importe), 0)::text
    from public.conta_otro_movimiento_linea l join public.conta_otro_movimiento m on m.id = l.movimiento_id where m.creado_en < timestamptz '2026-12-13 10:16:00+01'
  union all
  select 1, g.account_id, 'cuenta ' || g.account_id || ' · facturas guardadas por documento', string_agg(d || ' ' || n, ', ' order by d)
    from (select account_id, documento d, count(*) n from public.conta_estimacion_grupo where cambiado_en < timestamptz '2026-12-13 10:16:00+01' group by 1, 2) g
   group by g.account_id
) t order by o, account_id, clave;
