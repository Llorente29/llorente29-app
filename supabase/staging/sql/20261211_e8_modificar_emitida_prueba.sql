-- supabase/staging/sql/20261211_e8_modificar_emitida_prueba.sql
--
-- SOLO STAGING. Prueba del E8 (20261211T1530_e8_modificar_emitida), que el ensayo de staging pone delante en la misma
-- sesión. Todo en una transacción con ROLLBACK: staging no cambia. Lo nuevo: public._conta_venta_e8_apuntes(uuid,text,text),
-- public._conta_venta_e8_cobros(uuid), public.conta_venta_se_puede_modificar(uuid),
-- public.conta_venta_modificar_emitida(uuid,jsonb,jsonb,jsonb,boolean,text) y public.conta_venta_erp10_ya_cambiada(uuid,text).
--
-- En la gestoría de la cuenta del núcleo (semilla K02), como su usuario. Con la forma del caso que lo originó (una factura
-- emitida a la persona en vez de a su sociedad, con dos cobros ya enlazados), todo INVENTADO (T11): «Persona Inventada E8»,
-- «Sociedad Inventada E8 S.L.», NIF de prueba que empiezan por ceros. Por sus CAMINOS (la factura se hace con
-- conta_venta_guardar y conta_venta_emitir, y los cobros con conta_venta_cobrar, como en la pantalla):
--   1. Se puede: las tres condiciones en verde; la 2.ª factura detrás, encadenada a la 1.ª.
--   2. Cambiar el cliente con dos cobros enlazados: el mismo número; la factura con el cliente nuevo y sus datos de su
--      ficha; su asiento con la 430 nueva; los dos cobros siguen enlazados y sus apuntes pasan a la 430 nueva (la de antes
--      queda a cero con estos asientos); la cadena entera bien; el libro con el nombre nuevo; el historial en la factura y
--      en cada asiento («Modificar»); la huella de la factura no cambia (no lleva el cliente).
--   3. Cambiar las líneas: el asiento rehecho (705 y 477 con lo nuevo, la 430 con el total), la huella de la factura nueva
--      y la de la de detrás vuelta a encadenar; por debajo de lo cobrado, NO (y no cambia nada).
--   4. Volver a lo de antes (regla 31): la misma huella de la factura y los mismos apuntes que al emitirla.
--   5. Sin cambios: no deja historial.
--   6. No se puede: enviada a VeriFactu, IVA presentado y enviada al cliente, cada una con su frase; y modificar, entonces,
--      para con esa frase sin tocar nada.
--   7. ERP10: salida, lo avisa, queda «falta cambiarla» y «Ya está cambiada» lo quita.
--   8. La vuelta atrás: quita lo nuevo.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA E8: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_venta_modificar_emitida(uuid,jsonb,jsonb,jsonb,boolean,text)') is null then
    raise exception 'PRUEBA E8 · 0: falta la 1530 delante.';
  end if;
  if not exists (select 1 from public.company where id = 'c0e20000-0000-4000-8000-0000000000e3') then
    raise exception 'PRUEBA E8 · 0: falta la gestoría del núcleo (seed_k02_nucleo_staging.sql).';
  end if;
end $$;
set local statement_timeout = '120s';
create temp table _e8 (clave text primary key, valor text) on commit drop;
grant all on _e8 to authenticated;

-- 0 · Los dos clientes, inventados (como postgres) --------------------------------------------------------------------
do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
  v_p1 uuid := gen_random_uuid(); v_p2 uuid := gen_random_uuid(); v_iva uuid; v_705 uuid;
