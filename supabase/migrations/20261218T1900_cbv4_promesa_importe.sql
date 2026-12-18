-- supabase/migrations/20261218T1900_cbv4_promesa_importe.sql
-- cambia: public.conta_crm_cobranza_gestion · prueba: supabase/staging/sql/20261218_cbv4_promesa_seguimiento_prueba.sql
-- cambia: public.conta_crm_cobranza_gestiones · prueba: supabase/staging/sql/20261218_cbv4_promesa_seguimiento_prueba.sql
--
-- CBV4 · Cobranza viva, entrega 4 (1 de 2): el IMPORTE de la promesa de pago. Va DESPUÉS de la 1401 (CBV3).
--   · AÑADE a conta_crm_cobranza_gestion: importe_prometido_cent (céntimos; vacío = «lo que debe») y tarea_incumplida_id (la
--     tarea de «promesa incumplida» que creó el día siguiente la 1901; marca de que esa promesa ya se avisó), con su restricción
--     (solo una promesa lleva importe, y mayor que cero). Ninguna fila cambia.
--   · AÑADE conta_crm_cobranza_promesa_guardar(tarea, cliente, fecha, importe, nota): apunta una promesa CON importe. Llama a
--     conta_crm_cobranza_gestion_guardar (que no cambia: mismas comprobaciones de cuenta, permiso de cambiar la tarea y
--     cliente de la cuenta, 42501) y le pone el importe. NO se amplía esa función con un parámetro: sería DROP + CREATE (regla 2)
--     de una RPC que lee el front por su nombre (antes-de-subir paso 4, W01): el front publicado se rompería entre la base y
--     la fusión. La de antes sigue valiendo para quien no mande importe (vacío = lo que debe).
--   · CAMBIA conta_crm_cobranza_gestiones (misma firma): devuelve también el importe y la tarea de incumplida. SOLO LEE. La de
--     antes se guarda (_respaldar_funcion) y la vuelta atrás la restaura byte a byte.
-- Nada de la cuenta A (cobros, recobro, facturación) ni del camino del pedido. No sale nada a clientes.
-- Vuelta atrás: supabase/vuelta-atras/20261218T1900_cbv4_promesa_importe.down.sql
set local lock_timeout = '20s';

alter table public.conta_crm_cobranza_gestion add column if not exists importe_prometido_cent bigint;
alter table public.conta_crm_cobranza_gestion add column if not exists tarea_incumplida_id uuid references public.conta_crm_tarea(id) on delete set null;
alter table public.conta_crm_cobranza_gestion drop constraint if exists conta_crm_cobranza_gestion_importe_ck;
alter table public.conta_crm_cobranza_gestion add constraint conta_crm_cobranza_gestion_importe_ck
  check (importe_prometido_cent is null or (tipo = 'promesa' and importe_prometido_cent > 0));
create index if not exists conta_crm_cobranza_gestion_incumplida_idx on public.conta_crm_cobranza_gestion (tarea_incumplida_id) where tarea_incumplida_id is not null;
comment on column public.conta_crm_cobranza_gestion.importe_prometido_cent is 'CBV4 · Lo que prometió pagar, en céntimos. Vacío: lo que debía al apuntarla.';
comment on column public.conta_crm_cobranza_gestion.tarea_incumplida_id is 'CBV4 · La tarea «Promesa incumplida» creada al día siguiente de la fecha. Con ella puesta, esa promesa no vuelve a avisar.';

select public._respaldar_funcion('public.conta_crm_cobranza_gestiones(uuid)', '20261218T1900_cbv4_promesa_importe');

create or replace function public.conta_crm_cobranza_promesa_guardar(
  p_tarea uuid, p_party uuid, p_fecha date, p_importe_cent bigint default null, p_nota text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r jsonb;
begin
  if p_importe_cent is not null and (p_importe_cent <= 0 or p_importe_cent > 100000000000) then
    raise exception 'El importe prometido es mayor que cero.' using errcode = '22023';
  end if;
  -- Las comprobaciones (cuenta, permiso, cliente de la cuenta, fecha de hoy en adelante) son las de siempre.
  r := public.conta_crm_cobranza_gestion_guardar(p_tarea, p_party, 'promesa', p_fecha, null, p_nota);
  update public.conta_crm_cobranza_gestion set importe_prometido_cent = p_importe_cent where id = (r ->> 'id')::uuid;
  return r || jsonb_build_object('importe_prometido_cent', p_importe_cent);
end $$;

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

revoke all on function public.conta_crm_cobranza_promesa_guardar(uuid, uuid, date, bigint, text) from public, anon;
grant execute on function public.conta_crm_cobranza_promesa_guardar(uuid, uuid, date, bigint, text) to authenticated, service_role;
revoke all on function public.conta_crm_cobranza_gestiones(uuid) from public, anon;
grant execute on function public.conta_crm_cobranza_gestiones(uuid) to authenticated, service_role;
