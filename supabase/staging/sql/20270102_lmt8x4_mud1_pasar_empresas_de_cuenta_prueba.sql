-- supabase/staging/sql/20270102_lmt8x4_mud1_pasar_empresas_de_cuenta_prueba.sql
--
-- SOLO STAGING. Prueba de la 20270102T0500 (MUD1 · pasar las empresas de una cuenta a la de su despacho) y de su vuelta atrás. En una transacción con ROLLBACK. Todo inventado.
--   1 · No pasa si el destino no es un despacho, si no lleva la empresa o si ya la tiene activa. 2 · Pasa: misma foto, cadena entera, cero cruces, el tercero repetido es el del
--   destino, la plataforma va aparte y la copia apagada cede el N.I.F. 3 · Las demás empresas del despacho, iguales. 4 · Quien está en el despacho lee la carpeta; otro, no.
--   5 · Se deshace, también con un asiento entrado después, y queda como al principio.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA MUD1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
\i supabase/migrations/20270102T0500_lmt8x4_mud1_pasar_empresas_de_cuenta.sql
\i supabase/migrations/20270102T0500_lmt8x4_mud1_pasar_empresas_de_cuenta.sql
set local session_replication_role = replica;
create function pg_temp.i(n text) returns uuid language sql immutable as $$ select ('9a030000-0000-4000-8000-0000000000' || n)::uuid $$;
insert into public.accounts (id, name, slug, tax_advisor_since) values (pg_temp.i('a0'), 'Despacho de Prueba MUD1', 'prueba-mud1', now());
insert into public.accounts (id, name, slug) values (pg_temp.i('b0'), 'Grupo de Prueba MUD1', 'prueba-mud1-b'), (pg_temp.i('d0'), 'Ajena de Prueba MUD1', 'prueba-mud1-d');
insert into auth.users (id, email) values (pg_temp.i('e1'), 'jefa@prueba-mud1.example'), (pg_temp.i('e3'), 'fuera@prueba-mud1.example');
insert into public.user_profiles (user_id, account_id, role, active, display_name) values
  (pg_temp.i('e1'), pg_temp.i('a0'), 'admin', true, 'Jefa'), (pg_temp.i('e1'), pg_temp.i('b0'), 'admin', true, 'Jefa'), (pg_temp.i('e3'), pg_temp.i('d0'), 'admin', true, 'De fuera');
-- El despacho, con Norte (c1) y una copia apagada de Oeste (c4); el grupo, con Sur (c2) y Oeste (c3).
insert into public.company (id, account_id, legal_name, tax_id, is_active) values
  (pg_temp.i('c1'), pg_temp.i('a0'), 'Norte Inventada, S.L.', 'B00000011', true), (pg_temp.i('c4'), pg_temp.i('a0'), 'OESTE INVENTADA (COPIA), S.L.', 'B00000033', false),
  (pg_temp.i('c2'), pg_temp.i('b0'), 'Sur Inventada, S.L.', 'B00000022', true), (pg_temp.i('c3'), pg_temp.i('b0'), 'Oeste Inventada, S.L.', 'B-00000033', true);
insert into public.conta_despacho_empresa (account_id, codigo, company_id) values (pg_temp.i('a0'), '902', pg_temp.i('c2'));
insert into public.company_tax_presenter (company_id, account_id, mode, advisor_account_id, advisor_basis, consented_by, consented_by_name, consented_at, since) values
  (pg_temp.i('c2'), pg_temp.i('b0'), 'advisor', pg_temp.i('a0'), 'social_collaborator', pg_temp.i('e1'), 'Jefa', now(), '2026-11-08');
insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on) select c.account_id, c.id, '2026', '2026-01-01', '2026-12-31' from public.company c where c.id in (pg_temp.i('c1'), pg_temp.i('c2'));
-- El mismo proveedor en las dos cuentas, uno que solo está en el grupo, y Glovo (aquí «Reparto»), que en el grupo es además plataforma.
insert into public.sales_channel (id, account_id, name, slug) values (pg_temp.i('90'), pg_temp.i('b0'), 'Reparto', 'reparto');
insert into public.party (id, account_id, name, tax_id) values
  (pg_temp.i('f1'), pg_temp.i('a0'), 'Frutas Inventadas', 'B00000044'), (pg_temp.i('f2'), pg_temp.i('b0'), 'FRUTAS INVENTADAS SL', 'B00000044'), (pg_temp.i('f3'), pg_temp.i('b0'), 'Solo del Grupo', 'B00000055'),
  (pg_temp.i('f4'), pg_temp.i('a0'), 'Reparto Inventado', 'B00000066'), (pg_temp.i('f5'), pg_temp.i('b0'), 'Reparto Inventado SL', 'B00000066');
insert into public.supplier (id, account_id, name, tax_id) values (pg_temp.i('51'), pg_temp.i('a0'), 'Frutas Inventadas', 'B-00000044'), (pg_temp.i('52'), pg_temp.i('b0'), 'FRUTAS INVENTADAS SL', 'B00000044'), (pg_temp.i('53'), pg_temp.i('b0'), 'Solo del Grupo', 'B00000055');
insert into public.party_role (account_id, party_id, role, supplier_id, channel_id) values
  (pg_temp.i('a0'), pg_temp.i('f1'), 'supplier', pg_temp.i('51'), null), (pg_temp.i('b0'), pg_temp.i('f2'), 'supplier', pg_temp.i('52'), null), (pg_temp.i('b0'), pg_temp.i('f3'), 'supplier', pg_temp.i('53'), null),
  (pg_temp.i('b0'), pg_temp.i('f5'), 'platform', null, pg_temp.i('90'));
-- Un cliente del grupo (f7) que en el despacho (f6) está, pero no como cliente ni con sus datos de facturar; y un proveedor cuyo tercero está en el despacho y su ficha de proveedor no.
insert into public.party (id, account_id, name, tax_id) values (pg_temp.i('f6'), pg_temp.i('a0'), 'Cliente Inventado', 'B00000077'), (pg_temp.i('f7'), pg_temp.i('b0'), 'Cliente Inventado SL', 'B00000077');
insert into public.customer_fiscal (party_id, account_id, legal_name) values (pg_temp.i('f7'), pg_temp.i('b0'), 'Cliente Inventado SL');
insert into public.supplier (id, account_id, name) values (pg_temp.i('57'), pg_temp.i('b0'), 'Cliente Inventado SL');
insert into public.party_role (account_id, party_id, role, supplier_id) values (pg_temp.i('b0'), pg_temp.i('f7'), 'customer', null), (pg_temp.i('b0'), pg_temp.i('f7'), 'supplier', pg_temp.i('57'));
insert into public.channel_settlement (account_id, import_key, party_id, channel_id) values (pg_temp.i('b0'), 'prueba-mud1', pg_temp.i('f5'), pg_temp.i('90'));
insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source)
select c.account_id, c.id, 'general', x, left(x, 3), 'Cuenta ' || x, 'own', 'manual' from public.company c, unnest(array['40000001', '40000002', '57200001', '60000001']) x where c.id in (pg_temp.i('c1'), pg_temp.i('c2'));
insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source)
select a.account_id, a.company_id, a.id, 'supplier', case a.code when '40000001' then pg_temp.i('52') else pg_temp.i('53') end::text, 'principal', 'manual' from public.company_account a where a.company_id = pg_temp.i('c2') and a.code like '400%';
insert into public.supplier_invoice (id, account_id, company_id, supplier_id, invoice_number, invoice_date, status) values (pg_temp.i('71'), pg_temp.i('b0'), pg_temp.i('c2'), pg_temp.i('52'), 'F-1', '2026-10-02', 'en_revision');
insert into public.document_inbox (id, account_id, company_id, channel, file_path) values (pg_temp.i('81'), pg_temp.i('b0'), pg_temp.i('c2'), 'subida', pg_temp.i('b0') || '/inventado.pdf');
create function pg_temp.asi(e text, n int, tercero uuid, importe numeric) returns void language plpgsql as $$
declare v uuid := gen_random_uuid();
begin
  insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, number, entry_date, concept, source_type, status, validated_at, chain_seq, hash, party_id)
  select v, f.account_id, f.company_id, f.id, 1, n, date '2026-10-01' + n, 'Prueba MUD1', 'manual', 'validado', now(), n, 'x', tercero from public.fiscal_year f where f.company_id = pg_temp.i(e);
  insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, party_id)
  select a.account_id, a.company_id, v, k.p, a.id, k.d, k.h, case when k.c = '40000001' then tercero end
    from (values (1, '60000001', importe, 0), (2, '40000001', 0, importe)) k(p, c, d, h) join public.company_account a on a.company_id = pg_temp.i(e) and a.code = k.c;
