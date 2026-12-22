-- scripts/conta/produccion/cuentas/req2-recargo-390.sql
--
-- REQ2 (0900) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 0900 cambia en caliente tres funciones del 390 (misma firma) y no toca filas. Ningún 390 se recalcula solo: los 390 y sus
-- casillas no se mueven durante el ensayo, y cada función sigue siendo una.
select clave, valor from (
  select 1 o, 'cuenta ' || t.account_id || ' · 390 guardados' clave, count(*)::text valor
    from public.tax_return t -- quieta: solo la cambian los botones del 390 de una persona, no durante el ensayo
   where t.form_code = '390' group by t.account_id
  union all
  select 2, 'cuenta ' || b.account_id || ' · casillas de 390', count(*)::text
    from public.tax_return_box b join public.tax_return t on t.id = b.tax_return_id -- quieta: como la de arriba
   where t.form_code = '390' group by b.account_id
  union all
  select 3, 'todas las cuentas · funciones ' || p.proname, count(*)::text from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname in ('_conta_390_lineas', 'conta_impuesto_390_casillas', 'conta_impuesto_390_calcular')
   group by p.proname
) t order by o, clave;
