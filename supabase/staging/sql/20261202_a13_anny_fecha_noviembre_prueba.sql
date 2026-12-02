-- supabase/staging/sql/20261202_a13_anny_fecha_noviembre_prueba.sql
--
-- SOLO STAGING. Prueba del A13 (20261202T1731_a13_anny_fecha_noviembre) y de su vuelta atrás, sobre datos. Todo en una
-- transacción con ROLLBACK: staging no cambia.
--
-- En staging no existe la empresa de la autónoma: se crea aquí, en la cuenta A de las semillas, con todo INVENTADO (T11):
-- un cliente «Cliente A13», NIF de prueba a la vista (empiezan por ceros) y sin un dato de nadie. Lo que deja «Emitir las
-- facturas» el 02/12, como en producción:
--   · 58 facturas de la serie 1 (574 a 631) por 5.621,20 € y la 17 de la serie 3 por 36,30 €, todas del 02/12, con su PDF,
--     su asiento validado (430, 705, 477 con su libro; una con la retención a la 473), su libro de IVA, el documento de su
--     asiento y su línea de la emisión de 2026-11;
--   · la cadena de sus huellas con la fórmula de conta_venta_emitir y con la forma de árbol que tiene en producción (varias
--     cuelgan de la misma anterior); la primera cuelga de una factura anterior de la empresa (serie 2, 15/11), que no se toca;
--   · la cadena de asientos: dos del banco de noviembre delante (no se tocan) y las 59 detrás;
--   · una factura de OTRA empresa de la cuenta, también del 02/12 y de la serie 1 con número 600: no se toca.
-- Los caminos: 2 la migración; 3 lo que deja (fechas, números, importes, PDF, libro, documentos, historial, las dos cadenas,
-- lo que no se toca y que el PDF se puede rehacer: conta_venta_pdf_guardar con una factura); 4 la vuelta atrás lo deja todo
-- como estaba (la misma huella de antes), también la factura del PDF rehecho.
-- La ejecuta antes-de-subir (regla 8) y la prueba de staging de la rama.
-- sin usuario: son datos que aplica el workflow de producción (la 1731) y su vuelta atrás, no los ejecuta nadie desde la app.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA A13: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if exists (select 1 from public.company where id = 'dc43e21d-2992-4eb3-a378-c867f86d6644') then
    raise exception 'PRUEBA A13 · 0: en esta base ya existe la empresa de la autónoma: la prueba no la pisa.';
  end if;
  if to_regclass('public.conta_respaldo_a13_fecha') is not null then
    raise exception 'PRUEBA A13 · 0: la 1731 ya está aplicada en esta base.';
  end if;
end $$;
set local statement_timeout = '120s';

-- 1 · Preparar (como postgres, sin disparadores ni claves ajenas) -------------------------------------------------------------
set local session_replication_role = replica;
do $$
declare
  v_acc  constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
  v_e    constant uuid := 'dc43e21d-2992-4eb3-a378-c867f86d6644';
  v_otra constant uuid := 'a1300000-0000-4000-8000-0000000000e2';
  v_fy   constant uuid := 'a1300000-0000-4000-8000-0000000000f1';
  v_cli  constant uuid := 'a1300000-0000-4000-8000-000000000001';
  v_de   constant date := '2026-12-02';
  v_emisor constant text := '00000000T';
  v_iva uuid; v_ret uuid; c430 uuid; c705 uuid; c477 uuid; c473 uuid; c572 uuid; c629 uuid;
  i int; v_num int; v_serie text; v_base numeric; v_cuota numeric; v_rete numeric; v_total numeric;
  v_inv uuid; v_ent uuid; v_l477 uuid; v_seq int := 0; v_prev text; v_hash text; v_txt text; v_ia timestamptz; r record;
  v_hashes text[] := '{}';
