-- supabase/staging/sql/20261130_r23m_juntar_parejas_prueba.sql
--
-- SOLO STAGING. Prueba de la tanda 20261130T2210 (R23m · las 8 parejas de QBO) y de su vuelta atrás, con \i dentro de la
-- transacción y ROLLBACK: staging no cambia. Necesita la 2200 delante. La 2210 solo actúa en la empresa de QBO; aquí, DENTRO
-- de la transacción, se crean la cuenta y la empresa con esos ids y, en ellas, las 16 fichas con sus ids y lo que tenían el
-- 30/11, con datos INVENTADOS (T11: nombres «… INVENTADA», NIF que calcula la prueba): la de ERP10 con su 430 y el NIF de
-- Cegid; la de la gestoría con el código, GoCardless, el recibo preparado de noviembre, una línea y Bitrix24.
--   1. Sin la empresa de QBO, la 2210 no hace nada.
--   2. La guarda: con un NIF de Cegid que no es el de la ficha de ERP10, PARA sin tocar nada.
--   3. La 2210: las 8 fichas de ERP10 con su código y su NIF; las 8 de la gestoría archivadas y sin código; lo de la
--      gestoría en la que queda; el enlace con Bitrix24 donde toca. Los 2 de NIE a DNI (363 y 807): juntadas en la de ERP10,
--      con el DNI (apuntado), el código atado y la dirección de Cegid (apuntada).
--   4. Otra vez: PARA (ya juntadas) sin tocar nada.
--   5. La vuelta atrás: todo EXACTAMENTE como en el paso 0, fila a fila y con sus fechas, y ni rastro de las juntas.
-- sin usuario: la 2210 es un cambio de datos que se aplica una vez, como la tanda (no crea nada que llame un usuario);
-- «Juntar con…» como usuario (administrador, y quien no lo es) lo prueba 20261130_r23m_juntar_fichas_prueba.sql.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA R23m 2210: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public._conta_cliente_juntar(uuid,uuid,uuid,text,text,boolean)') is null then raise exception 'PRUEBA R23m 2210 · 0: falta la 20261130T2200 delante.'; end if;
end $$;
set local statement_timeout = '120s';

-- 1 · Sin la empresa de QBO, nada.
create temp table _c1 on commit drop as select (select count(*) from public.conta_cliente_union) un, (select count(*) from public.party where archived_at is not null) ar;
\i supabase/migrations/20261130T2210_r23m_juntar_parejas_qbo.sql
do $$ begin
  if (select un from _c1) <> (select count(*) from public.conta_cliente_union) or (select ar from _c1) <> (select count(*) from public.party where archived_at is not null) then
    raise exception 'R23m 2210 · 1: ha escrito algo sin la empresa de QBO.';
  end if;
  raise notice 'R23m 2210 · 1: sin la empresa de QBO, no hace nada. OK';
end $$;

-- 0 · Como en producción el 30/11, con datos inventados.
create temp table _par (codigo int, queda uuid, se_va uuid) on commit drop;
insert into _par values
  ( 85, '1c7ab2fa-269b-44bf-8d15-054b7ff9f359', '96025548-97bb-40bc-90d9-b36e42a34875'), (470, '3f1d2c1e-ce96-4140-9a82-58ed0e93089e', 'a9403c35-26d9-48e7-b693-bec52a223231'),
  (630, '606931bc-9bbf-412f-85d9-9dd2bc425952', '1cdcdf48-ee29-439c-bf26-141dc7b704ea'), (697, 'd6355b16-7409-425c-8df9-b745d3da80ea', '982629d9-7adf-43b1-a9af-3aacf2d1b1f6'),
  (701, '34ea56b3-f258-44dc-a478-b026ab6d14e9', '06af3c1f-5a21-4ad4-bec7-cf69de4e3d46'), (724, '5e59cdba-1d7b-4a48-ae90-9eabf48f929e', 'dffb7f63-f8e4-49e7-96b9-43e8cd121a33'),
  (742, '4c2d0d99-5705-4477-ad61-8aaacbceaf6a', '2ddab084-df2d-469e-9725-c3c507175c86'), (271, '46707570-7e9b-4110-8740-49f9affdd686', '941915a8-1ba4-4fdb-841b-580aa7fbd881');
