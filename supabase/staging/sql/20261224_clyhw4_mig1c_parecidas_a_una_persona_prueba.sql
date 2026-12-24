-- MIG1c · Contabilizar solo no guarda la que se parece a otra que ya está. Todo inventado, en ROLLBACK.
do $$
declare
  a uuid := gen_random_uuid(); c uuid := gen_random_uuid(); s uuid := gen_random_uuid(); s2 uuid := gen_random_uuid(); o uuid := gen_random_uuid(); h uuid := gen_random_uuid(); x record; v uuid; r jsonb;
begin
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  insert into public.accounts (id, name, slug) values (a, 'Despacho inventado', 'mig1c-' || left(a::text, 8));
  insert into public.company (id, account_id, legal_name, tax_id) values (c, a, 'Inventada Prueba', 'B00000001');
  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (c, a, 'directa_simplificada');
  insert into public.supplier (id, account_id, name, tax_id) values (s, a, 'Luz Inventada SL', 'B99999997'), (s2, a, 'Agua Inventada SL', 'B99999998');
  insert into public.supplier_invoice (id, account_id, company_id, supplier_id, doc_kind, invoice_number, invoice_date, status, source, tax_base_total, tax_total, grand_total, reading_confidence)
  values (h, a, c, s, 'invoice', '900000000123', '2026-11-05', 'aprobada', 'traida', 100, 21, 121, 'seguro'), (gen_random_uuid(), a, c, s2, 'invoice', 'AG-1', '2026-10-01', 'aprobada', 'traida', 50, 5, 55, 'seguro');
  insert into public.conta_estimacion_grupo (account_id, company_id, documento, documento_id, grupo, numero)
  select a, c, 'recibida', i.id, '01', row_number() over () from public.supplier_invoice i where i.company_id = c;
  insert into public.conta_otro_movimiento (id, account_id, company_id, tipo, ejercicio, numero, fecha) values (o, a, c, 'gasto', 2026, 1, '2026-11-20');
  insert into public.conta_otro_movimiento_linea (movimiento_id, account_id, posicion, concepto, grupo, importe) values (o, a, 1, 'Recibo inventado', '01', 77);

  for x in select * from (values
    ('la de otro mes, segura', s, 'F-20', date '2026-12-05', 121, null),
    ('el número mal leído', s, 'F-21', date '2026-11-05', 121, 'Se parece'),
    ('la fecha mal leída', s, 'F-22', date '2026-11-21', 121, 'Se parece'),
    ('el proveedor mal leído', s2, 'F-23', date '2026-11-06', 121, 'Se parece'),
    ('el proveedor y la fecha mal leídos', s2, '900000000123', date '2026-12-20', 121, 'Se parece'),
    ('el total mal leído', s, '900000000123', date '2026-11-05', 127, 'Ya hay una guardada|Se parece'),
    ('el número que ERP10 recortó', s, 'ES2026LUZ900000000123', date '2026-11-05', 130, 'Se parece'),
    ('sin número', s, 'S/N', date '2026-12-15', 33, 'No tiene un número'),
    ('la factura de un recibo ya apuntado', s, 'F-26', date '2026-11-22', 77, 'puede ser su recibo'),
    ('otra cualquiera, segura', s, 'F-27', date '2026-11-07', 60.5, null)) as t(que, prov, num, dia, total, motivo)
  loop
    v := gen_random_uuid();
    insert into public.supplier_invoice (id, account_id, company_id, supplier_id, doc_kind, invoice_number, invoice_date, status, source, tax_base_total, tax_total, grand_total, reading_confidence)
    values (v, a, c, x.prov, 'invoice', x.num, x.dia, 'en_revision', 'ocr', x.total - 1, 1, x.total, 'seguro');
    r := public._conta_estimacion_recibida_segura(v);
    if (r ->> 'segura')::boolean is distinct from (x.motivo is null) or (x.motivo is not null and r ->> 'motivo' !~ x.motivo) then raise exception 'MIG1c: %: %', x.que, r; end if;
    if x.que = 'el número mal leído' then
      update public.supplier_invoice set not_duplicate_confirmed_at = now() where id = v;
      if not (public._conta_estimacion_recibida_segura(v) ->> 'segura')::boolean then raise exception 'MIG1c: la que una persona dio por buena'; end if;
    end if;
    delete from public.supplier_invoice where id = v;
  end loop;
  raise notice 'MIG1c: bien.';
end $$;
