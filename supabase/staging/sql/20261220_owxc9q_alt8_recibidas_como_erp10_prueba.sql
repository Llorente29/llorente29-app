-- supabase/staging/sql/20261220_owxc9q_alt8_recibidas_como_erp10_prueba.sql
--
-- SOLO STAGING. Prueba del ALT8 (20261220T0900), que el ensayo de staging pone delante en la misma sesión. Todo en una transacción con
-- ROLLBACK: staging no cambia. En la gestoría de ejemplo del núcleo, como su usuario. Todo inventado (T11). Por su camino («Traer de
-- ERP10» dos y tres veces, como el alta y el botón de la empresa):
--   a. Traer: el TipoFactura de ERP10 de cada recibida queda guardado (1, 3, 7); la de un tramo negativo (descuento) lo guarda en
--      negativo y su base total sigue siendo la de ERP10; un abono entero, en positivo (como antes); la retención del 15 % sin cuota
--      entra con su tipo y 0 €; la del 15 % con cuota, como antes; una de 0 % sin tipo único, sin retención y sin nota.
--   b. Volver a traer lo que se trajo antes del ALT8 (tramos en valor absoluto, retención perdida, sin TipoFactura): se corrige, dicho
--      en los avisos y en «corregidas»; una casada con una que ya estaba en Sumied (no la creó la traída), no se toca; una traída cuyos
--      tramos cambió una persona después (mismos totales), tampoco.
--   c. Una tercera vez: nada que corregir, nada nuevo.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA ALT8: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if strpos(pg_get_functiondef('public.conta_estimacion_traer_erp10(uuid,jsonb,jsonb,jsonb,boolean,text)'::regprocedure), 'ALT8') = 0
     or to_regprocedure('public._conta_alt8_corregir_recibida(uuid,uuid,jsonb)') is null then
    raise exception 'PRUEBA ALT8 · 0: falta la 20261220T0900 delante.';
  end if;
end $$;
set local statement_timeout = '60s';

do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e2a8a8-0000-4000-8000-0000000000e9'; v_inv uuid;
begin
  insert into public.company (id, account_id, legal_name, tax_id, tax_id_type, entity_kind, is_active)
  values (emp, a, 'AUTONOMO DE PRUEBA ALT8', '00000000T', 'nif_es', 'self_employed', true);
  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (emp, a, 'directa_simplificada');
  insert into public.company_activity (id, account_id, company_id, kind, description, is_main, erp10_number, started_on, income_group, expense_group)
  values ('c0e2a8a8-0000-4000-8000-0000000000a1', a, emp, 'professional', 'ACTIVIDAD DE PRUEBA ALT8', true, 1, '2030-01-01', '01', '14');
  -- Una que ya estaba en Sumied (de un PDF), con el tramo negativo en positivo: al traer se casa y no se toca.
  insert into public.supplier_invoice (account_id, company_id, invoice_number, invoice_date, issuer_tax_id, tax_base_total, tax_total, grand_total, status, doc_kind)
  values (a, emp, 'ALT8-CASADA-1', '2031-03-01', 'B00000431', 30.28, 9.46, 39.74, 'aprobada', 'invoice') returning id into v_inv;
  insert into public.supplier_invoice_tax (account_id, supplier_invoice_id, vat_pct, base, vat_amount, surcharge_amount, import_position)
  values (a, v_inv, 21, 45.06, 9.46, 0, 1), (a, v_inv, 0, 13.90, 0, 0, 2), (a, v_inv, 0, 0.88, 0, 0, 3);
end $$;

