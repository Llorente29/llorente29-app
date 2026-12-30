-- supabase/staging/sql/20261230_vvtwk1_ven2_ventas_en_papel_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261230T1800 (VEN2 · las ventas de los clientes que llegan en papel) y de su vuelta atrás. Todo en una transacción con ROLLBACK. Todo inventado.
-- sin usuario: son funciones internas, solo del servicio.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA VEN2: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
\i supabase/migrations/20261230T1800_vvtwk1_ven2_ventas_en_papel.sql
\i supabase/migrations/20261230T1800_vvtwk1_ven2_ventas_en_papel.sql
\i supabase/migrations/20261230T1810_vvtwk1_ven2_las_cuarenta.sql
set local session_replication_role = replica;

insert into public.accounts (id, name, slug) values ('7a0e2000-0000-4000-8000-0000000000a0', 'Gestoría de Prueba VEN2', 'prueba-ven2');
insert into public.company (id, account_id, legal_name, tax_id, is_active) values
  ('7a0e2000-0000-4000-8000-0000000000b0', '7a0e2000-0000-4000-8000-0000000000a0', 'Persona Inventada Uno', 'B00000034', true),
  ('7a0e2000-0000-4000-8000-0000000000c0', '7a0e2000-0000-4000-8000-0000000000a0', 'Persona Inventada Dos', 'B00000042', true);
insert into public.conta_erp10_salida_empresa (company_id, account_id, encendida, codigo_erp10, largo_subcuenta, desde) values
  ('7a0e2000-0000-4000-8000-0000000000b0', '7a0e2000-0000-4000-8000-0000000000a0', true, '99901', 8, '2026-10-01'),
  ('7a0e2000-0000-4000-8000-0000000000c0', '7a0e2000-0000-4000-8000-0000000000a0', false, '99902', 8, '2026-10-01');
insert into public.account_connector (id, account_id, company_id, connector_id, scope, status, external_account_id)
select gen_random_uuid(), '7a0e2000-0000-4000-8000-0000000000a0', c, (select id from public.connector where code = 'erp10'), 'company', 'connected', '99901'
  from unnest(array['7a0e2000-0000-4000-8000-0000000000b0', '7a0e2000-0000-4000-8000-0000000000c0']::uuid[]) c;
insert into public.conta_drive_carpeta (id, account_id, company_id, folder_id, nombre, desde, automatica) values
  ('7a0e2000-0000-4000-8000-0000000000d0', '7a0e2000-0000-4000-8000-0000000000a0', '7a0e2000-0000-4000-8000-0000000000b0', 'carpeta-ven2', 'Prueba', '2026-10-01', true);

-- Un fichero de Drive con su lectura.
create function pg_temp.papel(p int, p_emp text, p_fecha text, p_total numeric, p_texto text default 'La ha emitido el propio cliente: no es una factura recibida.') returns uuid language plpgsql as $$
declare a constant uuid := '7a0e2000-0000-4000-8000-0000000000a0'; e uuid := ('7a0e2000-0000-4000-8000-0000000000' || p_emp)::uuid;
        f uuid := ('7a0e2000-0000-4000-8000-00000000f' || lpad(p::text, 3, '0'))::uuid; i uuid := gen_random_uuid(); s uuid := gen_random_uuid();
begin
  insert into public.goods_receipt_ai_session (id, account_id, validation) values (s, a, jsonb_build_object('factura', jsonb_build_object('factura',
    jsonb_build_object('numero', 'V-' || p, 'fecha', p_fecha, 'total', p_total))));
  insert into public.document_inbox (id, account_id, company_id, channel, status, file_bucket, file_path, ai_session_id) values (i, a, e, 'subida', 'no_es_factura', 'receipt-uploads', a || '/x/' || p || '.pdf', s);
  insert into public.conta_drive_fichero (id, carpeta_id, account_id, company_id, drive_id, md5, inbox_id, estado, texto, intentos, intentos_documento)
  values (f, '7a0e2000-0000-4000-8000-0000000000d0', a, e, 'd' || p, 'm' || p, i, 'no_es_factura', p_texto, 1, 0);
  return f;
