-- supabase/staging/sql/20261223_fc5_huecos_qbo_gocardless_prueba.sql
--
-- SOLO STAGING. Prueba del FC5 (20261223T0430_mit2px_fc5_huecos_qbo_gocardless) y de su vuelta atrás, sobre datos. Todo en una
-- transacción con ROLLBACK. La empresa de QBO se crea aquí, en la cuenta A de las semillas, con todo INVENTADO (T11):
--   1 · cliente de GoCardless enlazado a la ficha: dirección, correo y teléfono.
--   2 · la ficha tiene la calle, escrita de otra forma; GoCardless dice la misma: el código postal y la ciudad.
--   3 · la ficha tiene otra calle: la dirección no se mezcla; el teléfono sí.
--   4 · el mismo NIF, sin enlazar: la dirección.
--   5 · el mismo nombre en dos clientes de GoCardless: no se toca.
--   6 · ficha completa: no se pisa nada.
--   7 · el mismo nombre, uno solo: la dirección y el teléfono.
--   8 · el mismo nombre, pero ese cliente es de otra ficha: no se toca.
--   9 · la dirección y el teléfono son los de tres clientes (los del despacho): no se ponen.
-- sin usuario: son datos que aplica el workflow de producción (la 0430) y su vuelta atrás, no los ejecuta nadie desde la app.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA FC5: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if exists (select 1 from public.company where id = '58e574ec-012a-4483-9f5b-3501cc023ba4') then
    raise exception 'PRUEBA FC5 · 0: en esta base ya existe la empresa de QBO: la prueba no la pisa.';
  end if;
end $$;
set local statement_timeout = '120s';
set local session_replication_role = replica;
do $$
declare
  v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
  v_e   constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_nif text[] := array['00000001R', '00000002W', '00000003A', '00000004G', '00000005M', '00000006Y', '00000007F', '00000008P', '00000009D'];
  p uuid; i int;
begin
  insert into public.company (id, account_id, legal_name, trade_name, tax_id, email) values (v_e, v_acc, 'QBO de Prueba FC5', 'QBO FC5', '00000000T', 'despacho@prueba.invalid');
  insert into public.conta_provincia_cp (prefijo, provincia) values ('28', 'Madrid') on conflict do nothing;
  for i in 1..9 loop
    p := ('fc500000-0000-4000-8000-00000000000' || i)::uuid;
    insert into public.party (id, account_id, name, tax_id) values (p, v_acc, 'PRUEBA INVENTADA FICHA' || i, v_nif[i]);
    insert into public.customer_fiscal (party_id, account_id, legal_name, entity_kind, fiscal_street) values (p, v_acc, 'PRUEBA INVENTADA FICHA' || i, 'self_employed', case i when 2 then 'C/ Rosal Inventado, 2' when 3 then 'Calle Distinta 33' end);
    insert into public.customer_invoice (account_id, company_id, status, party_id, series_code, fiscal_year, number, number_text, issue_date, customer)
    values (v_acc, v_e, 'emitida', p, 'FC5', 2026, i, 'FC5/' || i, date '2026-12-01', jsonb_build_object('nombre', 'PRUEBA INVENTADA FICHA' || i));
  end loop;
  update public.customer_fiscal set fiscal_street = 'CALLE A MANO 6', fiscal_postal_code = '28005', fiscal_city = 'Getafe', fiscal_province = 'Toledo', email = 'a-mano@prueba.invalid', phone = '910000099' where party_id = 'fc500000-0000-4000-8000-000000000006';
  insert into public.conta_gc_cliente (company_id, gc_id, account_id, nombre, correo, nif, party_id) values
    (v_e, 'CU1', v_acc, 'Otro Pagador', 'ficha1@prueba.invalid', null, 'fc500000-0000-4000-8000-000000000001'),
    (v_e, 'CU2', v_acc, 'Pagador 2', null, null, 'fc500000-0000-4000-8000-000000000002'),
    (v_e, 'CU3', v_acc, 'Pagador 3', null, null, 'fc500000-0000-4000-8000-000000000003'),
    (v_e, 'CU4', v_acc, 'Pagador 4', null, '00000004G', null),
    (v_e, 'CU5', v_acc, 'Prueba Inventada Ficha5', null, null, null), (v_e, 'CU5B', v_acc, 'PRUEBA INVENTADA FICHA5', null, null, null),
    (v_e, 'CU6', v_acc, 'Pagador 6', 'ficha6@prueba.invalid', null, 'fc500000-0000-4000-8000-000000000006'),
    (v_e, 'CU7', v_acc, 'Prueba Inventada Ficha7', null, null, null),
    (v_e, 'CU8', v_acc, 'Prueba Inventada Ficha8', null, null, 'fc500000-0000-4000-8000-000000000006'),
    (v_e, 'CU9', v_acc, 'Pagador 9', null, null, 'fc500000-0000-4000-8000-000000000009'), (v_e, 'CUX', v_acc, 'Nadie X', null, null, null), (v_e, 'CUY', v_acc, 'Nadie Y', null, null, null);
  insert into public.conta_gc_cliente_datos (company_id, gc_id, account_id, calle, cp, ciudad, pais, telefono)
  select v_e, g, v_acc, c, z, 'Madrid', 'ES', t from (values
    ('CU1', 'CL SOLINVENTADO', '28001', '+34910000001'), ('CU2', 'CL ROSAL INVENTADO 2 3A', '28002', '+34910000002'), ('CU3', 'CL ROSAL INVENTADO 3', '28003', '+34910000003'),
    ('CU4', 'CL ROSAL INVENTADO 4', '28004', null), ('CU5', 'CL ROSAL INVENTADO 5', '28004', null), ('CU5B', 'CL ROSAL INVENTADO 55', '28004', null), ('CU6', 'CL ROSAL INVENTADO 6', '28006', '+34910000006'),
    ('CU7', 'CL ROSAL INVENTADO 7', '28001', '+34910000007'), ('CU8', 'CL ROSAL INVENTADO 8', '28001', '+34910000008'),
    ('CU9', 'CL DESPACHO INVENTADO 1', '28001', '+34910000000'), ('CUX', 'CL DESPACHO INVENTADO 1', '28001', '+34910000000'), ('CUY', 'CL DESPACHO INVENTADO 1', '28001', '+34910000000')) v(g, c, z, t);
