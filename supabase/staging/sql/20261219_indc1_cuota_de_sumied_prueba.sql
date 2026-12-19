-- supabase/staging/sql/20261219_indc1_cuota_de_sumied_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de la 1930 (20261219T1930_indcr_cuota_real), con la 1215 delante. Todo
-- en una transacción con ROLLBACK. Nombra lo que cambia: public._conta_desp_ind_cuota(uuid),
-- public._conta_desp_ind_total(uuid), public._conta_desp_ind_mes(uuid,date,jsonb),
-- public.conta_desp_indicadores(uuid,date,numeric,numeric,numeric), y la nueva public._conta_desp_ind_facturado(uuid).
--
-- supabase/staging/sql/20261219_indc1_cuota_de_sumied_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de la 2130 (20261219T2130_indc1_cuota_de_sumied), con la 1930 delante. Todo
-- en una transacción con ROLLBACK. Nombra lo que cambia: public._conta_desp_ind_facturado(uuid) (y, por ella,
-- _conta_desp_ind_cuota, _conta_desp_ind_total, _conta_desp_ind_mes y conta_desp_indicadores, que la leen).
--
-- Cuenta A de la semilla C01 (administradora a1; a6 sin administrar el despacho) y la B (b1). Datos INVENTADOS: seis
-- clientes 9101…9106 «Cliente inventado N». Escribe (y deshace) en party, conta_servicio, conta_gestoria_ajustes,
-- conta_cobro_cliente, conta_linea, conta_cegid_cliente, conta_cegid_factura, conta_cegid_incidencia,
-- conta_factura_sumied_mes, conta_factura_sumied_emitida y customer_invoice. Ninguna tabla de recibos ni GoCardless.
--
-- Las cuotas de Sumied (conta_linea, precios con IVA al 21 %; el importe de la línea lleva IVA): 9101 → 121 (100 base) desde
-- agosto · 9102 → 181,50 (150) hasta octubre y 205,70 (170) desde noviembre, más 60,50 (50) desde agosto · 9103 → 96,80 (80)
-- con baja_el el 15/10 · 9104 → 145,20 (120) · 9105 y 9106 SIN cuota. Cada línea con suscripción de GoCardless inventada.
-- Los conceptos de la ficha de DiezREC ya no cuentan (las fichas van con conceptos null). Las facturas son las de siempre:
-- de agosto a octubre, DiezREC: cada cliente su cuota, más un 001 «en bloque» de 60 € y, 9102 en octubre, un 0011 de 30 €.
-- Noviembre, desde Sumied: 9101 (100 + trámite 0039 de 40), 9102 (220), 9104 (120) y 9105 (90 €, sin cuota); 9103 se da de
-- baja. 9106 factura en octubre 70 € en DiezREC (sin cuota). En noviembre queda en DiezREC una de 9104 de la MISMA serie, con
-- su 0005 (120 €, ya emitido desde Sumied: no cuenta) y un extra 0039 de 15 € (sí); y una de 9101 de otra serie (25 €).
--   1 · Octubre: C1 = 100 + 200 + 80 + 120 = 500 € de 4 clientes. Sin cuota: 1 (9106, 70 €).
--   2 · Noviembre: C1 = 100 + 220 + 120 = 440 € de 3 clientes. Puente: subida 9102 +20, baja 9103 −80. Ingresos del mes:
--       Sumied 570 €, DiezREC 40 €. Sin cuota: 1 (9105, 90 €). C5, en sus 12 meses: 2 clientes sin cuota, 160 €.
--   3 bis · 9104 en noviembre: cuota 120 (una vez), no recurrente 15, DiezREC 15, Sumied 120. Y el tope: la cuota nunca
--       pasa de lo facturado (9105 con una cuota de 500 € y 90 facturados: cuota 90). Y una anual cuenta 1/12 cada mes (9107).
--   4 · a6 (no administra) y la B: 42501. Y la medida de la regla 31, antes y con los inventados.
--   5 · La vuelta atrás deja la de la 1930, y la 2130 vuelve a entrar.
--   6 · El veredicto de contraste_cuota (su cuerpo): tal cual, NO por lo sin cuota (90 de 610 €); con una cuota para 9105
--       (90), SÍ (cuota 530 = lo que cobra GoCardless); y con la suscripción de GoCardless quitada de la línea de 9101,
--       NO por la cuota (530 frente a 430 esperados).

