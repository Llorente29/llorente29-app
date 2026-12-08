-- supabase/staging/sql/20261216_bancos_deshacer_misma_fecha_prueba.sql
--
-- SOLO STAGING. Prueba de 20261216T0200_bancos_deshacer_contraasiento_misma_fecha, que el ensayo de staging pone
-- delante en la misma sesión. Todo en una transacción con ROLLBACK: staging no cambia. Nombra lo que cambia:
-- public.bank_deshacer.
--
-- En la cuenta del núcleo, como su persona, con lo que monta la semilla R08 (e2e_r08_preparar: un banco con su 572 y
-- los movimientos de noviembre). Por sus CAMINOS (regla 10):
--   0. La 0200 está delante.
--   1. Conciliar dos gastos (13/11 y 14/11): los dos asientos, validados; el del 13/11 ya no es el último.
--   2. Deshacer el del 13/11: se anula con su contraasiento (detrás hay otro) y el contraasiento lleva el 13/11. El
--      saldo de la 572 y el de la cuenta de gasto, a cualquier fecha (12/11, 13/11, 30/11 y 31/12), con
--      bank_saldo_diario y con bank_saldos_cuentas (la del cuadre de Bancos › Movimientos), es el de antes de
--      conciliarlo: como si no hubiera pasado nada. El movimiento, pendiente otra vez.
--   3. Conciliarlo otra vez: validado; el saldo, el de conciliado.
--   4. La vuelta atrás: deshacer el del 14/11, que no es el último, vuelve a fechar el contraasiento hoy (la del R08); y otra vez
--      delante, con la fecha del anulado.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA BANCOS MISMA FECHA: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if strpos(pg_get_functiondef('public.bank_deshacer(uuid,text)'::regprocedure), 'v_e.entry_date, public.conta_nombre_actor()') = 0 then
    raise exception 'PRUEBA BANCOS MISMA FECHA · 0: falta la 0200 delante.';
  end if;
  if to_regprocedure('public.e2e_r08_preparar(text,text)') is null then
    raise exception 'PRUEBA BANCOS MISMA FECHA · 0: falta la semilla R08 (seed_r08_conciliar_staging.sql).';
  end if;
end $$;
set local statement_timeout = '180s';

create temp table _bf (k text primary key, v text) on commit drop;
grant all on _bf to authenticated;
create function pg_temp.p(k text) returns text language sql as $$ select v from _bf where _bf.k = $1 $$;
create function pg_temp.n(caso text) returns uuid language sql as $$ select (pg_temp.p('nov')::jsonb->>caso)::uuid $$;
create function pg_temp.cuenta(c text, imp numeric) returns jsonb language sql as $$
  select jsonb_build_object('tipo', 'cuenta', 'concepto', 'Prueba misma fecha', 'lineas', jsonb_build_array(jsonb_build_object('cuenta', c, 'importe', imp))) $$;
-- Los saldos de la 572 y de la 628 a cuatro fechas, con las dos varas (la del diario y la del cuadre de Bancos).
create function pg_temp.saldos() returns jsonb language sql as $$
  select jsonb_object_agg(c || ' ' || d, jsonb_build_array(
           public.bank_saldo_diario(pg_temp.p('e')::uuid, d, c),
           coalesce((select x.saldo from public.bank_saldos_cuentas(pg_temp.p('e')::uuid, d, array[c]) x where x.cuenta = c), 0)))
    from unnest(array[pg_temp.p('c572'), '62800000']) c, unnest(array[date '2026-11-12', date '2026-11-13', date '2026-11-30', date '2026-12-31']) d $$;
create function pg_temp.match(m uuid) returns uuid language sql as $$ select id from public.bank_match where movement_id = m and status = 'vivo' $$;
grant execute on all functions in schema pg_temp to authenticated;

