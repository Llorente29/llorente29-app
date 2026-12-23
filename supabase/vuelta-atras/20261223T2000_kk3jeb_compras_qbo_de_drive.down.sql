-- supabase/vuelta-atras/20261223T2000_kk3jeb_compras_qbo_de_drive.down.sql
--
-- Vuelta atrás de la 20261223T2000 (QBO · los documentos de la carpeta de gastos): devuelve a «Por revisar» las 31 descartadas que sigan como las
-- dejó. Las 23 contabilizadas NO se deshacen aquí: un asiento validado no se borra, se anula en su ficha, y lo que ya subió a ERP10 no se borra
-- allí. Por eso el respaldo se queda mientras quede alguna.
do $$
declare v_n int; v_quedan int;
begin
  if to_regclass('public.conta_respaldo_kk3jeb_drive') is null then raise notice 'QBO · compras de Drive, vuelta atrás: no hay respaldo: nada que deshacer.'; return; end if;
  update public.supplier_invoice i
     set status = i.status_before_discard, status_before_discard = null, discarded_at = null, discarded_by = null, discarded_by_name = null, discard_reason = null, updated_at = now()
    from public.conta_respaldo_kk3jeb_drive b
   where b.invoice_id = i.id and b.que = 'descartada' and i.status = 'descartada' and i.discarded_by_name = 'Claude (aprobado por Julio, 23/12)';
  get diagnostics v_n = row_count;
  delete from public.conta_respaldo_kk3jeb_drive where que = 'descartada';
  select count(*) into v_quedan from public.conta_respaldo_kk3jeb_drive;
  raise notice 'QBO · compras de Drive, vuelta atrás: % vuelven a «Por revisar»; % contabilizadas se quedan (se anulan en su ficha).', v_n, v_quedan;
  if v_quedan = 0 then drop table public.conta_respaldo_kk3jeb_drive; end if;
end $$;
