-- supabase/staging/sql/20261224_2vxxo8_com1_iva_al_gasto_prueba.sql
--
-- SOLO STAGING. Prueba del COM1 (20261224T2000_2vxxo8_com1_iva_al_gasto), que el ensayo de staging pone delante en la misma sesión.
-- Todo en una transacción con ROLLBACK: staging no cambia. En la gestoría de ejemplo del núcleo, como su usuario. Todo inventado (T11).
-- Por su camino («Traer de ERP10», como el alta, y el 303 del trimestre). Las filas, como las manda la lectura (erp10EstimacionTraer.ts):
--   a. Entran: la corriente; la que lleva el I.V.A. al gasto con la marca de recargo y con su recargo, y sin marca; su abono; la autoliquidada de
--      la UE; y la que ya estaba en Sumied (la del PDF), que se une sin repetirse. Queda su I.V.A. al gasto, y lo lee la pantalla de los libros.
--   b. No entra, y se dice, la que reparte un importe que no cuadra (sus grupos no suman la base ni quitando el I.V.A.).
--   c. El 303 del 1T: solo se deduce la corriente. La de la UE se declara ([10] y [11]) y deduce 0. Nada se queda sin casilla.
--   d. Volver a traer lo mismo no mete nada otra vez.
--   e. La corriente pasa a llevar su I.V.A. al gasto en ERP10: se corrige y el 303 deja de deducirla.
--   f. El grupo 19 de gastos computa en la 02 del 130.
--   g. El alta en bloque (en la asesoría de la semilla P01): las compras que no entran no paran el lote; se vuelve a traer solo con su empresa creada,
--      por el administrador y sin otro lote abierto, y solo se repiten las compras.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA COM1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if strpos(pg_get_functiondef('public.conta_estimacion_traer_erp10(uuid,jsonb,jsonb,jsonb,boolean,text)'::regprocedure), 'COM1') = 0
     or strpos(pg_get_functiondef('public.conta_impuesto_303_apuntes(uuid,integer,text)'::regprocedure), 'COM1') = 0
     or to_regprocedure('public.conta_estimacion_iva_al_gasto_erp10(uuid)') is null then
    raise exception 'PRUEBA COM1 · 0: falta la 20261224T2000 delante.';
  end if;
  if (select casilla_130 || no_computa::text from public.conta_grupo_estimacion where tipo = 'gastos' and codigo = '19') is distinct from '02false' then
    raise exception 'PRUEBA COM1 · f: el grupo 19 no computa en la 02.';
  end if;
end $$;
set local statement_timeout = '60s';

do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e2c031-0000-4000-8000-0000000000e9';
begin
  insert into public.company (id, account_id, legal_name, tax_id, tax_id_type, entity_kind, is_active)
  values (emp, a, 'AUTONOMO DE PRUEBA COM1', '00000000T', 'nif_es', 'self_employed', true);
  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (emp, a, 'directa_simplificada');
  insert into public.company_activity (id, account_id, company_id, kind, description, is_main, erp10_number, started_on, income_group, expense_group)
  values ('c0e2c031-0000-4000-8000-0000000000a1', a, emp, 'professional', 'ACTIVIDAD DE PRUEBA COM1', true, 1, '2030-01-01', '01', '18');
  -- La que ya estaba en Sumied por su PDF.
  insert into public.supplier_invoice (account_id, company_id, invoice_number, invoice_date, issuer_tax_id, tax_base_total, tax_total, grand_total, status, doc_kind)
  values (a, emp, 'COM1-YA', '2031-02-06', 'B00000441', 60, 12.6, 72.6, 'aprobada', 'invoice');
end $$;

