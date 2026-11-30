-- supabase/staging/sql/20261130_r23h_datos_clientes_prueba.sql
--
-- SOLO STAGING. Prueba del R23h (20261130T0700, 0701 y 0702), que el ensayo de staging pone delante en la misma sesión.
-- Todo en una transacción con ROLLBACK: staging no cambia. Con datos INVENTADOS («Inventada», NIF de ceros) en la
-- cuenta de prueba A. Lo que se prueba:
--   1. Las piezas: la clase del NIF, comparar dos nombres, el teléfono, el correo y los municipios de un código postal
--      (INE).
--   2. conta_clientes_datos con seis clientes inventados: lo que coincide se arregla solo (el nombre sin el paréntesis,
--      la dirección partida, la ciudad por el código postal), el NIE frente al DNI lo mira QBO, la dirección de Cegid
--      cuando Bitrix24 no tiene, la sociedad con DNI lleva el CIF de Cegid, el nombre más completo de Cegid, y sin código
--      postal no se inventa nada (con lo que contesta CartoCiudad, propuesta a confirmar).
--   3. conta_clientes_datos_aplicar: con otro número no aplica nada; con el bueno escribe cada dato, lo de entre
--      paréntesis va a Observaciones y todo queda apuntado (quién, de qué fuente, el valor de antes).
--   4. conta_cliente_dato_guardar: el DNI elegido por QBO queda «bien» y manda desde entonces; un trabajador no puede.
--   5. conta_crm_guardar_clientes (cambia): a una ficha que ya existe no le pisa el nombre ni el NIF; si Bitrix24 trae
--      otro, aviso de choque (bitrix_cambiado, origen lectura), que se cierra solo al corregir la ficha.
--   6. La vuelta atrás (0702, 0701 y 0700, con datos): conta_crm_guardar_clientes vuelve a ser la de la 0551, se quitan
--      las funciones, las tablas y los catálogos, y lo escrito en las fichas se queda.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA R23h: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_clientes_datos(uuid)') is null then raise exception 'PRUEBA R23h · 0: falta la 20261130T0701 delante.'; end if;
  if (select prosrc from pg_proc where oid = to_regprocedure('public.conta_crm_guardar_clientes(uuid,text,jsonb)')) !~ '_conta_crm_choques_apuntar' then
    raise exception 'PRUEBA R23h · 0: falta la 20261130T0702 delante (la lectura sigue pisando el nombre y el NIF).';
  end if;
  if (select count(*) from public.conta_cp_municipio) < 10000 then raise exception 'PRUEBA R23h · 0: falta el catálogo de códigos postales del INE (la 0700).'; end if;
end $$;
set local statement_timeout = '120s';

-- 1 · Las piezas --------------------------------------------------------------------------------------------------------------
do $$ begin
  if public._conta_nif_clase('00000000T') <> 'dni' or public._conta_nif_clase('X0000000T') <> 'nie' or public._conta_nif_clase('B00000000') <> 'cif'
     or public._conta_nif_clase('00000000A') <> '' then raise exception 'PRUEBA R23h · 1: la clase del NIF falla.'; end if;
  if public._conta_nombre_comparar('INVENTADA PRUEBA, ANA', 'ANA INVENTADA PRUEBA') <> 'igual'
     or public._conta_nombre_comparar('EMPRESA INVENTADA SL (PERSONA INVENTADA)', 'EMPRESA INVENTADA, S.L.') <> 'igual'
     or public._conta_nombre_comparar('ANA INVENTADA', 'ANA MARIA INVENTADA PRUEBA') <> 'contiene_a'
     or public._conta_nombre_comparar('ANA INVENTADA', 'LUIS PRUEBA') <> 'distinto' then
    raise exception 'PRUEBA R23h · 1: comparar dos nombres falla.';
  end if;
  if public._conta_telefono('600 00 00 00') <> '+34600000000' or public._conta_telefono('0034 600000000') <> '+34600000000' or public._conta_telefono('+34 6000') is not null then
    raise exception 'PRUEBA R23h · 1: el teléfono falla.';
  end if;
  if not public._conta_correo_ok('ana@inventada.es') or public._conta_correo_ok('ana@gamil.com') or public._conta_correo_ok('ana inventada') then raise exception 'PRUEBA R23h · 1: el correo falla.'; end if;
  if public._conta_cp_municipios('28231') <> array['Las Rozas de Madrid'] or public._conta_cp_municipio_de('ROZAS DE MADRID (LAS)', '28231') <> 'Las Rozas de Madrid'
     or public._conta_cp_municipio_de('Hospitalet de Llobregat', '08907') <> 'L''Hospitalet de Llobregat' or cardinality(public._conta_cp_municipios('28521')) <> 1 then
    raise exception 'PRUEBA R23h · 1: los municipios de un código postal fallan (% · %).', public._conta_cp_municipios('28231'), public._conta_cp_municipio_de('Hospitalet de Llobregat', '08907');
  end if;
  if not exists (select 1 from public.conta_catalogo_fuente where tabla = 'conta_cp_municipio' and url like 'https://www.ine.es/%') then raise exception 'PRUEBA R23h · 1: el catálogo no dice su fuente.'; end if;
  raise notice 'R23h · 1: las piezas (NIF, nombres, teléfono, correo y la ciudad por el código postal del INE). OK';
