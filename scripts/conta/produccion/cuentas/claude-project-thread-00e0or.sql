-- scripts/conta/produccion/cuentas/claude-project-thread-00e0or.sql
--
-- AUD1 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE: números de catálogo, ningún dato.
select clave, valor from (
  with t as (
    select c.oid, c.relname, c.relrowsecurity,
           has_table_privilege('anon', c.oid, 'select') as lee, has_table_privilege('anon', c.oid, 'insert, update, delete, truncate') as escribe
      from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')),
  las as (select * from t where relname in ('_backup_20260906_modifier_recipe_impact', '_backup_gsc_20260916_fv001', 'modifier_zero_cost_baseline', 'r03_entrega_relleno', 'sello_listo_recuperado_log'))
  select 1 o, 'registros internos que existen' clave, count(*)::text valor from las
  union all select 2, 'con protección por filas', count(*)::text from las where relrowsecurity
  union all select 3, 'con permisos de lectura de fábrica', count(*)::text from las where lee
  union all select 4, 'con permisos de escritura de fábrica', count(*)::text from las where escribe
  union all select 5, 'todas las tablas sin protección y con permisos', count(*)::text from t where not relrowsecurity and (lee or escribe)
  union all select 6, 'funciones que los usan sin ser de la dueña', count(*)::text from pg_proc p join pg_class c on c.oid in (select oid from las) and p.prosrc ~ ('\m' || c.relname || '\M')
    where p.pronamespace = 'public'::regnamespace and (not p.prosecdef or p.proowner <> c.relowner)
) x order by o;