begin
  if public._conta_cadena_rota(emp) <> 0 then raise exception 'PRUEBA E8 · 0: la cadena de la gestoría ya está rota en esta base.'; end if;
  insert into public.party (id, account_id, name, tax_id) values (v_p1, a, 'Persona Inventada E8', '00000001R'), (v_p2, a, 'SOCIEDAD INVENTADA E8 S.L.', '00000002W');
  insert into public.customer_fiscal (party_id, account_id, legal_name, fiscal_street, fiscal_postal_code, fiscal_city, fiscal_province, country_code) values
    (v_p1, a, 'Persona Inventada E8', 'Calle Inventada 1', '28003', 'Madrid', 'Madrid', 'ES'),
    (v_p2, a, 'SOCIEDAD INVENTADA E8 S.L.', 'Calle Inventada 61', '28006', 'Madrid', 'Madrid', 'ES');
  select id into v_iva from public.tax_rate where code = 'iva_general' and rate = 21 and company_id is null order by valid_from desc limit 1;
  select id into v_705 from public.company_account where company_id = emp and code like '70%' and status = 'activa' order by code limit 1;
  if v_iva is null or v_705 is null then raise exception 'PRUEBA E8 · 0: sin IVA al 21 %% o sin una 70x en la gestoría.'; end if;
  -- La caja, para los cobros en efectivo de la prueba (conta_venta_cobrar hace su asiento: 570 a 430).
  if not exists (select 1 from public.company_account where company_id = emp and coalesce(template_code, code) like '570%') then
    insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source)
    select a, emp, c.plan, '57000001', '570', 'Caja de prueba E8', 'own', 'manual' from public.company_account c where c.company_id = emp and c.code = '57200001';
  end if;
  insert into _e8 values ('p1', v_p1), ('p2', v_p2), ('iva', v_iva), ('705', v_705);
end $$;

select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;

-- 1 · Dos facturas emitidas por el camino de la pantalla y dos cobros de la primera -------------------------------------
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; v_r jsonb; v_f1 uuid; v_f2 uuid; v_se jsonb;
  v_iva text := (select valor from _e8 where clave = 'iva'); v_705 text := (select valor from _e8 where clave = '705');
begin
  v_r := public.conta_venta_guardar(emp, null, jsonb_build_object('cliente_id', (select valor from _e8 where clave = 'p1'), 'fecha', '2026-11-30'),
    jsonb_build_array(jsonb_build_object('concepto', 'Gestoría mensual', 'cantidad', 1, 'precio', 180, 'tipo_id', v_iva, 'cuenta_id', v_705),
                      jsonb_build_object('concepto', 'Gestión laboral, octubre', 'cantidad', 1, 'precio', 20, 'tipo_id', v_iva, 'cuenta_id', v_705)), 'Prueba E8');
  v_f1 := (v_r->>'id')::uuid;
  perform public.conta_venta_emitir(v_f1, 'Prueba E8');
  v_r := public.conta_venta_guardar(emp, null, jsonb_build_object('cliente_id', (select valor from _e8 where clave = 'p2'), 'fecha', '2026-11-30'),
    jsonb_build_array(jsonb_build_object('concepto', 'Otra cuota', 'cantidad', 1, 'precio', 50, 'tipo_id', v_iva, 'cuenta_id', v_705)), 'Prueba E8');
  v_f2 := (v_r->>'id')::uuid;
  perform public.conta_venta_emitir(v_f2, 'Prueba E8');
  perform public.conta_venta_cobrar(v_f1, '2026-12-03', 24.20, 'efectivo', null, 'Prueba E8');
  perform public.conta_venta_cobrar(v_f1, '2026-12-05', 217.80, 'efectivo', null, 'Prueba E8');
  insert into _e8 values ('f1', v_f1), ('f2', v_f2),
    ('num', (select number_text from public.customer_invoice where id = v_f1)), ('hash0', (select hash from public.customer_invoice where id = v_f1)),
    ('lin0', (select string_agg(a.code || ':' || l.debit || ':' || l.credit, ',' order by l.position) from public.journal_line l join public.company_account a on a.id = l.company_account_id
               where l.entry_id = (select entry_id from public.customer_invoice where id = v_f1)));
  if (select total from public.customer_invoice where id = v_f1) <> 242 then raise exception 'PRUEBA E8 · 1: la factura no es de 242 €'; end if;
  if (select prev_hash from public.customer_invoice where id = v_f2) is distinct from (select hash from public.customer_invoice where id = v_f1) then
    raise exception 'PRUEBA E8 · 1: la 2.ª no va encadenada detrás de la 1.ª (esta base no sirve para la prueba de la huella)';
  end if;
  v_se := public.conta_venta_se_puede_modificar(v_f1);
  if not (v_se->>'puede')::boolean or (v_se->>'cobros')::int <> 2 or jsonb_array_length(v_se->'cobros_detalle') <> 2
     or (select sum((x->>'importe')::numeric) from jsonb_array_elements(v_se->'cobros_detalle') x) <> 242
     or not (v_se->'condiciones'->'verifactu'->>'ok')::boolean or not (v_se->'condiciones'->'trimestre'->>'ok')::boolean or not (v_se->'condiciones'->'enviada'->>'ok')::boolean then
    raise exception 'PRUEBA E8 · 1: tendría que poderse, con dos cobros: %', v_se;
  end if;
  raise notice 'PRUEBA E8 · 1: dos emitidas encadenadas y dos cobros; se puede modificar (%).', v_se->'condiciones';