create temporary table alt8_datos as select
  ('[' ||
   -- 1 · tramo de 21 % y dos negativos al 0 % (un descuento): total 39,74
   '{"ejercicio":2031,"actividad":1,"numero":1,"fecha":"2031-02-01","proveedor":"PROVEEDOR DE PRUEBA ALT8","nif":"B00000431","factura":"ALT8-1","grupo":"14","tramos":[{"base":45.06,"pct":21,"cuota":9.46},{"base":-13.90,"pct":0,"cuota":0},{"base":-0.88,"pct":0,"cuota":0}],"recargo":0,"retencion":null,"total":39.74,"pagada":null,"importe_pagado":null,"tipo_factura":1},' ||
   -- 2 · TipoFactura 3 de la UE (el total es la base)
   '{"ejercicio":2031,"actividad":1,"numero":2,"fecha":"2031-02-02","proveedor":"PROVEEDOR UE DE PRUEBA ALT8","nif":"IE0000000LH","factura":"ALT8-2","grupo":"14","tramos":[{"base":9.22,"pct":21,"cuota":1.94}],"recargo":0,"retencion":null,"total":9.22,"pagada":null,"importe_pagado":null,"tipo_factura":3},' ||
   -- 3 · TipoFactura 7 sin cuota
   '{"ejercicio":2031,"actividad":1,"numero":3,"fecha":"2031-02-03","proveedor":"PROVEEDOR ISP DE PRUEBA ALT8","nif":"","factura":"ALT8-3","grupo":"14","tramos":[{"base":18,"pct":0,"cuota":0}],"recargo":0,"retencion":null,"total":18,"pagada":null,"importe_pagado":null,"tipo_factura":7},' ||
   -- 4 · retención del 15 % SIN cuota
   '{"ejercicio":2031,"actividad":1,"numero":4,"fecha":"2031-05-10","proveedor":"PROFESIONAL DE PRUEBA ALT8","nif":"B00000432","factura":"ALT8-4","grupo":"14","tramos":[{"base":7.56,"pct":21,"cuota":1.59}],"recargo":0,"retencion":{"base":0,"pct":15,"cuota":0},"total":9.15,"pagada":null,"importe_pagado":null,"tipo_factura":1},' ||
   -- 5 · retención del 15 % con cuota (como antes)
   '{"ejercicio":2031,"actividad":1,"numero":5,"fecha":"2031-05-11","proveedor":"PROFESIONAL DE PRUEBA ALT8","nif":"B00000432","factura":"ALT8-5","grupo":"14","tramos":[{"base":100,"pct":21,"cuota":21}],"recargo":0,"retencion":{"base":100,"pct":15,"cuota":15},"total":106,"pagada":null,"importe_pagado":null,"tipo_factura":1},' ||
   -- 6 · un abono entero (todo negativo): en positivo, como antes
   '{"ejercicio":2031,"actividad":1,"numero":6,"fecha":"2031-05-12","proveedor":"PROVEEDOR DE PRUEBA ALT8","nif":"B00000431","factura":"ALT8-6","grupo":"14","tramos":[{"base":-10,"pct":21,"cuota":-2.10}],"recargo":0,"retencion":null,"total":-12.10,"pagada":null,"importe_pagado":null,"tipo_factura":1},' ||
   -- 7 · un 3 % sin cuota y sin tipo de retención en la base: sin retención y sin nota
   '{"ejercicio":2031,"actividad":1,"numero":7,"fecha":"2031-05-13","proveedor":"PROVEEDOR DE PRUEBA ALT8","nif":"B00000431","factura":"ALT8-7","grupo":"14","tramos":[{"base":5,"pct":21,"cuota":1.05}],"recargo":0,"retencion":{"base":0,"pct":3,"cuota":0},"total":6.05,"pagada":null,"importe_pagado":null,"tipo_factura":1},' ||
   -- 8 · la que ya estaba en Sumied (casada)
   '{"ejercicio":2031,"actividad":1,"numero":8,"fecha":"2031-03-01","proveedor":"PROVEEDOR DE PRUEBA ALT8","nif":"B00000431","factura":"ALT8-CASADA-1","grupo":"14","tramos":[{"base":45.06,"pct":21,"cuota":9.46},{"base":-13.90,"pct":0,"cuota":0},{"base":-0.88,"pct":0,"cuota":0}],"recargo":0,"retencion":null,"total":39.74,"pagada":null,"importe_pagado":null,"tipo_factura":1}' ||
   ']')::jsonb recibidas,
  '[{"numero":1,"actividad_id":"c0e2a8a8-0000-4000-8000-0000000000a1"}]'::jsonb actividades;
grant select on alt8_datos to authenticated;

select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;

do $$
declare emp constant uuid := 'c0e2a8a8-0000-4000-8000-0000000000e9'; g jsonb; d alt8_datos; v text;
  doc constant text := 'select k.documento_id from public.conta_estimacion_erp10 k where k.company_id = $1 and k.tipo = ''recibida'' and k.numero = $2';
  function_tramos text;
