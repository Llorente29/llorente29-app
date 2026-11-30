-- supabase/staging/sql/20261130_r23f_direccion_prueba.sql
--
-- SOLO STAGING. Prueba del R23f (20261130T0550 y 0551), que el ensayo de staging pone delante en la misma sesión.
-- Todo en una transacción con ROLLBACK: staging no cambia. Con datos INVENTADOS (calles «Inventada») en la cuenta de
-- prueba A. Lo que se prueba:
--   1. conta_direccion_partir: una dirección con todas sus partes, sin población (solo el código postal), sin código
--      postal, con la ciudad delante del código postal (con dudas), con «MADRID, MADRID» y con «(LAS)».
--   2. conta_crm_guardar_clientes (cambia): la ficha NUEVA toma la dirección del CRM cada parte en su campo (del texto
--      de «Dirección Fiscal» y de los campos sueltos de «Dirección»); a la que YA EXISTE no le pisa la dirección
--      (Julio, 30/11: la ficha de Sumied es la dueña de sus datos fiscales).
--   3. La propuesta, al leer: por otros clientes con el mismo código postal y por otra dirección del CRM con el mismo
--      código postal; sin código postal, ninguna.
--   7. El nombre fiscal sin el administrador ni «SOLO LABORAL», que van a la nota interna de la ficha nueva.
--   4. conta_cliente_ciudad_confirmar, como el administrador a1: «Sí, es Madrid» y una ciudad escrita; un trabajador
--      no la pone.
--   5. conta_direccion_en_bitrix: por código de cliente, la dirección del CRM campo a campo y la propuesta.
--   6. La vuelta atrás (0551 y 0550, con clientes y ciudades puestas): conta_crm_guardar_clientes vuelve a ser la de
--      antes byte a byte, se quitan las funciones y las columnas, y las ciudades puestas se quedan.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA R23f: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public._conta_cliente_direccion(uuid,jsonb)') is null then raise exception 'PRUEBA R23f · 0: falta la 20261130T0550 delante.'; end if;
  if (select prosrc from pg_proc where oid = to_regprocedure('public.conta_crm_guardar_clientes(uuid,text,jsonb)')) !~ 'v_nueva_fiscal' then
    raise exception 'PRUEBA R23f · 0: falta la 20261130T0551 delante (conta_crm_guardar_clientes sigue pisando la dirección).';
  end if;
end $$;
set local statement_timeout = '120s';

-- 1 · Partir el texto ------------------------------------------------------------------------------------------------------
do $$
declare r jsonb;
begin
  r := public.conta_direccion_partir('Calle Inventada 1 Planta 2 Pta. B 39002 SANTANDER (CANTABRIA)', null);
  if r->>'calle' <> 'Calle Inventada 1 Planta 2 Pta. B' or r->>'cp' <> '39002' or r->>'ciudad' <> 'SANTANDER' or r->>'provincia' <> 'CANTABRIA' then
    raise exception 'PRUEBA R23f · 1: con todas sus partes sale %', r;
  end if;
  r := public.conta_direccion_partir('Calle Inventada 2, CP28770', null);
  if r->>'calle' <> 'Calle Inventada 2' or r->>'cp' <> '28770' or r->>'ciudad' is not null then raise exception 'PRUEBA R23f · 1: sin población sale %', r; end if;
  r := public.conta_direccion_partir('Calle Inventada 3, piso 1', null);
  if r->>'calle' <> 'Calle Inventada 3, piso 1' or r->>'cp' is not null or r->>'ciudad' is not null then raise exception 'PRUEBA R23f · 1: sin código postal sale %', r; end if;
  r := public.conta_direccion_partir('Calle Inventada 4, 3º B, GETAFE. CP 28904', '28904');
  if r->>'ciudad' is not null or r->>'ciudad_dudosa' <> 'GETAFE' then raise exception 'PRUEBA R23f · 1: con la ciudad delante sale %', r; end if;
  r := public.conta_direccion_partir('Calle Inventada 5 2 A 28038 MADRID, MADRID', null);
  if r->>'ciudad' <> 'MADRID' or r->>'provincia' <> 'MADRID' or r->>'calle' <> 'Calle Inventada 5 2 A' then raise exception 'PRUEBA R23f · 1: «MADRID, MADRID» sale %', r; end if;
  r := public.conta_direccion_partir('Calle Inventada 6, 1 C 28231 ROZAS DE MADRID (LAS)', null);
  if r->>'ciudad' <> 'ROZAS DE MADRID (LAS)' or r->>'provincia' is not null then raise exception 'PRUEBA R23f · 1: «(LAS)» sale %', r; end if;
  raise notice 'R23f · 1: el texto se parte cuando la ciudad va clara detrás del código postal; si no, se deja para proponer. OK';
