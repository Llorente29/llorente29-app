-- supabase/vuelta-atras/20261130T0745_r23g_emitir_series.down.sql
--
-- Vuelta atrás de 20261130T0745_r23g_emitir_series: conta_qbo_emitir como la dejó el R23e, desde su respaldo; fuera el cron, el
-- trabajo de emitir, Contasimple, la numeración nueva, el PDF con lo guardado y los disparadores de «ya emitida». Las facturas ya
-- emitidas no se tocan. Se quitan también lo leído de Cegid (conta_cegid_serie_leida: se vuelve a leer) y lo guardado del PDF
-- (pdf_datos): la vuelta atrás deja la base como estaba. Si ya se hubiera emitido algo con el R23g, sus PDF ya hechos se quedan.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-qbo-emitir') then perform cron.unschedule('conta-qbo-emitir'); end if;
  end if;
end $$;
select public._restaurar_funcion('public.conta_qbo_emitir(uuid,text,text,jsonb,jsonb,boolean,text)', '20261130T0745_r23g_emitir_series');
drop trigger if exists conta_factura_correccion_ya_emitida on public.conta_factura_correccion;
drop trigger if exists conta_factura_suplido_ya_emitida on public.conta_factura_suplido;
drop trigger if exists conta_factura_revision_ya_emitida on public.conta_factura_revision;
drop function if exists public._conta_qbo_ya_emitida();
drop function if exists public.conta_qbo_pdf_de_emitidas(uuid, text);
drop function if exists public.conta_qbo_emision_trabajar(uuid);
drop function if exists public.conta_qbo_emision_seguir(uuid, text);
drop function if exists public.conta_qbo_emision_pedir(uuid, text, jsonb, boolean, text);
drop function if exists public.conta_qbo_emision_avance(uuid, text);
drop function if exists public._conta_qbo_emision_quedan(public.conta_qbo_emision, text);
drop function if exists public._conta_qbo_emision_hechas(public.conta_qbo_emision);
drop table if exists public.conta_qbo_emision;
drop function if exists public._conta_qbo_cobrado_de(uuid, text, text, int, text[], boolean);
drop function if exists public.conta_qbo_contasimple_del_mes(uuid, text);
drop function if exists public._conta_qbo_contasimple_cobros(uuid, text);
drop function if exists public._conta_qbo_numeracion_ok(uuid, text, int);
drop function if exists public._conta_qbo_ultimo_cegid(uuid, int, text);
drop function if exists public._conta_qbo_mes_palabras(date);
drop table if exists public.conta_cegid_serie_leida;
alter table public.conta_factura_sumied_emitida drop column if exists pdf_datos;
