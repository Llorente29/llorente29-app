-- supabase/migrations/20261229T1500_lfbg0u_pdf_de_lo_emitido_del_mes.sql
--
-- EL PDF QUE FALTA, TAMBIÉN EL DE «FACTURAR EL MES». Ese PDF lo hace el navegador de quien emite. Si se cierra antes, o si la factura la emite
-- una tanda (las 55 de lo cobrado sin factura, 29/12), se queda sin él, y sin PDF no pasa a Cegid ni a los libros de su cliente.
-- Desde ahora, a las DOS HORAS lo hace el servidor (conta-factura-pdf-falta, el cron de siempre), con lo guardado al emitirla y el mismo
-- modelo. Dos horas, y no diez minutos, para no cruzarse con quien esté emitiendo el mes: si se cruzan, vale el primero (conta_venta_pdf_guardar).
-- Una modificada después de emitirla no: su PDF lo hace su ficha.
-- Medido el 29/12: las únicas emitidas del mes sin PDF son esas 55 (47 de QBO y 8 de Anny).
-- NADA se envía a ningún cliente: solo se guarda el PDF.
--
-- cambia: conta_facturas_sin_pdf · prueba: supabase/staging/sql/20261229_lfbg0u_pdf_de_lo_emitido_del_mes_prueba.sql
-- Mismos parámetros, misma vuelta y mismos permisos. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261229T1500_lfbg0u_pdf_de_lo_emitido_del_mes.down.sql

select public._respaldar_funcion('public.conta_facturas_sin_pdf(integer)', '20261229T1500_lfbg0u_pdf_de_lo_emitido_del_mes');

create or replace function public.conta_facturas_sin_pdf(p_limite integer default 3)
returns table (id uuid, account_id uuid, company_id uuid, factura jsonb)
language sql
stable
security definer
set search_path to 'public'
as $function$
  select x.id, x.account_id, x.company_id, x.factura from (
  -- 1. Las que no nacen en «Facturar el mes»: con sus líneas.
  select f.issued_at, f.id, f.account_id, f.company_id, jsonb_build_object(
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
              from public.customer_invoice o where o.id = f.corrects_id) end) as factura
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
  union all
  -- 2. Las de «Facturar el mes» (conta_factura_sumied_emitida) que a las dos horas siguen sin su PDF: con lo que se guardó al emitirlas para
  -- pintarlo (pdf_datos), lo mismo que devuelve conta_qbo_pdf_de_emitidas. Solo «guardada»: con otra cosa no se pinta otro PDF.
  select i.issued_at, i.id, i.account_id, i.company_id, jsonb_build_object('id', i.id, 'numero', i.number_text, 'guardada',
           jsonb_build_object('invoice_id', i.id, 'serie', m.serie, 'cliente', m.cliente, 'numero', i.number_text, 'fecha', i.issue_date,
             'customer', i.customer, 'base_cent', round(i.base * 100), 'iva_cent', round(i.tax * 100), 'total_cent', round(i.total * 100),
             'retencion_cent', round(coalesce(i.withholding_amount, 0) * 100), 'retencion_pct', r.pct, 'retencion_tipos', r.tipos,
             'con_pdf', false, 'datos', m.pdf_datos,
             'suplidos', coalesce((select jsonb_agg(jsonb_build_object('frase', s.concept, 'cent', round(s.amount * 100)) order by s.position) from public.customer_invoice_suplido s where s.invoice_id = i.id), '[]'::jsonb)))
    from public.conta_factura_sumied_emitida m
    join public.customer_invoice i on i.id = m.invoice_id
    cross join lateral (
      select count(distinct t.rate)::int as tipos, case when count(distinct t.rate) = 1 then max(t.rate) end as pct
        from (select w.rate from public.withholding_rate w where w.id = i.withholding_rate_id
              union all
              select w.rate from public.customer_invoice_line l join public.withholding_rate w on w.id = l.withholding_rate_id where l.invoice_id = i.id) t) r
   where i.status = 'emitida' and i.pdf_path is null and not m.prueba and m.pdf_datos is not null and i.entry_id is not null
     and i.issued_at between now() - interval '3 days' and now() - interval '2 hours'
     -- Modificada después de emitirla: lo guardado puede ser ya lo de antes. Su PDF lo hace la ficha, que lo compara (guardadoEsLaFactura).
     and not exists (select 1 from public.customer_invoice_event v where v.invoice_id = i.id and v.kind in ('modificada', 'cliente_cambiado', 'fecha_cambiada', 'corregida', 'pdf_por_rehacer'))
  ) x
   -- Las que esperan solo diez minutos, primero: un lote atrasado de «Facturar el mes» no las retrasa.
   order by (x.factura ? 'guardada'), x.issued_at
   limit greatest(1, least(coalesce(p_limite, 3), 20))
$function$;
comment on function public.conta_facturas_sin_pdf(integer) is
  'Las facturas emitidas en Sumied a las que nadie ha hecho su PDF: en 10 minutos, las que lo esperan para pasar a ERP10; en dos horas, las de «Facturar el mes» (con lo guardado al emitirlas). La lee conta-factura-pdf-falta. Solo servicio.';
revoke all on function public.conta_facturas_sin_pdf(integer) from public, anon, authenticated;
grant execute on function public.conta_facturas_sin_pdf(integer) to service_role;
