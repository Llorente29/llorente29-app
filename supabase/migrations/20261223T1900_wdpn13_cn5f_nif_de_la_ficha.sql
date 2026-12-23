-- supabase/migrations/20261223T1900_wdpn13_cn5f_nif_de_la_ficha.sql
-- cambia: public.conta_erp10_cuadre_sociedad_recibidas · prueba: supabase/staging/sql/20261223_wdpn13_cn5f_fichas_como_erp10_prueba.sql
--
-- CN5f · UNA FACTURA SIN NIF EN LOS DOS LADOS ES IGUAL. Cuando la factura recibida no trae NIF, el cuadre enseña el de la ficha del proveedor; si
-- en ERP10 tampoco lo tiene, salía como distinta sin serlo (4 en QBO en la primera pasada, 23/12). Ahora la función dice cuándo el NIF es
-- heredado («nifHeredado») y el cuadre no lo da por diferencia si ERP10 está vacío. Si ERP10 tiene otro, sigue saliendo. Solo en las traídas
-- de ERP10: una nacida en Sumied que llega allí sin NIF lo ha perdido por el camino, y sale.
--
-- CAMBIA, con su respaldo: conta_erp10_cuadre_sociedad_recibidas, que solo la usa ese cuadre. Solo lee. Nada en el camino del pedido.
--
-- Vuelta atrás: supabase/vuelta-atras/20261223T1900_wdpn13_cn5f_nif_de_la_ficha.down.sql

select public._respaldar_funcion('public.conta_erp10_cuadre_sociedad_recibidas(uuid, date, date)', '20261223T1900_wdpn13_cn5f_nif_de_la_ficha');
create or replace function public.conta_erp10_cuadre_sociedad_recibidas(p_company uuid, p_desde date, p_hasta date)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with e as materialized (
    select j.id, j.entry_date, j.document_date, j.document_ref, j.validated_at,
           case when j.external_number ~ '^[0-9]{1,9}$' then j.external_number::integer end as doc, j.external_series,
           coalesce(nullif(j.external_year, '')::integer, extract(year from j.entry_date)::integer) as anio, j.external_number is not null as traido
      from public.journal_entry j
     where j.company_id = p_company and j.entry_date between p_desde and p_hasta and j.status = 'validado' and j.reverses_entry_id is null
  ), iva as materialized (
    select l.entry_id, t.rate, sum(case when l.debit - l.credit < 0 then -abs(coalesce(l.tax_base, 0)) else coalesce(l.tax_base, 0) end) as base,
           sum(case when coalesce(t.treatment, 'taxed') = 'taxed' and coalesce(t.rate, 1) <> 0 then l.debit - l.credit else 0 end) as cuota
      from public.journal_line l join e on e.id = l.entry_id left join public.tax_rate t on t.id = l.tax_rate_id
     where l.company_id = p_company and l.vat_book = 'received'
     group by l.entry_id, t.rate
  ), tramos as (
    select entry_id, sum(base + cuota) as suma,
           jsonb_agg(jsonb_build_object('base', round(base * 100)::bigint, 'tipo', coalesce(rate, 0), 'cuota', round(cuota * 100)::bigint)) as ts
      from iva group by entry_id
  ), ficha as (
    select distinct on (i.journal_entry_id) i.journal_entry_id as entry_id, i.id, i.invoice_number, i.invoice_date, i.grand_total, i.withholding_amount,
           coalesce(nullif(btrim(i.issuer_tax_id), ''), s.tax_id) as nif, nullif(btrim(i.issuer_tax_id), '') is null as sin_nif,
           (select jsonb_agg(jsonb_build_object('base', round(x.base * 100)::bigint, 'tipo', x.vat_pct, 'cuota', round(x.vat_amount * 100)::bigint))
              from public.supplier_invoice_tax x where x.supplier_invoice_id = i.id) as ts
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
             'tramos', coalesce(f.ts, t.ts, '[]'::jsonb), 'retencion', round(coalesce(f.withholding_amount, lb.retencion, 0) * 100)::bigint,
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
     where t.entry_id is not null or f.id is not null
  ), fuera as (
    select jsonb_build_object(
             'factura', '', 'ejercicio', e.anio, 'serie', e.external_series, 'documento', e.doc, 'fecha', e.entry_date, 'fechaFactura', e.entry_date, 'nif', '', 'tramos', '[]'::jsonb,
             'retencion', 0, 'total', 0, 'facturaId', null, 'asientoId', e.id, 'origen', 'erp10', 'fueraDelLibro', true, 'emitidaEn', null, 'entroEn', null) as x
      from e
     where e.doc is not null and not exists (select 1 from tramos t where t.entry_id = e.id) and not exists (select 1 from ficha f where f.entry_id = e.id)
       and exists (select 1 from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id = e.id and a.code ~ '^4[01]')
  )
  select coalesce((select jsonb_agg(z.x) from (select x from libro union all select x from fuera) z), '[]'::jsonb)
$$;
comment on function public.conta_erp10_cuadre_sociedad_recibidas(uuid, date, date) is
  'CN5b, CN5d y CN5f · Las facturas recibidas de una sociedad según sus libros (y las que no llevan IVA, por su ficha), para compararlas con ERP10: n.º, clave de ERP10, fechas, NIF (y si es el del proveedor porque la factura no lo trae), IVA por tipo, retención y total, en céntimos. Solo lee.';
revoke all on function public.conta_erp10_cuadre_sociedad_recibidas(uuid, date, date) from public, anon, authenticated;
grant execute on function public.conta_erp10_cuadre_sociedad_recibidas(uuid, date, date) to service_role;
