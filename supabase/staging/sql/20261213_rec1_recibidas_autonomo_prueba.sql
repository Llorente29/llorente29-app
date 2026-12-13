-- supabase/staging/sql/20261213_rec1_recibidas_autonomo_prueba.sql
--
-- SOLO STAGING. Prueba del REC1 (20261213T1305_rec1_recibidas_autonomo y 20261213T1306_rec1_guardar_con_su_cargo), que el
-- ensayo de staging pone delante en la misma sesión. Todo en una transacción con ROLLBACK: staging no cambia.
-- Lo que añade la 1305: la tabla public.conta_estimacion_erp10, la columna public.conta_estimacion_grupo.cobro_movimiento_id
-- y la función public.conta_estimacion_traer_erp10. Lo que cambia la 1306: public.conta_estimacion_guardar (el cargo).
--
-- En la gestoría de ejemplo del núcleo (semillas K02, K04 y K05), como su usuario. Todo inventado (T11). Por sus caminos:
--   0. La empresa pasa a «Directa simplificada» (dentro de la transacción) y tiene una factura LEÍDA DEL PDF (source ocr,
--      en revisión), como la deja Importaciones › Documentos.
--   1. Traer de ERP10 en ENSAYO: dice lo que entraría (una casada con la del PDF, una nueva con su proveedor nuevo, una que
--      no entra por su grupo, un otro gasto) y no escribe nada.
--   2. Traer de verdad: la del PDF queda guardada con el grupo y el número de ERP10; la nueva, aprobada, traída y guardada
--      con su pago; el otro gasto, con su número de ERP10 y su línea.
--   3. Traer otra vez: nada nuevo (todo «ya estaba»). Y el PDF de la nueva, si llega después, es repetida.
--   4. Guardar con el cargo del banco: queda casado; el mismo cargo para otra factura, o un abono, paran con su frase; sin
--      cargo, lo de siempre.
--   5. Sin estimación, no trae; sin ser de la cuenta, no escribe.
--   (Y en 1 y 2: lo de una actividad de ERP10 sin atar no entra y se dice; la atada se queda con su número al traer.)
--   6. Las vueltas atrás (los ficheros de verdad), con datos dentro: no queda nada de lo añadido y lo del AUT1b sigue.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA REC1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_estimacion_traer_erp10(uuid,jsonb,jsonb,jsonb,boolean,text)') is null then
    raise exception 'PRUEBA REC1 · 0: falta la 20261213T1305 delante.';
  end if;
end $$;
set local statement_timeout = '60s';

-- 0 · La empresa en estimación, su actividad 1 de ERP10, un proveedor y una factura leída del PDF (inventados)
do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
begin
  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (emp, a, 'directa_simplificada')
  on conflict (company_id) do update set tax_regime = 'directa_simplificada';
  insert into public.company_activity (id, account_id, company_id, kind, cnae_version, description, is_main, erp10_number, vat_regime, income_group, expense_group)
  values ('c0e2ec01-0000-4000-8000-0000000000a1', a, emp, 'professional', '2025', 'ACTIVIDAD DE PRUEBA REC1',
          not exists (select 1 from public.company_activity where company_id = emp and is_main), null, 'general', '01', '18');
  insert into public.company_activity (id, account_id, company_id, kind, cnae_version, description, is_main, erp10_number, vat_regime, income_group, expense_group)
  values ('c0e2ec01-0000-4000-8000-0000000000a2', a, emp, 'business', '2025', 'OTRA ACTIVIDAD DE PRUEBA REC1', false, null, 'general', '01', '16');
  insert into public.supplier (id, account_id, name, tax_id) values ('c0e2ec01-0000-4000-8000-0000000000b1', a, 'PROVEEDOR DE PRUEBA REC1 UNO', 'B00000901');
  insert into public.supplier_invoice (id, account_id, company_id, supplier_id, doc_kind, invoice_number, invoice_date, status, source,
    tax_base_total, tax_total, grand_total, needs_review, created_by_name)
  values ('c0e2ec01-0000-4000-8000-0000000000f1', a, emp, 'c0e2ec01-0000-4000-8000-0000000000b1', 'invoice', 'PR-1', '2026-10-02', 'en_revision', 'ocr',
          100, 21, 121, false, 'Folvy');