end $$;

-- 2 · Seis clientes inventados ----------------------------------------------------------------------------------------------
create temp table _r23h (k text primary key, v text) on commit drop;
grant all on _r23h to authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; e uuid; p uuid; i int; x jsonb;
  fichas jsonb := jsonb_build_array(
    -- 1 · Todo coincide; el nombre lleva el administrador entre paréntesis; la dirección, en una línea.
    jsonb_build_object('nombre', 'EMPRESA INVENTADA UNO SL (PERSONA INVENTADA)', 'nif', 'B00000000', 'calle', 'Calle Inventada 1, 2º A 28231 LAS ROZAS DE MADRID', 'cp', '28231',
      'correos', jsonb_build_array('uno@inventada.es'), 'telefonos', jsonb_build_array('600 00 00 01'), 'direccionDe', 'Dirección Fiscal'),
    -- 2 · NIE en Bitrix24, DNI en Cegid.
    jsonb_build_object('nombre', 'ANA INVENTADA DOS', 'nif', 'X0000000T', 'calle', 'Calle Inventada 2, 1º B 28051 MADRID', 'cp', '28051', 'correos', jsonb_build_array('dos@inventada.es'),
      'telefonos', jsonb_build_array('600000002'), 'direccionDe', 'Dirección Fiscal'),
    -- 3 · Bitrix24 sin dirección: la de Cegid.
    jsonb_build_object('nombre', 'LUIS INVENTADO TRES', 'nif', '00000000T', 'correos', jsonb_build_array('tres@inventada.es'), 'telefonos', jsonb_build_array('600000003')),
    -- 4 · La calle sin código postal en ninguna fuente.
    jsonb_build_object('nombre', 'EVA INVENTADA CUATRO', 'calle', 'Calle Inventada 4, 3º C', 'correos', jsonb_build_array('cuatro@inventada.es'), 'telefonos', jsonb_build_array('600000004')),
    -- 5 · Una sociedad con un DNI en Bitrix24 y su CIF en Cegid.
    jsonb_build_object('nombre', 'TALLER INVENTADO CINCO SL', 'nif', '00000000T', 'calle', 'Calle Inventada 5, 08907 HOSPITALET DE LLOBREGAT', 'cp', '08907',
      'correos', jsonb_build_array('cinco@inventada.es'), 'telefonos', jsonb_build_array('600000005')),
    -- 6 · El nombre, más completo en Cegid.
    jsonb_build_object('nombre', 'MARIA INVENTADA', 'nif', '00000001R', 'calle', 'Calle Inventada 6, 28231 LAS ROZAS DE MADRID', 'cp', '28231', 'correos', jsonb_build_array('seis@inventada.es'),
      'telefonos', jsonb_build_array('600000006')));
  cegid jsonb := jsonb_build_array(
    jsonb_build_object('n', 'EMPRESA INVENTADA UNO, S.L.', 'nif', 'B00000000'),
    jsonb_build_object('n', 'ANA INVENTADA DOS', 'nif', '00000003A'),
    jsonb_build_object('n', 'INVENTADO TRES, LUIS', 'nif', '00000000T', 'dir', 'CL INVENTADA 3 4 D', 'cp', '08907', 'pob', 'HOSPITALET DE LLOBREGAT', 'pro', 'BARCELONA', 'tel', '930000003'),
    jsonb_build_object('n', 'EVA INVENTADA CUATRO', 'nif', '00000002W'),
    jsonb_build_object('n', 'TALLER INVENTADO CINCO, S.L.', 'nif', 'B00000018'),
    jsonb_build_object('n', 'INVENTADA PRUEBA, MARIA', 'nif', '00000001R'));
