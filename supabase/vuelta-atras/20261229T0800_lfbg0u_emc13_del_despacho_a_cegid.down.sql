-- supabase/vuelta-atras/20261229T0800_lfbg0u_emc13_del_despacho_a_cegid.down.sql
-- EMC13 · vuelta atrás: conta_erp10_por_salir desde su respaldo, y fuera lo demás. Lo que ya haya entrado en Cegid se queda allí (y su envío, en conta_erp10_envio).
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-del-despacho-cegid') then perform cron.unschedule('conta-del-despacho-cegid'); end if;
  end if;
end $$;
select public._restaurar_funcion('public.conta_erp10_por_salir(uuid,date)', '20261229T0800_lfbg0u_emc13_del_despacho_a_cegid');
drop function if exists public.conta_del_despacho_cegid_despertar();
drop function if exists public.conta_del_despacho_cegid_parar(text[]);
drop function if exists public.conta_del_despacho_cegid_abrir(text, text[], timestamptz);
drop function if exists public.conta_del_despacho_cegid_pdf(integer);
drop function if exists public.conta_del_despacho_cegid_reintentar(text, boolean);
drop function if exists public.conta_del_despacho_cegid_pendientes();
drop function if exists public.conta_del_despacho_cegid_cola(integer);
drop function if exists public._conta_del_despacho_cegid_frenan(uuid);
drop function if exists public._conta_del_despacho_cegid_faltan();
drop index if exists public.supplier_invoice_auto_del_despacho_idx;
drop function if exists public._conta_del_despacho_ya_en_cegid(uuid);
drop function if exists public._conta_del_despacho_sube(uuid, uuid);
drop table if exists public.conta_del_despacho_cegid;
