-- supabase/staging/sql/20261221_fc4_huecos_qbo_erp10_prueba.sql
--
-- SOLO STAGING. Prueba del FC4 (20261221T2230_mit2px_fc4_huecos_qbo_erp10) y de su vuelta atrás, sobre datos. Todo en una
-- transacción con ROLLBACK. La empresa de QBO se crea aquí, en la cuenta A de las semillas, con todo INVENTADO (T11):
--   1 · ERP10 con la calle sin número; el correo y el teléfono solo están en su segundo código: se cogen los dos.
--   2 · la ficha tiene la calle, escrita de otra forma; ERP10 dice la misma: se ponen el código postal y la ciudad.
--   3 · la ficha tiene otra calle: la dirección no se mezcla.
--   4 · NIF mal escrito y en ERP10 el mismo nombre con el bueno: la dirección sí, el NIF no se toca.
--   5 · NIF mal escrito y en ERP10 el mismo nombre con otro NIF muy distinto: no se toca.
--   6 · ficha completa: no se pisa nada.
--   7 · solo en las contabilidades de ERP10: la dirección y el teléfono.
--   8 · solo en GoCardless, con el mismo nombre: el correo.
--   9 · dos códigos en ERP10 con direcciones distintas: la del que tiene la factura más nueva.
-- sin usuario: son datos que aplica el workflow de producción (la 2230) y su vuelta atrás, no los ejecuta nadie desde la app.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA FC4: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if exists (select 1 from public.company where id = '58e574ec-012a-4483-9f5b-3501cc023ba4') then
    raise exception 'PRUEBA FC4 · 0: en esta base ya existe la empresa de QBO: la prueba no la pisa.';
  end if;
end $$;
set local statement_timeout = '120s';
set local session_replication_role = replica;
do $$
declare
  v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
  v_e   constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_nif text[] := array['00000001R', '00000002W', '00000003A', '00000004X', '00000005X', '00000006Y', '00000007F', '00000008P', '00000009D'];
  p uuid; i int;
begin
  insert into public.company (id, account_id, legal_name, trade_name, tax_id, email) values (v_e, v_acc, 'QBO de Prueba FC4', 'QBO FC4', '00000000T', 'despacho@prueba.invalid');
  insert into public.conta_provincia_cp (prefijo, provincia) values ('28', 'Madrid') on conflict do nothing;
  for i in 1..9 loop
    p := ('fc400000-0000-4000-8000-00000000000' || i)::uuid;
    insert into public.party (id, account_id, name, tax_id) values (p, v_acc, 'PRUEBA INVENTADA FICHA' || i, v_nif[i]);
    insert into public.customer_fiscal (party_id, account_id, legal_name, entity_kind, fiscal_street) values (p, v_acc, 'PRUEBA INVENTADA FICHA' || i, 'self_employed', case i when 2 then 'C/ Rosal Inventado, 2' when 3 then 'Calle Distinta 33' end);
    insert into public.customer_invoice (account_id, company_id, status, party_id, series_code, fiscal_year, number, number_text, issue_date, customer)
    values (v_acc, v_e, 'emitida', p, 'FC4', 2026, i, 'FC4/' || i, date '2026-12-01', jsonb_build_object('nombre', 'PRUEBA INVENTADA FICHA' || i));
  end loop;
  update public.customer_fiscal set fiscal_street = 'CALLE A MANO 6', fiscal_postal_code = '28005', fiscal_city = 'Getafe', fiscal_province = 'Toledo', email = 'a-mano@prueba.invalid', phone = '910000099' where party_id = 'fc400000-0000-4000-8000-000000000006';
  insert into public.conta_cegid_cliente (company_id, account_id, codigo, nombre_fiscal, nif, direccion, codigo_postal, poblacion, email, telefonos) values
    (v_e, v_acc, 9401, 'PRUEBA INVENTADA FICHA1', '00000001R', 'CL SOLINVENTADO', '28001', 'Madrid', null, null),
    (v_e, v_acc, 9301, 'PRUEBA INVENTADA FICHA1', '00000001R', null, null, null, 'ficha1@prueba.invalid', '91000001 / 910000001'),
    (v_e, v_acc, 9402, 'PRUEBA INVENTADA FICHA2', '00000002W', 'CL ROSAL INVENTADO 2 3A', '28002', 'Madrid', 'despacho@prueba.invalid', '910000002'),
    (v_e, v_acc, 9403, 'PRUEBA INVENTADA FICHA3', '00000003A', 'CL ROSAL INVENTADO 3', '28003', 'Madrid', null, null),
    (v_e, v_acc, 9404, 'PRUEBA INVENTADA FICHA4', '00000004G', 'CL ROSAL INVENTADO 4', '28004', 'Madrid', null, null),
    (v_e, v_acc, 9405, 'PRUEBA INVENTADA FICHA5', '12345678Z', 'CL ROSAL INVENTADO 5', '28004', 'Madrid', null, null),
    (v_e, v_acc, 9406, 'PRUEBA INVENTADA FICHA6', '00000006Y', 'CL ROSAL INVENTADO 6', '28006', 'Madrid', 'ficha6@prueba.invalid', '910000006'),
    (v_e, v_acc, 9409, 'PRUEBA INVENTADA FICHA9', '00000009D', 'CL VIEJA INVENTADA 9', '28001', 'Madrid', null, null),
    (v_e, v_acc, 9309, 'PRUEBA INVENTADA FICHA9', '00000009D', 'CL NUEVA INVENTADA 9', '28002', 'Madrid', null, null);
  insert into public.conta_cegid_factura (company_id, account_id, ejercicio, serie, codigo, cliente) values (v_e, v_acc, 2024, 'F', 1, 9409), (v_e, v_acc, 2026, 'F', 1, 9309);
  insert into public.conta_erp10_tercero_importado (company_id, account_id, codigo, nombre, nif, direccion, codigo_postal, poblacion, telefono)
  values (v_e, v_acc, '43000007', 'FICHA7', '00000007F', 'CL ROSAL INVENTADO 7', '28001', 'Madrid', '910000007');
  insert into public.conta_gc_cliente (company_id, gc_id, account_id, nombre, correo) values (v_e, 'CUFC4', v_acc, 'Prueba Inventada Ficha8', 'ficha8@prueba.invalid');
