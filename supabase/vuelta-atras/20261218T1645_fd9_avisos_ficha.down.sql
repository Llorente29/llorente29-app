-- supabase/vuelta-atras/20261218T1645_fd9_avisos_ficha.down.sql
--
-- FD9 · Vuelta atrás de los avisos de la ficha: quita las cuatro funciones nuevas y la tabla de descartes. La 1645 solo
-- añadió; no cambió nada existente, así que no hay nada que restaurar. Los descartes que hubiera se pierden (la ficha
-- vuelve a no tener avisos): por eso el recuento de la tanda los cuenta antes.
-- sin prueba con datos: solo quita lo que la 1645 creó.
set local lock_timeout = '20s';
drop function if exists public.conta_crm_ficha_aviso_deshacer(uuid, uuid);
drop function if exists public.conta_crm_ficha_aviso_descartar(uuid, uuid, text, text, text, text, jsonb);
drop function if exists public.conta_crm_ficha_avisos(uuid, uuid);
drop function if exists public._conta_crm_ficha_avisos_calc(uuid, uuid, date);
drop table if exists public.conta_crm_ficha_aviso_descarte;