end $$;
select pg_temp.asi('c1', 1, pg_temp.i('f1'), 500), pg_temp.asi('c2', 1, null, 10.01), pg_temp.asi('c2', 2, pg_temp.i('f2'), 20.02), pg_temp.asi('c2', 3, pg_temp.i('f3'), 30.03);
select public._conta_erp10_cambio_encadenar(c, 1) from unnest(array[pg_temp.i('c1'), pg_temp.i('c2')]) c;
set local session_replication_role = origin;

create function pg_temp.huella(todo boolean) returns text language sql as $$
  select md5(string_agg(x, '|' order by x)) from (
    select to_jsonb(t)::text x from public.journal_entry t where todo or t.company_id = pg_temp.i('c1') union all select to_jsonb(t)::text from public.journal_line t where todo or t.company_id = pg_temp.i('c1')
    union all select to_jsonb(t)::text from public.company t where todo or t.id = pg_temp.i('c1') union all select to_jsonb(t)::text from public.party t where todo or t.id in (pg_temp.i('f1'), pg_temp.i('f4'))
    union all select to_jsonb(t)::text from public.supplier t where todo or t.id = pg_temp.i('51') union all select to_jsonb(t)::text from public.party_role t where todo or t.party_id in (pg_temp.i('f1'), pg_temp.i('f4'))
    union all select to_jsonb(t)::text from public.supplier_invoice t where todo union all select to_jsonb(t)::text from public.company_account_link t where todo union all select to_jsonb(t)::text from public.company_account t where todo
    union all select to_jsonb(t)::text from public.channel_settlement t where todo union all select to_jsonb(t)::text from public.sales_channel t where todo union all select to_jsonb(t)::text from public.conta_despacho_empresa t where todo union all select to_jsonb(t)::text from public.company_tax_presenter t where todo union all select to_jsonb(t)::text from public.document_inbox t where todo union all select to_jsonb(t)::text from public.customer_fiscal t where todo) z
$$;
create temp table _a as select pg_temp.huella(true) entera, pg_temp.huella(false) norte;
create function pg_temp.falla(sql text, dice text) returns void language plpgsql as $$
begin
  begin execute sql; exception when others then if sqlerrm like '%' || dice || '%' then return; end if; raise exception 'PRUEBA MUD1: esperaba «%» y dice «%»', dice, sqlerrm; end;
  raise exception 'PRUEBA MUD1: tenía que fallar (%)', dice;
end $$;

