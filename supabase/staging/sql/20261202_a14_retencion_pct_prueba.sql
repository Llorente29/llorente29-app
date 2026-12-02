-- supabase/staging/sql/20261202_a14_retencion_pct_prueba.sql
--
-- SOLO STAGING. Prueba del A14: la 2035 (conta_qbo_pdf_de_emitidas devuelve el porcentaje de la retención) y la 2040 (los
-- PDF de las 59 facturas de noviembre de la autónoma, por rehacer: customer_invoice sin PDF, fuera el documento de su
-- asiento y su apunte en el historial), con sus dos vueltas atrás. Todo en una transacción con ROLLBACK: staging no cambia.
--
-- En staging no existe la empresa de la autónoma: se crea aquí, en la cuenta A de las semillas, con todo INVENTADO (T11):
-- un cliente «Cliente A14», NIF de prueba a la vista (empiezan por ceros) y sin un dato de nadie. Como en producción después
-- de la 1731 (A13) y de «Hacer los PDF que faltan»:
--   · 58 facturas de la serie 1 (574 a 631) por 5.621,20 € y la 17 de la serie 3 por 36,30 €, del 30/11, con su PDF, su
--     asiento, el documento del asiento (su PDF) y su línea de la emisión de 2026-11; 54 con retención del 15 % en su
--     línea (customer_invoice_line.withholding_rate_id) y ninguna en la cabecera, como en producción;
--   · en la emisión de 2026-10, dos más de la empresa: una con la retención en la cabecera (15 %) y otra con dos líneas de
--     porcentajes distintos (15 % y 7 %): la función da el 15 % de la primera y, de la segunda, «dos tipos» y ningún porcentaje;
--   · una factura de OTRA empresa de la cuenta, con su PDF y su documento: no se toca.
-- Los caminos: 2 la 2035 (lo que da la función, como el usuario a1 de la cuenta A); 3 la 2040 (lo que deja y lo que no toca)
-- y que el PDF se puede rehacer; 4 las dos vueltas atrás lo dejan todo como estaba.
-- La ejecuta antes-de-subir (regla 8) y la prueba de staging de la rama.
-- sin usuario: la 2040 son datos que aplica el workflow de producción; la función se llama como el usuario a1 de la cuenta A.

begin;
do $$ declare v_filas boolean := false; begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA A14: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if exists (select 1 from public.company where id = 'dc43e21d-2992-4eb3-a378-c867f86d6644') then
    raise exception 'PRUEBA A14 · 0: en esta base ya existe la empresa de la autónoma: la prueba no la pisa.';
  end if;
  -- La rama la ensaya con sus migraciones ya pasadas en la misma sesión (staging-tanda.mjs sesiones): en staging la 2040 no
  -- hace nada más que crear su respaldo vacío. Con filas, sí estaría aplicada de verdad.
  if to_regclass('public.conta_respaldo_a14_pdf') is not null then execute 'select exists (select 1 from public.conta_respaldo_a14_pdf)' into v_filas; end if;
  if v_filas then
    raise exception 'PRUEBA A14 · 0: la 2040 ya está aplicada en esta base (su respaldo tiene filas).';
  end if;
end $$;
set local statement_timeout = '120s';

-- 1 · Preparar (como postgres, sin disparadores ni claves ajenas) -------------------------------------------------------------
set local session_replication_role = replica;
do $$
declare
  v_acc  constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
  v_e    constant uuid := 'dc43e21d-2992-4eb3-a378-c867f86d6644';
  v_otra constant uuid := 'a1400000-0000-4000-8000-0000000000e2';
  v_fy   constant uuid := 'a1400000-0000-4000-8000-0000000000f1';
  v_cli  constant uuid := 'a1400000-0000-4000-8000-000000000001';
  v_emisor constant text := '00000000T';
  v_iva uuid; v_ret uuid; v_ret7 uuid; c705 uuid;
  i int; v_num int; v_serie text; v_base numeric; v_cuota numeric; v_rete numeric; v_total numeric; v_fecha date; v_mes text;
  v_inv uuid; v_ent uuid; v_txt text; v_ruta text; v_cab uuid;
