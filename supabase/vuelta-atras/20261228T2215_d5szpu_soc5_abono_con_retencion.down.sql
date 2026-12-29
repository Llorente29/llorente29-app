-- SOC5 · vuelta atrás: la retención, otra vez de cero o más. Si ya ha entrado algún abono con retención, no se quita: se para y dice cuántos.
set local lock_timeout = '4s';
do $$
declare n int;
begin
  select count(*) into n from public.supplier_invoice where withholding_amount < 0;
  if n > 0 then raise exception 'Hay % abonos con retención: la regla de antes no los admite. No se cambia nada.', n; end if;
end $$;
alter table public.supplier_invoice drop constraint if exists supplier_invoice_retencion_completa;
alter table public.supplier_invoice add constraint supplier_invoice_retencion_completa
  check ((withholding_rate_id is null) = (withholding_amount is null) and (withholding_amount is null or withholding_amount >= 0)) not valid;
alter table public.supplier_invoice validate constraint supplier_invoice_retencion_completa;
