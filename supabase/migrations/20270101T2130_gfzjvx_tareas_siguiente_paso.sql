-- supabase/migrations/20270101T2130_gfzjvx_tareas_siguiente_paso.sql
--
-- TAR6 · EL SIGUIENTE PASO DE CADA TAREA, EN LA LISTA · Julio, 01/01/2027, al aprobar la imagen nueva de «Tareas»: cada fila dice qué toca
-- ahora. Es el primer paso sin hacer, con el mismo orden que la ficha (siguientePaso, en tareas/modelo.ts): las fases por su primer paso y,
-- dentro de cada una, por orden.
--
--   conta_crm_tareas_siguiente_paso(cuenta)   nueva, solo lee: { <tarea>: «texto del paso» }, en un solo JSON (la API corta las listas en 1.000).
--
-- SECURITY DEFINER, con las mismas reglas que ya tienen las tareas y sus pasos (cuenta, límites del acceso y _conta_crm_tarea_permiso), pero
-- preguntadas UNA vez por tarea: con la RLS se preguntan por cada paso y, medido en producción, eran 3,6 segundos.
-- SOLO AÑADE. No toca conta_crm_tareas ni ninguna tabla.
-- Vuelta atrás: supabase/vuelta-atras/20270101T2130_gfzjvx_tareas_siguiente_paso.down.sql
create or replace function public.conta_crm_tareas_siguiente_paso(p_cuenta uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  with con_algo as materialized (
    select t.id
      from public.conta_crm_tarea t
     where auth.uid() is not null
       and p_cuenta = any ((select public.current_user_account_ids())::uuid[])
       and ((select public._acc_libre()) or ((select public._acc_lee_tabla('conta_crm_tarea')) and (select public._acc_lee_tabla('conta_crm_tarea_punto'))))
       and t.account_id = p_cuenta and t.hecha_at is null and t.archivado_at is null
       and exists (select 1 from public.conta_crm_tarea_punto p where p.tarea_id = t.id and p.hecho_at is null)
  ), visibles as materialized (
    select c.id from con_algo c where public._conta_crm_tarea_permiso(c.id, false)
  ), pasos as (
    select p.id, p.tarea_id, p.lista, p.orden, p.texto, p.hecho_at, min(p.orden) over (partition by p.tarea_id, p.lista) as fase
      from visibles v join public.conta_crm_tarea_punto p on p.tarea_id = v.id and p.account_id = p_cuenta
  ), siguiente as (
    select distinct on (tarea_id) tarea_id, texto from pasos where hecho_at is null order by tarea_id, fase, lista, orden, id
  )
  select coalesce(jsonb_object_agg(tarea_id, texto), '{}'::jsonb) from siguiente
$$;
comment on function public.conta_crm_tareas_siguiente_paso(uuid) is
  'TAR6 · El primer paso sin hacer de cada tarea abierta, por fases y orden. Solo lee; solo las tareas que puede ver quien llama.';
revoke all on function public.conta_crm_tareas_siguiente_paso(uuid) from public, anon;
grant execute on function public.conta_crm_tareas_siguiente_paso(uuid) to authenticated, service_role;
