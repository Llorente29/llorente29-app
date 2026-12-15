-- supabase/staging/sql/20261214_fix2_autonoma_prueba.sql
--
-- SOLO STAGING. Prueba del FIX2 (20261214T2245 y 20261214T2250), que el ensayo de staging pone delante en la misma sesión. Todo
-- en una transacción con ROLLBACK: staging no cambia. La 2245 añade public.company_activity.erp10_epigrafe, la tabla
-- public.conta_estimacion_personal_mes y las funciones public.conta_importar_empresa_erp10_personal_meses y
-- public.conta_importar_empresa_erp10_personal_meses_recuento, y CAMBIA public.conta_importar_empresa_erp10_actividades (misma
-- firma: guarda el epígrafe tal como viene de ERP10). La 2250 pone el epígrafe con punto a las ya importadas.
--
-- En la gestoría de ejemplo del núcleo (semillas K02, K04 y K05), como su usuario. Todo inventado (T11). Por sus caminos:
--   0. Lo de la 2250: ninguna actividad traída de ERP10 con epígrafe del catálogo se queda sin su epígrafe de ERP10.
--   1. Traer las actividades de ERP10 (la importación): una con epígrafe con punto («849.5») entra con él; una con grupo
--      («722»), con el suyo; una ya atada sin epígrafe de ERP10 lo coge; una que ya lo tenía no se pisa; una con un epígrafe
--      que no está en el catálogo lo guarda igual (antes se perdía). Lo de siempre (el mapa, ya/atadas/nuevas) no cambia.
--   2. Los meses de personal (013): tres meses, uno sin trabajadores y uno de una actividad que no está (no entra y lo dice);
--      otra vez lo mismo: nada nuevo, todo «ya».
--   3. El recuento de la comprobación: filas y cuántos tienen trabajadores.
--   4. Lo que ve el usuario (las reglas de acceso): sus meses, y los de otra cuenta no.
--   5. Las vueltas atrás (los ficheros de verdad), en orden inverso, con datos dentro.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA FIX2: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regclass('public.conta_estimacion_personal_mes') is null or to_regprocedure('public.conta_importar_empresa_erp10_personal_meses(uuid,jsonb)') is null
     or not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'company_activity' and column_name = 'erp10_epigrafe') then
    raise exception 'PRUEBA FIX2 · 0: faltan la 20261214T2245 y la 2250 delante.';
  end if;
end $$;
set local statement_timeout = '60s';

-- 0 · Lo de la 2250
do $$ begin
  if exists (select 1 from public.company_activity a join public.iae_heading h on h.code = a.iae_code
              where a.erp10_number is not null and h.level = 'epigrafe' and a.erp10_epigrafe is null) then
    raise exception 'PRUEBA FIX2 · 0: queda una actividad traída de ERP10 con epígrafe del catálogo sin su epígrafe de ERP10.';
  end if;
  raise notice 'FIX2 · 0 · la 2250: ninguna traída de ERP10 con epígrafe del catálogo se queda sin el suyo ✓';
end $$;

-- Un autónomo de prueba en estimación directa, con una actividad ya atada a ERP10 (la 2) sin epígrafe de ERP10, otra que ya lo
-- tiene (la 5) y otra cuenta para las reglas de acceso.
do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0';
  emp constant uuid := 'f1a20000-0000-4000-8000-0000000000e9';
begin
  insert into public.company (id, account_id, legal_name, tax_id, tax_id_type, entity_kind, is_active)
  values (emp, a, 'AUTONOMO DE PRUEBA FIX2', '00000000T', 'nif_es', 'self_employed', true);
  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (emp, a, 'directa_simplificada');
  insert into public.company_activity (id, account_id, company_id, kind, description, is_main, erp10_number, started_on, erp10_epigrafe) values
    ('f1a20000-0000-4000-8000-0000000000a2', a, emp, 'professional', 'ACTIVIDAD 2 DE PRUEBA FIX2', true, 2, '2023-01-01', null),
    ('f1a20000-0000-4000-8000-0000000000a5', a, emp, 'business', 'ACTIVIDAD 5 DE PRUEBA FIX2', false, 5, '2023-01-01', '999.9');
