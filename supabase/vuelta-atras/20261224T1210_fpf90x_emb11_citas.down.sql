-- supabase/vuelta-atras/20261224T1210_fpf90x_emb11_citas.down.sql
-- Vuelta atrás de EMB11. Se niega si ya hay citas o agendas: se perderían.
do $$ begin
  if to_regclass('public.conta_crm_cita') is not null then
    if exists (select 1 from public.conta_crm_cita) then raise exception 'EMB11 vuelta atrás: hay citas puestas. Hay que mirarlas a mano antes.'; end if;
  end if;
  if to_regclass('public.conta_crm_agenda') is not null then
    if exists (select 1 from public.conta_crm_agenda where archivado_at is null) then raise exception 'EMB11 vuelta atrás: hay agendas hechas. Hay que mirarlas a mano antes.'; end if;
  end if;
  if to_regclass('cron.job') is not null and exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-crm-citas') then perform cron.unschedule('conta-crm-citas'); end if;
  end if;
end $$;
drop function if exists public.conta_crm_citas_minuto();
drop function if exists public.conta_crm_calendario_citas(text);
drop function if exists public.conta_crm_calendario_leido(uuid, uuid, text, jsonb, text);
drop function if exists public.conta_crm_calendario_por_leer(int);
drop function if exists public.conta_crm_calendario_mio(uuid, jsonb);
drop function if exists public.conta_crm_cita_cambiar(text, timestamptz);
drop function if exists public.conta_crm_cita_reservar(text, timestamptz, jsonb, boolean, text);
drop function if exists public.conta_crm_cita_ver(text, text);
drop function if exists public.conta_crm_cita_guardar(uuid, jsonb);
drop function if exists public.conta_crm_citas(uuid, timestamptz, timestamptz);
drop function if exists public._emb11_anular(uuid, text);
drop function if exists public._emb11_poner(public.conta_crm_cita);
drop function if exists public._emb11_escribir(uuid, text);
drop function if exists public._emb11_donde(text, text, text);
drop function if exists public._emb11_dia(uuid, timestamptz);
drop function if exists public.conta_crm_agenda_guardar(uuid, jsonb);
drop function if exists public.conta_crm_agendas(uuid);
drop function if exists public._emb11_huecos(uuid, uuid, timestamptz);
drop function if exists public._emb11_libre(uuid, uuid, timestamptz, timestamptz, int, uuid);
drop table if exists public.conta_crm_ocupado;
drop table if exists public.conta_crm_calendario;
drop table if exists public.conta_crm_cita;
drop table if exists public.conta_crm_agenda;
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
