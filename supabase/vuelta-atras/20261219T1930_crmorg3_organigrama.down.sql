-- supabase/vuelta-atras/20261219T1930_crmorg3_organigrama.down.sql
--
-- CRMORG3 · Vuelta atrás del organigrama (PR 3): quita las cinco funciones nuevas. No toca filas: lo que se haya guardado en
-- conta_crm_persona_area y en conta_crm_departamento.area (columnas del PR 1) se queda.
-- sin prueba con datos: solo borra funciones nuevas. Probada a mano en la base local (aplicar, deshacer, volver a aplicar).
set local lock_timeout = '20s';
drop function if exists public.conta_crm_departamento_area(uuid, uuid, text);
drop function if exists public.conta_crm_persona_area_guardar(uuid, uuid, text, jsonb);
drop function if exists public.conta_crm_organigrama_persona(uuid, uuid);
drop function if exists public.conta_crm_organigrama(uuid);
drop function if exists public._conta_crm_jefe_de_area(uuid, text);