create function pg_temp.doc(p_num int, p_factura text, p_nif text, p_base numeric, p_cuota numeric, p_recargo numeric, p_total numeric, p_tipo int, p_marca boolean, p_gasto numeric, p_iva numeric)
returns jsonb language sql as $f$
  select jsonb_build_object('ejercicio', 2031, 'actividad', 1, 'numero', p_num, 'fecha', '2031-02-' || lpad(p_num::text, 2, '0'), 'proveedor', 'PROVEEDOR DE PRUEBA COM1 ' || p_nif,
    'nif', p_nif, 'factura', p_factura, 'grupo', '18', 'tramos', jsonb_build_array(jsonb_build_object('base', p_base, 'pct', 21, 'cuota', p_cuota)), 'recargo', p_recargo,
    'retencion', null, 'total', p_total, 'pagada', null, 'importe_pagado', null, 'tipo_factura', p_tipo, 'recargo_eq', p_marca, 'gasto', p_gasto)
    || case when p_iva is null then '{}'::jsonb else jsonb_build_object('iva_gasto', p_iva) end $f$;

create temporary table com1_datos as select
  jsonb_build_array(
    pg_temp.doc(1, 'COM1-1', 'B00000441', 100, 21, 0, 121, 1, false, null, null),            -- corriente
    pg_temp.doc(2, 'COM1-2', 'B00000441', 200, 42, 10.4, 252.4, 1, true, 252.4, 52.4),        -- marca y recargo
    pg_temp.doc(3, 'COM1-3', 'B00000441', 50, 10.5, 0, 60.5, 1, false, 60.5, 10.5),           -- sin derecho a deducir
    pg_temp.doc(4, 'COM1-4', 'B00000441', -30, -6.3, 0, -36.3, 1, false, -36.3, -6.3),        -- su abono
    pg_temp.doc(5, 'COM1-5', 'DE000000441', 40, 8.4, 0, 40, 3, false, 48.4, 8.4),             -- de la UE
    pg_temp.doc(6, 'COM1-YA', 'B00000441', 60, 12.6, 0, 72.6, 1, false, 72.6, 12.6),          -- ya estaba en Sumied
    pg_temp.doc(7, 'COM1-7', 'B00000441', 80, 16.8, 0, 96.8, 1, false, 90, null)              -- no cuadra: 80,00 + 10,00
      || '{"grupos":[{"grupo":"18","importe":80},{"grupo":"19","importe":10}]}'::jsonb) recibidas,
  '[{"numero":1,"actividad_id":"c0e2c031-0000-4000-8000-0000000000a1"}]'::jsonb actividades;
grant select on com1_datos to authenticated;

select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;

