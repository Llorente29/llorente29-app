-- scripts/conta/despacho/indicadores/mock_e2e.sql
--
-- IND0 · SOLO LA BASE LOCAL (scripts/staging/base-local.sh). Las respuestas que sirve la e2e de Dirección › Indicadores
-- salen de aquí: de la función de verdad (conta_desp_indicadores), sobre un despacho INVENTADO parecido al de la maqueta,
-- todo en una transacción con ROLLBACK. Lo lanza generar_mock_e2e.sh, que guarda cada respuesta en
-- tests/e2e/conta/crm/indicadores-datos/<nombre>.json. Nunca se lanza en staging ni en producción (la guarda de abajo).
--
-- El despacho inventado (cuenta A de la semilla C01, noviembre de 2026):
--   · DiezREC de dic-2023 a nov-2026: 215 clientes «Cliente inventado N» con cuota de 150 a 349 €/mes; 25 altas
--     repartidas en el último año (4 en noviembre), 20 bajas (3 en noviembre), subidas en junio de 2025 para dos de cada
--     tres, 6 subidas y 1 bajada en noviembre; renta (concepto 002) de abril a junio para uno de cada dos.
--   · INDCR (19/12): la cuota es el concepto fijo de la ficha de cada cliente (0005, en conta_cegid_cliente), no el 001:
--     el 001 se factura en bloque (45 €) en febrero y de agosto a octubre, y es no recurrente. Noviembre de 2026 se
--     factura DESDE SUMIED (conta_factura_sumied_emitida + customer_invoice, con sus líneas retiradas de Cegid), salvo
--     uno de cada cuarenta clientes, que sigue en DiezREC. Cinco clientes no tienen conceptos fijos: tres sin ficha
--     leída (null) y dos con la ficha vacía ([], como una baja de Cegid).
--   · INDCP (19/12): sin conceptos fijos, la cuota es lo facturado 3 de los 4 meses anteriores: cuatro de esos cinco
--     entran por patrón (1.360 €) y uno, que es alta reciente, espera (320 €, no recurrente hasta completar el patrón).
--   · GoCardless: un cobro por cliente y mes (cuota con IVA), con alguna devolución.
--   · Recibos: 5 devueltos en agosto (más de 60 días) y 3 mandados en noviembre.
--   · Modelos: 29 que vencen el 20/11, 28 presentados con CSV y 1 sin presentar.
-- Salen tres respuestas: «panel» (sin coste escrito), «panel-coste» (personal 392.300 € y estructura 87.800 €) y
-- «sin-historia» (la cuenta A tal cual, sin nada de lo de arriba).
\set ON_ERROR_STOP on
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'MOCK IND0: esta base tiene cuentas de producción. Solo en la base local.';
  end if;
  if current_database() <> 'staging_local' then raise exception 'MOCK IND0: solo en la base local (staging_local).'; end if;
end $$;

create temporary table mock (nombre text primary key, respuesta jsonb) on commit drop;
grant all on mock to authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);

-- La cuenta A tal cual: lo que se verá el primer día.
set local role authenticated;
insert into mock select 'sin-historia', public.conta_desp_indicadores('c01a0000-0000-4000-8000-00000000000a', date '2026-11-01');
reset role;

delete from public.conta_factura_sumied_emitida where account_id = 'c01a0000-0000-4000-8000-00000000000a';
delete from public.conta_cegid_factura where account_id = 'c01a0000-0000-4000-8000-00000000000a';
delete from public.conta_cegid_cliente where account_id = 'c01a0000-0000-4000-8000-00000000000a';
delete from public.conta_gc_cobro where account_id = 'c01a0000-0000-4000-8000-00000000000a';
delete from public.conta_recibo_control where account_id = 'c01a0000-0000-4000-8000-00000000000a';
delete from public.tax_return where account_id = 'c01a0000-0000-4000-8000-00000000000a';

create temporary table emp on commit drop as
  select id from public.company where account_id = 'c01a0000-0000-4000-8000-00000000000a' order by id limit 1;

-- La cuota de cada cliente y mes.
create temporary table cuota on commit drop as
with meses as (select m::date m, row_number() over (order by m) - 1 k
                 from generate_series(date '2023-12-01', date '2026-11-01', interval '1 month') m),
cli as (
  select i,
         150 + (i * 37) % 200 base,
         case when i between 191 and 211 then date '2025-12-01' + make_interval(months => (i - 191) / 2)
              when i between 212 and 215 then date '2026-11-01' else date '2023-12-01' end desde,
         case when i between 1 and 17 then date '2025-12-01' + make_interval(months => (i - 1) * 10 / 17)
              when i between 18 and 20 then date '2026-11-01' else null end hasta
    from generate_series(1, 215) i
)
select c.i, m.m,
       round(c.base * case when c.i % 3 <> 0 and m.m >= date '2025-06-01' then 1.05 else 1 end
                    * case when c.i between 30 and 35 and m.m = date '2026-11-01' then 1.08
                           when c.i = 40 and m.m = date '2026-11-01' then 0.8 else 1 end) v
  from cli c join meses m on m.m >= c.desde and (c.hasta is null or m.m < c.hasta);