begin
  select id into e from public.company where account_id = a order by created_at limit 1;
  insert into _r23h values ('e', e::text);
  for i in 1..6 loop
    x := fichas->(i - 1);
    insert into public.party (account_id, name, tax_id, source, created_by_name) values (a, x->>'nombre', case when i in (1, 2, 3, 6) then public.party_nif(x->>'nif') end, 'crm', 'Prueba R23h')
    returning id into p;
    insert into public.customer_fiscal (party_id, account_id, legal_name, fiscal_street) values (p, a, x->>'nombre', x->>'calle');
    insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente) values (e, p, a, 91000 + i);
    insert into public.conta_gestoria_cliente (party_id, account_id, crm, tipo_ficha, id_externo, ficha, huella)
    values (p, a, 'bitrix24', 'empresa', (99300 + i)::text, x || jsonb_build_object('tipoFicha', 'empresa', 'idExterno', (99300 + i)::text), 'prueba');
    insert into public.conta_cegid_cliente (company_id, account_id, codigo, nombre_fiscal, nif, direccion, codigo_postal, poblacion, provincia, telefonos)
    values (e, a, 91000 + i, cegid->(i - 1)->>'n', cegid->(i - 1)->>'nif', cegid->(i - 1)->>'dir', cegid->(i - 1)->>'cp', cegid->(i - 1)->>'pob', cegid->(i - 1)->>'pro', cegid->(i - 1)->>'tel');
    insert into _r23h values ('p' || i, p::text);
  end loop;
  -- Una lectura del CRM de la cuenta, para los avisos de choque.
  if not exists (select 1 from public.conta_gestoria_lectura where account_id = a and origen = 'crm') then
    insert into public.conta_gestoria_lectura (account_id, origen, entorno, por, estado, empezada_at) values (a, 'crm', 'pruebas', 'persona', 'bien', now());
  end if;
end $$;

create function pg_temp.dato(p_k text, p_campo text) returns jsonb language sql as $f$
  select e from jsonb_array_elements((public.conta_clientes_datos((select v::uuid from _r23h where k = 'e')))->'clientes') c, jsonb_array_elements(c->'datos') e
   where c->>'partyId' = (select v from _r23h where k = p_k) and e->>'campo' = p_campo
