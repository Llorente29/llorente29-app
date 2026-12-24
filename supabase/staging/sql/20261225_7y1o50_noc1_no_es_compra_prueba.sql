-- supabase/staging/sql/20261225_7y1o50_noc1_no_es_compra_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261225T0400 (NOC1 · lo que no es una compra sale solo de «Por revisar») y de la 0410 (las fichas de QBO), y de sus vueltas atrás. Todo en
-- una transacción con ROLLBACK. Todo inventado: una sociedad con banco leído hasta el 16/12 y otra sin banco, las dos con el guardado solo encendido, y una tercera con él apagado.
-- sin usuario: son las funciones internas de la pasada de cada media hora, que no son de ninguna persona.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA NOC1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
-- En el ensayo de staging la 0400 ya ha pasado antes que esta prueba: entonces no hay con qué comparar la huella, y basta con que no quede nada de NOC1.
create temp table _antes as select p.proname, case when p.prosrc not like '%NOC1%' then md5(p.prosrc) end as h from pg_proc p where p.pronamespace = 'public'::regnamespace
  and p.proname in ('_conta_factura_apuntar', '_conta_estimacion_recibidas_solas', '_conta_facturas_apuntar_todas');
\i supabase/migrations/20261225T0400_7y1o50_noc1_no_es_compra.sql
\i supabase/migrations/20261225T0400_7y1o50_noc1_no_es_compra.sql
set local session_replication_role = replica;

-- B: con banco. S: sin banco. X: con el guardado solo apagado.
create temp table _e (k text primary key, id uuid);
insert into _e values ('B', '7a0c1000-0000-4000-8000-0000000000b0'), ('S', '7a0c1000-0000-4000-8000-0000000000c0'), ('X', '7a0c1000-0000-4000-8000-0000000000d0');
create temp table _f (k text primary key, id uuid);
create function pg_temp.pon(p_k text, p_emp text, p_num text, p_f date, p_total numeric, p_prov text, p_provnif text, p_dest text, p_destnif text, p_extra jsonb default '{}', p_iva numeric default 0, p_ruta text default 'Facturas / f.pdf', p_supplier uuid default null)
returns void language plpgsql as $$
declare a constant uuid := '7a0c1000-0000-4000-8000-0000000000a0'; i uuid := gen_random_uuid(); d uuid := gen_random_uuid(); e uuid;
begin
  select id into e from _e where k = p_emp;
  insert into public.document_inbox (id, account_id, company_id, channel, file_name, email_subject) values (d, a, e, 'subida', 'f.pdf', p_ruta);
  insert into public.supplier_invoice (id, account_id, company_id, inbox_id, supplier_id, invoice_number, invoice_date, doc_kind, tax_base_total, tax_total, grand_total, status, source, reading_confidence, reading)
  values (i, a, e, d, p_supplier, p_num, p_f, 'invoice', p_total - p_iva, p_iva, p_total, 'en_revision', 'ocr', 'duda',
          jsonb_build_object('confianza', 'duda', 'factura', jsonb_build_object('proveedor', jsonb_build_object('nombre', p_prov, 'nif', p_provnif), 'destinatario', jsonb_build_object('nombre', p_dest, 'nif', p_destnif)) || p_extra));
  if coalesce(p_iva, 0) <> 0 then insert into public.supplier_invoice_tax (account_id, supplier_invoice_id, vat_pct, base, vat_amount) values (a, i, 21, p_total - p_iva, p_iva); end if;
  insert into _f values (p_k, i);
end $$;
create function pg_temp.c(p_k text) returns text language sql as $$
  select coalesce((x ->> 'clase') || case when (x ->> 'apartar')::boolean then ' · aparta' else ' · a la vista' end, 'compra') from (select public._conta_no_es_compra(f.id) x from _f f where f.k = p_k) y $$;
create function pg_temp.st(p_k text) returns text language sql as $$ select v.status from public.supplier_invoice v join _f f on f.id = v.id where f.k = p_k $$;