end $$;

-- 2 a 5 · Guardar, proponer y poner la ciudad ---------------------------------------------------------------------------------
create temp table _r23f (k text primary key, v text) on commit drop;
grant all on _r23f to authenticated;
create function pg_temp.cliente(p_id text, p_ficha jsonb) returns jsonb language sql as $f$
  select jsonb_build_object('clave', 'ficha:empresa:' || p_id, 'nif', null, 'situacion', 'activo', 'motivo', null,
    'principal', jsonb_build_object('tipoFicha', 'empresa', 'idExterno', p_id, 'nombre', 'CLIENTE PRUEBA R23F ' || p_id, 'situacion', 'activo', 'servicios', '[]'::jsonb) || p_ficha,
    'fichas', jsonb_build_array(jsonb_build_object('tipoFicha', 'empresa', 'idExterno', p_id, 'nombre', 'CLIENTE PRUEBA R23F ' || p_id, 'situacion', 'activo')))
$f$;
create function pg_temp.fiscal(p_id text) returns public.customer_fiscal language sql as $f$
  select f.* from public.customer_fiscal f join public.conta_gestoria_cliente g on g.party_id = f.party_id
   where g.account_id = 'c01a0000-0000-4000-8000-00000000000a' and g.crm = 'bitrix24' and g.id_externo = p_id
$f$;

do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; r jsonb; f public.customer_fiscal; e uuid;
begin
  r := public.conta_crm_guardar_clientes(a, 'bitrix24', jsonb_build_array(
    pg_temp.cliente('99231', jsonb_build_object('calle', 'CALLE INVENTADA 7 PLANTA 1 PTA A 28051 MADRID', 'cp', '28051', 'direccionDe', 'Dirección Fiscal')),
    pg_temp.cliente('99232', jsonb_build_object('calle', 'Calle Inventada 8', 'cp', '28100', 'poblacion', 'Alcobendas', 'provincia', 'Madrid', 'direccionDe', 'Dirección')),
    pg_temp.cliente('99233', jsonb_build_object('calle', 'Calle Inventada 9, CP 28051', 'cp', '28051', 'direccionDe', 'Dirección Fiscal')),
    pg_temp.cliente('99234', jsonb_build_object('calle', 'Calle Inventada 10, CP 28770', 'cp', '28770', 'direccionDe', 'Dirección Fiscal',
                                               'ciudadDeOtra', jsonb_build_object('ciudad', 'Ciudad Inventada', 'cp', '28770', 'de', 'Dirección'))),
    pg_temp.cliente('99235', jsonb_build_object('calle', 'Calle Inventada 11, piso 2', 'direccionDe', 'Dirección Fiscal')),
    pg_temp.cliente('99236', jsonb_build_object('nombre', 'EMPRESA INVENTADA SL (PERSONA INVENTADA) SOLO LABORAL'))));
  if (r->>'nuevos')::int <> 6 or jsonb_array_length(r->'errores') <> 0 then raise exception 'PRUEBA R23f · 2: no se guardan los seis clientes (%).', r; end if;
  f := pg_temp.fiscal('99236');
  if f.legal_name <> 'EMPRESA INVENTADA SL' or f.notes <> 'PERSONA INVENTADA · SOLO LABORAL' then
    raise exception 'PRUEBA R23f · 7: el nombre fiscal queda «%» y la nota «%».', f.legal_name, f.notes;
  end if;
  f := pg_temp.fiscal('99231');
  if f.fiscal_street <> 'CALLE INVENTADA 7 PLANTA 1 PTA A' or f.fiscal_postal_code <> '28051' or f.fiscal_city <> 'MADRID' then
    raise exception 'PRUEBA R23f · 2: del texto de «Dirección Fiscal» queda % · % · %', f.fiscal_street, f.fiscal_postal_code, f.fiscal_city;
  end if;
  f := pg_temp.fiscal('99232');
  if f.fiscal_street <> 'Calle Inventada 8' or f.fiscal_city <> 'Alcobendas' or f.fiscal_province <> 'Madrid' then
    raise exception 'PRUEBA R23f · 2: de los campos sueltos queda % · % · %', f.fiscal_street, f.fiscal_city, f.fiscal_province;
  end if;
  f := pg_temp.fiscal('99233');
  if f.fiscal_city is not null or f.fiscal_street <> 'Calle Inventada 9' or f.fiscal_postal_code <> '28051' then
    raise exception 'PRUEBA R23f · 2: sin ciudad queda % · % · %', f.fiscal_street, f.fiscal_postal_code, f.fiscal_city;
  end if;
  -- La ficha ya existe: la lectura de después, con otra dirección en el CRM, no se la pisa.
  r := public.conta_crm_guardar_clientes(a, 'bitrix24', jsonb_build_array(
    pg_temp.cliente('99231', jsonb_build_object('nombre', 'OTRO NOMBRE INVENTADO', 'calle', 'Otra Calle Inventada 1, 08001 BARCELONA', 'cp', '08001', 'direccionDe', 'Dirección Fiscal'))));
  f := pg_temp.fiscal('99231');
  if (r->>'cambiados')::int <> 1 or f.fiscal_street <> 'CALLE INVENTADA 7 PLANTA 1 PTA A' or f.fiscal_city <> 'MADRID' or f.legal_name <> 'CLIENTE PRUEBA R23F 99231' then
    raise exception 'PRUEBA R23f · 2: la lectura de después pisa la dirección de la ficha (% · %; %).', f.fiscal_street, f.fiscal_city, r;
  end if;
  -- 5 · Para conta_direccion_en_bitrix: los cinco con su código de cliente en la primera empresa de la cuenta.
  select id into e from public.company where account_id = a order by created_at limit 1;
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente)
  select e, g.party_id, a, 90000 + right(g.id_externo, 1)::int from public.conta_gestoria_cliente g where g.account_id = a and g.id_externo between '99231' and '99236'
  on conflict (company_id, party_id) do update set codigo_cliente = excluded.codigo_cliente;
  insert into _r23f values ('e', e::text), ('p33', (pg_temp.fiscal('99233')).party_id::text), ('p34', (pg_temp.fiscal('99234')).party_id::text), ('p35', (pg_temp.fiscal('99235')).party_id::text);
  raise notice 'R23f · 2: la ficha nueva toma la dirección del CRM cada parte en su campo; a la que ya existe no se la pisa. OK';
