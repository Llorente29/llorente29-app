-- scripts/conta/despacho/indicadores/contraste_cuota.sql
--
-- INDCR · Contraste de la cuota de los indicadores con lo facturado (19/12/2026). SOLO LECTURA: todo va dentro de
-- «begin transaction read only … rollback». No saca nombres, NIF ni conceptos: solo meses, recuentos y sumas. Se lanza
-- por cuenta (regla 9), DESPUÉS del real de la 1930 (20261219T1930_indcr_cuota_real), con un usuario que pueda ejecutar
-- las funciones internas (las del panel no se dan a `authenticated`):
--   psql "$URL_LECTURA" -v cuenta="'<uuid de la cuenta del despacho>'" -f scripts/conta/despacho/indicadores/contraste_cuota.sql
--
-- 1 · Por mes, con la definición nueva (_conta_desp_ind_facturado): cuota, clientes con cuota, no recurrente, ingresos
--     de DiezREC y de Sumied (sin IVA), qué parte de lo facturado casa con algún concepto fijo (€ y %) y qué parte no,
--     altas y bajas frente al mes anterior, y los clientes facturados sin ficha (null o vacía) con su importe.
-- 2 · Las fichas: cuántos clientes de la cuenta tienen la ficha null, cuántos vacía ([]) y cuántos con conceptos.
-- 3 · Por mes, lo facturado leído directamente de las tablas: DiezREC (conta_cegid_factura) y lo emitido desde Sumied
--     (conta_factura_sumied_emitida + customer_invoice, 'emitida' y sin la de prueba); «doble», las líneas de DiezREC que
--     ya emitió Sumied (su concepto está entre las retiradas de ese cliente, serie y mes, y hay factura de Sumied), que la
--     1 no cuenta; y la diferencia con la 1.
-- 4 · El mes de transición (de octubre a diciembre de 2026): el día de las facturas de DiezREC (del 15 al 31: el mes de
--     su fecha es el de la cuota, como e.mes en Sumied), los clientes con factura de las DOS fuentes en el mismo mes y los
--     que tenían cuota el mes anterior y no tienen NADA facturado en el mes (ni doble ni vacío).
-- 5 · El veredicto de noviembre de 2026.
--
-- CUÁNDO SE QUITA EL AVISO «En pruebas con datos reales» (Julio y la revisión del #1401, 19/12): cuando las dos cosas
-- se cumplen en 2026-11 (la sección 5 dice SÍ):
--   a) la cuota de noviembre cuadra con lo emitido AL CÉNTIMO: dif_sumied = 0,00 y dif_diezrec = 0,00 (sección 3);
--   b) lo facturado a clientes SIN ficha (null o vacía) es menos del 2 % de los ingresos del mes (pct_sin_ficha).
-- Los extras y trámites de clientes con ficha no cuentan para el umbral: pct_sin_casar (sección 1) es solo informativo.
\set ON_ERROR_STOP on
begin transaction read only;

create temporary table x on commit drop as select * from public._conta_desp_ind_facturado(:cuenta::uuid);

