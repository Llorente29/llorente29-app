-- supabase/staging/sql/20261220_vu0t25_alt8d_casar_por_fecha_prueba.sql
--
-- SOLO STAGING. Prueba del ALT8d (20261220T1100): ROLLBACK, en la gestoría de ejemplo del núcleo, como su usuario. Todo inventado (T11).
-- Dos recibidas del mismo proveedor, mismo n.º de factura y mismo total, de fechas distintas (como las del 78):
--   a. Traer las dos: entran las dos (antes, la segunda se casaba con la primera).
--   b. El estado que dejó el fallo (la segunda sin crear, su fila 'ya_guardada' en la primera): al volver a traer, se crea y su fila
--      pasa a 'nueva'; la primera no se toca.
--   c. Una tercera vez: nada nuevo, las dos ya están.
--   d. Una ya en Sumied de un PDF (no creada por la traída) sigue casándose, y la de la misma fecha va primero.
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA ALT8d: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if strpos(pg_get_functiondef('public.conta_estimacion_traer_erp10(uuid,jsonb,jsonb,jsonb,boolean,text)'::regprocedure), 'ALT8d') = 0 then
    raise exception 'PRUEBA ALT8d · 0: falta la 20261220T1100 delante.';
  end if;
end $$;
set local statement_timeout = '60s';

do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e2a8d8-0000-4000-8000-0000000000e9'; v_inv uuid;
begin
  insert into public.company (id, account_id, legal_name, tax_id, tax_id_type, entity_kind, is_active)
  values (emp, a, 'AUTONOMO DE PRUEBA ALT8D', '00000000T', 'nif_es', 'self_employed', true);
  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (emp, a, 'directa_simplificada');
  insert into public.company_activity (id, account_id, company_id, kind, description, is_main, erp10_number, started_on, income_group, expense_group)
  values ('c0e2a8d8-0000-4000-8000-0000000000a1', a, emp, 'professional', 'ACTIVIDAD DE PRUEBA ALT8D', true, 1, '2030-01-01', '01', '14');
  -- d · una de un PDF, de otro proveedor y n.º, ya en Sumied
  insert into public.supplier_invoice (account_id, company_id, invoice_number, invoice_date, issuer_tax_id, tax_base_total, tax_total, grand_total, status, doc_kind)
  values (a, emp, 'ALT8D-PDF', '2031-03-01', 'B00000441', 10, 2.1, 12.1, 'aprobada', 'invoice');
end $$;

create temporary table alt8d_datos as select
  ('[' ||
   '{"ejercicio":2031,"actividad":1,"numero":200,"fecha":"2031-08-04","proveedor":"PROVEEDOR DE PRUEBA ALT8D","nif":"B00000440","factura":"2031","grupo":"14","tramos":[{"base":41.28,"pct":21,"cuota":8.67}],"recargo":0,"retencion":null,"total":49.95},' ||
   '{"ejercicio":2031,"actividad":1,"numero":251,"fecha":"2031-09-04","proveedor":"PROVEEDOR DE PRUEBA ALT8D","nif":"B00000440","factura":"2031","grupo":"14","tramos":[{"base":41.28,"pct":21,"cuota":8.67}],"recargo":0,"retencion":null,"total":49.95},' ||
   '{"ejercicio":2031,"actividad":1,"numero":252,"fecha":"2031-03-01","proveedor":"OTRO PROVEEDOR ALT8D","nif":"B00000441","factura":"ALT8D-PDF","grupo":"14","tramos":[{"base":10,"pct":21,"cuota":2.1}],"recargo":0,"retencion":null,"total":12.1}' ||
   ']')::jsonb recibidas,
  '[{"numero":1,"actividad_id":"c0e2a8d8-0000-4000-8000-0000000000a1"}]'::jsonb actividades;
grant select on alt8d_datos to authenticated;

select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;