begin
  select id into v_iva from public.tax_rate where code = 'iva_general' and rate = 21 order by valid_from desc limit 1;
  if v_iva is null then raise exception 'PRUEBA A14 · 1: no encuentro el IVA general al 21 %% en esta base.'; end if;
  select id into v_ret from public.withholding_rate where is_system and code = 'profesional' and rate = 15 limit 1;
  select id into v_ret7 from public.withholding_rate where rate = 7 order by is_system desc limit 1;
  if v_ret is null or v_ret7 is null then raise exception 'PRUEBA A14 · 1: no encuentro las retenciones del 15 %% y del 7 %% en esta base.'; end if;

  insert into public.company (id, account_id, legal_name, trade_name, tax_id) values (v_e, v_acc, 'Autónoma de Prueba A14', 'Autónoma A14', v_emisor);
  insert into public.company (id, account_id, legal_name, trade_name, tax_id) values (v_otra, v_acc, 'Otra de Prueba A14', 'Otra A14', '00000001R');
  insert into public.fiscal_year (id, account_id, company_id, code, starts_on, ends_on, status, origin) values (v_fy, v_acc, v_e, '2026', '2026-01-01', '2026-12-31', 'open', 'folvy');
  insert into public.party (id, account_id, name, tax_id) values (v_cli, v_acc, 'Cliente A14', '00000002W');
  c705 := gen_random_uuid();
  insert into public.company_account (id, account_id, company_id, plan, code, template_code, name, kind, source) values
    (c705, v_acc, v_e, 'pymes', '70500000', '705', 'Prestaciones de servicios', 'own', 'manual');

  -- 1..54: serie 1 con retención (80 + 16,80 − 12 = 84,80); 55..57: serie 1 sin ella (242); 58: serie 1 (316, cuadra los
  -- 5.621,20); 59: la 3/17 (36,30); 60: serie 1, octubre, retención en la cabecera; 61: serie 1, octubre, dos porcentajes;
  -- 62: la de la OTRA empresa.
  for i in 1..62 loop
    v_rete := 0; v_cab := null; v_fecha := '2026-11-30'; v_mes := '2026-11';
    if i <= 58 then v_serie := '1'; v_num := 573 + i; elsif i = 59 then v_serie := '3'; v_num := 17; else v_serie := '1'; v_num := 440 + i; end if;
    if i <= 54 then v_base := 80; v_cuota := 16.80; v_rete := 12;
    elsif i <= 57 then v_base := 200; v_cuota := 42;
    elsif i = 58 then v_base := 261.16; v_cuota := 54.84;
    elsif i = 59 then v_base := 30; v_cuota := 6.30;
    elsif i = 60 then v_base := 100; v_cuota := 21; v_rete := 15; v_cab := v_ret; v_fecha := '2026-10-31'; v_mes := '2026-10';
    elsif i = 61 then v_base := 200; v_cuota := 42; v_rete := 22; v_fecha := '2026-10-31'; v_mes := '2026-10';
    else v_base := 10; v_cuota := 2.10; end if;
    v_total := v_base + v_cuota - v_rete;
    v_txt := '2026/' || v_serie || '/' || v_num;
    v_inv := ('a1400000-0000-4000-8000-' || lpad(to_hex(1000 + i), 12, '0'))::uuid;
    v_ent := ('a1400000-0000-4000-8000-' || lpad(to_hex(2000 + i), 12, '0'))::uuid;
    v_ruta := v_acc || '/ventas/' || v_inv || '/' || left(md5('cero' || i), 16) || '.pdf';
    insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, number, entry_date, concept, source_type, source_id, status,
                                      party_id, document_ref, document_date, validated_at, validated_by_name, chain_seq, hash)
    values (v_ent, v_acc, case when i = 62 then v_otra else v_e end, v_fy, 1, i, v_fecha, 'Factura ' || v_txt || ' · Cliente A14', 'customer_invoice', v_inv, 'validado',
            v_cli, v_txt, v_fecha, now(), 'Prueba A14', i, md5('asiento' || i));
    insert into public.customer_invoice (id, account_id, company_id, status, doc_type, origin, series_code, fiscal_year, number, number_text, issue_date, due_date,
                                         party_id, customer, base, tax, withholding_amount, total, entry_id, pdf_path, pdf_sha256, pdf_bytes,
                                         hash, prev_hash, issued_at, issued_by_name, withholding_rate_id)
    values (v_inv, v_acc, case when i = 62 then v_otra else v_e end, 'emitida', 'factura', 'a_mano', v_serie, 2026, v_num, v_txt, v_fecha, v_fecha, v_cli,
            jsonb_build_object('nombre', 'Cliente A14', 'nif', '00000002W'), v_base, v_cuota, v_rete, v_total, v_ent,
            v_ruta, md5('cero' || i) || md5('pdf' || i), 1000 + i, md5('huella' || i) || md5('h' || i), null, '2026-12-02 16:13:00+00', 'Prueba A14', v_cab);
    if i = 61 then
      insert into public.customer_invoice_line (account_id, company_id, invoice_id, position, concept, quantity, unit_price, tax_rate_id, tax_pct, revenue_account_id, amount, tax_amount, withholding_rate_id)
      values (v_acc, v_e, v_inv, 1, 'Servicio de prueba A', 1, 100, v_iva, 21, c705, 100, 21, v_ret),
             (v_acc, v_e, v_inv, 2, 'Servicio de prueba B', 1, 100, v_iva, 21, c705, 100, 21, v_ret7);
    else
      insert into public.customer_invoice_line (account_id, company_id, invoice_id, position, concept, quantity, unit_price, tax_rate_id, tax_pct, revenue_account_id, amount, tax_amount, withholding_rate_id)
      values (v_acc, case when i = 62 then v_otra else v_e end, v_inv, 1, 'Servicio de prueba', 1, v_base, v_iva, 21, c705, v_base, v_cuota, case when i <= 54 then v_ret end);
    end if;
    insert into public.journal_entry_document (account_id, company_id, entry_id, kind, storage_path, file_name, sha256, size_bytes, created_by_name)
    values (v_acc, case when i = 62 then v_otra else v_e end, v_ent, 'factura_expedida', v_ruta, 'Factura_2026-' || v_serie || '-' || v_num || '.pdf',
            md5('cero' || i) || md5('pdf' || i), 1000 + i, 'Prueba A14');
    if i <= 61 then
      insert into public.conta_factura_sumied_emitida (company_id, account_id, mes, serie, cliente, invoice_id, emitida_por)
      values (v_e, v_acc, v_mes, v_serie, 9000 + i, v_inv, 'Prueba A14');
    end if;
    insert into public.customer_invoice_event (account_id, company_id, invoice_id, kind, text, by_name)
    values (v_acc, case when i = 62 then v_otra else v_e end, v_inv, 'emitida', 'Emitida con el nº ' || v_txt || '.', 'Prueba A14');
  end loop;
