-- scripts/conta/produccion/cuentas/a-permisos-accesos.sql
--
-- Permisos como en ERP10 (05/12): lo que cuenta antes y después de la tanda conta-a-permisos-accesos. SOLO LEE y solo
-- números (regla 9). La tanda no cambia ninguna fila de lo que existe: los papeles de las personas, los permisos de lo
-- laboral y las políticas de siempre, IGUAL antes y después. Lo nuevo (tablas, disparador, puerta), de «no» a «sí» con
-- la tanda y de vuelta con la vuelta atrás. Las políticas acc_limite siguen en 0: se ponen después, tabla a tabla. Corte fijo (W06): lo creado o dado antes del
-- 05/12/2026 a las 21:00 de Madrid.
select clave, valor from (
  select 1 o, 'personas por papel' clave,
    (select string_agg(role || ':' || n, ' · ' order by role) from (select role, count(*) n from public.user_profiles where created_at < timestamptz '2026-12-05 21:00:00+01' group by role) x) valor union all
  select 2, 'permisos de lo laboral (lab_permiso)', (select count(*)::text from public.lab_permiso where dado_at < timestamptz '2026-12-05 21:00:00+01') union all
  select 3, 'políticas que no son acc_limite', (select count(*)::text from pg_policies where schemaname = 'public' and policyname <> 'acc_limite') union all
  select 4, 'políticas acc_limite', (select count(*)::text from pg_policies where schemaname = 'public' and policyname = 'acc_limite') union all
  select 5, 'tabla conta_acceso', case when to_regclass('public.conta_acceso') is null then 'no existe' else 'existe' end union all
  select 6, 'disparador acc_perfil_guardado',
    case when exists (select 1 from pg_trigger where tgname = 'acc_perfil_guardado') then 'existe' else 'no existe' end union all
  select 7, 'la puerta de la API',
    case when exists (select 1 from pg_roles where rolname = 'authenticator' and array_to_string(rolconfig, ',') ~ 'db_pre_request') then 'puesta' else 'no' end
) t order by o;