do $$
declare a constant uuid := '7a0c1000-0000-4000-8000-0000000000a0'; e record; p uuid := '7a0c1000-0000-4000-8000-000000000001'; m uuid := '7a0c1000-0000-4000-8000-000000000002'; cg uuid; ba uuid;
begin
  insert into public.accounts (id, name, slug) values (a, 'Gestoría de Prueba NOC1', 'prueba-noc1');
  for e in select * from _e loop
    insert into public.company (id, account_id, legal_name, trade_name, tax_id) values (e.id, a, case e.k when 'S' then 'PERSONA INVENTADA PRUEBA' else 'Zapatos Ficticios ' || e.k || ', S.L.' end, null,
      case e.k when 'B' then 'B00000034' when 'S' then '00000000T' else 'B00000042' end);
    insert into public.company_purchase_setting (account_id, company_id, receives_goods, post_safe_invoices) values (a, e.id, false, e.k <> 'X');
  end loop;
  insert into public.supplier (id, account_id, name, tax_id, country_code, tax_id_type, delivers_goods) values (p, a, 'Gestiones Imaginarias, S.L.', 'B00000018', 'ES', 'nif_es', false), (m, a, 'Programas Sueltos, S.L.', 'B00000026', 'ES', 'nif_es', false);
  insert into public.party (id, account_id, name, tax_id, source) values (gen_random_uuid(), a, 'Cliente Supuesto, S.L.', 'B00000059', 'manual');
  -- Programas Sueltos, de siempre en B: con su cuenta de gasto.
  cg := gen_random_uuid();
  insert into public.company_account (id, account_id, company_id, plan, code, template_code, name, kind, source) values (cg, a, '7a0c1000-0000-4000-8000-0000000000b0', 'general', '62900001', '629', 'Gastos', 'own', 'manual');
  insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source) values (a, '7a0c1000-0000-4000-8000-0000000000b0', cg, 'supplier', m::text, 'gasto', 'manual');
end $$;
insert into public.bank_movement (account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, fingerprint, soft_fingerprint)
values ('7a0c1000-0000-4000-8000-0000000000a0', '7a0c1000-0000-4000-8000-0000000000b0', gen_random_uuid(), gen_random_uuid(), '2026-12-09', '2026-12-09', -19.10, 'a', 'a'),
       ('7a0c1000-0000-4000-8000-0000000000a0', '7a0c1000-0000-4000-8000-0000000000b0', gen_random_uuid(), gen_random_uuid(), '2026-12-16', '2026-12-16', -5.00, 'b', 'b');

