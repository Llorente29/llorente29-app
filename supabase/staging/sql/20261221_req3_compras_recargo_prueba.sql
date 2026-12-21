-- supabase/staging/sql/20261221_req3_compras_recargo_prueba.sql
--
-- SOLO STAGING. Prueba del REQ3 (20261221T1000_865hoe_req3_compras_recargo), que el ensayo de staging pone delante en la misma sesión.
-- Todo en una transacción con ROLLBACK: staging no cambia. En la gestoría de ejemplo del núcleo, como su usuario. Todo inventado (T11).
-- Por su camino («Traer de ERP10» y el 303 del trimestre):
--   a. Traer tres recibidas de un minorista: una con la marca y SIN cuota de recargo (100,00 + 21,00; ERP10 lleva al gasto 121,00),
--      otra con la marca y con recargo (200,00 + 42,00 + 10,40; gasto 252,40) y una corriente (50,00 + 10,50; gasto, la base). Quedan su
--      marca y su gasto; conta_estimacion_gasto_erp10 da las dos marcadas con su gasto, y no la corriente.
--   b. El 303 del 1T desde el libro: solo la corriente se deduce ([28] 50,00, [29] 10,50); las marcadas, sin casillas y sin frenar.
--   c. Volver a traer con la marca quitada a la primera: se corrige la marca (y su gasto); el 303 la deduce.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA REQ3: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if strpos(pg_get_functiondef('public.conta_estimacion_traer_erp10(uuid,jsonb,jsonb,jsonb,boolean,text)'::regprocedure), 'REQ3') = 0
     or strpos(pg_get_functiondef('public.conta_impuesto_303_apuntes(uuid,integer,text)'::regprocedure), 'REQ3') = 0
     or strpos(pg_get_functiondef('public.conta_impuesto_303_cajas(public.vat_book_entry)'::regprocedure), 'REQ3') = 0
     or to_regprocedure('public.conta_estimacion_gasto_erp10(uuid)') is null then
    raise exception 'PRUEBA REQ3 · 0: falta la 20261221T1000 delante.';
  end if;
end $$;
set local statement_timeout = '60s';

do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e2a3a3-0000-4000-8000-0000000000e9';
begin
  insert into public.company (id, account_id, legal_name, tax_id, tax_id_type, entity_kind, is_active)
  values (emp, a, 'MINORISTA DE PRUEBA REQ3', '00000000T', 'nif_es', 'self_employed', true);
  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (emp, a, 'directa_simplificada');
  insert into public.company_activity (id, account_id, company_id, kind, description, is_main, erp10_number, started_on, income_group, expense_group)
  values ('c0e2a3a3-0000-4000-8000-0000000000a1', a, emp, 'professional', 'COMERCIO MENOR DE PRUEBA REQ3', true, 1, '2030-01-01', '01', '01');
end $$;

create temporary table req3_datos as select
  ('[' ||
   '{"ejercicio":2031,"actividad":1,"numero":1,"fecha":"2031-02-01","proveedor":"MAYORISTA DE PRUEBA REQ3","nif":"B00000431","factura":"REQ3-1","grupo":"01","tramos":[{"base":100,"pct":21,"cuota":21}],"recargo":0,"retencion":null,"total":121,"pagada":null,"importe_pagado":null,"tipo_factura":1,"recargo_eq":true,"gasto":121},' ||
   '{"ejercicio":2031,"actividad":1,"numero":2,"fecha":"2031-02-02","proveedor":"MAYORISTA DE PRUEBA REQ3","nif":"B00000431","factura":"REQ3-2","grupo":"01","tramos":[{"base":200,"pct":21,"cuota":42}],"recargo":10.4,"retencion":null,"total":252.4,"pagada":null,"importe_pagado":null,"tipo_factura":1,"recargo_eq":true,"gasto":252.4},' ||
   '{"ejercicio":2031,"actividad":1,"numero":3,"fecha":"2031-02-03","proveedor":"PROVEEDOR DE PRUEBA REQ3","nif":"B00000432","factura":"REQ3-3","grupo":"01","tramos":[{"base":50,"pct":21,"cuota":10.5}],"recargo":0,"retencion":null,"total":60.5,"pagada":null,"importe_pagado":null,"tipo_factura":1,"recargo_eq":false,"gasto":null}' ||
   ']')::jsonb recibidas,
  '[{"numero":1,"actividad_id":"c0e2a3a3-0000-4000-8000-0000000000a1"}]'::jsonb actividades;
