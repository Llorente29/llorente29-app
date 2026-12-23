-- supabase/staging/sql/20261223_caj1_proveedor_en_caja_prueba.sql
--
-- SOLO STAGING. Prueba del CAJ1 (20261223T0010_qmbbje_caj1_proveedor_en_caja), que el ensayo de staging pone delante en la misma sesión.
-- Todo en una transacción con ROLLBACK: staging no cambia. En la gestoría de ejemplo del núcleo. Todo inventado (T11).
-- El año 2031 de un autónomo que recibe facturas de un proveedor en criterio de caja (conta_estimacion_traer_erp10,
-- conta_impuesto_303_apuntes, conta_impuesto_303_calcular, conta_impuesto_303_desde_libro, _conta_303_libro_por_casilla,
-- _conta_390_lineas, conta_impuesto_390_casillas y tax_return_check):
--   A 1T 100,00 + 21,00 (marcada; pagada el 10/05)      B 1T 200,00 + 42,00 y 50,00 + 5,00 (marcada; sin pagar)
--   C 1T 300,00 + 63,00 (de otro, sin marca)            D 4T 100,00 + 21,00 (marcada; sin pagar)
--   a. la marca entra; 1T: [28] 300 y [29] 63 (solo C), [74] 350 y [75] 68; 2T: A, al pagarla; B y D, el 31/12/2032;
--   b. lo comprobado: lo que había por deducir = lo que se deduce + lo que queda;
--   c. B pagada a medias no se deduce; entera, en su trimestre; un bien de inversión, a la [30]/[31];
--   d. el libro del apunte no cambia (347): su base y su cuota siguen en su fecha;
--   e. el 390: lo deducido, igual que la suma de los 303, y la [656]/[657];
--   f. con un trimestre presentado con la [74], el pago puesto después se regulariza; con el año cerrado, pasa al siguiente y no dos veces;
--   g. un trimestre presentado sin la [74] se queda por fecha de factura; 2025, también;
--   j. factura a factura: ni dos veces ni antes de tiempo cuando la marca o el pago cambian después de presentar; por meses; y 2026;
--   h. con prorrata a la vez, el 303 se para y lo dice; quitar la marca en ERP10 la quita aquí;
--   k. con una factura normal de 1.000 + 210 en cada trimestre, para que ninguno salga vacío: la que llega tarde, cambia de marca, se
--      descarta y se vuelve a traer, o cuyo trimestre se presenta desordenado o fuera de Sumied. Los 303 presentados suman lo del 390;
--   i. como usuario: las funciones de dentro no se llaman desde fuera, y quien no debe no mira.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CAJ1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if strpos(pg_get_functiondef('public.conta_impuesto_303_apuntes(uuid,integer,text)'::regprocedure), 'CAJ1') = 0
     or strpos(pg_get_functiondef('public.conta_impuesto_390_casillas(uuid,integer,jsonb,boolean,jsonb)'::regprocedure), 'CAJ1') = 0
     or to_regprocedure('public.conta_impuesto_303_caja(uuid,integer,text)') is null then
    raise exception 'PRUEBA CAJ1 · 0: falta la 20261223T0010 delante.';
  end if;
end $$;
set local statement_timeout = '120s';

create function pg_temp.casillas(p_y int, p_p text) returns text language sql as $$
  select coalesce(string_agg(k || '=' || (x ->> k)::numeric(12,2), ' ' order by k::int), '')
    from (select public.conta_impuesto_303_desde_libro('c0e20000-0000-4000-8000-0000000000e3', p_y, p_p) -> 'casillas' as x) q, jsonb_object_keys(x) k
   where k in ('28', '29', '30', '31', '74', '75') and (x ->> k)::numeric <> 0
$$;
create function pg_temp.espera(p_que text, p_hay text, p_esperado text) returns void language plpgsql as $$
begin
  if p_hay is distinct from p_esperado then raise exception 'PRUEBA CAJ1 · %: sale «%» y se esperaba «%».', p_que, p_hay, p_esperado; end if;
end $$;
create function pg_temp.r(p_ej int, p_n int, p_fecha text, p_nif text, p_fac text, p_tramos jsonb, p_pagada text, p_caja boolean) returns jsonb language sql as $$
  select jsonb_build_object('ejercicio', p_ej, 'actividad', 9, 'numero', p_n, 'fecha', p_fecha, 'proveedor', 'PROVEEDOR DE PRUEBA ' || p_nif, 'nif', p_nif, 'factura', p_fac,
    'grupo', '01', 'tramos', p_tramos, 'recargo', 0, 'retencion', null,
    'total', (select sum((t->>'base')::numeric + (t->>'cuota')::numeric) from jsonb_array_elements(p_tramos) t), 'pagada', p_pagada, 'importe_pagado', null,
    'tipo_factura', 1, 'recargo_eq', false, 'gasto', null, 'prorrata', false, 'criterio_caja', p_caja)
