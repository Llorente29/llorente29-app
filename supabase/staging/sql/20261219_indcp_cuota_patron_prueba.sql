-- supabase/staging/sql/20261219_indcp_cuota_patron_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de la 2115 (20261219T2115_indcp_cuota_patron), con la 1215 y la 1930
-- delante. Todo en una transacción con ROLLBACK. Nombra lo que cambia: public._conta_desp_ind_facturado(uuid),
-- public._conta_desp_ind_mes(uuid,date,jsonb), public.conta_desp_indicadores(uuid,date,numeric,numeric,numeric), y la
-- nueva public._conta_desp_ind_lineas(uuid).
--
-- Cuenta A de la semilla C01 (administradora a1). Datos INVENTADOS: clientes «Cliente inventado N» y conceptos
-- «Concepto inventado». Escribe (y deshace) en conta_cegid_cliente, conta_cegid_factura, conta_cegid_incidencia,
-- conta_factura_sumied_mes, conta_factura_sumied_emitida y customer_invoice. Ninguna tabla de cobros ni de recibos.
--
-- A · Casos con cifras exactas (de julio a octubre de 2026 en DiezREC, noviembre desde Sumied):
--   9201 con ficha (0005): 100 € cada mes; en octubre un 0039 de 15 (extra). En noviembre, además, una de DiezREC de la
--        misma serie con su 0005 (ya emitido desde Sumied: no cuenta) y un 0039 de 15 (extra, sí cuenta).
--   9202 sin ficha (null), 0005 de 80 € desde julio: julio, agosto y septiembre es alta (cliente nuevo, en espera);
--        octubre completa el patrón (3 de 4) y entra en la cuota; noviembre, 4 de 4.
--   9203 con la ficha vacía ([]), 0011 de 50 € de julio a octubre; en noviembre Sumied factura 00011 de 50: no es el
--        mismo concepto (no se normaliza): puntual, y la cuota de 9203 cae (variación sin explicar).
--   9204 sin ficha, 0005 de 60 € de julio a noviembre y un 0020 de 30 en julio, septiembre y octubre: en octubre, 2 de 4
--        (sin clasificar).
--   9205 sin ficha, 0005 de 70 € de julio a noviembre y en noviembre un 0039 de 40 (puntual: el cliente no es nuevo).
--   Octubre: cuota 360 (ficha 100, patrón 260), extra 15, sin clasificar 30. Noviembre: cuota 310 (ficha 100, patrón
--   210), extra 15, puntual 90; variación sin explicar (310 − 360) ÷ 360 = −13,89 %.
-- B · La población, con la forma de QBO: 400 clientes, el 7 % con ficha (28) y el resto sin ficha (null o vacía);
--   de noviembre de 2025 a octubre de 2026 en DiezREC y noviembre y diciembre SOLO desde Sumied; picos de campaña en
--   febrero y de agosto a octubre; trámites sueltos; subida del 3 % en enero; altas y bajas; meses saltados. Se miden los
--   cuatro criterios con contraste_cuota_cuerpo.sql en noviembre y en diciembre, y se comprueba el sentido contrario:
--   en diciembre, un código mal escrito por Sumied hace NO; una ficha con códigos que no casan, también.
-- C · a6 (no administra) y la B: 42501. La vuelta atrás deja las de la 1930, y la 2115 vuelve a entrar.

\set ON_ERROR_STOP on
begin;
-- Si algo se cuelga, que falle con un error (y diga dónde) y no con el corte del paso a los 15 minutos.
set local statement_timeout = '120s';
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA INDCP: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public._conta_desp_ind_lineas(uuid)') is null then raise exception 'PRUEBA INDCP · 0: falta la 2115 delante.'; end if;
end $$;

-- Regla 31 · la misma vara antes y después que la 1930: C1 de noviembre, sus clientes, los ingresos y el tiempo.
create function pg_temp.medir(p_que text) returns void language plpgsql as $m$
declare t0 timestamptz := clock_timestamp(); r jsonb;
begin
  r := public.conta_desp_indicadores('c01a0000-0000-4000-8000-00000000000a', date '2026-11-01');
  raise notice 'REGLA 31 · % · noviembre 2026 · C1 % · clientes % · DiezREC % · Sumied % · origen % · % ms', p_que,
    coalesce(r -> 'c1' ->> 'valor', 'sin dato'), r -> 'c1' ->> 'clientes', r -> 'cuota' -> 'ingresos_mes' ->> 'diezrec',
    r -> 'cuota' -> 'ingresos_mes' ->> 'sumied', r -> 'cuota' -> 'origen', round(extract(epoch from clock_timestamp() - t0) * 1000);