end $$;
set constraints all immediate;

-- Lo que lee conta-erp10-leer, ya en la forma corta (inventado)
create temporary table rec1_datos as select
  '[{"ejercicio":2026,"actividad":1,"numero":1,"fecha":"2026-10-02","proveedor":"PROVEEDOR DE PRUEBA REC1 UNO","nif":"B-00000901","factura":"PR 1","grupo":"15","tramos":[{"base":100,"pct":21,"cuota":21}],"recargo":0,"retencion":null,"total":121,"pagada":null,"importe_pagado":null},
    {"ejercicio":2026,"actividad":1,"numero":2,"fecha":"2026-10-04","proveedor":"PROVEEDOR DE PRUEBA REC1 DOS","nif":"00000000T","factura":"PR-2","grupo":"18","tramos":[{"base":53.38,"pct":21,"cuota":11.21}],"recargo":0,"retencion":null,"total":64.59,"pagada":"2026-10-05","importe_pagado":64.59},
    {"ejercicio":2026,"actividad":1,"numero":3,"fecha":"2026-10-06","proveedor":"PROVEEDOR DE PRUEBA REC1 DOS","nif":"00000000T","factura":"PR-3","grupo":"99","tramos":[{"base":10,"pct":21,"cuota":2.1}],"recargo":0,"retencion":null,"total":12.1,"pagada":null,"importe_pagado":null}]'::jsonb recibidas,
  '[{"ejercicio":2026,"actividad":1,"numero":1,"fecha":"2026-10-30","proveedor":"TESORERIA DE EJEMPLO","nif":"","grupo":"09","concepto":"Cuota de prueba REC1","importe":60.5,"pagada":"2026-10-30"},
    {"ejercicio":2026,"actividad":2,"numero":1,"fecha":"2026-10-30","proveedor":"GASOLINERA DE EJEMPLO","nif":"","grupo":"16","concepto":"Gasoil de prueba REC1","importe":40,"pagada":null}]'::jsonb otros;
grant select on rec1_datos to authenticated;

select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;

do $$ begin
  if not public.current_user_is_admin_or_manager_of('c0e20000-0000-4000-8000-0000000000e0') then
    raise exception 'PRUEBA REC1 · 0: el usuario de la gestoría de ejemplo no es administrador ni encargado de su cuenta en staging.';
  end if;
end $$;

-- 1 · Traer en ensayo: dice lo que entraría y no escribe nada
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; r jsonb; n_si int; n_sup int;
begin
  select count(*) into n_si from public.supplier_invoice where company_id = emp;
  select count(*) into n_sup from public.supplier where account_id = 'c0e20000-0000-4000-8000-0000000000e0';
  r := public.conta_estimacion_traer_erp10(emp, (select d.recibidas from rec1_datos d), (select d.otros from rec1_datos d), '[{"numero":1,"actividad_id":"c0e2ec01-0000-4000-8000-0000000000a1"}]'::jsonb, true, 'Prueba REC1');
  if (r ->> 'ensayo')::boolean is not true or (r -> 'recibidas' ->> 'nuevas')::int <> 1 or (r -> 'recibidas' ->> 'casadas')::int <> 1
     or (r -> 'recibidas' ->> 'no_entran')::int <> 1 or (r -> 'recibidas' ->> 'proveedores_nuevos')::int <> 1 or (r -> 'otros' ->> 'nuevos')::int <> 1 then
    raise exception 'PRUEBA REC1 · 1: el ensayo no cuenta lo que entraría: %', r;
  end if;
  if r ->> 'texto' <> 'Entrarían 2 facturas recibidas (1 ya estaba en Sumied: se guardan con lo de ERP10, sin duplicar) y 1 otro gasto. No entran: 2 (abajo, por qué).' or jsonb_array_length(r -> 'avisos') <> 2
     or r -> 'avisos' ->> 0 not like '%grupo de gastos «99» no existe%'
     or r -> 'avisos' ->> 1 <> 'Actividad 2 de ERP10: 1 documento no entra porque esa actividad no está atada a ninguna de Sumied.'
     or (r -> 'actividades' ->> 'atadas')::int <> 1 or (r -> 'actividades' ->> 'documentos_sin_atar')::int <> 1
     or r -> 'por_ejercicio' -> '2026' <> '{"recibidas_nuevas":1,"recibidas_casadas":1,"recibidas_no_entran":1,"otros_nuevos":1,"otros_sin_actividad":1}'::jsonb then
    raise exception 'PRUEBA REC1 · 1: la frase o los avisos: %', r;
  end if;
  if exists (select 1 from public.conta_estimacion_erp10 where company_id = emp) or exists (select 1 from public.conta_estimacion_grupo where company_id = emp and documento = 'recibida')
     or (select count(*) from public.supplier_invoice where company_id = emp) <> n_si
     or (select count(*) from public.supplier where account_id = 'c0e20000-0000-4000-8000-0000000000e0') <> n_sup
     or exists (select 1 from public.conta_otro_movimiento where company_id = emp)
     or (select erp10_number from public.company_activity where id = 'c0e2ec01-0000-4000-8000-0000000000a1') is not null then
    raise exception 'PRUEBA REC1 · 1: el ensayo ha dejado algo escrito.';
  end if;
  raise notice 'REC1 · 1 · traer en ensayo: cuenta lo que entraría (y lo de la actividad sin atar, que no) y no deja nada ✓';
