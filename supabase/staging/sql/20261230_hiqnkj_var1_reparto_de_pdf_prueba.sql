-- supabase/staging/sql/20261230_hiqnkj_var1_reparto_de_pdf_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261230T1930 (VAR1 · los PDF de Drive con varias facturas) y de su vuelta atrás: lo que se guarda, cuál es la ya leída, separar, el gasto,
-- las cuentas y el aviso. Todo en una transacción con ROLLBACK. Todo inventado.
-- sin usuario: son funciones internas, solo del servicio.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA VAR1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
do $$
declare a uuid := gen_random_uuid(); e uuid := gen_random_uuid(); k uuid; i uuid; s uuid; fi uuid; r jsonb; r2 jsonb; x jsonb; n integer; v record; p jsonb := jsonb_build_array(
    jsonb_build_object('numero', 'F-1', 'fecha', '2026-11-02', 'total', 121, 'paginas', jsonb_build_array(1)),
    jsonb_build_object('numero', 'F-2', 'fecha', '2026-11-09', 'total', 242, 'paginas', jsonb_build_array(2, 3)),
    jsonb_build_object('numero', 'F-3', 'fecha', '2026-11-16', 'total', 60.5, 'paginas', jsonb_build_array(4)));
begin
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  insert into public.accounts (id, name, slug) values (a, 'Despacho inventado', 'var1-' || left(a::text, 8));
  insert into public.company (id, account_id, legal_name, tax_id) values (e, a, 'Empresa Inventada Uno', 'B00000001');
  insert into public.conta_drive_conexion (account_id, estado, carpeta_madre_id, activa) values (a, 'conectada', 'carpetaClientes0001', true);
  insert into public.conta_drive_carpeta (account_id, company_id, folder_id, desde, automatica, activa) values (a, e, 'carpetaInventada001', '2026-10-01', true, true) returning id into k;

  -- 1 · Guardar: lo que ya se sabe manda, y lo gastado se suma.
  r := public._conta_drive_reparto_guardar(k, jsonb_build_object('drive_id', 'nuevo', 'md5', 'm', 'nombre', 'a.pdf', 'paginas', 4, 'estado', 'propuesto', 'partes', p, 'uso', '{"modelo":"claude-sonnet-5-5","usage":{"input_tokens":1000000}}'::jsonb));
  r2 := public._conta_drive_reparto_guardar(k, jsonb_build_object('drive_id', 'nuevo', 'md5', 'm', 'nombre', 'a.pdf', 'paginas', 4, 'estado', 'una', 'uso', '{"modelo":"claude-sonnet-5-5","usage":{"output_tokens":100000}}'::jsonb));
  if r2->>'estado' <> 'propuesto' or r2->'partes' <> p or r2->>'id' <> r->>'id' then raise exception 'VAR1: lo que ya se sabía tenía que mandar: %', r2; end if;
  x := public._conta_drive_gasto(a);
  if (x->>'gastado')::numeric <> 3 then raise exception 'VAR1: preguntar también se paga, %', x; end if;
  if exists (select 1 from public.conta_drive_fichero where carpeta_id = k) then raise exception 'VAR1: guardar lo propuesto no toca ficheros'; end if;
  begin
    perform public._conta_drive_reparto_guardar(k, jsonb_build_object('drive_id', 'mal', 'md5', 'm', 'paginas', 4, 'estado', 'propuesto', 'partes', '[]'::jsonb));
    raise exception 'VAR1: varias sin sus partes no se guarda';
  exception when check_violation then null; end;

  -- 2 · Una duda: error del documento, a la tercera se deja; resuelta, se guarda.
  for n in 1..3 loop
    if exists (select 1 from public._conta_drive_vistos(k) y where y.drive_id = 'duda' and y.agotado) then raise exception 'VAR1: agotada antes de tiempo'; end if;
    perform public._conta_drive_reparto_guardar(k, jsonb_build_object('drive_id', 'duda', 'md5', 'm', 'nombre', 'd.pdf', 'paginas', 2, 'estado', 'duda', 'motivo', 'en la página 1 hay más de una factura'));
  end loop;
  if not (select y.agotado and y.estado = 'error' from public._conta_drive_vistos(k) y where y.drive_id = 'duda') then raise exception 'VAR1: a la tercera duda se deja'; end if;
  if (public._conta_drive_reparto_guardar(k, jsonb_build_object('drive_id', 'duda', 'md5', 'm', 'paginas', 4, 'estado', 'propuesto', 'partes', p))->>'estado') <> 'propuesto' then raise exception 'VAR1: una duda se resuelve'; end if;

  -- 3 · Uno nuevo: se separa sin más, y dos veces es lo mismo.
  perform public._conta_drive_reparto_activar((r->>'id')::uuid);
  if (public._conta_drive_reparto_activar((r->>'id')::uuid)->>'estado') <> 'varias' then raise exception 'VAR1: activar'; end if;
  if (select count(*) from public.conta_drive_fichero where carpeta_id = k and drive_id like 'nuevo%') <> 1 or (select estado from public.conta_drive_fichero where carpeta_id = k and drive_id = 'nuevo') <> 'varias' then raise exception 'VAR1: solo la fila del PDF'; end if;

  -- 4 · Ya leído, y salió la F-2: su fila pasa a ser la de esa factura, la misma, con su llegada.
  insert into public.supplier_invoice (account_id, company_id, invoice_number, invoice_date, status, grand_total, tax_base_total, tax_total) values (a, e, 'f 2', '2026-11-09', 'en_revision', 242, 200, 42) returning id into s;
  insert into public.document_inbox (account_id, company_id, channel, status, email_id, file_path, file_name, mime_type, sha256, supplier_invoice_id) values (a, e, 'correo', 'factura', 'drive:leido', a || '/x/leido.pdf', 'leido.pdf', 'application/pdf', repeat('1', 64), s) returning id into i;
  perform public._conta_drive_apuntar(k, jsonb_build_object('drive_id', 'leido', 'md5', 'm', 'nombre', 'leido.pdf', 'inbox_id', i, 'estado', 'factura', 'texto', 'He leído la f 2.'));
  select id into fi from public.conta_drive_fichero where carpeta_id = k and drive_id = 'leido';
  if not exists (select 1 from public._conta_drive_repartos_por_mirar(200) y where y.carpeta_id = k and y.drive_id = 'leido') then raise exception 'VAR1: el ya leído está por mirar'; end if;
  r := public._conta_drive_reparto_guardar(k, jsonb_build_object('drive_id', 'leido', 'md5', 'm', 'nombre', 'leido.pdf', 'paginas', 4, 'estado', 'propuesto', 'partes', p));
  if exists (select 1 from public._conta_drive_repartos_por_mirar(200) y where y.carpeta_id = k) then raise exception 'VAR1: ya mirado'; end if;
  if (select (y.pieza, y.motivo) is distinct from (2, null::text) from public._conta_drive_reparto_leida((r->>'id')::uuid) y) then raise exception 'VAR1: la ya leída es la segunda'; end if;
  x := public._conta_drive_reparto_activar((r->>'id')::uuid);
  if x->>'estado' <> 'varias' or (x->>'leida')::int <> 2 or x->'hechas' <> '[2]' or public._conta_drive_reparto_activar((r->>'id')::uuid)->'hechas' <> '[2]' then raise exception 'VAR1: separar el ya leído, %', x; end if;
  select * into v from public.conta_drive_fichero where id = fi;
  if v.drive_id <> 'leido#2' or v.md5 <> 'm#2' or v.inbox_id <> i or v.estado <> 'factura' or v.nombre <> 'leido (factura 2 de 3, páginas 2, 3).pdf' then raise exception 'VAR1: su fila, %', v; end if;
  if (select estado || coalesce(inbox_id::text, '') from public.conta_drive_fichero where carpeta_id = k and drive_id = 'leido') <> 'varias' then raise exception 'VAR1: la fila del PDF'; end if;
  if (select status from public.document_inbox where id = i) <> 'factura' then raise exception 'VAR1: la factura que ya estaba no se toca'; end if;

  -- 5 · Ya leído con una factura que no es ninguna de las suyas, o con otro total: no se toca nada y queda para una persona.
  insert into public.document_inbox (account_id, company_id, channel, status, email_id, file_path, sha256, supplier_invoice_id) values (a, e, 'correo', 'factura', 'drive:raro', a || '/x/raro.pdf', repeat('2', 64), s) returning id into i;
  perform public._conta_drive_apuntar(k, jsonb_build_object('drive_id', 'raro', 'md5', 'm', 'nombre', 'raro.pdf', 'inbox_id', i, 'estado', 'factura', 'texto', 'x'));
  r := public._conta_drive_reparto_guardar(k, jsonb_build_object('drive_id', 'raro', 'md5', 'm', 'nombre', 'raro.pdf', 'paginas', 4, 'estado', 'propuesto', 'partes', jsonb_set(jsonb_set(p, '{1,numero}', '"OTRA"'), '{1,total}', '5')));
  x := public._conta_drive_reparto_activar((r->>'id')::uuid);
  if x->>'estado' <> 'a_mano' or (select estado from public.conta_drive_fichero where carpeta_id = k and drive_id = 'raro') <> 'factura' or exists (select 1 from public.conta_drive_fichero where carpeta_id = k and drive_id like 'raro#%') then raise exception 'VAR1: a mano, %', x; end if;
  update public.conta_drive_reparto set partes = jsonb_set(p, '{1,total}', '999') where id = (r->>'id')::uuid;
  x := public._conta_drive_reparto_activar((r->>'id')::uuid);
  if x->>'estado' <> 'a_mano' or x->>'texto' not like 'La f 2 está apuntada con 242%' then raise exception 'VAR1: otro total, %', x; end if;
  -- Con la retención descontada en el papel, es la misma.
  update public.supplier_invoice set withholding_amount = 30, withholding_rate_id = (select w.id from public.withholding_rate w limit 1) where id = s and exists (select 1 from public.withholding_rate);
  if found then
    update public.conta_drive_reparto set partes = jsonb_set(p, '{1,total}', '212') where id = (r->>'id')::uuid;
    if (select y.motivo is not null or y.pieza <> 2 from public._conta_drive_reparto_leida((r->>'id')::uuid) y) then raise exception 'VAR1: con retención'; end if;
  end if;

  -- 6 · De la lectura entera no salió nada: se leen todas, y aquella llegada se cierra.
  insert into public.document_inbox (account_id, company_id, channel, status, email_id, file_path, sha256) values (a, e, 'correo', 'no_es_factura', 'drive:nada', a || '/x/nada.pdf', repeat('3', 64)) returning id into i;
  perform public._conta_drive_apuntar(k, jsonb_build_object('drive_id', 'nada', 'md5', 'm', 'nombre', 'nada.pdf', 'inbox_id', i, 'estado', 'no_es_factura', 'texto', 'x'));
  r := public._conta_drive_reparto_guardar(k, jsonb_build_object('drive_id', 'nada', 'md5', 'm', 'nombre', 'nada.pdf', 'paginas', 4, 'estado', 'propuesto', 'partes', p));
  -- Mientras está en un lote, no.
  insert into public.conta_drive_lote (inbox_id, account_id, carpeta_id, fichero, estado) values (i, a, k, '{"driveId":"nada","md5":"m"}', '{}');
  if (public._conta_drive_reparto_activar((r->>'id')::uuid)->>'estado') <> 'leyendo' then raise exception 'VAR1: en un lote, se espera'; end if;
  -- Tampoco mientras se lee otra copia del mismo PDF.
  update public.conta_drive_lote set fichero = '{"driveId":"otro","md5":"m"}' where inbox_id = i;
  if (public._conta_drive_reparto_activar((public._conta_drive_reparto_guardar(k, jsonb_build_object('drive_id', 'gemelo', 'md5', 'm', 'nombre', 'gemelo.pdf', 'paginas', 4, 'estado', 'propuesto', 'partes', p))->>'id')::uuid, repeat('3', 64))->>'estado') <> 'leyendo' then raise exception 'VAR1: su copia en un lote, se espera'; end if;
  delete from public.conta_drive_lote where inbox_id = i;
  x := public._conta_drive_reparto_activar((r->>'id')::uuid);
  if x->>'estado' <> 'varias' or (select status from public.document_inbox where id = i) <> 'descartado'
     or exists (select 1 from public.conta_drive_fichero where carpeta_id = k and drive_id like 'nada#%') then raise exception 'VAR1: se leen todas'; end if;

  -- 7 · Una venta del cliente ya apuntada se queda con su fila.
  insert into public.document_inbox (account_id, company_id, channel, status, email_id, file_path, sha256) values (a, e, 'correo', 'no_es_factura', 'drive:venta', a || '/x/venta.pdf', repeat('4', 64)) returning id into i;
  perform public._conta_drive_apuntar(k, jsonb_build_object('drive_id', 'venta', 'md5', 'm', 'nombre', 'venta.pdf', 'inbox_id', i, 'estado', 'no_es_factura', 'texto', 'Su venta ya está en los libros: la n.º 7 de ERP10.'));
  r := public._conta_drive_reparto_guardar(k, jsonb_build_object('drive_id', 'venta', 'md5', 'm', 'nombre', 'venta.pdf', 'paginas', 4, 'estado', 'propuesto', 'partes', p));
  if (public._conta_drive_reparto_activar((r->>'id')::uuid)->>'estado') <> 'a_mano' then raise exception 'VAR1: una venta ya apuntada sin saber cuál, a mano'; end if;

  -- 8 · Otra copia de un PDF ya leído entero (por correo, o en otra carpeta): la factura que salió de él no se vuelve a leer, tampoco si aquel ya está separado.
  r := public._conta_drive_reparto_guardar(k, jsonb_build_object('drive_id', 'copia', 'md5', 'm', 'nombre', 'copia.pdf', 'paginas', 4, 'estado', 'propuesto', 'partes', p));
  x := public._conta_drive_reparto_activar((r->>'id')::uuid, repeat('1', 64));
  if (x->>'leida')::int is distinct from 2 or not exists (select 1 from public.conta_drive_fichero f join public.document_inbox d on d.id = f.inbox_id
       where f.carpeta_id = k and f.drive_id = 'copia#2' and f.md5 = 'm#2' and f.estado = 'repetido' and d.supplier_invoice_id = s) then raise exception 'VAR1: la copia, %', x; end if;

  -- 9 · Falló entero y alguien lo leyó a mano desde Documentos: su factura cuenta como leída.
  insert into public.document_inbox (account_id, company_id, channel, status, email_id, file_path, sha256, supplier_invoice_id) values (a, e, 'correo', 'factura', 'drive:amano', a || '/x/amano.pdf', repeat('5', 64), s) returning id into i;
  perform public._conta_drive_apuntar(k, jsonb_build_object('drive_id', 'amano', 'md5', 'm', 'nombre', 'amano.pdf', 'inbox_id', i, 'estado', 'error', 'texto', 'x'));
  r := public._conta_drive_reparto_guardar(k, jsonb_build_object('drive_id', 'amano', 'md5', 'm', 'nombre', 'amano.pdf', 'paginas', 4, 'estado', 'propuesto', 'partes', p));
  x := public._conta_drive_reparto_activar((r->>'id')::uuid);
  if (x->>'leida')::int is distinct from 2 or (select f.inbox_id from public.conta_drive_fichero f where f.carpeta_id = k and f.drive_id = 'amano#2') is distinct from i
     or (select f.estado from public.conta_drive_fichero f where f.carpeta_id = k and f.drive_id = 'amano') <> 'varias' then raise exception 'VAR1: leída a mano, %', x; end if;

  -- 10 · Una duda sobre un papel que se apartó sin bajarlo también se agota, y su llegada fallida se cierra.
  perform public._conta_drive_apuntar(k, jsonb_build_object('drive_id', 'aparte', 'md5', 'm', 'nombre', 'aparte', 'estado', 'no_se_lee', 'texto', 'x'));
  for n in 1..3 loop
    perform public._conta_drive_reparto_guardar(k, jsonb_build_object('drive_id', 'aparte', 'md5', 'm', 'nombre', 'aparte', 'paginas', 2, 'estado', 'duda', 'motivo', 'x'));
  end loop;
  if not (select y.agotado from public._conta_drive_vistos(k) y where y.drive_id = 'aparte') then raise exception 'VAR1: una duda que no se agota se paga en cada vuelta'; end if;

  -- 11 · Lo que lleva dos días sin entrar se avisa, una vez. Del PDF «leido» faltan la 1 y la 3.
  -- De los que esperan a una persona («raro» y «venta»), en cuanto se sabe y una sola vez.
  x := public._conta_drive_avisar();
  if (x->>'a_mano')::int <> 2 or (x->>'sin_entrar')::int <> 0 or (public._conta_drive_avisar()->>'a_mano')::int <> 0
     or (select count(*) from public.system_alert_queue where kind = 'conta_drive_sin_entrar' and account_id = a and message like '%raro.pdf%' and message like '%venta.pdf%') <> 1 then raise exception 'VAR1: el aviso de los que esperan, %', x; end if;
  update public.conta_drive_reparto set cambiado_en = now() - interval '3 days' where carpeta_id = k and drive_id = 'leido';
  x := public._conta_drive_avisar(); perform public._conta_drive_avisar();
  if (x->>'sin_entrar')::int <> 2 or (select count(*) from public.system_alert_queue where kind = 'conta_drive_sin_entrar' and account_id = a) <> 2 then raise exception 'VAR1: el aviso, %', x; end if;

  -- 12 · Una pasada que se corta no vuelve a ser la primera.
  if public._conta_drive_tomar(k, 'reloj') is null then raise exception 'VAR1: tomar'; end if;
  if (select ultima_pasada_at is null from public.conta_drive_carpeta where id = k) then raise exception 'VAR1: tomar no apunta la hora'; end if;

  if has_table_privilege('authenticated', 'public.conta_drive_reparto', 'select') or has_table_privilege('anon', 'public.conta_drive_reparto', 'select')
     or has_function_privilege('authenticated', 'public._conta_drive_reparto_activar(uuid,text)', 'execute') or has_function_privilege('authenticated', 'public._conta_drive_reparto_guardar(uuid,jsonb)', 'execute')
     or has_function_privilege('authenticated', 'public._conta_drive_reparto_leida(uuid,text)', 'execute') or has_function_privilege('authenticated', 'public._conta_drive_repartos_por_mirar(integer)', 'execute')
     or has_function_privilege('authenticated', 'public._conta_drive_gasto(uuid)', 'execute') or has_function_privilege('anon', 'public.conta_drive_carpetas(uuid)', 'execute') then raise exception 'VAR1: permisos'; end if;
  raise notice 'VAR1: bien.';
end $$;

-- La vuelta atrás, con PDF ya separados: quedan como «no se lee» y la regla de antes vale otra vez.
create temp table var1_antes on commit drop as select id, estado from public.conta_drive_fichero;
\i supabase/vuelta-atras/20261230T1930_hiqnkj_var1_reparto_de_pdf.down.sql
do $$ begin
  if to_regclass('public.conta_drive_reparto') is not null or to_regprocedure('public._conta_drive_reparto_activar(uuid,text)') is not null then raise exception 'PRUEBA VAR1 · quedan cosas tras la vuelta atrás.'; end if;
  if not exists (select 1 from var1_antes where estado = 'varias') or exists (select 1 from public.conta_drive_fichero f join var1_antes a on a.id = f.id where f.estado <> case a.estado when 'varias' then 'no_se_lee' else a.estado end) then
    raise exception 'PRUEBA VAR1 · la vuelta atrás ha cambiado otra cosa.'; end if;
  raise notice 'PRUEBA VAR1: la vuelta atrás, limpia.';
end $$;
rollback;
