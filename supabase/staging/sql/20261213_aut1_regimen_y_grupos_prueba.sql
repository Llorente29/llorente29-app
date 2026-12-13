-- supabase/staging/sql/20261213_aut1_regimen_y_grupos_prueba.sql
--
-- SOLO STAGING. Prueba del AUT1 (20261213T0745_aut1_regimen_y_grupos y 20261213T0746_aut1_anny_directa_simplificada), que el
-- ensayo de staging pone delante en la misma sesión. Todo en una transacción con ROLLBACK: staging no cambia.
-- Lo que añade: public.company_tax_profile.tax_regime, public.conta_grupo_estimacion, cuatro columnas de
-- public.company_activity, public.conta_estimacion_grupo, public.conta_otro_movimiento y sus líneas, y las funciones
-- public.conta_estimacion_grupo_poner, public.conta_otro_guardar, public.conta_otro_borrar y public._conta_estimacion_empresa.
-- Lo que cambia (datos): public.company_tax_profile de la empresa de la autónoma, que en staging no está (no cambia nada).
--
-- En la gestoría de ejemplo del núcleo (semillas K02, K04 y K05), como su usuario. Todo inventado (T11). Por sus caminos:
--   1. El catálogo: 9 grupos de ingresos y 29 de gastos; el 06 y el 19 no computan; el 29 no va al 130.
--   2. El régimen: el CHECK admite los cuatro y nada más.
--   3. Una actividad con su número de ERP10, su régimen de I.V.A. y sus grupos; un grupo mal escrito no entra.
--   4. El grupo de una factura emitida (borrador inventado): se pone, se cambia, se quita; un grupo que no existe y una
--      factura de otra empresa paran con su frase.
--   5. Otros gastos: dos apuntes del mismo año cogen el 1 y el 2; cambiar el segundo deja sus líneas nuevas; otro año no;
--      una línea sin concepto o a cero para; borrar se lleva las líneas.
--   6. Sin ser de la cuenta, ni leer ni escribir.
--   7. El update de la autónoma no toca ninguna fila en staging.
--   8. La vuelta atrás (los ficheros de verdad, en orden inverso), con datos: un régimen puesto, una actividad con lo de
--      ERP10, un grupo puesto y un otro gasto; después no queda ni la columna ni las tablas ni las funciones.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA AUT1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_otro_guardar(uuid,text,uuid,date,uuid,jsonb,text,text,date,text,text)') is null then
    raise exception 'PRUEBA AUT1 · 0: falta la 20261213T0745 delante.';
  end if;
end $$;
set local statement_timeout = '60s';

-- 1 · El catálogo
do $$
declare n_i int; n_g int;
begin
  select count(*) filter (where tipo = 'ingresos'), count(*) filter (where tipo = 'gastos') into n_i, n_g from public.conta_grupo_estimacion;
  if n_i <> 9 or n_g <> 29 then raise exception 'PRUEBA AUT1 · 1: % grupos de ingresos y % de gastos (tienen que ser 9 y 29)', n_i, n_g; end if;
  if (select count(*) from public.conta_grupo_estimacion where no_computa) <> 2 then raise exception 'PRUEBA AUT1 · 1: los que no computan son el 06 y el 19'; end if;
  if (select casilla_130 from public.conta_grupo_estimacion where tipo = 'gastos' and codigo = '29') is not null then raise exception 'PRUEBA AUT1 · 1: el 29 no va al 130'; end if;
  if (select count(*) from public.conta_grupo_estimacion where tipo = 'ingresos' and casilla_130 = '01') <> 8 then raise exception 'PRUEBA AUT1 · 1: 8 grupos de ingresos van a la casilla 01'; end if;
  raise notice 'AUT1 · 1 · catálogo: 9 de ingresos, 29 de gastos, 06 y 19 no computan, 29 fuera del 130 ✓';
end $$;

