-- supabase/vuelta-atras/20261224T1200_fpf90x_emb10_envios.down.sql
-- Vuelta atrás de EMB10. Se niega si ya se ha puesto en marcha un envío o alguien ha pedido la baja: se perderían.
do $$ begin
  if to_regclass('public.conta_crm_envio') is not null then
    if exists (select 1 from public.conta_crm_envio) then raise exception 'EMB10 vuelta atrás: hay envíos hechos. Hay que mirarlos a mano antes.'; end if;
  end if;
  if to_regclass('public.conta_crm_no_escribir') is not null then
    if exists (select 1 from public.conta_crm_no_escribir) then raise exception 'EMB10 vuelta atrás: hay clientes que han pedido la baja. Hay que mirarlo a mano antes.'; end if;
  end if;
  if to_regclass('cron.job') is not null and exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-crm-envios') then perform cron.unschedule('conta-crm-envios'); end if;
  end if;
end $$;
drop trigger if exists conta_crm_canal_conversacion_emb10 on public.conta_crm_canal_conversacion;
drop function if exists public._emb10_t_sigue_esperando();
drop function if exists public.conta_crm_envio_baja(text, text);
drop function if exists public.conta_crm_envio_minuto();
drop function if exists public._emb10_en_horario(timestamptz);
drop function if exists public.conta_crm_envio_detalle(uuid);
drop function if exists public.conta_crm_envios(uuid);
drop function if exists public._emb10_como(text, text);
drop function if exists public.conta_crm_envio_accion(uuid, text);
drop function if exists public.conta_crm_envio_mandar(uuid, jsonb);
drop function if exists public.conta_crm_envio_a_quien(uuid, jsonb);
drop function if exists public._emb10_a_quien(uuid, jsonb);
drop table if exists public.conta_crm_envio_destino;
drop table if exists public.conta_crm_no_escribir;
drop table if exists public.conta_crm_envio;
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
