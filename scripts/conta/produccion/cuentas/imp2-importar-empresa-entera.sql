-- scripts/conta/produccion/cuentas/imp2-importar-empresa-entera.sql
--
-- IMP2 · «Importación empresa» trae la empresa entera · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La 2015 amplía un
-- CHECK (conta_estimacion_erp10.tipo) y añade una tabla y tres funciones: ninguna escribe filas. Se mide que no se mueve nada
-- de lo que ya hay: lo traído de ERP10 (REC1), las actividades y los otros ingresos y gastos. Una fila con todas las cuentas
-- juntas (huella de tabla entera, regla 9) y una por cuenta. Con el corte de las 20:15 del 13/12 (W06).
select clave, valor from (
  select 0 o, null::uuid account_id, 'todas las cuentas · lo traído de ERP10: filas · huella' clave,
         count(*) || ' · ' || coalesce(left(md5(string_agg(concat_ws('|', k.id, k.account_id, k.company_id, k.tipo, k.ejercicio, k.actividad, k.numero, k.documento_id, k.como), ';' order by k.id)), 12), 'ninguna') valor
    from public.conta_estimacion_erp10 k where k.traida_en < timestamptz '2026-12-13 20:15:00+01'
  union all
  select 0, null, 'todas las cuentas · actividades: filas · huella',
         count(*) || ' · ' || coalesce(left(md5(string_agg(concat_ws('|', a.id, a.company_id, a.iae_code, a.erp10_number, a.is_main, a.ended_on), ';' order by a.id)), 12), 'ninguna')
    from public.company_activity a where a.created_at < timestamptz '2026-12-13 20:15:00+01'
  union all
  select 0, null, 'todas las cuentas · otros ingresos y gastos: filas',
         count(*)::text from public.conta_otro_movimiento m where m.creado_en < timestamptz '2026-12-13 20:15:00+01'
  union all
  select 1, k.account_id, 'cuenta ' || k.account_id || ' · lo traído de ERP10 por tipo', string_agg(k.tipo || ' ' || k.n, ', ' order by k.tipo)
    from (select account_id, tipo, count(*) n from public.conta_estimacion_erp10 where traida_en < timestamptz '2026-12-13 20:15:00+01' group by 1, 2) k
   group by k.account_id
) t order by o, account_id, clave;
