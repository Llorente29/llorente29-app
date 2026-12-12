-- supabase/staging/sql/20261209_a20s_salida_rapida_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261209T1900 (A20s), con \i dentro de la transacción y ROLLBACK: staging no cambia.
--   1. La 1900: «malas» se calcula una vez (materialized).
--   2. La vuelta atrás: la función como estaba.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA A20s: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
\i supabase/migrations/20261209T1900_a20s_salida_rapida.sql
do $$ begin
  if strpos((select prosrc from pg_proc where oid = 'public.conta_erp10_por_salir(uuid,date)'::regprocedure), 'malas as materialized (') = 0 then
    raise exception 'PRUEBA A20s · 1: «malas» no es materialized.'; end if;
  raise notice 'PRUEBA A20s · 1: «malas» se calcula una vez. OK';
end $$;
\i supabase/vuelta-atras/20261209T1900_a20s_salida_rapida.down.sql
do $$ begin
  if strpos((select prosrc from pg_proc where oid = 'public.conta_erp10_por_salir(uuid,date)'::regprocedure), 'malas as materialized (') > 0 then
    raise exception 'PRUEBA A20s · 2: después de la vuelta atrás sigue igual.'; end if;
  raise notice 'PRUEBA A20s · 2: la vuelta atrás lo deja como estaba. OK';
end $$;
rollback;