do $$
declare emp constant uuid := 'c0e2a8d8-0000-4000-8000-0000000000e9'; g jsonb; d alt8d_datos; v1 uuid; v2 uuid; n int;
begin
  select * into d from alt8d_datos;
  -- a
  g := public.conta_estimacion_traer_erp10(emp, d.recibidas, '[]'::jsonb, d.actividades, false, 'Prueba ALT8d');
  if (g->'recibidas'->>'nuevas')::int <> 2 or (g->'recibidas'->>'casadas')::int <> 1 then raise exception 'PRUEBA ALT8d · a: debían entrar 2 nuevas y casarse 1: %', g; end if;
  select documento_id into v1 from public.conta_estimacion_erp10 where company_id = emp and numero = 200;
  select documento_id into v2 from public.conta_estimacion_erp10 where company_id = emp and numero = 251;
  if v1 is null or v2 is null or v1 = v2 then raise exception 'PRUEBA ALT8d · a: las dos claves comparten recibida (%, %).', v1, v2; end if;
  -- c · otra vez
  g := public.conta_estimacion_traer_erp10(emp, d.recibidas, '[]'::jsonb, d.actividades, false, 'Prueba ALT8d');
  if (g->'recibidas'->>'nuevas')::int <> 0 or (g->'recibidas'->>'ya')::int + (g->'recibidas'->>'casadas')::int <> 3 then raise exception 'PRUEBA ALT8d · c: nada nuevo: %', g; end if;
  raise notice 'ALT8d · a y c ✓';
end $$;

reset role;
-- b · el estado que dejó el fallo: la 251 sin crear y su fila apuntando a la de la 200
do $$
declare emp constant uuid := 'c0e2a8d8-0000-4000-8000-0000000000e9'; v1 uuid; v2 uuid;
begin
  select documento_id into v1 from public.conta_estimacion_erp10 where company_id = emp and numero = 200;
  select documento_id into v2 from public.conta_estimacion_erp10 where company_id = emp and numero = 251;
  delete from public.conta_estimacion_erp10 where company_id = emp and numero = 251;
  delete from public.conta_estimacion_grupo where documento_id = v2;
  delete from public.supplier_invoice_tax where supplier_invoice_id = v2;
  delete from public.supplier_invoice where id = v2;
  -- y un PDF de esa segunda ya en Sumied (b2): la 251 debe casarse con él sin chocar con la fila equivocada
  insert into public.supplier_invoice (account_id, company_id, invoice_number, invoice_date, issuer_tax_id, tax_base_total, tax_total, grand_total, status, doc_kind, not_duplicate_confirmed_at)
  select account_id, company_id, '2031', date '2031-09-04', 'B00000440', 41.28, 8.67, 49.95, 'aprobada', 'invoice', now() from public.supplier_invoice where id = v1;
  insert into public.conta_estimacion_erp10 (account_id, company_id, tipo, ejercicio, actividad, numero, documento_id, como, traida_por_nombre)
  select account_id, company_id, tipo, ejercicio, actividad, 251, v1, 'ya_guardada', 'fallo' from public.conta_estimacion_erp10 where company_id = emp and numero = 200;
end $$;
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare emp constant uuid := 'c0e2a8d8-0000-4000-8000-0000000000e9'; g jsonb; d alt8d_datos; v1 uuid; v2 uuid; c text;
begin
  select * into d from alt8d_datos;
  g := public.conta_estimacion_traer_erp10(emp, d.recibidas, '[]'::jsonb, d.actividades, false, 'Prueba ALT8d');
  if (g->'recibidas'->>'nuevas')::int + (g->'recibidas'->>'casadas')::int < 1 then raise exception 'PRUEBA ALT8d · b: debía crear o casar la 251: %', g; end if;
  select documento_id into v1 from public.conta_estimacion_erp10 where company_id = emp and numero = 200;
  select documento_id, como into v2, c from public.conta_estimacion_erp10 where company_id = emp and numero = 251;
  if v1 = v2 then raise exception 'PRUEBA ALT8d · b: 251 sigue en la de la 200 (%).', c; end if;
  if (select invoice_date from public.supplier_invoice where id = v2) <> date '2031-09-04' or (select invoice_date from public.supplier_invoice where id = v1) <> date '2031-08-04' then
    raise exception 'PRUEBA ALT8d · b: las fechas no son las de ERP10.'; end if;
  raise notice 'ALT8d · b ✓';
  raise notice 'PRUEBA ALT8d: en verde (a, b, c).';
end $$;
rollback;