select set_config('request.jwt.claims', json_build_object('sub', 'c0e20000-0000-4000-8000-0000000000e1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare r jsonb;
begin
  r := public.e2e_r08_preparar('bmf', '2026-11-12.1');
  insert into _bf values ('e', r->>'empresa'), ('c572', r->>'cuenta572'), ('nov', (r->'noviembre')::text);
end $$;

-- 1 · Conciliar los dos gastos -----------------------------------------------------------------------------------
do $$
declare g1 uuid := pg_temp.n('gasto1'); g2 uuid := pg_temp.n('gasto2');
begin
  insert into _bf values ('s0', pg_temp.saldos()::text);
  perform public.bank_casar(g1, pg_temp.cuenta('62800000', 18.87), 'probable', 'Lo dijiste tú: papelería.', '[]'::jsonb, 'persona', null);
  perform public.bank_casar(g2, pg_temp.cuenta('62600000', 0.30), 'probable', 'Lo dijiste tú: comisión.', '[]'::jsonb, 'persona', null);
  if (select e.status from public.bank_match b join public.journal_entry e on e.id = b.journal_entry_id where b.id = pg_temp.match(g1)) <> 'validado'
     or (select e.status from public.bank_match b join public.journal_entry e on e.id = b.journal_entry_id where b.id = pg_temp.match(g2)) <> 'validado' then
    raise exception 'PRUEBA BANCOS MISMA FECHA · 1: los dos asientos no quedan validados.';
  end if;
  insert into _bf values ('s1', pg_temp.saldos()::text), ('a1', (select journal_entry_id::text from public.bank_match where id = pg_temp.match(g1)));
  if pg_temp.p('s1') = pg_temp.p('s0') then raise exception 'PRUEBA BANCOS MISMA FECHA · 1: conciliar no mueve los saldos: la prueba no distinguiría.'; end if;
  raise notice '1 OK: los dos gastos conciliados y validados; los saldos: %', pg_temp.p('s1');
end $$;

-- 2 · Deshacer el del 13/11, que no es el último ----------------------------------------------------------------
do $$
declare g1 uuid := pg_temp.n('gasto1'); r jsonb; a uuid := pg_temp.p('a1')::uuid; c public.journal_entry;
begin
  r := public.bank_deshacer(pg_temp.match(g1), 'Prueba misma fecha: me equivoqué de cuenta');
  select * into c from public.journal_entry where reverses_entry_id = a;
  if (select status from public.journal_entry where id = a) <> 'anulado' or c.id is null or c.status <> 'validado'
     or r->>'asiento' not like '%se anula con un contraasiento%' then
    raise exception 'PRUEBA BANCOS MISMA FECHA · 2: el asiento queda %, contraasiento % (%), dice «%».',
      (select status from public.journal_entry where id = a), c.id, c.status, r->>'asiento';
  end if;
  if c.entry_date <> date '2026-11-13' or c.entry_date <> (select entry_date from public.journal_entry where id = a) then
    raise exception 'PRUEBA BANCOS MISMA FECHA · 2: el contraasiento lleva el % y el anulado el 13/11.', c.entry_date;
  end if;
  if (select status from public.bank_movement where id = g1) <> 'pendiente' then raise exception 'PRUEBA BANCOS MISMA FECHA · 2: el movimiento no vuelve a pendiente.'; end if;
  -- Como si no hubiera pasado nada: los saldos, a cada fecha y con las dos varas, los de antes de conciliarlo
  -- (el 14/11 sigue conciliado: a partir de ahí, la 572 lleva su −0,30; la 628 no lo lleva).
  if pg_temp.saldos() <> (select jsonb_object_agg(k, case when k like '62800000%' then v
                                                         when k like '% 2026-11-12' or k like '% 2026-11-13' then v
                                                         else jsonb_build_array((v->>0)::numeric - 0.30, (v->>1)::numeric - 0.30) end)
                            from jsonb_each(pg_temp.p('s0')::jsonb) x(k, v)) then
    raise exception 'PRUEBA BANCOS MISMA FECHA · 2: deshecho, los saldos no son los de antes. Antes %, ahora %.', pg_temp.p('s0'), pg_temp.saldos();
  end if;
  raise notice '2 OK: deshecho el del 13/11 («%»): contraasiento del 13/11; la 572 y la 628 a cada fecha, como si no hubiera pasado nada: %', r->>'asiento', pg_temp.saldos();
end $$;

-- 3 · Conciliarlo otra vez ---------------------------------------------------------------------------------------
do $$
declare g1 uuid := pg_temp.n('gasto1');
begin
  perform public.bank_casar(g1, pg_temp.cuenta('62800000', 18.87), 'probable', 'Lo dijiste tú: papelería.', '[]'::jsonb, 'persona', null);
  if pg_temp.saldos() <> pg_temp.p('s1')::jsonb then
    raise exception 'PRUEBA BANCOS MISMA FECHA · 3: conciliado otra vez, los saldos no son los de conciliado (% / %).', pg_temp.saldos(), pg_temp.p('s1');
  end if;
  raise notice '3 OK: conciliado otra vez: validado, y los saldos, los de conciliado.';
end $$;
reset role;

-- 4 · La vuelta atrás, y otra vez delante ------------------------------------------------------------------------
\i supabase/vuelta-atras/20261216T0200_bancos_deshacer_contraasiento_misma_fecha.down.sql
select set_config('request.jwt.claims', json_build_object('sub', 'c0e20000-0000-4000-8000-0000000000e1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare g2 uuid := pg_temp.n('gasto2'); a uuid;
begin
  if strpos(pg_get_functiondef('public.bank_deshacer(uuid,text)'::regprocedure), 'v_e.entry_date, public.conta_nombre_actor()') > 0 then
    raise exception 'PRUEBA BANCOS MISMA FECHA · 4: la vuelta atrás no la deja como la del R08.';
  end if;
  -- Detrás del del 14/11 hay otros (el contraasiento y el 13/11 conciliado otra vez): con la del R08, su
  -- contraasiento lleva la fecha de hoy.
  a := (select journal_entry_id from public.bank_match where id = pg_temp.match(g2));
  perform public.bank_deshacer(pg_temp.match(g2), 'Prueba misma fecha: la vuelta atrás');
  if (select entry_date from public.journal_entry where reverses_entry_id = a) <> current_date then
    raise exception 'PRUEBA BANCOS MISMA FECHA · 4: con la vuelta atrás, el contraasiento lleva el % y no hoy.', (select entry_date from public.journal_entry where reverses_entry_id = a);
  end if;
  raise notice '4 OK: la vuelta atrás vuelve a la del R08 (el contraasiento, hoy).';
end $$;
reset role;
\i supabase/migrations/20261216T0200_bancos_deshacer_contraasiento_misma_fecha.sql
do $$ begin
  if strpos(pg_get_functiondef('public.bank_deshacer(uuid,text)'::regprocedure), 'v_e.entry_date, public.conta_nombre_actor()') = 0 then
    raise exception 'PRUEBA BANCOS MISMA FECHA · 4: otra vez delante, no queda con la fecha del anulado.';
  end if;
  raise notice '4 OK: y otra vez delante.';
end $$;

rollback;
