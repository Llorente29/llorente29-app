-- cambia: public.conta_crm_cliente_campos · prueba: supabase/staging/sql/20261217_crm28_ficha_secciones_prueba.sql
-- cambia: public.conta_crm_cliente_datos · prueba: supabase/staging/sql/20261217_crm28_ficha_secciones_prueba.sql
-- supabase/migrations/20261217T1100_crm28_ficha_secciones.sql
--
-- CRM28 · Ficha de gestoría F2 (campos dentro de su sección). Plan: «Ficha de cliente de gestoría», 16/12.
--   · conta_crm_atributo gana «seccion» (texto, nulo): en qué sección de «Datos» sale el campo. Nulo = «Otros datos».
--   · conta_crm_cliente_seccion_defecto: de qué sección es cada campo conocido de las plantillas (catálogo global, solo
--     lectura). Así no se cambia ninguna fila que exista: la sección real de un campo es la suya y, si no tiene, la del catálogo.
--   · conta_crm_cliente_campo_seccion: elegir la sección de un campo (administrador o encargado). «Añadir campo» la exige.
--   · conta_crm_dato_ver (+ tabla conta_crm_dato_ver_apunte): «ver» un dato delicado (IBAN, DNI…) lo enseña a quien tiene
--     permiso y apunta quién y cuándo.
--   · CAMBIA EN CALIENTE, misma firma, dos funciones de la 1400 (CRM26), declaradas arriba:
--       conta_crm_cliente_campos → cada campo lleva su «seccion».
--       conta_crm_cliente_datos  → los datos delicados NUNCA van en la lista de valores, ni para el administrador: salen en
--                                  «tapados» y se piden con conta_crm_dato_ver (que lo apunta). Añade «puede_ver».
-- Nada en el camino del pedido. El real lo lanza Julio.
-- Vuelta atrás: supabase/vuelta-atras/20261217T1100_crm28_ficha_secciones.down.sql

select public._respaldar_funcion('public.conta_crm_cliente_campos(uuid)', '20261217T1100_crm28_ficha_secciones');
select public._respaldar_funcion('public.conta_crm_cliente_datos(uuid,uuid)', '20261217T1100_crm28_ficha_secciones');

-- ── 1 · La sección de cada campo ─────────────────────────────────────────────────────────────────────────────────

alter table public.conta_crm_atributo add column if not exists seccion text;
comment on column public.conta_crm_atributo.seccion is
  'CRM28 · Sección de «Datos» de la ficha de gestoría donde sale el campo de cliente: empresa, fiscal, contacto, cobro, socios, laboral o alta. Nulo: la del catálogo conta_crm_cliente_seccion_defecto y, si tampoco, «Otros datos».';

create table if not exists public.conta_crm_cliente_seccion_defecto (
  clave text primary key,
  seccion text not null check (seccion in ('empresa', 'fiscal', 'contacto', 'cobro', 'socios', 'laboral', 'alta'))
);
comment on table public.conta_crm_cliente_seccion_defecto is
  'CRM28 · Catálogo global: la sección de «Datos» de cada campo conocido de las plantillas de cliente (para los campos de cuenta que no eligieron sección).';
alter table public.conta_crm_cliente_seccion_defecto enable row level security;
drop policy if exists conta_crm_cliente_seccion_defecto_leer on public.conta_crm_cliente_seccion_defecto;
create policy conta_crm_cliente_seccion_defecto_leer on public.conta_crm_cliente_seccion_defecto for select to authenticated using (true);
revoke all on public.conta_crm_cliente_seccion_defecto from anon;
revoke insert, update, delete on public.conta_crm_cliente_seccion_defecto from authenticated;
grant select on public.conta_crm_cliente_seccion_defecto to authenticated;

