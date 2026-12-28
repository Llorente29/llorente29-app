-- SOC5 · El abono de un profesional que está en ERP10 (base, I.V.A. y retención en negativo) no entraba: la base solo admitía retenciones de cero o más.
-- En una sociedad las tres cifras van con el mismo signo, así que la retención puede ser negativa cuando también lo es la base; en una factura normal, no,
-- como hasta ahora. Para la 1025 y la 1299 (28/12/2026). No toca ninguna fila: la regla nueva admite todo lo que admitía la de antes.
-- cambia: public.supplier_invoice · prueba: supabase/staging/sql/20261228_d5szpu_soc5_abono_con_retencion_prueba.sql
set local lock_timeout = '4s';
alter table public.supplier_invoice drop constraint if exists supplier_invoice_retencion_completa;
alter table public.supplier_invoice add constraint supplier_invoice_retencion_completa
  check ((withholding_rate_id is null) = (withholding_amount is null)
         and (withholding_amount is null or withholding_amount >= 0 or coalesce(tax_base_total, 0) < 0)) not valid;
alter table public.supplier_invoice validate constraint supplier_invoice_retencion_completa;
