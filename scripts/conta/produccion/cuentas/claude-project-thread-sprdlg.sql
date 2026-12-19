-- scripts/conta/produccion/cuentas/claude-project-thread-sprdlg.sql
--
-- M131b · Datos-base de módulos · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La tanda solo añade (una tabla y dos funciones): no se mueve nada de lo que había. Se mide, por cuenta (regla 9), cuántas empresas están en
-- régimen «objetiva» (las únicas que podrán guardar datos-base), y el total de filas de la tabla nueva, que antes no existe (sale 0 si no está).
select clave, valor from (
  select 1 o, 'cuenta ' || tp.account_id || ' · empresas en régimen objetiva' clave, count(*)::text valor
    from public.company_tax_profile tp where tp.tax_regime = 'objetiva' group by tp.account_id
  -- quieta: el régimen de una empresa solo cambia por una alta o un ajuste a mano, nunca de madrugada ni durante el ensayo
  union all
  select 2, 'todas las cuentas · empresas en régimen objetiva', count(*)::text from public.company_tax_profile where tax_regime = 'objetiva'
  -- quieta: el régimen de una empresa solo cambia por una alta o un ajuste a mano, nunca de madrugada ni durante el ensayo
  union all
  select 3, 'todas las cuentas · filas de datos-base de módulos (la tabla es nueva)',
         case when to_regclass('public.conta_estimacion_modulos') is null then '0' else (xpath('/row/c/text()', query_to_xml('select count(*) c from public.conta_estimacion_modulos', false, true, '')))[1]::text end
) x order by o, clave;
