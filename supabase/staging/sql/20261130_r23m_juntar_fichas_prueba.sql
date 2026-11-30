-- supabase/staging/sql/20261130_r23m_juntar_fichas_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261130T2200 (R23m · «Juntar con…»), que el ensayo de staging pone delante en la misma
-- sesión. Todo en una transacción con ROLLBACK: staging no cambia. Datos INVENTADOS (T11: «FICHA INVENTADA …», NIF de la
-- serie 000998xx que calcula la prueba) en la cuenta de prueba A, con la forma de las parejas de QBO del 30/11: una ficha
-- con la contabilidad (su 430) y otra de la gestoría con el código de Cegid, GoCardless, Bitrix24, el recibo preparado del
-- mes, sus datos fiscales y sus apuntes.
--   1. «Ver» (en seco): queda la de la contabilidad, lo que pasa a ella y el aviso de Bitrix24; y no cambia NADA.
--   2. Quien no es administrador ni encargado, no puede.
--   3. Juntar: el código, GoCardless (y las propuestas), el recibo (con su clave rehecha), la línea, los apuntes, los datos
--      fiscales dato a dato (lo de la que queda manda), el enlace con Bitrix24 que se queda en la que se va (aviso); la que se
--      va, archivada; «Datos de los clientes» enseña la que queda con su código.
--   4. Lo que no se junta: otra vez la archivada; las dos con contabilidad; dos códigos de Cegid distintos; un recibo ya
--      mandado a cobrar.
--   5. Deshacer: todo EXACTAMENTE como en el paso 0, fila a fila y con sus fechas.
--   6. El NIF: si la que queda no tiene, pasa (con su apunte en conta_cliente_dato_cambio) y al deshacer vuelve.
--   7. La vuelta atrás de la 2200: con una junta sin deshacer, PARA; con todas deshechas, fuera las funciones y el rastro.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA R23m: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public._conta_cliente_juntar(uuid,uuid,uuid,text,text,boolean)') is null then raise exception 'PRUEBA R23m · 0: falta la 20261130T2200 delante.'; end if;
end $$;
set local statement_timeout = '120s';

create temp table _r23m (k text primary key, v text) on commit drop;
grant all on _r23m to authenticated;

-- La foto de las dos fichas: todo lo que tienen en cada tabla que la junta toca, fila a fila, y las propuestas que las nombran.
create function pg_temp.r23m_foto(q uuid, s uuid) returns text language plpgsql as $f$
declare t text; v_x text; v_h text := '';
begin
  foreach t in array array['conta_cobro_cliente', 'customer_fiscal', 'conta_gestoria_cliente', 'conta_gestoria_ficha', 'conta_gc_cliente', 'conta_recibo',
                            'conta_recibo_control', 'conta_linea', 'conta_cliente_dato_cambio', 'party_role', 'conta_cliente_cp_buscado'] loop
    execute format('select coalesce(md5(string_agg(to_jsonb(x)::text, ''|'' order by to_jsonb(x)::text)), ''-'') from public.%I x where x.party_id in ($1, $2)', t) into v_x using q, s;
    v_h := v_h || t || '=' || v_x || ' ';
  end loop;
  select coalesce(md5(string_agg(to_jsonb(x)::text, '|' order by x.gc_cliente_id)), '-') into v_x from public.conta_gc_enlace x where x.party_id in (q, s) or q = any (x.candidatas) or s = any (x.candidatas);
  v_h := v_h || 'conta_gc_enlace=' || v_x || ' ';
  select md5(string_agg(to_jsonb(x)::text, '|' order by x.id)) into v_x from public.party x where x.id in (q, s);
  return v_h || 'party=' || v_x;
end $f$;

-- 0 · Las fichas, como las parejas de QBO.
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; e uuid; q uuid; s uuid; c uuid; d uuid; q3 uuid; s3 uuid; v_ca uuid; v_serv uuid; v_lec uuid;
  v_nifs text[]; n int; i int;
