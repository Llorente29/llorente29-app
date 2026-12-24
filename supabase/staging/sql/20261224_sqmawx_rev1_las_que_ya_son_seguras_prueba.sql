-- supabase/staging/sql/20261224_sqmawx_rev1_las_que_ya_son_seguras_prueba.sql
--
-- REV1 · Lo que ya es seguro no espera a nadie: la primera del despacho, la que solo dudaba por su proveedor o por el papel, y la que ya está en los libros. Y no se guarda lo
-- que puede estar ya en el Cegid del cliente, lo de un trimestre pasado, lo de quien lleva el IVA al gasto ni lo que quitó una persona. Todo inventado, en ROLLBACK.
-- sin usuario: son funciones solo del servicio (las llama el cron), sin permiso para la app.
begin;
do $$
declare
  a uuid := gen_random_uuid(); d uuid := gen_random_uuid(); c uuid := gen_random_uuid(); s uuid := gen_random_uuid(); s2 uuid := gen_random_uuid(); s3 uuid := gen_random_uuid(); p uuid := gen_random_uuid();
  ses uuid := gen_random_uuid(); em uuid := gen_random_uuid(); dic uuid := gen_random_uuid(); luz uuid := gen_random_uuid(); ya uuid := gen_random_uuid(); dev uuid := gen_random_uuid();
  otros uuid[] := '{}'; o uuid; f uuid; k int; r jsonb; x record; ante uuid := gen_random_uuid(); iguales constant jsonb := '{"lecturas":{"sin_confirmar":false,"distintos":[]}}';
  seg constant jsonb := '{"confianza":"seguro","factura":{"proveedor":{"nif":"A99999998"},"destinatario":{"nif":"B00000001"}}}';
  bien constant jsonb := seg || '{"confianza":"probable","comprobaciones":[{"ok":true,"que":"cuadra"},{"ok":true,"que":"nif"}]}';
