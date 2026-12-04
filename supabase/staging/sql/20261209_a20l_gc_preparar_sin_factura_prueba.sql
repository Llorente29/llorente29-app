-- supabase/staging/sql/20261209_a20l_gc_preparar_sin_factura_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261209T1200 (A20l), con \i dentro de la transacción y ROLLBACK: staging no cambia.
--   1. La 1200: la función ya no deja v_f sin asignar, y el record con sus campos a nulo se puede leer (v_f.id es nulo).
--   2. La vuelta atrás: la función, como estaba («v_f := null»).

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA A20l: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
\i supabase/migrations/20261209T1200_a20l_gc_preparar_sin_factura.sql
do $$
declare v_f record; v_src text := (select prosrc from pg_proc where oid = 'public.conta_gc_asientos_preparar(uuid,date,text)'::regprocedure);
begin
  if strpos(v_src, 'v_f := null') > 0 or strpos(v_src, 'null::uuid as id') = 0 then
    raise exception 'PRUEBA A20l · 1: la función sigue dejando v_f sin asignar.'; end if;
  -- Lo mismo que hace ahora la función: el record así se lee sin error.
  select null::uuid as id, null::text as numero, null::numeric as cobrado, null::numeric as total into v_f;
  if v_f.id is not null then raise exception 'PRUEBA A20l · 1: v_f.id no es nulo.'; end if;
  raise notice 'PRUEBA A20l · 1: v_f queda con sus campos a nulo y se puede leer. OK';
end $$;
\i supabase/vuelta-atras/20261209T1200_a20l_gc_preparar_sin_factura.down.sql
do $$ begin
  if strpos((select prosrc from pg_proc where oid = 'public.conta_gc_asientos_preparar(uuid,date,text)'::regprocedure), 'null::uuid as id') > 0 then
    raise exception 'PRUEBA A20l · 2: después de la vuelta atrás, la función sigue con el arreglo.'; end if;
  raise notice 'PRUEBA A20l · 2: la vuelta atrás la deja como estaba. OK';
end $$;
rollback;