create temp table _par2 (codigo int, queda uuid, se_va uuid) on commit drop;
insert into _par2 values (363, '19e831af-83db-47fc-8d96-42ce6f0d2af2', '818026b9-f469-4381-bf15-971fdae88a9f'), (807, 'b6f007b8-6b89-4652-9f97-e1df0a8547e1', '08085c97-9f3b-42cb-a7b2-84877808c946');
create temp table _foto (k text primary key, v text) on commit drop;
create function pg_temp.r23m_foto2() returns text language plpgsql as $f$
declare t text; v_x text; v_h text := ''; v_ids uuid[] := array(select queda from _par union all select se_va from _par union all select queda from _par2 union all select se_va from _par2);
begin
  foreach t in array array['party', 'conta_cobro_cliente', 'customer_fiscal', 'conta_gestoria_cliente', 'conta_gestoria_ficha', 'conta_gc_cliente', 'conta_recibo',
                            'conta_linea', 'conta_cliente_dato_cambio', 'party_role', 'conta_cegid_atado'] loop
    execute format('select coalesce(md5(string_agg(to_jsonb(x)::text, ''|'' order by to_jsonb(x)::text)), ''-'') from public.%I x where x.%I = any ($1)', t,
                   case when t = 'party' then 'id' else 'party_id' end) into v_x using v_ids;
    v_h := v_h || t || '=' || v_x || ' ';
  end loop;
  return v_h || 'cambios=' || (select count(*) from public.conta_gestoria_cambio) || ' juntas=' || (select count(*) from public.conta_cliente_union);
end $f$;
do $$
declare
  v_acc constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655'; v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  r record; v_i int := 0; v_nif text; v_ca uuid; v_serv uuid; n int;
