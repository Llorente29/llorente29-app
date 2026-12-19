-- supabase/migrations/20261219T2045_m131d1_modulos_indices.sql
-- cambia: public.conta_estimacion_modulos_guardar · prueba: supabase/staging/sql/20261219_m131d1_modulos_indices_prueba.sql
--
-- M131d1 (Autónomos; 19/12) · Los datos que faltaban para que el 131 de módulos sea completo: el índice del transporte (tractocamión), la
-- temporada con sus fechas y el índice de inicio de actividad (b.4: nueva, con o sin discapacidad). Orden HAC/1425/2025, Anexo II, 2.3.
--
-- AÑADE cinco columnas con valor por defecto a conta_estimacion_modulos (0 filas hoy) y CAMBIA en caliente, misma firma (regla 2: create or
-- replace, sin sobrecarga), conta_estimacion_modulos_guardar (hecha en la 1915, solo la usa la pantalla del 131; ningún dato anterior cambia).
-- Vuelta atrás: supabase/vuelta-atras/20261219T2045_m131d1_modulos_indices.down.sql

alter table public.conta_estimacion_modulos
  add column if not exists indice_transporte text check (indice_transporte is null or indice_transporte in ('un_vehiculo', 'tractocamiones_sin_semirremolques', 'un_tractocamion_sin_semirremolques')),
  add column if not exists temporada_desde date,
  add column if not exists temporada_hasta date,
  add column if not exists inicio_nueva boolean not null default false,
  add column if not exists inicio_discapacidad boolean not null default false;

