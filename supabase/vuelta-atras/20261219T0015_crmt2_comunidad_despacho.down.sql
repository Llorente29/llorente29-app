-- supabase/vuelta-atras/20261219T0015_crmt2_comunidad_despacho.down.sql
--
-- T2 · J4 · Vuelta atrás de la 0015: fuera las funciones y la tabla de la comunidad del despacho (con lo elegido). Va
-- DESPUÉS de la de la 0020, que deja de usar _conta_crm_comunidad_de.
-- sin prueba con datos: solo quita lo nuevo; el ensayo de la vuelta atrás la pasa y compara las cuentas.
set local lock_timeout = '20s';
lock table public.accounts in share row exclusive mode;
drop function if exists public.conta_despacho_comunidad_poner(uuid, text);
drop function if exists public.conta_despacho_comunidad(uuid);
drop function if exists public._conta_crm_comunidad_de(uuid);
drop function if exists public._conta_despacho_comunidades();
drop table if exists public.conta_despacho_festivos;
