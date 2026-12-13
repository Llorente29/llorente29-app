-- supabase/staging/sql/20261213_pdf1_signo_menos_prueba.sql
--
-- SOLO STAGING. Prueba del PDF1: la 1222 (los PDF de las 54 facturas de noviembre con retención de la autónoma, por rehacer:
-- customer_invoice sin PDF, fuera el documento de su asiento y su apunte en el historial) y su vuelta atrás. Todo en una
-- transacción con ROLLBACK: staging no cambia.
--
-- En staging no existe la empresa de la autónoma: se crea aquí, en la cuenta A de las semillas, con todo INVENTADO (T11):
-- un cliente «Cliente PDF1», NIF de prueba a la vista (empiezan por ceros) y sin un dato de nadie. Como en producción el
-- 13/12 (después del A14 y de «Hacer los PDF que faltan»):
--   · 58 facturas de la serie 1 (574 a 631) del 30/11, con su PDF, su asiento, el documento del asiento (su PDF) y su línea
--     de la emisión de 2026-11 con lo que pinta su PDF; 54 con retención del 15 % en su línea (80 + 16,80 − 12; las 54 suman
--     5.512,30 € — la 574 es mayor para cuadrar — y 699,00 € de retención, como en producción) y 4 sin ella;
--     y la 17 de la serie 3, sin retención;
--   · en la emisión de 2026-10, una más de la empresa CON retención: no es de la tanda, no se toca;
--   · una factura de OTRA empresa de la cuenta, con retención, su PDF y su documento: no se toca.
-- Los caminos: 2 la 1222 (lo que deja y lo que no toca) y que el PDF se puede rehacer; 3 la vuelta atrás lo deja todo
-- como estaba (la misma huella), también con un PDF ya rehecho.
-- La ejecuta antes-de-subir (regla 8) y la prueba de staging de la rama.
-- sin usuario: la 1222 son datos que aplica el workflow de producción.

begin;
do $$ declare v_filas boolean := false; begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA PDF1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if exists (select 1 from public.company where id = 'dc43e21d-2992-4eb3-a378-c867f86d6644') then
    raise exception 'PRUEBA PDF1 · 0: en esta base ya existe la empresa de la autónoma: la prueba no la pisa.';
  end if;
  -- La rama la ensaya con sus migraciones ya pasadas en la misma sesión: en staging la 1222 no hace nada más que crear su
  -- respaldo vacío. Con filas, sí estaría aplicada de verdad.
  if to_regclass('public.conta_respaldo_pdf1_pdf') is not null then execute 'select exists (select 1 from public.conta_respaldo_pdf1_pdf)' into v_filas; end if;
  if v_filas then
    raise exception 'PRUEBA PDF1 · 0: la 1222 ya está aplicada en esta base (su respaldo tiene filas).';
  end if;
end $$;
set local statement_timeout = '120s';

-- 1 · Preparar (como postgres, sin disparadores ni claves ajenas) -------------------------------------------------------------
set local session_replication_role = replica;
do $$
declare
  v_acc  constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
  v_e    constant uuid := 'dc43e21d-2992-4eb3-a378-c867f86d6644';
  v_otra constant uuid := 'd0f10000-0000-4000-8000-0000000000e2';
  v_fy   constant uuid := 'd0f10000-0000-4000-8000-0000000000f1';
  v_cli  constant uuid := 'd0f10000-0000-4000-8000-000000000001';
  v_iva uuid; v_ret uuid; c705 uuid;
  i int; v_num int; v_serie text; v_base numeric; v_cuota numeric; v_rete numeric; v_total numeric; v_fecha date; v_mes text;
  v_inv uuid; v_ent uuid; v_txt text; v_ruta text; v_emp uuid;
