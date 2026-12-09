-- supabase/migrations/20261216T1700_e5d_facturas_predefinidas.sql
--
-- E5d · Definiciones › Parámetros › Facturas predefinidas, como ERP10 (maqueta E5 estado 1; captura de ERP10 de Julio del
-- 07/12; plan claude/plan_e5_parametros_series_07-12.md). SOLO AÑADE: una tabla nueva, sus filas y tres funciones nuevas.
-- No cambia ninguna tabla ni función que exista.
--
--   1. conta_factura_predefinida: las predefinidas de cada empresa, varias por tipo (recibidas / expedidas) y UNA «por
--      defecto» por tipo (índice único parcial). Los campos de ERP10: serie, nombre, tipo, por defecto, cobro/pago directo,
--      suplidos, % IVA deducible (casilla + valor), tipo de operación, tipo de IVA (por el código de la tabla tax_rate),
--      fechas (Utilizar Introducción / Operación; Contable y Fiscal: introducción, factura u operación), subcuenta de
--      gasto/ingreso, concepto del proveedor/cliente y del gasto/ingreso, y el cobro/pago directo (serie, subcuenta y
--      concepto).
--      Sembrada para TODAS las empresas con lo que Sumied hace HOY (que nada cambie para nadie, Julio 08/12):
--        · 2 «Facturas recibidas», por defecto: serie 2; sin subcuenta, sin tipo de operación ni de IVA (los pone el
--          proveedor o cada línea, como hoy); % deducible sin marcar (el 100 %, o lo que diga la factura); fecha contable
--          y fiscal, la de la factura; pago directo sin marcar, con la serie de tesorería de la empresa (bank_settings:
--          3, o 4 en la que la tenga así) y el concepto «Pago».
--        · 1 «Facturas expedidas», por defecto: serie 1; igual, con «Cobro».
--      Una empresa dada de alta después, sin filas: la lista y el código dan esas mismas dos (caída, como la E5a).
--   2. conta_predefinidas(empresa): la lista con los valores que valen («efectivos»). Es el ÚNICO sitio que los da: cuando
--      lleguen los valores del despacho (E5b2), un campo nombrado en despacho_hereda tomará el del despacho aquí, sin que
--      cambie nadie que la lee. Hoy despacho_hereda va vacío en todas: todo es de la empresa.
--   3. conta_predefinida_guardar: crear o cambiar una. Al marcar «por defecto», la otra de su tipo deja de serlo (en la
--      misma transacción). La serie, entre las que Sumied sabe apuntar (las cinco de la E5a); la subcuenta, del plan de
--      la empresa; el tipo de IVA, de la tabla. Quitar la marca a la única por defecto de su tipo, no.
--   4. conta_predefinida_borrar: cualquiera menos la por defecto de su tipo (primero se marca otra).
--
-- La REGLA DE JULIO (08/12) la aplica quien hace el asiento (el front, lib/predefinidas.ts): en la factura manda lo que
-- tenga el proveedor/cliente en su ficha, campo a campo; si está vacío, el de la predefinida.
--
-- Vuelta atrás: supabase/vuelta-atras/20261216T1700_e5d_facturas_predefinidas.down.sql

