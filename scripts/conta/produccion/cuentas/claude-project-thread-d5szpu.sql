-- scripts/conta/produccion/cuentas/claude-project-thread-d5szpu.sql
--
-- SOC4 · La 1502 y la 1543 antes y después. SOLO LEE. Con corte de fecha (lo creado antes del 26/12 a las 10:35 de Madrid, cuando acabaron sus altas), para que lo que entra solo no pare el ensayo.
with e as materialized (select s.company_id c, s.codigo from public.conta_alta_sociedad s where s.codigo in ('1502', '1543') and s.estado = 'dentro'),
j as materialized (select j.id, e.codigo from public.journal_entry j join e on e.c = j.company_id where j.created_at < timestamptz '2026-12-26 09:35:00+00'),
s as materialized (select j.codigo, l.company_account_id, sum(l.debit) d, sum(l.credit) h from public.journal_line l join j on j.id = l.entry_id group by 1, 2),
f as materialized (select i.*, e.codigo from public.customer_invoice i join e on e.c = i.company_id where i.created_at < timestamptz '2026-12-26 09:35:00+00')
select clave, valor from (
  select codigo || ' 1' o, 'asientos de la ' || codigo clave, count(*)::text valor from j group by codigo
  union all select codigo || ' 2', 'su debe y su haber', sum(d) || ' · ' || sum(h) from s group by codigo
  union all select codigo || ' 3', 'huella de sus saldos por cuenta', md5(string_agg(concat_ws('|', company_account_id, d, h), ',' order by company_account_id)) from s group by codigo
  union all select codigo || ' 4', 'emitidas que ya tenía y su total', count(*) || ' · ' || sum(total) from f group by codigo
  union all select codigo || ' 5', 'huella de esas emitidas', md5(string_agg(concat_ws('|', id, series_code, number, number_text, total, import_pending), ',' order by id)) from f group by codigo
) t order by o;
