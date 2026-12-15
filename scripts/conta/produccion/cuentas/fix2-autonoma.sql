-- scripts/conta/produccion/cuentas/fix2-autonoma.sql
--
-- FIX2 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La 2245 añade una columna, una tabla y dos funciones y cambia la
-- de las actividades (no escribe filas); la 2250 solo escribe la columna nueva (erp10_epigrafe) de las actividades traídas de
-- ERP10 con epígrafe del catálogo. Se mide que no se mueve nada más: las actividades (sin la columna nueva), el personal y los
-- meses de las actividades traídos de ERP10. Y cuántas actividades traídas de ERP10 hay con epígrafe del catálogo (las que
-- toca la 2250: 1 el 14/12). Huella de tabla entera (regla 9: todas las cuentas juntas, dicho). Corte: 14/12 22:30.
select clave, valor from (
  select 0 o, 'todas las cuentas · actividades (sin el epígrafe de ERP10): filas · huella' clave,
         count(*) || ' · ' || coalesce(left(md5(string_agg(concat_ws('|', a.id, a.company_id, a.kind, a.iae_code, a.description, a.started_on, a.ended_on, a.is_main, a.erp10_number, a.income_group, a.expense_group), ';' order by a.id)), 12), 'ninguna') valor
    from public.company_activity a where a.created_at < timestamptz '2026-12-14 22:30:00+01'
  union all
  select 1, 'todas las cuentas · actividades traídas de ERP10 con epígrafe del catálogo (las de la 2250)',
         count(*)::text
    from public.company_activity a join public.iae_heading h on h.code = a.iae_code
   where a.erp10_number is not null and h.level = 'epigrafe' and a.created_at < timestamptz '2026-12-14 22:30:00+01'
  union all
  select 2, 'todas las cuentas · personal traído de ERP10 (018): filas · huella',
         count(*) || ' · ' || coalesce(left(md5(string_agg(concat_ws('|', p.id, p.actividad_id, p.ejercicio, p.mes, p.linea, p.sueldo, p.seguridad_social), ';' order by p.id)), 12), 'ninguna')
    from public.conta_estimacion_personal p where p.creado_en < timestamptz '2026-12-14 22:30:00+01'
  union all
  select 3, 'todas las cuentas · meses de cada actividad (092): filas · huella',
         count(*) || ' · ' || coalesce(left(md5(string_agg(concat_ws('|', m.id, m.actividad_id, m.ejercicio, m.meses), ';' order by m.id)), 12), 'ninguna')
    from public.conta_estimacion_actividad_meses m where m.creado_en < timestamptz '2026-12-14 22:30:00+01'
) t order by o, clave;