-- 1 · La tabla ---------------------------------------------------------------------------
create table if not exists public.conta_factura_predefinida (
  id                    uuid primary key default gen_random_uuid(),
  account_id            uuid not null references public.accounts(id) on delete cascade,
  company_id            uuid not null references public.company(id) on delete cascade,
  tipo                  text not null check (tipo in ('recibidas', 'expedidas')),
  serie                 smallint not null check (serie between 1 and 99),
  nombre                text not null check (btrim(nombre) <> '' and length(nombre) <= 60),
  por_defecto           boolean not null default false,
  directo               boolean not null default false,
  suplidos              boolean not null default false,
  iva_deducible         boolean not null default false,
  iva_deducible_pct     numeric(5, 2) check (iva_deducible_pct is null or iva_deducible_pct between 0 and 100),
  operacion             text check (operacion is null or operacion in ('interior', 'isp_interior', 'intra_bienes', 'intra_servicios', 'fuera_ue', 'exenta')),
  tipo_iva              text,
  utilizar_introduccion boolean not null default false,
  utilizar_operacion    boolean not null default false,
  fecha_contable        text not null default 'factura' check (fecha_contable in ('introduccion', 'factura', 'operacion')),
  fecha_fiscal          text not null default 'factura' check (fecha_fiscal in ('introduccion', 'factura', 'operacion')),
  subcuenta             text check (subcuenta is null or subcuenta ~ '^[0-9]{3,12}$'),
  concepto_tercero      text not null default 'factura' check (concepto_tercero in ('factura')),
  concepto_contrapartida text not null default 'factura' check (concepto_contrapartida in ('factura')),
  directo_serie         smallint check (directo_serie is null or directo_serie between 1 and 99),
  directo_subcuenta     text check (directo_subcuenta is null or directo_subcuenta ~ '^[0-9]{3,12}$'),
  directo_concepto      text not null check (directo_concepto in ('pago', 'cobro')),
  despacho_hereda       text[] not null default '{}',
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  updated_by_name       text,
  constraint conta_factura_predefinida_deducible_a_la_par check (iva_deducible = (iva_deducible_pct is not null)),
  constraint conta_factura_predefinida_fecha_usada check (
    (fecha_contable <> 'introduccion' or utilizar_introduccion) and (fecha_fiscal <> 'introduccion' or utilizar_introduccion)
    and (fecha_contable <> 'operacion' or utilizar_operacion) and (fecha_fiscal <> 'operacion' or utilizar_operacion)),
  constraint conta_factura_predefinida_nombre unique (company_id, tipo, nombre)
);
comment on table public.conta_factura_predefinida is
  'E5d · Las facturas predefinidas de cada empresa, como ERP10 (Parámetros › Facturas predefinidas): varias por tipo y una por defecto. En la factura manda la ficha del proveedor/cliente campo a campo; si está vacío, la predefinida. despacho_hereda: los campos que tomarán el valor del despacho (E5b2); hoy vacío.';
create unique index if not exists conta_factura_predefinida_una_por_defecto
  on public.conta_factura_predefinida (company_id, tipo) where por_defecto;
drop trigger if exists trg_conta_factura_predefinida_misma_cuenta on public.conta_factura_predefinida;
create trigger trg_conta_factura_predefinida_misma_cuenta before insert or update on public.conta_factura_predefinida
  for each row execute function public.conta_misma_cuenta();
alter table public.conta_factura_predefinida enable row level security;
revoke all on public.conta_factura_predefinida from public, anon, authenticated;
grant all on public.conta_factura_predefinida to service_role;
grant select on public.conta_factura_predefinida to authenticated;
drop policy if exists conta_factura_predefinida_select on public.conta_factura_predefinida;
create policy conta_factura_predefinida_select on public.conta_factura_predefinida for select
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));

-- Las dos de siempre de una empresa: lo que Sumied hace hoy. Una sola definición, la usan la siembra y la caída.
create or replace function public._conta_predefinidas_de_siempre(p_company uuid)
returns table (tipo text, serie smallint, nombre text, directo_serie smallint, directo_concepto text)
language sql stable security definer set search_path = public as $$
  select d.tipo, d.serie, d.nombre,
         coalesce((select b.treasury_series from public.bank_settings b where b.company_id = p_company), 3::smallint),
         d.concepto
    from (values ('recibidas'::text, 2::smallint, 'Facturas recibidas'::text, 'pago'::text),
                 ('expedidas', 1::smallint, 'Facturas expedidas', 'cobro')) d(tipo, serie, nombre, concepto)
$$;
revoke all on function public._conta_predefinidas_de_siempre(uuid) from public, anon, authenticated;
grant execute on function public._conta_predefinidas_de_siempre(uuid) to service_role;

