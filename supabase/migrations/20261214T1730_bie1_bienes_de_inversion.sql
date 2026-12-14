-- supabase/migrations/20261214T1730_bie1_bienes_de_inversion.sql
--
-- BIE1 (14/12) · LOS BIENES DE INVERSIÓN DE LOS AUTÓNOMOS Y LO ÚLTIMO DE ERP10 QUE NO ENTRABA. Regla de Julio (14/12): «No
-- podemos dejar nada de lo que hay en ERP10 sin traspasar.» Las cuatro tablas de la exportación de estimación que la
-- comprobación de «Importación empresa» aún daba en rojo, cada una con su sitio en Sumied:
--   · 016 · bienes de inversión → conta_estimacion_bien: la ficha de cada bien, por empresa y actividad, con los campos de
--     ERP10 (código, descripción, proveedor, puesta en funcionamiento, compra y su factura, precio, valor residual, % de
--     amortización, material o inmaterial, venta o baja y observaciones);
--   · 017 · amortización de cada bien por año → conta_estimacion_bien_amortizacion: la de cada año tal como la guarda ERP10
--     (los años pasados se respetan; la del año en curso la calcula Sumied con la tabla de la estimación directa simplificada:
--     src/modules/conta/estimacion/bienes.ts);
--   · 018 · personal por mes y actividad → conta_estimacion_personal: sueldos, Seguridad Social a cargo de la empresa,
--     indemnizaciones, dietas, aportaciones, mutualidad y la retención practicada; van al libro de gastos con los grupos de
--     personal (04, 05, 06, 07, 08, 09);
--   · 092 · meses de cada actividad y año → conta_estimacion_actividad_meses: los meses marcados con «*», tal cual.
-- Y las funciones: traerlas de ERP10 (conta_importar_empresa_erp10_bienes), contarlas para la comprobación
-- (conta_importar_empresa_erp10_bienes_recuento) y, desde la pantalla de Inmovilizado, guardar una ficha, venderla o darla de
-- baja y borrarla (conta_estimacion_bien_guardar, conta_estimacion_bien_baja, conta_estimacion_bien_borrar).
--
-- SOLO AÑADE (el analizador: «sigue»): cuatro tablas nuevas y funciones nuevas. No cambia ninguna función ni ningún dato que
-- exista. Nada en el camino del pedido. Se puede pasar dos veces seguidas.
--
-- Vuelta atrás: supabase/vuelta-atras/20261214T1730_bie1_bienes_de_inversion.down.sql