end $$;

-- 2 · Cambiar el cliente, con sus dos cobros enlazados ------------------------------------------------------------------
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; v_f1 uuid := (select valor::uuid from _e8 where clave = 'f1');
  v_p1 uuid := (select valor::uuid from _e8 where clave = 'p1'); v_p2 uuid := (select valor::uuid from _e8 where clave = 'p2');
  v_r jsonb; v_c1 uuid; v_c2 uuid; v_ent uuid; v_cobros uuid[]; v_f public.customer_invoice;
begin
  select a.id into v_c1 from public.company_account_link k join public.company_account a on a.id = k.company_account_id where k.company_id = emp and k.entity = 'customer' and k.entity_id = v_p1::text and k.role = 'principal';
  v_cobros := (select array_agg(p.entry_id order by p.entry_id) from public.customer_invoice_payment p where p.invoice_id = v_f1);
  v_r := public.conta_venta_modificar_emitida(v_f1, jsonb_build_object('cliente_id', v_p2), null, null, true, 'Prueba E8');
  select a.id into v_c2 from public.company_account_link k join public.company_account a on a.id = k.company_account_id where k.company_id = emp and k.entity = 'customer' and k.entity_id = v_p2::text and k.role = 'principal';
  select * into v_f from public.customer_invoice where id = v_f1;
  v_ent := v_f.entry_id;
  if v_f.number_text <> (select valor from _e8 where clave = 'num') then raise exception 'PRUEBA E8 · 2: ha cambiado el número'; end if;
  if v_f.party_id <> v_p2 or v_f.customer->>'nombre' <> 'SOCIEDAD INVENTADA E8 S.L.' or v_f.customer->>'nif' <> '00000002W' or v_f.customer->>'cp' <> '28006' then
    raise exception 'PRUEBA E8 · 2: el cliente de la factura no es el nuevo con los datos de su ficha: %', v_f.customer;
  end if;
  if v_f.hash <> (select valor from _e8 where clave = 'hash0') then raise exception 'PRUEBA E8 · 2: la huella de la factura ha cambiado (no lleva el cliente)'; end if;
  if v_f.pdf_path is not null then raise exception 'PRUEBA E8 · 2: el PDF tiene que quedar por rehacer'; end if;
  if not exists (select 1 from public.journal_line where entry_id = v_ent and company_account_id = v_c2 and debit = 242)
     or exists (select 1 from public.journal_line where entry_id = v_ent and company_account_id = v_c1) then
    raise exception 'PRUEBA E8 · 2: el asiento de la factura no lleva la 430 nueva';
  end if;
  if (public.conta_venta_se_puede_modificar(v_f1)->>'cobros')::int <> 2 or cardinality(v_cobros) <> 2 then raise exception 'PRUEBA E8 · 2: los cobros han dejado de estar enlazados'; end if;
  if (select count(*) from public.journal_line where entry_id = any (v_cobros) and company_account_id = v_c2 and credit > 0) <> 2
     or exists (select 1 from public.journal_line where entry_id = any (v_cobros) and company_account_id = v_c1) then
    raise exception 'PRUEBA E8 · 2: los apuntes de los cobros no han pasado a la 430 nueva';
  end if;
  if (select coalesce(sum(debit - credit), 0) from public.journal_line where company_account_id = v_c1 and entry_id in (select v_ent union select unnest(v_cobros))) <> 0
     or (select sum(debit - credit) from public.journal_line where company_account_id = v_c2 and entry_id in (select v_ent union select unnest(v_cobros))) <> 0 then
    raise exception 'PRUEBA E8 · 2: con la factura y sus cobros, las dos 430 tienen que quedar a cero';
  end if;
  if exists (select 1 from public.vat_book_entry where entry_id = v_ent and counterpart_name is distinct from 'SOCIEDAD INVENTADA E8 S.L.') or not exists (select 1 from public.vat_book_entry where entry_id = v_ent) then
    raise exception 'PRUEBA E8 · 2: el libro de IVA no lleva el cliente nuevo';
  end if;
  if (select count(*) from public.conta_asiento_modificado where entry_id in (select v_ent union select unnest(v_cobros))) <> 3 then
    raise exception 'PRUEBA E8 · 2: falta el historial «Modificar» de algún asiento';
  end if;
  if not exists (select 1 from public.customer_invoice_event where invoice_id = v_f1 and kind = 'modificada' and detail->'cambios'->0->>'campo' = 'cliente'
                   and detail->'antes'->'factura'->'cliente'->>'nombre' = 'Persona Inventada E8') then
    raise exception 'PRUEBA E8 · 2: el historial de la factura no dice el cliente de antes';
  end if;
  if (public.conta_venta_se_puede_modificar(v_f1)->'modificada'->>'quien') is null then raise exception 'PRUEBA E8 · 2: la ficha no sabe que está modificada'; end if;
  raise notice 'PRUEBA E8 · 2: %', v_r->>'texto';