end $$;
set local session_replication_role = origin;

create or replace function pg_temp.huella() returns text language sql as $$
  select md5(coalesce((select string_agg((to_jsonb(p) - 'updated_at')::text || coalesce((to_jsonb(f) - 'updated_at')::text, '-'), ';' order by p.id)
                         from public.party p left join public.customer_fiscal f on f.party_id = p.id where p.id::text like 'fc400000-%'), '')
    || '#' || (select count(*) from public.conta_cliente_dato_cambio where party_id::text like 'fc400000-%'))
$$;
create temp table _fc4p (k text primary key, v text) on commit drop;
insert into _fc4p select 'antes', pg_temp.huella();

\i supabase/migrations/20261221T2230_mit2px_fc4_huecos_qbo_erp10.sql

do $$
declare r record; v text;
begin
  for r in select * from (values
      (1, '00000001R', 'CL SOLINVENTADO', '28001', 'Madrid', 'Madrid', 'ficha1@prueba.invalid', '910000001'),
      (2, '00000002W', 'C/ Rosal Inventado, 2', '28002', 'Madrid', 'Madrid', null, '910000002'),
      (3, '00000003A', 'Calle Distinta 33', null, null, null, null, null),
      (4, '00000004X', 'CL ROSAL INVENTADO 4', '28004', 'Madrid', 'Madrid', null, null),
      (5, '00000005X', null, null, null, null, null, null),
      (6, '00000006Y', 'CALLE A MANO 6', '28005', 'Getafe', 'Toledo', 'a-mano@prueba.invalid', '910000099'),
      (7, '00000007F', 'CL ROSAL INVENTADO 7', '28001', 'Madrid', 'Madrid', null, '910000007'),
      (8, '00000008P', null, null, null, null, 'ficha8@prueba.invalid', null),
      (9, '00000009D', 'CL NUEVA INVENTADA 9', '28002', 'Madrid', 'Madrid', null, null)) t(i, nif, calle, cp, ciudad, prov, correo, tel)
  loop
    select row(p.tax_id, f.fiscal_street, f.fiscal_postal_code, f.fiscal_city, f.fiscal_province, f.email, right(f.phone, 9))::text into v
      from public.party p left join public.customer_fiscal f on f.party_id = p.id where p.id = ('fc400000-0000-4000-8000-00000000000' || r.i)::uuid;
    if v is distinct from row(r.nif, r.calle, r.cp, r.ciudad, r.prov, r.correo, r.tel)::text then
      raise exception 'PRUEBA FC4: la ficha % no ha quedado como se esperaba: %.', r.i, v;
    end if;
  end loop;
  if (select string_agg(right(party_id::text, 1), ',' order by party_id) from public.conta_respaldo_fc4_ficha) is distinct from '1,2,4,7,8,9' then
    raise exception 'PRUEBA FC4: el respaldo no son las fichas 1, 2, 4, 7, 8 y 9.';
  end if;
  if exists (select 1 from public.conta_cliente_dato_cambio where party_id::text like 'fc400000-%' and (valor_antes is not null or como <> 'solo' or fuente is null)) then
    raise exception 'PRUEBA FC4: algún dato apuntado pisa uno que ya estaba o no dice su fuente.';
  end if;
  raise notice 'PRUEBA FC4: cada ficha, como toca.';
end $$;

\i supabase/vuelta-atras/20261221T2230_mit2px_fc4_huecos_qbo_erp10.down.sql
do $$ begin
  if to_regclass('public.conta_respaldo_fc4_ficha') is not null then raise exception 'PRUEBA FC4: la vuelta atrás tiene que quitar el respaldo.'; end if;
  if pg_temp.huella() <> (select v from _fc4p where k = 'antes') then raise exception 'PRUEBA FC4: la vuelta atrás no lo deja como estaba.'; end if;
  raise notice 'PRUEBA FC4: la vuelta atrás lo deja como estaba.';
end $$;
rollback;
