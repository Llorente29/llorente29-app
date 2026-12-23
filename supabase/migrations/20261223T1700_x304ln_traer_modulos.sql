-- supabase/migrations/20261223T1700_x304ln_traer_modulos.sql
-- cambia: public.conta_estimacion_traer_erp10 · prueba: supabase/staging/sql/20261223_x304ln_traer_modulos_prueba.sql
-- cambia: public.conta_estimacion_traer_erp10_ingresos · prueba: supabase/staging/sql/20261223_x304ln_traer_modulos_prueba.sql
-- cambia: public.conta_alta_erp10_codigo · prueba: supabase/staging/sql/20261223_x304ln_traer_modulos_prueba.sql
-- cambia: public.conta_impuesto_reglas · prueba: supabase/staging/sql/20261223_x304ln_traer_modulos_prueba.sql
-- cambia: public.conta_impuesto_cadencia_de · prueba: supabase/staging/sql/20261223_x304ln_traer_modulos_prueba.sql
-- cambia: public._conta_traida_libros_vivas · prueba: supabase/staging/sql/20261223_x304ln_traer_modulos_prueba.sql
-- cambia: public._conta_traida_libros_presentado · prueba: supabase/staging/sql/20261223_x304ln_traer_modulos_prueba.sql
-- cambia: public.conta_erp10_traida_libros_ver · prueba: supabase/staging/sql/20261223_x304ln_traer_modulos_prueba.sql
-- cambia: public.conta_erp10_cuadre_por_cuadrar · prueba: supabase/staging/sql/20261223_x304ln_traer_modulos_prueba.sql
--
-- MODT1 · «TRAER DE ERP10» Y EL ALTA ADMITEN A LOS AUTÓNOMOS EN MÓDULOS (estimación objetiva). El 131 y el 303 simplificado ya están; faltaba
-- poder meterlos. Medido en producción el 22/12: 0 empresas en objetiva y 42 autónomos de ERP10 en módulos, así que ninguna cifra de hoy
-- cambia. Esta migración no da de alta ni trae a nadie.
--   · traer y traer_ingresos: sus libros entran por las mismas funciones que los de estimación directa. Una sociedad sigue sin entrar.
--   · el alta: «modulos» solo si ERP10 lo dice, y al revés; con su I.V.A. (simplificado, o recargo de equivalencia si todo va en él).
--   · los modelos: a quien está en objetiva le toca el 131 y no el 130 (Reglamento del I.R.P.F., arts. 109 a 111; Orden EHA/672/2007). El 131
--     no estaba en la tabla de modelos: se añade, como el 130 (tampoco tiene plazos en tax_form_deadline: los pone la pantalla).
--   · la noche: la traída sola (TLA1, hoy en «solo mirar») y el cuadre de los libros los miran también. Las casillas del 303 y del 131 en
--     módulos no se comparan con ERP10 (dependen de los datos-base, que ERP10 no da): lo dice la función conta-erp10-cuadre.
-- FUERA: el alta en bloque de noche y la importación por fichero siguen solo con la estimación directa; y las obligaciones de la ficha del CRM
-- (conta_crm_cliente_modelo) no conocen el 131.
--
-- AÑADE una fila a tax_form (131). CAMBIA en caliente nueve funciones, misma firma (regla 2), por sustitución de texto medido en producción el
-- 23/12 (cada trozo, las veces dichas; si no, para) y con respaldo. Para quien no está en objetiva, las nueve hacen lo mismo que hoy.
-- Nada en el camino del pedido. Se puede pasar dos veces.
-- Vuelta atrás: supabase/vuelta-atras/20261223T1700_x304ln_traer_modulos.down.sql

-- 1 · El modelo 131, con la misma orden que el 130 ──────────────────────────────────────────────────────────────────
insert into public.tax_form (code, name, legal_ref, verified_at, source_key)
select '131', 'Pago a cuenta del IRPF en módulos', f.legal_ref, f.verified_at, f.source_key from public.tax_form f where f.code = '130'
on conflict (code) do nothing;
do $$ begin
  if not exists (select 1 from public.tax_form where code = '131') then raise exception 'MODT1: falta el 130 en la tabla de modelos; de él sale la norma del 131.'; end if;
end $$;

