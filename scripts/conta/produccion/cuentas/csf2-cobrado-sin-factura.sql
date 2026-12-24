-- scripts/conta/produccion/cuentas/csf2-cobrado-sin-factura.sql
--
-- CSF2 (2200) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. Añade 2 tablas, 3 funciones y 1 cron; no mueve ninguna fila de cobros ni de facturas.
select clave, valor from (
  -- quieta: solo la cambia la tanda
  select 1 o, 'tablas de CSF2 (0 → 2)' clave, count(*)::text valor from pg_class c
   where c.relnamespace = 'public'::regnamespace and c.relname in ('conta_cobrado_vigilancia_config', 'conta_cobrado_vigilancia_visto')
  union all
  -- quieta: solo la cambia la tanda
  select 2, 'funciones de CSF2 (0 → 3)', count(*)::text from pg_proc p where p.pronamespace = 'public'::regnamespace
     and p.proname in ('_conta_cobrado_sin_factura', 'conta_cobrado_sin_factura', 'conta_cobrado_sin_factura_vigilar')
  union all
  -- quieta: solo la cambia la tanda
  select 3, 'empresas vigiladas (0 → 2)', case when to_regclass('public.conta_cobrado_vigilancia_config') is null then '0'
    else (xpath('//n/text()', query_to_xml('select count(*) n from public.conta_cobrado_vigilancia_config', false, true, '')))[1]::text end
  union all
  -- quieta: solo la llena la tanda; el cron no pasa mientras se aplica
  select 4, 'cobros sin factura que ya están en la lista de Julio (0 → los de hoy)', case when to_regclass('public.conta_cobrado_vigilancia_visto') is null then '0'
    else (xpath('//n/text()', query_to_xml('select count(*) n from public.conta_cobrado_vigilancia_visto', false, true, '')))[1]::text end
) q order by o;
