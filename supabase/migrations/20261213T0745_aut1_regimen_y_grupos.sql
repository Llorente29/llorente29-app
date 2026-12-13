-- supabase/migrations/20261213T0745_aut1_regimen_y_grupos.sql
--
-- AUT1 (13/12) · AUTÓNOMOS, PRIMER PASO: EL RÉGIMEN Y LOS LIBROS, COMO EN ERP10.
--
-- Sumied hasta hoy solo sabía de sociedades: una empresa de un autónomo («self_employed») llevaba igual plan de cuentas y
-- asientos. ERP10 no: la ficha de la empresa tiene «Tipo de régimen» (Plan general, Directa normal, Directa simplificada,
-- Objetiva) y, con estimación, la contabilidad son los libros de ingresos y de gastos, con cada factura y cada «otro
-- ingreso / otro gasto» en su GRUPO (01–09 de ingresos y 01–29 de gastos, que son las casillas del 130).
--
-- SOLO AÑADE (el analizador lo dice «sigue»): no cambia ninguna función ni ningún dato que exista.
--   1. company_tax_profile.tax_regime: el «Tipo de régimen» (columna que admite nulos; nulo = plan general, como hasta hoy).
--   2. conta_grupo_estimacion: el catálogo de grupos de ERP10 (global, sin cuenta: se lee entero), con su tipo, su casilla
--      del 130 y si computa. Los nombres y los tipos, los de ERP10 (Ficheros › Tablas › Ingresos / Gastos).
--   3. company_activity: el número de la actividad en ERP10, su régimen de I.V.A. y sus grupos por defecto (columnas que
--      admiten nulos), como la pestaña Actividades de «Introducción de empresas».
--   4. conta_estimacion_grupo: el grupo (y la actividad) que una persona le pone a una factura emitida o recibida. La factura
--      no se toca (customer_invoice es inalterable una vez emitida): el grupo va aparte, una fila por factura.
--   5. conta_otro_movimiento y sus líneas: «Introducción de otros ingresos / otros gastos» (sin factura: la cuota de
--      autónomos, un seguro, unas dietas), con su número por año, su actividad, su grupo, concepto e importe por línea.
--   6. Las funciones que escriben (un administrador o encargado de la cuenta), que confirman con lo que ha quedado (regla 8):
--      conta_estimacion_grupo_poner, conta_otro_guardar y conta_otro_borrar.
-- Nada en el camino del pedido. Se puede pasar dos veces seguidas (if not exists, create or replace, on conflict).
--
-- La empresa de la autónoma pasa a «Directa simplificada» en otro fichero (20261213T0746, un update: con «autorizo»).
-- Vuelta atrás: supabase/vuelta-atras/20261213T0745_aut1_regimen_y_grupos.down.sql

-- ── 1. El tipo de régimen ──────────────────────────────────────────────────────────────────────────────────────────────
alter table public.company_tax_profile add column if not exists tax_regime text
  constraint company_tax_profile_tax_regime_check
  check (tax_regime is null or tax_regime in ('plan_general', 'directa_normal', 'directa_simplificada', 'objetiva'));
comment on column public.company_tax_profile.tax_regime is
  'AUT1 · El «Tipo de régimen» de ERP10: plan_general (con chart_kind pymes o normal; nulo = esto), directa_normal, directa_simplificada u objetiva (módulos). Con estimación, Contabilidad enseña los libros de ingresos y de gastos, no plan de cuentas ni asientos.';

