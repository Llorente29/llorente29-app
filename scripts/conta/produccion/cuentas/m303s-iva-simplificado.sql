-- scripts/conta/produccion/cuentas/m303s-iva-simplificado.sql
--
-- M303S (1400) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1400 añade dos columnas a conta_estimacion_modulos (a 0) y cuatro funciones, cambia en caliente nueve (misma firma) y amplía la lista de
-- claves de tax_return_check. Los datos-base, los 303 y sus casillas no se mueven; cada función sigue siendo una; y nadie está en módulos.
select clave, valor from (
  select 1 o, 'cuenta ' || m.account_id || ' · datos-base de módulos' clave, count(*)::text valor
    from public.conta_estimacion_modulos m -- quieta: solo la escribe una persona desde el Modelo 131, no durante el ensayo
   group by m.account_id
  union all
  select 2, 'todas las cuentas · empresas en módulos o en el simplificado', count(*)::text
    from public.company_tax_profile p -- quieta: su régimen solo lo cambia una persona en «Tus impuestos», no durante el ensayo
   where p.tax_regime = 'objetiva' or p.vat_scheme_code = 'simplificado'
  union all
  select 3, 'cuenta ' || t.account_id || ' · 303 guardados', count(*)::text
    from public.tax_return t -- quieta: solo la cambian los botones del 303 de una persona, no durante el ensayo
   where t.form_code = '303' group by t.account_id
  union all
  select 4, 'todas las cuentas · funciones ' || p.proname, count(*)::text from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname in ('conta_estimacion_modulos_guardar', 'conta_impuesto_303_calcular', 'conta_impuesto_303_regularizacion',
     'conta_impuesto_303_desde_libro', 'conta_impuesto_303_fichero', 'conta_impuesto_303_contabilizar', 'conta_impuesto_casillas_poner', 'conta_impuesto_reglas', 'conta_impuesto_349_calcular')
   group by p.proname
) t order by o, clave;
