-- supabase/staging/sql/20261219_m131d1_modulos_indices_prueba.sql
--
-- SOLO STAGING (y una base local). Prueba de M131d1 (20261219T2045_m131d1_modulos_indices). Todo en una transacción con ROLLBACK: nada queda.
-- Nombra lo cambiado: public.conta_estimacion_modulos_guardar (cinco campos nuevos) y las columnas indice_transporte, temporada_desde, temporada_hasta, inicio_nueva, inicio_discapacidad de public.conta_estimacion_modulos.
-- Con la asesoría de la semilla P01 (…a0; su administradora …a1) y una empresa y una actividad INVENTADAS dentro de la transacción (T11).
--   a · los cinco campos nuevos se guardan; b · el cambio vacía los que no vienen; c · lo que no vale da una frase (22023); d · lo de la 1915 sigue igual;
--   e · permisos y sin sobrecarga.
\set ON_ERROR_STOP 1
-- sin usuario: se prueba con la identidad de la administradora de la semilla por el claim (request.jwt.claims), como la 1915; los permisos se miran en el paso e.
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA M131d1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
do $$ begin
  if not exists (select 1 from public.accounts where id = 'd5ac0000-0000-4000-8000-0000000000a0') then
    raise exception 'PRUEBA M131d1: falta la asesoría de la semilla P01. Pasa la semilla antes.';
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
  -- a · se guardan los cinco campos nuevos y se leen igual
  r := public.conta_estimacion_modulos_guardar(v_co, jsonb_build_object('actividad_id', v_act, 'ejercicio', 2026, 'momento', 'inicio', 'vehiculos', 1,
        'indice_transporte', 'un_tractocamion_sin_semirremolques', 'temporada_dias', 90, 'temporada_desde', '2026-06-01', 'temporada_hasta', '2026-08-29',
        'inicio_nueva', false, 'inicio_discapacidad', false, 'unidades', jsonb_build_object('carga', 15)));
  insert into _t values ('a · alta con los campos nuevos', (r->>'nuevo')::boolean
    and (select indice_transporte = 'un_tractocamion_sin_semirremolques' and temporada_desde = date '2026-06-01' and temporada_hasta = date '2026-08-29' and temporada_dias = 90
           from public.conta_estimacion_modulos where company_id = v_co), r->>'texto');
  -- b · cambio: misma fila, y los vacíos quedan a null / falso
  r := public.conta_estimacion_modulos_guardar(v_co, jsonb_build_object('actividad_id', v_act, 'ejercicio', 2026, 'momento', 'inicio', 'vehiculos', 1,
        'inicio_nueva', true, 'inicio_discapacidad', true));
  select count(*) into n from public.conta_estimacion_modulos where company_id = v_co;
  insert into _t values ('b · cambio: misma fila y campos vaciados', not (r->>'nuevo')::boolean and n = 1
    and (select indice_transporte is null and temporada_desde is null and temporada_hasta is null and inicio_nueva and inicio_discapacidad
           from public.conta_estimacion_modulos where company_id = v_co), r->>'texto');
  -- c · lo que no vale: una frase (22023), nunca el error en crudo
  begin perform public.conta_estimacion_modulos_guardar(v_co, jsonb_build_object('actividad_id', v_act, 'ejercicio', 2026, 'momento', 'anual', 'indice_transporte', 'dos_vehiculos'));
    insert into _t values ('c · índice de transporte que no existe', false, 'no falló');
  exception when others then insert into _t values ('c · índice de transporte que no existe', sqlstate = '22023' and sqlerrm like '%índice del transporte%', sqlerrm); end;
  begin perform public.conta_estimacion_modulos_guardar(v_co, jsonb_build_object('actividad_id', v_act, 'ejercicio', 2026, 'momento', 'anual', 'temporada_desde', '2026-06-01', 'temporada_dias', 90));
    insert into _t values ('c · temporada con una sola fecha', false, 'no falló');
  exception when others then insert into _t values ('c · temporada con una sola fecha', sqlstate = '22023' and sqlerrm like '%inicio y de fin%', sqlerrm); end;
  begin perform public.conta_estimacion_modulos_guardar(v_co, jsonb_build_object('actividad_id', v_act, 'ejercicio', 2026, 'momento', 'anual', 'temporada_desde', '2026-08-01', 'temporada_hasta', '2026-06-01', 'temporada_dias', 90));
    insert into _t values ('c · temporada que acaba antes de empezar', false, 'no falló');
  exception when others then insert into _t values ('c · temporada que acaba antes de empezar', sqlstate = '22023' and sqlerrm like '%acaba antes%', sqlerrm); end;
  begin perform public.conta_estimacion_modulos_guardar(v_co, jsonb_build_object('actividad_id', v_act, 'ejercicio', 2026, 'momento', 'anual', 'temporada_dias', 200));
    insert into _t values ('c · temporada de más de 180 días', false, 'no falló');
  exception when others then insert into _t values ('c · temporada de más de 180 días', sqlstate = '22023' and sqlerrm like '%180%', sqlerrm); end;
  begin perform public.conta_estimacion_modulos_guardar(v_co, jsonb_build_object('actividad_id', v_act, 'ejercicio', 2026, 'momento', 'anual', 'temporada_desde', '2025-06-01', 'temporada_hasta', '2025-08-29', 'temporada_dias', 90));
    insert into _t values ('c · temporada de otro año', false, 'no falló');
  exception when others then insert into _t values ('c · temporada de otro año', sqlstate = '22023' and sqlerrm like '%no caen en%', sqlerrm); end;
  begin perform public.conta_estimacion_modulos_guardar(v_co, jsonb_build_object('actividad_id', v_act, 'ejercicio', 2026, 'momento', 'anual', 'temporada_desde', 'ayer', 'temporada_hasta', '2026-06-01'));
    insert into _t values ('c · fecha que no es fecha', false, 'no falló');
  exception when others then insert into _t values ('c · fecha que no es fecha', sqlstate = '22023', sqlerrm); end;
  begin perform public.conta_estimacion_modulos_guardar(v_co, jsonb_build_object('actividad_id', v_act, 'ejercicio', 2026, 'momento', 'anual', 'temporada_desde', '2026-06-01', 'temporada_hasta', '2026-08-29', 'temporada_dias', 90, 'inicio_nueva', true));
    insert into _t values ('c · inicio con temporada', false, 'no falló');
  exception when others then insert into _t values ('c · inicio con temporada', sqlstate = '22023' and sqlerrm like '%no se aplica con temporada%', sqlerrm); end;
  begin perform public.conta_estimacion_modulos_guardar(v_co, jsonb_build_object('actividad_id', v_act, 'ejercicio', 2026, 'momento', 'anual', 'inicio_nueva', 'quizá'));
    insert into _t values ('c · inicio_nueva que no es sí o no', false, 'no falló');
  exception when others then insert into _t values ('c · inicio_nueva que no es sí o no', sqlstate = '22023', sqlerrm); end;
  -- d · lo de la 1915 sigue igual: otro régimen no guarda, y el año cerrado no cambia el inicio
  begin perform public.conta_estimacion_modulos_guardar(v_co2, jsonb_build_object('actividad_id', v_act2, 'ejercicio', 2026, 'momento', 'inicio'));
    insert into _t values ('d · régimen no objetiva', false, 'no falló');
  exception when others then insert into _t values ('d · régimen no objetiva', sqlerrm like '%no está en estimación objetiva%', sqlerrm); end;
  insert into public.fiscal_period_lock (account_id, company_id, fiscal_year_id, month) values (v_acc, v_co, v_fy, date '2026-12-01');
  begin perform public.conta_estimacion_modulos_guardar(v_co, jsonb_build_object('actividad_id', v_act, 'ejercicio', 2026, 'momento', 'inicio'));
    insert into _t values ('d · inicio cerrado no cambia', false, 'no falló');
  exception when others then insert into _t values ('d · inicio cerrado no cambia', sqlerrm like '%está cerrado%', sqlerrm); end;
  -- e · permisos: una sola función con esa firma, cerrada a anon
  insert into _t select 'e · permisos de ' || p.proname, not has_function_privilege('anon', p.oid, 'execute') and has_function_privilege('authenticated', p.oid, 'execute'), ''
    from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'conta_estimacion_modulos_guardar';
  insert into _t select 'e · una sola función conta_estimacion_modulos_guardar (sin sobrecarga)', count(*) = 1, count(*)::text
    from pg_proc where pronamespace = 'public'::regnamespace and proname = 'conta_estimacion_modulos_guardar';
end $$;
select paso, case when ok then 'OK' else 'FALLA' end as resultado, detalle from _t order by paso;
do $$ begin if exists (select 1 from _t where not ok) then raise exception 'PRUEBA M131d1: hay pasos en FALLA.'; end if; end $$;
-- g · la vuelta atrás, con datos: con filas que usan los campos PARA; sin ellas, restaura la función y quita las columnas
delete from public.conta_estimacion_modulos where company_id = 'd5ac0000-0000-4000-8000-0000000000b2';
\i supabase/vuelta-atras/20261219T2045_m131d1_modulos_indices.down.sql
select case when not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_estimacion_modulos' and column_name = 'indice_transporte')
            and (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = 'conta_estimacion_modulos_guardar') = 1 then 'OK' else 'FALLA' end as vuelta_atras;
rollback;
