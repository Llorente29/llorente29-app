-- supabase/staging/sql/20261219_req1_recargo_303_prueba.sql
--
-- SOLO STAGING Y BASE LOCAL. Prueba del REQ1 (20261219T1700_sm7hby_req1_recargo_303), que el ensayo pone delante en la misma sesión.
-- Todo en una transacción con ROLLBACK: nada cambia. Lo que cambia: conta_impuesto_303_cajas, _conta_303_libro_por_casilla,
-- conta_impuesto_303_desde_libro y conta_impuesto_303_calcular.
--
-- Casos construidos a mano (importes inventados), sobre la empresa de ejemplo c0e2…e3 y sus asientos, en el 4T de 2026:
--   A. Las casillas de una línea (conta_impuesto_303_cajas) con recargo: 4 % → [01][03][168][170]; 10 % → [04][06][19][21];
--      21 % → [07][09][22][24]; sin recargo, las dos de siempre; una rectificativa con recargo, un recargo recibido y un recargo
--      que no es el de su tipo siguen en rojo («recargo»).
--   B. El libro por casilla con tres ventas con recargo: base y cuota de IVA y de recargo en su sitio; la suma [27] las incluye.
--   C. El 303 calculado (conta_impuesto_303_calcular): las mismas casillas, sin aviso «recargo»; con una venta mala (un recargo
--      que no cuadra), la comprobación «book_vs_303» sale en error y dice «recargo».
--   D. Una empresa marcada en recargo de equivalencia: el 303 dice «empresa_recargo».
--   E. Sin recargo, el cálculo es el de siempre: una venta al 21 % da [07][09] y ninguna del recargo.

-- sin usuario: lo que cambia es el cálculo (las cuatro funciones son security definer y su puerta de permisos, auth.uid() y
-- conta_impuesto_puede_gestionar, no se toca); se ejecuta como la tanda, con auth.uid() nulo.
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA REQ1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if strpos(pg_get_functiondef('public.conta_impuesto_303_cajas(public.vat_book_entry)'::regprocedure), 'REQ1') = 0
     or strpos(pg_get_functiondef('public._conta_303_libro_por_casilla(uuid,integer,text)'::regprocedure), 'REQ1') = 0
     or strpos(pg_get_functiondef('public.conta_impuesto_303_calcular(uuid,integer,text)'::regprocedure), 'REQ1') = 0 then
    raise exception 'PRUEBA REQ1 · 0: falta la 20261219T1700 delante.';
  end if;
end $$;
set local statement_timeout = '120s';

-- A · Las casillas de una línea ------------------------------------------------------------------------------------------
create or replace function pg_temp.req1_fila(p_libro text, p_tipo_f text, p_tasa numeric, p_base numeric, p_cuota numeric, p_rec numeric, p_isp boolean default false)
returns public.vat_book_entry language sql as $$
  select jsonb_populate_record(null::public.vat_book_entry, jsonb_build_object(
    'book', p_libro, 'invoice_type', p_tipo_f, 'qualification', 'S1', 'tax_rate', p_tasa, 'tax_base', p_base, 'tax_amount', p_cuota,
    'deductible_amount', p_cuota, 'surcharge_amount', p_rec, 'reverse_charge', p_isp, 'operation_key', '01', 'counterpart_country', 'ES',
    'source_type', 'customer_invoice'))
$$;

