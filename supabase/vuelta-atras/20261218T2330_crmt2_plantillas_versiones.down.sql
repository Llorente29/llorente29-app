-- supabase/vuelta-atras/20261218T2330_crmt2_plantillas_versiones.down.sql
--
-- T2 · Vuelta atrás de las versiones de plantillas: fuera las funciones nuevas. La tabla conta_crm_plantilla_version,
-- sus filas y las columnas nuevas de conta_crm_tarea_plantilla y conta_crm_tarea se QUEDAN (admiten nulo; quitarlas
-- borraría qué versión lanzó cada tarea). conta_crm_tarea_desde_plantilla no se tocó y no se toca.
-- sin prueba con datos: solo quita lo nuevo; el ensayo de la vuelta atrás la pasa y compara las cuentas.
set local lock_timeout = '20s';
drop function if exists public.conta_crm_tarea_lanzar(uuid, uuid, jsonb);
drop function if exists public.conta_crm_plantilla_pasar(uuid, uuid, boolean);
drop function if exists public.conta_crm_plantilla_publicar(uuid, text, uuid, text);
drop function if exists public.conta_crm_plantilla_estado(uuid, text, uuid);
drop function if exists public._conta_crm_plantilla_puedo(uuid);
drop function if exists public._conta_crm_tarea_suplente(uuid, uuid, date);
drop function if exists public._conta_crm_plantilla_vence(jsonb, integer, jsonb);
drop function if exists public._conta_crm_habiles_en(date, integer, text[]);
drop function if exists public._conta_crm_ancla_valida(jsonb);
drop function if exists public._conta_crm_tarea_plantilla_contenido(uuid, uuid);
