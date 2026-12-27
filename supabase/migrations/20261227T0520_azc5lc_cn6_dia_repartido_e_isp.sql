-- supabase/migrations/20261227T0520_azc5lc_cn6_dia_repartido_e_isp.sql
-- cambia: public.conta_erp10_cuadre_sociedad_asientos · prueba: supabase/staging/sql/20261227_azc5lc_cn6_dia_repartido_e_isp_prueba.sql
-- cambia: public.conta_erp10_cuadre_sociedad_recibidas · prueba: supabase/staging/sql/20261227_azc5lc_cn6_dia_repartido_e_isp_prueba.sql
--
-- CN6 · EL CUADRE DE FRANGO, LA NOCHE DEL 27/12: 450 diferencias, y 441 eran del propio cuadre (los saldos de 525 cuentas, iguales al céntimo).
--   1. conta_erp10_cuadre_sociedad_asientos: la 20261226T1100 partió de una versión anterior y perdió lo de R16b (20261223T2100): las demás facturas de
--      ERP10 de un día repartido. Cada día casaba solo con la primera: 353 asientos «solo en ERP10» y 81 «distintos». Vuelve, con lo de la 1100.
--   2. conta_erp10_cuadre_sociedad_recibidas: (a) una autoliquidada con su ficha a 0 % se compara con el IVA de su asiento (6 de Frango y STRIPE-1261
--      de QBO); (b) una sin IVA que entró en ERP10 como asiento, no como factura, se compara como asiento (1).
-- Solo leen. No toca ninguna factura ni ningún asiento. Nada en el camino del pedido.
--
-- Vuelta atrás: supabase/vuelta-atras/20261227T0520_azc5lc_cn6_dia_repartido_e_isp.down.sql

select public._respaldar_funcion('public.conta_erp10_cuadre_sociedad_asientos(uuid, date, date)', '20261227T0520_azc5lc_cn6_dia_repartido_e_isp');
CREATE OR REPLACE FUNCTION public.conta_erp10_cuadre_sociedad_asientos(p_company uuid, p_desde date, p_hasta date)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
                               -- R16b · Las demás facturas de un día repartido (la del envío es la de arriba).
                               || coalesce((select jsonb_agg(concat_ws('|', q->>'ejercicio', coalesce(q->>'serie', ''), q->>'documento') order by o)
                                              from jsonb_array_elements(v.partes) with ordinality z(q, o)
                                             where q->>'documento' is not null and (q->>'documento', btrim(q->>'serie')) is distinct from (v.erp10_documento::text, btrim(v.erp10_serie))), '[]'::jsonb)
                          else '[]'::jsonb end,
           'origen', case when e.external_number is not null then 'erp10' else 'sumied' end, 'deshace', e.reverses_entry_id, 'facturaId', f.id,
           -- CN6 · Las ventas de un día del TPV y su cobro: Sumied las lleva a «clientes de contado» y ERP10, a la cuenta de cada cliente con NIF.
           'delTpv', e.source_type in ('sales_day', 'sales_day_payment'),
           'emitidaEn', case when e.external_number is null then coalesce(e.validated_at, e.created_at) end, 'entroEn', v.cambiado_en, 'lineas', coalesce(l.ls, '[]'::jsonb))), '[]'::jsonb)
    from e
    left join lineas l on l.entry_id = e.id
    left join facturas f on f.entry_id = e.id
    left join public.conta_erp10_envio v on v.entry_id = e.id and v.company_id = p_company and v.estado = 'en_erp10'
$function$;

