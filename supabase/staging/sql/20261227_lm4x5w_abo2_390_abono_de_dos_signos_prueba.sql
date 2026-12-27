-- supabase/staging/sql/20261227_lm4x5w_abo2_390_abono_de_dos_signos_prueba.sql
--
-- SOLO STAGING. Prueba del ABO2 (20261227T0330_lm4x5w_abo2_390_abono_de_dos_signos), que el ensayo de staging pone delante en la misma sesión.
-- Todo en una transacción con ROLLBACK. En la gestoría de ejemplo del núcleo, como su usuario. Todo inventado (T11). Por su camino («Traer de ERP10»):
--   a. En el 390, cada abono resta lo mismo que en el 303, documento a documento: con tramos de los dos signos, con un descuento al 0 %, con dos
--      tipos, y el leído del PDF (que ya viene en negativo). La factura corriente no cambia.
--   b. Los tramos del abono de dos signos: uno resta y el otro suma.
--   c. Lo deducido por esos documentos en el 390 es lo del 303.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA ABO2: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if strpos(pg_get_functiondef('public._conta_390_lineas(uuid,integer,jsonb,boolean,jsonb)'::regprocedure), 'ABO2') = 0 then
    raise exception 'PRUEBA ABO2 · 0: falta la 20261227T0330 delante.';
  end if;
end $$;
set local statement_timeout = '60s';

do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e2ab02-0000-4000-8000-0000000000e9'; v_pdf uuid;
begin
  insert into public.company (id, account_id, legal_name, tax_id, tax_id_type, entity_kind, is_active)
  values (emp, a, 'AUTONOMO DE PRUEBA ABO2', '00000000T', 'nif_es', 'self_employed', true);
  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (emp, a, 'directa_simplificada');
  insert into public.company_activity (id, account_id, company_id, kind, description, is_main, erp10_number, started_on, income_group, expense_group)
  values ('c0e2ab02-0000-4000-8000-0000000000a1', a, emp, 'professional', 'ACTIVIDAD DE PRUEBA ABO2', true, 1, '2030-01-01', '01', '18');
  -- El leído del PDF: ya en negativo, también con un tramo del otro signo.
  insert into public.supplier_invoice (account_id, company_id, invoice_number, invoice_date, issuer_tax_id, tax_base_total, tax_total, grand_total, status, doc_kind)
  values (a, emp, 'ABO2-PDF', '2031-02-08', 'B00000441', -25, -5.25, -30.25, 'aprobada', 'credit_note') returning id into v_pdf;
  insert into public.supplier_invoice_tax (account_id, supplier_invoice_id, vat_pct, base, vat_amount, surcharge_amount, import_position)
  values (a, v_pdf, 21, -30, -6.30, 0, 1), (a, v_pdf, 21, 5, 1.05, 0, 2);
  insert into public.conta_estimacion_grupo (account_id, company_id, documento, documento_id, grupo) values (a, emp, 'recibida', v_pdf, '18');
  delete from public.conta_estimacion_llegada l where l.account_id = a and l.documento_id = v_pdf;   -- por su fecha, no por el día de hoy
end $$;

create function pg_temp.doc(p_num int, p_factura text, p_total numeric, p_tramos jsonb) returns jsonb language sql as $f$
  select jsonb_build_object('ejercicio', 2031, 'actividad', 1, 'numero', p_num, 'fecha', '2031-02-' || lpad(p_num::text, 2, '0'), 'proveedor', 'PROVEEDOR DE PRUEBA ABO2',
    'nif', 'B00000441', 'factura', p_factura, 'grupo', '18', 'tramos', p_tramos, 'recargo', 0, 'retencion', null, 'total', p_total, 'pagada', null, 'importe_pagado', null,
    'tipo_factura', 1, 'recargo_eq', false, 'gasto', null) $f$;
create temporary table abo2_datos as select jsonb_build_array(
  pg_temp.doc(1, 'ABO2-1', 121,     '[{"base":100,"pct":21,"cuota":21}]'),                                               -- corriente
  pg_temp.doc(2, 'ABO2-2', -12.20,  '[{"base":71.20,"pct":21,"cuota":14.95},{"base":-81.28,"pct":21,"cuota":-17.07}]'),   -- de los dos signos
  pg_temp.doc(3, 'ABO2-3', -447.35, '[{"base":1.65,"pct":0,"cuota":0},{"base":-371.07,"pct":21,"cuota":-77.93}]'),        -- con un descuento al 0 %
  pg_temp.doc(4, 'ABO2-4', -34.10,  '[{"base":-10,"pct":21,"cuota":-2.10},{"base":-20,"pct":10,"cuota":-2}]')) recibidas; -- de dos tipos
