-- supabase/staging/sql/20261214_imp4_empresa_existente_prueba.sql
--
-- SOLO STAGING. Prueba del IMP4 (20261214T1619, 1620, 1621 y 1622), que el ensayo de staging pone delante en la misma sesión.
-- Todo en una transacción con ROLLBACK: staging no cambia.
-- Lo que cambia la 1621: public.conta_importar_empresa_erp10_alta (pregunta si la empresa ya está; con «empresa_existente»,
-- trae los libros a ella sin darla de alta). Lo que cambia la 1622: public.conta_estimacion_emitida (la columna suplido),
-- public.conta_otro_movimiento_linea (su CHECK admite una primera línea de 0 €), public.conta_estimacion_traer_erp10 (una
-- actividad de baja con su número de ERP10; los otros gastos de 0 €) y public.conta_estimacion_traer_erp10_ingresos (el
-- suplido; los otros ingresos de 0 €). La 1619 añade la columna «existente» del registro y la 1620 cambia su índice único.
--
-- En la gestoría de ejemplo del núcleo (semillas K02, K04 y K05), como su usuario. Todo inventado (T11). Por sus caminos
-- (regla 10: el alta, la respuesta, volver a importar, traer los libros y deshacer):
--   1. Una empresa con el mismo N.I.F. ya en el despacho: el alta PREGUNTA y no escribe nada (ni empresa, ni lectura, ni
--      registro).
--   2. La respuesta «sí»: solo la lectura y el registro (existente), en esa empresa; su ficha y su perfil, byte a byte igual.
--      Otra empresa (otro N.I.F.) o una sin estimación directa, no: para con su frase.
--   3. Volver a importar el mismo código: pregunta «por código»; dos a la vez del mismo código, no.
--   4. Los libros: una recibida y un otro gasto de una actividad DE BAJA con su número de ERP10 entran; de una de baja sin ese
--      número, no. Una emitida con suplido (grupos = base + suplido) entra con el suplido guardado aparte, una sola línea con la
--      base y el total entero; una cuyos grupos suman base + suplido pero ningún grupo es el suplido, no entra y dice qué hacer;
--      un otro gasto y un otro ingreso a 0 € entran a 0 €; uno sin fecha de su año, no. Otra vez lo mismo: nada nuevo.
--   5. La línea de 0 €: solo como primera.
--   6. Las vueltas atrás (los ficheros de verdad), con datos dentro.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA IMP4: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_estimacion_emitida' and column_name = 'suplido')
     or not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_erp10_empresa_importada' and column_name = 'existente')
     or to_regclass('public.conta_erp10_empresa_importada_en_marcha') is null then
    raise exception 'PRUEBA IMP4 · 0: faltan la 20261214T1619, la 1620, la 1621 y la 1622 delante.';
  end if;
end $$;
set local statement_timeout = '60s';

-- 0 · Una empresa del autónomo ya en el despacho (inventada): estimación directa, con su actividad 1 de ERP10 viva, la 3 de
--     baja con su número y la 5 de baja sin número; y otra empresa con otro N.I.F. y sin estimación directa.
do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0';
  emp constant uuid := 'c0e2a4a4-0000-4000-8000-0000000000e9'; otra constant uuid := 'c0e2a4a4-0000-4000-8000-0000000000ea';
begin
  insert into public.company (id, account_id, legal_name, tax_id, tax_id_type, entity_kind, is_active)
  values (emp, a, 'AUTONOMO DE PRUEBA IMP4', '00000000T', 'nif_es', 'self_employed', true),
         (otra, a, 'OTRA EMPRESA DE PRUEBA IMP4, S.L.', 'B00000422', 'nif_es', 'company', true);
  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (emp, a, 'directa_simplificada'), (otra, a, null);
  insert into public.company_activity (id, account_id, company_id, kind, description, is_main, erp10_number, started_on, ended_on, income_group, expense_group) values
    ('c0e2a4a4-0000-4000-8000-0000000000a1', a, emp, 'professional', 'ACTIVIDAD VIVA DE PRUEBA IMP4', true, 1, '2018-01-01', null, '01', '14'),
    ('c0e2a4a4-0000-4000-8000-0000000000a3', a, emp, 'business', 'ACTIVIDAD DE BAJA CON NÚMERO IMP4', false, 3, '2018-01-02', '2021-07-30', '01', '14'),
    ('c0e2a4a4-0000-4000-8000-0000000000a5', a, emp, 'business', 'ACTIVIDAD DE BAJA SIN NÚMERO IMP4', false, null, '2018-01-02', '2020-12-31', '01', '14');
