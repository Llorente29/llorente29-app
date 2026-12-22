-- supabase/migrations/20261222T1600_ca48ee_prueba_de_dia_acabada.sql
--
-- La prueba de día del alta en bloque (1400) dura 100 minutos y caduca sola. Acabada, su cron ya no hace nada cada 3 minutos: se quita.
-- Se quedan las tablas, con lo medido, y las funciones: sin una prueba abierta, el alta corre solo de 00:00 a 02:45, como siempre.
-- Vuelta atrás: supabase/vuelta-atras/20261222T1600_ca48ee_prueba_de_dia_acabada.down.sql
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-alta-bloque-prueba-dia') then perform cron.unschedule('conta-alta-bloque-prueba-dia'); end if;
  end if;
end $$;
