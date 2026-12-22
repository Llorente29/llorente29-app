-- supabase/staging/sql/20261222_fyi2mg_lote_como_erp10_prueba.sql
--
-- SOLO STAGING. Prueba del LOTE22 (20261222T0900): ROLLBACK, en la gestoría de ejemplo del núcleo, como su usuario. Todo inventado (T11).
--   a. Dos recibidas de ERP10 iguales en todo (proveedor, n.º, total y FECHA) y su abono del mismo n.º: entran las tres y las que van
--      detrás; al volver a traer, nada nuevo.
--   b. La retención del 1 %: entra con el tipo de serie, no con el de OTRA empresa de la cuenta; la que se quedó sin ella (como antes del
--      LOTE22) la recupera al volver a traer, y se le quita el aviso; una con retención puesta a mano no se toca.
--   c. El grupo de gastos 30 (bien de inversión) entra.
--   d. Una factura igual, escrita a mano en Sumied (no nacida de ERP10), se sigue casando y no se duplica.
--   e. El cuadre: tras un «no se pudo» reciente, esa empresa no se reserva; pasados 25 minutos, sí.
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA LOTE22: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if strpos(pg_get_functiondef('public.conta_estimacion_traer_erp10(uuid,jsonb,jsonb,jsonb,boolean,text)'::regprocedure), 'LOTE22') = 0 then
    raise exception 'PRUEBA LOTE22 · 0: falta la 20261222T0900 delante.';
  end if;
end $$;
set local statement_timeout = '60s';

do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e2a8d8-0000-4000-8000-0000000022e9'; otra constant uuid := 'c0e2a8d8-0000-4000-8000-0000000022ea';
begin
  insert into public.company (id, account_id, legal_name, tax_id, tax_id_type, entity_kind, is_active)
  values (emp, a, 'AUTONOMO DE PRUEBA LOTE22', '00000000T', 'nif_es', 'self_employed', true),
         (otra, a, 'OTRA DE PRUEBA LOTE22', '00000001R', 'nif_es', 'self_employed', true);
  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (emp, a, 'directa_simplificada');
  insert into public.company_activity (id, account_id, company_id, kind, description, is_main, erp10_number, started_on, income_group, expense_group)
  values ('c0e2a8d8-0000-4000-8000-0000000022a1', a, emp, 'professional', 'ACTIVIDAD DE PRUEBA LOTE22', true, 1, '2030-01-01', '01', '14');
  -- El tipo del 1 % de la OTRA empresa: no vale para esta.
  insert into public.withholding_rate (is_system, account_id, company_id, code, name, rate, filed_in, valid_from) values (false, a, otra, 'propio_lote22', 'De la otra', 1, '111', '2030-01-01');
  -- d · una escrita a mano, ya en Sumied
  insert into public.supplier_invoice (account_id, company_id, invoice_number, invoice_date, issuer_tax_id, tax_base_total, tax_total, grand_total, status, doc_kind)
  values (a, emp, 'LOTE22-MANO', '2031-03-01', 'B00000441', 10, 2.1, 12.1, 'aprobada', 'invoice');
end $$;