$$;
create function pg_temp.presenta(p_emp uuid, p_y int, p_per text[]) returns void language plpgsql as $$
declare p text; v_id uuid;
begin
  foreach p in array p_per loop
    v_id := (public.conta_impuesto_303_calcular(p_emp, p_y, p) ->> 'declaracion')::uuid;
    -- lo que quedó por compensar de antes, a mano: sin eso no hay resultado ni casillas
    insert into public.tax_return_box (tax_return_id, account_id, company_id, box, value, origin, manual_reason)
    select v_id, t.account_id, p_emp, '110', 0, 'manual', 'Prueba CAJ1' from public.tax_return t where t.id = v_id on conflict (tax_return_id, box) do nothing;
    perform public.conta_impuesto_303_calcular(p_emp, p_y, p);
    update public.tax_return set status = 'filed', filed_at = now(), filed_via = 'outside', aeat_csv = 'CAJ1PRUEBA' || p_y || p where id = v_id;
  end loop;
end $$;

do $$
declare
  a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
  act constant uuid := 'c0e2b1b1-0000-4000-8000-0000000000c1';
  acts constant jsonb := '[{"numero":9,"actividad_id":"c0e2b1b1-0000-4000-8000-0000000000c1"}]';
  t21 constant jsonb := '[{"base":100,"pct":21,"cuota":21}]';
  rec jsonb; x jsonb; y jsonb; v text; v_ret uuid; v_a uuid; v_b uuid; v_d uuid; v_p text;
