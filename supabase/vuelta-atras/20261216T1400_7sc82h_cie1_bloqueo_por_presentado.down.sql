-- Vuelta atrás del CIE1: deja conta_modelo_traer_erp10 como era (sin bloquear al traer). Los meses ya bloqueados se reabren a mano con motivo.
create or replace function public.conta_modelo_traer_erp10(p_company uuid, p_modelos jsonb, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_account uuid := public._conta_estimacion_empresa(p_company);
  x jsonb;
  v_n integer := 0; v_ya integer := 0; v_sin integer := 0; v_mal integer := 0;
  v_m public.conta_modelo_fraccionado;
  v_t integer; v_e integer;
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
  end loop;
  return jsonb_build_object('traidos', v_n, 'ya', v_ya, 'sin_presentar', v_sin, 'mal', v_mal,
    'texto', format('Modelos 130 de ERP10: %s presentados traídos%s%s%s.', v_n,
      case when v_ya > 0 then format(', %s ya estaban en Sumied (no se tocan)', v_ya) else '' end,
      case when v_sin > 0 then format(', %s sin presentar en ERP10 (no entran)', v_sin) else '' end,
      case when v_mal > 0 then format(', %s con casillas que no cuadran (no entran)', v_mal) else '' end));
end $$;
comment on function public.conta_modelo_traer_erp10(uuid, jsonb, text) is
  'M130 · Trae los 130 presentados en ERP10 (sus tablas de modelos, por Importación empresa) como presentados de origen erp10: de ahí sale la casilla 05 de una empresa importada. No pisa lo revisado o presentado en Sumied. Devuelve lo traído y la frase.';