begin
  select id into e from public.company where account_id = a order by created_at limit 1;
  for i in 1..6 loop
    n := 99800 + i;
    v_nifs := v_nifs || (lpad(n::text, 8, '0') || substr('TRWAGMYFPDXBNJZSQVHLCKE', (n % 23) + 1, 1));
  end loop;
  insert into _r23m values ('e', e::text);
  -- La de la contabilidad (con su 430 traída, como la migración de ERP10) y con su NIF.
  insert into public.party (account_id, name, tax_id, source, created_by_name) values (a, 'FICHA INVENTADA UNO', v_nifs[1], 'migrated', 'Prueba R23m') returning id into q;
  insert into public.party_role (account_id, party_id, role) values (a, q, 'customer');
  insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source)
  values (a, e, 'pymes', '430099801', '4300', 'FICHA INVENTADA UNO', 'own', 'migrated') returning id into v_ca;
  insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source) values (a, e, v_ca, 'customer', q::text, 'principal', 'migrated');
  insert into public.customer_fiscal (party_id, account_id, legal_name, email) values (q, a, 'FICHA INVENTADA UNO', 'uno@inventada.es');
  insert into public.conta_gestoria_cliente (party_id, account_id, crm, tipo_ficha, id_externo, ficha, huella) values (q, a, 'bitrix24', 'empresa', '99801', '{"nombre":"FICHA INVENTADA UNO"}', 'prueba');
  -- La de la gestoría: código de Cegid, GoCardless, Bitrix24, recibo preparado, línea, datos fiscales y un apunte.
  insert into public.party (account_id, name, source, created_by_name) values (a, 'FICHA INVENTADA UNO GESTORIA', 'crm', 'Prueba R23m') returning id into s;
  insert into public.conta_cegid_cliente (company_id, account_id, codigo, nombre_fiscal, nif) values (e, a, 99801, 'FICHA INVENTADA UNO', v_nifs[1]);
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente, forma_cobro, gc_cliente_id, gc_casado_por, updated_at, updated_by_name)
  values (e, s, a, 99801, 'gocardless', 'GCPRUEBAR23M1', 'correo', timestamptz '2026-11-20 10:00+00', 'GoCardless');
  insert into public.conta_gc_cliente (company_id, gc_id, account_id, party_id, casado_por) values (e, 'GCPRUEBAR23M1', a, s, 'correo');
  insert into public.conta_gc_enlace (company_id, gc_cliente_id, account_id, party_id, por, estado, candidatas, porque)
  values (e, 'GCPRUEBAR23M2', a, null, 'nombre', 'propuesto', array[s, q], 'Se llama parecido.');
  insert into public.customer_fiscal (party_id, account_id, legal_name, fiscal_street, fiscal_postal_code, email, phone)
  values (s, a, 'FICHA INVENTADA UNO GESTORIA', 'Calle Inventada 1', '28051', 'gestoria@inventada.es', '+34600000001');
  insert into public.conta_gestoria_cliente (party_id, account_id, crm, tipo_ficha, id_externo, ficha, huella) values (s, a, 'bitrix24', 'empresa', '99802', '{"nombre":"FICHA INVENTADA UNO GESTORIA"}', 'prueba');
  insert into public.conta_gestoria_ficha (account_id, crm, tipo_ficha, id_externo, de_empresa, party_id, ficha, huella) values (a, 'bitrix24', 'empresa', '99802', '', s, '{}', 'prueba');
  insert into public.conta_recibo (account_id, company_id, party_id, mes, clave, total_cent) values (a, e, s, '2026-11', 'recibo:' || e || ':' || s || ':2026-11', 1210);
  insert into public.conta_recibo_control (account_id, company_id, party_id, mes, estado) values (a, e, s, '2026-11', 'previsto');
  insert into public.conta_servicio (account_id, company_id, clave, nombre, forma) values (a, e, 'prueba-r23m', 'Servicio de prueba R23m', 'fijo_mes') returning id into v_serv;
  insert into public.conta_linea (account_id, company_id, party_id, servicio_id, origen, desde) values (a, e, s, v_serv, 'manual', date '2026-11-01');
  insert into public.conta_cliente_dato_cambio (account_id, company_id, party_id, campo, valor_antes, valor_nuevo, fuente, como, hecho_por_nombre)
  values (a, e, s, 'calle', null, 'Calle Inventada 1', 'Bitrix24', 'solo', 'Prueba R23m');
  -- Dos con contabilidad (no se juntan) y una con otro código de Cegid.
  insert into public.party (account_id, name, tax_id, source) values (a, 'FICHA INVENTADA DOS', v_nifs[2], 'migrated') returning id into c;
  insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source)
  values (a, e, 'pymes', '430099802', '4300', 'FICHA INVENTADA DOS', 'own', 'migrated') returning id into v_ca;
  insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source) values (a, e, v_ca, 'customer', c::text, 'principal', 'migrated');
  insert into public.party (account_id, name, source) values (a, 'FICHA INVENTADA TRES', 'crm') returning id into d;
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente) values (e, d, a, 99803);
  -- El NIF: la de la contabilidad sin él, la de la gestoría con él.
  insert into public.party (account_id, name, source) values (a, 'FICHA INVENTADA CUATRO', 'migrated') returning id into q3;
  insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source)
  values (a, e, 'pymes', '430099804', '4300', 'FICHA INVENTADA CUATRO', 'own', 'migrated') returning id into v_ca;
  insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source) values (a, e, v_ca, 'customer', q3::text, 'principal', 'migrated');
  insert into public.party (account_id, name, tax_id, source) values (a, 'FICHA INVENTADA CUATRO', v_nifs[4], 'crm') returning id into s3;
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente) values (e, s3, a, 99804);
  insert into _r23m values ('q', q::text), ('s', s::text), ('c', c::text), ('d', d::text), ('q3', q3::text), ('s3', s3::text), ('nif1', v_nifs[1]), ('nif4', v_nifs[4]),
                           ('foto0', pg_temp.r23m_foto(q, s)), ('foto3', pg_temp.r23m_foto(q3, s3)),
                           ('cambio0', (select count(*) from public.conta_cliente_dato_cambio)::text);