-- ── 1. Las fichas de los bienes de inversión (016) ─────────────────────────────────────────────────────────────────────
create table if not exists public.conta_estimacion_bien (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  actividad_id uuid references public.company_activity(id) on delete set null,
  -- El código del bien: el de ERP10 (COD) o el siguiente libre de la empresa.
  codigo integer not null check (codigo between 1 and 999999),
  descripcion text not null check (btrim(descripcion) <> ''),
  proveedor text,
  proveedor_nif text,
  -- El código del proveedor en ERP10 (PROVEE), si vino de allí.
  proveedor_erp10 integer,
  -- La fecha de puesta en funcionamiento (FECDIS, «fecha de disposición»): desde ella se amortiza.
  fecha_funcionamiento date not null,
  fecha_compra date,
  factura_compra text,
  precio numeric(14, 2) not null check (precio >= 0),
  valor_residual numeric(14, 2) not null default 0 check (valor_residual >= 0),
  -- El % de amortización anual. Nulo: no se amortiza (como ERP10 con el % vacío).
  porcentaje numeric(6, 2) check (porcentaje is null or (porcentaje > 0 and porcentaje <= 100)),
  -- El grupo de la tabla de amortización simplificada (Orden de 27/03/1998, anexo; 1 a 10), si se sabe.
  grupo_tabla smallint check (grupo_tabla is null or grupo_tabla between 1 and 10),
  -- Inmaterial (TIPINM = 2 en ERP10): su amortización va al grupo de gastos 23; material, al 22.
  inmaterial boolean not null default false,
  -- La venta o la baja: desde esa fecha deja de amortizarse (el último año, hasta ese día).
  fecha_baja date,
  motivo_baja text check (motivo_baja is null or motivo_baja in ('venta', 'baja')),
  importe_venta numeric(14, 2) check (importe_venta is null or importe_venta >= 0),
  observaciones text,
  origen text not null default 'sumied' check (origen in ('sumied', 'erp10')),
  -- Lo de ERP10 que no tiene columna propia (TIP, TIPINM tal cual), para no perder nada.
  erp10 jsonb,
  creado_en timestamptz not null default now(),
  creado_por_nombre text,
  cambiado_en timestamptz not null default now(),
  cambiado_por_nombre text,
  unique (company_id, codigo),
  constraint conta_estimacion_bien_residual check (valor_residual <= precio),
  constraint conta_estimacion_bien_baja check ((fecha_baja is null) = (motivo_baja is null)),
  constraint conta_estimacion_bien_baja_fecha check (fecha_baja is null or fecha_baja >= fecha_funcionamiento)
);
create index if not exists conta_estimacion_bien_empresa on public.conta_estimacion_bien (company_id, actividad_id);
comment on table public.conta_estimacion_bien is
  'BIE1 · Las fichas de los bienes de inversión de un autónomo en estimación (la tabla 016 de ERP10): precio, valor residual, % de amortización desde la puesta en funcionamiento, material o inmaterial (grupo 22 o 23), venta o baja. La amortización de cada año: conta_estimacion_bien_amortizacion (ERP10) y el cálculo de src/modules/conta/estimacion/bienes.ts. La escriben las funciones conta_estimacion_bien_* y la importación.';
alter table public.conta_estimacion_bien enable row level security;
drop policy if exists conta_estimacion_bien_leer on public.conta_estimacion_bien;
create policy conta_estimacion_bien_leer on public.conta_estimacion_bien for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_estimacion_bien from anon, authenticated;
grant select on public.conta_estimacion_bien to authenticated;
grant all on public.conta_estimacion_bien to service_role;

-- ── 2. La amortización de cada bien por año, tal como la guarda ERP10 (017) ────────────────────────────────────────────
create table if not exists public.conta_estimacion_bien_amortizacion (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  bien_id uuid not null references public.conta_estimacion_bien(id) on delete cascade,
  ejercicio integer not null check (ejercicio between 1990 and 2100),
  importe numeric(14, 2) not null check (importe >= 0),
  porcentaje numeric(6, 2),
  origen text not null default 'erp10' check (origen in ('erp10')),
  creado_en timestamptz not null default now(),
  unique (bien_id, ejercicio)
);
create index if not exists conta_estimacion_bien_amortizacion_empresa on public.conta_estimacion_bien_amortizacion (company_id, ejercicio);
comment on table public.conta_estimacion_bien_amortizacion is
  'BIE1 · La amortización de cada bien de inversión por año, tal como la guarda ERP10 (tabla 017; también los años futuros que ERP10 ya tiene planificados). Sumied respeta la de los años pasados y calcula la del año en curso (bienes.ts); si no cuadran, lo dice.';
alter table public.conta_estimacion_bien_amortizacion enable row level security;
drop policy if exists conta_estimacion_bien_amortizacion_leer on public.conta_estimacion_bien_amortizacion;
create policy conta_estimacion_bien_amortizacion_leer on public.conta_estimacion_bien_amortizacion for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_estimacion_bien_amortizacion from anon, authenticated;
grant select on public.conta_estimacion_bien_amortizacion to authenticated;
grant all on public.conta_estimacion_bien_amortizacion to service_role;