begin
  select id into v_iva from public.tax_rate where code = 'iva_general' and rate = 21 order by valid_from desc limit 1;
  if v_iva is null then raise exception 'PRUEBA A13 · 1: no encuentro el IVA general al 21 %% en esta base.'; end if;
  select id into v_ret from public.withholding_rate where is_system and code = 'profesional' and rate = 15 limit 1;

  insert into public.company (id, account_id, legal_name, trade_name, tax_id) values (v_e, v_acc, 'Autónoma de Prueba A13', 'Autónoma A13', v_emisor);
  insert into public.company (id, account_id, legal_name, trade_name, tax_id) values (v_otra, v_acc, 'Otra de Prueba A13', 'Otra A13', '00000001R');
  insert into public.fiscal_year (id, account_id, company_id, code, starts_on, ends_on, status, origin) values (v_fy, v_acc, v_e, '2026', '2026-01-01', '2026-12-31', 'open', 'folvy');
  insert into public.party (id, account_id, name, tax_id) values (v_cli, v_acc, 'Cliente A13', '00000002W');
  c430 := gen_random_uuid(); c705 := gen_random_uuid(); c477 := gen_random_uuid(); c473 := gen_random_uuid(); c572 := gen_random_uuid(); c629 := gen_random_uuid();
  insert into public.company_account (id, account_id, company_id, plan, code, template_code, name, kind, source) values
    (c430, v_acc, v_e, 'pymes', '43000001', '430', 'Clientes · Cliente A13', 'own', 'manual'),
    (c705, v_acc, v_e, 'pymes', '70500000', '705', 'Prestaciones de servicios', 'own', 'manual'),
    (c477, v_acc, v_e, 'pymes', '47700021', '477', 'IVA repercutido 21 %', 'own', 'manual'),
    (c473, v_acc, v_e, 'pymes', '47300000', '473', 'Retenciones que te hacen tus clientes', 'own', 'manual'),
    (c572, v_acc, v_e, 'pymes', '57200001', '572', 'Banco de prueba', 'own', 'manual'),
    (c629, v_acc, v_e, 'pymes', '62900000', '629', 'Otros servicios', 'own', 'manual');
  insert into public.conta_erp10_salida_empresa (company_id, account_id, codigo_erp10, largo_subcuenta, desde, encendida)
  values (v_e, v_acc, '1', 8, '2026-11-01', false);

  -- Dos asientos del banco de noviembre, delante en la cadena (no se tocan).
  for i in 1..2 loop
    v_ent := gen_random_uuid(); v_seq := v_seq + 1;
    insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, number, entry_date, concept, source_type, status,
                                      validated_at, validated_by_name, chain_seq, hash)
    values (v_ent, v_acc, v_e, v_fy, 3, i, ('2026-11-0' || (i + 5))::date, 'Banco de prueba ' || i, 'bank', 'validado', now(), 'Prueba A13', v_seq, 'pendiente');
    insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit) values
      (v_acc, v_e, v_ent, 1, c629, 10, 0), (v_acc, v_e, v_ent, 2, c572, 0, 10);
  end loop;

  -- Una factura anterior de la empresa (serie 2, 15/11): la anterior de la 574. Sin asiento: no se toca.
  v_inv := gen_random_uuid();
  v_hash := encode(sha256(convert_to(concat_ws('|', v_emisor, '2026/2/1', '2026-11-15', '12.10', ''), 'UTF8')), 'hex');
  insert into public.customer_invoice (id, account_id, company_id, status, doc_type, origin, series_code, fiscal_year, number, number_text, issue_date, due_date,
                                       party_id, customer, base, tax, total, hash, prev_hash, issued_at, issued_by_name)
  values (v_inv, v_acc, v_e, 'emitida', 'factura', 'a_mano', '2', 2026, 1, '2026/2/1', '2026-11-15', '2026-11-15', v_cli,
          jsonb_build_object('nombre', 'Cliente A13', 'nif', '00000002W'), 10, 2.10, 12.10, v_hash, null, '2026-11-15 10:00+00', 'Prueba A13');
  v_prev := v_hash;

  -- Las 59 del 02/12.
  for i in 1..59 loop
    if i <= 58 then v_serie := '1'; v_num := 573 + i; else v_serie := '3'; v_num := 17; end if;
    v_rete := 0;
    if i = 59 then v_base := 30.00; v_cuota := 6.30;
    elsif i = 57 then v_base := 100.00; v_cuota := 21.00; v_rete := 15.00;      -- la de la retención
    elsif i = 58 then v_base := 78.02; v_cuota := 16.38;                          -- la que cuadra la serie 1 en 5.621,20
    else v_base := 80.00; v_cuota := 16.80; end if;
    v_total := v_base + v_cuota - v_rete;
    v_txt := '2026/' || v_serie || '/' || v_num;
    v_inv := ('a1300000-0000-4000-8000-' || lpad(to_hex(1000 + i), 12, '0'))::uuid;
    v_ent := gen_random_uuid(); v_seq := v_seq + 1;
    -- En tandas de tres con la misma hora, como en producción: la anterior de las dos últimas de cada tanda es la misma.
    v_ia := '2026-12-02 16:13:00+00'::timestamptz + make_interval(secs => ((i - 1) / 3));
    insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, number, entry_date, concept, source_type, source_id, status,
                                      party_id, document_ref, document_date, validated_at, validated_by_name, chain_seq, hash)
    values (v_ent, v_acc, v_e, v_fy, 1, i, v_de, 'Factura ' || v_txt || ' · Cliente A13', 'customer_invoice', v_inv, 'validado',
            v_cli, v_txt, v_de, v_ia, 'Prueba A13', v_seq, 'pendiente');
    v_l477 := gen_random_uuid();
    insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, party_id, document_ref) values
      (v_acc, v_e, v_ent, 1, c430, v_total, 0, v_cli, v_txt),
      (v_acc, v_e, v_ent, 2, c705, 0, v_base, v_cli, v_txt);
    insert into public.journal_line (id, account_id, company_id, entry_id, position, company_account_id, debit, credit, party_id, document_ref, tax_rate_id, tax_base, vat_book, tax_documents)
    values (v_l477, v_acc, v_e, v_ent, 3, c477, 0, v_cuota, v_cli, v_txt, v_iva, v_base, 'issued', 1);
    if v_rete <> 0 then
      insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, party_id, document_ref) values
        (v_acc, v_e, v_ent, 4, c473, v_rete, 0, v_cli, v_txt);
    end if;
    insert into public.vat_book_entry (account_id, company_id, entry_id, line_id, book, invoice_type, series, number, issue_date, party_id,
                                       counterpart_tax_id, counterpart_name, tax_base, tax_rate, tax_amount, total, source_type, source_id, documents_count)
    values (v_acc, v_e, v_ent, v_l477, 'issued', 'F1', v_serie, v_txt, v_de, v_cli, '00000002W', 'Cliente A13', v_base, 21, v_cuota, v_base + v_cuota,
            'customer_invoice', v_inv, 1);
    -- La huella de la factura: la anterior, la última emitida (en una tanda de la misma hora, la primera de la tanda).
    if (i - 1) % 3 = 2 then v_prev := v_hashes[i - 2]; end if;
    v_hash := encode(sha256(convert_to(concat_ws('|', v_emisor, v_txt, v_de::text, v_total::text, coalesce(v_prev, '')), 'UTF8')), 'hex');
    insert into public.customer_invoice (id, account_id, company_id, status, doc_type, origin, series_code, fiscal_year, number, number_text, issue_date, due_date,
                                         party_id, customer, base, tax, withholding_amount, total, entry_id, pdf_path, pdf_sha256, pdf_bytes,
                                         hash, prev_hash, issued_at, issued_by_name, withholding_rate_id)
    values (v_inv, v_acc, v_e, 'emitida', 'factura', 'a_mano', v_serie, 2026, v_num, v_txt, v_de, v_de, v_cli,
            jsonb_build_object('nombre', 'Cliente A13', 'nif', '00000002W'), v_base, v_cuota, v_rete, v_total, v_ent,
            v_acc || '/ventas/' || v_inv || '/' || left(md5('viejo' || i), 16) || '.pdf', md5('viejo' || i) || md5('pdf' || i), 1000 + i,
            v_hash, v_prev, v_ia, 'Prueba A13', case when v_rete <> 0 then v_ret end);
    v_hashes := v_hashes || v_hash;
    v_prev := v_hash;
    insert into public.journal_entry_document (account_id, company_id, entry_id, kind, storage_path, file_name, sha256, size_bytes, created_by_name)
    values (v_acc, v_e, v_ent, 'factura_expedida', v_acc || '/ventas/' || v_inv || '/' || left(md5('viejo' || i), 16) || '.pdf',
            'Factura_2026-' || v_serie || '-' || v_num || '.pdf', md5('viejo' || i) || md5('pdf' || i), 1000 + i, 'Prueba A13');
    insert into public.conta_factura_sumied_emitida (company_id, account_id, mes, serie, cliente, invoice_id, emitida_por)
    values (v_e, v_acc, '2026-11', v_serie, 9000 + i, v_inv, 'Prueba A13');
    insert into public.customer_invoice_event (account_id, company_id, invoice_id, kind, text, by_name)
    values (v_acc, v_e, v_inv, 'emitida', 'Emitida con el nº ' || v_txt || '.', 'Prueba A13');
  end loop;

  -- La cadena de asientos, con la función de siempre.
  v_prev := null;
  for r in select id from public.journal_entry where company_id = v_e order by chain_seq loop
    update public.journal_entry set prev_hash = v_prev where id = r.id;
    update public.journal_entry set hash = public.journal_huella(v_prev, public.journal_entry_canonico(r.id)) where id = r.id returning hash into v_prev;
  end loop;

  -- La factura de OTRA empresa de la cuenta, también del 02/12 y de la serie 1 con número 600: no se toca.
  insert into public.customer_invoice (id, account_id, company_id, status, doc_type, origin, series_code, fiscal_year, number, number_text, issue_date, due_date,
                                       party_id, customer, base, tax, total, hash, issued_at, issued_by_name)
  values ('a1300000-0000-4000-8000-0000000000aa', v_acc, v_otra, 'emitida', 'factura', 'a_mano', '1', 2026, 600, '2026/1/600', v_de, v_de, v_cli,
          jsonb_build_object('nombre', 'Cliente A13', 'nif', '00000002W'), 10, 2.10, 12.10, md5('otra') || md5('otra2'), '2026-12-02 17:00+00', 'Prueba A13');
