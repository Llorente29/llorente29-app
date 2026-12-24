-- sin usuario: solo la llaman las funciones de servicio; la app no llega a nada de esto, y se comprueba abajo.
-- EMC7 · El PDF de las emitidas traídas de ERP10 y su pase al cliente sin que ninguna quede dos veces. Todo inventado, en ROLLBACK.
do $$
declare
  a uuid := gen_random_uuid(); em uuid := gen_random_uuid(); c uuid[] := '{}'; f uuid[] := '{}'; j uuid; v uuid; s uuid := gen_random_uuid(); fy uuid := gen_random_uuid();
  r uuid[] := array[gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid()]; k int; n int; e text; q record; x public.supplier_invoice; v_ruta text;
  espero text[] := array['nueva', 'pdf_puesto', 'ya_estaba', 'duda', 'duda', 'nueva', 'nueva'];
begin
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  -- Los datos de partida, sin disparadores: lo que se prueba es la cola y el pase.
  perform set_config('session_replication_role', 'replica', true);
  insert into public.accounts (id, name, slug) values (a, 'Despacho inventado', 'emc7-' || left(a::text, 8));
  insert into public.company (id, account_id, legal_name, tax_id, is_active) values (em, a, 'Gestoría Inventada SL', 'B99999997', true);
  insert into public.fiscal_year (id, account_id, company_id, code, starts_on, ends_on) values (fy, a, em, '2026', '2026-01-01', '2026-12-31');
  for k in 1..7 loop
    v := gen_random_uuid(); c := c || v;
    insert into public.company (id, account_id, legal_name, tax_id, is_active) values (v, a, 'Cliente Inventado ' || k, 'B0000000' || k, true);
    j := gen_random_uuid(); v := gen_random_uuid(); f := f || v;
    insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, entry_date, concept, source_type, status, external_program, external_year, external_series, external_number)
    values (j, a, em, fy, 8, '2026-10-19', '2026/1/' || (9100 + k) || '-Cliente Inventado', 'migrated', 'borrador', 'ERP10', '2026', '1', (9300 + k)::text);
    insert into public.vat_book_entry (account_id, company_id, entry_id, book, issue_date, number, tax_rate, tax_base, tax_amount, total, source_type, invoice_type) values (a, em, j, 'issued', '2026-10-19', (9300 + k)::text, 21, 60, 12.6, 72.6, 'migrated', 'F1');
    insert into public.customer_invoice (id, account_id, company_id, status, origin, series_code, fiscal_year, number, number_text, issue_date, customer, base, tax, total, entry_id, updated_at)
    values (v, a, em, 'emitida', 'traida', '20261', 2026, 9100 + k, '2026/1/' || (9100 + k), '2026-10-19', jsonb_build_object('nombre', 'Cliente Inventado ' || k, 'nif', 'B0000000' || k), 60, 12.6, case when k = 7 then 100 else 72.6 end, j, now() - interval '1 hour');
  end loop;
  -- Otra emitida del despacho a ese cliente, del mes de antes y del mismo importe: la que el 6 tiene apuntada.
  insert into public.customer_invoice (id, account_id, company_id, status, origin, series_code, fiscal_year, number, number_text, issue_date, customer, base, tax, total, updated_at)
  values (gen_random_uuid(), a, em, 'emitida', 'traida', '20261', 2026, 8001, '2026/1/8001', '2026-09-15', '{"nombre":"Cliente Inventado 6","nif":"B00000006"}', 60, 12.6, 72.6, now() - interval '1 hour');
  insert into public.supplier (id, account_id, name, tax_id) values (s, a, 'Gestoría Inventada SL', 'B99999997');
  insert into public.supplier_invoice (id, account_id, company_id, supplier_id, doc_kind, invoice_number, invoice_date, status, source, grand_total) values
    (r[1], a, c[2], s, 'invoice', '2026/1/9102', '2026-10-25', 'aprobada', 'traida', 72.6),   -- la misma, seis días después
    (r[2], a, c[3], s, 'invoice', '9103', '2026-09-30', 'aprobada', 'traida', 72.6),          -- la misma, apuntada en el trimestre presentado
    (r[3], a, c[5], s, 'invoice', '777', '2026-11-08', 'aprobada', 'traida', 72.6),           -- mismo importe y un número que el despacho no ha emitido
    (r[4], a, c[6], s, 'invoice', '2026/1/8001', '2026-09-15', 'aprobada', 'traida', 72.6);   -- mismo importe, de otra que sí emitió
  insert into public.conta_erp10_traida_libros_doc (company_id, account_id, clave, tipo, fecha, numero, factura, importe, estado) values (c[4], a, 'x', 'recibida', '2026-10-19', '12', '2026/1/9104', 72.6, 'retenido');
  insert into public.conta_emisor_a_clientes (company_id, account_id, desde, hasta) values (em, a, '2026-10-01', '2026-12-31');
  perform set_config('session_replication_role', 'origin', true);

  -- 1 · La cola: las siete, con su documento de ERP10; la de septiembre, no. Reclamadas, no salen dos veces.
  select count(*), min(z.documento), max(z.documento) into q from public.conta_emitida_erp10_pdf_reclamar(50) z where z.account_id = a and z.ejercicio = '2026' and z.serie = '1';
  if public.conta_erp10_cuadre_en_marcha() then raise exception 'EMC7: la prueba no vale con el cuadre de la noche en marcha'; end if;
  if (q.count, q.min, q.max) is distinct from (7::bigint, 9301, 9307) then raise exception 'EMC7: la cola: %', q; end if;
  if exists (select 1 from public.conta_emitida_erp10_pdf_reclamar(50) z where z.account_id = a) then raise exception 'EMC7: salen dos veces'; end if;
  if (select count(*) from public.conta_emitida_erp10_pdf where account_id = a) <> 7 then raise exception 'EMC7: sobra alguna en la cola'; end if;
  -- Con una salida de asientos de esa empresa en marcha, espera.
  update public.conta_emitida_erp10_pdf set siguiente_intento = now() where account_id = a;
  perform public.conta_erp10_turno_tomar(em, 'prueba', 60);
  if exists (select 1 from public.conta_emitida_erp10_pdf_reclamar(50) z where z.account_id = a) then raise exception 'EMC7: lee con una salida en marcha'; end if;
  -- 2 · Apuntar: un fallo se reintenta y a los 6 se queda; el resto es de una vez.
  for k in 1..6 loop e := public.conta_emitida_erp10_pdf_apuntar(f[7], 'fallo', p_motivo => 'ERP10 contesta 500'); end loop;
  if e <> 'fallo' then raise exception 'EMC7: a los 6 fallos sale «%»', e; end if;
  begin perform public.conta_emitida_erp10_pdf_apuntar(f[1], 'guardado', a || '/ventas/' || f[1] || '/x.pdf', repeat('a', 64), 10); raise exception 'EMC7: guarda uno que no está subido';
  exception when sqlstate 'P0002' then null; end;
  for k in 1..7 loop
    v_ruta := a || '/ventas/' || f[k] || '/x.pdf';
    insert into storage.objects (bucket_id, name) values ('conta-documentos', v_ruta);
    e := public.conta_emitida_erp10_pdf_apuntar(f[k], 'guardado', v_ruta, repeat(k::text, 64), 10);
    if e <> 'guardado' or not exists (select 1 from public.customer_invoice i where i.id = f[k] and i.pdf_path = v_ruta and i.pdf_sha256 = repeat(k::text, 64)) then raise exception 'EMC7: no guarda la %: %', k, e; end if;
  end loop;

  -- 3 · El pase. Con lo del cliente en Cegid sin leer desde hace dos días, espera.
  perform set_config('session_replication_role', 'replica', true);
  update public.customer_invoice set updated_at = now() - interval '1 hour' where id = any (f);
  insert into public.conta_estimacion_erp10 (account_id, company_id, tipo, ejercicio, actividad, numero, documento_id, como, traida_en) values (a, c[1], 'recibida', 2026, 1, 1, gen_random_uuid(), 'nueva', now() - interval '2 days');
  perform set_config('session_replication_role', 'origin', true);
  select count(*) into n from public.conta_emitidas_a_clientes_pendientes(50) p where p.emitida_id = any (f);
  if n <> 6 then raise exception 'EMC7: esperaba 6 (una espera a leer Cegid) y hay %', n; end if;
  insert into public.conta_erp10_traida_libros (company_id, account_id, ultima_bien_en) values (c[1], a, now()) on conflict (company_id) do update set ultima_bien_en = now();
  select count(*) into n from public.conta_emitidas_a_clientes_pendientes(50) p where p.emitida_id = any (f);
  if n <> 7 then raise exception 'EMC7: leído Cegid, esperaba 7 y hay %', n; end if;
  for k in 1..7 loop
    e := public.conta_emitida_a_cliente_apuntar(f[k], c[k], a || '/del-despacho/' || c[k] || '/' || f[k] || '.pdf', 10);
    if e <> espero[k] then raise exception 'EMC7: la % sale «%» y esperaba «%»', k, e, espero[k]; end if;
  end loop;
  set constraints all immediate;
  if (select count(*) from public.supplier_invoice where company_id = any (c)) <> 7 then raise exception 'EMC7: sobran o faltan compras'; end if;
  select * into x from public.supplier_invoice where company_id = c[1];
  if x.status <> 'en_revision' or x.invoice_number <> '2026/1/9101' or x.grand_total <> 72.6 or x.tax_base_total <> 60 or x.reading_confidence <> 'seguro' or x.journal_entry_id is not null then raise exception 'EMC7: la nueva ha entrado mal: %', to_jsonb(x); end if;
  if (select (count(*), sum(base), sum(vat_amount), min(vat_pct)) from public.supplier_invoice_tax where supplier_invoice_id = x.id) is distinct from (1::bigint, 60::numeric, 12.6::numeric, 21::numeric) then raise exception 'EMC7: su I.V.A.'; end if;
  if (select sum(line_amount) from public.supplier_invoice_line where supplier_invoice_id = x.id) is distinct from 60 then raise exception 'EMC7: su línea'; end if;
  select * into x from public.supplier_invoice where company_id = c[7];
  if not x.needs_review or x.notes not like 'Lleva suplidos: 27.4%' then raise exception 'EMC7: los suplidos: %', to_jsonb(x); end if;
  if (select raw_document_url from public.supplier_invoice where id = r[1]) is null then raise exception 'EMC7: sin PDF la que ya estaba'; end if;
  if exists (select 1 from public.supplier_invoice where id in (r[2], r[3], r[4]) and raw_document_url is not null) then raise exception 'EMC7: toca una que no debe'; end if;
  if has_table_privilege('authenticated', 'public.conta_emitida_erp10_pdf', 'select') or has_function_privilege('authenticated', 'public.conta_emitida_erp10_pdf_reclamar(integer)', 'execute')
     or has_function_privilege('authenticated', 'public.conta_emitida_erp10_pdf_apuntar(uuid,text,text,text,integer,text)', 'execute') then raise exception 'EMC7: la app llega'; end if;
  raise notice 'EMC7: bien.';
end $$;

-- La vuelta atrás, sobre esos datos: quita la cola y devuelve las dos funciones; lo que ya pasó se queda.
\i supabase/vuelta-atras/20261224T0505_yuvo75_emc7_pdf_de_las_traidas.down.sql
do $$
begin
  if to_regclass('public.conta_emitida_erp10_pdf') is not null or to_regprocedure('public.conta_emitida_erp10_pdf_reclamar(integer)') is not null
     or exists (select 1 from pg_proc where proname in ('conta_emitida_a_cliente_apuntar', 'conta_emitidas_a_clientes_pendientes') and prosrc like '%EMC7%') then
    raise exception 'EMC7: la vuelta atrás deja algo';
  end if;
  if (select count(*) from public.conta_emitida_a_cliente h join public.accounts a on a.id = h.account_id where a.slug like 'emc7-%') <> 7 then raise exception 'EMC7: la vuelta atrás toca lo que ya pasó'; end if;
  raise notice 'EMC7: la vuelta atrás, bien.';
end $$;