end $$;

reset role;
do $$ begin
  if public._conta_cadena_rota('c0e20000-0000-4000-8000-0000000000e3') <> 0 then raise exception 'PRUEBA E8 · 2: la cadena de huellas de los asientos no cuadra'; end if;
end $$;
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;

-- 3 · Cambiar las líneas: asiento y huellas; por debajo de lo cobrado, no -----------------------------------------------
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; v_f1 uuid := (select valor::uuid from _e8 where clave = 'f1');
  v_f2 uuid := (select valor::uuid from _e8 where clave = 'f2'); v_r jsonb; v_ent uuid; v_h1 text; v_h2 text; v_n int;
  v_iva text := (select valor from _e8 where clave = 'iva'); v_705 text := (select valor from _e8 where clave = '705');
begin
  v_h2 := (select hash from public.customer_invoice where id = v_f2);
  begin
    perform public.conta_venta_modificar_emitida(v_f1, '{}'::jsonb,
      jsonb_build_array(jsonb_build_object('concepto', 'Gestoría mensual', 'cantidad', 1, 'precio', 100, 'tipo_id', v_iva, 'cuenta_id', v_705)), null, false, 'Prueba E8');
    raise exception 'PRUEBA E8 · 3: ha dejado bajar el total por debajo de lo cobrado';
  exception when sqlstate '23514' then
    if sqlerrm not like 'Tiene % cobrados%' then raise; end if;
  end;
  if (select total from public.customer_invoice where id = v_f1) <> 242 then raise exception 'PRUEBA E8 · 3: el intento fallido ha cambiado algo'; end if;
  v_r := public.conta_venta_modificar_emitida(v_f1, '{}'::jsonb,
    jsonb_build_array(jsonb_build_object('concepto', 'Gestoría mensual', 'cantidad', 1, 'precio', 200, 'tipo_id', v_iva, 'cuenta_id', v_705),
                      jsonb_build_object('concepto', 'Gestión laboral, octubre', 'cantidad', 1, 'precio', 20, 'tipo_id', v_iva, 'cuenta_id', v_705)), null, false, 'Prueba E8');
  select entry_id, hash into v_ent, v_h1 from public.customer_invoice where id = v_f1;
  if (select total from public.customer_invoice where id = v_f1) <> 266.20 then raise exception 'PRUEBA E8 · 3: el total no es 266,20'; end if;
  if (select sum(debit) from public.journal_line where entry_id = v_ent) <> 266.20 or (select sum(credit) from public.journal_line where entry_id = v_ent) <> 266.20
     or not exists (select 1 from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id = v_ent and a.code like '477%' and l.credit = 46.20)
     or not exists (select 1 from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id = v_ent and a.code like '70%' and l.credit = 220) then
    raise exception 'PRUEBA E8 · 3: el asiento no se ha rehecho con las líneas nuevas';
  end if;
  if v_h1 = (select valor from _e8 where clave = 'hash0') then raise exception 'PRUEBA E8 · 3: la huella de la factura tenía que cambiar (cambia el total)'; end if;
  if (select prev_hash from public.customer_invoice where id = v_f2) is distinct from v_h1 or (select hash from public.customer_invoice where id = v_f2) = v_h2
     or (select f.hash is distinct from encode(sha256(convert_to(concat_ws('|', (select tax_id from public.company where id = emp),
          f.number_text, f.issue_date::text, f.total::text, v_h1), 'UTF8')), 'hex') from public.customer_invoice f where f.id = v_f2) then
    raise exception 'PRUEBA E8 · 3: la de detrás no ha vuelto a encadenarse';
  end if;
  select count(*) into v_n from public.vat_book_entry where entry_id = v_ent and tax_base = 220;
  if v_n <> 1 then raise exception 'PRUEBA E8 · 3: el libro no lleva la base nueva (% filas)', v_n; end if;
  raise notice 'PRUEBA E8 · 3: %', v_r->>'texto';