\echo '== 1 · La cuota nueva por mes (2025-11 a 2026-12)'
with cli as (
  select cliente, mes, recurrente v from x where recurrente > 0
), mes as (
  select m::date mes from generate_series(date '2025-11-01', date '2026-12-01', interval '1 month') m
), t as (
  select m.mes,
         coalesce((select sum(v) from cli where cli.mes = m.mes), 0) cuota,
         coalesce((select sum(no_recurrente) from x where x.mes = m.mes), 0) no_rec,
         coalesce((select sum(diezrec) from x where x.mes = m.mes), 0) diezrec,
         coalesce((select sum(sumied) from x where x.mes = m.mes), 0) sumied
    from mes m
)
select to_char(t.mes, 'YYYY-MM') mes,
       round(t.cuota, 2) cuota,
       (select count(*) from cli where cli.mes = t.mes) clientes_cuota,
       round(t.no_rec, 2) no_recurrente,
       round(t.diezrec, 2) ingresos_diezrec,
       round(t.sumied, 2) ingresos_sumied,
       round(t.cuota, 2) casa_eur,
       round(100.0 * t.cuota / nullif(t.diezrec + t.sumied, 0), 2) pct_casa,
       round(100.0 * t.no_rec / nullif(t.diezrec + t.sumied, 0), 2) pct_sin_casar,
       (select count(*) from cli a where a.mes = t.mes
           and not exists (select 1 from cli b where b.cliente = a.cliente and b.mes = (t.mes - interval '1 month')::date)) altas,
       round(coalesce((select sum(a.v) from cli a where a.mes = t.mes
           and not exists (select 1 from cli b where b.cliente = a.cliente and b.mes = (t.mes - interval '1 month')::date)), 0), 2) altas_eur,
       (select count(*) from cli b where b.mes = (t.mes - interval '1 month')::date
           and not exists (select 1 from cli a where a.cliente = b.cliente and a.mes = t.mes)) bajas,
       round(-coalesce((select sum(b.v) from cli b where b.mes = (t.mes - interval '1 month')::date
           and not exists (select 1 from cli a where a.cliente = b.cliente and a.mes = t.mes)), 0), 2) bajas_eur,
       (select count(*) from x where x.mes = t.mes and x.sin_ficha) clientes_sin_ficha,
       round(coalesce((select sum(no_recurrente) from x where x.mes = t.mes and x.sin_ficha), 0), 2) sin_ficha_eur
  from t order by t.mes;

\echo '== 2 · Las fichas de la cuenta (conta_cegid_cliente.conceptos)'
select count(*) filter (where c.conceptos is null) ficha_null,
       count(*) filter (where jsonb_typeof(c.conceptos) = 'array' and jsonb_array_length(c.conceptos) = 0) ficha_vacia,
       count(*) filter (where jsonb_typeof(c.conceptos) = 'array' and jsonb_array_length(c.conceptos) > 0) con_conceptos,
       count(*) clientes
  from public.conta_cegid_cliente c where c.account_id = :cuenta::uuid;

\echo '== 3 · Lo facturado, de las tablas, y la diferencia con la 1 (2025-11 a 2026-12)'
create temporary table emitida on commit drop as
  select e.company_id, e.cliente, e.serie, e.mes mes_txt, to_date(e.mes || '-01', 'YYYY-MM-DD') mes, i.base
    from public.conta_factura_sumied_emitida e
    join public.customer_invoice i on i.id = e.invoice_id and i.account_id = :cuenta::uuid and i.company_id = e.company_id
   where e.account_id = :cuenta::uuid and not e.prueba and i.status = 'emitida';
create temporary table diez on commit drop as
  select f.company_id, f.cliente, f.serie, f.lineas, f.fecha_cegid,
         date_trunc('month', to_date(f.fecha_cegid::text, 'YYYYMMDD'))::date mes, coalesce(f.base, 0) base
    from public.conta_cegid_factura f
   where f.account_id = :cuenta::uuid and f.fecha_cegid between 19000101 and 29991231 and f.cliente is not null;
create temporary table doble on commit drop as
  select d.mes, sum(case when coalesce(l->>'base', l->>'total', l->>'totalLinea', l->>'importe') ~ '^-?[0-9]+(\.[0-9]+)?$'
                         then coalesce(l->>'base', l->>'total', l->>'totalLinea', l->>'importe')::numeric else 0 end) eur
    from diez d cross join lateral jsonb_array_elements(case when jsonb_typeof(d.lineas) = 'array' then d.lineas else '[]'::jsonb end) l
   where exists (select 1 from emitida e where e.company_id = d.company_id and e.cliente = d.cliente and e.serie = d.serie and e.mes = d.mes)
     and btrim(coalesce(l->>'codigoConcepto', l->>'codigo', '')) in (
           select btrim(r.concepto) from public.conta_cegid_incidencia r
            where r.account_id = :cuenta::uuid and r.company_id = d.company_id and r.cliente = d.cliente and r.serie = d.serie
              and r.mes = to_char(d.mes, 'YYYY-MM') and r.estado = 'mandada' and r.retirada_at is not null)
   group by d.mes;
