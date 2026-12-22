-- supabase/vuelta-atras/20261223T1000_z4r10c_347_lo_traido_con_su_nif.down.sql
-- 347 · La vuelta atrás: la función como la dejó la ANU1c (20261219T0120), de su respaldo, y fuera la nueva.
select public._restaurar_funcion('public.conta_libro_apuntes_347(uuid,integer)', '20261223T1000_z4r10c_347_lo_traido_con_su_nif');
drop function if exists public._conta_347_nif(text, text);
