-- Vuelta atrás del PER1: las cinco funciones como estaban (del respaldo, byte a byte) y fuera el permiso y su tabla. Lo que haya entrado se queda.
-- sin prueba con datos: restaura del respaldo y _restaurar_funcion comprueba la huella.
select public._restaurar_funcion('public.conta_erp10_traida_libros_reservar()', '20261226T0900_5mwsfb_permiso_trimestre_pasado');
select public._restaurar_funcion('public.conta_erp10_traida_libros_meter(uuid,text,jsonb,jsonb,text[])', '20261226T0900_5mwsfb_permiso_trimestre_pasado');
select public._restaurar_funcion('public._conta_traida_libros_mal_casado(uuid,text,date,uuid)', '20261226T0900_5mwsfb_permiso_trimestre_pasado');
select public._restaurar_funcion('public.conta_erp10_traida_libros_acabar(uuid,text,text[],text[],jsonb,boolean,jsonb)', '20261226T0900_5mwsfb_permiso_trimestre_pasado');
select public._restaurar_funcion('public.conta_impuesto_303_apuntes(uuid,integer,text)', '20261226T0900_5mwsfb_permiso_trimestre_pasado');
drop function if exists public._conta_traida_libros_permiso(uuid, date, text);
drop table if exists public.conta_erp10_traida_libros_permiso;
