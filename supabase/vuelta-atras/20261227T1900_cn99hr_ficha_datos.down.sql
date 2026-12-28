-- Vuelta atrás de la 20261227T1900: se quitan las funciones. Lo ya cambiado desde la ficha se queda, con su historial.
drop function if exists public.lab_ficha_guardar(uuid, jsonb);
drop function if exists public.lab_ficha_datos(uuid);
drop function if exists public._lab_ficha_escribir(text, text, uuid, jsonb, uuid, uuid, date);
drop function if exists public._lab_ficha_limpia(jsonb, text[]);
drop function if exists public._lab_contrato_de(uuid);
drop function if exists public._lab_ficha_puede(uuid);
