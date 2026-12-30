-- supabase/vuelta-atras/20261230T0940_kp16o3_qbo_drive_repaso.down.sql
--
-- Vuelta atrás de la 20261230T0940 (QBO · repaso de Drive): los ficheros, las llegadas y las cuatro facturas, como estaban, desde su respaldo (conta_respaldo_kp16o3_drive). Después, fuera el respaldo.
-- Una factura que ya no esté descartada por esta tanda se deja como esté.

do $$
declare r record;
begin
  if to_regclass('public.conta_respaldo_kp16o3_drive') is null then raise notice 'QBO · repaso de Drive, vuelta atrás: no hay respaldo: nada que deshacer.'; return; end if;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  update public.conta_drive_fichero f set estado = x.antes->>'estado', texto = x.antes->>'texto' from public.conta_respaldo_kp16o3_drive x where x.tabla = 'conta_drive_fichero' and f.id = x.fila;
  update public.document_inbox i set status = x.antes->>'status', reason = x.antes->>'reason' from public.conta_respaldo_kp16o3_drive x where x.tabla = 'document_inbox' and i.id = x.fila;
  for r in select s.id from public.conta_respaldo_kp16o3_drive x join public.supplier_invoice s on s.id = x.fila
            where x.tabla = 'supplier_invoice' and s.status = 'descartada' and s.discarded_by_name = 'Claude (encargo de Julio, 30/12)' order by s.id loop
    perform public.conta_factura_recuperar(r.id, 'Claude (vuelta atrás)');
  end loop;
end $$;

drop table if exists public.conta_respaldo_kp16o3_drive;