-- ── 2. Los grupos de ingresos y de gastos ──────────────────────────────────────────────────────────────────────────────
create table if not exists public.conta_grupo_estimacion (
  tipo text not null check (tipo in ('ingresos', 'gastos')),
  codigo text not null check (codigo ~ '^[0-9]{2}$'),
  descripcion text not null,
  -- El «Tipo de ingreso / Tipo de gasto» de ERP10 (el concepto oficial de la casilla).
  tipo_oficial text not null,
  -- La casilla del modelo 130 a la que va: 01 los ingresos computables, 02 los gastos deducibles; nulo, ninguna.
  casilla_130 text check (casilla_130 in ('01', '02')),
  -- «No computable» (ingresos) o «No deducible» (gastos), como ERP10.
  no_computa boolean not null default false,
  -- Gastos: «Recargo» (el grupo lleva recargo de equivalencia).
  recargo boolean not null default false,
  primary key (tipo, codigo)
);
comment on table public.conta_grupo_estimacion is
  'AUT1 · Los grupos de ingresos (01–09) y de gastos (01–29) de ERP10 para los autónomos en estimación, con su tipo oficial, su casilla del 130 y si computa. Catálogo global (sin cuenta): se lee entero.';
alter table public.conta_grupo_estimacion enable row level security;
drop policy if exists conta_grupo_estimacion_leer on public.conta_grupo_estimacion;
create policy conta_grupo_estimacion_leer on public.conta_grupo_estimacion for select to authenticated using (true);
revoke all on public.conta_grupo_estimacion from anon, authenticated;
grant select on public.conta_grupo_estimacion to authenticated;
grant all on public.conta_grupo_estimacion to service_role;

insert into public.conta_grupo_estimacion (tipo, codigo, descripcion, tipo_oficial, casilla_130, no_computa, recargo) values
  ('ingresos', '01', 'INGRESOS DE EXPLOTACIÓN', 'Ingresos de explotación', '01', false, false),
  ('ingresos', '02', 'INGRESOS FINANCIEROS', 'Ingresos financieros de aplazamiento de operaciones', '01', false, false),
  ('ingresos', '03', 'INGRESOS POR SUBVENCIONES', 'Ingresos por subvenciones', '01', false, false),
  ('ingresos', '04', 'INGRESOS SUBVENCIONES CAPITAL', 'Imputaciones de ingresos por subvenciones de capital', '01', false, false),
  ('ingresos', '05', 'AUTOCONSUMO', 'Autoconsumo de bienes y servicios', '01', false, false),
  ('ingresos', '06', 'IVA DEVENGADO', 'IVA devengado', null, true, false),
  ('ingresos', '07', 'OTROS INGRESOS', 'Otros ingresos', '01', false, false),
  ('ingresos', '08', 'TRANSMISIÓN ELEMENTOS', 'Transmisión de elementos patrimoniales', '01', false, false),
  ('ingresos', '09', 'VARIACIÓN EXISTENCIAS POSITIVA', 'Variación de existencias', '01', false, false),
  ('gastos', '01', 'CONSUMOS DE LA EXPLOTACIÓN', 'Compras de mercaderías', '02', false, true),
  ('gastos', '02', 'VARIACIÓN EXISTENCIAS GASTO', 'Variación de existencias', '02', false, false),
  ('gastos', '03', 'OTROS CONSUMOS', 'Otros consumos de explotación', '02', false, false),
  ('gastos', '04', 'SUELDOS Y SALARIOS', 'Sueldos y salarios', '02', false, false),
  ('gastos', '05', 'INDEMNIZACIONES', 'Indemnizaciones', '02', false, false),
  ('gastos', '06', 'DIETAS', 'Dietas y viajes', '02', false, false),
  ('gastos', '07', 'APORTACIÓN SISTEMA PREVISIÓN', 'Aportaciones a sistemas de previsión social', '02', false, false),
  ('gastos', '08', 'SEGURIDAD SOCIAL EMPRESA', 'Seguridad social a cargo de la empresa', '02', false, false),
  ('gastos', '09', 'MUTUAS ALTERNATIVAS', 'Seguridad social o mutualidades alternativas', '02', false, false),
  ('gastos', '10', 'OTROS GASTOS DE PERSONAL', 'Otros gastos de personal', '02', false, false),
  ('gastos', '11', 'GASTOS DE MANUTENCIÓN', 'Gastos de manutención', '02', false, false),
  ('gastos', '12', 'ARRENDAMIENTOS Y CÁNONES', 'Arrendamientos y cánones', '02', false, false),
  ('gastos', '13', 'REPARACIONES Y CONSERVACIÓN', 'Reparaciones y conservación', '02', false, false),
  ('gastos', '14', 'SERVICIOS PROF. INDEPENDIENTES', 'Servicios de profesionales independientes', '02', false, false),
  ('gastos', '15', 'SUMINISTROS', 'Suministros', '02', false, false),
  ('gastos', '16', 'OTROS SUMINISTROS', 'Otros suministros', '02', false, false),
  ('gastos', '17', 'PRIMAS DE SEGURO', 'Primas de seguro', '02', false, false),
  ('gastos', '18', 'OTROS SERVICIOS EXTERIORES', 'Otros servicios exteriores', '02', false, false),
  ('gastos', '19', 'IVA SOPORTADO', 'IVA soportado', null, true, false),
  ('gastos', '20', 'OTROS TRIBUTOS', 'Otros tributos fiscalmente deducibles', '02', false, false),
  ('gastos', '21', 'GASTOS FINANCIEROS', 'Gastos financieros', '02', false, false),
  ('gastos', '22', 'AMORTIZACIÓN INMOV. MATERIAL', 'Dotación amortización inmovilizado material', '02', false, false),
  ('gastos', '23', 'AMORTIZACIÓN INMOV. INMATERIAL', 'Dotación amortización inmovilizado inmaterial', '02', false, false),
  ('gastos', '24', 'PÉRDIDA POR INSOLVENCIA', 'Pérdida por insolvencia', '02', false, false),
  ('gastos', '25', 'INCENTIVOS FISCALES', 'Incentivos fiscales', '02', false, false),
  ('gastos', '26', 'GASTO ACTIV. INTERÉS GENERAL', 'Gastos actividades de interés general', '02', false, false),
  ('gastos', '27', 'OTROS GASTOS', 'Otros conceptos fiscalmente deducibles', '02', false, false),
  ('gastos', '28', 'PROVISIONES', 'Provisiones', '02', false, false),
  -- La compra de un bien de inversión no es gasto del año: se amortiza (grupos 22 y 23). Va al libro, no al 130.
  ('gastos', '29', 'BIEN DE INVERSIÓN', 'Compras de bienes de inversión', null, false, false)
