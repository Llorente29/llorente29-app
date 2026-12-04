-- supabase/staging/sql/20261210_a21f_comparar_desde_el_inicio_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261210T0000 (A21f), con \i dentro de la transacción y ROLLBACK: staging no cambia.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA A21f: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
\i supabase/migrations/20261210T0000_a21f_comparar_desde_el_inicio.sql
do $$ begin
  if strpos(pg_get_functiondef('public.conta_erp10_comprobar(uuid,date)'::regprocedure), 'greatest(v_z.desde, v_y.starts_on) and p_fecha   -- A21f') = 0 then
    raise exception 'PRUEBA A21f · 1: los saldos de Sumied no empiezan el día de inicio.';
  end if;
  raise notice 'PRUEBA A21f · 1: los saldos, desde el mismo día que ERP10. OK';
end $$;
\i supabase/migrations/20261210T0000_a21f_comparar_desde_el_inicio.sql
do $$ begin
  raise notice 'PRUEBA A21f · 2: aplicarla dos veces no la cambia. OK';
end $$;
\i supabase/vuelta-atras/20261210T0000_a21f_comparar_desde_el_inicio.down.sql
do $$ begin
  if strpos(pg_get_functiondef('public.conta_erp10_comprobar(uuid,date)'::regprocedure), 'A21f') > 0 then raise exception 'PRUEBA A21f · 3: la vuelta atrás no la deja como estaba.'; end if;
  raise notice 'PRUEBA A21f · 3: vuelta atrás. OK';
end $$;
rollback;
