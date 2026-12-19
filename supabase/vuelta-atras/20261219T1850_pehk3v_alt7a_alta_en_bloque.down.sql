-- supabase/vuelta-atras/20261219T1850_pehk3v_alt7a_alta_en_bloque.down.sql
--
-- ALT7a · Vuelta atrás: fuera las nueve funciones, la columna en_prueba_item y las tres tablas del alta en bloque.
-- Solo quita lo que añadió la 1850; nada que exista antes. Si ya hay lotes, se pierden con ellos (solo guardan códigos, recuentos y OK).
set local lock_timeout = '20s';
drop function if exists public.conta_alta_bloque_encender(uuid);
drop function if exists public.conta_alta_bloque_apuntar(uuid, jsonb, timestamptz);
drop function if exists public.conta_alta_bloque_reservar(timestamptz);
drop function if exists public.conta_alta_bloque_seguir(uuid);
drop function if exists public.conta_alta_bloque_anular(uuid);
drop function if exists public.conta_alta_bloque_crear(uuid, jsonb, text);
drop function if exists public._conta_alta_bloque_freno(uuid);
drop function if exists public._conta_alta_bloque_cerrar(uuid);
drop function if exists public._conta_alta_bloque_clase(text);
drop function if exists public._conta_alta_bloque_cuando(timestamptz);
drop function if exists public._conta_alta_bloque_empresa_de(uuid, text);
drop function if exists public._conta_alta_bloque_admin(uuid);
alter table public.conta_erp10_salida_empresa drop column if exists en_prueba_item;
drop table if exists public.conta_alta_bloque_item;
drop table if exists public.conta_alta_bloque_ok;
drop table if exists public.conta_alta_bloque;
