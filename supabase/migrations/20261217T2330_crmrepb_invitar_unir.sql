-- supabase/migrations/20261217T2330_crmrepb_invitar_unir.sql
--
-- CRMREP · PR B · En «Responsables de Bitrix24»: crear e invitar a los usuarios ACTIVOS de Bitrix24 que no tienen usuario
-- en Sumied, unir a mano un usuario de Bitrix24 con uno de Sumied y unir usuarios de Sumied duplicados.
-- Va DESPUÉS de la tanda crm-reparto-responsables (2230 y 2235, PR A): usa conta_crm_reparto_recalcular.
--
-- SOLO AÑADE: una tabla nueva (conta_crm_usuario_unido) y funciones nuevas. No cambia datos al aplicarse: lo hacen los
-- botones, cuando se pulsan. No toca auth, user_profiles ni conta_acceso* (los accesos los pone invitar-persona con la
-- RPC de siempre, conta_acceso_guardar, con el token de quien invita). Nada en el camino del pedido.
-- Todas: security definer, solo quien cambia los ajustes del CRM (_conta_crm_admin_de) y es administrador de la app en
-- esa cuenta (current_user_es_admin_de); y cada usuario, persona o usuario de Bitrix24, de ESA cuenta (regla 9).
--
-- Vuelta atrás: supabase/vuelta-atras/20261217T2330_crmrepb_invitar_unir.down.sql (antes, la de la 2335).

-- ── 1 · Los usuarios unidos ─────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.conta_crm_usuario_unido (
  account_id uuid not null references public.accounts(id) on delete cascade,
  user_id uuid not null,
  unido_a uuid not null,
  unido_por uuid,
  unido_at timestamptz not null default now(),
  recuento jsonb,
  primary key (account_id, user_id),
  check (user_id <> unido_a)
);
comment on table public.conta_crm_usuario_unido is
  'CRMREP B · Usuarios de Sumied duplicados en el CRM: user_id se unió a unido_a (lo suyo del CRM pasó a unido_a). No toca auth ni user_profiles: el usuario sigue existiendo; el CRM deja de ofrecerlo. Solo se escribe con conta_crm_reparto_unir_usuarios.';
alter table public.conta_crm_usuario_unido enable row level security;
drop policy if exists conta_crm_usuario_unido_ver on public.conta_crm_usuario_unido;
create policy conta_crm_usuario_unido_ver on public.conta_crm_usuario_unido for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));
revoke all on public.conta_crm_usuario_unido from anon;
revoke insert, update, delete on public.conta_crm_usuario_unido from authenticated;
grant select on public.conta_crm_usuario_unido to authenticated;
grant all on public.conta_crm_usuario_unido to service_role;

-- El usuario «bueno» de uno que se unió (siguiendo la cadena, como mucho 10 saltos); el mismo si no se unió.
create or replace function public._conta_crm_unido_final(p_cuenta uuid, p_user uuid) returns uuid
language plpgsql stable security definer set search_path = public as $$
declare v uuid := p_user; v_sig uuid; i int := 0;
begin
  if p_user is null then return null; end if;
  loop
    select x.unido_a into v_sig from public.conta_crm_usuario_unido x where x.account_id = p_cuenta and x.user_id = v;
    exit when v_sig is null or i >= 10;
    v := v_sig; i := i + 1;
  end loop;
  return v;
end $$;