\set P '''7a0c1000-0000-4000-8000-000000000001'''
\set M '''7a0c1000-0000-4000-8000-000000000002'''
-- Nóminas y justificantes.
select pg_temp.pon('NOMINA',     'B', null, '2026-12-01', 1200, 'Banco Inventado, S.A.', null, 'Empleado Inventado', null, '{"queEs": "nomina"}');
select pg_temp.pon('NOMINA_IVA', 'B', 'N-1', '2026-12-01', 121, 'Gestiones Imaginarias, S.L.', 'B00000018', 'Zapatos Ficticios B, S.L.', 'B00000034', '{"queEs": "nomina"}', 21);
select pg_temp.pon('FACTURA',    'B', '2026/1/31', '2026-12-01', 2293.20, 'Gestiones Imaginarias, S.L.', 'B00000018', 'Zapatos Ficticios B, S.L.', 'B00000034', '{}', 398, 'Facturas / f.pdf', :P);
select pg_temp.pon('PAGO',       'B', null, '2026-12-05', 2293.20, null, null, 'Gestiones Imaginarias', null, '{"queEs": "justificante_pago", "pagaLa": "2026131"}');
select pg_temp.pon('PAGO_NUM',   'B', '2026131', '2026-12-05', 2293.20, null, null, null, null, '{"queEs": "justificante_pago"}');
select pg_temp.pon('PAGO_OTRO',  'B', null, '2026-12-05', 1000, null, null, null, null, '{"queEs": "justificante_pago", "pagaLa": "2026/1/31"}');
select pg_temp.pon('PAGO_FALTA', 'B', null, '2026-12-05', 355.82, null, null, null, null, '{"queEs": "justificante_pago", "pagaLa": "LN-77"}');
select pg_temp.pon('PAGO_SIN',   'B', '003664', '2026-12-05', 200, null, null, null, null, '{"queEs": "justificante_pago"}');
select pg_temp.pon('NOM_FRA',    'B', 'N-2', '2026-12-01', 120, 'Gestiones Imaginarias, S.L.', 'B00000018', 'Zapatos Ficticios B, S.L.', 'B00000034', '{"queEs": "nomina"}', null);
select pg_temp.pon('PAGO_VIEJO', 'B', 'LN-900', '2026-12-01', 77, 'Gestiones Imaginarias, S.L.', 'B00000018', 'Zapatos Ficticios B, S.L.', 'B00000034', '{}', 0, 'Facturas / f.pdf', :P);
select pg_temp.pon('PAGO_DUP',   'B', null, '2026-12-05', 77, null, null, null, null, '{"queEs": "justificante_pago", "pagaLa": "LN-900"}');
select pg_temp.pon('APROBADA',   'B', 'P-2', '2026-12-05', 118, 'Tienda Falsa', null, 'Zapatos Ficticios B', null, '{"queEs": "pedido"}');
update public.supplier_invoice set status = 'aprobada' where id = (select id from _f where k = 'APROBADA');
select pg_temp.pon('PEDIDO',     'B', 'P-1', '2026-12-05', 117.96, 'Tienda Falsa', null, 'Zapatos Ficticios B', null, '{"queEs": "pedido"}');
-- Lo que emite la propia empresa.
select pg_temp.pon('PETICION',   'B', null, '2026-12-05', 223.89, 'Zapatos Ficticios B, S.L.', 'B00000034', 'Otro Cualquiera, S.L.', null);
select pg_temp.pon('VENTA',      'B', 'F-9', '2026-12-05', 50, 'Zapatos Ficticios B, S.L.', 'B00000034', 'Otro Cualquiera, S.L.', null);
select pg_temp.pon('MAL_LEIDA',  'B', 'F-8', '2026-12-05', 50, 'Seguros Irreales, S.L.', 'B00000034', null, null);
select pg_temp.pon('PARECIDO',   'B', null, '2026-12-05', 51, 'Suministros Zapatos Norte', 'B00000034', 'Otro Cualquiera, S.L.', null);
select pg_temp.pon('TICKET',     'B', null, '2026-12-05', 52, 'Zapatos Ficticios B, S.L.', 'B00000034', 'Zapatos Ficticios B', null);
select pg_temp.pon('SIN_DEST',   'B', null, '2026-12-05', 53, 'Zapatos Ficticios B, S.L.', 'B00000034', null, null);
select pg_temp.pon('PROFORMA',   'B', null, '2026-12-05', 54, 'Zapatos Ficticios B, S.L.', 'B00000034', null, null, '{"queEs": "presupuesto"}');
-- A nombre de otro.
select pg_temp.pon('SUPLIDO',    'B', 'R-1', '2026-12-05', 180, 'Registro Imaginario', 'B00000067', 'Cliente Supuesto, S.L.', 'B00000059');
select pg_temp.pon('SUPL_CARP',  'B', 'R-2', '2026-12-05', 181, 'Registro Imaginario', 'B00000067', 'Nadie Conocido', '00000001R', '{}', 0, 'Suplidos diciembre / f.pdf');
select pg_temp.pon('OTRO_PAGO',  'B', 'G-1', '2026-12-08', 19.10, 'Comida Ficticia', 'B00000067', 'Fulana Ejemplo', null);
select pg_temp.pon('OTRO_ESPERA','B', 'G-2', '2026-12-23', 41.98, 'Comida Ficticia', 'B00000067', 'Fulana Ejemplo', null);
select pg_temp.pon('OTRO_NO',    'B', 'G-3', '2026-10-05', 33.33, 'Comida Ficticia', 'B00000067', 'Fulana Ejemplo', '00000001R');
select pg_temp.pon('OTRO_NOM',   'B', 'G-4', '2026-10-05', 33.34, 'Comida Ficticia', 'B00000067', 'Fulana Ejemplo', null);
-- Una de las dos cuentas está leída hasta el 09/12 y el plazo de cobro llega al 12/12: se espera, aunque la otra llegue al 16/12.
select pg_temp.pon('OTRO_CTA',   'B', 'G-5', '2026-11-07', 33.35, 'Comida Ficticia', 'B00000067', 'Fulana Ejemplo', '00000001R');
select pg_temp.pon('SIN_TOTAL',  'B', 'G-6', '2026-10-05', null, 'Comida Ficticia', 'B00000067', 'Fulana Ejemplo', '00000001R', '{}', null);
select pg_temp.pon('MISMO_NIF',  'B', 'G-7', '2026-10-05', 33.36, 'Comida Ficticia', 'B00000067', 'Fulana Ejemplo', 'B00000067');
select pg_temp.pon('SUYA_PAGADA','B', 'S-3', '2026-12-08', 5.00, 'Programas Sueltos', 'B00000026', 'Cuenta Particular Ejemplo', '00000001R', '{}', 0, 'Facturas / f.pdf', :M);
select pg_temp.pon('SUSCRIP',    'B', 'S-1', '2026-12-02', 14.50, 'Programas Sueltos', 'B00000026', 'Cuenta Particular Ejemplo', null, '{}', 0, 'Facturas / f.pdf', :M);
select pg_temp.pon('SUYA',       'B', 'S-2', '2026-12-02', 14.50, 'Comida Ficticia', 'B00000067', 'Zapatos Ficticios', 'B00000099');
select pg_temp.pon('S_OTRO_NIF', 'S', 'T-1', '2026-12-02', 41.31, 'Comida Ficticia', 'B00000067', 'Asociación Irreal', 'G00000000');
select pg_temp.pon('S_OTRO_NOM', 'S', 'T-2', '2026-12-02', 41.32, 'Comida Ficticia', 'B00000067', 'Asociación Irreal', null);
select pg_temp.pon('ANTIGUA',    'B', null, '2026-09-30', 1200, null, null, null, null, '{"queEs": "nomina"}');
select pg_temp.pon('X_NOMINA',   'X', null, '2026-12-01', 1200, null, null, null, null, '{"queEs": "nomina"}');
select pg_temp.pon('CASADA',     'B', null, '2026-12-01', 1300, null, null, null, null, '{"queEs": "nomina"}');

