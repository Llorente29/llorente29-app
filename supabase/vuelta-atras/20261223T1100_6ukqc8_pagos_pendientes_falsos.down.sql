-- supabase/vuelta-atras/20261223T1100_6ukqc8_pagos_pendientes_falsos.down.sql
--
-- La vuelta atrás de la 20261223T1100: lo pendiente y el estado de las 278, como estaban. Lo demás de cada ficha (p. ej. su asiento, si otra tanda la ha
-- enlazado) se respeta. PARA entera si a una sola le ha entrado un pago después o si su pendiente o su estado ya no son los que dejó la 1100: se perdería.
select pg_advisory_xact_lock(hashtextextended('conta_traer:58e574ec-012a-4483-9f5b-3501cc023ba4', 0));
do $$
declare v_n int;
begin
  if to_regclass('public.conta_respaldo_6ukqc8_pagos') is null then raise exception 'QBO pagos · vuelta atrás de la 1100: no está su respaldo. No se toca nada.'; end if;
  if exists (select 1 from public.conta_respaldo_6ukqc8_pagos b left join public.supplier_invoice i on i.id = b.id
              where i.id is null or i.import_pending is distinct from b.queda or i.status <> case when b.queda = 0 then 'pagada' else b.antes->>'status' end
                 or exists (select 1 from public.supplier_invoice_payment p where p.invoice_id = b.id)
                 or exists (select 1 from public.conta_pago_remesa_linea r where r.invoice_id = b.id and r.removed_at is null)) then
    raise exception 'QBO pagos · vuelta atrás de la 1100: una de estas facturas ha cambiado después (un pago, una remesa o su estado). No se toca nada.';
  end if;
  update public.supplier_invoice i set status = b.antes->>'status' from public.conta_respaldo_6ukqc8_pagos b where b.id = i.id and i.status <> b.antes->>'status';
  update public.supplier_invoice i set import_pending = (b.antes->>'import_pending')::numeric, updated_at = (b.antes->>'updated_at')::timestamptz from public.conta_respaldo_6ukqc8_pagos b where b.id = i.id;
  get diagnostics v_n = row_count;
  -- Al volver a «aprobada», el plazo del proveedor podría ponerles un vencimiento que no tenían. A las que siguieron por pagar no se les toca.
  update public.supplier_invoice i set due_date = (b.antes->>'due_date')::date, due_date_set_name = b.antes->>'due_date_set_name', due_date_set_at = (b.antes->>'due_date_set_at')::timestamptz
    from public.conta_respaldo_6ukqc8_pagos b where b.id = i.id and b.queda = 0;
  raise notice 'QBO pagos · vuelta atrás de la 1100: % facturas, como estaban.', v_n;
end $$;
drop table public.conta_respaldo_6ukqc8_pagos;