-- La ficha de cada cliente: su concepto fijo, el 0005 (tres sin ficha leída y dos con la ficha vacía).
insert into public.conta_cegid_cliente (company_id, account_id, codigo, nombre_fiscal, conceptos)
select (select id from emp), 'c01a0000-0000-4000-8000-00000000000a', 9000 + i, 'Cliente inventado ' || i,
       case when i % 43 = 0 and i < 150 then null when i % 43 = 0 then '[]'::jsonb
            else jsonb_build_array(jsonb_build_object('codigoConcepto', '0005', 'importe', 150 + (i * 37) % 200, 'cantidad', 1,
                                                      'totalLinea', 150 + (i * 37) % 200, 'descripcion', 'Concepto inventado de cuota')) end
  from generate_series(1, 215) i;

-- DiezREC hasta octubre de 2026, y en noviembre solo uno de cada cuarenta: la cuota (0005), la renta (002) y el 001 en bloque.
insert into public.conta_cegid_factura (company_id, account_id, ejercicio, serie, codigo, cliente, nombre_fiscal, fecha_cegid, base, iva, total, lineas, leido_at)
select (select id from emp), 'c01a0000-0000-4000-8000-00000000000a', extract(year from q.m)::int, 'MK',
       (row_number() over (order by q.m, q.i))::int, 9000 + q.i, 'Cliente inventado ' || q.i,
       to_char(q.m + 19, 'YYYYMMDD')::bigint,
       q.v + r.renta + r.bloque, round((q.v + r.renta + r.bloque) * 0.21, 2), round((q.v + r.renta + r.bloque) * 1.21, 2),
       jsonb_build_array(jsonb_build_object('codigoConcepto', '0005', 'importe', q.v))
         || case when r.renta > 0 then jsonb_build_array(jsonb_build_object('codigoConcepto', '002', 'importe', r.renta)) else '[]'::jsonb end
         || case when r.bloque > 0 then jsonb_build_array(jsonb_build_object('codigoConcepto', '001', 'importe', r.bloque)) else '[]'::jsonb end,
       now()
  from cuota q
  cross join lateral (select case when q.i % 2 = 0 and extract(month from q.m) in (4, 5, 6) then 190 else 0 end renta,
                             case when extract(month from q.m) in (2, 8, 9, 10) then 45 else 0 end bloque) r
 where q.m < date '2026-11-01' or q.i % 40 = 0;

-- Noviembre de 2026 desde Sumied: el mes retirado de Cegid, las líneas retiradas (0005) y una factura por cliente.
insert into public.conta_factura_sumied_mes (company_id, account_id, mes, retirada_at, emitida_at)
values ((select id from emp), 'c01a0000-0000-4000-8000-00000000000a', '2026-11', timestamptz '2026-11-27 10:00+01', timestamptz '2026-11-28 10:00+01')
on conflict do nothing;
insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, concepto, serie, texto, base, total, estado, retirada_at)
select (select id from emp), 'c01a0000-0000-4000-8000-00000000000a', 'PM-MKS-' || q.i, '2026-11', 9000 + q.i, '0005', 'MK',
       'Concepto inventado de cuota', q.v, round(q.v * 1.21, 2), 'mandada', timestamptz '2026-11-27 10:00+01'
  from cuota q where q.m = date '2026-11-01' and q.i % 40 <> 0;
create temporary table emitida on commit drop as
  select gen_random_uuid() id, q.i, q.v, row_number() over (order by q.i) n from cuota q where q.m = date '2026-11-01' and q.i % 40 <> 0;
insert into public.customer_invoice (id, account_id, company_id, status, series_code, fiscal_year, number, number_text, issue_date, base, tax, total)
select e.id, 'c01a0000-0000-4000-8000-00000000000a', (select id from emp), 'emitida', 'MK', 2026, 5000 + e.n, '2026/MK/' || (5000 + e.n),
       date '2026-11-28', e.v, round(e.v * 0.21, 2), round(e.v * 1.21, 2)
  from emitida e;
insert into public.conta_factura_sumied_emitida (company_id, account_id, mes, serie, cliente, invoice_id, prueba)
select (select id from emp), 'c01a0000-0000-4000-8000-00000000000a', '2026-11', 'MK', 9000 + e.i, e.id, false from emitida e;

-- GoCardless: un cobro por cliente y mes, con IVA; alguna devolución (más en noviembre).
insert into public.conta_gc_cobro (company_id, gc_id, account_id, estado, fecha, importe, moneda, leido_at, devuelto_el)
select (select id from emp), 'PM-MK-' || q.i || '-' || to_char(q.m, 'YYYYMM'), 'c01a0000-0000-4000-8000-00000000000a',
       case when d.dev then 'charged_back' else 'paid_out' end, q.m + 4, round(q.v * 1.21, 2), 'EUR', now(),
       case when d.dev then q.m + 12 end
  from cuota q
  cross join lateral (select (q.i * 7 + extract(month from q.m)::int * 13) % 61 = 0
                          or (q.m = date '2026-11-01' and q.i in (27, 133)) dev) d;