do $$
declare emp constant uuid := 'c0e2c031-0000-4000-8000-0000000000e9'; g jsonb; d com1_datos; v text; x jsonb; n int;
begin
  select * into d from com1_datos;
  -- ── a y b · Traer ──
  g := public.conta_estimacion_traer_erp10(emp, d.recibidas, '[]'::jsonb, d.actividades, false, 'Prueba COM1');
  if (g->'recibidas'->>'nuevas')::int <> 5 or (g->'recibidas'->>'casadas')::int <> 1 then raise exception 'PRUEBA COM1 · a: no han entrado 5 nuevas y 1 unida: %', g; end if;
  if (g->'recibidas'->>'no_entran')::int <> 1 or g->>'avisos' not like '%n.º 7 del 2031%suman%90%su base 80%no entra%' then raise exception 'PRUEBA COM1 · b: la que no cuadra tenía que quedarse fuera y decirlo: %', g; end if;
  select count(*) into n from public.supplier_invoice where company_id = emp;
  if n <> 6 then raise exception 'PRUEBA COM1 · a: hay % recibidas (y eran 6): la que ya estaba se ha repetido.', n; end if;
  select string_agg(si.invoice_number || '|' || q.iva_gasto::text, ';' order by si.invoice_number) into v
    from public.conta_estimacion_iva_al_gasto_erp10(emp) q join public.supplier_invoice si on si.id = q.documento_id;
  if v is distinct from 'COM1-2|52.40;COM1-3|10.50;COM1-4|-6.30;COM1-5|8.40;COM1-YA|12.60' then raise exception 'PRUEBA COM1 · a: el I.V.A. al gasto leído: %', v; end if;
  raise notice 'COM1 · a y b · entran las que cuadran, sin repetir, y se dice la que no ✓';
  -- ── c · El 303 del 1T ──
  x := public.conta_impuesto_303_desde_libro(emp, 2031, '1T');
  if (x->'casillas'->>'28')::numeric is distinct from 100 or (x->'casillas'->>'29')::numeric is distinct from 21
     or (x->'casillas'->>'10')::numeric is distinct from 40 or (x->'casillas'->>'11')::numeric is distinct from 8.4
     or coalesce((x->'casillas'->>'37')::numeric, 0) <> 0 then raise exception 'PRUEBA COM1 · c: las casillas del 1T: %', x -> 'casillas'; end if;
  if x -> 'no_sabe' <> '{}'::jsonb then raise exception 'PRUEBA COM1 · c: no debería quedar nada sin casilla: %', x -> 'no_sabe'; end if;
  select string_agg(ap.number || '|' || coalesce(ap.deduction_reason, '-') || '|' || ap.deductible_amount::numeric(14,2), ';' order by ap.number) into v
    from public.conta_impuesto_303_apuntes(emp, 2031, '1T') ap;
  if v is distinct from 'COM1-1|-|21.00;COM1-2|recargo_equivalencia|0.00;COM1-3|iva_al_gasto|0.00;COM1-4|iva_al_gasto|0.00;COM1-5|iva_al_gasto|0.00;COM1-YA|iva_al_gasto|0.00' then
    raise exception 'PRUEBA COM1 · c: los apuntes del 1T: %', v; end if;
  raise notice 'COM1 · c · el 303 solo deduce la corriente ✓';
  -- ── d · Volver a traer ──
  g := public.conta_estimacion_traer_erp10(emp, d.recibidas, '[]'::jsonb, d.actividades, false, 'Prueba COM1');
  if (g->'recibidas'->>'nuevas')::int <> 0 or (g->'recibidas'->>'ya')::int <> 6 then raise exception 'PRUEBA COM1 · d: ha entrado otra vez: %', g; end if;
  if (select count(*) from public.supplier_invoice where company_id = emp) <> 6 then raise exception 'PRUEBA COM1 · d: hay recibidas repetidas.'; end if;
  raise notice 'COM1 · d · volver a traer no repite ✓';
  -- ── e · La corriente pasa a llevar su I.V.A. al gasto ──
  g := public.conta_estimacion_traer_erp10(emp, jsonb_set(jsonb_set(d.recibidas, '{0,gasto}', '121'), '{0,iva_gasto}', '21'), '[]'::jsonb, d.actividades, false, 'Prueba COM1');
  x := public.conta_impuesto_303_desde_libro(emp, 2031, '1T');
  if coalesce((x->'casillas'->>'28')::numeric, 0) <> 0 or coalesce((x->'casillas'->>'29')::numeric, 0) <> 0 then raise exception 'PRUEBA COM1 · e: sigue deduciendo: %', x -> 'casillas'; end if;
  raise notice 'COM1 · e · volver a traer corrige el I.V.A. al gasto ✓';
end $$;
reset role;
do $$
declare emp constant uuid := 'c0e2c031-0000-4000-8000-0000000000e9'; v text;
begin
  -- El 390 deduce lo mismo que los 303: nada de la de la UE, que sí se declara.
  select round(coalesce(sum(l.ded), 0), 2)::text || '|' || round(coalesce(sum(l.cuota), 0), 2)::text into v
    from public._conta_390_lineas(emp, 2031, null, false, null) l where l.pct = 21 and l.doc = (select si.id from public.supplier_invoice si where si.company_id = emp and si.invoice_number = 'COM1-5');
  if v !~ '^0.00\|' or v = '0.00|0.00' then raise exception 'PRUEBA COM1 · c: el 390 de la de la UE (deducido|cuota): %', v; end if;
  raise notice 'COM1 · c · el 390 deduce lo mismo que el 303 ✓';
end $$;

-- ── g · El alta en bloque ──
do $$
declare d constant uuid := 'd5ac0000-0000-4000-8000-0000000000a0'; adm constant uuid := 'd5ac0000-0000-4000-8000-0000000000a1'; emp constant uuid := 'c0e2c031-0000-4000-8000-0000000000d9';
  l1 uuid := gen_random_uuid(); l2 uuid := gen_random_uuid(); i1 uuid := gen_random_uuid(); i2 uuid := gen_random_uuid(); r jsonb; it public.conta_alta_bloque_item;