do $$
declare r record; t text; n int; h uuid;
begin
  for r in select * from (values
    ('NOMINA', 'nomina · aparta'), ('NOMINA_IVA', 'compra'), ('FACTURA', 'compra'), ('PAGO', 'justificante_pago · aparta'), ('PAGO_NUM', 'justificante_pago · aparta'),
    ('PAGO_OTRO', 'justificante_pago · a la vista'), ('PAGO_FALTA', 'justificante_pago · a la vista'), ('PAGO_SIN', 'justificante_pago · a la vista'), ('PEDIDO', 'pedido · a la vista'),
    ('PETICION', 'emitida · aparta'), ('VENTA', 'emitida · a la vista'), ('MAL_LEIDA', 'nif_propio · a la vista'),
    ('SUPLIDO', 'suplido · a la vista'), ('SUPL_CARP', 'suplido · a la vista'), ('OTRO_PAGO', 'de_otro · a la vista'), ('OTRO_ESPERA', 'de_otro · a la vista'), ('OTRO_NO', 'de_otro · aparta'),
    ('OTRO_NOM', 'de_otro · a la vista'), ('OTRO_CTA', 'de_otro · a la vista'), ('SIN_TOTAL', 'compra'), ('MISMO_NIF', 'compra'), ('SUYA_PAGADA', 'compra'), ('PARECIDO', 'nif_propio · a la vista'), ('TICKET', 'nif_propio · a la vista'),
    ('SIN_DEST', 'emitida · a la vista'), ('PROFORMA', 'emitida · aparta'), ('NOM_FRA', 'compra'), ('PAGO_VIEJO', 'compra'), ('PAGO_DUP', 'justificante_pago · a la vista'), ('APROBADA', 'compra'),
    ('SUSCRIP', 'compra'), ('SUYA', 'compra'), ('S_OTRO_NIF', 'de_otro · aparta'), ('S_OTRO_NOM', 'compra'), ('ANTIGUA', 'compra')) x(k, debe) loop
    t := pg_temp.c(r.k);
    if t is distinct from r.debe then raise exception 'PRUEBA NOC1 · 1 · %: «%», y debía «%».', r.k, t, r.debe; end if;
  end loop;
  if (select public._conta_no_es_compra(id) ->> 'motivo' from _f where k = 'PAGO_SIN') not like 'Falta la factura%no dice de cuál%' then raise exception 'PRUEBA NOC1 · 1 · el número de la operación se pide como si fuera el de una factura.'; end if;
  raise notice 'PRUEBA NOC1 · 1: las 35, cada una lo suyo.';
  -- Una emitida con ese número y ese importe: la venta ya está, se aparta.
  insert into public.customer_invoice (id, account_id, company_id, status, number_text, total, issue_date, fiscal_year, number, issued_at) select gen_random_uuid(), v.account_id, v.company_id, 'emitida', 'F 9', 50, '2026-12-05', 2026, 9, now() from public.supplier_invoice v join _f f on f.id = v.id where f.k = 'VENTA';
  if pg_temp.c('VENTA') <> 'emitida · aparta' then raise exception 'PRUEBA NOC1 · 2 · la venta que ya está entre las emitidas: %', pg_temp.c('VENTA'); end if;
  -- Un pago casado en Bancos: no se aparta sola.
  h := gen_random_uuid();
  insert into public.bank_match (id, account_id, company_id, status, movement_id, kind, entry_created, amount, confidence, reason, by_who) select h, account_id, company_id, 'vivo', gen_random_uuid(), 'factura_recibida', false, 1300, 'seguro', 'prueba', 'folvy' from public.supplier_invoice v join _f f on f.id = v.id where f.k = 'CASADA';
  insert into public.bank_match_item (account_id, match_id, supplier_invoice_id, amount) select v.account_id, h, v.id, 1300 from public.supplier_invoice v join _f f on f.id = v.id where f.k = 'CASADA';
