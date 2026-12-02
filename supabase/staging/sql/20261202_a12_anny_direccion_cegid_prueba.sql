-- supabase/staging/sql/20261202_a12_anny_direccion_cegid_prueba.sql
--
-- SOLO STAGING. Prueba del A12 (20261202T1615_a12_anny_direccion_cegid) y de su vuelta atrás, sobre datos. Todo en una
-- transacción con ROLLBACK: staging no cambia.
--
-- En staging no existe la empresa de la autónoma: se crea aquí, en la cuenta A de las semillas, con todo INVENTADO (T11):
-- fichas «Ficha A12 …», calles «CALLE INVENTADA …», NIF de prueba a la vista (empiezan por ceros) y sin un dato de nadie.
-- Una ficha por caso de la migración, cada una atada a su cliente de Cegid (códigos 9001…9009) y, salvo las que no se
-- tocan, con su línea mandada de 2026-11 (los «clientes de noviembre»):
--   9001 vacia   · sin calle: todo de Cegid.
--   9002 partes  · la calle sola: se queda; CP y población de Cegid.
--   9003 calle   · la calle con «28001 MADRID» dentro y el mismo CP que Cegid: la calle de Cegid; la población de Cegid.
--   9004 entera  · la calle con otro CP dentro (y ese CP en la ficha): la dirección entera de Cegid.
--   9005         · ya completa: no se toca.
--   9006         · sin fila de customer_fiscal: se crea y se rellena.
--   9007         · Cegid sin población (y la ficha tampoco la tiene): no se toca. No es de noviembre.
--   9008         · la calle de Cegid lleva el CP dentro: no se toca (saldría repetido). No es de noviembre.
--   9009 partes  · con provincia en la ficha: la provincia se queda.
--   14   sumied  · el cliente 14 (Julio, opción A): la calle con «28052 MADRID» al final y su CP; Cegid con una calle sin
--                   número y otro CP. Se queda la de Sumied, partida: la calle sin el final, su CP, MADRID y la provincia de Cegid.
-- Y una ficha de OTRA empresa de la cuenta, sin dirección, atada al mismo código 9001 de su propio Cegid: no se toca; y
-- otra, cliente de las dos empresas (9010 en la autónoma), sin dirección: tampoco (su dirección es de las dos).
-- Los caminos: 2 la migración; 3 lo que deja (y la regla de conta_qbo_emitir para los de noviembre); 4 la vuelta atrás lo
-- deja todo como estaba (la misma huella de antes).
-- La ejecuta antes-de-subir (regla 8) y la prueba de staging de la rama.
-- sin usuario: son datos que aplica el workflow de producción (la 1615) y su vuelta atrás, no los ejecuta nadie desde la app.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA A12: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if exists (select 1 from public.company where id = 'dc43e21d-2992-4eb3-a378-c867f86d6644') then
    raise exception 'PRUEBA A12 · 0: en esta base ya existe la empresa de la autónoma: la prueba no la pisa.';
  end if;
  if to_regclass('public.conta_respaldo_a12_direccion') is not null then
    raise exception 'PRUEBA A12 · 0: la 1615 ya está aplicada en esta base.';
  end if;
end $$;
set local statement_timeout = '120s';

-- Preparar (como postgres, sin disparadores ni claves ajenas) -----------------------------
set local session_replication_role = replica;
do $$
declare
  v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_e constant uuid := 'dc43e21d-2992-4eb3-a378-c867f86d6644';
  v_otra constant uuid := 'a1200000-0000-4000-8000-0000000000e2';
  p text; i int;
