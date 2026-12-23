-- supabase/vuelta-atras/20261223T0130_lzr0vh_acc_politicas_solas.down.sql
--
-- Quita el cron. Las políticas acc_limite ya puestas se quedan: quitarlas abriría tablas a quien tiene un perfil con límites.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-acceso-politicas') then perform cron.unschedule('conta-acceso-politicas'); end if;
  end if;
end $$;