end $$;
set local session_replication_role = origin;

create or replace function pg_temp.huella() returns text language sql as $$
  select md5(
    coalesce((select string_agg(i.id || '|' || i.issue_date || '|' || coalesce(i.hash, '') || '|' || coalesce(i.prev_hash, '') || '|' || coalesce(i.pdf_path, '')
                                || '|' || coalesce(i.pdf_sha256, '') || '|' || coalesce(i.pdf_bytes::text, '') || '|' || i.number_text || '|' || i.total || '|' || coalesce(i.sent_at::text, ''), ';' order by i.id)
                from public.customer_invoice i where i.account_id = 'c01a0000-0000-4000-8000-00000000000a' and i.id::text like 'a1400000-%'), '')
    || '#' || coalesce((select string_agg(d.id || '|' || d.entry_id || '|' || d.kind || '|' || d.storage_path || '|' || d.sha256, ';' order by d.id)
                from public.journal_entry_document d where d.account_id = 'c01a0000-0000-4000-8000-00000000000a'), '')
    || '#' || (select count(*) from public.customer_invoice_event where account_id = 'c01a0000-0000-4000-8000-00000000000a'))
$$;
create temp table _a14p (k text primary key, v text) on commit drop;
insert into _a14p select 'antes', pg_temp.huella();
-- La función de antes de la 2035: la de su respaldo si la 2035 ya pasó en esta sesión (la rama), o la de ahora.
insert into _a14p select 'funcion', coalesce(
  (select huella from public.funcion_respaldo where firma = 'public.conta_qbo_pdf_de_emitidas(uuid,text)' and migracion = '20261202T2035_a14_pdf_retencion_porcentaje'),
  md5(pg_get_functiondef('public.conta_qbo_pdf_de_emitidas(uuid,text)'::regprocedure)));