$f$;

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$
declare d jsonb; r jsonb; n int; v_e uuid := (select v::uuid from _r23h where k = 'e');
begin
  -- 1 · Todo coincide.
  d := pg_temp.dato('p1', 'nombre');
  if d->>'estado' <> 'solo' or d->>'propuesta' <> 'EMPRESA INVENTADA UNO SL' then raise exception 'PRUEBA R23h · 2: el nombre con paréntesis sale %', d; end if;
  d := pg_temp.dato('p1', 'calle');
  if d->>'estado' <> 'solo' or d->>'propuesta' <> 'Calle Inventada 1, 2º A' or d->>'fuente' <> 'Bitrix24' then raise exception 'PRUEBA R23h · 2: la calle partida sale %', d; end if;
  d := pg_temp.dato('p1', 'ciudad');
  if d->>'estado' <> 'solo' or d->>'propuesta' <> 'Las Rozas de Madrid' then raise exception 'PRUEBA R23h · 2: la ciudad sale %', d; end if;
  if pg_temp.dato('p1', 'provincia')->>'propuesta' <> 'Madrid' or pg_temp.dato('p1', 'tipo')->>'propuesta' <> 'company' or pg_temp.dato('p1', 'nif')->>'estado' <> 'bien'
     or pg_temp.dato('p1', 'telefono')->>'propuesta' <> '+34600000001' or pg_temp.dato('p1', 'codigo_cegid')->>'estado' <> 'bien' then
    raise exception 'PRUEBA R23h · 2: provincia, tipo, NIF, teléfono o código del cliente 1 salen mal.';
  end if;
  -- 2 · NIE frente a DNI: se propone el DNI y lo mira QBO.
  d := pg_temp.dato('p2', 'nif');
  if d->>'estado' <> 'mirar' or d->>'propuesta' <> '00000003A' or d->>'porque' !~ 'NIE' then raise exception 'PRUEBA R23h · 2: el NIE frente al DNI sale %', d; end if;
  -- 3 · La dirección de Cegid.
  d := pg_temp.dato('p3', 'calle');
  if d->>'estado' <> 'solo' or d->>'fuente' <> 'Cegid' or d->>'propuesta' <> 'CL INVENTADA 3 4 D' then raise exception 'PRUEBA R23h · 2: sin dirección en Bitrix24 sale %', d; end if;
  if pg_temp.dato('p3', 'ciudad')->>'propuesta' <> 'L''Hospitalet de Llobregat' or pg_temp.dato('p3', 'cp')->>'propuesta' <> '08907'
     or pg_temp.dato('p3', 'provincia')->>'propuesta' <> 'Barcelona' then raise exception 'PRUEBA R23h · 2: la ciudad de Cegid sale %', pg_temp.dato('p3', 'ciudad'); end if;
  -- 4 · Sin código postal: nada inventado.
  d := pg_temp.dato('p4', 'cp');
  if d->>'estado' <> 'mirar' or d->>'propuesta' is not null then raise exception 'PRUEBA R23h · 2: sin código postal sale %', d; end if;
  if pg_temp.dato('p4', 'ciudad')->>'estado' <> 'mirar' then raise exception 'PRUEBA R23h · 2: sin código postal se propone una ciudad.'; end if;
  -- 5 · Una sociedad con DNI: el CIF de Cegid.
  d := pg_temp.dato('p5', 'nif');
  if d->>'estado' <> 'solo' or d->>'propuesta' <> 'B00000018' or d->>'fuente' <> 'Cegid' then raise exception 'PRUEBA R23h · 2: la sociedad con DNI sale %', d; end if;
  -- 6 · El nombre más completo es el de Cegid.
  d := pg_temp.dato('p6', 'nombre');
  if d->>'estado' <> 'solo' or d->>'fuente' <> 'Cegid' or d->>'propuesta' <> 'INVENTADA PRUEBA, MARIA' then raise exception 'PRUEBA R23h · 2: el nombre más completo sale %', d; end if;
  r := public.conta_clientes_datos(v_e)->'resumen';
  if (r->>'total')::int < 6 then raise exception 'PRUEBA R23h · 2: el resumen no cuenta los seis (%).', r; end if;
  raise notice 'R23h · 2: la comparación de las cuatro fuentes con seis clientes inventados. OK';
end $$;
reset role;

-- La dirección de Cegid cortada a 40 letras («…, Mad») no saca el trozo cortado (Julio, 30/11).
do $$ declare v_e uuid := (select v::uuid from _r23h where k = 'e');
begin
  update public.conta_cegid_cliente set direccion = 'CL INVENTADA DE LA PRUEBA 3 4 D 1F, Mad' where company_id = v_e and codigo = 91003;
  if pg_temp.dato('p3', 'calle')->>'propuesta' <> 'CL INVENTADA DE LA PRUEBA 3 4 D 1F' then raise exception 'PRUEBA R23h · 2: la dirección cortada sale %', pg_temp.dato('p3', 'calle'); end if;
  update public.conta_cegid_cliente set direccion = 'CL INVENTADA 3 4 D' where company_id = v_e and codigo = 91003;
  raise notice 'R23h · 2: la dirección de Cegid cortada a 40 letras sale sin el trozo cortado. OK';
end $$;

