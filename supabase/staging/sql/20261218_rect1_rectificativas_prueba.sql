-- supabase/staging/sql/20261218_rect1_rectificativas_prueba.sql
--
-- SOLO STAGING. Prueba del RECT1 (20261218T0700_hw06fv_rect1_rectificativas), que el ensayo pone delante en la misma sesión.
-- Todo en una transacción con ROLLBACK: staging no cambia. Lo que cambia: public.conta_venta_guardar(uuid,uuid,jsonb,jsonb,text)
-- y public.conta_impuesto_303_cajas(public.vat_book_entry).
--
-- En la empresa de la gestoría de ejemplo (sus 477 enlazadas y su 303), como su usuario e1, puesta en estimación directa
-- (como la autónoma) y con lo de QBO inventado dentro de la transacción (T11), como en la prueba F27: la serie 2 con la
-- numeración de QBO, conectada con la facturación de ERP10, y ERP10 que ya va por la 19. Por sus CAMINOS:
--   1. Una factura de 100 € al 21 %, emitida, y «Corregir · importes»: la rectificativa se prepara en la serie 2.
--   2. Se cambian sus líneas (100 → 60) y se GUARDA: sigue en la serie 2 (antes pasaba a la «R»).
--   3. Se emite: la siguiente de ERP10 (la 20), por −40,00 de base y −8,40 de I.V.A.; su asiento cuadra.
--   4. En el libro de IVA: emitida, R4, S1, −40,00 / −8,40; y su casilla es la [07]/[09] (antes, ninguna: «rectificativa_expedida»).
--   5. El 303 del trimestre (conta_impuesto_303_calcular) baja 40,00 la [07] y 8,40 la [09] respecto a antes de la rectificativa,
--      y no dice nada de una rectificativa que no sabe dónde va.
--   6. La devolución de un día del TPV (R5 de un día) sigue en la [14]/[15].

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA RECT1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if strpos(pg_get_functiondef('public.conta_venta_guardar(uuid,uuid,jsonb,jsonb,text)'::regprocedure), 'RECT1') = 0
     or strpos(pg_get_functiondef('public.conta_impuesto_303_cajas(public.vat_book_entry)'::regprocedure), 'RECT1') = 0 then
    raise exception 'PRUEBA RECT1 · 0: falta la 20261218T0700 delante.';
  end if;
end $$;
set local statement_timeout = '120s';
create temp table _r1 (k text primary key, v text) on commit drop;
grant all on _r1 to authenticated;

-- Preparar (como postgres): estimación directa, la serie 2 de QBO y la conexión con la facturación de ERP10.
do $$
declare v_acc constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; v_e constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
  v_anio int := extract(year from (now() at time zone 'Europe/Madrid'))::int; v_con uuid;
begin
  if not exists (select 1 from public.company_account_link k where k.company_id = v_e and k.entity = 'tax_rate' and k.role = 'repercutido') then
    raise exception 'PRUEBA RECT1 · 0: la empresa de ejemplo no tiene sus 477 enlazadas.';
  end if;
  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (v_e, v_acc, 'directa_simplificada')
  on conflict (company_id) do update set tax_regime = 'directa_simplificada';
  delete from public.invoice_series where company_id = v_e and code = '2';
  insert into public.invoice_series (account_id, company_id, code, name, doc_type, digits, reset_yearly, starts_at, is_active, formato)
  values (v_acc, v_e, '2', 'Serie 2', 'invoice', 6, true, 1, true, '{año}/{serie}/{número}');
  delete from public.customer_invoice_counter where company_id = v_e and series_code = '2';
  select id into v_con from public.connector where code = 'diezrec';
  if v_con is null then raise exception 'PRUEBA RECT1 · 0: falta el conector diezrec (Q10).'; end if;
  delete from public.account_connector where company_id = v_e and connector_id = v_con;
  insert into public.account_connector (account_id, connector_id, scope, company_id, external_account_id, status, config, created_by_name)
  values (v_acc, v_con, 'company', v_e, '1000', 'connected', '{}'::jsonb, 'Prueba RECT1');
  delete from public.conta_cegid_factura where company_id = v_e and ejercicio = v_anio and serie = '2';
  delete from public.conta_cegid_serie_leida where company_id = v_e and ejercicio = v_anio and serie = '2';
  insert into public.conta_cegid_serie_leida (company_id, account_id, ejercicio, serie, ultimo, leido_at) values (v_e, v_acc, v_anio, '2', 19, now());
  delete from public.tax_return where company_id = v_e and form_code = '303' and fiscal_year = v_anio
     and period = 'T' || extract(quarter from (now() at time zone 'Europe/Madrid'))::int;
  insert into _r1 values ('anio', v_anio::text), ('periodo', extract(quarter from (now() at time zone 'Europe/Madrid'))::int || 'T'),
    ('t21', (select id::text from public.tax_rate where code = 'iva_general' and company_id is null)),
    ('c7', (select id::text from public.company_account where company_id = v_e and code like '70%' order by code limit 1));
  if exists (select 1 from _r1 where v is null) then raise exception 'PRUEBA RECT1 · 0: falta algo de la empresa de ejemplo (%).', (select string_agg(k, ', ') from _r1 where v is null); end if;
