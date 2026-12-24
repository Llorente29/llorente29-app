-- supabase/staging/sql/20261224_emb9_presupuesto_por_servicios_y_plantillas_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261224T1100 (EMB9). Todo en una transacción con ROLLBACK, con la cuenta A de las semillas (c01a…).
--    1. la tarifa: servicio, nivel y paquete con su precio general de hoy; ni el de un cliente ni uno que ya acabó; por tramos, sin precio;
--    2. las líneas se suman en la base, con descuento e IVA; una mal puesta no pasa; se guardan en el borrador;
--    3. el cliente las lee con su enlace, y no si ya no suman lo que se cobra;
--    5. la firma de la empresa: solo la pone un administrador, solo una imagen, y otra cuenta no la ve;
--    4. las plantillas: solo las cambia un administrador; otra cuenta no las ve; quitadas, no salen.
begin;
do $$
declare
  c constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; yo constant uuid := 'c01a0000-0000-4000-8000-0000000000a1'; otro constant uuid := 'c01a0000-0000-4000-8000-0000000000a6'; ajeno constant uuid := 'c01b0000-0000-4000-8000-0000000000f9';
  em uuid; r uuid; s1 uuid; s2 uuid; s3 uuid; s4 uuid; n1 uuid; k uuid; pa uuid; pr uuid; j jsonb; b jsonb; t uuid; n int; l jsonb; mes date := date_trunc('month', now() at time zone 'Europe/Madrid')::date;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA EMB9: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  update public.conta_crm_regla set activa = false where account_id = c;
  select ta.company_id into em from public.treasury_account ta join public.company co on co.id = ta.company_id where co.account_id = c and public._emb5_iban(ta.company_id) is not null limit 1;
  if em is null then raise exception 'PRUEBA EMB9: la cuenta A no tiene una empresa con banco.'; end if;
  perform public.conta_crm_crear_objeto(c, 'prospecto', 'Prospecto', 'Prospectos');
  perform public.conta_crm_crear_embudo(c, 'prospecto', 'emb9', 'Ventas EMB9', '[{"clave": "nuevos", "nombre": "Nuevos"}, {"clave": "pagado", "nombre": "Pagado", "cierre": "ganado"}]');
  r := public.conta_crm_crear_registro(c, 'prospecto', jsonb_build_object('titulo', 'Persona Inventada', 'correo', 'persona.emb9@example.org', 'embudo', 'emb9', 'responsable_id', yo));

  -- 1
  insert into public.conta_servicio (account_id, company_id, clave, nombre, forma) values (c, em, 'emb9_a', 'EMB9 Asesoría', 'fijo_mes') returning id into s1;
  insert into public.conta_servicio (account_id, company_id, clave, nombre, forma) values (c, em, 'emb9_b', 'EMB9 Alta', 'fijo_mes') returning id into s2;
  insert into public.conta_servicio (account_id, company_id, clave, nombre, forma) values (c, em, 'emb9_c', 'EMB9 Nóminas', 'por_empleado') returning id into s3;
  insert into public.conta_servicio (account_id, company_id, clave, nombre, forma, activo) values (c, em, 'emb9_d', 'EMB9 Apagado', 'fijo_mes', false) returning id into s4;
  insert into public.conta_servicio_nivel (account_id, company_id, servicio_id, nombre, incluye) values (c, em, s1, 'Básica', array['IVA', 'Renta']) returning id into n1;
  insert into public.conta_paquete (account_id, company_id, nombre) values (c, em, 'EMB9 Todo') returning id into k;
  insert into public.conta_paquete_linea (account_id, paquete_id, servicio_id, nivel_id) values (c, k, s1, n1);
  select id into pa from public.party where account_id = c limit 1;
  insert into public.conta_precio (account_id, company_id, servicio_id, nivel_id, forma, periodo, importe, desde, hasta) values (c, em, s1, n1, 'fijo', 'mes', 40, mes - interval '3 month', mes - interval '1 month'), (c, em, s1, n1, 'fijo', 'mes', 50, mes, null);
  insert into public.conta_precio (account_id, company_id, servicio_id, party_id, forma, periodo, importe, desde) values (c, em, s2, pa, 'fijo', 'vez', 1, mes);
  insert into public.conta_precio (account_id, company_id, servicio_id, forma, periodo, importe, desde) values (c, em, s2, 'fijo', 'vez', 40, mes);
  insert into public.conta_precio (account_id, company_id, servicio_id, forma, desde) values (c, em, s3, 'tramos', mes) returning id into pr;
  insert into public.conta_precio (account_id, company_id, paquete_id, forma, periodo, importe, desde) values (c, em, k, 'fijo', 'anio', 500, mes);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', yo, 'role', 'authenticated')::text, true);
  select x -> 'servicios' into j from jsonb_array_elements(public.conta_crm_tarifa(c)) x where x ->> 'empresa_id' = em::text;
  select x into b from jsonb_array_elements(j) x where x ->> 'clave' = n1::text;
  if b ->> 'nombre' <> 'EMB9 Asesoría · Básica' or (b ->> 'precio_cent')::int <> 5000 or b ->> 'periodo' <> 'mes' or b ->> 'detalle' <> 'IVA, Renta' then raise exception 'PRUEBA EMB9 · 1: el nivel sale %.', b; end if;
  select x into b from jsonb_array_elements(j) x where x ->> 'clave' = s2::text;
  if (b ->> 'precio_cent')::int <> 4000 or b ->> 'periodo' <> 'vez' then raise exception 'PRUEBA EMB9 · 1: el servicio sale %.', b; end if;
  select x into b from jsonb_array_elements(j) x where x ->> 'clave' = s3::text;
  if b -> 'precio_cent' <> 'null'::jsonb then raise exception 'PRUEBA EMB9 · 1: por tramos sale %.', b; end if;
  select x into b from jsonb_array_elements(j) x where x ->> 'clave' = k::text;
  if b ->> 'tipo' <> 'paquete' or b ->> 'detalle' <> 'EMB9 Asesoría · Básica' or (b ->> 'precio_cent')::int <> 50000 then raise exception 'PRUEBA EMB9 · 1: el paquete sale %.', b; end if;
  if exists (select 1 from jsonb_array_elements(j) x where x ->> 'clave' in (s1::text, s4::text)) then raise exception 'PRUEBA EMB9 · 1: sale un servicio apagado, o uno con niveles sin su nivel.'; end if;

  -- 2 · 2 × 50 € − 10 % + 21 % = 108,90 €; y 40 € con el IVA dentro.
  l := '[{"nombre": "Asesoría", "cantidad": 2, "precio_cent": 5000, "con_iva": false, "iva": 21, "descuento": 10, "periodo": "mes"}, {"nombre": " Alta ", "detalle": "En Hacienda", "cantidad": 1, "precio_cent": 4000, "con_iva": true, "periodo": "vez"}]';
  b := public.conta_crm_presupuesto_preparar_lineas(r, em, 'Asesoría y alta', l, 'transferencia');
  if (b ->> 'importe_cent')::int <> 14890 or length(b ->> 'enlace') <> 64 then raise exception 'PRUEBA EMB9 · 2: el total sale %.', b; end if;
  select lineas into j from public.conta_crm_presupuesto where id = (b ->> 'id')::uuid and importe_cent = 14890 and estado = 'borrador';
  if jsonb_array_length(j) <> 2 or j -> 1 ->> 'nombre' <> 'Alta' or (j -> 1 ->> 'iva')::int <> 21 then raise exception 'PRUEBA EMB9 · 2: se guarda %.', j; end if;
  foreach j in array array['[]'::jsonb, '[{"nombre": "", "cantidad": 1, "precio_cent": 100}]', '[{"nombre": "X", "cantidad": 0, "precio_cent": 100}]', '[{"nombre": "X", "cantidad": 1}]', '[{"nombre": "X", "cantidad": 1, "precio_cent": -5}]',
      '[{"nombre": "X", "cantidad": 1, "precio_cent": 100, "descuento": 101}]', '[{"nombre": "X", "cantidad": 1, "precio_cent": 100, "iva": 7}]', '[{"nombre": "X", "cantidad": 1, "precio_cent": 100, "periodo": "día"}]', '[{"nombre": "X", "cantidad": 1, "precio_cent": 10}]'] loop
    begin perform public.conta_crm_presupuesto_preparar_lineas(r, em, 'X', j, 'transferencia'); raise exception 'PRUEBA EMB9 · 2: vale %.', j; exception when others then if sqlerrm like 'PRUEBA%' then raise; end if; end;
  end loop;

  -- 3
  if jsonb_array_length(public.conta_crm_presupuesto_detalle(b ->> 'enlace')) <> 2 then raise exception 'PRUEBA EMB9 · 3: el cliente no ve las líneas.'; end if;
  if public.conta_crm_presupuesto_detalle('nada') <> '[]' or public.conta_crm_presupuesto_detalle(repeat('0', 64)) <> '[]' then raise exception 'PRUEBA EMB9 · 3: un enlace cualquiera enseña algo.'; end if;
  b := public.conta_crm_presupuesto_preparar(r, em, 'Otro', 6000, 'transferencia');
  if public.conta_crm_presupuesto_detalle(b ->> 'enlace') <> '[]' then raise exception 'PRUEBA EMB9 · 3: enseña líneas que no suman lo que se cobra.'; end if;
  if not has_function_privilege('anon', 'public.conta_crm_presupuesto_detalle(text)', 'execute') or has_function_privilege('anon', 'public.conta_crm_tarifa(uuid)', 'execute')
     or has_function_privilege('anon', 'public.conta_crm_presupuesto_preparar_lineas(uuid, uuid, text, jsonb, text)', 'execute') then raise exception 'PRUEBA EMB9 · 3: los permisos de quien no tiene sesión no son los que deben.'; end if;

  -- 4
  t := public.conta_crm_documento_plantilla_guardar(c, '{"nombre": " Hoja de encargo ", "cuerpo": "# Encargo\n{nombre}"}');
  perform public.conta_crm_documento_plantilla_guardar(c, jsonb_build_object('id', t, 'nombre', 'Hoja de encargo', 'cuerpo', 'Otro texto'));
  if not exists (select 1 from public.conta_crm_documento_plantilla where id = t and nombre = 'Hoja de encargo' and cuerpo = 'Otro texto') then raise exception 'PRUEBA EMB9 · 4: no se guarda.'; end if;
  begin perform public.conta_crm_documento_plantilla_guardar(c, '{"nombre": "X", "cuerpo": "  "}'); raise exception 'PRUEBA EMB9 · 4: vale vacía.'; exception when others then if sqlerrm like 'PRUEBA%' then raise; end if; end;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', ajeno, 'role', 'authenticated')::text, true);
  begin perform public.conta_crm_documento_plantilla_guardar(c, '{"nombre": "X", "cuerpo": "X"}'); raise exception 'PRUEBA EMB9 · 4: la cambia otra cuenta.'; exception when others then if sqlerrm like 'PRUEBA%' then raise; end if; end;
  begin perform public.conta_crm_tarifa(c); raise exception 'PRUEBA EMB9 · 4: otra cuenta ve la tarifa.'; exception when others then if sqlerrm like 'PRUEBA%' then raise; end if; end;
  set local role authenticated; select count(*) into n from public.conta_crm_documento_plantilla where account_id = c; reset role;
  if n <> 0 then raise exception 'PRUEBA EMB9 · 4: otra cuenta ve las plantillas.'; end if;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', yo, 'role', 'authenticated')::text, true);
  set local role authenticated; select count(*) into n from public.conta_crm_documento_plantilla where id = t; reset role;
  if n <> 1 then raise exception 'PRUEBA EMB9 · 4: la cuenta no ve la suya.'; end if;
  if has_table_privilege('authenticated', 'public.conta_crm_documento_plantilla', 'insert') then raise exception 'PRUEBA EMB9 · 4: se puede escribir sin la función.'; end if;
  perform public.conta_crm_documento_plantilla_guardar(c, jsonb_build_object('id', t, 'quitar', true));
  if exists (select 1 from public.conta_crm_documento_plantilla where id = t and archivado_at is null) then raise exception 'PRUEBA EMB9 · 4: no se quita.'; end if;

  -- 5
  perform public.conta_crm_documento_firma_guardar(em, '{"nombre": " Persona Inventada ", "cargo": "Administradora", "imagen": "data:image/png;base64,AAAA"}');
  perform public.conta_crm_documento_firma_guardar(em, '{"nombre": "Persona Inventada", "cargo": "Administradora", "documento": "inventado", "imagen": "data:image/png;base64,BBBB"}');
  if not exists (select 1 from public.conta_crm_documento_firma where company_id = em and account_id = c and nombre = 'Persona Inventada' and imagen like '%BBBB' and cambiado_por = yo) then raise exception 'PRUEBA EMB9 · 5: la firma no se guarda.'; end if;
  foreach j in array array['{"nombre": ""}'::jsonb, '{"nombre": "X", "imagen": "https://ejemplo.invalid/x.png"}', '{"nombre": "X", "imagen": "data:image/svg+xml;base64,AAAA"}'] loop
    begin perform public.conta_crm_documento_firma_guardar(em, j); raise exception 'PRUEBA EMB9 · 5: vale %.', j; exception when others then if sqlerrm like 'PRUEBA%' then raise; end if; end;
  end loop;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', ajeno, 'role', 'authenticated')::text, true);
  begin perform public.conta_crm_documento_firma_guardar(em, '{"nombre": "X"}'); raise exception 'PRUEBA EMB9 · 5: la cambia otra cuenta.'; exception when others then if sqlerrm like 'PRUEBA%' then raise; end if; end;
  set local role authenticated; select count(*) into n from public.conta_crm_documento_firma where company_id = em; reset role;
  if n <> 0 then raise exception 'PRUEBA EMB9 · 5: otra cuenta ve la firma.'; end if;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', yo, 'role', 'authenticated')::text, true);
  if has_table_privilege('authenticated', 'public.conta_crm_documento_firma', 'insert') then raise exception 'PRUEBA EMB9 · 5: se puede escribir sin la función.'; end if;
  perform public.conta_crm_documento_firma_guardar(em, '{"quitar": true}');
  if exists (select 1 from public.conta_crm_documento_firma where company_id = em) then raise exception 'PRUEBA EMB9 · 5: no se quita.'; end if;
  raise notice 'PRUEBA EMB9: bien.';
end $$;
rollback;
