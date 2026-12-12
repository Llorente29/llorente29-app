-- Vuelta atrás de 20261212T1805_cw8_crm_wa_inteligente: quita el número inteligente (disparadores, funciones, avisos,
-- columnas y tablas). Los mensajes y las conversaciones se quedan, con su responsable; lo que ya salió firmado,
-- firmado se queda.
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'conta-crm-canal-wa-avisos';
  end if;
end $$;
drop trigger if exists conta_crm_canal_mensaje_cw8_salida on public.conta_crm_canal_mensaje;
drop trigger if exists conta_crm_canal_mensaje_cw8_entrada on public.conta_crm_canal_mensaje;
drop trigger if exists conta_crm_canal_conversacion_cw8_contestada on public.conta_crm_canal_conversacion;
drop function if exists public.conta_crm_canal_wa_avisar();
drop function if exists public.conta_crm_conversacion_pasar(uuid, uuid, uuid, text);
drop function if exists public.conta_crm_canal_wa_inteligente_guardar(uuid, jsonb);
drop function if exists public.conta_crm_canal_wa_inteligente(uuid);
drop function if exists public._conta_crm_canal_wa_t_contestada();
drop function if exists public._conta_crm_canal_wa_t_entrada();
drop function if exists public._conta_crm_canal_wa_t_salida();
drop function if exists public._conta_crm_canal_wa_repartir(uuid, text);
drop function if exists public._conta_crm_canal_wa_auto(uuid, uuid, text);
drop function if exists public._conta_crm_canal_cola_elegir(uuid);
drop function if exists public._conta_crm_canal_plano(text);
drop function if exists public._conta_crm_canal_firma_de(uuid, uuid);
drop function if exists public._conta_crm_canal_wa_en_horario(jsonb, timestamptz);
alter table public.conta_crm_canal_conversacion drop column if exists escalada_at;
alter table public.conta_crm_canal_conversacion drop column if exists aviso_persona_at;
alter table public.conta_crm_canal_conversacion drop column if exists fuera_horario_at;
alter table public.conta_crm_canal_conversacion drop column if exists menu_at;
alter table public.conta_crm_canal_conversacion drop column if exists asignado_at;
alter table public.conta_crm_canal_conversacion drop column if exists asignado_motivo;
alter table public.conta_crm_canal_conversacion drop column if exists cola_id;
drop table if exists public.conta_crm_canal_wa_regla;
drop table if exists public.conta_crm_canal_cola_persona;
drop table if exists public.conta_crm_canal_cola;
drop table if exists public.conta_crm_canal_wa_ajuste;
