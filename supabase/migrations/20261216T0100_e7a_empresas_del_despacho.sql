-- supabase/migrations/20261216T0100_e7a_empresas_del_despacho.sql
--
-- E7a · Selección de empresa (maqueta E7, estados 1, 1b, 2 y 3; decisión de Julio del 08/12). SOLO AÑADE: una columna con
-- valor por defecto en accounts, dos tablas nuevas y siete funciones nuevas. No cambia ninguna fila ni ninguna función que
-- exista. Nada en el camino del pedido.
--
-- EL MODELO (las empresas del despacho viven en Sumied; ERP10 es provisional y en la E7b solo alimentará la lista):
--
--   1. conta_despacho_empresa: UNA fila por empresa del despacho.
--        · account_id   el despacho (la cuenta que lleva las empresas: accounts.tax_advisor_since).
--        · codigo       su código en el despacho (el de ERP10, «1000»); único dentro del despacho. Nulo: sin código aún.
--        · origen       de dónde salió en la lista: 'erp10' (la trajo la lista de ERP10) o 'sumied' (se dio de alta aquí).
--        · company_id   la empresa de Sumied donde lleva su contabilidad: POR EMPRESA, también cuando es de otra cuenta
--                       («tiene su propia cuenta en Sumied»). Nula: aún no está en Sumied (la E7b trae las de ERP10).
--        · party_id     su ficha de cliente del despacho (conta_gestoria_cliente), si la tiene.
--        · responsable_id  la persona del despacho que la lleva (dato nuevo de Sumied; ERP10 no lo tiene).
--      Sustituye a conta_gestoria_cliente.cuenta_propia_account_id, que enlaza POR CUENTA y no sabe cuál de las sociedades
--      de una cuenta es la del cliente (una cuenta con tres sociedades). Esa columna no se toca en esta tanda (la lee el
--      portal del cliente): se retira en la siguiente, en dos pasos, cuando el portal lea de aquí.
--      Las empresas de la propia cuenta del despacho son siempre suyas: la lista las enseña aunque aún no tengan fila
--      (una dada de alta mañana sale sola); la fila se crea al ponerle código o responsable.
--
--   2. conta_empresa_usuario: por persona y empresa de Sumied, si la tiene FIJADA (la estrella) y cuándo la abrió por
--      última vez (las «Últimas que has abierto» y la «Última vez abierta» de la ficha). Por empresa de Sumied: sirve igual
--      a un despacho que a quien lleva solo su contabilidad.
--
--   3. accounts.despacho_empresas_de: el ajuste del despacho, «Las empresas vienen de ERP10» ('erp10') o «se llevan en
--      Sumied» ('sumied', de fábrica). Con 'erp10' salen, apagados hasta la E7b, «Leer la lista de ERP10» y «Traerla de
--      ERP10».
--
--   La lista enseña la razón social (como la rejilla de ERP10) y, aparte, el nombre comercial.
--
--   Funciones (todas security definer; nadie escribe en las tablas a pelo):
--      · conta_seleccion_empresas()                      la lista de la ventana y de Despacho › Empresas
--      · conta_empresa_fijar(empresa, fijada)            la estrella, de quien entra
--      · conta_empresa_abierta(empresa)                  apunta que la ha abierto (las últimas)
--      · conta_despacho_responsables(despacho)           las personas del despacho, para elegir responsable
--      · conta_despacho_empresa_responsable(despacho, empresa, persona)  pone o quita el responsable
--      · conta_despacho_empresa_enlazar(despacho, empresa_antes, empresa_nueva)  «Tiene su propia cuenta en Sumied · Cambiar»
--      · conta_despacho_empresas_de_poner(despacho, de)  el ajuste (solo su administrador)
--
-- Vuelta atrás: supabase/vuelta-atras/20261216T0100_e7a_empresas_del_despacho.down.sql
-- Prueba (rollback): supabase/staging/sql/20261216_e7a_empresas_del_despacho_prueba.sql

-- 1 · El ajuste del despacho ───────────────────────────────────────────────────────────────────────────────────────────
alter table public.accounts add column if not exists despacho_empresas_de text not null default 'sumied'
  constraint accounts_despacho_empresas_de_check check (despacho_empresas_de in ('erp10', 'sumied'));
comment on column public.accounts.despacho_empresas_de is
  'E7a · De dónde vienen las empresas del despacho: ''erp10'' (la lista de ERP10, mientras dure) o ''sumied'' (se llevan aquí). De fábrica, sumied.';

