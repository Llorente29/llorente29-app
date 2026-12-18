-- supabase/migrations/20261218T1830_cbv4_promesa_anade.sql
--
-- CBV4 · Cobranza viva, entrega 4 (1 de 3): lo que SOLO AÑADE. Va DESPUÉS de la 1401 (CBV3) y ANTES de la 1900.
--   · AÑADE a conta_crm_cobranza_gestion dos columnas nulas: importe_prometido_cent (céntimos; vacío = «lo que debe») y
--     tarea_incumplida_id (la tarea de «promesa incumplida» que creará la 1901; marca de que esa promesa ya se avisó), con
--     su índice y sus comentarios. Ninguna fila cambia.
--   · AÑADE conta_crm_cobranza_promesa_guardar(tarea, cliente, fecha, importe, nota): apunta una promesa CON importe. Llama a
--     conta_crm_cobranza_gestion_guardar (que no cambia: mismas comprobaciones de cuenta, permiso de cambiar la tarea y
--     cliente de la cuenta, 42501) y le pone el importe. NO se amplía esa función con un parámetro: sería DROP + CREATE (regla 2)
--     de una RPC que lee el front por su nombre (antes-de-subir paso 4, W01).
-- La restricción del importe (solo una promesa lleva importe, mayor que cero) va en la 1900: aquí no se toca ninguna restricción.
-- Nada de la cuenta A (cobros, recobro, facturación) ni del camino del pedido. No sale nada a clientes.
-- Vuelta atrás: supabase/vuelta-atras/20261218T1830_cbv4_promesa_anade.down.sql
set local lock_timeout = '20s';

alter table public.conta_crm_cobranza_gestion add column if not exists importe_prometido_cent bigint;
alter table public.conta_crm_cobranza_gestion add column if not exists tarea_incumplida_id uuid references public.conta_crm_tarea(id) on delete set null;
create index if not exists conta_crm_cobranza_gestion_incumplida_idx on public.conta_crm_cobranza_gestion (tarea_incumplida_id) where tarea_incumplida_id is not null;
comment on column public.conta_crm_cobranza_gestion.importe_prometido_cent is 'CBV4 · Lo que prometió pagar, en céntimos. Vacío: lo que debía al apuntarla.';
comment on column public.conta_crm_cobranza_gestion.tarea_incumplida_id is 'CBV4 · La tarea «Promesa incumplida» creada al día siguiente de la fecha. Con ella puesta, esa promesa no vuelve a avisar.';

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

revoke all on function public.conta_crm_cobranza_promesa_guardar(uuid, uuid, date, bigint, text) from public, anon;
grant execute on function public.conta_crm_cobranza_promesa_guardar(uuid, uuid, date, bigint, text) to authenticated, service_role;