insert into _a14p select 'otra', (select pdf_path || '|' || pdf_sha256 from public.customer_invoice where id = 'a1400000-0000-4000-8000-000000000426');
insert into _a14p select 'octubre', (select string_agg(pdf_path || '|' || pdf_sha256, ';' order by number) from public.customer_invoice
                                      where company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and issue_date = '2026-10-31');
do $$ begin
  if (select v from _a14p where k = 'otra') is null or (select v from _a14p where k = 'octubre') is null then
    raise exception 'PRUEBA A14 · 1: la preparación no ha dejado la factura de la otra empresa o las de octubre.';
  end if;
end $$;

-- 2 · La 2035: conta_qbo_pdf_de_emitidas con el porcentaje -----------------------------------------------------------------
\i supabase/migrations/20261202T2035_a14_pdf_retencion_porcentaje.sql

select set_config('request.jwt.claims', '{"sub":"c01a0000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
create temp table _a14f on commit drop as
select mes, x from (values ('2026-11'), ('2026-10')) m(mes),
  lateral jsonb_array_elements(public.conta_qbo_pdf_de_emitidas('dc43e21d-2992-4eb3-a378-c867f86d6644', m.mes)) x;
reset role;
select set_config('request.jwt.claims', '', true);
do $$
declare n int;
begin
  select count(*) into n from _a14f where mes = '2026-11';
  if n <> 59 then raise exception 'PRUEBA A14 · 2: la función da % de las 59 de noviembre.', n; end if;
  select count(*) into n from _a14f where mes = '2026-11' and (x->>'retencion_cent')::int = 1200 and (x->>'retencion_pct')::numeric = 15 and (x->>'retencion_tipos')::int = 1;
  if n <> 54 then raise exception 'PRUEBA A14 · 2: % de las 54 con retención dan el 15 %% (de su línea).', n; end if;
  select count(*) into n from _a14f where mes = '2026-11' and (x->>'retencion_cent')::int = 0 and x->'retencion_pct' = 'null'::jsonb and (x->>'retencion_tipos')::int = 0;
  if n <> 5 then raise exception 'PRUEBA A14 · 2: % de las 5 sin retención dan «sin porcentaje».', n; end if;
  if not exists (select 1 from _a14f where mes = '2026-10' and x->>'numero' = '2026/1/500' and (x->>'retencion_pct')::numeric = 15 and (x->>'retencion_tipos')::int = 1) then
    raise exception 'PRUEBA A14 · 2: la de la retención en la cabecera no da el 15 %%.';
  end if;
  if not exists (select 1 from _a14f where mes = '2026-10' and x->>'numero' = '2026/1/501' and x->'retencion_pct' = 'null'::jsonb and (x->>'retencion_tipos')::int = 2) then
    raise exception 'PRUEBA A14 · 2: la de dos porcentajes no da «dos tipos» sin porcentaje.';
  end if;
  -- Lo de antes, igual.
  if exists (select 1 from _a14f where not (x ? 'invoice_id' and x ? 'base_cent' and x ? 'iva_cent' and x ? 'total_cent' and x ? 'con_pdf' and x ? 'datos' and x ? 'suplidos')) then
    raise exception 'PRUEBA A14 · 2: la función ha perdido algún campo de antes.';
  end if;
  raise notice 'PRUEBA A14 · 2: conta_qbo_pdf_de_emitidas da el 15 %% de las 54 (de su línea) y de la de la cabecera; las 5 sin retención, sin porcentaje; la de dos porcentajes, «2 tipos» y sin porcentaje.';
end $$;

-- 3 · La 2040: los PDF de las 59, por rehacer -----------------------------------------------------------------------------------
\i supabase/migrations/20261202T2040_a14_anny_pdf_por_rehacer.sql

do $$
declare v_e constant uuid := 'dc43e21d-2992-4eb3-a378-c867f86d6644'; n int;
begin
  select count(*) into n from public.customer_invoice where company_id = v_e and issue_date = '2026-11-30'
     and pdf_path is null and pdf_sha256 is null and pdf_bytes is null
     and ((series_code = '1' and number between 574 and 631) or (series_code = '3' and number = 17));
  if n <> 59 then raise exception 'PRUEBA A14 · 3: % de 59 facturas sin PDF.', n; end if;
  if exists (select 1 from public.customer_invoice where id::text like 'a1400000-%' and hash is distinct from md5('huella' || (('x' || right(id::text, 4))::bit(16)::int - 1000)) || md5('h' || (('x' || right(id::text, 4))::bit(16)::int - 1000))) then
    raise exception 'PRUEBA A14 · 3: ha cambiado la huella de alguna factura.';
  end if;
  if (select sum(total) from public.customer_invoice where company_id = v_e and series_code = '1' and issue_date = '2026-11-30') <> 5621.20
     or (select sum(total) from public.customer_invoice where company_id = v_e and series_code = '3' and issue_date = '2026-11-30') <> 36.30 then
    raise exception 'PRUEBA A14 · 3: los importes han cambiado.';
  end if;
  if exists (select 1 from public.journal_entry_document d join public.customer_invoice i on i.entry_id = d.entry_id where i.company_id = v_e and i.issue_date = '2026-11-30') then
    raise exception 'PRUEBA A14 · 3: algún asiento de las 59 sigue apuntando al PDF con el 0 %%.';
  end if;
  select count(*) into n from public.customer_invoice_event where company_id = v_e and kind = 'pdf_por_rehacer'
     and text = 'PDF por rehacer: el porcentaje de la retención salía 0 % (A14)' and by_name = 'Julio (02/12, A14)';
  if n <> 59 then raise exception 'PRUEBA A14 · 3: % de 59 «PDF por rehacer» en el historial.', n; end if;
  -- Lo que no se toca: la otra empresa y las de octubre, con su PDF y su documento.
  if (select v from _a14p where k = 'otra') <> (select pdf_path || '|' || pdf_sha256 from public.customer_invoice where id = 'a1400000-0000-4000-8000-000000000426')
     or (select count(*) from public.journal_entry_document where entry_id = 'a1400000-0000-4000-8000-00000000080e') <> 1 then
    raise exception 'PRUEBA A14 · 3: la factura de la otra empresa o su documento se han tocado.';
  end if;
  if (select v from _a14p where k = 'octubre') <> (select string_agg(pdf_path || '|' || pdf_sha256, ';' order by number) from public.customer_invoice
                                                     where company_id = v_e and issue_date = '2026-10-31')
     or (select count(*) from public.journal_entry_document d join public.customer_invoice i on i.entry_id = d.entry_id where i.company_id = v_e and i.issue_date = '2026-10-31') <> 2 then
    raise exception 'PRUEBA A14 · 3: las de octubre (fuera de la tanda) se han tocado.';
  end if;
  -- «Hacer los 59 PDF que faltan» las ve: con_pdf falso en las 59.
  if exists (select 1 from public.customer_invoice i join public.conta_factura_sumied_emitida m on m.invoice_id = i.id where m.mes = '2026-11' and m.company_id = v_e and i.pdf_path is not null) then
    raise exception 'PRUEBA A14 · 3: «Hacer los PDF que faltan» no vería alguna de las 59.';
  end if;
  raise notice 'PRUEBA A14 · 3: 59 facturas sin PDF, con sus números, importes y huellas; sin documento en su asiento; 59 «PDF por rehacer»; la otra empresa y octubre, quietas.';
end $$;

-- El PDF se puede rehacer: conta_venta_pdf_guardar con una (la 574), como «Hacer los 59 PDF que faltan». Necesita el almacén
-- (storage.objects), que hay en staging y no en la base local (scripts/staging/base-local.sh): allí se dice y se salta.
select set_config('request.jwt.claims', '{"role": "service_role"}', true);
do $$
declare v_id constant uuid := 'a1400000-0000-4000-8000-0000000003e9';
        v_ruta constant text := 'c01a0000-0000-4000-8000-00000000000a/ventas/a1400000-0000-4000-8000-0000000003e9/' || left(md5('quince'), 16) || '.pdf';
begin
  if to_regclass('storage.objects') is null then
    raise notice 'PRUEBA A14 · 3: sin almacén en esta base (la local): no se prueba rehacer el PDF; en staging, sí.';
    return;
  end if;
  insert into storage.objects (bucket_id, name) values ('conta-documentos', v_ruta);
  perform public.conta_venta_pdf_guardar(v_id, v_ruta, md5('quince') || md5('quince2'), 2000);
  if (select pdf_sha256 from public.customer_invoice where id = v_id) is distinct from md5('quince') || md5('quince2')
     or (select count(*) from public.journal_entry_document d join public.customer_invoice i on i.entry_id = d.entry_id
          where i.id = v_id and d.kind = 'factura_expedida' and d.storage_path = i.pdf_path) <> 1 then
    raise exception 'PRUEBA A14 · 3: el PDF rehecho no se guarda con su factura y su asiento.';
  end if;
  raise notice 'PRUEBA A14 · 3: el PDF de la 574 se rehace y se guarda con su factura y su asiento.';
end $$;
select set_config('request.jwt.claims', '', true);

-- 4 · Las vueltas atrás, en orden inverso ---------------------------------------------------------------------------------------
\i supabase/vuelta-atras/20261202T2040_a14_anny_pdf_por_rehacer.down.sql
\i supabase/vuelta-atras/20261202T2035_a14_pdf_retencion_porcentaje.down.sql

do $$ begin
  if to_regclass('public.conta_respaldo_a14_pdf') is not null then
    raise exception 'PRUEBA A14 · 4: la vuelta atrás tiene que quitar la tabla de respaldo.';
  end if;
  if pg_temp.huella() <> (select v from _a14p where k = 'antes') then
    raise exception 'PRUEBA A14 · 4: la vuelta atrás no lo deja como estaba.';
  end if;
  if md5(pg_get_functiondef('public.conta_qbo_pdf_de_emitidas(uuid,text)'::regprocedure)) <> (select v from _a14p where k = 'funcion') then
    raise exception 'PRUEBA A14 · 4: la vuelta atrás de la 2035 no deja la función como la R23g.';
  end if;
  raise notice 'PRUEBA A14 · 4: vueltas atrás: todo como antes (la misma huella), también la del PDF rehecho; la función, como la R23g; sin la tabla de respaldo.';
end $$;

rollback;