grant select on req3_datos to authenticated;

select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;

do $$
declare emp constant uuid := 'c0e2a3a3-0000-4000-8000-0000000000e9'; g jsonb; d req3_datos; v text; x jsonb; n int;
begin
  select * into d from req3_datos;
  -- ── a · Traer ──
  g := public.conta_estimacion_traer_erp10(emp, d.recibidas, '[]'::jsonb, d.actividades, false, 'Prueba REQ3');
  if (g->'recibidas'->>'nuevas')::int <> 3 then raise exception 'PRUEBA REQ3 · a: no han entrado 3 nuevas: %', g; end if;
  select string_agg(si.invoice_number || '|' || q.recargo_eq || '|' || coalesce(q.gasto::numeric(14,2)::text, '-'), ';' order by si.invoice_number) into v
    from public.conta_estimacion_gasto_erp10(emp) q join public.supplier_invoice si on si.id = q.documento_id;
  if v is distinct from 'REQ3-1|true|121.00;REQ3-2|true|252.40' then raise exception 'PRUEBA REQ3 · a: la marca y el gasto leídos: %', v; end if;
  raise notice 'REQ3 · a · traídas con su marca y su gasto ✓';
  -- ── b · El 303 del 1T ──
  x := public.conta_impuesto_303_desde_libro(emp, 2031, '1T');
  if x -> 'casillas' is distinct from '{"28": 50.00, "29": 10.50}'::jsonb then raise exception 'PRUEBA REQ3 · b: las casillas del 1T: %', x -> 'casillas'; end if;
  if x -> 'no_sabe' <> '{}'::jsonb then raise exception 'PRUEBA REQ3 · b: no debería quedar nada sin casilla: %', x -> 'no_sabe'; end if;
  select count(*) into n from public.conta_impuesto_303_apuntes(emp, 2031, '1T') ap where ap.deduction_reason = 'recargo_equivalencia';
  if n <> 2 then raise exception 'PRUEBA REQ3 · b: % apuntes con el motivo (y eran 2).', n; end if;
  -- Revisión Opus: el motivo no se come las claves que le siguen (investment_good sigue puesto en todas).
  select count(*) into n from public.conta_impuesto_303_apuntes(emp, 2031, '1T') ap where ap.investment_good is null or ap.source_type is null;
  if n <> 0 then raise exception 'PRUEBA REQ3 · b: % apuntes sin investment_good o sin source_type.', n; end if;
  raise notice 'REQ3 · b · las marcadas no se deducen; la corriente sí ✓';
  -- ── c · Volver a traer con la marca quitada a la primera ──
  g := public.conta_estimacion_traer_erp10(emp, jsonb_set(jsonb_set(d.recibidas, '{0,recargo_eq}', 'false'), '{0,gasto}', 'null'), '[]'::jsonb, d.actividades, false, 'Prueba REQ3');
  if (g->'recibidas'->>'nuevas')::int <> 0 then raise exception 'PRUEBA REQ3 · c: ha entrado otra vez: %', g; end if;
  select string_agg(si.invoice_number, ';' order by si.invoice_number) into v from public.conta_estimacion_gasto_erp10(emp) q join public.supplier_invoice si on si.id = q.documento_id;
  if v is distinct from 'REQ3-2' then raise exception 'PRUEBA REQ3 · c: la marca no se ha corregido: %', v; end if;
  x := public.conta_impuesto_303_desde_libro(emp, 2031, '1T');
  if x -> 'casillas' is distinct from '{"28": 150.00, "29": 31.50}'::jsonb then raise exception 'PRUEBA REQ3 · c: las casillas del 1T: %', x -> 'casillas'; end if;
  raise notice 'REQ3 · c · volver a traer corrige la marca ✓';
end $$;
reset role;
do $$ begin
  raise notice 'PRUEBA REQ3: en verde (a, b y c).';
end $$;
rollback;
