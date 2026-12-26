-- supabase/staging/sql/20261226_bfr33i_iva1_frenar_y_preguntar_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261226T1200 (IVA1 · el motivo de la espera y el IVA dudoso, preguntado) y de su vuelta atrás. En una transacción con ROLLBACK. Todo inventado.
--   1 · Qué pregunta y qué no, por las líneas, el proveedor y la cuenta. 2 · Solo frena a la que iba a salir sola. 3 · El motivo, mirado ahora, y el interruptor.
--   4 · Contestar «sí» y «no», y lo que ya no se puede contestar. 5 · La pasada entera, contabilizando. 6 · Permisos. 7 · Vuelta atrás.
-- usuario: una dueña de la cuenta inventada, por sus claims; otra persona, de fuera, para los permisos.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA IVA1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
\i supabase/migrations/20261226T1200_bfr33i_iva1_frenar_y_preguntar.sql
\i supabase/migrations/20261226T1200_bfr33i_iva1_frenar_y_preguntar.sql
set local session_replication_role = replica;

create temp table _f (k text primary key, id uuid);
create temp table _s (k text primary key, id uuid);
do $$
declare a constant uuid := '1fa10000-0000-4000-8000-0000000000a0'; e constant uuid := '1fa10000-0000-4000-8000-0000000000c0'; u constant uuid := '1fa10000-0000-4000-8000-0000000000e0';
  r record; s uuid; ca uuid; cg uuid; t uuid; c4 uuid; n int := 0;
begin
  insert into public.accounts (id, name, slug) values (a, 'Gestoría de Prueba IVA1', 'prueba-iva1');
  insert into auth.users (id, email) values (u, 'duena@prueba-iva1.example');
  insert into public.user_profiles (user_id, account_id, role, active, display_name) values (u, a, 'admin', true, 'Dueña de prueba');
  insert into public.company (id, account_id, legal_name, tax_id) values (e, a, 'Sociedad inventada, S.L.', 'B00000034');
  insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on) values (a, e, '2026', '2026-01-01', '2026-12-31');
  insert into public.company_purchase_setting (account_id, company_id, receives_goods, post_safe_invoices) values (a, e, false, true);
  for r in select * from (values (10), (21)) x(p) loop
    c4 := gen_random_uuid();
    select id into t from public.tax_rate x where x.tax_system = 'iva' and x.code like 'iva\_%' and x.rate = r.p and x.valid_to is null and x.is_system limit 1;
    insert into public.company_account (id, account_id, company_id, plan, code, template_code, name, kind, source) values (c4, a, e, 'general', '472000' || r.p, '472', 'IVA soportado', 'own', 'manual');
    insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source) values (a, e, c4, 'tax_rate', t::text, 'soportado', 'manual');
  end loop;
  for r in select * from (values
      ('NORMAL', 'Papelería inventada', '62900001', 'Material de oficina', false), ('MESON', 'Restaurante El Ejemplo', '62900002', 'Otros gastos', false),
      ('COMIDAS', 'Casa Inventada', '62900003', 'Comidas de trabajo', false), ('GENERO', 'Bodega inventada', '60000001', 'Compras de mercaderías', false),
      ('REPARTE', 'Vinos de Prueba', '62900004', 'Varios', true), ('SIN_GASTO', 'Tienda inventada', null, null, false)) x(k, nombre, cuenta, cn, entrega) loop
    n := n + 1; s := gen_random_uuid(); ca := gen_random_uuid(); insert into _s values (r.k, s);
    insert into public.supplier (id, account_id, name, tax_id, country_code, tax_id_type, delivers_goods) values (s, a, r.nombre, 'B0000001' || n, 'ES', 'nif_es', r.entrega);
    insert into public.company_account (id, account_id, company_id, plan, code, template_code, name, kind, source) values (ca, a, e, 'general', '4000000' || n, '400', r.nombre, 'own', 'manual');
    insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source) values (a, e, ca, 'supplier', s::text, 'principal', 'manual');
    if r.cuenta is not null then
      cg := gen_random_uuid();
      insert into public.company_account (id, account_id, company_id, plan, code, template_code, name, kind, source) values (cg, a, e, 'general', r.cuenta, left(r.cuenta, 3), r.cn, 'own', 'manual');
      insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source) values (a, e, cg, 'supplier', s::text, 'gasto', 'manual');
    end if;
  end loop;
