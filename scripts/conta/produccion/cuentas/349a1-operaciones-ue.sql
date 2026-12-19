-- scripts/conta/produccion/cuentas/349a1-operaciones-ue.sql
--
-- 349a1 (1430) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1430 añade una tabla y cuatro funciones, nueve claves de comprobación, y cambia en caliente conta_impuesto_reglas (solo el recuento
-- de operaciones con la UE). Ningún 303, 347 ni 390 se mueve; las obligaciones del 349 no se escriben (el calendario las recalcula al abrirse).
select clave, valor from (
  select 1 o, 'cuenta ' || t.account_id || ' · 303 guardados' clave, count(*)::text valor
    from public.tax_return t where t.form_code = '303' group by t.account_id           -- quieta: solo la cambian los botones del 303
  union all
  select 2, 'cuenta ' || t.account_id || ' · 349 guardados', count(*)::text
    from public.tax_return t where t.form_code = '349' group by t.account_id           -- quieta: nadie ha calculado un 349
  union all
  select 3, 'cuenta ' || t.account_id || ' · 349 en sus modelos', count(*)::text
    from public.tax_obligation t where t.form_code = '349' and t.valid_to is null group by t.account_id   -- quieta: el calendario los recalcula al abrirse
  union all
  select 4, 'todas las cuentas · funciones ' || p.proname, count(*)::text from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname in ('conta_impuesto_reglas', 'conta_libro_apuntes_anio', 'conta_impuesto_303_apuntes', 'conta_impuesto_303_cajas',
                                                                      'conta_impuesto_303_calcular', 'conta_impuesto_349_calcular', '_conta_349_lineas')
   group by p.proname
) t order by o, clave;