begin
  insert into public.company (id, account_id, legal_name, trade_name, tax_id) values (v_e, v_acc, 'Autónoma de Prueba A12', 'Autónoma A12', '00000000T');
  insert into public.company (id, account_id, legal_name, trade_name, tax_id) values (v_otra, v_acc, 'Otra de Prueba A12', 'Otra A12', '00000001R');
  for i in 1..9 loop
    p := 'a1200000-0000-4000-8000-00000000000' || i;
    insert into public.party (id, account_id, name, tax_id) values (p::uuid, v_acc, 'Ficha A12 ' || i, lpad(i::text, 8, '0') || 'X');
    insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente) values (v_e, p::uuid, v_acc, 9000 + i);
  end loop;
  -- Sus fichas de Sumied (la 9006 sin fila).
  insert into public.customer_fiscal (party_id, account_id, fiscal_street, fiscal_postal_code, fiscal_city, fiscal_province) values
    ('a1200000-0000-4000-8000-000000000001', v_acc, null, null, null, null),
    ('a1200000-0000-4000-8000-000000000002', v_acc, 'CALLE INVENTADA 2', null, null, null),
    ('a1200000-0000-4000-8000-000000000003', v_acc, 'CALLE INVENTADA 3 Planta 1 28001 MADRID', '28001', null, null),
    ('a1200000-0000-4000-8000-000000000004', v_acc, 'CALLE OTRA INVENTADA 4 08001 BARCELONA', '08001', null, null),
    ('a1200000-0000-4000-8000-000000000005', v_acc, 'CALLE INVENTADA 5', '28005', 'MADRID', null),
    ('a1200000-0000-4000-8000-000000000007', v_acc, 'CALLE INVENTADA 7', '28007', null, null),
    ('a1200000-0000-4000-8000-000000000008', v_acc, null, null, null, null),
    ('a1200000-0000-4000-8000-000000000009', v_acc, 'CALLE INVENTADA 9', null, null, 'Madrid');
  -- El catálogo de provincias por CP (la 0550 lo llena; la base local de W09 no lo trae): las dos de la prueba.
  insert into public.conta_provincia_cp (prefijo, provincia) values ('28', 'Madrid'), ('08', 'Barcelona') on conflict do nothing;
  -- El cliente 14.
  insert into public.party (id, account_id, name, tax_id) values ('a1200000-0000-4000-8000-000000000014', v_acc, 'Ficha A12 14', '00000014X');
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente) values (v_e, 'a1200000-0000-4000-8000-000000000014', v_acc, 14);
  insert into public.customer_fiscal (party_id, account_id, fiscal_street, fiscal_postal_code) values
    ('a1200000-0000-4000-8000-000000000014', v_acc, 'CALLE INVENTADA 14 Planta 1 Pta. A 28052 MADRID', '28052');
  insert into public.conta_cegid_cliente (company_id, account_id, codigo, nombre_fiscal, nif, direccion, codigo_postal, poblacion, provincia) values
    (v_e, v_acc, 14, 'Cliente A12 14', '00000014X', 'CL MADRID', '28011', 'MADRID', 'MADRID');
  insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, concepto, serie, texto, base, total, estado)
  values (v_e, v_acc, 'A12-14', '2026-11', 14, '0001', '1', 'Prueba A12', 10, 12.10, 'mandada');
  -- Su Cegid.
  insert into public.conta_cegid_cliente (company_id, account_id, codigo, nombre_fiscal, nif, direccion, codigo_postal, poblacion, provincia) values
    (v_e, v_acc, 9001, 'Cliente A12 1', '00000001X', 'CL INVENTADA 1', '28001', 'MADRID', 'MADRID'),
    (v_e, v_acc, 9002, 'Cliente A12 2', '00000002X', 'CL INVENTADA 2 BIS', '28002', 'MADRID', 'MADRID'),
    (v_e, v_acc, 9003, 'Cliente A12 3', '00000003X', 'CL INVENTADA 3 1', '28001', 'MADRID', 'MADRID'),
    (v_e, v_acc, 9004, 'Cliente A12 4', '00000004X', 'CL INVENTADA 4', '28004', 'MADRID', 'MADRID'),
    (v_e, v_acc, 9005, 'Cliente A12 5', '00000005X', 'CL DISTINTA 5', '28050', 'MADRID', 'MADRID'),
    (v_e, v_acc, 9006, 'Cliente A12 6', '00000006X', 'CL INVENTADA 6', '28806', 'ALCALÁ DE HENARES', 'MADRID'),
    (v_e, v_acc, 9007, 'Cliente A12 7', '00000007X', 'CL INVENTADA 7', '28007', null, 'MADRID'),
    (v_e, v_acc, 9008, 'Cliente A12 8', '00000008X', 'CL INVENTADA 8 28008', '28008', 'MADRID', 'MADRID'),
    (v_e, v_acc, 9009, 'Cliente A12 9', '00000009X', 'CL INVENTADA 9', '28009', 'MADRID', 'MADRID');
  -- Los clientes de noviembre: una línea mandada de 2026-11 cada uno.
  insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, concepto, serie, texto, base, total, estado)
  select v_e, v_acc, 'A12-' || c, '2026-11', c, '0001', '1', 'Prueba A12', 10, 12.10, 'mandada' from unnest(array[9001, 9002, 9003, 9004, 9005, 9006, 9009]) c;
  -- La otra empresa: su ficha sin dirección, atada a SU cliente 9001 de su Cegid.
  insert into public.party (id, account_id, name, tax_id) values ('a1200000-0000-4000-8000-0000000000f1', v_acc, 'Ficha A12 otra', '00000010X');
  insert into public.customer_fiscal (party_id, account_id) values ('a1200000-0000-4000-8000-0000000000f1', v_acc);
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente) values (v_otra, 'a1200000-0000-4000-8000-0000000000f1', v_acc, 9001);
  insert into public.conta_cegid_cliente (company_id, account_id, codigo, nombre_fiscal, nif, direccion, codigo_postal, poblacion, provincia)
  values (v_otra, v_acc, 9001, 'Cliente A12 otra', '00000010X', 'CL OTRA EMPRESA 1', '28010', 'MADRID', 'MADRID');
  -- La compartida: cliente 9010 de la autónoma y 9002 de la otra.
  insert into public.party (id, account_id, name, tax_id) values ('a1200000-0000-4000-8000-0000000000f2', v_acc, 'Ficha A12 compartida', '00000011X');
  insert into public.customer_fiscal (party_id, account_id) values ('a1200000-0000-4000-8000-0000000000f2', v_acc);
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente) values (v_e, 'a1200000-0000-4000-8000-0000000000f2', v_acc, 9010),
    (v_otra, 'a1200000-0000-4000-8000-0000000000f2', v_acc, 9002);
  insert into public.conta_cegid_cliente (company_id, account_id, codigo, nombre_fiscal, nif, direccion, codigo_postal, poblacion, provincia)
  values (v_e, v_acc, 9010, 'Cliente A12 compartida', '00000011X', 'CL COMPARTIDA 10', '28010', 'MADRID', 'MADRID');
