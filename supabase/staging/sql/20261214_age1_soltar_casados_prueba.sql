-- supabase/staging/sql/20261214_age1_soltar_casados_prueba.sql
--
-- SOLO STAGING. Prueba del AGE1 (20261214T0800_age1_soltar_casados_autonoma), que el ensayo de staging pone delante en la
-- misma sesión. Todo en una transacción con ROLLBACK: staging no cambia.
-- Lo que cambia (datos): public.bank_match, public.bank_movement y public.conta_gc_payout de la empresa de la autónoma, que
-- en staging no está; y crea public.conta_age1_antes (el respaldo) solo si la encuentra.
--
-- Sin datos: los 5 casados son de la autónoma y solo están en producción. La prueba con datos es el ensayo de producción,
-- que aplica la tanda y la deshace dentro de su transacción y compara las cuentas «como antes». Aquí:
--   1. Lo que la 0800 usa existe con su firma de producción: _bank_casado_soltar(uuid,text,text) y conta_gc_payout.match_id.
--   2. La 0800 (delante) no ha tocado nada: sin la empresa, ni respaldo ni casados deshechos con su motivo.
--   3. Pasar la 0800 otra vez tampoco hace nada, y la vuelta atrás sin respaldo no hace nada.
-- sin usuario: la 0800 y su vuelta atrás son un arreglo de datos que corre como el dueño de la base en la tanda (no lo llama
-- nadie desde la app), y esta prueba no ejecuta ninguna función como persona.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA AGE1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '60s';

-- 1 · Lo que usa
do $$ begin
  if to_regprocedure('public._bank_casado_soltar(uuid,text,text)') is null then raise exception 'PRUEBA AGE1 · 1: falta _bank_casado_soltar(uuid,text,text)'; end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_gc_payout' and column_name = 'match_id') then
    raise exception 'PRUEBA AGE1 · 1: falta conta_gc_payout.match_id';
  end if;
  raise notice 'AGE1 · 1 · lo que usa la 0800 está ✓';
end $$;

-- 2 · La 0800 no ha tocado nada
do $$ begin
  if to_regclass('public.conta_age1_antes') is not null then raise exception 'PRUEBA AGE1 · 2: hay respaldo sin la empresa de la autónoma'; end if;
  if exists (select 1 from public.bank_match where undo_reason like 'AGE1 · %') then raise exception 'PRUEBA AGE1 · 2: hay casados soltados por la 0800'; end if;
  raise notice 'AGE1 · 2 · la 0800 no toca nada en staging ✓';
end $$;

-- 3 · Otra vez, y la vuelta atrás
\i supabase/migrations/20261214T0800_age1_soltar_casados_autonoma.sql
\i supabase/vuelta-atras/20261214T0800_age1_soltar_casados_autonoma.down.sql
do $$ begin
  if to_regclass('public.conta_age1_antes') is not null then raise exception 'PRUEBA AGE1 · 3: queda respaldo'; end if;
  raise notice 'AGE1 · 3 · otra vez y la vuelta atrás, sin efecto ✓';
end $$;

rollback;
