-- supabase/vuelta-atras/20261213T0905_crm16_departamentos.down.sql
--
-- CRM16 · Vuelta atrás de la 0905: quita las funciones nuevas, la columna departamento_id de conta_crm_persona y las
-- dos tablas de departamentos. Las personas que se crearon al ponerles departamento o hacerlas responsables se quedan
-- (son personas del equipo de CRM15). La copia de Bitrix24 no se toca. Antes, el front tiene que dejar de leerlas
-- (la versión sin CRM16).
drop function if exists public.conta_crm_departamentos_empezar(uuid, text);
drop function if exists public.conta_crm_departamento_bitrix(uuid, text, uuid);
drop function if exists public.conta_crm_persona_departamento(uuid, text, uuid);
drop function if exists public.conta_crm_departamento_deshacer_borrar(uuid, uuid);
drop function if exists public.conta_crm_departamento_borrar(uuid, uuid, uuid);
drop function if exists public.conta_crm_departamento_guardar(uuid, uuid, jsonb);
drop function if exists public.conta_crm_persona_departamentos(uuid);
drop function if exists public.conta_crm_departamentos(uuid);
drop function if exists public._conta_crm_persona_de_clave(uuid, text);
alter table public.conta_crm_persona drop column if exists departamento_id;
drop table if exists public.conta_crm_departamento_bitrix;
drop table if exists public.conta_crm_departamento;