-- 2 · El mecanismo: cada trozo tiene que salir las veces medidas; si no, para ───────────────────────────────────────
create or replace function pg_temp.modt1_cambiar(p_firma text, p_cambios text[][]) returns void language plpgsql as $$
declare v_def text; v_n int; v_veces int; i int;
begin
  v_def := pg_get_functiondef(to_regprocedure(p_firma));
  if v_def is null then raise exception 'MODT1: no está %.', p_firma; end if;
  if strpos(v_def, 'MODT1') > 0 then return; end if;   -- ya pasó
  for i in 1 .. array_length(p_cambios, 1) loop
    v_veces := p_cambios[i][3]::int;
    v_n := (length(v_def) - length(replace(v_def, p_cambios[i][1], ''))) / length(p_cambios[i][1]);
    if v_n <> v_veces then
      raise exception 'MODT1: % no es la medida («%» sale % veces, y eran %): no se toca.', p_firma, p_cambios[i][1], v_n, v_veces;
    end if;
    v_def := replace(v_def, p_cambios[i][1], p_cambios[i][2]);
  end loop;
  perform public._respaldar_funcion(p_firma, '20261223T1700_x304ln_traer_modulos');
  execute v_def;
end $$;

-- 3 · «Traer de ERP10»: los libros de un autónomo, en directa o en módulos ────────────────────────────────────────
select pg_temp.modt1_cambiar('public.conta_estimacion_traer_erp10(uuid,jsonb,jsonb,jsonb,boolean,text)', array[
  array['tax_regime in (''directa_normal'', ''directa_simplificada'')',
        'tax_regime in (''directa_normal'', ''directa_simplificada'', ''objetiva'' /* MODT1 */)', '1'],
  array['''Esta empresa no lleva estimación directa: lo de ERP10 que se trae aquí son los libros de un autónomo.''',
        '''Esta empresa no lleva estimación (directa ni módulos): lo de ERP10 que se trae aquí son los libros de un autónomo.''', '1']
]);
select pg_temp.modt1_cambiar('public.conta_estimacion_traer_erp10_ingresos(uuid,jsonb,jsonb,jsonb,boolean,text)', array[
  array['tax_regime in (''directa_normal'', ''directa_simplificada'')',
        'tax_regime in (''directa_normal'', ''directa_simplificada'', ''objetiva'' /* MODT1 */)', '1'],
  array['''Esta empresa no lleva estimación directa: lo de ERP10 que se trae aquí son los libros de un autónomo.''',
        '''Esta empresa no lleva estimación (directa ni módulos): lo de ERP10 que se trae aquí son los libros de un autónomo.''', '1']
]);

-- 4 · El alta por código ──────────────────────────────────────────────────────────────────────────────────────────
select pg_temp.modt1_cambiar('public.conta_alta_erp10_codigo(uuid,jsonb,uuid)', array[
  array['  v_territorio text := v_el ->> ''territorio'';',
        '  v_territorio text := v_el ->> ''territorio'';' || chr(10) ||
        '  v_iva text := null;   -- MODT1 · el régimen de I.V.A. de quien está en módulos', '1'],
  array['v_regimen not in (''simplificada'', ''normal'') then' || chr(10) ||
        '      raise exception ''Elige la modalidad: simplificada o normal.'' using errcode = ''22023'';' || chr(10) ||
        '    end if;',
        'v_regimen not in (''simplificada'', ''normal'', ''modulos'') then' || chr(10) ||
        '      raise exception ''Elige la modalidad: simplificada, normal o módulos.'' using errcode = ''22023'';' || chr(10) ||
        '    end if;' || chr(10) ||
        '    -- MODT1 · Módulos no se elige: lo dice ERP10. Y van con su I.V.A.: el simplificado, o el recargo de equivalencia si todo va en él.' || chr(10) ||
        '    if (v_regimen = ''modulos'') is distinct from (coalesce(p_propuesta #>> ''{perfil,tax_regime_propuesto}'', '''') = ''modulos'') then' || chr(10) ||
        '      raise exception ''%'', case when v_regimen = ''modulos'' then ''ERP10 no la lleva en módulos: elige simplificada o normal.'' else ''Está en módulos en ERP10: se da de alta en módulos.'' end using errcode = ''22023'';' || chr(10) ||
        '    end if;' || chr(10) ||
        '    if v_regimen = ''modulos'' then' || chr(10) ||
        '      v_iva := p_propuesta #>> ''{perfil,vat_scheme_code}'';' || chr(10) ||
        '      if v_iva is null or v_iva not in (''simplificado'', ''recargo_equivalencia'') then' || chr(10) ||
        '        raise exception ''En módulos, el I.V.A. es el simplificado o el recargo de equivalencia.'' using errcode = ''22023'';' || chr(10) ||
        '      end if;' || chr(10) ||
        '    end if;', '1'],
  array['tax_forms, tax_regime, updated_by)',
        'tax_forms, tax_regime, vat_scheme_code, updated_by)', '1'],
  array['''directa_'' || v_regimen, p_quien);',
        'case when v_regimen = ''modulos'' then ''objetiva'' else ''directa_'' || v_regimen end, v_iva, p_quien);', '1']
]);