end $m$;
grant execute on function pg_temp.medir(text) to authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
select pg_temp.medir('población de staging (cuenta A)');
reset role;

-- Una base de pruebas: la empresa de la cuenta A, sin nada de lo que leen los indicadores.
create temporary table emp on commit drop as
  select id from public.company where account_id = 'c01a0000-0000-4000-8000-00000000000a' order by id limit 1;
create function pg_temp.vaciar() returns void language sql as $v$
  delete from public.conta_factura_sumied_emitida where account_id = 'c01a0000-0000-4000-8000-00000000000a';
  delete from public.conta_cegid_incidencia where account_id = 'c01a0000-0000-4000-8000-00000000000a' and gc_cobro_id like 'PM-INDCP-%';
  delete from public.conta_factura_sumied_mes where account_id = 'c01a0000-0000-4000-8000-00000000000a';
  delete from public.conta_cegid_factura where account_id = 'c01a0000-0000-4000-8000-00000000000a';
  delete from public.conta_cegid_cliente where account_id = 'c01a0000-0000-4000-8000-00000000000a';
$v$;
-- Lo que se factura: «plan» (cliente, mes, concepto, base). Hasta octubre de 2026 va a DiezREC (una factura por cliente
-- y mes, fecha del 20, serie IP); desde noviembre, a Sumied (las líneas retiradas y su factura emitida, serie IP).
create temporary table plan (cli int, mes date, cod text, base numeric) on commit drop;
-- Una factura emitida no se borra: las de A se quedan (sin su conta_factura_sumied_emitida, no cuentan) y las de B
-- siguen la numeración.
create temporary sequence num_ip start 5001;
create function pg_temp.cargar() returns void language plpgsql as $c$
begin
  insert into public.conta_cegid_factura (company_id, account_id, ejercicio, serie, codigo, cliente, nombre_fiscal, fecha_cegid, base, iva, total, lineas)
  select (select id from emp), 'c01a0000-0000-4000-8000-00000000000a', extract(year from p.mes)::int, 'IP',
         row_number() over (partition by extract(year from p.mes) order by p.mes, p.cli)::int, p.cli, 'Cliente inventado ' || p.cli,
         to_char(p.mes, 'YYYYMM')::bigint * 100 + 20, sum(p.base), round(sum(p.base) * 0.21, 2), round(sum(p.base) * 1.21, 2),
         jsonb_agg(jsonb_build_object('codigoConcepto', p.cod, 'importe', p.base, 'descripcion', 'Concepto inventado') order by p.cod)
    from plan p where p.mes < date '2026-11-01' group by p.cli, p.mes;
  insert into public.conta_factura_sumied_mes (company_id, account_id, mes, retirada_at, emitida_at)
  select distinct (select id from emp), 'c01a0000-0000-4000-8000-00000000000a'::uuid, to_char(p.mes, 'YYYY-MM'), now(), now()
    from plan p where p.mes >= date '2026-11-01';
  insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, concepto, serie, texto, base, total, estado, retirada_at)
  select (select id from emp), 'c01a0000-0000-4000-8000-00000000000a', 'PM-INDCP-' || row_number() over (), to_char(p.mes, 'YYYY-MM'), p.cli, p.cod,
         'IP', 'Concepto inventado', p.base, round(p.base * 1.21, 2), 'mandada', now()
    from plan p where p.mes >= date '2026-11-01';
  create temporary table fac_s on commit drop as
    select gen_random_uuid() id, p.cli, p.mes, sum(p.base) b, nextval('num_ip')::int n
      from plan p where p.mes >= date '2026-11-01' group by p.cli, p.mes;
  insert into public.customer_invoice (id, account_id, company_id, status, series_code, fiscal_year, number, number_text, issue_date, base, tax, total)
  select f.id, 'c01a0000-0000-4000-8000-00000000000a', (select id from emp), 'emitida', 'IP', 2026, f.n, '2026/IP/' || f.n,
         (f.mes + interval '27 days')::date, f.b, round(f.b * 0.21, 2), round(f.b * 1.21, 2)
    from fac_s f;
  insert into public.conta_factura_sumied_emitida (company_id, account_id, mes, serie, cliente, invoice_id, prueba)
  select (select id from emp), 'c01a0000-0000-4000-8000-00000000000a', to_char(f.mes, 'YYYY-MM'), 'IP', f.cli, f.id, false from fac_s f;
  drop table fac_s;
  -- Estadísticas al día tras cargar: sin ellas, el plan se hace con las de la carga anterior (o con ninguna) y una unión
  -- entre miles de líneas puede salir en bucle anidado y no acabar. «analyze» dentro de la transacción también se deshace.
  analyze public.conta_cegid_cliente;
  analyze public.conta_cegid_factura;
  analyze public.conta_cegid_incidencia;
  analyze public.conta_factura_sumied_emitida;
  analyze public.conta_factura_sumied_mes;
  analyze public.customer_invoice;
