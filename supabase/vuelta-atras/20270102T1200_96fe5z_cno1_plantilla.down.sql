-- Vuelta atrás de CNO1: quita las dos funciones. Los códigos confirmados se quedan (son datos de la plantilla, con su historial).
set local lock_timeout = '10s';
select public._restaurar_funcion('public._lab_listado_mirar(uuid)', '20270102T1200_96fe5z_cno1_plantilla');
drop function if exists public._lab_cno_confirmado(uuid, text);
drop function if exists public.lab_cno_lista();
drop function if exists public.lab_cno_confirmar(uuid, text, text);
