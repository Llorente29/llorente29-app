-- REQ2 · vuelta atrás. La lectura deja de repescarse y el plazo se propone solo con la tabla.
drop function if exists public.conta_cyn_plazo_carta(text, date);
drop function if exists public.conta_cyn_lectura_repescar(integer);
alter table public.conta_cyn_lectura drop column if exists version;