insert into public.conta_crm_cliente_seccion_defecto (clave, seccion) values
  ('tipo_cliente', 'alta'), ('fecha_alta', 'alta'), ('origen', 'alta'),
  ('regimen_iva', 'fiscal'), ('regimen_irpf', 'fiscal'), ('periodo', 'fiscal'), ('certificado_caduca', 'fiscal'),
  ('epigrafe_iae', 'empresa'), ('cnae', 'empresa'),
  ('trabajadores', 'laboral'),
  ('iban', 'cobro')
on conflict (clave) do nothing;

create or replace function public.conta_crm_cliente_campo_seccion(p_cuenta uuid, p_id uuid, p_seccion text) returns void
language plpgsql volatile security definer set search_path = public as $$
declare v_obj uuid;
begin
  perform public._conta_crm_campos_admin(p_cuenta);
  if p_seccion is null or p_seccion not in ('empresa', 'fiscal', 'contacto', 'cobro', 'socios', 'laboral', 'alta') then
    raise exception 'Elige la sección donde sale el campo.' using errcode = '22023';
  end if;
  v_obj := public._conta_crm_cliente_objeto(p_cuenta);
  update public.conta_crm_atributo set seccion = p_seccion where id = p_id and objeto_id = v_obj and account_id = p_cuenta;
  if not found then raise exception 'Ese campo ya no existe.' using errcode = 'P0002'; end if;
end $$;
revoke all on function public.conta_crm_cliente_campo_seccion(uuid, uuid, text) from public, anon;
grant execute on function public.conta_crm_cliente_campo_seccion(uuid, uuid, text) to authenticated, service_role;

-- ── 2 · Los campos, con su sección ───────────────────────────────────────────────────────────────────────────────

create or replace function public.conta_crm_cliente_campos(p_cuenta uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare o record;
begin
  if auth.uid() is not null and not coalesce(p_cuenta = any (public.current_user_account_ids()::uuid[]), false) then
    raise exception 'CRM26: esta cuenta no es tuya.' using errcode = '42501';
  end if;
  select id, plantilla into o from public.conta_crm_objeto where account_id = p_cuenta and clave = 'cliente';
  return jsonb_build_object(
    'sector', o.plantilla,
    'administra', coalesce(public._conta_crm_ve_sensibles(p_cuenta), false),
    'sectores', coalesce((select jsonb_agg(jsonb_build_object('clave', p.clave, 'nombre', p.nombre, 'campos', jsonb_array_length(c.atributos),
                                                              'nombres', (select jsonb_agg(a ->> 'nombre') from jsonb_array_elements(c.atributos) a)) order by p.orden)
                            from public.conta_crm_plantilla p join public.conta_crm_plantilla_cliente c on c.plantilla = p.clave), '[]'::jsonb),
    'campos', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'clave', a.clave, 'nombre', a.nombre, 'tipo', a.tipo,
                                                            'opciones', coalesce(a.opciones -> 'opciones', '[]'::jsonb), 'sensible', a.sensible,
                                                            'oculto', a.archivado_at is not null, 'orden', a.orden,
                                                            'seccion', coalesce(a.seccion, d.seccion)) order by a.orden, a.creado_at)
                          from public.conta_crm_atributo a
                          left join public.conta_crm_cliente_seccion_defecto d on d.clave = a.clave
                         where a.objeto_id = o.id), '[]'::jsonb));
end $$;
revoke all on function public.conta_crm_cliente_campos(uuid) from public, anon;
grant execute on function public.conta_crm_cliente_campos(uuid) to authenticated, service_role;

-- ── 3 · Los valores, con lo delicado aparte ──────────────────────────────────────────────────────────────────────

