-- Vuelta atrás de CTL3: el reloj vuelve a cada 5 minutos y las tres funciones a como estaban. No se pierde ningún dato.
do $$
begin
  if to_regclass('cron.job') is not null and exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-drive-guardar') then perform cron.unschedule('conta-drive-guardar'); end if;
    perform cron.schedule('conta-drive-guardar', '*/5 * * * *', $cron$select public._conta_drive_guardar_despertar()$cron$);
  end if;
end $$;
select public._restaurar_funcion('public._conta_drive_guardar_tomar(uuid)', '20270102T1100_b8ucmc_ctl3_resumen_del_control');
select public._restaurar_funcion('public._conta_drive_guardar_despertar()', '20270102T1100_b8ucmc_ctl3_resumen_del_control');
select public._restaurar_funcion('public._conta_drive_control_reintentar(uuid, integer)', '20270102T1100_b8ucmc_ctl3_resumen_del_control');
drop function if exists public._conta_drive_hay_atraso();
drop function if exists public._conta_drive_control_resumen(uuid, timestamptz);