\set ON_ERROR_STOP on
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA INDC1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public._conta_desp_ind_facturado(uuid)') is null then raise exception 'PRUEBA INDC1 · 0: falta la 1930 delante.'; end if;
end $$;

-- Regla 31 · la misma vara antes y después: C1 de noviembre, sus clientes, los ingresos del mes y el tiempo.
create function pg_temp.medir(p_que text) returns void language plpgsql as $m$
declare t0 timestamptz := clock_timestamp(); r jsonb;
begin
  r := public.conta_desp_indicadores('c01a0000-0000-4000-8000-00000000000a', date '2026-11-01');
  raise notice 'REGLA 31 · % · noviembre 2026 · C1 % · clientes % · DiezREC % · Sumied % · % ms', p_que,
    coalesce(r -> 'c1' ->> 'valor', 'sin dato'), r -> 'c1' ->> 'clientes', r -> 'cuota' -> 'ingresos_mes' ->> 'diezrec',
    r -> 'cuota' -> 'ingresos_mes' ->> 'sumied', round(extract(epoch from clock_timestamp() - t0) * 1000);
end $m$;
grant execute on function pg_temp.medir(text) to authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
select pg_temp.medir('población de staging (cuenta A)');
reset role;

-- Preparación (como dueño), en una empresa de la cuenta A.
create temporary table emp on commit drop as
  select id from public.company where account_id = 'c01a0000-0000-4000-8000-00000000000a' order by id limit 1;
delete from public.conta_factura_sumied_emitida where account_id = 'c01a0000-0000-4000-8000-00000000000a';
delete from public.conta_cegid_factura where account_id = 'c01a0000-0000-4000-8000-00000000000a';
delete from public.conta_cegid_cliente where account_id = 'c01a0000-0000-4000-8000-00000000000a';

insert into public.conta_cegid_cliente (company_id, account_id, codigo, nombre_fiscal, conceptos)
select (select id from emp), 'c01a0000-0000-4000-8000-00000000000a', x, 'Cliente inventado ' || x, null
  from generate_series(9101, 9106) x;

-- Las cuotas de Sumied: una ficha (party) por cliente, su código, y sus líneas. Precios con IVA al 21 %.
insert into public.conta_gestoria_ajustes (company_id, account_id, precios_con_iva, iva_pct)
select (select id from emp), 'c01a0000-0000-4000-8000-00000000000a', true, 21
on conflict (company_id) do update set precios_con_iva = true, iva_pct = 21;
create temporary table pp on commit drop as
  select x cod, gen_random_uuid() id from generate_series(9101, 9106) x;
insert into public.party (id, account_id, name, source) select id, 'c01a0000-0000-4000-8000-00000000000a', 'Cliente inventado ' || cod, 'manual' from pp;
insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente)
select (select id from emp), id, 'c01a0000-0000-4000-8000-00000000000a', cod from pp;
insert into public.conta_servicio (id, account_id, company_id, clave, nombre, forma)
select '00000000-0000-4000-8000-0000000000d1', 'c01a0000-0000-4000-8000-00000000000a', (select id from emp), 'inventado_c1', 'Servicio inventado', 'fijo_mes';
insert into public.conta_linea (account_id, company_id, party_id, servicio_id, tipo, origen, importe_propio, periodo, desde, hasta, baja_el, suscripcion_gc_id)
select 'c01a0000-0000-4000-8000-00000000000a', (select id from emp), pp.id, '00000000-0000-4000-8000-0000000000d1', 'cuota', 'gocardless',
       v.imp, 'mes', v.desde, v.hasta, v.baja, v.gc
  from (values (9101, 121.00, date '2026-08-01', null::date, null::date, 'SB_INV9101'),
               (9102, 181.50, date '2026-08-01', date '2026-10-01', null, 'SB_INV9102A'),
               (9102, 205.70, date '2026-11-01', null, null, 'SB_INV9102B'),
               (9102, 60.50, date '2026-08-01', null, null, 'SB_INV9102C'),
               (9103, 96.80, date '2026-08-01', null, date '2026-10-15', 'SB_INV9103'),
               (9104, 145.20, date '2026-08-01', null, null, 'SB_INV9104')) v(cod, imp, desde, hasta, baja, gc)
  join pp on pp.cod = v.cod;

