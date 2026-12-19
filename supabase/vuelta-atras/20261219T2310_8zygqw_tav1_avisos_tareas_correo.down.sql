-- Vuelta atrás de TAV1: quita el cron, las funciones y las tres tablas (solo hay cola de correos y preferencias; nada de tareas ni de cobro).
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') and exists (select 1 from cron.job where jobname = 'conta-crm-correo') then
    perform cron.unschedule('conta-crm-correo');
  end if;
end $$;
drop function if exists public.conta_crm_correo_ciclo(timestamptz);
drop function if exists public._conta_crm_correo_despertar();
drop function if exists public._conta_crm_correo_poner(uuid, uuid, text, text, text, text);
drop function if exists public._conta_crm_correo_resumen_de(uuid, uuid, date, int);
drop function if exists public.conta_crm_correo_reclamar(int);
drop function if exists public.conta_crm_correo_resultado(bigint, boolean, text);
drop function if exists public.conta_crm_correo_ajuste_leer(uuid);
drop function if exists public.conta_crm_correo_ajuste_guardar(uuid, jsonb);
drop function if exists public.conta_crm_correo_pref_guardar(uuid, boolean, boolean);
drop table if exists public.conta_crm_correo_cola;
drop table if exists public.conta_crm_correo_pref;
drop table if exists public.conta_crm_correo_ajuste;
