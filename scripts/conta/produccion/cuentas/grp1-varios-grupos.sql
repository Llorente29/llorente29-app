-- scripts/conta/produccion/cuentas/grp1-varios-grupos.sql
--
-- GRP1 · Varios grupos por factura · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La 0850 añade una tabla y tres
-- funciones; la 0851 dos disparadores, reemplaza las dos funciones de traer de ERP10 y da a cada factura ya guardada su
-- primera línea (en la tabla nueva). Se mide que no se mueve nada de lo que ya hay: lo guardado en los libros, las emitidas
-- traídas, lo traído de ERP10 y las líneas de los otros ingresos y gastos. Una fila con todas las cuentas juntas (huella de
-- tabla entera, regla 9) y una por cuenta. Con el corte de las 08:50 del 14/12 (W06).
select clave, valor from (
  select 0 o, null::uuid account_id, 'todas las cuentas · facturas guardadas en los libros: filas · huella' clave,
         count(*) || ' · ' || coalesce(left(md5(string_agg(concat_ws('|', g.id, g.account_id, g.company_id, g.documento, g.documento_id, g.grupo, g.numero), ';' order by g.id)), 12), 'ninguna') valor
    from public.conta_estimacion_grupo g where g.cambiado_en < timestamptz '2026-12-14 08:50:00+01'
  union all
  select 0, null, 'todas las cuentas · emitidas traídas de ERP10: filas · huella',
         count(*) || ' · ' || coalesce(left(md5(string_agg(concat_ws('|', e.id, e.company_id, e.grupo, e.base, e.total), ';' order by e.id)), 12), 'ninguna')
    from public.conta_estimacion_emitida e where e.creado_en < timestamptz '2026-12-14 08:50:00+01'
  union all
  select 0, null, 'todas las cuentas · lo traído de ERP10: filas',
         count(*)::text from public.conta_estimacion_erp10 k where k.traida_en < timestamptz '2026-12-14 08:50:00+01'
  union all
  select 0, null, 'todas las cuentas · líneas de otros ingresos y gastos: filas · huella',
         count(*) || ' · ' || coalesce(left(md5(string_agg(concat_ws('|', l.id, l.grupo, l.importe), ';' order by l.id)), 12), 'ninguna')
    from public.conta_otro_movimiento_linea l join public.conta_otro_movimiento m on m.id = l.movimiento_id where m.creado_en < timestamptz '2026-12-14 08:50:00+01'
  union all
  select 1, g.account_id, 'cuenta ' || g.account_id || ' · facturas guardadas por documento', string_agg(g.documento || ' ' || g.n, ', ' order by g.documento)
    from (select account_id, documento, count(*) n from public.conta_estimacion_grupo where cambiado_en < timestamptz '2026-12-14 08:50:00+01' group by 1, 2) g
   group by g.account_id
) t order by o, account_id, clave;