-- Recibos de Sumied: 5 devueltos en agosto (más de 60 días) y 3 mandados en noviembre, de los clientes de la cuenta A.
insert into public.conta_recibo_control (account_id, company_id, party_id, mes, estado, previsto_cent, mandado_cent, cobrado_cent, devuelto_cent, sin_cargo, devuelto_el, lineas)
select 'c01a0000-0000-4000-8000-00000000000a'::uuid, (select id from emp), p.id, x.mes, x.estado, x.cent, x.cent, 0,
       case when x.estado = 'devuelto' then x.cent else 0 end, false, x.devuelto_el,
       jsonb_build_array(jsonb_build_object('via', 'gocardless', 'clase', 'mandado', 'cent', x.cent, 'fecha', x.cargo))
  from (select id, row_number() over (order by id) n from public.party where account_id = 'c01a0000-0000-4000-8000-00000000000a') p
  join (values (1, '2026-08', 'devuelto', 72600, date '2026-08-12', date '2026-08-05'),
               (2, '2026-08', 'devuelto', 48400, date '2026-08-12', date '2026-08-05'),
               (3, '2026-08', 'devuelto', 60500, date '2026-08-13', date '2026-08-05'),
               (4, '2026-08', 'devuelto', 54450, date '2026-08-12', date '2026-08-05'),
               (5, '2026-08', 'devuelto', 58080, date '2026-08-14', date '2026-08-05')) x(n, mes, estado, cent, devuelto_el, cargo) using (n)
union all
select 'c01a0000-0000-4000-8000-00000000000a'::uuid, (select id from emp), p.id, '2026-11', 'mandado', x.cent, x.cent, 0, 0, false, null,
       jsonb_build_array(jsonb_build_object('via', 'gocardless', 'clase', 'mandado', 'cent', x.cent, 'fecha', date '2026-11-05'))
  from (select id, row_number() over (order by id) n from public.party where account_id = 'c01a0000-0000-4000-8000-00000000000a') p
  join (values (1, 21780), (2, 14520), (3, 12100)) x(n, cent) using (n);

-- Modelos: 29 que vencen el 20/11/2026; 28 presentados con CSV en plazo y 1 sin presentar.
insert into public.tax_return (account_id, company_id, form_code, fiscal_year, cadence, period, sequence, due_date, status, result_kind, amount, filed_at, filed_via, aeat_csv)
select 'c01a0000-0000-4000-8000-00000000000a', c.id, f.form, 2026, 'monthly', '10', s.seq, date '2026-11-20',
       case when f.n * 100 + s.seq = 101 then 'pending' else 'filed' end,
       case when f.n * 100 + s.seq = 101 then null else 'to_pay' end,
       case when f.n * 100 + s.seq = 101 then null else 100 end,
       case when f.n * 100 + s.seq = 101 then null else timestamptz '2026-11-18 10:00+01' end,
       case when f.n * 100 + s.seq = 101 then null else 'sumied' end,
       case when f.n * 100 + s.seq = 101 then null else 'CSVINVENTADO' || f.n || s.seq end
  from (select id from public.company where account_id = 'c01a0000-0000-4000-8000-00000000000a' order by id limit 1) c
  cross join (values (1, '303'), (2, '111'), (3, '115')) f(n, form)
  cross join generate_series(1, 10) s(seq)
 where f.n * 100 + s.seq <> 310;

set local role authenticated;
-- Regla 31 · el tiempo de la función sobre este despacho (195 clientes, 36 meses): cinco llamadas, la media y la peor.
do $t$
declare t0 timestamptz; ms numeric; tot numeric := 0; peor numeric := 0; n int;
begin
  select count(*) into n from public.conta_cegid_factura where account_id = 'c01a0000-0000-4000-8000-00000000000a';
  for i in 1..5 loop
    t0 := clock_timestamp();
    perform public.conta_desp_indicadores('c01a0000-0000-4000-8000-00000000000a', date '2026-11-01');
    ms := extract(epoch from clock_timestamp() - t0) * 1000; tot := tot + ms; peor := greatest(peor, ms);
  end loop;
  raise notice 'REGLA 31 · base local · % facturas de DiezREC y % de Sumied · 5 llamadas · media % ms · peor % ms', n,
    (select count(*) from public.conta_factura_sumied_emitida where account_id = 'c01a0000-0000-4000-8000-00000000000a'), round(tot / 5), round(peor);
end $t$;
insert into mock select 'panel', public.conta_desp_indicadores('c01a0000-0000-4000-8000-00000000000a', date '2026-11-01');
insert into mock select 'panel-coste', public.conta_desp_indicadores('c01a0000-0000-4000-8000-00000000000a', date '2026-11-01', 392300, 87800, 25);
reset role;

select nombre || '|' || jsonb_pretty(respuesta - 'calculado_at' || jsonb_build_object('calculado_at', '2026-12-19T11:00:00Z'))
  from mock order by nombre;
rollback;
