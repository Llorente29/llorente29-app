-- Vuelta atrás de la 20261223T0010_gcdi3a_recibida_repetida_en_cegid: las dos funciones, como estaban, de su respaldo.
select public._restaurar_funcion('public.conta_recibida_no_es_la_misma(uuid,uuid,text,text)', '20261223T0010_gcdi3a_recibida_repetida_en_cegid');
select public._restaurar_funcion('public.conta_recibida_repetida(uuid)', '20261223T0010_gcdi3a_recibida_repetida_en_cegid');