with f as (
  select mes, sum(diezrec) diezrec, sum(sumied) sumied from x group by mes
), mes as (
  select m::date mes from generate_series(date '2025-11-01', date '2026-12-01', interval '1 month') m
)
select to_char(m.mes, 'YYYY-MM') mes,
       (select count(*) from diez d where d.mes = m.mes) facturas_diezrec,
       round(coalesce((select sum(base) from diez d where d.mes = m.mes), 0), 2) base_diezrec,
       (select count(*) from emitida e where e.mes = m.mes) facturas_sumied,
       round(coalesce((select sum(base) from emitida e where e.mes = m.mes), 0), 2) base_sumied,
       round(coalesce((select eur from doble where doble.mes = m.mes), 0), 2) doble,
       round(coalesce((select sum(base) from diez d where d.mes = m.mes), 0) - coalesce((select eur from doble where doble.mes = m.mes), 0)
             - coalesce((select diezrec from f where f.mes = m.mes), 0), 2) dif_diezrec,
       round(coalesce((select sum(base) from emitida e where e.mes = m.mes), 0) - coalesce((select sumied from f where f.mes = m.mes), 0), 2) dif_sumied
  from mes m order by m.mes;

\echo '== 4 · El mes de transición (2026-10 a 2026-12)'
select to_char(m.mes, 'YYYY-MM') mes,
       (select min(extract(day from to_date(d.fecha_cegid::text, 'YYYYMMDD')))::int from diez d where d.mes = m.mes) dia_min_diezrec,
       (select max(extract(day from to_date(d.fecha_cegid::text, 'YYYYMMDD')))::int from diez d where d.mes = m.mes) dia_max_diezrec,
       -- Con factura en las dos fuentes el mismo mes: normal si en DiezREC le queda un extra (lo ya emitido se ha quitado
       -- por líneas: «doble» en la 3). Si son muchos, se mira.
       (select count(*) from x where x.mes = m.mes and x.diezrec > 0 and x.sumied > 0) clientes_en_las_dos,
       (select count(*) from x a where a.mes = (m.mes - interval '1 month')::date and a.recurrente > 0
           and not exists (select 1 from x b where b.cliente = a.cliente and b.mes = m.mes)) cuota_antes_y_nada_ahora
  from (select m::date mes from generate_series(date '2026-10-01', date '2026-12-01', interval '1 month') m) m order by m.mes;

\echo '== 5 · Noviembre de 2026: ¿se quita el aviso «En pruebas»? (al céntimo y lo sin ficha < 2 %)'
with f as (select coalesce(sum(diezrec), 0) diezrec, coalesce(sum(sumied), 0) sumied, coalesce(sum(no_recurrente), 0) no_rec,
                  coalesce(sum(no_recurrente) filter (where sin_ficha), 0) sin_ficha
             from x where mes = date '2026-11-01'),
e as (select coalesce(sum(base), 0) base from emitida where mes = date '2026-11-01'),
d as (select coalesce(sum(base), 0) base from diez where mes = date '2026-11-01'),
b as (select coalesce(sum(eur), 0) eur from doble where mes = date '2026-11-01'),
v as (select round(e.base - f.sumied, 2) dif_sumied, round(d.base - b.eur - f.diezrec, 2) dif_diezrec,
             round(100.0 * f.sin_ficha / nullif(f.diezrec + f.sumied, 0), 2) pct_sin_ficha,
             round(100.0 * f.no_rec / nullif(f.diezrec + f.sumied, 0), 2) pct_sin_casar
        from f, e, d, b)
select dif_sumied, dif_diezrec, pct_sin_ficha,
       pct_sin_casar as pct_sin_casar_informativo,
       case when dif_sumied = 0 and dif_diezrec = 0 and pct_sin_ficha < 2 then 'SÍ: se quita el aviso'
            else 'NO: el aviso se queda (' || concat_ws(', ',
                   case when dif_sumied <> 0 or dif_diezrec <> 0 then 'no cuadra al céntimo' end,
                   case when coalesce(pct_sin_ficha, 100) >= 2 then 'lo sin ficha llega al 2 %' end) || ')' end veredicto
  from v;

rollback;
