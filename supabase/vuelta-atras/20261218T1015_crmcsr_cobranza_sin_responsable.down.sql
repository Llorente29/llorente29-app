-- supabase/vuelta-atras/20261218T1015_crmcsr_cobranza_sin_responsable.down.sql
--
-- CRMCSR · Vuelta atrás de la 1015: devuelve conta_crm_cobranza_generar y conta_crm_cobranza_lista a las de la 0030 (del
-- respaldo, byte a byte), quita las tres funciones nuevas y la columna sin_responsable. Antes BORRA las filas
-- «sin responsable» de conta_crm_cobranza_mes (solo marcas del CRM): sus tareas se quedan en Tareas como tareas normales,
-- sin su lista. Los cobros (cuenta A) no se tocaron nunca.
-- sin prueba con datos: lo que quita lo añadió la 1015.
set local lock_timeout = '20s';
select public._restaurar_funcion('public.conta_crm_cobranza_generar(uuid,text)', '20261218T1015_crmcsr_cobranza_sin_responsable');
select public._restaurar_funcion('public.conta_crm_cobranza_lista(uuid)', '20261218T1015_crmcsr_cobranza_sin_responsable');
delete from public.conta_crm_cobranza_mes where sin_responsable;
alter table public.conta_crm_cobranza_mes drop column if exists sin_responsable;
drop function if exists public._conta_crm_cobranza_sin_resp_deudores(uuid);
drop function if exists public._conta_crm_cobranza_sin_resp_candidatos(uuid);
drop function if exists public._conta_crm_cobranza_admin(uuid);
