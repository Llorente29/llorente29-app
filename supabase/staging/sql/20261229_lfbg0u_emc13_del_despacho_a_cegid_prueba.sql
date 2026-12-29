-- supabase/staging/sql/20261229_lfbg0u_emc13_del_despacho_a_cegid_prueba.sql
--
-- EMC13 · Al Cegid de un cliente sociedad suben solo las facturas que le emitió el despacho y Sumied apuntó, si su sociedad está abierta, una vez, y no si pueden estar ya allí.
-- Todo inventado, en ROLLBACK. sin usuario: son funciones solo del servicio (las llama el cron), sin permiso para la app; aquí, sin sesión, como el cron.
begin;
alter table public.customer_invoice disable trigger user;
alter table public.customer_invoice_line disable trigger user;
do $$
declare
  a uuid := gen_random_uuid(); em uuid := gen_random_uuid(); em_party uuid := gen_random_uuid(); c uuid[] := '{}'; p uuid; f uuid[] := '{}'; j uuid[] := '{}'; k int; v uuid; e text; r jsonb; x text; m uuid; n0 int;
  -- 1 y 2, normales · 3, cerrada · 4, ya en Cegid sin entrar · 5, Cegid leído antes de apuntarla · 6, tecleada en Cegid y entrada con otro número · 7, con algo por mirar
  -- 8, con la salida encendida (se enciende después) · 9, un abono
  n constant int := 9; v_iva uuid := (select id from public.tax_rate where code = 'iva_general' and is_system); v_con uuid := (select id from public.connector where code = 'erp10'); cta text; b numeric;
