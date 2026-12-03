-- supabase/staging/sql/20261203_a15_qbo_direccion_cegid_prueba.sql
--
-- SOLO STAGING. Prueba del A15 (20261203T0155_a15_qbo_direccion_cegid) y de su vuelta atrás, sobre datos. Todo en una
-- transacción con ROLLBACK: staging no cambia.
--
-- En staging no existe la empresa de QBO: se crea aquí, en la cuenta A de las semillas, con todo INVENTADO (T11): fichas
-- «Ficha A15 …», calles «CALLE INVENTADA …», NIF de prueba a la vista (empiezan por ceros) y sin un dato de nadie. Si no
-- existe la de la autónoma, también (para las fichas compartidas). Una ficha por caso, cada una atada a su cliente del Cegid
-- de QBO (códigos 9001…9015):
--   9001 vacia   · sin calle: todo de Cegid.
--   9002 partes  · la calle sola: se queda; CP y población de Cegid.
--   9003 calle   · la calle con «28001 MADRID» dentro y el mismo CP que Cegid: la calle de Cegid; la población de Cegid.
--   9004 entera  · la calle sola, pero con otro CP en la ficha: la dirección entera de Cegid.
--   9005         · ya completa: no se toca.
--   9006 vacia   · sin fila de customer_fiscal: se crea y se rellena.
--   9007         · Cegid sin población (y la ficha tampoco la tiene): no se toca.
--   9008         · la calle de Cegid lleva el CP dentro: no se toca (saldría repetido).
--   9009 partes  · con provincia en la ficha: la provincia se queda.
--   9011 sumied  · la calle de Cegid sin número («CL MADRID») y la de Sumied con «28011 MADRID» al final: la de Sumied, partida.
--   9012         · la calle de Cegid sin número y la ficha sin calle: no se toca.
--   9013 partes  · la calle de Cegid sin número y la de Sumied sola: se queda la de Sumied; CP y población de Cegid.
--   9014 partes  · compartida con la autónoma (su cliente 9114, con OTRA dirección en el Cegid de la autónoma): se rellena
--                  con el Cegid de QBO.
--   9015         · otro CP en la ficha y la calle de Cegid sin número: no se toca.
--   9016         · compartida con una tercera empresa: no se toca.
-- Y una ficha solo de la tercera empresa, sin dirección, atada a su cliente 9001 de su propio Cegid: no se toca.
-- Los caminos: 2 la migración; 3 lo que deja (y la regla de conta_qbo_emitir para los que se rellenan); 4 la vuelta atrás
-- lo deja todo como estaba (la misma huella de antes).
-- La ejecuta antes-de-subir (regla 8) y la prueba de staging de la rama.
-- sin usuario: son datos que aplica el workflow de producción (la 0155) y su vuelta atrás, no los ejecuta nadie desde la app.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA A15: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if exists (select 1 from public.company where id = '58e574ec-012a-4483-9f5b-3501cc023ba4') then
    raise exception 'PRUEBA A15 · 0: en esta base ya existe la empresa de QBO: la prueba no la pisa.';
  end if;
  if to_regclass('public.conta_respaldo_a15_direccion') is not null then
    raise exception 'PRUEBA A15 · 0: la 0155 ya está aplicada en esta base.';
  end if;
end $$;
set local statement_timeout = '120s';

-- Preparar (como postgres, sin disparadores ni claves ajenas) -----------------------------
set local session_replication_role = replica;
do $$
declare
  v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
  v_e   constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_aut constant uuid := 'dc43e21d-2992-4eb3-a378-c867f86d6644';
  v_otra constant uuid := 'a1500000-0000-4000-8000-0000000000e3';
  p uuid; i int;