end $$;
create temporary table imp4 (clave text primary key, valor text);
grant all on imp4 to authenticated;

-- 1 · El alta pregunta y no escribe nada
do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e2a4a4-0000-4000-8000-0000000000e9';
  d jsonb := jsonb_build_object('codigo', 99401, 'aplicacion', 'estimacion', 'nombre', 'AUTONOMO DE PRUEBA IMP4', 'nif', '00000000-t', 'fichero', 'ESTE99401.zip');
  r jsonb; n0 int; n1 int;
begin
  insert into imp4 values ('ficha', (select md5(row_to_json(c)::text) from public.company c where c.id = emp) || (select md5((row_to_json(p)::jsonb - 'updated_at')::text) from public.company_tax_profile p where p.company_id = emp));
  select (select count(*) from public.company where account_id = a) + (select count(*) from public.import_run where account_id = a) + (select count(*) from public.conta_erp10_empresa_importada where account_id = a) into n0;
  r := public.conta_importar_empresa_erp10_alta(a, d, null, 'Prueba IMP4');
  if r -> 'pregunta' is null or r ->> 'company_id' is not null or r -> 'pregunta' ->> 'company_id' <> emp::text or r -> 'pregunta' ->> 'por' <> 'nif' then
    raise exception 'PRUEBA IMP4 · 1: el alta no pregunta: %', r;
  end if;
  select (select count(*) from public.company where account_id = a) + (select count(*) from public.import_run where account_id = a) + (select count(*) from public.conta_erp10_empresa_importada where account_id = a) into n1;
  if n1 <> n0 then raise exception 'PRUEBA IMP4 · 1: la pregunta ha escrito algo (% → %)', n0, n1; end if;
  raise notice 'IMP4 · 1 · ya está en el despacho: pregunta y no escribe nada ✓';
end $$;

-- 2 · La respuesta «sí»; otra empresa o sin estimación directa, no
do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e2a4a4-0000-4000-8000-0000000000e9'; otra constant uuid := 'c0e2a4a4-0000-4000-8000-0000000000ea';
  d jsonb := jsonb_build_object('codigo', 99401, 'aplicacion', 'estimacion', 'nombre', 'AUTONOMO DE PRUEBA IMP4', 'nif', '00000000T', 'fichero', 'ESTE99401.zip');
  r jsonb; v_msg text;
begin
  begin
    perform public.conta_importar_empresa_erp10_alta(a, d || jsonb_build_object('empresa_existente', otra), null, 'Prueba IMP4');
    raise exception 'PRUEBA IMP4 · 2: con otra empresa no paró';
  exception when check_violation then get stacked diagnostics v_msg = message_text;
    if v_msg not like 'No se importa: OTRA EMPRESA DE PRUEBA IMP4, S.L. no tiene el N.I.F. del fichero%' then raise exception 'PRUEBA IMP4 · 2: frase %', v_msg; end if;
  end;
  r := public.conta_importar_empresa_erp10_alta(a, d || jsonb_build_object('empresa_existente', emp), null, 'Prueba IMP4');
  if (r ->> 'company_id')::uuid <> emp or (r ->> 'existente')::boolean is not true then raise exception 'PRUEBA IMP4 · 2: %', r; end if;
  if not exists (select 1 from public.conta_erp10_empresa_importada where id = (r ->> 'registro_id')::uuid and existente and estado = 'importando' and company_id = emp)
     or not exists (select 1 from public.import_run where id = (r ->> 'run_id')::uuid and company_id = emp and status = 'en_curso' and (detail ->> 'existente')::boolean) then
    raise exception 'PRUEBA IMP4 · 2: sin registro o sin lectura';
  end if;
  if (select md5(row_to_json(c)::text) from public.company c where c.id = emp) || (select md5((row_to_json(p)::jsonb - 'updated_at')::text) from public.company_tax_profile p where p.company_id = emp)
     <> (select valor from imp4 where clave = 'ficha') then
    raise exception 'PRUEBA IMP4 · 2: ha cambiado la ficha o el perfil de la empresa';
  end if;
  insert into imp4 values ('registro', r ->> 'registro_id');
  raise notice 'IMP4 · 2 · «sí»: solo la lectura y el registro, la ficha igual; otra empresa, no ✓';
end $$;

-- 3 · Volver a importar: «por código»; dos a la vez, no. Sin estimación directa, no.
do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e2a4a4-0000-4000-8000-0000000000e9'; otra constant uuid := 'c0e2a4a4-0000-4000-8000-0000000000ea';
  d jsonb := jsonb_build_object('codigo', 99401, 'aplicacion', 'estimacion', 'nombre', 'AUTONOMO DE PRUEBA IMP4', 'nif', '00000000T', 'fichero', 'ESTE99401.zip');
  r jsonb; v_msg text;