end $$;

-- 1 · Ver, en seco (como el administrador a1), desde la ficha de la gestoría: queda la de la contabilidad.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
insert into _r23m select 'ver', public.conta_cliente_juntar_ver((select v::uuid from _r23m where k = 'e'), (select v::uuid from _r23m where k = 's'), (select v::uuid from _r23m where k = 'q'))::text;
insert into _r23m select 'buscar', public.conta_cliente_juntar_buscar((select v::uuid from _r23m where k = 'e'), (select v::uuid from _r23m where k = 's'))::text;
reset role;
do $$
declare x_ver jsonb := (select v::jsonb from _r23m where k = 'ver'); x_bus jsonb := (select v::jsonb from _r23m where k = 'buscar');
begin
  if not (x_ver->>'puede')::boolean then raise exception 'R23m · 1: no se puede juntar: %', x_ver->>'porque'; end if;
  if x_ver->'queda'->>'id' <> (select v from _r23m where k = 'q') then raise exception 'R23m · 1: no queda la de la contabilidad: %', x_ver; end if;
  if x_ver->>'porqueQueda' not like 'tiene la contabilidad%' then raise exception 'R23m · 1: el porqué: %', x_ver->>'porqueQueda'; end if;
  if not exists (select 1 from jsonb_array_elements(x_ver->'movidos') m where m->>'tabla' = 'conta_cobro_cliente')
     or not exists (select 1 from jsonb_array_elements(x_ver->'movidos') m where m->>'tabla' = 'conta_recibo') then
    raise exception 'R23m · 1: no dice que pasan el código y el recibo: %', x_ver->'movidos';
  end if;
  if not exists (select 1 from jsonb_array_elements(x_ver->'avisos') x where x->>'que' = 'bitrix') then raise exception 'R23m · 1: falta el aviso de Bitrix24: %', x_ver->'avisos'; end if;
  if pg_temp.r23m_foto((select v::uuid from _r23m where k = 'q'), (select v::uuid from _r23m where k = 's')) <> (select v from _r23m where k = 'foto0')
     or exists (select 1 from public.conta_cliente_union where gone_party_id = (select v::uuid from _r23m where k = 's')) then
    raise exception 'R23m · 1: «ver» ha cambiado algo.';
  end if;
  if not exists (select 1 from jsonb_array_elements(x_bus) x where x->>'id' = (select v from _r23m where k = 'q') and x->>'porque' = 'Tiene el mismo NIF') then
    raise exception 'R23m · 1: la candidata por el NIF de Cegid no sale: %', x_bus;
  end if;
  raise notice 'R23m · 1: ver en seco: queda la de la contabilidad, con lo que pasa y el aviso; nada cambiado; la candidata sale. OK · %', x_ver->>'frase';
