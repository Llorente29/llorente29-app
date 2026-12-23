-- supabase/vuelta-atras/20261223T1910_wdpn13_cn5f_fichas_como_erp10.down.sql
--
-- Vuelta atrás de la 20261223T1910 (QBO · 41 fichas como en ERP10): la retención y la fecha que tenían, desde su respaldo
-- (conta_respaldo_wdpn13_fichas). PARA, sin tocar nada, si alguien ha cambiado después una de ellas: se perdería. Luego, fuera el respaldo.
select pg_advisory_xact_lock(hashtextextended('conta_traer:58e574ec-012a-4483-9f5b-3501cc023ba4', 0));
do $$
declare v_n int; v_hay int;
begin
  if to_regclass('public.conta_respaldo_wdpn13_fichas') is null then raise notice 'QBO fichas · vuelta atrás: no hay respaldo: no hay nada que deshacer.'; return; end if;
  select count(*) into v_hay from public.conta_respaldo_wdpn13_fichas;
  select count(*) into v_n from public.conta_respaldo_wdpn13_fichas r join public.supplier_invoice i on i.id = r.invoice_id where to_jsonb(i) @> r.despues;
  if v_n <> v_hay then raise exception 'QBO fichas · vuelta atrás: % de % siguen como las dejó la 1910. No se deshace.', v_n, v_hay; end if;
  update public.supplier_invoice i set withholding_rate_id = (r.antes ->> 'withholding_rate_id')::uuid, withholding_base = (r.antes ->> 'withholding_base')::numeric,
         withholding_amount = (r.antes ->> 'withholding_amount')::numeric
    from public.conta_respaldo_wdpn13_fichas r where r.invoice_id = i.id and r.que = 'retencion';
  perform set_config('s01i.sin_buscar', 'si', true);
  update public.supplier_invoice i set invoice_date = (r.antes ->> 'invoice_date')::date from public.conta_respaldo_wdpn13_fichas r where r.invoice_id = i.id and r.que = 'fecha';
  perform set_config('s01i.sin_buscar', '', true);
  drop table public.conta_respaldo_wdpn13_fichas;
  raise notice 'QBO fichas · vuelta atrás: % como estaban.', v_hay;
end $$;