begin
  if not exists (select 1 from public.accounts where id = d and tax_advisor_since is not null) then raise exception 'PRUEBA COM1 · g: falta la asesoría de la semilla P01.'; end if;
  delete from public.conta_alta_bloque where account_id = d;
  insert into public.company (id, account_id, legal_name, tax_id, tax_id_type, entity_kind, is_active) values (emp, d, 'ALTA DE PRUEBA COM1', '00000000T', 'nif_es', 'self_employed', true);
  insert into public.conta_alta_bloque (id, account_id, estado, n_items, ok_por, ok_por_nombre, ok_en, ok_texto) values (l1, d, 'en_marcha', 2, adm, 'Prueba', now(), 'Prueba COM1');
  insert into public.conta_alta_bloque_item (id, lote_id, account_id, codigo, orden, regimen, leido_en, estado, company_id, causa, causa_texto, pasos) values
    (i1, l1, d, '910001', 1, 'simplificada', now(), 'fallo', emp, 'traer_recibidas_fuera', 'Prueba', '{"alta":{"ok":true,"n":1},"recibidas":{"ok":false,"n":10,"no_entran":88},"ingresos":{"ok":true,"n":4},"bienes":{"ok":true,"n":0}}'),
    (i2, l1, d, '910002', 2, 'simplificada', now(), 'fallo', null, 'erp10_no_existe', 'Prueba', '{}');
  update public.conta_alta_bloque_item set cuenta_freno = false where id = i2;
  if public._conta_alta_bloque_freno(l1) then raise exception 'PRUEBA COM1 · g: unas compras que no entran han parado el lote.'; end if;
  update public.conta_alta_bloque set estado = 'acabado', acabado_en = now() where id = l1;

  perform set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
  begin
    perform public.conta_alta_bloque_repetir(i1); raise exception 'PRUEBA COM1 · g: quien no es administrador lo ha repetido.' using errcode = 'P0001';
  exception when sqlstate '42501' then null; end;
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
  begin
    perform public.conta_alta_bloque_repetir(i2); raise exception 'PRUEBA COM1 · g: ha repetido una sin empresa.' using errcode = 'P0001';
  exception when sqlstate '55006' then null; end;
  insert into public.conta_alta_bloque (id, account_id, estado, n_items, ok_por, ok_por_nombre, ok_en, ok_texto) values (l2, d, 'esperando', 1, adm, 'Prueba', now(), 'Prueba COM1');
  begin
    perform public.conta_alta_bloque_repetir(i1); raise exception 'PRUEBA COM1 · g: lo ha repetido con otro lote abierto.' using errcode = 'P0001';
  exception when sqlstate '55006' then null; end;
  delete from public.conta_alta_bloque where id = l2;
  r := public.conta_alta_bloque_repetir(i1);
  select * into it from public.conta_alta_bloque_item where id = i1;
  if it.estado <> 'pendiente' or it.causa is not null or it.company_id is distinct from emp or (it.pasos #>> '{recibidas,ok}')::boolean or not (it.pasos #>> '{ingresos,ok}')::boolean
     or r ->> 'texto' not like '%910001 vuelve a la cola%' then raise exception 'PRUEBA COM1 · g: no ha vuelto a la cola: % · %', r, to_jsonb(it); end if;
  if (select estado from public.conta_alta_bloque where id = l1) <> 'en_marcha' or not exists (select 1 from public.conta_alta_bloque_ok where lote_id = l1 and por = adm and texto like '%910001%') then
    raise exception 'PRUEBA COM1 · g: el lote no se ha abierto otra vez, o no queda quién lo ha pedido.'; end if;
  raise notice 'COM1 · g · las compras que no entran no paran el lote y se vuelven a traer ✓';
end $$;
do $$ begin
  raise notice 'PRUEBA COM1: en verde (a a g).';
end $$;
rollback;
