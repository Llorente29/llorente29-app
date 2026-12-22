-- supabase/staging/sql/20261219_indf0_indicadores_lectura_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de la 1215 (20261219T1215_indf0_indicadores_lectura), que el ensayo
-- pone delante en la misma sesión. Todo en una transacción con ROLLBACK. Nombra lo que añade:
-- public._conta_desp_ind_cuota(uuid), public._conta_desp_ind_mes(uuid, date, jsonb) y
-- public.conta_desp_indicadores(uuid, date, numeric, numeric, numeric).
--
-- Cuenta A de la semilla C01 (administradora a1; a6 sin administrar el despacho) y la B (b1). Datos inventados: seis
-- clientes de DiezREC con códigos 9001…9006 y «Cliente inventado N», de septiembre de 2024 a noviembre de 2026.
-- Solo escribe (y deshace) en conta_cegid_factura: NINGUNA tabla de cobros ni de recibos.
--   1 · C1 de noviembre de 2026 = 730 € (4 clientes); su puente frente a octubre: alta +80, subida +30, baja −150.
--       Frente a noviembre de 2025 (800 €), −8,8 %: «fuera» con su umbral escrito.
--   2 · C3 = 2 de 5 (40 %); C5 = 500 € en 12 meses; R0 con 7.500 € de coste = 24,1 % («vigilar», objetivo 25 %).
--   3 · R2 «24 meses sin tocar» = 1 de 4 (100 €/mes). Concentración: el mayor, 45,2 % (salta).
--   4 · Sin coste, R0 dice lo que falta (nunca un cero). Con el mes de hace 30 meses, «Sin serie todavía» (falta).
--   5 · a6 (no administra) y la B: 42501. Un coste negativo: 22023.
--   6 · Un 001 marcado extraordinario no es cuota; el mismo código en dos empresas son dos clientes; S1 y la deuda son
--       del mes pedido. Y la medida de la regla 31 (C1, C3 y K2 de noviembre y su tiempo), antes y con los inventados.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA IND0: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_desp_indicadores(uuid,date,numeric,numeric,numeric)') is null then raise exception 'PRUEBA IND0 · 0: falta la 1215 delante.'; end if;
end $$;

-- Regla 31 · La medida, con la misma vara antes y después: C1, C3 y K2 de noviembre de 2026 y el tiempo de la llamada,
-- primero sobre la población de staging (lo que haya en la cuenta A) y después con los inventados de abajo.
create function pg_temp.medir(p_que text) returns void language plpgsql as $m$
declare t0 timestamptz := clock_timestamp(); r jsonb;
begin
  r := public.conta_desp_indicadores('c01a0000-0000-4000-8000-00000000000a', date '2026-11-01');
  raise notice 'REGLA 31 · % · noviembre 2026 · C1 % · C3 % · K2 % · % ms', p_que,
    coalesce(r -> 'c1' ->> 'valor', 'sin dato'), coalesce(r -> 'c3' ->> 'valor', 'sin dato'), coalesce(r -> 'k2' ->> 'valor', 'sin dato'),
    round(extract(epoch from clock_timestamp() - t0) * 1000);
end $m$;
grant execute on function pg_temp.medir(text) to authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
select pg_temp.medir('población de staging (cuenta A)');
reset role;

-- Preparación (como dueño): las facturas inventadas de DiezREC en una empresa de la cuenta A.
delete from public.conta_cegid_factura where account_id = 'c01a0000-0000-4000-8000-00000000000a';
with emp as (select id from public.company where account_id = 'c01a0000-0000-4000-8000-00000000000a' order by id limit 1),
meses as (select generate_series(date '2024-09-01', date '2026-11-01', interval '1 month')::date m),
cuota as (
  select m, 9001 cli, 100::numeric v from meses
  union all select m, 9002, case when m < date '2026-01-01' then 200 else 220 end from meses
  union all select m, 9003, 150 from meses where m <= date '2026-10-01'
  union all select m, 9004, 80 from meses where m = date '2026-11-01'
  union all select m, 9005, case when m < date '2026-11-01' then 300 else 330 end from meses
  union all select m, 9006, 50 from meses where m <= date '2026-03-01'
)
insert into public.conta_cegid_factura (company_id, account_id, ejercicio, serie, codigo, cliente, nombre_fiscal, fecha_cegid, base, iva, total, lineas, leido_at)
select emp.id, 'c01a0000-0000-4000-8000-00000000000a', extract(year from c.m)::int, 'PR',
       (row_number() over (order by c.m, c.cli))::int, c.cli, 'Cliente inventado ' || (c.cli - 9000),
       to_char(c.m + 14, 'YYYYMMDD')::bigint, c.v + case when c.cli = 9001 and c.m = date '2026-04-01' then 500 else 0 end, 0,
       c.v + case when c.cli = 9001 and c.m = date '2026-04-01' then 500 else 0 end,
       jsonb_build_array(jsonb_build_object('codigoConcepto', '001', 'base', c.v))
         || case when c.cli = 9001 and c.m = date '2026-04-01' then jsonb_build_array(jsonb_build_object('codigoConcepto', '002', 'base', 500)) else '[]'::jsonb end,
       now()
  from cuota c, emp;

