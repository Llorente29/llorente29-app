-- supabase/vuelta-atras/20261218T2330_crmt2_plantillas_versiones.down.sql
--
-- T2 · Vuelta atrás de las versiones de plantillas: deja la base como estaba. Fuera las funciones nuevas, el índice, las
-- columnas nuevas de conta_crm_tarea y conta_crm_tarea_plantilla y la tabla conta_crm_plantilla_version (con las versiones
-- publicadas: las tareas ya creadas siguen siendo tareas normales). conta_crm_tarea_desde_plantilla no se tocó.
-- sin prueba con datos: solo quita lo nuevo; el ensayo de la vuelta atrás la pasa y compara las cuentas.
set local lock_timeout = '20s';
-- Los cerrojos, de una vez y en orden, antes de nada: borrar la tabla y las claves ajenas toca accounts y
-- conta_crm_departamento (40P01 en staging, 19/12, sin ellos delante).
lock table public.accounts in share row exclusive mode;
lock table public.conta_crm_departamento in share row exclusive mode;
lock table public.conta_crm_tarea_plantilla, public.conta_crm_tarea in share row exclusive mode;
lock table public.conta_crm_plantilla_version in access exclusive mode;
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
drop index if exists public.conta_crm_tarea_plantilla_abierta;
alter table public.conta_crm_tarea
  drop column if exists plantilla_version_id,
  drop column if exists vence_regla,
  drop column if exists responsable_motivo;
alter table public.conta_crm_tarea_plantilla
  drop column if exists area,
  drop column if exists departamento_id,
  drop column if exists ancla,
  drop column if exists repetir,
  drop column if exists variables,
  drop column if exists version_actual,
  drop column if exists actualizado_at,
  drop column if exists actualizado_por;
drop table if exists public.conta_crm_plantilla_version;