begin
  insert into public.company (id, account_id, legal_name, trade_name, tax_id) values (v_e, v_acc, 'QBO de Prueba A15', 'QBO A15', '00000000T');
  if not exists (select 1 from public.company where id = v_aut) then
    insert into public.company (id, account_id, legal_name, trade_name, tax_id) values (v_aut, v_acc, 'Autónoma de Prueba A15', 'Autónoma A15', '00000002W');
  end if;
  insert into public.company (id, account_id, legal_name, trade_name, tax_id) values (v_otra, v_acc, 'Otra de Prueba A15', 'Otra A15', '00000001R');
  for i in 1..16 loop
    if i = 10 then continue; end if;
    p := ('a1500000-0000-4000-8000-0000000000' || lpad(i::text, 2, '0'))::uuid;
    insert into public.party (id, account_id, name, tax_id) values (p, v_acc, 'Ficha A15 ' || i, lpad(i::text, 8, '0') || 'X');
    insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente) values (v_e, p, v_acc, 9000 + i);
  end loop;
  -- Sus fichas de Sumied (la 9006 sin fila).
  insert into public.customer_fiscal (party_id, account_id, fiscal_street, fiscal_postal_code, fiscal_city, fiscal_province) values
    ('a1500000-0000-4000-8000-000000000001', v_acc, null, null, null, null),
    ('a1500000-0000-4000-8000-000000000002', v_acc, 'CALLE INVENTADA 2', null, null, null),
    ('a1500000-0000-4000-8000-000000000003', v_acc, 'CALLE INVENTADA 3 Planta 1 28001 MADRID', '28001', null, null),
    ('a1500000-0000-4000-8000-000000000004', v_acc, 'CALLE INVENTADA 4', '28044', null, null),
    ('a1500000-0000-4000-8000-000000000005', v_acc, 'CALLE INVENTADA 5', '28005', 'MADRID', null),
    ('a1500000-0000-4000-8000-000000000007', v_acc, 'CALLE INVENTADA 7', '28007', null, null),
    ('a1500000-0000-4000-8000-000000000008', v_acc, null, null, null, null),
    ('a1500000-0000-4000-8000-000000000009', v_acc, 'CALLE INVENTADA 9', null, null, 'Madrid'),
    ('a1500000-0000-4000-8000-000000000011', v_acc, 'CALLE INVENTADA 11 Planta 1 28011 MADRID', '28011', null, null),
    ('a1500000-0000-4000-8000-000000000012', v_acc, null, null, null, null),
    ('a1500000-0000-4000-8000-000000000013', v_acc, 'CALLE INVENTADA 13', null, null, null),
    ('a1500000-0000-4000-8000-000000000014', v_acc, 'CALLE INVENTADA 14', '28014', null, null),
    ('a1500000-0000-4000-8000-000000000015', v_acc, 'CALLE INVENTADA 15', '28015', null, null),
    ('a1500000-0000-4000-8000-000000000016', v_acc, null, null, null, null);
  -- El catálogo de provincias por CP (la 0550 lo llena; la base local de W09 no lo trae): la de la prueba.
  insert into public.conta_provincia_cp (prefijo, provincia) values ('28', 'Madrid') on conflict do nothing;
  -- El Cegid de QBO.
  insert into public.conta_cegid_cliente (company_id, account_id, codigo, nombre_fiscal, nif, direccion, codigo_postal, poblacion, provincia) values
    (v_e, v_acc, 9001, 'Cliente A15 1', '00000001X', 'CL INVENTADA 1', '28001', 'MADRID', 'MADRID'),
    (v_e, v_acc, 9002, 'Cliente A15 2', '00000002X', 'CL INVENTADA 2 BIS', '28002', 'MADRID', 'MADRID'),
    (v_e, v_acc, 9003, 'Cliente A15 3', '00000003X', 'CL INVENTADA 3 1', '28001', 'MADRID', 'MADRID'),
    (v_e, v_acc, 9004, 'Cliente A15 4', '00000004X', 'CL INVENTADA 4', '28004', 'MADRID', 'MADRID'),
    (v_e, v_acc, 9005, 'Cliente A15 5', '00000005X', 'CL DISTINTA 5', '28050', 'MADRID', 'MADRID'),
    (v_e, v_acc, 9006, 'Cliente A15 6', '00000006X', 'CL INVENTADA 6', '28806', 'ALCALÁ DE HENARES', 'MADRID'),
    (v_e, v_acc, 9007, 'Cliente A15 7', '00000007X', 'CL INVENTADA 7', '28007', null, 'MADRID'),
    (v_e, v_acc, 9008, 'Cliente A15 8', '00000008X', 'CL INVENTADA 8 28008', '28008', 'MADRID', 'MADRID'),
    (v_e, v_acc, 9009, 'Cliente A15 9', '00000009X', 'CL INVENTADA 9', '28009', 'MADRID', 'MADRID'),
    (v_e, v_acc, 9011, 'Cliente A15 11', '00000011X', 'CL MADRID', '28011', 'MADRID', 'MADRID'),
    (v_e, v_acc, 9012, 'Cliente A15 12', '00000012X', 'CL MADRID', '28012', 'MADRID', 'MADRID'),
    (v_e, v_acc, 9013, 'Cliente A15 13', '00000013X', 'CL MADRID', '28013', 'MADRID', 'MADRID'),
    (v_e, v_acc, 9014, 'Cliente A15 14', '00000014X', 'CL INVENTADA 14', '28014', 'MADRID', 'MADRID'),
    (v_e, v_acc, 9015, 'Cliente A15 15', '00000015X', 'CL MADRID', '28051', 'MADRID', 'MADRID'),
    (v_e, v_acc, 9016, 'Cliente A15 16', '00000016X', 'CL INVENTADA 16', '28016', 'MADRID', 'MADRID');
  -- La 9014, también cliente 9114 de la autónoma, con otra dirección en el Cegid de la autónoma (no se usa).
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente) values (v_aut, 'a1500000-0000-4000-8000-000000000014', v_acc, 9114);
  insert into public.conta_cegid_cliente (company_id, account_id, codigo, nombre_fiscal, nif, direccion, codigo_postal, poblacion, provincia)
  values (v_aut, v_acc, 9114, 'Cliente A15 14 en la autónoma', '00000014X', 'CL OTRA INVENTADA 14', '28099', 'GETAFE', 'MADRID');
  -- La 9016, también cliente 9002 de la tercera empresa.
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente) values (v_otra, 'a1500000-0000-4000-8000-000000000016', v_acc, 9002);
  insert into public.conta_cegid_cliente (company_id, account_id, codigo, nombre_fiscal, nif, direccion, codigo_postal, poblacion, provincia)
  values (v_otra, v_acc, 9002, 'Cliente A15 16 en la otra', '00000016X', 'CL OTRA EMPRESA 16', '28016', 'MADRID', 'MADRID');
  -- La tercera empresa: su ficha sin dirección, atada a SU cliente 9001 de su propio Cegid.
  insert into public.party (id, account_id, name, tax_id) values ('a1500000-0000-4000-8000-0000000000f1', v_acc, 'Ficha A15 otra', '00000010X');
  insert into public.customer_fiscal (party_id, account_id) values ('a1500000-0000-4000-8000-0000000000f1', v_acc);
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente) values (v_otra, 'a1500000-0000-4000-8000-0000000000f1', v_acc, 9001);
  insert into public.conta_cegid_cliente (company_id, account_id, codigo, nombre_fiscal, nif, direccion, codigo_postal, poblacion, provincia)
  values (v_otra, v_acc, 9001, 'Cliente A15 otra', '00000010X', 'CL OTRA EMPRESA 1', '28010', 'MADRID', 'MADRID');
