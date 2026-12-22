-- supabase/migrations/20261223T1400_80cy1u_m303s_iva_simplificado.sql
-- cambia: public.conta_estimacion_modulos · prueba: supabase/staging/sql/20261223_m303s_iva_simplificado_prueba.sql
-- cambia: public.conta_estimacion_modulos_guardar · prueba: supabase/staging/sql/20261223_m303s_iva_simplificado_prueba.sql
-- cambia: public.conta_impuesto_303_calcular · prueba: supabase/staging/sql/20261223_m303s_iva_simplificado_prueba.sql
-- cambia: public.conta_impuesto_303_regularizacion · prueba: supabase/staging/sql/20261223_m303s_iva_simplificado_prueba.sql
-- cambia: public.conta_impuesto_303_desde_libro · prueba: supabase/staging/sql/20261223_m303s_iva_simplificado_prueba.sql
-- cambia: public.conta_impuesto_303_fichero · prueba: supabase/staging/sql/20261223_m303s_iva_simplificado_prueba.sql
-- cambia: public.conta_impuesto_303_contabilizar · prueba: supabase/staging/sql/20261223_m303s_iva_simplificado_prueba.sql
-- cambia: public.conta_impuesto_casillas_poner · prueba: supabase/staging/sql/20261223_m303s_iva_simplificado_prueba.sql
-- cambia: public.conta_impuesto_reglas · prueba: supabase/staging/sql/20261223_m303s_iva_simplificado_prueba.sql
-- cambia: public.conta_impuesto_349_calcular · prueba: supabase/staging/sql/20261223_m303s_iva_simplificado_prueba.sql
-- cambia: public.tax_return_check · prueba: supabase/staging/sql/20261223_m303s_iva_simplificado_prueba.sql
--
-- M303S · EL I.V.A. SIMPLIFICADO (MÓDULOS) EN EL 303 DE UN AUTÓNOMO EN ESTIMACIÓN OBJETIVA. Hasta hoy el 303 se paraba («Sumied todavía no lo
-- declara»). Medido en producción el 22/12: 0 empresas en objetiva y 0 en el simplificado, así que ninguna cifra de hoy cambia; 42 autónomos
-- de ERP10 en módulos esperan (32 del epígrafe 722, 11 del 849.5, 4 del 699 y uno o dos de otros).
-- Fuentes, leídas el 22/12: Orden HAC/1425/2025 (BOE-A-2025-25272), anexo II, y las instrucciones del 303 de la AEAT (página 2, casillas 47
-- a 58; página 4, exonerados del 390).
--   · 1T a 3T: cada actividad ingresa a cuenta un % de la cuota de sus módulos con los datos-base de 1 de enero (o del alta): [47].
--     Empezada o acabada a mitad de trimestre, por sus días; de temporada, por sus días y con su índice.
--   · 4T: la cuota del año con los datos definitivos, menos las cuotas soportadas corrientes de TODO el año y el 1 % de difícil
--     justificación; nunca menos que la cuota mínima ([48]); menos lo ingresado a cuenta ([49]).
--   · en cualquiera: [51] compras de bienes en la U.E., [52] venta de activos fijos, [53] inversión del sujeto pasivo (y servicios de la
--     U.E.), [55] compra de activos fijos. [58] es el resultado, y va a la [64] con la [46].
-- NUNCA UN CERO CALLADO: sin tabla del epígrafe, sin datos-base, con un bien vendido sin su [52] o sin los 303 del año de donde sale la
-- [49], no hay resultado y se dice qué falta. Los residuos del 722 llevan otra tabla que Sumied no tiene.
--
-- AÑADE: dos columnas en conta_estimacion_modulos (reducciones_iva y cuotas_otros_paises, a 0) y cuatro funciones: _conta_modulos_iva (las
-- tablas), _conta_303_simplificada (¿lo está?), _conta_303_simplificado_libro (lo que sale de los libros) y _conta_303_simplificado (la cuenta).
-- CAMBIA en caliente, misma firma (regla 2), por sustitución de texto medido en producción el 22/12 (cada trozo, las veces dichas; si no, para)
-- y con respaldo: las nueve funciones de arriba; y una clave más en «Lo comprobado» («simplified»). Para quien no está en el simplificado,
-- las nueve hacen lo mismo que hoy, salvo que el 303 se para y lo dice en módulos con el I.V.A. en general, o si ese año tiene datos-base.
-- Ninguna fila cambia. Nada en el camino del pedido. Va encima de CAJ1 (0010): para deshacer CAJ1, antes esta. Se puede pasar dos veces.
-- Vuelta atrás: supabase/vuelta-atras/20261223T1400_80cy1u_m303s_iva_simplificado.down.sql

-- 1 · Los datos que faltaban ─────────────────────────────────────────────────────────────────────────────────────────
alter table public.conta_estimacion_modulos add column if not exists reducciones_iva numeric(14,2) not null default 0 check (reducciones_iva >= 0);
alter table public.conta_estimacion_modulos add column if not exists cuotas_otros_paises numeric(14,2) not null default 0 check (cuotas_otros_paises >= 0);
comment on column public.conta_estimacion_modulos.reducciones_iva is 'M303S · Reducción de la cuota de I.V.A. autorizada por la Administración, en euros (letra D del 303).';
comment on column public.conta_estimacion_modulos.cuotas_otros_paises is 'M303S · Cuotas soportadas en otros países y devueltas en el año, en euros (letra K del 303, en el 4T).';

-- 2 · Las funciones nuevas ───────────────────────────────────────────────────────────────────────────────────────────
-- Las tablas del I.V.A. de la Orden de cada año. Una fila por módulo, en el orden de la Orden (el del fichero). Las mismas que
-- supabase/functions/_shared/estimacion/modulosIva.ts: una unitaria las compara. 'empleado' = asalariados + no asalariados.
create or replace function public._conta_modulos_iva(p_year int)
returns table (cifras text, clave text, orden int, nombre text, importe numeric, cuota_minima numeric, a_cuenta numeric, indicador text)
language sql immutable set search_path = public as $$
  select t.cifras, t.clave, t.orden, t.nombre, t.importe, t.cuota_minima, t.a_cuenta, t.indicador
    from (values
      (2026, '722',  'empleado',   1, 'Personal empleado',      4149.99, 10, 5, '1'),
      (2026, '722',  'carga',      2, 'Carga de vehículos',      388.55, 10, 5, '1'),
      (2026, '8495', 'empleado',   1, 'Personal empleado',      4149.99, 10, 5, null),
      (2026, '8495', 'carga',      2, 'Carga de vehículos',      388.55, 10, 5, null),
      (2026, '699',  'empleado',   1, 'Personal empleado',      7671.69, 32, 10, null),
      (2026, '699',  'superficie', 2, 'Superficie del local',     46.31, 32, 10, null),
      (2026, '6912', 'empleado',   1, 'Personal empleado',      8556.27, 30, 9, null),
      (2026, '6912', 'superficie', 2, 'Superficie del local',     16.54, 30, 9, null),
      (2026, '7212', 'empleado',   1, 'Personal empleado',       903.46, 10, 5, null),
      (2026, '7212', 'distancia',  2, 'Distancia recorrida',       8.78, 10, 5, null),
      (2026, '6732', 'empleado',   1, 'Personal empleado',      2577.52, 6, 2, null),
      (2026, '6732', 'potencia',   2, 'Potencia eléctrica',       47.83, 6, 2, null),
      (2026, '6732', 'mesas',      3, 'Mesas',                    56.69, 6, 2, null),
      (2026, '6732', 'barra',      4, 'Longitud de barra',        62.89, 6, 2, null),
      (2026, '6732', 'maquinas_a', 5, 'Máquinas tipo A',         177.15, 6, 2, null),
      (2026, '6732', 'maquinas_b', 6, 'Máquinas tipo B',         655.45, 6, 2, null)
    ) t(anio, cifras, clave, orden, nombre, importe, cuota_minima, a_cuenta, indicador)
   where t.anio = p_year
