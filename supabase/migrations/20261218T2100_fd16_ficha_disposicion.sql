-- supabase/migrations/20261218T2100_fd16_ficha_disposicion.sql
--
-- FD16 (18/12) · Personalizar la ficha del cliente (§4.17): qué secciones salen, en qué orden y cuáles van plegadas,
-- POR DESPACHO (cuenta) y TIPO DE CLIENTE. Cada persona solo pliega lo suyo (eso no va a base: se queda en su navegador).
-- SOLO AÑADE (analizador: «añadir»): una tabla nueva con RLS y una función nueva de guardar. No cambia tabla, función ni fila
-- que exista. Se puede pasar dos veces (create if not exists, drop policy if exists, create or replace de función NUEVA).
-- Nada en el camino del pedido; no toca facturación ni cobros.
--
-- conta_crm_ficha_disposicion: una fila por (cuenta, tipo, sección). tipo '' = «Todos los clientes» (la base sobre la que se
--   apoya cada tipo: un tipo sin fila propia para una sección usa la de '' y, si tampoco, lo de serie del código).
--   Una sección apagada NO se borra ni borra datos: solo no sale en el cuerpo; la ficha dice cuántas hay ocultas y se
--   pueden volver a mostrar (regla 7).
-- conta_crm_ficha_disposicion_guardar(p_cuenta, p_tipo, p_filas): sustituye la disposición de ESE tipo (lista vacía = volver
--   a lo de serie). Solo quien administra el CRM de la cuenta (_conta_crm_admin_de). «datos» y «actividad» no se apagan.
--   Devuelve cuántas secciones guardó.
-- Vuelta atrás: supabase/vuelta-atras/20261218T2100_fd16_ficha_disposicion.down.sql

create table if not exists public.conta_crm_ficha_disposicion (
  account_id uuid not null references public.accounts(id) on delete cascade,
  tipo_cliente text not null default '' check (tipo_cliente = '' or tipo_cliente ~ '^[a-z_]{1,40}$'),
  seccion text not null check (seccion ~ '^[a-z0-9_]{1,40}$'),
  visible boolean not null default true,
  plegada boolean not null default false,
  orden integer not null check (orden between 0 and 100000),
  actualizado_at timestamptz not null default now(),
  actualizado_por uuid,
  primary key (account_id, tipo_cliente, seccion),
  -- «datos» y «actividad» son fijas: siempre a la vista.
  check (visible or seccion not in ('datos', 'actividad'))
);
comment on table public.conta_crm_ficha_disposicion is
  'FD16 · Qué secciones de la ficha del cliente salen, en qué orden y cuáles van plegadas, por despacho y tipo de cliente (tipo vacío = todos). Solo se escribe con conta_crm_ficha_disposicion_guardar.';

alter table public.conta_crm_ficha_disposicion enable row level security;
drop policy if exists conta_crm_ficha_disposicion_ver on public.conta_crm_ficha_disposicion;
create policy conta_crm_ficha_disposicion_ver on public.conta_crm_ficha_disposicion for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));
revoke all on public.conta_crm_ficha_disposicion from anon, authenticated;
grant select on public.conta_crm_ficha_disposicion to authenticated;
grant all on public.conta_crm_ficha_disposicion to service_role;

create or replace function public.conta_crm_ficha_disposicion_guardar(p_cuenta uuid, p_tipo text, p_filas jsonb) returns integer
language plpgsql volatile security definer set search_path = public as $$
declare v_tipo text := coalesce(btrim(p_tipo), ''); f jsonb; v_n integer := 0; v_vistas text[] := '{}'; v_seccion text;
begin
  if auth.uid() is not null and not coalesce(p_cuenta = any (public.current_user_account_ids()::uuid[]), false) then
    raise exception 'Esta cuenta no es tuya.' using errcode = '42501';
  end if;
  if not coalesce(public._conta_crm_admin_de(p_cuenta), false) then
    raise exception 'Solo quien administra el CRM puede personalizar la ficha.' using errcode = '42501';
  end if;
  if v_tipo <> '' and v_tipo !~ '^[a-z_]{1,40}$' then
    raise exception 'Ese tipo de cliente no es válido.' using errcode = '22023';
  end if;
  if p_filas is null or jsonb_typeof(p_filas) <> 'array' then
    raise exception 'La disposición de la ficha debe ser una lista de secciones.' using errcode = '22023';
  end if;
  delete from public.conta_crm_ficha_disposicion where account_id = p_cuenta and tipo_cliente = v_tipo;
  for f in select * from jsonb_array_elements(p_filas) loop
    v_seccion := f ->> 'seccion';
    if v_seccion is null or v_seccion !~ '^[a-z0-9_]{1,40}$' then
      raise exception 'Una sección de la lista no tiene un nombre válido.' using errcode = '22023';
    end if;
    if v_seccion = any (v_vistas) then
      raise exception 'La sección «%» está repetida.', v_seccion using errcode = '22023';
    end if;
    if v_seccion in ('datos', 'actividad') and not coalesce((f ->> 'visible')::boolean, true) then
      raise exception '«%» es una sección fija: siempre se ve.', v_seccion using errcode = '22023';
    end if;
    v_vistas := v_vistas || v_seccion;
    insert into public.conta_crm_ficha_disposicion (account_id, tipo_cliente, seccion, visible, plegada, orden, actualizado_por)
    values (p_cuenta, v_tipo, v_seccion, coalesce((f ->> 'visible')::boolean, true), coalesce((f ->> 'plegada')::boolean, false),
            coalesce((f ->> 'orden')::integer, 0), auth.uid());
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;
revoke all on function public.conta_crm_ficha_disposicion_guardar(uuid, text, jsonb) from public, anon;
grant execute on function public.conta_crm_ficha_disposicion_guardar(uuid, text, jsonb) to authenticated, service_role;
comment on function public.conta_crm_ficha_disposicion_guardar(uuid, text, jsonb) is
  'FD16 · Sustituye la disposición de la ficha de un tipo de cliente (lista vacía: vuelve a lo de serie). Solo quien administra el CRM de la cuenta.';
