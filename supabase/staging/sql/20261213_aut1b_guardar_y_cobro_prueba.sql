-- supabase/staging/sql/20261213_aut1b_guardar_y_cobro_prueba.sql
--
-- SOLO STAGING. Prueba del AUT1b (20261213T1016_aut1b_guardar_y_cobro), que el ensayo de staging pone delante en la misma
-- sesión. Todo en una transacción con ROLLBACK: staging no cambia.
-- Lo que añade: seis columnas de public.conta_estimacion_grupo, dos de public.conta_otro_movimiento y las funciones
-- public.conta_estimacion_guardar, public.conta_otro_guardar_entero, public.conta_estimacion_guardar_varias y
-- public.conta_estimacion_quitar_varias.
--
-- En la gestoría de ejemplo del núcleo (semillas K02, K04 y K05), como su usuario. Todo inventado (T11). Por sus caminos:
--   1. Guardar una emitida: coge el número 1 del año, con su grupo, su actividad y su cobro; guardarla otra vez no cambia el
--      número y sí el cobro; una segunda del mismo año coge el 2; un borrador, un grupo que no existe y un importe mal
--      escrito paran con su frase.
--   2. Borrar (conta_estimacion_grupo_poner sin grupo, la de siempre): la quita de los libros; al volver a guardarla coge
--      otro número.
--   3. Otro gasto entero: el de siempre más el vencimiento y los datos del pago, en la misma transacción.
--   4. Sin ser de la cuenta, no escribe.
--   5. La vuelta atrás (el fichero de verdad), con datos dentro: no queda nada de lo añadido y lo del AUT1 sigue.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA AUT1b: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_estimacion_guardar(uuid,text,uuid,text,uuid,jsonb,text)') is null then
    raise exception 'PRUEBA AUT1b · 0: falta la 20261213T1016 delante.';
  end if;
end $$;
set local statement_timeout = '60s';

-- 0 · Una actividad, dos facturas emitidas y un borrador, inventados, de la empresa de la gestoría de ejemplo
do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
begin
  insert into public.company_activity (id, account_id, company_id, kind, cnae_version, description, is_main, erp10_number, vat_regime, income_group, expense_group)
  values ('c0e2a01b-0000-4000-8000-0000000000a1', a, emp, 'professional', '2025', 'ACTIVIDAD DE PRUEBA AUT1B',
          not exists (select 1 from public.company_activity where company_id = emp and is_main), 7, 'general', '01', '03');
  insert into public.customer_invoice (id, account_id, company_id, status, doc_type, origin, series_code, fiscal_year, number, number_text, issue_date, customer, base, tax, surcharge, surcharge_amount, withholding_amount, total, import_repeated)
  values ('c0e2a01b-0000-4000-8000-0000000000f1', a, emp, 'emitida', 'factura', 'a_mano', 'AUT1B', 2026, 1, 'AUT1B/1', '2026-12-03',
          '{"nombre":"CLIENTE DE PRUEBA AUT1B","nif":"00000000T"}'::jsonb, 840, 176.4, false, 0, 126, 890.4, false),
         ('c0e2a01b-0000-4000-8000-0000000000f2', a, emp, 'emitida', 'factura', 'a_mano', 'AUT1B', 2026, 2, 'AUT1B/2', '2026-12-10',
          '{"nombre":"CLIENTE DE PRUEBA AUT1B","nif":"00000000T"}'::jsonb, 100, 21, false, 0, 0, 121, false),
         ('c0e2a01b-0000-4000-8000-0000000000f3', a, emp, 'borrador', 'factura', 'a_mano', 'AUT1B', null, null, null, '2026-12-11',
          '{"nombre":"CLIENTE DE PRUEBA AUT1B","nif":"00000000T"}'::jsonb, 10, 2.1, false, 0, 0, 12.1, false);
end $$;
set constraints all immediate;

-- Como el usuario de la gestoría de ejemplo
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;

do $$ begin
  if not public.current_user_is_admin_or_manager_of('c0e20000-0000-4000-8000-0000000000e0') then
    raise exception 'PRUEBA AUT1b · 0: el usuario de la gestoría de ejemplo no es administrador ni encargado de su cuenta en staging.';
  end if;
end $$;

-- 1 · Guardar una emitida
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; act constant uuid := 'c0e2a01b-0000-4000-8000-0000000000a1';
  f1 constant uuid := 'c0e2a01b-0000-4000-8000-0000000000f1'; f2 constant uuid := 'c0e2a01b-0000-4000-8000-0000000000f2'; r jsonb; base int;