end $$;

-- 2 · Quien no es administrador ni encargado, no.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-00000000f00d', 'role', 'authenticated')::text, true);
do $$ begin
  begin
    perform public.conta_cliente_juntar((select v::uuid from _r23m where k = 'e'), (select v::uuid from _r23m where k = 's'), (select v::uuid from _r23m where k = 'q'));
    raise exception 'R23m · 2: alguien de fuera ha juntado.';
  exception when sqlstate '42501' then raise notice 'R23m · 2: sin ser administrador ni encargado, no. OK';
  end;
end $$;

-- 3 · Juntar (como a1).
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
insert into _r23m select 'junta', public.conta_cliente_juntar((select v::uuid from _r23m where k = 'e'), (select v::uuid from _r23m where k = 's'), (select v::uuid from _r23m where k = 'q'))::text;
insert into _r23m select 'datos', public.conta_clientes_datos((select v::uuid from _r23m where k = 'e'))::text;
reset role;
do $$
declare e uuid := (select v::uuid from _r23m where k = 'e'); q uuid := (select v::uuid from _r23m where k = 'q'); s uuid := (select v::uuid from _r23m where k = 's');
  j jsonb := (select v::jsonb from _r23m where k = 'junta'); f public.customer_fiscal; dd jsonb := (select v::jsonb from _r23m where k = 'datos');
begin
  if (select codigo_cliente from public.conta_cobro_cliente where company_id = e and party_id = q) is distinct from 99801
     or exists (select 1 from public.conta_cobro_cliente where party_id = s) then raise exception 'R23m · 3: el código no ha pasado.'; end if;
  if (select party_id from public.conta_gc_cliente where company_id = e and gc_id = 'GCPRUEBAR23M1') <> q then raise exception 'R23m · 3: GoCardless no ha pasado.'; end if;
  if (select candidatas from public.conta_gc_enlace where company_id = e and gc_cliente_id = 'GCPRUEBAR23M2') <> (select array_agg(x order by x) from unnest(array[q]) x) then
    raise exception 'R23m · 3: en la propuesta de GoCardless sigue la que se va.';
  end if;
  if (select clave from public.conta_recibo where party_id = q and mes = '2026-11') <> 'recibo:' || e || ':' || q || ':2026-11' then raise exception 'R23m · 3: el recibo no ha pasado con su clave.'; end if;
  if not exists (select 1 from public.conta_recibo_control where party_id = q) or not exists (select 1 from public.conta_linea where party_id = q)
     or not exists (select 1 from public.conta_cliente_dato_cambio where party_id = q and campo = 'calle') then raise exception 'R23m · 3: el control, la línea o el apunte no han pasado.'; end if;
  select * into f from public.customer_fiscal where party_id = q;
  if f.legal_name <> 'FICHA INVENTADA UNO' or f.email <> 'uno@inventada.es' or f.fiscal_street <> 'Calle Inventada 1' or f.fiscal_postal_code <> '28051' or f.phone <> '+34600000001'
     or exists (select 1 from public.customer_fiscal where party_id = s) then
    raise exception 'R23m · 3: los datos fiscales no se han juntado dato a dato (manda la que queda; lo vacío, de la que se va): %', to_jsonb(f);
  end if;
  if (select id_externo from public.conta_gestoria_cliente where party_id = q) <> '99801' or (select id_externo from public.conta_gestoria_cliente where party_id = s) <> '99802'
     or (select party_id from public.conta_gestoria_ficha where id_externo = '99802' and account_id = 'c01a0000-0000-4000-8000-00000000000a') <> s then
    raise exception 'R23m · 3: el enlace con Bitrix24 de la que se va tenía que quedarse en ella (la que queda ya tiene el suyo).';
  end if;
  if (select archived_at from public.party where id = s) is null or (select tax_id from public.party where id = q) <> (select v from _r23m where k = 'nif1') then
    raise exception 'R23m · 3: la que se va no está archivada o la que queda ha perdido su NIF.';
  end if;
  if not exists (select 1 from jsonb_array_elements(dd->'clientes') x where x->>'partyId' = q::text and (x->>'codigo')::int = 99801)
     or exists (select 1 from jsonb_array_elements(dd->'clientes') x where x->>'partyId' = s::text) then
    raise exception 'R23m · 3: «Datos de los clientes» no enseña la que queda con su código (o sigue la que se va).';
  end if;
  raise notice 'R23m · 3: juntadas, todo en la que queda; la otra archivada; la pantalla enseña la buena. OK · %', j->>'frase';
