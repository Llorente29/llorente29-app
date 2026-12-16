-- supabase/migrations/20261216T1400_7sc82h_cie1_bloqueo_por_presentado.sql
-- cambia: public.conta_modelo_traer_erp10 · prueba: supabase/staging/sql/20261216_cie1_bloqueo_por_presentado_prueba.sql
--
-- CIE1 (Autónomos, fase 1; Julio 16/12) · El cierre de meses de ERP10 no se puede traer: la tabla 092 del fichero de Anny
-- solo trae los meses de actividad de 2024 (DEF y CER vacíos) y ninguna otra tabla guarda meses cerrados de 2026. Decidido
-- por Julio (16/12 14:21): el bloqueo sale de lo PRESENTADO, con opción de desbloquear (conta_reabrir_mes, que ya existe,
-- con motivo y de uno en uno, el último primero).
--
-- CAMBIA en caliente, misma firma (regla 2, create or replace; sin sobrecarga): conta_modelo_traer_erp10. Hace lo mismo y,
-- además, al traer un 130 presentado de ERP10 bloquea (conta_modelo_bloquear_hasta, en orden) los meses hasta el último del
-- trimestre más alto traído de cada año. Si quien lo lanza no es administrador, no falla: lo dice en el texto.
-- Cuerpo de partida: el de la 20261214T1045 (md5 del cuerpo 1ef1e731ebf2b89761963b4c9d869ca3). No toca filas por sí sola.
-- Vuelta atrás: supabase/vuelta-atras/20261216T1400_7sc82h_cie1_bloqueo_por_presentado.down.sql

-- La de antes, guardada byte a byte (la vuelta atrás la restaura de aquí).
select public._respaldar_funcion('public.conta_modelo_traer_erp10(uuid,jsonb,text)', '20261216T1400_7sc82h_cie1_bloqueo_por_presentado');
create or replace function public.conta_modelo_traer_erp10(p_company uuid, p_modelos jsonb, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_account uuid := public._conta_estimacion_empresa(p_company);
  x jsonb;
  v_n integer := 0; v_ya integer := 0; v_sin integer := 0; v_mal integer := 0;
  v_m public.conta_modelo_fraccionado;
  v_t integer; v_e integer;
  v_tope jsonb := '{}'::jsonb; k text; v_meses integer; v_bloq integer := 0; v_av text := '';
begin
  if p_modelos is null or jsonb_typeof(p_modelos) <> 'array' then return jsonb_build_object('traidos', 0, 'texto', 'Ningún 130 presentado en ERP10.'); end if;
  for x in select value from jsonb_array_elements(p_modelos) loop
    v_e := (x ->> 'ejercicio')::integer; v_t := (x ->> 'trimestre')::integer;
    if v_e is null or v_t is null or v_t not between 1 and 4 or public._conta_modelo_casillas_mal(x -> 'casillas', '130') is not null then v_mal := v_mal + 1; continue; end if;
    if nullif(x ->> 'presentado_el', '') is null then v_sin := v_sin + 1; continue; end if;
    select * into v_m from public.conta_modelo_fraccionado where company_id = p_company and modelo = '130' and ejercicio = v_e and trimestre = v_t;
    if v_m.id is not null and v_m.origen = 'sumied' and v_m.estado <> 'borrador' then v_ya := v_ya + 1; continue; end if;
    insert into public.conta_modelo_fraccionado (account_id, company_id, modelo, ejercicio, trimestre, estado, origen, casillas, presentado_el, justificante, csv,
      presentado_en, presentado_por_nombre, cambiado_en)
    values (v_account, p_company, '130', v_e, v_t, 'presentado', 'erp10', x -> 'casillas', (x ->> 'presentado_el')::date,
      case when (x ->> 'justificante') ~ '^[0-9]{13}$' then x ->> 'justificante' end, case when upper(x ->> 'csv') ~ '^[A-Z0-9]{16}$' then upper(x ->> 'csv') end,
      now(), coalesce(nullif(btrim(coalesce(p_quien_nombre, '')), ''), public.conta_nombre_actor(), 'ERP10'), now())
    on conflict (company_id, modelo, ejercicio, trimestre) do update set estado = 'presentado', origen = 'erp10', casillas = excluded.casillas,
      presentado_el = excluded.presentado_el, justificante = excluded.justificante, csv = excluded.csv, presentado_en = excluded.presentado_en,
      presentado_por_nombre = excluded.presentado_por_nombre, cambiado_en = now();
    v_n := v_n + 1;
    if coalesce((v_tope ->> v_e::text)::integer, 0) < v_t then v_tope := v_tope || jsonb_build_object(v_e::text, v_t); end if;
  end loop;
  -- CIE1 · Lo presentado en ERP10 cierra sus meses: hasta el último mes del trimestre más alto traído de cada año. Se pueden
  -- reabrir uno a uno (conta_reabrir_mes, con motivo). Si no se puede (no es administrador), no falla: lo dice.
  for k in select jsonb_object_keys(v_tope) loop
    begin
      v_meses := (public.conta_modelo_bloquear_hasta(p_company, make_date(k::integer, (v_tope ->> k)::integer * 3, 1)) ->> 'meses')::integer;
      v_bloq := v_bloq + coalesce(v_meses, 0);
    exception when others then
      v_av := v_av || format(' No se han podido bloquear los meses de %s: %s', k, sqlerrm);
    end;
  end loop;
  return jsonb_build_object('traidos', v_n, 'ya', v_ya, 'sin_presentar', v_sin, 'mal', v_mal,
    'bloqueados', v_bloq,
    'texto', format('Modelos 130 de ERP10: %s presentados traídos%s%s%s%s.%s', v_n,
      case when v_ya > 0 then format(', %s ya estaban en Sumied (no se tocan)', v_ya) else '' end,
      case when v_sin > 0 then format(', %s sin presentar en ERP10 (no entran)', v_sin) else '' end,
      case when v_mal > 0 then format(', %s con casillas que no cuadran (no entran)', v_mal) else '' end,
      case when v_bloq > 0 then format(', %s meses bloqueados por estar presentados', v_bloq) else '' end, v_av));
end $$;
comment on function public.conta_modelo_traer_erp10(uuid, jsonb, text) is
  'M130 · Trae de ERP10 los 130 presentados (no pisa lo que ya está en Sumied). CIE1: y bloquea los meses hasta el último trimestre traído de cada año. Devuelve cuántos y la frase.';
revoke all on function public.conta_modelo_traer_erp10(uuid, jsonb, text) from public, anon;
grant execute on function public.conta_modelo_traer_erp10(uuid, jsonb, text) to authenticated, service_role;
