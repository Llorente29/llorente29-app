-- supabase/vuelta-atras/20261222T0700_hqfmuo_importar_descuadre_de_erp10.down.sql
--
-- Vuelta atrás de la 0700: conta_diez_importar, la de antes, desde su respaldo. Los asientos ya traídos descuadrados se quedan.
select public._restaurar_funcion('public.conta_diez_importar(uuid,uuid,jsonb)', '20261222T0700_hqfmuo_importar_descuadre_de_erp10');
