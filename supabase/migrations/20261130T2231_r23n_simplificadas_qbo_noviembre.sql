-- supabase/migrations/20261130T2231_r23n_simplificadas_qbo_noviembre.sql
--
-- R23n · Las facturas simplificadas de noviembre de QBO (Julio, 30/11, 13:09 y 13:13), con las piezas de la 2230. Cambio de
-- datos sobre lo que existe: SOLO con «autorizo». No habla con Cegid, ni con GoCardless, ni con Bitrix24; no manda, NO EMITE
-- (las emite una persona en «Emitir las facturas», con su confirmación).
--   1 · La serie S de simplificadas de QBO (invoice_series, doc_type 'simplified', formato «{año}/{serie}/{número}», desde la
--       1): la primera será la 2026/S/1.
--   2 · Cuatro cobros que nadie sabe de quién son (o de quien no tiene NIF) van en una factura simplificada cada uno, sin
--       destinatario, con el texto de su línea y una nota interna (no sale en la factura) con lo que se sabe del pago:
--         140,00 € (10/11, banco) · Gestoría mensual (00001);
--          86,00 € (23/11, banco) · Gestoría mensual · octubre 2026 (00001);
--          60,00 € (09/11, tarjeta, abonada el 10/11) · Cita online, consultas (0035);
--          96,80 € (16/11, tarjeta, abonada el 17/11) · Otros trámites y gestiones (0039).
--       Los dos pagos de 96,80 € del 25/11 NO: el banco aún no los ha abonado (Julio: solo si se abonó en noviembre).
--   3 · Esos cuatro salen de «Pendientes» (resueltos en noviembre).
--   4 · El suplido recibido de 1.000,00 € con tarjeta del 05/11 (R23m): su decisión en conta_banco_decision era aún la del
--       27/11 («facturar · 1266 · 0039»), un dato viejo (Julio, 30/11). Queda como lo que es: «suplido_recibido», con su
--       555 (55500024), a nombre de Enosis Team Work SL y su asiento propuesto, los mismos de su corrección «No se factura ·
--       suplido recibido». La de antes, entera en «antes».
--   5 · Lo pagado antes del banco en Sumied (que empieza en noviembre), comprobado por QBO (Julio, 30/11):
--         1/2515 (1.351,61 €, del 02/10, cliente 1006): 1.000,00 € ingresados en cajero el 28/08/2026 en la 57200000 (extracto
--           de DiezBank, «apertura SL»); con los 351,61 del 25/11, le queda 0.
--         1/2275 (121,00 €, del 04/09, cliente 645): sin pago anterior localizado (banco de junio a octubre y GoCardless): con
--           los 100,00 del 01/11, le quedan 21,00.
--   6 · La ficha d179c3c9 (un recibo de GoCardless de 12,10 €, «GESTION LABORAL», del 04/11, en Pendientes porque su ficha
--       no tiene NIF) es el cliente 1001 de Cegid (mismo nombre; su recibo de octubre ya se facturó en la 1/2721). La clienta
--       tiene DOS fichas: esa, la de la gestoría (con su GoCardless), y la 3570aa46, la que trajo la migración de ERP10 (con su
--       NIF, el del 1001, su 430 y su contabilidad). Julio (30/11): se une al 1001 y, en las fichas duplicadas, se queda la
--       migrada de ERP10. Así: la d179c3c9 se ata al 1001 (_conta_cegid_atar) y se junta con la 3570aa46 («Juntar con…»,
--       _conta_cliente_juntar, R23m #897): queda la 3570aa46, con el código 1001 y el GoCardless; la d179c3c9, archivada (no
--       se borra). Su recibo de noviembre se factura como los demás («Mandar a Cegid») y el pendiente sale, en noviembre.
-- Las notas no llevan nombres de personas (T11): QBO los añade en «Emitir las facturas › Facturas simplificadas › Nota».
-- Guarda, antes de escribir nada: cada cobro, su importe, su abono, sin decisión, sin línea mandada y en Pendientes; la serie
-- S sin crear; una sola 430 «Clientes varios» con su cliente; y la decisión del 27/11 del suplido de 1.000,00, con su
-- corrección viva, su 555 y su asiento. Si algo no es así, PARA sin tocar nada.
-- La relación del mes sigue cuadrando al céntimo: lo cobrado no cambia; esos 382,80 € pasan de pendientes a factura nueva.
-- Sin la empresa de QBO (staging), no hace nada. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261130T2231_r23n_simplificadas_qbo_noviembre.down.sql