end $$;

set local session_replication_role = origin;
select public._conta_facturas_apuntar_todas();
do $$
declare r record; w public.supplier_invoice; n int;
begin
  for r in select f.k, v.status, v.discard_reason, v.discarded_by_name, v.status_before_discard, pg_temp.c(f.k) c from _f f join public.supplier_invoice v on v.id = f.id loop
    if r.k in ('NOMINA', 'PAGO', 'PAGO_NUM', 'PETICION', 'VENTA', 'PROFORMA', 'OTRO_NO', 'S_OTRO_NIF') then
      if r.status <> 'descartada' or r.discarded_by_name <> 'Sumied (apartada sola)' or r.discard_reason is null or r.status_before_discard <> 'en_revision' then raise exception 'PRUEBA NOC1 · 3 · % no se ha apartado bien: % / %', r.k, r.status, r.discard_reason; end if;
    elsif r.status = 'descartada' then raise exception 'PRUEBA NOC1 · 3 · % se ha apartado y no debía: %', r.k, r.discard_reason;
    end if;
  end loop;
  select count(*) into n from public.document_activity a join _f f on f.id = a.supplier_invoice_id where a.action = 'descartada' and a.actor = 'folvy';
  if n <> 8 then raise exception 'PRUEBA NOC1 · 3 · debía haber 8 apartadas en su historia, y hay %.', n; end if;
  -- Lo que queda a la vista dice lo que le falta.
  for r in select f.k, a.porque from _f f left join public.supplier_invoice_auto a on a.invoice_id = f.id where f.k in ('PAGO_FALTA', 'PAGO_SIN', 'PEDIDO') loop
    if coalesce(r.porque, '') not like 'Falta la factura%' then raise exception 'PRUEBA NOC1 · 3 · % no dice que falta su factura: %', r.k, r.porque; end if;
  end loop;
  if (select a.porque from _f f join public.supplier_invoice_auto a on a.invoice_id = f.id where f.k = 'SUPLIDO') not like '%es un suplido%' then raise exception 'PRUEBA NOC1 · 3 · el suplido no lo dice.'; end if;
  raise notice 'PRUEBA NOC1 · 3: 8 apartadas con su motivo; las demás, a la vista con lo que les falta; la empresa apagada, sin tocar.';
  -- Se recupera, y no vuelve a apartarse.
  select v2.* into w from public.supplier_invoice v2 join _f f on f.id = v2.id where f.k = 'NOMINA';
  update public.supplier_invoice set status = status_before_discard, status_before_discard = null, discarded_at = null, discarded_by = null, discarded_by_name = null, discard_reason = null where id = w.id;
  insert into public.document_activity (account_id, company_id, supplier_invoice_id, actor, actor_name, action, text, detail) values (w.account_id, w.company_id, w.id, 'persona', 'Alguien', 'deshecha', 'Era una factura', '{"vuelve_a": "en_revision"}');
  perform public._conta_facturas_apuntar_todas();
  if pg_temp.st('NOMINA') <> 'en_revision' then raise exception 'PRUEBA NOC1 · 4 · la que recuperó una persona se ha vuelto a apartar.'; end if;
  if (select count(*) from public.supplier_invoice s join _f f on f.id = s.id where s.status = 'descartada') <> 7 then raise exception 'PRUEBA NOC1 · 4 · la segunda pasada ha cambiado algo.'; end if;
  if has_function_privilege('authenticated', 'public._conta_no_es_compra(uuid)', 'execute') or has_function_privilege('anon', 'public._conta_no_compra_apartar(uuid)', 'execute') then raise exception 'PRUEBA NOC1 · 4 · las nuevas no son solo del servicio.'; end if;
  raise notice 'PRUEBA NOC1 · 4: la recuperada no vuelve a apartarse, y la segunda pasada no cambia nada.';