end $$;
set local session_replication_role = origin;

create or replace function pg_temp.huella() returns text language sql as $$
  select md5(coalesce((select string_agg(f.party_id || '|' || coalesce(f.fiscal_street, '') || '|' || coalesce(f.fiscal_postal_code, '') || '|' || coalesce(f.fiscal_city, '')
                                         || '|' || coalesce(f.fiscal_province, '') || '|' || coalesce(f.ciudad_confirmada_por, '') || '|' || coalesce(f.ciudad_confirmada_at::text, ''), ';' order by f.party_id)
                        from public.customer_fiscal f where f.party_id::text like 'a1500000-%'), '')
    || '#' || (select count(*) from public.conta_cliente_dato_cambio where party_id::text like 'a1500000-%'))
$$;
create temp table _a15p (k text primary key, v text) on commit drop;
insert into _a15p select 'antes', pg_temp.huella();

-- 2 · La migración -------------------------------------------------------------------------------------------------------------
\i supabase/migrations/20261203T0155_a15_qbo_direccion_cegid.sql

-- 3 · Lo que deja ----------------------------------------------------------------------------------------------------------------
do $$
declare r record; n int;
begin
  for r in select * from (values
      (1, 'CL INVENTADA 1', '28001', 'MADRID', 'MADRID'),
      (2, 'CALLE INVENTADA 2', '28002', 'MADRID', 'MADRID'),
      (3, 'CL INVENTADA 3 1', '28001', 'MADRID', 'MADRID'),
      (4, 'CL INVENTADA 4', '28004', 'MADRID', 'MADRID'),
      (5, 'CALLE INVENTADA 5', '28005', 'MADRID', null),
      (6, 'CL INVENTADA 6', '28806', 'ALCALÁ DE HENARES', 'MADRID'),
      (7, 'CALLE INVENTADA 7', '28007', null, null),
      (8, null, null, null, null),
      (9, 'CALLE INVENTADA 9', '28009', 'MADRID', 'Madrid'),
      (11, 'CALLE INVENTADA 11 Planta 1', '28011', 'MADRID', 'MADRID'),
      (12, null, null, null, null),
      (13, 'CALLE INVENTADA 13', '28013', 'MADRID', 'MADRID'),
      (14, 'CALLE INVENTADA 14', '28014', 'MADRID', 'MADRID'),
      (15, 'CALLE INVENTADA 15', '28015', null, null),
      (16, null, null, null, null)) t(i, calle, cp, ciudad, prov)
  loop
    if not exists (select 1 from public.customer_fiscal f where f.party_id = ('a1500000-0000-4000-8000-0000000000' || lpad(r.i::text, 2, '0'))::uuid
                    and f.fiscal_street is not distinct from r.calle and f.fiscal_postal_code is not distinct from r.cp
                    and f.fiscal_city is not distinct from r.ciudad and f.fiscal_province is not distinct from r.prov) then
      raise exception 'PRUEBA A15 · 3: la ficha % no ha quedado como se esperaba: %.', 9000 + r.i,
        (select row(f.fiscal_street, f.fiscal_postal_code, f.fiscal_city, f.fiscal_province)::text from public.customer_fiscal f
          where f.party_id = ('a1500000-0000-4000-8000-0000000000' || lpad(r.i::text, 2, '0'))::uuid);
    end if;
  end loop;
  -- La de la tercera empresa no se toca.
  if exists (select 1 from public.customer_fiscal where party_id = 'a1500000-0000-4000-8000-0000000000f1' and fiscal_street is not null) then
    raise exception 'PRUEBA A15 · 3: ha tocado la ficha de la tercera empresa.';
  end if;
  -- El respaldo: 9 fichas, cada una con su caso; compartida con la autónoma, solo la 9014.
  if (select string_agg(codigo_cliente || ':' || caso, ',' order by codigo_cliente) from public.conta_respaldo_a15_direccion)
     is distinct from '9001:vacia,9002:partes,9003:calle,9004:entera,9006:vacia,9009:partes,9011:sumied,9013:partes,9014:partes' then
    raise exception 'PRUEBA A15 · 3: los casos no son los esperados: %.', (select string_agg(codigo_cliente || ':' || caso, ',' order by codigo_cliente) from public.conta_respaldo_a15_direccion);
  end if;
  if (select string_agg(codigo_cliente::text, ',') from public.conta_respaldo_a15_direccion where compartida_autonoma) is distinct from '9014' then
    raise exception 'PRUEBA A15 · 3: la compartida con la autónoma tiene que ser solo la 9014.';
  end if;
  -- Cada cambio apuntado, con quien, de QBO y del mismo lote: calle 5 (1, 3, 4, 6, 11), cp 6 (1, 2, 4, 6, 9, 13),
  -- ciudad 9 (todas), provincia 8 (todas menos la 9, que ya la tenía). De la 9011, la calle y la ciudad de fuente Sumied.
  if (select string_agg(campo || ' ' || k, ', ' order by campo) from (select campo, count(*) k from public.conta_cliente_dato_cambio
        where party_id::text like 'a1500000-%' and company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and fuente in ('Cegid', 'Sumied')
          and como = 'elegido' and hecho_por_nombre = 'Julio (03/12, A15)' group by 1) z)
     is distinct from 'calle 5, ciudad 9, cp 6, provincia 8' then
    raise exception 'PRUEBA A15 · 3: los cambios apuntados no son los esperados: %.', (select string_agg(campo || ' ' || k, ', ' order by campo) from (select campo, count(*) k
      from public.conta_cliente_dato_cambio where party_id::text like 'a1500000-%' group by 1) z);
  end if;
  if (select string_agg(campo, ',' order by campo) from public.conta_cliente_dato_cambio where party_id = 'a1500000-0000-4000-8000-000000000011' and fuente = 'Sumied')
     is distinct from 'calle,ciudad' then
    raise exception 'PRUEBA A15 · 3: de la 9011, la calle y la ciudad tienen que ir apuntadas con fuente Sumied.';
  end if;
  if (select count(distinct lote) from public.conta_cliente_dato_cambio where party_id::text like 'a1500000-%') <> 1 then
    raise exception 'PRUEBA A15 · 3: los cambios no son de un solo lote.';
  end if;
  -- La ciudad, confirmada por quien decidió.
  if exists (select 1 from public.customer_fiscal f join public.conta_respaldo_a15_direccion rr on rr.party_id = f.party_id
              where f.ciudad_confirmada_por is distinct from 'Julio (03/12, A15)' or f.ciudad_confirmada_at is null) then
    raise exception 'PRUEBA A15 · 3: alguna ciudad rellenada no queda confirmada.';
  end if;
  -- La regla de conta_qbo_emitir: las 9 rellenadas, con NIF, calle, CP y población.
  select count(*) into n from public.conta_respaldo_a15_direccion rr join public.party p on p.id = rr.party_id left join public.customer_fiscal f on f.party_id = p.id
   where coalesce(btrim(p.tax_id), '') = '' or coalesce(btrim(f.fiscal_street), '') = '' or coalesce(btrim(f.fiscal_postal_code), '') = '' or coalesce(btrim(f.fiscal_city), '') = '';
  if n <> 0 then raise exception 'PRUEBA A15 · 3: % fichas rellenadas siguen sin poder emitir.', n; end if;
  -- Ninguna calle rellenada lleva dentro su CP, ni es una calle de Cegid sin número.
  if exists (select 1 from public.customer_fiscal f join public.conta_respaldo_a15_direccion rr on rr.party_id = f.party_id
              where strpos(f.fiscal_street, f.fiscal_postal_code) > 0 or f.fiscal_street = 'CL MADRID') then
    raise exception 'PRUEBA A15 · 3: alguna calle queda con el CP dentro o sin número.';
  end if;
  raise notice 'PRUEBA A15 · 3: 9 fichas con su dirección, cada caso como toca (la 9011, la de Sumied partida; la 9014 compartida, con el Cegid de QBO); 9005, 9007, 9008, 9012, 9015, 9016 y la de la tercera empresa sin tocar.';
end $$;

-- 4 · La vuelta atrás ------------------------------------------------------------------------------------------------------------
\i supabase/vuelta-atras/20261203T0155_a15_qbo_direccion_cegid.down.sql
do $$ begin
  if to_regclass('public.conta_respaldo_a15_direccion') is not null then
    raise exception 'PRUEBA A15 · 4: la vuelta atrás tiene que quitar la tabla de respaldo.';
  end if;
  if pg_temp.huella() <> (select v from _a15p where k = 'antes') then
    raise exception 'PRUEBA A15 · 4: la vuelta atrás no lo deja como estaba.';
  end if;
  if exists (select 1 from public.customer_fiscal where party_id = 'a1500000-0000-4000-8000-000000000006') then
    raise exception 'PRUEBA A15 · 4: la vuelta atrás tiene que quitar la fila de customer_fiscal que creó la 0155.';
  end if;
  raise notice 'PRUEBA A15 · 4: vuelta atrás: todo como antes (la misma huella), sin la fila creada ni la tabla de respaldo.';
end $$;

rollback;
