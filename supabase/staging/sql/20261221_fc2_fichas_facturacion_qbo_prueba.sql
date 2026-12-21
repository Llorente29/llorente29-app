-- supabase/staging/sql/20261221_fc2_fichas_facturacion_prueba.sql
--
-- SOLO STAGING. Prueba del FC2 (20261221T2130_mit2px_fc2_fichas_facturacion_qbo) y de su vuelta atrás, sobre datos. Todo en una
-- transacción con ROLLBACK: staging no cambia. En staging no existe la empresa de QBO: se crea aquí, en la cuenta A de
-- las semillas, con todo INVENTADO (T11). Una ficha por caso:
--   1 · sin fila fiscal, con factura y su cliente en Cegid: todo de Cegid; provincia por el CP, tipo por el NIF.
--   2 · la calle puesta y el CP y la ciudad vacíos; Cegid dice la misma calle: se completa.
--   3 · otra calle que la de Cegid y sin CP: la dirección no se mezcla (queda vacía); el teléfono sí.
--   4 · sin Cegid y sin fila en conta_cobro_cliente: NIF, nombre y dirección de su última factura emitida.
--   5 · con Cegid pero sin factura ni cuota: no se toca.
--   6 · ficha completa y distinta de Cegid: no se pisa nada.
--   7 · sin NIF, y el de su factura ya es de otra ficha (la 6): no se pone.
--   8 · sin fila en conta_cobro_cliente y con la factura sin dirección: todo de Cegid por el mismo NIF; el correo de Cegid es el
--       de la propia QBO y no se pone.
--   9 · lo mismo, sin Cegid: la dirección, el correo y el teléfono de su propia empresa en Sumied.
--   0 · solo Bitrix24: la dirección partida, el correo y el teléfono.
--   a · la calle y el CP puestos, sin ciudad: la ciudad, por el código postal.
-- sin usuario: son datos que aplica el workflow de producción (la 2130) y su vuelta atrás, no los ejecuta nadie desde la app.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA FC2: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if exists (select 1 from public.company where id = '58e574ec-012a-4483-9f5b-3501cc023ba4') then
    raise exception 'PRUEBA FC2 · 0: en esta base ya existe la empresa de QBO: la prueba no la pisa.';
  end if;
end $$;
set local statement_timeout = '120s';
set local session_replication_role = replica;
do $$
declare
  v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
  v_e   constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_nif text[] := array['00000001R', '00000002W', '00000003A', null, '00000005M', '00000006Y', null];
  p uuid; i int;
