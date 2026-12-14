-- supabase/vuelta-atras/20261214T1600_crm21_identidad.down.sql
--
-- CRM21 · Vuelta atrás de la 1600: fuera el trabajo de pg_cron, las funciones y las tablas nuevas. Las uniones, las
-- propuestas y los estados se pierden, pero el motor los vuelve a calcular igual en cuanto se aplique de nuevo: salen
-- de la copia de Bitrix24, de la unión de «Migrar Cegid» y de GoCardless, que no se tocan.
-- sin prueba con datos: solo quita lo que añade la 1600 (tablas, funciones y pg_cron nuevos), sin tocar ninguna fila de antes; probada a mano en la base local (bajar, volver a subir y la prueba de staging en verde), y el ensayo de producción la pasa entera en ROLLBACK.
do $$
begin
  if to_regclass('cron.job') is not null then
    perform cron.unschedule(jobid) from cron.job where jobname = 'conta-crm-identidad';
  end if;
end $$;
drop function if exists public._conta_crm_identidad_despertar();
drop function if exists public.conta_crm_identidad_resumen(uuid);
drop function if exists public.conta_crm_identidad_calcular(uuid);
drop table if exists public.conta_crm_identidad;
drop table if exists public.conta_crm_cliente_estado;
drop table if exists public.conta_crm_duplicado;
drop table if exists public.conta_crm_fuente;
drop function if exists public._conta_crm_nif_estado(text);
drop function if exists public._conta_crm_clave_nombre(text);
