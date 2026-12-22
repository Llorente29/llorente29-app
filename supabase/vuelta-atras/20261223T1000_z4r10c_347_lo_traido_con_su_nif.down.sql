-- supabase/vuelta-atras/20261223T1000_z4r10c_347_lo_traido_con_su_nif.down.sql
-- 347 · La vuelta atrás: las dos funciones como las dejó la ANU1c (20261219T0120), de su respaldo, y fuera las nuevas.
select public._restaurar_funcion('public.conta_impuesto_347_calcular(uuid,integer)', '20261223T1000_z4r10c_347_lo_traido_con_su_nif');
select public._restaurar_funcion('public.conta_libro_apuntes_347(uuid,integer)', '20261223T1000_z4r10c_347_lo_traido_con_su_nif');
drop function if exists public._conta_347_nif(text, text);
drop function if exists public._conta_347_nif_limpio(text);