create temporary table l22 as select
  ('[' ||
   '{"ejercicio":2031,"actividad":1,"numero":1,"fecha":"2031-08-04","proveedor":"PROVEEDOR DE PRUEBA LOTE22","nif":"B00000440","factura":"R-1","grupo":"14","tramos":[{"base":100,"pct":21,"cuota":21}],"recargo":0,"retencion":null,"total":121,"tipo_factura":1},' ||
   '{"ejercicio":2031,"actividad":1,"numero":2,"fecha":"2031-08-04","proveedor":"PROVEEDOR DE PRUEBA LOTE22","nif":"B00000440","factura":"R-1","grupo":"14","tramos":[{"base":100,"pct":21,"cuota":21}],"recargo":0,"retencion":null,"total":121,"tipo_factura":1},' ||
   '{"ejercicio":2031,"actividad":1,"numero":3,"fecha":"2031-08-04","proveedor":"PROVEEDOR DE PRUEBA LOTE22","nif":"B00000440","factura":"R-1","grupo":"14","tramos":[{"base":-100,"pct":21,"cuota":-21}],"recargo":0,"retencion":null,"total":-121,"tipo_factura":1},' ||
   '{"ejercicio":2031,"actividad":1,"numero":4,"fecha":"2031-08-05","proveedor":"TRANSPORTE DE PRUEBA LOTE22","nif":"B00000442","factura":"T-1","grupo":"14","tramos":[{"base":200,"pct":21,"cuota":42}],"recargo":0,"retencion":{"base":200,"pct":1,"cuota":2},"total":240,"tipo_factura":1},' ||
   '{"ejercicio":2031,"actividad":1,"numero":5,"fecha":"2031-08-06","proveedor":"TRANSPORTE DE PRUEBA LOTE22","nif":"B00000442","factura":"T-2","grupo":"14","tramos":[{"base":300,"pct":21,"cuota":63}],"recargo":0,"retencion":{"base":300,"pct":1,"cuota":3},"total":360,"tipo_factura":1},' ||
   '{"ejercicio":2031,"actividad":1,"numero":6,"fecha":"2031-08-07","proveedor":"MAQUINA DE PRUEBA LOTE22","nif":"B00000443","factura":"M-1","grupo":"30","tramos":[{"base":1000,"pct":21,"cuota":210}],"recargo":0,"retencion":null,"total":1210,"tipo_factura":6},' ||
   '{"ejercicio":2031,"actividad":1,"numero":7,"fecha":"2031-03-01","proveedor":"A MANO LOTE22","nif":"B00000441","factura":"LOTE22-MANO","grupo":"14","tramos":[{"base":10,"pct":21,"cuota":2.1}],"recargo":0,"retencion":null,"total":12.1,"tipo_factura":1}' ||
   ']')::jsonb recibidas,
  '[{"numero":1,"actividad_id":"c0e2a8d8-0000-4000-8000-0000000022a1"}]'::jsonb actividades;
grant select on l22 to authenticated;

select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare emp constant uuid := 'c0e2a8d8-0000-4000-8000-0000000022e9'; g jsonb; d l22;
begin
  select * into d from l22;
  g := public.conta_estimacion_traer_erp10(emp, d.recibidas, '[]'::jsonb, d.actividades, false, 'Prueba LOTE22');
  if (g->'recibidas'->>'nuevas')::int <> 6 or (g->'recibidas'->>'casadas')::int <> 1 then raise exception 'PRUEBA LOTE22 · a, c, d: debían entrar 6 nuevas y casarse 1: %', g; end if;
  if (select count(distinct documento_id) from public.conta_estimacion_erp10 where company_id = emp and numero in (1, 2, 3)) <> 3 then raise exception 'PRUEBA LOTE22 · a: las tres claves no tienen cada una su recibida.'; end if;
  g := public.conta_estimacion_traer_erp10(emp, d.recibidas, '[]'::jsonb, d.actividades, false, 'Prueba LOTE22');
  if (g->'recibidas'->>'nuevas')::int <> 0 or (g->'recibidas'->>'corregidas')::int <> 0 then raise exception 'PRUEBA LOTE22 · a: la segunda vez no debía cambiar nada: %', g; end if;
end $$;
reset role;

