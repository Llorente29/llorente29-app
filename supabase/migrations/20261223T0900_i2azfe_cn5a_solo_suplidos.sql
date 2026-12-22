-- supabase/migrations/20261223T0900_i2azfe_cn5a_solo_suplidos.sql
-- cambia: public.conta_erp10_cuadre_sociedad_emitidas · prueba: supabase/staging/sql/20261223_i2azfe_emitidas_fuera_del_libro_prueba.sql
--
-- CN5a · UNA FACTURA QUE SOLO LLEVA SUPLIDOS TAMBIÉN ES UNA FACTURA. No va al libro de IVA (base 0, IVA 0), y por eso el cuadre de cada noche la
-- daba por perdida aunque Sumied tenga su ficha y su asiento. Ahora cuenta, sin tramos, como la da ERP10.
-- Y el NIF de una factura traída de ERP10 es el que lleva allí, también si está vacío: antes se tapaba con el de la ficha del cliente (hoy no le
-- pasa a ninguna enlazada; con la 0910 entran las primeras).
--
-- CAMBIA, con su respaldo: conta_erp10_cuadre_sociedad_emitidas. Solo lee. Nada en el camino del pedido.
--
-- Vuelta atrás: supabase/vuelta-atras/20261223T0900_i2azfe_cn5a_solo_suplidos.down.sql

