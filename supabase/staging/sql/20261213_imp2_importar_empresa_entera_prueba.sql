-- supabase/staging/sql/20261213_imp2_importar_empresa_entera_prueba.sql
--
-- SOLO STAGING. Prueba del IMP2 (20261213T2015_imp2_importar_empresa_entera), que el ensayo de staging pone delante en la
-- misma sesión. Todo en una transacción con ROLLBACK: staging no cambia.
-- Lo que cambia: public.conta_estimacion_erp10 (su CHECK de tipo admite 'emitida' y 'otro_ingreso'). Lo que añade: la tabla
-- public.conta_estimacion_emitida y las funciones public.conta_importar_empresa_erp10_actividades,
-- public.conta_estimacion_traer_erp10_ingresos y public.conta_importar_empresa_erp10_comprobar.
--
-- En la gestoría de ejemplo del núcleo (semillas K02, K04 y K05), como su usuario. Todo inventado (T11). Por sus caminos,
-- como los recorre «Importación empresa» con un .zip de estimación:
--   1. Las actividades de ERP10: dos nuevas (con su número, su epígrafe y una sola principal); otra vez, «ya estaban».
--   2. Los libros: recibidas y otros gastos por la función del REC1; emitidas y otros ingresos por la nueva, guardados.
--   3. Otra vez lo mismo (como si llegara después por la API): nada nuevo, nada duplicado.
--   4. La comprobación: cada documento con su clave de ERP10 y su total, igual que lo mandado.
--   5. Una emitida que ya es factura de Sumied (mismo número y total) se casa, no se duplica; sin ser de la cuenta, no escribe.
--   6. La vuelta atrás, con datos dentro: no queda nada de lo añadido y lo del REC1 sigue.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA IMP2: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_estimacion_traer_erp10_ingresos(uuid,jsonb,jsonb,jsonb,boolean,text)') is null then
    raise exception 'PRUEBA IMP2 · 0: falta la 20261213T2015 delante.';
  end if;
end $$;
set local statement_timeout = '60s';

-- 0 · La empresa del núcleo, en estimación y sin actividades con número de ERP10 (dentro de la transacción)
do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
begin
  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (emp, a, 'directa_simplificada')
  on conflict (company_id) do update set tax_regime = 'directa_simplificada';
  update public.company_activity set erp10_number = null where company_id = emp;
end $$;

create temporary table imp2_datos as select
  '[{"numero":1,"seccion":"2","epigrafe":"7991","nombre":"ACTIVIDAD DE PRUEBA IMP2 UNO","inicio":"2023-01-01","fin":null,"grupo_ingresos":"01","grupo_gastos":"14"},
    {"numero":2,"seccion":"1","epigrafe":"8495","nombre":"","inicio":null,"fin":null,"grupo_ingresos":null,"grupo_gastos":null}]'::jsonb actividades,
  '[{"ejercicio":2024,"actividad":1,"numero":1,"fecha":"2024-01-29","proveedor":"PROVEEDOR DE PRUEBA IMP2","nif":"B00000901","factura":"IMP2-R1","grupo":"14","tramos":[{"base":100,"pct":21,"cuota":21}],"recargo":0,"retencion":{"base":100,"pct":15,"cuota":15},"total":106,"pagada":null,"importe_pagado":null}]'::jsonb recibidas,
  '[{"ejercicio":2024,"actividad":2,"numero":1,"fecha":"2024-01-31","proveedor":"MUTUA DE PRUEBA","nif":"","grupo":"08","concepto":"Cuota de prueba IMP2","importe":34.66,"pagada":"2024-01-31"}]'::jsonb otros_gastos,
  '[{"ejercicio":2024,"actividad":1,"numero":1,"fecha":"2024-02-15","cliente":"CLIENTE DE PRUEBA IMP2","nif":"A00000003","factura":"IMP2-A1","grupo":"01","concepto":"Servicios de prueba","tramos":[{"base":200,"pct":21,"cuota":42}],"recargo":0,"retencion":{"base":200,"pct":15,"cuota":30},"total":212,"cobrada":"2024-03-01","importe_cobrado":212},
    {"ejercicio":2024,"actividad":1,"numero":2,"fecha":"2024-02-20","cliente":"CLIENTE DE PRUEBA IMP2","nif":"A00000003","factura":"IMP2-A2","grupo":"99","concepto":"","tramos":[],"recargo":0,"retencion":null,"total":10,"cobrada":null,"importe_cobrado":null}]'::jsonb emitidas,
  '[{"ejercicio":2024,"actividad":2,"numero":1,"fecha":"2024-03-01","cliente":"","nif":"","grupo":"03","concepto":"Subvención de prueba","importe":300,"cobrada":null}]'::jsonb otros_ingresos;