end $$;

-- 5 · Las fichas de QBO (0410), con una empresa inventada en su sitio.
set local session_replication_role = replica;
do $$
declare a constant uuid := '7a0c1000-0000-4000-8000-0000000000a0'; q constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4'; r record; c uuid;
begin
  insert into public.company (id, account_id, legal_name, tax_id) values (q, a, 'Despacho Inventado, S.L.', 'B00000075');
  for r in select * from (values ('46712468-9f72-4f1d-bb15-dacf09f35751', 'Despacho Inventado, S.L.', 'B00000075'), ('519d7921-1281-4929-9ec5-ac840c3eddd2', 'Tienda', 'B00000083'), ('cd2ed33c-1aec-4668-a51c-75f616340523', 'Cafetería', 'B00000091'),
      ('92fe5bb5-baaa-42b2-a1b2-fdf8582d9a42', 'Reparto', 'B00000109'), ('36ef8b84-7564-4a6b-a0fa-18f808c33090', 'Panadería', 'B00000117'), ('a3bf0b03-7fa5-4145-bc92-0432fc974f80', 'Transporte', 'B00000125'), ('b09f3eb2-ff9e-4072-b8d5-80f9c95790b5', 'Coche', 'B00000133')) x(id, n, nif) loop
    insert into public.supplier (id, account_id, name, legal_name, tax_id, country_code) values (r.id::uuid, a, r.n, case when r.nif = 'B00000075' then 'TIENDA MAL PUESTA' else r.n end, r.nif, 'ES');
  end loop;
  for r in select * from (values ('40000022', '400', '46712468-9f72-4f1d-bb15-dacf09f35751', 'principal'), ('62900000', '629', '46712468-9f72-4f1d-bb15-dacf09f35751', 'gasto'), ('40000083', '400', '36ef8b84-7564-4a6b-a0fa-18f808c33090', 'principal'),
      ('41000003', '410', 'a3bf0b03-7fa5-4145-bc92-0432fc974f80', 'principal'), ('41000008', '410', 'b09f3eb2-ff9e-4072-b8d5-80f9c95790b5', 'principal'), ('62900015', '629', null, null), ('62900016', '629', null, null)) x(code, t, s, rol) loop
    c := gen_random_uuid();
    insert into public.company_account (id, account_id, company_id, plan, code, template_code, name, kind, source, status) values (c, a, q, 'general', r.code, r.t, r.code, 'own', 'migrated', 'activa');
    if r.s is not null then insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source) values (a, q, c, 'supplier', r.s, r.rol, 'migrated'); end if;
  end loop;
  insert into public.supplier_invoice (id, account_id, company_id, supplier_id, invoice_number, invoice_date, doc_kind, grand_total, status, source, reading) values
    ('9fff8cf2-6c63-4c5c-8c25-2989cb89c658', a, q, '46712468-9f72-4f1d-bb15-dacf09f35751', 'LNPP0007817', '2026-11-03', 'invoice', 355.82, 'en_revision', 'ocr', '{"factura": {"proveedor": {"nombre": "Seguros Irreales", "nif": "B00000075"}, "destinatario": {}}}'),
    ('18a29be7-ed1f-4c5d-8660-5ddbe48343ba', a, q, null, null, '2026-12-23', 'invoice', 1291.12, 'en_revision', 'ocr', '{"factura": {"proveedor": {}, "destinatario": {}}}'),
    ('a7d548f7-02d8-416d-96af-5b8625c80b0f', a, q, null, null, '2026-12-23', 'invoice', 999, 'en_revision', 'ocr', '{"factura": {"proveedor": {}, "destinatario": {}}}');
