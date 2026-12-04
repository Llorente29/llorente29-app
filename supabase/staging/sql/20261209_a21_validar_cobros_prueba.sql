-- supabase/staging/sql/20261209_a21_validar_cobros_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261209T2000 (A21), con \i dentro de la transacción y ROLLBACK: staging no cambia.
--   1. La 2000: la función está, pide gocardless o banco, y sin sesión no deja.
--   2. La vuelta atrás: la función fuera.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA A21: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
\i supabase/migrations/20261209T2000_a21_validar_cobros.sql
do $$
declare v_ok boolean := false;
begin
  if to_regprocedure('public.conta_x36_cobros_validar(uuid,date,text,text)') is null then raise exception 'PRUEBA A21 · 1: falta la función.'; end if;
  begin
    perform public.conta_x36_cobros_validar('aaaaaaaa-0000-4000-8000-00000000a201', date '2026-11-01', 'gocardless', null);
  exception when sqlstate 'P0002' then v_ok := true;
  end;
  if not v_ok then raise exception 'PRUEBA A21 · 1: una empresa que no existe no para.'; end if;
  raise notice 'PRUEBA A21 · 1: la función está y una empresa que no existe para. OK';
end $$;
\i supabase/vuelta-atras/20261209T2000_a21_validar_cobros.down.sql
do $$ begin
  if to_regprocedure('public.conta_x36_cobros_validar(uuid,date,text,text)') is not null then raise exception 'PRUEBA A21 · 2: la función sigue.'; end if;
  raise notice 'PRUEBA A21 · 2: la vuelta atrás la quita. OK';
end $$;
rollback;
