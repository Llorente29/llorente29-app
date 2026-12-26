-- supabase/migrations/20261226T1100_azc5lc_cn6_ventas_del_tpv.sql
-- cambia: public.conta_erp10_cuadre_sociedad_emitidas · prueba: supabase/staging/sql/20261226_azc5lc_cn6_ventas_del_tpv_prueba.sql
-- cambia: public.conta_erp10_cuadre_sociedad_asientos · prueba: supabase/staging/sql/20261226_azc5lc_cn6_ventas_del_tpv_prueba.sql
--
-- CN6 · EL CUADRE NOCTURNO CON ERP10, TAMBIÉN CON LAS VENTAS DEL TPV. La primera pasada de Frango (26/12) dio 556 diferencias; 534 no lo eran: sus
-- ventas de cada día van al libro de emitidas en un asiento, sin ficha de factura, y el cuadre solo miraba las que tienen ficha (450 facturas «solo en
-- ERP10»); y su cobro va en Sumied a «clientes de contado» y en ERP10 repartido por cliente (84 cobros «distintos», con el mismo importe).
--
-- CAMBIA, con su respaldo:
--   1. conta_erp10_cuadre_sociedad_emitidas: de una sociedad traída, también las del libro sin ficha, cada una con su documento de ERP10. De QBO, nada nuevo.
--   2. conta_erp10_cuadre_sociedad_asientos: dice cuáles son de un día del TPV (delTpv). QBO no tiene ninguno.
-- Solo leen. No toca ninguna factura ni ningún asiento. Nada en el camino del pedido.
--
-- Vuelta atrás: supabase/vuelta-atras/20261226T1100_azc5lc_cn6_ventas_del_tpv.down.sql

select public._respaldar_funcion('public.conta_erp10_cuadre_sociedad_emitidas(uuid, date, date)', '20261226T1100_azc5lc_cn6_ventas_del_tpv');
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
  ), sin_ficha as (
    -- CN6 · De una traída, las que están en su libro de emitidas sin ficha de factura (las ventas del TPV: un asiento al día con la de los tickets y
    -- una por cada cliente con NIF o devolución). Cada una, con su documento de ERP10: el suyo si el día salió repartido, o el del envío.
    select jsonb_build_object(
             'factura', b.numero, 'ejercicio', case when v.partes is null then v.erp10_ejercicio::integer else (q.x ->> 'ejercicio')::integer end,
             'serie', case when v.partes is null then v.erp10_serie else q.x ->> 'serie' end,
             'documento', case when v.partes is null then v.erp10_documento else (q.x ->> 'documento')::integer end,
             'fecha', j.entry_date, 'fechaFactura', b.fecha, 'nif', b.nif, 'tramos', b.ts, 'retencion', round(b.retencion * 100)::bigint,
             'total', round((b.suma - b.retencion) * 100)::bigint, 'facturaId', null, 'asientoId', j.id, 'origen', 'sumied',
             'emitidaEn', coalesce(j.validated_at, j.created_at), 'entroEn', v.cambiado_en) as x
      from public.journal_entry j
      join lateral (select r.numero, min(r.fecha) as fecha, coalesce(min(r.nif), '') as nif, sum(r.base + r.cuota) as suma, sum(r.retencion) as retencion,
                           jsonb_agg(jsonb_build_object('base', round(r.base * 100)::bigint, 'tipo', r.tipo, 'cuota', round(r.cuota * 100)::bigint)) as ts
                      from (select concat_ws('-', b.number, b.number_to) as numero, coalesce(b.tax_rate, 0) as tipo, min(b.issue_date) as fecha, min(btrim(b.counterpart_tax_id)) as nif,
                                   sum(coalesce(b.tax_base, 0)) as base, sum(coalesce(b.tax_amount, 0) + coalesce(b.surcharge_amount, 0)) as cuota, sum(coalesce(b.withholding_amount, 0)) as retencion
                              from public.vat_book_entry b where b.entry_id = j.id and b.book = 'issued' and b.voided_at is null group by 1, 2) r
                     group by r.numero) b on true
      left join public.conta_erp10_envio v on v.entry_id = j.id and v.company_id = p_company and v.estado = 'en_erp10' and v.erp10_documento is not null
      left join lateral (select z.x from jsonb_array_elements(v.partes) z(x) where btrim(z.x ->> 'numero') = b.numero limit 1) q on true
     where (select public.conta_erp10_cuadre_es_traida(p_company))
       and j.company_id = p_company and j.entry_date between p_desde and p_hasta and j.status = 'validado' and j.reverses_entry_id is null and j.external_number is null
       and not exists (select 1 from public.customer_invoice i where i.entry_id = j.id and i.company_id = p_company)
  )
  select coalesce((select jsonb_agg(z.x) from (select x from libro union all select x from sin_asiento union all select x from fuera union all select x from sin_ficha) z), '[]'::jsonb)