do $$
declare emp constant uuid := 'c0e2a8d8-0000-4000-8000-0000000022e9'; i public.supplier_invoice; w public.withholding_rate;
begin
  -- b · con el tipo de serie
  select s.* into i from public.supplier_invoice s join public.conta_estimacion_erp10 k on k.documento_id = s.id where k.company_id = emp and k.numero = 4;
  select * into w from public.withholding_rate where id = i.withholding_rate_id;
  if w.code is distinct from 'modulos' or i.withholding_amount <> 2 or i.needs_review then raise exception 'PRUEBA LOTE22 · b: la 4 no lleva el 1 %% de serie (% %).', w.code, i.withholding_amount; end if;
  -- La 5, como la dejó la traída de antes: sin retención y con su aviso. La 4, con otra puesta a mano.
  update public.supplier_invoice s set withholding_rate_id = null, withholding_amount = null, needs_review = true,
         notes = s.notes || ' Trae una retención de 3.00 € que no tiene tipo en Sumied: mírala.'
    from public.conta_estimacion_erp10 k where k.documento_id = s.id and k.company_id = emp and k.numero = 5;
  update public.supplier_invoice set withholding_amount = 1.99 where id = i.id;
end $$;

select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare emp constant uuid := 'c0e2a8d8-0000-4000-8000-0000000022e9'; g jsonb; d l22; i public.supplier_invoice;
begin
  select * into d from l22;
  g := public.conta_estimacion_traer_erp10(emp, d.recibidas, '[]'::jsonb, d.actividades, false, 'Prueba LOTE22');
  if (g->'recibidas'->>'corregidas')::int <> 1 then raise exception 'PRUEBA LOTE22 · b: debía corregir solo la 5: %', g; end if;
  select s.* into i from public.supplier_invoice s join public.conta_estimacion_erp10 k on k.documento_id = s.id where k.company_id = emp and k.numero = 5;
  if i.withholding_amount is distinct from 3 or i.withholding_rate_id is null or i.needs_review or i.notes like '%mírala%' then raise exception 'PRUEBA LOTE22 · b: la 5 no ha recuperado su retención (% % %).', i.withholding_amount, i.needs_review, i.notes; end if;
  select s.* into i from public.supplier_invoice s join public.conta_estimacion_erp10 k on k.documento_id = s.id where k.company_id = emp and k.numero = 4;
  if i.withholding_amount <> 1.99 then raise exception 'PRUEBA LOTE22 · b: ha tocado una retención puesta a mano.'; end if;
  raise notice 'LOTE22 · a, b, c y d ✓';
end $$;
reset role;

-- e · el cuadre espera 25 minutos tras un «no se pudo»
do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e2a8d8-0000-4000-8000-0000000022e9'; r jsonb; v_noche constant date := date '2031-12-01'; n int := 0; v_sale boolean := false;
begin
  insert into public.conta_erp10_salida_empresa (company_id, account_id, encendida, codigo_erp10, largo_subcuenta, desde) values (emp, a, true, '9922', 8, date '2031-01-01');
  if not exists (select 1 from public.conta_erp10_cuadre_por_cuadrar(v_noche) p where p.company_id = emp) then raise notice 'LOTE22 · e: la cuenta de prueba no sale a ERP10 en esta base; no se prueba el reparto.'; return; end if;
  insert into public.conta_erp10_cuadre (account_id, company_id, noche, origen, estado, motivo, intento, empezado_en, terminado_en)
  values (a, emp, v_noche, 'noche', 'no_se_pudo', 'prueba', 1, now() - interval '5 minutes', now() - interval '4 minutes');
  loop
    r := public.conta_erp10_cuadre_reservar(v_noche); exit when r is null; n := n + 1; if n > 500 then raise exception 'PRUEBA LOTE22 · e: no acaba.'; end if;
    if r->>'company_id' = emp::text then raise exception 'PRUEBA LOTE22 · e: la ha reservado a los 4 minutos.'; end if;
  end loop;
  update public.conta_erp10_cuadre set terminado_en = now() - interval '26 minutes' where company_id = emp and noche = v_noche;
  r := public.conta_erp10_cuadre_reservar(v_noche);
  if r->>'company_id' is distinct from emp::text or (r->>'intento')::int <> 2 then raise exception 'PRUEBA LOTE22 · e: a los 26 minutos debía reservarla en su intento 2: %', r; end if;
  raise notice 'LOTE22 · e ✓';
end $$;
do $$ begin raise notice 'PRUEBA LOTE22: en verde.'; end $$;
rollback;