end $c$;

-- ── A · Casos con cifras exactas ──
select pg_temp.vaciar();
insert into public.conta_cegid_cliente (company_id, account_id, codigo, nombre_fiscal, conceptos)
select (select id from emp), 'c01a0000-0000-4000-8000-00000000000a', x.cod, 'Cliente inventado ' || x.cod, x.conceptos::jsonb
  from (values (9201, '[{"codigoConcepto":"0005","importe":100,"cantidad":1,"totalLinea":100,"descripcion":"Concepto inventado A"}]'),
               (9202, null), (9203, '[]'), (9204, null), (9205, null)) x(cod, conceptos);
insert into plan
select c.cli, m::date, c.cod, c.base
  from (values (9201, '0005', 100), (9202, '0005', 80), (9203, '0011', 50), (9204, '0005', 60), (9205, '0005', 70)) c(cli, cod, base)
  cross join generate_series(date '2026-07-01', date '2026-11-01', interval '1 month') m
 where not (c.cli = 9203 and m = date '2026-11-01');
insert into plan values (9201, date '2026-10-01', '0039', 15), (9203, date '2026-11-01', '00011', 50),
  (9204, date '2026-07-01', '0020', 30), (9204, date '2026-09-01', '0020', 30), (9204, date '2026-10-01', '0020', 30),
  (9205, date '2026-11-01', '0039', 40);
select pg_temp.cargar();
-- 9201 en noviembre también en DiezREC, de la misma serie: su 0005 ya emitido (no cuenta) y un 0039 de 15 (sí).
insert into public.conta_cegid_factura (company_id, account_id, ejercicio, serie, codigo, cliente, nombre_fiscal, fecha_cegid, base, iva, total, lineas)
values ((select id from emp), 'c01a0000-0000-4000-8000-00000000000a', 2026, 'IP', 9999, 9201, 'Cliente inventado 9201', 20261120, 115, 24.15, 139.15,
        '[{"codigoConcepto":"0005","importe":100},{"codigoConcepto":"0039","importe":15}]');

do $$
declare o record; n record; s numeric; v jsonb;
begin
  select coalesce(sum(recurrente), 0) cuota, coalesce(sum(ficha), 0) ficha, coalesce(sum(patron), 0) patron, coalesce(sum(extra), 0) extra,
         coalesce(sum(alta), 0) alta, coalesce(sum(puntual), 0) puntual, coalesce(sum(sin_clasificar), 0) sc
    into o from public._conta_desp_ind_facturado('c01a0000-0000-4000-8000-00000000000a') where mes = date '2026-10-01';
  if (o.cuota, o.ficha, o.patron, o.extra, o.alta, o.puntual, o.sc) is distinct from (360::numeric, 100::numeric, 260::numeric, 15::numeric, 0::numeric, 0::numeric, 30::numeric) then
    raise exception 'PRUEBA INDCP · A: octubre debía dar cuota 360 (ficha 100, patrón 260), extra 15, sin clasificar 30, y da %', o;
  end if;
  select coalesce(sum(recurrente), 0) cuota, coalesce(sum(ficha), 0) ficha, coalesce(sum(patron), 0) patron, coalesce(sum(extra), 0) extra,
         coalesce(sum(alta), 0) alta, coalesce(sum(puntual), 0) puntual, coalesce(sum(sin_clasificar), 0) sc,
         coalesce(sum(diezrec), 0) diezrec, coalesce(sum(sumied), 0) sumied
    into n from public._conta_desp_ind_facturado('c01a0000-0000-4000-8000-00000000000a') where mes = date '2026-11-01';
  if (n.cuota, n.ficha, n.patron, n.extra, n.alta, n.puntual, n.sc, n.diezrec, n.sumied)
     is distinct from (310::numeric, 100::numeric, 210::numeric, 15::numeric, 0::numeric, 90::numeric, 0::numeric, 15::numeric, 400::numeric) then
    raise exception 'PRUEBA INDCP · A: noviembre debía dar cuota 310 (ficha 100, patrón 210), extra 15, puntual 90, DiezREC 15 y Sumied 400, y da %', n;
  end if;
  -- 9202: alta en espera en septiembre; entra en la cuota en octubre, al completar el patrón.
  select sum(alta) into s from public._conta_desp_ind_facturado('c01a0000-0000-4000-8000-00000000000a') where cliente like '%:9202' and mes = date '2026-09-01';
  if s is distinct from 80::numeric then raise exception 'PRUEBA INDCP · A: 9202 en septiembre debía ser alta de 80 y es %', s; end if;
  if not exists (select 1 from public._conta_desp_ind_lineas('c01a0000-0000-4000-8000-00000000000a')
                  where cliente like '%:9202' and mes = date '2026-10-01' and concepto = '0005' and origen = 'patron' and meses_previos = 3) then
    raise exception 'PRUEBA INDCP · A: 9202 debía entrar en la cuota en octubre (3 de 4)';
  end if;
  -- 0011 y 00011 son dos: el 00011 de noviembre de 9203 es puntual.
  if not exists (select 1 from public._conta_desp_ind_lineas('c01a0000-0000-4000-8000-00000000000a')
                  where cliente like '%:9203' and mes = date '2026-11-01' and concepto = '00011' and clase = 'puntual' and meses_previos = 0) then
    raise exception 'PRUEBA INDCP · A: el 00011 de 9203 en noviembre debía ser puntual (0011 y 00011 son dos)';
  end if;
  raise notice 'PRUEBA INDCP · A · octubre % · noviembre %', o, n;