end $$;
set local session_replication_role = origin;

create or replace function pg_temp.huella() returns text language sql as $$
  select md5(coalesce((select string_agg((to_jsonb(p) - 'updated_at')::text || coalesce((to_jsonb(f) - 'updated_at')::text, '-'), ';' order by p.id)
                         from public.party p left join public.customer_fiscal f on f.party_id = p.id where p.id::text like 'fc500000-%'), '')
    || '#' || (select count(*) from public.conta_cliente_dato_cambio where party_id::text like 'fc500000-%'))
$$;
create temp table _fc5p (k text primary key, v text) on commit drop;
insert into _fc5p select 'antes', pg_temp.huella();

\i supabase/migrations/20261223T0430_mit2px_fc5_huecos_qbo_gocardless.sql

do $$
declare r record; v text;
begin
  for r in select * from (values
      (1, '00000001R', 'CL SOLINVENTADO', '28001', 'Madrid', 'Madrid', 'ficha1@prueba.invalid', '910000001'),
      (2, '00000002W', 'C/ Rosal Inventado, 2', '28002', 'Madrid', 'Madrid', null, '910000002'),
      (3, '00000003A', 'Calle Distinta 33', null, null, null, null, '910000003'),
      (4, '00000004G', 'CL ROSAL INVENTADO 4', '28004', 'Madrid', 'Madrid', null, null),
      (5, '00000005M', null, null, null, null, null, null),
      (6, '00000006Y', 'CALLE A MANO 6', '28005', 'Getafe', 'Toledo', 'a-mano@prueba.invalid', '910000099'),
      (7, '00000007F', 'CL ROSAL INVENTADO 7', '28001', 'Madrid', 'Madrid', null, '910000007'),
      (8, '00000008P', null, null, null, null, null, null),
      (9, '00000009D', null, null, null, null, null, null)) t(i, nif, calle, cp, ciudad, prov, correo, tel)
  loop
    select row(p.tax_id, f.fiscal_street, f.fiscal_postal_code, f.fiscal_city, f.fiscal_province, f.email, right(f.phone, 9))::text into v
      from public.party p left join public.customer_fiscal f on f.party_id = p.id where p.id = ('fc500000-0000-4000-8000-00000000000' || r.i)::uuid;
    if v is distinct from row(r.nif, r.calle, r.cp, r.ciudad, r.prov, r.correo, r.tel)::text then
      raise exception 'PRUEBA FC5: la ficha % no ha quedado como se esperaba: %.', r.i, v;
    end if;
  end loop;
  if (select string_agg(right(party_id::text, 1), ',' order by party_id) from public.conta_respaldo_fc5_ficha) is distinct from '1,2,3,4,7' then
    raise exception 'PRUEBA FC5: el respaldo no son las fichas 1, 2, 3, 4 y 7.';
  end if;
  if exists (select 1 from public.conta_cliente_dato_cambio where party_id::text like 'fc500000-%' and (valor_antes is not null or como <> 'solo' or fuente is null)) then
    raise exception 'PRUEBA FC5: algún dato apuntado pisa uno que ya estaba o no dice su fuente.';
  end if;
  raise notice 'PRUEBA FC5: cada ficha, como toca.';
end $$;

\i supabase/vuelta-atras/20261223T0430_mit2px_fc5_huecos_qbo_gocardless.down.sql
do $$ begin
  if to_regclass('public.conta_respaldo_fc5_ficha') is not null then raise exception 'PRUEBA FC5: la vuelta atrás tiene que quitar el respaldo.'; end if;
  if pg_temp.huella() <> (select v from _fc5p where k = 'antes') then raise exception 'PRUEBA FC5: la vuelta atrás no lo deja como estaba.'; end if;
  raise notice 'PRUEBA FC5: la vuelta atrás lo deja como estaba.';
end $$;
rollback;
