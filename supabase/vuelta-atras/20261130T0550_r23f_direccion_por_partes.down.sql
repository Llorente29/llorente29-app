-- supabase/vuelta-atras/20261130T0550_r23f_direccion_por_partes.down.sql
--
-- R23f · La vuelta atrás: quita las funciones, el catálogo de provincias y las dos columnas de quién confirmó la ciudad
-- (las ciudades puestas desde la ficha se quedan en fiscal_city). Va después de la vuelta atrás de la 0551.
drop function if exists public.conta_direccion_en_bitrix(uuid);
drop function if exists public.conta_nombre_fiscal_partir(text);
drop function if exists public.conta_cliente_ciudad_confirmar(uuid, uuid, text);
drop function if exists public.conta_cliente_direccion(uuid, uuid);
drop function if exists public._conta_cliente_propuesta(uuid);
drop function if exists public._conta_cliente_direccion(uuid, jsonb);
drop function if exists public._conta_direccion_de_ficha(jsonb);
drop function if exists public._conta_ciudad_proponer(uuid, uuid, text, jsonb, text);
drop function if exists public.conta_direccion_partir(text, text);
drop function if exists public._conta_es_provincia(text, text);
drop function if exists public._conta_sin_tildes(text);
drop table if exists public.conta_provincia_cp;
alter table public.customer_fiscal drop column if exists ciudad_confirmada_por;
alter table public.customer_fiscal drop column if exists ciudad_confirmada_at;