begin
  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (emp, a, 'directa_simplificada')
  on conflict (company_id) do update set tax_regime = 'directa_simplificada';
  update public.company_tax_profile set vat_prorata = false, vat_prorata_pct = null where company_id = emp;
  delete from public.tax_return where company_id = emp and form_code in ('303', '390') and fiscal_year in (2025, 2031, 2032);
  insert into public.tax_holiday_year (year, scope, source_key, provisional_reason)
  select 2031 + d, s, 'boe-fiestas-laborales-2026', 'prueba' from unnest(array['ES', 'ES-MD']) s, generate_series(0, 2) d on conflict do nothing;
  insert into public.company_activity (id, account_id, company_id, kind, description, is_main, erp10_number, started_on, income_group, expense_group)
  values (act, a, emp, 'professional', 'ACTIVIDAD DE PRUEBA CAJ1', false, 9, '2024-01-01', '01', '01');
  perform set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);

  -- ── a · La marca y sus casillas ──
  rec := jsonb_build_array(
    pg_temp.r(2031, 9401, '2031-02-01', 'B00000431', 'CAJ1-A', t21, '2031-05-10', true),
    pg_temp.r(2031, 9402, '2031-02-02', 'B00000431', 'CAJ1-B', '[{"base":200,"pct":21,"cuota":42},{"base":50,"pct":10,"cuota":5}]', null, true),
    pg_temp.r(2031, 9403, '2031-02-03', 'B00000432', 'CAJ1-C', '[{"base":300,"pct":21,"cuota":63}]', null, false),
    pg_temp.r(2031, 9404, '2031-11-03', 'B00000431', 'CAJ1-D', t21, null, true));
  x := public.conta_estimacion_traer_erp10(emp, rec, '[]'::jsonb, acts, false, 'Prueba CAJ1');
  if (x->'recibidas'->>'nuevas')::int <> 4 then raise exception 'PRUEBA CAJ1 · a: no han entrado 4 nuevas: %', x; end if;
  select string_agg(t.numero || '|' || t.criterio_caja, ';' order by t.numero) into v from public.conta_estimacion_erp10_tipo t where t.company_id = emp and t.ejercicio = 2031;
  perform pg_temp.espera('a · las marcas', v, '9401|true;9402|true;9403|false;9404|true');
  select id into v_a from public.supplier_invoice where company_id = emp and invoice_number = 'CAJ1-A';
  select id into v_b from public.supplier_invoice where company_id = emp and invoice_number = 'CAJ1-B';
  select id into v_d from public.supplier_invoice where company_id = emp and invoice_number = 'CAJ1-D';
  perform pg_temp.espera('a · 1T', pg_temp.casillas(2031, '1T'), '28=300.00 29=63.00 74=350.00 75=68.00');
  perform pg_temp.espera('a · 2T, la A al pagarla', pg_temp.casillas(2031, '2T'), '28=100.00 29=21.00');
  perform pg_temp.espera('a · 3T', pg_temp.casillas(2031, '3T'), '');
  perform pg_temp.espera('a · 4T', pg_temp.casillas(2031, '4T'), '74=100.00 75=21.00');
  perform pg_temp.espera('a · 4T de 2032, el tope de la B y la D', pg_temp.casillas(2032, '4T'), '28=350.00 29=68.00');
  raise notice 'CAJ1 · a · se deduce al pagar o el 31/12 del año siguiente ✓';

  -- ── b · Lo comprobado y las casillas guardadas ──
  y := public.conta_impuesto_303_calcular(emp, 2031, '1T'); v_ret := (y->>'declaracion')::uuid;
  insert into public.tax_return_box (tax_return_id, account_id, company_id, box, value, origin, manual_reason) values (v_ret, a, emp, '110', 0, 'manual', 'Prueba CAJ1');
  y := public.conta_impuesto_303_calcular(emp, 2031, '1T');
  select string_agg(box || '=' || value::numeric(12,2), ' ' order by box::int) into v from public.tax_return_box where tax_return_id = v_ret and box in ('28', '29', '45', '74', '75');
  perform pg_temp.espera('b · las casillas guardadas', v, '28=300.00 29=63.00 45=63.00 74=350.00 75=68.00');
  select result || ': ' || title into v from public.tax_return_check where tax_return_id = v_ret and check_key = 'cash_basis_supplier';
  perform pg_temp.espera('b · lo comprobado', v, 'warning: Facturas de un proveedor en criterio de caja: 68,00 € de I.V.A. por deducir de 2 facturas: 0,00 € se deducen en este 303 (0) y 68,00 € quedan para cuando se paguen (2).' ||
    ' Las de este periodo (2), en la [74] y la [75]. Sin fecha de pago: 1. Si ya están pagadas, ponla en Facturas › Recibidas y vuelve a calcular; si no se pagan, se deducen el 31 de diciembre del año siguiente al de la factura.');
  if exists (select 1 from public.tax_return_check where tax_return_id = v_ret and result = 'error' and check_key <> 'previous_offset') then
    raise exception 'PRUEBA CAJ1 · b: el 1T no se puede presentar: %', (select string_agg(title, ' / ') from public.tax_return_check where tax_return_id = v_ret and result = 'error'); end if;
  raise notice 'CAJ1 · b · lo comprobado suma ✓';

  -- ── c · Un pago a medias, entero, y un bien de inversión ──
  update public.conta_estimacion_grupo set cobro_fecha = '2031-08-01', cobro_importe = 100 where company_id = emp and documento_id = v_b;
  perform pg_temp.espera('c · a medias', pg_temp.casillas(2031, '3T'), '');
  y := public.conta_impuesto_303_calcular(emp, 2031, '3T');
  select title into v from public.tax_return_check where tax_return_id = (y->>'declaracion')::uuid and check_key = 'cash_basis_supplier';
  if v !~ 'Pagadas a medias: 1,' or v ~ 'Sin fecha de pago' then raise exception 'PRUEBA CAJ1 · c: no dice que está a medias: %', v; end if;
  update public.conta_estimacion_grupo set cobro_importe = 297 where company_id = emp and documento_id = v_b;
  perform pg_temp.espera('c · entera', pg_temp.casillas(2031, '3T'), '28=250.00 29=47.00');
  insert into public.conta_estimacion_bien (account_id, company_id, codigo, descripcion, fecha_compra, fecha_funcionamiento, factura_compra, precio, porcentaje)
  values (a, emp, 9401, 'BIEN DE PRUEBA CAJ1', '2031-02-01', '2031-02-01', 'CAJ1-A', 100, 10);
  perform pg_temp.espera('c · bien de inversión', pg_temp.casillas(2031, '2T'), '30=100.00 31=21.00');
  delete from public.conta_estimacion_bien where company_id = emp and codigo = 9401;
  raise notice 'CAJ1 · c · a medias no, entera sí, y la inversión en la suya ✓';

  -- ── d · El apunte sigue en su fecha (347) ──
  select count(*) || '|' || sum(ap.tax_base + ap.tax_amount)::numeric(12,2) || '|' || sum(ap.deductible_amount)::numeric(12,2) into v from public.conta_impuesto_303_apuntes(emp, 2031, '1T') ap where ap.source_type = 'supplier_invoice';
  perform pg_temp.espera('d · los apuntes del 1T', v, '3|781.00|63.00');

  -- ── e · El 390 ──
  select jsonb_object_agg(box, value) into x from public.conta_impuesto_390_casillas(emp, 2031);
  if (x->>'605')::numeric is distinct from 600 or (x->>'606')::numeric is distinct from 126 or (x->>'603')::numeric is distinct from 50 or (x->>'604')::numeric is distinct from 5
     or (x->>'48')::numeric is distinct from 650 or (x->>'49')::numeric is distinct from 131 or (x->>'64')::numeric is distinct from 131
     or (x->>'656')::numeric is distinct from 450 or (x->>'657')::numeric is distinct from 89 then raise exception 'PRUEBA CAJ1 · e: el 390: %', x; end if;
  select jsonb_object_agg(box, value) into x from public.conta_impuesto_390_casillas(emp, 2032);
  if (x->>'605')::numeric is distinct from 100 or (x->>'64')::numeric is distinct from 21 or x ? '656' then raise exception 'PRUEBA CAJ1 · e: el 390 de 2032: %', x; end if;
  y := public.conta_impuesto_390_calcular(emp, 2031);
  if exists (select 1 from public.tax_return_check where tax_return_id = (y->>'declaracion')::uuid and check_key = 'unmapped_390' and result <> 'ok') then raise exception 'PRUEBA CAJ1 · e: el 390 deja algo sin casilla.'; end if;
  raise notice 'CAJ1 · e · el 390 suma lo mismo que los 303 del año ✓';

  -- ── f · Lo presentado con la [74], y el año cerrado ──
  -- el 1T, 2T y 3T presentados como los da Sumied, con la B aún sin pagar; después se pone su pago del 3T: se regulariza en el 4T
  update public.conta_estimacion_grupo set cobro_fecha = null, cobro_importe = null where company_id = emp and documento_id = v_b;
  foreach v_p in array array['1T', '2T', '3T', '4T'] loop
    if v_p = '4T' then
      update public.conta_estimacion_grupo set cobro_fecha = '2031-08-01' where company_id = emp and documento_id = v_b;
      perform pg_temp.espera('f · 4T, la B pagada en el 3T ya presentado', pg_temp.casillas(2031, '4T'), '28=250.00 29=47.00 74=100.00 75=21.00');
    end if;
    y := public.conta_impuesto_303_calcular(emp, 2031, v_p);
    update public.tax_return set status = 'filed', filed_at = now(), filed_via = 'outside', aeat_csv = 'CAJ1PRUEBA' || v_p where id = (y->>'declaracion')::uuid;
  end loop;
  -- la D, con un pago de diciembre puesto después de cerrar: al 1T de 2032, y el 390 de 2031 no se mueve
  select jsonb_object_agg(box, value) into x from public.conta_impuesto_390_casillas(emp, 2031);
  update public.conta_estimacion_grupo set cobro_fecha = '2031-12-20' where company_id = emp and documento_id = v_d;
  perform pg_temp.espera('f · la D al 1T de 2032', pg_temp.casillas(2032, '1T'), '28=100.00 29=21.00');
  perform pg_temp.espera('f · y no en el 4T de 2032', pg_temp.casillas(2032, '4T'), '');
  -- la B, ya deducida: cambiarle la fecha a 2032 no la deduce otra vez
  update public.conta_estimacion_grupo set cobro_fecha = '2032-02-01' where company_id = emp and documento_id = v_b;
  perform pg_temp.espera('f · la B no se deduce dos veces', pg_temp.casillas(2032, '1T'), '28=100.00 29=21.00');
  if x is distinct from (select jsonb_object_agg(box, value) from public.conta_impuesto_390_casillas(emp, 2031)) then raise exception 'PRUEBA CAJ1 · f: el 390 de un año cerrado se mueve: % → %', x, (select jsonb_object_agg(box, value) from public.conta_impuesto_390_casillas(emp, 2031)); end if;
  if (x->>'64')::numeric is distinct from 131 then raise exception 'PRUEBA CAJ1 · f: el año no suma lo de sus 303: %', x; end if;
  raise notice 'CAJ1 · f · ni dos veces ni perdida ✓';

  -- ── g · Presentado sin la [74], y 2025 ──
  delete from public.tax_return where company_id = emp and form_code in ('303', '390') and fiscal_year = 2031;
  y := public.conta_impuesto_303_calcular(emp, 2031, '1T'); v_ret := (y->>'declaracion')::uuid;
  delete from public.tax_return_box where tax_return_id = v_ret;
  insert into public.tax_return_box (tax_return_id, account_id, company_id, box, value, origin, manual_reason)
  select v_ret, a, emp, k, n, 'manual', 'Prueba CAJ1' from (values ('28', 650), ('29', 131)) q(k, n);
  update public.tax_return set status = 'filed', filed_at = now(), filed_via = 'outside', aeat_csv = 'CAJ1PRUEBAG' where id = v_ret;
  perform pg_temp.espera('g · 1T presentado sin la [74]', pg_temp.casillas(2031, '1T'), '28=650.00 29=131.00');
  perform pg_temp.espera('g · 2T, la A ya deducida', pg_temp.casillas(2031, '2T'), '');
  x := public.conta_estimacion_traer_erp10(emp, jsonb_build_array(pg_temp.r(2025, 9405, '2025-02-01', 'B00000431', 'CAJ1-E', t21, null, true)), '[]'::jsonb, acts, false, 'Prueba CAJ1');
  if (x->'recibidas'->>'nuevas')::int <> 1 then raise exception 'PRUEBA CAJ1 · g: no ha entrado la de 2025: %', x; end if;
  perform pg_temp.espera('g · 2025, por la fecha de la factura', pg_temp.casillas(2025, '1T'), '28=100.00 29=21.00');
  perform pg_temp.espera('g · 2026, nada de 2025', pg_temp.casillas(2026, '4T'), '');
  raise notice 'CAJ1 · g · lo presentado y 2025 se quedan como estaban ✓';

  -- ── j · Lo de la revisión: cada factura, según lo que llevó de ella el 303 presentado ──
  -- j1: todo deducido antes del 4T; al cambiar el pago al año siguiente no se deduce otra vez
  delete from public.tax_return where company_id = emp and form_code in ('303', '390') and fiscal_year in (2031, 2032);
  update public.conta_estimacion_erp10_tipo set criterio_caja = (numero = 9401) where company_id = emp and ejercicio = 2031;
  perform pg_temp.presenta(emp, 2031, array['1T', '2T', '3T', '4T']);
  update public.conta_estimacion_grupo set cobro_fecha = '2032-02-01' where company_id = emp and documento_id = v_a;
  perform pg_temp.espera('j1 · no se deduce dos veces', pg_temp.casillas(2032, '1T') || pg_temp.casillas(2032, '4T'), '');
  if (select value from public.conta_impuesto_390_casillas(emp, 2032) where box = '64') <> 0 then raise exception 'PRUEBA CAJ1 · j1: el 390 de 2032 la lleva otra vez.'; end if;
  -- j2: marcada en ERP10 después de presentarse por su fecha: ya deducida, y así se queda
  update public.conta_estimacion_erp10_tipo set criterio_caja = true where company_id = emp and ejercicio = 2031;
  perform pg_temp.espera('j2 · marcada tarde', pg_temp.casillas(2032, '1T') || pg_temp.casillas(2032, '4T'), '');
  -- j3: la que estaba en caja sigue en caja aunque se le quite la marca
  delete from public.tax_return where company_id = emp and form_code = '303' and fiscal_year = 2031;
  update public.conta_estimacion_grupo set cobro_fecha = null, cobro_importe = null where company_id = emp and documento_id in (v_a, v_b, v_d);
  perform pg_temp.presenta(emp, 2031, array['1T', '2T', '3T', '4T']);
  update public.conta_estimacion_erp10_tipo set criterio_caja = false where company_id = emp and ejercicio = 2031 and numero = 9404;
  perform pg_temp.espera('j3 · sin la marca después', pg_temp.casillas(2032, '4T'), '28=750.00 29=152.00');
  -- j4: llega marcada después de presentar su trimestre (que no la llevaba): no se deduce hasta que se paga
  delete from public.tax_return where company_id = emp and form_code = '303' and fiscal_year = 2031;
  update public.conta_estimacion_erp10_tipo set criterio_caja = (numero = 9405) where company_id = emp and ejercicio in (2025, 2031);
  perform pg_temp.presenta(emp, 2031, array['1T']);
  x := public.conta_estimacion_traer_erp10(emp, jsonb_build_array(pg_temp.r(2031, 9406, '2031-03-30', 'B00000431', 'CAJ1-F', t21, null, true)), '[]'::jsonb, acts, false, 'Prueba CAJ1');
  if (x->'recibidas'->>'nuevas')::int <> 1 then raise exception 'PRUEBA CAJ1 · j4: no ha entrado: %', x; end if;
  perform pg_temp.espera('j4 · 2T, sin pagar', pg_temp.casillas(2031, '2T'), '');
  update public.conta_estimacion_grupo set cobro_fecha = '2031-04-15' where company_id = emp and documento_id = (select id from public.supplier_invoice where company_id = emp and invoice_number = 'CAJ1-F');
  perform pg_temp.espera('j4 · 2T, pagada', pg_temp.casillas(2031, '2T'), '28=100.00 29=21.00');
  update public.conta_estimacion_grupo set cobro_fecha = '2031-03-31' where company_id = emp and documento_id = (select id from public.supplier_invoice where company_id = emp and invoice_number = 'CAJ1-F');
  perform pg_temp.espera('j4 · pagada en el 1T ya presentado: al 2T', pg_temp.casillas(2031, '2T'), '28=100.00 29=21.00');
  y := public.conta_impuesto_303_calcular(emp, 2031, '2T');
  select title into v from public.tax_return_check where tax_return_id = (y->>'declaracion')::uuid and check_key = 'cash_basis_supplier';
  if v !~ '21,00 € se deducen en este 303 \(1\) y 0,00 € quedan' then raise exception 'PRUEBA CAJ1 · j4: lo comprobado no cuenta lo que deduce: %', v; end if;
  select title into v from public.tax_return_check where tax_return_id = (y->>'declaracion')::uuid and check_key = 'book_vs_303';
  if v !~ 'solo se deduce lo que se ha pagado' then raise exception 'PRUEBA CAJ1 · j4: el trimestre que solo tiene el pago dice: %', v; end if;
  -- j5: por meses, un pago apuntado tarde pasa al primer mes abierto
  delete from public.tax_return where company_id = emp and form_code = '303' and fiscal_year = 2031;
  update public.tax_obligation set cadence = 'monthly' where company_id = emp and form_code = '303';
  update public.conta_estimacion_grupo set cobro_fecha = null where company_id = emp and documento_id = (select id from public.supplier_invoice where company_id = emp and invoice_number = 'CAJ1-F');
  perform pg_temp.presenta(emp, 2031, array['01', '02', '03', '04']);
  update public.conta_estimacion_grupo set cobro_fecha = '2031-04-02' where company_id = emp and documento_id = (select id from public.supplier_invoice where company_id = emp and invoice_number = 'CAJ1-F');
  perform pg_temp.espera('j5 · al primer mes abierto', pg_temp.casillas(2031, '05'), '28=100.00 29=21.00');
  update public.tax_obligation set cadence = 'quarterly' where company_id = emp and form_code = '303';
  -- j6: de enero a septiembre de 2026, sin un 303 presentado que diga otra cosa, por la fecha de la factura; desde octubre, en caja
  delete from public.tax_return where company_id = emp and form_code = '303' and fiscal_year in (2026, 2031);
  x := public.conta_estimacion_traer_erp10(emp, jsonb_build_array(pg_temp.r(2026, 9407, '2026-02-10', 'B00000431', 'CAJ1-G', t21, '2026-11-10', true),
                                                                 pg_temp.r(2026, 9408, '2026-10-05', 'B00000431', 'CAJ1-H', t21, null, true)), '[]'::jsonb, acts, false, 'Prueba CAJ1');
  if (x->'recibidas'->>'nuevas')::int <> 2 then raise exception 'PRUEBA CAJ1 · j6: no han entrado: %', x; end if;
  perform pg_temp.espera('j6 · 1T de 2026', pg_temp.casillas(2026, '1T'), '28=100.00 29=21.00');
  perform pg_temp.espera('j6 · 4T de 2026', pg_temp.casillas(2026, '4T'), '74=100.00 75=21.00');
  update public.conta_estimacion_erp10_tipo set criterio_caja = (numero <> 9403) where company_id = emp and ejercicio = 2031;
  raise notice 'CAJ1 · j · cada factura, según lo que llevó de ella lo presentado ✓';

  -- ── h · Con prorrata, y sin la marca ──
  update public.company_tax_profile set vat_prorata = true, vat_prorata_pct = 60 where company_id = emp;
  y := public.conta_impuesto_303_calcular(emp, 2031, '4T');
  if not exists (select 1 from public.tax_return_check where tax_return_id = (y->>'declaracion')::uuid and check_key = 'book_vs_303' and result = 'error' and detail::text ~ 'caja_y_prorrata') then raise exception 'PRUEBA CAJ1 · h: con prorrata no se para.'; end if;
  update public.company_tax_profile set vat_prorata = false, vat_prorata_pct = null where company_id = emp;
  x := public.conta_estimacion_traer_erp10(emp, jsonb_set(rec, '{3,criterio_caja}', 'false'), '[]'::jsonb, acts, false, 'Prueba CAJ1');
  if (x->'recibidas'->>'nuevas')::int <> 0 then raise exception 'PRUEBA CAJ1 · h: ha entrado otra vez: %', x; end if;
  perform pg_temp.espera('h · sin la marca, por su fecha', pg_temp.casillas(2031, '4T'), '28=100.00 29=21.00');
  y := public.conta_impuesto_303_calcular(emp, 2031, '4T');
  select title into v from public.tax_return_check where tax_return_id = (y->>'declaracion')::uuid and check_key = 'cash_basis_supplier';
  if v !~ 'Ojo: 1 factura de este periodo del mismo proveedor sin la marca' then raise exception 'PRUEBA CAJ1 · h: no avisa de la que va sin marca: %', v; end if;
  -- quien no lleva la empresa, no mira
  perform set_config('request.jwt.claims', '{"sub":"c0e2ffff-0000-4000-8000-0000000000ff","role":"authenticated"}', true);
  begin
    perform public.conta_impuesto_303_caja(emp, 2031, '1T'); raise exception 'PRUEBA CAJ1 · h: la ve quien no debe.';
  exception when sqlstate '42501' then null; end;
  raise notice 'CAJ1 · h · con prorrata se para; sin marca, como siempre ✓';