on conflict (tipo, codigo) do nothing;

-- ── 3. Las actividades, como en ERP10 ──────────────────────────────────────────────────────────────────────────────────
alter table public.company_activity add column if not exists erp10_number smallint
  constraint company_activity_erp10_number_check check (erp10_number is null or erp10_number between 1 and 9999);
alter table public.company_activity add column if not exists vat_regime text
  constraint company_activity_vat_regime_check
  check (vat_regime is null or vat_regime in ('general', 'recargo_equivalencia', 'simplificado', 'reagp', 'exento'));
alter table public.company_activity add column if not exists income_group text
  constraint company_activity_income_group_check check (income_group is null or income_group ~ '^[0-9]{2}$');
alter table public.company_activity add column if not exists expense_group text
  constraint company_activity_expense_group_check check (expense_group is null or expense_group ~ '^[0-9]{2}$');
comment on column public.company_activity.erp10_number is 'AUT1 · El número de la actividad en ERP10 (Actividades de «Introducción de empresas»).';
comment on column public.company_activity.vat_regime is 'AUT1 · El régimen de I.V.A. de la actividad (general, recargo_equivalencia, simplificado, reagp, exento).';
comment on column public.company_activity.income_group is 'AUT1 · El grupo de ingresos por defecto de la actividad (conta_grupo_estimacion, tipo ingresos).';
comment on column public.company_activity.expense_group is 'AUT1 · El grupo de gastos por defecto de la actividad (conta_grupo_estimacion, tipo gastos).';

