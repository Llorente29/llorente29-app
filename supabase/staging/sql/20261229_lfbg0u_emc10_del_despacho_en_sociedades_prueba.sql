-- supabase/staging/sql/20261229_lfbg0u_emc10_del_despacho_en_sociedades_prueba.sql
--
-- EMC10 · La factura del despacho se apunta sola en los libros de su cliente sociedad, una vez, como la última suya, y no si puede estar ya. Todo inventado, en ROLLBACK.
-- sin usuario: son funciones solo del servicio (las llama el cron), sin permiso para la app.
begin;
alter table public.customer_invoice disable trigger user;
alter table public.customer_invoice_line disable trigger user;
do $$
declare
  a uuid := gen_random_uuid(); em uuid := gen_random_uuid(); em_party uuid := gen_random_uuid(); otra_party uuid := gen_random_uuid(); c uuid[] := '{}'; p uuid[] := '{}'; f uuid[] := '{}'; k int; q int; v uuid; e text; r jsonb; j uuid; x text;
  n constant int := 18; v_iva uuid := (select id from public.tax_rate where code = 'iva_general' and is_system); v_irpf uuid := (select id from public.withholding_rate where code = 'profesional' and filed_in = '111' order by account_id nulls first limit 1);
  -- 1 la de noviembre ya está y la ficha tiene otra subcuenta · 2 con retención · 3 la primera, sin gasto en la ficha · 4 ya está, con su número · 5 un abono · 6 Cegid sin leer
  -- 7 vista en Cegid y sin entrar · 8 el alta sin acabar · 9 mismo importe a otro número que no es del despacho · 10 de septiembre · 11 pagada directamente al gasto · 12 la salida a Cegid encendida
  -- 13 la factura y su pago en el mismo asiento · 14 a fin de mes y sin su número · 15 con su número, en la cuenta de otro · 16 la de noviembre, apartada con el número corto
  -- 17 un abono con retención · 18 la última es un asiento de varios proveedores
  base_ constant numeric[] := array[100, 200, 100, 100, -20, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, -100, 100]; ret constant numeric[] := array[0, 22.5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, -15, 0];
  quiere constant text[] := array['si', 'si', 'si', 'Puede estar ya en sus libros%', 'si', 'No consta leído%', 'Puede estar ya en el Cegid%', 'El alta%', 'Puede estar ya en sus libros%', null, 'Puede estar ya en sus libros%', null,
                                 'Puede estar ya en sus libros%', 'Puede estar ya en sus libros%', 'Puede estar ya en sus libros%', 'si', 'Es un abono con retención%', 'si'];
  cta text; lineas jsonb;