$$;
revoke all on function public._conta_modulos_iva(int) from public, anon, authenticated;
grant execute on function public._conta_modulos_iva(int) to service_role;

-- ¿Va en el simplificado? Su I.V.A. en «simplificado» y su renta en módulos: van juntos (la renuncia a uno saca del otro).
create or replace function public._conta_303_simplificada(p_company uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select tp.tax_regime = 'objetiva' and tp.vat_scheme_code = 'simplificado' from public.company_tax_profile tp where tp.company_id = p_company), false)
$$;
revoke all on function public._conta_303_simplificada(uuid) from public, anon, authenticated;
grant execute on function public._conta_303_simplificada(uuid) to service_role;

-- Lo que sale de los libros en un trimestre: [51], [53], [55] y las informativas. Con los mismos apuntes que el 303 general. Un servicio de la
-- U.E. (o de fuera) es inversión del sujeto pasivo, a la [53]; sin saber si es bien o servicio, bien, a la [51]: el total es el mismo.
create or replace function public._conta_303_simplificado_libro(p_company uuid, p_year int, p_period text) returns table (caja text, valor numeric)
language sql stable security definer set search_path = public as $$
  with l as (
    select x.cajas, v.tax_base as base, v.tax_amount as cuota, v.deductible_amount as ded, si.vat_operation as op
      from public.conta_impuesto_303_apuntes(p_company, p_year, p_period) v
      cross join lateral public.conta_impuesto_303_cajas(v) x
      left join public.supplier_invoice si on v.source_type = 'supplier_invoice' and si.id = v.source_id
  ), s as (
    select case when cajas[1] = '10' and op is distinct from 'intra_servicios' then '51' else '53' end as caja, cuota as valor from l where cajas[1] in ('10', '12')
    union all select '55', ded from l where cardinality(cajas) in (2, 4) and cajas[cardinality(cajas)] in ('31', '35', '39')
    union all select cajas[1], base from l where cajas[1] in ('59', '60', '120', '122')
    union all select case when g.caja = '31' then '55' else g.caja end, g.valor from public.conta_impuesto_303_caja(p_company, p_year, p_period) g where g.caja in ('31', '74', '75')
  )
  select s.caja, round(sum(s.valor), 2) from s group by s.caja having round(sum(s.valor), 2) <> 0
$$;
revoke all on function public._conta_303_simplificado_libro(uuid, int, text) from public, anon, authenticated;
grant execute on function public._conta_303_simplificado_libro(uuid, int, text) to service_role;

-- La cuenta entera de un trimestre. p_man: las casillas escritas a mano, que mandan. Devuelve las casillas, el detalle de cada actividad (con las
-- letras del modelo oficial, para el fichero), lo que falta y las notas. «sabido» = se puede dar un resultado.
create or replace function public._conta_303_simplificado(p_company uuid, p_year int, p_period text, p_man jsonb default '{}') returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_4t constant boolean := p_period = '4T'; v_ano_ini constant date := make_date(p_year, 1, 1); v_ano_fin constant date := make_date(p_year, 12, 31);
  e constant text := 'FM999G999G990D00'; v_man jsonb := coalesce(p_man, '{}');
  v_desde date; v_hasta date; v_ids uuid[]; v_n int; v_g numeric[]; v_comun numeric := 0; v_parte numeric; v_i int; v_q int;
  a record; m public.conta_estimacion_modulos; t record; x record;
  v_faltas text[] := '{}'; v_antes int; v_notas text[] := '{}'; v_avisos text[] := '{}'; v_frases text[] := '{}';
  v_mods jsonb; v_acts jsonb := '[]'; v_que text; v_u numeric; v_imp numeric; v_min numeric; v_pct numeric; v_ind text;
  c numeric; d numeric; z numeric; f numeric; g numeric; i numeric; k numeric; l numeric; mm numeric;
  v_ini date; v_fin date; v_dias int; v_trim int; v_temp int; v_ds int;
  v47 numeric := 0; v48 numeric := 0; v49 numeric; v50 numeric := 0; v51 numeric; v52 numeric; v53 numeric; v54 numeric; v55 numeric; v56 numeric; v57 numeric; v58 numeric;
  v_box jsonb; v_lib jsonb; v_vendidos text; v_sinq text; v_v jsonb;
