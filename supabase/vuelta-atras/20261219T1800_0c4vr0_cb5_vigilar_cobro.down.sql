-- supabase/vuelta-atras/20261219T1800_0c4vr0_cb5_vigilar_cobro.down.sql
-- CB5 · vuelta atrás: fuera el cron, la función y las dos tablas añadidas (nada más se tocó).
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') and exists (select 1 from cron.job where jobname = 'conta-cobro-vigilar') then
    perform cron.unschedule('conta-cobro-vigilar');
  end if;
end $$;
drop function if exists public.conta_cobro_vigilar(date);
drop table if exists public.conta_cobro_vigilancia_foto;
drop table if exists public.conta_cobro_vigilancia_config;
