-- supabase/vuelta-atras/20261230T0940_kp16o3_qbo_drive_repaso.down.sql
--
-- Vuelta atrás de la 20261230T0940 (QBO · repaso de Drive): los ficheros, las llegadas y las cuatro facturas, como estaban, desde su respaldo (conta_respaldo_kp16o3_drive). Después, fuera el respaldo.
-- Una factura que ya no esté descartada por esta tanda se deja como esté.

do $$
begin
  if to_regclass('public.conta_respaldo_kp16o3_drive') is null then raise notice 'QBO · repaso de Drive, vuelta atrás: no hay respaldo: nada que deshacer.'; return; end if;
  update public.conta_drive_fichero f set estado = x.antes->>'estado', texto = x.antes->>'texto' from public.conta_respaldo_kp16o3_drive x where x.tabla = 'conta_drive_fichero' and f.id = x.fila;
  update public.document_inbox i set status = x.antes->>'status', reason = x.antes->>'reason' from public.conta_respaldo_kp16o3_drive x where x.tabla = 'document_inbox' and i.id = x.fila;
  with vuelve as (
    update public.supplier_invoice s
       set status = s.status_before_discard, status_before_discard = null, discarded_at = null, discarded_by_name = null, discard_reason = null, updated_at = now()
      from public.conta_respaldo_kp16o3_drive x
     where x.tabla = 'supplier_invoice' and s.id = x.fila and s.status = 'descartada' and s.discarded_by_name = 'Claude (encargo de Julio, 30/12)'
    returning s.account_id, s.company_id, s.inbox_id, s.id, s.status)
  insert into public.document_activity (account_id, company_id, inbox_id, supplier_invoice_id, actor, actor_name, action, text, detail)
  select v.account_id, v.company_id, v.inbox_id, v.id, 'folvy', 'Claude (vuelta atrás)', 'deshecha', 'Vuelve a «' || v.status || '»: se deshace el repaso de Drive.', jsonb_build_object('vuelve_a', v.status) from vuelve v;
end $$;

drop table if exists public.conta_respaldo_kp16o3_drive;