end $$;

-- 4 · Lo que no se junta.
set local role authenticated;
do $$
declare e uuid := (select v::uuid from _r23m where k = 'e'); r jsonb;
begin
  r := public.conta_cliente_juntar_ver(e, (select v::uuid from _r23m where k = 'q'), (select v::uuid from _r23m where k = 's'));
  if (r->>'puede')::boolean or r->>'porque' not like '%archivada%' then raise exception 'R23m · 4: con la archivada: %', r; end if;
  r := public.conta_cliente_juntar_ver(e, (select v::uuid from _r23m where k = 'q'), (select v::uuid from _r23m where k = 'c'));
  if (r->>'puede')::boolean or r->>'porque' not like 'Las dos fichas tienen contabilidad%' then raise exception 'R23m · 4: las dos con contabilidad: %', r; end if;
  r := public.conta_cliente_juntar_ver(e, (select v::uuid from _r23m where k = 'd'), (select v::uuid from _r23m where k = 's3'));
  if (r->>'puede')::boolean or r->>'porque' not like '%dos clientes de Cegid%' then raise exception 'R23m · 4: dos códigos: %', r; end if;
  raise notice 'R23m · 4: la archivada, las dos con contabilidad y dos códigos de Cegid no se juntan, y lo dice. OK';
end $$;
reset role;
do $$
declare e uuid := (select v::uuid from _r23m where k = 'e'); r jsonb;
begin
  -- Un recibo ya mandado a cobrar: en una copia de la que se va, dentro de un bloque que se deshace.
  update public.conta_recibo set estado = 'enviado' where party_id = (select v::uuid from _r23m where k = 's3');
  if not found then
    insert into public.conta_recibo (account_id, company_id, party_id, mes, clave, total_cent, estado)
    values ('c01a0000-0000-4000-8000-00000000000a', e, (select v::uuid from _r23m where k = 's3'), '2026-10', 'recibo:' || e || ':' || (select v from _r23m where k = 's3') || ':2026-10', 100, 'enviado');
  end if;
  r := public.conta_cliente_juntar_ver(e, (select v::uuid from _r23m where k = 's3'), (select v::uuid from _r23m where k = 'q3'));
  if (r->>'puede')::boolean or r->>'porque' not like '%ya mandado a cobrar%' then raise exception 'R23m · 4: un recibo mandado: %', r; end if;
  delete from public.conta_recibo where party_id = (select v::uuid from _r23m where k = 's3');
  raise notice 'R23m · 4: con un recibo ya mandado a cobrar, no. OK';
end $$;

-- 5 · Deshacer: si algo de lo movido ha cambiado después, no (no se pisa); si no, todo como en el paso 0.
do $$
declare r jsonb; u uuid := ((select v::jsonb from _r23m where k = 'junta')->>'union')::uuid;
begin
  update public.conta_linea set hasta = date '2026-12-01' where party_id = (select v::uuid from _r23m where k = 'q');
  begin
    r := public._conta_cliente_juntar_deshacer(u, 'Prueba R23m');
    raise exception 'R23m · 5: ha deshecho encima de un cambio posterior.';
  exception when sqlstate 'P0001' then
    if sqlerrm not like '%líneas de cuota%' then raise; end if;
  end;
  update public.conta_linea set hasta = null where party_id = (select v::uuid from _r23m where k = 'q');
  raise notice 'R23m · 5: con una línea cambiada después, no se deshace y dice qué. OK';
