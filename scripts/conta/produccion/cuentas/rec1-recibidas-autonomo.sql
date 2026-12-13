-- scripts/conta/produccion/cuentas/rec1-recibidas-autonomo.sql
--
-- REC1 · Las facturas de compra de un autónomo · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La 1305 añade una tabla,
-- una columna que admite nulos y una función; la 1306 cambia conta_estimacion_guardar con la misma firma. Ninguna escribe
-- filas: se mide que no se mueve nada de lo que ya hay (las facturas guardadas en los libros, sin la columna nueva, y las
-- recibidas de las empresas en estimación). Siempre una fila con todas las cuentas juntas (huella de tabla entera, regla 9)
-- y una por cuenta. Todo con el corte de las 13:05 del 13/12 (lo de antes de escribir la tanda), para que otro proceso que
-- escriba a mitad del ensayo no lo pare (W06).
select clave, valor from (
  select 0 o, null::uuid account_id, 'todas las cuentas · facturas guardadas en los libros: filas · huella (sin la columna del REC1)' clave,
         count(*) || ' · ' || coalesce(left(md5(string_agg(concat_ws('|', g.id, g.account_id, g.company_id, g.documento, g.documento_id, g.actividad_id, g.grupo,
           g.numero, g.cobro_vence, g.cobro_fecha, g.cobro_medio, g.cobro_datos, g.cobro_importe), ';' order by g.id)), 12), 'ninguna') valor
    from public.conta_estimacion_grupo g where g.cambiado_en < timestamptz '2026-12-13 13:05:00+01'
  union all
  select 0, null, 'todas las cuentas · recibidas de empresas en estimación: filas · suma del total',
         count(*) || ' · ' || coalesce(sum(i.grand_total), 0)::text
    from public.supplier_invoice i join public.company_tax_profile p on p.company_id = i.company_id and p.account_id = i.account_id
   where p.tax_regime in ('directa_normal', 'directa_simplificada') and i.created_at < timestamptz '2026-12-13 13:05:00+01'
     -- quieta: el régimen de una empresa no cambia solo; las recibidas, con su corte de fecha
  union all
  select 1, g.account_id, 'cuenta ' || g.account_id || ' · facturas guardadas por documento', string_agg(d || ' ' || n, ', ' order by d)
    from (select account_id, documento d, count(*) n from public.conta_estimacion_grupo where cambiado_en < timestamptz '2026-12-13 13:05:00+01' group by 1, 2) g
   group by g.account_id
) t order by o, account_id, clave;
