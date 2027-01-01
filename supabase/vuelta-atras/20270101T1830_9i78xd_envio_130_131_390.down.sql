-- Vuelta atrás de 20270101T1830_9i78xd_envio_130_131_390: las tres funciones, como estaban, y fuera lo nuevo.
-- Las declaraciones del 130 y del 131 que se hayan creado se quedan: son el registro de lo que se mandó.
select public._restaurar_funcion('public.conta_impuesto_envio_preparar(uuid,uuid,uuid)', '20270101T1830_9i78xd_envio_130_131_390');
select public._restaurar_funcion('public.conta_impuesto_presentada(uuid,uuid,uuid,text,text,text,timestamp with time zone,jsonb)', '20270101T1830_9i78xd_envio_130_131_390');
select public._restaurar_funcion('public.conta_impuesto_justificante_guardar(uuid,text,text,bigint)', '20270101T1830_9i78xd_envio_130_131_390');
drop trigger if exists conta_modelo_envio_guarda on public.conta_modelo_fraccionado;
drop function if exists public._conta_modelo_envio_guarda();
drop function if exists public.conta_modelo_envio_declaracion(uuid, text, integer, integer, jsonb, text, text, jsonb);
drop function if exists public._conta_impuesto_envio_en_marcha(uuid);
alter table public.conta_modelo_fraccionado drop column if exists envio_detalle, drop column if exists envios;