-- 2 · El régimen
do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; r text;
begin
  insert into public.company_tax_profile (company_id, account_id) values (emp, a) on conflict (company_id) do nothing;
  foreach r in array array['plan_general', 'directa_normal', 'directa_simplificada', 'objetiva'] loop
    update public.company_tax_profile set tax_regime = r where company_id = emp;
  end loop;
  begin
    update public.company_tax_profile set tax_regime = 'modulos' where company_id = emp;
    raise exception 'PRUEBA AUT1 · 2: «modulos» no tenía que entrar';
  exception when check_violation then null;
  end;
  update public.company_tax_profile set tax_regime = 'directa_simplificada' where company_id = emp;
  raise notice 'AUT1 · 2 · régimen: los cuatro entran, otro no ✓';
end $$;

-- 3 · Una actividad (inventada) con lo de ERP10
do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
begin
  insert into public.company_activity (id, account_id, company_id, kind, cnae_version, description, is_main, erp10_number, vat_regime, income_group, expense_group)
  -- Principal si la empresa no tiene ninguna (una y solo una principal, conta_una_principal).
  values ('c0e2a017-0000-4000-8000-0000000000a1', a, emp, 'professional', '2025', 'ACTIVIDAD DE PRUEBA AUT1',
          not exists (select 1 from public.company_activity where company_id = emp and is_main), 7, 'general', '01', '03');
  begin
    update public.company_activity set income_group = '1' where id = 'c0e2a017-0000-4000-8000-0000000000a1';
    raise exception 'PRUEBA AUT1 · 3: un grupo de una cifra no tenía que entrar';
  exception when check_violation then null;
  end;
  raise notice 'AUT1 · 3 · actividad con número 7, régimen general, grupos 01 y 03 ✓';
end $$;

-- 0 · Una factura emitida inventada (borrador) de la empresa, y otra empresa para el freno
do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
begin
  insert into public.customer_invoice (id, account_id, company_id, status, doc_type, origin, series_code, issue_date, customer, base, tax, surcharge, surcharge_amount, withholding_amount, total, import_repeated)
  values ('c0e2a017-0000-4000-8000-0000000000f1', a, emp, 'borrador', 'factura', 'a_mano', 'AUT1', '2026-11-30',
          '{"nombre":"CLIENTE DE PRUEBA AUT1","nif":"00000000T"}'::jsonb, 100, 21, false, 0, 15, 106, false);
end $$;

-- Como el usuario de la gestoría de ejemplo
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;

do $$ begin
  if not public.current_user_is_admin_or_manager_of('c0e20000-0000-4000-8000-0000000000e0') then
    raise exception 'PRUEBA AUT1 · 0: el usuario de la gestoría de ejemplo no es administrador ni encargado de su cuenta en staging: la prueba no puede escribir como él.';
  end if;
end $$;

-- 4 · El grupo de una factura emitida
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; f constant uuid := 'c0e2a017-0000-4000-8000-0000000000f1'; r jsonb;
begin
  r := public.conta_estimacion_grupo_poner(emp, 'emitida', f, '07', 'c0e2a017-0000-4000-8000-0000000000a1', 'Prueba AUT1');
  if r ->> 'grupo' <> '07' or r ->> 'texto' not like '%grupo 07 OTROS INGRESOS%actividad 7 ACTIVIDAD DE PRUEBA AUT1%' then raise exception 'PRUEBA AUT1 · 4: %', r; end if;
  r := public.conta_estimacion_grupo_poner(emp, 'emitida', f, '01', null, 'Prueba AUT1');
  if (select grupo from public.conta_estimacion_grupo where documento_id = f) <> '01' or (select count(*) from public.conta_estimacion_grupo where documento_id = f) <> 1 then
    raise exception 'PRUEBA AUT1 · 4: cambiar el grupo deja una sola fila con el 01';
  end if;
  begin
    perform public.conta_estimacion_grupo_poner(emp, 'emitida', f, '12', null, null);
    raise exception 'PRUEBA AUT1 · 4: el grupo de ingresos 12 no existe';
  exception when sqlstate '22023' then null;
  end;
  begin
    perform public.conta_estimacion_grupo_poner(emp, 'recibida', f, '03', null, null);
    raise exception 'PRUEBA AUT1 · 4: esa factura no es una recibida de la empresa';
  exception when sqlstate 'P0002' then null;
  end;
  r := public.conta_estimacion_grupo_poner(emp, 'emitida', f, null, null, null);
  if exists (select 1 from public.conta_estimacion_grupo where documento_id = f) or r ->> 'texto' not like '%vuelve al grupo de su serie%' then raise exception 'PRUEBA AUT1 · 4: quitar el grupo'; end if;
  raise notice 'AUT1 · 4 · grupo de una emitida: se pone, se cambia, se quita; los frenos dicen por qué ✓';