begin
  insert into public.accounts (id, name, slug) values (v_acc, 'Cuenta de prueba R23m', 'prueba-r23m-' || substr(md5(random()::text), 1, 8));
  insert into public.company (id, account_id, legal_name) values (v_e, v_acc, 'Empresa de prueba R23m');
  insert into public.conta_servicio (account_id, company_id, clave, nombre, forma) values (v_acc, v_e, 'prueba-r23m', 'Servicio de prueba R23m', 'fijo_mes') returning id into v_serv;
  for r in select * from _par order by codigo loop
    v_i := v_i + 1; n := 99700 + r.codigo;
    v_nif := lpad(n::text, 8, '0') || substr('TRWAGMYFPDXBNJZSQVHLCKE', (n % 23) + 1, 1);
    -- La de ERP10: su NIF, su 430 y su papel de cliente; Bitrix24 en las impares.
    insert into public.party (id, account_id, name, tax_id, source) values (r.queda, v_acc, 'PERSONA INVENTADA ' || v_i || ' APELLIDO', v_nif, 'migrated');
    insert into public.party_role (account_id, party_id, role) values (v_acc, r.queda, 'customer');
    insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source)
    values (v_acc, v_e, 'pymes', '4300' || lpad(r.codigo::text, 5, '0'), '4300', 'PERSONA INVENTADA ' || v_i, 'own', 'migrated') returning id into v_ca;
    insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source) values (v_acc, v_e, v_ca, 'customer', r.queda::text, 'principal', 'migrated');
    insert into public.customer_fiscal (party_id, account_id, legal_name, updated_at) values (r.queda, v_acc, 'PERSONA INVENTADA ' || v_i || ' APELLIDO', timestamptz '2026-11-25 09:38+00');
    if v_i % 2 = 1 then
      insert into public.conta_gestoria_cliente (party_id, account_id, crm, tipo_ficha, id_externo, ficha, huella) values (r.queda, v_acc, 'bitrix24', 'empresa', (88000 + v_i)::text, '{}', 'prueba');
    end if;
    -- Cegid: el código con el NIF de la de ERP10.
    insert into public.conta_cegid_cliente (company_id, account_id, codigo, nombre_fiscal, nif) values (v_e, v_acc, r.codigo, 'APELLIDO, PERSONA INVENTADA ' || v_i, v_nif);
    -- La de la gestoría: sin NIF (o con otro), el código, GoCardless, el recibo preparado de noviembre, una línea, sus datos y Bitrix24.
    insert into public.party (id, account_id, name, tax_id, source)
    values (r.se_va, v_acc, 'PERSONA INVENTADA ' || v_i || ' APELLIDO SEGUNDO', case when v_i % 3 = 0 then lpad((n + 50)::text, 8, '0') || substr('TRWAGMYFPDXBNJZSQVHLCKE', ((n + 50) % 23) + 1, 1) end, 'crm');
    insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente, forma_cobro, gc_cliente_id, gc_casado_por, updated_at, updated_by_name)
    values (v_e, r.se_va, v_acc, r.codigo, 'gocardless', 'GCR23M' || r.codigo, 'correo', timestamptz '2026-11-20 10:00+00', 'GoCardless');
    insert into public.conta_gc_cliente (company_id, gc_id, account_id, party_id, casado_por) values (v_e, 'GCR23M' || r.codigo, v_acc, r.se_va, 'correo');
    insert into public.customer_fiscal (party_id, account_id, legal_name, fiscal_street, email, updated_at)
    values (r.se_va, v_acc, 'PERSONA INVENTADA ' || v_i || ' APELLIDO SEGUNDO', 'Calle Inventada ' || v_i, 'p' || v_i || '@inventada.es', timestamptz '2026-11-30 12:00+00');
    insert into public.conta_gestoria_cliente (party_id, account_id, crm, tipo_ficha, id_externo, ficha, huella) values (r.se_va, v_acc, 'bitrix24', 'empresa', (89000 + v_i)::text, '{}', 'prueba');
    insert into public.conta_gestoria_ficha (account_id, crm, tipo_ficha, id_externo, de_empresa, party_id, ficha, huella) values (v_acc, 'bitrix24', 'empresa', (89000 + v_i)::text, '', r.se_va, '{}', 'prueba');
    if v_i % 2 = 0 then
      insert into public.conta_recibo (account_id, company_id, party_id, mes, clave, total_cent) values (v_acc, v_e, r.se_va, '2026-11', 'recibo:' || v_e || ':' || r.se_va || ':2026-11', 1000 + v_i);
    end if;
    insert into public.conta_linea (account_id, company_id, party_id, servicio_id, origen, desde) values (v_acc, v_e, r.se_va, v_serv, 'manual', date '2026-11-01');
    insert into public.conta_cliente_dato_cambio (account_id, company_id, party_id, campo, valor_antes, valor_nuevo, fuente, como, hecho_por_nombre)
    values (v_acc, v_e, r.se_va, 'calle', null, 'Calle Inventada ' || v_i, 'Bitrix24', 'solo', 'Prueba R23m');
  end loop;
  -- Los dos de NIE a DNI: la de ERP10 con el NIE (el de Cegid) y su contabilidad; la de Sumied con el DNI, sin código, con
  -- su recibo preparado y Bitrix24; Cegid con su dirección.
  for r in select * from _par2 order by codigo loop
    v_i := v_i + 1; n := 9700000 + r.codigo;
    v_nif := 'X' || lpad(n::text, 7, '0') || substr('TRWAGMYFPDXBNJZSQVHLCKE', (n % 23) + 1, 1);
    insert into public.party (id, account_id, name, tax_id, source) values (r.queda, v_acc, 'INVENTADA ' || v_i || ', PERSONA NUEVA', v_nif, 'migrated');
    insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source)
    values (v_acc, v_e, 'pymes', '4300' || lpad(r.codigo::text, 5, '0'), '4300', 'PERSONA NUEVA ' || v_i, 'own', 'migrated') returning id into v_ca;
    insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source) values (v_acc, v_e, v_ca, 'customer', r.queda::text, 'principal', 'migrated');
    insert into public.conta_cegid_cliente (company_id, account_id, codigo, nombre_fiscal, nif, direccion, codigo_postal, poblacion, provincia)
    values (v_e, v_acc, r.codigo, 'INVENTADA ' || v_i || ', PERSONA NUEVA', v_nif, 'Avenida Inventada ' || v_i, '28001', 'MADRID', 'MADRID');
    n := 99600 + r.codigo;
    insert into public.party (id, account_id, name, tax_id, source)
    values (r.se_va, v_acc, 'PERSONA NUEVA INVENTADA ' || v_i || ' (MODULO)', lpad(n::text, 8, '0') || substr('TRWAGMYFPDXBNJZSQVHLCKE', (n % 23) + 1, 1), 'crm');
    insert into public.conta_cobro_cliente (company_id, party_id, account_id, forma_cobro, updated_at, updated_by_name) values (v_e, r.se_va, v_acc, 'gocardless', timestamptz '2026-11-20 10:00+00', 'GoCardless');
    insert into public.customer_fiscal (party_id, account_id, legal_name, fiscal_street, fiscal_postal_code, fiscal_city, updated_at)
    values (r.se_va, v_acc, 'PERSONA NUEVA INVENTADA ' || v_i, 'Calle Otra Inventada ' || v_i, '28850', 'Torrejón de Ardoz', timestamptz '2026-11-30 12:00+00');
    insert into public.conta_gestoria_cliente (party_id, account_id, crm, tipo_ficha, id_externo, ficha, huella) values (r.se_va, v_acc, 'bitrix24', 'empresa', (89500 + v_i)::text, '{}', 'prueba');
    insert into public.conta_recibo (account_id, company_id, party_id, mes, clave, total_cent) values (v_acc, v_e, r.se_va, '2026-11', 'recibo:' || v_e || ':' || r.se_va || ':2026-11', 900 + v_i);
  end loop;
  insert into _foto values ('0', pg_temp.r23m_foto2());
