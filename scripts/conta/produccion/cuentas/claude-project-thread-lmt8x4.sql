-- scripts/conta/produccion/cuentas/claude-project-thread-lmt8x4.sql
--
-- LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. Sin importes: de ellos, su huella. Con la tanda solo cambian la cuenta (orden 1), las fichas repetidas (5) y lo que queda en la de origen (6).
with e as (select c.id, c.account_id, d.codigo from public.company c join public.conta_despacho_empresa d on d.company_id = c.id and d.account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655'
             where d.codigo in ('1557', '1558', '1559') and c.id in ('bd73d3ae-2a43-4896-a70a-73f92b62c065', '328360db-736f-4d45-b4ee-ecf1ca96fa15', '86d8022d-7a92-4f9d-9cf9-d53729e96ef1')),
viejas as materialized (select string_agg(x.id::text, '|') ids from (
  select a.id from public.party a join public.party b on b.tax_id = a.tax_id and b.account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655' where a.account_id = 'a175c0b8-2eaf-4285-9688-53042910a86e'
  union all select a.id from public.supplier a join public.supplier b on public._conta_nif_clave(b.tax_id) = public._conta_nif_clave(a.tax_id) and b.account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655'
             where a.account_id = 'a175c0b8-2eaf-4285-9688-53042910a86e') x),
tablas as materialized (select c.relname::text t from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and not c.relispartition and c.relname !~ '(^_|backup|respaldo|mudanza)'
  and (select count(*) from pg_attribute z where z.attrelid = c.oid and z.attname in ('account_id', 'company_id') and not z.attisdropped) = 2),
citas as materialized (select t, (xpath('/row/n/text()', query_to_xml(format('select count(*) n from public.%I x where x.company_id in (%s) and x::text ~ %L', t, coalesce((select string_agg(quote_literal(id), ',') from e), 'null'), coalesce((select ids from viejas), 'ninguna')), false, true, '')))[1]::text::int n from tablas),
rutas as materialized (select t, (xpath('/row/n/text()', query_to_xml(format('select count(*) n from public.%I x where x.company_id in (%s) and (to_jsonb(x) - ''account_id'')::text like ''%%a175c0b8%%''', t, coalesce((select string_agg(quote_literal(id), ',') from e), 'null')), false, true, '')))[1]::text::int n from tablas)
select clave, valor from (
  select 1 o, codigo || ' · cuenta' clave, left(account_id::text, 8) valor from e
  union all select 2, codigo || ' · asientos', (select count(*) from public.journal_entry j where j.company_id = e.id)::text from e
  union all select 2, codigo || ' · huella de los saldos, subcuenta a subcuenta', (select md5(coalesce(string_agg(x.code || ':' || x.d || ':' || x.h, '|' order by x.code), '')) from (select a.code, sum(l.debit) d, sum(l.credit) h
      from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.company_id = e.id group by 1) x) from e
  union all select 2, codigo || ' · huella del libro del I.V.A.', (select md5(coalesce(string_agg(md5((to_jsonb(v) - array['account_id', 'party_id', 'updated_at'])::text), '' order by v.id), '')) from public.vat_book_entry v where v.company_id = e.id) from e
  union all select 2, codigo || ' · recibidas', (select count(*) from public.supplier_invoice s where s.company_id = e.id)::text from e
  union all select 2, codigo || ' · movimientos de banco', (select count(*) from public.bank_movement b where b.company_id = e.id)::text from e
  union all select 2, codigo || ' · asientos con la cadena de huellas rota', public._conta_cadena_rota(e.id)::text from e
  union all select 3, 'despacho · clientes en su Directorio', (select count(*) from public._conta_clientes_del_despacho('f4e8032d-510a-4e57-914c-4b67732d8655'))::text
  union all select 3, 'despacho · asientos de sus demás empresas hasta el 1/01/2027', (select count(*) from public.journal_entry j where j.account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655' and j.company_id not in (select id from e) and j.created_at < '2027-01-02')::text
  union all select 4, 'las tres · filas que guardan una ruta de la carpeta de origen', coalesce((select string_agg(t || ' ' || n, ', ' order by t) from rutas where n > 0), 'ninguna')
  union all select 5, 'las tres · filas que citan una ficha repetida de la cuenta de origen', coalesce((select string_agg(t || ' ' || n, ', ' order by t) from citas where n > 0), 'ninguna')
  union all select 6, 'cuenta de origen · empresas, terceros, proveedores', concat_ws(', ', (select count(*) from public.company where account_id = 'a175c0b8-2eaf-4285-9688-53042910a86e'),
      (select count(*) from public.party where account_id = 'a175c0b8-2eaf-4285-9688-53042910a86e'), (select count(*) from public.supplier where account_id = 'a175c0b8-2eaf-4285-9688-53042910a86e'))
) t order by o, clave;
