-- Vuelta atrás de WAF1. Se pierde la lista de lo que falta de WhatsApp; lo ya copiado a Drive se queda. Antes, la copia de Bitrix24 y
-- conta-drive-guardar tienen que volver a su versión anterior: sin estas funciones, la pasada de las conversaciones falla (y lo dice).
do $$
begin
  if to_regclass('cron.job') is not null and exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-drive-whatsapp-aviso') then perform cron.unschedule('conta-drive-whatsapp-aviso'); end if;
  end if;
end $$;
drop function if exists public._conta_drive_whatsapp_aviso();
drop function if exists public.conta_drive_whatsapp_decidir(uuid, text, text, uuid, boolean, text, text);
drop function if exists public.conta_drive_whatsapp_leer(uuid, integer);
drop function if exists public._conta_drive_whatsapp_apuntar(jsonb);
drop function if exists public._conta_drive_whatsapp_toca(uuid, integer);
drop function if exists public._conta_drive_whatsapp_cliente(uuid, text, uuid);
drop function if exists public._conta_drive_whatsapp_llegan(uuid, jsonb, jsonb);
drop function if exists public._conta_drive_whatsapp_desde(uuid);
drop table if exists public.conta_drive_whatsapp_contacto;
drop table if exists public.conta_drive_whatsapp;
