-- supabase/staging/sql/20261219_m131d2_presentado_fuera_prueba.sql
--
-- SOLO STAGING (y una base local). Prueba de M131d2 (20261219T2100_m131d2_presentado_fuera). Todo en una transacción con ROLLBACK: nada queda.
-- Nombra lo añadido: public.conta_modelo_traer_erp10_131, public.conta_modelo_131_cuadre.
-- Asesoría de la semilla P01 (…a0; administradora …a1), empresa INVENTADA dentro de la transacción (T11).
--   a · empresa que no es «objetiva»: no guarda; b · un 131 válido se guarda como presentado de erp10; c · aritmética mal / sin fecha: no entra;
--   d · un 131 presentado en Sumied no se pisa; e · cuadre: coincide, difiere en una casilla, sin presentado, sin cálculo; f · permisos.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA M131d2: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if not exists (select 1 from public.accounts where id = 'd5ac0000-0000-4000-8000-0000000000a0') then
    raise exception 'PRUEBA M131d2: falta la asesoría de la semilla P01. Pasa la semilla antes.';
  end if;
end $$;
create temp table _t (paso text, ok boolean, detalle text) on commit drop;
grant all on _t to authenticated, service_role;
do $$
declare
  v_acc uuid := 'd5ac0000-0000-4000-8000-0000000000a0'; v_co uuid := 'd5ac0000-0000-4000-8000-0000000000c2'; v_co2 uuid := 'd5ac0000-0000-4000-8000-0000000000c3';
  r jsonb; n int; c jsonb; c2 jsonb;
