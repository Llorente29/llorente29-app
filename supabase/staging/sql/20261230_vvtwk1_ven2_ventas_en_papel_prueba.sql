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

do $$
declare v_f uuid[]; n int; v1 uuid; v2 uuid; v6 uuid;
  f constant text := '7a0e2000-0000-4000-8000-00000000f00';
begin
  select array_agg((f || x)::uuid) into v_f from generate_series(1, 6) x;
  -- 1 · Se proponen las que son: ni la de septiembre ni lo que no es una venta. Nada sale sin darla por buena.
  n := public._conta_venta_papel_pedir(v_f);
  if n <> 4 then raise exception 'PRUEBA VEN2 · se proponen % y son 4.', n; end if;
  if exists (select 1 from public.conta_venta_papel_pendientes(20)) then raise exception 'PRUEBA VEN2 · sale una propuesta.'; end if;
  n := public._conta_venta_papel_pedir(v_f, 'lista');
  if n <> 4 or public._conta_venta_papel_pedir(v_f, 'lista') <> 0 then raise exception 'PRUEBA VEN2 · dar por buenas: %.', n; end if;
  select id into v1 from public.conta_venta_papel where fichero_id = (f || 1)::uuid;
  select id into v2 from public.conta_venta_papel where fichero_id = (f || 2)::uuid;
  select id into v6 from public.conta_venta_papel where fichero_id = (f || 6)::uuid;
  -- 2 · La primera de la empresa sale sola; la de la empresa con la salida apagada, no.
  if (select array_agg(id) from public.conta_venta_papel_pendientes(20)) is distinct from array[v1] then raise exception 'PRUEBA VEN2 · tenía que salir solo la primera.'; end if;
  perform public.conta_venta_papel_marcar(v1, 'enviando');
  if exists (select 1 from public.conta_venta_papel_pendientes(20)) then raise exception 'PRUEBA VEN2 · sale otra mientras va la primera.'; end if;
  -- Cortada a medias: vuelve ella, como reintento.
  update public.conta_venta_papel set cambiada_en = now() - interval '11 minutes' where id = v1;
  if (select array_agg(id) from public.conta_venta_papel_pendientes(20) where reintento) is distinct from array[v1] then raise exception 'PRUEBA VEN2 · la cortada no vuelve.'; end if;
  perform public.conta_venta_papel_marcar(v1, 'entrada', null, 28, 1);
  if (select texto from public.conta_drive_fichero where id = (f || 1)::uuid) <> 'Su venta ya está en los libros: la n.º 28 de ERP10.' then raise exception 'PRUEBA VEN2 · el fichero no lo dice.'; end if;
  -- 3 · Las demás esperan a verla de vuelta, con su total.
  if exists (select 1 from public.conta_venta_papel_pendientes(20)) then raise exception 'PRUEBA VEN2 · no espera a que vuelva la primera.'; end if;
  set local session_replication_role = replica;
  insert into public.conta_estimacion_emitida (account_id, company_id, ejercicio, numero, actividad_erp10, fecha, grupo, total)
  values ('7a0e2000-0000-4000-8000-0000000000a0', '7a0e2000-0000-4000-8000-0000000000b0', 2026, 28, 1, '2026-10-05', '01', 999);
  if exists (select 1 from public.conta_venta_papel_pendientes(20)) then raise exception 'PRUEBA VEN2 · vuelve con otro total y sigue.'; end if;
  update public.conta_estimacion_emitida set total = 121.01 where company_id = '7a0e2000-0000-4000-8000-0000000000b0';
  set local session_replication_role = origin;
  if (select array_agg(id) from public.conta_venta_papel_pendientes(20)) is distinct from array[v2, v6] then raise exception 'PRUEBA VEN2 · no salen las demás.'; end if;
  -- 4 · Una que falla vuelve a los cinco minutos y hasta tres veces. Una que ERP10 guarda distinta para a las demás.
  perform public.conta_venta_papel_marcar(v2, 'enviando'), public.conta_venta_papel_marcar(v2, 'fallo', 'no contesta');
  if exists (select 1 from public.conta_venta_papel_pendientes(20) where id = v2) then raise exception 'PRUEBA VEN2 · no espera cinco minutos.'; end if;
  update public.conta_venta_papel set cambiada_en = now() - interval '6 minutes' where id = v2;
  if not exists (select 1 from public.conta_venta_papel_pendientes(20) where id = v2 and reintento) then raise exception 'PRUEBA VEN2 · la que falla no vuelve.'; end if;
  update public.conta_venta_papel set intentos = 3 where id = v2;
  if exists (select 1 from public.conta_venta_papel_pendientes(20) where id = v2) then raise exception 'PRUEBA VEN2 · pasa de tres intentos.'; end if;
  perform public.conta_venta_papel_marcar(v2, 'parada', 'ERP10 la guarda distinta: Total.', 29, 1);
  if exists (select 1 from public.conta_venta_papel_pendientes(20)) then raise exception 'PRUEBA VEN2 · sigue con una mal guardada.'; end if;
  if public._conta_venta_papel_pedir(v_f, 'lista') <> 0 then raise exception 'PRUEBA VEN2 · se vuelve a pedir una que está en ERP10.'; end if;
  begin perform public.conta_venta_papel_marcar(v6, 'entrada'); raise exception 'PRUEBA VEN2 · entra sin número.'; exception when invalid_parameter_value then null; end;
  if has_function_privilege('authenticated', 'public._conta_venta_papel_pedir(uuid[],text)', 'execute') or has_table_privilege('authenticated', 'public.conta_venta_papel', 'update') then
    raise exception 'PRUEBA VEN2 · lo puede tocar cualquiera.'; end if;
  raise notice 'PRUEBA VEN2: la primera sola, las demás al verla volver, y nada dos veces.';
end $$;

\i supabase/vuelta-atras/20261230T1810_vvtwk1_ven2_las_cuarenta.down.sql
\i supabase/vuelta-atras/20261230T1800_vvtwk1_ven2_ventas_en_papel.down.sql
do $$ begin
  if to_regclass('public.conta_venta_papel') is not null or to_regprocedure('public.conta_venta_papel_pendientes(integer)') is not null then raise exception 'PRUEBA VEN2 · quedan cosas tras la vuelta atrás.'; end if;
  raise notice 'PRUEBA VEN2: la vuelta atrás, limpia.';
end $$;
rollback;