end $$;
select pg_temp.papel(1, 'b0', '2026-10-05', 121), pg_temp.papel(2, 'b0', '2026-11-05', 242), pg_temp.papel(3, 'b0', '2026-09-30', 50), pg_temp.papel(4, 'c0', '2026-11-05', 60),
       pg_temp.papel(5, 'b0', '2026-11-06', 70, 'Es una nómina.'), pg_temp.papel(6, 'b0', '2026-12-05', 363);
set local session_replication_role = origin;

-- Lo que hace la función: lee la cola y reserva con lo que ha leído.
create function pg_temp.reserva(p uuid) returns boolean language sql as $$ select public.conta_venta_papel_reservar(p, (select cambiada_en from public.conta_venta_papel where id = p)) $$;
create function pg_temp.salen() returns uuid[] language sql as $$ select coalesce(array_agg(id), '{}') from public.conta_venta_papel_pendientes(20) $$;
create function pg_temp.pasa(p uuid, p_rato interval) returns void language sql as $$ update public.conta_venta_papel set cambiada_en = now() - p_rato where id = p $$;
do $$
declare v_f uuid[]; n int; v1 uuid; v2 uuid; v6 uuid; v_leida timestamptz;
  f constant text := '7a0e2000-0000-4000-8000-00000000f00';
