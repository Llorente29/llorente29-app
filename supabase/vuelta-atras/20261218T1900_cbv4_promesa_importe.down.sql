-- supabase/vuelta-atras/20261218T1900_cbv4_promesa_importe.down.sql
--
-- CBV4 · Vuelta atrás de la 1900: devuelve conta_crm_cobranza_gestiones a la de la 1030 (del respaldo, byte a byte), quita
-- conta_crm_cobranza_promesa_guardar y las dos columnas nuevas. Se pierden los importes prometidos y la marca de «incumplida»
-- (solo marcas del CRM; las tareas creadas se quedan: son tareas normales). Los cobros (cuenta A) no se tocaron.
set local lock_timeout = '20s';
drop function if exists public.conta_crm_cobranza_promesa_guardar(uuid, uuid, date, bigint, text);
select public._restaurar_funcion('public.conta_crm_cobranza_gestiones(uuid)', '20261218T1900_cbv4_promesa_importe');
drop index if exists public.conta_crm_cobranza_gestion_incumplida_idx;
alter table public.conta_crm_cobranza_gestion drop constraint if exists conta_crm_cobranza_gestion_importe_ck;
alter table public.conta_crm_cobranza_gestion drop column if exists tarea_incumplida_id;
alter table public.conta_crm_cobranza_gestion drop column if exists importe_prometido_cent;