begin
  begin
    perform public.conta_importar_empresa_erp10_alta(a, d || jsonb_build_object('empresa_existente', emp), null, 'Prueba IMP4');
    raise exception 'PRUEBA IMP4 · 3: dos a la vez del mismo código';
  exception when sqlstate '55000' then null;
  end;
  perform public.conta_importar_empresa_erp10_fin((select valor from imp4 where clave = 'registro')::uuid, true, 'Traída', '{}'::jsonb);
  r := public.conta_importar_empresa_erp10_alta(a, d || jsonb_build_object('nif', ''), null, 'Prueba IMP4');
  if r -> 'pregunta' ->> 'por' <> 'codigo' or r -> 'pregunta' ->> 'company_id' <> emp::text then raise exception 'PRUEBA IMP4 · 3: no pregunta por código: %', r; end if;
  begin
    perform public.conta_importar_empresa_erp10_alta(a, jsonb_build_object('codigo', 99402, 'aplicacion', 'estimacion', 'nombre', 'OTRA', 'nif', 'B00000422', 'empresa_existente', otra), null, 'Prueba IMP4');
    raise exception 'PRUEBA IMP4 · 3: sin estimación directa no paró';
  exception when check_violation then get stacked diagnostics v_msg = message_text;
    if v_msg not like '%no pone estimación directa%Pon su régimen en la ficha%' then raise exception 'PRUEBA IMP4 · 3: frase %', v_msg; end if;
  end;
  raise notice 'IMP4 · 3 · volver a importar pregunta por código; dos a la vez y sin estimación directa, no ✓';
end $$;

-- 4 · Los libros, como el usuario
create temporary table imp4_datos as select
  '[{"ejercicio":2020,"actividad":3,"numero":1,"fecha":"2020-03-02","proveedor":"PROVEEDOR DE PRUEBA IMP4","nif":"B00000430","factura":"IMP4-R1","grupo":"14","tramos":[{"base":40,"pct":21,"cuota":8.4}],"recargo":0,"retencion":null,"total":48.4,"pagada":null,"importe_pagado":null},
    {"ejercicio":2020,"actividad":5,"numero":2,"fecha":"2020-03-03","proveedor":"PROVEEDOR DE PRUEBA IMP4","nif":"B00000430","factura":"IMP4-R2","grupo":"14","tramos":[{"base":10,"pct":21,"cuota":2.1}],"recargo":0,"retencion":null,"total":12.1,"pagada":null,"importe_pagado":null}]'::jsonb recibidas,
  '[{"ejercicio":2020,"actividad":3,"numero":1,"fecha":"2020-04-01","proveedor":"","nif":"","grupo":"25","concepto":"Gasto de prueba","importe":12,"pagada":null},
    {"ejercicio":2021,"actividad":1,"numero":176,"fecha":"2021-08-03","proveedor":"","nif":"","grupo":"25","concepto":"A cero de prueba","importe":0,"pagada":null},
    {"ejercicio":2021,"actividad":1,"numero":177,"fecha":"2020-12-31","proveedor":"","nif":"","grupo":"25","concepto":"De otro año","importe":5,"pagada":null}]'::jsonb otros,
  '[{"ejercicio":2026,"actividad":1,"numero":7,"fecha":"2026-07-17","cliente":"CLIENTE DE PRUEBA IMP4","nif":"A00000003","factura":"IMP4-A7","grupo":"01","grupos":[{"grupo":"01","importe":100},{"grupo":"07","importe":30}],"suplido":30,"concepto":"Con suplido","tramos":[{"base":100,"pct":21,"cuota":21}],"recargo":0,"retencion":null,"total":151,"cobrada":null,"importe_cobrado":null},
    {"ejercicio":2026,"actividad":1,"numero":8,"fecha":"2026-07-18","cliente":"CLIENTE DE PRUEBA IMP4","nif":"A00000003","factura":"IMP4-A8","grupo":"01","grupos":[{"grupo":"01","importe":90},{"grupo":"07","importe":40}],"suplido":30,"concepto":"Ningún grupo es el suplido","tramos":[{"base":100,"pct":21,"cuota":21}],"recargo":0,"retencion":null,"total":151,"cobrada":null,"importe_cobrado":null},
    {"ejercicio":2026,"actividad":1,"numero":9,"fecha":"2026-07-19","cliente":"CLIENTE DE PRUEBA IMP4","nif":"A00000003","factura":"IMP4-A9","grupo":"01","suplido":20,"concepto":"Un grupo y suplido","tramos":[{"base":50,"pct":21,"cuota":10.5}],"recargo":0,"retencion":null,"total":80.5,"cobrada":null,"importe_cobrado":null}]'::jsonb emitidas,
  '[{"ejercicio":2020,"actividad":1,"numero":822,"fecha":"2020-04-06","cliente":"","nif":"","grupo":"01","concepto":"A cero de prueba","importe":0,"cobrada":null}]'::jsonb otros_ingresos,
  '[{"numero":1,"actividad_id":"c0e2a4a4-0000-4000-8000-0000000000a1"},{"numero":3,"actividad_id":"c0e2a4a4-0000-4000-8000-0000000000a3"},{"numero":5,"actividad_id":"c0e2a4a4-0000-4000-8000-0000000000a5"}]'::jsonb actividades;
