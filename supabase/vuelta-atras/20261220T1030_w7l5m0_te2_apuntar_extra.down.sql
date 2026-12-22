-- Vuelta atrás de TE2: quita la función y la columna de la llave (solo añadió).
drop function if exists public.conta_trabajo_extra_apuntar(uuid, uuid, uuid, text, integer, text, integer, text, text, text, text);
drop index if exists public.conta_cargo_extra_clave_uq;
alter table public.conta_cargo_extra drop column if exists clave;
