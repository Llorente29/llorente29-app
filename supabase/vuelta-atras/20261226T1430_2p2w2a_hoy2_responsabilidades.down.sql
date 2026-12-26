-- Vuelta atrás de 20261226T1430_2p2w2a_hoy2_responsabilidades: fuera las dos funciones. Las dos columnas se quedan, nulas o con lo que
-- se haya puesto: nada las lee sin las funciones y así no se pierde lo que marcó el administrador.
-- sin prueba con datos: no borra ningún dato.
drop function if exists public.conta_crm_hoy_papeles_guardar(uuid, text, jsonb);
drop function if exists public.conta_crm_hoy_papeles(uuid);
