-- supabase/staging/sql/20261221_req2_facturar_con_recargo_prueba.sql
--
-- SOLO STAGING. Prueba del REQ2 «facturar con recargo» (20261221T0930_8dgrav_req2_facturar_con_recargo), que el ensayo pone delante
-- en la misma sesión. Todo en una transacción con ROLLBACK: staging no cambia. Lo que cambia: public.conta_venta_guardar.
--
-- En la empresa de la gestoría de ejemplo (sus 477 enlazadas y su 303), como su usuario e1, con clientes inventados (T11). Por sus
-- CAMINOS (guardar, emitir, corregir y el 303):
--   1. Recargo a un cliente que NO está en recargo: no se guarda.
--   2. Cliente en recargo, una línea al 5 % (sin recargo que el 303 sepa poner): no se guarda.
--   3. Cliente en recargo: 100,00 al 21 % y 50,00 al 10 %, con recargo → se emite: I.V.A. 26,00, recargo 5,90 (5,20 + 0,70),
--      total 181,90; su asiento cuadra a 181,90 y la 477 suma 31,90; en el libro de IVA, 5,20 y 0,70 de recargo.
--   4. El 303 del trimestre: la [22]/[24] sube 100,00/5,20, la [19]/[21] 50,00/0,70, y la [07]/[09] y [04]/[06] su I.V.A.
--   5. «Corregir · importes» y se guarda con «recargo» a falso (como manda la pantalla): la rectificativa lleva el de la que corrige;
--      con el 21 % a 60,00 se emite por −40,00 / −8,40 / recargo −2,08 (total −50,48).
--   6. Sin la clave «recargo», un borrador con recargo se queda con él.
--   7. «Copiar» una emitida con recargo: la copia lo lleva.
--   8. «Modificar» una emitida para quitarle el recargo: no se deja (se corrige con una rectificativa).

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA REQ2F: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if strpos(pg_get_functiondef('public.conta_venta_guardar(uuid,uuid,jsonb,jsonb,text)'::regprocedure), 'REQ2') = 0 then
    raise exception 'PRUEBA REQ2F · 0: falta la 20261221T0930 delante.';
  end if;
end $$;
set local statement_timeout = '120s';
create temp table _r2 (k text primary key, v text) on commit drop;
grant all on _r2 to authenticated;

-- Preparar (como postgres): estimación directa (como la autónoma), los tipos y la 70x.
do $$
declare v_acc constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; v_e constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
  v_anio int := extract(year from (now() at time zone 'Europe/Madrid'))::int; v_per text := extract(quarter from (now() at time zone 'Europe/Madrid'))::int || 'T';
begin
  if not exists (select 1 from public.company_account_link k where k.company_id = v_e and k.entity = 'tax_rate' and k.role = 'repercutido') then
    raise exception 'PRUEBA REQ2F · 0: la empresa de ejemplo no tiene sus 477 enlazadas.';
  end if;
  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (v_e, v_acc, 'directa_simplificada')
  on conflict (company_id) do update set tax_regime = 'directa_simplificada';
  delete from public.tax_return where company_id = v_e and form_code = '303' and fiscal_year = v_anio and period = v_per;
  insert into _r2 values ('anio', v_anio::text), ('periodo', v_per),
    ('t21', (select id::text from public.tax_rate where company_id is null and treatment = 'taxed' and rate = 21 and surcharge_rate = 5.2 limit 1)),
    ('t10', (select id::text from public.tax_rate where company_id is null and treatment = 'taxed' and rate = 10 and surcharge_rate = 1.4 limit 1)),
    ('t5', (select id::text from public.tax_rate where company_id is null and treatment = 'taxed' and rate = 5 limit 1)),
    ('c7', (select id::text from public.company_account where company_id = v_e and code like '70%' order by code limit 1));
  if exists (select 1 from _r2 where v is null) then raise exception 'PRUEBA REQ2F · 0: falta algo de la empresa de ejemplo (%).', (select string_agg(k, ', ') from _r2 where v is null); end if;