begin
  if p_period !~ '^[1-4]T$' then
    return jsonb_build_object('sabido', false, 'casillas', '{}'::jsonb, 'actividades', '[]'::jsonb, 'notas', '[]'::jsonb, 'avisos', '[]'::jsonb,
      'faltas', jsonb_build_array('El régimen simplificado se declara por trimestres y esta empresa presenta el 303 cada mes: cámbialo en «Tus impuestos».'));
  end if;
  select q.desde, q.hasta into v_desde, v_hasta from public.conta_impuesto_periodo_fechas(p_year, p_period) q;
  v_trim := v_hasta - v_desde + 1;

  -- Las actividades del periodo (en el 4T, las del año), la principal primero.
  select array_agg(ca.id order by ca.is_main desc, ca.started_on nulls last, ca.created_at, ca.id) into v_ids from public.company_activity ca
   where ca.company_id = p_company and coalesce(ca.started_on, v_ano_ini) <= v_hasta and coalesce(ca.ended_on, v_hasta) >= case when v_4t then v_ano_ini else v_desde end;
  v_n := coalesce(cardinality(v_ids), 0);
  if v_n = 0 and exists (select 1 from public.company_activity ca where ca.company_id = p_company and coalesce(ca.started_on, v_ano_ini) <= v_ano_fin and coalesce(ca.ended_on, v_ano_fin) >= v_ano_ini) then
    v_notas := v_notas || 'Ninguna actividad estaba abierta en este trimestre: no hay cuota que ingresar a cuenta.'::text;
  elsif v_n = 0 then v_faltas := v_faltas || 'La empresa no tiene ninguna actividad en el periodo: ponla en «A qué te dedicas».'::text; end if;

  -- 4T · De una vez, todo el año: las cuotas soportadas corrientes, por actividad (las que no la dicen, a partes iguales), y el volumen de
  -- operaciones de la página 04.
  v_g := array_fill(0::numeric, array[greatest(v_n, 1)]); v_v := '{}';
  if v_4t then
    for x in
      with e as materialized (
        select v.book, v.source_type, v.source_id, v.tax_base, v.deductible_amount, v.exempt_cause, v.qualification, j.cajas
          from generate_series(1, 4) q cross join lateral public.conta_impuesto_303_apuntes(p_company, p_year, q || 'T') v
          cross join lateral public.conta_impuesto_303_cajas(v) j
      ), s as (
        select 'soportadas' as que, ge.actividad_id as act, null::text as caja, e.deductible_amount as valor from e
          left join public.conta_estimacion_grupo ge on e.source_type = 'supplier_invoice' and ge.company_id = p_company and ge.documento = 'recibida' and ge.documento_id = e.source_id
         where cardinality(e.cajas) in (2, 4) and e.cajas[cardinality(e.cajas)] in ('29', '33', '37', '41', '42')
        union all
        select 'soportadas', null, null, w.valor from generate_series(1, 4) q cross join lateral public.conta_impuesto_303_caja(p_company, p_year, q || 'T') w where w.caja = '29'
        union all
        select 'volumen', null, case e.cajas[1] when '59' then '93' when '60' then '94' when '120' then '84' when '122' then '125'
                                     else case when e.exempt_cause is not null or e.qualification like 'E%' then '83' else '86' end end, e.tax_base
          from e where e.book = 'issued' or e.cajas[1] = '120'
      )
      select s.que, s.act, s.caja, sum(s.valor) as valor from s group by s.que, s.act, s.caja
    loop
      if x.que = 'volumen' then v_v := v_v || jsonb_build_object(x.caja, round(x.valor, 2)); continue; end if;
      v_i := array_position(v_ids, x.act);
      if v_i is null then v_comun := v_comun + x.valor; else v_g[v_i] := v_g[v_i] + x.valor; end if;
    end loop;
    if v_n > 0 then
      v_parte := trunc(v_comun / v_n, 2);
      for v_i in 1 .. v_n loop v_g[v_i] := v_g[v_i] + case when v_i = 1 then v_comun - v_parte * (v_n - 1) else v_parte end; end loop;
    end if;
    if v_n > 1 and v_comun <> 0 then
      v_notas := v_notas || (translate(to_char(v_comun, e), ',.', '.,') || ' € de compras sin actividad se reparten a partes iguales entre las ' || v_n || '.');
    end if;
  end if;

  for a in
    select ca.*, y.ord, y.epi, regexp_replace(y.epi, '[^0-9]', '', 'g') as cifras
      from unnest(v_ids) with ordinality u(id, ord) join public.company_activity ca on ca.id = u.id
      cross join lateral (select u.ord::int as ord, coalesce(nullif(btrim(ca.erp10_epigrafe), ''), nullif(split_part(coalesce(ca.iae_code, ''), '_', 2), ''), '') as epi) y
     order by u.ord
  loop
    v_antes := coalesce(cardinality(v_faltas), 0);
    v_que := '«' || a.description || '»';
    if coalesce(a.vat_regime, 'simplificado') <> 'simplificado' then
      v_faltas := v_faltas || ('La actividad ' || v_que || ' no va en el simplificado: Sumied todavía no declara los dos regímenes en el mismo 303.'); continue;
    end if;
    if a.cifras = '722' and (a.epi ~* '^722[^0-9a-z]*[b-z]$' or a.description ~* 'residuo') then
      v_faltas := v_faltas || ('La actividad ' || v_que || ' parece de transporte de residuos: su tabla del simplificado es otra y Sumied no la tiene.'); continue;
    end if;
    if a.kind <> 'business' or a.iae_code like '2\_%' or not exists (select 1 from public._conta_modulos_iva(p_year) o where o.cifras = a.cifras) then
      v_faltas := v_faltas || ('No tengo la tabla del simplificado de ' || p_year || ' para el epígrafe ' || coalesce(nullif(a.epi, ''), '(sin poner)') || ' ' || v_que || '.'); continue;
    end if;
    select * into m from public.conta_estimacion_modulos o where o.company_id = p_company and o.actividad_id = a.id and o.ejercicio = p_year and o.momento = case when v_4t then 'anual' else 'inicio' end;
    if m.id is null or m.sin_datos_base then
      v_faltas := v_faltas || ('Faltan los datos-base ' || case when v_4t then 'definitivos de ' || p_year else 'a 1 de enero de ' || p_year || ' (o al alta)' end || ' de ' || v_que ||
                               ': ponlos en Modelo 131 › Datos-base.'); continue;
    end if;

    if a.cifras = '6732' then
      v_avisos := v_avisos || ('Si ' || v_que || ' cobra comisiones por loterías o apuestas, su cuota no está aquí: Sumied todavía no la calcula.');
    end if;
    -- [C] La cuota del año: unidades (con dos decimales) por su importe.
    v_mods := '[]'; c := 0;
    for t in select * from public._conta_modulos_iva(p_year) o where o.cifras = a.cifras order by o.orden loop
      v_u := round(case t.clave when 'empleado' then m.asalariados + (m.unidades ->> 'no_asalariado')::numeric else (m.unidades ->> t.clave)::numeric end, 2);
      if v_u is null or (t.clave = 'empleado' and v_u = 0) then
        v_faltas := v_faltas || ('En los datos-base de ' || v_que || ' falta «' || case t.clave when 'empleado' then 'Personal no asalariado' else t.nombre end || '»' ||
                                 case t.clave when 'empleado' then ' (el titular cuenta).' else ': ponlo, aunque sea 0.' end);
        continue;
      end if;
      v_imp := round(v_u * t.importe, 2); c := c + v_imp;
      v_mods := v_mods || jsonb_build_object('clave', t.clave, 'nombre', t.nombre, 'unidades', v_u, 'importe', v_imp);
      v_min := t.cuota_minima; v_pct := t.a_cuenta; v_ind := t.indicador;
    end loop;
    d := m.reducciones_iva;
    if d > c then v_faltas := v_faltas || ('La reducción de I.V.A. de ' || v_que || ' es mayor que su cuota.'); end if;

    v_ini := greatest(coalesce(a.started_on, v_desde), v_desde); v_fin := least(coalesce(a.ended_on, v_hasta), v_hasta);
    v_dias := greatest(0, v_fin - v_ini + 1);
    v_temp := m.temporada_dias; z := 0; v_ds := null;
    if v_4t and (v_temp is null) is distinct from coalesce((select o.temporada_dias is null from public.conta_estimacion_modulos o where o.company_id = p_company and o.actividad_id = a.id
                                                              and o.ejercicio = p_year and o.momento = 'inicio' and not o.sin_datos_base), v_temp is null) then
      v_faltas := v_faltas || ('En los datos-base de ' || v_que || ', la temporada está en los de 1 de enero o en los definitivos, pero no en los dos: ponla en los dos o quítala.');
    end if;
    if v_4t and (a.started_on > v_ano_ini or a.ended_on < v_ano_fin) then
      v_avisos := v_avisos || (v_que || ' no ha estado abierta todo ' || p_year || ': los datos-base definitivos tienen que ser la media del año entero (personas por sus horas entre 1.800; toneladas, metros y demás por los días que se usaron entre 365).');
    end if;
    if v_temp is not null and m.temporada_desde is null then
      v_faltas := v_faltas || ('En los datos-base de ' || v_que || ' faltan las fechas de la temporada.');
    end if;
    if coalesce(cardinality(v_faltas), 0) > v_antes then continue; end if;

    if not v_4t then
      -- [F] El ingreso a cuenta. De temporada: la cuota por día del año anterior, por los días de este trimestre y por su índice.
      if v_temp is not null then
        v_dias := greatest(0, least(m.temporada_hasta, v_fin) - greatest(m.temporada_desde, v_ini) + 1);
        z := case when v_temp <= 60 then 1.50 when v_temp <= 120 then 1.35 else 1.25 end;
        f := round((c - d) / v_temp * v_dias * v_pct / 100 * z, 2);
      else
        f := round((c - d) * v_pct / 100 * v_dias / v_trim, 2);
      end if;
      v47 := v47 + f;
      v_acts := v_acts || jsonb_build_object('actividad', a.id, 'descripcion', a.description, 'epigrafe', a.cifras, 'indicador', v_ind, 'modulos', v_mods,
        'C', c, 'D', d, 'Z', z, 'E', v_pct, 'F', f, 'dias_temporada', coalesce(v_temp, 0), 'dias', v_dias);
      v_frases := v_frases || (a.description || ': cuota del año ' || translate(to_char(c - d, e), ',.', '.,') || ' €, al ' || v_pct || ' %' ||
        case when v_temp is not null then ', de temporada (' || v_dias || ' días × ' || replace(z::text, '.', ',') || ')' when v_dias < v_trim then ', ' || v_dias || ' de ' || v_trim || ' días' else '' end ||
        ' = ' || translate(to_char(f, e), ',.', '.,') || ' €');
    else
      z := 0; k := m.cuotas_otros_paises;
      if v_temp is not null then
        v_ds := greatest(0, least(m.temporada_hasta, v_ano_fin) - greatest(m.temporada_desde, v_ano_ini) + 1);
        if v_ds not between 1 and 180 then v_faltas := v_faltas || ('La temporada de ' || v_que || ' dura ' || v_ds || ' días en ' || p_year || ': son de 1 a 180.'); continue; end if;
        if k > 0 then v_faltas := v_faltas || ('De temporada y con cuotas devueltas por otros países a la vez, la cuota mínima de ' || v_que || ' no la calcula Sumied.'); continue; end if;
        z := case when v_ds <= 60 then 1.50 when v_ds <= 120 then 1.35 else 1.25 end;
      end if;
      g := round(v_g[a.ord], 2) + round(c * 0.01, 2);
      i := round((c - d - g) * coalesce(nullif(z, 0), 1), 2);
      l := round((c - d) * v_min / 100 * coalesce(nullif(z, 0), 1), 2) + k;
      mm := greatest(i, l);
      v48 := v48 + mm;
      v_acts := v_acts || jsonb_build_object('actividad', a.id, 'descripcion', a.description, 'epigrafe', a.cifras, 'indicador', v_ind, 'modulos', v_mods,
        'C', c, 'D', d, 'G', g, 'H', z, 'I', i, 'J', v_min, 'K', k, 'L', l, 'M', mm, 'dias_4t', coalesce(v_ds, 0), 'soportadas', round(v_g[a.ord], 2));
      v_frases := v_frases || (a.description || ': cuota del año ' || translate(to_char(c - d, e), ',.', '.,') || ' €, menos ' || translate(to_char(g, e), ',.', '.,') ||
        ' € de I.V.A. de tus compras (con el 1 % de difícil justificación)' || case when z > 0 then ', × ' || replace(z::text, '.', ',') || ' por temporada' else '' end || ' = ' ||
        translate(to_char(i, e), ',.', '.,') || ' €; mínimo, ' || translate(to_char(l, e), ',.', '.,') || ' €: queda ' || translate(to_char(mm, e), ',.', '.,') || ' €');
      if a.cifras in ('699', '6912', '6732') then
        v_avisos := v_avisos || ('Mira que entre las compras de ' || v_que || ' no haya viajes, hoteles ni restaurantes: con local, su I.V.A. no se deduce aquí.');
      end if;
    end if;
  end loop;
  -- Con la [47] (o la [48]) escrita a mano, manda ella: lo que falte de las actividades ya no hace falta.
  if v_man ? (case when v_4t then '48' else '47' end) then
    if coalesce(cardinality(v_faltas), 0) > 0 then v_avisos := v_avisos || ('La [' || case when v_4t then '48' else '47' end || '] la escribió una persona: el fichero oficial no puede salir sin el detalle de los módulos.')::text; end if;
    v_faltas := '{}'; v47 := coalesce((v_man ->> '47')::numeric, 0); v48 := coalesce((v_man ->> '48')::numeric, 0);
  end if;

  -- Lo de los libros del trimestre.
  select coalesce(jsonb_object_agg(q.caja, q.valor), '{}') into v_lib from public._conta_303_simplificado_libro(p_company, p_year, p_period) q;
  v51 := coalesce((v_man ->> '51')::numeric, (v_lib ->> '51')::numeric, 0);
  v53 := coalesce((v_man ->> '53')::numeric, (v_lib ->> '53')::numeric, 0);
  v55 := coalesce((v_man ->> '55')::numeric, (v_lib ->> '55')::numeric, 0);
  v52 := coalesce((v_man ->> '52')::numeric, 0);
  v56 := coalesce((v_man ->> '56')::numeric, 0);
  if not v_man ? '52' then
    select string_agg('«' || b.descripcion || '»', ', ' order by b.codigo) into v_vendidos from public.conta_estimacion_bien b
     where b.company_id = p_company and b.motivo_baja = 'venta' and b.fecha_baja between v_desde and v_hasta;
    if v_vendidos is not null then
      v_faltas := v_faltas || ('Vendiste ' || v_vendidos || ' en el trimestre: escribe el I.V.A. de esa venta en la casilla [52], aunque sea 0.');
    end if;
  end if;
  -- Lo de un trimestre ya presentado que ha cambiado después: se dice, no se mete solo.
  select string_agg(tr.period, ', ' order by tr.period) into v_sinq
    from (select distinct on (o.period) o.id, o.period from public.tax_return o
           where o.company_id = p_company and o.form_code = '303' and o.fiscal_year = p_year and o.period ~ '^[1-4]T$' and o.period < p_period
             and o.status in ('filed', 'booked', 'paid', 'offset', 'refunded') order by o.period, o.sequence desc) tr
    cross join lateral (select coalesce(jsonb_object_agg(o.caja, o.valor), '{}') as j from public._conta_303_simplificado_libro(p_company, p_year, tr.period) o) lb
   where exists (select 1 from unnest(array['51', '53', '55']) k(caja)
                  where coalesce((lb.j ->> k.caja)::numeric, 0) <> coalesce((select bx.value from public.tax_return_box bx where bx.tax_return_id = tr.id and bx.box = k.caja), 0));
  if v_sinq is not null then
    v_avisos := v_avisos || ('En ' || v_sinq || ', ya presentado, los libros de hoy dan otra cosa en la [51], la [53] o la [55]: míralo; no se arrastra solo.');
  end if;

  if v_4t then
    -- [49] Los ingresos a cuenta de los trimestres del año, de sus 303 presentados. Si falta uno, no se sabe: no es 0.
    if v_man ? '49' then v49 := (v_man ->> '49')::numeric;
    else
      select coalesce(sum(p47.value), 0), string_agg(q.n || 'T', ', ' order by q.n) filter (where p47.value is null) into v49, v_sinq
        from generate_series(1, 3) q(n)
        left join lateral (select bx.value from public.tax_return tr join public.tax_return_box bx on bx.tax_return_id = tr.id and bx.box = '47'
                            where tr.company_id = p_company and tr.form_code = '303' and tr.fiscal_year = p_year and tr.period = q.n || 'T'
                              and tr.status in ('filed', 'booked', 'paid', 'offset', 'refunded') order by tr.sequence desc limit 1) p47 on true
       where exists (select 1 from public.company_activity ca where ca.company_id = p_company and coalesce(ca.started_on, v_ano_ini) < make_date(p_year, q.n * 3, 1) + interval '1 month'
                                                                and coalesce(ca.ended_on, v_ano_fin) >= make_date(p_year, q.n * 3 - 2, 1));
      if v_sinq is not null then
        v_faltas := v_faltas || ('No sé lo que ingresaste a cuenta en ' || v_sinq || ': escribe en la casilla [49] la suma de las [47] de tus 303 de ' || p_year || ' (aunque sea 0).');
      end if;
    end if;
    v50 := v48 - v49;
  end if;
  v54 := case when v_4t then v50 else v47 end + v51 + v52 + v53;
  v57 := v55 + v56;
  v58 := coalesce((v_man ->> '58')::numeric, v54 - v57);
  v_box := case when v_4t then jsonb_build_object('48', v48, '49', v49, '50', v50) else jsonb_build_object('47', v47) end
        || jsonb_build_object('51', v51, '52', v52, '53', v53, '54', v54, '55', v55, '56', v56, '57', v57, '58', v58) || (v_lib - array['51', '53', '55']);

  -- La [58] escrita a mano es la del justificante de un 303 presentado fuera: manda, y lo que Sumied no sabe pasa a aviso. Solo quedan las que
  -- escribió la persona; una calculada al lado parecería sabida. Del 1T al 3T hace falta la [47]: la resta el 4T.
  if v_man ? '58' then
    if coalesce(cardinality(v_faltas), 0) > 0 then
      v_avisos := v_avisos || ('Las casillas son las del justificante: Sumied no ha podido comprobarlas. ' || array_to_string(v_faltas, ' '));
    end if;
    v_faltas := case when v_4t or v_man ? '47' then '{}'::text[] else array['Escribe también la casilla [47] del justificante: el 4.º trimestre la resta.'] end;
    v_frases := '{}';
    v_box := (select jsonb_object_agg(k.key, k.value) from jsonb_each(v_man) k where k.key in ('47', '48', '49', '51', '52', '53', '55', '56', '58')) || (v_lib - array['51', '53', '55']);
  end if;

  -- 4T · Exonerado del 390: las operaciones del año (página 04).
  if v_4t then
    select coalesce(sum(b.importe_venta), 0) into v_u from public.conta_estimacion_bien b where b.company_id = p_company and b.motivo_baja = 'venta' and b.fecha_baja between v_ano_ini and v_ano_fin;
    if v_u <> 0 then
      v_v := v_v || jsonb_build_object('99', v_u);
      v_avisos := v_avisos || ('En el volumen del año, la [99] resta los ' || translate(to_char(v_u, e), ',.', '.,') || ' € de los bienes vendidos: mira que su factura esté entre tus ventas.');
    end if;
    if v48 <> 0 and coalesce((v_v ->> '86')::numeric, 0) = 0 then
      v_avisos := v_avisos || 'No hay ninguna venta del año en los libros: la página 04 diría que no has tenido operaciones. Trae tus facturas emitidas y vuelve a calcular.'::text;
    end if;
    v_box := v_box || v_v || jsonb_build_object('88', (select coalesce(sum(case when kk.key = '99' then -vv.n else vv.n end), 0) from jsonb_each_text(v_v) kk cross join lateral (select kk.value::numeric as n) vv));
  end if;

  return jsonb_build_object('sabido', coalesce(cardinality(v_faltas), 0) = 0 or v_man ? '58', 'casillas', v_box, 'actividades', v_acts, 'frases', to_jsonb(v_frases),
    'faltas', to_jsonb(v_faltas), 'notas', to_jsonb(v_notas), 'avisos', to_jsonb(v_avisos));