begin
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  if v_con is null then insert into public.connector (code, name) values ('erp10', 'ERP10') returning id into v_con; end if;
  insert into public.accounts (id, name, slug) values (a, 'Despacho inventado', 'emc13-' || left(a::text, 8));
  insert into public.company (id, account_id, legal_name, tax_id, is_active) values (em, a, 'Gestoría Inventada SL', 'B99999997', true);
  insert into public.party (id, account_id, name, tax_id) values (em_party, a, 'Gestoría Inventada SL', 'B99999997');
  insert into public.conta_emisor_a_clientes (company_id, account_id, desde, hasta) values (em, a, '2026-01-01', '2027-12-31');
  for k in 1..n loop
    v := gen_random_uuid(); p := gen_random_uuid(); c := c || v; f := f || gen_random_uuid(); b := case when k = 9 then -20 else 100 end;
    insert into public.company (id, account_id, legal_name, tax_id, is_active) values (v, a, 'Sociedad Inventada ' || k, 'B000001' || lpad(k::text, 2, '0'), true);
    insert into public.party (id, account_id, name) values (p, a, 'Sociedad Inventada ' || k);
    insert into public.conta_despacho_empresa (account_id, codigo, origen, company_id, party_id) values (a, '92' || lpad(k::text, 2, '0'), 'sumied', v, p);
    insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on) select a, v, '2026', '2026-01-01', '2026-12-31' where not exists (select 1 from public.fiscal_year y where y.company_id = v and '2026-12-01' between y.starts_on and y.ends_on);
    foreach cta in array array['41000002', '41000003', '47200021', '62300000', '57200001'] loop
      insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source, status)
      select a, v, 'pymes', cta, case when cta ~ '^4[01]' then left(cta, 4) else left(cta, 3) end, 'Cuenta inventada ' || cta, 'own', 'manual', 'activa' where not exists (select 1 from public.company_account y where y.company_id = v and y.code = cta);
    end loop;
    insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source)
    select a, v, y.id, 'tax_rate', v_iva::text, 'soportado', 'manual' from public.company_account y where y.company_id = v and y.code = '47200021' on conflict do nothing;
    insert into public.conta_erp10_traida_sola (company_id, account_id, encendida, ultima_bien_en) values (v, a, true, now());
    insert into public.conta_erp10_salida_empresa (company_id, account_id, codigo_erp10, largo_subcuenta, encendida, desde) values (v, a, '92' || lpad(k::text, 2, '0'), 8, false, '2026-10-01');
    insert into public.account_connector (account_id, connector_id, scope, company_id, external_account_id, status) values (a, v_con, 'company', v, '92' || lpad(k::text, 2, '0'), 'connected');
    insert into public.customer_invoice (id, account_id, company_id, party_id, status, series_code, fiscal_year, number, number_text, issue_date, customer, base, tax, withholding_amount, total, pdf_path, pdf_sha256, pdf_bytes, updated_at, doc_type, corrects_id, correction_kind)
    values (f[k], a, em, p, 'emitida', '1', 2026, 9200 + k, '2026/1/' || (9200 + k), '2026-12-04', jsonb_build_object('nombre', 'Sociedad Inventada ' || k, 'nif', 'B000001' || lpad(k::text, 2, '0')), b, b * 0.21, 0, b * 1.21,
            a || '/ventas/y' || k || '.pdf', repeat(md5(k::text), 2), 10, now() - interval '1 hour', case when b < 0 then 'rectificativa' else 'factura' end, case when b < 0 then f[1] end, case when b < 0 then 'importes' end);
    insert into public.customer_invoice_line (account_id, company_id, invoice_id, position, concept, quantity, unit_price, tax_rate_id, tax_pct, revenue_account_id, amount, tax_amount)
    values (a, em, f[k], 1, 'Gestoría inventada', 1, b, v_iva, 21, (select id from public.company_account limit 1), b, b * 0.21);
    e := public.conta_emitida_a_cliente_apuntar(f[k], v, a || '/del-despacho/' || v || '/' || f[k] || '.pdf', 10);
    if e <> 'nueva' then raise exception 'EMC13 · 0: la % no ha entrado (%)', k, e; end if;
  end loop;
  set constraints all immediate;
  r := public.conta_del_despacho_apuntar_todas(200);
  if (r->>'apuntadas')::int <> n then raise exception 'EMC13 · 0: apuntadas %', r; end if;
  -- Un gasto cualquiera de la 1, apuntado en Sumied: nunca sube por aquí.
  r := public._journal_entry_proponer(c[1], jsonb_build_object('series', 1, 'fecha', '2026-12-09', 'concepto', 'OTRO GASTO', 'source_type', 'manual', 'confianza', 'seguro', 'porque', 'inventado'),
    '[{"cuenta":"62300000","debe":7,"haber":0,"comun":true},{"cuenta":"57200001","debe":0,"haber":7,"comun":true}]'::jsonb, null, 'Prueba', null);
  perform public._journal_entry_validar((r->>'id')::uuid, 'Prueba'); m := (r->>'id')::uuid;
  select array_agg(s.journal_entry_id order by array_position(c, s.company_id)) into j from public.supplier_invoice s where s.company_id = any (c);
  r := public._journal_entry_proponer(c[2], jsonb_build_object('series', 1, 'fecha', '2026-12-09', 'concepto', 'OTRO GASTO', 'source_type', 'manual', 'confianza', 'seguro', 'porque', 'inventado'),
    '[{"cuenta":"62300000","debe":7,"haber":0,"comun":true},{"cuenta":"57200001","debe":0,"haber":7,"comun":true}]'::jsonb, null, 'Prueba', null);
  update public.supplier_invoice_auto set at = now() - interval '10 minutes' where company_id = any (c);

  -- Desde aquí, como el cron: sin sesión.
  perform set_config('request.jwt.claims', '', true);
  -- 1 · Recién aplicada no sube nada, y la salida contesta que está apagada.
  if exists (select 1 from public.conta_del_despacho_cegid_cola(50) q where q.company_id = any (c)) then raise exception 'EMC13 · 1: sube sin abrir'; end if;
  begin perform public.conta_erp10_por_salir(c[1], '2026-12-01'); raise exception 'EMC13 · 1: contesta cerrada';
  exception when check_violation then null; end;
  -- 2 · Primero, una. Sin su PDF, que llega unos minutos después de apuntarla, espera.
  r := public.conta_del_despacho_cegid_abrir('Sí inventado', array['9201']);
  if exists (select 1 from public.conta_del_despacho_cegid_cola(50) q where q.company_id = any (c)) then raise exception 'EMC13 · 2: sube sin su PDF'; end if;
  insert into public.journal_entry_document (account_id, company_id, entry_id, kind, storage_path, file_name, sha256, size_bytes)
  select a, c[i], j[i], 'factura_recibida', a || '/' || c[i] || '/z' || i || '.pdf', 'z.pdf', repeat(md5(i::text), 2), 10 from generate_series(1, n) i;
  if (r->>'abiertas')::int <> 1 or (select array_agg(q.entry_id) from public.conta_del_despacho_cegid_cola(50) q where q.company_id = any (c)) is distinct from array[j[1]] then raise exception 'EMC13 · 2: la primera (%)', r; end if;
  begin perform public.conta_del_despacho_cegid_abrir('Sí inventado', array['9999']); raise exception 'EMC13 · 2: un código que no está';
  exception when no_data_found then null; end;
  -- Lo que sale de su mes es su factura y nada más, con sus cuentas, su tercero y su PDF. El otro gasto, no.
  r := public.conta_erp10_por_salir(c[1], '2026-12-01');
  if jsonb_array_length(r->'partidas') <> 1 or r->'partidas'->0->>'entry_id' <> j[1]::text or not (r->'partidas'->0->>'sale')::boolean or r->'partidas'->0->>'clase' <> 'recibida' then raise exception 'EMC13 · 2: por salir %', r; end if;
  r := public.conta_erp10_recibidas_por_salir(c[1], '2026-12-01');
  if jsonb_array_length(r->'recibidas') <> 1 or r->'recibidas'->0->'factura'->>'numero' <> '2026/1/9201' or r->'recibidas'->0->'proveedor'->>'nif' <> 'B99999997' or not (r->'recibidas'->0->>'tienePdf')::boolean
     or jsonb_array_length(public.conta_erp10_asientos_por_salir(c[1], '2026-12-01')->'asientos') <> 0 then raise exception 'EMC13 · 2: la recibida %', r; end if;
  -- 3 · Y luego todas las que tienen alguna, menos las que pueden estar ya, no se han leído o esperan a una persona.
  insert into public.conta_erp10_traida_sola_doc (company_id, account_id, clave, numero, estado, que, factura, tercero, importe, fecha) values (c[4], a, '2026|2|77', '2/77', 'espera', 'recibida', '9204', 'GESTORIA INVENTADA SL', 121, '2026-12-09');
  update public.conta_erp10_traida_sola set ultima_bien_en = now() - interval '20 minutes' where company_id = c[5];
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  r := public._journal_entry_proponer(c[6], jsonb_build_object('series', 1, 'fecha', '2026-12-06', 'concepto', 'GESTORIA DICIEMBRE', 'source_type', 'manual', 'confianza', 'seguro', 'porque', 'inventado'),
    jsonb_build_array(jsonb_build_object('cuenta', '62300000', 'debe', 121, 'haber', 0, 'comun', true), jsonb_build_object('cuenta', '41000003', 'debe', 0, 'haber', 121, 'comun', true, 'tercero_id', em_party)), null, 'Prueba', null);
  perform public._journal_entry_validar((r->>'id')::uuid, 'Prueba');
  perform set_config('request.jwt.claims', '', true);
  insert into public.conta_erp10_envio (account_id, company_id, entry_id, clase, estado, erp10_ejercicio, erp10_serie, erp10_documento, por_mirar) values (a, c[7], (select id from public.journal_entry where company_id = c[7] limit 1), 'recibida', 'en_erp10', '2026', '2', 5, 'El asiento no es el suyo');
  perform public.conta_del_despacho_cegid_abrir('Sí inventado');
  if (select count(*) from public.conta_del_despacho_cegid d where d.company_id = any (c)) <> n then raise exception 'EMC13 · 3: las abiertas'; end if;
  update public.conta_del_despacho_cegid set abierta = false where company_id = c[3];
  update public.conta_erp10_salida_empresa set encendida = true where company_id = c[8];
  select array_agg(array_position(c, q.company_id) order by array_position(c, q.company_id))::text into x from public.conta_del_despacho_cegid_cola(50) q where q.company_id = any (c);
  if x is distinct from '{1,2,9}' then raise exception 'EMC13 · 3: suben % y son 1, 2 y 9', x; end if;
  foreach k in array array[4, 5, 6] loop
    select public._conta_del_despacho_ya_en_cegid(s.id) into x from public.supplier_invoice s where s.company_id = c[k];
    if x not like (case k when 4 then 'Puede estar ya en el Cegid%' when 5 then 'Espera a que se lea%' else 'Puede estar ya en sus libros%' end) then raise exception 'EMC13 · 3: la % dice «%»', k, x; end if;
  end loop;
  if (select count(*) from public.conta_del_despacho_cegid_pendientes() q where q.codigo in ('9201', '9202', '9204', '9205', '9206', '9207', '9209') and q.porque is not null) <> 7
     or not exists (select 1 from public.conta_del_despacho_cegid_pendientes() q where q.codigo = '9204' and q.porque like 'Puede estar ya en el Cegid%') then raise exception 'EMC13 · 3: lo pendiente, con su porqué'; end if;
  -- La que Cegid no quiso y entretanto está allí con otro número, no se reintenta; la que se cortó al pedirla vuelve, para buscarla y terminarla.
  insert into public.conta_erp10_envio (account_id, company_id, entry_id, clase, estado, intentos, motivo, alta_pedida_en, cambiado_en) values (a, c[4], j[4], 'recibida', 'no_pudo', 1, 'inventado', null, now() - interval '6 minutes');
  if exists (select 1 from public.conta_del_despacho_cegid_cola(50) q where q.company_id = c[4]) then raise exception 'EMC13 · 3: la tecleada con otro número'; end if;
  update public.conta_erp10_envio set alta_pedida_en = now() - interval '9 minutes' where entry_id = j[4];
  if not exists (select 1 from public.conta_del_despacho_cegid_cola(50) q where q.company_id = c[4]) then raise exception 'EMC13 · 3: la que se cortó'; end if;
  update public.conta_erp10_envio set alta_pedida_en = null where entry_id = j[4]; update public.conta_erp10_traida_sola_doc set estado = 'resuelto' where company_id = c[4];
  -- Parada a los tres intentos; se suelta al arreglarla.
  update public.conta_erp10_envio set intentos = 3 where entry_id = j[4];
  if exists (select 1 from public.conta_del_despacho_cegid_cola(50) q where q.company_id = c[4]) or public.conta_del_despacho_cegid_reintentar('9204') <> 1 then raise exception 'EMC13 · 3: la parada'; end if;
  if not exists (select 1 from public.conta_del_despacho_cegid_cola(50) q where q.company_id = c[4]) then raise exception 'EMC13 · 3: no se suelta'; end if;
  -- La que se quedó entrando: no la suelta quien no ha mirado en Cegid; al mirarla, vuelve como nueva y se comprueba entera.
  update public.conta_erp10_envio set estado = 'enviando', alta_pedida_en = now() - interval '1 hour', cambiado_en = now() - interval '1 hour' where entry_id = j[4];
  if public.conta_del_despacho_cegid_reintentar('9204') <> 0 or public.conta_del_despacho_cegid_reintentar('9204', true) <> 1 then raise exception 'EMC13 · 3: suelta la abandonada'; end if;
  if not exists (select 1 from public.conta_erp10_envio v where v.entry_id = j[4] and v.estado = 'no_pudo' and v.alta_pedida_en is null) then raise exception 'EMC13 · 3: la abandonada'; end if;
  -- La que una persona dijo que metió a mano, no sale.
  insert into public.conta_erp10_a_mano (account_id, company_id, entry_id, metida_por_nombre) values (a, c[2], j[2], 'Prueba');
  if exists (select 1 from public.conta_del_despacho_cegid_cola(50) q where q.company_id = c[2]) or jsonb_array_length(public.conta_erp10_por_salir(c[2], '2026-12-01')->'partidas') <> 0 then raise exception 'EMC13 · 3: metida a mano'; end if;
  delete from public.conta_erp10_a_mano where entry_id = j[2];
  -- Mientras otra de la misma sociedad está entrando, espera.
  insert into public.conta_erp10_envio (account_id, company_id, entry_id, clase, estado) values (a, c[2], (select e2.id from public.journal_entry e2 where e2.company_id = c[2] and e2.id <> j[2] limit 1), 'recibida', 'enviando');
  if exists (select 1 from public.conta_del_despacho_cegid_cola(50) q where q.company_id = c[2]) then raise exception 'EMC13 · 3: dos a la vez'; end if;
  if not exists (select 1 from public.conta_del_despacho_cegid_pendientes() q where q.codigo = '9202' and q.porque like 'Espera a otra de la sociedad (enviando%') then raise exception 'EMC13 · 3: lo que espera, sin decirlo'; end if;
  -- La que se cortó al pedirla también frena; la que entró y ya consta apuntada, aunque su envío no lo diga, no.
  update public.conta_erp10_envio set estado = 'no_pudo', alta_pedida_en = now() where company_id = c[2];
  if exists (select 1 from public.conta_del_despacho_cegid_cola(50) q where q.company_id = c[2]) then raise exception 'EMC13 · 3: una cortada no frena'; end if;
  delete from public.conta_erp10_envio where company_id = c[2];
  -- Con la salida encendida contesta como siempre: todo lo suyo.
  if jsonb_array_length(public.conta_erp10_por_salir(c[8], '2026-12-01')->'partidas') <> 1 then raise exception 'EMC13 · 3: la de siempre'; end if;
  -- 4 · Entra y se apunta: no vuelve a salir. Sin su PDF, a la media hora se repone.
  r := public.conta_erp10_envio_tomar(c[1], j[1], 'recibida', 'Prueba');
  if not (r->>'tomado')::boolean or exists (select 1 from public.conta_del_despacho_cegid_cola(50) q where q.entry_id = j[1]) then raise exception 'EMC13 · 4: tomada y sigue en la cola'; end if;
  update public.conta_erp10_envio set estado = 'en_erp10', erp10_ejercicio = '2026', erp10_serie = '2', erp10_documento = 41, pdf = 'fallo', como = 'sola', cambiado_en = now() - interval '40 minutes' where entry_id = j[1];
  if not exists (select 1 from public.conta_del_despacho_cegid_cola(50) q where q.entry_id = j[1]) then raise exception 'EMC13 · 4: la que se cortó antes de apuntarse'; end if;
  r := public.conta_erp10_lote_apuntar(p_company => c[1], p_mes => '2026-12-01', p_partidas => jsonb_build_array(jsonb_build_object('entry_id', j[1], 'clase', 'recibida', 'huella', 'x')), p_quien_nombre => 'Prueba', p_ficheros => '[{"nombre":"ERP10 (salida sola)","filas":1,"huella":"x"}]'::jsonb);
  if exists (select 1 from public._conta_del_despacho_cegid_frenan(c[1])) then raise exception 'EMC13 · 4: apuntada y sin lote, frena'; end if;
  update public.conta_erp10_envio set lote_id = (r->>'lote')::uuid where entry_id = j[1];
  if exists (select 1 from public.conta_del_despacho_cegid_cola(50) q where q.entry_id = j[1]) or (select count(*) from public.conta_del_despacho_cegid_pdf(5) q where q.company_id = c[1] and q.documento = 41 and q.numero = '2026/1/9201' and q.ruta is not null) <> 1 then
    raise exception 'EMC13 · 4: apuntada'; end if;
  -- Lo que subió, al leerlo en Cegid, ya está: no entra otra vez.
  if not public._conta_erp10_traida_sola_esta(c[1], '2026|2|41') then raise exception 'EMC13 · 4: la traída no la reconoce'; end if;
  -- 5 · Parar, para. Y la que se apunte después de abrir espera a que se abra otra vez.
  update public.supplier_invoice_auto set at = now() + interval '1 minute' where company_id = c[2];
  if exists (select 1 from public.conta_del_despacho_cegid_cola(50) q where q.company_id = c[2]) then raise exception 'EMC13 · 5: una posterior al sí'; end if;
  if public.conta_del_despacho_cegid_parar() < 1 then raise exception 'EMC13 · 5: no hay qué parar'; end if;
  if exists (select 1 from public.conta_del_despacho_cegid_cola(50) q where q.company_id = any (c)) then raise exception 'EMC13 · 5: no para'; end if;
  perform public.conta_del_despacho_cegid_despertar();
  if exists (select 1 from unnest(array['public._conta_del_despacho_sube(uuid,uuid)', 'public._conta_del_despacho_ya_en_cegid(uuid)', 'public._conta_del_despacho_cegid_faltan()', 'public._conta_del_despacho_cegid_frenan(uuid)', 'public.conta_del_despacho_cegid_pendientes()', 'public.conta_del_despacho_cegid_reintentar(text,boolean)', 'public.conta_del_despacho_cegid_cola(integer)', 'public.conta_del_despacho_cegid_pdf(integer)',
                                        'public.conta_del_despacho_cegid_abrir(text,text[],timestamptz)', 'public.conta_del_despacho_cegid_parar(text[])', 'public.conta_del_despacho_cegid_despertar()']) g
              where has_function_privilege('authenticated', g, 'execute') or has_function_privilege('anon', g, 'execute')) or has_table_privilege('authenticated', 'public.conta_del_despacho_cegid', 'select') then raise exception 'EMC13 · 6: la app llega'; end if;
  raise notice 'PRUEBA emc13: bien.';
end $$;

-- Y la vuelta atrás no deja nada.
\i supabase/vuelta-atras/20261229T0800_lfbg0u_emc13_del_despacho_a_cegid.down.sql
do $$ begin
  if to_regclass('public.conta_del_despacho_cegid') is not null or to_regprocedure('public.conta_del_despacho_cegid_cola(integer)') is not null
     or pg_get_functiondef('public.conta_erp10_por_salir(uuid,date)'::regprocedure) like '%EMC13%' then raise exception 'EMC13: la vuelta atrás deja algo.'; end if;
end $$;
rollback;