begin
  insert into public.company (id, account_id, legal_name, trade_name, tax_id, email) values (v_e, v_acc, 'QBO de Prueba FC2', 'QBO FC2', '00000000T', 'despacho@prueba.invalid');
  insert into public.conta_provincia_cp (prefijo, provincia) values ('28', 'Madrid') on conflict do nothing;
  insert into public.conta_cp_municipio (cp, municipio_ine, municipio, municipio_direccion, tramos) select x, '28079', 'Madrid', 'Madrid', 1 from unnest(array['28001', '28002', '28003', '28004', '28005', '28006']) x
   where not exists (select 1 from public.conta_cp_municipio c where c.cp = x);
  for i in 1..7 loop
    p := ('fc200000-0000-4000-8000-00000000000' || i)::uuid;
    insert into public.party (id, account_id, name, tax_id) values (p, v_acc, 'Ficha FC2 ' || i, v_nif[i]);
    if i not in (4, 7) then
      insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente) values (v_e, p, v_acc, 9100 + i);
      insert into public.conta_cegid_cliente (company_id, account_id, codigo, nombre_fiscal, nif, direccion, codigo_postal, poblacion, provincia, email, telefonos)
      values (v_e, v_acc, 9100 + i, 'PRUEBA INVENTADA FICHA' || i, v_nif[i], 'CL INVENTADA ' || i, '2800' || i, 'Madrid', 'MADRID', 'ficha' || i || '@prueba.invalid', '91000000' || i);
    end if;
    if i <> 5 then
      insert into public.customer_invoice (account_id, company_id, status, party_id, series_code, fiscal_year, number, number_text, issue_date, customer)
      values (v_acc, v_e, 'emitida', p, 'FC2', 2026, i, 'FC2/' || i, date '2026-12-01',
        jsonb_build_object('nombre', 'PRUEBA INVENTADA FICHA' || i, 'nif', case i when 4 then '00000004G' when 7 then '00000006Y' else v_nif[i] end,
                           'calle', 'CL FACTURA ' || i, 'cp', '2800' || least(i, 6), 'ciudad', 'Madrid'));
    end if;
  end loop;
  insert into public.party (id, account_id, name, tax_id) values
    ('fc200000-0000-4000-8000-000000000008', v_acc, 'Ficha FC2 8', '00000008P'), ('fc200000-0000-4000-8000-000000000009', v_acc, 'Ficha FC2 9', '00000009D'),
    ('fc200000-0000-4000-8000-000000000000', v_acc, 'Ficha FC2 0', '00000010X'), ('fc200000-0000-4000-8000-00000000000a', v_acc, 'Ficha FC2 a', '00000011B');
  insert into public.customer_invoice (account_id, company_id, status, party_id, series_code, fiscal_year, number, number_text, issue_date, customer)
  select v_acc, v_e, 'emitida', x.id, 'FC2', 2026, 20 + row_number() over (order by x.id), 'FC2/' || x.name, date '2026-12-01', jsonb_build_object('nombre', 'PRUEBA INVENTADA ' || right(x.name, 1))
    from public.party x where x.id in ('fc200000-0000-4000-8000-000000000008', 'fc200000-0000-4000-8000-000000000009', 'fc200000-0000-4000-8000-000000000000', 'fc200000-0000-4000-8000-00000000000a');
  insert into public.conta_cegid_cliente (company_id, account_id, codigo, nombre_fiscal, nif, direccion, codigo_postal, poblacion, provincia, email, telefonos)
  values (v_e, v_acc, 9208, 'PRUEBA INVENTADA 8', '00000008P', 'CL INVENTADA 8', '28001', 'Madrid', 'MADRID', 'despacho@prueba.invalid', '910000008');
  insert into public.company (id, account_id, legal_name, trade_name, tax_id, fiscal_street_type, fiscal_street, fiscal_number, fiscal_postal_code, fiscal_city, email, phone)
  values ('fc200000-0000-4000-8000-0000000000e9', v_acc, 'PRUEBA INVENTADA 9', 'P9', '00000009D', 'Calle', 'Inventada', '9', '28002', 'Madrid', 'ficha9@prueba.invalid', '910000009');
  insert into public.conta_despacho_empresa (account_id, company_id, party_id, origen) values (v_acc, 'fc200000-0000-4000-8000-0000000000e9', 'fc200000-0000-4000-8000-000000000009', 'sumied');
  insert into public.conta_gestoria_cliente (party_id, account_id, ficha) values ('fc200000-0000-4000-8000-000000000000', v_acc,
    jsonb_build_object('nombre', 'PRUEBA INVENTADA 0', 'calle', 'Calle Inventada 10, 28003 Madrid', 'correos', jsonb_build_array('ficha0@prueba.invalid'), 'telefonos', jsonb_build_array('910000010')));
  insert into public.customer_fiscal (party_id, account_id, fiscal_street, fiscal_postal_code) values ('fc200000-0000-4000-8000-00000000000a', v_acc, 'CALLE PUESTA 11', '28004');
  insert into public.customer_fiscal (party_id, account_id, legal_name, entity_kind, fiscal_street, fiscal_postal_code, fiscal_city, fiscal_province, email, phone) values
    ('fc200000-0000-4000-8000-000000000002', v_acc, null, null, 'Cl. Inventada, 2', null, null, null, null, null),
    ('fc200000-0000-4000-8000-000000000003', v_acc, null, null, 'CALLE DISTINTA 33', null, null, null, null, null),
    ('fc200000-0000-4000-8000-000000000006', v_acc, 'NOMBRE PUESTO A MANO', 'person', 'CALLE A MANO 6', '28005', 'Getafe', 'Toledo', 'a-mano@prueba.invalid', '910000099');
end $$;
set local session_replication_role = origin;

create or replace function pg_temp.huella() returns text language sql as $$
  select md5(coalesce((select string_agg((to_jsonb(p) - 'updated_at')::text || coalesce((to_jsonb(f) - 'updated_at')::text, '-'), ';' order by p.id)
                         from public.party p left join public.customer_fiscal f on f.party_id = p.id where p.id::text like 'fc200000-%'), '')
    || '#' || (select count(*) from public.conta_cliente_dato_cambio where party_id::text like 'fc200000-%'))
$$;
create temp table _fc2p (k text primary key, v text) on commit drop;
insert into _fc2p select 'antes', pg_temp.huella();