-- DiezREC, de agosto a octubre (fecha del 20 de cada mes): la cuota de cada uno y el 001 en bloque.
insert into public.conta_cegid_factura (company_id, account_id, ejercicio, serie, codigo, cliente, nombre_fiscal, fecha_cegid, base, iva, total, lineas)
select (select id from emp), 'c01a0000-0000-4000-8000-00000000000a', 2026, 'IC', 100 * m + c.cod - 9100, c.cod, 'Cliente inventado ' || c.cod,
       (20260020 + 100 * m)::bigint, c.cuota + 60 + x.extra, round((c.cuota + 60 + x.extra) * 0.21, 2), round((c.cuota + 60 + x.extra) * 1.21, 2),
       x.lineas || jsonb_build_array(jsonb_build_object('codigoConcepto', '001', 'importe', 60))
         || case when x.extra > 0 then jsonb_build_array(jsonb_build_object('codigoConcepto', '0011', 'importe', 30)) else '[]'::jsonb end
  from (values (9101, 100, '[{"codigoConcepto":"0005","importe":100}]'),
               (9102, 200, '[{"codigoConcepto":"0005","importe":150},{"codigoConcepto":"00011","importe":50}]'),
               (9103, 80, '[{"codigoConcepto":"0007","importe":80}]'),
               (9104, 120, '[{"codigoConcepto":"0005","importe":120}]')) c(cod, cuota, l)
  cross join generate_series(8, 10) m
  cross join lateral (select c.l::jsonb lineas, case when c.cod = 9102 and m = 10 then 30 else 0 end extra) x;
-- 9106 (ficha vacía) en octubre. Noviembre en DiezREC: 9104 de la serie IC (la misma que Sumied: su 0005 no cuenta, su
-- extra 0039 sí) y 9101 de la serie IX (sí: 25 €).
insert into public.conta_cegid_factura (company_id, account_id, ejercicio, serie, codigo, cliente, nombre_fiscal, fecha_cegid, base, iva, total, lineas)
values ((select id from emp), 'c01a0000-0000-4000-8000-00000000000a', 2026, 'IC', 1006, 9106, 'Cliente inventado 9106', 20261020, 70, 14.7, 84.7,
        '[{"codigoConcepto":"0005","importe":70}]'),
       ((select id from emp), 'c01a0000-0000-4000-8000-00000000000a', 2026, 'IC', 1104, 9104, 'Cliente inventado 9104', 20261120, 135, 28.35, 163.35,
        '[{"codigoConcepto":"0005","importe":120},{"codigoConcepto":"0039","importe":15}]'),
       ((select id from emp), 'c01a0000-0000-4000-8000-00000000000a', 2026, 'IX', 1101, 9101, 'Cliente inventado 9101', 20261120, 25, 5.25, 30.25,
        '[{"codigoConcepto":"0039","importe":25}]');

-- Noviembre desde Sumied: el mes retirado de Cegid, sus líneas retiradas y las facturas emitidas.
insert into public.conta_factura_sumied_mes (company_id, account_id, mes, retirada_at, emitida_at)
values ((select id from emp), 'c01a0000-0000-4000-8000-00000000000a', '2026-11', now(), now());
insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, concepto, serie, texto, base, total, estado, retirada_at)
select (select id from emp), 'c01a0000-0000-4000-8000-00000000000a', 'PM-INDCR-' || x.n, '2026-11', x.cli, x.con, 'IC', 'Concepto inventado', x.b, round(x.b * 1.21, 2), 'mandada', now()
  from (values (1, 9101, '0005', 100), (2, 9101, '0039', 40), (3, 9102, '0005', 170), (4, 9102, '00011', 50),
               (5, 9104, '0005', 120), (6, 9105, '0005', 90), (7, 9103, '0007', 80)) x(n, cli, con, b);
create temporary table fac on commit drop as
  select gen_random_uuid() id, x.cli, x.b, x.prueba, x.n
    from (values (9101, 140, false, 1), (9102, 220, false, 2), (9104, 120, false, 3), (9105, 90, false, 4), (9103, 80, true, 5)) x(cli, b, prueba, n);
insert into public.customer_invoice (id, account_id, company_id, status, series_code, fiscal_year, number, number_text, issue_date, base, tax, total)
select f.id, 'c01a0000-0000-4000-8000-00000000000a', (select id from emp), 'emitida', 'IC', 2026, 900 + f.n, '2026/IC/' || (900 + f.n),
       date '2026-11-28', f.b, round(f.b * 0.21, 2), round(f.b * 1.21, 2)
  from fac f;