-- El correo: sin Bitrix24, el de Cegid; si GoCardless tiene otro, se dice. Sin los dos, el de GoCardless.
do $$ declare v_e uuid := (select v::uuid from _r23h where k = 'e'); a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; d jsonb;
begin
  update public.conta_gestoria_cliente set ficha = ficha - 'correos' where party_id = (select v::uuid from _r23h where k = 'p6');
  update public.conta_cegid_cliente set email = 'seis.cegid@inventada.es' where company_id = v_e and codigo = 91006;
  insert into public.conta_gc_cliente (company_id, gc_id, account_id, nombre, correo) values (v_e, 'GCPRUEBAR23H6', a, 'Maria Inventada', 'seis.gc@inventada.es');
  update public.conta_cobro_cliente set gc_cliente_id = 'GCPRUEBAR23H6' where company_id = v_e and party_id = (select v::uuid from _r23h where k = 'p6');
  d := pg_temp.dato('p6', 'correo');
  if d->>'propuesta' <> 'seis.cegid@inventada.es' or d->>'fuente' <> 'Cegid' or d->>'ojo' !~ 'seis.gc@inventada.es' then raise exception 'PRUEBA R23h · 2: el correo de Cegid con otro en GoCardless sale %', d; end if;
  update public.conta_cegid_cliente set email = null where company_id = v_e and codigo = 91006;
  d := pg_temp.dato('p6', 'correo');
  if d->>'propuesta' <> 'seis.gc@inventada.es' or d->>'fuente' <> 'GoCardless' or d->>'estado' <> 'solo' then raise exception 'PRUEBA R23h · 2: el correo de GoCardless sale %', d; end if;
  raise notice 'R23h · 2: el correo, de Cegid y si no de GoCardless, con la diferencia dicha. OK';
end $$;

-- CartoCiudad contesta para el cliente 4 (lo hace conta-cp-buscar): es una propuesta, no se escribe sola.
select public.conta_cliente_cp_buscado_guardar('c01a0000-0000-4000-8000-00000000000a', (select v::uuid from _r23h where k = 'p4'), 'Calle Inventada 4, 3º C', '28051', 'Madrid', 'Madrid', 'portal', '{}'::jsonb);