begin
  select * into d from alt8_datos;
  -- ── a · La primera vez ──
  g := public.conta_estimacion_traer_erp10(emp, d.recibidas, '[]'::jsonb, d.actividades, false, 'Prueba ALT8');
  if (g->'recibidas'->>'nuevas')::int <> 7 or (g->'recibidas'->>'casadas')::int <> 1 or (g->'recibidas'->>'corregidas')::int <> 0 then
    raise exception 'PRUEBA ALT8 · a: no han entrado 7 nuevas y 1 casada: %', g;
  end if;
  select string_agg(t.vat_pct || '|' || t.base || '|' || t.vat_amount, ';' order by t.vat_pct desc, t.base desc) || ' · ' || si.tax_base_total::numeric(14,2) || ' · ' || si.grand_total::numeric(14,2) || ' · ' || si.doc_kind
    into v from public.supplier_invoice si join public.supplier_invoice_tax t on t.supplier_invoice_id = si.id
   where si.id = (select k.documento_id from public.conta_estimacion_erp10 k where k.company_id = emp and k.tipo = 'recibida' and k.numero = 1) group by si.id;
  if v is distinct from '21.00|45.06|9.46;0.00|-0.88|0.00;0.00|-13.90|0.00 · 30.28 · 39.74 · invoice' then raise exception 'PRUEBA ALT8 · a: la del descuento: %', v; end if;
  select string_agg(t.vat_pct || '|' || t.base || '|' || t.vat_amount, ';') || ' · ' || si.tax_base_total::numeric(14,2) || ' · ' || si.grand_total::numeric(14,2) || ' · ' || si.doc_kind
    into v from public.supplier_invoice si join public.supplier_invoice_tax t on t.supplier_invoice_id = si.id
   where si.id = (select k.documento_id from public.conta_estimacion_erp10 k where k.company_id = emp and k.tipo = 'recibida' and k.numero = 6) group by si.id;
  if v is distinct from '21.00|10.00|2.10 · 10.00 · 12.10 · credit_note' then raise exception 'PRUEBA ALT8 · a: el abono: %', v; end if;
  select coalesce(w.code, '-') || '|' || coalesce(si.withholding_amount::numeric(14,2)::text, '-') || '|' || si.needs_review::text into v
    from public.supplier_invoice si left join public.withholding_rate w on w.id = si.withholding_rate_id
   where si.id = (select k.documento_id from public.conta_estimacion_erp10 k where k.company_id = emp and k.tipo = 'recibida' and k.numero = 4);
  if v is distinct from 'profesional|0.00|false' then raise exception 'PRUEBA ALT8 · a: la retención del 15 %% sin cuota: %', v; end if;
  select coalesce(w.code, '-') || '|' || coalesce(si.withholding_amount::numeric(14,2)::text, '-') into v
    from public.supplier_invoice si left join public.withholding_rate w on w.id = si.withholding_rate_id
   where si.id = (select k.documento_id from public.conta_estimacion_erp10 k where k.company_id = emp and k.tipo = 'recibida' and k.numero = 5);
  if v is distinct from 'profesional|15.00' then raise exception 'PRUEBA ALT8 · a: la retención con cuota: %', v; end if;
  select coalesce(si.withholding_rate_id::text, '-') || '|' || coalesce(si.withholding_amount::numeric(14,2)::text, '-') || '|' || si.needs_review::text into v
    from public.supplier_invoice si where si.id = (select k.documento_id from public.conta_estimacion_erp10 k where k.company_id = emp and k.tipo = 'recibida' and k.numero = 7);
  if v is distinct from '-|-|false' then raise exception 'PRUEBA ALT8 · a: la de 3 %% sin cuota: %', v; end if;
  raise notice 'ALT8 · a · TipoFactura, signo de los tramos y retención sin cuota, como ERP10 ✓';
end $$;

-- b · Como lo dejaba la traída de antes del ALT8 (como superusuario: lo que había en la base). Antes, el TipoFactura de a (la tabla
--     solo la leen funciones security definer).
reset role;
do $$
declare emp constant uuid := 'c0e2a8a8-0000-4000-8000-0000000000e9'; v text;
begin
  select string_agg(numero || '=' || tipo_factura, ',' order by numero) into v from public.conta_estimacion_erp10_tipo where company_id = emp;
  if v is distinct from '1=1,2=3,3=7,4=1,5=1,6=1,7=1,8=1' then raise exception 'PRUEBA ALT8 · a: TipoFactura guardados: %', v; end if;
  update public.supplier_invoice_tax set base = abs(base), vat_amount = abs(vat_amount)
   where supplier_invoice_id in (select documento_id from public.conta_estimacion_erp10 where company_id = emp and tipo = 'recibida' and numero in (1, 8));
  update public.supplier_invoice set withholding_rate_id = null, withholding_amount = null
   where id = (select documento_id from public.conta_estimacion_erp10 where company_id = emp and tipo = 'recibida' and numero = 4);
  -- La 5 la ha repartido una persona en dos tramos (mismos totales): al volver a traer no se toca.
  delete from public.supplier_invoice_tax where supplier_invoice_id = (select documento_id from public.conta_estimacion_erp10 where company_id = emp and tipo = 'recibida' and numero = 5);
  insert into public.supplier_invoice_tax (account_id, supplier_invoice_id, vat_pct, base, vat_amount, surcharge_amount, import_position)
  select 'c0e20000-0000-4000-8000-0000000000e0', documento_id, 21, x.b, x.c, 0, x.n
    from public.conta_estimacion_erp10, (values (60.00, 12.60, 1), (40.00, 8.40, 2)) x(b, c, n) where company_id = emp and tipo = 'recibida' and numero = 5;
  delete from public.conta_estimacion_erp10_tipo where company_id = emp;