begin
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  insert into public.conta_grupo_estimacion (tipo, codigo, descripcion, tipo_oficial, casilla_130)
  values ('gastos', '01', 'CONSUMOS', '01', '02'), ('gastos', '15', 'SUMINISTROS', '15', '02'), ('gastos', '18', 'OTROS SERVICIOS', '18', '02') on conflict do nothing;  -- en local no están
  insert into public.accounts (id, name, slug) values (a, 'Despacho inventado', 'rev1-' || left(a::text, 8));
  insert into public.company (id, account_id, legal_name, tax_id) values (d, a, 'Despacho Inventado SL', 'B99999997'), (c, a, 'Inventada Prueba', 'B00000001');
  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (c, a, 'directa_simplificada');
  insert into public.supplier (id, account_id, name, tax_id) values (s, a, 'Despacho Inventado SL', 'B99999997'), (s2, a, 'Luz Inventada SA', 'A99999998'), (s3, a, 'Taller Inventado SL', 'B99999995');
  insert into public.party (id, account_id, name) values (p, a, 'Inventada Prueba');
  -- Seis clientes del despacho con las dos ya guardadas: la del despacho en la 18 (cuatro) y en la 01 (dos); la de la luz, en la 15 (los seis).
  for k in 1..6 loop
    o := gen_random_uuid(); otros := otros || o;
    insert into public.company (id, account_id, legal_name, tax_id) values (o, a, 'Inventada Prueba ' || k, 'B0000001' || k);
    f := gen_random_uuid();
    insert into public.supplier_invoice (id, account_id, company_id, supplier_id, doc_kind, invoice_number, invoice_date, status, source, tax_base_total, tax_total, grand_total, reading_confidence)
    values (f, a, o, s, 'invoice', '2026/1/80' || k, '2026-11-30', 'aprobada', 'ocr', 50, 10.5, 60.5, 'seguro');
    insert into public.conta_estimacion_grupo (account_id, company_id, documento, documento_id, grupo, numero) values (a, o, 'recibida', f, case when k <= 4 then '18' else '01' end, 1);
    f := gen_random_uuid();
    insert into public.supplier_invoice (id, account_id, company_id, supplier_id, doc_kind, invoice_number, invoice_date, status, source, tax_base_total, tax_total, grand_total, reading_confidence)
    values (f, a, o, s2, 'invoice', 'LUZ-70' || k, '2026-11-20', 'aprobada', 'ocr', 30, 6.3, 36.3, 'seguro');
    insert into public.conta_estimacion_grupo (account_id, company_id, documento, documento_id, grupo, numero) values (a, o, 'recibida', f, '15', 2);
  end loop;

  insert into public.customer_invoice (id, account_id, company_id, party_id, series_code, fiscal_year, number, number_text, issue_date, status, doc_type, base, tax, total)
  values (em, a, d, p, '1', 2026, 2900, '2026/1/2900', '2026-12-10', 'emitida', 'factura', 50, 10.5, 60.5);
  insert into public.supplier_invoice (id, account_id, company_id, supplier_id, doc_kind, invoice_number, invoice_date, status, source, tax_base_total, tax_total, grand_total, reading_confidence)
  values (dic, a, c, s, 'invoice', '2026/1/2900', '2026-12-10', 'en_revision', 'ocr', 50, 10.5, 60.5, 'seguro');

  -- 1 · La primera del propio despacho: la mayoría basta. Sin enlazar con la emitida, igual desde REV2 (20261225T0030), que guarda también las de proveedor nuevo.
  r := public._conta_estimacion_recibida_segura(dic);
  if r ->> 'grupo' is distinct from '18' or r ->> 'porque' !~ '4 de 6 clientes' then raise exception 'REV1 · 1: sin enlazar, con 4 de 6, da %', r; end if;
  insert into public.conta_emitida_a_cliente (emitida_id, recibida_id, account_id, company_id, estado) values (em, dic, a, c, 'nueva');
  r := public._conta_estimacion_recibida_segura(dic);
  if not (r ->> 'segura')::boolean or r ->> 'grupo' <> '18' or r ->> 'porque' !~ '^Primera de' then raise exception 'REV1 · 1: la primera del despacho da %', r; end if;

  -- … el que lleva el IVA al gasto en Cegid (COM1), el del recargo y el de la prorrata: a una persona.
  insert into public.conta_estimacion_erp10_tipo (account_id, company_id, ejercicio, actividad, numero, tipo_factura, iva_gasto) values (a, c, 2026, 1, 1, 1, 21), (a, c, 2026, 1, 2, 1, null), (a, c, 2026, 1, 3, 1, null);
  if coalesce(public._conta_estimacion_recibida_segura(dic) ->> 'motivo', '') !~ 'primera vez' then raise exception 'REV1 · 1: con IVA al gasto se guardaría sola'; end if;
  update public.conta_estimacion_erp10_tipo set iva_gasto = null, prorrata = true where company_id = c and numero = 1;
  if coalesce(public._conta_estimacion_recibida_segura(dic) ->> 'motivo', '') !~ 'primera vez' then raise exception 'REV1 · 1: con prorrata se guardaría sola'; end if;
  delete from public.conta_estimacion_erp10_tipo where company_id = c;
  update public.company_tax_profile set vat_surcharge = true where company_id = c;
  if coalesce(public._conta_estimacion_recibida_segura(dic) ->> 'motivo', '') !~ 'primera vez' then raise exception 'REV1 · 1: con recargo se guardaría sola'; end if;
  update public.company_tax_profile set vat_surcharge = false where company_id = c;
  -- … con sus libros en Cegid sin leer nunca, o con un bien de su importe en Cegid: tampoco.
  insert into public.conta_estimacion_erp10 (account_id, company_id, tipo, ejercicio, actividad, numero, documento_id, como) values (a, c, 'recibida', 2026, 1, 1, ante, 'nueva');
  if coalesce(public._conta_estimacion_recibida_segura(dic) ->> 'motivo', '') !~ '^No consta leído el Cegid' then raise exception 'REV1 · 1: sin leer Cegid se guardaría sola: %', public._conta_estimacion_recibida_segura(dic); end if;
  delete from public.conta_estimacion_erp10 where company_id = c;
  insert into public.conta_erp10_traida_libros_doc (account_id, company_id, tipo, clave, numero, estado, factura, tercero, importe, fecha) values (a, c, 'bien', 'rev1b', '1', 'espera', '2026/1/2900', 'DESPACHO', 60.5, '2026-12-10');
  if (public._conta_estimacion_recibida_segura(dic) ->> 'segura')::boolean then raise exception 'REV1 · 1: con un bien suyo en Cegid se guardaría sola'; end if;
  delete from public.conta_erp10_traida_libros_doc where company_id = c;
  -- … con el grupo repartido a medias entre los demás, ese no vale (REV2: el que más usa el cliente o, sin compras, el 27).
  update public.conta_estimacion_grupo set grupo = '01' where company_id = otros[1] and grupo = '18';
  if public._conta_estimacion_recibida_segura(dic) ->> 'grupo' is distinct from '27' then raise exception 'REV1 · 1: con 3 de 6 manda el voto'; end if;
  update public.conta_estimacion_grupo set grupo = '18' where company_id = otros[1] and numero = 1;

  -- 2 · La primera de otro proveedor: desde REV2, sola con el grupo de los demás. Con una suya ya guardada, con el de esa.
  insert into public.supplier_invoice (id, account_id, company_id, supplier_id, doc_kind, invoice_number, invoice_date, status, source, tax_base_total, tax_total, grand_total, reading_confidence, reading)
  values (luz, a, c, s2, 'invoice', 'FE-2026-MAD-000000000123456', '2026-12-05', 'en_revision', 'ocr', 40, 8.4, 48.4, 'seguro', seg),
         (ante, a, c, s2, 'invoice', 'LUZ-800', '2026-11-02', 'aprobada', 'ocr', 30, 6.3, 36.3, 'seguro', seg);
  if public._conta_estimacion_recibida_segura(luz) ->> 'grupo' is distinct from '15' then raise exception 'REV1 · 2: la primera de la luz da %', public._conta_estimacion_recibida_segura(luz); end if;
  insert into public.conta_estimacion_grupo (account_id, company_id, documento, documento_id, grupo, numero) values (a, c, 'recibida', ante, '15', 9);
  r := public._conta_estimacion_recibida_segura(luz);
  if not (r ->> 'segura')::boolean or r ->> 'grupo' <> '15' then raise exception 'REV1 · 2: la segunda de la luz da %', r; end if;

  -- 3 · La lectura. La que solo dudaba porque su proveedor no estaba dado de alta, pasa; con un aviso apuntado, no.
  update public.supplier_invoice set reading_confidence = 'duda', needs_review = true, reading = seg where id = luz;
  if not (public._conta_estimacion_recibida_segura(luz) ->> 'segura')::boolean then raise exception 'REV1 · 3: bien leída y con su proveedor ya dado de alta, no pasa'; end if;
  update public.supplier_invoice set notes = 'Aviso inventado' where id = luz;
  if coalesce(public._conta_estimacion_recibida_segura(luz) ->> 'motivo', '') !~ 'lectura dudó' then raise exception 'REV1 · 3: con un aviso apuntado pasa'; end if;
  update public.supplier_invoice set notes = null where id = luz;
  -- … la que no se lee del todo bien, solo con todas las comprobaciones bien y dos lecturas iguales.
  insert into public.goods_receipt_ai_session (id, account_id, raw_response) values (ses, a, iguales);
  update public.supplier_invoice set reading = bien, ai_session_id = ses where id = luz;
  if not (public._conta_estimacion_recibida_segura(luz) ->> 'segura')::boolean then raise exception 'REV1 · 3: con dos lecturas iguales y todo bien, no pasa'; end if;
  for x in select * from (values ('una comprobación mal', jsonb_set(bien, '{comprobaciones,1,ok}', 'false'), iguales),
      ('sin comprobaciones', jsonb_set(bien, '{comprobaciones}', '[]'), iguales), ('las comprobaciones a nulo', jsonb_set(bien, '{comprobaciones}', 'null'), iguales),
      ('dos lecturas distintas', bien, '{"lecturas":{"sin_confirmar":false,"distintos":["total"]}}'::jsonb),
      ('una sola lectura', bien, '{"lecturas":{"sin_confirmar":true,"distintos":[]}}'), ('sin segunda lectura', bien, '{}'),
      ('la lectura en duda', jsonb_set(bien, '{confianza}', '"duda"'), iguales),
      ('el N.I.F. de otro proveedor', jsonb_set(seg, '{factura,proveedor,nif}', '"B11111111"'), iguales), ('sin N.I.F. leído', seg #- '{factura,proveedor,nif}', iguales),
      ('a nombre de otra empresa', jsonb_set(seg, '{factura,destinatario,nif}', '"B00000012"'), iguales), ('un lote por aclarar', seg || '{"cruce":{"aclarar":2}}', iguales)) t(que, leido, crudo) loop
    update public.supplier_invoice set reading = x.leido where id = luz; update public.goods_receipt_ai_session set raw_response = x.crudo where id = ses;
    if coalesce(public._conta_estimacion_recibida_segura(luz) ->> 'motivo', '') !~ 'lectura dudó' then raise exception 'REV1 · 3: con % pasa', x.que; end if;
  end loop;
  update public.supplier_invoice set reading = seg where id = luz;

  -- … y bien leída, pero a nombre de otra empresa de la cuenta o con el IVA que ya se dijo que no se deduce: tampoco.
  update public.supplier_invoice set reading_confidence = 'seguro', needs_review = false, reading = jsonb_set(seg, '{factura,destinatario,nif}', '"B00000012"') where id = luz;
  if coalesce(public._conta_estimacion_recibida_segura(luz) ->> 'motivo', '') !~ 'lectura dudó' then raise exception 'REV1 · 3: la de otra empresa de la cuenta pasa'; end if;
  update public.supplier_invoice set reading = seg, recipient_answer = 'no_deduce' where id = luz;
  if coalesce(public._conta_estimacion_recibida_segura(luz) ->> 'motivo', '') !~ 'lectura dudó' then raise exception 'REV1 · 3: con el IVA que no se deduce pasa'; end if;
  update public.supplier_invoice set recipient_answer = null, vat_non_deductible = false, vat_non_deductible_reason = null, reading_confidence = 'duda', needs_review = true where id = luz;

  -- 4 · La regla de oro: lo que puede estar ya en el Cegid del cliente no se guarda, y sin haberlo leído tampoco.
  insert into public.conta_erp10_traida_libros_doc (account_id, company_id, tipo, clave, numero, estado, factura, tercero, importe, fecha)
  values (a, c, 'recibida', 'rev1', '1', 'espera', 'X', 'LUZ INVENTADA', 99, '2026-10-01');
  for x in select * from (values ('su número', 'FE-2026-MAD-000000000123456', 99.0, date '2026-10-01', false), ('sus 20 últimas letras', right('FE2026MAD000000000123456', 20), 99.0, date '2026-10-01', false), ('su importe, a 15 días y con el número corto', '900', 48.4, date '2026-12-20', false),
      ('su importe, un céntimo arriba', 'S/N', 48.41, date '2026-12-05', false), ('su importe, dos meses antes', '555', 48.4, date '2026-10-05', true), ('otra cosa', '555', 12.0, date '2026-12-05', true)) t(que, num, imp, dia, pasa) loop
    update public.conta_erp10_traida_libros_doc set factura = x.num, importe = x.imp, fecha = x.dia where company_id = c;
    r := public._conta_estimacion_recibida_segura(luz);
    if (r ->> 'segura')::boolean <> x.pasa or (not x.pasa and coalesce(r ->> 'motivo', '') !~ 'Cegid del cliente') then raise exception 'REV1 · 4: en Cegid con %, da %', x.que, r; end if;
  end loop;
  -- … «no es repetida» no salta lo que hay en Cegid.
  update public.conta_erp10_traida_libros_doc set factura = 'FE-2026-MAD-000000000123456' where company_id = c;
  update public.supplier_invoice set not_duplicate_confirmed_at = now() where id = luz;
  if coalesce(public._conta_estimacion_recibida_segura(luz) ->> 'motivo', '') !~ 'Cegid del cliente' then raise exception 'REV1 · 4: «no es repetida» salta Cegid'; end if;
  update public.supplier_invoice set not_duplicate_confirmed_at = null where id = luz;
  delete from public.conta_erp10_traida_libros_doc where company_id = c;
  insert into public.conta_despacho_empresa (account_id, codigo, origen, company_id, party_id) values (a, '9001', 'sumied', c, p);
  if coalesce(public._conta_estimacion_recibida_segura(luz) ->> 'motivo', '') !~ '^No consta leído el Cegid' then raise exception 'REV1 · 4: sin leer Cegid se guardaría sola'; end if;
  insert into public.conta_erp10_traida_libros (company_id, account_id, ultima_bien_en, sin_leer) values (c, a, now(), '{"recibida|2026": 0, "bien|0": 1}');
  if not (public._conta_estimacion_recibida_segura(luz) ->> 'segura')::boolean then raise exception 'REV1 · 4: leído Cegid y sin nada suyo, no pasa'; end if;
  update public.conta_erp10_traida_libros set sin_leer = '{"recibida|2026": 3}' where company_id = c;
  if coalesce(public._conta_estimacion_recibida_segura(luz) ->> 'motivo', '') !~ '^No consta leído el Cegid' then raise exception 'REV1 · 4: leído a medias y se guardaría sola'; end if;
  delete from public.conta_erp10_traida_libros where company_id = c;
  delete from public.conta_despacho_empresa where company_id = c;

  -- … ni de un trimestre con el plazo pasado (se presentó fuera), ni de 2025.
  for x in select * from (values (date '2026-08-05'), (date '2025-11-05')) t(dia) loop
    update public.supplier_invoice set invoice_date = x.dia where id = luz;
    if coalesce(public._conta_estimacion_recibida_segura(luz) ->> 'motivo', '') !~ 'mes ya bloqueado' then raise exception 'REV1 · 4: la del % se guardaría sola', x.dia; end if;
  end loop;
  update public.supplier_invoice set invoice_date = '2026-12-05' where id = luz;
  -- … ni la de quien lleva el IVA al gasto en la mayoría de sus compras; en una suelta, sí.
  insert into public.conta_estimacion_erp10_tipo (account_id, company_id, ejercicio, actividad, numero, tipo_factura, iva_gasto) values (a, c, 2026, 1, 1, 1, 21), (a, c, 2026, 1, 2, 1, 5), (a, c, 2026, 1, 3, 1, null);
  if coalesce(public._conta_estimacion_recibida_segura(luz) ->> 'motivo', '') !~ 'no se deduce el IVA' then raise exception 'REV1 · 4: con el IVA al gasto se guardaría sola'; end if;
  update public.conta_estimacion_erp10_tipo set iva_gasto = null where company_id = c and numero = 1;
  if not (public._conta_estimacion_recibida_segura(luz) ->> 'segura')::boolean then raise exception 'REV1 · 4: con una suelta al gasto no pasa'; end if;
  -- … salvo que la suelta sea la última de este proveedor, o que el cliente esté en recargo.
  update public.conta_estimacion_erp10_tipo set numero = 9 where company_id = c and numero = 2;
  if coalesce(public._conta_estimacion_recibida_segura(luz) ->> 'motivo', '') !~ 'no se deduce el IVA' then raise exception 'REV1 · 4: con la última de este proveedor al gasto se guardaría sola'; end if;
  delete from public.conta_estimacion_erp10_tipo where company_id = c;
  update public.company_tax_profile set vat_surcharge = true where company_id = c;
  if coalesce(public._conta_estimacion_recibida_segura(luz) ->> 'motivo', '') !~ 'no se deduce el IVA' then raise exception 'REV1 · 4: en recargo se guardaría sola'; end if;
  update public.company_tax_profile set vat_surcharge = false where company_id = c;

  -- 5 · La pasada: con el interruptor apagado no toca nada; encendido, guarda las dos, y la que ya estaba en los libros deja de estar por revisar. La devuelta por una persona, no.
  insert into public.supplier_invoice (id, account_id, company_id, supplier_id, doc_kind, invoice_number, invoice_date, status, source, tax_base_total, tax_total, grand_total, reading_confidence)
  values (ya, a, c, s3, 'invoice', 'T-1', '2026-12-02', 'en_revision', 'ocr', 10, 2.1, 12.1, 'duda'), (dev, a, c, s3, 'invoice', 'T-2', '2026-12-03', 'en_revision', 'ocr', 20, 4.2, 24.2, 'duda');
  insert into public.conta_estimacion_grupo (account_id, company_id, documento, documento_id, grupo, numero) values (a, c, 'recibida', ya, '01', 1), (a, c, 'recibida', dev, '01', 2);
  insert into public.supplier_invoice_auto (invoice_id, account_id, company_id, estado) values (dev, a, c, 'deshecha');
  insert into public.company_purchase_setting (company_id, account_id, receives_goods, post_safe_invoices) values (c, a, false, false) on conflict (company_id) do update set post_safe_invoices = false;
  perform public._conta_estimacion_recibidas_solas(c);
  if (select count(*) from public.supplier_invoice where company_id = c and status = 'en_revision') <> 4 then raise exception 'REV1 · 5: apagado y ha tocado algo'; end if;
  update public.company_purchase_setting set post_safe_invoices = true where company_id = c;
  r := public._conta_estimacion_recibidas_solas(c);
  if (r ->> 'guardadas')::int <> 2 then raise exception 'REV1 · 5: la pasada da %', r; end if;
  if (select string_agg(g.grupo, ',' order by g.grupo) from public.conta_estimacion_grupo g where g.documento_id in (dic, luz)) is distinct from '15,18' then raise exception 'REV1 · 5: mal los grupos'; end if;
  if (select array_agg(i.id) from public.supplier_invoice i where i.company_id = c and i.status = 'en_revision') is distinct from array[dev] then raise exception 'REV1 · 5: no quedan por revisar las que toca'; end if;
  if (select count(*) from public.supplier_invoice_auto where company_id = c and estado = 'apuntada') <> 2 then raise exception 'REV1 · 5: no queda dicho quién la guardó'; end if;
  r := public._conta_estimacion_recibidas_solas(c);
  if (r ->> 'guardadas')::int <> 0 then raise exception 'REV1 · 5: la segunda pasada guarda otra vez: %', r; end if;

  -- 6 · La que una persona quita de los libros no vuelve sola a la media hora.
  delete from public.conta_estimacion_grupo where documento_id = luz;
  r := public._conta_estimacion_recibidas_solas(c);
  if (r ->> 'guardadas')::int <> 0 or coalesce(public._conta_estimacion_recibida_segura(luz) ->> 'motivo', '') !~ 'la quitó de los libros' then raise exception 'REV1 · 6: vuelve sola: %', r; end if;

  -- 7 · Nadie de fuera las llama.
  if has_function_privilege('authenticated', 'public._conta_lectura_vale(uuid)', 'execute') or has_function_privilege('anon', 'public._conta_grupo_del_despacho(uuid)', 'execute')
     or has_function_privilege('authenticated', 'public._conta_estimacion_recibida_segura(uuid)', 'execute') or has_function_privilege('authenticated', 'public._conta_estimacion_recibidas_solas(uuid)', 'execute') then
    raise exception 'REV1 · 7: la app puede llamar a una función del servicio';
  end if;
  raise notice 'REV1: todo bien';
end $$;

-- 8 · La vuelta atrás deja las dos de antes y quita las nuevas.
\i supabase/vuelta-atras/20261224T2330_sqmawx_rev1_las_que_ya_son_seguras.down.sql
do $$ begin
  if to_regprocedure('public._conta_lectura_vale(uuid)') is not null or to_regprocedure('public._conta_grupo_del_despacho(uuid)') is not null
     or pg_get_functiondef('public._conta_estimacion_recibida_segura(uuid)'::regprocedure) ~ 'REV1' or pg_get_functiondef('public._conta_estimacion_recibidas_solas(uuid)'::regprocedure) ~ 'REV1' then
    raise exception 'REV1 · 8: la vuelta atrás no la deja como estaba';
  end if;
end $$;
rollback;
