-- supabase/vuelta-atras/20261218T2015_nckrhm_gdr1c_atasco.down.sql
-- GDR1c · La vuelta atrás: la función vuelve a la de GDR1 (del respaldo) y se quita la nueva.
select public._restaurar_funcion('public._conta_drive_guardado_apuntar(jsonb)', '20261218T2015_nckrhm_gdr1c_atasco');
drop function if exists public._conta_drive_mensaje_devolver_intento(uuid);
-- OJO: la vuelta atrás va JUNTO con revertir la edge conta-drive-guardar (la edge nueva llama a la función que se borra aquí).
