-- Vuelta atrás de 20270101T1930_4qjybg_bandeja_entera: la bandeja como estaba (cortada en 1.000) y fuera la entera.
-- La pantalla nueva llama a la entera: si se deshace la base hay que deshacer también la pantalla.
select public._restaurar_funcion('public.conta_crm_canal_bandeja(uuid)', '20270101T1930_4qjybg_bandeja_entera');
drop function if exists public.conta_crm_canal_bandeja_entera(uuid);
