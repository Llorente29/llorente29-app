-- supabase/staging/sql/20261218_syn2c_traer_por_vinculo_prueba.sql
--
-- SOLO STAGING. Prueba del SYN2c (20261218T1100_6z4xjq_syn2c_traer_por_vinculo), que el ensayo pone delante en la misma sesión.
-- Todo en una transacción con ROLLBACK: staging no cambia.
--
-- En la gestoría de ejemplo del núcleo, como su usuario. Todo inventado (T11). Un autónomo en estimación con una recibida de 26
-- letras de n.º de factura que salió de Sumied por la API (vínculo con ERP10: 2031, actividad 2, Numero 80) y otra corriente.
-- Al traer de ERP10 (con el n.º que guarda ERP10: las 20 últimas):
--   a. La del n.º largo NO se da de alta otra vez: se reconoce por el vínculo, como «ya_guardada» de la que ya estaba.
--   b. Una recibida nueva de ERP10 sin vínculo ni igual en Sumied sigue entrando como nueva (el camino de siempre).
--   c. Un vínculo de otra clave (otro Numero) no la casa con la que no es.
--   d. Otra vez lo mismo: nada nuevo.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA SYN2c: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if strpos(pg_get_functiondef('public.conta_estimacion_traer_erp10(uuid,jsonb,jsonb,jsonb,boolean,text)'::regprocedure), 'SYN2c') = 0 then
    raise exception 'PRUEBA SYN2c · 0: falta la 20261218T1100 delante.';
  end if;
end $$;
set local statement_timeout = '60s';

do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e2c2c2-0000-4000-8000-0000000000e9';
  v_inv uuid;
begin
  insert into public.company (id, account_id, legal_name, tax_id, tax_id_type, entity_kind, is_active)
  values (emp, a, 'AUTONOMO DE PRUEBA SYN2C', '00000000T', 'nif_es', 'self_employed', true);
  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (emp, a, 'directa_simplificada');
  insert into public.company_activity (id, account_id, company_id, kind, description, is_main, erp10_number, started_on, income_group, expense_group)
  values ('c0e2c2c2-0000-4000-8000-0000000000a2', a, emp, 'professional', 'ACTIVIDAD DE PRUEBA SYN2C', true, 2, '2030-01-01', '01', '14');
  -- La recibida de 26 letras, en los libros de Sumied (número 80) y ya mandada a ERP10 (vínculo, origen sumied).
  insert into public.supplier_invoice (account_id, company_id, invoice_number, invoice_date, issuer_tax_id, tax_base_total, tax_total, grand_total, status, doc_kind)
  values (a, emp, 'ES2031-B000000000064711874', '2031-11-27', 'B00000431', 2.96, 0.62, 3.58, 'aprobada', 'invoice') returning id into v_inv;
  insert into public.conta_estimacion_grupo (account_id, company_id, documento, documento_id, actividad_id, grupo, numero)
  values (a, emp, 'recibida', v_inv, 'c0e2c2c2-0000-4000-8000-0000000000a2', '14', 80);
  insert into public.conta_erp10_vinculo (account_id, company_id, modo, clase, doc_tabla, doc_id, ejercicio, actividad, numero, origen, estado)
  values (a, emp, 'estimacion', 'recibida', 'supplier_invoice', v_inv, 2031, 2, 80, 'sumied', 'vinculado');
end $$;

create temporary table syn2c_datos as select
  '[{"ejercicio":2031,"actividad":2,"numero":80,"fecha":"2031-11-27","proveedor":"PROVEEDOR DE PRUEBA SYN2C","nif":"B00000431","factura":"B000000000064711874","grupo":"14","tramos":[{"base":2.96,"pct":21,"cuota":0.62}],"recargo":0,"retencion":null,"total":3.58,"pagada":null,"importe_pagado":null},
    {"ejercicio":2031,"actividad":2,"numero":81,"fecha":"2031-11-28","proveedor":"PROVEEDOR DE PRUEBA SYN2C","nif":"B00000431","factura":"B000000000064711875","grupo":"14","tramos":[{"base":3.00,"pct":21,"cuota":0.63}],"recargo":0,"retencion":null,"total":3.63,"pagada":null,"importe_pagado":null}]'::jsonb recibidas,
  '[{"numero":2,"actividad_id":"c0e2c2c2-0000-4000-8000-0000000000a2"}]'::jsonb actividades;
grant select on syn2c_datos to authenticated;

select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;

do $$
declare emp constant uuid := 'c0e2c2c2-0000-4000-8000-0000000000e9'; g jsonb; d syn2c_datos; v_inv uuid; n int;
begin
  select * into d from syn2c_datos;
  select id into v_inv from public.supplier_invoice where company_id = emp and invoice_number = 'ES2031-B000000000064711874';
  g := public.conta_estimacion_traer_erp10(emp, d.recibidas, '[]'::jsonb, d.actividades, false, 'Prueba SYN2c');
  -- a · La del n.º largo: la misma, «ya_guardada», y ninguna recibida más con su total.
  if not exists (select 1 from public.conta_estimacion_erp10 where company_id = emp and tipo = 'recibida' and ejercicio = 2031 and actividad = 2
                   and numero = 80 and documento_id = v_inv and como = 'ya_guardada') then
    raise exception 'PRUEBA SYN2c · a: la del n.º largo no se ha reconocido por su vínculo: %', g;
  end if;
  select count(*) into n from public.supplier_invoice where company_id = emp and grand_total = 3.58;
  if n <> 1 then raise exception 'PRUEBA SYN2c · a: la del n.º largo está % veces en Sumied (tiene que estar una): %', n, g; end if;
  -- b · La nueva de ERP10 (81) entra como nueva.
  if not exists (select 1 from public.conta_estimacion_erp10 where company_id = emp and tipo = 'recibida' and numero = 81 and como = 'nueva') then
    raise exception 'PRUEBA SYN2c · b: la recibida nueva de ERP10 no ha entrado como nueva: %', g;
  end if;
  -- c · La 81 no se ha casado con la del vínculo de la 80.
  if exists (select 1 from public.conta_estimacion_erp10 where company_id = emp and numero = 81 and documento_id = v_inv) then
    raise exception 'PRUEBA SYN2c · c: la 81 se ha casado con la del vínculo de la 80.';
  end if;
  -- d · Otra vez: nada nuevo.
  g := public.conta_estimacion_traer_erp10(emp, d.recibidas, '[]'::jsonb, d.actividades, false, 'Prueba SYN2c');
  select count(*) into n from public.supplier_invoice where company_id = emp;
  if n <> 2 or (select count(*) from public.conta_estimacion_erp10 where company_id = emp) <> 2 then
    raise exception 'PRUEBA SYN2c · d: la segunda vez ha entrado algo: % recibidas en Sumied, %', n, g;
  end if;
  raise notice 'PRUEBA SYN2c: en verde (a, b, c y d).';
end $$;
rollback;