begin
  select id into v_iva from public.tax_rate where code = 'iva_general' and rate = 21 order by valid_from desc limit 1;
  if v_iva is null then raise exception 'PRUEBA PDF1 · 1: no encuentro el IVA general al 21 %% en esta base.'; end if;
  select id into v_ret from public.withholding_rate where is_system and code = 'profesional' and rate = 15 limit 1;
  if v_ret is null then raise exception 'PRUEBA PDF1 · 1: no encuentro la retención del 15 %% en esta base.'; end if;

  insert into public.company (id, account_id, legal_name, trade_name, tax_id) values (v_e, v_acc, 'Autónoma de Prueba PDF1', 'Autónoma PDF1', '00000000T');
  insert into public.company (id, account_id, legal_name, trade_name, tax_id) values (v_otra, v_acc, 'Otra de Prueba PDF1', 'Otra PDF1', '00000001R');
  insert into public.fiscal_year (id, account_id, company_id, code, starts_on, ends_on, status, origin) values (v_fy, v_acc, v_e, '2026', '2026-01-01', '2026-12-31', 'open', 'folvy');
  insert into public.party (id, account_id, name, tax_id) values (v_cli, v_acc, 'Cliente PDF1', '00000002W');
  c705 := gen_random_uuid();
  insert into public.company_account (id, account_id, company_id, plan, code, template_code, name, kind, source) values
    (c705, v_acc, v_e, 'pymes', '70500000', '705', 'Prestaciones de servicios', 'own', 'manual');

  -- 1..54: serie 1 con retención (la 1, 893,31 + 187,59 − 63 = 1.017,90; las demás, 80 + 16,80 − 12 = 84,80: suman
  -- 5.512,30 € y 699,00 € de retención); 55..58: serie 1 sin ella; 59: la 3/17; 60: serie 1, octubre, con retención; 61: la de la OTRA
  -- empresa, con retención.
  for i in 1..61 loop
    v_rete := 0; v_fecha := '2026-11-30'; v_mes := '2026-11'; v_emp := v_e;
    if i <= 58 then v_serie := '1'; v_num := 573 + i; elsif i = 59 then v_serie := '3'; v_num := 17; else v_serie := '1'; v_num := 440 + i; end if;
    if i = 1 then v_base := 893.31; v_cuota := 187.59; v_rete := 63;
    elsif i <= 54 then v_base := 80; v_cuota := 16.80; v_rete := 12;
    elsif i <= 58 then v_base := 200; v_cuota := 42;
    elsif i = 59 then v_base := 30; v_cuota := 6.30;
    elsif i = 60 then v_base := 100; v_cuota := 21; v_rete := 15; v_fecha := '2026-10-31'; v_mes := '2026-10';
    else v_base := 100; v_cuota := 21; v_rete := 15; v_emp := v_otra; end if;
    v_total := v_base + v_cuota - v_rete;
    v_txt := '2026/' || v_serie || '/' || v_num;
    v_inv := ('d0f10000-0000-4000-8000-' || lpad(to_hex(1000 + i), 12, '0'))::uuid;
    v_ent := ('d0f10000-0000-4000-8000-' || lpad(to_hex(2000 + i), 12, '0'))::uuid;
    v_ruta := v_acc || '/ventas/' || v_inv || '/' || left(md5('raya' || i), 16) || '.pdf';
    insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, number, entry_date, concept, source_type, source_id, status,
                                      party_id, document_ref, document_date, validated_at, validated_by_name, chain_seq, hash)
    values (v_ent, v_acc, v_emp, v_fy, 1, i, v_fecha, 'Factura ' || v_txt || ' · Cliente PDF1', 'customer_invoice', v_inv, 'validado',
            v_cli, v_txt, v_fecha, now(), 'Prueba PDF1', i, md5('asiento' || i));
    insert into public.customer_invoice (id, account_id, company_id, status, doc_type, origin, series_code, fiscal_year, number, number_text, issue_date, due_date,
                                         party_id, customer, base, tax, withholding_amount, total, entry_id, pdf_path, pdf_sha256, pdf_bytes,
                                         hash, prev_hash, issued_at, issued_by_name)
    values (v_inv, v_acc, v_emp, 'emitida', 'factura', 'a_mano', v_serie, 2026, v_num, v_txt, v_fecha, v_fecha, v_cli,
            jsonb_build_object('nombre', 'Cliente PDF1', 'nif', '00000002W'), v_base, v_cuota, v_rete, v_total, v_ent,
            v_ruta, md5('raya' || i) || md5('pdf' || i), 700000 + i, md5('huella' || i) || md5('h' || i), null, '2026-12-02 16:13:00+00', 'Prueba PDF1');
    insert into public.customer_invoice_line (account_id, company_id, invoice_id, position, concept, quantity, unit_price, tax_rate_id, tax_pct, revenue_account_id, amount, tax_amount, withholding_rate_id)
    values (v_acc, v_emp, v_inv, 1, 'Servicio de prueba', 1, v_base, v_iva, 21, c705, v_base, v_cuota, case when v_rete <> 0 then v_ret end);
    insert into public.journal_entry_document (account_id, company_id, entry_id, kind, storage_path, file_name, sha256, size_bytes, created_by_name)
    values (v_acc, v_emp, v_ent, 'factura_expedida', v_ruta, 'Factura_2026-' || v_serie || '-' || v_num || '.pdf', md5('raya' || i) || md5('pdf' || i), 700000 + i, 'Prueba PDF1');
    if i <= 60 then
      insert into public.conta_factura_sumied_emitida (company_id, account_id, mes, serie, cliente, invoice_id, emitida_por, pdf_datos)
      values (v_e, v_acc, v_mes, v_serie, 9000 + i, v_inv, 'Prueba PDF1',
              jsonb_build_object('filas', jsonb_build_array(jsonb_build_object('tipo', 'linea', 'nombre', 'Servicio de prueba', 'mes', 'noviembre 2026', 'explicacion', null,
                                 'cantidad', 1, 'precioCent', round(v_base * 100), 'importeCent', round(v_base * 100))), 'pago', null, 'pagado', null, 'mes_servicio', v_mes));
    end if;
    insert into public.customer_invoice_event (account_id, company_id, invoice_id, kind, text, by_name)
    values (v_acc, v_emp, v_inv, 'emitida', 'Emitida con el nº ' || v_txt || '.', 'Prueba PDF1');
  end loop;
