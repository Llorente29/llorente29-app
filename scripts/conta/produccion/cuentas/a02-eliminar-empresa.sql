-- scripts/conta/produccion/cuentas/a02-eliminar-empresa.sql
-- A02 (1000) · LO QUE CUENTA LA TANDA. SOLO LEE. Lo que añade, y que no borra ninguna empresa ni ningún asiento.
select clave, valor from (
  select 1 o, 'Tabla conta_empresa_eliminada' clave,
         case when to_regclass('public.conta_empresa_eliminada') is null then 'no está' else 'está' end valor
  union all
  select 2, 'Funciones conta_empresa_eliminar*', (select count(*)::text from pg_proc where proname in ('conta_empresa_eliminar', 'conta_empresa_eliminar_ver'))
  union all
  select 3, 'Empresas (todas las cuentas, creadas antes del 05/12 a las 22:00 UTC)',
         (select count(*)::text from public.company where created_at < timestamptz '2026-12-05 22:00:00+00')
  union all
  select 4, 'Asientos (todas las cuentas, creados antes del 05/12 a las 22:00 UTC)',
         (select count(*)::text from public.journal_entry where created_at < timestamptz '2026-12-05 22:00:00+00')
) x order by o;
