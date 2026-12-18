-- supabase/migrations/20261218T1030_cbv2_cobranza_gestion.sql
--
-- CBV2 · Cobranza viva, entrega 2: la GESTIÓN de cada cliente de la lista. En el menú «⋯» de cada fila se apunta una
-- promesa de pago (con fecha), una llamada o gestión, un justificante de pago subido (imagen o PDF, «pendiente de banco») o
-- «confirmar cobro». Todo es una MARCA DE GESTIÓN del CRM: confirmar NO apunta ningún cobro ni toca Recibos y cobros.
--
-- SOLO AÑADE (una tabla y tres funciones nuevas; se puede pasar dos veces). No cambia ninguna fila ni ninguna función de la
-- 0030 ni de la cuenta A:
--   · conta_crm_cobranza_gestion: una fila por gestión (cuenta, tarea, cliente, tipo, fecha de la promesa, archivo del
--     justificante, nota, quién y cuándo). Lectura por cuenta (RLS); escritura solo por la RPC.
--   · conta_crm_cobranza_gestion_guardar(tarea, cliente, tipo, fecha, archivo, nota): comprueba la cuenta, el permiso de
--     CAMBIAR la tarea (_conta_crm_tarea_permiso) y que el cliente es de la cuenta (42501). La llamada se guarda también en
--     la ficha del cliente (conta_crm_cliente_nota_guardar, tipo llamada) y sale en Actividad.
--   · conta_crm_cobranza_gestiones(tarea): SOLO LEE; el historial de la tarea con el nombre de quien lo apuntó y el del archivo.
-- El estado de cada fila (cobrado > a suspensión > baja/moroso > justificante > prometido > por reclamar) se DERIVA en el
-- front: no se guarda. Los cobros y la facturación (cuenta A) no se tocan. Fechas en Europe/Madrid (regla 4).
-- Vuelta atrás: supabase/vuelta-atras/20261218T1030_cbv2_cobranza_gestion.down.sql

create table if not exists public.conta_crm_cobranza_gestion (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  tarea_id uuid not null references public.conta_crm_tarea(id) on delete cascade,
  party_id uuid not null references public.party(id) on delete cascade,
  tipo text not null check (tipo in ('promesa', 'justificante', 'confirmado', 'llamada')),
  fecha_promesa date,
  archivo_id uuid references public.conta_crm_archivo(id) on delete set null,
  nota text check (nota is null or length(nota) <= 2000),
  creado_por uuid,
  creado_at timestamptz not null default now(),
  constraint conta_crm_cobranza_gestion_promesa_ck check (tipo <> 'promesa' or fecha_promesa is not null)
);
create index if not exists conta_crm_cobranza_gestion_tarea_idx on public.conta_crm_cobranza_gestion (tarea_id, party_id, creado_at desc);
create index if not exists conta_crm_cobranza_gestion_cuenta_idx on public.conta_crm_cobranza_gestion (account_id);
comment on table public.conta_crm_cobranza_gestion is
  'CBV2 · Gestiones de la cobranza viva por cliente y tarea: promesa, justificante, confirmado y llamada. Solo marcas del CRM: no apuntan ningún cobro. Se escribe con conta_crm_cobranza_gestion_guardar.';
alter table public.conta_crm_cobranza_gestion enable row level security;
drop policy if exists conta_crm_cobranza_gestion_leer on public.conta_crm_cobranza_gestion;
create policy conta_crm_cobranza_gestion_leer on public.conta_crm_cobranza_gestion for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));
revoke all on public.conta_crm_cobranza_gestion from anon;
revoke insert, update, delete on public.conta_crm_cobranza_gestion from authenticated;
grant select on public.conta_crm_cobranza_gestion to authenticated;

create or replace function public.conta_crm_cobranza_gestion_guardar(
  p_tarea uuid, p_party uuid, p_tipo text, p_fecha date default null, p_archivo uuid default null, p_nota text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  m public.conta_crm_cobranza_mes; v_id uuid; v_nota text := nullif(btrim(coalesce(p_nota, '')), '');
  v_hoy date := (now() at time zone 'Europe/Madrid')::date; v_nombre text;
begin
  select * into m from public.conta_crm_cobranza_mes where tarea_id = p_tarea;
  if m.id is null then
    raise exception 'Esa tarea no es de cobranza.' using errcode = 'P0002';
  end if;
  if auth.uid() is not null and (not (m.account_id = any (public.current_user_account_ids()::uuid[]))
                                 or not public._conta_crm_tarea_permiso(p_tarea, true)) then
    raise exception 'No puedes apuntar gestiones en esta tarea.' using errcode = '42501';
  end if;
  select p.name into v_nombre from public.party p where p.id = p_party and p.account_id = m.account_id;
  if not found then
    raise exception 'Ese cliente no es de esta cuenta.' using errcode = '42501';
  end if;
  if coalesce(p_tipo, '') not in ('promesa', 'justificante', 'confirmado', 'llamada') then
    raise exception 'La gestión es promesa, justificante, confirmado o llamada.' using errcode = '22023';
  end if;
  if p_tipo = 'promesa' and (p_fecha is null or p_fecha < v_hoy) then
    raise exception 'La promesa de pago lleva una fecha de hoy en adelante.' using errcode = '22023';
  end if;
  if p_tipo = 'justificante' and not exists (
       select 1 from public.conta_crm_archivo a
        where a.id = p_archivo and a.account_id = m.account_id and a.borrado_at is null
          and a.objeto = 'tarea' and a.objeto_id = p_tarea) then
    raise exception 'El justificante no está subido a esta tarea.' using errcode = '22023';
  end if;
  if p_tipo = 'llamada' and v_nota is null then
    raise exception 'Cuenta en una línea qué se habló en la llamada.' using errcode = '22023';
  end if;
  insert into public.conta_crm_cobranza_gestion (account_id, tarea_id, party_id, tipo, fecha_promesa, archivo_id, nota, creado_por)
  values (m.account_id, p_tarea, p_party, p_tipo,
          case when p_tipo = 'promesa' then p_fecha end,
          case when p_tipo = 'justificante' then p_archivo end,
          v_nota, auth.uid())
  returning id into v_id;
  if p_tipo = 'llamada' then
    perform public.conta_crm_cliente_nota_guardar(m.account_id, p_party, null, 'llamada', 'Cobranza · ' || v_nota, null);
  end if;
  return jsonb_build_object('id', v_id, 'tipo', p_tipo, 'cliente', v_nombre);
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
             'at', g.creado_at,
             'autor', (select coalesce(nullif(btrim(pr.display_name), ''), 'Sin nombre') from public.user_profiles pr
                        where pr.user_id = g.creado_por and pr.account_id = g.account_id limit 1),
             'archivo', (select jsonb_build_object('id', a.id, 'nombre', a.nombre, 'ruta', a.ruta)
                           from public.conta_crm_archivo a where a.id = g.archivo_id and a.borrado_at is null))
           order by g.creado_at desc)
      from public.conta_crm_cobranza_gestion g where g.tarea_id = p_tarea and g.account_id = m.account_id), '[]'::jsonb);
end $$;

revoke all on function public.conta_crm_cobranza_gestion_guardar(uuid, uuid, text, date, uuid, text) from public, anon;
grant execute on function public.conta_crm_cobranza_gestion_guardar(uuid, uuid, text, date, uuid, text) to authenticated, service_role;
revoke all on function public.conta_crm_cobranza_gestiones(uuid) from public, anon;
grant execute on function public.conta_crm_cobranza_gestiones(uuid) to authenticated, service_role;