end $$;
revoke all on function public._conta_303_simplificado(uuid, int, text, jsonb) from public, anon, authenticated;
grant execute on function public._conta_303_simplificado(uuid, int, text, jsonb) to service_role;

-- 3 · Una clave más en «Lo comprobado» ───────────────────────────────────────────────────────────────────────────────
do $$
declare v_viva text := (select pg_get_constraintdef(c.oid) from pg_constraint c where c.conname = 'tax_return_check_check_key_check' and c.conrelid = 'public.tax_return_check'::regclass);
begin
  -- Si otra rama añadió una clave después de medir, no se le quita.
  if (select count(*) from regexp_matches(v_viva, '''[a-z0-9_]+''', 'g')) <> 39 + (strpos(v_viva, '''simplified''') > 0)::int then
    raise exception 'M303S: la lista de claves de tax_return_check no es la medida: no se toca. %', v_viva;
  end if;
end $$;
alter table public.tax_return_check drop constraint if exists tax_return_check_check_key_check;
alter table public.tax_return_check add constraint tax_return_check_check_key_check check (check_key = any (array[
  'book_vs_303', 'ledger_477_472', 'sum_303_vs_390', 'sum_111_vs_190', 'sum_115_vs_180', 'third_parties_347', 'mail_invoices_missing',
  'out_of_period', 'file_layout', 'previous_offset', 'ledger_4751', 'payees_111', 'withholding_unclassified', 'base_200', 'payees_190_nif',
  'payees_190_province', 'payroll_190', 'payees_180_nif', 'payees_180_province', 'lease_180', 'regularization', 'cut_390', 'missing_303_390',
  'unmapped_390', 'payees_347_nif', 'payees_347_province', 'excluded_347', 'sum_347_vs_book', 'eu_349_vs_303', 'eu_349_nif', 'eu_349_key',
  'eu_349_sales', 'eu_349_correction', 'eu_349_isp_eu', 'eu_349_cadence', 'eu_349_roi', 'eu_349_nif_form', 'prorrata',
  'cash_basis_supplier', 'simplified'   -- M303S
]));