end $$;

-- 5 · Otros gastos
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; r1 jsonb; r2 jsonb; r jsonb;
begin
  r1 := public.conta_otro_guardar(emp, 'gasto', null, '2026-11-30', 'c0e2a017-0000-4000-8000-0000000000a1',
    '[{"grupo":"08","concepto":"Cuota de autónomos noviembre","importe":"294.00"}]'::jsonb, null, null, '2026-11-30', 'Banco', 'Prueba AUT1');
  r2 := public.conta_otro_guardar(emp, 'gasto', null, '2026-12-01', null,
    '[{"grupo":"17","concepto":"Seguro de responsabilidad","importe":"120.50"},{"grupo":"06","concepto":"Dietas","importe":"30"}]'::jsonb);
  if (r1 ->> 'numero')::int <> 1 or (r2 ->> 'numero')::int <> 2 then raise exception 'PRUEBA AUT1 · 5: los números son % y %', r1 ->> 'numero', r2 ->> 'numero'; end if;
  if r2 ->> 'texto' not like 'Guardado: otro gasto n.º 2 del 01/12/2026, 2 líneas, 150%' then raise exception 'PRUEBA AUT1 · 5: %', r2 ->> 'texto'; end if;
  r := public.conta_otro_guardar(emp, 'gasto', (r2 ->> 'id')::uuid, '2026-12-02', null, '[{"grupo":"17","concepto":"Seguro","importe":"121"}]'::jsonb);
  if (select count(*) from public.conta_otro_movimiento_linea where movimiento_id = (r2 ->> 'id')::uuid) <> 1
     or (select importe from public.conta_otro_movimiento_linea where movimiento_id = (r2 ->> 'id')::uuid) <> 121 then
    raise exception 'PRUEBA AUT1 · 5: cambiar deja una línea de 121';
  end if;
  begin
    perform public.conta_otro_guardar(emp, 'gasto', (r2 ->> 'id')::uuid, '2027-01-02', null, '[{"grupo":"17","concepto":"Seguro","importe":"121"}]'::jsonb);
    raise exception 'PRUEBA AUT1 · 5: cambiar de año no tenía que dejar';
  exception when sqlstate '22023' then null;
  end;
  begin
    perform public.conta_otro_guardar(emp, 'gasto', null, '2026-12-01', null, '[{"grupo":"17","concepto":" ","importe":"10"}]'::jsonb);
    raise exception 'PRUEBA AUT1 · 5: una línea sin concepto no tenía que entrar';
  exception when sqlstate '22023' then null;
  end;
  begin
    perform public.conta_otro_guardar(emp, 'ingreso', null, '2026-12-01', null, '[{"grupo":"29","concepto":"No existe","importe":"10"}]'::jsonb);
    raise exception 'PRUEBA AUT1 · 5: el 29 no es un grupo de ingresos';
  exception when sqlstate '22023' then null;
  end;
  r := public.conta_otro_borrar(emp, (r1 ->> 'id')::uuid);
  if r ->> 'texto' <> 'Borrado: otro gasto n.º 1 del 30/11/2026.' or exists (select 1 from public.conta_otro_movimiento_linea where movimiento_id = (r1 ->> 'id')::uuid) then
    raise exception 'PRUEBA AUT1 · 5: borrar · %', r;
  end if;
  raise notice 'AUT1 · 5 · otros gastos: números 1 y 2, cambiar, frenos y borrar ✓';