do $respuestas$
declare
  v_e     constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_acc   constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655';
  v_quien constant text := 'QBO vía Julio (30/11, R23n)';
  v_tpv   constant text := 'tpv:2026-11-05T08:37:18Z|1000.00';
  v_ficha constant uuid := 'd179c3c9-98c7-4842-85b3-bb30772cab02';
  v_erp10 constant uuid := '3570aa46-5aa7-4c95-a1b0-cfea608e1b56';
  v_nif text; v_cual record; v_admin uuid; v_claims text; v_activa text; v_junta jsonb;
  r record; v_c record; v_n int; v_corr jsonb; v_cta uuid; v_asiento uuid;
begin
  if not exists (select 1 from public.company where id = v_e and account_id = v_acc) then
    raise notice 'R23n · 2231: sin la empresa de QBO, nada que hacer.';
    return;
  end if;
  if to_regclass('public.conta_qbo_simplificada_emitida') is null then raise exception 'R23n · 2231: falta la 2230 delante: PARA.'; end if;

  -- LA GUARDA ENTERA, antes de escribir nada.
  if exists (select 1 from public.invoice_series where company_id = v_e and code = 'S') then
    raise exception 'R23n · 2231: la serie S ya existe: no se pisa. PARA.';
  end if;
  if exists (select 1 from public.customer_invoice_counter where company_id = v_e and series_code = 'S') then
    raise exception 'R23n · 2231: la serie S ya tiene contador: PARA.';
  end if;
  perform public._conta_qbo_clientes_varios(v_e);
  for r in select * from (values
      ('mov:03ea71cb-4c9a-45d1-8196-89a5349cf54d', 14000), ('mov:5e60ed45-e594-44ce-a510-e06f2c002365', 8600),
      ('tpv:2026-11-09T14:43:54Z|60.00', 6000), ('tpv:2026-11-16T20:12:04Z|96.80', 9680)) x(clave, cent) loop
    select * into v_c from public._conta_qbo_cobro_de(v_e, r.clave);
    if v_c.cent is distinct from r.cent::bigint or not v_c.abonado or v_c.fecha < date '2026-11-01' or v_c.fecha >= date '2026-12-01' then
      raise exception 'R23n · 2231: el cobro % no es de % céntimos, abonado y de noviembre, como se midió el 30/11: PARA.', r.clave, r.cent;
    end if;
    if exists (select 1 from public.conta_banco_decision where company_id = v_e and clave = r.clave) then
      raise exception 'R23n · 2231: el cobro % ya tiene una decisión: no se pisa. PARA.', r.clave;
    end if;
    if exists (select 1 from public.conta_cegid_incidencia where company_id = v_e and (origen_clave = r.clave or gc_cobro_id like r.clave || '%') and estado in ('mandando', 'mandada', 'facturada')) then
      raise exception 'R23n · 2231: el cobro % ya tiene una línea mandada: PARA.', r.clave;
    end if;
    if not exists (select 1 from public.conta_factura_pendiente where company_id = v_e and clave = r.clave and deshecho_at is null and resuelto_at is null) then
      raise exception 'R23n · 2231: el cobro % ya no está en Pendientes: PARA.', r.clave;
    end if;
  end loop;

  -- La guarda del suplido de 1.000,00: la decisión del 27/11, su corrección viva con su 555 y su asiento propuesto.
  if not exists (select 1 from public.conta_banco_decision where company_id = v_e and clave = v_tpv and decision = 'facturar' and cliente = 1266 and concepto = '0039'
                   and cuenta_id is null and asiento_id is null) then
    raise exception 'R23n · 2231: la decisión del cobro de 1.000,00 € del 05/11 ya no es la del 27/11 (facturar · 1266): no se pisa. PARA.';
  end if;
  select c.datos into v_corr from public.conta_factura_correccion c
   where c.company_id = v_e and c.clave = v_tpv and c.tipo = 'no_se_factura' and c.deshecho_at is null and c.datos->>'motivo' = 'suplido_recibido';
  v_cta := nullif(v_corr->>'cuenta_id', '')::uuid; v_asiento := nullif(v_corr->>'asiento_id', '')::uuid;
  if v_corr is null or v_corr->>'cuenta' <> '55500024' or v_corr->>'titular' <> 'Enosis Team Work SL'
     or not exists (select 1 from public.company_account where id = v_cta and company_id = v_e and code = '55500024')
     or not exists (select 1 from public.journal_entry where id = v_asiento and company_id = v_e) then
    raise exception 'R23n · 2231: el cobro de 1.000,00 € del 05/11 no tiene viva su corrección «suplido recibido» a la 55500024 con su asiento: PARA.';
  end if;

  -- La guarda de lo pagado antes: las dos facturas, con su cliente y su total, y nada apuntado aún.
  for r in select * from (values ('1/2515', 1006, 135161), ('1/2275', 645, 12100)) x(factura, cliente, total) loop
    if not exists (select 1 from public.conta_cegid_factura f where f.company_id = v_e and f.ejercicio = 2026 and f.serie || '/' || f.codigo = r.factura and f.cliente = r.cliente and round(f.total * 100) = r.total) then
      raise exception 'R23n · 2231: la factura % de Cegid no es del cliente % por % céntimos: PARA.', r.factura, r.cliente, r.total;
    end if;
    if exists (select 1 from public.conta_factura_pago_anterior where company_id = v_e and ejercicio = 2026 and factura = r.factura) then
      raise exception 'R23n · 2231: la factura % ya tiene lo pagado antes apuntado: no se pisa. PARA.', r.factura;
    end if;
  end loop;

  -- La guarda de la ficha d179c3c9 y la 3570aa46: la d179c3c9 sin NIF y sin código, como el 30/11; la 3570aa46 con el NIF del
  -- 1001, sin código y sin fila de cobro en QBO; las dos con el nombre del 1001 y sin archivar; nadie más con ese NIF ni con ese
  -- código; «Juntar con…» deja la 3570aa46 (la de la contabilidad); su pendiente vivo.
  if to_regprocedure('public._conta_cliente_juntar(uuid,uuid,uuid,text,text,boolean)') is null then
    raise exception 'R23n · 2231: falta «Juntar con…» (la 2200 del R23m): PARA.';
  end if;
  select upper(regexp_replace(coalesce(c.nif, ''), '[^0-9A-Za-z]', '', 'g')) into v_nif from public.conta_cegid_cliente c where c.company_id = v_e and c.codigo = 1001;
  if coalesce(v_nif, '') = '' then raise exception 'R23n · 2231: el cliente 1001 de Cegid no tiene NIF: PARA.'; end if;
  if not exists (select 1 from public.party p join public.conta_cegid_cliente c on c.company_id = v_e and c.codigo = 1001
                  where p.id = v_ficha and p.account_id = v_acc and p.archived_at is null and p.tax_id is null
                    and public.compras_nombre_norm(p.name) = public.compras_nombre_norm(c.nombre_fiscal)) then
    raise exception 'R23n · 2231: la ficha d179c3c9 ya no está sin NIF o no se llama como el 1001 de Cegid: PARA.';
  end if;
  if not exists (select 1 from public.party p join public.conta_cegid_cliente c on c.company_id = v_e and c.codigo = 1001
                  where p.id = v_erp10 and p.account_id = v_acc and p.archived_at is null
                    and upper(regexp_replace(coalesce(p.tax_id, ''), '[^0-9A-Za-z]', '', 'g')) = v_nif
                    and public.compras_nombre_norm(p.name) = public.compras_nombre_norm(c.nombre_fiscal)) then
    raise exception 'R23n · 2231: la ficha 3570aa46 ya no tiene el NIF del 1001 o no se llama como él: PARA.';
  end if;
  if not exists (select 1 from public.conta_cobro_cliente where company_id = v_e and party_id = v_ficha and codigo_cliente is null
                   and updated_by_name = 'GoCardless' and updated_at = timestamptz '2026-11-30 00:00:00+00')
     or exists (select 1 from public.conta_cobro_cliente where company_id = v_e and party_id = v_erp10) then
    raise exception 'R23n · 2231: las fichas d179c3c9 y 3570aa46 ya no están en Sumied como se midió el 30/11: PARA.';
  end if;
  if exists (select 1 from public.conta_cobro_cliente where company_id = v_e and codigo_cliente = 1001)
     or exists (select 1 from public.party where account_id = v_acc and id <> v_erp10 and upper(regexp_replace(coalesce(tax_id, ''), '[^0-9A-Za-z]', '', 'g')) = v_nif) then
    raise exception 'R23n · 2231: el código 1001 o su NIF ya son de otra ficha: PARA.';
  end if;
  select * into v_cual from public._conta_cliente_juntar_cual(v_e, v_erp10, v_ficha);
  if v_cual.queda is distinct from v_erp10 then raise exception 'R23n · 2231: «Juntar con…» no deja la 3570aa46 (la de la contabilidad): PARA.'; end if;
  if not exists (select 1 from public.conta_factura_pendiente where company_id = v_e and clave = 'ficha:nif:' || v_ficha and deshecho_at is null and resuelto_at is null) then
    raise exception 'R23n · 2231: la ficha d179c3c9 ya no está en Pendientes: PARA.';
  end if;
  select user_id into v_admin from public.user_profiles where account_id = v_acc and active and role = 'admin' order by created_at limit 1;
  if v_admin is null then raise exception 'R23n · 2231: QBO no tiene un administrador activo: PARA.'; end if;

  -- 1 · La serie S.
  insert into public.invoice_series (account_id, company_id, code, name, doc_type, digits, reset_yearly, starts_at, is_default, is_active, formato)
  values (v_acc, v_e, 'S', 'Facturas simplificadas', 'simplified', 6, true, 1, false, true, '{año}/{serie}/{número}');

  -- 2 · Las cuatro decisiones.
  insert into public.conta_banco_decision (company_id, account_id, clave, decision, concepto, cliente, texto, factura, quien, nota)
  select v_e, v_acc, d.clave, 'simplificada', d.concepto, null, d.texto, null, v_quien, d.nota
    from (values
      ('mov:03ea71cb-4c9a-45d1-8196-89a5349cf54d', '00001', 'Gestoría mensual',
       'Transferencia del 10/11 («2.º pago de gestoría»). QBO (30/11): no hay registro de quién paga; a Clientes varios.'),
      ('mov:5e60ed45-e594-44ce-a510-e06f2c002365', '00001', 'Gestoría mensual · octubre 2026',
       'Transferencia del 23/11 («pago de gestoría de octubre»). No se sabe quién paga.'),
      ('tpv:2026-11-09T14:43:54Z|60.00', '0035', 'Cita online, consultas',
       'Tarjeta del 09/11 (negociación 26792 del CRM). Sin NIE: no se le puede hacer factura con destinatario.'),
      ('tpv:2026-11-16T20:12:04Z|96.80', '0039', 'Otros trámites y gestiones',
       'Tarjeta del 16/11. En Cegid puede ser el 880 o el 911: no se sabe cuál.')) d(clave, concepto, texto, nota);

  -- 4 · El suplido de 1.000,00: su decisión, la de su corrección.
  update public.conta_banco_decision d
     set antes = to_jsonb(d) - 'company_id' - 'account_id' - 'clave', decision = 'suplido_recibido', concepto = null, cliente = null, texto = null, factura = null,
         cuenta_id = v_cta, titular = v_corr->>'titular', asiento_id = v_asiento, quien = v_quien, at = now()
   where d.company_id = v_e and d.clave = v_tpv;

  -- 5 · Lo pagado antes del banco en Sumied.
  insert into public.conta_factura_pago_anterior (company_id, account_id, ejercicio, factura, fecha, cent, nota, quien) values
    (v_e, v_acc, 2026, '1/2515', date '2026-08-28', 100000, 'Ingreso en cajero del 28/08/2026 en la 57200000 (extracto de DiezBank, «apertura SL»). Comprobado por QBO el 30/11.', v_quien),
    (v_e, v_acc, 2026, '1/2275', null, 0, 'Sin pago anterior localizado (banco de junio a octubre y GoCardless, revisados el 30/11).', v_quien);

  -- 6 · La ficha d179c3c9 atada al 1001 y juntada con la 3570aa46 (queda la 3570aa46); su pendiente, resuelto en noviembre.
  -- «Juntar con…» apunta quién: la tanda actúa como el primer administrador de QBO, solo en esta transacción.
  perform public._conta_cegid_atar(v_e, v_ficha, 1001, 'a_mano', v_quien);
  v_claims := current_setting('request.jwt.claims', true); v_activa := current_setting('folvy.cuenta_activa', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  perform set_config('folvy.cuenta_activa', v_admin::text || ':' || v_acc::text, true);
  v_junta := public._conta_cliente_juntar(v_e, v_erp10, v_ficha, 'R23n · tanda 3: la misma clienta, la ficha de la gestoría con la de ERP10 (Julio, 30/11)', v_quien, false);
  perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);
  perform set_config('folvy.cuenta_activa', coalesce(v_activa, ''), true);
  if (v_junta->'queda'->>'id')::uuid is distinct from v_erp10
     or not exists (select 1 from public.conta_cobro_cliente where company_id = v_e and party_id = v_erp10 and codigo_cliente = 1001)
     or not exists (select 1 from public.party where id = v_ficha and archived_at is not null) then
    raise exception 'R23n · 2231: la junta no ha dejado la 3570aa46 con el 1001 y la d179c3c9 archivada: PARA.';
  end if;
  update public.conta_factura_pendiente set resuelto_por = v_quien, resuelto_at = now(), resuelto_mes = date '2026-11-01'
   where company_id = v_e and clave = 'ficha:nif:' || v_ficha and deshecho_at is null and resuelto_at is null;

  -- 3 · Fuera de Pendientes, resueltos en noviembre.
  update public.conta_factura_pendiente set resuelto_por = v_quien, resuelto_at = now(), resuelto_mes = date '2026-11-01'
   where company_id = v_e and deshecho_at is null and resuelto_at is null
     and clave in ('mov:03ea71cb-4c9a-45d1-8196-89a5349cf54d', 'mov:5e60ed45-e594-44ce-a510-e06f2c002365', 'tpv:2026-11-09T14:43:54Z|60.00', 'tpv:2026-11-16T20:12:04Z|96.80');
  get diagnostics v_n = row_count;
  if v_n <> 4 then raise exception 'R23n · 2231: salen % de Pendientes y tenían que ser 4: PARA.', v_n; end if;
end $respuestas$;
