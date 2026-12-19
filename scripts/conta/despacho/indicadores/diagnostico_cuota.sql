-- Indicadores · diagnóstico de la cuota con datos reales (19/12/2026).
-- SOLO LECTURA: todo va dentro de «begin transaction read only … rollback». No saca nombres ni NIF: solo meses, conceptos,
-- cuentas y sumas. Se lanza por cuenta, filtrando por account_id (regla 9):
--   psql "$URL_LECTURA" -v cuenta="'<uuid de la cuenta del despacho>'" -f scripts/conta/despacho/indicadores/diagnostico_cuota.sql
-- Responde a: ¿qué meses tiene DiezREC y cuáles se facturaron desde Sumied?; ¿con qué conceptos se factura la cuota?
\set ON_ERROR_STOP on
begin transaction read only;

\echo '== 1 · DiezREC por mes: facturas, clientes, base total y base del concepto 001'
with f as (
  select f.*, date_trunc('month', to_date(f.fecha_cegid::text, 'YYYYMMDD'))::date as mes
    from public.conta_cegid_factura f
   where f.account_id = :cuenta and f.fecha_cegid between 19000101 and 29991231
), l as (
  select f.mes, nullif(ltrim(coalesce(x->>'codigoConcepto', x->>'codigo', ''), '0 '), '') as cod,
         coalesce((x->>'importe')::numeric, 0) as importe
    from f, jsonb_array_elements(f.lineas) x
)
select to_char(f.mes, 'YYYY-MM') as mes, count(*) as facturas, count(distinct f.company_id || ':' || f.cliente) as clientes,
       round(sum(f.base)) as base,
       (select round(sum(importe)) from l where l.mes = f.mes and l.cod = '1') as base_001,
       count(distinct f.serie) as series
  from f group by f.mes order by f.mes;

\echo '== 2 · DiezREC: los 12 conceptos con más base en 2025-2026 (código, título y en cuántos meses salen)'
with f as (
  select f.*, date_trunc('month', to_date(f.fecha_cegid::text, 'YYYYMMDD'))::date as mes
    from public.conta_cegid_factura f
   where f.account_id = :cuenta and f.fecha_cegid between 20250101 and 20261231
)
select nullif(ltrim(coalesce(x->>'codigoConcepto', x->>'codigo', ''), '0 '), '') as cod,
       left(max(x->>'tituloConcepto'), 40) as titulo,
       count(distinct f.mes) as meses, count(distinct f.company_id || ':' || f.cliente) as clientes,
       round(sum(coalesce((x->>'importe')::numeric, 0))) as base
  from f, jsonb_array_elements(f.lineas) x
 group by 1 order by base desc nulls last limit 12;

\echo '== 3 · DiezREC: series por año (¿cambia la serie de la cuota?)'
select f.ejercicio, f.serie, count(*) as facturas, round(sum(f.base)) as base
  from public.conta_cegid_factura f where f.account_id = :cuenta
 group by 1, 2 order by 1, 2;

\echo '== 4 · Meses que se pasaron a Sumied (retirados de Cegid y emitidos aquí)'
select m.mes, (m.retirada_at is not null) as retirado_de_cegid, m.retiradas, round(m.retirado_cent / 100.0) as retirado_eur,
       (m.vuelta_at is not null) as volvio_a_cegid, (m.emitida_at is not null) as emitido_en_sumied
  from public.conta_factura_sumied_mes m where m.account_id = :cuenta order by m.mes;

\echo '== 5 · Facturas emitidas desde Sumied por mes (sin las de prueba)'
select e.mes, count(*) as facturas, count(distinct e.company_id || ':' || e.cliente) as clientes,
       round(sum(ci.base)) as base, count(*) filter (where ci.status <> 'emitida') as no_emitidas
  from public.conta_factura_sumied_emitida e
  join public.customer_invoice ci on ci.id = e.invoice_id and ci.account_id = e.account_id
 where e.account_id = :cuenta and not e.prueba
 group by e.mes order by e.mes;

\echo '== 6 · Fecha de la factura frente al mes que factura (¿se factura el mes siguiente?)'
select to_char(date_trunc('month', to_date(f.fecha_cegid::text, 'YYYYMMDD')), 'YYYY-MM') as mes_fecha,
       extract(day from to_date(f.fecha_cegid::text, 'YYYYMMDD'))::int as dia, count(*) as facturas
  from public.conta_cegid_factura f
 where f.account_id = :cuenta and f.fecha_cegid between 20260101 and 20261231
 group by 1, 2 having count(*) >= 5 order by 1, 2;

rollback;
