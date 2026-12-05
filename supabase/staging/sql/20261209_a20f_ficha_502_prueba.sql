-- supabase/staging/sql/20261209_a20f_ficha_502_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261209T0700 (A20f · el 502 de QBO, a la ficha de su titular), con \i dentro de la transacción y
-- ROLLBACK: staging no cambia. Se crean DENTRO de la transacción la cuenta y la empresa de QBO con sus ids, el 502 de Cegid y
-- las dos fichas con los ids que nombra la 0700, INVENTADOS (T11).
--
--   1. Sin la empresa de QBO, la 0700 no hace nada.
--   2. La guarda: con la ficha del titular sin el NIF del 502, PARA sin tocar nada.
--   3. La 0700: el 502 en la ficha del titular (con su cliente de GoCardless), su «Atar», la ficha fiscal con el nombre, la calle,
--      el CP y la población de la ficha de antes, los campos apuntados; la otra empresa, igual.
--   4. Otra vez: PARA sin tocar nada.
--   5. La vuelta atrás: todo EXACTAMENTE como en el paso 0, fila a fila.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA A20f: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';
create function pg_temp.foto() returns table (t text, k text, v text) language sql as $$
  select 'cc', company_id || '/' || party_id, (to_jsonb(c))::text from public.conta_cobro_cliente c where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655'
  union all select 'cf', party_id::text, (to_jsonb(f) - 'updated_at')::text from public.customer_fiscal f where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655'
  union all select 'at', id::text, to_jsonb(a)::text from public.conta_cegid_atado a where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655'
  union all select 'dc', id::text, to_jsonb(d)::text from public.conta_cliente_dato_cambio d where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655'
  union all select 'p', id::text, to_jsonb(p)::text from public.party p where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655'
$$;

-- 1 · Sin la empresa de QBO, nada.
create temp table _c1 on commit drop as select (select count(*) from public.conta_cobro_cliente) a, (select count(*) from public.conta_cegid_atado) b;
\i supabase/migrations/20261209T0700_a20f_ficha_502.sql
do $$ begin
  if (select a from _c1) <> (select count(*) from public.conta_cobro_cliente) or (select b from _c1) <> (select count(*) from public.conta_cegid_atado) then
    raise exception 'PRUEBA A20f · 1: la 0700 ha escrito algo sin la empresa de QBO.'; end if;
  raise notice 'PRUEBA A20f · 1: sin la empresa de QBO, la 0700 no hace nada. OK';
end $$;

-- 0 · Como en producción el 03/12, inventado.
do $$
declare
  v_acc constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655'; v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_e2 constant uuid := 'dc43e21d-2992-4eb3-a378-c867f86d6644';
  v_soc constant uuid := 'e89f74ef-98ff-4b1d-a4e1-783048fb7a37'; v_tit constant uuid := '8a87f966-11d3-433c-a46c-a3b6ff00851b';
begin
  insert into public.accounts (id, name, slug) values (v_acc, 'Cuenta de prueba A20f', 'prueba-a20f-' || substr(md5(random()::text), 1, 8));
  insert into public.company (id, account_id, legal_name, tax_id) values (v_e, v_acc, 'Empresa de prueba A20f', 'B00000206'), (v_e2, v_acc, 'Otra de prueba A20f', 'B00000207');
  insert into public.conta_cegid_cliente (company_id, account_id, codigo, nombre_fiscal, nif, direccion, codigo_postal, poblacion, provincia)
  values (v_e, v_acc, 502, 'Titular De Prueba, A20f', '00000502T', 'CL INVENTADA 13 C 2 D', '28924', 'MADRID', 'MADRID');
  insert into public.party (id, account_id, name, tax_id, source) values (v_soc, v_acc, 'Sociedad de prueba A20f SL', null, 'crm'),
                                                                          (v_tit, v_acc, 'TITULAR DE PRUEBA A20F', '00000502T', 'crm');
  insert into public.customer_fiscal (party_id, account_id, legal_name, fiscal_street, fiscal_postal_code, fiscal_city, fiscal_province)
  values (v_soc, v_acc, 'Titular De Prueba, A20f', 'CL INVENTADA 13 C 2 D', '28924', 'Alcorcón', 'Madrid'),
         (v_tit, v_acc, 'TITULAR DE PRUEBA A20F', 'CALLE INVENTADA 13 28051 MADRID', '28051', null, null);
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente, forma_cobro, gc_cliente_id, gc_casado_por, updated_at, updated_by_name)
  values (v_e, v_soc, v_acc, 502, 'gocardless', 'CU_PRUEBA_A20F', 'correo', timestamptz '2026-11-26 17:00:04+00', 'Prueba A20f'),
         (v_e2, v_soc, v_acc, null, null, null, null, timestamptz '2026-11-26 17:00:04+00', 'Prueba A20f');
  raise notice 'PRUEBA A20f · 0: como en producción el 03/12, inventado';
