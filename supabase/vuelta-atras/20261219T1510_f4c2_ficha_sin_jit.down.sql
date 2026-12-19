-- supabase/vuelta-atras/20261219T1510_f4c2_ficha_sin_jit.down.sql
--
-- Ficha v4 · PR 2 · Vuelta atrás de la 1510: quita la función nueva. La 1510 solo añadió; no hay nada que restaurar. La
-- pantalla, sin conta_crm_ficha_primera, lee como en el PR 1 (lo hace sola).
-- sin prueba con datos: solo quita lo que la 1510 creó.
set local lock_timeout = '20s';
drop function if exists public.conta_crm_ficha_primera(uuid, uuid, int);
