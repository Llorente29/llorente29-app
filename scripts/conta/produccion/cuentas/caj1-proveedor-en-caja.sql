-- scripts/conta/produccion/cuentas/caj1-proveedor-en-caja.sql
--
-- CAJ1 (0010) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 0010 añade una columna a conta_estimacion_erp10_tipo (sin tocar filas) y cuatro funciones, y cambia en caliente siete (misma firma).
-- Las filas del TipoFactura de ERP10, los 303 y 390 y sus casillas no se mueven; cada función sigue siendo una.
select clave, valor from (
  select 1 o, 'cuenta ' || k.account_id || ' · tipos de ERP10 de recibidas' clave, count(*)::text valor
    from public.conta_estimacion_erp10_tipo k -- quieta: solo la escribe «Traer de ERP10» (de noche, el alta en bloque; no durante el ensayo)
   group by k.account_id
  union all
  select 2, 'cuenta ' || t.account_id || ' · ' || t.form_code || ' guardados', count(*)::text
    from public.tax_return t -- quieta: solo la cambian los botones del 303 y del 390 de una persona, no durante el ensayo
   where t.form_code in ('303', '390') group by t.account_id, t.form_code
  union all
  select 4, 'todas las cuentas · funciones ' || p.proname, count(*)::text from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname in ('conta_estimacion_traer_erp10', 'conta_impuesto_303_apuntes', 'conta_impuesto_303_calcular',
     'conta_impuesto_303_desde_libro', '_conta_303_libro_por_casilla', '_conta_390_lineas', 'conta_impuesto_390_casillas')
   group by p.proname
) t order by o, clave;