-- ── 4. El grupo de cada factura ────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.conta_estimacion_grupo (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  documento text not null check (documento in ('emitida', 'recibida')),
  -- customer_invoice.id (emitida) o supplier_invoice.id (recibida): lo comprueba conta_estimacion_grupo_poner.
  documento_id uuid not null,
  actividad_id uuid references public.company_activity(id) on delete set null,
  grupo text not null check (grupo ~ '^[0-9]{2}$'),
  cambiado_en timestamptz not null default now(),
  cambiado_por uuid,
  cambiado_por_nombre text,
  unique (documento, documento_id)
);
create index if not exists conta_estimacion_grupo_empresa on public.conta_estimacion_grupo (company_id, documento);
comment on table public.conta_estimacion_grupo is
  'AUT1 · El grupo de ingresos o de gastos (y la actividad) que una persona le pone a una factura emitida o recibida de un autónomo en estimación. Sin fila, el de la serie (conta_erp10_libro_ingresos) o el de su actividad. Se escribe con conta_estimacion_grupo_poner.';
alter table public.conta_estimacion_grupo enable row level security;
drop policy if exists conta_estimacion_grupo_leer on public.conta_estimacion_grupo;
create policy conta_estimacion_grupo_leer on public.conta_estimacion_grupo for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_estimacion_grupo from anon, authenticated;
grant select on public.conta_estimacion_grupo to authenticated;
grant all on public.conta_estimacion_grupo to service_role;

