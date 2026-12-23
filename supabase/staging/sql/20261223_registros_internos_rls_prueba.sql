-- supabase/staging/sql/20261223_registros_internos_rls_prueba.sql
--
-- AUD1 · Los registros internos (public._backup_20260906_modifier_recipe_impact, public._backup_gsc_20260916_fv001, public.modifier_zero_cost_baseline, public.r03_entrega_relleno, public.sello_listo_recuperado_log).
-- Se pasa en ROLLBACK, detrás de la 20261223T0540.
do $$
declare t text; r text; n int := 0;
begin
  foreach t in array array['_backup_20260906_modifier_recipe_impact', '_backup_gsc_20260916_fv001', 'modifier_zero_cost_baseline', 'r03_entrega_relleno', 'sello_listo_recuperado_log'] loop
    if to_regclass('public.' || t) is null then continue; end if;
    n := n + 1;
    -- 1 · Con protección por filas y sin ninguna política que la abra.
    if not (select relrowsecurity from pg_class where oid = to_regclass('public.' || t)) then raise exception '1 · % sin protección', t; end if;
    if exists (select 1 from pg_policies where schemaname = 'public' and tablename = t) then raise exception '1 · % con una política', t; end if;
    -- 2 · Ni anon ni authenticated pueden leer, escribir ni borrar.
    foreach r in array array['anon', 'authenticated'] loop
      if has_table_privilege(r, 'public.' || quote_ident(t), 'select, insert, update, delete, truncate') then raise exception '2 · % aún llega a %', r, t; end if;
    end loop;
    -- 3 · La dueña sigue leyendo y no está forzada: las funciones que las usan son suyas.
    if (select relforcerowsecurity from pg_class where oid = to_regclass('public.' || t)) then raise exception '3 · % forzada', t; end if;
  end loop;
  if n = 0 then raise exception '0 · no está ninguna de las cinco'; end if;
  -- 4 · Las funciones que las escriben: «security definer» y de la misma dueña que su tabla.
  if exists (
    select 1 from pg_proc p join pg_class c on c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
       and c.relname in ('_backup_20260906_modifier_recipe_impact', '_backup_gsc_20260916_fv001', 'modifier_zero_cost_baseline', 'r03_entrega_relleno', 'sello_listo_recuperado_log') and p.prosrc ~ ('\m' || c.relname || '\M')
     where p.pronamespace = 'public'::regnamespace and (not p.prosecdef or p.proowner <> c.relowner)) then
    raise exception '4 · una función las usa sin ser de la dueña';
  end if;
  raise notice 'AUD1 · registros internos: % tablas, bien', n;
end $$;

-- 5 · La vuelta atrás las deja como estaban, y volver a pasar la tanda las cierra otra vez.
savepoint cerradas;
\i supabase/vuelta-atras/20261223T0540_00e0or_registros_internos_rls.down.sql
do $$
begin
  if exists (select 1 from pg_class where relnamespace = 'public'::regnamespace and relname in ('_backup_20260906_modifier_recipe_impact', '_backup_gsc_20260916_fv001', 'modifier_zero_cost_baseline', 'r03_entrega_relleno', 'sello_listo_recuperado_log') and relrowsecurity) then
    raise exception '5 · la vuelta atrás no las deja como estaban';
  end if;
end $$;
\i supabase/migrations/20261223T0540_00e0or_registros_internos_rls.sql
do $$
begin
  if exists (select 1 from pg_class where relnamespace = 'public'::regnamespace and relname in ('_backup_20260906_modifier_recipe_impact', '_backup_gsc_20260916_fv001', 'modifier_zero_cost_baseline', 'r03_entrega_relleno', 'sello_listo_recuperado_log') and (not relrowsecurity or has_table_privilege('anon', oid, 'select'))) then
    raise exception '5 · pasar la tanda dos veces no las cierra';
  end if;
  raise notice 'AUD1 · la vuelta atrás y la segunda pasada, bien';
end $$;
rollback to savepoint cerradas;
