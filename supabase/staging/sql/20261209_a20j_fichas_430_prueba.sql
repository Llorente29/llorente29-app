-- supabase/staging/sql/20261209_a20j_fichas_430_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261209T1000 (A20j · 8 clientes con su 430 en otra ficha), con \i dentro de la transacción y
-- ROLLBACK: staging no cambia. Se crean DENTRO de la transacción la cuenta y la empresa de QBO con sus ids, los 8 clientes de
-- Cegid, sus 16 fichas (con los ids que nombra la 1000), sus 430 atadas a la otra ficha y sus filas de cobro, INVENTADOS (T11).
--
--   1. Sin la empresa de QBO, la 1000 no hace nada.
--   2. La guarda: con una 430 atada a otra ficha distinta de la medida, PARA sin tocar nada.
--   3. La 1000: los 8 con su 430 en la ficha de su código y el NIF de Cegid; 220 y 1013, con el nombre y la dirección de Cegid.
--   4. Otra vez: PARA.
--   5. La vuelta atrás: todo EXACTAMENTE como en el paso 0, fila a fila.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA A20j: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';
create function pg_temp.foto() returns table (t text, k text, v text) language sql as $$
  select 'l', id::text, to_jsonb(l)::text from public.company_account_link l where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655'
  union all select 'cc', company_id || '/' || party_id, to_jsonb(c)::text from public.conta_cobro_cliente c where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655'
  union all select 'cf', party_id::text, (to_jsonb(f) - 'updated_at')::text from public.customer_fiscal f where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655'
  union all select 'at', id::text, to_jsonb(a)::text from public.conta_cegid_atado a where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655'
  union all select 'dc', id::text, to_jsonb(d)::text from public.conta_cliente_dato_cambio d where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655'
$$;

-- 1 · Sin la empresa de QBO, nada.
create temp table _c1 on commit drop as select (select count(*) from public.company_account_link) a;
\i supabase/migrations/20261209T1000_a20j_fichas_430.sql
do $$ begin
  if (select a from _c1) <> (select count(*) from public.company_account_link) then raise exception 'PRUEBA A20j · 1: la 1000 ha escrito algo sin la empresa de QBO.'; end if;
  raise notice 'PRUEBA A20j · 1: sin la empresa de QBO, la 1000 no hace nada. OK';
end $$;

-- 0 · Como en producción el 03/12, inventado.
do $$
declare
  v_acc constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655'; v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  x record; v_c uuid; v_nif text; v_nif_otro text; v_i int := 0;
begin
  insert into public.accounts (id, name, slug) values (v_acc, 'Cuenta de prueba A20j', 'prueba-a20j-' || substr(md5(random()::text), 1, 8));
  insert into public.company (id, account_id, legal_name, tax_id) values (v_e, v_acc, 'Empresa de prueba A20j', 'B00000210');
  for x in select * from (values
      (144,  'eeb15bbe-be18-438c-b83c-337dc45f52a7'::uuid, '8f7726d2-5675-4e23-8f1c-7bc50faeb6ea'::uuid, '430'),
      (146,  '59ce9d72-384c-4d4d-b68c-3dc9dc68232c'::uuid, 'f65cd466-d64c-46d1-a5da-38e78e5309a3'::uuid, '430'),
      (263,  '7751a906-2663-4156-96c3-4f133f6ab428'::uuid, '513c05fc-597c-49f8-b314-11311ca4a160'::uuid, '430'),
      (359,  '088e1d51-3c32-47ca-9986-12689918232e'::uuid, '5bf68d3c-01f0-48e7-9c1e-6ee2bb6acaaa'::uuid, '430'),
      (418,  'f29014b2-61cd-4886-8c38-81dfb0242e60'::uuid, 'ccb0da16-0c21-4f4f-978e-c85e5d723d34'::uuid, '430'),
      (521,  '6bec7adc-6d7b-4698-be24-b5aa73e31756'::uuid, 'bcbb8879-5dad-49fb-9799-b53ba0fe453a'::uuid, '430'),
      (220,  '30f60cca-8cf4-4c0e-a279-c698978d5acc'::uuid, '31f7458e-2143-4a82-85b0-ffb9f0d3570a'::uuid, 'codigo'),
      (1013, 'abf422e5-a0ff-4b76-869c-a8a2b50e3c6f'::uuid, 'cdb778b5-e653-43a1-874c-0d6d65dc33b6'::uuid, 'codigo')) t(cli, cobro, otra, que) loop
    v_i := v_i + 1;
    -- NIF inventados válidos de forma (8 cifras + letra): el de Cegid y el otro.
    v_nif := lpad((10000000 + x.cli)::text, 8, '0'); v_nif := v_nif || substr('TRWAGMYFPDXBNJZSQVHLCKE', (v_nif::bigint % 23)::int + 1, 1);
    v_nif_otro := lpad((20000000 + x.cli)::text, 8, '0'); v_nif_otro := v_nif_otro || substr('TRWAGMYFPDXBNJZSQVHLCKE', (v_nif_otro::bigint % 23)::int + 1, 1);
    insert into public.conta_cegid_cliente (company_id, account_id, codigo, nombre_fiscal, nif, direccion, codigo_postal, poblacion, provincia)
    values (v_e, v_acc, x.cli, 'Cliente de prueba ' || x.cli, v_nif, 'CL INVENTADA ' || x.cli, '28001', 'MADRID', 'MADRID');
    insert into public.party (id, account_id, name, tax_id, source) values
      (x.cobro, v_acc, 'Ficha de cobro ' || x.cli, case when x.que = '430' then v_nif else v_nif_otro end, 'crm'),
      (x.otra,  v_acc, 'Otra ficha ' || x.cli,     case when x.que = '430' then v_nif_otro else v_nif end, 'migrated');
    insert into public.customer_fiscal (party_id, account_id, legal_name, fiscal_street, fiscal_postal_code, fiscal_city) values
      (x.cobro, v_acc, 'Ficha de cobro ' || x.cli, 'CL COBRO ' || x.cli, '28002', 'Madrid'),
      (x.otra,  v_acc, 'Otra ficha ' || x.cli, case when x.que = '430' then 'CL OTRA ' || x.cli end, '28003', null);
    insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente, updated_at, updated_by_name)
    values (v_e, x.cobro, v_acc, x.cli, timestamptz '2026-11-26 17:00:00+00', 'Prueba A20j');
    insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source)
    values (v_acc, v_e, 'pymes', '4300' || lpad(x.cli::text, 4, '0'), '4300', 'Cliente de prueba ' || x.cli, 'own', 'manual') returning id into v_c;
    insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source)
    values (v_acc, v_e, v_c, 'customer', x.otra::text, 'principal', 'manual');
  end loop;
  raise notice 'PRUEBA A20j · 0: como en producción el 03/12, inventado (% clientes)', v_i;