select public._respaldar_funcion('public.conta_erp10_cuadre_sociedad_recibidas(uuid, date, date)', '20261227T0520_azc5lc_cn6_dia_repartido_e_isp');
CREATE OR REPLACE FUNCTION public.conta_erp10_cuadre_sociedad_recibidas(p_company uuid, p_desde date, p_hasta date)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with e as materialized (
    select j.id, j.entry_date, j.document_date, j.document_ref, j.validated_at,
           case when j.external_number ~ '^[0-9]{1,9}$' then j.external_number::integer end as doc, j.external_series,
           coalesce(nullif(j.external_year, '')::integer, extract(year from j.entry_date)::integer) as anio, j.external_number is not null as traido
      from public.journal_entry j
     where j.company_id = p_company and j.entry_date between p_desde and p_hasta and j.status = 'validado' and j.reverses_entry_id is null
  ), iva as materialized (
    select l.entry_id, t.rate, sum(case when l.debit - l.credit < 0 then -abs(coalesce(l.tax_base, 0)) else coalesce(l.tax_base, 0) end) as base,
           sum(case when coalesce(t.treatment, 'taxed') = 'taxed' and coalesce(t.rate, 1) <> 0 then l.debit - l.credit else 0 end) as cuota,
           -- CN6 · Con inversión del sujeto pasivo o de la UE, la cuota va en el asiento (472 y 477) y no en el total.
           sum(case when coalesce(t.treatment, 'taxed') <> 'taxed' and coalesce(t.rate, 0) <> 0 then l.debit - l.credit else 0 end) as autoliquidada
      from public.journal_line l join e on e.id = l.entry_id left join public.tax_rate t on t.id = l.tax_rate_id
     where l.company_id = p_company and l.vat_book = 'received'
     group by l.entry_id, t.rate
  ), tramos as (
    select entry_id, sum(base + cuota) as suma,
           jsonb_agg(jsonb_build_object('base', round(base * 100)::bigint, 'tipo', coalesce(rate, 0), 'cuota', round(cuota * 100)::bigint)) as ts,
           jsonb_agg(jsonb_build_object('base', round(base * 100)::bigint, 'tipo', coalesce(rate, 0), 'cuota', round((cuota + autoliquidada) * 100)::bigint)) as ts_auto, bool_or(autoliquidada <> 0) as autoliquidada
      from iva group by entry_id
  ), ficha as (
    select distinct on (i.journal_entry_id) i.journal_entry_id as entry_id, i.id, i.invoice_number, i.invoice_date, i.grand_total, i.withholding_amount,
           coalesce(nullif(btrim(i.issuer_tax_id), ''), s.tax_id) as nif, nullif(btrim(i.issuer_tax_id), '') is null as sin_nif,
           (select jsonb_agg(jsonb_build_object('base', round(x.base * 100)::bigint, 'tipo', x.vat_pct, 'cuota', round(x.vat_amount * 100)::bigint))
              from public.supplier_invoice_tax x where x.supplier_invoice_id = i.id) as ts,
           not exists (select 1 from public.supplier_invoice_tax x where x.supplier_invoice_id = i.id and x.vat_amount <> 0) as sin_cuota
      from public.supplier_invoice i left join public.supplier s on s.id = i.supplier_id
     where i.company_id = p_company and i.journal_entry_id is not null and i.discarded_at is null
     order by i.journal_entry_id, i.created_at
  ), libro as (
    select jsonb_build_object(
             'factura', coalesce(nullif(btrim(f.invoice_number), ''), lb.numero, e.document_ref, ''),
             'ejercicio', case when e.doc is not null then e.anio when v.id is not null then v.erp10_ejercicio::integer end,
             'serie', case when e.doc is not null then e.external_series when v.id is not null then v.erp10_serie end,
             'documento', case when e.doc is not null then e.doc when v.id is not null then v.erp10_documento end,
             'fecha', e.entry_date, 'fechaFactura', coalesce(f.invoice_date, e.document_date, e.entry_date), 'nif', coalesce(f.nif, lb.nif, ''),
             -- CN5f · Traída de ERP10 sin NIF (ni en su ficha ni en el libro): se enseña el del proveedor. En una nacida en Sumied, ese es el suyo:
             -- si no llega a ERP10, es una diferencia.
             'nifHeredado', e.traido and coalesce(f.sin_nif, false) and nullif(btrim(coalesce(lb.nif, '')), '') is null,
             -- CN6 · La autoliquidada con su ficha a 0 %: se compara su IVA del asiento, que es lo que ERP10 da.
             'tramos', case when t.autoliquidada and coalesce(f.sin_cuota, false) then t.ts_auto else coalesce(f.ts, t.ts, '[]'::jsonb) end, 'retencion', round(coalesce(f.withholding_amount, lb.retencion, 0) * 100)::bigint,
             'total', round(coalesce(f.grand_total, t.suma - coalesce(lb.retencion, 0)) * 100)::bigint,
             'facturaId', f.id, 'asientoId', e.id, 'origen', case when e.traido then 'erp10' else 'sumied' end,
             'emitidaEn', case when not e.traido then e.validated_at end, 'entroEn', case when v.id is not null then v.cambiado_en end) as x
      from e
      left join tramos t on t.entry_id = e.id
      left join ficha f on f.entry_id = e.id
      left join lateral (select min(coalesce(b.received_number, b.number)) as numero, min(b.counterpart_tax_id) as nif, sum(coalesce(b.withholding_amount, 0)) as retencion
                           from public.vat_book_entry b where b.entry_id = e.id and b.book = 'received' and b.voided_at is null) lb on true
      left join public.conta_erp10_envio v on v.entry_id = e.id and v.company_id = p_company and v.estado = 'en_erp10' and v.erp10_documento is not null
     -- CN5d · La que no lleva IVA no va al libro: con su ficha, también es una factura.
     where (t.entry_id is not null or f.id is not null)
       -- CN6 · La que no lleva IVA y entró en ERP10 como asiento, porque allí no es una factura: se compara como asiento.
       and not (t.entry_id is null and v.clase is not distinct from 'asiento')
  ), fuera as (
    select jsonb_build_object(
             'factura', '', 'ejercicio', e.anio, 'serie', e.external_series, 'documento', e.doc, 'fecha', e.entry_date, 'fechaFactura', e.entry_date, 'nif', '', 'tramos', '[]'::jsonb,
             'retencion', 0, 'total', 0, 'facturaId', null, 'asientoId', e.id, 'origen', 'erp10', 'fueraDelLibro', true, 'emitidaEn', null, 'entroEn', null) as x
      from e
     where e.doc is not null and not exists (select 1 from tramos t where t.entry_id = e.id) and not exists (select 1 from ficha f where f.entry_id = e.id)
       and exists (select 1 from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id = e.id and a.code ~ '^4[01]')
  )
  select coalesce((select jsonb_agg(z.x) from (select x from libro union all select x from fuera) z), '[]'::jsonb)
$function$;
