-- supabase/vuelta-atras/20261220T0230_bp84de_cuo3_vigilar_cuotas.down.sql
-- CUO3 · vuelta atrás: fuera el cron, las funciones, las dos tablas añadidas (nada más se tocó).
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-cuotas-vigilar') then perform cron.unschedule('conta-cuotas-vigilar'); end if;
  end if;
end $$;
drop function if exists public.conta_cuotas_vigilar_despertar(date);
drop function if exists public.conta_cuotas_vigilar_guardar(uuid, text, date, jsonb, jsonb, boolean, jsonb);
drop function if exists public.conta_cuotas_vigilar_fallo(uuid, text, date, text);
drop function if exists public.conta_pantalla_clientes_servicio(uuid);
drop table if exists public.conta_cuota_vigilancia_foto;
drop table if exists public.conta_cuota_vigilancia_hasta;