end $$;
set local role authenticated;
insert into _r23m select 'deshecho', public.conta_cliente_juntar_deshacer(((select v::jsonb from _r23m where k = 'junta')->>'union')::uuid)::text;
reset role;
do $$
declare q uuid := (select v::uuid from _r23m where k = 'q'); s uuid := (select v::uuid from _r23m where k = 's');
begin
  if pg_temp.r23m_foto(q, s) <> (select v from _r23m where k = 'foto0') then
    raise exception 'R23m · 5: después de deshacer no está como antes: % / %', pg_temp.r23m_foto(q, s), (select v from _r23m where k = 'foto0');
  end if;
  if (select deshecho_at from public.conta_cliente_union where id = ((select v::jsonb from _r23m where k = 'junta')->>'union')::uuid) is null then
    raise exception 'R23m · 5: la junta no dice que está deshecha.';
  end if;
  raise notice 'R23m · 5: deshecho, fila a fila como estaba. OK · %', (select v::jsonb->>'frase' from _r23m where k = 'deshecho');
end $$;

-- 6 · El NIF pasa cuando la que queda no tiene, con su apunte; y vuelve al deshacer.
set local role authenticated;
insert into _r23m select 'junta3', public.conta_cliente_juntar((select v::uuid from _r23m where k = 'e'), (select v::uuid from _r23m where k = 's3'), (select v::uuid from _r23m where k = 'q3'))::text;
reset role;
do $$
declare q3 uuid := (select v::uuid from _r23m where k = 'q3'); s3 uuid := (select v::uuid from _r23m where k = 's3'); u uuid := ((select v::jsonb from _r23m where k = 'junta3')->>'union')::uuid;
begin
  if (select tax_id from public.party where id = q3) <> (select v from _r23m where k = 'nif4') or (select tax_id from public.party where id = s3) is not null then
    raise exception 'R23m · 6: el NIF no ha pasado a la que queda.';
  end if;
  if not exists (select 1 from public.conta_cliente_dato_cambio where party_id = q3 and campo = 'nif' and valor_nuevo = (select v from _r23m where k = 'nif4') and lote = u) then
    raise exception 'R23m · 6: el NIF no está apuntado.';
  end if;
end $$;
set local role authenticated;
select public.conta_cliente_juntar_deshacer(((select v::jsonb from _r23m where k = 'junta3')->>'union')::uuid);
reset role;
do $$ begin
  if pg_temp.r23m_foto((select v::uuid from _r23m where k = 'q3'), (select v::uuid from _r23m where k = 's3')) <> (select v from _r23m where k = 'foto3')
     or (select count(*) from public.conta_cliente_dato_cambio)::text <> (select v from _r23m where k = 'cambio0') then
    raise exception 'R23m · 6: al deshacer, el NIF o su apunte no vuelven como estaban.';
  end if;
  raise notice 'R23m · 6: el NIF pasa con su apunte y vuelve al deshacer. OK';
end $$;

-- 7 · La vuelta atrás de la 2200.
select public._conta_cliente_juntar((select v::uuid from _r23m where k = 'e'), (select v::uuid from _r23m where k = 'q'), (select v::uuid from _r23m where k = 's'), 'prueba', 'Prueba R23m', false);
savepoint con_junta;
\set ON_ERROR_STOP 0
\i supabase/vuelta-atras/20261130T2200_r23m_juntar_fichas_de_cliente.down.sql
\set down_fallo :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint con_junta;
\if :down_fallo
\echo 'R23m · 7: con una junta sin deshacer, la vuelta atrás de la 2200 para. OK'
\else
do $$ begin raise exception 'R23m · 7: la vuelta atrás de la 2200 ha seguido con una junta sin deshacer.'; end $$;
\endif
select public._conta_cliente_juntar_deshacer(id, 'Prueba R23m') from public.conta_cliente_union where deshecho_at is null;
\i supabase/vuelta-atras/20261130T2200_r23m_juntar_fichas_de_cliente.down.sql
do $$ begin
  if to_regclass('public.conta_cliente_union') is not null or to_regprocedure('public.conta_cliente_juntar(uuid,uuid,uuid)') is not null then
    raise exception 'R23m · 7: la vuelta atrás de la 2200 ha dejado algo.';
  end if;
  raise notice 'R23m · 7: con todas deshechas, la vuelta atrás de la 2200 lo quita todo. OK';
end $$;

rollback;