-- 4 · Las funciones que cambian ──────────────────────────────────────────────────────────────────────────────────────
create or replace function pg_temp.m303s_cambiar(p_firma text, p_cambios text[][]) returns void language plpgsql as $$
declare v_def text; v_n int; v_veces int; i int;
begin
  v_def := pg_get_functiondef(to_regprocedure(p_firma));
  if v_def is null then raise exception 'M303S: no está %.', p_firma; end if;
  if strpos(v_def, 'M303S') > 0 then return; end if;   -- ya pasó
  for i in 1 .. array_length(p_cambios, 1) loop
    v_veces := p_cambios[i][3]::int;
    v_n := (length(v_def) - length(replace(v_def, p_cambios[i][1], ''))) / length(p_cambios[i][1]);
    if v_n <> v_veces then
      raise exception 'M303S: % no es la medida («%» sale % veces, y eran %): no se toca.', p_firma, p_cambios[i][1], v_n, v_veces;
    end if;
    v_def := replace(v_def, p_cambios[i][1], p_cambios[i][2]);
  end loop;
  perform public._respaldar_funcion(p_firma, '20261223T1400_80cy1u_m303s_iva_simplificado');
  execute v_def;
end $$;

-- 4a · Guardar los datos-base: los dos importes del I.V.A.
select pg_temp.m303s_cambiar('public.conta_estimacion_modulos_guardar(uuid,jsonb)', array[
  array['  v_epig text; v_nuevo boolean; k text; v jsonb;', '  v_epig text; v_nuevo boolean; k text; v jsonb; v_red numeric; v_otr numeric;   -- M303S', '1'],
  array['  v_act := (p_dato->>''actividad_id'')::uuid;',
        '  if coalesce(nullif(p_dato->>''reducciones_iva'', ''''), ''0'') !~ ''^[0-9]{1,12}(\.[0-9]{1,2})?$'' or coalesce(nullif(p_dato->>''cuotas_otros_paises'', ''''), ''0'') !~ ''^[0-9]{1,12}(\.[0-9]{1,2})?$'' then' || chr(10) ||
        '    raise exception ''La reducción de I.V.A. y las cuotas de otros países son importes con dos decimales como mucho.'' using errcode = ''22023''; end if;' || chr(10) ||
        '  v_red := coalesce(nullif(p_dato->>''reducciones_iva'', '''')::numeric, 0); v_otr := coalesce(nullif(p_dato->>''cuotas_otros_paises'', '''')::numeric, 0);' || chr(10) ||
        '  v_act := (p_dato->>''actividad_id'')::uuid;', '1'],
  array['inicio_nueva, inicio_discapacidad, origen, cambiado_por_nombre)', 'inicio_nueva, inicio_discapacidad, reducciones_iva, cuotas_otros_paises, origen, cambiado_por_nombre)', '1'],
  array['v_ini, v_dis, ''sumied''', 'v_ini, v_dis, v_red, v_otr, ''sumied''', '1'],
  array['inicio_discapacidad = excluded.inicio_discapacidad,', 'inicio_discapacidad = excluded.inicio_discapacidad, reducciones_iva = excluded.reducciones_iva, cuotas_otros_paises = excluded.cuotas_otros_paises,', '1']
]);