-- 2 · Las empresas del despacho ────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.conta_despacho_empresa (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  codigo text check (codigo ~ '^[0-9A-Za-z]{1,10}$'),
  origen text not null default 'sumied' check (origen in ('erp10', 'sumied')),
  company_id uuid references public.company(id) on delete set null,
  party_id uuid references public.party(id) on delete set null,
  -- Sin clave ajena a auth.users (como cambiado_por): con ella, crear o quitar la tabla bloquea la de las entradas.
  responsable_id uuid,
  creado_en timestamptz not null default now(),
  creado_por uuid,
  cambiado_en timestamptz not null default now(),
  cambiado_por uuid,
  constraint conta_despacho_empresa_codigo_key unique (account_id, codigo),
  constraint conta_despacho_empresa_company_key unique (account_id, company_id),
  constraint conta_despacho_empresa_party_key unique (account_id, party_id)
);
comment on table public.conta_despacho_empresa is
  'E7a · Una fila por empresa del despacho (account_id): su código, de dónde salió (erp10/sumied), la empresa de Sumied donde lleva su contabilidad (por EMPRESA, aunque sea de otra cuenta), su ficha de cliente y su responsable. Se escribe solo con las funciones conta_despacho_empresa_*.';
alter table public.conta_despacho_empresa enable row level security;
drop policy if exists conta_despacho_empresa_leer on public.conta_despacho_empresa;
create policy conta_despacho_empresa_leer on public.conta_despacho_empresa for select to authenticated
  using (exists (select 1 from public.user_profiles up where up.user_id = auth.uid() and up.account_id = conta_despacho_empresa.account_id
                   and coalesce(up.active, true) and up.suspended_at is null));
revoke all on public.conta_despacho_empresa from anon;
grant select on public.conta_despacho_empresa to authenticated;

-- 3 · Fijadas y últimas, por persona ───────────────────────────────────────────────────────────────────────────────────
create table if not exists public.conta_empresa_usuario (
  user_id uuid not null,
  company_id uuid not null references public.company(id) on delete cascade,
  fijada boolean not null default false,
  abierta_en timestamptz,
  primary key (user_id, company_id)
);
comment on table public.conta_empresa_usuario is
  'E7a · Por persona y empresa de Sumied: si la tiene fijada arriba (la estrella) y cuándo la abrió por última vez (las últimas que ha abierto). Se escribe solo con conta_empresa_fijar y conta_empresa_abierta.';
alter table public.conta_empresa_usuario enable row level security;
drop policy if exists conta_empresa_usuario_leer on public.conta_empresa_usuario;
create policy conta_empresa_usuario_leer on public.conta_empresa_usuario for select to authenticated using (user_id = auth.uid());
revoke all on public.conta_empresa_usuario from anon;
grant select on public.conta_empresa_usuario to authenticated;

-- 4 · Las funciones ────────────────────────────────────────────────────────────────────────────────────────────────────