end $$;
-- El panel: «cuota.definicion» y el origen del mes.
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare r jsonb;
begin
  r := public.conta_desp_indicadores('c01a0000-0000-4000-8000-00000000000a', date '2026-11-01');
  if r->'cuota'->>'definicion' <> 'ficha_o_patron_3_de_4' or (r->'c1'->>'valor')::numeric <> 310 or (r->'c1'->>'clientes')::int <> 4
     or (r->'cuota'->'origen'->>'patron')::numeric <> 210 or (r->'cuota'->'origen'->>'puntual')::numeric <> 90 then
    raise exception 'PRUEBA INDCP · A: el panel de noviembre debía dar C1 310 de 4, patrón 210 y puntual 90: % · %', r->'c1', r->'cuota';
  end if;
  raise notice 'PRUEBA INDCP · A · panel · C1 % de % · %', r->'c1'->>'valor', r->'c1'->>'clientes', r->'cuota'->'origen';
end $$;
reset role;
\set cuenta '''c01a0000-0000-4000-8000-00000000000a'''
\set mes '''2026-11-01'''
create function pg_temp.veredicto_es(p_que text, r text, p_como text) returns void language plpgsql as $v$
begin
  if r is null or r not like p_como then raise exception 'PRUEBA INDCP · %: el veredicto debía ser «%» y es «%»', p_que, p_como, r; end if;
  raise notice 'PRUEBA INDCP · % · %', p_que, r;
end $v$;
\i scripts/conta/despacho/indicadores/contraste_cuota_cuerpo.sql
-- Noviembre de A: cuadra; el patrón de 9201 (con ficha) coincide con su ficha; sin clasificar 0; la cuota cae −13,89 %
-- sin explicar (el 00011 de 9203).
select pg_temp.veredicto_es('A · noviembre', :'veredicto', 'NO: el aviso se queda (la cuota varía sin explicar -13.89 %)');

-- ── B · La población, con la forma de QBO ──
select pg_temp.vaciar();
truncate plan;
create function pg_temp.h(i int, sal text) returns int language sql immutable as $h$ select abs(hashtext(i::text || sal)) % 1000 $h$;
create temporary table pob on commit drop as
  select 10000 + i cli, i,
         case when i % 100 < 7 then 'ficha' when pg_temp.h(i, 'f') < 600 then 'null' else 'vacia' end tipo,
         -- Un 10 % entra después (de marzo a noviembre de 2026); un 5 % se va (su último mes, de abril a octubre).
         case when pg_temp.h(i, 'alta') < 100 then (date '2026-03-01' + make_interval(months => pg_temp.h(i, 'am') % 9))::date
              else date '2025-11-01' end desde,
         case when pg_temp.h(i, 'baja') < 50 then (date '2026-04-01' + make_interval(months => pg_temp.h(i, 'bm') % 7))::date
              else date '2026-12-01' end hasta,
         (array['0005', '0007', '00011', '0011', '0021'])[1 + pg_temp.h(i, 'c1') % 5] c1, 40 + pg_temp.h(i, 'a1') % 260 a1,
         case when pg_temp.h(i, 'dos') < 350 then (array['0005', '0007', '00011', '0011', '0021'])[1 + (pg_temp.h(i, 'c1') + 1 + pg_temp.h(i, 'c2') % 4) % 5] end c2,
         20 + pg_temp.h(i, 'a2') % 100 a2
    from generate_series(1, 400) i;