end $$;

-- 2 · Traer de verdad
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; r jsonb; g public.conta_estimacion_grupo; si public.supplier_invoice; m public.conta_otro_movimiento;
begin
  r := public.conta_estimacion_traer_erp10(emp, (select d.recibidas from rec1_datos d), (select d.otros from rec1_datos d), '[{"numero":1,"actividad_id":"c0e2ec01-0000-4000-8000-0000000000a1"}]'::jsonb, false, 'Prueba REC1');
  if (r ->> 'ensayo')::boolean or (r -> 'recibidas' ->> 'nuevas')::int <> 1 or (r -> 'recibidas' ->> 'casadas')::int <> 1 or r ->> 'texto' not like 'Traídas 2 facturas recibidas (1 ya estaba en Sumied: guardadas con lo de ERP10, sin duplicar) y 1 otro gasto.%' then
    raise exception 'PRUEBA REC1 · 2: %', r;
  end if;
  -- La del PDF: no se duplica; queda guardada con lo de ERP10 (grupo 15, número 1, actividad 1).
  select * into g from public.conta_estimacion_grupo where documento = 'recibida' and documento_id = 'c0e2ec01-0000-4000-8000-0000000000f1';
  if g.id is null or g.grupo <> '15' or g.numero <> 1 or g.actividad_id <> 'c0e2ec01-0000-4000-8000-0000000000a1'
     or (select count(*) from public.supplier_invoice where company_id = emp and invoice_number in ('PR-1', 'PR 1')) <> 1
     or (select como from public.conta_estimacion_erp10 where company_id = emp and tipo = 'recibida' and numero = 1) <> 'casada' then
    raise exception 'PRUEBA REC1 · 2: la del PDF no ha quedado guardada con lo de ERP10 (%)', row_to_json(g);
  end if;
  -- La nueva: aprobada, traída, con su proveedor nuevo, su IVA, guardada con el número 2 y su pago.
  select * into si from public.supplier_invoice where company_id = emp and invoice_number = 'PR-2';
  select * into g from public.conta_estimacion_grupo where documento = 'recibida' and documento_id = si.id;
  if si.id is null or si.status <> 'aprobada' or si.source <> 'traida' or si.grand_total <> 64.59 or si.supplier_id is null
     or (select tax_id from public.supplier where id = si.supplier_id) <> '00000000T'
     or (select count(*) from public.supplier_invoice_tax where supplier_invoice_id = si.id and vat_pct = 21 and base = 53.38 and vat_amount = 11.21) <> 1
     or g.numero <> 2 or g.grupo <> '18' or g.cobro_fecha <> date '2026-10-05' or g.cobro_importe <> 64.59 or g.cobro_datos <> 'Pagada en ERP10' then
    raise exception 'PRUEBA REC1 · 2: la nueva no ha quedado como debe (% / %)', row_to_json(si), row_to_json(g);
  end if;
  -- El otro gasto: su número de ERP10, su línea y su pago.
  select * into m from public.conta_otro_movimiento where company_id = emp and tipo = 'gasto';
  if m.numero <> 1 or m.ejercicio <> 2026 or m.cobro_fecha <> date '2026-10-30'
     or (select count(*) from public.conta_otro_movimiento_linea where movimiento_id = m.id and grupo = '09' and importe = 60.5 and concepto = 'Cuota de prueba REC1') <> 1 then
    raise exception 'PRUEBA REC1 · 2: el otro gasto (%)', row_to_json(m);
  end if;
  if (select erp10_number from public.company_activity where id = 'c0e2ec01-0000-4000-8000-0000000000a1') is distinct from 1
     or (select count(*) from public.conta_otro_movimiento where company_id = emp) <> 1 then
    raise exception 'PRUEBA REC1 · 2: la actividad atada no tiene su número, o ha entrado lo de la actividad sin atar.';
  end if;
  raise notice 'REC1 · 2 · traer de verdad: la del PDF casada, la nueva guardada con su pago, el otro gasto con su número ✓';
