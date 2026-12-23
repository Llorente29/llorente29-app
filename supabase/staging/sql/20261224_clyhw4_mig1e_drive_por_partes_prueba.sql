-- MIG1e · La lectura de Drive, por partes. Todo inventado, en ROLLBACK.
do $$
declare a uuid := gen_random_uuid(); c uuid[] := '{}'; p uuid; k int; t text;
begin
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  insert into public.accounts (id, name, slug) values (a, 'Despacho inventado', 'mig1e-' || left(a::text, 8));
  -- Seis empresas; todas menos la 6, con su carpeta de cliente apuntada; la 5 y la 4 son las que más papeles tienen.
  for k in 1..6 loop
    c[k] := gen_random_uuid(); p := gen_random_uuid();
    insert into public.company (id, account_id, legal_name, tax_id) values (c[k], a, 'Inventada Prueba ' || k, 'B0000000' || k);
    insert into public.party (id, account_id, name, tax_id) values (p, a, 'Inventada Prueba ' || k, 'B0000000' || k);
    insert into public.conta_despacho_empresa (account_id, codigo, origen, company_id, party_id) values (a, 'Z' || k, 'erp10', c[k], p);
    insert into public.conta_cliente_a_punto (company_id, account_id, solas, drive) values (c[k], a, 'no_toca', 'por_buscar');
    if k < 6 then insert into public.conta_drive_cliente (account_id, party_id, folder_id, nombre, origen) values (a, p, 'carpetaInventada000' || k, 'Inventada ' || k, 'nif'); end if;
    insert into public.conta_drive_guardado (account_id, party_id, origen, nombre, bytes, sha256, estado)
    select a, p, 'correo', 'x.pdf', 1, md5(k || '-' || n) || md5(n::text), 'guardado' from generate_series(1, case k when 5 then 3 when 4 then 2 else 0 end) n;
  end loop;
  insert into public.conta_drive_conexion (account_id, estado, carpeta_madre_id, activa, leer_solo) values (a, 'conectada', 'carpetaClientes0001', true, 2);

  select string_agg(array_position(c, company_id)::text, ',' order by array_position(c, company_id)) into t from public.conta_drive_por_buscar(500) where account_id = a;
  if t is distinct from '4,5' then raise exception 'MIG1e: con tope de dos salen %', t; end if;
  perform public.conta_drive_buscada(c[5], '[{"id":"carpetaInventada0005","nombre":"Inventada 5"}]');
  select string_agg(array_position(c, company_id)::text, ',') into t from public.conta_drive_por_buscar(500) where account_id = a;
  if t is distinct from '4' then raise exception 'MIG1e: con una ya puesta salen %', t; end if;
  perform public.conta_drive_buscada(c[4], '[{"id":"carpetaInventada0004","nombre":"Inventada 4"}]');
  if exists (select 1 from public.conta_drive_por_buscar(500) where account_id = a) then raise exception 'MIG1e: con el tope lleno sigue buscando'; end if;
  update public.conta_drive_conexion set leer_solo = null where account_id = a;
  if (select count(*) from public.conta_drive_por_buscar(500) where account_id = a) <> 4 then raise exception 'MIG1e: sin tope no salen las demás'; end if;
  if has_function_privilege('authenticated', 'public.conta_drive_por_buscar(integer)', 'execute') then raise exception 'MIG1e: la app llega'; end if;
  raise notice 'MIG1e: bien.';
end $$;
