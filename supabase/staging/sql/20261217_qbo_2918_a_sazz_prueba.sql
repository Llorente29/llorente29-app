-- supabase/staging/sql/20261217_qbo_2918_a_sazz_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261217T1000 (QBO · la 2918 al cliente 894) y de su vuelta atrás, con \i dentro de la
-- transacción y ROLLBACK: staging no cambia. La 1000 solo actúa en la empresa de QBO; aquí, DENTRO de la transacción, se
-- crean la cuenta y la empresa con esos ids y, en ellas, todo INVENTADO (T11: «Persona Inventada», «Sociedad Inventada»,
-- NIF de prueba que empiezan por ceros), con los ids que nombra la 1000, como estaban en producción el 09/12:
--   · la factura 2026/1/2918 (242 €) del cliente 902, con su PDF, su asiento (430 902 / 705 / 477 con su libro) y su
--     documento; sus dos cobros de GoCardless (24,20 € y 217,80 €) con la 43000902; su línea de la emisión de noviembre,
--     su revisión y sus dos cobros preparados;
--   · la cadena de asientos: uno del banco delante (no se toca), la factura, uno de la serie 3 que la A21b pasó de la
--     70500000 a la 70500001 sin volver a encadenar (su eslabón no cuadra, como los 10 de producción), los dos cobros y
--     otro asiento detrás (solo cambia su huella);
--   · los dos clientes de GoCardless de la persona, casados por el correo con la ficha del 902, su mandato, sus cuotas
--     (3 líneas, 2 tarifas, su importación); el 894 en Cegid con el NIF de su ficha y su 43000894.
-- Los caminos:
--   1. Sin la empresa de QBO, la 1000 no hace nada.
--   2. La guarda: con otro eslabón roto en la cadena (no de la A21b), PARA sin tocar nada.
--   3. La 1000: lo que deja (la factura con el cliente 894 y su misma huella, sin PDF; los tres asientos con la 43000894;
--      la cadena entera bien, también el eslabón de la A21b; el libro; GoCardless atado al 894 por una persona; las cuotas;
--      lo demás, quieto).
--   4. Otra vez: PARA (el respaldo ya tiene filas) sin tocar nada.
--   5. La vuelta atrás: todo EXACTAMENTE como en el paso 0 (la misma huella), también el eslabón de la A21b roto como antes,
--      sin la tabla de respaldo; y un asiento validado después de la tanda vuelve a encadenarse detrás.
--
-- sin usuario: la 1000 es un cambio de datos que se aplica una vez con la tanda (no crea ninguna función que llame un
-- usuario); «Es esta» y «Modificar» como usuario los prueban las del G06 y el K12.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA 2918: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regclass('public.conta_respaldo_2918_sazz') is not null then
    raise exception 'PRUEBA 2918 · 0: la 1000 ya está aplicada en esta base.';
  end if;
end $$;
set local statement_timeout = '120s';

-- 1 · Sin la empresa de QBO, nada.
create temp table _p1 on commit drop as
select (select count(*) from public.customer_invoice) ci, (select count(*) from public.conta_gc_enlace) en, (select count(*) from public.conta_cobro_cliente) cc;
\i supabase/migrations/20261217T1000_qbo_2918_a_sazz.sql
do $$ begin
  if (select ci from _p1) <> (select count(*) from public.customer_invoice) or (select en from _p1) <> (select count(*) from public.conta_gc_enlace)
     or (select cc from _p1) <> (select count(*) from public.conta_cobro_cliente) or exists (select 1 from public.conta_respaldo_2918_sazz) then
    raise exception 'PRUEBA 2918 · 1: sin la empresa de QBO ha tocado algo.';
  end if;
  raise notice 'PRUEBA 2918 · 1: sin la empresa de QBO, nada.';
end $$;
drop table public.conta_respaldo_2918_sazz;

