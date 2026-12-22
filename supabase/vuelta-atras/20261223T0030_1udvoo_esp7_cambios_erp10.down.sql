-- supabase/vuelta-atras/20261223T0030_1udvoo_esp7_cambios_erp10.down.sql
-- ESP7 · Fuera el cron, las funciones y las tablas. Lo ya igualado se queda; con las tablas se va la copia de cómo estaba.
-- Antes, volver a publicar la función conta-erp10-traer-sola de la ESP6: la de la ESP7 llama a estas funciones y, sin ellas, cada pasada acaba en error.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-erp10-cambios-avisar') then perform cron.unschedule('conta-erp10-cambios-avisar'); end if;
  end if;
end $$;
drop function if exists public.conta_erp10_cambios_avisar();
drop function if exists public.conta_erp10_cambio_decidir(uuid, text, text, text);
drop function if exists public.conta_erp10_cambios_ver(uuid);
drop function if exists public.conta_erp10_cambios_poner(uuid, boolean, text);
drop function if exists public.conta_erp10_cambios_despertar(uuid, date, date);
drop function if exists public.conta_erp10_cambios_empresa(uuid);
drop function if exists public.conta_erp10_cambio_igualar(uuid, text, jsonb, text);
drop function if exists public.conta_erp10_cambio_no_ha_podido(uuid, text);
drop function if exists public._conta_erp10_cambio_copia(uuid);
drop function if exists public._conta_traida_sola_descasar(uuid, uuid);
drop function if exists public._conta_erp10_cambio_encadenar(uuid, bigint);
drop function if exists public.conta_erp10_cambios_pendientes(uuid, boolean);
drop function if exists public.conta_erp10_cambios_comparar(uuid, date, date, jsonb, text[]);
drop function if exists public._conta_erp10_cambio_por_que(uuid, uuid, boolean, boolean, date, date);
drop function if exists public._conta_erp10_cambio_fecha_cerrada(uuid, date);
drop table if exists public.conta_erp10_cambio_factura;
drop table if exists public.conta_erp10_cambio_hecho;
drop table if exists public.conta_erp10_cambio;
drop function if exists public._conta_erp10_cambios_vivas();
alter table public.conta_erp10_traida_sola drop column if exists igualar_cambios;
