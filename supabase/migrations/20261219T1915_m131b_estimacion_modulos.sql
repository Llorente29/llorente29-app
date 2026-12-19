-- supabase/migrations/20261219T1915_m131b_estimacion_modulos.sql
--
-- M131b (Autónomos; Julio 19/12) · LOS DATOS-BASE DE LOS MÓDULOS. Los teclea la persona (la API de ERP10 no los da; M131_especificacion.md §1 y §3):
-- por actividad, año y momento, las unidades de cada módulo (personal, toneladas, vehículos…), el % del pago fraccionado, la temporada, etc.
-- Lo lee el motor `_shared/estimacion/modulos.ts` (M131a, ya fusionado) y la pantalla del modelo 131 (M131c).
--
--   1. conta_estimacion_modulos: una fila por (empresa, actividad, ejercicio, momento): 'inicio' (datos-base a 1 de enero o al alta) o 'anual'
--      (los definitivos para la Renta). Sin política de escritura: solo la RPC.
--   2. conta_estimacion_modulos_guardar(p_company, p_dato jsonb): alta o cambio, valida que la empresa esté en régimen «objetiva» y que el
--      ejercicio no esté cerrado (el momento 'inicio' no se cambia con diciembre del año cerrado, CIE1); devuelve la frase (regla 8).
--   3. conta_estimacion_modulos_borrar(p_company, p_id): borra una fila con la misma validación.
--
-- SOLO AÑADE (el analizador: «sigue»): una tabla nueva y dos funciones nuevas. No cambia ninguna función ni ningún dato que exista. Nada en el
-- camino del pedido. Se puede pasar dos veces seguidas (if not exists, create or replace de funciones nuevas).
-- Vuelta atrás: supabase/vuelta-atras/20261219T1915_m131b_estimacion_modulos.down.sql

-- ── 1. La tabla ────────────────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.conta_estimacion_modulos (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  actividad_id uuid not null references public.company_activity(id) on delete cascade,
  ejercicio integer not null check (ejercicio between 2000 and 2100),
  momento text not null check (momento in ('inicio', 'anual')),
  -- {clave_modulo: número}: las claves son las de modulosTablas.ts; aquí solo se exige que sean números no negativos.
  unidades jsonb not null default '{}'::jsonb check (jsonb_typeof(unidades) = 'object'),
  vehiculos integer not null default 0 check (vehiculos between 0 and 100),
  -- Personal asalariado (en personas, con decimales): decide el % del 131 (4 % más de 1, 3 % hasta 1, 2 % sin).
  asalariados numeric(8, 2) not null default 0 check (asalariados >= 0),
  -- Si la persona pone más del mínimo en el pago fraccionado (nunca menos: lo comprueba el motor).
  porcentaje_pago numeric(5, 2) check (porcentaje_pago is null or (porcentaje_pago > 0 and porcentaje_pago <= 100)),
  temporada_dias integer check (temporada_dias is null or temporada_dias between 1 and 366),
  -- «Los datos-base no se pueden determinar»: el 131 usa el 2 % de los ingresos del trimestre ([03]/[04]).
  sin_datos_base boolean not null default false,
  vivienda_dt18 boolean not null default false,
  gastos_extraordinarios numeric(14, 2) not null default 0 check (gastos_extraordinarios >= 0),
  origen text not null default 'sumied' check (origen in ('sumied')),
  cambiado_en timestamptz not null default now(),
  cambiado_por_nombre text,
  creado_en timestamptz not null default now(),
  unique (company_id, actividad_id, ejercicio, momento)
);
create index if not exists conta_estimacion_modulos_empresa on public.conta_estimacion_modulos (company_id, ejercicio);
comment on table public.conta_estimacion_modulos is
  'M131b · Los datos-base de los módulos (estimación objetiva) por actividad, año y momento (inicio = a 1 de enero o al alta; anual = definitivos para la Renta). Los teclea la persona: ERP10 no los da. Los lee el motor _shared/estimacion/modulos.ts. Se escribe solo con conta_estimacion_modulos_guardar / _borrar.';
alter table public.conta_estimacion_modulos enable row level security;
drop policy if exists conta_estimacion_modulos_leer on public.conta_estimacion_modulos;
create policy conta_estimacion_modulos_leer on public.conta_estimacion_modulos for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_estimacion_modulos from anon, authenticated;
grant select on public.conta_estimacion_modulos to authenticated;
grant all on public.conta_estimacion_modulos to service_role;

