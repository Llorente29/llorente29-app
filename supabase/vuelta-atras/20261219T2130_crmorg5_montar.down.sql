-- supabase/vuelta-atras/20261219T2130_crmorg5_montar.down.sql
--
-- CRMORG5 · Vuelta atrás de «Montar el organigrama» (PR 5): quita las tres funciones nuevas y la tabla de montajes.
-- No deshace lo montado (áreas, equipos y jefes son filas de las tablas del PR 1): para eso está
-- conta_crm_montar_deshacer, que se llama antes desde la pantalla si hace falta.
-- sin prueba con datos: solo borra objetos nuevos. Probada a mano en la base local (aplicar, deshacer, volver a aplicar).
set local lock_timeout = '20s';
drop function if exists public.conta_crm_montar_deshacer(uuid, uuid);
drop function if exists public.conta_crm_montar(uuid, jsonb);
drop function if exists public.conta_crm_montar_datos(uuid);
drop table if exists public.conta_crm_montaje;