-- ── 3. El personal por mes y actividad (018) ───────────────────────────────────────────────────────────────────────────
create table if not exists public.conta_estimacion_personal (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  actividad_id uuid not null references public.company_activity(id) on delete cascade,
  ejercicio integer not null check (ejercicio between 1990 and 2100),
  mes smallint not null check (mes between 1 and 12),
  -- La línea del mes en ERP10 (LIN).
  linea integer not null default 1 check (linea >= 1),
  trabajadores integer not null default 0 check (trabajadores >= 0),
  -- Grupo 04 (sueldos y salarios): el sueldo y la retribución en especie.
  sueldo numeric(14, 2) not null default 0,
  especie numeric(14, 2) not null default 0,
  -- La retención practicada al trabajador (base y cuota): no es gasto; va al 111, no al 130.
  base_irpf numeric(14, 2) not null default 0,
  cuota_irpf numeric(14, 2) not null default 0,
  -- Grupo 08 (Seguridad Social a cargo de la empresa).
  seguridad_social numeric(14, 2) not null default 0,
  -- Grupo 05 (indemnizaciones), 06 (dietas), 07 (aportaciones a sistemas de previsión social) y 09 (mutualidades).
  indemnizaciones numeric(14, 2) not null default 0,
  dietas numeric(14, 2) not null default 0,
  aportaciones numeric(14, 2) not null default 0,
  mutua numeric(14, 2) not null default 0,
  origen text not null default 'erp10' check (origen in ('sumied', 'erp10')),
  creado_en timestamptz not null default now(),
  creado_por_nombre text,
  unique (company_id, actividad_id, ejercicio, mes, linea)
);
comment on table public.conta_estimacion_personal is
  'BIE1 · El personal de un autónomo por mes y actividad (tabla 018 de ERP10, «Trabajadores»): sueldo y especie (grupo 04), Seguridad Social a cargo de la empresa (08), indemnizaciones (05), dietas (06), aportaciones (07) y mutualidades (09), que van al libro de gastos el último día del mes; y la retención practicada (base y cuota), que no es gasto. Sin pantalla propia todavía: se ve en el libro de gastos.';
alter table public.conta_estimacion_personal enable row level security;
drop policy if exists conta_estimacion_personal_leer on public.conta_estimacion_personal;
create policy conta_estimacion_personal_leer on public.conta_estimacion_personal for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_estimacion_personal from anon, authenticated;
grant select on public.conta_estimacion_personal to authenticated;
grant all on public.conta_estimacion_personal to service_role;

-- ── 4. Los meses de cada actividad y año (092) ─────────────────────────────────────────────────────────────────────────
create table if not exists public.conta_estimacion_actividad_meses (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  actividad_id uuid not null references public.company_activity(id) on delete cascade,
  ejercicio integer not null check (ejercicio between 1990 and 2100),
  -- Los meses marcados con «*» en ERP10 (MES1…MES12), del 1 al 12.
  meses smallint[] not null default '{}' check (meses <@ array[1,2,3,4,5,6,7,8,9,10,11,12]::smallint[]),
  -- Las demás columnas de la 092 (DEF, CER, FECINI, FECFIN), tal cual.
  definitivo text,
  cerrado text,
  fecha_inicio date,
  fecha_fin date,
  origen text not null default 'erp10' check (origen in ('sumied', 'erp10')),
  creado_en timestamptz not null default now(),
  unique (actividad_id, ejercicio)
);
comment on table public.conta_estimacion_actividad_meses is
  'BIE1 · Los meses marcados de cada actividad y año (tabla 092 de ERP10: MES1…MES12 con «*», y DEF, CER, FECINI y FECFIN tal cual). Se guardan con la actividad para lo que los use (el 131 y la asignación de módulos, que prorratean por meses de actividad).';
alter table public.conta_estimacion_actividad_meses enable row level security;
drop policy if exists conta_estimacion_actividad_meses_leer on public.conta_estimacion_actividad_meses;
create policy conta_estimacion_actividad_meses_leer on public.conta_estimacion_actividad_meses for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_estimacion_actividad_meses from anon, authenticated;
grant select on public.conta_estimacion_actividad_meses to authenticated;
grant all on public.conta_estimacion_actividad_meses to service_role;

