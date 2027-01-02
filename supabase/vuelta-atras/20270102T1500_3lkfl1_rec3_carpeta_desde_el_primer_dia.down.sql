-- supabase/vuelta-atras/20270102T1500_3lkfl1_rec3_carpeta_desde_el_primer_dia.down.sql
-- REC3 · deja conta_clientes_a_punto como en MIG1 y el aviso como en REC2. Las carpetas ya creadas en Drive y las que ya se leen, se quedan. Antes, hay que volver a la conta-drive-guardar anterior.
set local lock_timeout = '5s';
select public._restaurar_funcion('public.conta_clientes_a_punto(integer)', '20270102T1500_3lkfl1_rec3_carpeta_desde_el_primer_dia');
select public._restaurar_funcion('public._conta_recorrido_aviso(uuid)', '20270102T1500_3lkfl1_rec3_carpeta_desde_el_primer_dia');
drop function if exists public._conta_drive_activos_sin_carpeta(uuid, integer);
drop function if exists public._conta_drive_activo_mirado(uuid, uuid, text);
drop table if exists public.conta_drive_sin_carpeta;
alter table public.conta_cliente_a_punto drop column if exists antes_de_cegid;
alter table public.conta_drive_conexion drop column if exists carpetas_de_activos;
