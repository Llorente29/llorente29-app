-- supabase/staging/sql/20261227_1c7u3c_primer_dia_abierto_sin_ejercicio_prueba.sql
--
-- SOLO STAGING (y la base local). Prueba de la 20261227T0700_1c7u3c_primer_dia_abierto_sin_ejercicio, entera en una transacción con ROLLBACK.
-- Con la función nueva puesta, conta_primer_dia_abierto tiene que dar LO MISMO que la lectura día a día de siempre (regla 31: antes y
-- después con la misma vara) para cada día de 2026, con meses cerrados sueltos, un ejercicio que empieza a mitad de mes y uno cerrado.
\set ON_ERROR_STOP on
begin;
do $$ begin
  if exists (select 1 from public.accounts where id = '00000000-0000-0000-0000-000000000001' and name = 'Folvy Interno')
     and exists (select 1 from public.accounts where id = '51ad1792-6629-4ef7-833a-b57b09a86710') then
    raise exception 'PRUEBA TIEMPOS: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if strpos(pg_get_functiondef('public.conta_primer_dia_abierto(uuid,date)'::regprocedure), 'v_sig') = 0 then
    raise exception 'PRUEBA TIEMPOS · 0: falta la 0700 delante.';
  end if;
end $$;

-- La lectura de siempre, día a día, como referencia.
create function pg_temp.dia_a_dia(p_company uuid, p_fecha date) returns date language plpgsql as $$
declare v_d date := p_fecha;
begin
  while v_d <= p_fecha + 400 loop
    if not public.conta_mes_cerrado(p_company, v_d) and not public._s01p_iva_presentado_el(p_company, v_d)
       and exists (select 1 from public.fiscal_year y where y.company_id = p_company and y.status = 'open' and v_d between y.starts_on and y.ends_on
                      and (y.imported_until is null or v_d > y.imported_until)) then
      return v_d;
    end if;
    v_d := v_d + 1;
  end loop;
  return null;
end $$;

do $$
declare a uuid := 'c01a0000-0000-4000-8000-00000000000a'; emp uuid; ej uuid; ej2 uuid; d date; x date; y date; n int := 0; t0 timestamptz; ms numeric;
begin
  -- Empresa propia, sin ejercicios (la de las semillas ya trae su 2025 y su 2026).
  insert into public.company (account_id, legal_name, tax_id, tax_id_type, entity_kind, setup_step, setup_completed_at)
    values (a, 'Prueba TIEMPOS 1c7u3c', 'B97531246', 'nif_es', 'company', 'hecho', now()) returning id into emp;
  -- Ejercicio abierto que empieza a mitad de mes y llega hasta final de 2026, y otro, cerrado, antes.
  insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on, status, imported_until, origin, origin_program)
    values (a, emp, 'P2026', '2026-03-15', '2026-12-31', 'open', '2026-04-10', 'mixed', 'diez') returning id into ej;
  insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on, status)
    values (a, emp, 'P2025', '2025-03-15', '2026-03-14', 'closed') returning id into ej2;
  -- Meses cerrados sueltos (por impuesto presentado y por migración).
  insert into public.fiscal_period_lock (account_id, company_id, fiscal_year_id, month, kind)
    values (a, emp, ej, '2026-05-01', 'tax_filed'), (a, emp, ej, '2026-06-01', 'migrated'), (a, emp, ej, '2026-09-01', 'tax_filed');
  for d in select g::date from generate_series('2025-12-01'::date, '2027-01-31'::date, interval '1 day') g loop
    x := public.conta_primer_dia_abierto(emp, d); y := pg_temp.dia_a_dia(emp, d); n := n + 1;
    if x is distinct from y then raise exception 'PRUEBA TIEMPOS · 2: el %: a saltos %, día a día %.', d, x, y; end if;
  end loop;
  -- Esperado a mano: de mayo y junio salta al 1 de julio; de septiembre, al 1 de octubre; antes de lo importado, al 11 de abril.
  if public.conta_primer_dia_abierto(emp, '2026-05-20') <> '2026-07-01' then raise exception 'PRUEBA TIEMPOS · 3: mayo y junio cerrados deberían dar el 01/07.'; end if;
  if public.conta_primer_dia_abierto(emp, '2026-09-30') <> '2026-10-01' then raise exception 'PRUEBA TIEMPOS · 4: septiembre cerrado debería dar el 01/10.'; end if;
  if public.conta_primer_dia_abierto(emp, '2026-04-01') <> '2026-04-11' then raise exception 'PRUEBA TIEMPOS · 5: lo importado debería dar el 11/04.'; end if;
  t0 := clock_timestamp();
  perform public.conta_primer_dia_abierto(emp, '2025-06-01');
  ms := extract(epoch from clock_timestamp() - t0) * 1000;
  if ms > 100 then raise exception 'PRUEBA TIEMPOS · 6: una fecha de un ejercicio cerrado tardó % ms (debe ser < 100).', round(ms); end if;
  t0 := clock_timestamp();
  if public.conta_primer_dia_abierto(emp, '2028-03-01') is not null then raise exception 'PRUEBA TIEMPOS · 7: sin ejercicio por delante debe dar null.'; end if;
  if (extract(epoch from clock_timestamp() - t0) * 1000) > 100 then raise exception 'PRUEBA TIEMPOS · 8: sin ejercicio por delante tardó demasiado.'; end if;
  raise notice 'PRUEBA TIEMPOS: ok (% días iguales, cerrado en % ms)', n, round(ms);
end $$;
rollback;