end $$;

select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;

-- 1 · Traer las actividades de ERP10 con su epígrafe tal cual
do $$
declare emp constant uuid := 'f1a20000-0000-4000-8000-0000000000e9'; r jsonb; v_cat boolean;
  acts jsonb := '[{"numero":2,"seccion":"2","epigrafe":"799","epigrafe_erp10":"799","nombre":"OTROS PROF."},
                  {"numero":3,"seccion":"1","epigrafe":"8495","epigrafe_erp10":"849.5","nombre":"MENSAJERIA DE PRUEBA","inicio":"2018-01-02","fin":"2021-07-30"},
                  {"numero":4,"seccion":"1","epigrafe":"722","epigrafe_erp10":"722","nombre":"TRANSPORTE DE PRUEBA","inicio":"2024-04-24"},
                  {"numero":5,"seccion":"1","epigrafe":"1234","epigrafe_erp10":"123.4","nombre":"ACTIVIDAD 5"},
                  {"numero":6,"seccion":"1","epigrafe":"99999","epigrafe_erp10":"999.99","nombre":"FUERA DEL CATALOGO"}]';
begin
  v_cat := exists (select 1 from public.iae_heading where code = '1_8495');
  r := public.conta_importar_empresa_erp10_actividades(emp, acts);
  if (r->>'ya')::int <> 2 or (r->>'nuevas')::int <> 3 or jsonb_array_length(r->'actividades') <> 5 then raise exception 'PRUEBA FIX2 · 1: el mapa no es el de siempre: %', r; end if;
  if not exists (select 1 from public.company_activity where company_id = emp and erp10_number = 3 and erp10_epigrafe = '849.5' and (not v_cat or iae_code = '1_8495')) then
    raise exception 'PRUEBA FIX2 · 1: la 3 no guarda «849.5» (o pierde la clave del catálogo).';
  end if;
  if not exists (select 1 from public.company_activity where company_id = emp and erp10_number = 4 and erp10_epigrafe = '722') then raise exception 'PRUEBA FIX2 · 1: la 4 no guarda «722».'; end if;
  if not exists (select 1 from public.company_activity where company_id = emp and erp10_number = 2 and erp10_epigrafe = '799') then raise exception 'PRUEBA FIX2 · 1: la 2, ya atada, no ha cogido su epígrafe de ERP10.'; end if;
  if not exists (select 1 from public.company_activity where company_id = emp and erp10_number = 5 and erp10_epigrafe = '999.9') then raise exception 'PRUEBA FIX2 · 1: la 5 tenía su epígrafe de ERP10 y se ha pisado.'; end if;
  if not exists (select 1 from public.company_activity where company_id = emp and erp10_number = 6 and erp10_epigrafe = '999.99' and iae_code is null) then raise exception 'PRUEBA FIX2 · 1: la 6 (fuera del catálogo) no guarda su epígrafe.'; end if;
  -- Otra vez: nada nuevo, nada pisado.
  r := public.conta_importar_empresa_erp10_actividades(emp, acts);
  if (r->>'ya')::int <> 5 or (r->>'nuevas')::int <> 0 or (select count(*) from public.company_activity where company_id = emp) <> 5 then raise exception 'PRUEBA FIX2 · 1: la segunda vez ha duplicado: %', r; end if;
  raise notice 'FIX2 · 1 · actividades: «849.5», «722», la atada coge el suyo, la que lo tenía no se pisa, la de fuera del catálogo lo guarda; otra vez, todo «ya» ✓';
end $$;

-- 2 · Los meses de personal (013), y otra vez
do $$
declare emp constant uuid := 'f1a20000-0000-4000-8000-0000000000e9'; r jsonb;
  me jsonb := '[{"ejercicio":2024,"mes":1,"actividad":3},{"ejercicio":2024,"mes":1,"actividad":2},{"ejercicio":2024,"mes":2,"actividad":2},{"ejercicio":2024,"mes":3,"actividad":9}]';
