-- Vuelta atrás de la 20261226T2200 (TRR1). Se niega si el despacho ya tiene trabajos guardados.
do $$ begin
  if to_regclass('public.conta_crm_trabajo') is not null and exists (select 1 from public.conta_crm_trabajo) then
    raise exception 'TRR1: ya hay trabajos que se repiten guardados. Quitar las tablas los borraría: se para.';
  end if;
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-crm-trabajo') then perform cron.unschedule('conta-crm-trabajo'); end if;
  end if;
end $$;
drop trigger if exists conta_crm_cliente_modelo_periodo_trabajo on public.conta_crm_cliente_modelo_periodo;
drop function if exists public._conta_crm_trabajo_t_presentada();
drop function if exists public.conta_crm_trabajo_pasar();
drop function if exists public.conta_crm_trabajo_cliente(uuid,uuid,uuid,boolean);
drop function if exists public.conta_crm_trabajo_modo(uuid,uuid,text);
drop function if exists public.conta_crm_trabajo_guardar(uuid,uuid,jsonb);
drop function if exists public.conta_crm_trabajos(uuid,integer);
drop function if exists public.conta_crm_trabajo_deshacer(uuid,uuid);
drop function if exists public.conta_crm_trabajo_crear(uuid,uuid,jsonb);
drop function if exists public._conta_crm_trabajo_avisar(uuid,uuid,uuid);
drop function if exists public._conta_crm_trabajo_hacer(uuid,uuid,jsonb,uuid,uuid);
drop function if exists public._conta_crm_trabajo_lista(uuid,integer,uuid);
drop function if exists public._conta_crm_trabajo_habil(date,integer,text[]);
drop function if exists public._conta_crm_trabajo_puedo(uuid);
drop table if exists public.conta_crm_trabajo_fuera;
drop table if exists public.conta_crm_trabajo_tarea;
drop table if exists public.conta_crm_trabajo;
