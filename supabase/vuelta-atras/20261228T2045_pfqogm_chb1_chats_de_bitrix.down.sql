-- Vuelta atrás de 20261228T2045_pfqogm_chb1_chats_de_bitrix: se deja de copiar y se quitan sus tablas y funciones.
-- Los grupos y mensajes que ya se hayan copiado NO se borran: se quedan en el chat de Sumied, con su gente.
-- sin prueba con datos: lo que quita es de esta tanda y nace vacío; la tanda no copia nada, lo hace la función al encenderse.
do $$ begin
  if to_regclass('cron.job') is not null then
    if exists (select 1 from cron.job where jobname = 'conta-bitrix-chats') then perform cron.unschedule('conta-bitrix-chats'); end if;
  end if;
end $$;
drop function if exists public.conta_bitrix_chats_despertar();
drop function if exists public.conta_bitrix_chats_estado(uuid);
drop function if exists public.conta_bitrix_chat_traer(uuid, bigint, jsonb, bigint);
drop function if exists public.conta_bitrix_chat_gente(uuid, bigint, text[]);
drop function if exists public._conta_bitrix_chat_destino(uuid, bigint);
drop function if exists public.conta_bitrix_chats_tomar();
drop table if exists public.conta_bitrix_chat_archivo;
drop table if exists public.conta_bitrix_chat_par;
drop table if exists public.conta_bitrix_chat;
drop table if exists public.conta_bitrix_chats_ajuste;