select public._respaldar_funcion('public.conta_estimacion_modulos_guardar(uuid,jsonb)', '20261219T2045_m131d1_modulos_indices');
create or replace function public.conta_estimacion_modulos_guardar(p_company uuid, p_dato jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_account uuid := public._conta_estimacion_empresa(p_company);
  v_act uuid; v_ej integer; v_mom text; v_uni jsonb; v_veh integer; v_asa numeric; v_pct numeric; v_tem integer;
  v_sin boolean; v_viv boolean; v_ext numeric;
  v_tra text; v_td date; v_th date; v_ini boolean; v_dis boolean;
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
  if coalesce(p_dato->>'temporada_dias', '') <> '' and p_dato->>'temporada_dias' !~ '^[0-9]{1,3}$' then raise exception 'Los días de temporada son un número entero de 1 a 180.' using errcode = '22023'; end if;
  if coalesce(p_dato->>'gastos_extraordinarios', '0') !~ '^[0-9]{1,12}(\.[0-9]{1,2})?$' then raise exception 'Los gastos extraordinarios son un importe con dos decimales como mucho.' using errcode = '22023'; end if;
  if coalesce(p_dato->>'indice_transporte', '') not in ('', 'un_vehiculo', 'tractocamiones_sin_semirremolques', 'un_tractocamion_sin_semirremolques') then
    raise exception 'El índice del transporte no es uno de los de la Orden.' using errcode = '22023'; end if;
  if coalesce(p_dato->>'temporada_desde', '') <> '' and p_dato->>'temporada_desde' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'La fecha de inicio de temporada va como año-mes-día.' using errcode = '22023'; end if;
  if coalesce(p_dato->>'temporada_hasta', '') <> '' and p_dato->>'temporada_hasta' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'La fecha de fin de temporada va como año-mes-día.' using errcode = '22023'; end if;
  if coalesce(p_dato->>'inicio_nueva', 'false') not in ('true', 'false') or coalesce(p_dato->>'inicio_discapacidad', 'false') not in ('true', 'false') then
    raise exception '«Actividad nueva» y «discapacidad» son sí o no.' using errcode = '22023'; end if;
  if coalesce(p_dato->>'sin_datos_base', 'false') not in ('true', 'false') or coalesce(p_dato->>'vivienda_dt18', 'false') not in ('true', 'false') then
    raise exception '«No se pueden determinar» y «vivienda» son sí o no.' using errcode = '22023'; end if;
  v_act := (p_dato->>'actividad_id')::uuid; v_ej := (p_dato->>'ejercicio')::integer; v_mom := p_dato->>'momento';
  v_uni := coalesce(p_dato->'unidades', '{}'::jsonb);
  v_veh := coalesce(nullif(p_dato->>'vehiculos', '')::integer, 0); v_asa := coalesce(nullif(p_dato->>'asalariados', '')::numeric, 0);
  v_pct := nullif(p_dato->>'porcentaje_pago', '')::numeric; v_tem := nullif(p_dato->>'temporada_dias', '')::integer;
  v_sin := coalesce((p_dato->>'sin_datos_base')::boolean, false); v_viv := coalesce((p_dato->>'vivienda_dt18')::boolean, false);
  v_ext := coalesce(nullif(p_dato->>'gastos_extraordinarios', '')::numeric, 0);
  v_tra := nullif(p_dato->>'indice_transporte', ''); v_td := nullif(p_dato->>'temporada_desde', '')::date; v_th := nullif(p_dato->>'temporada_hasta', '')::date;
  v_ini := coalesce((p_dato->>'inicio_nueva')::boolean, false); v_dis := coalesce((p_dato->>'inicio_discapacidad')::boolean, false);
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
  if v_tem is not null and v_tem not between 1 and 180 then raise exception 'Una actividad de temporada dura 180 días o menos (Orden, 2.3 b.2): los días van de 1 a 180.' using errcode = '22023'; end if;
  if (v_td is null) <> (v_th is null) then raise exception 'La temporada lleva fecha de inicio y de fin, o ninguna.' using errcode = '22023'; end if;
  if v_td is not null and (v_th < v_td or v_th - v_td >= 366) then raise exception 'La temporada acaba antes de empezar o dura más de un año.' using errcode = '22023'; end if;
  if v_td is not null and (v_th < make_date(v_ej, 1, 1) or v_td > make_date(v_ej, 12, 31)) then raise exception 'Las fechas de temporada no caen en %.', v_ej using errcode = '22023'; end if;
  if v_td is not null and v_tem is null then raise exception 'Con fechas de temporada pon también los días de actividad del año anterior.' using errcode = '22023'; end if;
  if v_td is not null and v_ini then raise exception 'El índice de inicio de actividad no se aplica con temporada (Orden, 2.3 b.4).' using errcode = '22023'; end if;
  if v_ext < 0 then raise exception 'Los gastos extraordinarios no pueden ser negativos.' using errcode = '22023'; end if;
  -- Cerrado (CIE1): los datos-base de inicio mandan en los cuatro 131 del año; con diciembre cerrado, ya no se cambian.
  if v_mom = 'inicio' and exists (select 1 from public.fiscal_period_lock where company_id = p_company and month = make_date(v_ej, 12, 1) and reopened_at is null) then
    raise exception 'El ejercicio % está cerrado: reabre el último mes antes de cambiar los datos-base de inicio.', v_ej using errcode = '22023';
  end if;
  insert into public.conta_estimacion_modulos (account_id, company_id, actividad_id, ejercicio, momento, unidades, vehiculos, asalariados, porcentaje_pago,
    temporada_dias, sin_datos_base, vivienda_dt18, gastos_extraordinarios, indice_transporte, temporada_desde, temporada_hasta, inicio_nueva, inicio_discapacidad, origen, cambiado_por_nombre)
  values (v_account, p_company, v_act, v_ej, v_mom, v_uni, v_veh, v_asa, v_pct, v_tem, v_sin, v_viv, v_ext, v_tra, v_td, v_th, v_ini, v_dis, 'sumied', public.conta_nombre_actor())
  on conflict (company_id, actividad_id, ejercicio, momento) do update set unidades = excluded.unidades, vehiculos = excluded.vehiculos,
    asalariados = excluded.asalariados, porcentaje_pago = excluded.porcentaje_pago, temporada_dias = excluded.temporada_dias,
    sin_datos_base = excluded.sin_datos_base, vivienda_dt18 = excluded.vivienda_dt18, gastos_extraordinarios = excluded.gastos_extraordinarios,
    indice_transporte = excluded.indice_transporte, temporada_desde = excluded.temporada_desde, temporada_hasta = excluded.temporada_hasta,
    inicio_nueva = excluded.inicio_nueva, inicio_discapacidad = excluded.inicio_discapacidad,
    origen = 'sumied', cambiado_en = now(), cambiado_por_nombre = public.conta_nombre_actor()
  returning (xmax = 0) into v_nuevo;
  select coalesce(iae_code, 'sin epígrafe') into v_epig from public.company_activity where id = v_act;
  return jsonb_build_object('nuevo', v_nuevo, 'texto', format('Guardado: datos-base de %s de la actividad «%s» (%s): %s módulos, %s vehículos, %s asalariados%s.',
    case v_mom when 'inicio' then 'inicio' else 'definitivos' end, v_epig, v_ej, (select count(*) from jsonb_object_keys(v_uni)), v_veh,
    replace(round(v_asa, 2)::text, '.', ','), case when v_sin then '; marcado «no se pueden determinar»' else '' end));
end $$;
comment on function public.conta_estimacion_modulos_guardar(uuid, jsonb) is 'M131d1 · Guarda (alta o cambio) los datos-base de módulos de una actividad, año y momento. Solo empresas en régimen objetiva; el momento inicio no se cambia con el ejercicio cerrado. Devuelve la frase.';

revoke all on function public.conta_estimacion_modulos_guardar(uuid, jsonb) from public, anon;
grant execute on function public.conta_estimacion_modulos_guardar(uuid, jsonb) to authenticated, service_role;