create or replace function public.conta_crm_cliente_datos(p_cuenta uuid, p_party uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_datos jsonb; v_tapados text[];
begin
  if auth.uid() is not null and not coalesce(p_cuenta = any (public.current_user_account_ids()::uuid[]), false) then
    raise exception 'CRM26: esta cuenta no es tuya.' using errcode = '42501';
  end if;
  select d.datos into v_datos from public.conta_crm_cliente_dato d where d.party_id = p_party and d.account_id = p_cuenta;
  v_datos := coalesce(v_datos, '{}'::jsonb);
  select array_agg(a.clave) into v_tapados
    from public.conta_crm_atributo a join public.conta_crm_objeto o on o.id = a.objeto_id
   where o.account_id = p_cuenta and o.clave = 'cliente' and a.sensible and v_datos ? a.clave;
  v_datos := v_datos - coalesce(v_tapados, '{}');
  return jsonb_build_object('datos', v_datos, 'tapados', to_jsonb(coalesce(v_tapados, '{}')),
                            'puede_ver', coalesce(public._conta_crm_ve_sensibles(p_cuenta), false));
end $$;
revoke all on function public.conta_crm_cliente_datos(uuid, uuid) from public, anon;
grant execute on function public.conta_crm_cliente_datos(uuid, uuid) to authenticated, service_role;

-- ── 4 · «Ver» un dato delicado, apuntando quién y cuándo ─────────────────────────────────────────────────────────

create table if not exists public.conta_crm_dato_ver_apunte (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  party_id uuid not null references public.party(id) on delete cascade,
  clave text not null,
  user_id uuid,
  user_nombre text,
  visto_at timestamptz not null default now()
);
create index if not exists conta_crm_dato_ver_apunte_idx on public.conta_crm_dato_ver_apunte (account_id, party_id, visto_at desc);
comment on table public.conta_crm_dato_ver_apunte is
  'CRM28 · Cada vez que alguien enseña un dato delicado de un cliente (IBAN, DNI…): quién, cuándo, qué cliente y qué campo. No guarda el valor. Solo se escribe con conta_crm_dato_ver.';
alter table public.conta_crm_dato_ver_apunte enable row level security;
drop policy if exists conta_crm_dato_ver_apunte_ver on public.conta_crm_dato_ver_apunte;
create policy conta_crm_dato_ver_apunte_ver on public.conta_crm_dato_ver_apunte for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]) and public._conta_crm_ve_sensibles(account_id));
revoke all on public.conta_crm_dato_ver_apunte from anon;
revoke insert, update, delete on public.conta_crm_dato_ver_apunte from authenticated;
grant select on public.conta_crm_dato_ver_apunte to authenticated;

create or replace function public.conta_crm_dato_ver(p_cuenta uuid, p_party uuid, p_clave text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare a record; v jsonb;
begin
  if auth.uid() is not null and not coalesce(p_cuenta = any (public.current_user_account_ids()::uuid[]), false) then
    raise exception 'CRM28: esta cuenta no es tuya.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.party where id = p_party and account_id = p_cuenta) then
    raise exception 'Este cliente no está en esta cuenta.' using errcode = 'P0002';
  end if;
  select at.* into a from public.conta_crm_atributo at join public.conta_crm_objeto o on o.id = at.objeto_id
   where o.account_id = p_cuenta and o.clave = 'cliente' and at.clave = p_clave;
  if a.id is null then raise exception 'Ese campo no está en la ficha.' using errcode = 'P0002'; end if;
  if a.sensible and not coalesce(public._conta_crm_ve_sensibles(p_cuenta), false) then
    raise exception '«%» es un dato delicado: lo ve el administrador o encargado de la cuenta.', a.nombre using errcode = '42501';
  end if;
  select datos -> p_clave into v from public.conta_crm_cliente_dato where party_id = p_party and account_id = p_cuenta;
  if a.sensible and v is not null then
    insert into public.conta_crm_dato_ver_apunte (account_id, party_id, clave, user_id, user_nombre)
    values (p_cuenta, p_party, p_clave, auth.uid(), public.conta_nombre_actor());
  end if;
  return v;
end $$;
revoke all on function public.conta_crm_dato_ver(uuid, uuid, text) from public, anon;
grant execute on function public.conta_crm_dato_ver(uuid, uuid, text) to authenticated, service_role;
