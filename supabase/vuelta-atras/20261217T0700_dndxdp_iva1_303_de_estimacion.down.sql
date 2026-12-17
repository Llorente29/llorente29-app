-- Vuelta atrás del IVA1: el 303 vuelve a leer solo el libro de IVA. Las dos funciones cambiadas, restauradas del respaldo
-- byte a byte; después, fuera las dos nuevas (ya nadie las llama). Los 303 calculados con los libros cambian al recalcular.
select public._restaurar_funcion('public.conta_impuesto_303_calcular(uuid,integer,text)', '20261217T0700_dndxdp_iva1_303_de_estimacion');
select public._restaurar_funcion('public.conta_impuesto_303_desde_libro(uuid,integer,text)', '20261217T0700_dndxdp_iva1_303_de_estimacion');
drop function if exists public.conta_impuesto_303_apuntes(uuid, integer, text);
drop function if exists public._conta_303_estimacion(uuid);
