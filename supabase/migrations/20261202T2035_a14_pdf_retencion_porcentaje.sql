-- cambia: public.conta_qbo_pdf_de_emitidas · prueba: supabase/staging/sql/20261202_a14_retencion_pct_prueba.sql
--
-- supabase/migrations/20261202T2035_a14_pdf_retencion_porcentaje.sql
--
-- A14 · El PDF de una factura ya emitida decía «Retención IRPF 0 %» (Julio, 02/12). conta_qbo_pdf_de_emitidas daba el
-- importe de la retención (retencion_cent) pero no su porcentaje, y datosDeEmitida (src/modules/conta/gestoria/r23/lote.ts)
-- ponía un 0 escrito a mano. La cuota y el total estaban bien.
--
-- Ahora devuelve, además, de cada factura:
--   · retencion_pct: el porcentaje de su retención (withholding_rate.rate, 15 = 15 %), el de la factura
--     (customer_invoice.withholding_rate_id) o el de sus líneas (customer_invoice_line.withholding_rate_id, A03);
--     null si no lleva o si lleva más de uno;
--   · retencion_tipos: cuántos porcentajes distintos llevan la factura y sus líneas juntas. Con más de uno, el navegador no
--     hace el PDF y lo dice (hoy no hay ninguna).
-- Lo demás, igual que en la R23g (20261130T0745_r23g_emitir_series.sql): misma firma, mismos permisos. Cambia en caliente, con
-- su prueba de staging y su respaldo antes (la de producción el 02/12 es la de la R23g: la misma huella que en staging). No
-- cambia ninguna fila. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261202T2035_a14_pdf_retencion_porcentaje.down.sql

select public._respaldar_funcion('public.conta_qbo_pdf_de_emitidas(uuid,text)', '20261202T2035_a14_pdf_retencion_porcentaje');

create or replace function public.conta_qbo_pdf_de_emitidas(p_company uuid, p_mes text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_cuenta uuid;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('invoice_id', i.id, 'serie', m.serie, 'cliente', m.cliente, 'numero', i.number_text, 'fecha', i.issue_date,
      'customer', i.customer, 'base_cent', round(i.base * 100), 'iva_cent', round(i.tax * 100), 'total_cent', round(i.total * 100),
      'retencion_cent', round(coalesce(i.withholding_amount, 0) * 100), 'retencion_pct', r.pct, 'retencion_tipos', r.tipos,
      'con_pdf', i.pdf_path is not null, 'datos', m.pdf_datos,
      'suplidos', coalesce((select jsonb_agg(jsonb_build_object('frase', x.concept, 'cent', round(x.amount * 100)) order by x.position) from public.customer_invoice_suplido x where x.invoice_id = i.id), '[]'::jsonb))
    order by m.serie, i.number)
    from public.conta_factura_sumied_emitida m join public.customer_invoice i on i.id = m.invoice_id
    -- A14 · El porcentaje de su retención: el de la factura y el de sus líneas, juntos; uno solo, o ninguno.
    cross join lateral (
      select count(distinct t.rate)::int as tipos, case when count(distinct t.rate) = 1 then max(t.rate) end as pct
        from (select w.rate from public.withholding_rate w where w.id = i.withholding_rate_id
              union all
              select w.rate from public.customer_invoice_line l join public.withholding_rate w on w.id = l.withholding_rate_id where l.invoice_id = i.id) t) r
   where m.company_id = p_company and m.mes = p_mes and i.status = 'emitida'), '[]'::jsonb);
end $$;
revoke all on function public.conta_qbo_pdf_de_emitidas(uuid, text) from public, anon;
grant execute on function public.conta_qbo_pdf_de_emitidas(uuid, text) to authenticated;