end $$;
set local session_replication_role = origin;
create temp table _fichas as select 's' t, id::text id, to_jsonb(s) - 'updated_at' j from public.supplier s where account_id = '7a0c1000-0000-4000-8000-0000000000a0'
  union all select 'k', id::text, to_jsonb(k) from public.company_account_link k where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' union all select 'c', id::text, to_jsonb(c) - 'updated_at' from public.company_account c where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
  union all select 'v', id::text, jsonb_build_object('s', supplier_id, 'r', reading) from public.supplier_invoice where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4';
\i supabase/migrations/20261225T0410_7y1o50_noc1_fichas_qbo.sql
\i supabase/migrations/20261225T0410_7y1o50_noc1_fichas_qbo.sql
set constraints all immediate;
do $$
declare q constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4'; n int;
begin
  if (select legal_name from public.supplier where id = '46712468-9f72-4f1d-bb15-dacf09f35751') <> 'Despacho Inventado, S.L.' then raise exception 'PRUEBA NOC1 · 5 · la razón social del despacho sigue mal.'; end if;
  if (select string_agg(a.code || ' ' || k.role, ',' order by a.code) from public.company_account_link k join public.company_account a on a.id = k.company_account_id where k.company_id = q and k.entity_id = '519d7921-1281-4929-9ec5-ac840c3eddd2') is distinct from '40000022 principal,62900000 gasto' then
    raise exception 'PRUEBA NOC1 · 5 · la subcuenta de la tienda no está en su ficha.'; end if;
  select count(*) into n from public.company_account_link k join public.company_account a on a.id = k.company_account_id where k.company_id = q and k.role = 'gasto' and a.code in ('62900015', '62900016');
  if n <> 5 then raise exception 'PRUEBA NOC1 · 5 · debían quedar 5 con su cuenta de gasto, y hay %.', n; end if;
  select count(distinct k.entity_id) into n from public.company_account_link k join public.company_account a on a.id = k.company_account_id where k.company_id = q and k.role = 'principal' and a.code like '4100%' and k.entity_id in ('cd2ed33c-1aec-4668-a51c-75f616340523', '92fe5bb5-baaa-42b2-a1b2-fdf8582d9a42');
  if n <> 2 then raise exception 'PRUEBA NOC1 · 5 · las dos sin subcuenta no la tienen: %.', n; end if;
  if (select supplier_id from public.supplier_invoice where id = '9fff8cf2-6c63-4c5c-8c25-2989cb89c658') is not null
     or (public._conta_no_es_compra('9fff8cf2-6c63-4c5c-8c25-2989cb89c658') ->> 'motivo') not like 'Falta la factura%LNPP0007817%' then raise exception 'PRUEBA NOC1 · 5 · el adeudo no pide su factura: %', public._conta_no_es_compra('9fff8cf2-6c63-4c5c-8c25-2989cb89c658'); end if;
  if public._conta_no_es_compra('18a29be7-ed1f-4c5d-8660-5ddbe48343ba') ->> 'clase' <> 'nomina' then raise exception 'PRUEBA NOC1 · 5 · el pago de la nómina.'; end if;
  -- La que ya no es por el importe medido se deja.
  if public._conta_no_es_compra('a7d548f7-02d8-416d-96af-5b8625c80b0f') is not null then raise exception 'PRUEBA NOC1 · 5 · ha tocado una con otro importe.'; end if;
  raise notice 'PRUEBA NOC1 · 5: las fichas de QBO, en su sitio, y pasada dos veces no cambia nada más.';
