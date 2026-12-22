-- scripts/conta/produccion/cuentas/anu1b-390-fichero.sql
--
-- ANU1b (0010) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 0010 añade una función (conta_impuesto_390_fichero). Ningún 303 ni 390 se mueve.
select clave, valor from (
  select 1 o, 'cuenta ' || t.account_id || ' · 390 guardados' clave, count(*)::text valor
    from public.tax_return t where t.form_code = '390' group by t.account_id           -- quieta: solo la cambia el botón «Calcular» del 390
  union all
  select 2, 'cuenta ' || b.account_id || ' · casillas de 390', count(*)::text
    from public.tax_return_box b join public.tax_return t on t.id = b.tax_return_id
   where t.form_code = '390' group by b.account_id                                     -- quieta: solo la cambia el botón «Calcular» del 390
  union all
  select 3, 'todas las cuentas · funciones ' || p.proname, count(*)::text from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname in ('conta_impuesto_390_fichero', 'conta_impuesto_390_calcular', 'conta_impuesto_390_casillas')
   group by p.proname
) t order by o, clave;
