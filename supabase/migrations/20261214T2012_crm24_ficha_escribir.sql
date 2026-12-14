-- supabase/migrations/20261214T2012_crm24_ficha_escribir.sql
--
-- CRM24 · Módulo 3 del mapa del CRM (Fichas), PR 3b: ESCRIBIR desde la ficha 360 y DAR DE ALTA en Sumied lo nuevo de
-- Bitrix24. Maqueta aprobada por Julio el 14/12 («si me parece bien»); la ficha en solo lectura es el #1190 (CRM23).
--
-- Qué hace:
--   1. Notas y llamadas del cliente: conta_crm_cliente_nota, colgadas del cliente (party), no de una ficha de embudo
--      (un cliente puede no estar en ninguno). Una se puede FIJAR arriba. Se borran sin perderse (borrado_at). La gente
--      de la cuenta las lee; se escriben solo con las funciones de abajo.
--   2. Tareas del cliente: conta_crm_tarea.party_id (columna nueva que admite nulos). conta_crm_cliente_tarea crea la
--      tarea con conta_crm_tarea_crear tal cual (sus permisos de siempre) y la cuelga del cliente.
--   3. El ALTA de una empresa o un contacto suelto de Bitrix24 que aún no es cliente: conta_crm_cliente_alta. Si ya hay
--      un cliente con su NIF válido en la cuenta, lo UNE a él en vez de crear otro. Si no, crea el cliente (party, origen
--      «crm», con su NIF si es válido). La unión queda como = 'a_mano', que el motor de identidad (CRM21) no pisa, y lo
--      que cuelga de esa empresa o contacto (negociaciones, prospectos, rentas) pasa a ese cliente en el acto, como haría
--      el motor en su siguiente pasada. Deja su estado estimado («inactivo, recién dado de alta») hasta que pase el motor,
--      y una nota de sistema con quién lo dio de alta. NUNCA se escribe en Bitrix24: solo se lee la copia.
--      No le pone el papel de cliente facturable (party_role): eso es de «Migrar Cegid» al darle servicios.
--
-- Permisos: escribir notas y tareas, quien tenga «Cambiar» en su rol del CRM (no «Solo lectura»). Dar de alta un
-- cliente, quien puede crear clientes en la cuenta (administrador o encargado, como la política party_insert) o
-- administra el CRM. Editar o borrar una nota, quien la escribió o un administrador del CRM.
--
-- Solo AÑADE: una tabla, una columna que admite nulos y funciones nuevas. No cambia ninguna fila ni ninguna función que
-- exista. Nada en el camino del pedido. El real lo lanza Julio.
-- Vuelta atrás: supabase/vuelta-atras/20261214T2012_crm24_ficha_escribir.down.sql

-- ── 1 · Notas y llamadas ─────────────────────────────────────────────────────────────────────────────────────────

create table if not exists public.conta_crm_cliente_nota (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  party_id uuid not null references public.party(id) on delete cascade,
  tipo text not null default 'nota' check (tipo in ('nota', 'llamada', 'sistema')),
  texto text not null check (length(btrim(texto)) between 1 and 20000),
  fijada boolean not null default false,
  autor_id uuid,
  creado_at timestamptz not null default now(),
  editado_at timestamptz,
  borrado_at timestamptz
);
create index if not exists conta_crm_cliente_nota_party_idx on public.conta_crm_cliente_nota (party_id, creado_at desc) where borrado_at is null;
create index if not exists conta_crm_cliente_nota_cuenta_idx on public.conta_crm_cliente_nota (account_id);
comment on table public.conta_crm_cliente_nota is
  'CRM24 · Notas y llamadas apuntadas en la ficha 360 de un cliente (party), con la fijada arriba. Se escriben con conta_crm_cliente_nota_guardar / _borrar; borrar no pierde la fila (borrado_at).';

alter table public.conta_crm_cliente_nota enable row level security;
drop policy if exists conta_crm_cliente_nota_ver on public.conta_crm_cliente_nota;
create policy conta_crm_cliente_nota_ver on public.conta_crm_cliente_nota for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));
revoke all on public.conta_crm_cliente_nota from anon;
revoke insert, update, delete on public.conta_crm_cliente_nota from authenticated;
grant select on public.conta_crm_cliente_nota to authenticated;

