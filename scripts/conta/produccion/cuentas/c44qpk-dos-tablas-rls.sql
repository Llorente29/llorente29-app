-- scripts/conta/produccion/cuentas/c44qpk-dos-tablas-rls.sql
--
-- AUD1 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE: números de catálogo, ningún dato. Todo en cifras: el registro de la ejecución solo enseña números.
select clave, valor from (
  with t as (
    select c.oid, c.relname, c.relrowsecurity, c.relowner, r.rol,
           has_table_privilege(r.rol, c.oid, 'select') as lee, has_table_privilege(r.rol, c.oid, 'insert, update, delete, truncate') as escribe
      from pg_class c cross join (values ('anon'), ('authenticated'), ('service_role')) r(rol)
     where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
       and c.relname in ('conta_s01q_tienda_antes', 'football_team_city'))
  select 1 o, 'Tablas que existen de las dos' clave, count(distinct oid)::text valor from t
  union all select 2, 'Con protección por filas', count(distinct oid)::text from t where relrowsecurity
  union all select 3, 'Copia de la S01q: roles de fuera que leen', count(*) filter (where lee)::text from t where relname = 'conta_s01q_tienda_antes' and rol <> 'service_role'
  union all select 4, 'Copia de la S01q: roles de fuera que escriben', count(*) filter (where escribe)::text from t where relname = 'conta_s01q_tienda_antes' and rol <> 'service_role'
  union all select 5, 'Equipos: roles de fuera que leen', count(*) filter (where lee)::text from t where relname = 'football_team_city' and rol <> 'service_role'
  union all select 6, 'Equipos: roles de fuera que escriben', count(*) filter (where escribe)::text from t where relname = 'football_team_city' and rol <> 'service_role'
  union all select 7, 'Equipos: service_role lee y escribe', count(*)::text from t where relname = 'football_team_city' and rol = 'service_role' and lee and escribe
  union all select 8, 'service_role se salta la protección por filas (1, sí)', count(*)::text from pg_roles where rolname = 'service_role' and rolbypassrls
  union all select 9, 'Son de postgres, que aplica la vuelta atrás de la S01q', count(distinct oid)::text from t where relowner = 'postgres'::regrole
  union all select 10, 'Funciones de la base que las usan', count(*)::text from pg_proc where prosrc ~ '\m(conta_s01q_tienda_antes|football_team_city)\M'
  union all select 11, 'Vistas que las usan', count(*)::text from pg_depend d where d.refclassid = 'pg_class'::regclass and d.classid = 'pg_rewrite'::regclass and d.refobjid in (select oid from t)
) x order by o;
