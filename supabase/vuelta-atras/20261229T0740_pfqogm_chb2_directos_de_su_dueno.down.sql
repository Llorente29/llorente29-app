-- Vuelta atrás de 20261229T0740_pfqogm_chb2_directos_de_su_dueno: se dejan de copiar los directos y vuelven las dos funciones de antes.
-- Las conversaciones ya copiadas NO se borran: siguen viéndolas solo las mismas personas. Sus filas quedan excluidas, para que nada las lea.
-- sin prueba con datos: la vuelta de las dos funciones es la guardada por _respaldar_funcion, y lo demás nace vacío.
update public.conta_bitrix_chat set excluido = true where directo_con is not null;
drop function if exists public.conta_bitrix_directos_de(uuid, text, boolean);
drop function if exists public.conta_bitrix_directo_gente(uuid, bigint);
select public._restaurar_funcion('public.conta_bitrix_chat_gente(uuid,bigint,text[])', '20261229T0740_pfqogm_chb2_directos_de_su_dueno');
select public._restaurar_funcion('public.conta_bitrix_chats_estado(uuid)', '20261229T0740_pfqogm_chb2_directos_de_su_dueno');
alter table public.conta_bitrix_chat drop column if exists directo_con;
alter table public.conta_bitrix_chats_ajuste drop column if exists directos_de;