end $$;
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;

do $$
declare emp constant uuid := 'c0e2a8a8-0000-4000-8000-0000000000e9'; g jsonb; d alt8_datos; v text;
begin
  select * into d from alt8_datos;
  g := public.conta_estimacion_traer_erp10(emp, d.recibidas, '[]'::jsonb, d.actividades, false, 'Prueba ALT8');
  if (g->'recibidas'->>'ya')::int <> 8 or (g->'recibidas'->>'corregidas')::int <> 2 or (g->'recibidas'->>'nuevas')::int <> 0
     or (select count(*) from jsonb_array_elements_text(g->'avisos') x where x like 'Recibida n.º _ del 2031 (actividad 1): corregida%') <> 2 then
    raise exception 'PRUEBA ALT8 · b: no se han corregido las dos (1 y 4): %', g;
  end if;
  select string_agg(t.base::text, ';' order by t.base) into v from public.supplier_invoice_tax t
   where t.supplier_invoice_id = (select k.documento_id from public.conta_estimacion_erp10 k where k.company_id = emp and k.tipo = 'recibida' and k.numero = 1);
  if v is distinct from '-13.90;-0.88;45.06' then raise exception 'PRUEBA ALT8 · b: la del descuento no se ha corregido: %', v; end if;
  select string_agg(t.base::text, ';' order by t.base) into v from public.supplier_invoice_tax t
   where t.supplier_invoice_id = (select k.documento_id from public.conta_estimacion_erp10 k where k.company_id = emp and k.tipo = 'recibida' and k.numero = 8);
  if v is distinct from '0.88;13.90;45.06' then raise exception 'PRUEBA ALT8 · b: la casada se ha tocado: %', v; end if;
  select string_agg(t.base::text, ';' order by t.base) into v from public.supplier_invoice_tax t
   where t.supplier_invoice_id = (select k.documento_id from public.conta_estimacion_erp10 k where k.company_id = emp and k.tipo = 'recibida' and k.numero = 5);
  if v is distinct from '40.00;60.00' then raise exception 'PRUEBA ALT8 · b: la repartida a mano se ha tocado: %', v; end if;
  if (select si.withholding_amount from public.supplier_invoice si where si.id = (select k.documento_id from public.conta_estimacion_erp10 k where k.company_id = emp and k.tipo = 'recibida' and k.numero = 4)) is distinct from 0 then
    raise exception 'PRUEBA ALT8 · b: la retención sin cuota no se ha corregido.';
  end if;
  raise notice 'ALT8 · b · lo traído antes se corrige al volver a traer (2); la casada y la cambiada a mano, no ✓';
  -- ── c · Otra vez: nada ──
  g := public.conta_estimacion_traer_erp10(emp, d.recibidas, '[]'::jsonb, d.actividades, false, 'Prueba ALT8');
  if (g->'recibidas'->>'corregidas')::int <> 0 or (g->'recibidas'->>'nuevas')::int <> 0 or (select count(*) from public.supplier_invoice where company_id = emp) <> 8 then
    raise exception 'PRUEBA ALT8 · c: la tercera vez ha cambiado algo: %', g;
  end if;
end $$;
reset role;
do $$ begin
  if (select count(*) from public.conta_estimacion_erp10_tipo where company_id = 'c0e2a8a8-0000-4000-8000-0000000000e9') <> 8 then
    raise exception 'PRUEBA ALT8 · b: el TipoFactura no ha vuelto al volver a traer.';
  end if;
  raise notice 'PRUEBA ALT8: en verde (a, b y c).';
end $$;
rollback;
