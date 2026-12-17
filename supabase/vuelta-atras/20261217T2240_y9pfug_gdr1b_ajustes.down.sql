-- supabase/vuelta-atras/20261217T2240_y9pfug_gdr1b_ajustes.down.sql
-- GDR1b · La vuelta atrás: las dos funciones vuelven a las de GDR1 (del respaldo) y se quita el índice único.
select public._restaurar_funcion('public.conta_drive_guardar(uuid,uuid,text,text,text,text,text)', '20261217T2240_y9pfug_gdr1b_ajustes');
select public._restaurar_funcion('public.conta_drive_conexion_ajustar(uuid,text,text,boolean,text)', '20261217T2240_y9pfug_gdr1b_ajustes');
drop index if exists public.conta_drive_cliente_carpeta_unica;
