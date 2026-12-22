-- supabase/vuelta-atras/20261221T1700_hqfmuo_importar_renumera_si_choca.down.sql
--
-- Vuelta atrás de la 1700: conta_diez_importar, la de antes, desde su respaldo. Los asientos ya traídos renumerados se quedan.
select public._restaurar_funcion('public.conta_diez_importar(uuid,uuid,jsonb)', '20261221T1700_hqfmuo_importar_renumera_si_choca');