\i supabase/migrations/20261221T2130_mit2px_fc2_fichas_facturacion_qbo.sql

do $$
declare r record; v text;
begin
  for r in select * from (values
      (1, '00000001R', 'PRUEBA INVENTADA FICHA1', 'self_employed', 'CL INVENTADA 1', '28001', 'Madrid', 'Madrid', 'ficha1@prueba.invalid', '910000001'),
      (2, '00000002W', 'PRUEBA INVENTADA FICHA2', 'self_employed', 'Cl. Inventada, 2', '28002', 'Madrid', 'Madrid', 'ficha2@prueba.invalid', '910000002'),
      (3, '00000003A', 'PRUEBA INVENTADA FICHA3', 'self_employed', 'CALLE DISTINTA 33', null, null, null, 'ficha3@prueba.invalid', '910000003'),
      (4, '00000004G', 'PRUEBA INVENTADA FICHA4', 'self_employed', 'CL FACTURA 4', '28004', 'Madrid', 'Madrid', null, null),
      (5, '00000005M', null, null, null, null, null, null, null, null),
      (6, '00000006Y', 'NOMBRE PUESTO A MANO', 'person', 'CALLE A MANO 6', '28005', 'Getafe', 'Toledo', 'a-mano@prueba.invalid', '910000099'),
      (7, null, 'PRUEBA INVENTADA FICHA7', null, 'CL FACTURA 7', '28006', 'Madrid', 'Madrid', null, null),
      (8, '00000008P', 'PRUEBA INVENTADA 8', 'self_employed', 'CL INVENTADA 8', '28001', 'Madrid', 'Madrid', null, '910000008'),
      (9, '00000009D', 'PRUEBA INVENTADA 9', 'self_employed', 'Calle Inventada 9', '28002', 'Madrid', 'Madrid', 'ficha9@prueba.invalid', '910000009'),
      (0, '00000010X', 'PRUEBA INVENTADA 0', 'self_employed', 'Calle Inventada 10', '28003', 'Madrid', 'Madrid', 'ficha0@prueba.invalid', '910000010'),
      (10, '00000011B', 'PRUEBA INVENTADA a', 'self_employed', 'CALLE PUESTA 11', '28004', 'Madrid', 'Madrid', null, null)) t(i, nif, nombre, tipo, calle, cp, ciudad, prov, correo, tel)
  loop
    select row(p.tax_id, f.legal_name, f.entity_kind, f.fiscal_street, f.fiscal_postal_code, f.fiscal_city, f.fiscal_province, f.email, right(f.phone, 9))::text into v
      from public.party p left join public.customer_fiscal f on f.party_id = p.id where p.id = ('fc200000-0000-4000-8000-00000000000' || to_hex(r.i))::uuid;
    if v is distinct from row(r.nif, r.nombre, r.tipo, r.calle, r.cp, r.ciudad, r.prov, r.correo, r.tel)::text then
      raise exception 'PRUEBA FC2: la ficha % no ha quedado como se esperaba: %.', r.i, v;
    end if;
  end loop;
  if (select string_agg(right(party_id::text, 1), ',' order by party_id) from public.conta_respaldo_fc2_ficha) is distinct from '0,1,2,3,4,7,8,9,a' then
    raise exception 'PRUEBA FC2: el respaldo no son las fichas 0, 1, 2, 3, 4, 7, 8, 9 y a.';
  end if;
  if exists (select 1 from public.conta_cliente_dato_cambio where party_id::text like 'fc200000-%' and (valor_antes is not null or como <> 'solo' or fuente is null)) then
    raise exception 'PRUEBA FC2: algún dato apuntado pisa uno que ya estaba o no dice su fuente.';
  end if;
  raise notice 'PRUEBA FC2: cada ficha, como toca.';
end $$;

\i supabase/vuelta-atras/20261221T2130_mit2px_fc2_fichas_facturacion_qbo.down.sql
do $$ begin
  if to_regclass('public.conta_respaldo_fc2_ficha') is not null then raise exception 'PRUEBA FC2: la vuelta atrás tiene que quitar el respaldo.'; end if;
  if pg_temp.huella() <> (select v from _fc2p where k = 'antes') then raise exception 'PRUEBA FC2: la vuelta atrás no lo deja como estaba.'; end if;
  raise notice 'PRUEBA FC2: la vuelta atrás lo deja como estaba.';
end $$;
rollback;