end $$;

-- ── k · Los casos raros, cada uno desde el principio (se deshace al acabar) ──
create function pg_temp.trae(p_n int, p_fecha text, p_fac text, p_pagada text, p_caja boolean, p_base numeric default 100, p_nif text default 'B00000431') returns void language plpgsql as $$
declare x jsonb;
begin
  x := public.conta_estimacion_traer_erp10('c0e20000-0000-4000-8000-0000000000e3', jsonb_build_array(pg_temp.r(left(p_fecha, 4)::int, p_n, p_fecha, p_nif, p_fac,
         jsonb_build_array(jsonb_build_object('base', p_base, 'pct', 21, 'cuota', round(p_base * 0.21, 2))), p_pagada, p_caja)), '[]'::jsonb, '[{"numero":9,"actividad_id":"c0e2b1b1-0000-4000-8000-0000000000c1"}]', false, 'Prueba CAJ1');
  if (x->'recibidas'->>'nuevas')::int <> 1 then raise exception 'PRUEBA CAJ1 · k: no ha entrado %: %', p_fac, x; end if;
end $$;
create function pg_temp.pago(p_fac text, p_fecha date) returns void language sql as $$
  update public.conta_estimacion_grupo set cobro_fecha = p_fecha where company_id = 'c0e20000-0000-4000-8000-0000000000e3'
     and documento_id in (select id from public.supplier_invoice where company_id = 'c0e20000-0000-4000-8000-0000000000e3' and invoice_number = p_fac)
