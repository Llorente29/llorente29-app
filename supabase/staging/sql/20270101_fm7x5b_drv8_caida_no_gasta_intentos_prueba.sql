-- DRV8 · Con la lectura caída no se gastan intentos. Todo inventado, en ROLLBACK.
-- sin usuario: la función es solo de la clave de servicio; la llama la función de borde que lee Drive, nunca una persona.
do $$
declare a uuid := gen_random_uuid(); e uuid := gen_random_uuid(); k uuid; i uuid; i2 uuid; n integer; c text;
begin
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  insert into public.accounts (id, name, slug) values (a, 'Despacho inventado', 'drv8-' || left(a::text, 8));
  insert into public.company (id, account_id, legal_name, tax_id) values (e, a, 'Empresa Inventada Uno', 'B00000001');
  insert into public.conta_drive_conexion (account_id, estado, carpeta_madre_id, activa) values (a, 'conectada', 'carpetaClientes0001', true);
  insert into public.conta_drive_carpeta (account_id, company_id, folder_id, desde, automatica, activa) values (a, e, 'carpetaInventada001', '2026-10-01', true, true) returning id into k;
  insert into public.document_inbox (account_id, channel, read_failure, read_failure_cause, read_failure_at) values (a, 'subida', 'caida', 'tope_gasto', now()) returning id into i;

  -- 1 · Treinta pasadas con la lectura caída, por cada causa que no es el tiempo: ni un intento, tampoco el primero.
  foreach c in array array['tope_gasto', 'clave', 'limite', 'proveedor'] loop
    update public.document_inbox set read_failure_cause = c where id = i;
    for n in 1..30 loop
      perform public._conta_drive_apuntar(k, jsonb_build_object('drive_id', 'f1', 'md5', 'm1', 'nombre', 'a.pdf', 'inbox_id', i, 'estado', 'error', 'texto', 'caída'));
    end loop;
  end loop;
  if (select (v.intentos, v.agotado) is distinct from (0, false) from public._conta_drive_vistos(k) v where v.drive_id = 'f1') then raise exception 'DRV8: la caída ha gastado intentos'; end if;

  -- 2 · El primer fallo por tiempo después de la parada no lo da por perdido; a los 24 por tiempo, sí.
  update public.document_inbox set read_failure_cause = 'tiempo' where id = i;
  perform public._conta_drive_apuntar(k, jsonb_build_object('drive_id', 'f1', 'md5', 'm1', 'nombre', 'a.pdf', 'inbox_id', i, 'estado', 'error', 'texto', 'tiempo'));
  if (select (v.intentos, v.agotado) is distinct from (1, false) from public._conta_drive_vistos(k) v where v.drive_id = 'f1') then raise exception 'DRV8: tras la parada'; end if;
  for n in 2..24 loop
    perform public._conta_drive_apuntar(k, jsonb_build_object('drive_id', 'f1', 'md5', 'm1', 'nombre', 'a.pdf', 'inbox_id', i, 'estado', 'error', 'texto', 'tiempo'));
  end loop;
  if (select (v.intentos, v.agotado) is distinct from (24, true) from public._conta_drive_vistos(k) v where v.drive_id = 'f1') then raise exception 'DRV8: el tiempo, a las 24'; end if;

  -- 3 · El documento, a las 3, como antes. Sin llegada (no se ha podido ni bajar) también cuenta.
  insert into public.document_inbox (account_id, channel, read_failure, read_failure_cause, read_failure_at) values (a, 'subida', 'documento', 'no_json', now()) returning id into i2;
  for n in 1..3 loop
    perform public._conta_drive_apuntar(k, jsonb_build_object('drive_id', 'f2', 'md5', 'm2', 'nombre', 'b.pdf', 'inbox_id', i2, 'estado', 'error', 'texto', 'no se entiende'));
  end loop;
  if (select (v.intentos, v.agotado) is distinct from (3, true) from public._conta_drive_vistos(k) v where v.drive_id = 'f2') then raise exception 'DRV8: el documento, a las 3'; end if;
  perform public._conta_drive_apuntar(k, jsonb_build_object('drive_id', 'f3', 'md5', 'm3', 'nombre', 'c.pdf', 'estado', 'error', 'texto', 'no se ha podido bajar'));
  if (select v.intentos from public._conta_drive_vistos(k) v where v.drive_id = 'f3') <> 1 then raise exception 'DRV8: sin llegada'; end if;

  -- 4 · Una marca de caída vieja no vale para un fallo de ahora, y leerlo bien cuenta como siempre.
  update public.document_inbox set read_failure_cause = 'tope_gasto', read_failure_at = now() - interval '1 hour' where id = i;
  perform public._conta_drive_apuntar(k, jsonb_build_object('drive_id', 'f4', 'md5', 'm4', 'nombre', 'd.pdf', 'inbox_id', i, 'estado', 'error', 'texto', 'otro fallo'));
  perform public._conta_drive_apuntar(k, jsonb_build_object('drive_id', 'f4', 'md5', 'm4', 'nombre', 'd.pdf', 'inbox_id', i, 'estado', 'factura', 'texto', 'leída'));
  if (select v.intentos from public._conta_drive_vistos(k) v where v.drive_id = 'f4') <> 2 then raise exception 'DRV8: la marca vieja'; end if;

  if has_function_privilege('authenticated', 'public._conta_drive_apuntar(uuid,jsonb)', 'execute') or has_function_privilege('anon', 'public._conta_drive_apuntar(uuid,jsonb)', 'execute') then raise exception 'DRV8: permisos'; end if;
  raise notice 'DRV8: bien.';
end $$;
