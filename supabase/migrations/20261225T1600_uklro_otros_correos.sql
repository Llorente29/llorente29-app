-- supabase/migrations/20261225T1600_uklro_otros_correos.sql
--
-- CRM · Otros correos de una persona del equipo (Julio, 25/12). La ficha guardaba uno solo (conta_crm_persona.correo).
-- Son SOLO INFORMATIVOS: no dan acceso, ni cambian con qué correo se entra ni a cuál se mandan los avisos. Sirven para
-- verlos en la ficha y para que el buscador del equipo encuentre a la persona.
--
-- Solo añade: una tabla y tres funciones nuevas. No cambia ni destruye nada que exista. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261225T1600_uklro_otros_correos.down.sql

create table if not exists public.conta_crm_persona_correo (
  account_id uuid not null references public.accounts(id) on delete cascade,
  persona_id uuid not null references public.conta_crm_persona(id) on delete cascade,
  correo text not null check (correo = lower(btrim(correo)) and correo ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and length(correo) <= 254),
  creado_at timestamptz not null default now(),
  creado_por uuid,
  primary key (account_id, persona_id, correo)
);
comment on table public.conta_crm_persona_correo is
  'CRM · Otros correos de una persona del equipo, solo informativos (ni acceso ni avisos). Solo se escribe con conta_crm_persona_correo_poner / _quitar.';
alter table public.conta_crm_persona_correo enable row level security;
drop policy if exists conta_crm_persona_correo_ver on public.conta_crm_persona_correo;
create policy conta_crm_persona_correo_ver on public.conta_crm_persona_correo for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));
revoke all on public.conta_crm_persona_correo from anon;
revoke insert, update, delete on public.conta_crm_persona_correo from authenticated;
grant select on public.conta_crm_persona_correo to authenticated;
grant all on public.conta_crm_persona_correo to service_role;

-- Lo ve quien ve la ficha (quien es de la cuenta). clave: la de conta_crm_personas. unido = es el correo de un usuario
-- de Sumied unido a esta persona (conta_crm_usuario_unido): sale puesto y no se quita aquí. Los de una ficha fundida en
-- otra salen en la que se queda.
create or replace function public.conta_crm_personas_correos(p_cuenta uuid)
returns table (clave text, correo text, unido boolean)
language sql stable security definer set search_path = public as $$
  with yo as (select (auth.uid() is null or p_cuenta = any (public.current_user_account_ids()::uuid[])) as puede),
  puestos as (
    select case when o.user_id is not null then 'u:' || o.user_id::text else 'p:' || o.id::text end as clave, c.correo, false as unido
      from public.conta_crm_persona_correo c
      join public.conta_crm_persona pe on pe.id = c.persona_id
      join public.conta_crm_persona o on o.account_id = pe.account_id
       and o.id = coalesce((pe.baja_traspaso ->> 'fundida_en')::uuid, pe.id)
     where c.account_id = p_cuenta
  ),
  unidos as (
    select 'u:' || public._conta_crm_unido_final(p_cuenta, x.user_id)::text as clave,
           lower(btrim(coalesce(cu.correo, case when u.email::text not like '%@usuario.sumied.app' then u.email::text end))) as correo,
           true as unido
      from public.conta_crm_usuario_unido x
      join auth.users u on u.id = x.user_id
      left join public.conta_usuario cu on cu.account_id = x.account_id and cu.user_id = x.user_id
     where x.account_id = p_cuenta
  )
  select t.clave, t.correo, bool_and(t.unido)
    from (select * from puestos union all select * from unidos) t
   where (select puede from yo) and nullif(t.correo, '') is not null
   group by t.clave, t.correo
   order by 1, 2
$$;
revoke all on function public.conta_crm_personas_correos(uuid) from public, anon;
grant execute on function public.conta_crm_personas_correos(uuid) to authenticated, service_role;

-- Añadir: lo mismo que cambiar la ficha (el administrador del CRM). p_persona null = la persona todavía no tiene ficha
-- propia: p_base ({user_id} o {bitrix_id}) la crea con conta_crm_persona_guardar.
create or replace function public.conta_crm_persona_correo_poner(p_cuenta uuid, p_persona uuid, p_base jsonb, p_correo text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v public.conta_crm_persona;
  v_correo text := lower(nullif(btrim(p_correo), ''));
  v_id uuid := p_persona;
  n int;
begin
  if not public._conta_crm_admin_de(p_cuenta) then
    raise exception 'El equipo lo monta el administrador del CRM.' using errcode = '42501';
  end if;
  if v_correo is null or v_correo !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(v_correo) > 254 then
    raise exception 'El correo no es válido.' using errcode = '22023';
  end if;
  if v_id is null then
    if not (coalesce(p_base, '{}'::jsonb) ?| array['user_id', 'bitrix_id']) then raise exception 'Falta la persona.' using errcode = '22023'; end if;
    v_id := (public.conta_crm_persona_guardar(p_cuenta, null, p_base) ->> 'id')::uuid;
  end if;
  select * into v from public.conta_crm_persona where id = v_id and account_id = p_cuenta;
  if v.id is null then raise exception 'Esa persona no es de este despacho.' using errcode = 'P0002'; end if;
  if v.correo = v_correo then raise exception 'Ese ya es su correo principal.' using errcode = '23505'; end if;
  insert into public.conta_crm_persona_correo (account_id, persona_id, correo, creado_por)
  values (p_cuenta, v.id, v_correo, auth.uid())
  on conflict do nothing;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'Ese correo ya está en su ficha.' using errcode = '23505'; end if;
  return jsonb_build_object('id', v.id, 'correo', v_correo,
    'clave', case when v.user_id is not null then 'u:' || v.user_id::text else 'p:' || v.id::text end);
end $$;
revoke all on function public.conta_crm_persona_correo_poner(uuid, uuid, jsonb, text) from public, anon;
grant execute on function public.conta_crm_persona_correo_poner(uuid, uuid, jsonb, text) to authenticated;

create or replace function public.conta_crm_persona_correo_quitar(p_cuenta uuid, p_persona uuid, p_correo text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_correo text := lower(btrim(coalesce(p_correo, ''))); n int;
begin
  if not public._conta_crm_admin_de(p_cuenta) then
    raise exception 'El equipo lo monta el administrador del CRM.' using errcode = '42501';
  end if;
  delete from public.conta_crm_persona_correo c
   using public.conta_crm_persona pe
   where c.account_id = p_cuenta and c.correo = v_correo and pe.id = c.persona_id and pe.account_id = p_cuenta
     and (pe.id = p_persona or pe.baja_traspaso ->> 'fundida_en' = p_persona::text);
  get diagnostics n = row_count;
  if n = 0 then raise exception 'Ese correo no está en su ficha.' using errcode = 'P0002'; end if;
  return jsonb_build_object('correo', v_correo);
end $$;
revoke all on function public.conta_crm_persona_correo_quitar(uuid, uuid, text) from public, anon;
grant execute on function public.conta_crm_persona_correo_quitar(uuid, uuid, text) to authenticated;