$$;

select public._respaldar_funcion('public.conta_erp10_cuadre_sociedad_asientos(uuid, date, date)', '20261226T1100_azc5lc_cn6_ventas_del_tpv');
create or replace function public.conta_erp10_cuadre_sociedad_asientos(p_company uuid, p_desde date, p_hasta date)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with cuentas as materialized (
    select a.id, coalesce(x.codigo_erp10, public.conta_erp10_subcuenta(a.code, a.template_code, z.largo_subcuenta), a.code) as codigo
      from public.company_account a
      left join public.conta_erp10_salida_empresa z on z.company_id = a.company_id
      left join public.conta_erp10_subcuenta_salida x on x.company_id = a.company_id and x.company_account_id = a.id
     where a.company_id = p_company
  ), e as materialized (
    select j.* from public.journal_entry j where j.company_id = p_company and j.entry_date between p_desde and p_hasta and j.status in ('validado', 'anulado')
  ), netas as (
    select l.entry_id, c.codigo, round(sum(l.debit - l.credit) * 100)::bigint as cent
      from public.journal_line l join e on e.id = l.entry_id join cuentas c on c.id = l.company_account_id
     where l.company_id = p_company group by l.entry_id, c.codigo having sum(l.debit - l.credit) <> 0
  ), lineas as (
    select entry_id, jsonb_agg(jsonb_build_array(codigo, cent) order by codigo) as ls from netas group by entry_id
  ), facturas as (
    select entry_id, min(id::text) as id from (
      select i.entry_id, i.id from public.customer_invoice i where i.company_id = p_company and i.entry_id is not null
      union all select s.journal_entry_id, s.id from public.supplier_invoice s where s.company_id = p_company and s.journal_entry_id is not null) f group by entry_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', e.id, 'numero', concat_ws('/', e.series, e.number), 'fecha', e.entry_date, 'concepto', left(coalesce(e.concept, ''), 80),
           'claves', case when e.external_number is not null then jsonb_build_array(concat_ws('|', coalesce(nullif(e.external_year, ''), extract(year from e.entry_date)::text), coalesce(e.external_series, ''), e.external_number))
                          when v.erp10_documento is not null then jsonb_build_array(concat_ws('|', v.erp10_ejercicio, coalesce(v.erp10_serie, ''), v.erp10_documento))
                               || case when v.cobro_documento is not null then jsonb_build_array(concat_ws('|', v.erp10_ejercicio, coalesce(v.cobro_serie, ''), v.cobro_documento)) else '[]'::jsonb end
                          else '[]'::jsonb end,
           'origen', case when e.external_number is not null then 'erp10' else 'sumied' end, 'deshace', e.reverses_entry_id, 'facturaId', f.id,
           -- CN6 · Las ventas de un día del TPV y su cobro: Sumied las lleva a «clientes de contado» y ERP10, a la cuenta de cada cliente con NIF.
           'delTpv', e.source_type in ('sales_day', 'sales_day_payment'),
           'emitidaEn', case when e.external_number is null then coalesce(e.validated_at, e.created_at) end, 'entroEn', v.cambiado_en, 'lineas', coalesce(l.ls, '[]'::jsonb))), '[]'::jsonb)
    from e
    left join lineas l on l.entry_id = e.id
    left join facturas f on f.entry_id = e.id
    left join public.conta_erp10_envio v on v.entry_id = e.id and v.company_id = p_company and v.estado = 'en_erp10'
$$;
