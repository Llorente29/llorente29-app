-- scripts/conta/produccion/cuentas/a-usuarios-entrada.sql
--
-- Usuarios y entrada (05/12): lo que cuenta antes y después de la tanda conta-a-usuarios-entrada. SOLO LEE y solo
-- números (regla 9): la 0100 solo añade (una columna vacía, tres tablas y cinco funciones) y no cambia ninguna fila.
--
-- Lo que tiene que pasar: la columna, las tablas y las funciones, de «no existen» a «existen» (y de vuelta, con la vuelta
-- atrás). Los despachos y las personas, IGUAL antes y después. Corte fijo (W06): lo creado antes del 05/12/2026 a las 21:00
-- de Madrid, para que un alta a mitad del ensayo no lo pare.
select clave, valor from (
  select 1 o, 'despachos (cuentas)' clave, (select count(*)::text from public.accounts where created_at < timestamptz '2026-12-05 21:00:00+01') valor union all
  select 2, 'personas (perfiles), activas', (select count(*) || ' · ' || count(*) filter (where active) from public.user_profiles where created_at < timestamptz '2026-12-05 21:00:00+01') union all
  select 3, 'perfiles con la bienvenida por hacer', (select count(*)::text from public.user_profiles where welcome_completed_at is null and created_at < timestamptz '2026-12-05 21:00:00+01') union all
  select 4, 'columna accounts.despacho_direccion',
    case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'accounts'
                        and column_name = 'despacho_direccion') then 'existe' else 'no existe' end union all
  select 5, 'tablas de la 0100',
    (select string_agg(n || ':' || case when to_regclass(n) is null then 'no existe' else 'existe' end, ' · ' order by n)
       from unnest(array['public.conta_usuario', 'public.conta_entrada_intento', 'public.conta_entrada_enlace']) n) union all
  select 6, 'funciones de la 0100',
    (select string_agg(n || ':' || case when to_regprocedure(n) is null then 'no existe' else 'existe' end, ' · ' order by n)
       from unnest(array['public.current_user_es_admin_de(uuid)', 'public.conta_despacho_por_direccion(text)',
                         'public.conta_despacho_direccion_poner(uuid,text)', 'public.conta_usuario_clave_cambiada()',
                         'public.conta_usuarios_del_despacho(uuid)']) n)
) t order by o;
