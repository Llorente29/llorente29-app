-- supabase/staging/sql/20261209_a20k_x36_cuadra_una_vez_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261209T1100 (A20k · el cuadre del X36, una vez por transacción), con \i dentro de la
-- transacción y ROLLBACK: staging no cambia.
--   1. La 1100: la misma firma, y con una empresa que no existe da «no cuadra» (como antes) y deja guardado el cuadre.
--   2. La segunda llamada de la misma transacción lee lo guardado: con la variable puesta a «cuadra», devuelve que cuadra
--      sin volver a calcular.
--   3. Otra empresa u otro mes no leen lo guardado de esta.
--   4. La vuelta atrás: la función, como estaba (sin la variable).

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA A20k: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
create temp table _antes on commit drop as select md5((select prosrc from pg_proc where oid = 'public._conta_x36_cuadra(uuid,date)'::regprocedure)) h;
\i supabase/migrations/20261209T1100_a20k_x36_cuadra_una_vez.sql
do $$
declare v_e constant uuid := 'aaaaaaaa-0000-4000-8000-0000000a2001';
begin
  if public._conta_x36_cuadra(v_e, date '2026-11-01') then raise exception 'PRUEBA A20k · 1: una empresa que no existe cuadra.'; end if;
  if current_setting('conta_x36.cuadra_aaaaaaaa000040008000' || '0000000a2001' || '_202611', true) is distinct from 'f' then
    raise exception 'PRUEBA A20k · 1: no ha guardado el cuadre en la transacción.'; end if;
  raise notice 'PRUEBA A20k · 1: no cuadra, como antes, y queda guardado. OK';
  perform set_config('conta_x36.cuadra_aaaaaaaa0000400080000000000a2001_202611', 't', true);
  if not public._conta_x36_cuadra(v_e, date '2026-11-01') then raise exception 'PRUEBA A20k · 2: no ha leído lo guardado.'; end if;
  raise notice 'PRUEBA A20k · 2: la segunda llamada lee lo guardado. OK';
  if public._conta_x36_cuadra(v_e, date '2026-12-01') or public._conta_x36_cuadra('aaaaaaaa-0000-4000-8000-0000000a2002', date '2026-11-01') then
    raise exception 'PRUEBA A20k · 3: otra empresa u otro mes leen lo guardado.'; end if;
  raise notice 'PRUEBA A20k · 3: otra empresa u otro mes calculan el suyo. OK';
end $$;
\i supabase/vuelta-atras/20261209T1100_a20k_x36_cuadra_una_vez.down.sql
do $$ begin
  if (select h from _antes) <> md5((select prosrc from pg_proc where oid = 'public._conta_x36_cuadra(uuid,date)'::regprocedure)) then
    raise exception 'PRUEBA A20k · 4: después de la vuelta atrás, la función no es la de antes.'; end if;
  raise notice 'PRUEBA A20k · 4: la vuelta atrás la deja como estaba. OK';
end $$;
rollback;
