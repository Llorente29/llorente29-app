-- supabase/vuelta-atras/20261229T1500_lfbg0u_pdf_de_lo_emitido_del_mes.down.sql
--
-- Vuelta atrás de la 20261229T1500: conta_facturas_sin_pdf, como en la 20261223T1240 (sin las facturas de «Facturar el mes»). Los PDF ya
-- hechos se quedan.
create or replace function public.conta_facturas_sin_pdf(p_limite integer default 3)
returns table (id uuid, account_id uuid, company_id uuid, factura jsonb)
language sql
stable
security definer
set search_path to 'public'
as $function$
  select f.id, f.account_id, f.company_id, jsonb_build_object(
           'id', f.id, 'numero', f.number_text, 'fecha', f.issue_date, 'vence', f.due_date, 'fechaOperacion', f.operation_date, 'notas', f.notes,
           'cliente', f.customer, 'codigo', (select cc.codigo_cliente from public.conta_cobro_cliente cc where cc.company_id = f.company_id and cc.party_id = f.party_id limit 1),
           'formaCobro', (select m.name from public.payment_method m where m.id = f.payment_method_id),
           'base', f.base, 'iva', f.tax, 'recargo', f.surcharge_amount, 'retencion', f.withholding_amount, 'retencionPct', c.cifras->'retencion_pct', 'total', f.total, 'tipos', c.cifras->'tipos',
           'lineas', (select coalesce(jsonb_agg(jsonb_build_object('concepto', l.concept, 'cantidad', l.quantity, 'precio', l.unit_price, 'descuento', l.discount_pct, 'tipo', l.tax_pct, 'importe', l.amount) order by l.position), '[]') from public.customer_invoice_line l where l.invoice_id = f.id),
           'suplidos', (select count(*) from public.customer_invoice_suplido s where s.invoice_id = f.id),
           'porque', (select coalesce(o.exenta, o.calificacion) from public.verifactu_operacion o where o.invoice_id = f.id),
           'verifactu', exists (select 1 from public.verifactu_registro g where g.invoice_id = f.id),
           'cobros', (select coalesce(jsonb_agg(jsonb_build_object('fecha', p.paid_on, 'importe', p.amount)), '[]') from public.customer_invoice_payment p where p.invoice_id = f.id),
           'corrige', case when f.doc_type = 'rectificativa' then (select jsonb_build_object('numero', o.number_text, 'tipo', f.correction_kind, 'motivo', f.correction_reason,
              'lineas', (select coalesce(jsonb_agg(jsonb_build_object('concepto', l.concept, 'tipo', l.tax_pct, 'importe', l.amount) order by l.position), '[]') from public.customer_invoice_line l where l.invoice_id = o.id))
              from public.customer_invoice o where o.id = f.corrects_id) end)
    from public.customer_invoice f
    join public.conta_erp10_salida_empresa z on z.company_id = f.company_id and z.encendida and z.facturas_al_emitir
    cross join lateral (select case when f.doc_type = 'rectificativa' then public._conta_venta_diferencia(f.id) else public._conta_venta_cifras(f.id) end as cifras) c
   where f.status = 'emitida' and f.pdf_path is null and f.origin <> 'traida' and f.import_run_id is null and f.entry_id is not null
     and f.issued_at between now() - interval '3 days' and now() - interval '10 minutes'
     and f.updated_at < now() - interval '10 minutes' -- recién modificada: su PDF se vació y lo hace la pantalla
     and exists (select 1 from public.conta_factura_sumied_emitida e where e.company_id = f.company_id and not e.prueba)
     and not exists (select 1 from public.conta_factura_sumied_emitida e where e.invoice_id = f.id)
     and not exists (select 1 from public.conta_qbo_simplificada_emitida s where s.invoice_id = f.id)
     and not exists (select 1 from public.conta_recibo r where r.invoice_id = f.id)
   order by f.issued_at
   limit greatest(1, least(coalesce(p_limite, 3), 20))
$function$;
comment on function public.conta_facturas_sin_pdf(integer) is
  'Las facturas emitidas en Sumied que esperan a su PDF para pasar a ERP10 y nadie se lo ha hecho en 10 minutos, con todo lo que pinta su PDF. La lee conta-factura-pdf-falta. Solo servicio.';