-- 4b · El cálculo.
select pg_temp.m303s_cambiar('public.conta_impuesto_303_calcular(uuid,integer,text)', array[
  array['  v_est boolean := public._conta_303_estimacion(p_company);   -- IVA1: con libros de estimación, también de ellos' || chr(10),
        '  v_est boolean := public._conta_303_estimacion(p_company);   -- IVA1: con libros de estimación, también de ellos' || chr(10) ||
        '  v_simp boolean := public._conta_303_simplificada(p_company); v_s jsonb; v58 numeric := 0;   -- M303S' || chr(10), '1'],
  array['  if coalesce(p.vat_scheme_code, ''general'') not in (''general'') then',
        '  -- M303S · El simplificado, sí; y van juntos: módulos en la renta y simplificado en el I.V.A.' || chr(10) ||
        '  if v_simp and coalesce(p.vat_prorata, false) then v_no := v_no || jsonb_build_object(''motivo'', ''prorrata'', ''texto'', ''La empresa va en el régimen simplificado y aplica prorrata: Sumied todavía no declara las dos cosas juntas.''); end if;' || chr(10) ||
        '  if p.tax_regime = ''objetiva'' and coalesce(p.vat_scheme_code, ''general'') = ''general'' then v_no := v_no || jsonb_build_object(''motivo'', ''regimen'', ''texto'', ''La empresa está en módulos y su I.V.A. sigue en el régimen general: ponle el régimen simplificado (o el suyo) en Tu empresa › Tus impuestos y vuelve a calcular.''); end if;' || chr(10) ||
        '  if p.vat_scheme_code = ''simplificado'' and not v_simp then v_no := v_no || jsonb_build_object(''motivo'', ''regimen'', ''texto'', ''El I.V.A. simplificado va con la estimación objetiva (módulos), y la empresa no está en ella: mira su tipo de régimen en Tu empresa.''); end if;' || chr(10) ||
        '  -- El régimen es el de hoy; si ese año fue el otro, se para: no se declara un año con las reglas de otro.' || chr(10) ||
        '  if not v_simp and (exists (select 1 from public.conta_estimacion_modulos m where m.company_id = p_company and m.ejercicio = p_year)' || chr(10) ||
        '     or exists (select 1 from public.tax_return t8 join public.tax_return_box b8 on b8.tax_return_id = t8.id and b8.box in (''47'', ''48'') and b8.value <> 0 where t8.company_id = p_company and t8.form_code = ''303'' and t8.fiscal_year = p_year and t8.status in (''filed'', ''booked'', ''paid'', ''offset'', ''refunded''))) then' || chr(10) ||
        '    v_no := v_no || jsonb_build_object(''motivo'', ''regimen_del_ano'', ''texto'', ''En '' || p_year || '' la empresa fue en módulos (tiene datos-base o un 303 del simplificado) y hoy no está en ese régimen: para calcular este 303, ponle otra vez módulos y simplificado; después, su régimen de ahora. Si los datos-base son un error, bórralos.'');' || chr(10) ||
        '  end if;' || chr(10) ||
        '  if v_simp and exists (select 1 from public.tax_return t8 join public.tax_return_box b8 on b8.tax_return_id = t8.id and b8.box in (''27'', ''45'') and b8.value <> 0 where t8.company_id = p_company and t8.form_code = ''303'' and t8.fiscal_year = p_year and t8.status in (''filed'', ''booked'', ''paid'', ''offset'', ''refunded'')) then' || chr(10) ||
        '    v_no := v_no || jsonb_build_object(''motivo'', ''regimen_del_ano'', ''texto'', ''Los 303 de '' || p_year || '' ya presentados son del régimen general y hoy la empresa está en el simplificado: para calcular este, ponle otra vez el régimen general; después, el de ahora.'');' || chr(10) ||
        '  end if;' || chr(10) ||
        '  if coalesce(p.vat_scheme_code, ''general'') not in (''general'', ''simplificado'') then', '1'],
  array['  select coalesce(jsonb_object_agg(box, value), ''{}'') into v_man from public.tax_return_box',
        '  -- M303S · Las del régimen general escritas a mano cuando la empresa estaba en él: aquí no van, y se dice en el registro.' || chr(10) ||
        '  if v_simp then' || chr(10) ||
        '    with fuera as (delete from public.tax_return_box where tax_return_id = r.id and origin = ''manual'' and box in (''01'', ''03'', ''04'', ''06'', ''07'', ''09'', ''27'', ''28'', ''29'', ''30'', ''31'', ''40'', ''41'', ''45'', ''46'') returning box, value)' || chr(10) ||
        '    insert into public.tax_return_event (tax_return_id, account_id, company_id, by_user, by_name, kind, message, detail)' || chr(10) ||
        '    select r.id, c.account_id, p_company, auth.uid(), v_quien, ''note'', ''La empresa está en el régimen simplificado: se quitan las casillas del régimen general escritas a mano ('' || string_agg(''['' || box || '']'', '', '' order by box) || '').'', jsonb_build_object(''quitadas'', jsonb_object_agg(box, value)) from fuera having count(*) > 0;' || chr(10) ||
        '  end if;' || chr(10) ||
        '  select coalesce(jsonb_object_agg(box, value), ''{}'') into v_man from public.tax_return_box', '1'],
  array['when v_lineas = 0 and v71 = 0 then ''no_activity''', 'when v_lineas = 0 and v71 = 0 and not (v_simp and (v58 <> 0 or coalesce((v_s->''casillas''->>''47'')::numeric, 0) <> 0 or coalesce((v_s->''casillas''->>''48'')::numeric, 0) <> 0)) /* M303S */ then ''no_activity''', '1'],
  array['  for b in' || chr(10) || '    with l as (select l.boxes,',
        '  -- M303S · En el simplificado, las suyas: la [47] a la [58] y las informativas; ninguna del régimen general.' || chr(10) ||
        '  if v_simp then' || chr(10) ||
        '    v_s := public._conta_303_simplificado(p_company, p_year, p_period, v_man);' || chr(10) ||
        '    insert into public.tax_return_box (tax_return_id, account_id, company_id, box, value, source)' || chr(10) ||
        '    select r.id, c.account_id, p_company, t.k, round(t.v::numeric, 2), jsonb_build_object(''de'', ''régimen simplificado (módulos)'') from jsonb_each_text(v_s->''casillas'') t(k, v) where t.v is not null' || chr(10) ||
        '    on conflict (tax_return_id, box) do nothing;' || chr(10) ||
        '    v58 := coalesce((v_s->''casillas''->>''58'')::numeric, 0);' || chr(10) ||
        '  end if;' || chr(10) ||
        '  for b in' || chr(10) || '    with l as (select l.boxes,', '1'],
  array['g) s   -- CAJ1' || chr(10) || '     group by caja', 'g) s   -- CAJ1' || chr(10) || '     where not v_simp   -- M303S' || chr(10) || '     group by caja', '1'],
  array['  v66 := round(v46 * 100 / 100, 2);', '  v66 := round((v46 + v58) * 100 / 100, 2);   -- M303S: [64] = [46]+[58]+[76]', '1'],
  array['           or ((not v_vacio_exp', '           or ((not v_simp or (v_s->>''sabido'')::boolean) and (not v_vacio_exp', '1'],
  array['(''64'', v46, ''[46]+[58]+[76]'')', '(''64'', v46 + v58, ''[46]+[58]+[76]'')', '1'],
  array['  if not v_vacio then' || chr(10) || '    insert into public.tax_return_check', '  if not v_vacio and not v_simp then   -- M303S: en el simplificado no van las ventas, no hay con qué comparar' || chr(10) || '    insert into public.tax_return_check', '1'],
  array['               else ''Las '' || v_lineas || '' facturas del libro de IVA de este periodo están en el 303, cada una en su casilla.'' end,',
        '               when v_simp then ''Las '' || v_lineas || '' facturas del periodo están miradas. En el régimen simplificado las ventas no van al 303: el I.V.A. sale de los módulos (abajo).''   -- M303S' || chr(10) ||
        '               else ''Las '' || v_lineas || '' facturas del libro de IVA de este periodo están en el 303, cada una en su casilla.'' end,', '1'],
  array['  -- Lo que quedó por compensar antes: si no se sabe, se pide (no se da por 0).' || chr(10),
        '  -- M303S · De dónde sale el simplificado, o lo que falta para calcularlo. El detalle lo lleva el fichero (página 02).' || chr(10) ||
        '  if v_simp then' || chr(10) ||
        '    insert into public.tax_return_check (tax_return_id, account_id, company_id, check_key, result, title, detail)' || chr(10) ||
        '    values (r.id, c.account_id, p_company, ''simplified'', case when jsonb_array_length(v_s->''faltas'') > 0 then ''error'' when jsonb_array_length(v_s->''avisos'') > 0 then ''warning'' else ''ok'' end,' || chr(10) ||
        '            (select string_agg(q.x, '' '' order by q.n) from (select 0 as n, ''Régimen simplificado. Para calcularlo falta esto:'' as x where jsonb_array_length(v_s->''faltas'') > 0' || chr(10) ||
        '               union all select 1, ''Régimen simplificado.'' where jsonb_array_length(v_s->''faltas'') = 0' || chr(10) ||
        '               union all select 100 + lin.pos, lin.txt from jsonb_array_elements_text(v_s->''faltas'') with ordinality lin(txt, pos)' || chr(10) ||
        '               union all select 200 + lin.pos, lin.txt || ''.'' from jsonb_array_elements_text(coalesce(v_s->''frases'', ''[]'')) with ordinality lin(txt, pos)' || chr(10) ||
        '               union all select 300 + lin.pos, lin.txt from jsonb_array_elements_text(v_s->''notas'') with ordinality lin(txt, pos)' || chr(10) ||
        '               union all select 400 + lin.pos, lin.txt from jsonb_array_elements_text(v_s->''avisos'') with ordinality lin(txt, pos)) q),' || chr(10) ||
        '            jsonb_build_object(''actividades'', v_s->''actividades'', ''faltas'', v_s->''faltas'', ''avisos'', v_s->''avisos'', ''notas'', v_s->''notas''));' || chr(10) ||
        '    -- Las casillas de cada factura, las de este régimen (al final: lo de arriba mira las del general).' || chr(10) ||
        -- sin where: sí lo tiene (t.tax_return_id = r.id), cuatro líneas más abajo; la orden va partida en cadenas y el lector no llega.
        '    update public.tax_return_line t set boxes = (case when t.boxes[1] = ''10'' and (select si.vat_operation from public.supplier_invoice si where si.id = t.supplier_invoice_id) is distinct from ''intra_servicios'' then array[''51'']' || chr(10) ||
        '                                                      when t.boxes[1] in (''10'', ''12'') then array[''53''] when t.boxes[1] in (''59'', ''60'', ''120'', ''122'') then t.boxes else ''{}''::text[] end)' || chr(10) ||
        '                                                || (case when cardinality(t.boxes) in (2, 4) and t.boxes[cardinality(t.boxes)] in (''31'', ''35'', ''39'') then array[''55''] else ''{}''::text[] end)' || chr(10) ||
        '     where t.tax_return_id = r.id and cardinality(t.boxes) > 0;' || chr(10) ||
        '  end if;' || chr(10) || chr(10) ||
        '  -- Lo que quedó por compensar antes: si no se sabe, se pide (no se da por 0).' || chr(10), '1']
]);