insert into public.conta_factura_sumied_emitida (company_id, account_id, mes, serie, cliente, invoice_id, prueba)
select (select id from emp), 'c01a0000-0000-4000-8000-00000000000a', '2026-11', 'IC', f.cli, f.id, f.prueba from fac f;

set local role authenticated;
select pg_temp.medir('con los inventados');
do $$
declare r jsonb; o jsonb; q jsonb;
begin
  -- 1 · Octubre: 500 € de 4; el 001 (60 × 4) y el 0011 (30) son no recurrentes.
  o := public.conta_desp_indicadores('c01a0000-0000-4000-8000-00000000000a', date '2026-10-01');
  if (o->'c1'->>'valor')::numeric <> 500 or (o->'c1'->>'clientes')::int <> 4 then
    raise exception 'PRUEBA INDC1 · 1: octubre debía dar 500 € de 4 clientes y da % de %', o->'c1'->>'valor', o->'c1'->>'clientes';
  end if;
  if (o->'cuota'->'ingresos_mes'->>'diezrec')::numeric <> 840 or (o->'cuota'->'ingresos_mes'->>'sumied')::numeric <> 0
     or (o->'cuota'->>'sin_ficha')::int <> 1 or (o->'cuota'->>'sin_ficha_eur')::numeric <> 70 then
    raise exception 'PRUEBA INDC1 · 1: octubre debía traer 840 € de DiezREC, 0 de Sumied y 1 sin cuota (70 €): %', o->'cuota';
  end if;
  -- 2 · Noviembre desde Sumied.
  r := public.conta_desp_indicadores('c01a0000-0000-4000-8000-00000000000a', date '2026-11-01');
  if (r->'c1'->>'valor')::numeric <> 440 or (r->'c1'->>'clientes')::int <> 3 then
    raise exception 'PRUEBA INDC1 · 2: noviembre debía dar 440 € de 3 clientes y da % de %', r->'c1'->>'valor', r->'c1'->>'clientes';
  end if;
  if (r->'c1'->'puente'->'subidas'->>'eur')::numeric <> 20 or (r->'c1'->'puente'->'bajas'->>'n')::int <> 1
     or (r->'c1'->'puente'->'bajas'->>'eur')::numeric <> -80 or (r->'c1'->'puente'->'altas'->>'n')::int <> 0 then
    raise exception 'PRUEBA INDC1 · 2: el puente debía ser subida +20 y baja −80, y es %', r->'c1'->'puente';
  end if;
  if (r->'cuota'->'ingresos_mes'->>'sumied')::numeric <> 570 or (r->'cuota'->'ingresos_mes'->>'diezrec')::numeric <> 40
     or (r->'cuota'->>'sin_ficha')::int <> 1 or (r->'cuota'->>'sin_ficha_eur')::numeric <> 90 then
    raise exception 'PRUEBA INDC1 · 2: noviembre debía traer Sumied 570, DiezREC 40 y 1 sin cuota (90 €): %', r->'cuota';
  end if;
  if (r->'c5'->'sin_ficha'->>'clientes')::int <> 2 or (r->'c5'->'sin_ficha'->>'eur')::numeric <> 160 then
    raise exception 'PRUEBA INDC1 · 2: C5 debía decir 2 clientes sin cuota y 160 €: %', r->'c5'->'sin_ficha';
  end if;
  raise notice 'PRUEBA INDC1 · 1 y 2 · octubre % € de % · noviembre % € de % · puente % · ingresos %', o->'c1'->>'valor', o->'c1'->>'clientes',
    r->'c1'->>'valor', r->'c1'->>'clientes', r->'c1'->'puente', r->'cuota'->'ingresos_mes';
end $$;
reset role;