-- La cuota de cada cliente, cada mes de su vida, con la subida del 3 % en enero y un 2 % de meses saltados.
insert into plan
select p.cli, m::date, c.cod, round(c.base * case when m >= date '2026-01-01' then 1.03 else 1 end, 2)
  from pob p
  cross join lateral (values (p.c1, p.a1), (p.c2, p.a2)) c(cod, base)
  cross join generate_series(date '2025-11-01', date '2026-12-01', interval '1 month') m
 where c.cod is not null and m >= p.desde and m <= p.hasta
   and pg_temp.h(p.i, c.cod || to_char(m, 'YYYYMM') || 'salta') >= 20;
-- Dos clientes con ficha estrenan en octubre un 0031 de 25 €, que ya está en su ficha (el patrón no lo ve todavía).
insert into plan
select p.cli, m::date, '0031', 25 from pob p cross join generate_series(date '2026-10-01', date '2026-12-01', interval '1 month') m
 where p.tipo = 'ficha' and p.i in (3, 103) and m <= p.hasta;
-- Trámites sueltos: un 5 % de los meses de cada cliente, de 20 a 150 €.
insert into plan
select p.cli, m::date, '0039', 20 + pg_temp.h(p.i, to_char(m, 'YYYYMM') || 'ta') % 131
  from pob p cross join generate_series(date '2025-11-01', date '2026-12-01', interval '1 month') m
 where m >= p.desde and m <= p.hasta and pg_temp.h(p.i, to_char(m, 'YYYYMM') || 'tr') < 50;
-- Los picos de campaña: febrero y de agosto a octubre, a la mitad de los clientes, de 30 a 200 €.
insert into plan
select p.cli, m::date, '0090', 30 + pg_temp.h(p.i, to_char(m, 'YYYYMM') || 'pa') % 171
  from pob p cross join (values (date '2026-02-01'), (date '2026-08-01'), (date '2026-09-01'), (date '2026-10-01')) v(m)
 where v.m >= p.desde and v.m <= p.hasta and pg_temp.h(p.i, to_char(v.m, 'YYYYMM') || 'pi') < 500;
-- Las fichas: el 7 % con sus conceptos fijos de hoy (con la subida); el resto, null o [].
insert into public.conta_cegid_cliente (company_id, account_id, codigo, nombre_fiscal, conceptos)
select (select id from emp), 'c01a0000-0000-4000-8000-00000000000a', p.cli, 'Cliente inventado ' || p.cli,
       case p.tipo when 'null' then null when 'vacia' then '[]'::jsonb
            else (select jsonb_agg(jsonb_build_object('codigoConcepto', c.cod, 'importe', c.base, 'cantidad', 1, 'totalLinea', c.base,
                                                      'descripcion', 'Concepto inventado'))
                    from (values (p.c1, round(p.a1 * 1.03, 2)), (p.c2, round(p.a2 * 1.03, 2)),
                                 (case when p.i in (3, 103) then '0031' end, 25)) c(cod, base) where c.cod is not null) end
  from pob p;
select pg_temp.cargar();
do $$
declare r record;
begin
  select count(*) filter (where tipo = 'ficha') ficha, count(*) filter (where tipo = 'null') nulas, count(*) filter (where tipo = 'vacia') vacias,
         count(*) filter (where desde > date '2025-11-01') altas, count(*) filter (where hasta < date '2026-12-01') bajas
    into r from pob;
  raise notice 'PRUEBA INDCP · B · la población: % clientes con ficha, % null, % vacías; % altas y % bajas; % líneas', r.ficha, r.nulas, r.vacias,
    r.altas, r.bajas, (select count(*) from plan);