-- 4c · Lo no declarado de antes (CUA1) compara casillas del régimen general: en el simplificado, nada.
select pg_temp.m303s_cambiar('public.conta_impuesto_303_regularizacion(uuid,integer,text)', array[
  array['or not public._conta_303_estimacion(p_company) then return; end if;', 'or not public._conta_303_estimacion(p_company) or public._conta_303_simplificada(p_company) /* M303S */ then return; end if;', '1']
]);

-- 4d · El estimado del periodo («Análisis»): [54] menos [57]. Si falta algo, lo dice.
select pg_temp.m303s_cambiar('public.conta_impuesto_303_desde_libro(uuid,integer,text)', array[
  array['  -- Los mismos apuntes que el cálculo (con «deducida en»), con sus casillas.' || chr(10),
        '  -- M303S · En el simplificado, sus casillas: la [54] es lo que se ingresa y la [57], lo que se deduce.' || chr(10) ||
        '  if public._conta_303_simplificada(p_company) then' || chr(10) ||
        '    v_no := public._conta_303_simplificado(p_company, p_year, p_period, (select jsonb_object_agg(b.box, b.value) from public.tax_return t join public.tax_return_box b on b.tax_return_id = t.id' || chr(10) ||
        '              where t.company_id = p_company and t.form_code = ''303'' and t.fiscal_year = p_year and t.period = p_period and t.sequence = 1 and b.origin = ''manual'' and b.value is not null));' || chr(10) ||
        '    if not (v_no->>''sabido'')::boolean then raise exception ''Falta algo para calcular el simplificado: %'', v_no->''faltas''->>0 using errcode = ''22023''; end if;' || chr(10) ||
        '    return jsonb_build_object(''desde'', v_desde, ''hasta'', v_hasta, ''apuntes'', (select count(*) from public.conta_impuesto_303_apuntes(p_company, p_year, p_period)), ''casillas'', v_no->''casillas'',' || chr(10) ||
        '                              ''27'', v_no->''casillas''->''54'', ''45'', v_no->''casillas''->''57'', ''46'', v_no->''casillas''->''58'', ''no_sabe'', ''{}''::jsonb, ''caja'', ''{}''::jsonb, ''caja_claves'', ''[]''::jsonb, ''regularizacion'', ''{}''::jsonb, ''simplificado'', true);' || chr(10) ||
        '  end if;' || chr(10) ||
        '  -- Los mismos apuntes que el cálculo (con «deducida en»), con sus casillas.' || chr(10), '1']
]);

