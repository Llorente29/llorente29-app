-- Vuelta atrás de SUS4: fuera la función y la columna (el chat en Bitrix24 no se toca: nunca se borra nada allí).
drop function if exists public.conta_bitrix_suspension_chat_comun_poner(uuid, text);
alter table public.conta_bitrix_suspension_ajuste drop column if exists chat_comun;
