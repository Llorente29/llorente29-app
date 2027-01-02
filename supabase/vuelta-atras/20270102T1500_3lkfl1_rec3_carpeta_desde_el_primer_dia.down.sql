-- supabase/vuelta-atras/20270102T1500_3lkfl1_rec3_carpeta_desde_el_primer_dia.down.sql
-- REC3 · quita el reloj y las funciones nuevas, y deja el aviso como en REC2. Las carpetas ya creadas en Drive y las que ya se leen, se quedan. Antes, hay que volver a la conta-drive-guardar anterior.
set local lock_timeout = '5s';
do $$
begin
  if to_regclass('cron.job') is not null then
    if exists (select 1 from cron.job where jobname = 'conta-activos-a-punto') then perform cron.unschedule('conta-activos-a-punto'); end if;
  end if;
end $$;
drop function if exists public._conta_activos_a_punto(integer);
select public._restaurar_funcion('public._conta_recorrido_aviso(uuid)', '20270102T1500_3lkfl1_rec3_carpeta_desde_el_primer_dia');
drop function if exists public._conta_drive_activos_sin_carpeta(uuid, integer);
drop function if exists public._conta_drive_activo_mirado(uuid, uuid, text);
drop table if exists public.conta_drive_sin_carpeta;
alter table public.conta_cliente_a_punto drop column if exists antes_de_cegid;
alter table public.conta_drive_conexion drop column if exists carpetas_de_activos;