end $$;

-- 3 · Traer otra vez no duplica; y el PDF de la traída, si llega después, es repetida
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; r jsonb; v record; n int;
begin
  select count(*) into n from public.supplier_invoice where company_id = emp;
  r := public.conta_estimacion_traer_erp10(emp, (select d.recibidas from rec1_datos d), (select d.otros from rec1_datos d), '[{"numero":1,"actividad_id":"c0e2ec01-0000-4000-8000-0000000000a1"}]'::jsonb, false, 'Prueba REC1');
  if (r -> 'recibidas' ->> 'ya')::int <> 2 or (r -> 'recibidas' ->> 'nuevas')::int <> 0 or (r -> 'recibidas' ->> 'casadas')::int <> 0
     or (r -> 'otros' ->> 'ya')::int <> 1 or (r -> 'otros' ->> 'nuevos')::int <> 0
     or (select count(*) from public.supplier_invoice where company_id = emp) <> n or (select count(*) from public.conta_estimacion_erp10 where company_id = emp) <> 3 then
    raise exception 'PRUEBA REC1 · 3: traer dos veces ha duplicado: %', r;
  end if;
  select * into v from public.supplier_invoice_repetida('c0e20000-0000-4000-8000-0000000000e0', null, '00000000T', 'PR-2', '2026-10-04', 64.59, null) limit 1;
  if v.nivel is distinct from 'repetida' then raise exception 'PRUEBA REC1 · 3: el PDF de la traída no saldría repetido (%)', row_to_json(v); end if;
  raise notice 'REC1 · 3 · traer otra vez no duplica; el PDF que llegue después es repetida ✓';
end $$;

-- 3b · Otros gastos: el apuntado aquí a mano se casa (no se duplica); un número de ERP10 ocupado en Sumied coge el siguiente
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; r jsonb; m uuid;
  act constant jsonb := '[{"numero":1,"actividad_id":"c0e2ec01-0000-4000-8000-0000000000a1"}]';
