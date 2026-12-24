-- supabase/staging/sql/20261224_vxkh92_emc8_la_del_mes_siguiente_prueba.sql
--
-- EMC8 · La factura del despacho de este mes se guarda sola aunque se parezca a la del mes anterior; todo lo demás que se parece, no. Todo inventado, en ROLLBACK.
-- sin usuario: son funciones solo del servicio (las llama el cron), sin permiso para la app.
begin;
do $$
declare
  a uuid := gen_random_uuid(); d uuid := gen_random_uuid(); c uuid := gen_random_uuid(); s uuid := gen_random_uuid(); p uuid := gen_random_uuid(); r jsonb;
  e_nov uuid := gen_random_uuid(); e_dic uuid := gen_random_uuid(); nov uuid := gen_random_uuid(); dic uuid := gen_random_uuid(); otra uuid := gen_random_uuid();
begin
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  insert into public.accounts (id, name, slug) values (a, 'Despacho inventado', 'emc8-' || left(a::text, 8));
  insert into public.company (id, account_id, legal_name, tax_id) values (d, a, 'Despacho Inventado SL', 'B99999997'), (c, a, 'Inventada Prueba', 'B00000001');
  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (c, a, 'directa_simplificada');
  insert into public.supplier (id, account_id, name, tax_id) values (s, a, 'Despacho Inventado SL', 'B99999997');
  insert into public.party (id, account_id, name) values (p, a, 'Inventada Prueba');
  insert into public.customer_invoice (id, account_id, company_id, party_id, series_code, fiscal_year, number, number_text, issue_date, status, doc_type, base, tax, total)
  values (e_nov, a, d, p, '1', 2026, 2700, '2026/1/2700', '2026-11-30', 'emitida', 'factura', 50, 10.5, 60.5), (e_dic, a, d, p, '1', 2026, 2900, '2026/1/2900', '2026-12-10', 'emitida', 'factura', 50, 10.5, 60.5);
  insert into public.supplier_invoice (id, account_id, company_id, supplier_id, doc_kind, invoice_number, invoice_date, status, source, tax_base_total, tax_total, grand_total, reading_confidence)
  values (nov, a, c, s, 'invoice', '2026/1/2700', '2026-11-30', 'aprobada', 'ocr', 50, 10.5, 60.5, 'seguro'), (dic, a, c, s, 'invoice', '2026/1/2900', '2026-12-10', 'en_revision', 'ocr', 50, 10.5, 60.5, 'seguro');
  insert into public.conta_estimacion_grupo (account_id, company_id, documento, documento_id, grupo, numero) values (a, c, 'recibida', nov, '01', 1);

  -- 1 · Sin enlazar a sus emitidas, se parecen: a una persona (la MIG1c, igual que antes).
  r := public._conta_estimacion_recibida_segura(dic);
  if r ->> 'motivo' !~ 'Se parece' then raise exception 'EMC8 · 1: sin enlazar da %', r; end if;
  insert into public.conta_emitida_a_cliente (emitida_id, recibida_id, account_id, company_id, estado) values (e_dic, dic, a, c, 'nueva');
  r := public._conta_estimacion_recibida_segura(dic);
  if r ->> 'motivo' !~ 'Se parece' then raise exception 'EMC8 · 1: con solo la suya enlazada da %', r; end if;

  -- 2 · Cada una con la suya: se guarda sola, en el grupo de la anterior.
  insert into public.conta_emitida_a_cliente (emitida_id, recibida_id, account_id, company_id, estado) values (e_nov, nov, a, c, 'nueva');
  r := public._conta_estimacion_recibida_segura(dic);
  if not (r ->> 'segura')::boolean or r ->> 'grupo' <> '01' then raise exception 'EMC8 · 2: la del mes siguiente da %', r; end if;

  -- … salvo que ya se vea en el Cegid del cliente, donde alguien la tecleó: a una persona, para no contabilizarla dos veces.
  insert into public.conta_erp10_traida_libros_doc (account_id, company_id, tipo, clave, numero, estado, factura, tercero, importe, fecha)
  values (a, c, 'recibida', 'emc8', '1', 'espera', '2026/1/2900', 'DESPACHO INVENTADO SL', 60.5, '2026-12-10');
  if public._conta_estimacion_recibida_segura(dic) ->> 'motivo' !~ 'Se parece' then raise exception 'EMC8 · 2: ya está en Cegid y se guardaría sola'; end if;
  delete from public.conta_erp10_traida_libros_doc where company_id = c;

  -- 3 · Si la enlazada no dice lo mismo que su emitida (otro número u otro total), vuelve a contar como parecida.
  update public.supplier_invoice set invoice_number = '2026/1/9999' where id = nov;
  if public._conta_estimacion_recibida_segura(dic) ->> 'motivo' !~ 'Se parece' then raise exception 'EMC8 · 3: con el número cambiado la da por buena'; end if;
  update public.supplier_invoice set invoice_number = '2026/1/2700' where id = nov;

  -- 4 · Otra parecida que no es del despacho, traída de ERP10 y sin enlazar: a una persona.
  insert into public.supplier_invoice (id, account_id, company_id, supplier_id, doc_kind, invoice_number, invoice_date, status, source, tax_base_total, tax_total, grand_total, reading_confidence)
  values (otra, a, c, s, 'invoice', 'X-77', '2026-12-09', 'aprobada', 'traida', 50, 10.5, 60.5, 'seguro');
  if public._conta_estimacion_recibida_segura(dic) ->> 'motivo' !~ 'Se parece' then raise exception 'EMC8 · 4: con otra traída de ERP10 la da por buena'; end if;
  -- … y la misma, traída con su mismo número: ni siquiera entra (tg_supplier_invoice_no_repetida).
  begin
    update public.supplier_invoice set invoice_number = '2026/1/2900' where id = otra;
    raise exception 'EMC8 · 4: la misma, traída de ERP10, entraría dos veces' using errcode = 'P0099';
  exception when sqlstate 'P0099' then raise; when others then
    if sqlerrm !~ '^Repetida' then raise; end if;
  end;
  delete from public.supplier_invoice where id = otra;

  -- 5 · Una que no emitió el despacho en Sumied, con el mismo importe: como siempre.
  insert into public.supplier_invoice (id, account_id, company_id, supplier_id, doc_kind, invoice_number, invoice_date, status, source, tax_base_total, tax_total, grand_total, reading_confidence)
  values (otra, a, c, s, 'invoice', '2026/1/2901', '2026-12-12', 'en_revision', 'ocr', 50, 10.5, 60.5, 'seguro');
  if public._conta_estimacion_recibida_segura(otra) ->> 'motivo' !~ 'Se parece' then raise exception 'EMC8 · 5: una sin emitida se guardaría sola'; end if;
  raise notice 'PRUEBA emc8: bien.';
end $$;

-- Y la vuelta atrás deja la función de antes.
\i supabase/vuelta-atras/20261224T1100_vxkh92_emc8_la_del_mes_siguiente.down.sql
do $$ begin
  if pg_get_functiondef('public._conta_estimacion_recibida_segura(uuid)'::regprocedure) like '%EMC8%' then raise exception 'EMC8: la vuelta atrás no la deja como estaba.'; end if;
end $$;
rollback;
