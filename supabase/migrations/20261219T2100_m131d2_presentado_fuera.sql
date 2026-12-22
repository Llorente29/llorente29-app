-- supabase/migrations/20261219T2100_m131d2_presentado_fuera.sql
--
-- M131d2 (Autónomos; Julio 19/12) · EL 131 PRESENTADO FUERA DE SUMIED y SU CUADRE CON ERP10 (REGLA 1).
--   1. conta_modelo_traer_erp10_131(p_company, p_modelos, p_quien_nombre): como conta_modelo_traer_erp10, que está fijada a '130', pero para el
--      131: [{ejercicio, trimestre, casillas:{"01"…"15"}, presentado_el, justificante, csv}]. Valida las 15 casillas y la aritmética del impreso
--      (07 = 02 + 04 + 06; 10 = 07 − 08 − 09; 13 = 10 − 11 − 12; 15 = 13 − 14). No pisa un 131 que Sumied ya tenga revisado o presentado.
--      NO bloquea meses (el 130 sí, CIE1): el 51 lleva también IVA, y su cierre no depende solo del 131.
--   2. conta_modelo_131_cuadre(p_company, p_ejercicio, p_trimestre, p_sumied jsonb): SOLO LEE. Casilla a casilla, lo presentado en ERP10 (origen
--      erp10) frente a las casillas que Sumied calcula (las pasa quien llama: salen del motor modulos.ts, no de aquí). Devuelve filas, nº de
--      diferencias y la frase. Es lo que usarán la pantalla y el cuadre nocturno (CN) cuando lleguen los PDF del 51.
--
-- SOLO AÑADE (el analizador: «sigue»): dos funciones nuevas. No cambia ninguna función ni dato que exista. Nada en el camino del pedido.
-- Se puede pasar dos veces (create or replace de funciones nuevas).
-- Vuelta atrás: supabase/vuelta-atras/20261219T2100_m131d2_presentado_fuera.down.sql