-- 1
select pg_temp.falla(format('insert into public.document_inbox (account_id, channel, file_path) values (%L, ''subida'', %L)', pg_temp.i('d0'), pg_temp.i('b0') || '/x.pdf'), 'document_inbox_check4');
select pg_temp.falla(format('select public._conta_cuenta_pasar(%L, %L, ''p'')', pg_temp.i('b0'), pg_temp.i('d0')), 'no es de un despacho');
select pg_temp.falla(format('select public._conta_cuenta_pasar(%L, %L, ''p'')', pg_temp.i('b0'), pg_temp.i('a0')), 'no lleva todas');
set local session_replication_role = replica;
insert into public.conta_despacho_empresa (id, account_id, codigo, company_id) values (pg_temp.i('d3'), pg_temp.i('a0'), '903', pg_temp.i('c3'));
update public.company set is_active = true where id = pg_temp.i('c4');
set local session_replication_role = origin;
select pg_temp.falla(format('select public._conta_cuenta_pasar(%L, %L, ''p'')', pg_temp.i('b0'), pg_temp.i('a0')), 'ya está activa');
set local session_replication_role = replica;
update public.company set is_active = false where id = pg_temp.i('c4');
set local session_replication_role = origin;
drop table _a; create temp table _a as select pg_temp.huella(true) entera, pg_temp.huella(false) norte;

-- 2, 3
create temp table _r as select public._conta_cuenta_pasar(pg_temp.i('b0'), pg_temp.i('a0'), 'Prueba') r;
do $$
declare d uuid := pg_temp.i('a0');
begin
  if (select count(*) from public.company where account_id = pg_temp.i('b0')) <> 0 or (select count(*) from public.company where account_id = d) <> 4 then raise exception 'PRUEBA MUD1: las empresas no han pasado.'; end if;
  if exists (select 1 from public.journal_entry where company_id = pg_temp.i('c2') and account_id <> d) or exists (select 1 from public.journal_line where company_id = pg_temp.i('c2') and account_id <> d) then raise exception 'PRUEBA MUD1: asientos atrás.'; end if;
  if (select array_agg(party_id order by number) from public.journal_entry where company_id = pg_temp.i('c2')) is distinct from array[null, pg_temp.i('f1'), pg_temp.i('f3')] then raise exception 'PRUEBA MUD1: los terceros.'; end if;
  if public._conta_cadena_rota(pg_temp.i('c2')) <> 0 then raise exception 'PRUEBA MUD1: la cadena.'; end if;
  if (select supplier_id from public.supplier_invoice where id = pg_temp.i('71')) <> pg_temp.i('51') then raise exception 'PRUEBA MUD1: la factura no va al proveedor del despacho.'; end if;
  if (select array_agg(entity_id::uuid order by entity_id) from public.company_account_link where company_id = pg_temp.i('c2')) <> array[pg_temp.i('51'), pg_temp.i('53')] then raise exception 'PRUEBA MUD1: las subcuentas.'; end if;
  if (select count(*) from public.supplier where account_id = d) <> 3 or (select account_id from public.supplier where id = pg_temp.i('52')) <> pg_temp.i('b0') then raise exception 'PRUEBA MUD1: los proveedores.'; end if;
  if (select array_agg(role || account_id order by role) from public.party_role where party_id = pg_temp.i('f6')) <> array['customer' || d, 'supplier' || d] or not exists (select 1 from public.customer_fiscal where party_id = pg_temp.i('f6') and account_id = d)
    then raise exception 'PRUEBA MUD1: el cliente repetido pierde su papel o sus datos de facturar.'; end if;
  if exists (select 1 from public.party where account_id = d and source = 'manual' and id not in (pg_temp.i('f1'), pg_temp.i('f4'), pg_temp.i('f6'))) then raise exception 'PRUEBA MUD1: un cliente de la empresa pasaría por cliente del despacho.'; end if;
  if exists (select 1 from public.party_role where party_id = pg_temp.i('f4')) then raise exception 'PRUEBA MUD1: la ficha común no puede ser plataforma.'; end if;
  if not exists (select 1 from public.party p join public.party_role r on r.party_id = p.id and r.role = 'platform' join public.channel_settlement s on s.party_id = p.id
                  where p.account_id = d and r.account_id = d and s.account_id = d and p.tax_id is null and p.name = 'Reparto Inventado SL (plataforma)') then raise exception 'PRUEBA MUD1: la plataforma.'; end if;
  if (select tax_id from public.company where id = pg_temp.i('c4')) is not null or (select tax_id from public.company where id = pg_temp.i('c3')) <> 'B-00000033' then raise exception 'PRUEBA MUD1: la copia.'; end if;
  if exists (select 1 from public.company_tax_presenter where company_id = pg_temp.i('c2')) then raise exception 'PRUEBA MUD1: sobra el permiso entre cuentas.'; end if;
  if pg_temp.huella(false) <> (select norte from _a) then raise exception 'PRUEBA MUD1: ha cambiado algo de otra empresa del despacho.'; end if;