-- 3 y 4 · Aplicar y guardar (como el administrador a1) ----------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$
declare d jsonb; r jsonb; n int; v_e uuid := (select v::uuid from _r23h where k = 'e'); f record;
begin
  d := pg_temp.dato('p4', 'cp');
  if d->>'estado' <> 'mirar' or d->>'propuesta' <> '28051' or d->>'fuente' <> 'CartoCiudad' then raise exception 'PRUEBA R23h · 3: lo de CartoCiudad sale %', d; end if;
  n := (public.conta_clientes_datos(v_e)->'resumen'->>'datosSolos')::int;
  begin
    perform public.conta_clientes_datos_aplicar(v_e, n + 1);
    raise exception 'PRUEBA R23h · 3: se aplica con otro número.';
  exception when sqlstate '40001' then null;
  end;
  r := public.conta_clientes_datos_aplicar(v_e, n);
  if (r->>'datos')::int <> n or r->>'frase' !~ '^Aplicados ' then raise exception 'PRUEBA R23h · 3: aplicar dice % (esperaba % datos).', r, n; end if;
  select cf.legal_name, cf.notes, cf.fiscal_street, cf.fiscal_postal_code, cf.fiscal_city, cf.fiscal_province, cf.entity_kind, cf.phone into f
    from public.customer_fiscal cf where cf.party_id = (select v::uuid from _r23h where k = 'p1');
  if f.legal_name <> 'EMPRESA INVENTADA UNO SL' or f.notes <> 'PERSONA INVENTADA' or f.fiscal_street <> 'Calle Inventada 1, 2º A' or f.fiscal_postal_code <> '28231'
     or f.fiscal_city <> 'Las Rozas de Madrid' or f.fiscal_province <> 'Madrid' or f.entity_kind <> 'company' or f.phone <> '+34600000001' then
    raise exception 'PRUEBA R23h · 3: la ficha 1 queda %', f;
  end if;
  if (select tax_id from public.party where id = (select v::uuid from _r23h where k = 'p5')) <> 'B00000018' then raise exception 'PRUEBA R23h · 3: el CIF de Cegid no se escribe.'; end if;
  if (select fiscal_postal_code from public.customer_fiscal where party_id = (select v::uuid from _r23h where k = 'p4')) is not null then
    raise exception 'PRUEBA R23h · 3: el código postal de CartoCiudad se escribe solo.';
  end if;
  if (select party_nif(tax_id) from public.party where id = (select v::uuid from _r23h where k = 'p2')) <> 'X0000000T' then raise exception 'PRUEBA R23h · 3: el NIE se cambia solo.'; end if;
  if not exists (select 1 from public.conta_cliente_dato_cambio where party_id = (select v::uuid from _r23h where k = 'p1') and campo = 'nombre' and como = 'solo'
                   and valor_antes = 'EMPRESA INVENTADA UNO SL (PERSONA INVENTADA)' and valor_nuevo = 'EMPRESA INVENTADA UNO SL' and fuente = 'Bitrix24 y Cegid' and hecho_por is not null) then
    raise exception 'PRUEBA R23h · 3: el cambio del nombre no queda apuntado.';
  end if;
  if pg_temp.dato('p1', 'nombre')->>'estado' <> 'bien' or pg_temp.dato('p3', 'calle')->>'estado' <> 'bien' then raise exception 'PRUEBA R23h · 3: después de aplicar no está bien.'; end if;
  -- 4 · QBO elige el DNI del cliente 2: queda bien y manda.
  r := public.conta_cliente_dato_guardar(v_e, (select v::uuid from _r23h where k = 'p2'), 'nif', '00000003A', 'Cegid');
  d := pg_temp.dato('p2', 'nif');
  if d->>'estado' <> 'bien' or d->>'fuente' <> 'QBO' or r->>'frase' !~ 'antes decía «X0000000T»' then raise exception 'PRUEBA R23h · 4: el DNI elegido sale % (%).', d, r; end if;
  if not exists (select 1 from public.conta_cliente_dato_cambio where party_id = (select v::uuid from _r23h where k = 'p2') and campo = 'nif' and como = 'elegido' and valor_antes = 'X0000000T') then
    raise exception 'PRUEBA R23h · 4: lo elegido no queda apuntado.';
  end if;
  begin
    perform public.conta_cliente_dato_guardar(v_e, (select v::uuid from _r23h where k = 'p4'), 'cp', '2805');
    raise exception 'PRUEBA R23h · 4: se guarda un código postal de cuatro cifras.';
  exception when sqlstate '22023' then null;
  end;
  r := public.conta_cliente_dato_guardar(v_e, (select v::uuid from _r23h where k = 'p4'), 'cp', '28051', 'CartoCiudad');
  if pg_temp.dato('p4', 'cp')->>'estado' <> 'bien' or pg_temp.dato('p4', 'ciudad')->>'propuesta' <> 'Madrid' then raise exception 'PRUEBA R23h · 4: con el código postal confirmado no sale la ciudad.'; end if;
  raise notice 'R23h · 3 y 4: aplicar lo que se arregla solo (con su apunte; nada de lo que hay que mirar) y lo que elige QBO. OK';
end $$;
reset role;

-- Un trabajador no cambia los datos.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a7', 'role', 'authenticated')::text, true);
do $$ begin
  perform public.conta_cliente_dato_guardar((select v::uuid from _r23h where k = 'e'), (select v::uuid from _r23h where k = 'p4'), 'telefono', '600000009');
  raise exception 'PRUEBA R23h · 4: un trabajador cambia un dato.';
exception when sqlstate '42501' then raise notice 'R23h · 4: un trabajador no cambia los datos. OK';
end $$;
reset role;