end $$;
\i scripts/conta/despacho/indicadores/contraste_cuota_cuerpo.sql
\set veredicto_nov :veredicto
\set mes '''2026-12-01'''
\i scripts/conta/despacho/indicadores/contraste_cuota_cuerpo.sql
\set veredicto_dic :veredicto
select pg_temp.veredicto_es('B · noviembre', :'veredicto_nov', 'SÍ:%');
select pg_temp.veredicto_es('B · diciembre', :'veredicto_dic', 'SÍ:%');
set local role authenticated;
select pg_temp.medir('con la población inventada');
reset role;

-- En sentido contrario. 1 · En diciembre, Sumied escribe sin ceros el código de un tercio de los clientes sin ficha
-- («5» por «0005»): ese concepto no tiene patrón y la cuota cae sin explicar.
update public.conta_cegid_incidencia i set concepto = ltrim(i.concepto, '0')
 where i.account_id = 'c01a0000-0000-4000-8000-00000000000a' and i.mes = '2026-12' and i.gc_cobro_id like 'PM-INDCP-%'
   and i.concepto <> '0039' and pg_temp.h(i.cliente, 'tercio') < 333
   and exists (select 1 from pob p where p.cli = i.cliente and p.tipo <> 'ficha');
\i scripts/conta/despacho/indicadores/contraste_cuota_cuerpo.sql
select pg_temp.veredicto_es('B · diciembre con códigos sin ceros', :'veredicto', 'NO:%la cuota varía sin explicar%');
-- 2 · Las fichas con un código que no casa con sus líneas: la ficha y el patrón se apartan.
\set mes '''2026-11-01'''
update public.conta_cegid_cliente k set conceptos = (select jsonb_agg(c || jsonb_build_object('codigoConcepto', 'X' || (c->>'codigoConcepto')))
                                                      from jsonb_array_elements(k.conceptos) c)
 where k.account_id = 'c01a0000-0000-4000-8000-00000000000a' and jsonb_typeof(k.conceptos) = 'array' and jsonb_array_length(k.conceptos) > 0
   and k.codigo % 2 = 0;
\i scripts/conta/despacho/indicadores/contraste_cuota_cuerpo.sql
select pg_temp.veredicto_es('B · noviembre con fichas que no casan', :'veredicto', 'NO:%el patrón se aparta de la ficha%');

-- ── C · a6 (no administra) y la cuenta B: 42501 ──
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a6', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$ begin
  perform public.conta_desp_indicadores('c01a0000-0000-4000-8000-00000000000a', date '2026-11-01');
  raise exception 'PRUEBA INDCP · C: a6 no administra y ha leído el panel';
exception when insufficient_privilege then raise notice 'PRUEBA INDCP · C · a6: 42501';
end $$;
do $$ begin
  perform public._conta_desp_ind_lineas('c01a0000-0000-4000-8000-00000000000a');
  raise exception 'PRUEBA INDCP · C: authenticated ha llamado a la interna _conta_desp_ind_lineas';
exception when insufficient_privilege then raise notice 'PRUEBA INDCP · C · _conta_desp_ind_lineas: sin permiso para authenticated';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', 'c01b0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$ begin
  perform public.conta_desp_indicadores('c01a0000-0000-4000-8000-00000000000a', date '2026-11-01');
  raise exception 'PRUEBA INDCP · C: la B ha leído el panel de la A';
exception when insufficient_privilege then raise notice 'PRUEBA INDCP · C · la B: 42501';
end $$;
reset role;

-- La vuelta atrás (del respaldo, byte a byte) y otra vez la 2115.
\i supabase/vuelta-atras/20261219T2115_indcp_cuota_patron.down.sql
do $$ begin
  if to_regprocedure('public._conta_desp_ind_lineas(uuid)') is not null
     or pg_get_functiondef('public._conta_desp_ind_facturado(uuid)'::regprocedure) like '%_conta_desp_ind_lineas%'
     or pg_get_functiondef('public.conta_desp_indicadores(uuid,date,numeric,numeric,numeric)'::regprocedure) like '%ficha_o_patron%' then
    raise exception 'PRUEBA INDCP · C: la vuelta atrás no dejó las de la 1930.';
  end if;
  raise notice 'PRUEBA INDCP · C · la vuelta atrás deja las de la 1930';
end $$;
\i supabase/migrations/20261219T2115_indcp_cuota_patron.sql
do $$ begin
  if to_regprocedure('public._conta_desp_ind_lineas(uuid)') is null then raise exception 'PRUEBA INDCP · C: la 2115 no volvió a entrar.'; end if;
end $$;

\echo 'PRUEBA INDCP · TODO EN VERDE'
rollback;
