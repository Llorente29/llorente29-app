-- supabase/vuelta-atras/20261218T2100_nckrhm_gdr1d_alarma.down.sql
-- GDR1d · La vuelta atrás: se quita el reloj y la función de vigilancia.
do $$ begin
  if to_regclass('cron.job') is not null and exists (select 1 from cron.job where jobname = 'conta-drive-guardar-vigia') then
    perform cron.unschedule('conta-drive-guardar-vigia');
  end if;
end $$;
drop function if exists public._conta_drive_guardar_vigia();