-- 0 · Preparar (como postgres, sin disparadores ni claves ajenas) ------------------------------------------------------------
set local session_replication_role = replica;
do $$
declare
  v_acc   constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655';
  v_e     constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_fy    constant uuid := 'b2918000-0000-4000-8000-0000000000f1';
  v_inv   constant uuid := '4f406236-2dbd-4e91-89e4-667e614166a2';
  v_ent   constant uuid := '6a400d06-4c93-4686-bd68-fe4ea545ed29';
  v_cob1  constant uuid := '757004cd-022a-48e7-bfc8-aec9927042b7';
  v_cob2  constant uuid := '4e422b11-961e-4d69-835b-f9b89722dfb6';
  v_banco constant uuid := 'b2918000-0000-4000-8000-0000000000b1';
  v_a21b  constant uuid := 'b2918000-0000-4000-8000-0000000000a2';
  v_detras constant uuid := 'b2918000-0000-4000-8000-0000000000d1';
  v_vieja constant uuid := 'b46b4abc-0055-41f9-9082-a4d3f62efe38';
  v_nueva constant uuid := 'cf8d0b0c-9207-4a64-b465-69b744551479';
  v_otro  constant uuid := 'b2918000-0000-4000-8000-0000000000c3';
  v_c902  constant uuid := 'a39fb6eb-22bf-4dea-98fa-6172a2d8cf33';
  v_c894  constant uuid := '7e883530-37d7-4e45-a532-1db842b336d1';
  v_s1    constant uuid := 'b2918000-0000-4000-8000-0000000005e1';
  v_s2    constant uuid := 'b2918000-0000-4000-8000-0000000005e2';
  v_iva uuid; c705 uuid := gen_random_uuid(); c7051 uuid := gen_random_uuid(); c477 uuid := gen_random_uuid(); c572 uuid := gen_random_uuid();
  c629 uuid := gen_random_uuid(); c430o uuid := gen_random_uuid(); v_prev text; r record; v_l477 uuid := gen_random_uuid();