-- 3 · Las de la 1215, con la misma firma, cuadran con la nueva (como dueño: son internas).
do $$
declare a numeric; b numeric; t numeric; u numeric;
begin
  select sum(recurrente) into a from public._conta_desp_ind_cuota('c01a0000-0000-4000-8000-00000000000a') where mes = date '2026-11-01';
  select sum(recurrente) into b from public._conta_desp_ind_facturado('c01a0000-0000-4000-8000-00000000000a') where mes = date '2026-11-01';
  select sum(total) into t from public._conta_desp_ind_total('c01a0000-0000-4000-8000-00000000000a') where mes = date '2026-11-01';
  select sum(total) into u from public._conta_desp_ind_facturado('c01a0000-0000-4000-8000-00000000000a') where mes = date '2026-11-01';
  if a is distinct from b or t is distinct from u or a <> 440 then
    raise exception 'PRUEBA INDC1 · 3: la cuota (% y %) o el total (% y %) no cuadran', a, b, t, u;
  end if;
  raise notice 'PRUEBA INDC1 · 3 · cuota % · total con IVA %', a, t;
  -- 3 bis · 9104 en noviembre: la línea ya emitida desde Sumied no cuenta dos veces; su extra de DiezREC, sí.
  if not exists (select 1 from public._conta_desp_ind_facturado('c01a0000-0000-4000-8000-00000000000a') x
                  where x.cliente like '%:9104' and x.mes = date '2026-11-01'
                    and x.recurrente = 120 and x.no_recurrente = 15 and x.diezrec = 15 and x.sumied = 120) then
    raise exception 'PRUEBA INDC1 · 3 bis: 9104 en noviembre debía dar cuota 120, no recurrente 15, DiezREC 15 y Sumied 120';
  end if;
  -- El mes de transición: 9104 en octubre, solo DiezREC y su cuota una vez (nada de Sumied se cuela en octubre).
  if not exists (select 1 from public._conta_desp_ind_facturado('c01a0000-0000-4000-8000-00000000000a') x
                  where x.cliente like '%:9104' and x.mes = date '2026-10-01' and x.recurrente = 120 and x.sumied = 0) then
    raise exception 'PRUEBA INDC1 · 3 bis: 9104 en octubre debía dar cuota 120, solo de DiezREC';
  end if;
  raise notice 'PRUEBA INDC1 · 3 bis · 9104 en noviembre: cuota una vez, su extra de DiezREC se queda';
end $$;

-- 4 · a6 (no administra) y la cuenta B: 42501.
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a6', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$ begin
  perform public.conta_desp_indicadores('c01a0000-0000-4000-8000-00000000000a', date '2026-11-01');
  raise exception 'PRUEBA INDC1 · 4: a6 no administra y ha leído el panel';
exception when insufficient_privilege then raise notice 'PRUEBA INDC1 · 4 · a6: 42501';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', 'c01b0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$ begin
  perform public.conta_desp_indicadores('c01a0000-0000-4000-8000-00000000000a', date '2026-11-01');
  raise exception 'PRUEBA INDC1 · 4: la B ha leído el panel de la A';
exception when insufficient_privilege then raise notice 'PRUEBA INDC1 · 4 · la B: 42501';
end $$;
reset role;

-- 6 · El veredicto de contraste_cuota.sql, con estos datos (como dueño; su cuerpo solo crea temporales).
\set cuenta '''c01a0000-0000-4000-8000-00000000000a'''
create function pg_temp.veredicto_es(p_que text, r text, p_como text) returns void language plpgsql as $v$
begin
  if r is null or r not like p_como then raise exception 'PRUEBA INDC1 · 6 · %: el veredicto debía ser «%» y es «%»', p_que, p_como, r; end if;
  raise notice 'PRUEBA INDC1 · 6 · % · %', p_que, r;
end $v$;
\i scripts/conta/despacho/indicadores/contraste_cuota_cuerpo.sql
select pg_temp.veredicto_es('tal cual', :'veredicto', 'NO:%lo sin cuota en Sumied llega al 2 %%');
-- Una cuota para 9105 (90 € base: 108,90 con IVA), con su suscripción: ahora SÍ.
insert into public.conta_linea (account_id, company_id, party_id, servicio_id, tipo, origen, importe_propio, periodo, desde, suscripcion_gc_id)
select 'c01a0000-0000-4000-8000-00000000000a', (select id from emp), pp.id, '00000000-0000-4000-8000-0000000000d1', 'cuota', 'gocardless', 108.90, 'mes', date '2026-11-01', 'SB_INV9105'
  from pp where pp.cod = 9105;
\i scripts/conta/despacho/indicadores/contraste_cuota_cuerpo.sql
select pg_temp.veredicto_es('con la cuota de 9105', :'veredicto', 'SÍ:%');
-- Y el tope: una cuota de 500 € para 9105 no pasa de lo facturado (90).
update public.conta_linea set importe_propio = 605 where suscripcion_gc_id = 'SB_INV9105';
do $$ begin
  if not exists (select 1 from public._conta_desp_ind_facturado('c01a0000-0000-4000-8000-00000000000a') x
                  where x.cliente like '%:9105' and x.mes = date '2026-11-01' and x.recurrente = 90 and x.no_recurrente = 0 and not x.sin_ficha) then
    raise exception 'PRUEBA INDC1 · 3 bis: la cuota de 9105 debía quedarse en lo facturado (90 €)';
  end if;
  raise notice 'PRUEBA INDC1 · 3 bis · el tope: cuota 90 de 90 facturados';