-- ── 2 · Tareas del cliente ───────────────────────────────────────────────────────────────────────────────────────

alter table public.conta_crm_tarea add column if not exists party_id uuid references public.party(id) on delete set null;
create index if not exists conta_crm_tarea_party_idx on public.conta_crm_tarea (party_id) where party_id is not null;
comment on column public.conta_crm_tarea.party_id is 'CRM24 · El cliente del que es la tarea, cuando se crea desde su ficha 360 (conta_crm_cliente_tarea).';

-- ── 3 · Las funciones ────────────────────────────────────────────────────────────────────────────────────────────

-- Quien llama puede escribir en la ficha de un cliente de esta cuenta. Devuelve el nombre del cliente.
create or replace function public._conta_crm_ficha_puedo(p_cuenta uuid, p_party uuid) returns text
language plpgsql stable security definer set search_path = public as $$
declare v_nombre text;
begin
  if p_cuenta is null or p_party is null then raise exception 'CRM24: falta la cuenta o el cliente.' using errcode = '22023'; end if;
  if auth.uid() is not null and not coalesce(p_cuenta = any (public.current_user_account_ids()::uuid[]), false) then
    raise exception 'CRM24: esta cuenta no es tuya.' using errcode = '42501';
  end if;
  if auth.uid() is not null and public._conta_crm_cambio() = 'nada' then
    raise exception 'Tu rol del CRM es de solo lectura: no puedes escribir en la ficha.' using errcode = '42501';
  end if;
  select name into v_nombre from public.party where id = p_party and account_id = p_cuenta;
  if v_nombre is null then raise exception 'Este cliente no está en esta cuenta.' using errcode = 'P0002'; end if;
  return v_nombre;
end $$;
revoke all on function public._conta_crm_ficha_puedo(uuid, uuid) from public, anon;
grant execute on function public._conta_crm_ficha_puedo(uuid, uuid) to authenticated, service_role;