end $$;
create temp table _foto on commit drop as select * from pg_temp.foto();

-- 2 · La guarda: con la 430 del 144 atada a una ficha distinta de la medida, PARA y no toca nada.
update public.company_account_link set entity_id = 'eeb15bbe-be18-438c-b83c-337dc45f52a7'
 where entity_id = '8f7726d2-5675-4e23-8f1c-7bc50faeb6ea' and role = 'principal';
savepoint guarda;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261209T1000_a20j_fichas_430.sql
\set guarda_fallo :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint guarda;
\if :guarda_fallo
\echo 'PRUEBA A20j · 2: con una 430 distinta de la medida, la 1000 para y no toca nada. OK'
\else
do $$ begin raise exception 'PRUEBA A20j · 2: con una 430 distinta de la medida, la 1000 no ha parado.'; end $$;
\endif
update public.company_account_link set entity_id = '8f7726d2-5675-4e23-8f1c-7bc50faeb6ea'
 where entity_id = 'eeb15bbe-be18-438c-b83c-337dc45f52a7' and role = 'principal';
do $$ begin
  if exists ((select * from pg_temp.foto() except select * from _foto) union all (select * from _foto except select * from pg_temp.foto())) then
    raise exception 'PRUEBA A20j · 2: la guarda ha dejado algo escrito.'; end if;
end $$;

-- 3 · La 1000.
\i supabase/migrations/20261209T1000_a20j_fichas_430.sql
do $$
declare v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
begin
  if (select count(*) from public.conta_cobro_cliente c
        join public.company_account a on a.company_id = c.company_id and a.code = '4300' || lpad(c.codigo_cliente::text, 4, '0')
        join public.company_account_link l on l.company_account_id = a.id and l.role = 'principal' and l.entity = 'customer' and l.entity_id = c.party_id::text
        join public.party p on p.id = c.party_id
        join public.conta_cegid_cliente k on k.company_id = c.company_id and k.codigo = c.codigo_cliente
       where c.company_id = v_e and p.tax_id = public.party_nif(k.nif)) <> 8 then
    raise exception 'PRUEBA A20j · 3: no quedan los 8 con su 430 en la ficha de su código y el NIF de Cegid.'; end if;
  if (select count(*) from public.customer_fiscal f join public.conta_cobro_cliente c on c.party_id = f.party_id and c.company_id = v_e
       where c.codigo_cliente in (220, 1013) and f.legal_name = 'Cliente de prueba ' || c.codigo_cliente and f.fiscal_city = 'MADRID' and f.fiscal_postal_code = '28001') <> 2 then
    raise exception 'PRUEBA A20j · 3: 220 y 1013 no llevan el nombre y la dirección de Cegid.'; end if;
  if (select count(*) from public.conta_cegid_atado where company_id = v_e) <> 2 then raise exception 'PRUEBA A20j · 3: faltan los 2 «Atar».'; end if;
  raise notice 'PRUEBA A20j · 3: los 8, con su 430 en la ficha de su código y el NIF de Cegid; 220 y 1013 con los datos de Cegid. OK';
end $$;

-- 4 · Otra vez: PARA.
savepoint otra_vez;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261209T1000_a20j_fichas_430.sql
\set otra_fallo :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint otra_vez;
\if :otra_fallo
\echo 'PRUEBA A20j · 4: otra vez, la 1000 para y no toca nada. OK'
\else
do $$ begin raise exception 'PRUEBA A20j · 4: la 1000 se ha aplicado dos veces.'; end $$;
\endif

-- 5 · La vuelta atrás: todo EXACTAMENTE como en el paso 0.
\i supabase/vuelta-atras/20261209T1000_a20j_fichas_430.down.sql
do $$
declare v_n int;
begin
  select count(*) into v_n from ((select * from pg_temp.foto() except select * from _foto) union all (select * from _foto except select * from pg_temp.foto())) d;
  if v_n <> 0 then raise exception 'PRUEBA A20j · 5: después de la vuelta atrás, % filas no son como antes.', v_n; end if;
  raise notice 'PRUEBA A20j · 5: la vuelta atrás lo deja todo exactamente como estaba, fila a fila. OK';
end $$;

rollback;
