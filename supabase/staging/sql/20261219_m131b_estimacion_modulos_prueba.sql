-- supabase/staging/sql/20261219_m131b_estimacion_modulos_prueba.sql
--
-- SOLO STAGING (y una base local). Prueba de M131b (20261219T1915_m131b_estimacion_modulos). Todo en una transacción con ROLLBACK: nada queda.
-- Nombra lo añadido: public.conta_estimacion_modulos, public.conta_estimacion_modulos_guardar, public.conta_estimacion_modulos_borrar.
-- Con la asesoría de la semilla P01 (…a0; su administradora …a1) y una empresa y una actividad INVENTADAS dentro de la transacción (T11).
--   a · una empresa que no es «objetiva» no guarda; b · alta y cambio (nuevo true/false, una sola fila); c · unidades negativas, ejercicio y momento
--   mal, actividad de otra empresa: error; d · inicio con diciembre cerrado no se cambia ni se borra, anual sí; e · borrar; f · permisos.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA M131b: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
do $$ begin
  if not exists (select 1 from public.accounts where id = 'd5ac0000-0000-4000-8000-0000000000a0') then
    raise exception 'PRUEBA M131b: falta la asesoría de la semilla P01. Pasa la semilla antes.';
  end if;
end $$;
create temp table _t (paso text, ok boolean, detalle text) on commit drop;
do $$
declare
  v_acc uuid := 'd5ac0000-0000-4000-8000-0000000000a0'; v_fy uuid := gen_random_uuid(); v_co uuid := 'd5ac0000-0000-4000-8000-0000000000b2'; v_co2 uuid := 'd5ac0000-0000-4000-8000-0000000000b3';
  v_act uuid := 'd5ac0000-0000-4000-8000-0000000000b4'; v_act2 uuid := 'd5ac0000-0000-4000-8000-0000000000b5';
  r jsonb; v_id uuid; n int; msg text;