end $$;
set local session_replication_role = origin;

create or replace function pg_temp.huella() returns text language sql as $$
  select md5(
    coalesce((select string_agg(i.id || '|' || i.issue_date || '|' || coalesce(i.due_date::text, '') || '|' || coalesce(i.hash, '') || '|' || coalesce(i.prev_hash, '')
                                || '|' || coalesce(i.pdf_path, '') || '|' || coalesce(i.pdf_sha256, '') || '|' || coalesce(i.pdf_bytes::text, '') || '|' || i.number_text || '|' || i.total, ';' order by i.id)
                from public.customer_invoice i where i.account_id = 'c01a0000-0000-4000-8000-00000000000a' and i.id::text like 'a1300000-%'), '')
    || '#' || coalesce((select string_agg(e.id || '|' || e.entry_date || '|' || coalesce(e.document_date::text, '') || '|' || e.chain_seq || '|' || coalesce(e.prev_hash, '') || '|' || e.hash, ';' order by e.id)
                from public.journal_entry e where e.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644'), '')
    || '#' || coalesce((select string_agg(v.id || '|' || v.issue_date, ';' order by v.id) from public.vat_book_entry v where v.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644'), '')
    || '#' || coalesce((select string_agg(d.id || '|' || d.storage_path, ';' order by d.id) from public.journal_entry_document d where d.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644'), '')
    || '#' || (select count(*) from public.customer_invoice_event where company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644'))
$$;
create temp table _a13p (k text primary key, v text) on commit drop;
insert into _a13p select 'antes', pg_temp.huella();
insert into _a13p select 'otra', (select hash || '|' || issue_date from public.customer_invoice where id = 'a1300000-0000-4000-8000-0000000000aa');
insert into _a13p select 'serie2', (select hash || '|' || issue_date from public.customer_invoice where company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and series_code = '2');
insert into _a13p select 'banco', (select string_agg(hash || '|' || entry_date, ';' order by chain_seq) from public.journal_entry where company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and series = 3);
-- La forma de la cadena de las facturas: de quién cuelga cada una (por número).
insert into _a13p select 'forma', (select string_agg(i.number_text || '<' || coalesce(p.number_text, '-'), ';' order by i.series_code, i.number)
  from public.customer_invoice i left join public.customer_invoice p on p.hash = i.prev_hash and p.company_id = i.company_id
 where i.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and i.issue_date = '2026-12-02');
do $$ begin
  if public._conta_cadena_rota('dc43e21d-2992-4eb3-a378-c867f86d6644') <> 0 then raise exception 'PRUEBA A13 · 1: la cadena de asientos preparada no cuadra.'; end if;
  if (select count(distinct prev_hash) from public.customer_invoice where company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and issue_date = '2026-12-02') = 59 then
    raise exception 'PRUEBA A13 · 1: la cadena de facturas preparada no tiene la forma de árbol de producción.';
  end if;
end $$;

-- 2 · La migración -----------------------------------------------------------------------------------------------------------
\i supabase/migrations/20261202T1731_a13_anny_fecha_noviembre.sql

-- 3 · Lo que deja ------------------------------------------------------------------------------------------------------------
do $$
declare v_e constant uuid := 'dc43e21d-2992-4eb3-a378-c867f86d6644'; n int;
begin
  select count(*) into n from public.customer_invoice where company_id = v_e and issue_date = '2026-11-30' and due_date = '2026-11-30'
     and pdf_path is null and pdf_sha256 is null and pdf_bytes is null
     and ((series_code = '1' and number between 574 and 631) or (series_code = '3' and number = 17));
  if n <> 59 then raise exception 'PRUEBA A13 · 3: % de 59 facturas al 30/11 y sin PDF.', n; end if;
  if (select sum(total) from public.customer_invoice where company_id = v_e and series_code = '1' and issue_date = '2026-11-30') <> 5621.20
     or (select sum(total) from public.customer_invoice where company_id = v_e and series_code = '3' and issue_date = '2026-11-30') <> 36.30 then
    raise exception 'PRUEBA A13 · 3: los importes han cambiado.';
  end if;
  if exists (select 1 from public.customer_invoice where company_id = v_e and issue_date = '2026-12-02') then
    raise exception 'PRUEBA A13 · 3: queda alguna factura de la empresa con el 02/12.';
  end if;
  if (select v from _a13p where k = 'otra') <> (select hash || '|' || issue_date from public.customer_invoice where id = 'a1300000-0000-4000-8000-0000000000aa') then
    raise exception 'PRUEBA A13 · 3: la factura de la otra empresa se ha tocado.';
  end if;
  if (select v from _a13p where k = 'serie2') <> (select hash || '|' || issue_date from public.customer_invoice where company_id = v_e and series_code = '2') then
    raise exception 'PRUEBA A13 · 3: la factura anterior de la empresa (serie 2) se ha tocado.';
  end if;
  -- Los asientos y el libro.
  select count(*) into n from public.journal_entry where company_id = v_e and source_type = 'customer_invoice' and entry_date = '2026-11-30' and document_date = '2026-11-30' and status = 'validado';
  if n <> 59 then raise exception 'PRUEBA A13 · 3: % de 59 asientos al 30/11.', n; end if;
  if (select v from _a13p where k = 'banco') <> (select string_agg(hash || '|' || entry_date, ';' order by chain_seq) from public.journal_entry where company_id = v_e and series = 3) then
    raise exception 'PRUEBA A13 · 3: los asientos del banco (delante en la cadena) se han tocado.';
  end if;
  if exists (select 1 from public.vat_book_entry where company_id = v_e and issue_date <> '2026-11-30') then raise exception 'PRUEBA A13 · 3: el libro de IVA no está al 30/11.'; end if;
  if public._conta_cadena_rota(v_e) <> 0 then raise exception 'PRUEBA A13 · 3: la cadena de asientos no cuadra.'; end if;
  if exists (select 1 from public.conta_mes_cambio where company_id = v_e) then raise exception 'PRUEBA A13 · 3: ha apuntado un cambio de mes cerrado (no hay ninguno cerrado).'; end if;
  -- La cadena de las facturas: cada huella con la fórmula y el 30/11, y la misma forma de antes.
  if exists (select 1 from public.customer_invoice i join public.company c on c.id = i.company_id where i.company_id = v_e and i.issue_date = '2026-11-30'
               and i.hash <> encode(sha256(convert_to(concat_ws('|', c.tax_id, i.number_text, '2026-11-30', i.total::text, coalesce(i.prev_hash, '')), 'UTF8')), 'hex')) then
    raise exception 'PRUEBA A13 · 3: la huella de alguna factura no es la de conta_venta_emitir con el 30/11.';
  end if;
  if (select v from _a13p where k = 'forma') <> (select string_agg(i.number_text || '<' || coalesce(p.number_text, '-'), ';' order by i.series_code, i.number)
        from public.customer_invoice i left join public.customer_invoice p on p.hash = i.prev_hash and p.company_id = i.company_id
       where i.company_id = v_e and i.issue_date = '2026-11-30') then
    raise exception 'PRUEBA A13 · 3: la cadena de las facturas no cuelga igual que antes.';
  end if;
  -- El PDF, sin nada que lo apunte, y su historial.
  if exists (select 1 from public.journal_entry_document where company_id = v_e) then raise exception 'PRUEBA A13 · 3: algún asiento sigue apuntando al PDF viejo.'; end if;
  select count(*) into n from public.customer_invoice_event where company_id = v_e and kind = 'fecha_cambiada'
     and text = 'Fecha cambiada al 30/11/2026 por decisión de Julio (02/12, A13).' and by_name = 'Julio (02/12, A13)';
  if n <> 59 then raise exception 'PRUEBA A13 · 3: % de 59 «Fecha cambiada» en el historial.', n; end if;
  -- Noviembre las sigue viendo emitidas (la emisión es por mes, no por fecha); diciembre, ninguna.
  if (select count(*) from public.conta_factura_sumied_emitida m join public.customer_invoice i on i.id = m.invoice_id
       where m.company_id = v_e and m.mes = '2026-11' and i.status = 'emitida') <> 59
     or exists (select 1 from public.conta_factura_sumied_emitida where company_id = v_e and mes = '2026-12') then
    raise exception 'PRUEBA A13 · 3: la emisión de noviembre ya no las ve.';
  end if;
  -- A ERP10, en noviembre: la fecha del asiento.
  if exists (select 1 from public.journal_entry e join public.customer_invoice i on i.entry_id = e.id where i.company_id = v_e and date_trunc('month', e.entry_date) <> '2026-11-01') then
    raise exception 'PRUEBA A13 · 3: algún asiento no es de noviembre.';
  end if;
  raise notice 'PRUEBA A13 · 3: 59 facturas al 30/11 con sus números e importes y sin PDF; 59 asientos y su libro al 30/11; las dos cadenas bien (la de facturas, con la misma forma); 59 «Fecha cambiada»; lo demás, quieto.';
end $$;

-- El PDF se puede rehacer: conta_venta_pdf_guardar con una (la 574), como «Hacer los N PDF que faltan». Necesita el almacén
-- (storage.objects), que hay en staging y no en la base local (scripts/staging/base-local.sh): allí se dice y se salta.
set local request.jwt.claims = '{"role": "service_role"}';
do $$
declare v_id constant uuid := 'a1300000-0000-4000-8000-0000000003e9';
        v_ruta constant text := 'c01a0000-0000-4000-8000-00000000000a/ventas/a1300000-0000-4000-8000-0000000003e9/' || left(md5('nuevo'), 16) || '.pdf';
begin
  if to_regclass('storage.objects') is null then
    raise notice 'PRUEBA A13 · 3: sin almacén en esta base (la local): no se prueba rehacer el PDF; en staging, sí.';
    return;
  end if;
  insert into storage.objects (bucket_id, name) values ('conta-documentos', v_ruta);
  perform public.conta_venta_pdf_guardar(v_id, v_ruta, md5('nuevo') || md5('nuevo2'), 2000);
  if (select pdf_sha256 from public.customer_invoice where id = v_id) is distinct from md5('nuevo') || md5('nuevo2')
     or (select count(*) from public.journal_entry_document d join public.customer_invoice i on i.entry_id = d.entry_id
          where i.id = v_id and d.kind = 'factura_expedida' and d.storage_path = i.pdf_path) <> 1 then
    raise exception 'PRUEBA A13 · 3: el PDF rehecho no se guarda con su factura y su asiento.';
  end if;
  raise notice 'PRUEBA A13 · 3: el PDF de la 574 se rehace y se guarda con su factura y su asiento.';
end $$;
reset request.jwt.claims;

-- 4 · La vuelta atrás --------------------------------------------------------------------------------------------------------
\i supabase/vuelta-atras/20261202T1731_a13_anny_fecha_noviembre.down.sql

do $$ begin
  if to_regclass('public.conta_respaldo_a13_fecha') is not null then
    raise exception 'PRUEBA A13 · 4: la vuelta atrás tiene que quitar la tabla de respaldo.';
  end if;
  if pg_temp.huella() <> (select v from _a13p where k = 'antes') then
    raise exception 'PRUEBA A13 · 4: la vuelta atrás no lo deja como estaba.';
  end if;
  if public._conta_cadena_rota('dc43e21d-2992-4eb3-a378-c867f86d6644') <> 0 then raise exception 'PRUEBA A13 · 4: la cadena de asientos no cuadra.'; end if;
  raise notice 'PRUEBA A13 · 4: vuelta atrás: todo como antes (la misma huella), también la del PDF rehecho, sin la tabla de respaldo.';
end $$;

rollback;