end $$;

-- Como su usuario e1: los dos clientes.
select set_config('request.jwt.claims', json_build_object('sub', 'c0e20000-0000-4000-8000-0000000000e1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare v_acc constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; r jsonb;
begin
  r := public.party_save_customer(v_acc, null, 'Cliente Sin Recargo REQ2F', '12345678Z', '{}'::jsonb, 'Prueba REQ2F');
  insert into _r2 values ('sin', r->>'party_id');
  r := public.party_save_customer(v_acc, null, 'Tienda Con Recargo REQ2F', '87654321X', '{}'::jsonb, 'Prueba REQ2F');
  insert into _r2 values ('con', r->>'party_id');
end $$;
reset role;
-- El minorista en recargo (su ficha fiscal), como postgres.
do $$ begin
  insert into public.customer_fiscal (party_id, account_id, equivalence_surcharge)
  select p.id, p.account_id, true from public.party p where p.id = (select v::uuid from _r2 where k = 'con')
  on conflict (party_id) do update set equivalence_surcharge = true;
  if not exists (select 1 from public.customer_fiscal where party_id = (select v::uuid from _r2 where k = 'con') and equivalence_surcharge) then
    raise exception 'PRUEBA REQ2F · 0: no queda marcado el cliente en recargo.';
  end if;
end $$;

select set_config('request.jwt.claims', json_build_object('sub', 'c0e20000-0000-4000-8000-0000000000e1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare
  v_e constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
  v_anio int := (select v::int from _r2 where k = 'anio'); v_per text := (select v from _r2 where k = 'periodo');
  v_t21 uuid := (select v::uuid from _r2 where k = 't21'); v_t10 uuid := (select v::uuid from _r2 where k = 't10');
  v_t5 uuid := (select v::uuid from _r2 where k = 't5'); v_c7 uuid := (select v::uuid from _r2 where k = 'c7');
  v_sin uuid := (select v::uuid from _r2 where k = 'sin'); v_con uuid := (select v::uuid from _r2 where k = 'con');
  v_hoy date := (now() at time zone 'Europe/Madrid')::date;
  r jsonb; v_f uuid; v_r uuid; v_b uuid; v_d numeric; v_h numeric; v_477 numeric; c0 jsonb; c1 jsonb; c2 jsonb; v_ok boolean; v_rec numeric[];
  l21 jsonb := jsonb_build_object('concepto', 'Mercancía al 21 (prueba REQ2F)', 'cantidad', 1, 'descuento', 0, 'tipo_id', v_t21, 'cuenta_id', v_c7);
  l10 jsonb := jsonb_build_object('concepto', 'Mercancía al 10 (prueba REQ2F)', 'cantidad', 1, 'descuento', 0, 'tipo_id', v_t10, 'cuenta_id', v_c7);
 
begin
  c0 := public.conta_impuesto_303_calcular(v_e, v_anio, v_per) -> 'casillas';

  -- 1 · A un cliente que no está en recargo: no.
  v_ok := false;
  begin
    perform public.conta_venta_guardar(v_e, null, jsonb_build_object('cliente_id', v_sin, 'fecha', v_hoy, 'serie', 'F', 'recargo', true),
      jsonb_build_array(l21 || jsonb_build_object('precio', 100)), 'Prueba REQ2F');
  exception when others then v_ok := sqlerrm like '%solo va a un cliente en ese régimen%';
  end;
  if not v_ok then raise exception 'PRUEBA REQ2F · 1: se guardó (o falló por otra cosa) una factura con recargo a un cliente sin recargo.'; end if;
  raise notice '1 · a un cliente sin recargo, no se guarda';

  -- 2 · Una línea al 5 %: no.
  v_ok := false;
  begin
    perform public.conta_venta_guardar(v_e, null, jsonb_build_object('cliente_id', v_con, 'fecha', v_hoy, 'serie', 'F', 'recargo', true),
      jsonb_build_array(l21 || jsonb_build_object('precio', 100, 'tipo_id', v_t5)), 'Prueba REQ2F');
  exception when others then v_ok := sqlerrm like '%con recargo de equivalencia, el I.V.A. va al 21, 10 o 4 %';
  end;
  if not v_ok then raise exception 'PRUEBA REQ2F · 2: se guardó (o falló por otra cosa) una línea al 5 %% con recargo.'; end if;
  raise notice '2 · una línea al 5 %% con recargo, no se guarda';

  -- 3 · 100 al 21 % y 50 al 10 %, con recargo: se emite.
  r := public.conta_venta_guardar(v_e, null, jsonb_build_object('cliente_id', v_con, 'fecha', v_hoy, 'serie', 'F', 'recargo', true),
    jsonb_build_array(l21 || jsonb_build_object('precio', 100), l10 || jsonb_build_object('precio', 50)), 'Prueba REQ2F');
  v_f := (r->>'id')::uuid;
  r := public.conta_venta_emitir(v_f, 'Prueba REQ2F');
  if (select (base, tax, surcharge_amount, total) <> (150::numeric, 26::numeric, 5.9::numeric, 181.9::numeric) from public.customer_invoice where id = v_f) then
    raise exception 'PRUEBA REQ2F · 3: la factura no es 150,00 / 26,00 / 5,90 / 181,90 (es %).',
      (select base || ' / ' || tax || ' / ' || surcharge_amount || ' / ' || total from public.customer_invoice where id = v_f);
  end if;
  select sum(debit), sum(credit), sum(credit - debit) filter (where a.code like '477%') into v_d, v_h, v_477
    from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id = (r->>'asiento')::uuid;
  if v_d <> v_h or v_d <> 181.9 or v_477 <> 31.9 then raise exception 'PRUEBA REQ2F · 3: el asiento: debe %, haber %, 477 % (y era 181,90 y 31,90).', v_d, v_h, v_477; end if;
  select array_agg(surcharge_amount order by surcharge_amount) into v_rec from public.vat_book_entry where entry_id = (r->>'asiento')::uuid and book = 'issued';
  if v_rec is distinct from array[0.70, 5.20]::numeric[] then raise exception 'PRUEBA REQ2F · 3: el recargo en el libro de IVA es %, y era {0.70,5.20}.', v_rec; end if;
  raise notice '3 · % emitida: 150,00 + 26,00 + 5,90 = 181,90; asiento y libro bien', r->>'numero';

  -- 4 · El 303 del trimestre.
  c1 := public.conta_impuesto_303_calcular(v_e, v_anio, v_per) -> 'casillas';
  if coalesce((c1->>'22')::numeric, 0) - coalesce((c0->>'22')::numeric, 0) <> 100 or coalesce((c1->>'24')::numeric, 0) - coalesce((c0->>'24')::numeric, 0) <> 5.2
     or coalesce((c1->>'19')::numeric, 0) - coalesce((c0->>'19')::numeric, 0) <> 50 or coalesce((c1->>'21')::numeric, 0) - coalesce((c0->>'21')::numeric, 0) <> 0.7
     or coalesce((c1->>'07')::numeric, 0) - coalesce((c0->>'07')::numeric, 0) <> 100 or coalesce((c1->>'09')::numeric, 0) - coalesce((c0->>'09')::numeric, 0) <> 21
     or coalesce((c1->>'04')::numeric, 0) - coalesce((c0->>'04')::numeric, 0) <> 50 or coalesce((c1->>'06')::numeric, 0) - coalesce((c0->>'06')::numeric, 0) <> 5 then
    raise exception 'PRUEBA REQ2F · 4: el 303 no sube lo que toca: antes %, después %.', c0, c1;
  end if;
  raise notice '4 · el 303: [22]/[24] +100,00/+5,20, [19]/[21] +50,00/+0,70';

  -- 5 · La rectificativa lleva el recargo de la que corrige, aunque se guarde con «recargo» a falso.
  r := public.conta_venta_corregir(v_f, 'importes', 'Se facturó de más (prueba REQ2F)', 'Prueba REQ2F');
  v_r := (r->>'id')::uuid;
  perform public.conta_venta_guardar(v_e, v_r, jsonb_build_object('cliente_id', v_con, 'fecha', v_hoy, 'recargo', false, 'motivo', 'Se facturó de más (prueba REQ2F)'),
    jsonb_build_array(l21 || jsonb_build_object('precio', 60), l10 || jsonb_build_object('precio', 50)), 'Prueba REQ2F');
  if not (select surcharge from public.customer_invoice where id = v_r) then raise exception 'PRUEBA REQ2F · 5: la rectificativa perdió el recargo al guardarla.'; end if;
  r := public.conta_venta_emitir(v_r, 'Prueba REQ2F');
  if (select (base, tax, surcharge_amount, total) <> (-40::numeric, -8.4::numeric, -2.08::numeric, -50.48::numeric) from public.customer_invoice where id = v_r) then
    raise exception 'PRUEBA REQ2F · 5: la rectificativa no es −40,00 / −8,40 / −2,08 / −50,48 (es %).',
      (select base || ' / ' || tax || ' / ' || surcharge_amount || ' / ' || total from public.customer_invoice where id = v_r);
  end if;
  c2 := public.conta_impuesto_303_calcular(v_e, v_anio, v_per) -> 'casillas';
  if coalesce((c2->>'22')::numeric, 0) - coalesce((c0->>'22')::numeric, 0) <> 60 or coalesce((c2->>'24')::numeric, 0) - coalesce((c0->>'24')::numeric, 0) <> 3.12 then
    raise exception 'PRUEBA REQ2F · 5: tras la rectificativa, la [22]/[24] no queda en +60,00/+3,12: antes %, después %.', c0, c2;
  end if;
  raise notice '5 · rectificativa % con recargo −2,08; el 303 queda en [22] +60,00 y [24] +3,12', r->>'numero';

  -- 6 · Sin la clave «recargo», el borrador se queda con el suyo.
  r := public.conta_venta_guardar(v_e, null, jsonb_build_object('cliente_id', v_con, 'fecha', v_hoy, 'serie', 'F', 'recargo', true),
    jsonb_build_array(l21 || jsonb_build_object('precio', 10)), 'Prueba REQ2F');
  v_b := (r->>'id')::uuid;
  perform public.conta_venta_guardar(v_e, v_b, jsonb_build_object('cliente_id', v_con, 'fecha', v_hoy, 'serie', 'F'),
    jsonb_build_array(l21 || jsonb_build_object('precio', 20)), 'Prueba REQ2F');
  if (select (surcharge, surcharge_amount) <> (true, 1.04::numeric) from public.customer_invoice where id = v_b) then
    raise exception 'PRUEBA REQ2F · 6: sin la clave, el borrador queda con recargo % de %.', (select surcharge from public.customer_invoice where id = v_b), (select surcharge_amount from public.customer_invoice where id = v_b);
  end if;
  raise notice '6 · sin la clave «recargo», el borrador sigue con el suyo';

  -- 7 · «Copiar» la emitida: la copia lleva el recargo.
  r := public.conta_venta_copiar(v_f, 'Prueba REQ2F');
  if not (select surcharge from public.customer_invoice where id = (r->>'id')::uuid) then raise exception 'PRUEBA REQ2F · 7: la copia sale sin recargo.'; end if;
  raise notice '7 · la copia lleva el recargo';

  -- 8 · «Modificar» la emitida quitándole el recargo: no (se corrige con una rectificativa).
  v_ok := false;
  begin
    perform public.conta_venta_modificar_emitida(v_f, jsonb_build_object('recargo', false), null, null, false, 'Prueba REQ2F');
  exception when others then v_ok := sqlerrm like '%no se cambia: hazle una rectificativa%';
  end;
  if not v_ok then raise exception 'PRUEBA REQ2F · 8: se pudo quitar (o falló por otra cosa) el recargo de una emitida.'; end if;
  raise notice '8 · el recargo de una emitida no se cambia';
end $$;
reset role;
rollback;