end $$;

reset role;
do $$ begin
  if public._conta_cadena_rota('c0e20000-0000-4000-8000-0000000000e3') <> 0 then raise exception 'PRUEBA E8 · 3: la cadena de huellas de los asientos no cuadra'; end if;
end $$;
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;

-- 4 · Volver a lo de antes (regla 31) y 5 · sin cambios -----------------------------------------------------------------
do $$
declare v_f1 uuid := (select valor::uuid from _e8 where clave = 'f1'); v_ev int; v_r jsonb;
  v_iva text := (select valor from _e8 where clave = 'iva'); v_705 text := (select valor from _e8 where clave = '705');
begin
  perform public.conta_venta_modificar_emitida(v_f1, jsonb_build_object('cliente_id', (select valor from _e8 where clave = 'p1')),
    jsonb_build_array(jsonb_build_object('concepto', 'Gestoría mensual', 'cantidad', 1, 'precio', 180, 'tipo_id', v_iva, 'cuenta_id', v_705),
                      jsonb_build_object('concepto', 'Gestión laboral, octubre', 'cantidad', 1, 'precio', 20, 'tipo_id', v_iva, 'cuenta_id', v_705)), null, false, 'Prueba E8');
  if (select hash from public.customer_invoice where id = v_f1) <> (select valor from _e8 where clave = 'hash0')
     or (select string_agg(a.code || ':' || l.debit || ':' || l.credit, ',' order by l.position) from public.journal_line l join public.company_account a on a.id = l.company_account_id
          where l.entry_id = (select entry_id from public.customer_invoice where id = v_f1)) <> (select valor from _e8 where clave = 'lin0') then
    raise exception 'PRUEBA E8 · 4: devuelta a lo de antes, no tiene la huella y los apuntes de cuando se emitió';
  end if;
  select count(*) into v_ev from public.customer_invoice_event where invoice_id = v_f1 and kind = 'modificada';
  v_r := public.conta_venta_modificar_emitida(v_f1, jsonb_build_object('cliente_id', (select valor from _e8 where clave = 'p1')), null, null, false, 'Prueba E8');
  if not coalesce((v_r->>'nada')::boolean, false) or (select count(*) from public.customer_invoice_event where invoice_id = v_f1 and kind = 'modificada') <> v_ev then
    raise exception 'PRUEBA E8 · 5: sin cambios ha dejado historial';
  end if;
  raise notice 'PRUEBA E8 · 4 y 5: vuelta a lo de antes con la misma huella; sin cambios, sin historial.';