end $$;

-- 2 · La guarda: un NIF de Cegid que no es el de la ficha de ERP10 → PARA sin tocar nada.
update public.conta_cegid_cliente set nif = '00000000T' where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and codigo = 742;
savepoint guarda;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261130T2210_r23m_juntar_parejas_qbo.sql
\set guarda_fallo :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint guarda;
\if :guarda_fallo
\echo 'R23m 2210 · 2: con un NIF de Cegid distinto, la 2210 para y no toca nada. OK'
\else
do $$ begin raise exception 'R23m 2210 · 2: con un NIF de Cegid distinto, la 2210 no ha parado.'; end $$;
\endif
update public.conta_cegid_cliente g set nif = p.tax_id from _par x join public.party p on p.id = x.queda
 where g.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and g.codigo = 742 and x.codigo = 742;
do $$ begin
  if pg_temp.r23m_foto2() <> (select v from _foto where k = '0') then raise exception 'R23m 2210 · 2: la guarda ha dejado algo cambiado.'; end if;
end $$;

-- 3 · La 2210.
\i supabase/migrations/20261130T2210_r23m_juntar_parejas_qbo.sql
do $$
declare v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4'; r record;
begin
  for r in select * from _par loop
    if (select codigo_cliente from public.conta_cobro_cliente where company_id = v_e and party_id = r.queda) is distinct from r.codigo
       or (select party_id from public.conta_gc_cliente where company_id = v_e and gc_id = 'GCR23M' || r.codigo) <> r.queda
       or not exists (select 1 from public.conta_linea where party_id = r.queda) or exists (select 1 from public.conta_linea where party_id = r.se_va)
       or not exists (select 1 from public.conta_cliente_dato_cambio where party_id = r.queda) then
      raise exception 'R23m 2210 · 3: lo de la gestoría del % no está en la ficha de ERP10.', r.codigo;
    end if;
    if exists (select 1 from public.conta_recibo where party_id = r.se_va)
       or exists (select 1 from public.conta_recibo where party_id = r.queda and clave <> 'recibo:' || v_e || ':' || r.queda || ':2026-11') then
      raise exception 'R23m 2210 · 3: el recibo del % no ha pasado bien.', r.codigo;
    end if;
    if (select fiscal_street from public.customer_fiscal where party_id = r.queda) is null or exists (select 1 from public.customer_fiscal where party_id = r.se_va) then
      raise exception 'R23m 2210 · 3: los datos fiscales del % no se han juntado.', r.codigo;
    end if;
    -- Bitrix24: si la de ERP10 ya tenía su enlace, el de la gestoría se queda en ella (aviso); si no, pasa.
    if exists (select 1 from public.conta_gestoria_cliente where party_id = r.se_va) <> exists (select 1 from public.conta_cliente_union u where u.gone_party_id = r.se_va
                                                                                               and u.avisos @> '[{"que":"bitrix"}]') then
      raise exception 'R23m 2210 · 3: el enlace con Bitrix24 del % no está donde toca.', r.codigo;
    end if;
    if not exists (select 1 from public.conta_gestoria_cliente where party_id = r.queda) then raise exception 'R23m 2210 · 3: la ficha de ERP10 del % sin Bitrix24.', r.codigo; end if;
  end loop;
  for r in select * from _par2 loop
    if (select codigo_cliente from public.conta_cobro_cliente where company_id = v_e and party_id = r.queda) is distinct from r.codigo
       or not exists (select 1 from public.conta_cegid_atado where party_id = r.queda and codigo = r.codigo) then
      raise exception 'R23m 2210 · 3: al % no se le ha atado el código.', r.codigo;
    end if;
    if public._conta_nif_clase((select tax_id from public.party where id = r.queda)) <> 'dni' or (select tax_id from public.party where id = r.se_va) is not null
       or not exists (select 1 from public.conta_cliente_dato_cambio where party_id = r.queda and campo = 'nif' and fuente = 'Juntar fichas') then
      raise exception 'R23m 2210 · 3: en el % no ha quedado el DNI (con su apunte).', r.codigo;
    end if;
    if (select fiscal_street || '|' || fiscal_postal_code || '|' || fiscal_city from public.customer_fiscal where party_id = r.queda)
       <> (select direccion || '|' || codigo_postal || '|' || poblacion from public.conta_cegid_cliente where company_id = v_e and codigo = r.codigo)
       or (select count(*) from public.conta_cliente_dato_cambio where party_id = r.queda and fuente = 'Cegid') < 3 then
      raise exception 'R23m 2210 · 3: el % no tiene la dirección de Cegid (apuntada).', r.codigo;
    end if;
    if not exists (select 1 from public.conta_recibo where party_id = r.queda and mes = '2026-11') or (select archived_at from public.party where id = r.se_va) is null then
      raise exception 'R23m 2210 · 3: en el % el recibo no ha pasado o la de Sumied no está archivada.', r.codigo;
    end if;
  end loop;
  raise notice 'R23m 2210 · 3: las 8 parejas juntadas en la ficha de ERP10, con su código, su NIF y lo de la gestoría; los 2 de NIE a DNI, con el DNI, su código y la dirección de Cegid. OK';
end $$;

-- 4 · Otra vez: PARA.
savepoint otra_vez;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261130T2210_r23m_juntar_parejas_qbo.sql
\set otra_fallo :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint otra_vez;
\if :otra_fallo
\echo 'R23m 2210 · 4: otra vez, la 2210 para y no toca nada. OK'
\else
do $$ begin raise exception 'R23m 2210 · 4: la 2210 se ha aplicado dos veces.'; end $$;
\endif

-- 5 · La vuelta atrás: todo EXACTAMENTE como en el paso 0.
\i supabase/vuelta-atras/20261130T2210_r23m_juntar_parejas_qbo.down.sql
do $$ begin
  if pg_temp.r23m_foto2() <> (select v from _foto where k = '0') then
    raise exception 'R23m 2210 · 5: después de la vuelta atrás no está como antes: % / %', pg_temp.r23m_foto2(), (select v from _foto where k = '0');
  end if;
  raise notice 'R23m 2210 · 5: la vuelta atrás lo deja todo exactamente como estaba, fila a fila, sin rastro de las juntas. OK';
end $$;

rollback;
