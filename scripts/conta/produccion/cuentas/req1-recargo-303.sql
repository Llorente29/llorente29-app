-- scripts/conta/produccion/cuentas/req1-recargo-303.sql
--
-- REQ1 (1700) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1700 cambia en caliente seis funciones del 303 y el 390 (misma firma) y no toca filas. Ningún 303 se recalcula solo: los 303 y
-- sus casillas no se mueven durante el ensayo, y cada función sigue siendo una.
select clave, valor from (
  select 1 o, 'cuenta ' || t.account_id || ' · 303 guardados' clave, count(*)::text valor
    from public.tax_return t -- quieta: solo la cambian los botones del 303 de una persona, no durante el ensayo
   where t.form_code = '303' group by t.account_id
  union all
  select 2, 'cuenta ' || b.account_id || ' · casillas de 303', count(*)::text
    from public.tax_return_box b join public.tax_return t on t.id = b.tax_return_id -- quieta: como la de arriba
   where t.form_code = '303' group by b.account_id
  union all
  select 3, 'todas las cuentas · funciones ' || p.proname, count(*)::text from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname in ('conta_impuesto_303_apuntes', 'conta_impuesto_303_cajas', 'conta_impuesto_303_desde_libro',
                                                                 'conta_impuesto_303_calcular', '_conta_303_libro_por_casilla', 'conta_impuesto_390_calcular')
   group by p.proname
) t order by o, clave;
