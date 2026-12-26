-- Vuelta atrás de la 20261226T1500 (BCOP). Los comentarios ya traídos se quedan en la actividad de sus fichas: el historial no se borra.
select public._restaurar_funcion('public.conta_crm_bitrix_guardar(uuid,text,jsonb)', '20261226T1500_lzr0vh_bcop_borrado_y_comentarios');
drop function if exists public.conta_crm_bitrix_comentarios_guardar(uuid,jsonb);
drop function if exists public.conta_crm_bitrix_comentarios_pendientes(uuid,integer);
drop function if exists public.conta_crm_bitrix_faltan(uuid,text,bigint,bigint,text[]);
drop function if exists public.conta_crm_bitrix_vivas(uuid,text);
drop table if exists public.conta_crm_bitrix_comentario;
drop table if exists public.conta_crm_bitrix_ficha_mirada;