end $$;

create function pg_temp.pon(k text, prov text, linea text, p_iva numeric default 21, conf text default 'seguro') returns void language plpgsql as $$
declare a constant uuid := '1fa10000-0000-4000-8000-0000000000a0'; e constant uuid := '1fa10000-0000-4000-8000-0000000000c0'; i uuid := gen_random_uuid(); g uuid := gen_random_uuid(); s uuid;
begin
  select id into s from _s where _s.k = prov;
  insert into public.goods_receipt_ai_session (id, account_id, parsed_result) values (g, a, jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('raw_text', linea))));
  insert into public.supplier_invoice (id, account_id, company_id, supplier_id, invoice_number, invoice_date, doc_kind, tax_base_total, tax_total, grand_total, status, source, reading_confidence, ai_session_id, reading)
  values (i, a, e, s, 'IV-' || k, date '2026-12-10', 'invoice', 100, p_iva, 100 + p_iva, 'en_revision', 'ocr', conf, g, jsonb_build_object('confianza', conf, 'factura', jsonb_build_object(
    'proveedor', jsonb_build_object('nif', (select tax_id from public.supplier where id = s)), 'destinatario', jsonb_build_object('nif', 'B00000034', 'nombre', 'Sociedad inventada, S.L.'))));
  insert into public.supplier_invoice_tax (account_id, supplier_invoice_id, vat_pct, base, vat_amount) values (a, i, p_iva, 100, p_iva);
  insert into _f values (k, i);
end $$;
select pg_temp.pon('PAPEL', 'NORMAL', 'Folios A4 y carpetas');
select pg_temp.pon('ESTUCHE', 'NORMAL', 'ESTUCHE DE REGALO Nº2 2026');
select pg_temp.pon('CESTA', 'NORMAL', 'Cestas de Navidad');
select pg_temp.pon('VINO', 'NORMAL', 'Vino tinto, caja de 6');
select pg_temp.pon('TEATRO', 'NORMAL', 'Entradas de teatro');
select pg_temp.pon('RELOJ', 'NORMAL', 'Relojería y grabado');
select pg_temp.pon('MESON', 'MESON', 'Consumición');
select pg_temp.pon('COMIDAS', 'COMIDAS', 'Varios');
select pg_temp.pon('MENU', 'NORMAL', 'Menú del día');
select pg_temp.pon('GENERO', 'GENERO', 'Vino tinto, caja de 6');
select pg_temp.pon('REPARTE', 'REPARTE', 'Vino tinto, caja de 6');
select pg_temp.pon('PARECIDAS', 'NORMAL', 'Vinilo decorativo, pintura cenagosa y mesones');
select pg_temp.pon('SIN_IVA', 'NORMAL', 'Tarjeta regalo', 0);
select pg_temp.pon('SIN_GASTO', 'SIN_GASTO', 'Caja de regalo');
select pg_temp.pon('DUDA', 'NORMAL', 'Obsequio', 21, 'duda');

