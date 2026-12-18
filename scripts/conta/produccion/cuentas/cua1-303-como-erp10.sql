-- scripts/conta/produccion/cuentas/cua1-303-como-erp10.sql
--
-- CUA1 (0900) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 0900 cambia en caliente cuatro funciones del 303 (misma firma), añade dos, una tabla (conta_estimacion_erp10_tipo, con
-- las 75 recibidas de 2026 de la autónoma) y una comprobación a la lista. Ningún 303 se recalcula solo: los 303 y sus
-- casillas no se mueven durante el ensayo, y cada función sigue siendo una.
select clave, valor from (
  select 1 o, 'cuenta ' || t.account_id || ' · 303 guardados' clave, count(*)::text valor
    from public.tax_return t -- quieta: solo la cambian los botones del 303 de una persona, no durante el ensayo
   where t.form_code = '303' group by t.account_id
  union all
  select 2, 'cuenta ' || b.account_id || ' · casillas de 303', count(*)::text
    from public.tax_return_box b join public.tax_return t on t.id = b.tax_return_id -- quieta: como la de arriba
   where t.form_code = '303' group by b.account_id
  union all
  select 3, 'cuenta ' || x.account_id || ' · documentos de ERP10 de 2026', count(*)::text
    from public.conta_estimacion_erp10 x where x.ejercicio = 2026 and x.traida_en < timestamptz '2026-12-18 09:00:00+01' group by x.account_id
  union all
  select 4, 'todas las cuentas · funciones ' || p.proname, count(*)::text from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname in ('conta_impuesto_303_apuntes', 'conta_impuesto_303_cajas', 'conta_impuesto_303_desde_libro', 'conta_impuesto_303_calcular')
   group by p.proname
) t order by o, clave;