-- Crear (p_id null) o cambiar una nota o llamada. p_fijada: fijarla arriba (quita la fijada de antes) o soltarla.
create or replace function public.conta_crm_cliente_nota_guardar(p_cuenta uuid, p_party uuid, p_id uuid, p_tipo text, p_texto text, p_fijada boolean default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid := p_id; n record;
begin
  perform public._conta_crm_ficha_puedo(p_cuenta, p_party);
  if v_id is null then
    if coalesce(p_tipo, 'nota') not in ('nota', 'llamada') then raise exception 'Una nota es «nota» o «llamada».' using errcode = '22023'; end if;
    if length(btrim(coalesce(p_texto, ''))) = 0 then raise exception 'Escribe algo en la nota.' using errcode = '22023'; end if;
    insert into public.conta_crm_cliente_nota (account_id, party_id, tipo, texto, autor_id)
    values (p_cuenta, p_party, coalesce(p_tipo, 'nota'), btrim(p_texto), auth.uid()) returning id into v_id;
  else
    select * into n from public.conta_crm_cliente_nota where id = v_id and account_id = p_cuenta and party_id = p_party and borrado_at is null for update;
    if n.id is null then raise exception 'Esa nota ya no existe.' using errcode = 'P0002'; end if;
    if p_texto is not null then
      if n.tipo = 'sistema' then raise exception 'Lo que apunta Sumied no se cambia.' using errcode = '42501'; end if;
      if auth.uid() is not null and n.autor_id is distinct from auth.uid() and not coalesce(public._conta_crm_admin_de(p_cuenta), false) then
        raise exception 'Solo quien escribió la nota, o un administrador del CRM, puede cambiarla.' using errcode = '42501';
      end if;
      if length(btrim(p_texto)) = 0 then raise exception 'Escribe algo en la nota.' using errcode = '22023'; end if;
      update public.conta_crm_cliente_nota set texto = btrim(p_texto), editado_at = now() where id = v_id and texto is distinct from btrim(p_texto);
    end if;
  end if;
  if p_fijada is true then
    update public.conta_crm_cliente_nota set fijada = false where party_id = p_party and account_id = p_cuenta and fijada and id <> v_id;
    update public.conta_crm_cliente_nota set fijada = true where id = v_id;
  elsif p_fijada is false then
    update public.conta_crm_cliente_nota set fijada = false where id = v_id;
  end if;
  return v_id;
end $$;
revoke all on function public.conta_crm_cliente_nota_guardar(uuid, uuid, uuid, text, text, boolean) from public, anon;
grant execute on function public.conta_crm_cliente_nota_guardar(uuid, uuid, uuid, text, text, boolean) to authenticated, service_role;

-- Borrar una nota (sin perderla: borrado_at). Quien la escribió o un administrador del CRM.
create or replace function public.conta_crm_cliente_nota_borrar(p_cuenta uuid, p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare n record;
begin
  select * into n from public.conta_crm_cliente_nota where id = p_id and account_id = p_cuenta and borrado_at is null for update;
  if n.id is null then raise exception 'Esa nota ya no existe.' using errcode = 'P0002'; end if;
  perform public._conta_crm_ficha_puedo(p_cuenta, n.party_id);
  if n.tipo = 'sistema' then raise exception 'Lo que apunta Sumied no se borra.' using errcode = '42501'; end if;
  if auth.uid() is not null and n.autor_id is distinct from auth.uid() and not coalesce(public._conta_crm_admin_de(p_cuenta), false) then
    raise exception 'Solo quien escribió la nota, o un administrador del CRM, puede borrarla.' using errcode = '42501';
  end if;
  update public.conta_crm_cliente_nota set borrado_at = now(), fijada = false where id = p_id;
end $$;
revoke all on function public.conta_crm_cliente_nota_borrar(uuid, uuid) from public, anon;
grant execute on function public.conta_crm_cliente_nota_borrar(uuid, uuid) to authenticated, service_role;

-- Una tarea del cliente: la crea conta_crm_tarea_crear (con sus permisos de siempre: corre como quien llama) y la
-- cuelga del cliente. p_datos admite lo mismo que conta_crm_tarea_crear.
create or replace function public.conta_crm_cliente_tarea(p_cuenta uuid, p_party uuid, p_datos jsonb)
returns uuid language plpgsql security invoker set search_path = public as $$
declare v_id uuid;
begin
  perform public._conta_crm_ficha_puedo(p_cuenta, p_party);
  v_id := public.conta_crm_tarea_crear(p_cuenta, coalesce(p_datos, '{}'::jsonb));
  update public.conta_crm_tarea set party_id = p_party where id = v_id and account_id = p_cuenta;
  if not found then raise exception 'CRM24: la tarea se ha creado pero no se ha podido colgar del cliente.'; end if;
  return v_id;
end $$;
revoke all on function public.conta_crm_cliente_tarea(uuid, uuid, jsonb) from public, anon;
grant execute on function public.conta_crm_cliente_tarea(uuid, uuid, jsonb) to authenticated, service_role;

-- Dar de alta en Sumied una empresa o un contacto suelto de Bitrix24 sin cliente. Devuelve
-- {party_id, nombre, nuevo (true si se ha creado el cliente; false si se ha unido a uno con su NIF), colgadas}.
create or replace function public.conta_crm_cliente_alta(p_cuenta uuid, p_tipo text, p_externo_id text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare f record; v_party uuid; v_nuevo boolean := false; v_colgadas int := 0; v_quien text; v_nombre text;
begin
  if p_cuenta is null or p_tipo is null or p_externo_id is null then raise exception 'CRM24: falta la cuenta o la ficha.' using errcode = '22023'; end if;
  if auth.uid() is not null and not coalesce(p_cuenta = any (public.current_user_account_ids()::uuid[]), false) then
    raise exception 'CRM24: esta cuenta no es tuya.' using errcode = '42501';
  end if;
  if auth.uid() is not null and not (coalesce(public.current_user_is_admin_or_manager_of(p_cuenta), false) or coalesce(public._conta_crm_admin_de(p_cuenta), false)) then
    raise exception 'Dar de alta clientes es de un administrador o encargado de la cuenta.' using errcode = '42501';
  end if;
  if p_tipo not in ('company', 'contact') then raise exception 'Solo se dan de alta empresas y contactos.' using errcode = '22023'; end if;

  select * into f from public.conta_crm_fuente
   where account_id = p_cuenta and crm = 'bitrix24' and tipo = p_tipo and externo_id = p_externo_id for update;
  if f.externo_id is null then raise exception 'Esa ficha no está en la copia de Bitrix24 de esta cuenta.' using errcode = 'P0002'; end if;
  if f.borrado_externo_at is not null then raise exception 'Esa ficha está borrada en Bitrix24.' using errcode = '22023'; end if;
  if f.party_id is not null then
    -- Ya tiene cliente (otra persona se ha adelantado, o el motor la ha unido): se dice cuál, no se crea otro.
    return jsonb_build_object('party_id', f.party_id, 'nombre', (select name from public.party where id = f.party_id), 'nuevo', false, 'ya_estaba', true, 'colgadas', 0);
  end if;

  v_nombre := coalesce(nullif(btrim(f.nombre), ''), case p_tipo when 'company' then 'Empresa ' else 'Contacto ' end || f.externo_id);
  if f.nif_estado = 'valido' then
    select id into v_party from public.party
     where account_id = p_cuenta and tax_id = f.nif and archived_at is null order by created_at limit 1;
  end if;
  if v_party is null then
    v_quien := case when auth.uid() is not null then public._conta_crm_persona_nombre(p_cuenta, auth.uid()) end;
    insert into public.party (account_id, name, tax_id, source, created_by, created_by_name)
    values (p_cuenta, v_nombre, case when f.nif_estado = 'valido' then f.nif end, 'crm', auth.uid(), v_quien)
    returning id into v_party;
    v_nuevo := true;
  end if;

  update public.conta_crm_fuente set party_id = v_party, como = 'a_mano', unido_at = now(), actualizado_at = now()
   where account_id = p_cuenta and crm = 'bitrix24' and tipo = p_tipo and externo_id = p_externo_id;

  -- Lo que cuelga de ella (negociaciones, prospectos, procesos), como hará el motor en su siguiente pasada.
  update public.conta_crm_fuente x set party_id = v_party, como = case p_tipo when 'company' then 'empresa' else 'contacto' end,
         unido_at = now(), actualizado_at = now()
   where x.account_id = p_cuenta and x.crm = 'bitrix24' and x.party_id is null and x.tipo not in ('company', 'contact')
     and ((p_tipo = 'company' and x.empresa_externo = p_externo_id) or (p_tipo = 'contact' and x.contacto_externo = p_externo_id));
  get diagnostics v_colgadas = row_count;

  insert into public.conta_crm_cliente_estado (party_id, account_id, estado, estimado, revisar, porque, cobro_al_mes, solo_renta, solo_renta_porque, fuentes, calculado_at)
  values (v_party, p_cuenta, 'inactivo', true, false, 'Recién dado de alta desde Bitrix24: sin cobro activo en GoCardless', null, false, null,
          (select count(*) from public.conta_crm_fuente where party_id = v_party)::int, now())
  on conflict (party_id) do nothing;

  insert into public.conta_crm_cliente_nota (account_id, party_id, tipo, texto, autor_id)
  values (p_cuenta, v_party, 'sistema',
          case when v_nuevo then 'Dado de alta en Sumied desde Bitrix24' else 'Unido en Sumied a este cliente por su NIF, desde Bitrix24' end
          || ' (' || case p_tipo when 'company' then 'empresa' else 'contacto' end || ' ' || p_externo_id || ', «' || v_nombre || '»)'
          || case when v_colgadas > 0 then ', con ' || v_colgadas || case when v_colgadas = 1 then ' ficha que cuelga de ella' else ' fichas que cuelgan de ella' end else '' end
          || '.', auth.uid());

  return jsonb_build_object('party_id', v_party, 'nombre', (select name from public.party where id = v_party), 'nuevo', v_nuevo, 'ya_estaba', false, 'colgadas', v_colgadas);
end $$;
revoke all on function public.conta_crm_cliente_alta(uuid, text, text) from public, anon;
grant execute on function public.conta_crm_cliente_alta(uuid, text, text) to authenticated, service_role;