-- 5 · Sus modelos: el 131 en vez del 130, y trimestral ──────────────────────────────────────────────────────────────
select pg_temp.modt1_cambiar('public.conta_impuesto_reglas(uuid)', array[
  array['  -- 130 (autónomos)' || chr(10) ||
        '  if c.entity_kind = ''self_employed'' and (v_actividades = 0',
        '  -- MODT1 · 131 (autónomos en módulos): el 130 es el de la estimación directa.' || chr(10) ||
        '  if c.entity_kind = ''self_employed'' and p.tax_regime = ''objetiva'' then' || chr(10) ||
        '    form_code := ''131''; active := true; cadence := ''quarterly''; rule_key := ''irpf_131''; rule_facts := jsonb_build_object(''regimen'', ''objetiva'');' || chr(10) ||
        '    why := ''Estás en módulos: cada trimestre adelantas una parte del rendimiento de tus módulos.'';' || chr(10) ||
        '    return next;' || chr(10) ||
        '    form_code := ''130''; active := false; rule_key := ''irpf_130'';' || chr(10) ||
        '    why := ''Estás en módulos: adelantas el IRPF con el 131, no con el 130.'';' || chr(10) ||
        '    return next;' || chr(10) ||
        '  elsif exists (select 1 from public.tax_obligation o where o.company_id = p_company and o.form_code = ''131'' and o.valid_to is null) then' || chr(10) ||
        '    form_code := ''131''; active := false; cadence := ''quarterly''; rule_key := ''irpf_131''; rule_facts := jsonb_build_object(''regimen'', p.tax_regime);' || chr(10) ||
        '    why := ''No estás en módulos: no presentas el 131.'';' || chr(10) ||
        '    return next;' || chr(10) ||
        '  end if;' || chr(10) ||
        '' || chr(10) ||
        '  -- 130 (autónomos)' || chr(10) ||
        '  if c.entity_kind = ''self_employed'' and coalesce(p.tax_regime, '''') <> ''objetiva'' and (v_actividades = 0', '1']
]);
select pg_temp.modt1_cambiar('public.conta_impuesto_cadencia_de(uuid,text)', array[
  array['    when p_form = ''202'' then ''instalments_202''',
        '    when p_form = ''202'' then ''instalments_202''' || chr(10) ||
        '    when p_form = ''131'' then ''quarterly''   -- MODT1', '1']
]);

-- 6 · La noche: la traída sola y el cuadre de los libros ──────────────────────────────────────────────────────────────
select pg_temp.modt1_cambiar('public._conta_traida_libros_vivas()', array[
  array['tax_regime in (''directa_normal'', ''directa_simplificada'')',
        'tax_regime in (''directa_normal'', ''directa_simplificada'', ''objetiva'' /* MODT1 */)', '1']
]);
select pg_temp.modt1_cambiar('public.conta_erp10_traida_libros_ver(uuid)', array[
  array['tax_regime in (''directa_normal'', ''directa_simplificada'')',
        'tax_regime in (''directa_normal'', ''directa_simplificada'', ''objetiva'' /* MODT1 */)', '2']
]);
select pg_temp.modt1_cambiar('public.conta_erp10_cuadre_por_cuadrar(date)', array[
  array['tax_regime in (''directa_normal'', ''directa_simplificada'')',
        'tax_regime in (''directa_normal'', ''directa_simplificada'', ''objetiva'' /* MODT1 */)', '1']
]);
select pg_temp.modt1_cambiar('public._conta_traida_libros_presentado(uuid,date,date)', array[
  array['  v_r := public._conta_retenciones_presentado(p_company, p_fecha);',
        '  -- MODT1 · En módulos, su 131.' || chr(10) ||
        '  if exists (select 1 from public.conta_modelo_fraccionado m where m.company_id = p_company and m.modelo = ''131'' and m.ejercicio = v_anio and m.trimestre = v_t and m.estado = ''presentado'') then' || chr(10) ||
        '    return format(''El 131 del %sT de %s ya está presentado.'', v_t, v_anio);' || chr(10) ||
        '  end if;' || chr(10) ||
        '  v_r := public._conta_retenciones_presentado(p_company, p_fecha);', '1']
]);