select public._respaldar_funcion('public.conta_erp10_cuadre_sociedad_emitidas(uuid,date,date)', '20261223T0900_i2azfe_cn5a_solo_suplidos');
create or replace function public.conta_erp10_cuadre_sociedad_emitidas(p_company uuid, p_desde date, p_hasta date)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with iva as materialized (
    select j.id, t.rate,
           sum(case when l.credit - l.debit < 0 then -abs(coalesce(l.tax_base, 0)) else coalesce(l.tax_base, 0) end) as base,
           -- Sin cuota (exenta, UE…) el libro va en el propio apunte de la venta (E8b): su importe es la base, no el IVA.
           sum(case when coalesce(t.treatment, 'taxed') = 'taxed' and coalesce(t.rate, 1) <> 0 then l.credit - l.debit else 0 end) as cuota
      from public.journal_entry j
      join public.journal_line l on l.entry_id = j.id and l.vat_book = 'issued'
      left join public.tax_rate t on t.id = l.tax_rate_id
     where j.company_id = p_company and j.entry_date between p_desde and p_hasta and j.status = 'validado' and j.reverses_entry_id is null
     group by j.id, t.rate
  ), tramos as (
    select id, sum(base + cuota) as suma,
           jsonb_agg(jsonb_build_object('base', round(base * 100)::bigint, 'tipo', coalesce(rate, 0), 'cuota', round(cuota * 100)::bigint)) as ts
      from iva group by id
    union all
    -- La traída que solo lleva suplidos: base 0 e IVA 0. No va al libro de emitidas (no hay operación que declarar), pero es una factura y ERP10
    -- la da: cuenta con su ficha y su asiento, sin tramos.
    select j.id, i.total, '[]'::jsonb
      from public.customer_invoice i
      join public.journal_entry j on j.id = i.entry_id
     where i.company_id = p_company and i.origin = 'traida' and i.status <> 'borrador' and i.base = 0 and i.tax = 0 and i.total <> 0
       and j.company_id = p_company and j.entry_date between p_desde and p_hasta and j.status = 'validado' and j.reverses_entry_id is null
       and not exists (select 1 from public.journal_line l where l.entry_id = j.id and l.vat_book is not null)
  ), libro as (
    select jsonb_build_object(
             'factura', coalesce(i.number_text, j.document_ref, ''),
             'ejercicio', case when j.external_number ~ '^[0-9]{1,9}$' then coalesce(nullif(j.external_year, '')::integer, extract(year from j.entry_date)::integer)
                               when v.id is not null then v.erp10_ejercicio::integer end,
             'serie', case when j.external_number ~ '^[0-9]{1,9}$' then j.external_series when v.id is not null then v.erp10_serie end,
             'documento', case when j.external_number ~ '^[0-9]{1,9}$' then j.external_number::integer when v.id is not null then v.erp10_documento end,
             'fecha', j.entry_date, 'fechaFactura', coalesce(i.issue_date, j.document_date, j.entry_date), 
             -- El NIF de una traída es el que lleva en ERP10, también si allí está vacío: no se tapa con el de la ficha del cliente.
             'nif', case when i.origin = 'traida' then coalesce(btrim(i.customer ->> 'nif'), '')
                         else coalesce(nullif(btrim(i.customer ->> 'nif'), ''), pa.tax_id, lb.nif, '') end,
             'tramos', t.ts, 'retencion', round(coalesce(i.withholding_amount, lb.retencion, 0) * 100)::bigint, 'total', round(coalesce(i.total, t.suma - coalesce(lb.retencion, 0)) * 100)::bigint,
             'facturaId', i.id, 'origen', case when j.external_number is not null then 'erp10' else 'sumied' end,
             'emitidaEn', case when j.external_number is null then coalesce(i.issued_at, i.created_at) end, 'entroEn', case when v.id is not null then v.cambiado_en end) as x
      from tramos t
      join public.journal_entry j on j.id = t.id
      left join public.customer_invoice i on i.entry_id = j.id and i.company_id = p_company
      -- Sin NIF en la factura, el de la ficha del cliente: el mismo que manda la salida a ERP10 (conta_erp10_emitidas_por_salir).
      left join public.party pa on pa.id = i.party_id
      -- Un asiento traído sin ficha de factura: el NIF y la retención, los de su apunte del libro.
      left join lateral (select min(b.counterpart_tax_id) as nif, sum(coalesce(b.withholding_amount, 0)) as retencion
                           from public.vat_book_entry b where i.id is null and b.entry_id = j.id and b.book = 'issued' and b.voided_at is null) lb on true
      left join public.conta_erp10_envio v on v.entry_id = j.id and v.company_id = p_company and v.estado = 'en_erp10' and v.erp10_documento is not null
     where i.id is not null or j.external_number is not null
  ), sin_asiento as (
    select jsonb_build_object(
             'factura', coalesce(i.number_text, ''), 'ejercicio', null, 'serie', null, 'documento', null, 'fecha', i.issue_date, 'fechaFactura', i.issue_date,
             'nif', coalesce(nullif(btrim(i.customer ->> 'nif'), ''), pa.tax_id, ''), 'tramos', '[]'::jsonb, 'retencion', round(coalesce(i.withholding_amount, 0) * 100)::bigint,
             'total', round(coalesce(i.total, 0) * 100)::bigint, 'facturaId', i.id, 'origen', 'sumied', 'sinAsiento', true,
             'emitidaEn', coalesce(i.issued_at, i.created_at), 'entroEn', null) as x
      from public.customer_invoice i
      left join public.journal_entry j on j.id = i.entry_id
      left join public.party pa on pa.id = i.party_id
     where i.company_id = p_company and i.issue_date between p_desde and p_hasta and i.status <> 'borrador' and coalesce(i.origin, '') <> 'traida'
       -- Sin asiento, sin validar, anulado, o validado sin ninguna línea en el libro: ninguna emitida se queda sin contar.
       and not (j.id is not null and j.status = 'validado' and exists (select 1 from public.journal_line l where l.entry_id = j.id and l.vat_book = 'issued'))
       -- La rectificativa que solo cambia datos del cliente no lleva asiento a propósito (no cambia importes).
       and not (j.id is null and coalesce(i.correction_kind, '') = 'datos')
       and not exists (select 1 from public.conta_factura_sumied_emitida p where p.invoice_id = i.id and p.prueba)
  ), fuera as (
    -- Los asientos traídos de ERP10 que pueden ser una emitida y no están en el libro: con IVA repercutido (477), o de un cliente (43, 44) sin
    -- banco (los exentos y los suplidos no llevan 477). La factura falta en el libro de Sumied, su asiento no. Solo cuentan si ERP10 la da.
    select jsonb_build_object(
             'factura', '', 'ejercicio', coalesce(nullif(j.external_year, '')::integer, extract(year from j.entry_date)::integer), 'serie', j.external_series,
             'documento', j.external_number::integer, 'fecha', j.entry_date, 'fechaFactura', j.entry_date, 'nif', '', 'tramos', '[]'::jsonb, 'retencion', 0, 'total', 0,
             'facturaId', null, 'origen', 'erp10', 'fueraDelLibro', true, 'emitidaEn', null, 'entroEn', null) as x
      from public.journal_entry j
     where j.company_id = p_company and j.entry_date between p_desde and p_hasta and j.status = 'validado' and j.external_number ~ '^[0-9]{1,9}$'
       and exists (select 1 from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id = j.id
                   having bool_or(a.code like '477%') or (bool_or(a.code ~ '^4[34]') and not bool_or(a.code like '57%')))
       and not exists (select 1 from public.journal_line l where l.entry_id = j.id and l.vat_book is not null)
       and not exists (select 1 from tramos t where t.id = j.id)
  )
  select coalesce((select jsonb_agg(z.x) from (select x from libro union all select x from sin_asiento union all select x from fuera) z), '[]'::jsonb)
$$;
comment on function public.conta_erp10_cuadre_sociedad_emitidas(uuid, date, date) is
  'CN5a · Las facturas emitidas de una sociedad según sus libros, para compararlas con ERP10: n.º, clave de ERP10, fechas, NIF, IVA por tipo y total, en céntimos. Solo lee.';
revoke all on function public.conta_erp10_cuadre_sociedad_emitidas(uuid, date, date) from public, anon, authenticated;
grant execute on function public.conta_erp10_cuadre_sociedad_emitidas(uuid, date, date) to service_role;
