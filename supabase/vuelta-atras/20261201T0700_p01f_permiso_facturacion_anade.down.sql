-- supabase/vuelta-atras/20261201T0700_p01f_permiso_facturacion_anade.down.sql
--
-- Vuelta atrás de la 0700 (después de la de la 0720 y la de la 0710, que la
-- usan): las políticas p01f_lee, la puerta, las funciones y la lista, fuera.
do $$
declare r record;
begin
  for r in select tablename from pg_policies where schemaname = 'public' and policyname = 'p01f_lee' loop
    execute format('drop policy p01f_lee on public.%I', r.tablename);
  end loop;
end $$;
drop function if exists public.conta_antes_de_cada_peticion();
drop function if exists public._p01f_se_niega();
drop function if exists public._p01f_dentro_de_la_zona();
drop function if exists public.current_user_es_facturacion_de(uuid);
drop function if exists public.current_user_es_facturacion();
drop function if exists public.current_user_rol_en_activa();
drop table if exists public.conta_permiso_recurso;