begin
  -- Lo que ya hubiera guardado de 2026 en esta empresa (staging puede tener alguna): el número sigue desde ahí.
  select coalesce(max(g.numero), 0) into base from public.conta_estimacion_grupo g join public.customer_invoice ci on ci.id = g.documento_id
   where g.company_id = emp and g.documento = 'emitida' and extract(year from ci.issue_date) = 2026;
  r := public.conta_estimacion_guardar(emp, 'emitida', f1, '01', act,
    '{"vence":"2026-12-03","fecha":"2026-12-09","medio":"Transferencia","datos":"Leído del banco · BANCO DE EJEMPLO","importe":"890.40"}'::jsonb, 'Prueba AUT1b');
  if (r ->> 'numero')::int <> base + 1 or r ->> 'texto' not like 'Guardada la factura AUT1B/1 con el número %: grupo 01 %, cobrada el 09/12/2026. Ya entra en el libro de ingresos.' then
    raise exception 'PRUEBA AUT1b · 1: %', r;
  end if;
  if (select cobro_importe from public.conta_estimacion_grupo where documento_id = f1) <> 890.40
     or (select cobro_medio from public.conta_estimacion_grupo where documento_id = f1) <> 'Transferencia' then raise exception 'PRUEBA AUT1b · 1: el cobro no ha quedado'; end if;
  r := public.conta_estimacion_guardar(emp, 'emitida', f1, '02', act, '{"fecha":"2026-12-10","importe":"890.40"}'::jsonb, 'Prueba AUT1b');
  if (r ->> 'numero')::int <> base + 1 or (select grupo from public.conta_estimacion_grupo where documento_id = f1) <> '02'
     or (select cobro_fecha from public.conta_estimacion_grupo where documento_id = f1) <> date '2026-12-10'
     or (select cobro_medio from public.conta_estimacion_grupo where documento_id = f1) is not null then
    raise exception 'PRUEBA AUT1b · 1: guardar otra vez guarda el grupo y el cobro y no cambia el número';
  end if;
  r := public.conta_estimacion_guardar(emp, 'emitida', f2, '01', null, null, null);
  if (r ->> 'numero')::int <> base + 2 then raise exception 'PRUEBA AUT1b · 1: la segunda coge el %', r ->> 'numero'; end if;
  begin
    perform public.conta_estimacion_guardar(emp, 'emitida', 'c0e2a01b-0000-4000-8000-0000000000f3', '01', null, null, null);
    raise exception 'PRUEBA AUT1b · 1: un borrador no entra en los libros';
  exception when sqlstate 'P0002' then null;
  end;
  begin
    perform public.conta_estimacion_guardar(emp, 'emitida', f2, '12', null, null, null);
    raise exception 'PRUEBA AUT1b · 1: el grupo de ingresos 12 no existe';
  exception when sqlstate '22023' then null;
  end;
  begin
    perform public.conta_estimacion_guardar(emp, 'emitida', f2, '01', null, '{"importe":"12,5"}'::jsonb, null);
    raise exception 'PRUEBA AUT1b · 1: «12,5» no es un importe con punto';
  exception when sqlstate '22023' then null;
  end;
  raise notice 'AUT1b · 1 · guardar: números % y %, el cobro queda, guardar otra vez no cambia el número; los frenos dicen por qué ✓', base + 1, base + 2;
end $$;

-- 2 · Borrar (quitarla de los libros) y volver a guardarla
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; f1 constant uuid := 'c0e2a01b-0000-4000-8000-0000000000f1'; r jsonb; antes int;
begin
  select numero into antes from public.conta_estimacion_grupo where documento_id = f1;
  r := public.conta_estimacion_grupo_poner(emp, 'emitida', f1, null, null, null);
  if exists (select 1 from public.conta_estimacion_grupo where documento_id = f1) then raise exception 'PRUEBA AUT1b · 2: borrar la quita de los libros'; end if;
  r := public.conta_estimacion_guardar(emp, 'emitida', f1, '01', null, null, null);
  if (r ->> 'numero')::int <= antes then raise exception 'PRUEBA AUT1b · 2: al volver coge un número nuevo (% tras %)', r ->> 'numero', antes; end if;
  raise notice 'AUT1b · 2 · borrar y volver a guardar ✓';
end $$;

-- 2b · En bloque: guardar las dos marcadas (todo o nada) y deshacer
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; r jsonb;
begin
  perform public.conta_estimacion_quitar_varias(emp, 'emitida', array['c0e2a01b-0000-4000-8000-0000000000f1', 'c0e2a01b-0000-4000-8000-0000000000f2']::uuid[]);
  begin
    perform public.conta_estimacion_guardar_varias(emp, 'emitida', '[{"id":"c0e2a01b-0000-4000-8000-0000000000f1","grupo":"01"},{"id":"c0e2a01b-0000-4000-8000-0000000000f3","grupo":"01"}]'::jsonb);
    raise exception 'PRUEBA AUT1b · 2b: con un borrador entre las marcadas no se guarda ninguna';
  exception when sqlstate 'P0002' then null;
  end;
  if exists (select 1 from public.conta_estimacion_grupo where documento_id = 'c0e2a01b-0000-4000-8000-0000000000f1') then raise exception 'PRUEBA AUT1b · 2b: todo o nada'; end if;
  r := public.conta_estimacion_guardar_varias(emp, 'emitida', '[{"id":"c0e2a01b-0000-4000-8000-0000000000f1","grupo":"01","cobro":{"fecha":"2026-12-09","importe":"890.40"}},{"id":"c0e2a01b-0000-4000-8000-0000000000f2","grupo":"07"}]'::jsonb, 'Prueba AUT1b');
  if (r ->> 'guardadas')::int <> 2 or r ->> 'texto' not like 'Guardadas 2 facturas con los números % a %. Ya entran en el libro de ingresos.' then raise exception 'PRUEBA AUT1b · 2b: %', r; end if;
  r := public.conta_estimacion_quitar_varias(emp, 'emitida', array['c0e2a01b-0000-4000-8000-0000000000f1', 'c0e2a01b-0000-4000-8000-0000000000f2']::uuid[]);
  if (r ->> 'quitadas')::int <> 2 then raise exception 'PRUEBA AUT1b · 2b: deshacer quita las dos (%)', r; end if;
  perform public.conta_estimacion_guardar(emp, 'emitida', 'c0e2a01b-0000-4000-8000-0000000000f1', '01', null, null, null);
  raise notice 'AUT1b · 2b · en bloque: todo o nada, guardar dos y deshacer ✓';
