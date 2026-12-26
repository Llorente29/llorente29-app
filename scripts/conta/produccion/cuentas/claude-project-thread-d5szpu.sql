-- scripts/conta/produccion/cuentas/claude-project-thread-d5szpu.sql
--
-- SOC4 · La 1502 antes y después. SOLO LEE. Con corte de fecha (lo creado antes del 26/12 a las 10:33 de Madrid, cuando acabó su alta), para que lo que entra solo no pare el ensayo.
with e as materialized (select s.company_id c from public.conta_alta_sociedad s where s.codigo = '1502' and s.estado = 'dentro'),
f as materialized (select i.* from public.customer_invoice i join e on e.c = i.company_id where i.created_at < timestamptz '2026-12-26 09:33:00+00')
select clave, valor from (
  select 1 o, 'asientos de la 1502' clave, count(*)::text valor from public.journal_entry j join e on e.c = j.company_id where j.created_at < timestamptz '2026-12-26 09:33:00+00'
  union all select 2, 'su debe, sumado', coalesce(sum(l.debit), 0)::text from public.journal_line l join public.journal_entry j on j.id = l.entry_id join e on e.c = j.company_id where j.created_at < timestamptz '2026-12-26 09:33:00+00'
  union all select 3, 'emitidas que ya tenía y su total', count(*) || ' · ' || coalesce(sum(total), 0) from f
  union all select 4, 'huella de esas emitidas', coalesce(md5(string_agg(concat_ws('|', id, series_code, number, number_text, total, import_pending), ',' order by id)), '-') from f
) t order by o;
