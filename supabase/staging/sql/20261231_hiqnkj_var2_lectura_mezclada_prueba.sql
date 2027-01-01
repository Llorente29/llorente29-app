-- supabase/staging/sql/20261231_hiqnkj_var2_lectura_mezclada_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261231T0030 (VAR2 · retirar una lectura que mezcla varias facturas) y de su vuelta atrás. Todo en una transacción con ROLLBACK. Todo inventado.
-- sin usuario: es una función interna, solo del servicio.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA VAR2: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
do $$
declare a uuid := gen_random_uuid(); e uuid := gen_random_uuid(); k uuid; i uuid; s uuid; r uuid; x jsonb; c text; p jsonb := jsonb_build_array(
    jsonb_build_object('numero', 'F-1', 'fecha', '2026-11-02', 'total', 121, 'paginas', jsonb_build_array(1)),
    jsonb_build_object('numero', 'F-2', 'fecha', '2026-11-09', 'total', 242, 'paginas', jsonb_build_array(2)));
begin
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  insert into public.accounts (id, name, slug) values (a, 'Despacho inventado', 'var2-' || left(a::text, 8));
  insert into public.company (id, account_id, legal_name, tax_id) values (e, a, 'Empresa Inventada Dos', 'B00000001');
  insert into public.conta_drive_conexion (account_id, estado, carpeta_madre_id, activa) values (a, 'conectada', 'carpetaClientes0002', true);
  insert into public.conta_drive_carpeta (account_id, company_id, folder_id, desde, automatica, activa) values (a, e, 'carpetaInventada002', '2026-10-01', true, true) returning id into k;
  foreach c in array array['mezcla', 'mano', 'suya', 'nada', 'aprobada', 'tocada', 'otra', 'suelta', 'corta', 'libros', 'persona', 'apagada'] loop
    insert into public.supplier_invoice (account_id, company_id, invoice_number, invoice_date, status, source, grand_total)
    values (a, e, case when c = 'suya' then 'F-2' when c = 'suelta' then 'F-1' when c not in ('mano', 'nada') then 'F-1 / F-2' end, case when c = 'suya' then date '2026-11-09' end, case when c = 'aprobada' then 'aprobada' else 'en_revision' end, 'ocr', case c when 'suya' then 242 when 'suelta' then 121 when 'corta' then 300 when 'nada' then null else 363 end) returning id into s;
    insert into public.document_inbox (account_id, company_id, channel, status, email_id, file_path, sha256, supplier_invoice_id) values (a, e, 'correo', 'factura', 'drive:' || c, a || '/x/' || c || '.pdf', md5(c) || md5(c), s) returning id into i;
    perform public._conta_drive_apuntar(k, jsonb_build_object('drive_id', c, 'md5', 'm', 'nombre', c || '.pdf', 'inbox_id', i, 'estado', 'factura', 'texto', 'x'));
    r := (public._conta_drive_reparto_guardar(k, jsonb_build_object('drive_id', c, 'md5', 'm', 'nombre', c || '.pdf', 'paginas', 2, 'estado', 'propuesto', 'partes', case when c = 'suelta' then jsonb_set(p, '{0}', '{"numero":null,"total":null,"fecha":null,"paginas":[1]}') else p end))->>'id')::uuid;
    if c = 'mano' and (public._conta_drive_reparto_activar(r)->>'estado') <> 'a_mano' then raise exception 'VAR2: con la mezcla sin retirar, a mano'; end if;
    if c = 'tocada' then insert into public.supplier_invoice_change (account_id, supplier_invoice_id, by_name, what, cambios) values (a, s, 'Persona inventada', 'papel', '[]'); end if;
    if c = 'otra' then insert into public.document_inbox (account_id, company_id, channel, status, email_id, file_path, sha256, duplicate_of_invoice_id) values (a, e, 'correo', 'repetida', 'drive:otra2', a || '/x/otra2.pdf', repeat('9', 64), s); end if;
    if c = 'libros' then insert into public.conta_estimacion_grupo (account_id, company_id, documento, documento_id, grupo) values (a, e, 'recibida', s, '01'); end if;
    if c = 'persona' then insert into public.document_activity (account_id, company_id, inbox_id, supplier_invoice_id, actor, actor_name, action, text) values (a, e, i, s, 'persona', 'Persona inventada', 'corregida', 'x'); end if;
    if c = 'apagada' then update public.conta_drive_carpeta set activa = false where id = k; end if;
    x := public._conta_drive_reparto_retirar_mezclada(r);
    if c in ('mezcla', 'mano', 'nada') then
      if x->>'estado' <> 'varias' or not (x->>'retirada')::boolean or x->'hechas' <> '[]' or (x->>'factura')::uuid <> s then raise exception 'VAR2: % tenía que separarse, %', c, x; end if;
      if (select status || status_before_discard from public.supplier_invoice where id = s) <> 'descartadaen_revision' or (select status from public.document_inbox where id = i) <> 'descartado'
         or (select estado || coalesce(inbox_id::text, '') from public.conta_drive_fichero where carpeta_id = k and drive_id = c) <> 'varias' then raise exception 'VAR2: lo de %', c; end if;
      if (public._conta_drive_reparto_retirar_mezclada(r)->>'retirada')::boolean then raise exception 'VAR2: dos veces'; end if;
    else
      if (x->>'retirada')::boolean or coalesce(x->>'texto', '') = '' or (select status from public.supplier_invoice where id = s) = 'descartada' or (select status from public.document_inbox where id = i) <> 'factura'
         or (select estado from public.conta_drive_fichero where carpeta_id = k and drive_id = c) <> 'factura' then raise exception 'VAR2: % no se toca, %', c, x; end if;
    end if;
  end loop;
  if has_function_privilege('authenticated', 'public._conta_drive_reparto_retirar_mezclada(uuid)', 'execute') or has_function_privilege('anon', 'public._conta_drive_reparto_retirar_mezclada(uuid)', 'execute') then raise exception 'VAR2: permisos'; end if;
  raise notice 'VAR2: bien.';
end $$;
\i supabase/vuelta-atras/20261231T0030_hiqnkj_var2_lectura_mezclada.down.sql
do $$ begin
  if to_regprocedure('public._conta_drive_reparto_retirar_mezclada(uuid)') is not null then raise exception 'PRUEBA VAR2 · queda la función tras la vuelta atrás.'; end if;
  raise notice 'PRUEBA VAR2: la vuelta atrás, limpia.';
end $$;
rollback;