-- ── 5. Otros ingresos y otros gastos ───────────────────────────────────────────────────────────────────────────────────
create table if not exists public.conta_otro_movimiento (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  tipo text not null check (tipo in ('ingreso', 'gasto')),
  ejercicio integer not null check (ejercicio between 2000 and 2100),
  numero integer not null check (numero > 0),
  fecha date not null,
  actividad_id uuid references public.company_activity(id) on delete set null,
  tercero_nombre text check (tercero_nombre is null or length(tercero_nombre) <= 40),
  tercero_nif text check (tercero_nif is null or length(tercero_nif) <= 15),
  cobro_fecha date,
  cobro_medio text check (cobro_medio is null or length(cobro_medio) <= 40),
  creado_en timestamptz not null default now(),
  creado_por uuid,
  creado_por_nombre text,
  cambiado_en timestamptz not null default now(),
  cambiado_por_nombre text,
  unique (company_id, tipo, ejercicio, numero),
  check (extract(year from fecha)::integer = ejercicio)
);
create table if not exists public.conta_otro_movimiento_linea (
  id uuid primary key default gen_random_uuid(),
  movimiento_id uuid not null references public.conta_otro_movimiento(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  posicion smallint not null check (posicion between 1 and 99),
  grupo text not null check (grupo ~ '^[0-9]{2}$'),
  -- ERP10: Concepto de 40 letras (Swagger, OtroIngreso/OtroGasto).
  concepto text not null check (length(btrim(concepto)) between 1 and 40),
  importe numeric(14, 2) not null check (importe <> 0),
  unique (movimiento_id, posicion)
);
create index if not exists conta_otro_movimiento_empresa on public.conta_otro_movimiento (company_id, tipo, fecha);
comment on table public.conta_otro_movimiento is
  'AUT1 · «Introducción de otros ingresos / otros gastos» de ERP10 (sin factura): la cuota de autónomos, un seguro, unas dietas. Número por año y tipo; las líneas (grupo, concepto, importe) en conta_otro_movimiento_linea. Se escribe con conta_otro_guardar y conta_otro_borrar.';
alter table public.conta_otro_movimiento enable row level security;
alter table public.conta_otro_movimiento_linea enable row level security;
drop policy if exists conta_otro_movimiento_leer on public.conta_otro_movimiento;
create policy conta_otro_movimiento_leer on public.conta_otro_movimiento for select to authenticated using (public.belongs_to_account(account_id));
drop policy if exists conta_otro_movimiento_linea_leer on public.conta_otro_movimiento_linea;
create policy conta_otro_movimiento_linea_leer on public.conta_otro_movimiento_linea for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_otro_movimiento, public.conta_otro_movimiento_linea from anon, authenticated;
grant select on public.conta_otro_movimiento, public.conta_otro_movimiento_linea to authenticated;
grant all on public.conta_otro_movimiento, public.conta_otro_movimiento_linea to service_role;

-- ── 6. Las funciones que escriben ──────────────────────────────────────────────────────────────────────────────────────

-- La empresa, de la cuenta de quien llama, y que pueda escribir (administrador o encargado). Devuelve la cuenta.
create or replace function public._conta_estimacion_empresa(p_company uuid)
returns uuid language plpgsql stable security definer set search_path = public as $$
declare v_account uuid;
begin
  select account_id into v_account from public.company where id = p_company;
  if v_account is null or not public.belongs_to_account(v_account) then
    raise exception 'Esa empresa no está.' using errcode = 'P0002';
  end if;
  if not public.current_user_is_admin_or_manager_of(v_account) then
    raise exception 'Solo un administrador o un encargado de la cuenta apunta en los libros.' using errcode = '42501';
  end if;
  return v_account;
end $$;
revoke all on function public._conta_estimacion_empresa(uuid) from public, anon, authenticated;

-- El grupo (y la actividad) de una factura emitida o recibida. Sin grupo (p_grupo nulo), vuelve al de su serie o actividad.
create or replace function public.conta_estimacion_grupo_poner(
  p_company uuid, p_documento text, p_documento_id uuid, p_grupo text, p_actividad uuid default null, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_account uuid := public._conta_estimacion_empresa(p_company);
  v_tipo text;
  v_numero text;
  v_grupo text := nullif(btrim(coalesce(p_grupo, '')), '');
  v_desc text;
  v_act text;
begin
  if p_documento = 'emitida' then
    v_tipo := 'ingresos';
    select coalesce(number_text, series_code || '/' || number::text, 'sin número (borrador)') into v_numero from public.customer_invoice
     where id = p_documento_id and company_id = p_company and account_id = v_account;
  elsif p_documento = 'recibida' then
    v_tipo := 'gastos';
    select coalesce(invoice_number, code, 'sin número') into v_numero from public.supplier_invoice
     where id = p_documento_id and company_id = p_company and account_id = v_account;
  else
    raise exception 'El documento es una factura emitida o recibida.' using errcode = '22023';
  end if;
  if v_numero is null then raise exception 'Esa factura no es de esta empresa.' using errcode = 'P0002'; end if;
  if p_actividad is not null and not exists (select 1 from public.company_activity where id = p_actividad and company_id = p_company) then
    raise exception 'Esa actividad no es de esta empresa.' using errcode = '22023';
  end if;
  if v_grupo is null then
    delete from public.conta_estimacion_grupo where documento = p_documento and documento_id = p_documento_id;
    return jsonb_build_object('grupo', null, 'actividad_id', null,
      'texto', format('Factura %s: vuelve al grupo de su serie o de su actividad.', v_numero));
  end if;
  select descripcion into v_desc from public.conta_grupo_estimacion where tipo = v_tipo and codigo = v_grupo;
  if v_desc is null then
    raise exception 'El grupo de % «%» no existe.', v_tipo, v_grupo using errcode = '22023';
  end if;
  insert into public.conta_estimacion_grupo (account_id, company_id, documento, documento_id, actividad_id, grupo, cambiado_en, cambiado_por, cambiado_por_nombre)
  values (v_account, p_company, p_documento, p_documento_id, p_actividad, v_grupo, now(), auth.uid(),
          nullif(btrim(coalesce(p_quien_nombre, public.conta_nombre_actor(), '')), ''))
  on conflict (documento, documento_id) do update set actividad_id = excluded.actividad_id, grupo = excluded.grupo,
    cambiado_en = excluded.cambiado_en, cambiado_por = excluded.cambiado_por, cambiado_por_nombre = excluded.cambiado_por_nombre;
  select coalesce(erp10_number::text || ' ', '') || description into v_act from public.company_activity where id = p_actividad;
  return jsonb_build_object('grupo', v_grupo, 'actividad_id', p_actividad,
    'texto', format('Factura %s: grupo %s %s%s.', v_numero, v_grupo, v_desc, coalesce(', actividad ' || v_act, '')));
end $$;
comment on function public.conta_estimacion_grupo_poner(uuid, text, uuid, text, uuid, text) is
  'AUT1 · Pone el grupo de ingresos o de gastos (y la actividad) a una factura emitida o recibida de la empresa; sin grupo, vuelve al de su serie o actividad. Devuelve la frase de lo que ha quedado.';
revoke all on function public.conta_estimacion_grupo_poner(uuid, text, uuid, text, uuid, text) from public, anon;
grant execute on function public.conta_estimacion_grupo_poner(uuid, text, uuid, text, uuid, text) to authenticated, service_role;

-- Un otro ingreso u otro gasto: nuevo (p_id nulo, coge el siguiente número del año) o cambiado. Las líneas, enteras.
create or replace function public.conta_otro_guardar(
  p_company uuid, p_tipo text, p_id uuid, p_fecha date, p_actividad uuid, p_lineas jsonb,
  p_tercero_nombre text default null, p_tercero_nif text default null, p_cobro_fecha date default null,
  p_cobro_medio text default null, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_account uuid := public._conta_estimacion_empresa(p_company);
  v_grupos text := case p_tipo when 'ingreso' then 'ingresos' when 'gasto' then 'gastos' end;
  v_m public.conta_otro_movimiento;
  v_quien text := nullif(btrim(coalesce(p_quien_nombre, public.conta_nombre_actor(), '')), '');
  v_total numeric := 0;
  v_n integer := 0;
  x record;
begin
  if v_grupos is null then raise exception 'Es un otro ingreso o un otro gasto.' using errcode = '22023'; end if;
  if p_fecha is null then raise exception 'Falta la fecha.' using errcode = '22023'; end if;
  if p_actividad is not null and not exists (select 1 from public.company_activity where id = p_actividad and company_id = p_company) then
    raise exception 'Esa actividad no es de esta empresa.' using errcode = '22023';
  end if;
  if p_lineas is null or jsonb_typeof(p_lineas) <> 'array' or jsonb_array_length(p_lineas) = 0 then
    raise exception 'Falta al menos una línea con su grupo, su concepto y su importe.' using errcode = '22023';
  end if;
  for x in select value, ordinality from jsonb_array_elements(p_lineas) with ordinality loop
    if not exists (select 1 from public.conta_grupo_estimacion where tipo = v_grupos and codigo = x.value ->> 'grupo') then
      raise exception 'Línea %: el grupo de % «%» no existe.', x.ordinality, v_grupos, coalesce(x.value ->> 'grupo', '') using errcode = '22023';
    end if;
    if length(btrim(coalesce(x.value ->> 'concepto', ''))) not between 1 and 40 then
      raise exception 'Línea %: el concepto va de 1 a 40 letras (como en ERP10).', x.ordinality using errcode = '22023';
    end if;
    if (x.value ->> 'importe') is null or (x.value ->> 'importe') !~ '^-?[0-9]+(\.[0-9]{1,2})?$' or (x.value ->> 'importe')::numeric = 0 then
      raise exception 'Línea %: el importe es un número con dos decimales como mucho, y no cero.', x.ordinality using errcode = '22023';
    end if;
    v_total := v_total + (x.value ->> 'importe')::numeric;
    v_n := v_n + 1;
  end loop;

  if p_id is null then
    -- El siguiente número del año y tipo; el cerrojo de la empresa evita que dos lo cojan a la vez.
    perform 1 from public.company where id = p_company for update;
    insert into public.conta_otro_movimiento (account_id, company_id, tipo, ejercicio, numero, fecha, actividad_id, tercero_nombre, tercero_nif,
      cobro_fecha, cobro_medio, creado_por, creado_por_nombre, cambiado_por_nombre)
    values (v_account, p_company, p_tipo, extract(year from p_fecha)::integer,
      coalesce((select max(numero) from public.conta_otro_movimiento where company_id = p_company and tipo = p_tipo and ejercicio = extract(year from p_fecha)::integer), 0) + 1,
      p_fecha, p_actividad, nullif(btrim(coalesce(p_tercero_nombre, '')), ''), nullif(upper(btrim(coalesce(p_tercero_nif, ''))), ''),
      p_cobro_fecha, nullif(btrim(coalesce(p_cobro_medio, '')), ''), auth.uid(), v_quien, v_quien)
    returning * into v_m;
  else
    select * into v_m from public.conta_otro_movimiento where id = p_id and company_id = p_company and tipo = p_tipo for update;
    if v_m.id is null then raise exception 'Ese apunte no es de esta empresa.' using errcode = 'P0002'; end if;
    if extract(year from p_fecha)::integer <> v_m.ejercicio then
      raise exception 'La fecha tiene que ser de %: el número % es de ese año. Para otro año, bórralo y apúntalo de nuevo.', v_m.ejercicio, v_m.numero using errcode = '22023';
    end if;
    update public.conta_otro_movimiento set fecha = p_fecha, actividad_id = p_actividad,
      tercero_nombre = nullif(btrim(coalesce(p_tercero_nombre, '')), ''), tercero_nif = nullif(upper(btrim(coalesce(p_tercero_nif, ''))), ''),
      cobro_fecha = p_cobro_fecha, cobro_medio = nullif(btrim(coalesce(p_cobro_medio, '')), ''), cambiado_en = now(), cambiado_por_nombre = v_quien
     where id = v_m.id returning * into v_m;
    delete from public.conta_otro_movimiento_linea where movimiento_id = v_m.id;
  end if;
  insert into public.conta_otro_movimiento_linea (movimiento_id, account_id, posicion, grupo, concepto, importe)
  select v_m.id, v_account, ordinality, value ->> 'grupo', btrim(value ->> 'concepto'), (value ->> 'importe')::numeric
    from jsonb_array_elements(p_lineas) with ordinality;

  return jsonb_build_object('id', v_m.id, 'numero', v_m.numero, 'ejercicio', v_m.ejercicio,
    'texto', format('Guardado: otro %s n.º %s del %s, %s %s, %s €.', p_tipo, v_m.numero, to_char(v_m.fecha, 'DD/MM/YYYY'), v_n,
      case when v_n = 1 then 'línea' else 'líneas' end, replace(to_char(v_total, 'FM999G999G990D00'), ',', '·')));
end $$;
comment on function public.conta_otro_guardar(uuid, text, uuid, date, uuid, jsonb, text, text, date, text, text) is
  'AUT1 · Guarda un otro ingreso u otro gasto (nuevo con el siguiente número del año, o cambiado) con sus líneas (grupo, concepto de 1 a 40 letras e importe). Devuelve id, número y la frase de lo guardado.';
revoke all on function public.conta_otro_guardar(uuid, text, uuid, date, uuid, jsonb, text, text, date, text, text) from public, anon;
grant execute on function public.conta_otro_guardar(uuid, text, uuid, date, uuid, jsonb, text, text, date, text, text) to authenticated, service_role;

create or replace function public.conta_otro_borrar(p_company uuid, p_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_account uuid := public._conta_estimacion_empresa(p_company);
  v_m public.conta_otro_movimiento;
begin
  delete from public.conta_otro_movimiento where id = p_id and company_id = p_company and account_id = v_account returning * into v_m;
  if v_m.id is null then raise exception 'Ese apunte no es de esta empresa.' using errcode = 'P0002'; end if;
  return jsonb_build_object('id', v_m.id, 'texto', format('Borrado: otro %s n.º %s del %s.', v_m.tipo, v_m.numero, to_char(v_m.fecha, 'DD/MM/YYYY')));
end $$;
comment on function public.conta_otro_borrar(uuid, uuid) is 'AUT1 · Borra un otro ingreso u otro gasto de la empresa (con sus líneas). Devuelve la frase de lo borrado.';
revoke all on function public.conta_otro_borrar(uuid, uuid) from public, anon;
grant execute on function public.conta_otro_borrar(uuid, uuid) to authenticated, service_role;
