-- supabase/vuelta-atras/20261202T2035_a14_pdf_retencion_porcentaje.down.sql
--
-- Vuelta atrás de la 2035 (A14): conta_qbo_pdf_de_emitidas como la dejó la R23g (20261130T0745_r23g_emitir_series.sql),
-- sin retencion_pct ni retencion_tipos. OJO: con ella, datosDeEmitida no hace el PDF de una factura con retención (no sabe
-- su porcentaje): eso es lo que se quiere, mejor sin PDF que con «0 %».

create or replace function public.conta_qbo_pdf_de_emitidas(p_company uuid, p_mes text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_cuenta uuid;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('invoice_id', i.id, 'serie', m.serie, 'cliente', m.cliente, 'numero', i.number_text, 'fecha', i.issue_date,
      'customer', i.customer, 'base_cent', round(i.base * 100), 'iva_cent', round(i.tax * 100), 'total_cent', round(i.total * 100),
      'retencion_cent', round(coalesce(i.withholding_amount, 0) * 100), 'con_pdf', i.pdf_path is not null, 'datos', m.pdf_datos,
      'suplidos', coalesce((select jsonb_agg(jsonb_build_object('frase', x.concept, 'cent', round(x.amount * 100)) order by x.position) from public.customer_invoice_suplido x where x.invoice_id = i.id), '[]'::jsonb))
    order by m.serie, i.number)
    from public.conta_factura_sumied_emitida m join public.customer_invoice i on i.id = m.invoice_id
   where m.company_id = p_company and m.mes = p_mes and i.status = 'emitida'), '[]'::jsonb);
end $$;
revoke all on function public.conta_qbo_pdf_de_emitidas(uuid, text) from public, anon;
grant execute on function public.conta_qbo_pdf_de_emitidas(uuid, text) to authenticated;