create function pg_temp.f(p_k text) returns uuid language sql as $$ select id from _f where k = p_k $$;
create function pg_temp.soy(p uuid) returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', p)::text, true), set_config('request.jwt.claim.sub', p::text, true) $$;
select pg_temp.soy('1fa10000-0000-4000-8000-0000000000e0');
do $$
declare r record; j jsonb; t text;
begin
  for r in select * from (values ('PAPEL', null), ('ESTUCHE', 'regalo'), ('CESTA', 'regalo'), ('VINO', 'comida'), ('TEATRO', 'espectaculo'), ('RELOJ', 'joya'), ('MESON', 'restaurante'),
      ('COMIDAS', 'restaurante'), ('MENU', 'restaurante'), ('GENERO', null), ('REPARTE', null), ('PARECIDAS', null), ('SIN_IVA', null), ('SIN_GASTO', 'regalo'), ('DUDA', 'regalo')) v(k, debe) loop
    t := public._conta_iva_dudoso(pg_temp.f(r.k)) ->> 'clase';
    if t is distinct from r.debe then raise exception 'PRUEBA IVA1 · 1: % sale «%», y debía «%»', r.k, t, r.debe; end if;
  end loop;
  raise notice 'PRUEBA IVA1 · 1: 10 preguntan, cada una por lo suyo; 5 no (corriente, género, mercancía, palabras parecidas y sin IVA).';

  j := public.conta_factura_espera(pg_temp.f('PAPEL'));
  if not (j ->> 'segura')::boolean or j ->> 'motivo' is not null or j -> 'iva' <> 'null'::jsonb then raise exception 'PRUEBA IVA1 · 2: la corriente no sale segura: %', j; end if;
  j := public.conta_factura_espera(pg_temp.f('ESTUCHE'));
  if (j ->> 'segura')::boolean or j ->> 'motivo' not like 'Falta decir si su IVA se deduce: parece un regalo%' or j -> 'iva' ->> 'clase' <> 'regalo' then raise exception 'PRUEBA IVA1 · 2: el regalo: %', j; end if;
  -- La que ya esperaba por otra cosa la sigue diciendo, y la pregunta va al lado.
  j := public.conta_factura_espera(pg_temp.f('SIN_GASTO'));
  if j ->> 'motivo' <> 'Falta la cuenta de gasto en la ficha de Tienda inventada.' or j -> 'iva' ->> 'clase' <> 'regalo' then raise exception 'PRUEBA IVA1 · 2: sin cuenta de gasto: %', j; end if;
  j := public.conta_factura_espera(pg_temp.f('DUDA'));
  if j ->> 'motivo' not like 'La lectura dudó%' then raise exception 'PRUEBA IVA1 · 2: la lectura dudosa: %', j; end if;
  if public._conta_iva_dudoso_frena(pg_temp.f('CESTA'), '{"segura": true, "grupo": "01"}') ->> 'segura' <> 'true' or public._conta_iva_dudoso_frena(pg_temp.f('CESTA'), '{"segura": true, "ticket": true, "grupo": "27"}') ->> 'segura' <> 'true'
     or public._conta_iva_dudoso_frena(pg_temp.f('CESTA'), '{"segura": true, "grupo": "27"}') ->> 'segura' <> 'false' then raise exception 'PRUEBA IVA1 · 2: el autónomo: consumos, ticket u otros gastos.'; end if;
  raise notice 'PRUEBA IVA1 · 2: solo frena a la que iba a salir sola; la que ya esperaba dice lo suyo.';

  update public.company_purchase_setting set post_safe_invoices = false where company_id = '1fa10000-0000-4000-8000-0000000000c0';
  if (public.conta_factura_espera(pg_temp.f('PAPEL')) ->> 'solas')::boolean then raise exception 'PRUEBA IVA1 · 3: apagado, y dice que se apunta sola.'; end if;
  update public.company_purchase_setting set post_safe_invoices = true where company_id = '1fa10000-0000-4000-8000-0000000000c0';
  j := public.conta_iva_dudoso_de('1fa10000-0000-4000-8000-0000000000c0', array(select id from _f));
  if (select count(*) from jsonb_object_keys(j)) <> 10 then raise exception 'PRUEBA IVA1 · 3: en la lista debían ser 10: %', j; end if;
  raise notice 'PRUEBA IVA1 · 3: el interruptor se dice y la lista trae las 10.';

  j := public.conta_iva_dudoso_responder(pg_temp.f('MESON'), true, 'Persona de prueba');
  if public._conta_iva_dudoso(pg_temp.f('MESON')) is not null or not (public.conta_factura_espera(pg_temp.f('MESON')) ->> 'segura')::boolean then raise exception 'PRUEBA IVA1 · 4: contestado que sí, y no la suelta: %', j; end if;
  j := public.conta_iva_dudoso_responder(pg_temp.f('ESTUCHE'), false, 'Persona de prueba');
  if not exists (select 1 from public.supplier_invoice where id = pg_temp.f('ESTUCHE') and vat_non_deductible and vat_non_deductible_reason = 'otro' and vat_non_deductible_note = 'es un regalo o un obsequio')
     or j ->> 'texto' not like 'Guardado: su IVA no se deduce%' then raise exception 'PRUEBA IVA1 · 4: contestado que no, y no la marca: %', j; end if;
  begin perform public.conta_iva_dudoso_responder(pg_temp.f('PAPEL'), true, 'x'); raise exception 'SIN FRENO'; exception when others then if sqlerrm not like 'Esta factura no tiene esa pregunta%' then raise; end if; end;
  if (select count(*) from public.supplier_invoice_change where supplier_invoice_id in (pg_temp.f('MESON'), pg_temp.f('ESTUCHE'))) <> 2 then raise exception 'PRUEBA IVA1 · 4: no queda en el historial.'; end if;
  raise notice 'PRUEBA IVA1 · 4: sí la suelta, no la marca, las dos en el historial, y sin pregunta no se contesta.';