end $$;
update public.conta_linea set importe_propio = 108.90 where suscripcion_gc_id = 'SB_INV9105';
-- Una anual cuenta 1/12 cada mes: 9107, con una cuota anual de 1.452 € (1.200 de base) desde agosto, facturada 100 € en octubre y en diciembre.
insert into public.party (id, account_id, name, source) values ('00000000-0000-4000-8000-0000000009c7', 'c01a0000-0000-4000-8000-00000000000a', 'Cliente inventado 9107', 'manual');
insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente)
select (select id from emp), '00000000-0000-4000-8000-0000000009c7', 'c01a0000-0000-4000-8000-00000000000a', 9107;
insert into public.conta_linea (account_id, company_id, party_id, servicio_id, tipo, origen, importe_propio, periodo, desde, suscripcion_gc_id)
select 'c01a0000-0000-4000-8000-00000000000a', (select id from emp), '00000000-0000-4000-8000-0000000009c7', '00000000-0000-4000-8000-0000000000d1', 'cuota', 'gocardless', 1452, 'anio', date '2026-08-01', 'SB_INV9107';
insert into public.conta_cegid_factura (company_id, account_id, ejercicio, serie, codigo, cliente, nombre_fiscal, fecha_cegid, base, iva, total, lineas)
select (select id from emp), 'c01a0000-0000-4000-8000-00000000000a', 2026, 'IC', 1200 + m, 9107, 'Cliente inventado 9107', (20260020 + 100 * m)::bigint, 100, 21, 121,
       '[{"codigoConcepto":"0050","importe":100}]'::jsonb
  from generate_series(10, 12) m where m in (10, 12);
do $$ begin
  if (select count(*) from public._conta_desp_ind_facturado('c01a0000-0000-4000-8000-00000000000a') x
       where x.cliente like '%:9107' and x.mes in (date '2026-10-01', date '2026-12-01') and x.recurrente = 100 and x.no_recurrente = 0) <> 2 then
    raise exception 'PRUEBA INDC1 · 3 bis: la anual de 9107 debía contar 1/12 (100 €) en octubre y en diciembre';
  end if;
  raise notice 'PRUEBA INDC1 · 3 bis · la anual cuenta 1/12 cada mes';
end $$;
delete from public.conta_cegid_factura where cliente = 9107 and account_id = 'c01a0000-0000-4000-8000-00000000000a';
update public.conta_linea set suscripcion_gc_id = null where suscripcion_gc_id = 'SB_INV9107';
-- En sentido contrario: una línea sin suscripción de GoCardless deja la esperada corta.
update public.conta_linea set suscripcion_gc_id = null where suscripcion_gc_id = 'SB_INV9101';
\i scripts/conta/despacho/indicadores/contraste_cuota_cuerpo.sql
select pg_temp.veredicto_es('sin suscripción de GoCardless', :'veredicto', 'NO:%la cuota se aparta de la esperada%');

-- 5 · La vuelta atrás (del respaldo, byte a byte) y otra vez la 1930.
\i supabase/vuelta-atras/20261219T2130_indc1_cuota_de_sumied.down.sql
do $$ begin
  if pg_get_functiondef('public._conta_desp_ind_facturado(uuid)'::regprocedure) not like '%conceptos%' then
    raise exception 'PRUEBA INDC1 · 5: la vuelta atrás no dejó la de la 1930 (la de los conceptos de la ficha).';
  end if;
  raise notice 'PRUEBA INDC1 · 5 · la vuelta atrás deja la de la 1930';
end $$;
\i supabase/migrations/20261219T2130_indc1_cuota_de_sumied.sql
do $$ begin
  if pg_get_functiondef('public._conta_desp_ind_facturado(uuid)'::regprocedure) like '%conceptos%' then
    raise exception 'PRUEBA INDC1 · 5: la 2130 no volvió a entrar.'; end if;
end $$;

\echo 'PRUEBA INDC1 · TODO EN VERDE'
rollback;