grant select on imp4_datos to authenticated;

select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;

do $$
declare emp constant uuid := 'c0e2a4a4-0000-4000-8000-0000000000e9'; g jsonb; i jsonb; e record; d imp4_datos;
begin
  select * into d from imp4_datos;
  g := public.conta_estimacion_traer_erp10(emp, d.recibidas, d.otros, d.actividades, false, 'Prueba IMP4');
  i := public.conta_estimacion_traer_erp10_ingresos(emp, d.emitidas, d.otros_ingresos, d.actividades, false, 'Prueba IMP4');
  -- La actividad 3 (de baja, con su número) entra; la 5 (de baja, sin número), no.
  if not exists (select 1 from public.conta_estimacion_erp10 where company_id = emp and tipo = 'recibida' and actividad = 3 and numero = 1)
     or not exists (select 1 from public.conta_estimacion_erp10 where company_id = emp and tipo = 'otro_gasto' and actividad = 3 and numero = 1) then
    raise exception 'PRUEBA IMP4 · 4: lo de la actividad 3 (de baja con su número) no ha entrado: %', g;
  end if;
  if exists (select 1 from public.conta_estimacion_erp10 where company_id = emp and actividad = 5)
     or position('Actividad 5 de ERP10' in (g ->> 'avisos')) = 0 then
    raise exception 'PRUEBA IMP4 · 4: la actividad 5 (de baja sin número) se ha atado: %', g -> 'avisos';
  end if;
  -- El suplido.
  select x.base, x.iva, x.suplido, x.total, x.grupo, (select count(*) from public.conta_estimacion_linea l where l.emitida_id = x.id) n,
         (select string_agg(l.grupo || ':' || l.base, ' ') from public.conta_estimacion_linea l where l.emitida_id = x.id) lineas
    into e from public.conta_estimacion_emitida x where x.company_id = emp and x.factura = 'IMP4-A7';
  if e is null or e.base <> 100 or e.iva <> 21 or e.suplido <> 30 or e.total <> 151 or e.grupo <> '01' or e.n <> 1 or e.lineas <> '01:100.00' then
    raise exception 'PRUEBA IMP4 · 4: la emitida con suplido no es base 100, suplido 30, total 151, una línea 01:100: %', row_to_json(e);
  end if;
  if exists (select 1 from public.conta_estimacion_emitida where company_id = emp and factura = 'IMP4-A8')
     or position('Corrige en ERP10 los importes de sus grupos' in (i ->> 'avisos')) = 0 then
    raise exception 'PRUEBA IMP4 · 4: la de grupos sin suplido ha entrado o no dice qué hacer: %', i -> 'avisos';
  end if;
  if (select suplido from public.conta_estimacion_emitida where company_id = emp and factura = 'IMP4-A9') <> 20 then
    raise exception 'PRUEBA IMP4 · 4: la de un grupo no guarda su suplido';
  end if;
  -- A 0 €.
  if (select coalesce(sum(l.importe), -1) from public.conta_estimacion_erp10 k join public.conta_otro_movimiento_linea l on l.movimiento_id = k.documento_id
       where k.company_id = emp and k.tipo = 'otro_gasto' and k.numero = 176) <> 0
     or (select coalesce(sum(l.importe), -1) from public.conta_estimacion_erp10 k join public.conta_otro_movimiento_linea l on l.movimiento_id = k.documento_id
       where k.company_id = emp and k.tipo = 'otro_ingreso' and k.numero = 822) <> 0 then
    raise exception 'PRUEBA IMP4 · 4: los de 0 € no han entrado a 0 €';
  end if;
  if exists (select 1 from public.conta_estimacion_erp10 where company_id = emp and tipo = 'otro_gasto' and numero = 177)
     or position('Ponle en ERP10 una fecha de su año' in (g ->> 'avisos')) = 0 then
    raise exception 'PRUEBA IMP4 · 4: el de otro año ha entrado o no dice qué hacer';
  end if;
  -- Otra vez: nada nuevo.
  g := public.conta_estimacion_traer_erp10(emp, d.recibidas, d.otros, d.actividades, false, 'Prueba IMP4');
  i := public.conta_estimacion_traer_erp10_ingresos(emp, d.emitidas, d.otros_ingresos, d.actividades, false, 'Prueba IMP4');
  if (g -> 'recibidas' ->> 'nuevas')::int + (g -> 'otros' ->> 'nuevos')::int + (i -> 'emitidas' ->> 'nuevas')::int + (i -> 'otros' ->> 'nuevos')::int <> 0 then
    raise exception 'PRUEBA IMP4 · 4: la segunda vez ha entrado algo: % %', g, i;
  end if;
  raise notice 'IMP4 · 4 · los libros: actividad de baja con su número, suplido aparte, a 0 €; otra vez, nada nuevo ✓';
