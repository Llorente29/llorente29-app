-- supabase/vuelta-atras/20261218T2315_fd17_ficha_resumen.down.sql
--
-- FD17 · Vuelta atrás de la 2315: fuera las funciones y la tabla de los resúmenes de la ficha. Los resúmenes guardados se
-- pierden: nacen con esta tanda (no hay datos anteriores que conservar). Ninguna otra tabla ni función depende de ellos.
-- sin prueba con datos: la tanda crea su propia tabla (no hay datos anteriores que conservar); probada en la base local bajando la 2315, subiéndola otra vez y repitiendo la prueba de staging en verde.
drop function if exists public.conta_crm_ficha_resumen_leer(uuid, uuid);
drop function if exists public.conta_crm_ficha_resumen_guardar(uuid, uuid, jsonb, text, jsonb, text, integer, integer, integer);
drop function if exists public.conta_crm_ficha_resumen_material(uuid, uuid);
drop function if exists public.conta_crm_ficha_resumen_hoy(uuid);
drop function if exists public._conta_crm_ficha_resumen_material(uuid, uuid);
drop function if exists public._conta_crm_ficha_resumen_comprobar(uuid, uuid);
drop function if exists public._conta_crm_ficha_resumen_tope();
drop table if exists public.conta_crm_ficha_resumen;
