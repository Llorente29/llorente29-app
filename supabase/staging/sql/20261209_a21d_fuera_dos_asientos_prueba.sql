-- supabase/staging/sql/20261209_a21d_fuera_dos_asientos_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261209T2200 (A21d), con \i dentro de la transacción y ROLLBACK: staging no cambia.
-- En staging no está QBO: la 2200 crea su tabla y no toca filas. La vuelta atrás la quita.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA A21d: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
\i supabase/migrations/20261209T2200_a21d_fuera_dos_asientos.sql
do $$ begin
  if to_regclass('public.conta_traer_fuera') is null then raise exception 'PRUEBA A21d · 1: falta conta_traer_fuera.'; end if;
  if has_table_privilege('authenticated', 'public.conta_traer_fuera', 'select') then raise exception 'PRUEBA A21d · 1: authenticated la lee.'; end if;
  raise notice 'PRUEBA A21d · 1: la tabla, cerrada. OK';
end $$;
\i supabase/vuelta-atras/20261209T2200_a21d_fuera_dos_asientos.down.sql
do $$ begin
  if to_regclass('public.conta_traer_fuera') is not null then raise exception 'PRUEBA A21d · 2: la vuelta atrás no quita la tabla.'; end if;
  raise notice 'PRUEBA A21d · 2: vuelta atrás. OK';
end $$;
rollback;
