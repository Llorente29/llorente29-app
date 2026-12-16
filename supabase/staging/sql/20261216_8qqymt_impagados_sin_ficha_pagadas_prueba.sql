-- supabase/staging/sql/20261216_8qqymt_impagados_sin_ficha_pagadas_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261216T1930_8qqymt_impagados_sin_ficha_pagadas, que el ensayo pone delante. Todo en una
-- transacción con ROLLBACK. Empresa de la gestoría de ejemplo, datos inventados (T11).
-- Lo que cambia: el resumen «sin_ficha» de conta_impagados no cuenta la cuota devuelta que ya está pagada.
--   1. Dos cuotas devueltas de noviembre fuera de recibos, de un pagador CON ficha: el resumen cuenta 2 y 280,00 €.
--   2. Una se da por pagada por otra vía: cuenta 1 y 159,00 €. Con las dos pagadas: 0 y 0,00 €.
--   3. Una cuota pagada de un pagador SIN ficha sigue contando (como en la pantalla): 1 y 50,00 €.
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
        j jsonb; base_c bigint; base_n int; p uuid;
begin
  j := public.conta_impagados(e, date '2026-12-16');
  base_n := (j #>> '{sin_ficha,cuotas}')::int; base_c := (j #>> '{sin_ficha,cent}')::bigint;
  insert into public.party (account_id, name, tax_id) values (a, 'Cliente 8QQYMT Con Ficha', 'B00000786') returning id into p;
  insert into public.conta_gc_mandato (company_id, gc_id, account_id, gc_cliente_id) values (e, 'MD8QQYMT01', a, 'CU8QQYMT01'), (e, 'MD8QQYMT02', a, 'CU8QQYMT02');
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, gc_cliente_id) values (e, p, a, 'CU8QQYMT01');
  insert into public.conta_gc_cobro (company_id, gc_id, account_id, estado, fecha, importe, mandato_gc_id)
    values (e, 'PM8QQYMT0000000000000000001', a, 'failed', date '2026-11-04', 121.00, 'MD8QQYMT01'),
           (e, 'PM8QQYMT0000000000000000002', a, 'failed', date '2026-11-04', 159.00, 'MD8QQYMT01');

  j := public.conta_impagados(e, date '2026-12-16');
  if (j #>> '{sin_ficha,cuotas}')::int <> base_n + 2 or (j #>> '{sin_ficha,cent}')::bigint <> base_c + 28000 then
    raise exception 'PRUEBA 8QQYMT · 1: el resumen dice % y % (antes % y %).', j #>> '{sin_ficha,cuotas}', j #>> '{sin_ficha,cent}', base_n, base_c;
  end if;

  insert into public.conta_gc_cobro_otra_via (company_id, gc_id, account_id, via, fecha, nota)
    values (e, 'PM8QQYMT0000000000000000001', a, 'transferencia', date '2026-11-12', 'PRUEBA 8QQYMT');
  j := public.conta_impagados(e, date '2026-12-16');
  if (j #>> '{sin_ficha,cuotas}')::int <> base_n + 1 or (j #>> '{sin_ficha,cent}')::bigint <> base_c + 15900 then
    raise exception 'PRUEBA 8QQYMT · 2: el resumen dice % y % (antes % y %).', j #>> '{sin_ficha,cuotas}', j #>> '{sin_ficha,cent}', base_n, base_c;
  end if;
  insert into public.conta_gc_cobro_otra_via (company_id, gc_id, account_id, via, fecha, nota)
    values (e, 'PM8QQYMT0000000000000000002', a, 'transferencia', date '2026-11-12', 'PRUEBA 8QQYMT');
  j := public.conta_impagados(e, date '2026-12-16');
  if (j #>> '{sin_ficha,cuotas}')::int <> base_n or (j #>> '{sin_ficha,cent}')::bigint <> base_c then
    raise exception 'PRUEBA 8QQYMT · 2b: el resumen dice % y % (antes % y %).', j #>> '{sin_ficha,cuotas}', j #>> '{sin_ficha,cent}', base_n, base_c;
  end if;

  -- 3 · pagador sin ficha, cuota pagada: sigue contando
  insert into public.conta_gc_cobro (company_id, gc_id, account_id, estado, fecha, importe, mandato_gc_id)
    values (e, 'PM8QQYMT0000000000000000003', a, 'failed', date '2026-11-04', 50.00, 'MD8QQYMT02');
  insert into public.conta_gc_cobro_otra_via (company_id, gc_id, account_id, via, fecha, nota)
    values (e, 'PM8QQYMT0000000000000000003', a, 'transferencia', date '2026-11-12', 'PRUEBA 8QQYMT');
  j := public.conta_impagados(e, date '2026-12-16');
  if (j #>> '{sin_ficha,cuotas}')::int <> base_n + 1 or (j #>> '{sin_ficha,cent}')::bigint <> base_c + 5000 then
    raise exception 'PRUEBA 8QQYMT · 3: el resumen dice % y % (antes % y %).', j #>> '{sin_ficha,cuotas}', j #>> '{sin_ficha,cent}', base_n, base_c;
  end if;
  raise notice 'PRUEBA 8QQYMT: con ficha y pagada no cuenta; sin ficha, sí.';
end $$;
rollback;
