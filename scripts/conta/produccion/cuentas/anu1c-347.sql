-- scripts/conta/produccion/cuentas/anu1c-347.sql
--
-- ANU1c (0120) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 0120 añade tres funciones, la columna conta_estimacion_erp10.no347 y cuatro claves de comprobación, y cambia en caliente
-- conta_347_desde_los_libros (nadie la llamaba). Ningún 303, 390 ni 347 se mueve.
select clave, valor from (
  select 1 o, 'cuenta ' || t.account_id || ' · 303 guardados' clave, count(*)::text valor
    from public.tax_return t where t.form_code = '303' group by t.account_id           -- quieta: solo la cambian los botones del 303
  union all
  select 2, 'cuenta ' || t.account_id || ' · 390 guardados', count(*)::text
    from public.tax_return t where t.form_code = '390' group by t.account_id           -- quieta: solo la cambia el botón del 390
  union all
  select 3, 'cuenta ' || t.account_id || ' · 347 guardados', count(*)::text
    from public.tax_return t where t.form_code = '347' group by t.account_id           -- quieta: nadie ha calculado un 347
  union all
  select 4, 'cuenta ' || x.account_id || ' · documentos de ERP10', count(*)::text
    from public.conta_estimacion_erp10 x group by x.account_id                          -- quieta: la columna nueva no mueve filas
  union all
  select 5, 'todas las cuentas · funciones ' || p.proname, count(*)::text from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname in ('conta_347_desde_los_libros', 'conta_libro_apuntes_anio', 'conta_impuesto_390_calcular',
                                                                      'conta_impuesto_303_apuntes', 'conta_impuesto_303_calcular')
   group by p.proname
) t order by o, clave;