-- ¿Es de la cuenta (activo y sin suspender)?
create or replace function public._conta_es_de_la_cuenta(p_account uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and exists (
    select 1 from public.user_profiles up
     where up.user_id = auth.uid() and up.account_id = p_account and coalesce(up.active, true) and up.suspended_at is null)
$$;
revoke all on function public._conta_es_de_la_cuenta(uuid) from public, anon;
grant execute on function public._conta_es_de_la_cuenta(uuid) to authenticated;

-- El despacho de quien entra: la cuenta abierta si es un despacho; si no, el primero de los suyos (por nombre). Nulo: no
-- es de ningún despacho (lleva solo su contabilidad).
create or replace function public._conta_mi_despacho()
returns uuid language sql stable security definer set search_path = public as $$
  select a.id from public.accounts a
   where a.tax_advisor_since is not null and a.deleted_at is null and public._conta_es_de_la_cuenta(a.id)
   order by (a.id = public._cuenta_activa()) desc, a.name
   limit 1
$$;
revoke all on function public._conta_mi_despacho() from public, anon;
grant execute on function public._conta_mi_despacho() to authenticated;

create or replace function public.conta_seleccion_empresas()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_desp uuid;
  v_filas jsonb;
begin
  if v_uid is null then raise exception 'Hay que entrar para elegir empresa.' using errcode = '42501'; end if;
  v_desp := public._conta_mi_despacho();

  with base as (
    -- Con despacho: sus filas y las empresas de su propia cuenta que aún no tienen fila.
    select d.id registro, d.codigo, d.origen, d.company_id, d.party_id, d.responsable_id
      from public.conta_despacho_empresa d where v_desp is not null and d.account_id = v_desp
    union all
    select null, null, 'sumied', c.id, null, null
      from public.company c
     where v_desp is not null and c.account_id = v_desp
       and not exists (select 1 from public.conta_despacho_empresa d where d.account_id = v_desp and d.company_id = c.id)
    union all
    -- Sin despacho: las empresas de las cuentas de quien entra (como mis_empresas).
    select null, null, 'sumied', c.id, null, null
      from public.company c join public.user_profiles up on up.account_id = c.account_id
     where v_desp is null and up.user_id = v_uid and coalesce(up.active, true) and up.suspended_at is null
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'registro', b.registro,
      'codigo', b.codigo,
      'origen', b.origen,
      'empresa', c.id,
      'cuenta', c.account_id,
      'cuenta_nombre', a.name,
      'nombre', coalesce(nullif(c.legal_name, ''), nullif(c.trade_name, ''), p.name),
      'comercial', nullif(c.trade_name, ''),
      'nif', coalesce(c.tax_id, p.tax_id),
      'poblacion', c.fiscal_city,
      'provincia', c.fiscal_province,
      'activa', coalesce(c.is_active, true),
      'puede_abrir', c.id is not null and public._conta_es_de_la_cuenta(c.account_id),
      'contabilidad_desde', (select min(f.starts_on) from public.fiscal_year f where f.company_id = c.id),
      'ejercicio_abierto', (select max(f.code) from public.fiscal_year f where f.company_id = c.id and f.status <> 'closed'),
      -- El responsable, solo si sigue siendo del despacho (si se fue, la empresa sale sin responsable).
      'responsable', (select up.user_id from public.user_profiles up where up.user_id = b.responsable_id and up.account_id = v_desp limit 1),
      'responsable_nombre', (select coalesce(nullif(up.display_name, ''), 'Sin nombre') from public.user_profiles up where up.user_id = b.responsable_id and up.account_id = v_desp limit 1),
      'fijada', coalesce(eu.fijada, false),
      'abierta_en', eu.abierta_en,
      'ultima_en', ult.abierta_en,
      'ultima_quien', ult.quien)
    order by b.codigo nulls last, coalesce(nullif(c.legal_name, ''), nullif(c.trade_name, ''), p.name)), '[]'::jsonb)
    into v_filas
    from base b
    left join public.company c on c.id = b.company_id
    left join public.accounts a on a.id = c.account_id
    left join public.party p on p.id = b.party_id
    left join public.conta_empresa_usuario eu on eu.user_id = v_uid and eu.company_id = c.id
    left join lateral (
      select x.abierta_en, coalesce(up.display_name, 'otra persona') quien
        from public.conta_empresa_usuario x
        left join public.user_profiles up on up.user_id = x.user_id and up.account_id = coalesce(v_desp, c.account_id)
       where x.company_id = c.id and x.abierta_en is not null
       order by x.abierta_en desc limit 1) ult on true
   where a.deleted_at is null or c.id is null;

  return jsonb_build_object(
    'despacho', case when v_desp is null then null else (
      select jsonb_build_object('id', a.id, 'nombre', a.name, 'logo', a.logo_url, 'empresas_de', a.despacho_empresas_de,
                                'administrador', public.current_user_es_admin_de(a.id))
        from public.accounts a where a.id = v_desp) end,
    'empresas', v_filas);
end $$;
comment on function public.conta_seleccion_empresas() is
  'E7a · La lista de «Selección de empresa» y de Despacho › Empresas. Con despacho: sus empresas (conta_despacho_empresa y las de su propia cuenta); sin despacho: las empresas de las cuentas de quien entra. Con lo de cada persona: fijada y última vez abierta.';
revoke all on function public.conta_seleccion_empresas() from public, anon;
grant execute on function public.conta_seleccion_empresas() to authenticated;

-- ¿Puede quien entra ver esta empresa en su lista? (de una de sus cuentas, o de su despacho)
create or replace function public._conta_empresa_en_mi_lista(p_company uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.company c where c.id = p_company and public._conta_es_de_la_cuenta(c.account_id))
      or exists (select 1 from public.conta_despacho_empresa d where d.company_id = p_company and d.account_id = public._conta_mi_despacho())
