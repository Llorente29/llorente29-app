-- DRV3 · Reintentos según de quién es el fallo, el tope de gasto del mes y los avisos. Todo inventado, en ROLLBACK.
do $$
declare a uuid := gen_random_uuid(); e uuid := gen_random_uuid(); k uuid; i uuid; i2 uuid; x jsonb; n integer;
begin
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  insert into public.accounts (id, name, slug) values (a, 'Despacho inventado', 'drv3-' || left(a::text, 8));
  insert into public.company (id, account_id, legal_name, tax_id) values (e, a, 'Empresa Inventada Uno', 'B00000001');
  insert into public.conta_drive_conexion (account_id, estado, carpeta_madre_id, activa) values (a, 'conectada', 'carpetaClientes0001', true);
  insert into public.conta_drive_carpeta (account_id, company_id, folder_id, desde, automatica, activa) values (a, e, 'carpetaInventada001', '2026-10-01', true, true) returning id into k;

  -- 1 · De quién es el fallo.
  if public._conta_drive_agotado(0, 500, 'caida', 'tope_gasto') or public._conta_drive_agotado(2, 500, 'caida', 'limite') then raise exception 'DRV3: una caída no agota'; end if;
  if not public._conta_drive_agotado(3, 3, 'documento', 'no_json') or public._conta_drive_agotado(2, 2, 'documento', 'no_json') then raise exception 'DRV3: el documento, a las 3'; end if;
  if not public._conta_drive_agotado(0, 24, 'caida', 'tiempo') or public._conta_drive_agotado(0, 23, null, null) or not public._conta_drive_agotado(0, 24, null, null) then raise exception 'DRV3: tiempo o sin bajar, a las 24'; end if;

  insert into public.document_inbox (account_id, channel, read_failure, read_failure_cause, read_failure_at) values (a, 'subida', 'caida', 'tope_gasto', now()) returning id into i;
  insert into public.document_inbox (account_id, channel, read_failure, read_failure_cause, read_failure_at) values (a, 'subida', 'documento', 'no_json', now()) returning id into i2;
  for n in 1..5 loop
    perform public._conta_drive_apuntar(k, jsonb_build_object('drive_id', 'f1', 'md5', 'm1', 'nombre', 'a.pdf', 'inbox_id', i, 'estado', 'error', 'texto', 'caída'));
  end loop;
  for n in 1..3 loop
    if exists (select 1 from public._conta_drive_vistos(k) v where v.drive_id = 'f2' and v.agotado) then raise exception 'DRV3: agotado antes de la tercera'; end if;
    perform public._conta_drive_apuntar(k, jsonb_build_object('drive_id', 'f2', 'md5', 'm2', 'nombre', 'b.pdf', 'inbox_id', i2, 'estado', 'error', 'texto', 'no se entiende'));
  end loop;
  if (select (v.intentos, v.agotado) is distinct from (5, false) from public._conta_drive_vistos(k) v where v.drive_id = 'f1') then raise exception 'DRV3: cinco caídas y se sigue'; end if;
  if (select (v.intentos, v.agotado) is distinct from (3, true) from public._conta_drive_vistos(k) v where v.drive_id = 'f2') then raise exception 'DRV3: tres del documento y se deja'; end if;

  -- 2 · Un aviso por fichero, sin nombres; el de la caída no entra.
  perform public._conta_drive_avisar(); perform public._conta_drive_avisar();
  select count(*) into n from public.system_alert_queue where kind = 'conta_drive_sin_leer' and account_id = a;
  if n <> 1 then raise exception 'DRV3: % avisos de sin leer, tocaba 1', n; end if;
  if exists (select 1 from public.system_alert_queue where account_id = a and (message ilike '%Inventada%' or message like '%b.pdf%')) then raise exception 'DRV3: el aviso lleva nombres'; end if;
  if (select avisado_at is null from public.conta_drive_fichero where carpeta_id = k and drive_id = 'f2') or (select avisado_at is not null from public.conta_drive_fichero where carpeta_id = k and drive_id = 'f1') then raise exception 'DRV3: marcados'; end if;

  -- 3 · El gasto: 10 M de entrada de Haiku en lote (0,50 $) + 1 M de salida de Sonnet (10 $) + una fallida de 1 M de entrada de Sonnet (2 $).
  x := public._conta_drive_gasto(a);
  if (x->>'gastado')::numeric <> 0 or (x->>'tope')::numeric <> 30 or (x->>'frenado')::boolean then raise exception 'DRV3: sin gasto, %', x; end if;
  insert into public.goods_receipt_ai_session (account_id, input_files, ai_model, raw_response, validation) values
    (a, jsonb_build_array(jsonb_build_object('path', a || '/drive/' || k || '/f1/a.pdf', 'bucket', 'x')), 'claude-sonnet-5-5',
      '{"lecturas":{"llamadas":[{"modelo":"claude-haiku-5-5","usage":{"input_tokens":10000000,"service_tier":"batch"}},{"modelo":"claude-sonnet-5-5","usage":{"output_tokens":1000000}}]}}', null),
    (a, jsonb_build_array(jsonb_build_object('path', a || '/drive/' || k || '/f2/b.pdf', 'bucket', 'x')), 'claude-sonnet-5-5', null, '{"fallo":{"usage":{"input_tokens":1000000}}}'),
    (a, jsonb_build_array(jsonb_build_object('path', a || '/subidas/otra.pdf', 'bucket', 'x')), 'claude-sonnet-5-5', '{"usage":{"output_tokens":9000000}}', null);
  x := public._conta_drive_gasto(a);
  if (x->>'gastado')::numeric <> 12.5 or (x->>'lecturas')::int <> 2 or (x->>'frenado')::boolean then raise exception 'DRV3: el gasto, %', x; end if;
  insert into public.goods_receipt_ai_session (account_id, input_files, ai_model, raw_response, created_at) values
    (a, jsonb_build_array(jsonb_build_object('path', a || '/drive/' || k || '/f0/z.pdf', 'bucket', 'x')), 'claude-sonnet-5-5', '{"usage":{"output_tokens":9000000}}', now() - interval '40 days');
  if (public._conta_drive_gasto(a)->>'gastado')::numeric <> 12.5 then raise exception 'DRV3: el mes pasado no cuenta'; end if;
  -- Lo que está en un lote también: 3 × 6,25 $ de media pasan de 30.
  with b as (insert into public.document_inbox (account_id, channel) select a, 'subida' from generate_series(1, 3) returning id)
  insert into public.conta_drive_lote (inbox_id, account_id, carpeta_id, fichero, estado) select b.id, a, k, jsonb_build_object('driveId', 'l' || b.id, 'md5', 'x'), '{}'::jsonb from b;
  x := public._conta_drive_gasto(a);
  if not (x->>'frenado')::boolean or (x->>'esperado')::numeric <> 31.25 then raise exception 'DRV3: con lo del lote, %', x; end if;
  perform public._conta_drive_avisar(); perform public._conta_drive_avisar();
  select count(*) into n from public.system_alert_queue where kind = 'conta_drive_tope' and account_id = a;
  if n <> 1 then raise exception 'DRV3: % avisos del tope, tocaba 1', n; end if;
  update public.conta_drive_conexion set gasto_tope_usd = 60 where account_id = a;
  if (public._conta_drive_gasto(a)->>'frenado')::boolean then raise exception 'DRV3: con más tope, se sigue'; end if;
  update public.conta_drive_carpeta set automatica = false where id = k;
  if (public._conta_drive_gasto(a)->>'gastado')::numeric <> 0 then raise exception 'DRV3: las puestas a mano no cuentan'; end if;

  -- 4 · Con el techo diario de avisos lleno, el aviso no sale y el fichero sigue sin marcar: se avisa otro día.
  update public.conta_drive_fichero set intentos_documento = 3 where carpeta_id = k and drive_id = 'f1';
  insert into public.system_alert_queue (kind, subject, message, severity) select 'inventado', 'Inventado', 'Inventado', 'alto' from generate_series(1, 10);
  perform public._conta_drive_avisar(); perform public._conta_drive_avisar();
  if (select avisado_at is not null from public.conta_drive_fichero where carpeta_id = k and drive_id = 'f1') then raise exception 'DRV3: marcado sin que el aviso haya salido'; end if;
  select count(*) into n from public.aviso_callado where kind = 'conta_drive_sin_leer' and account_id = a;
  if n <> 1 then raise exception 'DRV3: % avisos callados, tocaba 1 al día', n; end if;

  if has_function_privilege('authenticated', 'public._conta_drive_gasto(uuid)', 'execute') or has_function_privilege('anon', 'public._conta_drive_avisar()', 'execute')
     or has_function_privilege('authenticated', 'public._conta_drive_vistos(uuid)', 'execute') or has_function_privilege('authenticated', 'public._conta_drive_apuntar(uuid,jsonb)', 'execute') then raise exception 'DRV3: permisos'; end if;
  raise notice 'DRV3: bien.';
end $$;