begin
  -- Las líneas de personal de la 018 de dos de esos meses (las trae la función del BIE1).
  perform public.conta_importar_empresa_erp10_bienes(emp, '[]', '[]',
    '[{"ejercicio":2024,"mes":1,"actividad":2,"linea":1,"trabajadores":1,"sueldo":900,"seguridad_social":50},{"ejercicio":2024,"mes":2,"actividad":2,"linea":2,"trabajadores":1,"sueldo":300,"seguridad_social":60}]', '[]');
  r := public.conta_importar_empresa_erp10_personal_meses(emp, me);
  if (r->>'nuevos')::int <> 3 or (r->>'ya')::int <> 0 or r->'avisos'->>0 not like 'Mes de personal 3/2024 (actividad 9 de ERP10)%no entra.' then raise exception 'PRUEBA FIX2 · 2: no ha traído lo que tocaba: %', r; end if;
  r := public.conta_importar_empresa_erp10_personal_meses(emp, me);
  if (r->>'nuevos')::int <> 0 or (r->>'ya')::int <> 3 then raise exception 'PRUEBA FIX2 · 2: la segunda vez ha traído algo: %', r; end if;
  if (select count(*) from public.conta_estimacion_personal_mes where company_id = emp) <> 3 then raise exception 'PRUEBA FIX2 · 2: hay duplicados.'; end if;
  raise notice 'FIX2 · 2 · meses de personal: 3 traídos, el de una actividad que no está, avisado; otra vez, todo «ya» ✓';
end $$;

-- 3 · El recuento (con la clave de servicio)
reset role;
do $$
declare r jsonb := public.conta_importar_empresa_erp10_personal_meses_recuento('f1a20000-0000-4000-8000-0000000000e9');
begin
  if r->'013' <> '{"filas": 3, "importe": 2}'::jsonb then raise exception 'PRUEBA FIX2 · 3: el recuento no cuadra: %', r; end if;
  raise notice 'FIX2 · 3 · el recuento: 3 meses, 2 con trabajadores ✓';
end $$;
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;

-- 4 · Lo que ve el usuario: lo suyo sí; con otra cuenta, nada
do $$ begin
  if (select count(*) from public.conta_estimacion_personal_mes where company_id = 'f1a20000-0000-4000-8000-0000000000e9') <> 3 then
    raise exception 'PRUEBA FIX2 · 4: el usuario de la cuenta no ve sus meses de personal.';
  end if;
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000dead","role":"authenticated"}', true);
do $$ begin
  if exists (select 1 from public.conta_estimacion_personal_mes) then raise exception 'PRUEBA FIX2 · 4: alguien de fuera de la cuenta ve los meses de personal.'; end if;
  raise notice 'FIX2 · 4 · las reglas de acceso: la cuenta ve lo suyo y nadie de fuera ve nada ✓';
end $$;
reset role;

-- 5 · Las vueltas atrás, en orden inverso y con datos dentro
\i supabase/vuelta-atras/20261214T2250_fix2_epigrafe_con_punto.down.sql
\i supabase/vuelta-atras/20261214T2245_fix2_autonoma.down.sql
do $$ begin
  if to_regclass('public.conta_estimacion_personal_mes') is not null or to_regprocedure('public.conta_importar_empresa_erp10_personal_meses(uuid,jsonb)') is not null
     or to_regprocedure('public.conta_importar_empresa_erp10_personal_meses_recuento(uuid)') is not null then
    raise exception 'PRUEBA FIX2 · 5: la vuelta atrás ha dejado algo.';
  end if;
  if position('erp10_epigrafe' in pg_get_functiondef('public.conta_importar_empresa_erp10_actividades(uuid,jsonb)'::regprocedure)) > 0 then
    raise exception 'PRUEBA FIX2 · 5: la función de las actividades no ha vuelto a la de antes.';
  end if;
  -- La columna se queda: tiene datos de ERP10 (los de esta prueba).
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'company_activity' and column_name = 'erp10_epigrafe') then
    raise exception 'PRUEBA FIX2 · 5: la vuelta atrás ha quitado la columna con datos dentro.';
  end if;
  raise notice 'FIX2 · 5 · las vueltas atrás: fuera la tabla y las dos funciones, la de las actividades como antes, la columna con datos se queda ✓';
end $$;
select 'PRUEBA FIX2: todo en verde' as resultado;

rollback;