end $$;
create temp table _foto on commit drop as select * from pg_temp.foto();

-- 2 · La guarda: con la ficha del titular sin el NIF del 502, PARA y no toca nada.
update public.party set tax_id = '00000503J' where id = '8a87f966-11d3-433c-a46c-a3b6ff00851b';
savepoint guarda;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261209T0700_a20f_ficha_502.sql
\set guarda_fallo :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint guarda;
\if :guarda_fallo
\echo 'PRUEBA A20f · 2: con la ficha del titular sin el NIF del 502, la 0700 para y no toca nada. OK'
\else
do $$ begin raise exception 'PRUEBA A20f · 2: con la ficha del titular sin el NIF del 502, la 0700 no ha parado.'; end $$;
\endif
update public.party set tax_id = '00000502T' where id = '8a87f966-11d3-433c-a46c-a3b6ff00851b';
do $$ begin
  if exists ((select * from pg_temp.foto() except select * from _foto) union all (select * from _foto except select * from pg_temp.foto())) then
    raise exception 'PRUEBA A20f · 2: la guarda ha dejado algo escrito.'; end if;
end $$;

-- 3 · La 0700.
\i supabase/migrations/20261209T0700_a20f_ficha_502.sql
do $$
declare v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4'; v_tit constant uuid := '8a87f966-11d3-433c-a46c-a3b6ff00851b';
begin
  if not exists (select 1 from public.conta_cobro_cliente where company_id = v_e and codigo_cliente = 502 and party_id = v_tit
                   and gc_cliente_id = 'CU_PRUEBA_A20F' and forma_cobro = 'gocardless') then
    raise exception 'PRUEBA A20f · 3: el 502 no está, con su GoCardless, en la ficha del titular.'; end if;
  if not exists (select 1 from public.conta_cobro_cliente where company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and party_id = 'e89f74ef-98ff-4b1d-a4e1-783048fb7a37') then
    raise exception 'PRUEBA A20f · 3: ha tocado la fila de la otra empresa.'; end if;
  if not exists (select 1 from public.customer_fiscal where party_id = v_tit and legal_name = 'Titular De Prueba, A20f' and fiscal_street = 'CL INVENTADA 13 C 2 D'
                   and fiscal_postal_code = '28924' and fiscal_city = 'Alcorcón' and fiscal_province = 'Madrid') then
    raise exception 'PRUEBA A20f · 3: la ficha fiscal del titular no lleva los datos de Cegid.'; end if;
  if (select count(*) from public.conta_cegid_atado where company_id = v_e and party_id = v_tit and codigo = 502 and como = 'a_mano') <> 1 then
    raise exception 'PRUEBA A20f · 3: falta el «Atar» del 502.'; end if;
  if (select count(*) from public.conta_cliente_dato_cambio where party_id = v_tit) <> 5 then
    raise exception 'PRUEBA A20f · 3: no están apuntados los 5 campos cambiados (%).', (select count(*) from public.conta_cliente_dato_cambio where party_id = v_tit); end if;
  raise notice 'PRUEBA A20f · 3: el 502, con su GoCardless, en la ficha del titular, con los datos de Cegid; la otra empresa, igual. OK';
end $$;

-- 4 · Otra vez: PARA.
savepoint otra_vez;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261209T0700_a20f_ficha_502.sql
\set otra_fallo :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint otra_vez;
\if :otra_fallo
\echo 'PRUEBA A20f · 4: otra vez, la 0700 para y no toca nada. OK'
\else
do $$ begin raise exception 'PRUEBA A20f · 4: la 0700 se ha aplicado dos veces.'; end $$;
\endif

-- 5 · La vuelta atrás: todo EXACTAMENTE como en el paso 0.
\i supabase/vuelta-atras/20261209T0700_a20f_ficha_502.down.sql
do $$
declare v_n int;
begin
  select count(*) into v_n from ((select * from pg_temp.foto() except select * from _foto) union all (select * from _foto except select * from pg_temp.foto())) d;
  if v_n <> 0 then raise exception 'PRUEBA A20f · 5: después de la vuelta atrás, % filas no son como antes.', v_n; end if;
  raise notice 'PRUEBA A20f · 5: la vuelta atrás lo deja todo exactamente como estaba, fila a fila. OK';
end $$;

rollback;