end $$;

-- 6 · Las vueltas atrás.
\i supabase/vuelta-atras/20261225T0410_7y1o50_noc1_fichas_qbo.down.sql
do $$
declare n int;
begin
  with hoy as (select 's' t, id::text id, to_jsonb(s) - 'updated_at' j from public.supplier s where account_id = '7a0c1000-0000-4000-8000-0000000000a0'
    union all select 'k', id::text, to_jsonb(k) from public.company_account_link k where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' union all select 'c', id::text, to_jsonb(c) - 'updated_at' from public.company_account c where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
    union all select 'v', id::text, jsonb_build_object('s', supplier_id, 'r', reading) from public.supplier_invoice where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4')
  select count(*) into n from hoy h full join _fichas f on f.t = h.t and f.id = h.id where h.j is distinct from f.j;
  if n <> 0 then raise exception 'PRUEBA NOC1 · 6 · la vuelta atrás de las fichas deja % filas distintas.', n; end if;
end $$;
\i supabase/vuelta-atras/20261225T0400_7y1o50_noc1_no_es_compra.down.sql
do $$ begin
  if to_regprocedure('public._conta_no_es_compra(uuid)') is not null or to_regprocedure('public._conta_no_compra_apartar(uuid)') is not null then raise exception 'PRUEBA NOC1 · 6 · quedan las funciones nuevas.'; end if;
  if exists (select 1 from _antes a join pg_proc p on p.pronamespace = 'public'::regnamespace and p.proname = a.proname where p.prosrc like '%NOC1%' or md5(p.prosrc) <> a.h) then raise exception 'PRUEBA NOC1 · 6 · las tres pasadas no son las de antes.'; end if;
  if exists (select 1 from _f f join public.supplier_invoice v on v.id = f.id where v.status = 'descartada') then raise exception 'PRUEBA NOC1 · 6 · quedan apartadas.'; end if;
  raise notice 'PRUEBA NOC1 · 6: las dos vueltas atrás, como estaba.';
end $$;
rollback;