end $$;

-- 5 · La pasada: apunta lo contestado y lo corriente, y deja el motivo de lo demás.
set local session_replication_role = origin;
select set_config('request.jwt.claims', '{"role":"service_role"}', true), set_config('request.jwt.claim.sub', '', true);
select public._conta_facturas_apuntar('1fa10000-0000-4000-8000-0000000000c0');
do $$
declare t text;
begin
  select string_agg(f.k || '=' || a.estado, ' ' order by f.k) into t from _f f join public.supplier_invoice_auto a on a.invoice_id = f.id where f.k in ('PAPEL', 'MESON', 'ESTUCHE', 'CESTA', 'COMIDAS');
  if t is distinct from 'CESTA=no COMIDAS=no ESTUCHE=apuntada MESON=apuntada PAPEL=apuntada' then
    raise exception 'PRUEBA IVA1 · 5: la pasada deja: % · %', t, (select string_agg(f.k || ': ' || a.porque, ' | ') from _f f join public.supplier_invoice_auto a on a.invoice_id = f.id where a.estado = 'no'); end if;
  -- El regalo que no se deduce: todo al gasto y nada en la 472. El restaurante contestado que sí: su cuota en la 472.
  if (select sum(l.debit) from public.supplier_invoice_auto a join public.journal_line l on l.entry_id = a.entry_id join public.company_account c on c.id = l.company_account_id where a.invoice_id = pg_temp.f('ESTUCHE') and c.code like '6%') <> 121
     or (select sum(l.debit) from public.supplier_invoice_auto a join public.journal_line l on l.entry_id = a.entry_id join public.company_account c on c.id = l.company_account_id where a.invoice_id = pg_temp.f('MESON') and c.code like '472%') <> 21 then
    raise exception 'PRUEBA IVA1 · 5: el IVA no va donde debe.'; end if;
  raise notice 'PRUEBA IVA1 · 5: la pasada apunta tres (el IVA del regalo, al gasto) y deja preguntando las demás.';
end $$;
select pg_temp.soy('1fa10000-0000-4000-8000-0000000000e0');
do $$ begin
  begin perform public.conta_iva_dudoso_responder(pg_temp.f('MESON'), false, 'x'); raise exception 'SIN FRENO'; exception when others then if sqlerrm not like 'Ya no está por revisar%' then raise; end if; end;
  -- La lista, al día sin esperar a la pasada: al contestar, y al guardar la cuenta del proveedor.
  perform public.conta_iva_dudoso_responder(pg_temp.f('CESTA'), true, 'Persona de prueba');
  if (select porque from public.supplier_invoice_auto where invoice_id = pg_temp.f('CESTA')) not like 'Está todo:%' then raise exception 'PRUEBA IVA1 · 5: contestada, y la lista dice lo de antes.'; end if;
  insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source)
  select a.account_id, a.company_id, a.id, 'supplier', (select id::text from _s where k = 'SIN_GASTO'), 'gasto', 'manual' from public.company_account a where a.company_id = '1fa10000-0000-4000-8000-0000000000c0' and a.code = '62900001';
  if public.conta_proveedor_motivos_al_dia('1fa10000-0000-4000-8000-0000000000c0', (select id from _s where k = 'SIN_GASTO')) <> 1 then raise exception 'PRUEBA IVA1 · 5: debía mirar una factura de ese proveedor.'; end if;
  if (select porque from public.supplier_invoice_auto where invoice_id = pg_temp.f('SIN_GASTO')) not like 'Falta decir si su IVA%' then raise exception 'PRUEBA IVA1 · 5: guardada la cuenta, y la lista dice: %', (select estado || ' · ' || porque from public.supplier_invoice_auto where invoice_id = pg_temp.f('SIN_GASTO')); end if;
  if (public.conta_factura_espera(pg_temp.f('MESON')) ->> 'espera')::boolean then raise exception 'PRUEBA IVA1 · 5: contabilizada, y dice que espera.'; end if;