-- ── 5. Traerlos de ERP10 («Importación empresa») ───────────────────────────────────────────────────────────────────────
-- Cada lista con las columnas de su tabla ya convertidas (erp10ImportarEmpresa.ts: bienesDelFichero). La actividad, por su
-- número de ERP10 (company_activity.erp10_number, que dejó la importación de las actividades). Lo que ya está (la misma clave)
-- no se pisa ni se duplica: se cuenta como «ya». Lo que no se puede atar a una actividad no entra y se dice.
create or replace function public.conta_importar_empresa_erp10_bienes(p_company uuid, p_bienes jsonb, p_amortizaciones jsonb, p_personal jsonb, p_meses jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_account uuid := public._conta_estimacion_empresa(p_company);
  r jsonb; v_act uuid; v_bien uuid; v_n int; v_k text;
  v_avisos jsonb := '[]'::jsonb;
  n jsonb := jsonb_build_object('bienes', 0, 'bienes_ya', 0, 'amortizaciones', 0, 'amortizaciones_ya', 0, 'personal', 0, 'personal_ya', 0, 'meses', 0, 'meses_ya', 0);
  act_de constant text := 'select id from public.company_activity where company_id = $1 and erp10_number = $2 order by ended_on nulls first, created_at limit 1';
begin
  for r in select value from jsonb_array_elements(coalesce(p_bienes, '[]'::jsonb)) loop
    v_act := null;
    if nullif(r->>'actividad', '') is not null then execute act_de into v_act using p_company, (r->>'actividad')::int; end if;
    if nullif(r->>'actividad', '') is not null and v_act is null then
      v_avisos := v_avisos || to_jsonb(format('Bien de inversión %s («%s»): su actividad %s de ERP10 no está en Sumied; entra sin actividad.', r->>'codigo', r->>'descripcion', r->>'actividad'));
    end if;
    insert into public.conta_estimacion_bien (account_id, company_id, actividad_id, codigo, descripcion, proveedor, proveedor_nif, proveedor_erp10,
      fecha_funcionamiento, fecha_compra, factura_compra, precio, valor_residual, porcentaje, grupo_tabla, inmaterial, fecha_baja, motivo_baja, importe_venta,
      observaciones, origen, erp10, creado_por_nombre, cambiado_por_nombre)
    values (v_account, p_company, v_act, (r->>'codigo')::int, left(coalesce(nullif(btrim(r->>'descripcion'), ''), format('Bien %s de ERP10', r->>'codigo')), 200),
      nullif(btrim(r->>'proveedor'), ''), nullif(btrim(r->>'proveedor_nif'), ''), nullif(r->>'proveedor_erp10', '')::int,
      (r->>'fecha_funcionamiento')::date, nullif(r->>'fecha_compra', '')::date, nullif(btrim(r->>'factura_compra'), ''),
      (r->>'precio')::numeric, coalesce(nullif(r->>'valor_residual', '')::numeric, 0), nullif(nullif(r->>'porcentaje', '')::numeric, 0),
      nullif(r->>'grupo_tabla', '')::smallint, coalesce((r->>'inmaterial')::boolean, false),
      nullif(r->>'fecha_baja', '')::date, case when nullif(r->>'fecha_baja', '') is not null then coalesce(nullif(r->>'motivo_baja', ''), 'venta') end,
      nullif(r->>'importe_venta', '')::numeric, nullif(btrim(r->>'observaciones'), ''), 'erp10', r->'erp10', public.conta_nombre_actor(), public.conta_nombre_actor())
    on conflict (company_id, codigo) do nothing;
    get diagnostics v_n = row_count;
    v_k := case when v_n = 1 then 'bienes' else 'bienes_ya' end;
    n := n || jsonb_build_object(v_k, (n->>v_k)::int + 1);
  end loop;

  for r in select value from jsonb_array_elements(coalesce(p_amortizaciones, '[]'::jsonb)) loop
    select id into v_bien from public.conta_estimacion_bien where company_id = p_company and codigo = (r->>'codigo')::int;
    if v_bien is null then
      v_avisos := v_avisos || to_jsonb(format('Amortización de %s del bien %s: el bien no está en la ficha; no entra.', r->>'ejercicio', r->>'codigo'));
      continue;
    end if;
    insert into public.conta_estimacion_bien_amortizacion (account_id, company_id, bien_id, ejercicio, importe, porcentaje)
    values (v_account, p_company, v_bien, (r->>'ejercicio')::int, (r->>'importe')::numeric, nullif(r->>'porcentaje', '')::numeric)
    on conflict (bien_id, ejercicio) do nothing;
    get diagnostics v_n = row_count;
    v_k := case when v_n = 1 then 'amortizaciones' else 'amortizaciones_ya' end;
    n := n || jsonb_build_object(v_k, (n->>v_k)::int + 1);
  end loop;

  for r in select value from jsonb_array_elements(coalesce(p_personal, '[]'::jsonb)) loop
    v_act := null;
    execute act_de into v_act using p_company, nullif(r->>'actividad', '')::int;
    if v_act is null then
      v_avisos := v_avisos || to_jsonb(format('Personal de %s/%s (actividad %s de ERP10): la actividad no está en Sumied; no entra.', r->>'mes', r->>'ejercicio', coalesce(r->>'actividad', '')));
      continue;
    end if;
    insert into public.conta_estimacion_personal (account_id, company_id, actividad_id, ejercicio, mes, linea, trabajadores, sueldo, especie, base_irpf, cuota_irpf,
      seguridad_social, indemnizaciones, dietas, aportaciones, mutua, origen, creado_por_nombre)
    values (v_account, p_company, v_act, (r->>'ejercicio')::int, (r->>'mes')::smallint, coalesce(nullif(r->>'linea', '')::int, 1), coalesce(nullif(r->>'trabajadores', '')::int, 0),
      coalesce(nullif(r->>'sueldo', '')::numeric, 0), coalesce(nullif(r->>'especie', '')::numeric, 0), coalesce(nullif(r->>'base_irpf', '')::numeric, 0),
      coalesce(nullif(r->>'cuota_irpf', '')::numeric, 0), coalesce(nullif(r->>'seguridad_social', '')::numeric, 0), coalesce(nullif(r->>'indemnizaciones', '')::numeric, 0),
      coalesce(nullif(r->>'dietas', '')::numeric, 0), coalesce(nullif(r->>'aportaciones', '')::numeric, 0), coalesce(nullif(r->>'mutua', '')::numeric, 0), 'erp10', public.conta_nombre_actor())
    on conflict (company_id, actividad_id, ejercicio, mes, linea) do nothing;
    get diagnostics v_n = row_count;
    v_k := case when v_n = 1 then 'personal' else 'personal_ya' end;
    n := n || jsonb_build_object(v_k, (n->>v_k)::int + 1);
  end loop;

  for r in select value from jsonb_array_elements(coalesce(p_meses, '[]'::jsonb)) loop
    v_act := null;
    execute act_de into v_act using p_company, nullif(r->>'actividad', '')::int;
    if v_act is null then
      v_avisos := v_avisos || to_jsonb(format('Meses de %s de la actividad %s de ERP10: la actividad no está en Sumied; no entran.', r->>'ejercicio', coalesce(r->>'actividad', '')));
      continue;
    end if;
    insert into public.conta_estimacion_actividad_meses (account_id, company_id, actividad_id, ejercicio, meses, definitivo, cerrado, fecha_inicio, fecha_fin)
    values (v_account, p_company, v_act, (r->>'ejercicio')::int,
      coalesce((select array_agg(x::smallint order by x::smallint) from jsonb_array_elements_text(coalesce(r->'meses', '[]'::jsonb)) x), '{}'::smallint[]),
      nullif(btrim(r->>'definitivo'), ''), nullif(btrim(r->>'cerrado'), ''), nullif(r->>'fecha_inicio', '')::date, nullif(r->>'fecha_fin', '')::date)
    on conflict (actividad_id, ejercicio) do nothing;
    get diagnostics v_n = row_count;
    v_k := case when v_n = 1 then 'meses' else 'meses_ya' end;
    n := n || jsonb_build_object(v_k, (n->>v_k)::int + 1);
  end loop;

  return n || jsonb_build_object('avisos', v_avisos);
end $$;
comment on function public.conta_importar_empresa_erp10_bienes(uuid, jsonb, jsonb, jsonb, jsonb) is
  'BIE1 · Trae de ERP10 los bienes de inversión (016), su amortización por año (017), el personal (018) y los meses de cada actividad (092). Lo que ya está no se pisa ni se duplica. Devuelve cuántos ha traído, cuántos ya estaban y los avisos.';
revoke all on function public.conta_importar_empresa_erp10_bienes(uuid, jsonb, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.conta_importar_empresa_erp10_bienes(uuid, jsonb, jsonb, jsonb, jsonb) to authenticated, service_role;

-- Lo que hay en la empresa, para la comprobación (filas y cifras de cada tabla, como en ERP10). Con la clave de servicio: la
-- importación ya ha comprobado que la empresa es de quien importa (registroEs).
create or replace function public.conta_importar_empresa_erp10_bienes_recuento(p_company uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    '016', (select jsonb_build_object('filas', count(*), 'importe', coalesce(sum(precio), 0)) from public.conta_estimacion_bien where company_id = p_company and origen = 'erp10'),
    '017', (select jsonb_build_object('filas', count(*), 'importe', coalesce(sum(importe), 0)) from public.conta_estimacion_bien_amortizacion where company_id = p_company),
    '018', (select jsonb_build_object('filas', count(*), 'importe', coalesce(sum(sueldo + especie + seguridad_social + indemnizaciones + dietas + aportaciones + mutua), 0))
              from public.conta_estimacion_personal where company_id = p_company and origen = 'erp10'),
    '092', (select jsonb_build_object('filas', count(*), 'importe', coalesce(sum(cardinality(meses)), 0)) from public.conta_estimacion_actividad_meses where company_id = p_company and origen = 'erp10'))
$$;
comment on function public.conta_importar_empresa_erp10_bienes_recuento(uuid) is
  'BIE1 · Para la comprobación de «Importación empresa»: filas y cifra de control de lo traído de las tablas 016 (precio), 017 (amortización), 018 (gastos de personal) y 092 (meses marcados).';
revoke all on function public.conta_importar_empresa_erp10_bienes_recuento(uuid) from public, anon, authenticated;
grant execute on function public.conta_importar_empresa_erp10_bienes_recuento(uuid) to service_role;

-- ── 6. Desde la pantalla de Inmovilizado: guardar, vender o dar de baja, borrar ────────────────────────────────────────
create or replace function public.conta_estimacion_bien_guardar(p_company uuid, p_bien jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_account uuid := public._conta_estimacion_empresa(p_company);
  v_id uuid := nullif(p_bien->>'id', '')::uuid;
  v_act uuid := nullif(p_bien->>'actividad_id', '')::uuid;
  v_desc text := nullif(btrim(coalesce(p_bien->>'descripcion', '')), '');
  v_fecha date := nullif(p_bien->>'fecha_funcionamiento', '')::date;
  v_precio numeric := nullif(p_bien->>'precio', '')::numeric;
  v_res numeric := coalesce(nullif(p_bien->>'valor_residual', '')::numeric, 0);
  v_pct numeric := nullif(nullif(p_bien->>'porcentaje', '')::numeric, 0);
  v_codigo int;
begin
  if v_desc is null then raise exception 'Pon la descripción del bien.' using errcode = '22023'; end if;
  if v_fecha is null then raise exception 'Pon la fecha de puesta en funcionamiento: desde ella se amortiza.' using errcode = '22023'; end if;
  if v_precio is null or v_precio < 0 or v_precio <> round(v_precio, 2) then raise exception 'El precio de compra es un importe positivo con dos decimales como mucho.' using errcode = '22023'; end if;
  if v_res < 0 or v_res > v_precio then raise exception 'El valor residual va de 0 al precio de compra.' using errcode = '22023'; end if;
  if v_pct is not null and (v_pct < 0 or v_pct > 100) then raise exception 'El porcentaje de amortización va de 0 a 100.' using errcode = '22023'; end if;
  if v_act is not null and not exists (select 1 from public.company_activity where id = v_act and company_id = p_company) then
    raise exception 'Esa actividad no es de esta empresa.' using errcode = '22023';
  end if;
  if v_id is null then
    perform 1 from public.company where id = p_company for update;
    select coalesce(max(codigo), 0) + 1 into v_codigo from public.conta_estimacion_bien where company_id = p_company;
    insert into public.conta_estimacion_bien (account_id, company_id, actividad_id, codigo, descripcion, proveedor, proveedor_nif, fecha_funcionamiento, fecha_compra,
      factura_compra, precio, valor_residual, porcentaje, grupo_tabla, inmaterial, observaciones, origen, creado_por_nombre, cambiado_por_nombre)
    values (v_account, p_company, v_act, v_codigo, left(v_desc, 200), nullif(btrim(p_bien->>'proveedor'), ''), nullif(btrim(p_bien->>'proveedor_nif'), ''), v_fecha,
      nullif(p_bien->>'fecha_compra', '')::date, nullif(btrim(p_bien->>'factura_compra'), ''), v_precio, v_res, v_pct, nullif(p_bien->>'grupo_tabla', '')::smallint,
      coalesce((p_bien->>'inmaterial')::boolean, false), nullif(btrim(p_bien->>'observaciones'), ''), 'sumied', public.conta_nombre_actor(), public.conta_nombre_actor())
    returning id into v_id;
    return jsonb_build_object('id', v_id, 'codigo', v_codigo, 'texto', format('Guardado: bien n.º %s, «%s», %s € al %s %%. Se amortiza desde el %s.', v_codigo, v_desc,
      replace(replace(replace(to_char(v_precio, 'FM999G999G990D00'), ',', '#'), '.', ','), '#', '.'), coalesce(replace(v_pct::text, '.', ','), '0'), to_char(v_fecha, 'DD/MM/YYYY')));
  end if;
  update public.conta_estimacion_bien set actividad_id = v_act, descripcion = left(v_desc, 200), proveedor = nullif(btrim(p_bien->>'proveedor'), ''),
    proveedor_nif = nullif(btrim(p_bien->>'proveedor_nif'), ''), fecha_funcionamiento = v_fecha, fecha_compra = nullif(p_bien->>'fecha_compra', '')::date,
    factura_compra = nullif(btrim(p_bien->>'factura_compra'), ''), precio = v_precio, valor_residual = v_res, porcentaje = v_pct,
    grupo_tabla = nullif(p_bien->>'grupo_tabla', '')::smallint, inmaterial = coalesce((p_bien->>'inmaterial')::boolean, false),
    observaciones = nullif(btrim(p_bien->>'observaciones'), ''), cambiado_en = now(), cambiado_por_nombre = public.conta_nombre_actor()
   where id = v_id and company_id = p_company and account_id = v_account
  returning codigo into v_codigo;
  if v_codigo is null then raise exception 'Ese bien no es de esta empresa.' using errcode = 'P0002'; end if;
  return jsonb_build_object('id', v_id, 'codigo', v_codigo, 'texto', format('Guardado: bien n.º %s, «%s».', v_codigo, v_desc));
end $$;
comment on function public.conta_estimacion_bien_guardar(uuid, jsonb) is 'BIE1 · Da de alta (sin id: coge el siguiente código) o cambia la ficha de un bien de inversión. Devuelve la frase.';
revoke all on function public.conta_estimacion_bien_guardar(uuid, jsonb) from public, anon;
grant execute on function public.conta_estimacion_bien_guardar(uuid, jsonb) to authenticated, service_role;

-- Vender o dar de baja (con su fecha; la venta, con su importe). Sin fecha: deshace la venta o la baja.
create or replace function public.conta_estimacion_bien_baja(p_company uuid, p_bien uuid, p_fecha date, p_motivo text, p_importe numeric)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_account uuid := public._conta_estimacion_empresa(p_company);
  v public.conta_estimacion_bien;
begin
  select * into v from public.conta_estimacion_bien where id = p_bien and company_id = p_company and account_id = v_account for update;
  if v.id is null then raise exception 'Ese bien no es de esta empresa.' using errcode = 'P0002'; end if;
  if p_fecha is null then
    update public.conta_estimacion_bien set fecha_baja = null, motivo_baja = null, importe_venta = null, cambiado_en = now(), cambiado_por_nombre = public.conta_nombre_actor() where id = p_bien;
    return jsonb_build_object('texto', format('Deshecho: el bien n.º %s vuelve a amortizarse.', v.codigo));
  end if;
  if p_motivo not in ('venta', 'baja') then raise exception 'Es una venta o una baja.' using errcode = '22023'; end if;
  if p_fecha < v.fecha_funcionamiento then raise exception 'La fecha de la % no puede ser anterior a la puesta en funcionamiento (%).', p_motivo, to_char(v.fecha_funcionamiento, 'DD/MM/YYYY') using errcode = '22023'; end if;
  if p_motivo = 'venta' and (p_importe is null or p_importe < 0) then raise exception 'Pon el importe de la venta.' using errcode = '22023'; end if;
  update public.conta_estimacion_bien set fecha_baja = p_fecha, motivo_baja = p_motivo, importe_venta = case when p_motivo = 'venta' then p_importe end,
    cambiado_en = now(), cambiado_por_nombre = public.conta_nombre_actor() where id = p_bien;
  return jsonb_build_object('texto', format('%s: el bien n.º %s deja de amortizarse el %s%s.', case p_motivo when 'venta' then 'Vendido' else 'Dado de baja' end, v.codigo,
    to_char(p_fecha, 'DD/MM/YYYY'), case when p_motivo = 'venta' then format(' (vendido por %s €)', replace(replace(replace(to_char(p_importe, 'FM999G999G990D00'), ',', '#'), '.', ','), '#', '.')) else '' end));
end $$;
comment on function public.conta_estimacion_bien_baja(uuid, uuid, date, text, numeric) is 'BIE1 · Vende o da de baja un bien de inversión (deja de amortizarse ese día); sin fecha, lo deshace. Devuelve la frase.';
revoke all on function public.conta_estimacion_bien_baja(uuid, uuid, date, text, numeric) from public, anon;
grant execute on function public.conta_estimacion_bien_baja(uuid, uuid, date, text, numeric) to authenticated, service_role;

create or replace function public.conta_estimacion_bien_borrar(p_company uuid, p_bien uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_account uuid := public._conta_estimacion_empresa(p_company);
  v_codigo int; v_desc text;
begin
  delete from public.conta_estimacion_bien where id = p_bien and company_id = p_company and account_id = v_account returning codigo, descripcion into v_codigo, v_desc;
  if v_codigo is null then raise exception 'Ese bien no es de esta empresa.' using errcode = 'P0002'; end if;
  return jsonb_build_object('texto', format('Borrado: bien n.º %s, «%s», con su amortización.', v_codigo, v_desc));
end $$;
comment on function public.conta_estimacion_bien_borrar(uuid, uuid) is 'BIE1 · Borra la ficha de un bien de inversión y su amortización guardada. Devuelve la frase.';
revoke all on function public.conta_estimacion_bien_borrar(uuid, uuid) from public, anon;
grant execute on function public.conta_estimacion_bien_borrar(uuid, uuid) to authenticated, service_role;
