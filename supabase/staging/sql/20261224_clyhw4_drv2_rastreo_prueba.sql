-- DRV2 · El rastreo de carpetas: qué se le da al reloj y qué se guarda. Todo inventado, en ROLLBACK.
do $$
declare a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); e uuid := gen_random_uuid(); e2 uuid := gen_random_uuid(); ajena uuid := gen_random_uuid();
        p uuid := gen_random_uuid(); q uuid := gen_random_uuid(); otra uuid := gen_random_uuid(); r uuid; x jsonb; n integer;
begin
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  update public.conta_drive_rastreo set hecho_at = now() where hecho_at is null;
  insert into public.accounts (id, name, slug) values (a, 'Despacho inventado', 'drv2-' || left(a::text, 8)), (b, 'Otro inventado', 'drv2-' || left(b::text, 8));
  insert into public.company (id, account_id, legal_name, trade_name, tax_id) values (e, a, 'Empresa Inventada Uno', 'Bar Ficticio', 'B00000001'), (e2, a, 'Empresa Inventada Dos', null, 'B00000002'), (ajena, b, 'Ajena Inventada', null, 'B00000003');
  insert into public.party (id, account_id, name, tax_id) values (p, a, 'Inventada Uno, Empresa', null), (q, a, 'Otro Cliente Inventado', 'B00000009'), (otra, a, 'Ficha doble', 'B00000001');
  insert into public.conta_despacho_empresa (account_id, codigo, origen, company_id, party_id) values (a, 'Z1', 'erp10', e, p);
  insert into public.conta_cliente_a_punto (company_id, account_id, solas, drive) values (e, a, 'no_toca', 'sin_carpeta'), (e2, a, 'no_toca', 'encontrada');
  insert into public.conta_drive_conexion (account_id, estado, carpeta_madre_id, activa) values (a, 'conectada', 'carpetaClientes0001', true);
  insert into public.conta_drive_cliente (account_id, party_id, folder_id, origen) values (a, q, 'carpetaDeOtro00001', 'nombre'), (a, otra, 'carpetaDeSuDoble01', 'nombre');
  insert into public.conta_drive_rastreo (account_id) values (a) returning id into r;

  x := public._conta_drive_rastreo_tomar();
  if x->>'id' is distinct from r::text or x->>'madre' <> 'carpetaClientes0001' or jsonb_array_length(x->'clientes') <> 1 or x#>>'{clientes,0,company_id}' <> e::text
     or x#>>'{clientes,0,comercial}' <> 'Bar Ficticio' or jsonb_array_length(x#>'{clientes,0,nombres}') <> 2 then raise exception 'DRV2: lo que se toma, %', x; end if;
  if x->'ocupadas' <> '["carpetaDeOtro00001"]'::jsonb then raise exception 'DRV2: ocupadas, %', x->'ocupadas'; end if;
  if public._conta_drive_rastreo_tomar() is not null then raise exception 'DRV2: se toma dos veces'; end if;

  perform public._conta_drive_rastreo_acabar(r, null, null, 'Google no contesta');
  if (select hecho_at is not null or fallo is null from public.conta_drive_rastreo where id = r) then raise exception 'DRV2: un fallo no lo da por hecho'; end if;
  n := public._conta_drive_rastreo_acabar(r, '{"carpetas": 3}', jsonb_build_array(
    jsonb_build_object('company_id', e, 'folder_id', 'carpetaHallada0001', 'nombre', 'EMPRESA INVENTADA UNO', 'ruta', 'Fiscal', 'por', 'nombre', 'en_clientes', false, 'unidad', null, 'de_varios', false, 'ficheros', 4),
    jsonb_build_object('company_id', ajena, 'folder_id', 'carpetaAjena000001', 'nombre', 'AJENA', 'ruta', '', 'por', 'nif', 'en_clientes', false, 'unidad', null, 'de_varios', false, 'ficheros', 1)));
  if n <> 1 or not exists (select 1 from public.conta_drive_candidata where rastreo_id = r and company_id = e and ficheros = 4) then raise exception 'DRV2: guarda %, y nunca las de otra cuenta', n; end if;
  if (select hecho_at is null or fallo is not null from public.conta_drive_rastreo where id = r) then raise exception 'DRV2: no queda hecho'; end if;
  if (select drive from public.conta_cliente_a_punto where company_id = e) <> 'sin_carpeta' or exists (select 1 from public.conta_drive_carpeta where account_id = a) then raise exception 'DRV2: ha encendido una lectura'; end if;
  if has_table_privilege('authenticated', 'public.conta_drive_candidata', 'select') or has_table_privilege('anon', 'public.conta_drive_rastreo', 'select')
     or has_function_privilege('authenticated', 'public._conta_drive_rastreo_tomar()', 'execute') then raise exception 'DRV2: permisos'; end if;
  raise notice 'DRV2: bien.';
end $$;