do $$
declare r record; n int := 0;
begin
  for r in
    select * from (values
      ('21 % con recargo',  pg_temp.req1_fila('issued', 'F1', 21, 1000, 210, 52),    null,       array['07','09','22','24']),
      ('10 % con recargo',  pg_temp.req1_fila('issued', 'F1', 10, 1000, 100, 14),    null,       array['04','06','19','21']),
      ('4 % con recargo',   pg_temp.req1_fila('issued', 'F1',  4, 1000,  40,  5),    null,       array['01','03','168','170']),
      ('21 % sin recargo',  pg_temp.req1_fila('issued', 'F1', 21, 1000, 210, 0),     null,       array['07','09']),
      ('rectificativa con recargo', pg_temp.req1_fila('issued', 'R1', 21, -1000, -210, -52), 'recargo', array[]::text[]),
      ('recibida con recargo', pg_temp.req1_fila('received', 'F1', 21, 1000, 210, 52), 'recargo',  array[]::text[]),
      ('recargo que no es el de su tipo', pg_temp.req1_fila('issued', 'F1', 21, 1000, 210, 14), 'recargo', array[]::text[]),
      ('recargo con inversion', pg_temp.req1_fila('issued', 'F1', 21, 1000, 210, 52, true), 'recargo', array[]::text[]),
      ('tolerancia de 3 centimos', pg_temp.req1_fila('issued', 'F1', 21, 333.33, 70, 17.33), null, array['07','09','22','24'])
    ) t(caso, fila, no_sabe, cajas)
  loop
    if (select x.no_sabe is not distinct from r.no_sabe and x.cajas = r.cajas from public.conta_impuesto_303_cajas(r.fila) x) is not true then
      raise exception 'PRUEBA REQ1 · A: «%» da otra cosa: %', r.caso, (select row_to_json(x) from public.conta_impuesto_303_cajas(r.fila) x);
    end if;
    n := n + 1;
  end loop;
  raise notice 'REQ1 · A · % casos de casillas, bien', n;
end $$;

-- B y C · El libro y el 303 de punta a punta, con tres ventas con recargo ------------------------------------------------
do $$
declare
  c constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
  v_ent uuid; v_acc uuid; v_ret record; v_box jsonb; v_no int; v_r uuid;
