-- supabase/staging/sql/20261226_3b4gtr_alta_del_cliente_ganado_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261226T2100 (alta del cliente ganado). Todo en una transacción con ROLLBACK, con la cuenta A de las semillas (c01a…).
-- Ningún dato es de nadie: personas y empresas inventadas, el DNI y el IBAN de ejemplo.
--    1. aceptar crea el cliente, su alta y sus tareas, que esperan; echarse atrás lo deja; volver a aceptar no repite nada;
--    2. pagar: la cuota no existe todavía para el cobro, y se enseña en espera;
--    3. el cliente: el enlace no devuelve lo escrito, sin documento no se manda, y lo que manda deja su NIF, su mandato y una tarea sin datos;
--    4. el despacho: quien no es encargado no ve los datos ni decide; sin comprobaciones, sin porqué o con más de un año en alto riesgo no pasa;
--    5. identificado y pagado: la cuota entra desde el mes siguiente, a su precio, una vez; lo que no se puede poner solo, se dice;
--    6. identificado antes de pagar; un segundo presupuesto no pide otra vez la identificación; el mismo NIF no crea otro cliente;
--    7. no seguir: ni cuota ni tareas, y una tarea para decidir si se devuelve el pago;
--    8. un fallo del alta no frena el pago; y los permisos, también entrando como usuario;
--    9. la vuelta atrás, sin altas ya: quita lo nuevo y deja el presupuesto como estaba.
begin;
do $$
declare
  c constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; yo constant uuid := 'c01a0000-0000-4000-8000-0000000000a1'; otro constant uuid := 'c01a0000-0000-4000-8000-0000000000a6'; ajeno constant uuid := 'c01b0000-0000-4000-8000-0000000000f9';
  em uuid; r uuid; r2 uuid; r3 uuid; s1 uuid; s2 uuid; s3 uuid; s4 uuid; k uuid; a public.conta_alta; a2 public.conta_alta; b jsonb; j jsonb; pr uuid; pl uuid; n int; m int; l jsonb; v_pa uuid; dni uuid; t text; f text;
  mes date := date_trunc('month', now() at time zone 'Europe/Madrid')::date; sig date; ella text; el text; persona jsonb; empresa jsonb;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA ALTA: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  sig := (mes + interval '1 month')::date;
  ella := jsonb_build_object('sub', yo, 'role', 'authenticated')::text; el := jsonb_build_object('sub', otro, 'role', 'authenticated')::text;
  update public.conta_crm_regla set activa = false where account_id = c;
  delete from public.conta_crm_rol where account_id = c and user_id = otro;
  insert into public.conta_crm_rol (account_id, user_id, rol) values (c, otro, 'empleado');
  update public.user_profiles set role = 'worker' where account_id = c and user_id = otro;
  select ta.company_id into em from public.treasury_account ta join public.company co on co.id = ta.company_id where co.account_id = c and public._emb5_iban(ta.company_id) is not null limit 1;
  insert into public.conta_gestoria_ajustes (company_id, account_id, cambios_de_tarifa, precios_con_iva, iva_pct) values (em, c, false, true, 21)
  on conflict (company_id) do update set cambios_de_tarifa = false, precios_con_iva = true, iva_pct = 21;
  delete from public.party where account_id = c and tax_id in ('00000000T', 'B00000000');
  update public.conta_crm_tarea_plantilla set archivado_at = now() where account_id = c and (nombre ilike 'alta de cliente%' or titulo ilike 'alta de cliente%');
  insert into public.conta_crm_tarea_plantilla (account_id, nombre, titulo, dias_vence, subtareas) values (c, 'Alta de cliente nuevo', 'Alta de cliente nuevo', 7, '[{"titulo": "Pedir el apoderamiento", "dias_vence": 2}, {"titulo": "Llamar para darle la bienvenida"}]') returning id into pl;
  perform public.conta_crm_crear_objeto(c, 'prospecto', 'Prospecto', 'Prospectos');
  perform public.conta_crm_crear_embudo(c, 'prospecto', 'alta3b', 'Ventas ALTA', '[{"clave": "nuevos", "nombre": "Nuevos"}, {"clave": "pagado", "nombre": "Pagado", "cierre": "ganado"}]');
  r := public.conta_crm_crear_registro(c, 'prospecto', jsonb_build_object('titulo', 'Persona Inventada', 'correo', 'persona.alta@example.org', 'embudo', 'alta3b', 'responsable_id', yo));
  insert into public.conta_servicio (account_id, company_id, clave, nombre, forma) values (c, em, 'alta_a', 'ALTA Asesoría', 'fijo_mes') returning id into s1;
  insert into public.conta_servicio (account_id, company_id, clave, nombre, forma) values (c, em, 'alta_b', 'ALTA Cuentas anuales', 'fijo_anio') returning id into s2;
  insert into public.conta_servicio (account_id, company_id, clave, nombre, forma) values (c, em, 'alta_c', 'ALTA Nóminas', 'por_empleado') returning id into s3;
  insert into public.conta_servicio (account_id, company_id, clave, nombre, forma) values (c, em, 'alta_d', 'ALTA Alta', 'fijo_mes') returning id into s4;
  insert into public.conta_paquete (account_id, company_id, nombre) values (c, em, 'ALTA Todo') returning id into k;
  insert into public.conta_precio (account_id, company_id, servicio_id, forma, periodo, importe, desde) values (c, em, s1, 'fijo', 'mes', 60.5, mes), (c, em, s2, 'fijo', 'anio', 300, mes);
  insert into public.conta_precio (account_id, company_id, servicio_id, forma, importe, desde) values (c, em, s3, 'por_trabajador', 15, mes);
  insert into public.conta_precio (account_id, company_id, paquete_id, forma, periodo, importe, desde) values (c, em, k, 'fijo', 'mes', 100, mes);
  perform set_config('request.jwt.claims', ella, true);

  -- 1 · 60,50 € (50 + IVA: el de la tarifa), 270 € al año (300 − 10 %), nóminas, algo que no está en la tarifa y un alta de una vez.
  l := jsonb_build_array(jsonb_build_object('nombre', 'Asesoría', 'cantidad', 1, 'precio_cent', 5000, 'con_iva', false, 'iva', 21, 'periodo', 'mes', 'tarifa_id', s1),
    jsonb_build_object('nombre', 'ALTA cuentas anuales ', 'cantidad', 1, 'precio_cent', 30000, 'con_iva', true, 'descuento', 10, 'periodo', 'anio'), jsonb_build_object('nombre', 'Nóminas', 'cantidad', 2, 'precio_cent', 1500, 'con_iva', true, 'periodo', 'mes', 'tarifa_id', s3),
    jsonb_build_object('nombre', 'Algo suelto', 'cantidad', 1, 'precio_cent', 1000, 'con_iva', true, 'periodo', 'mes', 'tarifa_id', 'no-vale'), jsonb_build_object('nombre', 'Alta', 'cantidad', 1, 'precio_cent', 4000, 'con_iva', true, 'periodo', 'vez', 'tarifa_id', s4));
  b := public.conta_crm_presupuesto_preparar_lineas(r, em, 'Asesoría y alta', l, 'transferencia'); pr := (b ->> 'id')::uuid;
  if (select lineas -> 0 ->> 'tarifa_id' from public.conta_crm_presupuesto where id = pr) <> s1::text or (select lineas -> 3 ? 'tarifa_id' from public.conta_crm_presupuesto where id = pr) then raise exception 'PRUEBA ALTA · 1: la línea no recuerda su servicio.'; end if;
  update public.conta_crm_presupuesto set estado = 'enviado', enviado_at = now(), canales = '{correo}' where id = pr;
  perform set_config('request.jwt.claims', '', true);
  perform public.conta_crm_presupuesto_responder(b ->> 'enlace', 'acepta');
  select * into a from public.conta_alta where presupuesto_id = pr;
  if a.id is null or not a.cliente_nuevo or a.estado <> 'esperando' or a.pagado_at is not null then raise exception 'PRUEBA ALTA · 1: aceptar no abre el alta: %.', to_jsonb(a); end if;
  if (select party_id from public.conta_crm_registro where id = r) <> a.party_id or (select name from public.party where id = a.party_id) <> 'Persona Inventada' then raise exception 'PRUEBA ALTA · 1: el cliente no queda en su ficha.'; end if;
  select count(*), count(*) filter (where estado = 'esperando' and party_id = a.party_id) into n, m from public.conta_crm_tarea where id = a.tareas_id or padre_id = a.tareas_id;
  if n <> 3 or m <> 3 then raise exception 'PRUEBA ALTA · 1: % tareas, % esperando.', n, m; end if;
  perform public.conta_crm_presupuesto_responder(b ->> 'enlace', 'rechaza', 'Me lo pienso');
  if (select estado from public.conta_alta where id = a.id) <> 'cancelado' or exists (select 1 from public.conta_crm_tarea where (id = a.tareas_id or padre_id = a.tareas_id) and estado <> 'cancelada') then raise exception 'PRUEBA ALTA · 1: echarse atrás no lo deja.'; end if;
  if public.conta_alta_enlace_de(b ->> 'enlace') is not null then raise exception 'PRUEBA ALTA · 1: el enlace vale aunque se haya echado atrás.'; end if;
  perform public.conta_crm_presupuesto_responder(b ->> 'enlace', 'acepta');
  select * into a from public.conta_alta where presupuesto_id = pr;
  if a.estado <> 'esperando' or (select count(*) from public.conta_alta where registro_id = r) <> 1 or (select count(*) from public.party where account_id = c and name = 'Persona Inventada') <> 1 then raise exception 'PRUEBA ALTA · 1: volver a aceptar repite algo.'; end if;

  -- 2
  perform set_config('request.jwt.claims', ella, true);
  perform public.conta_crm_presupuesto_pagado(pr, 'transferencia');
  select * into a from public.conta_alta where id = a.id;
  if a.pagado_at is null or a.cuota_at is not null then raise exception 'PRUEBA ALTA · 2: el pago no se apunta, o pone la cuota.'; end if;
  if exists (select 1 from public.conta_linea where party_id = a.party_id) or exists (select 1 from public.conta_precio where party_id = a.party_id) then raise exception 'PRUEBA ALTA · 2: hay una cuota sin identificar al cliente.'; end if;
  j := public.conta_alta_de_cliente(c, a.party_id) -> 0;
  if jsonb_array_length(j -> 'cuota') <> 4 or j #>> '{cuota,0,modo}' <> 'cuota' or (j #>> '{cuota,0,propio}')::boolean or (j #>> '{cuota,0,desde}')::date <> sig or (j #>> '{cuota,0,importe}')::numeric <> 60.5
     or j #>> '{cuota,1,modo}' <> 'cuota' or not (j #>> '{cuota,1,propio}')::boolean or (j #>> '{cuota,1,importe}')::numeric <> 270 or (j #>> '{cuota,1,desde}')::date <> (mes + interval '1 year')::date
     or j #>> '{cuota,2,modo}' <> 'a_mano' or j #>> '{cuota,3,modo}' <> 'a_mano' then raise exception 'PRUEBA ALTA · 2: la cuota en espera sale %.', j -> 'cuota'; end if;
  if (j #>> '{tareas,total}')::int <> 2 or (j #>> '{tareas,hechas}')::int <> 0 then raise exception 'PRUEBA ALTA · 2: las tareas salen %.', j -> 'tareas'; end if;

  -- 3 · El cliente, sin sesión.
  perform set_config('request.jwt.claims', '', true);
  if public.conta_alta_enlace_de(b ->> 'enlace') <> a.token or public.conta_alta_enlace_de(repeat('0', 64)) is not null then raise exception 'PRUEBA ALTA · 3: el enlace para identificarse no es el suyo.'; end if;
  if public.conta_alta_entrar('nada') ->> 'estado' <> 'no_existe' or public.conta_alta_entrar(repeat('0', 32)) ->> 'estado' <> 'no_existe' then raise exception 'PRUEBA ALTA · 3: entra con cualquier llave.'; end if;
  j := public.conta_alta_entrar(a.token);
  if j ->> 'estado' <> 'dentro' or not (j ->> 'pide_cuenta')::boolean or j ? 'datos' then raise exception 'PRUEBA ALTA · 3: al entrar sale %.', j; end if;
  persona := '{"tipo": "persona", "nombre": "Persona Inventada De Prueba", "nif": "00000000-t", "nacimiento": "1980-01-01", "actividad": "Bar", "cuenta_propia": true, "cargo_publico": false}';
  begin perform public.conta_alta_enviar(a.id, persona, null, false, '203.0.113.1', 'Prueba'); raise exception 'PRUEBA ALTA · 3: se manda sin documento.'; exception when sqlstate '22023' then null; end;
  dni := (public.conta_alta_papel_pedir(a.id, 'dni_delante', 'dni.jpg', 'image/jpeg', 1000) ->> 'id')::uuid;
  begin perform public.conta_alta_enviar(a.id, persona, null, false, '203.0.113.1', 'Prueba'); raise exception 'PRUEBA ALTA · 3: vale un documento que no ha llegado.'; exception when sqlstate '22023' then null; end;
  perform public.conta_alta_papel_subido(a.id, dni, 'image/jpeg', 1000);
  begin perform public.conta_alta_enviar(a.id, persona, 'ES0000000000000000000000', true, '203.0.113.1', 'Prueba'); raise exception 'PRUEBA ALTA · 3: vale un IBAN malo.'; exception when sqlstate '22023' then null; end;
  begin perform public.conta_alta_enviar(a.id, persona, 'ES9121000418450200051332', false, '203.0.113.1', 'Prueba'); raise exception 'PRUEBA ALTA · 3: firma el mandato sin aceptarlo.'; exception when sqlstate '22023' then null; end;
  perform public.conta_alta_enviar(a.id, persona, 'ES9121000418450200051332', true, '203.0.113.1', 'Prueba');
  select * into a from public.conta_alta where id = a.id;
  if a.estado <> 'enviado' or (select tax_id from public.party where id = a.party_id) <> '00000000T' or (a.datos ->> 'nif_de_otro')::boolean then raise exception 'PRUEBA ALTA · 3: lo mandado no queda: %.', to_jsonb(a); end if;
  if not exists (select 1 from public.conta_mandato where party_id = a.party_id and status = 'firmado' and signed_ip = '203.0.113.1') or (select iban from public.customer_fiscal where party_id = a.party_id) is null then raise exception 'PRUEBA ALTA · 3: el mandato no queda firmado.'; end if;
  if a.datos::text ~ 'ES9121' then raise exception 'PRUEBA ALTA · 3: el IBAN entero queda en los datos del alta.'; end if;
  select titulo || coalesce(detalle, '') into t from public.conta_crm_tarea where id = a.revisar_tarea_id and responsable_id = yo and party_id = a.party_id;
  if t is null or t ~ '00000000|1980' then raise exception 'PRUEBA ALTA · 3: la tarea de revisar sale %.', t; end if;
  if public.conta_alta_entrar(a.token) ->> 'estado' <> 'enviado' then raise exception 'PRUEBA ALTA · 3: ya enviado, el enlace sigue abierto.'; end if;
  begin perform public.conta_alta_papel_quitar(a.id, dni); raise exception 'PRUEBA ALTA · 3: ya enviado, se quita un documento.'; exception when sqlstate '22023' then null; end;

  -- 4
  perform set_config('request.jwt.claims', el, true);
  j := public.conta_alta_de_cliente(c, a.party_id) -> 0;
  if j ? 'datos' or j ? 'papeles' or j ? 'token' or (j ->> 'puedo')::boolean then raise exception 'PRUEBA ALTA · 4: un empleado ve %.', j; end if;
  begin perform public.conta_alta_decidir(a.id, 'identificar', '{"riesgo": "normal", "porque": "x", "revisar_el": "2099-01-01"}'); raise exception 'PRUEBA ALTA · 4: decide un empleado.'; exception when insufficient_privilege then null; end;
  begin perform public.conta_alta_papel_visto(dni); raise exception 'PRUEBA ALTA · 4: abre el DNI un empleado.'; exception when insufficient_privilege then null; end;
  if c = any (public._conta_alta_cuentas()) then raise exception 'PRUEBA ALTA · 4: el almacén deja leer a un empleado.'; end if;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', ajeno, 'role', 'authenticated')::text, true);
  begin perform public.conta_alta_de_cliente(c, a.party_id); raise exception 'PRUEBA ALTA · 4: lo ve otra cuenta.'; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims', ella, true);
  if not c = any (public._conta_alta_cuentas()) then raise exception 'PRUEBA ALTA · 4: el administrador no puede leer el almacén.'; end if;
  perform public.conta_alta_papel_visto(dni);
  begin perform public.conta_alta_decidir(a.id, 'identificar', jsonb_build_object('riesgo', 'normal', 'porque', 'Negocio del barrio', 'revisar_el', mes + 1000)); raise exception 'PRUEBA ALTA · 4: vale sin mirar las sanciones.'; exception when sqlstate '22023' then null; end;
  perform public.conta_alta_comprobar(a.id, 'sanciones', 'No está en ninguna');
  begin perform public.conta_alta_decidir(a.id, 'identificar', jsonb_build_object('riesgo', 'normal', 'revisar_el', mes + 1000)); raise exception 'PRUEBA ALTA · 4: vale sin decir por qué.'; exception when sqlstate '22023' then null; end;
  begin perform public.conta_alta_decidir(a.id, 'identificar', jsonb_build_object('riesgo', 'alto', 'porque', 'x', 'revisar_el', mes + 1000)); raise exception 'PRUEBA ALTA · 4: riesgo alto a tres años.'; exception when sqlstate '22023' then null; end;
  perform public.conta_alta_decidir(a.id, 'pedir', '{"que": "La otra cara del DNI"}');
  j := public.conta_alta_entrar(a.token);
  if j ->> 'estado' <> 'dentro' or j ->> 'se_le_pide' <> 'La otra cara del DNI' or j ? 'datos' or (j ->> 'pide_cuenta')::boolean then raise exception 'PRUEBA ALTA · 4: al pedirle algo más sale %.', j; end if;
  begin perform public.conta_alta_papel_quitar(a.id, dni); raise exception 'PRUEBA ALTA · 4: se quita un documento ya abierto.'; exception when sqlstate '22023' then null; end;
  perform public.conta_alta_enviar(a.id, '{"respuesta": "Ya está subida"}', null, false, '203.0.113.1', 'Prueba');
  if (select datos ->> 'respuesta' || (datos ->> 'nif') from public.conta_alta where id = a.id) <> 'Ya está subida00000000-t' then raise exception 'PRUEBA ALTA · 4: al completar se pierde lo de antes.'; end if;
  if (select count(*) from public.conta_crm_tarea where party_id = a.party_id and titulo like 'Revisar la identificación%') <> 1 then raise exception 'PRUEBA ALTA · 4: repite la tarea de revisar.'; end if;

  -- 5 · Con la tarifa apagada queda identificado y la cuota sigue en espera, diciéndolo; al encenderla, entra.
  j := public.conta_alta_decidir(a.id, 'identificar', jsonb_build_object('riesgo', 'normal', 'porque', 'Negocio del barrio', 'revisar_el', mes + 1000));
  if j ->> 'cuota_en_espera' is null or exists (select 1 from public.conta_linea where party_id = a.party_id) then raise exception 'PRUEBA ALTA · 5: con la tarifa apagada, %.', j; end if;
  if (select estado from public.conta_crm_tarea where id = a.tareas_id) <> 'pendiente' or (select estado from public.conta_crm_tarea where id = a.revisar_tarea_id) <> 'hecha' then raise exception 'PRUEBA ALTA · 5: las tareas no echan a andar.'; end if;
  update public.conta_gestoria_ajustes set cambios_de_tarifa = true where company_id = em;
  perform public.conta_alta_cuota(a.id, false); perform public.conta_alta_cuota(a.id, false);
  if (select count(*) from public.conta_linea where party_id = a.party_id) <> 2 then raise exception 'PRUEBA ALTA · 5: cuotas puestas: %.', (select count(*) from public.conta_linea where party_id = a.party_id); end if;
  if not exists (select 1 from public.conta_linea where party_id = a.party_id and servicio_id = s1 and desde = sig and importe_propio is null and tipo = 'cuota') or exists (select 1 from public.conta_precio where party_id = a.party_id and servicio_id = s1) then raise exception 'PRUEBA ALTA · 5: la de la tarifa no va a precio de tarifa.'; end if;
  if (select importe from public.conta_precio where party_id = a.party_id and servicio_id = s2 and forma = 'fijo' and periodo = 'anio' and desde = (mes + interval '1 year')::date) <> 270 then raise exception 'PRUEBA ALTA · 5: la anual no lleva su precio.'; end if;
  if public.conta_linea_al_mes((select id from public.conta_linea where party_id = a.party_id and servicio_id = s1), sig) <> 60.5 or coalesce(public.conta_linea_al_mes((select id from public.conta_linea where party_id = a.party_id and servicio_id = s1), mes), 0) not in (0, 60.5) then raise exception 'PRUEBA ALTA · 5: al mes sale %.', public.conta_linea_al_mes((select id from public.conta_linea where party_id = a.party_id and servicio_id = s1), sig); end if;

  -- 6 · Otro presupuesto del mismo cliente: identificado ya, solo añade. Y otra ficha con su NIF: el mismo cliente.
  b := public.conta_crm_presupuesto_preparar_lineas(r, em, 'Paquete', jsonb_build_array(jsonb_build_object('nombre', 'Todo', 'cantidad', 1, 'precio_cent', 9000, 'con_iva', true, 'periodo', 'mes', 'tarifa_id', k)), 'transferencia');
  update public.conta_crm_presupuesto set estado = 'enviado', enviado_at = now(), canales = '{correo}' where id = (b ->> 'id')::uuid;
  perform public.conta_crm_presupuesto_pagado((b ->> 'id')::uuid, 'efectivo');
  select * into a2 from public.conta_alta where presupuesto_id = (b ->> 'id')::uuid;
  if a2.estado <> 'identificado' or a2.vale_la_de <> a.id or a2.tareas_id is not null or a2.cuota_at is null then raise exception 'PRUEBA ALTA · 6: al segundo presupuesto, %.', to_jsonb(a2); end if;
  if not exists (select 1 from public.conta_cliente_paquete where party_id = a.party_id and paquete_id = k and desde = sig) or (select importe from public.conta_precio where party_id = a.party_id and paquete_id = k) <> 90 then raise exception 'PRUEBA ALTA · 6: el paquete no entra a su precio.'; end if;
  r2 := public.conta_crm_crear_registro(c, 'prospecto', jsonb_build_object('titulo', 'La misma persona', 'nif', '00000000T', 'embudo', 'alta3b', 'responsable_id', yo));
  b := public.conta_crm_presupuesto_preparar_lineas(r2, em, 'Asesoría', jsonb_build_array(jsonb_build_object('nombre', 'Asesoría', 'cantidad', 1, 'precio_cent', 5000, 'con_iva', false, 'periodo', 'mes', 'tarifa_id', s1)), 'transferencia');
  update public.conta_crm_presupuesto set estado = 'enviado', enviado_at = now(), canales = '{correo}' where id = (b ->> 'id')::uuid;
  perform public.conta_crm_presupuesto_pagado((b ->> 'id')::uuid, 'efectivo');
  select * into a2 from public.conta_alta where presupuesto_id = (b ->> 'id')::uuid;
  if a2.party_id <> a.party_id or a2.cliente_nuevo then raise exception 'PRUEBA ALTA · 6: el mismo NIF crea otro cliente.'; end if;
  if a2.cuota #>> '{0,modo}' <> 'a_mano' or (select count(*) from public.conta_linea where party_id = a.party_id and servicio_id = s1) <> 1 then raise exception 'PRUEBA ALTA · 6: cobra dos veces el mismo servicio: %.', a2.cuota; end if;
  -- Lo que se pone a mano se da por puesto: se deja de avisar y no se cobra nada nuevo.
  perform public.conta_alta_cuota(a2.id, true);
  if (select cuota #>> '{0,modo}' from public.conta_alta where id = a2.id) <> 'puesta' or (select count(*) from public.conta_linea where party_id = a.party_id and servicio_id = s1) <> 1 then raise exception 'PRUEBA ALTA · 6: lo puesto a mano no se apunta bien.'; end if;

  -- 7 · Una empresa que se identifica antes de pagar, y otra con la que no se sigue.
  r3 := public.conta_crm_crear_registro(c, 'prospecto', jsonb_build_object('titulo', 'Empresa Inventada', 'embudo', 'alta3b', 'responsable_id', yo));
  b := public.conta_crm_presupuesto_preparar_lineas(r3, em, 'Asesoría', jsonb_build_array(jsonb_build_object('nombre', 'Asesoría', 'cantidad', 1, 'precio_cent', 5000, 'con_iva', false, 'periodo', 'mes', 'tarifa_id', s1)), 'transferencia');
  update public.conta_crm_presupuesto set estado = 'enviado', enviado_at = now(), canales = '{correo}' where id = (b ->> 'id')::uuid;
  perform set_config('request.jwt.claims', '', true);
  perform public.conta_crm_presupuesto_responder(b ->> 'enlace', 'acepta');
  select * into a2 from public.conta_alta where presupuesto_id = (b ->> 'id')::uuid;
  empresa := '{"tipo": "empresa", "nombre": "Empresa Inventada, S.L.", "nif": "B00000000", "representante": {"nombre": "Persona Inventada", "nif": "00000000T"}, "titulares": []}';
  perform public.conta_alta_papel_subido(a2.id, (public.conta_alta_papel_pedir(a2.id, 'dni_delante', 'dni.pdf', 'application/pdf', 10) ->> 'id')::uuid, 'application/pdf', 10);
  begin perform public.conta_alta_enviar(a2.id, empresa, null, false, null, null); raise exception 'PRUEBA ALTA · 7: una empresa sin escrituras.'; exception when sqlstate '22023' then null; end;
  perform public.conta_alta_papel_subido(a2.id, (public.conta_alta_papel_pedir(a2.id, 'escrituras', 'e.pdf', 'application/pdf', 10) ->> 'id')::uuid, 'application/pdf', 10);
  perform public.conta_alta_enviar(a2.id, empresa, null, false, null, null);
  perform set_config('request.jwt.claims', ella, true);
  perform public.conta_alta_comprobar(a2.id, 'sanciones', 'No está');
  begin perform public.conta_alta_decidir(a2.id, 'identificar', jsonb_build_object('riesgo', 'normal', 'porque', 'x', 'revisar_el', mes + 1000)); raise exception 'PRUEBA ALTA · 7: vale sin el registro de titulares.'; exception when sqlstate '22023' then null; end;
  perform public.conta_alta_comprobar(a2.id, 'titulares', 'Coincide');
  j := public.conta_alta_decidir(a2.id, 'identificar', jsonb_build_object('riesgo', 'normal', 'porque', 'x', 'revisar_el', mes + 1000));
  if exists (select 1 from public.conta_linea where party_id = a2.party_id) then raise exception 'PRUEBA ALTA · 7: la cuota entra sin pagar.'; end if;
  perform public.conta_crm_presupuesto_pagado((b ->> 'id')::uuid, 'transferencia');
  if not exists (select 1 from public.conta_linea where party_id = a2.party_id and servicio_id = s1 and desde = sig) then raise exception 'PRUEBA ALTA · 7: identificado y luego pagado, la cuota no entra.'; end if;
  r3 := public.conta_crm_crear_registro(c, 'prospecto', jsonb_build_object('titulo', 'Otra Inventada', 'embudo', 'alta3b', 'responsable_id', yo));
  b := public.conta_crm_presupuesto_preparar(r3, em, 'Asesoría', 6000, 'transferencia');
  update public.conta_crm_presupuesto set estado = 'enviado', enviado_at = now(), canales = '{correo}' where id = (b ->> 'id')::uuid;
  perform public.conta_crm_presupuesto_pagado((b ->> 'id')::uuid, 'transferencia');
  select * into a2 from public.conta_alta where presupuesto_id = (b ->> 'id')::uuid;
  perform public.conta_alta_decidir(a2.id, 'no_seguir', '{"porque": "No quiere identificarse"}');
  if (select estado from public.conta_alta where id = a2.id) <> 'rechazado' or (select estado from public.conta_crm_tarea where id = a2.tareas_id) <> 'cancelada'
     or not exists (select 1 from public.conta_crm_tarea where party_id = a2.party_id and titulo like 'Decidir si se devuelve%') then raise exception 'PRUEBA ALTA · 7: no seguir no lo deja bien.'; end if;

  -- 8 · Con las tareas rotas a propósito, el pago queda igual y la ficha lo dice.
  update public.conta_crm_tarea_plantilla set subtareas = '[{"titulo": ""}]' where id = pl;
  r3 := public.conta_crm_crear_registro(c, 'prospecto', jsonb_build_object('titulo', 'Con fallo', 'embudo', 'alta3b', 'responsable_id', yo));
  b := public.conta_crm_presupuesto_preparar(r3, em, 'Asesoría', 6000, 'transferencia');
  update public.conta_crm_presupuesto set estado = 'enviado', enviado_at = now(), canales = '{correo}' where id = (b ->> 'id')::uuid;
  perform public.conta_crm_presupuesto_pagado((b ->> 'id')::uuid, 'transferencia');
  if (select estado from public.conta_crm_presupuesto where id = (b ->> 'id')::uuid) <> 'pagado' or exists (select 1 from public.conta_alta where presupuesto_id = (b ->> 'id')::uuid)
     or not exists (select 1 from public.conta_crm_actividad where registro_id = r3 and datos ->> 'texto' like 'No se ha podido dar de alta%') then raise exception 'PRUEBA ALTA · 8: un fallo del alta no se lleva bien.'; end if;
  foreach f in array array['conta_alta_entrar', 'conta_alta_enviar', 'conta_alta_papel_pedir', 'conta_alta_papel_de', 'conta_alta_papel_subido', 'conta_alta_papel_quitar', '_conta_alta_cuota_poner', '_conta_alta_empezar'] loop
    if exists (select 1 from pg_proc p where p.proname = f and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))) then raise exception 'PRUEBA ALTA · 8: % la puede llamar cualquiera.', f; end if;
  end loop;
  foreach f in array array['conta_alta_de_cliente', 'conta_alta_decidir', 'conta_alta_comprobar', 'conta_alta_cuota', 'conta_alta_enlace_nuevo', 'conta_alta_papel_visto'] loop
    if exists (select 1 from pg_proc p where p.proname = f and has_function_privilege('anon', p.oid, 'execute')) then raise exception 'PRUEBA ALTA · 8: % sin sesión.', f; end if;
  end loop;
  if has_table_privilege('authenticated', 'public.conta_alta', 'select') or has_table_privilege('anon', 'public.conta_alta_papel', 'select') then raise exception 'PRUEBA ALTA · 8: las tablas se leen directamente.'; end if;
  perform set_config('request.jwt.claims', ella, true);
  set local role authenticated;
  if jsonb_array_length(public.conta_alta_de_cliente(c, a.party_id)) <> 3 then raise exception 'PRUEBA ALTA · 8: como usuario no se ven las altas.'; end if;
  begin perform 1 from public.conta_alta; raise exception 'PRUEBA ALTA · 8: como usuario se lee la tabla.'; exception when insufficient_privilege then null; end;
  reset role;
end $$;

-- 9 · Con datos se niega (y no se puede probar aquí sin cortar la prueba); sin ellos, lo quita todo.
delete from public.conta_alta_papel where true; delete from public.conta_alta where true;
\i supabase/vuelta-atras/20261226T2100_3b4gtr_alta_del_cliente_ganado.down.sql
do $$ begin
  if to_regclass('public.conta_alta') is not null or exists (select 1 from pg_proc where proname ~ '^_?conta_alta_' and proname !~ 'bloque|recibida' and prosrc like '%conta_alta_papel%') then raise exception 'PRUEBA ALTA · 9: la vuelta atrás deja algo.'; end if;
  if (select prosrc from pg_proc where proname = 'conta_crm_presupuesto_preparar_lineas') like '%tarifa_id%' then raise exception 'PRUEBA ALTA · 9: la función no vuelve a la de antes.'; end if;
  raise notice 'PRUEBA ALTA: bien.';
end $$;
rollback;
