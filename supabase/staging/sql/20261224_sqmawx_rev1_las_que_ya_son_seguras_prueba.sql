-- supabase/staging/sql/20261224_sqmawx_rev1_las_que_ya_son_seguras_prueba.sql
--
-- REV1 · Lo que ya es seguro no espera a nadie: la primera factura de un proveedor que el despacho lleva siempre igual, la que solo dudaba por su proveedor o por el papel, y
-- la que ya está en los libros. Y lo que puede estar ya en el Cegid del cliente, no se guarda. Todo inventado, en ROLLBACK.
-- sin usuario: son funciones solo del servicio (las llama el cron), sin permiso para la app.
begin;
do $$
declare
  a uuid := gen_random_uuid(); d uuid := gen_random_uuid(); c uuid := gen_random_uuid(); s uuid := gen_random_uuid(); s2 uuid := gen_random_uuid(); s3 uuid := gen_random_uuid(); p uuid := gen_random_uuid();
  ses uuid := gen_random_uuid(); em uuid := gen_random_uuid(); dic uuid := gen_random_uuid(); luz uuid := gen_random_uuid(); ya uuid := gen_random_uuid(); dev uuid := gen_random_uuid();
  otros uuid[] := '{}'; o uuid; f uuid; k int; r jsonb; x record; bien constant jsonb := '{"confianza":"probable","comprobaciones":[{"ok":true,"que":"cuadra"},{"ok":true,"que":"nif"}]}';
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

  -- 1 · La primera del propio despacho: la mayoría basta, pero solo si es de las que emitió en Sumied.
  r := public._conta_estimacion_recibida_segura(dic);
  if r ->> 'motivo' !~ 'primera vez' then raise exception 'REV1 · 1: sin enlazar, con 4 de 6, da %', r; end if;
  insert into public.conta_emitida_a_cliente (emitida_id, recibida_id, account_id, company_id, estado) values (em, dic, a, c, 'nueva');
  r := public._conta_estimacion_recibida_segura(dic);
  if not (r ->> 'segura')::boolean or r ->> 'grupo' <> '18' or r ->> 'porque' !~ '^Primera de' then raise exception 'REV1 · 1: la primera del despacho da %', r; end if;

  -- 2 · La primera de otro proveedor: cinco clientes o más y nueve de cada diez en el mismo grupo.
  insert into public.supplier_invoice (id, account_id, company_id, supplier_id, doc_kind, invoice_number, invoice_date, status, source, tax_base_total, tax_total, grand_total, reading_confidence)
  values (luz, a, c, s2, 'invoice', 'LUZ-900', '2026-12-05', 'en_revision', 'ocr', 40, 8.4, 48.4, 'seguro');
  r := public._conta_estimacion_recibida_segura(luz);
  if not (r ->> 'segura')::boolean or r ->> 'grupo' <> '15' then raise exception 'REV1 · 2: la primera de la luz da %', r; end if;
  update public.conta_estimacion_grupo set grupo = '01' where company_id = otros[1] and grupo = '15';
  if (public._conta_estimacion_recibida_segura(luz) ->> 'segura')::boolean then raise exception 'REV1 · 2: con 5 de 6 se guardaría sola'; end if;
  delete from public.conta_estimacion_grupo where company_id in (otros[1], otros[2]) and numero = 2;
  if (public._conta_estimacion_recibida_segura(luz) ->> 'segura')::boolean then raise exception 'REV1 · 2: con 4 clientes se guardaría sola'; end if;
  insert into public.conta_estimacion_grupo (account_id, company_id, documento, documento_id, grupo, numero)
  select a, i.company_id, 'recibida', i.id, '15', 2 from public.supplier_invoice i where i.company_id in (otros[1], otros[2]) and i.supplier_id = s2;
  if not (public._conta_estimacion_recibida_segura(luz) ->> 'segura')::boolean then raise exception 'REV1 · 2: otra vez los seis y no pasa'; end if;
  -- … y un proveedor que nadie lleva, tampoco.
  update public.supplier_invoice set supplier_id = s3 where id = luz;
  if public._conta_estimacion_recibida_segura(luz) ->> 'motivo' !~ 'primera vez' then raise exception 'REV1 · 2: un proveedor que nadie lleva se guardaría solo'; end if;
  update public.supplier_invoice set supplier_id = s2 where id = luz;

  -- 3 · La lectura. La que solo dudaba porque su proveedor no estaba dado de alta, pasa; con un aviso apuntado, no.
  update public.supplier_invoice set reading_confidence = 'duda', needs_review = true, reading = '{"confianza":"seguro"}' where id = luz;
  if not (public._conta_estimacion_recibida_segura(luz) ->> 'segura')::boolean then raise exception 'REV1 · 3: bien leída y con su proveedor ya dado de alta, no pasa'; end if;
  update public.supplier_invoice set notes = 'Aviso inventado' where id = luz;
  if public._conta_estimacion_recibida_segura(luz) ->> 'motivo' !~ 'lectura dudó' then raise exception 'REV1 · 3: con un aviso apuntado pasa'; end if;
  update public.supplier_invoice set notes = null where id = luz;
  -- … la que no se lee del todo bien, solo con todas las comprobaciones bien y dos lecturas iguales.
  insert into public.goods_receipt_ai_session (id, account_id, raw_response) values (ses, a, '{"lecturas":{"sin_confirmar":false,"distintos":[]}}');
  update public.supplier_invoice set reading = bien, ai_session_id = ses where id = luz;
  if not (public._conta_estimacion_recibida_segura(luz) ->> 'segura')::boolean then raise exception 'REV1 · 3: con dos lecturas iguales y todo bien, no pasa'; end if;
  for x in select * from (values ('una comprobación mal', jsonb_set(bien, '{comprobaciones,1,ok}', 'false'), '{"lecturas":{"sin_confirmar":false,"distintos":[]}}'::jsonb),
      ('sin comprobaciones', '{"confianza":"probable","comprobaciones":[]}', '{"lecturas":{"sin_confirmar":false,"distintos":[]}}'),
      ('dos lecturas distintas', bien, '{"lecturas":{"sin_confirmar":false,"distintos":["total"]}}'),
      ('una sola lectura', bien, '{"lecturas":{"sin_confirmar":true,"distintos":[]}}'), ('sin segunda lectura', bien, '{}'),
      ('la lectura en duda', jsonb_set(bien, '{confianza}', '"duda"'), '{"lecturas":{"sin_confirmar":false,"distintos":[]}}')) t(que, leido, crudo) loop
    update public.supplier_invoice set reading = x.leido where id = luz; update public.goods_receipt_ai_session set raw_response = x.crudo where id = ses;
    if public._conta_estimacion_recibida_segura(luz) ->> 'motivo' !~ 'lectura dudó' then raise exception 'REV1 · 3: con % pasa', x.que; end if;
  end loop;
  update public.supplier_invoice set reading = '{"confianza":"seguro"}' where id = luz;

  -- 4 · La regla de oro: lo que puede estar ya en el Cegid del cliente no se guarda, y sin haberlo leído tampoco.
  insert into public.conta_erp10_traida_libros_doc (account_id, company_id, tipo, clave, numero, estado, factura, tercero, importe, fecha)
  values (a, c, 'recibida', 'rev1', '1', 'espera', 'LUZ-900', 'LUZ INVENTADA', 99, '2026-10-01');
  for x in select * from (values ('su número', 'LUZ-900', 99.0, date '2026-10-01', false), ('su importe, a 15 días y con el número corto', '900', 48.4, date '2026-12-20', false),
      ('su importe, un céntimo arriba', 'S/N', 48.41, date '2026-12-05', false), ('su importe, dos meses antes', '555', 48.4, date '2026-10-05', true), ('otra cosa', '555', 12.0, date '2026-12-05', true)) t(que, num, imp, dia, pasa) loop
    update public.conta_erp10_traida_libros_doc set factura = x.num, importe = x.imp, fecha = x.dia where company_id = c;
    r := public._conta_estimacion_recibida_segura(luz);
    if (r ->> 'segura')::boolean <> x.pasa or (not x.pasa and r ->> 'motivo' !~ 'Cegid del cliente') then raise exception 'REV1 · 4: en Cegid con %, da %', x.que, r; end if;
  end loop;
  delete from public.conta_erp10_traida_libros_doc where company_id = c;
  insert into public.conta_despacho_empresa (account_id, codigo, origen, company_id, party_id) values (a, '9001', 'sumied', c, p);
  if public._conta_estimacion_recibida_segura(luz) ->> 'motivo' !~ '^Falta leer el Cegid' then raise exception 'REV1 · 4: sin leer Cegid se guardaría sola'; end if;
  delete from public.conta_despacho_empresa where company_id = c;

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

  -- 6 · El cliente que lleva su IVA al gasto (grupo 19): la primera de un proveedor la reparte una persona.
  delete from public.conta_estimacion_grupo where documento_id in (luz);
  update public.supplier_invoice set status = 'en_revision' where id = luz; delete from public.supplier_invoice_auto where invoice_id = luz;
  if not (public._conta_estimacion_recibida_segura(luz) ->> 'segura')::boolean then raise exception 'REV1 · 6: sin el 19 tenía que pasar'; end if;
  update public.conta_estimacion_grupo set grupo = '19' where documento_id = ya;
  if public._conta_estimacion_recibida_segura(luz) ->> 'motivo' !~ 'primera vez' then raise exception 'REV1 · 6: con el IVA al gasto se guardaría sola'; end if;

  -- 7 · Nadie de fuera las llama.
  if has_function_privilege('authenticated', 'public._conta_lectura_vale(uuid)', 'execute') or has_function_privilege('anon', 'public._conta_grupo_de_primera(uuid, boolean)', 'execute')
     or has_function_privilege('authenticated', 'public._conta_estimacion_recibida_segura(uuid)', 'execute') or has_function_privilege('authenticated', 'public._conta_estimacion_recibidas_solas(uuid)', 'execute') then
    raise exception 'REV1 · 7: la app puede llamar a una función del servicio';
  end if;
  raise notice 'REV1: todo bien';
end $$;

-- 8 · La vuelta atrás deja las dos de antes y quita las nuevas.
\i supabase/vuelta-atras/20261224T2330_sqmawx_rev1_las_que_ya_son_seguras.down.sql
do $$ begin
  if to_regprocedure('public._conta_lectura_vale(uuid)') is not null or to_regprocedure('public._conta_grupo_de_primera(uuid, boolean)') is not null
     or pg_get_functiondef('public._conta_estimacion_recibida_segura(uuid)'::regprocedure) ~ 'REV1' or pg_get_functiondef('public._conta_estimacion_recibidas_solas(uuid)'::regprocedure) ~ 'REV1' then
    raise exception 'REV1 · 8: la vuelta atrás no la deja como estaba';
  end if;
end $$;
rollback;
