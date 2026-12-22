-- supabase/migrations/20261223T1240_i2azfe_pdf_que_falta.sql
--
-- EL PDF QUE FALTA SE HACE SOLO. Una factura emitida en Sumied no pasa a ERP10 hasta que tiene su PDF (_conta_erp10_factura_frenada), y ese
-- PDF lo hacía solo el navegador de quien emite: si se cierra antes, o si la factura no nace en una pantalla, se queda sin él y no pasa nunca.
-- Desde ahora, a los 10 minutos lo hace el servidor (función conta-factura-pdf-falta), con el mismo modelo, y sale sola.
--   1. conta_facturas_sin_pdf(p_limite): las que lo necesitan, con todo lo que pinta su PDF. Solo lee.
--   2. conta_facturas_sin_pdf_despertar() y su cron, cada diez minutos: solo llama a la función si hay alguna.
-- Cuáles: emitidas en Sumied (no traídas de ERP10) hace más de 10 minutos y menos de 3 días, de una empresa con la salida a ERP10 encendida, que
-- espera al PDF (facturas_al_emitir) y factura con «Facturar el mes» (su modelo). No las de «Facturar el mes», las simplificadas ni las de un
-- recibo: esas tienen su propio camino. A los tres días se deja de intentar: para entonces ya ha avisado conta_erp10_emitidas_sin_entrar.
-- NADA se envía a ningún cliente: solo se guarda el PDF.
--
-- Solo añade. Nada en el camino del pedido. Vuelta atrás: supabase/vuelta-atras/20261223T1240_i2azfe_pdf_que_falta.down.sql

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
revoke all on function public.conta_facturas_sin_pdf(integer) from public, anon, authenticated;
grant execute on function public.conta_facturas_sin_pdf(integer) to service_role;

create or replace function public.conta_facturas_sin_pdf_despertar()
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare v_secreto text;
begin
  if not exists (select 1 from public.conta_facturas_sin_pdf(1)) then return; end if;
  select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'cron_secret';
  if v_secreto is null then raise exception 'Falta cron_secret en el Vault: no se puede despertar a conta-factura-pdf-falta.' using errcode = '55000'; end if;
  perform net.http_post(url := public._project_url() || '/functions/v1/conta-factura-pdf-falta',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secreto), body := '{}'::jsonb, timeout_milliseconds := 60000);
end $function$;
comment on function public.conta_facturas_sin_pdf_despertar() is 'Cada diez minutos: si alguna factura emitida espera a su PDF para pasar a ERP10, despierta a conta-factura-pdf-falta.';
revoke all on function public.conta_facturas_sin_pdf_despertar() from public, anon, authenticated;
grant execute on function public.conta_facturas_sin_pdf_despertar() to service_role;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') and to_regclass('vault.secrets') is not null then
    if exists (select 1 from vault.secrets where name = 'cron_secret') then
      if exists (select 1 from cron.job where jobname = 'conta-facturas-sin-pdf-despertar') then perform cron.unschedule('conta-facturas-sin-pdf-despertar'); end if;
      perform cron.schedule('conta-facturas-sin-pdf-despertar', '7-59/10 * * * *', $cron$select public.conta_facturas_sin_pdf_despertar()$cron$);
    end if;
  end if;
end $$;