$$;
create function pg_temp.marca(p_n int, p_si boolean) returns void language sql as $$
  update public.conta_estimacion_erp10_tipo set criterio_caja = p_si where company_id = 'c0e20000-0000-4000-8000-0000000000e3' and numero = p_n
$$;
-- presentado fuera, con las casillas de su justificante: las del borrador fuera y las del PDF puestas, como conta_impuesto_justificante_apuntar
create function pg_temp.fuera(p_y int, p_p text, p_cajas jsonb) returns void language plpgsql as $$
declare v_id uuid;
begin
  v_id := (public.conta_impuesto_303_calcular('c0e20000-0000-4000-8000-0000000000e3', p_y, p_p) ->> 'declaracion')::uuid;
  delete from public.tax_return_box where tax_return_id = v_id;
  insert into public.tax_return_box (tax_return_id, account_id, company_id, box, value, origin)
  select v_id, t.account_id, t.company_id, k, n::numeric, 'justificante' from public.tax_return t, jsonb_each_text(p_cajas) q(k, n) where t.id = v_id;
  update public.tax_return set status = 'filed', filed_at = now(), filed_via = 'outside', aeat_csv = 'CAJ1FUERA' || p_y || p_p where id = v_id;
end $$;
-- lo deducido en los 303 presentados del año, y la [64] del 390
create function pg_temp.anio(p_y int) returns text language sql as $$
  select (select coalesce(sum(b.value), 0)::numeric(12,2) from public.tax_return t join public.tax_return_box b on b.tax_return_id = t.id
           where t.company_id = 'c0e20000-0000-4000-8000-0000000000e3' and t.form_code = '303' and t.fiscal_year = p_y and t.status = 'filed' and b.box in ('29', '31'))
         || '|' || (select value::numeric(12,2) from public.conta_impuesto_390_casillas('c0e20000-0000-4000-8000-0000000000e3', p_y) where box = '64')
