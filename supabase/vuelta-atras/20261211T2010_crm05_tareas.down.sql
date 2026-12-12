-- supabase/vuelta-atras/20261211T2010_crm05_tareas.down.sql
--
-- CRM05 · Vuelta atrás de la 2010: quita el trabajo de pg_cron, las funciones, los disparadores y las tablas nuevas de
-- las tareas y los comentarios; devuelve las dos políticas de conta_crm_tarea a las de la 1830 y quita sus columnas
-- nuevas (y las dos de conta_crm_aviso). Las tareas y su historial en la ficha (1830) se quedan como estaban. Del
-- bucket «conta-crm» se quitan sus políticas, y el bucket si está vacío.

do $$
begin
  if to_regclass('cron.job') is not null and exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-crm-tareas') then perform cron.unschedule('conta-crm-tareas'); end if;
  end if;
end $$;

-- El bucket: fuera sus dos políticas (leen conta_crm_archivo, que se borra abajo) y, si está vacío, el bucket, con
-- storage.allow_delete_query solo en esta transacción (el disparador storage.protect_delete lo impide si no; el
-- precedente es la vuelta atrás de la S01, company-logos). Con archivos se queda, privado y sin políticas (nadie lo
-- lee), y se dice: los ficheros se borran con la API de storage, no con SQL. Vacío y sin borrar, PARA.
do $$
begin
  if to_regclass('storage.objects') is null then return; end if;
  drop policy if exists conta_crm_archivo_leer on storage.objects;
  drop policy if exists conta_crm_archivo_subir on storage.objects;
  if exists (select 1 from storage.objects where bucket_id = 'conta-crm') then
    raise notice 'CRM05 vuelta atrás: el bucket conta-crm tiene archivos y se queda (sin políticas). Se vacía con la API de storage.';
  else
    perform set_config('storage.allow_delete_query', 'true', true);
    delete from storage.buckets where id = 'conta-crm';
    perform set_config('storage.allow_delete_query', 'false', true);
    if exists (select 1 from storage.buckets where id = 'conta-crm') then
      raise exception 'CRM05 vuelta atrás: el bucket conta-crm, vacío, no se ha borrado.';
    end if;
  end if;
end $$;

-- Las políticas de la tarea, como en la 1830 (antes de que dejen de existir las funciones que usan).
drop policy if exists conta_crm_tarea_ver on public.conta_crm_tarea;
create policy conta_crm_tarea_ver on public.conta_crm_tarea for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]) and (
    (select public._conta_crm_mi_rol()) in ('administrador', 'lectura')
    or responsable_id is null or responsable_id = (select auth.uid())
    or ((select public._conta_crm_mi_rol()) = 'encargado' and equipo = (select public._conta_crm_mi_equipo()))));
drop policy if exists conta_crm_tarea_cambiar on public.conta_crm_tarea;
create policy conta_crm_tarea_cambiar on public.conta_crm_tarea for all to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]) and (
    (select public._conta_crm_mi_rol()) = 'administrador'
    or ((select public._conta_crm_mi_rol()) in ('encargado', 'empleado')
        and (responsable_id is null or responsable_id = (select auth.uid())
             or ((select public._conta_crm_mi_rol()) = 'encargado' and equipo = (select public._conta_crm_mi_equipo()))))))
  with check (account_id = any ((select public.current_user_account_ids())::uuid[]) and (
    (select public._conta_crm_mi_rol()) = 'administrador'
    or ((select public._conta_crm_mi_rol()) in ('encargado', 'empleado')
        and (responsable_id is null or responsable_id = (select auth.uid())
             or ((select public._conta_crm_mi_rol()) = 'encargado' and equipo = (select public._conta_crm_mi_equipo()))))));

drop trigger if exists conta_crm_tarea_b_estado on public.conta_crm_tarea;
drop trigger if exists conta_crm_tarea_c_despues on public.conta_crm_tarea;

drop function if exists public.conta_crm_tareas_repasar(integer);
drop function if exists public.conta_crm_reaccionar(uuid, text);
drop function if exists public.conta_crm_sin_leer(text, uuid[]);
drop function if exists public.conta_crm_marcar_leido(text, uuid);
drop function if exists public.conta_crm_notas_de_ficha(uuid, integer);
drop function if exists public.conta_crm_comentarios(text, uuid, timestamptz, integer);
drop function if exists public.conta_crm_tareas(uuid, text, jsonb, integer);
drop function if exists public.conta_crm_tarea_cronometro(uuid, text);
drop function if exists public.conta_crm_tarea_revisar(uuid, boolean, text);
drop function if exists public.conta_crm_tarea_plantillas_de_serie(uuid, text);
drop function if exists public.conta_crm_tarea_desde_plantilla(uuid, jsonb);
drop function if exists public.conta_crm_tarea_crear(uuid, jsonb);

drop table if exists public.conta_crm_archivo;
drop table if exists public.conta_crm_lectura;
drop table if exists public.conta_crm_comentario;
drop table if exists public.conta_crm_tarea_plantilla;
drop table if exists public.conta_crm_tarea_recordatorio;
drop table if exists public.conta_crm_tarea_tiempo;
drop table if exists public.conta_crm_tarea_dependencia;
drop table if exists public.conta_crm_tarea_punto;
drop table if exists public.conta_crm_tarea_persona;

drop function if exists public._conta_crm_archivo_antes();
drop function if exists public._conta_crm_comentario_despues();
drop function if exists public._conta_crm_comentario_antes();
drop function if exists public._conta_crm_tarea_hija_antes();
drop function if exists public._conta_crm_tarea_c_despues();
drop function if exists public._conta_crm_tarea_siguiente(public.conta_crm_tarea);
drop function if exists public._conta_crm_estado_texto(text);
drop function if exists public._conta_crm_tarea_b_estado();
drop function if exists public._conta_crm_cuenta_de(text, uuid);
drop function if exists public._conta_crm_veo(text, uuid);
drop function if exists public._conta_crm_tarea_permiso(uuid, boolean);
drop function if exists public._conta_crm_mis_tareas(boolean);
drop function if exists public._conta_crm_mis_papeles(uuid);
drop function if exists public._conta_crm_avisar(uuid, uuid, text, text, uuid, uuid);
drop function if exists public._conta_crm_persona_nombre(uuid, uuid);
drop function if exists public._conta_crm_tarea_estado(text, timestamptz, timestamptz);

drop index if exists public.conta_crm_tarea_padre_idx;
drop index if exists public.conta_crm_tarea_creada_por_idx;
drop index if exists public.conta_crm_tarea_conversacion_idx;
drop index if exists public.conta_crm_tarea_vence_idx;
-- Las tareas que nacieron como subtareas o repetidas se quedan como tareas sueltas.
alter table public.conta_crm_tarea
  drop column if exists estado, drop column if exists prioridad, drop column if exists empieza_at, drop column if exists padre_id,
  drop column if exists etiquetas, drop column if exists estimado_min, drop column if exists pide_aprobacion,
  drop column if exists aprobada_por, drop column if exists aprobada_at, drop column if exists plantilla_id,
  drop column if exists repetir, drop column if exists serie_id, drop column if exists conversacion_id,
  drop column if exists esperando_motivo, drop column if exists esperando_hasta, drop column if exists orden,
  drop column if exists vencida_avisada_at, drop column if exists cambiado_at;
alter table public.conta_crm_aviso drop column if exists objeto, drop column if exists objeto_id;

do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
