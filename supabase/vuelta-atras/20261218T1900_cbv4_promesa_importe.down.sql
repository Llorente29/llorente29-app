-- supabase/vuelta-atras/20261218T1900_cbv4_promesa_importe.down.sql
--
-- CBV4 · Vuelta atrás de la 1900: devuelve conta_crm_cobranza_gestiones a la de la 1030 (del respaldo, byte a byte) y quita la
-- restricción del importe. Las columnas y conta_crm_cobranza_promesa_guardar las quita la vuelta atrás de la 1830. Los cobros
-- (cuenta A) no se tocaron.
set local lock_timeout = '20s';
select public._restaurar_funcion('public.conta_crm_cobranza_gestiones(uuid)', '20261218T1900_cbv4_promesa_importe');
alter table public.conta_crm_cobranza_gestion drop constraint if exists conta_crm_cobranza_gestion_importe_ck;
