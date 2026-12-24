-- supabase/vuelta-atras/20261224T1052_c44qpk_dos_tablas_rls.down.sql
--
-- Deja las dos tablas como estaban: sin protección por filas; la copia de la S01q con los permisos de fábrica y la de equipos, solo de lectura.
-- Los permisos se vuelven a dar enteros y en el orden de fábrica (anon, authenticated, service_role): la foto del ensayo compara la lista tal
-- como está escrita, y un permiso quitado y vuelto a dar se apunta al final. Va todo en una transacción: service_role no se queda sin ellos.
alter table if exists public.conta_s01q_tienda_antes disable row level security;
alter table if exists public.football_team_city disable row level security;
do $$
begin
  if to_regclass('public.conta_s01q_tienda_antes') is not null then
    revoke all on public.conta_s01q_tienda_antes from anon, authenticated, service_role;
    grant all on public.conta_s01q_tienda_antes to anon, authenticated, service_role;
  end if;
  if to_regclass('public.football_team_city') is not null then
    revoke all on public.football_team_city from anon, authenticated, service_role;
    grant select on public.football_team_city to anon, authenticated;
    -- MAINTAIN, que también tenían, nace en la 17: la base local es la 16.
    if current_setting('server_version_num')::int >= 170000 then execute 'grant maintain on public.football_team_city to anon, authenticated'; end if;
    grant all on public.football_team_city to service_role;
  end if;
end $$;