begin
  select id into v_iva from public.tax_rate where code = 'iva_general' and rate = 21 order by valid_from desc limit 1;
  if v_iva is null then raise exception 'PRUEBA 2918 · 0: no encuentro el IVA general al 21 %% en esta base.'; end if;
  insert into public.accounts (id, name, slug) values (v_acc, 'Gestoría de Prueba 2918', 'prueba-2918-' || left(md5(random()::text), 6));
  insert into public.company (id, account_id, legal_name, trade_name, tax_id) values (v_e, v_acc, 'Gestoría de Prueba 2918', 'Gestoría 2918', '00000000T');
  insert into public.fiscal_year (id, account_id, company_id, code, starts_on, ends_on, status, origin) values (v_fy, v_acc, v_e, '2026', '2026-01-01', '2026-12-31', 'open', 'folvy');
  insert into public.party (id, account_id, name, tax_id) values
    (v_vieja, v_acc, 'Persona Inventada', '00000001R'), (v_nueva, v_acc, 'SOCIEDAD INVENTADA S.L.', '00000002W'), (v_otro, v_acc, 'Otro Cliente', '00000003A');
  -- La ficha del 894, como la dejó QBO en la pantalla el 09/12: nombre sin el administrador y domicilio partido.
  insert into public.customer_fiscal (party_id, account_id, legal_name, fiscal_street, fiscal_postal_code, fiscal_city, fiscal_province, country_code, tax_id_type, notes) values
    (v_vieja, v_acc, 'Persona Inventada', 'Calle Inventada 1', '28003', 'Madrid', 'Madrid', 'ES', null, null),
    (v_nueva, v_acc, 'SOCIEDAD INVENTADA S.L.', 'Calle Inventada 61, planta 1, puerta 28', '28006', 'Madrid', 'Madrid', 'ES', 'nif_es', 'Administradora: Persona Inventada');
  insert into public.company_account (id, account_id, company_id, plan, code, template_code, name, kind, source) values
    (v_c902, v_acc, v_e, 'pymes', '43000902', '430', 'Persona Inventada', 'own', 'manual'),
    (v_c894, v_acc, v_e, 'pymes', '43000894', '430', 'SOCIEDAD INVENTADA S.L.', 'own', 'manual'),
    (c430o, v_acc, v_e, 'pymes', '43000001', '430', 'Otro Cliente', 'own', 'manual'),
    (c705, v_acc, v_e, 'pymes', '70500000', '705', 'Prestaciones de servicios', 'own', 'manual'),
    (c7051, v_acc, v_e, 'pymes', '70500001', '705', 'Serv. comerciales informáticos', 'own', 'manual'),
    (c477, v_acc, v_e, 'pymes', '47700021', '477', 'IVA repercutido 21 %', 'own', 'manual'),
    (c572, v_acc, v_e, 'pymes', '57200002', '572', 'Banco de prueba', 'own', 'manual'),
    (c629, v_acc, v_e, 'pymes', '62900000', '629', 'Otros servicios', 'own', 'manual');
  insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source) values
    (v_acc, v_e, v_c902, 'customer', v_vieja::text, 'principal', 'manual'), (v_acc, v_e, v_c894, 'customer', v_nueva::text, 'principal', 'manual');
  insert into public.conta_cegid_cliente (company_id, account_id, codigo, nombre_fiscal, nif) values
    (v_e, v_acc, 894, 'SOCIEDAD INVENTADA S.L.', '00000002W'), (v_e, v_acc, 902, 'Persona Inventada', '00000001R');

  -- Los asientos (la cadena, abajo).
  insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, number, entry_date, concept, source_type, source_id, party_id, document_ref, document_date, status, validated_at, validated_by_name, chain_seq, hash) values
    (v_banco, v_acc, v_e, v_fy, 3, 1, '2026-11-02', 'Banco de prueba', 'bank', null, null, null, null, 'validado', now(), 'Prueba 2918', 1, 'x'),
    (v_ent, v_acc, v_e, v_fy, 1, 169, '2026-11-30', 'Factura 2026/1/2918 · Persona Inventada', 'customer_invoice', v_inv, v_vieja, '2026/1/2918', '2026-11-30', 'validado', now(), 'Prueba 2918', 2, 'x'),
    (v_a21b, v_acc, v_e, v_fy, 1, 170, '2026-11-30', 'Factura 2026/3/135 · Otro Cliente', 'customer_invoice', null, v_otro, '2026/3/135', '2026-11-30', 'validado', now(), 'Prueba 2918', 3, 'x'),
    (v_cob1, v_acc, v_e, v_fy, 4, 3, '2026-11-03', '2026/1/2918-Persona Inventada', 'customer_payment', null, v_vieja, null, null, 'validado', now(), 'Prueba 2918', 4, 'x'),
    (v_cob2, v_acc, v_e, v_fy, 4, 260, '2026-11-05', '2026/1/2918-Persona Inventada', 'customer_payment', null, v_vieja, null, null, 'validado', now(), 'Prueba 2918', 5, 'x'),
    (v_detras, v_acc, v_e, v_fy, 3, 2, '2026-12-01', 'Banco de prueba 2', 'bank', null, null, null, null, 'validado', now(), 'Prueba 2918', 6, 'x');
  insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, party_id, concept) values
    (v_acc, v_e, v_banco, 1, c629, 10, 0, null, null), (v_acc, v_e, v_banco, 2, c572, 0, 10, null, null),
    (v_acc, v_e, v_ent, 1, v_c902, 242, 0, v_vieja, 'Factura 2026/1/2918'), (v_acc, v_e, v_ent, 2, c705, 0, 200, v_vieja, 'Factura 2026/1/2918'),
    (v_acc, v_e, v_a21b, 1, c430o, 36.30, 0, v_otro, 'Factura 2026/3/135'), (v_acc, v_e, v_a21b, 2, c7051, 0, 30, v_otro, 'Factura 2026/3/135'),
    (v_acc, v_e, v_a21b, 3, c477, 0, 6.30, v_otro, 'IVA factura 2026/3/135'),
    (v_acc, v_e, v_cob1, 1, c572, 24.20, 0, v_vieja, '2026/1/2918-Persona Inventada'), (v_acc, v_e, v_cob1, 2, v_c902, 0, 24.20, v_vieja, '2026/1/2918-Persona Inventada'),
    (v_acc, v_e, v_cob2, 1, c572, 217.80, 0, v_vieja, '2026/1/2918-Persona Inventada'), (v_acc, v_e, v_cob2, 2, v_c902, 0, 217.80, v_vieja, '2026/1/2918-Persona Inventada'),
    (v_acc, v_e, v_detras, 1, c629, 5, 0, null, null), (v_acc, v_e, v_detras, 2, c572, 0, 5, null, null);
  insert into public.journal_line (id, account_id, company_id, entry_id, position, company_account_id, debit, credit, party_id, concept, tax_rate_id, tax_base, vat_book) values
    (v_l477, v_acc, v_e, v_ent, 3, c477, 0, 42, v_vieja, 'IVA factura 2026/1/2918', v_iva, 200, 'issued');
  insert into public.conta_cuenta_cambio (account_id, company_id, invoice_id, entry_id, de_cuenta, a_cuenta, apuntes, porque, quien)
  values (v_acc, v_e, null, v_a21b, '70500000', '70500001', 1, 'Prueba 2918 (A21b)', 'Prueba 2918');
  -- La cadena: cada huella con la función de siempre; la del de la A21b, con la 70500000 (como antes de cambiarla).
  v_prev := null;
  for r in select e.id from public.journal_entry e where e.company_id = v_e order by e.chain_seq loop
    update public.journal_entry set prev_hash = v_prev,
           hash = public.journal_huella(v_prev, case when r.id = v_a21b then replace(public.journal_entry_canonico(r.id), ':70500001:', ':70500000:') else public.journal_entry_canonico(r.id) end)
     where id = r.id returning hash into v_prev;
  end loop;

  -- La factura, su libro, su documento y lo que cuelga de ella.
  insert into public.customer_invoice (id, account_id, company_id, status, doc_type, origin, series_code, fiscal_year, number, number_text, issue_date, due_date,
                                       party_id, customer, base, tax, total, entry_id, pdf_path, pdf_sha256, pdf_bytes, prev_hash, hash, issued_at, issued_by_name)
  values (v_inv, v_acc, v_e, 'emitida', 'factura', 'a_mano', '1', 2026, 2918, '2026/1/2918', '2026-11-30', '2026-11-30', v_vieja,
          jsonb_build_object('cp', '28003', 'nif', '00000001R', 'pais', 'ES', 'calle', 'Calle Inventada 1', 'ciudad', 'Madrid', 'nombre', 'Persona Inventada', 'provincia', 'Madrid'),
          200, 42, 242, v_ent, v_acc || '/ventas/' || v_inv || '/viejo.pdf', md5('viejo') || md5('viejo2'), 3000, md5('anterior') || md5('anterior2'),
          encode(sha256(convert_to(concat_ws('|', '00000000T', '2026/1/2918', '2026-11-30', '242.00', md5('anterior') || md5('anterior2')), 'UTF8')), 'hex'),
          '2026-12-03 21:35+00', 'Prueba 2918');
  insert into public.vat_book_entry (account_id, company_id, entry_id, line_id, book, invoice_type, issue_date, number, tax_base, tax_rate, tax_amount, total, source_type, source_id,
                                     party_id, counterpart_name, counterpart_tax_id, counterpart_country)
  values (v_acc, v_e, v_ent, v_l477, 'issued', 'F1', '2026-11-30', '2026/1/2918', 200, 21, 42, 242, 'customer_invoice', v_inv, v_vieja, 'Persona Inventada', '00000001R', 'ES');
  insert into public.journal_entry_document (account_id, company_id, entry_id, kind, storage_path, file_name, sha256, size_bytes)
  values (v_acc, v_e, v_ent, 'factura_expedida', v_acc || '/ventas/' || v_inv || '/viejo.pdf', 'Factura_2026-1-2918.pdf', md5('viejo') || md5('viejo2'), 3000);
  insert into public.conta_factura_sumied_emitida (company_id, account_id, mes, serie, cliente, invoice_id, prueba) values (v_e, v_acc, '2026-11', '1', 902, v_inv, false);
  insert into public.conta_factura_revision (account_id, company_id, mes, serie, cliente, total, estado, quien) values (v_acc, v_e, '2026-11-01', '1', 902, 242, 'bien', 'Prueba 2918');
  insert into public.conta_gc_asiento (company_id, account_id, clase, gc_id, fecha, importe, nombre, cuenta, concepto, entry_id, factura_id) values
    (v_e, v_acc, 'cobro', 'PMPRUEBA2918A', '2026-11-03', 24.20, 'Persona Inventada', '43000902', '2026/1/2918-Persona Inventada', v_cob1, v_inv),
    (v_e, v_acc, 'cobro', 'PMPRUEBA2918B', '2026-11-05', 217.80, 'Persona Inventada', '43000902', '2026/1/2918-Persona Inventada', v_cob2, v_inv);

  -- GoCardless y las cuotas.
  insert into public.conta_gc_cliente (company_id, gc_id, account_id, nombre, correo, party_id, casado_por, mandatos_vivos, suscripciones_activas) values
    (v_e, 'CU01KW2B6DP6TB', v_acc, 'Persona Inventada', 'persona@prueba.invalid', v_vieja, 'correo', 1, 3),
    (v_e, 'CU01KW26T7E6ZR', v_acc, 'Persona Inventada 2', 'persona@prueba.invalid', v_vieja, 'correo', 0, 0);
  insert into public.conta_gc_enlace (company_id, gc_cliente_id, account_id, party_id, por, estado) values
    (v_e, 'CU01KW2B6DP6TB', v_acc, v_vieja, 'correo', 'atado'), (v_e, 'CU01KW26T7E6ZR', v_acc, v_vieja, 'correo', 'atado');
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, forma_cobro, gc_cliente_id, gc_casado_por, codigo_cliente, updated_by_name)
  values (v_e, v_vieja, v_acc, 'gocardless', 'CU01KW2B6DP6TB', 'correo', 902, 'GoCardless');
  insert into public.conta_gc_mandato (company_id, gc_id, account_id, gc_cliente_id, estado) values (v_e, 'MDPRUEBA2918', v_acc, 'CU01KW2B6DP6TB', 'active');
  insert into public.conta_mandato (id, account_id, company_id, party_id, ref, origen, gc_mandato_id, status) values
    ('b2918000-0000-4000-8000-00000000000a', v_acc, v_e, v_vieja, 'PRUEBA-2918', 'gocardless', 'MDPRUEBA2918', 'firmado');
  insert into public.conta_servicio (id, account_id, company_id, clave, nombre, forma) values
    (v_s1, v_acc, v_e, 'p2918_gestoria', 'Gestoría (prueba)', 'fijo_mes'), (v_s2, v_acc, v_e, 'p2918_laboral', 'Laboral (prueba)', 'por_empleado');
  insert into public.conta_linea (id, account_id, company_id, party_id, servicio_id, origen, desde, tipo, periodo, suscripcion_gc_id) values
    ('fe8dda13-cbf8-47ca-8d6a-aef0e32c75cb', v_acc, v_e, v_vieja, v_s1, 'gocardless', '2026-05-01', 'cuota', 'mes', 'SBPRUEBA1'),
    ('6d989834-f6fe-4474-8071-047bef01a362', v_acc, v_e, v_vieja, v_s2, 'gocardless', '2026-12-01', 'cuota', 'mes', 'SBPRUEBA2'),
    ('eb1cd1dc-f0c6-4adc-b7a0-062e2ed6e42b', v_acc, v_e, v_vieja, v_s2, 'gocardless', '2026-12-01', 'cuota', 'mes', 'SBPRUEBA3');
  insert into public.conta_tarifa (id, account_id, company_id, party_id, servicio_id, importe, periodo, desde, origen) values
    ('2e5d8289-82b3-431d-8452-1690ab53bc9b', v_acc, v_e, v_vieja, v_s1, 217.8, 'mes', '2026-05-01', 'gocardless'),
    ('1cfc8478-fff3-4375-8438-1a11513f5a46', v_acc, v_e, v_vieja, v_s2, 24.2, 'mes', '2026-12-01', 'gocardless');
  insert into public.conta_gc_importacion (company_id, suscripcion_gc_id, account_id, gc_cliente_id, party_id, resultado, linea_id) values
    (v_e, 'SBPRUEBA1', v_acc, 'CU01KW2B6DP6TB', v_vieja, 'linea', 'fe8dda13-cbf8-47ca-8d6a-aef0e32c75cb'),
    (v_e, 'SBPRUEBA2', v_acc, 'CU01KW2B6DP6TB', v_vieja, 'linea', '6d989834-f6fe-4474-8071-047bef01a362'),
    (v_e, 'SBPRUEBA3', v_acc, 'CU01KW2B6DP6TB', v_vieja, 'linea', 'eb1cd1dc-f0c6-4adc-b7a0-062e2ed6e42b');
