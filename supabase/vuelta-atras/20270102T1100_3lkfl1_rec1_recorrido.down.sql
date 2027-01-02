-- Vuelta atrás de REC1: solo quita las funciones de lectura. No se pierde ningún dato.
drop function if exists public.conta_recorrido_cliente(uuid, text, integer);
drop function if exists public.conta_recorrido_leer(uuid);
drop function if exists public._conta_recorrido_fuentes(uuid);
drop function if exists public._conta_recorrido_sin(uuid);
drop function if exists public._conta_recorrido_docs(uuid);
drop function if exists public._conta_recorrido_fuente(text, text);