end $$;
set local session_replication_role = origin;

create or replace function pg_temp.huella() returns text language sql as $$
  select md5(
    coalesce((select string_agg(i.id || '|' || i.issue_date || '|' || coalesce(i.hash, '') || '|' || coalesce(i.prev_hash, '') || '|' || coalesce(i.pdf_path, '')
                                || '|' || coalesce(i.pdf_sha256, '') || '|' || coalesce(i.pdf_bytes::text, '') || '|' || i.number_text || '|' || i.total || '|' || coalesce(i.sent_at::text, ''), ';' order by i.id)
                from public.customer_invoice i where i.account_id = 'c01a0000-0000-4000-8000-00000000000a' and i.id::text like 'd0f10000-%'), '')
    || '#' || coalesce((select string_agg(d.id || '|' || d.entry_id || '|' || d.kind || '|' || d.storage_path || '|' || d.sha256, ';' order by d.id)
                from public.journal_entry_document d where d.account_id = 'c01a0000-0000-4000-8000-00000000000a'), '')
    || '#' || (select count(*) from public.customer_invoice_event where account_id = 'c01a0000-0000-4000-8000-00000000000a'))
$$;
create temp table _pdf1p (k text primary key, v text) on commit drop;
insert into _pdf1p select 'antes', pg_temp.huella();
insert into _pdf1p select 'fuera', (select string_agg(pdf_path || '|' || pdf_sha256, ';' order by id) from public.customer_invoice
                                     where id::text like 'd0f10000-%' and not (series_code = '1' and number between 574 and 631 and withholding_amount <> 0 and issue_date = '2026-11-30'));
do $$ begin
  if (select count(*) from public.customer_invoice where company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and series_code = '1' and issue_date = '2026-11-30'
        and withholding_amount <> 0 having sum(total) = 5512.30 and sum(withholding_amount) = 699.00) is distinct from 54 then
    raise exception 'PRUEBA PDF1 · 1: la preparación no deja 54 con retención por 5.512,30 € y 699,00 €.';
  end if;
end $$;

-- 2 · La 1222: los PDF de las 54, por rehacer -----------------------------------------------------------------------------------
\i supabase/migrations/20261213T1222_pdf1_pdf_de_las_54_por_rehacer.sql

