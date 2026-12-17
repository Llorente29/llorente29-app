-- scripts/conta/produccion/cuentas/claude-project-thread-dndxdp.sql
--
-- IVA1 (0700) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 0700 añade dos funciones y cambia en caliente conta_impuesto_303_calcular y conta_impuesto_303_desde_libro (misma
-- firma). No toca filas por sí sola: un 303 cambia cuando alguien pulsa «Calcular». Se mide que los 303 y sus casillas no se
-- mueven durante el ensayo, y que cada función sigue siendo una (sin sobrecargas).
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
   where p.proname in ('conta_impuesto_303_calcular', 'conta_impuesto_303_desde_libro') group by p.proname
) t order by o, clave;