-- Cierre (CIE1): un bloqueo vigente (de cualquier tipo, como conta_modelo_bloquear_hasta) de diciembre cierra el ejercicio para los datos de «inicio»;
-- los «anual» (definitivos para la Renta, se teclean después del cierre) no se bloquean.
-- ── 2. Guardar ─────────────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.conta_estimacion_modulos_guardar(p_company uuid, p_dato jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_account uuid := public._conta_estimacion_empresa(p_company);
  v_act uuid; v_ej integer; v_mom text; v_uni jsonb; v_veh integer; v_asa numeric; v_pct numeric; v_tem integer;
  v_sin boolean; v_viv boolean; v_ext numeric;
  v_epig text; v_nuevo boolean; k text; v jsonb;
begin
  -- Los tipos, antes de convertir: una frase, no el error en crudo de Postgres (regla 8).
  if jsonb_typeof(p_dato) is distinct from 'object' then raise exception 'Faltan los datos.' using errcode = '22023'; end if;
  if coalesce(p_dato->>'actividad_id', '') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
    raise exception 'Elige una actividad de esta empresa.' using errcode = '22023'; end if;
  if coalesce(p_dato->>'ejercicio', '') !~ '^[0-9]{4}$' then raise exception 'Pon el ejercicio (cuatro cifras).' using errcode = '22023'; end if;
  if coalesce(p_dato->>'vehiculos', '0') !~ '^[0-9]{1,3}$' then raise exception 'Los vehículos son un número entero de 0 a 100.' using errcode = '22023'; end if;
  if coalesce(p_dato->>'asalariados', '0') !~ '^[0-9]{1,6}(\.[0-9]{1,2})?$' then raise exception 'El personal asalariado es un número con dos decimales como mucho.' using errcode = '22023'; end if;
  if coalesce(p_dato->>'porcentaje_pago', '') <> '' and p_dato->>'porcentaje_pago' !~ '^[0-9]{1,3}(\.[0-9]{1,2})?$' then raise exception 'El porcentaje del pago fraccionado es un número con dos decimales como mucho.' using errcode = '22023'; end if;
  if coalesce(p_dato->>'temporada_dias', '') <> '' and p_dato->>'temporada_dias' !~ '^[0-9]{1,3}$' then raise exception 'Los días de temporada son un número entero de 1 a 366.' using errcode = '22023'; end if;
  if coalesce(p_dato->>'gastos_extraordinarios', '0') !~ '^[0-9]{1,12}(\.[0-9]{1,2})?$' then raise exception 'Los gastos extraordinarios son un importe con dos decimales como mucho.' using errcode = '22023'; end if;
  if coalesce(p_dato->>'sin_datos_base', 'false') not in ('true', 'false') or coalesce(p_dato->>'vivienda_dt18', 'false') not in ('true', 'false') then
    raise exception '«No se pueden determinar» y «vivienda» son sí o no.' using errcode = '22023'; end if;
  v_act := (p_dato->>'actividad_id')::uuid; v_ej := (p_dato->>'ejercicio')::integer; v_mom := p_dato->>'momento';
  v_uni := coalesce(p_dato->'unidades', '{}'::jsonb);
  v_veh := coalesce(nullif(p_dato->>'vehiculos', '')::integer, 0); v_asa := coalesce(nullif(p_dato->>'asalariados', '')::numeric, 0);
  v_pct := nullif(p_dato->>'porcentaje_pago', '')::numeric; v_tem := nullif(p_dato->>'temporada_dias', '')::integer;
  v_sin := coalesce((p_dato->>'sin_datos_base')::boolean, false); v_viv := coalesce((p_dato->>'vivienda_dt18')::boolean, false);
  v_ext := coalesce(nullif(p_dato->>'gastos_extraordinarios', '')::numeric, 0);
  if coalesce((select tax_regime from public.company_tax_profile where company_id = p_company), '') <> 'objetiva' then
    raise exception 'Esta empresa no está en estimación objetiva (módulos): los datos-base solo se guardan allí.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.company_activity where id = v_act and company_id = p_company) then
    raise exception 'Elige una actividad de esta empresa.' using errcode = '22023';
  end if;
  if v_ej is null or v_ej not between 2000 and 2100 then raise exception 'Pon el ejercicio.' using errcode = '22023'; end if;
  if v_mom is null or v_mom not in ('inicio', 'anual') then raise exception 'El momento es «inicio» (a 1 de enero o al alta) o «anual» (definitivos).' using errcode = '22023'; end if;
  if jsonb_typeof(v_uni) is distinct from 'object' then raise exception 'Las unidades van como {módulo: número}.' using errcode = '22023'; end if;
  for k, v in select key, value from jsonb_each(v_uni) loop
    if jsonb_typeof(v) <> 'number' or (v #>> '{}')::numeric < 0 then
      raise exception 'La unidad «%» debe ser un número de cero o más.', k using errcode = '22023';
    end if;
  end loop;
  if v_veh not between 0 and 100 then raise exception 'Los vehículos van de 0 a 100.' using errcode = '22023'; end if;
  if v_asa < 0 or v_asa > 999999 then raise exception 'El personal asalariado va de 0 en adelante.' using errcode = '22023'; end if;
  if v_pct is not null and (v_pct <= 0 or v_pct > 100) then raise exception 'El porcentaje del pago fraccionado va de 0 a 100.' using errcode = '22023'; end if;
  if v_tem is not null and v_tem not between 1 and 366 then raise exception 'Los días de temporada van de 1 a 366.' using errcode = '22023'; end if;
  if v_ext < 0 then raise exception 'Los gastos extraordinarios no pueden ser negativos.' using errcode = '22023'; end if;
  -- Cerrado (CIE1): los datos-base de inicio mandan en los cuatro 131 del año; con diciembre cerrado, ya no se cambian.
  if v_mom = 'inicio' and exists (select 1 from public.fiscal_period_lock where company_id = p_company and month = make_date(v_ej, 12, 1) and reopened_at is null) then
    raise exception 'El ejercicio % está cerrado: reabre el último mes antes de cambiar los datos-base de inicio.', v_ej using errcode = '22023';
  end if;
  insert into public.conta_estimacion_modulos (account_id, company_id, actividad_id, ejercicio, momento, unidades, vehiculos, asalariados, porcentaje_pago,
    temporada_dias, sin_datos_base, vivienda_dt18, gastos_extraordinarios, origen, cambiado_por_nombre)
  values (v_account, p_company, v_act, v_ej, v_mom, v_uni, v_veh, v_asa, v_pct, v_tem, v_sin, v_viv, v_ext, 'sumied', public.conta_nombre_actor())
  on conflict (company_id, actividad_id, ejercicio, momento) do update set unidades = excluded.unidades, vehiculos = excluded.vehiculos,
    asalariados = excluded.asalariados, porcentaje_pago = excluded.porcentaje_pago, temporada_dias = excluded.temporada_dias,
    sin_datos_base = excluded.sin_datos_base, vivienda_dt18 = excluded.vivienda_dt18, gastos_extraordinarios = excluded.gastos_extraordinarios,
    origen = 'sumied', cambiado_en = now(), cambiado_por_nombre = public.conta_nombre_actor()
  returning (xmax = 0) into v_nuevo;
  select coalesce(iae_code, 'sin epígrafe') into v_epig from public.company_activity where id = v_act;
  return jsonb_build_object('nuevo', v_nuevo, 'texto', format('Guardado: datos-base de %s de la actividad «%s» (%s): %s módulos, %s vehículos, %s asalariados%s.',
    case v_mom when 'inicio' then 'inicio' else 'definitivos' end, v_epig, v_ej, (select count(*) from jsonb_object_keys(v_uni)), v_veh,
    replace(round(v_asa, 2)::text, '.', ','), case when v_sin then '; marcado «no se pueden determinar»' else '' end));
end $$;
comment on function public.conta_estimacion_modulos_guardar(uuid, jsonb) is 'M131b · Guarda (alta o cambio) los datos-base de módulos de una actividad, año y momento. Solo empresas en régimen objetiva; el momento inicio no se cambia con el ejercicio cerrado. Devuelve la frase.';
revoke all on function public.conta_estimacion_modulos_guardar(uuid, jsonb) from public, anon;
grant execute on function public.conta_estimacion_modulos_guardar(uuid, jsonb) to authenticated, service_role;

-- ── 3. Borrar ──────────────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.conta_estimacion_modulos_borrar(p_company uuid, p_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_account uuid := public._conta_estimacion_empresa(p_company);
  v public.conta_estimacion_modulos;
begin
  select * into v from public.conta_estimacion_modulos where id = p_id and company_id = p_company and account_id = v_account for update;
  if v.id is null then raise exception 'Esos datos no son de esta empresa.' using errcode = 'P0002'; end if;
  if v.momento = 'inicio' and exists (select 1 from public.fiscal_period_lock where company_id = p_company and month = make_date(v.ejercicio, 12, 1) and reopened_at is null) then
    raise exception 'El ejercicio % está cerrado: reabre el último mes antes de borrar los datos-base de inicio.', v.ejercicio using errcode = '22023';
  end if;
  delete from public.conta_estimacion_modulos where id = p_id;
  return jsonb_build_object('texto', format('Borrado: datos-base de %s (%s).', case v.momento when 'inicio' then 'inicio' else 'definitivos' end, v.ejercicio));
end $$;
comment on function public.conta_estimacion_modulos_borrar(uuid, uuid) is 'M131b · Borra una fila de datos-base de módulos (con la misma validación de cierre). Devuelve la frase.';
revoke all on function public.conta_estimacion_modulos_borrar(uuid, uuid) from public, anon;
grant execute on function public.conta_estimacion_modulos_borrar(uuid, uuid) to authenticated, service_role;