end $$;

-- Como su usuario e1.
select set_config('request.jwt.claims', json_build_object('sub', 'c0e20000-0000-4000-8000-0000000000e1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare
  v_acc constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; v_e constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
  v_anio int := (select v::int from _r1 where k = 'anio'); v_per text := (select v from _r1 where k = 'periodo');
  v_t21 uuid := (select v::uuid from _r1 where k = 't21'); v_c7 uuid := (select v::uuid from _r1 where k = 'c7');
  v_hoy date := (now() at time zone 'Europe/Madrid')::date;
  v_cli uuid; r jsonb; v_f uuid; v_r uuid; v_d numeric; v_h numeric; c0 jsonb; c1 jsonb; v_vbe public.vat_book_entry;
  linea jsonb := jsonb_build_object('concepto', 'Cuota de gestoría (prueba RECT1)', 'cantidad', 1, 'descuento', 0, 'tipo_id', v_t21, 'cuenta_id', v_c7);
begin
  -- 1 · La factura y su rectificativa, preparada en la serie 2.
  r := public.party_save_customer(v_acc, null, 'Cliente Prueba RECT1', '12345678Z', '{}'::jsonb, 'Prueba RECT1');
  v_cli := (r->>'party_id')::uuid;
  r := public.conta_venta_guardar(v_e, null, jsonb_build_object('cliente_id', v_cli, 'fecha', v_hoy, 'serie', 'F'), jsonb_build_array(linea || jsonb_build_object('precio', 100)), 'Prueba RECT1');
  v_f := (r->>'id')::uuid;
  perform public.conta_venta_emitir(v_f, 'Prueba RECT1');
  c0 := public.conta_impuesto_303_calcular(v_e, v_anio, v_per) -> 'casillas';
  r := public.conta_venta_corregir(v_f, 'importes', 'Se cobró de más (prueba RECT1)', 'Prueba RECT1');
  v_r := (r->>'id')::uuid;
  if (select series_code from public.customer_invoice where id = v_r) <> '2' then
    raise exception 'PRUEBA RECT1 · 1: la rectificativa se prepara en la serie % y no en la 2.', (select series_code from public.customer_invoice where id = v_r);
  end if;
  raise notice '1 · la rectificativa, preparada en la serie 2';

  -- 2 · Sus líneas cambian (100 → 60) y se guarda: sigue en la serie 2.
  perform public.conta_venta_guardar(v_e, v_r, jsonb_build_object('cliente_id', v_cli, 'fecha', v_hoy, 'motivo', 'Se cobró de más (prueba RECT1)'),
    jsonb_build_array(linea || jsonb_build_object('precio', 60)), 'Prueba RECT1');
  if (select series_code from public.customer_invoice where id = v_r) <> '2' then
    raise exception 'PRUEBA RECT1 · 2: al guardarla pasa a la serie % (y no sigue en la 2).', (select series_code from public.customer_invoice where id = v_r);
  end if;
  raise notice '2 · guardada con sus líneas nuevas, sigue en la serie 2';

  -- 3 · Emitida: la 20 de la serie 2, por la diferencia (−40,00 y −8,40).
  r := public.conta_venta_emitir(v_r, 'Prueba RECT1');
  if r->>'numero' <> v_anio || '/2/20' then raise exception 'PRUEBA RECT1 · 3: el número es % y no %/2/20.', r->>'numero', v_anio; end if;
  if (select (base, tax, total) <> (-40.00::numeric, -8.40::numeric, -48.40::numeric) from public.customer_invoice where id = v_r) then
    raise exception 'PRUEBA RECT1 · 3: la rectificativa no es de −40,00 / −8,40 / −48,40 (es %).', (select base || ' / ' || tax || ' / ' || total from public.customer_invoice where id = v_r);
  end if;
  select sum(debit), sum(credit) into v_d, v_h from public.journal_line where entry_id = (r->>'asiento')::uuid;
  if v_d <> v_h or v_d <> 48.4 then raise exception 'PRUEBA RECT1 · 3: el asiento no cuadra a 48,40 (debe %, haber %).', v_d, v_h; end if;
  raise notice '3 · %, −48,40, con su asiento', r->>'numero';

  -- 4 · El libro de IVA y su casilla.
  select * into v_vbe from public.vat_book_entry where entry_id = (r->>'asiento')::uuid and book = 'issued';
  if v_vbe.id is null then raise exception 'PRUEBA RECT1 · 4: la rectificativa no está en el libro de IVA.'; end if;
  if v_vbe.invoice_type <> 'R4' or v_vbe.qualification <> 'S1' or v_vbe.tax_base <> -40 or v_vbe.tax_amount <> -8.4 then
    raise exception 'PRUEBA RECT1 · 4: en el libro va como % / % / % / %.', v_vbe.invoice_type, v_vbe.qualification, v_vbe.tax_base, v_vbe.tax_amount;
  end if;
  insert into _r1 values ('vbe', v_vbe.id::text);
  raise notice '4 · en el libro: R4, S1, −40,00 / −8,40';

  -- 5 · El 303 del trimestre: la [07] baja 40,00 y la [09] 8,40.
  c1 := public.conta_impuesto_303_calcular(v_e, v_anio, v_per) -> 'casillas';
  if coalesce((c1->>'07')::numeric, 0) - coalesce((c0->>'07')::numeric, 0) <> -40 or coalesce((c1->>'09')::numeric, 0) - coalesce((c0->>'09')::numeric, 0) <> -8.4 then
    raise exception 'PRUEBA RECT1 · 5: la [07] pasa de % a % y la [09] de % a %.', c0->>'07', c1->>'07', c0->>'09', c1->>'09';
  end if;
  if coalesce((c1->>'14')::numeric, 0) <> coalesce((c0->>'14')::numeric, 0) then raise exception 'PRUEBA RECT1 · 5: se ha movido la [14].'; end if;
  raise notice '5 · el 303: la [07] de % a %, la [09] de % a %', c0->>'07', c1->>'07', c0->>'09', c1->>'09';
end $$;
reset role;

-- 4 y 6 · Sus casillas (conta_impuesto_303_cajas es interna: como postgres).
do $$
declare v_vbe public.vat_book_entry; v_cajas text[]; v_no text;
begin
  select * into v_vbe from public.vat_book_entry where id = (select v::uuid from _r1 where k = 'vbe');
  select x.no_sabe, x.cajas into v_no, v_cajas from public.conta_impuesto_303_cajas(v_vbe) x;
  if v_no is not null or v_cajas <> array['07', '09'] then raise exception 'PRUEBA RECT1 · 4: sus casillas son % (no sabe: %).', v_cajas, v_no; end if;
  raise notice '4 · su casilla: la [07]/[09]';
  -- 6 · La devolución de un día del TPV sigue en la [14]/[15].
  v_vbe.invoice_type := 'R5'; v_vbe.source_type := 'sales_day';
  select x.no_sabe, x.cajas into v_no, v_cajas from public.conta_impuesto_303_cajas(v_vbe) x;
  if v_no is not null or v_cajas <> array['14', '15'] then raise exception 'PRUEBA RECT1 · 6: la R5 de un día va a % (no sabe: %).', v_cajas, v_no; end if;
  raise notice '6 · la R5 de un día del TPV, en la [14]/[15]';
end $$;
rollback;