begin
  select id, account_id into v_ent, v_acc from public.journal_entry where company_id = c order by id limit 1;
  if v_ent is null then raise exception 'PRUEBA REQ1 · B: la empresa de ejemplo no tiene asientos.'; end if;
  insert into public.vat_book_entry (account_id, company_id, entry_id, book, invoice_type, issue_date, tax_base, tax_amount, surcharge_amount, qualification, tax_rate, source_type)
  values (v_acc, c, v_ent, 'issued', 'F1', '2026-10-15', 1000, 210, 52, 'S1', 21, 'customer_invoice'),
         (v_acc, c, v_ent, 'issued', 'F1', '2026-10-16',  500,  50,  7, 'S1', 10, 'customer_invoice'),
         (v_acc, c, v_ent, 'issued', 'F1', '2026-10-17',  200,   8,  1, 'S1',  4, 'customer_invoice');
  -- B · por casilla
  select jsonb_object_agg(caja, valor) into v_box from public._conta_303_libro_por_casilla(c, 2026, '4T');
  if (v_box->>'07')::numeric <> 1000 or (v_box->>'09')::numeric <> 210 or (v_box->>'22')::numeric <> 1000 or (v_box->>'24')::numeric <> 52
     or (v_box->>'04')::numeric <> 500 or (v_box->>'06')::numeric <> 50 or (v_box->>'19')::numeric <> 500 or (v_box->>'21')::numeric <> 7
     or (v_box->>'01')::numeric <> 200 or (v_box->>'03')::numeric <> 8 or (v_box->>'168')::numeric <> 200 or (v_box->>'170')::numeric <> 1 then
    raise exception 'PRUEBA REQ1 · B: las casillas del libro no son las esperadas: %', v_box;
  end if;
  -- «desde el libro»: [27] = 210+52 + 50+7 + 8+1 = 328
  v_box := public.conta_impuesto_303_desde_libro(c, 2026, '4T');
  if (v_box->>'27')::numeric <> 328 or v_box->'no_sabe' <> '{}'::jsonb then raise exception 'PRUEBA REQ1 · B: «desde el libro» da [27]=% y no_sabe=%', v_box->>'27', v_box->'no_sabe'; end if;
  -- C · el 303 calculado
  perform public.conta_impuesto_303_calcular(c, 2026, '4T');
  select id into v_r from public.tax_return where company_id = c and form_code = '303' and fiscal_year = 2026 and period = '4T' order by sequence limit 1;
  select jsonb_object_agg(box, value) into v_box from public.tax_return_box where tax_return_id = v_r;
  if (v_box->>'22')::numeric <> 1000 or (v_box->>'24')::numeric <> 52 or (v_box->>'19')::numeric <> 500 or (v_box->>'21')::numeric <> 7
     or (v_box->>'168')::numeric <> 200 or (v_box->>'170')::numeric <> 1 or (v_box->>'27')::numeric <> 328 then
    raise exception 'PRUEBA REQ1 · C: el 303 calculado no lleva el recargo: %', v_box;
  end if;
  if exists (select 1 from public.tax_return_check where tax_return_id = v_r and check_key = 'book_vs_303' and result = 'error') then
    raise exception 'PRUEBA REQ1 · C: con recargo normal, «book_vs_303» no debería estar en error: %', (select detail from public.tax_return_check where tax_return_id = v_r and check_key = 'book_vs_303');
  end if;
  raise notice 'REQ1 · B y C · el libro y el 303 llevan el recargo: [22]=1000 [24]=52 [19]=500 [21]=7 [168]=200 [170]=1 [27]=328';
  -- C2 · una venta con un recargo que no es el suyo: rojo y sin calcular
  insert into public.vat_book_entry (account_id, company_id, entry_id, book, invoice_type, issue_date, tax_base, tax_amount, surcharge_amount, qualification, tax_rate, source_type)
  values (v_acc, c, v_ent, 'issued', 'F1', '2026-10-18', 100, 21, 9, 'S1', 21, 'customer_invoice');
  perform public.conta_impuesto_303_calcular(c, 2026, '4T');
  select * into v_ret from public.tax_return_check where tax_return_id = v_r and check_key = 'book_vs_303';
  if v_ret.result <> 'error' or position('recargo' in v_ret.detail::text) = 0 then
    raise exception 'PRUEBA REQ1 · C2: un recargo que no cuadra debía dejar «book_vs_303» en rojo con «recargo»: % %', v_ret.result, v_ret.detail;
  end if;
  raise notice 'REQ1 · C2 · un recargo que no cuadra deja el 303 en rojo';
  -- D · empresa en recargo de equivalencia
  update public.company_tax_profile set vat_surcharge = true where company_id = c;
  perform public.conta_impuesto_303_calcular(c, 2026, '4T');
  if not exists (select 1 from public.tax_return_check where tax_return_id = v_r and check_key = 'book_vs_303' and position('empresa_recargo' in detail::text) > 0) then
    raise exception 'PRUEBA REQ1 · D: una empresa en recargo debía salir en rojo «empresa_recargo».';
  end if;
  raise notice 'REQ1 · D · la empresa en recargo sale en rojo';
end $$;

-- E · Sin recargo, lo de siempre -------------------------------------------------------------------------------------------
do $$
declare
  c constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
  v_ent uuid; v_acc uuid; v_box jsonb;
begin
  delete from public.vat_book_entry where company_id = c and issue_date between '2026-10-01' and '2026-12-31';
  select id, account_id into v_ent, v_acc from public.journal_entry where company_id = c order by id limit 1;
  insert into public.vat_book_entry (account_id, company_id, entry_id, book, invoice_type, issue_date, tax_base, tax_amount, qualification, tax_rate, source_type)
  values (v_acc, c, v_ent, 'issued', 'F1', '2026-10-15', 1000, 210, 'S1', 21, 'customer_invoice');
  select jsonb_object_agg(caja, valor) into v_box from public._conta_303_libro_por_casilla(c, 2026, '4T');
  if v_box <> '{"07": 1000.00, "09": 210.00}'::jsonb then raise exception 'PRUEBA REQ1 · E: sin recargo el libro cambió: %', v_box; end if;
  raise notice 'REQ1 · E · sin recargo, lo de siempre: %', v_box;
end $$;
rollback;