end $$;

-- 3 y 4 · La propuesta y poner la ciudad (como el administrador a1).
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; r jsonb; v_e uuid := (select v::uuid from _r23f where k = 'e'); x record;
begin
  r := public.conta_cliente_direccion(a, (select v::uuid from _r23f where k = 'p33'));
  if r->>'estado' <> 'propuesta' or r->'propuesta'->>'ciudad' !~* '^madrid$' or r->'propuesta'->>'porque' !~ 'con el código postal 28051 (es|son) de' then
    raise exception 'PRUEBA R23f · 3: por otros clientes con el mismo código postal, la ficha dice %', r;
  end if;
  r := public.conta_cliente_direccion(a, (select v::uuid from _r23f where k = 'p34'));
  if r->>'estado' <> 'propuesta' or r->'propuesta'->>'ciudad' <> 'Ciudad Inventada' or r->'propuesta'->>'porque' !~ '^En «Dirección» de tu CRM' then
    raise exception 'PRUEBA R23f · 3: con otra dirección del mismo código postal, la ficha dice %', r;
  end if;
  r := public.conta_cliente_direccion(a, (select v::uuid from _r23f where k = 'p35'));
  if r->>'estado' <> 'falta_cp' or r->'propuesta' <> 'null'::jsonb then raise exception 'PRUEBA R23f · 3: sin código postal, la ficha dice % (no se inventa).', r; end if;
  -- 5 · La dirección del CRM campo a campo, por código de cliente.
  select * into x from public.conta_direccion_en_bitrix(v_e) where codigo_cliente = 90001;
  if x.direccion_de <> 'Dirección Fiscal' or x.texto <> 'Otra Calle Inventada 1, 08001 BARCELONA' or x.calle <> 'Otra Calle Inventada 1' or x.cp <> '08001'
     or x.ciudad <> 'BARCELONA' or not x.partida_del_texto then
    raise exception 'PRUEBA R23f · 5: conta_direccion_en_bitrix da % · % · % · %', x.direccion_de, x.calle, x.cp, x.ciudad;
  end if;
  select * into x from public.conta_direccion_en_bitrix(v_e) where codigo_cliente = 90006;
  if x.nombre_crm <> 'EMPRESA INVENTADA SL (PERSONA INVENTADA) SOLO LABORAL' or x.nombre_fiscal <> 'EMPRESA INVENTADA SL' or x.nota <> 'PERSONA INVENTADA · SOLO LABORAL' then
    raise exception 'PRUEBA R23f · 7: conta_direccion_en_bitrix da el nombre «%» y la nota «%».', x.nombre_fiscal, x.nota;
  end if;
  select * into x from public.conta_direccion_en_bitrix(v_e) where codigo_cliente = 90003;
  if x.ciudad is not null or x.propuesta->>'ciudad' !~* '^madrid$' then raise exception 'PRUEBA R23f · 5: sin ciudad, conta_direccion_en_bitrix propone %', x.propuesta; end if;
  -- 4 · «Sí, es Madrid» y una ciudad escrita.
  r := public.conta_cliente_ciudad_confirmar(a, (select v::uuid from _r23f where k = 'p33'));
  if r->>'frase' !~* '^Guardado: CLIENTE PRUEBA R23F 99233 es de madrid \(28051\)\.' then raise exception 'PRUEBA R23f · 4: «Sí, es Madrid» dice %', r; end if;
  r := public.conta_cliente_direccion(a, (select v::uuid from _r23f where k = 'p33'));
  if r->>'estado' <> 'confirmada' or r->>'ciudad' !~* '^madrid$' or r->>'provincia' <> 'Madrid' then raise exception 'PRUEBA R23f · 4: después de confirmar, la ficha dice %', r; end if;
  begin
    perform public.conta_cliente_ciudad_confirmar(a, (select v::uuid from _r23f where k = 'p33'));
    raise exception 'PRUEBA R23f · 4: se pone la ciudad dos veces.';
  exception when sqlstate '23514' then null;
  end;
  r := public.conta_cliente_ciudad_confirmar(a, (select v::uuid from _r23f where k = 'p34'), 'Colmenar Inventado');
  if (public.conta_cliente_direccion(a, (select v::uuid from _r23f where k = 'p34')))->>'ciudad' <> 'Colmenar Inventado' then raise exception 'PRUEBA R23f · 4: la ciudad escrita no se guarda (%).', r; end if;
  raise notice 'R23f · 3, 4 y 5: la propuesta al leer (sin código postal, ninguna), «Sí, es Madrid», la ciudad escrita y la dirección del CRM campo a campo. OK';