$$;
create function pg_temp.dice(p_y int, p_p text) returns text language sql as $$
  select k.title from public.tax_return t join public.tax_return_check k on k.tax_return_id = t.id and k.check_key = 'cash_basis_supplier'
   where t.company_id = 'c0e20000-0000-4000-8000-0000000000e3' and t.form_code = '303' and t.fiscal_year = p_y and t.period = p_p
$$;
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; y int; q int;
begin
  perform set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
  delete from public.tax_return where company_id = emp and form_code in ('303', '390') and fiscal_year in (2026, 2031, 2032);
  update public.supplier_invoice set exclude_from_vat_return = true where company_id = emp;
  foreach y in array array[2031, 2032] loop
    for q in 1..4 loop perform pg_temp.trae(9500 + q, make_date(y, q * 3 - 1, 15)::text, 'CAJ1-N' || y || q, null, false, 1000, 'B00000499'); end loop;
  end loop;
end $$;
create function pg_temp.raro(k int) returns text language plpgsql as $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; cuatro constant text[] := array['1T', '2T', '3T', '4T'];
begin
  begin
    case k
    when 1 then   -- llega sin marca tras presentar el 1T, el 2T la deduce por su fecha, y después aparece la marca
      perform pg_temp.presenta(emp, 2031, array['1T']); perform pg_temp.trae(9601, '2031-02-10', 'CAJ1-K', null, false); perform pg_temp.presenta(emp, 2031, array['2T']);
      perform pg_temp.marca(9601, true);
      perform pg_temp.espera('k1 · el 3T no la quita', pg_temp.casillas(2031, '3T'), '28=1000.00 29=210.00');
      perform pg_temp.presenta(emp, 2031, array['3T', '4T']); perform pg_temp.pago('CAJ1-K', '2032-02-01');
      perform pg_temp.espera('k1 · ni otra vez al pagarla', pg_temp.casillas(2032, '1T') || '/' || pg_temp.anio(2031), '28=1000.00 29=210.00/861.00|861.00');
    when 2 then   -- el 1T, fuera con la [74]; su pago se apunta después, el 2T la deduce, y luego se cambia el pago
      perform pg_temp.trae(9601, '2031-01-10', 'CAJ1-K', null, true); perform pg_temp.fuera(2031, '1T', '{"28":1000,"29":210,"74":100,"75":21}');
      perform pg_temp.pago('CAJ1-K', '2031-03-20'); perform pg_temp.presenta(emp, 2031, array['2T', '3T', '4T']);
      if pg_temp.dice(2031, '2T') !~ 'ninguna por deducir en este periodo. Además, 21,00 € de 1 factura pagada en un trimestre ya presentado' then raise exception 'PRUEBA CAJ1 · k2: %', pg_temp.dice(2031, '2T'); end if;
      perform pg_temp.pago('CAJ1-K', '2032-02-01');
      perform pg_temp.espera('k2 · no se deduce dos veces', pg_temp.casillas(2032, '1T') || '/' || pg_temp.anio(2031), '28=1000.00 29=210.00/861.00|861.00');
    when 3 then   -- llega tarde, se deduce al pagarla en 2032, y se le quita la marca
      perform pg_temp.presenta(emp, 2031, cuatro); perform pg_temp.trae(9601, '2031-12-10', 'CAJ1-K', '2032-02-01', true); perform pg_temp.presenta(emp, 2032, array['1T']);
      perform pg_temp.marca(9601, false);
      perform pg_temp.espera('k3 · no se pierde', pg_temp.casillas(2032, '2T'), '28=1000.00 29=210.00');
      perform pg_temp.presenta(emp, 2032, array['2T', '3T', '4T']); perform pg_temp.espera('k3 · los años', pg_temp.anio(2031) || ' ' || pg_temp.anio(2032), '840.00|840.00 861.00|861.00');
    when 4 then   -- el 4T presentado antes que los otros tres: la pagada en el 1T se deduce en el 1T
      perform pg_temp.trae(9601, '2031-01-10', 'CAJ1-K', '2031-02-01', true); perform pg_temp.presenta(emp, 2031, array['4T', '1T', '2T', '3T']);
      perform pg_temp.espera('k4 · los trimestres, desordenados', pg_temp.anio(2031), '861.00|861.00');
    when 5 then   -- el 1T se presentó vacío; llega después una marcada sin pagar
      update public.supplier_invoice set exclude_from_vat_return = true where company_id = emp and invoice_number = 'CAJ1-N20311';
      perform pg_temp.presenta(emp, 2031, array['1T']); perform pg_temp.trae(9601, '2031-02-10', 'CAJ1-K', null, true);
      perform pg_temp.espera('k5 · no se deduce sin pagar', pg_temp.casillas(2031, '2T'), '28=1000.00 29=210.00');
    when 6 then   -- el borrador del 4T, sin el pago; el justificante, con ella; y luego se apunta el pago
      perform pg_temp.trae(9601, '2031-02-10', 'CAJ1-K', null, true); perform pg_temp.presenta(emp, 2031, array['1T', '2T', '3T']);
      perform pg_temp.fuera(2031, '4T', '{"28":1100,"29":231}'); perform pg_temp.pago('CAJ1-K', '2031-11-10');
      perform pg_temp.espera('k6 · lo presentado fuera', pg_temp.casillas(2032, '1T') || '/' || pg_temp.anio(2031), '28=1000.00 29=210.00/861.00|861.00');
    when 7 then   -- el 1T, fuera sin la [74]; llega después una marcada sin pagar: por su fecha, y se dice
      perform pg_temp.fuera(2031, '1T', '{"28":1000,"29":210}'); perform pg_temp.trae(9601, '2031-02-10', 'CAJ1-K', null, true); perform pg_temp.presenta(emp, 2031, array['2T']);
      if pg_temp.dice(2031, '2T') !~ 'Ojo: 1 factura marcada sin fecha de pago, de un trimestre que se presentó fuera' then raise exception 'PRUEBA CAJ1 · k7: no avisa: %', pg_temp.dice(2031, '2T'); end if;
    when 8 then   -- deducida, se descarta y se vuelve a traer con otro número de ERP10
      perform pg_temp.trae(9601, '2031-02-10', 'CAJ1-K', '2031-05-10', true); perform pg_temp.presenta(emp, 2031, cuatro);
      update public.supplier_invoice set status_before_discard = status, discard_reason = 'Prueba CAJ1', discarded_at = now(), status = 'descartada' where company_id = emp and invoice_number = 'CAJ1-K';
      perform pg_temp.trae(9602, '2031-02-10', 'CAJ1-K', '2031-05-10', true);
      perform pg_temp.espera('k8 · es la misma factura', pg_temp.casillas(2032, '1T'), '28=1000.00 29=210.00');
    when 9 then   -- llega marcada tras presentar el 1T, el 2T la deja pendiente, y se le quita la marca: sigue esperando su pago
      perform pg_temp.presenta(emp, 2031, array['1T']); perform pg_temp.trae(9601, '2031-02-10', 'CAJ1-K', null, true); perform pg_temp.presenta(emp, 2031, array['2T', '3T', '4T']);
      perform pg_temp.marca(9601, false); perform pg_temp.pago('CAJ1-K', '2032-02-01');
      perform pg_temp.espera('k9 · se deduce al pagarla', pg_temp.casillas(2032, '1T') || '/' || pg_temp.anio(2031), '28=1100.00 29=231.00/840.00|840.00');
    end case;
    raise exception using errcode = 'ZZ001';
  exception when sqlstate 'ZZ001' then return 'k' || k || ' ✓'; end;
end $$;
select pg_temp.raro(1);
select pg_temp.raro(2);
select pg_temp.raro(3);
select pg_temp.raro(4);
select pg_temp.raro(5);
select pg_temp.raro(6);
select pg_temp.raro(7);
select pg_temp.raro(8);
select pg_temp.raro(9);
do $$ begin raise notice 'CAJ1 · k · los casos raros: los 303 presentados suman lo del 390 ✓'; end $$;

-- ── i · Como usuario: los permisos de verdad ──
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
begin
  perform public.conta_impuesto_303_desde_libro(emp, 2031, '4T');
  perform public.conta_impuesto_303_caja(emp, 2031, '4T');
  begin
    perform public._conta_303_caja_docs(emp); raise exception 'PRUEBA CAJ1 · i: _conta_303_caja_docs se puede llamar desde fuera.';
  exception when insufficient_privilege then null; end;
  begin
    perform public._conta_303_caja_apuntes(emp, '2031-01-01', '2031-12-31'); raise exception 'PRUEBA CAJ1 · i: _conta_303_caja_apuntes se puede llamar desde fuera.';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
  raise notice 'PRUEBA CAJ1: en verde (a, b, c, d, e, f, g, j, h, k e i).';
end $$;
rollback;