-- 5 · La lectura de cada noche ya no pisa el nombre ni el NIF -----------------------------------------------------------------
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; r jsonb; p uuid := (select v::uuid from _r23h where k = 'p1'); v_n int;
begin
  r := public.conta_crm_guardar_clientes(a, 'bitrix24', jsonb_build_array(jsonb_build_object('clave', 'ficha:empresa:99301', 'nif', 'B00000018', 'situacion', 'activo',
    'principal', jsonb_build_object('tipoFicha', 'empresa', 'idExterno', '99301', 'nombre', 'OTRA EMPRESA INVENTADA SL', 'nif', 'B00000018', 'situacion', 'activo', 'servicios', '[]'::jsonb),
    'fichas', jsonb_build_array(jsonb_build_object('tipoFicha', 'empresa', 'idExterno', '99301', 'nombre', 'OTRA EMPRESA INVENTADA SL', 'situacion', 'activo')))));
  if (r->>'cambiados')::int <> 1 then raise exception 'PRUEBA R23h · 5: la lectura dice %', r; end if;
  if (select name from public.party where id = p) <> 'EMPRESA INVENTADA UNO SL (PERSONA INVENTADA)' or (select tax_id from public.party where id = p) <> 'B00000000'
     or (select legal_name from public.customer_fiscal where party_id = p) <> 'EMPRESA INVENTADA UNO SL' then
    raise exception 'PRUEBA R23h · 5: la lectura pisa el nombre o el NIF de la ficha.';
  end if;
  select count(*) into v_n from public.conta_gestoria_diferencia where party_id = p and tipo = 'bitrix_cambiado' and vigente and datos->>'origen' = 'lectura';
  if v_n <> 2 then raise exception 'PRUEBA R23h · 5: salen % avisos de choque (esperaba 2: nombre fiscal y NIF).', v_n; end if;
end $$;
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$ declare p uuid := (select v::uuid from _r23h where k = 'p1');
begin
  -- Se corrige el nombre en la ficha: su aviso se cierra solo; el del NIF sigue.
  perform public.conta_cliente_dato_guardar((select v::uuid from _r23h where k = 'e'), p, 'nombre', 'Otra Empresa Inventada, S.L.');
  if exists (select 1 from public.conta_gestoria_diferencia where party_id = p and tipo = 'bitrix_cambiado' and vigente and datos->>'campo' = 'Nombre fiscal') then
    raise exception 'PRUEBA R23h · 5: el aviso del nombre no se cierra al corregir la ficha.';
  end if;
  if not exists (select 1 from public.conta_gestoria_diferencia where party_id = p and tipo = 'bitrix_cambiado' and vigente and datos->>'campo' = 'NIF') then
    raise exception 'PRUEBA R23h · 5: se cierra también el aviso del NIF.';
  end if;
  raise notice 'R23h · 5: la lectura no pisa el nombre ni el NIF; el choque sale como aviso y se cierra al corregir la ficha. OK';
end $$;
reset role;

-- 6 · La vuelta atrás, con datos.
\i supabase/vuelta-atras/20261130T0702_r23h_guardar_clientes_sin_pisar.down.sql
\i supabase/vuelta-atras/20261130T0701_r23h_datos_clientes.down.sql
\i supabase/vuelta-atras/20261130T0700_r23h_cp_municipio_ine.down.sql
do $$ begin
  if (select prosrc from pg_proc where oid = to_regprocedure('public.conta_crm_guardar_clientes(uuid,text,jsonb)')) ~ '_conta_crm_choques_apuntar'
     or (select prosrc from pg_proc where oid = to_regprocedure('public.conta_crm_guardar_clientes(uuid,text,jsonb)')) !~ 'v_nueva_fiscal' then
    raise exception 'PRUEBA R23h · 6: la vuelta atrás no deja conta_crm_guardar_clientes como la de la 0551.';
  end if;
  if to_regprocedure('public.conta_clientes_datos(uuid)') is not null or to_regclass('public.conta_cp_municipio') is not null or to_regclass('public.conta_cliente_cp_buscado') is not null
     or exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_cegid_cliente' and column_name = 'codigo_postal') then
    raise exception 'PRUEBA R23h · 6: la vuelta atrás deja funciones, catálogos o columnas.';
  end if;
  if (select fiscal_city from public.customer_fiscal where party_id = (select v::uuid from _r23h where k = 'p1')) <> 'Las Rozas de Madrid' then
    raise exception 'PRUEBA R23h · 6: la vuelta atrás quita lo escrito en la ficha.';
  end if;
  if to_regclass('public.conta_cliente_dato_cambio') is not null then raise exception 'PRUEBA R23h · 6: la vuelta atrás deja la tabla del apunte.'; end if;
  raise notice 'R23h · 6: la vuelta atrás deja conta_crm_guardar_clientes como la de la 0551 y quita lo nuevo; lo escrito en las fichas se queda. OK';
end $$;

rollback;