-- ── 1. Traer los 131 presentados fuera ─────────────────────────────────────────────────────────────────────────────────
create or replace function public.conta_modelo_traer_erp10_131(p_company uuid, p_modelos jsonb, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_account uuid := public._conta_estimacion_empresa(p_company);
  x jsonb; c jsonb; v_m public.conta_modelo_fraccionado;
  v_n integer := 0; v_ya integer := 0; v_sin integer := 0; v_mal integer := 0; v_t integer; v_e integer; v_av text := '';
  v_err text;
begin
  if p_modelos is null or jsonb_typeof(p_modelos) <> 'array' then return jsonb_build_object('traidos', 0, 'texto', 'Ningún 131 presentado fuera.'); end if;
  if not exists (select 1 from public.company_tax_profile where company_id = p_company and tax_regime = 'objetiva') then
    raise exception 'Esa empresa no está en estimación objetiva (módulos): su pago fraccionado es el 130.' using errcode = '22023';
  end if;
  for x in select value from jsonb_array_elements(p_modelos) loop
    v_e := case when (x ->> 'ejercicio') ~ '^[0-9]{4}$' then (x ->> 'ejercicio')::integer end;
    v_t := case when (x ->> 'trimestre') ~ '^[1-4]$' then (x ->> 'trimestre')::integer end; c := x -> 'casillas';
    v_err := public._conta_modelo_casillas_mal(c, '131');
    if v_err is null and nullif(x ->> 'presentado_el', '') is not null then
      if (x ->> 'presentado_el') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then v_err := 'La fecha de presentación no es una fecha.';
      elsif v_e is not null and v_t is not null and (x ->> 'presentado_el')::date < (make_date(v_e, v_t * 3, 1) + interval '1 month')::date then v_err := 'La fecha de presentación es anterior al fin del trimestre.';
      elsif (x ->> 'presentado_el')::date > (now() at time zone 'Europe/Madrid')::date then v_err := 'La fecha de presentación es futura.';
      end if;
    end if;
    if v_err is null then
      if (c ->> '07')::numeric <> (c ->> '02')::numeric + (c ->> '04')::numeric + (c ->> '06')::numeric then v_err := 'La casilla 07 no es 02 + 04 + 06.';
      elsif (c ->> '10')::numeric <> (c ->> '07')::numeric - (c ->> '08')::numeric - (c ->> '09')::numeric then v_err := 'La casilla 10 no es 07 − 08 − 09.';
      elsif (c ->> '13')::numeric <> (c ->> '10')::numeric - (c ->> '11')::numeric - (c ->> '12')::numeric then v_err := 'La casilla 13 no es 10 − 11 − 12.';
      elsif (c ->> '15')::numeric <> (c ->> '13')::numeric - (c ->> '14')::numeric then v_err := 'La casilla 15 no es 13 − 14.';
      end if;
    end if;
    if v_e is null or v_t is null or v_t not between 1 and 4 or v_err is not null then
      v_mal := v_mal + 1; v_av := v_av || format(' %sT %s: %s', coalesce(v_t::text, '?'), coalesce(v_e::text, '?'), coalesce(v_err, 'ejercicio o trimestre mal.')); continue;
    end if;
    if nullif(x ->> 'presentado_el', '') is null then v_sin := v_sin + 1; continue; end if;
    select * into v_m from public.conta_modelo_fraccionado where company_id = p_company and modelo = '131' and ejercicio = v_e and trimestre = v_t;
    if v_m.id is not null and v_m.origen = 'sumied' and v_m.estado <> 'borrador' then v_ya := v_ya + 1; continue; end if;
    insert into public.conta_modelo_fraccionado (account_id, company_id, modelo, ejercicio, trimestre, estado, origen, casillas, presentado_el, justificante, csv,
      presentado_en, presentado_por_nombre, cambiado_en)
    values (v_account, p_company, '131', v_e, v_t, 'presentado', 'erp10', c, (x ->> 'presentado_el')::date,
      case when (x ->> 'justificante') ~ '^[0-9]{13}$' then x ->> 'justificante' end, case when upper(x ->> 'csv') ~ '^[A-Z0-9]{16}$' then upper(x ->> 'csv') end,
      now(), coalesce(nullif(btrim(coalesce(p_quien_nombre, '')), ''), public.conta_nombre_actor(), 'ERP10'), now())
    on conflict (company_id, modelo, ejercicio, trimestre) do update set estado = 'presentado', origen = 'erp10', casillas = excluded.casillas,
      presentado_el = excluded.presentado_el, justificante = excluded.justificante, csv = excluded.csv, presentado_en = excluded.presentado_en,
      presentado_por_nombre = excluded.presentado_por_nombre, cambiado_en = now();
    v_n := v_n + 1;
  end loop;
  return jsonb_build_object('traidos', v_n, 'ya', v_ya, 'sin_presentar', v_sin, 'mal', v_mal,
    'texto', format('Modelos 131 presentados fuera: %s guardados%s%s%s.%s', v_n,
      case when v_ya > 0 then format(', %s ya estaban en Sumied (no se tocan)', v_ya) else '' end,
      case when v_sin > 0 then format(', %s sin fecha de presentación (no entran)', v_sin) else '' end,
      case when v_mal > 0 then format(', %s con casillas que no cuadran (no entran)', v_mal) else '' end, v_av));
end $$;
comment on function public.conta_modelo_traer_erp10_131(uuid, jsonb, text) is
  'M131d2 · Guarda los 131 presentados fuera de Sumied (ERP10, la Sede) como presentados de origen erp10, con sus casillas tal cual y la aritmética del impreso comprobada. No pisa lo revisado o presentado en Sumied. Solo empresas en módulos. No bloquea meses.';
revoke all on function public.conta_modelo_traer_erp10_131(uuid, jsonb, text) from public, anon;
grant execute on function public.conta_modelo_traer_erp10_131(uuid, jsonb, text) to authenticated, service_role;

-- ── 2. El cuadre casilla a casilla (solo lee) ───────────────────────────────────────────────────────────────────────────
create or replace function public.conta_modelo_131_cuadre(p_company uuid, p_ejercicio integer, p_trimestre integer, p_sumied jsonb)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_account uuid := public._conta_estimacion_empresa(p_company);
  v_m public.conta_modelo_fraccionado; k text; v_e numeric; v_s numeric; v_filas jsonb := '[]'::jsonb; v_dif integer := 0;
begin
  if p_trimestre is null or p_trimestre not between 1 and 4 then raise exception 'El trimestre va de 1 a 4.' using errcode = '22023'; end if;
  select * into v_m from public.conta_modelo_fraccionado
   where account_id = v_account and company_id = p_company and modelo = '131' and ejercicio = p_ejercicio and trimestre = p_trimestre;
  if v_m.id is null or v_m.estado <> 'presentado' or v_m.origen <> 'erp10' or v_m.casillas is null then
    return jsonb_build_object('hay', false, 'diferencias', null, 'filas', '[]'::jsonb,
      'texto', format('No hay un 131 del %sT de %s presentado fuera de Sumied con que comparar.', p_trimestre, p_ejercicio));
  end if;
  if public._conta_modelo_casillas_mal(p_sumied, '131') is not null then
    return jsonb_build_object('hay', true, 'diferencias', null, 'filas', '[]'::jsonb,
      'texto', 'Sumied no tiene las 15 casillas calculadas (faltan datos-base): no se puede comparar todavía.');
  end if;
  for i in 1..15 loop
    k := lpad(i::text, 2, '0');
    v_e := (v_m.casillas ->> k)::numeric; v_s := (p_sumied ->> k)::numeric;
    if v_e is distinct from v_s then v_dif := v_dif + 1; end if;
    v_filas := v_filas || jsonb_build_array(jsonb_build_object('casilla', k, 'erp10', v_e, 'sumied', v_s, 'diferencia', v_s - v_e, 'coincide', v_e is not distinct from v_s));
  end loop;
  return jsonb_build_object('hay', true, 'diferencias', v_dif, 'filas', v_filas, 'presentado_el', v_m.presentado_el,
    'texto', case when v_dif = 0 then format('El 131 del %sT de %s coincide casilla a casilla con el presentado fuera de Sumied.', p_trimestre, p_ejercicio)
                  else format('El 131 del %sT de %s no coincide con el presentado fuera de Sumied en %s %s.', p_trimestre, p_ejercicio, v_dif, case when v_dif = 1 then 'casilla' else 'casillas' end) end);
end $$;
comment on function public.conta_modelo_131_cuadre(uuid, integer, integer, jsonb) is
  'M131d2 · REGLA 1: compara casilla a casilla el 131 presentado fuera de Sumied (origen erp10) con las 15 casillas que Sumied calcula (p_sumied, en euros). Solo lee. Devuelve hay, diferencias, filas y la frase.';
revoke all on function public.conta_modelo_131_cuadre(uuid, integer, integer, jsonb) from public, anon;
grant execute on function public.conta_modelo_131_cuadre(uuid, integer, integer, jsonb) to authenticated, service_role;