begin
  m := (public.conta_otro_guardar(emp, 'gasto', null, '2026-11-30', null, '[{"grupo":"09","concepto":"Cuota a mano REC1","importe":"70.10"}]'::jsonb) ->> 'id')::uuid;
  r := public.conta_estimacion_traer_erp10(emp, '[]'::jsonb,
    '[{"ejercicio":2026,"actividad":1,"numero":7,"fecha":"2026-11-30","proveedor":"","nif":"","grupo":"09","concepto":"Cuota noviembre","importe":70.1,"pagada":null},
      {"ejercicio":2026,"actividad":1,"numero":2,"fecha":"2026-11-15","proveedor":"","nif":"","grupo":"18","concepto":"Otro de prueba REC1","importe":12,"pagada":null}]'::jsonb,
    act, false, 'Prueba REC1');
  if (r -> 'otros' ->> 'casados')::int <> 1 or (r -> 'otros' ->> 'nuevos')::int <> 1 or (r -> 'otros' ->> 'renumerados')::int <> 1
     or (select documento_id from public.conta_estimacion_erp10 where company_id = emp and tipo = 'otro_gasto' and numero = 7) <> m
     or (select count(*) from public.conta_otro_movimiento where company_id = emp and fecha = '2026-11-30') <> 1
     or not exists (select 1 from public.conta_otro_movimiento where company_id = emp and fecha = '2026-11-15' and numero = 3) then
    raise exception 'PRUEBA REC1 · 3b: %', r;
  end if;
  -- Una recibida de OTRA actividad de ERP10 con un número que ya tiene otra de ese año en los libros: coge el siguiente libre
  -- y la clave de ERP10 se queda con el suyo (la pantalla enseña los dos).
  r := public.conta_estimacion_traer_erp10(emp,
    '[{"ejercicio":2026,"actividad":5,"numero":1,"fecha":"2026-11-03","proveedor":"PROVEEDOR DE PRUEBA REC1 DOS","nif":"00000000T","factura":"PR-9","grupo":"16","tramos":[{"base":10,"pct":21,"cuota":2.1}],"recargo":0,"retencion":null,"total":12.1,"pagada":null,"importe_pagado":null}]'::jsonb,
    '[]'::jsonb, '[{"numero":1,"actividad_id":"c0e2ec01-0000-4000-8000-0000000000a1"},{"numero":5,"actividad_id":"c0e2ec01-0000-4000-8000-0000000000a2"}]'::jsonb, false, 'Prueba REC1');
  if (r -> 'recibidas' ->> 'renumeradas')::int <> 1 or (r -> 'recibidas' ->> 'nuevas')::int <> 1
     or (select g.numero from public.conta_estimacion_grupo g join public.supplier_invoice si on si.id = g.documento_id where si.company_id = emp and si.invoice_number = 'PR-9') <> 3
     or (select k.numero from public.conta_estimacion_erp10 k join public.supplier_invoice si on si.id = k.documento_id where si.company_id = emp and si.invoice_number = 'PR-9') <> 1
     or r -> 'avisos' ->> 0 not like 'Recibida n.º 1 del 2026 (actividad 5): en los libros de Sumied lleva el número 3 (el 1 ya lo tiene otra de ese año)%' then
    raise exception 'PRUEBA REC1 · 3b · recibida renumerada: %', r;
  end if;
  raise notice 'REC1 · 3b · otros gastos: el de a mano se casa; un número ocupado coge el siguiente y se dice; lo mismo en una recibida de otra actividad ✓';
end $$;

-- 4 · Guardar con su cargo del banco
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; f2 uuid; r jsonb;
begin
  select id into f2 from public.supplier_invoice where company_id = emp and invoice_number = 'PR-2';
  r := public.conta_estimacion_guardar(emp, 'recibida', f2, '18', null,
    '{"fecha":"2026-10-05","medio":"Cargo en cuenta","datos":"Cargo del banco del 05/10/2026","importe":"64.59","movimiento":"c0e20000-0000-4000-8000-000000000302"}'::jsonb, 'Prueba REC1');
  if (select cobro_movimiento_id from public.conta_estimacion_grupo where documento_id = f2) is distinct from 'c0e20000-0000-4000-8000-000000000302'::uuid
     or (r ->> 'numero')::int <> 2 then
    raise exception 'PRUEBA REC1 · 4: el cargo no ha quedado casado (%)', r;
  end if;
  begin
    perform public.conta_estimacion_guardar(emp, 'recibida', 'c0e2ec01-0000-4000-8000-0000000000f1', '15', null, '{"movimiento":"c0e20000-0000-4000-8000-000000000302"}'::jsonb, null);
    raise exception 'PRUEBA REC1 · 4: el mismo cargo ha pagado dos facturas';
  exception when sqlstate '23505' then
    if sqlerrm not like 'Ese cargo del banco ya paga la factura PR-2%' then raise exception 'PRUEBA REC1 · 4: la frase (%)', sqlerrm; end if;
  end;
  begin
    perform public.conta_estimacion_guardar(emp, 'recibida', 'c0e2ec01-0000-4000-8000-0000000000f1', '15', null, '{"movimiento":"c0e20000-0000-4000-8000-000000000303"}'::jsonb, null);
    raise exception 'PRUEBA REC1 · 4: un abono ha pagado una factura';
  exception when sqlstate '22023' then null;
  end;
  -- Sin cargo, lo de siempre (y quita el que tenía).
  perform public.conta_estimacion_guardar(emp, 'recibida', f2, '18', null, '{"fecha":"2026-10-05"}'::jsonb, null);
  if (select cobro_movimiento_id from public.conta_estimacion_grupo where documento_id = f2) is not null then raise exception 'PRUEBA REC1 · 4: sin cargo sigue casado'; end if;
  perform public.conta_estimacion_guardar(emp, 'recibida', f2, '18', null, '{"movimiento":"c0e20000-0000-4000-8000-000000000302"}'::jsonb, null);
  raise notice 'REC1 · 4 · guardar con el cargo del banco: casado, uno por factura, nunca un abono ✓';