-- ── 1 a 4 · La administradora de A ─────────────────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; r jsonb; p jsonb;
begin
  r := public.conta_desp_indicadores(a, date '2026-11-01', 7000, 500, 25);
  if (r -> 'c1' ->> 'valor')::numeric <> 730 or (r -> 'c1' ->> 'clientes')::int <> 4 then raise exception 'PRUEBA IND0 · 1a: C1 730 y 4. Sale %', r -> 'c1'; end if;
  p := r -> 'c1' -> 'puente';
  if (p -> 'altas' ->> 'eur')::numeric <> 80 or (p -> 'subidas' ->> 'eur')::numeric <> 30 or (p -> 'bajas' ->> 'eur')::numeric <> -150
     or (p -> 'bajadas' ->> 'n')::int <> 0 then raise exception 'PRUEBA IND0 · 1b: el puente. Sale %', p; end if;
  if (r -> 'c1' ->> 'crec_anual_pct')::numeric <> -8.8 or r -> 'c1' ->> 'estado' <> 'fuera' or coalesce(r -> 'c1' ->> 'umbral', '') = '' then
    raise exception 'PRUEBA IND0 · 1c: −8,8 %% fuera, con umbral. Sale %', r -> 'c1'; end if;
  if (r -> 'c3' ->> 'valor')::numeric <> 40 or (r -> 'c3' -> 'detalle' ->> 'perdidos')::int <> 2 then raise exception 'PRUEBA IND0 · 2a: C3. Sale %', r -> 'c3'; end if;
  if (r -> 'c5' ->> 'valor')::numeric <> 500 then raise exception 'PRUEBA IND0 · 2b: C5 500. Sale %', r -> 'c5'; end if;
  if (r -> 'r0' ->> 'ingresos')::numeric <> 9880 or (r -> 'r0' ->> 'pct')::numeric <> 24.1 or r -> 'r0' ->> 'estado' <> 'vigilar' then
    raise exception 'PRUEBA IND0 · 2c: R0 9.880 € y 24,1 %% vigilar. Sale %', r -> 'r0'; end if;
  if r -> 'r0' ->> 'umbral' <> 'En objetivo ≥ 25 % · vigilar desde el 20 % · fuera por debajo' then raise exception 'PRUEBA IND0 · 2d: umbral con coma. Sale %', r -> 'r0'; end if;
  if (r -> 'r2' ->> 'valor')::int <> 1 or (r -> 'r2' ->> 'clientes')::int <> 4 or (r -> 'r2' ->> 'eur_mes')::numeric <> 100 then
    raise exception 'PRUEBA IND0 · 3a: R2 1 de 4. Sale %', r -> 'r2'; end if;
  if (r -> 'avisos' -> 'concentracion' ->> 'top1_pct')::numeric <> 45.2 or not (r -> 'avisos' -> 'concentracion' ->> 'salta')::boolean then
    raise exception 'PRUEBA IND0 · 3b: concentración. Sale %', r -> 'avisos'; end if;
  if jsonb_array_length(r -> 'serie') <> 13 or (r -> 'serie' -> 12 ->> 'c1')::numeric <> 730 then raise exception 'PRUEBA IND0 · 3c: serie de 13. Sale %', r -> 'serie'; end if;
  if r -> 's1' ->> 'umbral' is null or r -> 'k2' ->> 'umbral' is null then raise exception 'PRUEBA IND0 · 3d: umbrales. Sale %', r; end if;

  r := public.conta_desp_indicadores(a, date '2026-11-01');
  if r -> 'r0' -> 'pct' <> 'null'::jsonb or r -> 'r0' ->> 'falta' not like 'Falta el coste%' then raise exception 'PRUEBA IND0 · 4a: sin coste. Sale %', r -> 'r0'; end if;
  r := public.conta_desp_indicadores(a, date '2024-10-01');
  if r -> 'c3' -> 'valor' <> 'null'::jsonb or r -> 'c3' ->> 'falta' is null or r -> 'r2' ->> 'falta' not like 'Hacen falta 24 meses%' then
    raise exception 'PRUEBA IND0 · 4b: sin historia, falta. Sale %', r; end if;

  begin perform public.conta_desp_indicadores(a, null, -1, 0); raise exception 'PRUEBA IND0 · 5c: coste negativo';
  exception when sqlstate '22023' then null; end;
