-- supabase/migrations/20261218T1900_cbv4_promesa_importe.sql
-- cambia: public.conta_crm_cobranza_gestion · prueba: supabase/staging/sql/20261218_cbv4_promesa_seguimiento_prueba.sql
-- cambia: public.conta_crm_cobranza_gestiones · prueba: supabase/staging/sql/20261218_cbv4_promesa_seguimiento_prueba.sql
--
-- CBV4 · Cobranza viva, entrega 4 (2 de 3): lo que CAMBIA en caliente. Va DESPUÉS de la 1830 (que añade las columnas y
-- conta_crm_cobranza_promesa_guardar).
--   · CAMBIA conta_crm_cobranza_gestion con una restricción: solo una promesa lleva importe, y mayor que cero (las filas que
--     hay, ninguna lo lleva: la 1830 añadió la columna vacía).
--   · CAMBIA conta_crm_cobranza_gestiones (misma firma): devuelve también el importe y la tarea de incumplida. SOLO LEE. La de
--     antes se guarda (_respaldar_funcion) y la vuelta atrás la restaura byte a byte.
-- Nada de la cuenta A (cobros, recobro, facturación) ni del camino del pedido. No sale nada a clientes.
-- Vuelta atrás: supabase/vuelta-atras/20261218T1900_cbv4_promesa_importe.down.sql
set local lock_timeout = '20s';

alter table public.conta_crm_cobranza_gestion drop constraint if exists conta_crm_cobranza_gestion_importe_ck;
alter table public.conta_crm_cobranza_gestion add constraint conta_crm_cobranza_gestion_importe_ck
  check (importe_prometido_cent is null or (tipo = 'promesa' and importe_prometido_cent > 0));
select public._respaldar_funcion('public.conta_crm_cobranza_gestiones(uuid)', '20261218T1900_cbv4_promesa_importe');

create or replace function public.conta_crm_cobranza_gestiones(p_tarea uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare m public.conta_crm_cobranza_mes;
begin
  select * into m from public.conta_crm_cobranza_mes where tarea_id = p_tarea;
  if m.id is null then
    raise exception 'Esa tarea no es de cobranza.' using errcode = 'P0002';
  end if;
  if not (m.account_id = any (public.current_user_account_ids()::uuid[])) or not public._conta_crm_tarea_permiso(p_tarea, false) then
    raise exception 'No puedes ver esta tarea.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', g.id, 'party_id', g.party_id, 'tipo', g.tipo, 'fecha_promesa', g.fecha_promesa, 'nota', g.nota,
             'importe_prometido_cent', g.importe_prometido_cent, 'tarea_incumplida_id', g.tarea_incumplida_id,
             'at', g.creado_at,
             'autor', (select coalesce(nullif(btrim(pr.display_name), ''), 'Sin nombre') from public.user_profiles pr
                        where pr.user_id = g.creado_por and pr.account_id = g.account_id limit 1),
             'archivo', (select jsonb_build_object('id', a.id, 'nombre', a.nombre, 'ruta', a.ruta)
                           from public.conta_crm_archivo a where a.id = g.archivo_id and a.borrado_at is null))
           order by g.creado_at desc)
      from public.conta_crm_cobranza_gestion g where g.tarea_id = p_tarea and g.account_id = m.account_id), '[]'::jsonb);
end $$;

revoke all on function public.conta_crm_cobranza_gestiones(uuid) from public, anon;
grant execute on function public.conta_crm_cobranza_gestiones(uuid) to authenticated, service_role;
