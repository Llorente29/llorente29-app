-- scripts/conta/produccion/cuentas/bie1-bienes-de-inversion.sql
--
-- BIE1 · Bienes de inversión · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La 1730 solo añade cuatro tablas y cinco
-- funciones: no escribe ninguna fila. Se mide que no se mueve nada de lo que ya hay y que toca: las actividades de los
-- autónomos (a las que se atan las fichas), la amortización tecleada del M130 y lo traído de ERP10. Huella de tabla entera
-- (regla 9: con todas las cuentas juntas, dicho). Con el corte de las 17:47 del 14/12 (W06).
select clave, valor from (
  select 0 o, 'todas las cuentas · actividades: filas · huella' clave,
         count(*) || ' · ' || coalesce(left(md5(string_agg(concat_ws('|', a.id, a.company_id, a.erp10_number, a.ended_on), ';' order by a.id)), 12), 'ninguna') valor
    from public.company_activity a where a.created_at < timestamptz '2026-12-14 17:47:00+01'
  union all
  select 0, 'todas las cuentas · amortización tecleada (M130): filas · huella',
         count(*) || ' · ' || coalesce(left(md5(string_agg(concat_ws('|', m.id, m.actividad_id, m.ejercicio, m.importe), ';' order by m.id)), 12), 'ninguna')
    from public.conta_estimacion_amortizacion m where m.cambiado_en < timestamptz '2026-12-14 17:47:00+01'
  union all
  select 0, 'todas las cuentas · lo traído de ERP10: filas · huella',
         count(*) || ' · ' || coalesce(left(md5(string_agg(concat_ws('|', k.id, k.company_id, k.tipo, k.ejercicio, k.actividad, k.numero, k.documento_id), ';' order by k.id)), 12), 'ninguna')
    from public.conta_estimacion_erp10 k where k.traida_en < timestamptz '2026-12-14 17:47:00+01'
) t order by o, clave;