end $$;

-- ── 5 · Quien no administra A, y la B ───────────────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a6', 'role', 'authenticated')::text, true);
do $$ begin
  begin perform public.conta_desp_indicadores('c01a0000-0000-4000-8000-00000000000a'); raise exception 'PRUEBA IND0 · 5a: a6 no administra';
  exception when sqlstate '42501' then null; end;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'c01b0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
do $$ begin
  begin perform public.conta_desp_indicadores('c01a0000-0000-4000-8000-00000000000a'); raise exception 'PRUEBA IND0 · 5b: la B no ve la A';
  exception when sqlstate '42501' then null; end;
  begin perform public._conta_desp_ind_cuota('c01a0000-0000-4000-8000-00000000000a'); raise exception 'PRUEBA IND0 · 5d: la interna no se llama';
  exception when sqlstate '42501' then null; end;
end $$;
reset role;

-- ── 6 · Lo de la revisión: un 001 marcado extraordinario no es cuota; el mismo código en dos empresas son dos clientes;
-- S1 es del mes pedido. Cada caso, en su punto de guardado y deshecho.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
select pg_temp.medir('con los inventados de la prueba');
reset role;
savepoint s6a;
insert into public.conta_cegid_concepto (company_id, account_id, codigo, descripcion, extraordinario, leido_at)
select company_id, account_id, '001', 'Concepto inventado marcado extraordinario', true, now()
  from public.conta_cegid_factura where account_id = 'c01a0000-0000-4000-8000-00000000000a' limit 1;
set local role authenticated;
do $$ declare r jsonb; begin
  r := public.conta_desp_indicadores('c01a0000-0000-4000-8000-00000000000a', date '2026-11-01');
  if r -> 'c1' -> 'valor' <> 'null'::jsonb or (r -> 'c5' ->> 'valor')::numeric <= 500 then
    raise exception 'PRUEBA IND0 · 6a: un 001 extraordinario no es cuota y sí es no recurrente. Sale c1 % c5 %', r -> 'c1', r -> 'c5'; end if;
end $$;
reset role;
rollback to savepoint s6a;
savepoint s6b;
insert into public.conta_cegid_factura (company_id, account_id, ejercicio, serie, codigo, cliente, nombre_fiscal, fecha_cegid, base, iva, total, lineas, leido_at)
select c.id, 'c01a0000-0000-4000-8000-00000000000a', 2026, 'PR', 9999, 9001, 'Otro cliente inventado', 20261115, 40, 0, 40,
       jsonb_build_array(jsonb_build_object('codigoConcepto', '001', 'base', 40)), now()
  from public.company c where c.account_id = 'c01a0000-0000-4000-8000-00000000000a'
   and c.id <> (select company_id from public.conta_cegid_factura where account_id = 'c01a0000-0000-4000-8000-00000000000a' and serie = 'PR' limit 1)
 order by c.id limit 1;
set local role authenticated;
do $$ declare r jsonb; begin
  r := public.conta_desp_indicadores('c01a0000-0000-4000-8000-00000000000a', date '2026-11-01');
  if (r -> 'c1' ->> 'valor')::numeric <> 770 or (r -> 'c1' ->> 'clientes')::int <> 5 or (r -> 'c1' -> 'puente' -> 'altas' ->> 'n')::int <> 2 then
    raise exception 'PRUEBA IND0 · 6b: el 9001 de otra empresa es otro cliente (770 €, 5 clientes, 2 altas). Sale %', r -> 'c1'; end if;
  if r -> 's1' ->> 'mes' <> '2026-11-01' or not (r -> 's1' ? 'incompleto') then raise exception 'PRUEBA IND0 · 6c: S1 del mes pedido, con «incompleto». Sale %', r -> 's1'; end if;
  if r -> 'avisos' -> 'deuda_60' ->> 'corte' <> '2026-11-30' then raise exception 'PRUEBA IND0 · 6d: deuda al último día del mes. Sale %', r -> 'avisos'; end if;
end $$;
reset role;
rollback to savepoint s6b;
select 'PRUEBA IND0: todo en verde' as resultado;
rollback;
