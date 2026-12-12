-- supabase/vuelta-atras/20261210T1830_cw1_crm_whatsapp.down.sql
--
-- CW1 · La vuelta atrás: quita el repaso de cada minuto, las funciones y las cuatro tablas del canal de WhatsApp del
-- CRM. Lo que entró por WhatsApp mientras estuvo se pierde con ellas: por
-- eso, si ya hay mensajes de verdad, la vuelta atrás PARA y lo dice.
do $$ begin
  if to_regclass('public.conta_crm_canal_mensaje') is not null then
    if exists (select 1 from public.conta_crm_canal_mensaje m join public.conta_crm_canal_wa w on w.account_id = m.account_id where w.estado = 'conectado') then
      raise exception 'CW1 · vuelta atrás: ya hay mensajes de un número conectado de verdad. No se borran sin decidirlo.';
    end if;
  end if;
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'conta-crm-canal-repaso';
  end if;
end $$;
drop function if exists public.conta_crm_canal_repasar();
drop function if exists public.conta_crm_conversacion_cambiar(uuid, uuid, text);
drop function if exists public.conta_crm_canal_wa_resultado(uuid, text, text, timestamptz);
drop function if exists public.conta_crm_canal_wa_por_enviar(int);
drop function if exists public.conta_crm_mandar_mensaje(uuid, text, jsonb, text);
drop function if exists public._conta_crm_canal_despertar(text);
drop function if exists public.conta_crm_canal_wa_apuntar(uuid, jsonb, jsonb);
drop function if exists public._conta_crm_canal_actividad(uuid, uuid, text, jsonb, text);
drop function if exists public._conta_crm_canal_ficha(uuid, text, text, text);
drop function if exists public.conta_crm_canal_wa_guardar(uuid, text, text, text, text);
drop function if exists public.conta_crm_canal_wa_token(uuid);
drop table if exists public.conta_crm_canal_mensaje;
drop table if exists public.conta_crm_canal_conversacion;
drop table if exists public.conta_crm_canal_entrada;
drop table if exists public.conta_crm_canal_wa;