-- Quién puede usar estas acciones: ajustes del CRM y administrador de la app en esa cuenta.
create or replace function public._conta_crm_reparto_puede(p_cuenta uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public._conta_crm_admin_de(p_cuenta) and public.current_user_es_admin_de(p_cuenta)
$$;

-- El nombre normalizado para buscar duplicados: sin tildes, en minúsculas y con un espacio entre palabras.
create or replace function public._conta_crm_nombre_norma(p text) returns text
language sql immutable set search_path = public as $$
  select nullif(btrim(regexp_replace(lower(public.unaccent(coalesce(p, ''))), '[^a-z0-9]+', ' ', 'g')), '')
$$;


-- ── 2 · Lo que enseña la pantalla (solo lee) ─────────────────────────────────────────────────────────────────────────
create or replace function public.conta_crm_reparto_personas(p_cuenta uuid) returns jsonb
language plpgsql stable security definer set search_path = public, auth as $$
declare v jsonb;
begin
  if not public._conta_crm_admin_de(p_cuenta) then
    raise exception 'Esto es para quien cambia los ajustes del CRM.' using errcode = '42501';
  end if;
  with usuarios as (
    select p.user_id, coalesce(nullif(btrim(p.display_name), ''), u.email::text) nombre, lower(u.email::text) correo, p.role,
           pe.id persona, pe.bitrix_id, pe.correo persona_correo, public._conta_crm_rol_de(p_cuenta, p.user_id) rol
      from public.user_profiles p join auth.users u on u.id = p.user_id
      left join public.conta_crm_persona pe on pe.account_id = p_cuenta and pe.user_id = p.user_id
     where p.account_id = p_cuenta and p.active is true and p.suspended_at is null
       and not exists (select 1 from public.conta_crm_usuario_unido x where x.account_id = p_cuenta and x.user_id = p.user_id)
  ), cuentas as (
    select us.*,
           (select count(*) from public.conta_crm_tarea t where t.account_id = p_cuenta and t.responsable_id = us.user_id
               and t.hecha_at is null and t.archivado_at is null) tareas,
           (select count(*) from public.conta_crm_registro r where r.account_id = p_cuenta and r.responsable_id = us.user_id) fichas,
           (select count(*) from public.conta_crm_cliente_responsable c where c.account_id = p_cuenta and c.user_id = us.user_id
               and c.estado in ('vigente', 'propuesta')) clientes
      from usuarios us
  ), claves as (
    select c.user_id, 'correo:' || k clave from cuentas c, lateral unnest(array[c.correo, c.persona_correo]) k where k is not null
    union
    select c.user_id, 'nombre:' || public._conta_crm_nombre_norma(c.nombre) from cuentas c where public._conta_crm_nombre_norma(c.nombre) is not null
  ), grupos as (
    -- Une las claves que comparten usuario (dos que comparten correo y uno de ellos el nombre con un tercero: los tres).
    select array_agg(distinct k.user_id order by k.user_id) usuarios from claves k
     group by k.clave having count(distinct k.user_id) > 1
  ), bitrix as (
    select b.bitrix_id, b.nombre, b.correo, b.cargo,
           (select count(*) from public.conta_crm_bitrix_crudo cr where cr.account_id = p_cuenta and cr.borrado_bitrix_at is null
               and cr.n ->> 'responsable' = b.bitrix_id) fichas,
           (select pe.id from public.conta_crm_persona pe where pe.account_id = p_cuenta and pe.bitrix_id = b.bitrix_id limit 1) persona,
           (select pr.user_id from public.user_profiles pr join auth.users u on u.id = pr.user_id
             where pr.account_id = p_cuenta and lower(u.email) = b.correo limit 1) correo_ya_es
      from public.conta_crm_bitrix_usuario b
     where b.account_id = p_cuenta and b.activo is true and b.user_id is null
  )
  select jsonb_build_object(
    'puede', public._conta_crm_reparto_puede(p_cuenta),
    'bitrix_sin_usuario', coalesce((select jsonb_agg(jsonb_build_object('bitrix_id', b.bitrix_id, 'nombre', b.nombre, 'correo', b.correo,
        'cargo', b.cargo, 'fichas', b.fichas, 'persona', b.persona, 'correo_ya_es', b.correo_ya_es) order by b.fichas desc, b.nombre) from bitrix b), '[]'::jsonb),
    'usuarios', coalesce((select jsonb_agg(jsonb_build_object('user_id', c.user_id, 'nombre', c.nombre, 'correo', c.correo, 'rol_app', c.role,
        'rol_crm', c.rol, 'bitrix_id', c.bitrix_id, 'tareas', c.tareas, 'fichas', c.fichas, 'clientes', c.clientes) order by c.nombre) from cuentas c), '[]'::jsonb),
    'duplicados', coalesce((select jsonb_agg(distinct to_jsonb(g.usuarios)) from grupos g), '[]'::jsonb),
    'unidos', coalesce((select jsonb_agg(jsonb_build_object('user_id', x.user_id, 'unido_a', x.unido_a, 'unido_at', x.unido_at,
        'nombre', coalesce(nullif(btrim(p.display_name), ''), u.email::text), 'recuento', x.recuento) order by x.unido_at desc)
      from public.conta_crm_usuario_unido x
      left join public.user_profiles p on p.account_id = x.account_id and p.user_id = x.user_id
      left join auth.users u on u.id = x.user_id
     where x.account_id = p_cuenta), '[]'::jsonb)
  ) into v;
  return v;
end $$;


-- ── 3 · Tras invitar: la persona del equipo, con su usuario de Bitrix24 y su rol del CRM ─────────────────────────────
-- invitar-persona ya creó el usuario (rol worker) y su acceso personalizado. Aquí: la persona del CRM unida al usuario de
-- Bitrix24 y el rol del CRM elegido (nunca uno que cambie ajustes).
create or replace function public.conta_crm_reparto_tras_invitar(p_cuenta uuid, p_user uuid, p_bitrix text, p_rol text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_persona uuid; v_r jsonb;
begin
  if not public._conta_crm_reparto_puede(p_cuenta) then
    raise exception 'Crear e invitar es para quien cambia los ajustes del CRM y es administrador.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.user_profiles p where p.account_id = p_cuenta and p.user_id = p_user and p.active is true) then
    raise exception 'Ese usuario no es de este despacho.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.conta_crm_bitrix_usuario b where b.account_id = p_cuenta and b.bitrix_id = p_bitrix and b.activo is true) then
    raise exception 'Ese usuario de Bitrix24 no está activo en la copia de este despacho.' using errcode = '22023';
  end if;
  if not exists (select 1 from public._conta_crm_roles_de(p_cuenta) x where x.clave = p_rol and not x.ajustes) then
    raise exception 'Ese rol del CRM no existe o cambia los ajustes: elige otro.' using errcode = '22023';
  end if;
  select pe.id into v_persona from public.conta_crm_persona pe where pe.account_id = p_cuenta and pe.bitrix_id = p_bitrix;
  if v_persona is null then
    select pe.id into v_persona from public.conta_crm_persona pe where pe.account_id = p_cuenta and pe.user_id = p_user;
  end if;
  v_r := public.conta_crm_persona_guardar(p_cuenta, v_persona, jsonb_build_object('user_id', p_user, 'bitrix_id', p_bitrix, 'rol', p_rol));
  return jsonb_build_object('persona', coalesce(v_r ->> 'id', v_persona::text));
end $$;


-- ── 4 · Unir a mano: «Es este usuario de Sumied» ────────────────────────────────────────────────────────────────────
create or replace function public.conta_crm_reparto_casar(p_cuenta uuid, p_bitrix text, p_user uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := public._conta_crm_unido_final(p_cuenta, p_user);
  v_pb public.conta_crm_persona; v_pu public.conta_crm_persona;
  v_bnombre text; v_fichas int; v_antes int; v_desp int; v_prop int; v_r jsonb;
begin
  if not public._conta_crm_reparto_puede(p_cuenta) then
    raise exception 'Unir usuarios es para quien cambia los ajustes del CRM y es administrador.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.user_profiles p where p.account_id = p_cuenta and p.user_id = v_user and p.active is true) then
    raise exception 'Ese usuario no es de este despacho.' using errcode = '22023';
  end if;
  select b.nombre into v_bnombre from public.conta_crm_bitrix_usuario b where b.account_id = p_cuenta and b.bitrix_id = p_bitrix;
  if not found then raise exception 'Ese usuario de Bitrix24 no está en la copia de este despacho.' using errcode = '22023'; end if;
  select * into v_pb from public.conta_crm_persona where account_id = p_cuenta and bitrix_id = p_bitrix for update;
  select * into v_pu from public.conta_crm_persona where account_id = p_cuenta and user_id = v_user for update;
  if v_pu.id is not null and v_pu.bitrix_id is not null and v_pu.bitrix_id <> p_bitrix then
    raise exception 'Ese usuario de Sumied ya está unido a otro usuario de Bitrix24.' using errcode = '23505';
  end if;
  if v_pb.id is not null and v_pb.user_id is not null and v_pb.user_id <> v_user then
    raise exception 'Ese usuario de Bitrix24 ya está unido a otro usuario de Sumied.' using errcode = '23505';
  end if;
  select count(*) into v_antes from public.conta_crm_cliente_responsable c
   where c.account_id = p_cuenta and c.estado = 'propuesta' and c.user_id is not null;

  if v_pb.id is not null and v_pu.id is not null and v_pb.id <> v_pu.id then
    -- Dos personas: la del usuario de Sumied se queda con el de Bitrix24; la otra se queda con su nombre.
    update public.conta_crm_persona set bitrix_id = null, nombre = coalesce(nombre, left(v_bnombre, 80), 'Sin nombre'),
           cambiado_at = now(), cambiado_por = auth.uid()
     where id = v_pb.id;
    v_r := public.conta_crm_persona_guardar(p_cuenta, v_pu.id, jsonb_build_object('bitrix_id', p_bitrix));
  elsif v_pb.id is not null then
    v_r := public.conta_crm_persona_guardar(p_cuenta, v_pb.id, jsonb_build_object('user_id', v_user));
  else
    v_r := public.conta_crm_persona_guardar(p_cuenta, v_pu.id, jsonb_build_object('user_id', v_user, 'bitrix_id', p_bitrix));
  end if;

  v_r := public.conta_crm_reparto_recalcular(p_cuenta);
  select count(*) into v_fichas from public.conta_crm_registro r
    join public.conta_crm_bitrix_crudo c on r.externo_id = c.tipo || ':' || c.bitrix_id and c.account_id = r.account_id
   where r.account_id = p_cuenta and r.externo_crm = 'bitrix24' and c.borrado_bitrix_at is null
     and c.n ->> 'responsable' = p_bitrix and r.responsable_id = v_user;
  select count(*) into v_desp from public.conta_crm_cliente_responsable c
   where c.account_id = p_cuenta and c.estado = 'propuesta' and c.user_id is not null;
  v_prop := greatest(v_desp - v_antes, 0);
  return jsonb_build_object('fichas', v_fichas, 'propuestas', v_prop, 'recalculo', v_r,
    'frase', 'Unido. ' || v_fichas || case when v_fichas = 1 then ' ficha' else ' fichas' end || ' y ' || v_prop
      || case when v_prop = 1 then ' propuesta' else ' propuestas' end || ' ahora con responsable.');
end $$;


-- ── 5 · Unir duplicados: «Unir en…» ─────────────────────────────────────────────────────────────────────────────────
-- Lo del CRM de p_malo pasa a p_bueno: tareas abiertas, fichas, clientes (vigentes y propuestas), conversaciones de la
-- Bandeja y el usuario de Bitrix24. p_malo sigue existiendo (no se toca auth ni user_profiles); el CRM deja de ofrecerlo.
create or replace function public.conta_crm_reparto_unir_usuarios(p_cuenta uuid, p_malo uuid, p_bueno uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_tareas int; v_fichas int; v_clientes int; v_prop int; v_conv int; v_bitrix int := 0; v_bx int;
  v_pm public.conta_crm_persona; v_pb public.conta_crm_persona; v_nombre text; v_origen text; v_rec jsonb;
begin
  if not public._conta_crm_reparto_puede(p_cuenta) then
    raise exception 'Unir usuarios es para quien cambia los ajustes del CRM y es administrador.' using errcode = '42501';
  end if;
  if p_malo is null or p_bueno is null or p_malo = p_bueno then
    raise exception 'Elige dos usuarios distintos.' using errcode = '22023';
  end if;
  if (select count(*) from public.user_profiles p where p.account_id = p_cuenta and p.user_id in (p_malo, p_bueno)) <> 2 then
    raise exception 'Los dos usuarios tienen que ser de este despacho.' using errcode = '22023';
  end if;
  if exists (select 1 from public.conta_crm_usuario_unido x where x.account_id = p_cuenta and x.user_id in (p_malo, p_bueno)) then
    raise exception 'Uno de los dos ya está unido a otro usuario.' using errcode = '23505';
  end if;
  if p_malo = auth.uid() then
    raise exception 'No puedes unirte a ti mismo en otro: hazlo desde el usuario bueno.' using errcode = '42501';
  end if;

  update public.conta_crm_tarea set responsable_id = p_bueno
   where account_id = p_cuenta and responsable_id = p_malo and hecha_at is null and archivado_at is null;
  get diagnostics v_tareas = row_count;
  -- Las fichas copiadas de Bitrix24 se escriben con el origen de la copia (su candado la deja pasar), como recalcular.
  v_origen := current_setting('conta_crm.origen', true);
  perform set_config('conta_crm.origen', 'copia_bitrix', true);
  update public.conta_crm_registro set responsable_id = p_bueno where account_id = p_cuenta and responsable_id = p_malo;
  get diagnostics v_fichas = row_count;
  perform set_config('conta_crm.origen', coalesce(v_origen, ''), true);
  update public.conta_crm_cliente_responsable set user_id = p_bueno where account_id = p_cuenta and user_id = p_malo and estado = 'vigente';
  get diagnostics v_clientes = row_count;
  update public.conta_crm_cliente_responsable set user_id = p_bueno where account_id = p_cuenta and user_id = p_malo and estado = 'propuesta';
  get diagnostics v_prop = row_count;
  update public.conta_crm_canal_conversacion set responsable = p_bueno where account_id = p_cuenta and responsable = p_malo;
  get diagnostics v_conv = row_count;

  -- El usuario de Bitrix24: si el bueno no tiene, se lleva el del malo.
  select * into v_pm from public.conta_crm_persona where account_id = p_cuenta and user_id = p_malo for update;
  select * into v_pb from public.conta_crm_persona where account_id = p_cuenta and user_id = p_bueno for update;
  if v_pm.bitrix_id is not null and v_pb.bitrix_id is null then
    update public.conta_crm_persona set bitrix_id = null, cambiado_at = now(), cambiado_por = auth.uid() where id = v_pm.id;
    if v_pb.id is null then
      insert into public.conta_crm_persona (account_id, user_id, bitrix_id, creado_por, cambiado_por)
      values (p_cuenta, p_bueno, v_pm.bitrix_id, auth.uid(), auth.uid());
    else
      update public.conta_crm_persona set bitrix_id = v_pm.bitrix_id, cambiado_at = now(), cambiado_por = auth.uid() where id = v_pb.id;
    end if;
    v_bitrix := 1;
  end if;
  -- La copia: los usuarios de Bitrix24 que casaban con el malo casan con el bueno.
  update public.conta_crm_bitrix_usuario set user_id = p_bueno where account_id = p_cuenta and user_id = p_malo;
  get diagnostics v_bx = row_count;
  v_bitrix := greatest(v_bitrix, v_bx);

  v_rec := jsonb_build_object('tareas', v_tareas, 'fichas', v_fichas, 'clientes', v_clientes, 'propuestas', v_prop,
                              'conversaciones', v_conv, 'bitrix', v_bitrix);
  insert into public.conta_crm_usuario_unido (account_id, user_id, unido_a, unido_por, recuento)
  values (p_cuenta, p_malo, p_bueno, auth.uid(), v_rec);

  select coalesce(nullif(btrim(p.display_name), ''), u.email::text) into v_nombre
    from public.user_profiles p join auth.users u on u.id = p.user_id where p.account_id = p_cuenta and p.user_id = p_bueno;
  return v_rec || jsonb_build_object('frase', 'Unido en ' || coalesce(v_nombre, 'el usuario elegido') || '. Pasan '
    || v_tareas || case when v_tareas = 1 then ' tarea abierta, ' else ' tareas abiertas, ' end
    || v_fichas || case when v_fichas = 1 then ' ficha, ' else ' fichas, ' end
    || v_clientes || case when v_clientes = 1 then ' cliente, ' else ' clientes, ' end
    || v_prop || case when v_prop = 1 then ' propuesta y ' else ' propuestas y ' end
    || v_conv || case when v_conv = 1 then ' conversación' else ' conversaciones' end
    || case when v_bitrix > 0 then '; y su usuario de Bitrix24.' else '.' end);
end $$;


-- ── 6 · Permisos ────────────────────────────────────────────────────────────────────────────────────────────────────
revoke all on function public._conta_crm_unido_final(uuid, uuid) from public, anon, authenticated;
revoke all on function public._conta_crm_reparto_puede(uuid) from public, anon, authenticated;
revoke all on function public._conta_crm_nombre_norma(text) from public, anon, authenticated;
revoke all on function public.conta_crm_reparto_personas(uuid) from public, anon;
revoke all on function public.conta_crm_reparto_tras_invitar(uuid, uuid, text, text) from public, anon;
revoke all on function public.conta_crm_reparto_casar(uuid, text, uuid) from public, anon;
revoke all on function public.conta_crm_reparto_unir_usuarios(uuid, uuid, uuid) from public, anon;
grant execute on function public._conta_crm_unido_final(uuid, uuid) to service_role;
grant execute on function public._conta_crm_reparto_puede(uuid) to service_role;
grant execute on function public._conta_crm_nombre_norma(text) to service_role;
grant execute on function public.conta_crm_reparto_personas(uuid) to authenticated, service_role;
grant execute on function public.conta_crm_reparto_tras_invitar(uuid, uuid, text, text) to authenticated, service_role;
grant execute on function public.conta_crm_reparto_casar(uuid, text, uuid) to authenticated, service_role;
grant execute on function public.conta_crm_reparto_unir_usuarios(uuid, uuid, uuid) to authenticated, service_role;
