-- Vuelta atrás de CNO1: quita las dos funciones. Los códigos confirmados se quedan (son datos de la plantilla, con su historial).
drop function if exists public.lab_cno_lista();
drop function if exists public.lab_cno_confirmar(uuid, text, text);
