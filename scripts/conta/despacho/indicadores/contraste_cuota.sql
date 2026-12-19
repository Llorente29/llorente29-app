-- scripts/conta/despacho/indicadores/contraste_cuota.sql
--
-- INDCR · Contraste de la cuota de los indicadores con lo facturado (19/12/2026). SOLO LECTURA: todo va dentro de
-- «begin transaction read only … rollback». No saca nombres, NIF ni conceptos: solo meses, recuentos y sumas. Se lanza
-- por cuenta (regla 9), DESPUÉS del real de la 1930 (20261219T1930_indcr_cuota_real), con un usuario que pueda ejecutar
-- las funciones internas (las del panel no se dan a `authenticated`):
--   psql "$URL_LECTURA" -v cuenta="'<uuid de la cuenta del despacho>'" -f scripts/conta/despacho/indicadores/contraste_cuota.sql
--
-- 1 · Por mes, con la definición nueva (_conta_desp_ind_facturado): cuota, clientes con cuota, no recurrente, ingresos
--     de DiezREC y de Sumied (sin IVA), altas y bajas frente al mes anterior, y clientes facturados sin ficha leída.
-- 2 · Por mes, lo facturado leído directamente de las tablas: DiezREC (conta_cegid_factura) y lo emitido desde Sumied
--     (conta_factura_sumied_emitida + customer_invoice, 'emitida' y sin la de prueba), y la diferencia con la 1.
--     DiezREC puede salir mayor en la 2: la 1 no cuenta una de DiezREC si el cliente tiene la de Sumied de esa serie y mes
--     (nada dos veces); esa diferencia sale aparte, en «doble».
--     NOVIEMBRE CUADRA si en 2026-11 la diferencia de Sumied es 0 y la de DiezREC es igual a «doble».
\set ON_ERROR_STOP on
begin transaction read only;

\echo '== 1 · La cuota nueva por mes (2025-11 a 2026-12)'
with x as (
  select * from public._conta_desp_ind_facturado(:cuenta::uuid)
), cli as (
  select cliente, mes, recurrente v from x where recurrente > 0
), mes as (
  select m::date mes from generate_series(date '2025-11-01', date '2026-12-01', interval '1 month') m
)
select to_char(m.mes, 'YYYY-MM') mes,
       round(coalesce((select sum(v) from cli where cli.mes = m.mes), 0), 2) cuota,
       (select count(*) from cli where cli.mes = m.mes) clientes_cuota,
       round(coalesce((select sum(no_recurrente) from x where x.mes = m.mes), 0), 2) no_recurrente,
       round(coalesce((select sum(diezrec) from x where x.mes = m.mes), 0), 2) ingresos_diezrec,
       round(coalesce((select sum(sumied) from x where x.mes = m.mes), 0), 2) ingresos_sumied,
       (select count(*) from cli a where a.mes = m.mes
           and not exists (select 1 from cli b where b.cliente = a.cliente and b.mes = (m.mes - interval '1 month')::date)) altas,
       round(coalesce((select sum(a.v) from cli a where a.mes = m.mes
           and not exists (select 1 from cli b where b.cliente = a.cliente and b.mes = (m.mes - interval '1 month')::date)), 0), 2) altas_eur,
       (select count(*) from cli b where b.mes = (m.mes - interval '1 month')::date
           and not exists (select 1 from cli a where a.cliente = b.cliente and a.mes = m.mes)) bajas,
       round(-coalesce((select sum(b.v) from cli b where b.mes = (m.mes - interval '1 month')::date
           and not exists (select 1 from cli a where a.cliente = b.cliente and a.mes = m.mes)), 0), 2) bajas_eur,
       (select count(*) from x where x.mes = m.mes and x.sin_ficha) sin_ficha
  from mes m order by m.mes;

\echo '== 2 · Lo facturado, de las tablas, y la diferencia con la 1 (2025-11 a 2026-12)'
with emitida as (
  select e.company_id, e.cliente, e.serie, to_date(e.mes || '-01', 'YYYY-MM-DD') mes, i.base
    from public.conta_factura_sumied_emitida e
    join public.customer_invoice i on i.id = e.invoice_id and i.account_id = :cuenta::uuid
   where e.account_id = :cuenta::uuid and not e.prueba and i.status = 'emitida'
), diez as (
  select f.company_id, f.cliente, f.serie, date_trunc('month', to_date(f.fecha_cegid::text, 'YYYYMMDD'))::date mes, coalesce(f.base, 0) base
    from public.conta_cegid_factura f
   where f.account_id = :cuenta::uuid and f.fecha_cegid between 19000101 and 29991231 and f.cliente is not null
), x as (
  select mes, sum(diezrec) diezrec, sum(sumied) sumied from public._conta_desp_ind_facturado(:cuenta::uuid) group by mes
), mes as (
  select m::date mes from generate_series(date '2025-11-01', date '2026-12-01', interval '1 month') m
)
select to_char(m.mes, 'YYYY-MM') mes,
       (select count(*) from diez d where d.mes = m.mes) facturas_diezrec,
       round(coalesce((select sum(base) from diez d where d.mes = m.mes), 0), 2) base_diezrec,
       (select count(*) from emitida e where e.mes = m.mes) facturas_sumied,
       round(coalesce((select sum(base) from emitida e where e.mes = m.mes), 0), 2) base_sumied,
       round(coalesce((select sum(d.base) from diez d where d.mes = m.mes and exists (select 1 from emitida e
           where e.company_id = d.company_id and e.cliente = d.cliente and e.serie = d.serie and e.mes = d.mes)), 0), 2) doble,
       round(coalesce((select sum(base) from diez d where d.mes = m.mes), 0) - coalesce((select diezrec from x where x.mes = m.mes), 0), 2) dif_diezrec,
       round(coalesce((select sum(base) from emitida e where e.mes = m.mes), 0) - coalesce((select sumied from x where x.mes = m.mes), 0), 2) dif_sumied
  from mes m order by m.mes;

rollback;