do $$
declare v_e constant uuid := 'dc43e21d-2992-4eb3-a378-c867f86d6644'; n int;
begin
  select count(*) into n from public.customer_invoice where company_id = v_e and issue_date = '2026-11-30' and series_code = '1'
     and number between 574 and 631 and withholding_amount <> 0 and pdf_path is null and pdf_sha256 is null and pdf_bytes is null;
  if n <> 54 then raise exception 'PRUEBA PDF1 · 2: % de 54 facturas sin PDF.', n; end if;
  if exists (select 1 from public.customer_invoice where id::text like 'd0f10000-%' and hash is distinct from md5('huella' || (('x' || right(id::text, 4))::bit(16)::int - 1000)) || md5('h' || (('x' || right(id::text, 4))::bit(16)::int - 1000))) then
    raise exception 'PRUEBA PDF1 · 2: ha cambiado la huella de alguna factura.';
  end if;
  if (select sum(total) from public.customer_invoice where company_id = v_e and series_code = '1' and issue_date = '2026-11-30' and withholding_amount <> 0) <> 5512.30 then
    raise exception 'PRUEBA PDF1 · 2: los importes han cambiado.';
  end if;
  if exists (select 1 from public.journal_entry_document d join public.customer_invoice i on i.entry_id = d.entry_id
              where i.company_id = v_e and i.issue_date = '2026-11-30' and i.withholding_amount <> 0) then
    raise exception 'PRUEBA PDF1 · 2: algún asiento de las 54 sigue apuntando al PDF de antes.';
  end if;
  select count(*) into n from public.customer_invoice_event where company_id = v_e and kind = 'pdf_por_rehacer'
     and text = 'PDF por rehacer: la retención salía sin su signo menos (PDF1)' and by_name = 'Julio (13/12, PDF1)';
  if n <> 54 then raise exception 'PRUEBA PDF1 · 2: % de 54 «PDF por rehacer» en el historial.', n; end if;
  -- Lo que no se toca: las 4 sin retención, la 3/17, la de octubre y la de la otra empresa, con su PDF y su documento.
  if (select v from _pdf1p where k = 'fuera') <> (select string_agg(pdf_path || '|' || pdf_sha256, ';' order by id) from public.customer_invoice
                                                   where id::text like 'd0f10000-%' and not (series_code = '1' and number between 574 and 631 and withholding_amount <> 0 and issue_date = '2026-11-30'))
     or (select count(*) from public.journal_entry_document d join public.customer_invoice i on i.entry_id = d.entry_id
          where i.id::text like 'd0f10000-%' and not (i.series_code = '1' and i.number between 574 and 631 and i.withholding_amount <> 0 and i.issue_date = '2026-11-30')) <> 7 then
    raise exception 'PRUEBA PDF1 · 2: se ha tocado una factura de fuera de la tanda (sin retención, la 3/17, octubre o la otra empresa) o su documento.';
  end if;
  -- «Hacer los PDF que faltan» de 2026-11 ve exactamente las 54.
  select count(*) into n from public.customer_invoice i join public.conta_factura_sumied_emitida m on m.invoice_id = i.id
   where m.mes = '2026-11' and m.company_id = v_e and i.pdf_path is null;
  if n <> 54 then raise exception 'PRUEBA PDF1 · 2: «Hacer los PDF que faltan» vería % y no las 54.', n; end if;
  raise notice 'PRUEBA PDF1 · 2: 54 facturas sin PDF, con sus números, importes y huellas; sin documento en su asiento; 54 «PDF por rehacer»; las demás, quietas; el botón de 2026-11 ve las 54.';
end $$;

-- El PDF se puede rehacer: conta_venta_pdf_guardar con una (la 574), como «Hacer los 54 PDF que faltan». Necesita el almacén
-- (storage.objects), que hay en staging y no en la base local (scripts/staging/base-local.sh): allí se dice y se salta.
select set_config('request.jwt.claims', '{"role": "service_role"}', true);
do $$
declare v_id constant uuid := 'd0f10000-0000-4000-8000-0000000003e9';
        v_ruta constant text := 'c01a0000-0000-4000-8000-00000000000a/ventas/d0f10000-0000-4000-8000-0000000003e9/' || left(md5('signo'), 16) || '.pdf';
begin
  if to_regclass('storage.objects') is null then
    raise notice 'PRUEBA PDF1 · 2: sin almacén en esta base (la local): no se prueba rehacer el PDF; en staging, sí.';
    return;
  end if;
  insert into storage.objects (bucket_id, name) values ('conta-documentos', v_ruta);
  perform public.conta_venta_pdf_guardar(v_id, v_ruta, md5('signo') || md5('signo2'), 760000);
  if (select pdf_sha256 from public.customer_invoice where id = v_id) is distinct from md5('signo') || md5('signo2')
     or (select count(*) from public.journal_entry_document d join public.customer_invoice i on i.entry_id = d.entry_id
          where i.id = v_id and d.kind = 'factura_expedida' and d.storage_path = i.pdf_path) <> 1 then
    raise exception 'PRUEBA PDF1 · 2: el PDF rehecho no se guarda con su factura y su asiento.';
  end if;
  raise notice 'PRUEBA PDF1 · 2: el PDF de la 574 se rehace y se guarda con su factura y su asiento.';
end $$;
select set_config('request.jwt.claims', '', true);

-- 3 · La vuelta atrás -----------------------------------------------------------------------------------------------------------
\i supabase/vuelta-atras/20261213T1222_pdf1_pdf_de_las_54_por_rehacer.down.sql

do $$ begin
  if to_regclass('public.conta_respaldo_pdf1_pdf') is not null then
    raise exception 'PRUEBA PDF1 · 3: la vuelta atrás tiene que quitar la tabla de respaldo.';
  end if;
  if pg_temp.huella() <> (select v from _pdf1p where k = 'antes') then
    raise exception 'PRUEBA PDF1 · 3: la vuelta atrás no lo deja como estaba.';
  end if;
  raise notice 'PRUEBA PDF1 · 3: vuelta atrás: todo como antes (la misma huella), también la del PDF rehecho; sin la tabla de respaldo.';
end $$;

rollback;
