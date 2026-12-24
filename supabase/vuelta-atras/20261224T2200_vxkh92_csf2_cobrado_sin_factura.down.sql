-- supabase/vuelta-atras/20261224T2200_vxkh92_csf2_cobrado_sin_factura.down.sql
-- CSF2 · vuelta atrás: fuera el cron, las tres funciones y las dos tablas añadidas (nada más se tocó).
-- sin prueba con datos: solo quita lo que añade la 2200 y no toca ninguna fila de otra tabla (pasada en local detrás de la prueba).
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') and exists (select 1 from cron.job where jobname = 'conta-cobrado-sin-factura') then
    perform cron.unschedule('conta-cobrado-sin-factura');
  end if;
end $$;
drop function if exists public.conta_cobrado_sin_factura_vigilar(date);
drop function if exists public.conta_cobrado_sin_factura(uuid);
drop function if exists public._conta_cobrado_sin_factura(uuid, date);
drop table if exists public.conta_cobrado_vigilancia_visto;
drop table if exists public.conta_cobrado_vigilancia_config;
