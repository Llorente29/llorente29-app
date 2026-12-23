-- supabase/staging/sql/20261223_ukuwkh_modulos_indices_b1_prueba.sql
--
-- SOLO STAGING (y una base local). Prueba de M131T (20261223T1800_ukuwkh_modulos_indices_b1). Todo en una transacción con ROLLBACK: nada queda.
-- Nombra lo cambiado: public.conta_estimacion_modulos_guardar (dos campos nuevos) y las columnas pequena_dimension y poblacion de public.conta_estimacion_modulos.
-- sin usuario: se prueba con la identidad de la administradora de la semilla por el claim (request.jwt.claims); los permisos se miran en el paso d.
-- Con la asesoría de la semilla P01 (…a0; su administradora …a1) y una empresa y una actividad INVENTADAS dentro de la transacción (T11).
--   a · se guardan los dos campos; b · sin mandarlos quedan sin contestar y lo demás igual; c · lo que no vale da una frase (22023);
--   d · permisos y sin sobrecarga; e · la vuelta atrás: con datos PARA, sin ellos lo deja como estaba.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA M131T: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if not exists (select 1 from public.accounts where id = 'd5ac0000-0000-4000-8000-0000000000a0') then
    raise exception 'PRUEBA M131T: falta la asesoría de la semilla P01. Pasa la semilla antes.';
  end if;
end $$;
create temp table _t (paso text, ok boolean, detalle text) on commit drop;
do $$
declare
  v_acc uuid := 'd5ac0000-0000-4000-8000-0000000000a0'; v_co uuid := 'd5ac0000-0000-4000-8000-0000000000c2'; v_act uuid := 'd5ac0000-0000-4000-8000-0000000000c4';
  v_base jsonb; r jsonb;
begin
  insert into public.company (id, account_id, legal_name, tax_id) values (v_co, v_acc, 'Prueba taxi', 'X0000003C');
  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (v_co, v_acc, 'objetiva');
  insert into public.company_activity (id, account_id, company_id, kind, description) values (v_act, v_acc, v_co, 'business', 'Prueba');
  perform set_config('request.jwt.claims', '{"sub":"d5ac0000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
  v_base := jsonb_build_object('actividad_id', v_act, 'ejercicio', 2026, 'momento', 'inicio', 'vehiculos', 1, 'asalariados', '1.5', 'unidades', jsonb_build_object('carga', 0.8), 'reducciones_iva', '12.50');
  r := public.conta_estimacion_modulos_guardar(v_co, v_base || '{"pequena_dimension": true, "poblacion": "de_2001_a_5000"}');
  insert into _t values ('a · se guardan los dos', (r->>'nuevo')::boolean
    and (select pequena_dimension and poblacion = 'de_2001_a_5000' and asalariados = 1.5 and reducciones_iva = 12.5 and vehiculos = 1 from public.conta_estimacion_modulos where company_id = v_co), r->>'texto');
  r := public.conta_estimacion_modulos_guardar(v_co, v_base || '{"pequena_dimension": false, "poblacion": null}');
  insert into _t values ('a · «no» no es «sin contestar»', (select pequena_dimension is false and poblacion is null from public.conta_estimacion_modulos where company_id = v_co), r->>'texto');
  r := public.conta_estimacion_modulos_guardar(v_co, v_base);
  insert into _t values ('b · sin mandarlos, sin contestar y lo demás igual', not (r->>'nuevo')::boolean
    and (select pequena_dimension is null and poblacion is null and reducciones_iva = 12.5 and unidades = '{"carga": 0.8}' from public.conta_estimacion_modulos where company_id = v_co), r->>'texto');
  begin perform public.conta_estimacion_modulos_guardar(v_co, v_base || '{"pequena_dimension": "quizá"}'); insert into _t values ('c · pequeña dimensión que no es sí o no', false, 'no falló');
  exception when others then insert into _t values ('c · pequeña dimensión que no es sí o no', sqlstate = '22023' and sqlerrm like '%sí o no%', sqlerrm); end;
  begin perform public.conta_estimacion_modulos_guardar(v_co, v_base || '{"poblacion": "5000"}'); insert into _t values ('c · población que no es un tramo', false, 'no falló');
  exception when others then insert into _t values ('c · población que no es un tramo', sqlstate = '22023' and sqlerrm like '%tramos de la Orden%', sqlerrm); end;
  perform public.conta_estimacion_modulos_guardar(v_co, v_base || '{"poblacion": "mas_de_100000"}');
  insert into _t select 'd · permisos y una sola función', count(*) = 1 and bool_and(not has_function_privilege('anon', p.oid, 'execute') and has_function_privilege('authenticated', p.oid, 'execute')), count(*)::text
    from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'conta_estimacion_modulos_guardar';
end $$;
select paso, case when ok then 'OK' else 'FALLA' end as resultado, detalle from _t order by paso;
do $$ begin if exists (select 1 from _t where not ok) then raise exception 'PRUEBA M131T: hay pasos en FALLA.'; end if; end $$;
-- e · la vuelta atrás: con una fila que usa la población, PARA; sin ella, la función queda como en el respaldo y las columnas, fuera.
savepoint antes;
\set ON_ERROR_STOP 0
\i supabase/vuelta-atras/20261223T1800_ukuwkh_modulos_indices_b1.down.sql
\set ON_ERROR_STOP 1
rollback to antes;
do $$ begin if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_estimacion_modulos' and column_name = 'poblacion') then
  raise exception 'PRUEBA M131T: la vuelta atrás quitó una columna con datos.'; end if; end $$;
delete from public.conta_estimacion_modulos where company_id = 'd5ac0000-0000-4000-8000-0000000000c2';
\i supabase/vuelta-atras/20261223T1800_ukuwkh_modulos_indices_b1.down.sql
do $$ begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_estimacion_modulos' and column_name in ('pequena_dimension', 'poblacion'))
     or strpos(pg_get_functiondef('public.conta_estimacion_modulos_guardar(uuid,jsonb)'::regprocedure), 'M131T') > 0 then raise exception 'PRUEBA M131T: la vuelta atrás no lo deja como estaba.'; end if;
end $$;
select 'e · la vuelta atrás' as paso, 'OK' as resultado;
rollback;