end $$;
set local session_replication_role = origin;

create or replace function pg_temp.huella() returns text language sql as $$
  select md5(coalesce((select string_agg(f.party_id || '|' || coalesce(f.fiscal_street, '') || '|' || coalesce(f.fiscal_postal_code, '') || '|' || coalesce(f.fiscal_city, '')
                                         || '|' || coalesce(f.fiscal_province, '') || '|' || coalesce(f.ciudad_confirmada_por, '') || '|' || coalesce(f.ciudad_confirmada_at::text, ''), ';' order by f.party_id)
                        from public.customer_fiscal f where f.party_id::text like 'a1200000-%'), '')
    || '#' || (select count(*) from public.conta_cliente_dato_cambio where party_id::text like 'a1200000-%'))
$$;
create temp table _a12p (k text primary key, v text) on commit drop;
insert into _a12p select 'antes', pg_temp.huella();

-- 2 · La migración -------------------------------------------------------------------------------------------------------------
\i supabase/migrations/20261202T1615_a12_anny_direccion_cegid.sql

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
      (9, 'CALLE INVENTADA 9', '28009', 'MADRID', 'Madrid')) t(i, calle, cp, ciudad, prov)
  loop
    if not exists (select 1 from public.customer_fiscal f where f.party_id = ('a1200000-0000-4000-8000-00000000000' || r.i)::uuid
                    and f.fiscal_street is not distinct from r.calle and f.fiscal_postal_code is not distinct from r.cp
                    and f.fiscal_city is not distinct from r.ciudad and f.fiscal_province is not distinct from r.prov) then
      raise exception 'PRUEBA A12 · 3: la ficha % no ha quedado como se esperaba: %.', 9000 + r.i,
        (select row(f.fiscal_street, f.fiscal_postal_code, f.fiscal_city, f.fiscal_province)::text from public.customer_fiscal f where f.party_id = ('a1200000-0000-4000-8000-00000000000' || r.i)::uuid);
    end if;
  end loop;
  -- El 14: la de Sumied, partida.
  if not exists (select 1 from public.customer_fiscal where party_id = 'a1200000-0000-4000-8000-000000000014'
                  and fiscal_street = 'CALLE INVENTADA 14 Planta 1 Pta. A' and fiscal_postal_code = '28052' and fiscal_city = 'MADRID' and fiscal_province = 'MADRID') then
    raise exception 'PRUEBA A12 · 3: el cliente 14 no queda con la dirección de Sumied partida: %.',
      (select row(fiscal_street, fiscal_postal_code, fiscal_city, fiscal_province)::text from public.customer_fiscal where party_id = 'a1200000-0000-4000-8000-000000000014');
  end if;
  -- La otra empresa no se toca.
  if exists (select 1 from public.customer_fiscal where party_id in ('a1200000-0000-4000-8000-0000000000f1', 'a1200000-0000-4000-8000-0000000000f2') and fiscal_street is not null) then
    raise exception 'PRUEBA A12 · 3: ha tocado la ficha de otra empresa o la compartida.';
  end if;
  -- El respaldo: 7 fichas (14, 1, 2, 3, 4, 6 y 9), cada una con su caso.
  select count(*) into n from public.conta_respaldo_a12_direccion;
  if n <> 7 then raise exception 'PRUEBA A12 · 3: el respaldo tiene % fichas y tenían que ser 7.', n; end if;
  if (select string_agg(codigo_cliente || ':' || caso, ',' order by codigo_cliente) from public.conta_respaldo_a12_direccion)
     <> '14:sumied,9001:vacia,9002:partes,9003:calle,9004:entera,9006:vacia,9009:partes' then
    raise exception 'PRUEBA A12 · 3: los casos no son los esperados: %.', (select string_agg(codigo_cliente || ':' || caso, ',' order by codigo_cliente) from public.conta_respaldo_a12_direccion);
  end if;
  -- Cada cambio apuntado, con quien y del mismo lote: calle 5 (14, 1, 3, 4, 6), cp 5 (1, 2, 4, 6, 9; el 14 ya lo tenía),
  -- ciudad 7 (todas), provincia 6 (14, 1, 2, 3, 4, 6; la 9 ya la tenía). Del 14, la calle y la ciudad de fuente Sumied.
  if (select string_agg(campo || ' ' || k, ', ' order by campo) from (select campo, count(*) k from public.conta_cliente_dato_cambio
        where party_id::text like 'a1200000-%' and fuente in ('Cegid', 'Sumied') and como = 'elegido' and hecho_por_nombre = 'Julio (02/12, A12)' group by 1) z)
     <> 'calle 5, ciudad 7, cp 5, provincia 6' then
    raise exception 'PRUEBA A12 · 3: los cambios apuntados no son los esperados: %.', (select string_agg(campo || ' ' || k, ', ' order by campo) from (select campo, count(*) k
      from public.conta_cliente_dato_cambio where party_id::text like 'a1200000-%' group by 1) z);
  end if;
  if (select string_agg(campo, ',' order by campo) from public.conta_cliente_dato_cambio where party_id = 'a1200000-0000-4000-8000-000000000014' and fuente = 'Sumied')
     is distinct from 'calle,ciudad' then
    raise exception 'PRUEBA A12 · 3: del 14, la calle y la ciudad tienen que ir apuntadas con fuente Sumied.';
  end if;
  if (select count(distinct lote) from public.conta_cliente_dato_cambio where party_id::text like 'a1200000-%') <> 1 then
    raise exception 'PRUEBA A12 · 3: los cambios no son de un solo lote.';
  end if;
  -- La ciudad, confirmada por quien decidió.
  if exists (select 1 from public.customer_fiscal f join public.conta_respaldo_a12_direccion rr on rr.party_id = f.party_id
              where f.ciudad_confirmada_por is distinct from 'Julio (02/12, A12)' or f.ciudad_confirmada_at is null) then
    raise exception 'PRUEBA A12 · 3: alguna ciudad rellenada no queda confirmada.';
  end if;
  -- La regla de conta_qbo_emitir: ningún cliente de noviembre sin NIF, calle, CP o población.
  select count(*) into n from (select distinct cliente from public.conta_cegid_incidencia where company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and mes = '2026-11') t
    join public.conta_cobro_cliente c on c.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and c.codigo_cliente = t.cliente
    join public.party p on p.id = c.party_id left join public.customer_fiscal f on f.party_id = p.id
   where coalesce(btrim(p.tax_id), '') = '' or coalesce(btrim(f.fiscal_street), '') = '' or coalesce(btrim(f.fiscal_postal_code), '') = '' or coalesce(btrim(f.fiscal_city), '') = '';
  if n <> 0 then raise exception 'PRUEBA A12 · 3: % clientes de noviembre siguen sin poder emitir.', n; end if;
  -- Ninguna calle rellenada lleva dentro su CP (saldría repetido en el PDF).
  if exists (select 1 from public.customer_fiscal f join public.conta_respaldo_a12_direccion rr on rr.party_id = f.party_id where strpos(f.fiscal_street, f.fiscal_postal_code) > 0) then
    raise exception 'PRUEBA A12 · 3: alguna calle queda con el CP dentro.';
  end if;
  raise notice 'PRUEBA A12 · 3: 7 fichas con su dirección, cada caso como toca (el 14, la de Sumied partida); 9005, 9007, 9008, la compartida y la de otra empresa sin tocar; los de noviembre, todos emitibles.';
end $$;

-- 4 · La vuelta atrás ------------------------------------------------------------------------------------------------------------
\i supabase/vuelta-atras/20261202T1615_a12_anny_direccion_cegid.down.sql
do $$ begin
  if to_regclass('public.conta_respaldo_a12_direccion') is not null then
    raise exception 'PRUEBA A12 · 4: la vuelta atrás tiene que quitar la tabla de respaldo.';
  end if;
  if pg_temp.huella() <> (select v from _a12p where k = 'antes') then
    raise exception 'PRUEBA A12 · 4: la vuelta atrás no lo deja como estaba.';
  end if;
  if exists (select 1 from public.customer_fiscal where party_id = 'a1200000-0000-4000-8000-000000000006') then
    raise exception 'PRUEBA A12 · 4: la vuelta atrás tiene que quitar la fila de customer_fiscal que creó la 1615.';
  end if;
  raise notice 'PRUEBA A12 · 4: vuelta atrás: todo como antes (la misma huella), sin la fila creada ni la tabla de respaldo.';
end $$;

rollback;
