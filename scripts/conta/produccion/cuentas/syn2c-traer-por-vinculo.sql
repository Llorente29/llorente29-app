-- scripts/conta/produccion/cuentas/syn2c-traer-por-vinculo.sql
--
-- SYN2c (1100) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1100 cambia en caliente conta_estimacion_traer_erp10 (misma firma) y no escribe ninguna fila: las recibidas traídas de
-- ERP10 y los vínculos no se mueven durante el ensayo, y la función sigue siendo una.
select clave, valor from (
  select 1 o, 'cuenta ' || x.account_id || ' · recibidas traídas de ERP10' clave, count(*)::text valor
    from public.conta_estimacion_erp10 x where x.tipo = 'recibida' and x.traida_en < timestamptz '2026-12-18 11:00:00+01' group by x.account_id
  union all
  select 2, 'cuenta ' || v.account_id || ' · vínculos de recibidas', count(*)::text
    from public.conta_erp10_vinculo v where v.clase = 'recibida' and v.creado_en < timestamptz '2026-12-18 11:00:00+01' group by v.account_id
  union all
  select 3, 'todas las cuentas · funciones ' || p.proname, count(*)::text from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname = 'conta_estimacion_traer_erp10' group by p.proname
) t order by o, clave;
