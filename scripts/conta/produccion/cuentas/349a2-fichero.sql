-- scripts/conta/produccion/cuentas/349a2-fichero.sql
--
-- 349a2 (1700) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1700 solo añade dos funciones (conta_impuesto_349_fichero, conta_impuesto_349_fuera). Ningún 303, 347, 349 ni 390 se mueve.
select clave, valor from (
  select 1 o, 'cuenta ' || t.account_id || ' · 303 guardados' clave, count(*)::text valor
    from public.tax_return t where t.form_code = '303' and t.created_at < timestamptz '2026-12-19 17:00:00+00' group by t.account_id           -- quieta
  union all
  select 2, 'cuenta ' || t.account_id || ' · 349 guardados', count(*)::text
    from public.tax_return t where t.form_code = '349' and t.created_at < timestamptz '2026-12-19 17:00:00+00' group by t.account_id           -- quieta: solo los botones del 349 los mueven
  union all
  select 3, 'todas las cuentas · funciones ' || p.proname, count(*)::text from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname in ('conta_impuesto_349_calcular', 'conta_impuesto_349_fichero', 'conta_impuesto_349_fuera', 'conta_impuesto_347_fichero')
   group by p.proname
) t order by o, clave;
