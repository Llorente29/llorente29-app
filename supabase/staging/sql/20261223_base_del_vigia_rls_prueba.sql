-- supabase/staging/sql/20261223_base_del_vigia_rls_prueba.sql
--
-- AUD1 · public.modifier_zero_cost_baseline. Se pasa en ROLLBACK, detrás de la 20261223T0720.
do $$
declare n bigint; f regprocedure;
begin
  -- 1 · Cerrada, sin política que la abra, y no forzada: la dueña sigue entrando.
  if exists (select 1 from pg_class where oid = 'public.modifier_zero_cost_baseline'::regclass and (not relrowsecurity or relforcerowsecurity)) then raise exception '1 · sin protección, o forzada'; end if;
  if exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'modifier_zero_cost_baseline') then raise exception '1 · con una política'; end if;
  if has_table_privilege('anon', 'public.modifier_zero_cost_baseline', 'select, insert, update, delete, truncate')
     or has_table_privilege('authenticated', 'public.modifier_zero_cost_baseline', 'select, insert, update, delete, truncate') then raise exception '1 · aún se llega a ella'; end if;
  -- 2 · Quien la usa es de la dueña y «security definer», y sigue corriendo de verdad.
  if exists (select 1 from pg_proc p join pg_class c on c.oid = 'public.modifier_zero_cost_baseline'::regclass
     where p.pronamespace = 'public'::regnamespace and p.prosrc ~ '\mmodifier_zero_cost_baseline\M' and (not p.prosecdef or p.proowner <> c.relowner)) then raise exception '2 · una función la usa sin ser de la dueña'; end if;
  perform public.modifier_zero_cost_watchdog();
  raise notice 'AUD1 · la base del vigía: cerrada, y el vigía corre';
end $$;
-- 3 · La vuelta atrás la deja como estaba, y una segunda pasada la cierra otra vez.
savepoint cerrada;
\i supabase/vuelta-atras/20261223T0720_00e0or_base_del_vigia_rls.down.sql
do $$ begin
  if (select relrowsecurity from pg_class where oid = 'public.modifier_zero_cost_baseline'::regclass) or not has_table_privilege('anon', 'public.modifier_zero_cost_baseline', 'select') then raise exception '3 · la vuelta atrás no la deja como estaba'; end if;
end $$;
\i supabase/migrations/20261223T0720_00e0or_base_del_vigia_rls.sql
do $$ begin
  if not (select relrowsecurity from pg_class where oid = 'public.modifier_zero_cost_baseline'::regclass) or has_table_privilege('anon', 'public.modifier_zero_cost_baseline', 'select') then raise exception '3 · la segunda pasada no la cierra'; end if;
  raise notice 'AUD1 · la vuelta atrás y la segunda pasada, bien';
end $$;
rollback to savepoint cerrada;