begin
  insert into public.company (id, account_id, legal_name, tax_id) values (v_co, v_acc, 'Prueba módulos SL', 'X0000001A'), (v_co2, v_acc, 'Prueba otra', 'X0000002B');
  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (v_co, v_acc, 'objetiva'), (v_co2, v_acc, 'directa_simplificada');
  insert into public.company_activity (id, account_id, company_id, kind, description) values (v_act, v_acc, v_co, 'business', 'Prueba'), (v_act2, v_acc, v_co2, 'business', 'Prueba');
  insert into public.fiscal_year (id, account_id, company_id, code, starts_on, ends_on) values (v_fy, v_acc, v_co, '2026', date '2026-01-01', date '2026-12-31');
  -- La administradora de la asesoría de la semilla (…a1) escribe.
  perform set_config('request.jwt.claims', '{"sub":"d5ac0000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
  -- a
  begin perform public.conta_estimacion_modulos_guardar(v_co2, jsonb_build_object('actividad_id', v_act2, 'ejercicio', 2026, 'momento', 'inicio'));
    insert into _t values ('a · régimen no objetiva', false, 'no falló');
  exception when others then insert into _t values ('a · régimen no objetiva', sqlerrm like '%no está en estimación objetiva%', sqlerrm); end;
  -- b
  r := public.conta_estimacion_modulos_guardar(v_co, jsonb_build_object('actividad_id', v_act, 'ejercicio', 2026, 'momento', 'inicio', 'vehiculos', 1, 'asalariados', 0,
        'unidades', jsonb_build_object('toneladas', 15)));
  insert into _t values ('b · alta', (r->>'nuevo')::boolean, r->>'texto');
  r := public.conta_estimacion_modulos_guardar(v_co, jsonb_build_object('actividad_id', v_act, 'ejercicio', 2026, 'momento', 'inicio', 'vehiculos', 2, 'asalariados', 1.5,
        'unidades', jsonb_build_object('toneladas', 30)));
  select count(*) into n from public.conta_estimacion_modulos where company_id = v_co;
  insert into _t values ('b · cambio: misma fila', not (r->>'nuevo')::boolean and n = 1 and (select vehiculos from public.conta_estimacion_modulos where company_id = v_co) = 2, r->>'texto');
  -- c
  begin perform public.conta_estimacion_modulos_guardar(v_co, jsonb_build_object('actividad_id', v_act, 'ejercicio', 2026, 'momento', 'anual', 'unidades', jsonb_build_object('toneladas', -1)));
    insert into _t values ('c · unidad negativa', false, 'no falló');
  exception when others then insert into _t values ('c · unidad negativa', sqlerrm like '%número de cero o más%', sqlerrm); end;
  begin perform public.conta_estimacion_modulos_guardar(v_co, jsonb_build_object('actividad_id', v_act, 'ejercicio', 2026, 'momento', 'otro'));
    insert into _t values ('c · momento mal', false, 'no falló');
  exception when others then insert into _t values ('c · momento mal', sqlerrm like '%«inicio»%', sqlerrm); end;
  begin perform public.conta_estimacion_modulos_guardar(v_co, jsonb_build_object('actividad_id', v_act2, 'ejercicio', 2026, 'momento', 'anual'));
    insert into _t values ('c · actividad de otra empresa', false, 'no falló');
  exception when others then insert into _t values ('c · actividad de otra empresa', sqlerrm like '%actividad de esta empresa%', sqlerrm); end;
  -- d
  insert into public.fiscal_period_lock (account_id, company_id, fiscal_year_id, month) values (v_acc, v_co, v_fy, date '2026-12-01');
  begin perform public.conta_estimacion_modulos_guardar(v_co, jsonb_build_object('actividad_id', v_act, 'ejercicio', 2026, 'momento', 'inicio'));
    insert into _t values ('d · inicio cerrado no cambia', false, 'no falló');
  exception when others then insert into _t values ('d · inicio cerrado no cambia', sqlerrm like '%está cerrado%', sqlerrm); end;
  r := public.conta_estimacion_modulos_guardar(v_co, jsonb_build_object('actividad_id', v_act, 'ejercicio', 2026, 'momento', 'anual', 'unidades', jsonb_build_object('toneladas', 28)));
  insert into _t values ('d · anual sí con el año cerrado', (r->>'nuevo')::boolean, r->>'texto');
  select id into v_id from public.conta_estimacion_modulos where company_id = v_co and momento = 'inicio';
  begin perform public.conta_estimacion_modulos_borrar(v_co, v_id);
    insert into _t values ('d · borrar inicio cerrado', false, 'no falló');
  exception when others then insert into _t values ('d · borrar inicio cerrado', sqlerrm like '%está cerrado%', sqlerrm); end;
  -- c2 · tipos: frases, no errores en crudo
  begin perform public.conta_estimacion_modulos_guardar(v_co, jsonb_build_object('actividad_id', v_act, 'ejercicio', 2026, 'momento', 'anual', 'vehiculos', 1.5));
    insert into _t values ('c2 · vehículos con decimales', false, 'no falló');
  exception when others then insert into _t values ('c2 · vehículos con decimales', sqlstate = '22023', sqlerrm); end;
  begin perform public.conta_estimacion_modulos_guardar(v_co, jsonb_build_object('actividad_id', 'no-es-uuid', 'ejercicio', 2026, 'momento', 'anual'));
    insert into _t values ('c2 · actividad que no es uuid', false, 'no falló');
  exception when others then insert into _t values ('c2 · actividad que no es uuid', sqlstate = '22023', sqlerrm); end;
  begin perform public.conta_estimacion_modulos_borrar(v_co, gen_random_uuid());
    insert into _t values ('c2 · borrar un id que no es de la empresa', false, 'no falló');
  exception when others then insert into _t values ('c2 · borrar un id que no es de la empresa', sqlstate = 'P0002', sqlerrm); end;
  -- e
  select id into v_id from public.conta_estimacion_modulos where company_id = v_co and momento = 'anual';
  r := public.conta_estimacion_modulos_borrar(v_co, v_id);
  select count(*) into n from public.conta_estimacion_modulos where company_id = v_co;
  insert into _t values ('e · borrar anual', n = 1, r->>'texto');
  -- f
  insert into _t select 'f · permisos de ' || p.proname, not has_function_privilege('anon', p.oid, 'execute') and has_function_privilege('authenticated', p.oid, 'execute'), ''
    from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('conta_estimacion_modulos_guardar', 'conta_estimacion_modulos_borrar');
  insert into _t values ('f · la tabla no admite escritura directa', not has_table_privilege('authenticated', 'public.conta_estimacion_modulos', 'insert'), '');
end $$;
select paso, case when ok then 'OK' else 'FALLA' end as resultado, detalle from _t order by paso;
do $$ begin if exists (select 1 from _t where not ok) then raise exception 'PRUEBA M131b: hay pasos en FALLA.'; end if; end $$;
rollback;