begin
  insert into public.company (id, account_id, legal_name, tax_id) values (v_co, v_acc, 'Prueba 131 SL', 'X0000003C'), (v_co2, v_acc, 'Prueba directa', 'X0000004D');
  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (v_co, v_acc, 'objetiva'), (v_co2, v_acc, 'directa_simplificada');
  perform set_config('request.jwt.claims', '{"sub":"d5ac0000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
  -- 02=500, 04=0, 06=0 → 07=500; 08=10, 09=100 → 10=390; 11=0, 12=0 → 13=390; 14=0 → 15=390
  c := jsonb_build_object('01',12500,'02',500,'03',0,'04',0,'05',0,'06',0,'07',500,'08',10,'09',100,'10',390,'11',0,'12',0,'13',390,'14',0,'15',390);
  -- a
  begin perform public.conta_modelo_traer_erp10_131(v_co2, jsonb_build_array(jsonb_build_object('ejercicio',2026,'trimestre',3,'casillas',c,'presentado_el','2026-10-15')));
    insert into _t values ('a · régimen no objetiva', false, 'no falló');
  exception when others then insert into _t values ('a · régimen no objetiva', sqlerrm like '%no está en estimación objetiva%', sqlerrm); end;
  -- b
  r := public.conta_modelo_traer_erp10_131(v_co, jsonb_build_array(jsonb_build_object('ejercicio',2026,'trimestre',3,'casillas',c,'presentado_el','2026-10-15','justificante','1234567890123','csv','abcdef0123456789')), 'Prueba');
  select count(*) into n from public.conta_modelo_fraccionado where company_id = v_co and modelo = '131' and trimestre = 3 and estado = 'presentado' and origen = 'erp10' and csv = 'ABCDEF0123456789' and (casillas->>'15')::numeric = 390;
  insert into _t values ('b · se guarda presentado de erp10', (r->>'traidos')::int = 1 and n = 1, r->>'texto');
  -- c
  r := public.conta_modelo_traer_erp10_131(v_co, jsonb_build_array(jsonb_build_object('ejercicio',2026,'trimestre',2,'casillas', c || '{"15":391}'::jsonb,'presentado_el','2026-07-15')));
  insert into _t values ('c1 · aritmética mal no entra', (r->>'mal')::int = 1 and (r->>'traidos')::int = 0 and r->>'texto' like '%casilla 15%', r->>'texto');
  r := public.conta_modelo_traer_erp10_131(v_co, jsonb_build_array(jsonb_build_object('ejercicio',2026,'trimestre',2,'casillas', c - '15')));
  insert into _t values ('c2 · falta una casilla: no entra', (r->>'mal')::int = 1, r->>'texto');
  r := public.conta_modelo_traer_erp10_131(v_co, jsonb_build_array(jsonb_build_object('ejercicio',2026,'trimestre',2,'casillas', c)));
  insert into _t values ('c3 · sin fecha: no entra', (r->>'sin_presentar')::int = 1 and (r->>'traidos')::int = 0, r->>'texto');
  -- d
  insert into public.conta_modelo_fraccionado (account_id, company_id, modelo, ejercicio, trimestre, estado, origen, casillas)
    values (v_acc, v_co, '131', 2026, 1, 'revisado', 'sumied', c);
  r := public.conta_modelo_traer_erp10_131(v_co, jsonb_build_array(jsonb_build_object('ejercicio',2026,'trimestre',1,'casillas',c,'presentado_el','2026-04-15')));
  select count(*) into n from public.conta_modelo_fraccionado where company_id = v_co and modelo = '131' and trimestre = 1 and origen = 'sumied' and estado = 'revisado';
  insert into _t values ('d · lo revisado en Sumied no se pisa', (r->>'ya')::int = 1 and n = 1, r->>'texto');
  r := public.conta_modelo_traer_erp10_131(v_co, jsonb_build_array(jsonb_build_object('ejercicio',2026,'trimestre',2,'casillas',c,'presentado_el','2026-06-30')));
  insert into _t values ('c4 · fecha anterior al fin del trimestre', (r->>'mal')::int = 1 and r->>'texto' like '%anterior%', r->>'texto');
  r := public.conta_modelo_traer_erp10_131(v_co, jsonb_build_array(jsonb_build_object('ejercicio',2026,'trimestre',2,'casillas',c,'presentado_el','2999-01-01')));
  insert into _t values ('c5 · fecha futura', (r->>'mal')::int = 1 and r->>'texto' like '%futura%', r->>'texto');
  r := public.conta_modelo_traer_erp10_131(v_co, jsonb_build_array(jsonb_build_object('ejercicio',2026,'trimestre',2,'casillas',c,'presentado_el','ayer')));
  insert into _t values ('c6 · fecha mal escrita no tumba la llamada', (r->>'mal')::int = 1, r->>'texto');
  -- e
  r := public.conta_modelo_131_cuadre(v_co, 2026, 3, c);
  insert into _t values ('e1 · coincide', (r->>'hay')::boolean and (r->>'diferencias')::int = 0 and jsonb_array_length(r->'filas') = 15, r->>'texto');
  c2 := c || '{"08":20,"10":380,"13":380,"15":380}'::jsonb;
  r := public.conta_modelo_131_cuadre(v_co, 2026, 3, c2);
  insert into _t values ('e2 · difiere en 4 casillas (08, 10, 13, 15)', (r->>'diferencias')::int = 4 and (select count(*) from jsonb_array_elements(r->'filas') f where (f->>'coincide')::boolean = false and (f->>'diferencia')::numeric in (10, -10)) = 4, r->>'texto');
  r := public.conta_modelo_131_cuadre(v_co, 2026, 1, c);
  insert into _t values ('e3 · lo presentado en Sumied no es «fuera»: no hay con qué comparar', not (r->>'hay')::boolean, r->>'texto');
  r := public.conta_modelo_131_cuadre(v_co, 2026, 3, '{"01":1}'::jsonb);
  insert into _t values ('e4 · sin las 15 casillas de Sumied', (r->>'hay')::boolean and (r->'diferencias') = 'null'::jsonb, r->>'texto');
  -- f
  insert into _t select 'f · permisos de ' || p.proname, not has_function_privilege('anon', p.oid, 'execute') and has_function_privilege('authenticated', p.oid, 'execute'), ''
    from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('conta_modelo_traer_erp10_131', 'conta_modelo_131_cuadre');
end $$;
select paso, case when ok then 'OK' else 'FALLA' end as resultado, detalle from _t order by paso;
do $$ begin if exists (select 1 from _t where not ok) then raise exception 'PRUEBA M131d2: hay pasos en FALLA.'; end if; end $$;
rollback;
