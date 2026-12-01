-- scripts/conta/produccion/cuentas/p01f-permiso-facturacion.sql
--
-- P01f · El permiso «Facturación y cobros» · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La tanda no escribe en ninguna fila de nadie (solo crea su lista, conta_permiso_recurso). Se mide que no se
-- mueve nada de lo que había: las personas por permiso (todas las cuentas juntas y por cuenta, regla 9), las
-- políticas de public sin contar las p01f_lee, y si la API tiene la puerta puesta. Corte fijo: lo creado antes
-- del 01/12/2026 a las 09:00 de Madrid.
select clave, valor from (
  select 0 o, null::uuid account_id, 'todas las cuentas · personas por permiso' clave,
         coalesce(string_agg(role || ' ' || n, ', ' order by role), 'ninguna') valor
    from (select role, count(*) n from public.user_profiles where created_at < timestamptz '2026-12-01 09:00:00+01' group by role) x
  union all
  select 0, null, 'todas las cuentas · personas activas: filas · huella',
         count(*) || ' · ' || coalesce(left(md5(string_agg(concat_ws('|', u.user_id, u.account_id, u.role, u.active), ';' order by u.user_id, u.account_id)), 12), 'ninguna')
    from public.user_profiles u where u.active and u.created_at < timestamptz '2026-12-01 09:00:00+01'
  union all
  select 0, null, 'public · políticas (sin las p01f_lee)', count(*)::text from pg_policies where schemaname = 'public' and policyname <> 'p01f_lee'
  union all
  select 0, null, 'public · políticas p01f_lee', count(*)::text from pg_policies where schemaname = 'public' and policyname = 'p01f_lee'
  union all
  select 0, null, 'la API · puerta (pgrst.db_pre_request)',
         coalesce((select string_agg(x, ', ') from pg_db_role_setting s join pg_roles r on r.oid = s.setrole, unnest(s.setconfig) x
                    where r.rolname = 'authenticator' and x like 'pgrst.db_pre_request=%'), 'sin puerta')
  union all
  select 1, u.account_id, 'cuenta ' || u.account_id || ' · personas por permiso',
         string_agg(u.role || ' ' || u.n, ', ' order by u.role)
    from (select account_id, role, count(*) n from public.user_profiles where created_at < timestamptz '2026-12-01 09:00:00+01' group by account_id, role) u
   group by u.account_id
) t order by o, account_id, clave;