grant select on imp2_datos to authenticated;
create temporary table imp2_mapa (m jsonb);
grant all on imp2_mapa to authenticated;

select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;

-- 1 · Las actividades
do $$
declare r jsonb; r2 jsonb; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
begin
  r := public.conta_importar_empresa_erp10_actividades(emp, (select actividades from imp2_datos));
  r2 := public.conta_importar_empresa_erp10_actividades(emp, (select actividades from imp2_datos));
  if (r->>'nuevas')::int + (r->>'atadas')::int <> 2 or (r2->>'ya')::int <> 2 or (r2->>'nuevas')::int <> 0 then
    raise exception 'PRUEBA IMP2 · 1: actividades % / %', r, r2;
  end if;
  if (select count(*) from public.company_activity where company_id = emp and erp10_number in (1, 2)) <> 2
     or (select count(*) from public.company_activity where company_id = emp and is_main and ended_on is null) <> 1 then
    raise exception 'PRUEBA IMP2 · 1: no quedan las dos con su número y una sola principal';
  end if;
  insert into imp2_mapa select jsonb_agg(jsonb_build_object('numero', a->>'numero', 'actividad_id', a->>'actividad_id')) from jsonb_array_elements(r2->'actividades') a;
  raise notice 'IMP2 · 1 · actividades de ERP10 con su número, una sola principal, y la segunda vez «ya estaban» ✓';
end $$;
set constraints all immediate;

-- 2 · Los libros
do $$
declare g jsonb; i jsonb; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; m jsonb := (select m from imp2_mapa);
begin
  g := public.conta_estimacion_traer_erp10(emp, (select recibidas from imp2_datos), (select otros_gastos from imp2_datos), m, false, 'Prueba IMP2');
  i := public.conta_estimacion_traer_erp10_ingresos(emp, (select emitidas from imp2_datos), (select otros_ingresos from imp2_datos), m, false, 'Prueba IMP2');
  if (g->'recibidas'->>'nuevas')::int <> 1 or (g->'otros'->>'nuevos')::int <> 1 then raise exception 'PRUEBA IMP2 · 2: gastos %', g; end if;
  if (i->'emitidas'->>'nuevas')::int <> 1 or (i->'emitidas'->>'no_entran')::int <> 1 or (i->'otros'->>'nuevos')::int <> 1 then raise exception 'PRUEBA IMP2 · 2: ingresos %', i; end if;
  if not (i->'avisos')::text like '%grupo de ingresos «99» no existe%' then raise exception 'PRUEBA IMP2 · 2: la que no entra no lo dice: %', i->'avisos'; end if;
  if (select count(*) from public.conta_estimacion_emitida where company_id = emp and factura = 'IMP2-A1' and total = 212 and retencion = 30 and grupo = '01' and cobro_fecha = '2024-03-01') <> 1 then
    raise exception 'PRUEBA IMP2 · 2: la emitida no está como se mandó';
  end if;
  if exists (select 1 from public.customer_invoice where company_id = emp and number_text = 'IMP2-A1') then raise exception 'PRUEBA IMP2 · 2: ha creado una factura de Sumied'; end if;
  if (select count(*) from public.conta_otro_movimiento m join public.conta_otro_movimiento_linea l on l.movimiento_id = m.id
       where m.company_id = emp and m.tipo = 'ingreso' and l.grupo = '03' and l.importe = 300) <> 1 then raise exception 'PRUEBA IMP2 · 2: el otro ingreso no está'; end if;
  raise notice 'IMP2 · 2 · recibida, otro gasto, emitida y otro ingreso guardados; la emitida sin factura de Sumied; la del grupo 99 no entra y se dice ✓';
end $$;

-- 3 · Otra vez (como por la API): nada nuevo
do $$
declare g jsonb; i jsonb; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; m jsonb := (select m from imp2_mapa);
begin
  g := public.conta_estimacion_traer_erp10(emp, (select recibidas from imp2_datos), (select otros_gastos from imp2_datos), m, false, 'Prueba IMP2');
  i := public.conta_estimacion_traer_erp10_ingresos(emp, (select emitidas from imp2_datos), (select otros_ingresos from imp2_datos), m, false, 'Prueba IMP2');
  if (g->'recibidas'->>'ya')::int <> 1 or (g->'otros'->>'ya')::int <> 1 or (i->'emitidas'->>'ya')::int <> 1 or (i->'otros'->>'ya')::int <> 1
     or (g->'recibidas'->>'nuevas')::int + (i->'emitidas'->>'nuevas')::int + (i->'otros'->>'nuevos')::int + (g->'otros'->>'nuevos')::int <> 0 then
    raise exception 'PRUEBA IMP2 · 3: ha duplicado % / %', g, i;
  end if;
  if (select count(*) from public.conta_estimacion_erp10 where company_id = emp) <> 4 then raise exception 'PRUEBA IMP2 · 3: no hay 4 traídos'; end if;
  raise notice 'IMP2 · 3 · traer otra vez no duplica nada ✓';