end $$;
set local session_replication_role = origin;

create or replace function pg_temp.huella() returns text language sql as $$
  select md5(concat_ws('#',
    (select string_agg(i.id || '|' || i.party_id || '|' || i.customer::text || '|' || coalesce(i.pdf_path, '') || '|' || coalesce(i.pdf_sha256, '') || '|' || coalesce(i.pdf_bytes::text, '')
                       || '|' || i.hash || '|' || i.prev_hash, ';') from public.customer_invoice i where i.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select string_agg(e.id || '|' || e.chain_seq || '|' || coalesce(e.prev_hash, '') || '|' || e.hash || '|' || coalesce(e.party_id::text, '') || '|' || e.concept, ';' order by e.chain_seq)
       from public.journal_entry e where e.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select string_agg(l.id || '|' || l.company_account_id || '|' || coalesce(l.party_id::text, '') || '|' || coalesce(l.concept, '') || '|' || l.debit || '|' || l.credit, ';' order by l.id)
       from public.journal_line l where l.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select string_agg(v.id || '|' || v.party_id || '|' || v.counterpart_name || '|' || v.counterpart_tax_id, ';') from public.vat_book_entry v where v.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select string_agg(d.id || '|' || d.storage_path, ';') from public.journal_entry_document d where d.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select string_agg(m.invoice_id || '|' || m.cliente, ';') from public.conta_factura_sumied_emitida m where m.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select string_agg(r.id || '|' || r.cliente, ';') from public.conta_factura_revision r where r.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select string_agg(a.gc_id || '|' || a.cuenta || '|' || a.nombre || '|' || a.concepto, ';' order by a.gc_id) from public.conta_gc_asiento a where a.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select string_agg(g.gc_id || '|' || g.party_id || '|' || g.casado_por, ';' order by g.gc_id) from public.conta_gc_cliente g where g.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select string_agg(to_jsonb(e)::text, ';' order by e.gc_cliente_id) from public.conta_gc_enlace e where e.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select string_agg(to_jsonb(c)::text, ';' order by c.party_id) from public.conta_cobro_cliente c where c.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select string_agg(m.id || '|' || m.party_id, ';') from public.conta_mandato m where m.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select string_agg(l.id || '|' || l.party_id || '|' || coalesce(l.updated_by_name, ''), ';' order by l.id) from public.conta_linea l where l.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select string_agg(t.id || '|' || t.party_id, ';' order by t.id) from public.conta_tarifa t where t.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select string_agg(i.suscripcion_gc_id || '|' || i.party_id, ';' order by i.suscripcion_gc_id) from public.conta_gc_importacion i where i.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select count(*) from public.conta_gestoria_decision where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select count(*) from public.conta_cegid_atado where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select count(*) from public.conta_asiento_modificado where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select count(*) from public.customer_invoice_event where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4')))
$$;
create temp table _p (k text primary key, v text) on commit drop;
insert into _p select 'antes', pg_temp.huella();
do $$ begin
  if public._conta_cadena_rota('58e574ec-012a-4483-9f5b-3501cc023ba4') <> 1 then
    raise exception 'PRUEBA 2918 · 0: la cadena preparada tiene que tener un solo eslabón roto (el de la A21b), y tiene %.', public._conta_cadena_rota('58e574ec-012a-4483-9f5b-3501cc023ba4');
  end if;
end $$;

-- 2 · La guarda: con otro eslabón roto (no de la A21b), PARA sin tocar nada. ----------------------------------------------
savepoint guarda;
set local session_replication_role = replica;
update public.journal_entry set concept = 'Banco de prueba (cambiado sin encadenar)' where id = 'b2918000-0000-4000-8000-0000000000b1';
set local session_replication_role = origin;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261217T1000_qbo_2918_a_sazz.sql
\set ON_ERROR_STOP 1
rollback to savepoint guarda;
do $$ begin
  if pg_temp.huella() <> (select v from _p where k = 'antes') then raise exception 'PRUEBA 2918 · 2: la guarda ha dejado algo cambiado.'; end if;
  raise notice 'PRUEBA 2918 · 2: con otro eslabón roto, PARA (arriba, su error) y no cambia nada.';
end $$;

-- 3 · La 1000 ------------------------------------------------------------------------------------------------------------
\i supabase/migrations/20261217T1000_qbo_2918_a_sazz.sql
do $$
declare
  v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4'; v_inv constant uuid := '4f406236-2dbd-4e91-89e4-667e614166a2';
  v_nueva constant uuid := 'cf8d0b0c-9207-4a64-b465-69b744551479'; v_vieja constant uuid := 'b46b4abc-0055-41f9-9082-a4d3f62efe38';
  v_f public.customer_invoice; n int;
begin
  select * into v_f from public.customer_invoice where id = v_inv;
  if v_f.party_id <> v_nueva or v_f.customer <> jsonb_build_object('nombre', 'SOCIEDAD INVENTADA S.L.', 'nif', '00000002W', 'tipo_nif', 'nif_es', 'pais', 'ES',
       'calle', 'Calle Inventada 61, planta 1, puerta 28', 'cp', '28006', 'ciudad', 'Madrid', 'provincia', 'Madrid') then
    raise exception 'PRUEBA 2918 · 3: la factura no tiene el cliente 894 con los datos de su ficha: %.', v_f.customer;
  end if;
  if v_f.hash <> encode(sha256(convert_to(concat_ws('|', '00000000T', '2026/1/2918', '2026-11-30', '242.00', md5('anterior') || md5('anterior2')), 'UTF8')), 'hex')
     or v_f.pdf_path is not null or v_f.pdf_sha256 is not null or v_f.total <> 242 or v_f.number_text <> '2026/1/2918' then
    raise exception 'PRUEBA 2918 · 3: la factura ha cambiado de huella, de número o de importe, o sigue con su PDF.';
  end if;
  if exists (select 1 from public.journal_entry_document where company_id = v_e) then raise exception 'PRUEBA 2918 · 3: el asiento sigue apuntando al PDF viejo.'; end if;
  if not exists (select 1 from public.vat_book_entry where entry_id = '6a400d06-4c93-4686-bd68-fe4ea545ed29' and party_id = v_nueva
                   and counterpart_name = 'SOCIEDAD INVENTADA S.L.' and counterpart_tax_id = '00000002W') then
    raise exception 'PRUEBA 2918 · 3: el libro de IVA no tiene el cliente 894.';
  end if;
  -- Los tres asientos.
  select count(*) into n from public.journal_line l join public.company_account a on a.id = l.company_account_id
   where l.entry_id in ('6a400d06-4c93-4686-bd68-fe4ea545ed29', '757004cd-022a-48e7-bfc8-aec9927042b7', '4e422b11-961e-4d69-835b-f9b89722dfb6') and a.code = '43000894' and l.party_id = v_nueva;
  if n <> 3 then raise exception 'PRUEBA 2918 · 3: % de 3 apuntes con la 43000894.', n; end if;
  if exists (select 1 from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.company_id = v_e and a.code = '43000902') then
    raise exception 'PRUEBA 2918 · 3: queda algún apunte en la 43000902.';
  end if;
  if (select concept from public.journal_entry where id = '6a400d06-4c93-4686-bd68-fe4ea545ed29') <> 'Factura 2026/1/2918 · SOCIEDAD INVENTADA S.L.'
     or (select count(*) from public.journal_entry where id in ('757004cd-022a-48e7-bfc8-aec9927042b7', '4e422b11-961e-4d69-835b-f9b89722dfb6')
           and concept = '2026/1/2918-SOCIEDAD INVENTADA S.L.' and party_id = v_nueva) <> 2
     or (select count(*) from public.journal_line where entry_id in ('757004cd-022a-48e7-bfc8-aec9927042b7', '4e422b11-961e-4d69-835b-f9b89722dfb6')
           and concept = '2026/1/2918-SOCIEDAD INVENTADA S.L.') <> 4 then
    raise exception 'PRUEBA 2918 · 3: los conceptos de los tres asientos no llevan el nombre del 894.';
  end if;
  if (select number from public.journal_entry where id = '6a400d06-4c93-4686-bd68-fe4ea545ed29') <> 169 then raise exception 'PRUEBA 2918 · 3: el asiento ha cambiado de número.'; end if;
  if (select count(*) from public.conta_asiento_modificado where company_id = v_e) <> 3 then raise exception 'PRUEBA 2918 · 3: faltan los «Modificar» de los tres asientos.'; end if;
  -- La cadena: entera bien, también el eslabón de la A21b; el del banco de delante, quieto.
  if public._conta_cadena_rota(v_e) <> 0 then raise exception 'PRUEBA 2918 · 3: la cadena no cuadra.'; end if;
  if (select hash from public.journal_entry where id = 'b2918000-0000-4000-8000-0000000000b1')
     <> public.journal_huella(null, public.journal_entry_canonico('b2918000-0000-4000-8000-0000000000b1')) then
    raise exception 'PRUEBA 2918 · 3: el asiento de delante en la cadena se ha tocado.';
  end if;
  -- Lo de Sumied que cuelga de la factura.
  if (select cliente from public.conta_factura_sumied_emitida where invoice_id = v_inv) <> 894
     or exists (select 1 from public.conta_factura_revision where company_id = v_e and cliente <> 902)
     or (select count(*) from public.conta_gc_asiento where company_id = v_e and cuenta = '43000894' and nombre = 'SOCIEDAD INVENTADA S.L.' and concepto = '2026/1/2918-SOCIEDAD INVENTADA S.L.') <> 2
     or (select count(*) from public.customer_invoice_event where invoice_id = v_inv and kind = 'cliente_cambiado' and by_name = 'Julio (09/12, 2918 al 894)') <> 1 then
    raise exception 'PRUEBA 2918 · 3: la emisión, los cobros preparados o el historial no han pasado al 894 (o se ha tocado la revisión, que se queda).';
  end if;
  -- GoCardless: atado al 894 por una persona; el 902, sin ninguno.
  if (select count(*) from public.conta_gc_enlace where company_id = v_e and party_id = v_nueva and por = 'persona' and estado = 'atado'
        and quien_name = 'Julio (09/12, 2918 al 894)' and antes->>'tanda' = '20261217T1000_qbo_2918_a_sazz') <> 2
     or (select gc_cliente_id from public.conta_gc_enlace_elegido where company_id = v_e and party_id = v_nueva) <> 'CU01KW2B6DP6TB'
     or exists (select 1 from public.conta_gc_enlace_elegido where company_id = v_e and party_id = v_vieja)
     or (select count(*) from public.conta_gestoria_decision where company_id = v_e and tipo = 'enlace' and party_id = v_nueva) <> 2
     or (select count(*) from public.conta_gc_cliente where company_id = v_e and party_id = v_nueva and casado_por = 'persona') <> 2 then
    raise exception 'PRUEBA 2918 · 3: GoCardless no ha quedado atado al 894 por una persona.';
  end if;
  if not exists (select 1 from public.conta_cobro_cliente where company_id = v_e and party_id = v_nueva and codigo_cliente = 894 and gc_cliente_id = 'CU01KW2B6DP6TB'
                   and gc_casado_por = 'persona' and forma_cobro = 'gocardless')
     or not exists (select 1 from public.conta_cobro_cliente where company_id = v_e and party_id = v_vieja and codigo_cliente = 902 and gc_cliente_id is null and gc_casado_por is null)
     or (select count(*) from public.conta_cegid_atado where company_id = v_e and party_id = v_nueva and codigo = 894) <> 1 then
    raise exception 'PRUEBA 2918 · 3: las fichas del 894 y del 902 no tienen su código y su cliente de GoCardless como tocan.';
  end if;
  if exists (select 1 from public.conta_mandato where company_id = v_e and party_id <> v_nueva)
     or exists (select 1 from public.conta_linea where company_id = v_e and party_id <> v_nueva)
     or exists (select 1 from public.conta_tarifa where company_id = v_e and party_id <> v_nueva)
     or exists (select 1 from public.conta_gc_importacion where company_id = v_e and party_id <> v_nueva) then
    raise exception 'PRUEBA 2918 · 3: el mandato o las cuotas no han pasado al 894.';
  end if;
  raise notice 'PRUEBA 2918 · 3: la 2918 con el cliente 894 y su misma huella, sin PDF; 3 asientos con la 43000894 y su mismo número; la cadena entera bien (también el eslabón de la A21b); GoCardless, mandato y cuotas al 894 por una persona.';
end $$;

-- 4 · Otra vez: PARA (el respaldo ya tiene filas) sin tocar nada. ----------------------------------------------------------
insert into _p select 'despues', pg_temp.huella();
savepoint otra_vez;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261217T1000_qbo_2918_a_sazz.sql
\set ON_ERROR_STOP 1
rollback to savepoint otra_vez;
do $$ begin
  if pg_temp.huella() <> (select v from _p where k = 'despues') then raise exception 'PRUEBA 2918 · 4: la segunda vez ha cambiado algo.'; end if;
  raise notice 'PRUEBA 2918 · 4: otra vez, PARA (arriba, su error) y no cambia nada.';
end $$;

-- 5 · La vuelta atrás, con un asiento validado después de la tanda (detrás en la cadena). ----------------------------------
set local session_replication_role = replica;
insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, number, entry_date, concept, source_type, status, validated_at, validated_by_name, chain_seq, hash)
values ('b2918000-0000-4000-8000-0000000000d2', 'f4e8032d-510a-4e57-914c-4b67732d8655', '58e574ec-012a-4483-9f5b-3501cc023ba4', 'b2918000-0000-4000-8000-0000000000f1',
        3, 3, '2026-12-10', 'Banco de prueba 3', 'bank', 'validado', now(), 'Prueba 2918', 7, 'x');
update public.journal_entry set prev_hash = (select hash from public.journal_entry where id = 'b2918000-0000-4000-8000-0000000000d1'),
       hash = public.journal_huella((select hash from public.journal_entry where id = 'b2918000-0000-4000-8000-0000000000d1'), public.journal_entry_canonico('b2918000-0000-4000-8000-0000000000d2'))
 where id = 'b2918000-0000-4000-8000-0000000000d2';
set local session_replication_role = origin;
\i supabase/vuelta-atras/20261217T1000_qbo_2918_a_sazz.down.sql
do $$ begin
  if to_regclass('public.conta_respaldo_2918_sazz') is not null then raise exception 'PRUEBA 2918 · 5: la vuelta atrás tiene que quitar la tabla de respaldo.'; end if;
  -- El asiento de después, fuera: lo demás tiene que dar la huella de antes.
  if (select prev_hash from public.journal_entry where id = 'b2918000-0000-4000-8000-0000000000d2') <> (select hash from public.journal_entry where id = 'b2918000-0000-4000-8000-0000000000d1')
     or (select hash from public.journal_entry where id = 'b2918000-0000-4000-8000-0000000000d2')
        <> public.journal_huella((select hash from public.journal_entry where id = 'b2918000-0000-4000-8000-0000000000d1'), public.journal_entry_canonico('b2918000-0000-4000-8000-0000000000d2')) then
    raise exception 'PRUEBA 2918 · 5: el asiento validado después de la tanda no se ha vuelto a encadenar detrás.';
  end if;
end $$;
set local session_replication_role = replica;
delete from public.journal_entry where id = 'b2918000-0000-4000-8000-0000000000d2';
set local session_replication_role = origin;
do $$ begin
  if pg_temp.huella() <> (select v from _p where k = 'antes') then raise exception 'PRUEBA 2918 · 5: la vuelta atrás no lo deja como estaba.'; end if;
  if public._conta_cadena_rota('58e574ec-012a-4483-9f5b-3501cc023ba4') <> 1 then raise exception 'PRUEBA 2918 · 5: el eslabón de la A21b no ha vuelto a como estaba.'; end if;
  raise notice 'PRUEBA 2918 · 5: vuelta atrás: todo como antes (la misma huella, el eslabón de la A21b como estaba), sin la tabla de respaldo; el asiento de después, encadenado detrás.';
end $$;

rollback;