begin
  select array_agg((f || x)::uuid) into v_f from generate_series(1, 6) x;
  -- 1 · Se proponen las que son: ni la de septiembre ni lo que no es una venta. Nada sale sin darla por buena.
  n := public._conta_venta_papel_pedir(v_f);
  if n <> 4 then raise exception 'PRUEBA VEN2 · se proponen % y son 4.', n; end if;
  if pg_temp.salen() <> '{}' then raise exception 'PRUEBA VEN2 · sale una propuesta.'; end if;
  n := public._conta_venta_papel_pedir(v_f, 'lista');
  if n <> 4 or public._conta_venta_papel_pedir(v_f, 'lista') <> 0 then raise exception 'PRUEBA VEN2 · dar por buenas: %.', n; end if;
  select id into v1 from public.conta_venta_papel where fichero_id = (f || 1)::uuid;
  select id into v2 from public.conta_venta_papel where fichero_id = (f || 2)::uuid;
  select id into v6 from public.conta_venta_papel where fichero_id = (f || 6)::uuid;
  -- 2 · La primera de la empresa sale sola; la de la empresa con la salida apagada, no. Lleva los números de los demás papeles de la suya.
  if pg_temp.salen() <> array[v1] then raise exception 'PRUEBA VEN2 · tenía que salir solo la primera.'; end if;
  if (select array(select unnest(otras) order by 1) from public.conta_venta_papel_pendientes(20)) <> array['V-2', 'V-6'] then raise exception 'PRUEBA VEN2 · no dice los otros papeles.'; end if;
  -- Dos pasadas han leído lo mismo: solo una la reserva, y mientras va no sale otra.
  select cambiada_en into v_leida from public.conta_venta_papel where id = v1;
  if not public.conta_venta_papel_reservar(v1, v_leida) or public.conta_venta_papel_reservar(v1, v_leida) then raise exception 'PRUEBA VEN2 · la reservan dos.'; end if;
  if pg_temp.salen() <> '{}' then raise exception 'PRUEBA VEN2 · sale otra mientras va la primera.'; end if;
  -- Cortada a medias: vuelve ella, como reintento.
  perform pg_temp.pasa(v1, interval '11 minutes');
  if pg_temp.salen() <> array[v1] then raise exception 'PRUEBA VEN2 · la cortada no vuelve.'; end if;
  -- Se apunta antes de escribir: desde entonces es un reintento, aunque se vuelva a pedir.
  if (select bool_or(reintento) from public.conta_venta_papel_pendientes(20)) then raise exception 'PRUEBA VEN2 · reintento sin haber escrito.'; end if;
  perform public.conta_venta_papel_alta(v1);
  perform pg_temp.pasa(v1, interval '11 minutes');
  if not (select bool_and(reintento) from public.conta_venta_papel_pendientes(20)) then raise exception 'PRUEBA VEN2 · no sabe que pudo escribirse.'; end if;
  -- 3 · Si ya estaba en ERP10, no prueba el camino: la siguiente vuelve a ser la primera.
  perform public.conta_venta_papel_marcar(v1, 'entrada', 'Ya está en ERP10.', 28, 1, false);
  if (select texto from public.conta_drive_fichero where id = (f || 1)::uuid) <> 'Su venta ya está en los libros: la n.º 28 de ERP10.' then raise exception 'PRUEBA VEN2 · el fichero no lo dice.'; end if;
  if pg_temp.salen() <> array[v2] then raise exception 'PRUEBA VEN2 · tras una que ya estaba, tenía que salir una.'; end if;
  -- La que escribe la cola sí: las demás esperan a verla de vuelta, con su total.
  if not pg_temp.reserva(v2) then raise exception 'PRUEBA VEN2 · no se reserva.'; end if;
  perform public.conta_venta_papel_marcar(v2, 'entrada', null, 29, 1, true);
  if pg_temp.salen() <> '{}' then raise exception 'PRUEBA VEN2 · no espera a que vuelva la primera.'; end if;
  set local session_replication_role = replica;
  insert into public.conta_estimacion_emitida (account_id, company_id, ejercicio, numero, actividad_erp10, fecha, grupo, total)
  values ('7a0e2000-0000-4000-8000-0000000000a0', '7a0e2000-0000-4000-8000-0000000000b0', 2026, 29, 1, '2026-11-05', '01', 999);
  if pg_temp.salen() <> '{}' then raise exception 'PRUEBA VEN2 · vuelve con otro total y sigue.'; end if;
  update public.conta_estimacion_emitida set total = 242.01 where company_id = '7a0e2000-0000-4000-8000-0000000000b0';
  set local session_replication_role = origin;
  if pg_temp.salen() <> array[v6] then raise exception 'PRUEBA VEN2 · no salen las demás.'; end if;
  -- 4 · Una que falla vuelve a los cinco minutos; a la tercera, parada y se vuelve a poder pedir.
  for i in 1..3 loop
    if not pg_temp.reserva(v6) then raise exception 'PRUEBA VEN2 · no se reserva la %ª vez.', i; end if;
    perform public.conta_venta_papel_marcar(v6, 'fallo', 'no contesta');
    if pg_temp.salen() <> '{}' then raise exception 'PRUEBA VEN2 · no espera cinco minutos.'; end if;
    perform pg_temp.pasa(v6, interval '6 minutes');
    if (i < 3) <> (pg_temp.salen() = array[v6]) then raise exception 'PRUEBA VEN2 · la que falla, tras % intentos.', i; end if;
  end loop;
  if (select estado from public.conta_venta_papel where id = v6) <> 'parada' or public._conta_venta_papel_pedir(v_f, 'lista') <> 1 then raise exception 'PRUEBA VEN2 · la que falla tres veces no se puede volver a pedir.'; end if;
  -- Un fallo antes de reservarla también cuenta.
  for i in 1..3 loop perform public.conta_venta_papel_marcar(v6, 'fallo', 'faltan las claves'); end loop;
  if (select estado from public.conta_venta_papel where id = v6) <> 'parada' then raise exception 'PRUEBA VEN2 · falla para siempre sin reservarla.'; end if;
  -- Lo que Sumied ya ha emitido va por su camino.
  perform public._conta_venta_papel_pedir(v_f, 'lista');
  set local session_replication_role = replica;
  insert into public.customer_invoice (id, account_id, company_id, status, series_code, fiscal_year, number, number_text, issue_date, base, tax, total)
  values ('7a0e2000-0000-4000-8000-0000000000e0', '7a0e2000-0000-4000-8000-0000000000a0', '7a0e2000-0000-4000-8000-0000000000b0', 'emitida', '1', 2026, 9, 'V6', '2026-12-05', 300, 63, 1);
  set local session_replication_role = origin;
  if pg_temp.reserva(v6) then raise exception 'PRUEBA VEN2 · sale una que Sumied ya ha emitido.'; end if;
  if (select estado from public.conta_venta_papel where id = v6) <> 'parada' then raise exception 'PRUEBA VEN2 · la emitida en Sumied no se para.'; end if;
  set local session_replication_role = replica;
  delete from public.customer_invoice where id = '7a0e2000-0000-4000-8000-0000000000e0';
  set local session_replication_role = origin;
  -- Lo que lleva un día quieto, avisa; una vez.
  perform public._conta_venta_papel_pedir(v_f, 'lista');
  if public.conta_venta_papel_vigilar() <> 0 then raise exception 'PRUEBA VEN2 · avisa de lo recién pedido.'; end if;
  perform pg_temp.pasa(v6, interval '2 days');
  if public.conta_venta_papel_vigilar() <> 1 then raise exception 'PRUEBA VEN2 · no avisa de lo que no se mueve.'; end if;
  -- Cortada tres veces: parada, no olvidada.
  update public.conta_venta_papel set estado = 'enviando', intentos = 3 where id = v6;
  perform pg_temp.pasa(v6, interval '11 minutes');
  if pg_temp.salen() <> array[v6] or pg_temp.reserva(v6) then raise exception 'PRUEBA VEN2 · la cortada tres veces vuelve a salir.'; end if;
  if (select estado from public.conta_venta_papel where id = v6) <> 'parada' then raise exception 'PRUEBA VEN2 · la cortada tres veces no se para.'; end if;
  -- 5 · Una que ERP10 guarda distinta para a las demás hasta que alguien la mira.
  perform public._conta_venta_papel_pedir(v_f, 'lista'), public.conta_venta_papel_marcar(v2, 'parada', 'ERP10 la guarda distinta: Total.', 29, 1, true);
  if pg_temp.salen() <> '{}' then raise exception 'PRUEBA VEN2 · sigue con una mal guardada.'; end if;
  if public._conta_venta_papel_pedir(array[(f || 2)::uuid], 'lista') <> 0 then raise exception 'PRUEBA VEN2 · se vuelve a pedir una que está en ERP10.'; end if;
  if public._conta_venta_papel_mirada(v6) or not public._conta_venta_papel_mirada(v2) or pg_temp.salen() <> array[v6] then raise exception 'PRUEBA VEN2 · mirada, y no siguen las demás.'; end if;
  begin perform public.conta_venta_papel_marcar(v6, 'entrada'); raise exception 'PRUEBA VEN2 · entra sin número.'; exception when invalid_parameter_value then null; end;
  if has_function_privilege('authenticated', 'public._conta_venta_papel_pedir(uuid[],text,boolean)', 'execute') or has_function_privilege('authenticated', 'public.conta_venta_papel_reservar(uuid,timestamptz)', 'execute')
     or has_table_privilege('authenticated', 'public.conta_venta_papel', 'update') then raise exception 'PRUEBA VEN2 · lo puede tocar cualquiera.'; end if;
  raise notice 'PRUEBA VEN2: la primera sola, las demás al verla volver, y nada dos veces.';
end $$;

\i supabase/vuelta-atras/20261230T1810_vvtwk1_ven2_las_cuarenta.down.sql
\i supabase/vuelta-atras/20261230T1800_vvtwk1_ven2_ventas_en_papel.down.sql
do $$ begin
  if to_regclass('public.conta_venta_papel') is not null or to_regprocedure('public.conta_venta_papel_pendientes(integer)') is not null then raise exception 'PRUEBA VEN2 · quedan cosas tras la vuelta atrás.'; end if;
  raise notice 'PRUEBA VEN2: la vuelta atrás, limpia.';
end $$;
rollback;
