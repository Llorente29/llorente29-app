-- scripts/conta/produccion/cuentas/anu1a-390.sql
--
-- ANU1a (2300) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 2300 añade cuatro funciones, una tabla (conta_impuesto_corte), un disparador en tax_return y los tipos de ERP10 de las
-- recibidas de 2025 de la autónoma. Ningún 303 ni 390 se mueve: los calculados quedan como están.
select clave, valor from (
  select 1 o, 'cuenta ' || t.account_id || ' · 303 guardados' clave, count(*)::text valor
    from public.tax_return t where t.form_code = '303' group by t.account_id           -- quieta: solo la cambian los botones del 303
  union all
  select 2, 'cuenta ' || t.account_id || ' · 390 guardados', count(*)::text
    from public.tax_return t where t.form_code = '390' group by t.account_id           -- quieta: nadie ha calculado un 390
  union all
  select 3, 'cuenta ' || b.account_id || ' · casillas de 303', count(*)::text
    from public.tax_return_box b join public.tax_return t on t.id = b.tax_return_id -- quieta: solo la cambian los botones del 303 de una persona
   where t.form_code = '303' group by b.account_id
  union all
  select 4, 'cuenta ' || k.account_id || ' · tipos de ERP10 de 2025', count(*)::text
    from public.conta_estimacion_erp10_tipo k -- quieta: la tanda solo añade filas de 2025 y nadie más las escribe
   where k.ejercicio = 2025 group by k.account_id
  union all
  select 5, 'todas las cuentas · funciones ' || p.proname, count(*)::text from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname in ('conta_libro_apuntes_anio', '_conta_390_lineas', 'conta_impuesto_390_casillas', 'conta_impuesto_390_calcular',
                                                                      'conta_impuesto_303_apuntes', 'conta_impuesto_303_calcular', 'conta_impuesto_303_desde_libro')
   group by p.proname
) t order by o, clave;