grant select on abo2_datos to authenticated;

select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare g jsonb;
begin
  g := public.conta_estimacion_traer_erp10('c0e2ab02-0000-4000-8000-0000000000e9', (select recibidas from abo2_datos), '[]'::jsonb,
         '[{"numero":1,"actividad_id":"c0e2ab02-0000-4000-8000-0000000000a1"}]'::jsonb, false, 'Prueba ABO2');
  if (g->'recibidas'->>'nuevas')::int <> 4 then raise exception 'PRUEBA ABO2 · a: no han entrado las 4: %', g; end if;
end $$;
reset role;

do $$
declare emp constant uuid := 'c0e2ab02-0000-4000-8000-0000000000e9'; v text; n int;
begin
  -- Se guardan como en producción: el abono traído, en positivo y con sus tramos de los dos signos.
  select string_agg(t.base::numeric(14,2)::text, ';' order by t.base) into v from public.supplier_invoice s join public.supplier_invoice_tax t on t.supplier_invoice_id = s.id
   where s.company_id = emp and s.invoice_number = 'ABO2-2' and s.doc_kind = 'credit_note' and s.grand_total = 12.20;
  if v is distinct from '-71.20;81.28' then raise exception 'PRUEBA ABO2 · 0: el abono no se guarda como en producción: %', v; end if;

  create temporary table abo2_390 on commit drop as select s.invoice_number num, l.* from public._conta_390_lineas(emp, 2031, null, false, null) l join public.supplier_invoice s on s.id = l.doc;
  -- ── a y c · documento a documento, lo del 303 ──
  select count(*), string_agg(x.num || ' 303 ' || coalesce(x.b3::text, '-') || '/' || coalesce(x.c3::text, '-') || '/' || coalesce(x.d3::text, '-')
                                    || ' · 390 ' || coalesce(x.b9::text, '-') || '/' || coalesce(x.c9::text, '-') || '/' || coalesce(x.d9::text, '-'), '; ' order by x.num)
           filter (where (x.b3, x.c3, x.d3) is distinct from (x.b9, x.c9, x.d9)) into n, v
    from (select coalesce(p.num, q.num) num, p.b3, p.c3, p.d3, q.b9, q.c9, q.d9
            from (select ap.number num, sum(ap.tax_base)::numeric(14,2) b3, sum(ap.tax_amount)::numeric(14,2) c3, sum(ap.deductible_amount)::numeric(14,2) d3
                    from public.conta_impuesto_303_apuntes(emp, 2031, '1T') ap group by 1) p
            full join (select num, sum(base) filter (where pct <> 0)::numeric(14,2) b9, sum(cuota)::numeric(14,2) c9, sum(ded)::numeric(14,2) d9 from abo2_390 group by 1) q on q.num = p.num) x;
  if n <> 5 or v is not null then raise exception 'PRUEBA ABO2 · a: el 390 no resta lo mismo que el 303 (% documentos): %', n, v; end if;
  raise notice 'ABO2 · a y c · cada abono resta en el 390 lo mismo que en el 303 ✓';
  -- ── b · los tramos ──
  select string_agg(num || '|' || pct::numeric(5,2) || '|' || base::numeric(14,2) || '|' || cuota::numeric(14,2) || '|' || ded::numeric(14,2), ';' order by num, pct, base) into v from abo2_390;
  if v is distinct from 'ABO2-1|21.00|100.00|21.00|21.00;ABO2-2|21.00|-81.28|-17.07|-17.07;ABO2-2|21.00|71.20|14.95|14.95;ABO2-3|0.00|1.65|0.00|0.00;ABO2-3|21.00|-371.07|-77.93|-77.93;'
                      || 'ABO2-4|10.00|-20.00|-2.00|-2.00;ABO2-4|21.00|-10.00|-2.10|-2.10;ABO2-PDF|21.00|-30.00|-6.30|-6.30;ABO2-PDF|21.00|5.00|1.05|1.05' then
    raise exception 'PRUEBA ABO2 · b: los tramos del 390: %', v; end if;
  raise notice 'ABO2 · b · los tramos, con su signo ✓';
  raise notice 'PRUEBA ABO2: en verde (a a c).';
end $$;
rollback;