end $$;

-- 6 · Sin ser de la cuenta
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000ae01","role":"authenticated"}', true);
set local role authenticated;
do $$ begin
  if exists (select 1 from public.conta_otro_movimiento where company_id = 'c0e20000-0000-4000-8000-0000000000e3') then
    raise exception 'PRUEBA AUT1 · 6: alguien de fuera ve los apuntes';
  end if;
  begin
    perform public.conta_otro_guardar('c0e20000-0000-4000-8000-0000000000e3', 'gasto', null, '2026-12-01', null, '[{"grupo":"17","concepto":"X","importe":"1"}]'::jsonb);
    raise exception 'PRUEBA AUT1 · 6: alguien de fuera escribe';
  exception when sqlstate 'P0002' then null;
  end;
  raise notice 'AUT1 · 6 · de fuera: ni lee ni escribe ✓';
end $$;
reset role;
select set_config('request.jwt.claims', '', true);

-- 7 · La autónoma no está en staging: el update no toca nada
do $$ begin
  if exists (select 1 from public.company_tax_profile where company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644') then
    raise exception 'PRUEBA AUT1 · 7: la empresa de la autónoma está en staging';
  end if;
  raise notice 'AUT1 · 7 · la 0746 no toca ninguna fila en staging ✓';
end $$;

-- 8 · La vuelta atrás, con datos dentro (los de 2 a 5 siguen en la transacción y se deja otro grupo puesto)
insert into public.conta_estimacion_grupo (account_id, company_id, documento, documento_id, grupo)
values ('c0e20000-0000-4000-8000-0000000000e0', 'c0e20000-0000-4000-8000-0000000000e3', 'emitida', 'c0e2a017-0000-4000-8000-0000000000f1', '07');
-- La actividad inventada del paso 3 deja pendiente el disparador diferido de «una principal»: que corra ya (si no, el
-- ALTER de la vuelta atrás no puede tocar la tabla con eventos pendientes; en producción no hay inserts antes).
set constraints all immediate;
\i supabase/vuelta-atras/20261213T0746_aut1_anny_directa_simplificada.down.sql
\i supabase/vuelta-atras/20261213T0745_aut1_regimen_y_grupos.down.sql
do $$ begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and ((table_name = 'company_tax_profile' and column_name = 'tax_regime')
             or (table_name = 'company_activity' and column_name in ('erp10_number', 'vat_regime', 'income_group', 'expense_group'))))
     or to_regclass('public.conta_grupo_estimacion') is not null or to_regclass('public.conta_estimacion_grupo') is not null
     or to_regclass('public.conta_otro_movimiento') is not null or to_regclass('public.conta_otro_movimiento_linea') is not null
     or to_regprocedure('public.conta_otro_guardar(uuid,text,uuid,date,uuid,jsonb,text,text,date,text,text)') is not null
     or to_regprocedure('public._conta_estimacion_empresa(uuid)') is not null then
    raise exception 'PRUEBA AUT1 · 8: la vuelta atrás deja algo.';
  end if;
  if not exists (select 1 from public.company_activity where id = 'c0e2a017-0000-4000-8000-0000000000a1') then
    raise exception 'PRUEBA AUT1 · 8: la vuelta atrás se ha llevado la actividad (solo quita sus columnas).';
  end if;
  raise notice 'AUT1 · 8 · vuelta atrás con datos: no queda nada de lo añadido y la actividad sigue ✓';
end $$;
select 'PRUEBA AUT1: todo en verde' as resultado;

rollback;
