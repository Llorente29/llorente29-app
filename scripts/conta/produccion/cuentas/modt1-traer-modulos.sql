-- scripts/conta/produccion/cuentas/modt1-traer-modulos.sql
--
-- MODT1 (1700) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1700 añade una fila a tax_form (el 131) y cambia en caliente nueve funciones (misma firma). Ninguna empresa cambia de régimen ni de
-- modelos; cada función sigue siendo una; y nadie está en módulos.
select clave, valor from (
  select 1 o, 'todas las cuentas · empresas en módulos o en el simplificado' clave, count(*)::text valor
    from public.company_tax_profile p -- quieta: su régimen solo lo cambia una persona en «Tus impuestos», no durante el ensayo
   where p.tax_regime = 'objetiva' or p.vat_scheme_code = 'simplificado'
  union all
  select 2, 'todas las cuentas · modelos en la tabla, sin contar el 131', count(*)::text
    from public.tax_form f -- quieta: solo la cambia una migración, no durante el ensayo
   where f.code <> '131'
  union all
  select 3, 'todas las cuentas · empresas con el 131', count(*)::text
    from public.tax_obligation t -- quieta: hasta esta tanda no existe el 131, y nadie puede tenerlo; el alta de noche solo pone el 130
   where t.form_code = '131' and t.valid_to is null and t.active
  union all
  select 4, 'todas las cuentas · funciones ' || p.proname, count(*)::text from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname in ('conta_estimacion_traer_erp10', 'conta_estimacion_traer_erp10_ingresos', 'conta_alta_erp10_codigo',
     'conta_impuesto_reglas', 'conta_impuesto_cadencia_de', '_conta_traida_libros_vivas', '_conta_traida_libros_presentado', 'conta_erp10_traida_libros_ver', 'conta_erp10_cuadre_por_cuadrar')
   group by p.proname
) t order by o, clave;