-- 4e · Los datos del fichero: el detalle de cada actividad (página 02) y, si no presenta el 390, lo de la página 04.
select pg_temp.m303s_cambiar('public.conta_impuesto_303_fichero(uuid)', array[
  array['                            ''sin_actividad'', r.result_kind = ''no_activity'',',
        '                            -- M303S' || chr(10) ||
        '                            ''simplificado'', case when public._conta_303_simplificada(r.company_id) then (select jsonb_build_object(''actividades'', k.detail->''actividades'',' || chr(10) ||
        '                               ''presenta_347'', exists (select 1 from public.tax_obligation o where o.company_id = r.company_id and o.form_code = ''347'' and o.active and o.valid_to is null))' || chr(10) ||
        '                               from public.tax_return_check k where k.tax_return_id = r.id and k.check_key = ''simplified'') end,' || chr(10) ||
        '                            ''sin_actividad'', r.result_kind = ''no_activity'',', '1']
]);

-- 4f · Contabilizar: en estimación objetiva no hay asientos.
select pg_temp.m303s_cambiar('public.conta_impuesto_303_contabilizar(uuid)', array[
  array['  select desde, hasta into v_desde, v_hasta from public.conta_impuesto_periodo_fechas(r.fiscal_year, r.period);' || chr(10),
        '  -- M303S · El simplificado va con módulos: sin plan de cuentas, no hay asiento de liquidación.' || chr(10) ||
        '  if public._conta_303_simplificada(r.company_id) then' || chr(10) ||
        '    if r.status = ''filed'' then update public.tax_return set status = ''booked'', updated_at = now() where id = r.id; end if;' || chr(10) ||
        '    insert into public.tax_return_event (tax_return_id, account_id, company_id, by_user, by_name, kind, message)' || chr(10) ||
        '    values (r.id, r.account_id, r.company_id, auth.uid(), v_nombre, ''note'', ''En módulos no hay asiento de liquidación.'');' || chr(10) ||
        '    return jsonb_build_object(''ok'', true, ''asiento'', null, ''mensaje'', ''Hecho. La empresa está en módulos: no lleva asientos.'');' || chr(10) ||
        '  end if;' || chr(10) ||
        '  select desde, hasta into v_desde, v_hasta from public.conta_impuesto_periodo_fechas(r.fiscal_year, r.period);' || chr(10), '1']
]);

-- 4g · Las casillas que se pueden escribir a mano en el simplificado.
select pg_temp.m303s_cambiar('public.conta_impuesto_casillas_poner(uuid,jsonb,text)', array[
  array['    if not (k = any (v_vale)) then',
        '    if public._conta_303_simplificada(r.company_id) and k in (''01'', ''03'', ''04'', ''06'', ''07'', ''09'', ''27'', ''28'', ''29'', ''30'', ''31'', ''40'', ''41'', ''45'', ''46'') then   -- M303S' || chr(10) ||
        '      raise exception ''La casilla [%] es del régimen general y la empresa está en el simplificado: escribe la [58] (y la [47] del 1.º al 3.er trimestre).'', k using errcode = ''22023'';' || chr(10) ||
        '    end if;' || chr(10) ||
        '    if not (k = any (v_vale)) and not (k in (''47'', ''48'', ''49'', ''51'', ''52'', ''53'', ''55'', ''56'', ''58'') and public._conta_303_simplificada(r.company_id)) /* M303S */ then', '1'],
  array['  if v_c ?& array[''110'', ''87'']',
        '  if v_c ?& array[''58'', ''71''] and abs((v_c->>''58'')::numeric - coalesce((v_c->>''78'')::numeric, 0) - (v_c->>''71'')::numeric) >= 0.005 then' || chr(10) ||
        '    raise exception ''Las casillas no cuadran: [58] − [78] tiene que dar la [71] (% − % no es %). Mira el justificante otra vez.'', v_c->>''58'', coalesce(v_c->>''78'', ''0''), v_c->>''71'' using errcode = ''22023'';' || chr(10) ||
        '  end if;' || chr(10) ||
        '  if v_c ?& array[''110'', ''87'']', '1']
]);

-- 4h · Sus modelos: el simplificado no presenta el 390 (su resumen va en el 303 del 4T).
select pg_temp.m303s_cambiar('public.conta_impuesto_reglas(uuid)', array[
  array['    when coalesce(p.sii, false) then ''Llevas el SII:',
        '    when p.vat_scheme_code = ''simplificado'' and p.tax_regime = ''objetiva'' then ''Estás en módulos: del 1.º al 3.er trimestre adelantas una parte de la cuota de tus módulos y en el 4.º se ajusta con el I.V.A. de tus compras.''   -- M303S' || chr(10) ||
        '    when coalesce(p.sii, false) then ''Llevas el SII:', '1'],
  array['    active := case t.code when ''303'' then v_303 when',
        '    active := case t.code when ''303'' then v_303 and not (coalesce(p.vat_scheme_code, ''general'') = ''simplificado'' and coalesce(p.tax_regime, '''') = ''objetiva'' and not v_mensual' || chr(10) ||
        '        -- Si sus 303 presentados del año pasado o de este son del general, ese 390 le toca todavía.' || chr(10) ||
        '        and not exists (select 1 from public.tax_return t3 join public.tax_return_box b3 on b3.tax_return_id = t3.id and b3.box in (''27'', ''45'') and b3.value <> 0' || chr(10) ||
        '                         where t3.company_id = p_company and t3.form_code = ''303'' and t3.fiscal_year >= extract(year from now() at time zone ''Europe/Madrid'')::int - 1' || chr(10) ||
        '                           and t3.status in (''filed'', ''booked'', ''paid'', ''offset'', ''refunded''))) when', '1'],
  array['''presenta_el_periodico'', active,', '''presenta_el_periodico'', active or (t.code = ''303'' and v_303),', '1'],
  array['    why := case when active then ''Presentas el '' || t.code',
        '    why := case when t.code = ''303'' and v_303 and not active then ''Estás en el régimen simplificado del I.V.A.: el resumen del año va en el 303 del 4.º trimestre y no presentas el 390.''' || chr(10) ||
        '                when active then ''Presentas el '' || t.code', '1']
]);

-- 4i · El 349 se casa con la [10] del 303, que en el simplificado no existe: allí, con las compras a la U.E. de los mismos apuntes.
-- Los dos trozos son iguales con y sin UEV2.2 (que está en producción antes que en main).
select pg_temp.m303s_cambiar('public.conta_impuesto_349_calcular(uuid,integer,text)', array[
  array['v_de := ''del libro, aún sin presentar'';', 'v_de := case when public._conta_303_simplificada(p_company) then ''en módulos, de los libros'' else ''del libro, aún sin presentar'' end;   -- M303S', '1'],
  array['public.conta_impuesto_303_desde_libro(p_company, p_year, p_period) -> ''casillas''',
        '(public.conta_impuesto_303_desde_libro(p_company, p_year, p_period) -> ''casillas'') || case when public._conta_303_simplificada(p_company) then jsonb_build_object(''10'', (' || chr(10) ||
        '      select coalesce(sum(v.tax_base), 0) from public.conta_impuesto_303_apuntes(p_company, p_year, p_period) v cross join lateral public.conta_impuesto_303_cajas(v) j where j.cajas[1] = ''10'')) else ''{}'' end', '1']
]);
