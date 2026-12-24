-- MIG1g · Buscar las carpetas de cien empresas con miles de fichas, en su tiempo. Todo inventado, en ROLLBACK.
do $$
declare a uuid := gen_random_uuid(); t0 timestamptz; ms numeric; x record;
begin
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  insert into public.accounts (id, name, slug) values (a, 'Despacho inventado', 'mig1g-' || left(a::text, 8));
  insert into public.party (account_id, name) select a, 'Ficha Inventada Número ' || n from generate_series(1, 7000) n;
  create temp table z on commit drop as select n, gen_random_uuid() c, gen_random_uuid() p from generate_series(1, 100) n;
  insert into public.company (id, account_id, legal_name, tax_id) select c, a, 'Empresa Inventada ' || n, 'B' || lpad(n::text, 8, '0') from z;
  insert into public.party (id, account_id, name, tax_id) select p, a, 'Empresa Inventada ' || n, 'B' || lpad(n::text, 8, '0') from z;
  insert into public.party (account_id, name) values (a, 'INVENTADA 7, EMPRESA');
  insert into public.conta_despacho_empresa (account_id, codigo, origen, company_id, party_id) select a, 'Z' || n, 'erp10', c, p from z;
  insert into public.conta_cliente_a_punto (company_id, account_id, solas, drive) select c, a, 'no_toca', 'por_buscar' from z;
  insert into public.conta_drive_conexion (account_id, estado, carpeta_madre_id, activa) values (a, 'conectada', 'carpetaClientes0001', true);
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_drive_conexion' and column_name = 'leer_solo') then
    execute format('update public.conta_drive_conexion set leer_solo = null where account_id = %L', a);
  end if;
  t0 := clock_timestamp();
  select count(*) n, count(*) filter (where b.homonimo) h, bool_and(b.nombre = 'Empresa Inventada ' || z.n and b.party_id = z.p and b.nif = 'B' || lpad(z.n::text, 8, '0')) bien,
         max(z.n) filter (where b.homonimo) cual into x from public.conta_drive_por_buscar(100) b join z on z.c = b.company_id;
  ms := extract(epoch from clock_timestamp() - t0) * 1000;
  if x.n <> 100 or x.h <> 1 or x.cual <> 7 or not x.bien then raise exception 'MIG1g: salen %', x; end if;
  if ms > 3000 then raise exception 'MIG1g: tarda % ms', round(ms); end if;
  raise notice 'MIG1g: bien, en % ms.', round(ms);
end $$;