begin
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  insert into public.accounts (id, name, slug) values (a, 'Despacho inventado', 'emc10-' || left(a::text, 8));
  insert into public.company (id, account_id, legal_name, tax_id, is_active) values (em, a, 'Gestoría Inventada SL', 'B99999997', true);
  insert into public.party (id, account_id, name, tax_id) values (em_party, a, 'Gestoría Inventada SL', 'B99999997'), (otra_party, a, 'Otra Inventada SL', 'B00000109');
  insert into public.conta_emisor_a_clientes (company_id, account_id, desde, hasta) values (em, a, '2026-01-01', '2027-12-31');
  for k in 1..n loop
    v := gen_random_uuid(); c := c || v; p := p || gen_random_uuid(); f := f || gen_random_uuid();
    insert into public.company (id, account_id, legal_name, tax_id, is_active) values (v, a, 'Sociedad Inventada ' || k, 'B000001' || lpad(k::text, 2, '0'), true);
    insert into public.party (id, account_id, name) values (p[k], a, 'Sociedad Inventada ' || k);
    insert into public.conta_despacho_empresa (account_id, codigo, origen, company_id, party_id) values (a, '91' || lpad(k::text, 2, '0'), 'sumied', v, p[k]);
    insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on) select a, v, '2026', '2026-01-01', '2026-12-31' where not exists (select 1 from public.fiscal_year y where y.company_id = v and '2026-12-01' between y.starts_on and y.ends_on);
    foreach cta in array array['41000002', '41000003', '47200021', '47510015', '62300000', '62900003', '57200001'] loop
      insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source, status)
      select a, v, 'pymes', cta, case when cta ~ '^(47200|47510|62|572)' then case when cta ~ '^4751' then '4751' else left(cta, 3) end else left(cta, 4) end, 'Cuenta inventada ' || cta, 'own', 'manual', 'activa'
       where not exists (select 1 from public.company_account y where y.company_id = v and y.code = cta);
    end loop;
    insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source)
    select a, v, y.id, 'tax_rate', v_iva::text, 'soportado', 'manual' from public.company_account y where y.company_id = v and y.code = '47200021' on conflict do nothing;
    insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source)
    select a, v, y.id, 'withholding_rate', v_irpf::text, 'principal', 'manual' from public.company_account y where y.company_id = v and y.code = '47510015' on conflict do nothing;
    if k <> 6 then insert into public.conta_erp10_traida_sola (company_id, account_id, encendida, ultima_bien_en) values (v, a, true, now()); end if;
    insert into public.customer_invoice (id, account_id, company_id, party_id, status, series_code, fiscal_year, number, number_text, issue_date, customer, base, tax, withholding_amount, withholding_rate_id, total, pdf_path, pdf_sha256, pdf_bytes, updated_at, doc_type, corrects_id, correction_kind)
    values (f[k], a, em, p[k], 'emitida', '1', 2026, 9100 + k, '2026/1/' || (9100 + k), case when k = 10 then date '2026-09-20' else date '2026-12-04' end, jsonb_build_object('nombre', 'Sociedad Inventada ' || k, 'nif', 'B000001' || lpad(k::text, 2, '0')),
            base_[k], base_[k] * 0.21, ret[k], case when ret[k] <> 0 then v_irpf end, base_[k] * 1.21 - ret[k], a || '/ventas/x' || k || '.pdf', repeat(md5(k::text), 2), 10, now() - interval '1 hour', case when base_[k] < 0 then 'rectificativa' else 'factura' end, case when base_[k] < 0 then f[1] end, case when base_[k] < 0 then 'importes' end);
    insert into public.customer_invoice_line (account_id, company_id, invoice_id, position, concept, quantity, unit_price, tax_rate_id, tax_pct, revenue_account_id, amount, tax_amount)
    values (a, em, f[k], 1, 'Gestoría inventada', 1, base_[k], v_iva, 21, (select id from public.company_account limit 1), base_[k], base_[k] * 0.21);
    e := public.conta_emitida_a_cliente_apuntar(f[k], v, a || '/del-despacho/' || v || '/' || f[k] || '.pdf', 10);
    if e <> 'nueva' then raise exception 'EMC10 · 0: la % no ha entrado (%)', k, e; end if;
  end loop;
  set constraints all immediate;
  -- La de noviembre de la 1, que ya está en sus libros con el mismo importe (en otra subcuenta y otra 629 que las de la ficha).
  insert into public.customer_invoice (id, account_id, company_id, party_id, status, series_code, fiscal_year, number, number_text, issue_date, customer, base, tax, withholding_amount, total)
  values (gen_random_uuid(), a, em, p[1], 'emitida', '1', 2026, 9001, '2026/1/9001', '2026-11-30', jsonb_build_object('nif', 'B00000101'), 100, 21, 0, 121),
         -- La de noviembre de la 16 cuelga de otra ficha de tercero, con su mismo N.I.F.
         (gen_random_uuid(), a, em, otra_party, 'emitida', '1', 2026, 9016, '2026/1/9016', '2026-11-30', jsonb_build_object('nif', 'B00000116'), 100, 21, 0, 121);
  -- Lo que hay en los libros: concepto, fecha, líneas (cuenta, debe, haber, tercero).
  for k, x, cta, q, lineas in select * from (values
      (1, '2026/1/9001-GESTORIA INVENTADA SL', '2026-11-30', 1, '[["62900003",100,0],["47200021",21,0],["41000002",0,121]]'::jsonb),
      (2, '2026/1/8001-GESTORIA INVENTADA SL', '2026-10-20', 1, '[["62300000",50,0],["47200021",10.5,0],["47510015",0,7.5],["41000003",0,53]]'),
      (4, '2026/1/9104-GESTORIA INVENTADA SL', '2026-12-05', 1, '[["62300000",100,0],["47200021",21,0],["41000002",0,121]]'),
      (9, 'FRA 77 OTRA', '2026-12-08', 2, '[["62300000",100,0],["47200021",21,0],["41000003",0,121]]'),
      (11, 'RECIBO GESTORIA', '2026-12-10', 0, '[["62900003",121,0],["57200001",0,121]]'),
      (13, '2026/1/9113-GESTORIA INVENTADA SL', '2026-12-04', 1, '[["62900003",100,0],["47200021",21,0],["41000002",0,121],["41000002",121,0],["57200001",0,121]]'),
      (14, 'GESTORIA DICIEMBRE', '2026-12-31', 1, '[["62900003",100,0],["47200021",21,0],["41000002",0,121]]'),
      (15, '2026/1/9115-GESTORIA', '2026-12-20', 2, '[["62900003",100,0],["47200021",21,0],["41000003",0,121]]'),
      (18, 'FACTURAS OCTUBRE', '2026-10-31', 1, '[["62300000",90,0],["62900003",500,0],["47200021",123.9,0],["41000002",0,108.9],["41000003",0,605,"otra"]]')) t loop
    r := public._journal_entry_proponer(c[k], jsonb_build_object('series', 1, 'fecha', cta, 'concepto', x, 'source_type', 'manual', 'confianza', 'seguro', 'porque', 'inventado'),
      (select jsonb_agg(jsonb_build_object('cuenta', l->>0, 'debe', l->1, 'haber', l->2, 'comun', true, 'tercero_id', case when l->>0 ~ '^41' then case when q = 1 and l->>3 is null then em_party else otra_party end end,
          'iva', case when l->>0 ~ '^472' then jsonb_build_object('tipo_id', v_iva, 'base', round((l->>1)::numeric / 0.21, 2), 'libro', 'received', 'deducible', 'yes') end,
          'retencion', case when l->>0 ~ '^4751' then jsonb_build_object('tipo_id', v_irpf, 'base', 50, 'modelo', '111') end)) from jsonb_array_elements(lineas) l), null, 'Prueba', null);
    perform public._journal_entry_validar((r->>'id')::uuid, 'Prueba');
  end loop;
  insert into public.conta_erp10_traida_sola_doc (company_id, account_id, clave, numero, estado, factura, tercero, importe, fecha) values (c[7], a, '2026|1|77', '1/77', 'retenido', '9107', 'GESTORIA INVENTADA SL', 121, '2026-12-09');
  insert into public.conta_erp10_traida_sola_doc (company_id, account_id, clave, numero, estado, que, factura, tercero, importe, fecha) values (c[16], a, '2026|1|78', '1/78', 'retenido', 'recibida', '1/9016', 'GESTORIA INVENTADA SL', 121, '2026-11-30'),
         (c[16], a, '2026|1|79', '1/79', 'retenido', 'asiento', null, 'CLIENTE INVENTADO', 121, '2026-11-20');
  insert into public.conta_alta_sociedad (account_id, codigo, orden, estado, inicio, ejercicios, company_id, ok_por, ok_por_nombre, ok_texto) values (a, '9108', 1, 'pendiente', '2026-10-01', array['2026'], c[8], gen_random_uuid(), 'Prueba', 'Prueba inventada');
  insert into public.conta_erp10_salida_empresa (company_id, account_id, codigo_erp10, largo_subcuenta, encendida, desde) values (c[12], a, '9112', 8, true, '2026-10-01');

  r := public.conta_del_despacho_apuntar_todas(200);
  for k in 1..n loop
    select u.estado, u.porque, u.entry_id into e, x, j from public.supplier_invoice_auto u join public.supplier_invoice s on s.id = u.invoice_id where s.company_id = c[k];
    if quiere[k] = 'si' then
      if e is distinct from 'apuntada' or (select s.status not in ('aprobada', 'pagada') or s.journal_entry_id is distinct from j from public.supplier_invoice s where s.company_id = c[k])
         or not exists (select 1 from public.journal_entry g where g.id = j and g.status = 'validado' and g.entry_date = date '2026-12-04') then raise exception 'EMC10 · 1: la % no se ha apuntado (% · %)', k, e, x; end if;
    elsif e = 'apuntada' or x not like quiere[k] or (quiere[k] is null and x is not null) or not exists (select 1 from public.supplier_invoice s where s.company_id = c[k] and s.status = 'en_revision' and s.journal_entry_id is null) then
      raise exception 'EMC10 · 1: la % tenía que quedarse (%) y está: % · %', k, quiere[k], e, x; end if;
  end loop;
  -- Las cuentas: las de su última, con la retención en la suya; la primera, en la 623; el abono, al revés.
  for k, x in select * from (values (1, '41000002:-121.00 47200021:21.00 62900003:100.00'), (2, '41000003:-219.50 47200021:42.00 47510015:-22.50 62300000:200.00'),
                                    (3, '47200021:21.00 62300000:100.00'), (5, '47200021:-4.20 62300000:-20.00'), (18, '47200021:21.00 62300000:100.00')) t loop
    select string_agg(y.code || ':' || round(l.debit - l.credit, 2), ' ' order by y.code) into e from public.supplier_invoice s join public.journal_line l on l.entry_id = s.journal_entry_id join public.company_account y on y.id = l.company_account_id
     where s.company_id = c[k] and (k in (1, 2) or y.code !~ '^4[01]');
    if e is distinct from x then raise exception 'EMC10 · 2: las cuentas de la % son %', k, e; end if;
  end loop;
  if not exists (select 1 from public.supplier_invoice s join public.journal_line l on l.entry_id = s.journal_entry_id where s.company_id = c[2] and l.withholding_rate_id = v_irpf and l.withholding_base = 150 and l.withholding_model = '111') then
    raise exception 'EMC10 · 2: la retención no lleva su base ni su modelo'; end if;
  if (select count(*) from public.vat_book_entry b where b.company_id = c[1] and b.book = 'received' and b.voided_at is null) <> 2 then raise exception 'EMC10 · 2: su libro de IVA no lleva las dos'; end if;

  -- Otra pasada no repite nada; leído su Cegid, entra la 6.
  insert into public.conta_erp10_traida_sola (company_id, account_id, encendida, ultima_bien_en) values (c[6], a, true, now()) on conflict (company_id) do update set encendida = true, ultima_bien_en = now();
  r := public.conta_del_despacho_apuntar_todas(200);
  if (select count(*) from public.supplier_invoice_auto u where u.company_id = any (c) and u.estado = 'apuntada') <> 7 or (select count(*) from public.journal_entry g where g.company_id = any (c) and g.source_type = 'supplier_invoice') <> 7 then
    raise exception 'EMC10 · 3: la segunda pasada: %', r; end if;
  -- Si después la teclean en Cegid con el número corto, la traída no la mete otra vez; la de otro mes, con el suyo, sí.
  if public._conta_erp10_parecido(c[1], jsonb_build_object('fecha', '2026-12-15', 'serie', '1', 'documento', '5', 'apuntes', '[]'::jsonb), jsonb_build_object('libro', 'recibidas', 'numero', '9101', 'nif', 'B99999997', 'total', 12100, 'fecha', '2026-12-15'), '{}') is null
     or public._conta_erp10_parecido(c[1], jsonb_build_object('fecha', '2026-11-30', 'serie', '1', 'documento', '6', 'apuntes', '[]'::jsonb), jsonb_build_object('libro', 'recibidas', 'numero', '1/9001', 'nif', 'B99999997', 'total', 12100, 'fecha', '2026-11-30'), '{}') is not null then
    raise exception 'EMC10 · 3b: la traída de Cegid'; end if;
  -- Las que esperan a una persona no tapan a las demás: sin mirar, primero.
  delete from public.supplier_invoice_auto where company_id = c[15];
  if (public.conta_del_despacho_apuntar_todas(1)->>'motivos') not like '%20/12/2026%' then raise exception 'EMC10 · 3c: el turno'; end if;
  -- La devuelta por una persona no vuelve sola.
  update public.supplier_invoice_auto set estado = 'deshecha' where company_id = c[9];
  if public._conta_del_despacho_segura((select id from public.supplier_invoice where company_id = c[9]))->>'motivo' not like 'Una persona la devolvió%' then raise exception 'EMC10 · 4: la devuelta'; end if;
  -- El número, entero cuando el concepto lo lleva entero.
  if not public._conta_dice_numero('2026/1/139-X', '2026/1/139', 139) or public._conta_dice_numero('2026/1/139-X', '2026/3/139', 139) or public._conta_dice_numero('2026/1/1390-X', '2026/1/139', 139) or not public._conta_dice_numero('FRA 139', '2026/3/139', 139)
     or public._conta_dice_numero('FRA 2139', '2026/3/139', 139) or public._conta_dice_numero(null, '2026/3/139', 139) then raise exception 'EMC10 · 5: el número'; end if;
  if exists (select 1 from unnest(array['public._conta_del_despacho_segura(uuid)', 'public._conta_del_despacho_apuntar(uuid)', 'public.conta_del_despacho_apuntar_todas(integer)', 'public._conta_asiento_de_otra_emitida(uuid,uuid)']) g
              where has_function_privilege('authenticated', g, 'execute') or has_function_privilege('anon', g, 'execute')) then raise exception 'EMC10 · 6: la app llega'; end if;
  raise notice 'PRUEBA emc10: bien.';
end $$;

-- Y la vuelta atrás no deja nada.
\i supabase/vuelta-atras/20261229T0230_lfbg0u_emc10_del_despacho_en_sociedades.down.sql
do $$ begin
  if to_regprocedure('public.conta_del_despacho_apuntar_todas(integer)') is not null or to_regprocedure('public._conta_del_despacho_segura(uuid)') is not null
     or pg_get_functiondef('public._conta_erp10_parecido(uuid,jsonb,jsonb,text[])'::regprocedure) like '%EMC10%' then raise exception 'EMC10: la vuelta atrás deja algo.'; end if;
end $$;
rollback;