-- La siembra: las dos de siempre, para todas las empresas (las que ya tengan una por defecto de su tipo, se quedan).
insert into public.conta_factura_predefinida (account_id, company_id, tipo, serie, nombre, por_defecto, directo_serie, directo_concepto, updated_by_name)
select c.account_id, c.id, d.tipo, d.serie, d.nombre, true, d.directo_serie, d.directo_concepto, 'E5d · lo que hace hoy Sumied'
  from public.company c
 cross join lateral public._conta_predefinidas_de_siempre(c.id) d
 where not exists (select 1 from public.conta_factura_predefinida p where p.company_id = c.id and p.tipo = d.tipo and p.por_defecto)
on conflict do nothing;

-- Una fila en la forma que leen el front y la prueba.
create or replace function public._conta_predefinida_json(p public.conta_factura_predefinida)
returns jsonb language sql stable set search_path = public as $$
  select jsonb_build_object(
    'id', p.id, 'tipo', p.tipo, 'serie', p.serie, 'nombre', p.nombre, 'por_defecto', p.por_defecto, 'directo', p.directo,
    'suplidos', p.suplidos, 'iva_deducible', p.iva_deducible, 'iva_deducible_pct', p.iva_deducible_pct, 'operacion', p.operacion,
    'tipo_iva', p.tipo_iva, 'utilizar_introduccion', p.utilizar_introduccion, 'utilizar_operacion', p.utilizar_operacion,
    'fecha_contable', p.fecha_contable, 'fecha_fiscal', p.fecha_fiscal, 'subcuenta', p.subcuenta,
    'subcuenta_nombre', (select a.name from public.company_account a where a.company_id = p.company_id and a.code = p.subcuenta limit 1),
    'concepto_tercero', p.concepto_tercero, 'concepto_contrapartida', p.concepto_contrapartida, 'directo_serie', p.directo_serie,
    'directo_subcuenta', p.directo_subcuenta,
    'directo_subcuenta_nombre', (select a.name from public.company_account a where a.company_id = p.company_id and a.code = p.directo_subcuenta limit 1),
    'directo_concepto', p.directo_concepto,
    -- Hoy todo es de la empresa; con el despacho (E5b2), 'despacho' en los campos de despacho_hereda.
    'origen', 'empresa', 'despacho_hereda', to_jsonb(p.despacho_hereda),
    'updated_at', p.updated_at, 'updated_by_name', p.updated_by_name)
$$;
revoke all on function public._conta_predefinida_json(public.conta_factura_predefinida) from public, anon, authenticated;
grant execute on function public._conta_predefinida_json(public.conta_factura_predefinida) to service_role;

