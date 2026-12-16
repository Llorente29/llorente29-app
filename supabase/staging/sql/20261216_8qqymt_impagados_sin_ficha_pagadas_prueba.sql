-- supabase/staging/sql/20261216_8qqymt_impagados_sin_ficha_pagadas_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261216T1930_8qqymt_impagados_sin_ficha_pagadas, que el ensayo pone delante. Todo en una
-- transacción con ROLLBACK. Empresa de la gestoría de ejemplo, datos inventados (T11).
-- Lo que cambia: el resumen «sin_ficha» de conta_impagados no cuenta la cuota devuelta que ya está pagada.
--   1. Dos cuotas devueltas de noviembre que no están en ningún recibo: el resumen cuenta 2 y 280,00 €.
--   2. Una se da por pagada por otra vía: el resumen cuenta 1 y 159,00 €.
--   3. Un cobro del banco casado a la otra cuota: el resumen cuenta 0 y 0,00 €.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA 8QQYMT: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if position('_conta_cuota_devuelta_pagada' in pg_get_functiondef('public.conta_impagados(uuid,date)'::regprocedure)) = 0 then
    raise exception 'PRUEBA 8QQYMT · 0: falta la 20261216T1930 delante.';
  end if;
end $$;
set local statement_timeout = '60s';
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"service_role"}', true);

do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; e constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
        j jsonb; base_c bigint; base_n int;
begin
  -- lo que ya hubiera sin ficha en esta base de pruebas
  j := public.conta_impagados(e, date '2026-12-16');
  base_n := (j #>> '{sin_ficha,cuotas}')::int; base_c := (j #>> '{sin_ficha,cent}')::bigint;
  insert into public.conta_gc_cobro (company_id, gc_id, account_id, estado, fecha, importe)
    values (e, 'PM8QQYMT0000000000000000001', a, 'failed', date '2026-11-04', 121.00),
           (e, 'PM8QQYMT0000000000000000002', a, 'failed', date '2026-11-04', 159.00);

  -- 1 · las dos cuentan
  j := public.conta_impagados(e, date '2026-12-16');
  if (j #>> '{sin_ficha,cuotas}')::int <> base_n + 2 or (j #>> '{sin_ficha,cent}')::bigint <> base_c + 28000 then
    raise exception 'PRUEBA 8QQYMT · 1: el resumen dice % y % (antes % y %).', j #>> '{sin_ficha,cuotas}', j #>> '{sin_ficha,cent}', base_n, base_c;
  end if;

  -- 2 · una pagada por otra vía
  insert into public.conta_gc_cobro_otra_via (company_id, gc_id, account_id, via, fecha, nota)
    values (e, 'PM8QQYMT0000000000000000001', a, 'transferencia', date '2026-11-12', 'PRUEBA 8QQYMT');
  j := public.conta_impagados(e, date '2026-12-16');
  if (j #>> '{sin_ficha,cuotas}')::int <> base_n + 1 or (j #>> '{sin_ficha,cent}')::bigint <> base_c + 15900 then
    raise exception 'PRUEBA 8QQYMT · 2: el resumen dice % y % (antes % y %).', j #>> '{sin_ficha,cuotas}', j #>> '{sin_ficha,cent}', base_n, base_c;
  end if;

  -- 3 · la otra pagada también (por otra vía): ya no queda nada de las dos
  insert into public.conta_gc_cobro_otra_via (company_id, gc_id, account_id, via, fecha, nota)
    values (e, 'PM8QQYMT0000000000000000002', a, 'transferencia', date '2026-11-12', 'PRUEBA 8QQYMT');
  j := public.conta_impagados(e, date '2026-12-16');
  if (j #>> '{sin_ficha,cuotas}')::int <> base_n or (j #>> '{sin_ficha,cent}')::bigint <> base_c then
    raise exception 'PRUEBA 8QQYMT · 3: el resumen dice % y % (antes % y %).', j #>> '{sin_ficha,cuotas}', j #>> '{sin_ficha,cent}', base_n, base_c;
  end if;
  raise notice 'PRUEBA 8QQYMT: sin_ficha cuenta 2 devueltas, 1 con una pagada y 0 con las dos pagadas.';
end $$;
rollback;