end $$;

-- 6 · No se puede: VeriFactu, IVA presentado, enviada al cliente --------------------------------------------------------
reset role;
create temp table _e8_no (motivo text, frase text) on commit drop;
grant all on _e8_no to authenticated;
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0';
  v_f1 uuid := (select valor::uuid from _e8 where clave = 'f1'); v_se jsonb; v_tr uuid;
begin
  -- VeriFactu
  -- Su registro de VeriFactu, aceptado el 02/12 (inventado, sin disparadores: no sale a ninguna parte).
  set local session_replication_role = replica;
  insert into public.verifactu_registro (id, account_id, company_id, entorno, tipo, origen, invoice_id, nif_emisor, nombre_emisor, num_serie, fecha_expedicion,
                                         tipo_factura, desglose, cuota_total, importe_total, primer_registro, fecha_hora_huso, generado_at, cadena_huella, huella,
                                         estado, respondido_at)
  select 'e8000000-0000-4000-8000-0000000000f1', a, emp, 'pruebas', 'alta', 'factura', v_f1, '00000000T', 'Gestoría de prueba', f.number_text, f.issue_date,
         'F1', '[]'::jsonb, f.tax, f.total, true, '2026-12-02T10:00:00+01:00', '2026-12-02 10:00+01', 'prueba E8', repeat('A', 64), 'correcto', '2026-12-02 10:00+01'
    from public.customer_invoice f where f.id = v_f1;
  set local session_replication_role = origin;
  perform set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
  v_se := public.conta_venta_se_puede_modificar(v_f1);
  insert into _e8_no values (v_se->>'motivo', v_se->>'porque');
  set local session_replication_role = replica;
  delete from public.verifactu_registro where id = 'e8000000-0000-4000-8000-0000000000f1';
  set local session_replication_role = origin;
  -- IVA presentado
  insert into public.tax_return (account_id, company_id, form_code, fiscal_year, period, cadence, status, filed_at, due_date, filed_via, aeat_csv, result_kind, amount)
  values (a, emp, '303', 2026, '4T', 'quarterly', 'filed', now(), '2027-01-30', 'outside', 'PRUEBAE8000000000', 'zero', 0) returning id into v_tr;
  v_se := public.conta_venta_se_puede_modificar(v_f1);
  insert into _e8_no values (v_se->>'motivo', v_se->>'porque');
  delete from public.tax_return where id = v_tr;
  -- Enviada al cliente
  update public.customer_invoice set sent_at = '2026-12-01 09:00+01' where id = v_f1;
  v_se := public.conta_venta_se_puede_modificar(v_f1);
  insert into _e8_no values (v_se->>'motivo', v_se->>'porque');
end $$;
do $$
declare r record; v_n int := 0;
begin
  for r in select * from _e8_no loop v_n := v_n + 1; raise notice 'PRUEBA E8 · 6: % — %', r.motivo, r.frase; end loop;
  if v_n <> 3 or not exists (select 1 from _e8_no where motivo = 'verifactu' and frase = 'Esta factura ya se envió a VeriFactu el 02/12/2026.')
     or not exists (select 1 from _e8_no where motivo = 'trimestre' and frase = 'El IVA del trimestre 4T ya está presentado.')
     or not exists (select 1 from _e8_no where motivo = 'enviada' and frase = 'Esta factura ya se envió al cliente el 01/12/2026.') then
    raise exception 'PRUEBA E8 · 6: las tres frases de «no se puede» no son las que dicen por qué';
  end if;