end $$;

-- 5b · Como usuario de verdad (con su papel y su RLS): lee por qué espera, la lista y contesta.
grant select on _f to authenticated;
set local role authenticated;
do $$ declare v_id uuid := (select id from _f where k = 'COMIDAS'); begin
  if public.conta_factura_espera(v_id) -> 'iva' ->> 'clase' <> 'restaurante' or not public.conta_iva_dudoso_de('1fa10000-0000-4000-8000-0000000000c0', array[v_id]) ? v_id::text then raise exception 'PRUEBA IVA1 · 5b: con su papel no la lee.'; end if;
  perform public.conta_iva_dudoso_responder(v_id, true, 'Persona de prueba');
  if (select count(*) from public.conta_iva_respuesta where invoice_id = v_id) <> 1 then raise exception 'PRUEBA IVA1 · 5b: contesta y no ve su respuesta.'; end if;
  raise notice 'PRUEBA IVA1 · 5b: con el papel de usuario, lee y contesta.';
end $$;
reset role;

-- 6 · Permisos: otra persona no ve ni contesta.
select pg_temp.soy('1fa10000-0000-4000-8000-0000000000ff');
do $$ begin
  begin perform public.conta_factura_espera(pg_temp.f('COMIDAS')); raise exception 'SIN FRENO'; exception when others then if sqlerrm not like 'Esa factura no es de tu cuenta%' then raise; end if; end;
  begin perform public.conta_iva_dudoso_responder(pg_temp.f('COMIDAS'), true, 'x'); raise exception 'SIN FRENO'; exception when others then if sqlerrm not like 'Esa factura no es de tu cuenta%' then raise; end if; end;
  begin perform public.conta_iva_dudoso_de('1fa10000-0000-4000-8000-0000000000c0', array[pg_temp.f('COMIDAS')]); raise exception 'SIN FRENO'; exception when others then if sqlerrm not like 'Esa empresa no es tuya%' then raise; end if; end;
  if has_function_privilege('anon', 'public.conta_iva_dudoso_responder(uuid,boolean,text)', 'execute') or has_function_privilege('authenticated', 'public._conta_iva_dudoso(uuid)', 'execute')
     or has_table_privilege('authenticated', 'public.conta_iva_respuesta', 'insert') or has_table_privilege('anon', 'public.conta_iva_respuesta', 'select') then raise exception 'PRUEBA IVA1 · 6: permisos de más.'; end if;
  raise notice 'PRUEBA IVA1 · 6: de fuera, ni ver ni contestar.';
end $$;

\i supabase/vuelta-atras/20261226T1200_bfr33i_iva1_frenar_y_preguntar.down.sql
do $$ begin
  if to_regclass('public.conta_iva_respuesta') is not null or to_regprocedure('public.conta_factura_espera(uuid)') is not null
     or position('IVA1' in pg_get_functiondef('public._conta_factura_apuntar(uuid)'::regprocedure)) > 0 or position('IVA1' in pg_get_functiondef('public._conta_estimacion_recibidas_solas(uuid)'::regprocedure)) > 0 then
    raise exception 'PRUEBA IVA1 · 7: queda algo.'; end if;
  raise notice 'PRUEBA IVA1 · 7: vuelta atrás, como estaba.';
end $$;
rollback;