end $$;

-- 3 · Otro gasto entero
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; r jsonb;
begin
  r := public.conta_otro_guardar_entero(emp, 'gasto', null, '2026-11-30', null,
    '[{"grupo":"08","concepto":"Cuota de autónomos noviembre","importe":"310.50"}]'::jsonb, 'TESORERÍA DE EJEMPLO', null, '2026-11-28', 'Cargo en cuenta',
    '2026-11-28', 'ES91 9999 0000 0000 0000 0000', 'Prueba AUT1b');
  if r ->> 'texto' not like 'Guardado: otro gasto n.º %' then raise exception 'PRUEBA AUT1b · 3: %', r; end if;
  if (select cobro_vence from public.conta_otro_movimiento where id = (r ->> 'id')::uuid) <> date '2026-11-28'
     or (select cobro_datos from public.conta_otro_movimiento where id = (r ->> 'id')::uuid) <> 'ES91 9999 0000 0000 0000 0000' then
    raise exception 'PRUEBA AUT1b · 3: el vencimiento y los datos no han quedado';
  end if;
  begin
    perform public.conta_otro_guardar_entero(emp, 'gasto', null, '2026-11-30', null, '[{"grupo":"08","concepto":"","importe":"1"}]'::jsonb);
    raise exception 'PRUEBA AUT1b · 3: una línea sin concepto para (lo de siempre)';
  exception when sqlstate '22023' then null;
  end;
  raise notice 'AUT1b · 3 · otro gasto con su vencimiento y sus datos del pago ✓';
end $$;

-- 4 · Sin ser de la cuenta, no escribe
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000ff","role":"authenticated"}', true);
do $$ begin
  begin
    perform public.conta_estimacion_guardar('c0e20000-0000-4000-8000-0000000000e3', 'emitida', 'c0e2a01b-0000-4000-8000-0000000000f2', '01', null, null, null);
    raise exception 'PRUEBA AUT1b · 4: alguien de fuera ha guardado';
  exception when sqlstate 'P0002' or sqlstate '42501' then null;
  end;
  raise notice 'AUT1b · 4 · sin ser de la cuenta, no escribe ✓';
end $$;
reset role;

-- 5 · La vuelta atrás, con datos dentro
\i supabase/vuelta-atras/20261213T1016_aut1b_guardar_y_cobro.down.sql
do $$ begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and ((table_name = 'conta_estimacion_grupo' and column_name in ('numero', 'cobro_vence', 'cobro_fecha', 'cobro_medio', 'cobro_datos', 'cobro_importe'))
             or (table_name = 'conta_otro_movimiento' and column_name in ('cobro_vence', 'cobro_datos'))))
     or to_regprocedure('public.conta_estimacion_guardar(uuid,text,uuid,text,uuid,jsonb,text)') is not null
     or to_regprocedure('public.conta_otro_guardar_entero(uuid,text,uuid,date,uuid,jsonb,text,text,date,text,date,text,text)') is not null
     or to_regprocedure('public.conta_estimacion_guardar_varias(uuid,text,jsonb,text)') is not null or to_regprocedure('public.conta_estimacion_quitar_varias(uuid,text,uuid[])') is not null then
    raise exception 'PRUEBA AUT1b · 5: la vuelta atrás deja algo.';
  end if;
  if to_regprocedure('public.conta_otro_guardar(uuid,text,uuid,date,uuid,jsonb,text,text,date,text,text)') is null
     or not exists (select 1 from public.conta_estimacion_grupo where documento_id = 'c0e2a01b-0000-4000-8000-0000000000f1') then
    raise exception 'PRUEBA AUT1b · 5: la vuelta atrás se ha llevado lo del AUT1.';
  end if;
  raise notice 'AUT1b · 5 · vuelta atrás con datos: no queda nada de lo añadido y lo del AUT1 sigue ✓';
end $$;
select 'PRUEBA AUT1b: todo en verde' as resultado;

rollback;
