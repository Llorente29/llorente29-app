-- scripts/conta/produccion/cuentas/a01-importar-empresa.sql
-- A01 (0900) · LO QUE CUENTA LA TANDA. SOLO LEE. Lo que añade (dos tablas y tres funciones) y que no toca ninguna empresa.
select clave, valor from (
  select 1 o, 'Tabla conta_erp10_empresa_importada' clave,
         case when to_regclass('public.conta_erp10_empresa_importada') is null then 'no está' else 'está' end valor
  union all
  select 2, 'Tabla conta_erp10_tercero_importado',
         case when to_regclass('public.conta_erp10_tercero_importado') is null then 'no está' else 'está' end
  union all
  select 3, 'Funciones conta_importar_empresa_erp10_*', (select count(*)::text from pg_proc where proname like 'conta_importar_empresa_erp10_%')
  union all
  -- quieta: el alta solo la hace la función conta-importar-empresa, después
  select 4, 'Empresas (todas las cuentas)', (select count(*)::text from public.company)
  union all
  select 5, 'Empresas inactivas (todas las cuentas)', (select count(*)::text from public.company where not coalesce(is_active, true))
) x order by o;