end $$;
reset role;

-- Un trabajador no pone la ciudad.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a7', 'role', 'authenticated')::text, true);
do $$
begin
  perform public.conta_cliente_ciudad_confirmar('c01a0000-0000-4000-8000-00000000000a', (select v::uuid from _r23f where k = 'p35'), 'Ciudad Inventada');
  raise exception 'PRUEBA R23f · 4: un trabajador pone la ciudad.';
exception when sqlstate '42501' then raise notice 'R23f · 4: un trabajador no pone la ciudad. OK';
end $$;
reset role;

-- 6 · La vuelta atrás, con datos.
\i supabase/vuelta-atras/20261130T0551_r23f_guardar_clientes_direccion.down.sql
\i supabase/vuelta-atras/20261130T0550_r23f_direccion_por_partes.down.sql
do $$ begin
  if md5((select prosrc from pg_proc where oid = to_regprocedure('public.conta_crm_guardar_clientes(uuid,text,jsonb)'))) <> 'ffa0ddbba011eba577937b18a834913c' then
    raise exception 'PRUEBA R23f · 6: la vuelta atrás no deja conta_crm_guardar_clientes como estaba.';
  end if;
  if to_regprocedure('public.conta_direccion_en_bitrix(uuid)') is not null or to_regclass('public.conta_provincia_cp') is not null
     or exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'customer_fiscal' and column_name like 'ciudad_confirmada%') then
    raise exception 'PRUEBA R23f · 6: la vuelta atrás deja funciones, el catálogo o las columnas.';
  end if;
  if (select fiscal_city from pg_temp.fiscal('99233')) !~* '^madrid$' then raise exception 'PRUEBA R23f · 6: la vuelta atrás quita la ciudad puesta.'; end if;
  raise notice 'R23f · 6: la vuelta atrás deja conta_crm_guardar_clientes como estaba y quita lo nuevo; las ciudades puestas se quedan. OK';
end $$;

rollback;