end $$;
-- 4
select pg_temp.falla(format('insert into public.document_inbox (account_id, channel, file_path) values (%L, ''subida'', %L)', pg_temp.i('d0'), pg_temp.i('b0') || '/x.pdf'), 'document_inbox_check4');
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.i('e1'), 'role', 'authenticated')::text, true);
set local role authenticated;
do $$ begin if not public._conta_carpeta_mudada('9a030000-0000-4000-8000-0000000000b0') or public._conta_carpeta_mudada('9a030000-0000-4000-8000-0000000000d0') then raise exception 'PRUEBA MUD1: la jefa no lee la carpeta.'; end if; end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.i('e3'), 'role', 'authenticated')::text, true);
set local role authenticated;
do $$ begin if public._conta_carpeta_mudada('9a030000-0000-4000-8000-0000000000b0') then raise exception 'PRUEBA MUD1: uno de fuera lee la carpeta.'; end if; end $$;
reset role;
select set_config('request.jwt.claims', '', true);
-- 5
savepoint antes_de_deshacer;
select public._conta_cuenta_pasar_deshacer((select (r->>'id')::uuid from _r));
do $$ begin if pg_temp.huella(true) <> (select entera from _a) then raise exception 'PRUEBA MUD1: al deshacer no queda como estaba.'; end if; end $$;
select pg_temp.falla(format('select public._conta_cuenta_pasar_deshacer(%L)', (select r->>'id' from _r)), 'ya está deshecha');
rollback to savepoint antes_de_deshacer;
set local session_replication_role = replica;
select pg_temp.asi('c2', 4, pg_temp.i('f3'), 40.04);
insert into public.document_inbox (account_id, company_id, channel, file_path) values (pg_temp.i('a0'), pg_temp.i('c2'), 'subida', pg_temp.i('a0') || '/de-despues.pdf');
select public._conta_erp10_cambio_encadenar(pg_temp.i('c2'), 4);
set local session_replication_role = origin;
select public._conta_cuenta_pasar_deshacer((select (r->>'id')::uuid from _r));
do $$ begin
  if (select count(*) from public.journal_entry where company_id = pg_temp.i('c2') and account_id = pg_temp.i('b0')) <> 4 or (select count(*) from public.document_inbox where account_id = pg_temp.i('b0')) <> 2 or public._conta_cadena_rota(pg_temp.i('c2')) <> 0 then raise exception 'PRUEBA MUD1: el asiento de después no ha vuelto.'; end if;
end $$;
\i supabase/vuelta-atras/20270102T0500_lmt8x4_mud1_pasar_empresas_de_cuenta.down.sql
do $$ begin if to_regclass('public.conta_mudanza') is null or to_regproc('public._conta_cuenta_pasar') is not null then raise exception 'PRUEBA MUD1: con un documento de después, se queda su regla y nada más.'; end if; end $$;
delete from public.document_inbox where file_path like '%de-despues.pdf';
\i supabase/vuelta-atras/20270102T0500_lmt8x4_mud1_pasar_empresas_de_cuenta.down.sql
do $$ begin if to_regclass('public.conta_mudanza') is not null or to_regproc('public._conta_cuenta_pasar') is not null then raise exception 'PRUEBA MUD1: la vuelta atrás deja algo.'; end if; end $$;
\echo PRUEBA MUD1 · TODO BIEN
rollback;