-- 2 · La lista (los valores que valen) ------------------------------------------------------
create or replace function public.conta_predefinidas(p_company uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_acc uuid; v_r jsonb;
begin
  select account_id into v_acc from public.company where id = p_company;
  if v_acc is null or not (coalesce(auth.role(), '') = 'service_role' or public.belongs_to_account(v_acc)) then
    raise exception 'Esa empresa no está.' using errcode = 'P0002';
  end if;
  with filas as (
    select public._conta_predefinida_json(p) j, p.tipo, p.serie, p.nombre
      from public.conta_factura_predefinida p where p.company_id = p_company
    union all
    -- Caída: el tipo sin ninguna fila (empresa de después de la siembra) da la de siempre, sin id.
    select jsonb_build_object('id', null, 'tipo', d.tipo, 'serie', d.serie, 'nombre', d.nombre, 'por_defecto', true, 'directo', false,
             'suplidos', false, 'iva_deducible', false, 'iva_deducible_pct', null, 'operacion', null, 'tipo_iva', null,
             'utilizar_introduccion', false, 'utilizar_operacion', false, 'fecha_contable', 'factura', 'fecha_fiscal', 'factura',
             'subcuenta', null, 'subcuenta_nombre', null, 'concepto_tercero', 'factura', 'concepto_contrapartida', 'factura',
             'directo_serie', d.directo_serie, 'directo_subcuenta', null, 'directo_subcuenta_nombre', null,
             'directo_concepto', d.directo_concepto, 'origen', 'serie', 'despacho_hereda', '[]'::jsonb, 'updated_at', null, 'updated_by_name', null),
           d.tipo, d.serie, d.nombre
      from public._conta_predefinidas_de_siempre(p_company) d
     where not exists (select 1 from public.conta_factura_predefinida p where p.company_id = p_company and p.tipo = d.tipo)
  )
  select coalesce(jsonb_agg(f.j order by f.tipo = 'recibidas', f.serie, f.nombre), '[]'::jsonb) into v_r from filas f;
  return jsonb_build_object('predefinidas', v_r);
end $$;
comment on function public.conta_predefinidas(uuid) is
  'E5d · Las facturas predefinidas de una empresa con los valores que valen (las dos de siempre si no tiene filas). El único sitio que los da: con el despacho (E5b2), aquí se resolverá la herencia.';
revoke all on function public.conta_predefinidas(uuid) from public, anon;
grant execute on function public.conta_predefinidas(uuid) to authenticated, service_role;

-- 3 · Guardar ----------------------------------------------------------------------------------
create or replace function public.conta_predefinida_guardar(p_company uuid, p_id uuid, p_datos jsonb, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_acc uuid; v_quien text; v_antes public.conta_factura_predefinida; v_p public.conta_factura_predefinida;
  v_tipo text := p_datos ->> 'tipo';
  v_nombre text := btrim(coalesce(p_datos ->> 'nombre', ''));
  v_serie smallint;
  v_defecto boolean := coalesce((p_datos ->> 'por_defecto')::boolean, false);
  v_ded boolean := coalesce((p_datos ->> 'iva_deducible')::boolean, false);
  v_pct numeric := nullif(p_datos ->> 'iva_deducible_pct', '')::numeric;
  v_sub text := nullif(btrim(coalesce(p_datos ->> 'subcuenta', '')), '');
  v_dsub text := nullif(btrim(coalesce(p_datos ->> 'directo_subcuenta', '')), '');
  v_iva text := nullif(btrim(coalesce(p_datos ->> 'tipo_iva', '')), '');
  v_dserie smallint := nullif(p_datos ->> 'directo_serie', '')::smallint;
  v_otra text;
begin
  select account_id into v_acc from public.company where id = p_company;
  if v_acc is null or not public.belongs_to_account(v_acc) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_acc) then
    raise exception 'Solo un administrador o un encargado de la cuenta cambia las facturas predefinidas.' using errcode = '42501';
  end if;
  if p_id is not null then
    select * into v_antes from public.conta_factura_predefinida where id = p_id and company_id = p_company;
    if v_antes.id is null then raise exception 'Esa predefinida no está (puede que otra persona la haya borrado).' using errcode = 'P0002'; end if;
    v_tipo := v_antes.tipo;  -- el tipo no se cambia: una de recibidas no pasa a expedidas
  end if;
  if v_tipo is null or v_tipo not in ('recibidas', 'expedidas') then raise exception 'Falta el tipo de facturas: recibidas o expedidas.' using errcode = '22023'; end if;
  if v_nombre = '' then raise exception 'Falta el nombre de la predefinida.' using errcode = '22023'; end if;
  if length(v_nombre) > 60 then raise exception 'El nombre de la predefinida es de 60 letras como mucho.' using errcode = '22023'; end if;
  v_serie := nullif(p_datos ->> 'serie', '')::smallint;
  if v_serie is null or not exists (select 1 from public._conta_series_de_siempre() d where d.codigo = v_serie) then
    raise exception 'La serie tiene que ser una de las que Sumied sabe apuntar: 1, 2, 3, 4 o 9.' using errcode = '22023';
  end if;
  if v_dserie is not null and not exists (select 1 from public._conta_series_de_siempre() d where d.codigo = v_dserie) then
    raise exception 'La serie del % directo tiene que ser 1, 2, 3, 4 o 9.', case when v_tipo = 'recibidas' then 'pago' else 'cobro' end using errcode = '22023';
  end if;
  if v_ded and (v_pct is null or v_pct < 0 or v_pct > 100) then
    raise exception 'Con «%% IVA deducible» marcado, pon su %% (de 0 a 100).' using errcode = '22023';
  end if;
  if not v_ded then v_pct := null; end if;
  if v_sub is not null and not exists (select 1 from public.company_account a where a.company_id = p_company and a.code = v_sub) then
    raise exception 'La subcuenta % no está en el plan de la empresa.', v_sub using errcode = '22023';
  end if;
  if v_dsub is not null and not exists (select 1 from public.company_account a where a.company_id = p_company and a.code = v_dsub) then
    raise exception 'La subcuenta % no está en el plan de la empresa.', v_dsub using errcode = '22023';
  end if;
  if v_iva is not null and not exists (select 1 from public.tax_rate t where t.code = v_iva and (t.is_system or t.account_id = v_acc)) then
    raise exception 'El tipo de IVA «%» no está en la tabla.', v_iva using errcode = '22023';
  end if;
  v_quien := coalesce(nullif(btrim(p_quien_nombre), ''), (select display_name from public.user_profiles where user_id = auth.uid() and account_id = v_acc limit 1));
  -- La empresa de después de la siembra (sin filas de un tipo): antes de nada, su predefinida de siempre, como la ve en la
  -- lista (caída). Si lo que se guarda es esa misma (el mismo tipo y nombre, sin id), se guarda encima.
  if p_id is null then
    with ins as (
      insert into public.conta_factura_predefinida (account_id, company_id, tipo, serie, nombre, por_defecto, directo_serie, directo_concepto, updated_by_name)
      select v_acc, p_company, d.tipo, d.serie, d.nombre, true, d.directo_serie, d.directo_concepto, 'E5d · lo que hace hoy Sumied'
        from public._conta_predefinidas_de_siempre(p_company) d
       where not exists (select 1 from public.conta_factura_predefinida p where p.company_id = p_company and p.tipo = d.tipo)
      returning id, tipo, nombre)
    select id into p_id from ins where tipo = v_tipo and nombre = v_nombre;
    if p_id is not null then select * into v_antes from public.conta_factura_predefinida where id = p_id; end if;
  end if;
  -- Quitar la marca a la única por defecto de su tipo, no: siempre hay una que sale al meter una factura.
  if p_id is not null and v_antes.por_defecto and not v_defecto then
    raise exception 'Tiene que haber una predefinida por defecto de %: marca otra como «Por defecto» y esta deja de serlo sola.', v_tipo using errcode = '23514';
  end if;
  if v_defecto then
    update public.conta_factura_predefinida set por_defecto = false, updated_at = now(), updated_by_name = v_quien
     where company_id = p_company and tipo = v_tipo and por_defecto and id is distinct from p_id
     returning nombre into v_otra;
  end if;
  if p_id is null then
    insert into public.conta_factura_predefinida (account_id, company_id, tipo, serie, nombre, por_defecto, directo, suplidos, iva_deducible,
      iva_deducible_pct, operacion, tipo_iva, utilizar_introduccion, utilizar_operacion, fecha_contable, fecha_fiscal, subcuenta,
      concepto_tercero, concepto_contrapartida, directo_serie, directo_subcuenta, directo_concepto, updated_by_name)
    values (v_acc, p_company, v_tipo, v_serie, v_nombre, v_defecto,
      coalesce((p_datos ->> 'directo')::boolean, false), coalesce((p_datos ->> 'suplidos')::boolean, false), v_ded, v_pct,
      nullif(p_datos ->> 'operacion', ''), v_iva,
      coalesce((p_datos ->> 'utilizar_introduccion')::boolean, false), coalesce((p_datos ->> 'utilizar_operacion')::boolean, false),
      coalesce(nullif(p_datos ->> 'fecha_contable', ''), 'factura'), coalesce(nullif(p_datos ->> 'fecha_fiscal', ''), 'factura'), v_sub,
      'factura', 'factura', v_dserie, v_dsub, case when v_tipo = 'recibidas' then 'pago' else 'cobro' end, v_quien)
    returning * into v_p;
  else
    update public.conta_factura_predefinida set
      serie = v_serie, nombre = v_nombre, por_defecto = v_defecto,
      directo = coalesce((p_datos ->> 'directo')::boolean, false), suplidos = coalesce((p_datos ->> 'suplidos')::boolean, false),
      iva_deducible = v_ded, iva_deducible_pct = v_pct, operacion = nullif(p_datos ->> 'operacion', ''), tipo_iva = v_iva,
      utilizar_introduccion = coalesce((p_datos ->> 'utilizar_introduccion')::boolean, false),
      utilizar_operacion = coalesce((p_datos ->> 'utilizar_operacion')::boolean, false),
      fecha_contable = coalesce(nullif(p_datos ->> 'fecha_contable', ''), 'factura'), fecha_fiscal = coalesce(nullif(p_datos ->> 'fecha_fiscal', ''), 'factura'),
      subcuenta = v_sub, directo_serie = v_dserie, directo_subcuenta = v_dsub, updated_at = now(), updated_by_name = v_quien
     where id = p_id
    returning * into v_p;
  end if;
  return jsonb_build_object('predefinida', public._conta_predefinida_json(v_p),
    'texto', format('%s la predefinida «%s» (serie %s, %s)%s.',
      case when p_id is null then 'Creada' else 'Guardada' end, v_nombre, v_serie, v_tipo,
      case when v_otra is not null then format('; ahora es la por defecto de %s, en lugar de «%s»', v_tipo, v_otra)
           when v_defecto then format('; es la por defecto de %s', v_tipo) else '' end));
exception when unique_violation then
  raise exception 'Ya hay otra predefinida de % que se llama «%».', v_tipo, v_nombre using errcode = '23505';
end $$;
comment on function public.conta_predefinida_guardar(uuid, uuid, jsonb, text) is
  'E5d · Crea (p_id null) o cambia una factura predefinida de la empresa. Al marcar «por defecto», la otra de su tipo deja de serlo. Administrador o encargado.';
revoke all on function public.conta_predefinida_guardar(uuid, uuid, jsonb, text) from public, anon;
grant execute on function public.conta_predefinida_guardar(uuid, uuid, jsonb, text) to authenticated, service_role;

-- 4 · Borrar -------------------------------------------------------------------------------------
create or replace function public.conta_predefinida_borrar(p_company uuid, p_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_acc uuid; v_p public.conta_factura_predefinida;
begin
  select account_id into v_acc from public.company where id = p_company;
  if v_acc is null or not public.belongs_to_account(v_acc) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_acc) then
    raise exception 'Solo un administrador o un encargado de la cuenta borra facturas predefinidas.' using errcode = '42501';
  end if;
  select * into v_p from public.conta_factura_predefinida where id = p_id and company_id = p_company;
  if v_p.id is null then raise exception 'Esa predefinida no está.' using errcode = 'P0002'; end if;
  if v_p.por_defecto then
    raise exception '«%» es la por defecto de %: marca otra como «Por defecto» antes de borrarla.', v_p.nombre, v_p.tipo using errcode = '23503';
  end if;
  delete from public.conta_factura_predefinida where id = p_id;
  return jsonb_build_object('id', p_id, 'texto', format('Borrada la predefinida «%s» (%s).', v_p.nombre, v_p.tipo));
end $$;
comment on function public.conta_predefinida_borrar(uuid, uuid) is
  'E5d · Borra una factura predefinida de la empresa (nunca la por defecto de su tipo). Administrador o encargado.';
revoke all on function public.conta_predefinida_borrar(uuid, uuid) from public, anon;
grant execute on function public.conta_predefinida_borrar(uuid, uuid) to authenticated, service_role;