end $$;

-- 4 · La comprobación
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; v text;
begin
  select string_agg(format('%s/%s/%s/%s:%s', tipo, ejercicio, actividad, numero, round(total, 2)), ' ' order by tipo) into v from public.conta_importar_empresa_erp10_comprobar(emp);
  if v is distinct from 'emitida/2024/1/1:212.00 otro_gasto/2024/2/1:34.66 otro_ingreso/2024/2/1:300.00 recibida/2024/1/1:106.00' then
    raise exception 'PRUEBA IMP2 · 4: la comprobación da %', v;
  end if;
  raise notice 'IMP2 · 4 · la comprobación da cada documento con su clave y su total ✓';
end $$;
reset role;

-- 5 · Una emitida que ya es factura de Sumied se casa; alguien de fuera no escribe
do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; ci uuid; i jsonb;
begin
  select id into ci from public.customer_invoice where company_id = emp and status = 'emitida' and number_text is not null and total <> 0 order by issue_date desc limit 1;
  if ci is null then raise notice 'IMP2 · 5 · (sin facturas emitidas en la semilla: la casada no se puede ensayar aquí)'; return; end if;
  perform set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
  set local role authenticated;
  i := public.conta_estimacion_traer_erp10_ingresos(emp, jsonb_build_array(jsonb_build_object('ejercicio', 2024, 'actividad', 1, 'numero', 9,
         'fecha', '2024-05-05', 'factura', (select number_text from public.customer_invoice where id = ci), 'grupo', '01', 'total', (select total from public.customer_invoice where id = ci))),
       '[]'::jsonb, (select m from imp2_mapa), false, 'Prueba IMP2');
  reset role;
  if (i->'emitidas'->>'casadas')::int <> 1 or not exists (select 1 from public.conta_estimacion_erp10 where company_id = emp and tipo = 'emitida' and numero = 9 and documento_id = ci and como = 'ya_guardada') then
    raise exception 'PRUEBA IMP2 · 5: la emitida de Sumied no se ha casado: %', i;
  end if;
  raise notice 'IMP2 · 5 · la emitida que ya es de Sumied se casa, no se duplica ✓';
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000ff","role":"authenticated"}', true);
set local role authenticated;
do $$ begin
  begin
    perform public.conta_importar_empresa_erp10_actividades('c0e20000-0000-4000-8000-0000000000e3', '[]'::jsonb);
    raise exception 'PRUEBA IMP2 · 5: alguien de fuera ha escrito';
  exception when sqlstate 'P0002' or sqlstate '42501' then null;
  end;
  raise notice 'IMP2 · 5 · sin ser de la cuenta no escribe ✓';
end $$;
reset role;

-- 6 · La vuelta atrás, con datos dentro
\i supabase/vuelta-atras/20261213T2015_imp2_importar_empresa_entera.down.sql
do $$ begin
  if to_regclass('public.conta_estimacion_emitida') is not null
     or to_regprocedure('public.conta_estimacion_traer_erp10_ingresos(uuid,jsonb,jsonb,jsonb,boolean,text)') is not null
     or to_regprocedure('public.conta_importar_empresa_erp10_actividades(uuid,jsonb)') is not null
     or to_regprocedure('public.conta_importar_empresa_erp10_comprobar(uuid)') is not null then
    raise exception 'PRUEBA IMP2 · 6: la vuelta atrás deja algo.';
  end if;
  if (select count(*) from public.conta_estimacion_erp10 where company_id = 'c0e20000-0000-4000-8000-0000000000e3' and tipo in ('recibida', 'otro_gasto')) <> 2 then
    raise exception 'PRUEBA IMP2 · 6: la vuelta atrás se ha llevado lo del REC1.';
  end if;
  raise notice 'IMP2 · 6 · vuelta atrás con datos: no queda nada de lo añadido y lo del REC1 sigue ✓';
end $$;
select 'PRUEBA IMP2: todo en verde' as resultado;

rollback;
