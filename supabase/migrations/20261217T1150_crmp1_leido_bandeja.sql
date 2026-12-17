-- supabase/migrations/20261217T1150_crmp1_leido_bandeja.sql
--
-- CRM P1 · Leído y no leído en la bandeja, por persona (estudio de la bandeja frente a Gmail, recomendación 2, aprobada
-- por Julio el 17/12/2026). Hoy el correo no tiene «leído»: la negrita salía de «sin contestar», que es del equipo. Ahora
-- cada persona tiene lo suyo, como en Gmail: negrita y cifra de lo que ELLA no ha abierto, y marcar leído o no leído.
--
--   conta_crm_canal_leido: hasta qué entrada ha leído cada persona cada conversación (leido_hasta) y si la ha marcado
--     a mano como no leída (sin_leer). Una conversación está sin leer para alguien si la ha marcado así o si su
--     última entrada es posterior a lo que leyó.
--   conta_crm_canal_leido_desde: desde cuándo cuenta lo de cada persona. Se apunta la primera vez que abre la bandeja,
--     y lo que entró antes cuenta como leído (si no, el primer día saldrían en negrita las 875 conversaciones).
--   conta_crm_canal_leidos(cuenta): lo mío de esa cuenta (y apunta el «desde» la primera vez).
--   conta_crm_canal_marcar_leido(cuenta, ids, leida): marca varias de golpe como leídas o no leídas.
--
-- Solo AÑADE: dos tablas nuevas con su RLS (cada persona ve y escribe solo lo suyo, y solo de sus cuentas) y dos
-- funciones nuevas con la RLS de quien llama. No cambia ni borra nada. Nada en el camino del pedido. Solo es de Sumied
-- (el CRM de la gestoría); no toca Gmail (sin permisos nuevos de Google: eso es P10).

create table if not exists public.conta_crm_canal_leido (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  conversacion_id uuid not null references public.conta_crm_canal_conversacion(id) on delete cascade,
  leido_hasta timestamptz,
  sin_leer boolean not null default false,
  actualizado_at timestamptz not null default now(),
  primary key (user_id, conversacion_id)
);
comment on table public.conta_crm_canal_leido is
  'CRM P1 · Lo leído de la bandeja por persona: hasta qué entrada leyó cada conversación (leido_hasta) y si la marcó sin leer a mano (sin_leer).';
create index if not exists conta_crm_canal_leido_cuenta on public.conta_crm_canal_leido (account_id, user_id);

create table if not exists public.conta_crm_canal_leido_desde (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  desde timestamptz not null default now(),
  primary key (user_id, account_id)
);
comment on table public.conta_crm_canal_leido_desde is
  'CRM P1 · Desde cuándo cuenta lo leído de cada persona en cada cuenta: lo que entró antes de abrir la bandeja por primera vez, leído.';

alter table public.conta_crm_canal_leido enable row level security;
alter table public.conta_crm_canal_leido_desde enable row level security;
revoke all on public.conta_crm_canal_leido from anon, authenticated;
revoke all on public.conta_crm_canal_leido_desde from anon, authenticated;
grant select, insert, update, delete on public.conta_crm_canal_leido to authenticated;
grant select, insert on public.conta_crm_canal_leido_desde to authenticated;
grant all on public.conta_crm_canal_leido to service_role;
grant all on public.conta_crm_canal_leido_desde to service_role;

drop policy if exists conta_crm_canal_leido_mio on public.conta_crm_canal_leido;
create policy conta_crm_canal_leido_mio on public.conta_crm_canal_leido for all to authenticated
  using (user_id = (select auth.uid()) and account_id = any ((select public.current_user_account_ids())::uuid[]))
  with check (user_id = (select auth.uid()) and account_id = any ((select public.current_user_account_ids())::uuid[]));

drop policy if exists conta_crm_canal_leido_desde_mio on public.conta_crm_canal_leido_desde;
create policy conta_crm_canal_leido_desde_mio on public.conta_crm_canal_leido_desde for all to authenticated
  using (user_id = (select auth.uid()) and account_id = any ((select public.current_user_account_ids())::uuid[]))
  with check (user_id = (select auth.uid()) and account_id = any ((select public.current_user_account_ids())::uuid[]));

-- Lo mío en esta cuenta: {desde, filas: [{id, hasta, sin_leer}]}. La primera vez apunta el «desde» (ahora).
create or replace function public.conta_crm_canal_leidos(p_cuenta uuid)
returns jsonb language plpgsql security invoker set search_path = public as $$
declare v_yo uuid := auth.uid(); v_desde timestamptz;
begin
  if v_yo is null or not (p_cuenta = any (public.current_user_account_ids())) then return null; end if;
  insert into public.conta_crm_canal_leido_desde (user_id, account_id) values (v_yo, p_cuenta) on conflict do nothing;
  select d.desde into v_desde from public.conta_crm_canal_leido_desde d where d.user_id = v_yo and d.account_id = p_cuenta;
  return jsonb_build_object(
    'desde', v_desde,
    'filas', coalesce((
      select jsonb_agg(jsonb_build_object('id', l.conversacion_id, 'hasta', l.leido_hasta, 'sin_leer', l.sin_leer))
        from public.conta_crm_canal_leido l
       where l.account_id = p_cuenta and l.user_id = v_yo), '[]'::jsonb));
end $$;
revoke all on function public.conta_crm_canal_leidos(uuid) from public, anon;
grant execute on function public.conta_crm_canal_leidos(uuid) to authenticated, service_role;

-- Marcar como leídas (hasta su última entrada) o como no leídas. Solo las conversaciones de esa cuenta que quien llama
-- puede ver (security invoker: la RLS de la conversación). Devuelve cuántas ha marcado.
create or replace function public.conta_crm_canal_marcar_leido(p_cuenta uuid, p_ids uuid[], p_leida boolean)
returns integer language plpgsql security invoker set search_path = public as $$
declare v_yo uuid := auth.uid(); v_n integer;
begin
  if v_yo is null or p_leida is null then return 0; end if;
  insert into public.conta_crm_canal_leido as l (user_id, account_id, conversacion_id, leido_hasta, sin_leer, actualizado_at)
  select v_yo, c.account_id, c.id, case when p_leida then c.ultima_entrada_at end, not p_leida, now()
    from public.conta_crm_canal_conversacion c
   where c.account_id = p_cuenta and c.id = any (coalesce(p_ids, '{}'::uuid[]))
  on conflict (user_id, conversacion_id) do update
    set leido_hasta = case when p_leida then greatest(l.leido_hasta, excluded.leido_hasta) else l.leido_hasta end,
        sin_leer = not p_leida,
        actualizado_at = now();
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke all on function public.conta_crm_canal_marcar_leido(uuid, uuid[], boolean) from public, anon;
grant execute on function public.conta_crm_canal_marcar_leido(uuid, uuid[], boolean) to authenticated, service_role;
