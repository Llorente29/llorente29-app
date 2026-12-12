-- scripts/conta/produccion/cuentas/a01b-activar-empresa.sql
-- A01b (0930) · LO QUE CUENTA LA TANDA. SOLO LEE. Lo que añade (una tabla y una función) y que no activa ninguna empresa.
select clave, valor from (
  select 1 o, 'Tabla conta_empresa_activada' clave,
         case when to_regclass('public.conta_empresa_activada') is null then 'no está' else 'está' end valor
  union all
  select 2, 'Función conta_activar_empresa', (select count(*)::text from pg_proc where proname = 'conta_activar_empresa')
  union all
  select 3, 'Empresas inactivas (todas las cuentas, creadas antes del 05/12 a las 21:30 UTC)',
         (select count(*)::text from public.company where created_at < timestamptz '2026-12-05 21:30:00+00' and not coalesce(is_active, true))
) x order by o;
