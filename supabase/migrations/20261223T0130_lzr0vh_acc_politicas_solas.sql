-- supabase/migrations/20261223T0130_lzr0vh_acc_politicas_solas.sql
--
-- PERMISOS · LAS TABLAS NUEVAS RECIBEN SOLAS SU LÍMITE (Julio, 22/12: «Los permisos por perfil aún no están listos en el
-- servidor» al crear los usuarios que faltan).
--
-- Por qué pasaba: conta_acceso_guardar no da un perfil con límites mientras una tabla «propia» de Sumied esté sin su
-- política acc_limite (_acc_politicas_completas, 0200 del 11/12). Esa comprobación es buena y NO se toca. Lo que faltaba es
-- quien ponga la política a lo nuevo: varias tandas vuelven a clasificar (_acc_clasificar) y ponen la política solo a sus
-- tablas, así que las de las demás tandas quedan apuntadas y sin ella.
--
-- Qué hace: SOLO AÑADE un cron que cada diez minutos llama al procedimiento que ya existe, public._acc_politicas_poner():
-- tabla a tabla, una transacción cada una, lock_timeout de 300 ms, y salta la que esté ocupada. Si no falta ninguna, no hace
-- nada. Solo tablas de Sumied, nunca de Folvy. La política solo APRIETA, y solo a quien tiene un perfil con límites; para los
-- demás (_acc_libre) nada cambia.
--
-- Va en un cron y no aquí porque aquí serían cientos de cerrojos en una sola transacción.
-- Vuelta atrás: supabase/vuelta-atras/20261223T0130_lzr0vh_acc_politicas_solas.down.sql
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-acceso-politicas') then perform cron.unschedule('conta-acceso-politicas'); end if;
    perform cron.schedule('conta-acceso-politicas', '4-54/10 * * * *', $cron$call public._acc_politicas_poner()$cron$);
  end if;
end $$;