end $$;
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare v_f1 uuid := (select valor::uuid from _e8 where clave = 'f1'); v_h text := (select hash from public.customer_invoice where id = v_f1);
begin
  begin
    perform public.conta_venta_modificar_emitida(v_f1, jsonb_build_object('fecha', '2026-11-29'), null, null, false, 'Prueba E8');
    raise exception 'PRUEBA E8 · 6: ha dejado modificar una enviada al cliente';
  exception when sqlstate '23514' then
    if sqlerrm <> 'Esta factura ya se envió al cliente el 01/12/2026.' then raise; end if;
  end;
  if (select issue_date from public.customer_invoice where id = v_f1) <> '2026-11-30' or (select hash from public.customer_invoice where id = v_f1) <> v_h then
    raise exception 'PRUEBA E8 · 6: el intento ha tocado la factura';
  end if;
  raise notice 'PRUEBA E8 · 6: modificar la enviada para con su frase y no toca nada.';
end $$;

-- 7 · ERP10: salida, avisa y queda pendiente hasta «Ya está cambiada» --------------------------------------------------
reset role;
-- Como si su asiento ya estuviera en ERP10 (la marca que mira _conta_k10c_en_erp10), sin tocar ERP10.
insert into public.conta_erp10_envio (account_id, company_id, entry_id, clase, estado, erp10_ejercicio, erp10_serie, erp10_documento)
select 'c0e20000-0000-4000-8000-0000000000e0', 'c0e20000-0000-4000-8000-0000000000e3', entry_id, 'emitida', 'en_erp10', 2026, 1, 999001
  from public.customer_invoice where id = (select valor::uuid from _e8 where clave = 'f2');
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare v_f2 uuid := (select valor::uuid from _e8 where clave = 'f2'); v_se jsonb; v_r jsonb;
  v_iva text := (select valor from _e8 where clave = 'iva'); v_705 text := (select valor from _e8 where clave = '705');
begin
  v_se := public.conta_venta_se_puede_modificar(v_f2);
  if not (v_se->>'puede')::boolean or not (v_se->>'erp10')::boolean then raise exception 'PRUEBA E8 · 7: tendría que poderse y decir que salió a ERP10: %', v_se; end if;
  v_r := public.conta_venta_modificar_emitida(v_f2, '{}'::jsonb,
    jsonb_build_array(jsonb_build_object('concepto', 'Otra cuota (corregida)', 'cantidad', 1, 'precio', 50, 'tipo_id', v_iva, 'cuenta_id', v_705)), null, false, 'Prueba E8');
  if v_r->>'texto' not like '%Ya salió a ERP10: cámbiala también allí.' then raise exception 'PRUEBA E8 · 7: no avisa de ERP10: %', v_r->>'texto'; end if;
  if not (public.conta_venta_se_puede_modificar(v_f2)->>'erp10_por_cambiar')::boolean then raise exception 'PRUEBA E8 · 7: no queda «falta cambiarla en ERP10»'; end if;
  perform public.conta_venta_erp10_ya_cambiada(v_f2, 'Prueba E8');
  if (public.conta_venta_se_puede_modificar(v_f2)->>'erp10_por_cambiar')::boolean then raise exception 'PRUEBA E8 · 7: «Ya está cambiada» no lo ha quitado'; end if;
  raise notice 'PRUEBA E8 · 7: %', v_r->>'texto';
end $$;

-- 8 · La vuelta atrás ---------------------------------------------------------------------------------------------------
reset role;
\i supabase/vuelta-atras/20261211T1530_e8_modificar_emitida.down.sql
do $$ begin
  if to_regprocedure('public.conta_venta_modificar_emitida(uuid,jsonb,jsonb,jsonb,boolean,text)') is not null
     or to_regprocedure('public.conta_venta_se_puede_modificar(uuid)') is not null or to_regprocedure('public._conta_venta_e8_apuntes(uuid,text,text)') is not null
     or to_regprocedure('public._conta_venta_e8_cobros(uuid)') is not null or to_regprocedure('public.conta_venta_erp10_ya_cambiada(uuid,text)') is not null then
    raise exception 'PRUEBA E8 · 8: la vuelta atrás no quita lo nuevo';
  end if;
  raise notice 'PRUEBA E8 · 8: la vuelta atrás quita las cinco funciones.';
end $$;

rollback;
