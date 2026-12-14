-- supabase/vuelta-atras/20261214T1746_crm22_chat3_comun.down.sql
--
-- CRM22 · Vuelta atrás de la 1746 (antes que la de la 1745): fuera el disparador que manda los avisos al móvil. Los
-- avisos de siempre siguen igual (el disparador no los tocaba).
-- sin prueba con datos: solo quita un disparador y su función, que no guardan nada; probada en la base local (bajar, subir y repetir la prueba de staging en verde).
drop trigger if exists conta_crm_aviso_al_movil on public.conta_crm_aviso;
drop function if exists public._conta_crm_aviso_al_movil();