$$;
revoke all on function public._conta_empresa_en_mi_lista(uuid) from public, anon;
grant execute on function public._conta_empresa_en_mi_lista(uuid) to authenticated;

create or replace function public.conta_empresa_fijar(p_company uuid, p_fijada boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public._conta_empresa_en_mi_lista(p_company) then
    raise exception 'Esa empresa no está en tu lista.' using errcode = '42501';
  end if;
  insert into public.conta_empresa_usuario (user_id, company_id, fijada) values (auth.uid(), p_company, coalesce(p_fijada, false))
  on conflict (user_id, company_id) do update set fijada = excluded.fijada;
  return jsonb_build_object('fijada', coalesce(p_fijada, false),
    'texto', case when p_fijada then 'Fijada arriba.' else 'Ya no está fijada.' end);
end $$;
comment on function public.conta_empresa_fijar(uuid, boolean) is 'E7a · La estrella de «Selección de empresa»: fija (o suelta) una empresa arriba, para quien entra.';
revoke all on function public.conta_empresa_fijar(uuid, boolean) from public, anon;
grant execute on function public.conta_empresa_fijar(uuid, boolean) to authenticated;

create or replace function public.conta_empresa_abierta(p_company uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public._conta_empresa_en_mi_lista(p_company) then
    raise exception 'Esa empresa no está en tu lista.' using errcode = '42501';
  end if;
  insert into public.conta_empresa_usuario (user_id, company_id, abierta_en) values (auth.uid(), p_company, now())
  on conflict (user_id, company_id) do update set abierta_en = excluded.abierta_en;
end $$;
comment on function public.conta_empresa_abierta(uuid) is 'E7a · Apunta que quien entra ha abierto esta empresa (las «Últimas que has abierto»).';
revoke all on function public.conta_empresa_abierta(uuid) from public, anon;
grant execute on function public.conta_empresa_abierta(uuid) to authenticated;

create or replace function public.conta_despacho_responsables(p_despacho uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when not public._conta_es_de_la_cuenta(p_despacho) then '[]'::jsonb else coalesce((
    select jsonb_agg(jsonb_build_object('id', up.user_id, 'nombre', coalesce(nullif(up.display_name, ''), 'Sin nombre')) order by up.display_name)
      from public.user_profiles up
     where up.account_id = p_despacho and coalesce(up.active, true) and up.suspended_at is null and up.user_id is not null), '[]'::jsonb) end
$$;
comment on function public.conta_despacho_responsables(uuid) is 'E7a · Las personas del despacho (activas), para elegir el responsable de una empresa.';
revoke all on function public.conta_despacho_responsables(uuid) from public, anon;
grant execute on function public.conta_despacho_responsables(uuid) to authenticated;

-- La fila de una empresa del despacho; si es de su propia cuenta y aún no la tiene, se crea.
create or replace function public._conta_despacho_fila(p_despacho uuid, p_company uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  select d.id into v_id from public.conta_despacho_empresa d where d.account_id = p_despacho and d.company_id = p_company;
  if v_id is not null then return v_id; end if;
  if not exists (select 1 from public.company c where c.id = p_company and c.account_id = p_despacho) then
    raise exception 'Esa empresa no es del despacho.' using errcode = '22023';
  end if;
  insert into public.conta_despacho_empresa (account_id, origen, company_id, creado_por, cambiado_por)
  values (p_despacho, 'sumied', p_company, auth.uid(), auth.uid()) returning id into v_id;
  return v_id;
end $$;
revoke all on function public._conta_despacho_fila(uuid, uuid) from public, anon, authenticated;

create or replace function public.conta_despacho_empresa_responsable(p_despacho uuid, p_company uuid, p_persona uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_nombre text;
begin
  if not public._conta_es_de_la_cuenta(p_despacho) or not exists (select 1 from public.accounts a where a.id = p_despacho and a.tax_advisor_since is not null) then
    raise exception 'El responsable lo pone alguien del despacho.' using errcode = '42501';
  end if;
  if p_persona is not null then
    select coalesce(nullif(up.display_name, ''), 'Sin nombre') into v_nombre from public.user_profiles up
     where up.user_id = p_persona and up.account_id = p_despacho and coalesce(up.active, true) and up.suspended_at is null limit 1;
    if v_nombre is null then raise exception 'El responsable tiene que ser una persona del despacho.' using errcode = '22023'; end if;
  end if;
  v_id := public._conta_despacho_fila(p_despacho, p_company);
  update public.conta_despacho_empresa set responsable_id = p_persona, cambiado_en = now(), cambiado_por = auth.uid() where id = v_id;
  return jsonb_build_object('responsable', p_persona, 'nombre', v_nombre,
    'texto', case when p_persona is null then 'Quitado el responsable.' else 'Responsable: ' || v_nombre || '.' end);
end $$;
comment on function public.conta_despacho_empresa_responsable(uuid, uuid, uuid) is 'E7a · Pone (o quita, con null) la persona del despacho que lleva una empresa.';
revoke all on function public.conta_despacho_empresa_responsable(uuid, uuid, uuid) from public, anon;
grant execute on function public.conta_despacho_empresa_responsable(uuid, uuid, uuid) to authenticated;

-- «Tiene su propia cuenta en Sumied · Cambiar»: la empresa de Sumied donde lleva su contabilidad pasa a ser otra (de una
-- cuenta de la que quien lo cambia también es). Las de la propia cuenta del despacho no se cambian: son suyas.
create or replace function public.conta_despacho_empresa_enlazar(p_despacho uuid, p_antes uuid, p_nueva uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_nombre text;
begin
  if not public._conta_es_de_la_cuenta(p_despacho) or not exists (select 1 from public.accounts a where a.id = p_despacho and a.tax_advisor_since is not null) then
    raise exception 'Esto lo cambia alguien del despacho.' using errcode = '42501';
  end if;
  select d.id into v_id from public.conta_despacho_empresa d where d.account_id = p_despacho and d.company_id = p_antes;
  if v_id is null then raise exception 'Esa empresa no está en la lista del despacho.' using errcode = 'P0002'; end if;
  if exists (select 1 from public.company c where c.id = p_antes and c.account_id = p_despacho) then
    raise exception 'Es una empresa de la propia cuenta del despacho: no se enlaza con otra.' using errcode = '22023';
  end if;
  select coalesce(nullif(c.legal_name, ''), c.trade_name) into v_nombre from public.company c
   where c.id = p_nueva and c.account_id <> p_despacho and public._conta_es_de_la_cuenta(c.account_id);
  if v_nombre is null then raise exception 'Elige una empresa de una cuenta de Sumied en la que tú también estés.' using errcode = '22023'; end if;
  if exists (select 1 from public.conta_despacho_empresa d where d.account_id = p_despacho and d.company_id = p_nueva) then
    raise exception '% ya está en la lista del despacho.', v_nombre using errcode = '23505';
  end if;
  update public.conta_despacho_empresa set company_id = p_nueva, cambiado_en = now(), cambiado_por = auth.uid() where id = v_id;
  return jsonb_build_object('empresa', p_nueva, 'texto', 'Ahora lleva su contabilidad en ' || v_nombre || '.');
end $$;
comment on function public.conta_despacho_empresa_enlazar(uuid, uuid, uuid) is 'E7a · Cambia la empresa de Sumied (de otra cuenta) donde lleva su contabilidad una empresa del despacho.';
revoke all on function public.conta_despacho_empresa_enlazar(uuid, uuid, uuid) from public, anon;
grant execute on function public.conta_despacho_empresa_enlazar(uuid, uuid, uuid) to authenticated;

create or replace function public.conta_despacho_empresas_de_poner(p_despacho uuid, p_de text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.current_user_es_admin_de(p_despacho) then
    raise exception 'De dónde vienen las empresas lo decide el administrador del despacho.' using errcode = '42501';
  end if;
  if p_de not in ('erp10', 'sumied') then raise exception 'Elige «vienen de ERP10» o «se llevan en Sumied».' using errcode = '22023'; end if;
  update public.accounts set despacho_empresas_de = p_de, updated_at = now() where id = p_despacho and tax_advisor_since is not null;
  if not found then raise exception 'No existe ese despacho.' using errcode = 'P0002'; end if;
  return jsonb_build_object('empresas_de', p_de,
    'texto', case when p_de = 'erp10' then 'Las empresas del despacho vienen de ERP10.' else 'Las empresas del despacho se llevan en Sumied.' end);
end $$;
comment on function public.conta_despacho_empresas_de_poner(uuid, text) is 'E7a · El ajuste del despacho: las empresas vienen de ERP10 o se llevan en Sumied. Solo su administrador.';
revoke all on function public.conta_despacho_empresas_de_poner(uuid, text) from public, anon;
grant execute on function public.conta_despacho_empresas_de_poner(uuid, text) to authenticated;
