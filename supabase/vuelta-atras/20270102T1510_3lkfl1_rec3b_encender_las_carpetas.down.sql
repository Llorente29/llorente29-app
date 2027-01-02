-- supabase/vuelta-atras/20270102T1510_3lkfl1_rec3b_encender_las_carpetas.down.sql
-- REC3b · apaga la carpeta de los activos. Las ya creadas en Drive se quedan.
set local lock_timeout = '5s';
update public.conta_drive_conexion set carpetas_de_activos = false where carpetas_de_activos;
