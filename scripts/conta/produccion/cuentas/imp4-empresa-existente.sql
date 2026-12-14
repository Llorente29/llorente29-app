-- scripts/conta/produccion/cuentas/imp4-empresa-existente.sql
--
-- IMP4 · La empresa que ya existe y que entre todo · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La 1619 añade una
-- columna; la 1620 cambia un índice; la 1621 y la 1622 reemplazan tres funciones, añaden una columna y amplían un CHECK:
-- ninguna escribe filas. Se mide que no se mueve nada de lo que ya hay: el registro de importaciones, lo traído de ERP10, las
-- emitidas traídas, las líneas de los otros ingresos y gastos y los contadores de factura. Una fila con todas las cuentas juntas
-- (huella de tabla entera, regla 9) y una por cuenta. Con el corte de las 16:55 del 14/12 (W06).
select clave, valor from (
  select 0 o, null::uuid account_id, 'todas las cuentas · registro de importaciones: filas · huella' clave,
         count(*) || ' · ' || coalesce(left(md5(string_agg(concat_ws('|', r.id, r.account_id, r.company_id, r.codigo, r.estado), ';' order by r.id)), 12), 'ninguna') valor
    from public.conta_erp10_empresa_importada r where r.creado_en < timestamptz '2026-12-14 16:55:00+01'
  union all
  select 0, null, 'todas las cuentas · lo traído de ERP10: filas · huella',
         count(*) || ' · ' || coalesce(left(md5(string_agg(concat_ws('|', k.id, k.company_id, k.tipo, k.ejercicio, k.actividad, k.numero, k.documento_id), ';' order by k.id)), 12), 'ninguna')
    from public.conta_estimacion_erp10 k where k.traida_en < timestamptz '2026-12-14 16:55:00+01'
  union all
  select 0, null, 'todas las cuentas · emitidas traídas de ERP10: filas · huella',
         count(*) || ' · ' || coalesce(left(md5(string_agg(concat_ws('|', e.id, e.company_id, e.grupo, e.base, e.total), ';' order by e.id)), 12), 'ninguna')
    from public.conta_estimacion_emitida e where e.creado_en < timestamptz '2026-12-14 16:55:00+01'
  union all
  select 0, null, 'todas las cuentas · líneas de otros ingresos y gastos: filas · huella',
         count(*) || ' · ' || coalesce(left(md5(string_agg(concat_ws('|', l.id, l.grupo, l.importe), ';' order by l.id)), 12), 'ninguna')
    from public.conta_otro_movimiento_linea l join public.conta_otro_movimiento m on m.id = l.movimiento_id where m.creado_en < timestamptz '2026-12-14 16:55:00+01'
  union all
  select 0, null, 'todas las cuentas · contadores de factura: filas · huella',
         count(*) || ' · ' || coalesce(left(md5(string_agg(concat_ws('|', c.company_id, c.series_code, c.fiscal_year, c.last_number), ';' order by c.company_id, c.series_code, c.fiscal_year)), 12), 'ninguna')
    from public.customer_invoice_counter c
  union all
  select 1, c.account_id, 'cuenta ' || c.account_id || ' · contadores de 2026', string_agg(c.series_code || '=' || c.last_number, ', ' order by c.company_id, c.series_code)
    from public.customer_invoice_counter c where c.fiscal_year = 2026 group by c.account_id
) t order by o, account_id, clave;