end $$;
reset role;

-- 5 · La línea de 0 €, solo como primera
do $$
declare v_mov uuid; v_ok boolean := false;
begin
  select k.documento_id into v_mov from public.conta_estimacion_erp10 k where k.company_id = 'c0e2a4a4-0000-4000-8000-0000000000e9' and k.tipo = 'otro_gasto' and k.numero = 176;
  begin
    insert into public.conta_otro_movimiento_linea (movimiento_id, account_id, posicion, grupo, concepto, importe) values (v_mov, 'c0e20000-0000-4000-8000-0000000000e0', 2, '25', 'Segunda a cero', 0);
  exception when check_violation then v_ok := true;
  end;
  if not v_ok then raise exception 'PRUEBA IMP4 · 5: una segunda línea de 0 € ha entrado'; end if;
  raise notice 'IMP4 · 5 · la línea de 0 €, solo como primera ✓';
end $$;

-- 6 · Las vueltas atrás, con datos dentro (en orden inverso). La de la 1622 para si hay líneas de 0 €: primero se quitan.
do $$
declare v_movs uuid[];
begin
  select array_agg(k.documento_id) into v_movs from public.conta_estimacion_erp10 k where k.company_id = 'c0e2a4a4-0000-4000-8000-0000000000e9' and k.tipo in ('otro_gasto', 'otro_ingreso') and k.numero in (176, 822);
  delete from public.conta_estimacion_erp10 where documento_id = any(v_movs);
  delete from public.conta_otro_movimiento where id = any(v_movs);
end $$;
\i supabase/vuelta-atras/20261214T1622_imp4_todo_entra.down.sql
\i supabase/vuelta-atras/20261214T1621_imp4_empresa_existente.down.sql
\i supabase/vuelta-atras/20261214T1620_imp4_volver_a_importar.down.sql
\i supabase/vuelta-atras/20261214T1619_imp4_registro_existente.down.sql
do $$ begin
  if position('IMP4' in pg_get_functiondef('public.conta_estimacion_traer_erp10(uuid,jsonb,jsonb,jsonb,boolean,text)'::regprocedure)) > 0
     or position('IMP4' in pg_get_functiondef('public.conta_estimacion_traer_erp10_ingresos(uuid,jsonb,jsonb,jsonb,boolean,text)'::regprocedure)) > 0
     or position('empresa_existente' in pg_get_functiondef('public.conta_importar_empresa_erp10_alta(uuid,jsonb,uuid,text)'::regprocedure)) > 0 then
    raise exception 'PRUEBA IMP4 · 6: la vuelta atrás no deja las funciones como antes.';
  end if;
  if to_regclass('public.conta_erp10_empresa_importada_una') is null or to_regclass('public.conta_erp10_empresa_importada_en_marcha') is not null
     or exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_erp10_empresa_importada' and column_name = 'existente') then
    raise exception 'PRUEBA IMP4 · 6: el índice o la columna del registro no han vuelto como antes.';
  end if;
  -- El suplido traído se queda (es un dato): la columna sigue.
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_estimacion_emitida' and column_name = 'suplido')
     or not exists (select 1 from public.conta_estimacion_emitida where factura = 'IMP4-A7' and suplido = 30) then
    raise exception 'PRUEBA IMP4 · 6: la vuelta atrás se ha llevado los suplidos traídos.';
  end if;
  raise notice 'IMP4 · 6 · vueltas atrás con datos: las funciones, el índice y la columna como antes; lo traído sigue ✓';
end $$;
select 'PRUEBA IMP4: todo en verde' as resultado;

rollback;
