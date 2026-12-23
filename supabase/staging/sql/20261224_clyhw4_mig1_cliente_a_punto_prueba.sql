-- MIG1 · Cada empresa que entra desde ERP10, a punto. Todo inventado, en ROLLBACK.
do $$
declare
  a uuid := gen_random_uuid(); c uuid[] := array[gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid()]; p uuid[] := array[gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid()];
  s uuid := gen_random_uuid(); f uuid[] := array[gen_random_uuid(), gen_random_uuid(), gen_random_uuid()]; k int; r jsonb; v_in uuid := gen_random_uuid(); v_ses uuid := gen_random_uuid(); v_car uuid; x record; n int;
begin
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  perform set_config('session_replication_role', 'replica', true);
  insert into public.accounts (id, name, slug) values (a, 'Despacho inventado', 'mig1-' || left(a::text, 8));
  -- 1 y 5 autónomos (5, sin activar) · 2 autónomo que alguien apagó · 3 sociedad · 4 autónomo con su carpeta puesta a mano y el mismo nombre que otro cliente.
  for k in 1..5 loop
    insert into public.company (id, account_id, legal_name, tax_id, is_active) values (c[k], a, 'Inventada Prueba ' || k, 'B0000000' || k, k <> 5);
    insert into public.company_tax_profile (company_id, account_id, tax_regime) values (c[k], a, case when k = 3 then 'plan_general' else 'directa_simplificada' end);
    insert into public.party (id, account_id, name, tax_id) values (p[k], a, 'Inventada Prueba ' || k, 'B0000000' || k);
    insert into public.conta_despacho_empresa (account_id, codigo, origen, company_id, party_id) values (a, 'Z' || k, 'erp10', c[k], p[k]);
    insert into public.conta_erp10_salida_empresa (company_id, account_id, encendida, codigo_erp10, largo_subcuenta, desde) values (c[k], a, false, 'Z' || k, 8, '2026-01-01');
  end loop;
  insert into public.party (account_id, name) values (a, 'PRUEBA 2, INVENTADA');
  insert into public.company_purchase_setting (company_id, account_id, receives_goods, post_safe_invoices, updated_by_name) values (c[2], a, false, false, 'Una persona');
  insert into public.conta_drive_carpeta (account_id, company_id, folder_id, desde) values (a, c[4], 'carpetaPuestaAMano01', '2026-11-01');
  insert into public.conta_drive_conexion (account_id, estado, carpeta_madre_id, activa) values (a, 'conectada', 'carpetaClientes0001', true);
  insert into public.supplier (id, account_id, name, tax_id) values (s, a, 'Luz Inventada SL', 'B99999997');
  perform set_config('session_replication_role', 'origin', true);

  perform public.conta_clientes_a_punto(500);
  perform public.conta_clientes_a_punto(500);
  select string_agg(solas || '/' || drive, ' ' order by array_position(c, company_id)) t, count(*) n into x from public.conta_cliente_a_punto where company_id = any (c);
  if x.n <> 4 or x.t <> 'encendida/por_buscar ya_decidida/por_buscar no_toca/por_buscar encendida/a_mano' then raise exception 'MIG1: quedan %', x; end if;
  if (select post_safe_invoices from public.company_purchase_setting where company_id = c[2]) or not (select post_safe_invoices from public.company_purchase_setting where company_id = c[1])
     or exists (select 1 from public.company_purchase_setting where company_id = c[3]) then raise exception 'MIG1: contabilizar solo'; end if;
  if exists (select 1 from public.conta_erp10_salida_empresa where company_id = any (c) and (encendida or libro_sola or recibidas_solas)) then raise exception 'MIG1: ha encendido la salida a ERP10'; end if;

  select string_agg(b.homonimo::text, ' ' order by array_position(c, b.company_id)) t, count(*) n into x from public.conta_drive_por_buscar(500) b where b.account_id = a;
  if x.n <> 3 or x.t <> 'false true false' then raise exception 'MIG1: por buscar %', x; end if;
  if public.conta_drive_buscada(c[1], '[{"id":"carpetaDeLaUno0001","nombre":"Uno"}]') <> 'encontrada' or public.conta_drive_buscada(c[1], '[]') <> 'encontrada'
     or public.conta_drive_buscada(c[3], '[{"id":"carpetaDeLaUno0001","nombre":"Uno"}]') <> 'dudosa' or public.conta_drive_buscada(c[2], '[]') <> 'sin_carpeta' then raise exception 'MIG1: lo buscado'; end if;
  select id into v_car from public.conta_drive_carpeta where company_id = c[1] and activa and automatica and desde = public._conta_a_punto_desde();
  if v_car is null or (select count(*) from public.conta_drive_carpeta where account_id = a) <> 2 then raise exception 'MIG1: su carpeta'; end if;
  if exists (select 1 from public.conta_drive_por_buscar(500) b where b.account_id = a) then raise exception 'MIG1: se vuelve a buscar el mismo día'; end if;
  if public._conta_a_punto_desde('2026-12-23') <> '2026-10-01' or public._conta_a_punto_desde('2027-01-25') <> '2026-10-01' or public._conta_a_punto_desde('2027-02-05') <> '2027-01-01' then raise exception 'MIG1: desde'; end if;

  -- El despertador de Drive: con una empresa sin mirar sigue adelante, aunque no haya ninguna carpeta encendida (en local no hay Vault y lo dice).
  begin
    update public.conta_drive_carpeta set activa = false where activa;
    update public.conta_cliente_a_punto set drive_mirado_en = now();
    perform public._conta_drive_despertar();
    update public.conta_cliente_a_punto set drive_mirado_en = null where company_id = c[3];
    begin
      perform public._conta_drive_despertar();
      n := 1;
    exception when undefined_table or invalid_schema_name then n := 2; end;
    if n = 1 and to_regclass('vault.decrypted_secrets') is null then raise exception 'MIG1: el despertador no se despierta con una empresa por mirar'; end if;
    raise exception 'deshacer' using errcode = 'P0MIG';
  exception when sqlstate 'P0MIG' then null; end;

  -- Contabilizar solo: la 2 se parece a la 1 (dos días después y el mismo total) y espera; con otro total, no.
  perform set_config('session_replication_role', 'replica', true);
  for k in 1..3 loop
    insert into public.supplier_invoice (id, account_id, company_id, supplier_id, doc_kind, invoice_number, invoice_date, status, source, tax_base_total, tax_total, grand_total, reading_confidence)
    values (f[k], a, c[1], s, 'invoice', 'F-' || k * 7, date '2026-12-01' + k, case when k = 1 then 'aprobada' else 'en_revision' end, case when k = 1 then 'traida' else 'ocr' end, 100 + k / 3, 21, 121 + k / 3, 'seguro');
  end loop;
  insert into public.conta_estimacion_grupo (account_id, company_id, documento, documento_id, grupo, numero) values (a, c[1], 'recibida', f[1], '01', 1);
  perform set_config('session_replication_role', 'origin', true);
  r := public._conta_estimacion_recibida_segura(f[2]);
  if (r ->> 'segura')::boolean or r ->> 'motivo' not like 'Se parece a otra%' then raise exception 'MIG1: la parecida: %', r; end if;
  r := public._conta_estimacion_recibida_segura(f[3]);
  if r ->> 'motivo' like 'Se parece a otra%' then raise exception 'MIG1: la que no se parece: %', r; end if;

  -- Una factura del propio cliente, en su carpeta: no es una compra.
  perform set_config('session_replication_role', 'replica', true);
  insert into public.document_inbox (id, account_id, company_id, channel, email_id, status, file_path, file_name) values (v_in, a, c[1], 'correo', 'drive:inventado', 'recibido', a || '/x.pdf', 'x.pdf');
  insert into public.goods_receipt_ai_session (id, account_id, validation) values (v_ses, a, '{"factura":{"confianza":"seguro","factura":{"numero":"1","fecha":"2026-12-01","total":"121","proveedor":{"nif":"B00000001"}}}}');
  perform set_config('session_replication_role', 'origin', true);
  r := public._conta_drive_factura_desde_lectura(v_car, v_in, v_ses);
  if r ->> 'estado' <> 'no_es_factura' or (select status from public.document_inbox where id = v_in) <> 'no_es_factura' then raise exception 'MIG1: la emitida: %', r; end if;

  select count(*) into n from unnest(array['conta_clientes_a_punto(integer)', 'conta_drive_por_buscar(integer)', 'conta_drive_buscada(uuid,jsonb,text)']) g where has_function_privilege('authenticated', 'public.' || g, 'execute');
  if n > 0 or has_table_privilege('authenticated', 'public.conta_cliente_a_punto', 'select') then raise exception 'MIG1: la app llega'; end if;
  raise notice 'MIG1: bien.';
end $$;