end $$;

-- 5 · Sin estimación no trae; sin ser de la cuenta no escribe
reset role;
update public.company_tax_profile set tax_regime = null where company_id = 'c0e20000-0000-4000-8000-0000000000e3';
set local role authenticated;
do $$ begin
  begin
    perform public.conta_estimacion_traer_erp10('c0e20000-0000-4000-8000-0000000000e3', '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, true, null);
    raise exception 'PRUEBA REC1 · 5: ha traído a una empresa sin estimación';
  exception when sqlstate '22023' then null;
  end;
end $$;
reset role;
update public.company_tax_profile set tax_regime = 'directa_simplificada' where company_id = 'c0e20000-0000-4000-8000-0000000000e3';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000ff","role":"authenticated"}', true);
do $$ begin
  begin
    perform public.conta_estimacion_traer_erp10('c0e20000-0000-4000-8000-0000000000e3', (select d.recibidas from rec1_datos d), '[]'::jsonb, '[{"numero":1,"actividad_id":"c0e2ec01-0000-4000-8000-0000000000a1"}]'::jsonb, false, null);
    raise exception 'PRUEBA REC1 · 5: alguien de fuera ha traído';
  exception when sqlstate 'P0002' or sqlstate '42501' then null;
  end;
  raise notice 'REC1 · 5 · sin estimación no trae; sin ser de la cuenta no escribe ✓';
end $$;
reset role;

-- 6 · Las vueltas atrás, con datos dentro (primero la de la 1306, después la de la 1305)
\i supabase/vuelta-atras/20261213T1306_rec1_guardar_con_su_cargo.down.sql
\i supabase/vuelta-atras/20261213T1305_rec1_recibidas_autonomo.down.sql
do $$ begin
  if to_regclass('public.conta_estimacion_erp10') is not null
     or exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_estimacion_grupo' and column_name = 'cobro_movimiento_id')
     or to_regprocedure('public.conta_estimacion_traer_erp10(uuid,jsonb,jsonb,jsonb,boolean,text)') is not null
     or to_regprocedure('public._conta_rec1_contar(jsonb,text,text)') is not null then
    raise exception 'PRUEBA REC1 · 6: la vuelta atrás deja algo.';
  end if;
  if to_regprocedure('public.conta_estimacion_guardar(uuid,text,uuid,text,uuid,jsonb,text)') is null
     or position('movimiento' in pg_get_functiondef('public.conta_estimacion_guardar(uuid,text,uuid,text,uuid,jsonb,text)'::regprocedure)) > 0
     or not exists (select 1 from public.conta_estimacion_grupo where documento_id = 'c0e2ec01-0000-4000-8000-0000000000f1') then
    raise exception 'PRUEBA REC1 · 6: la vuelta atrás no deja conta_estimacion_guardar como en la 1016, o se ha llevado lo guardado.';
  end if;
  raise notice 'REC1 · 6 · vueltas atrás con datos: no queda nada de lo añadido y lo del AUT1b sigue ✓';
end $$;
select 'PRUEBA REC1: todo en verde' as resultado;

rollback;
