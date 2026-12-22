-- scripts/conta/produccion/cuentas/anu1d-347-fichero.sql
--
-- ANU1d (1030) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1030 añade una función (conta_impuesto_347_fichero). Ningún 303 ni 347 se mueve.
select clave, valor from (
  select 1 o, 'cuenta ' || t.account_id || ' · 347 guardados' clave, count(*)::text valor
    from public.tax_return t where t.form_code = '347' group by t.account_id           -- quieta: solo la cambia el botón «Calcular» del 347
  union all
  select 2, 'cuenta ' || b.account_id || ' · casillas de 347', count(*)::text
    from public.tax_return_box b join public.tax_return t on t.id = b.tax_return_id
   where t.form_code = '347' group by b.account_id                                     -- quieta: solo la cambia el botón «Calcular» del 347
  union all
  select 3, 'todas las cuentas · funciones ' || p.proname, count(*)::text from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname in ('conta_impuesto_347_fichero', 'conta_impuesto_347_calcular')
   group by p.proname
) t order by o, clave;
