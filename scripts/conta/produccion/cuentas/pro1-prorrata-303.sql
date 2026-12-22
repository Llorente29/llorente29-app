-- scripts/conta/produccion/cuentas/pro1-prorrata-303.sql
--
-- PRO1 (1900) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1900 añade una tabla vacía, una columna a conta_estimacion_erp10_tipo (sin tocar filas) y cuatro funciones, y cambia en caliente
-- ocho (misma firma). Las filas del TipoFactura de ERP10, los 303 y 390 y sus casillas no se mueven; cada función sigue siendo una.
select clave, valor from (
  select 1 o, 'cuenta ' || k.account_id || ' · tipos de ERP10 de recibidas' clave, count(*)::text valor
    from public.conta_estimacion_erp10_tipo k -- quieta: solo la escribe «Traer de ERP10» (de noche, el alta en bloque; no durante el ensayo)
   group by k.account_id
  union all
  select 2, 'cuenta ' || t.account_id || ' · ' || t.form_code || ' guardados', count(*)::text
    from public.tax_return t -- quieta: solo la cambian los botones del 303 y del 390 de una persona, no durante el ensayo
   where t.form_code in ('303', '390') group by t.account_id, t.form_code
  union all
  select 3, 'todas las cuentas · empresas con prorrata', count(*)::text
    from public.company_tax_profile p -- quieta: solo la cambia Parametrización, a mano
   where p.vat_prorata
  union all
  select 4, 'todas las cuentas · funciones ' || p.proname, count(*)::text from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname in ('conta_estimacion_traer_erp10', 'conta_impuesto_303_apuntes', 'conta_impuesto_303_cajas', 'conta_impuesto_303_calcular',
     'conta_impuesto_303_desde_libro', '_conta_390_lineas', 'conta_impuesto_390_casillas', 'conta_impuesto_390_fichero')
   group by p.proname
) t order by o, clave;
