-- supabase/staging/sql/20261219_crmorg5b_repetidos_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba del CRMORG5 B (20261219T2230_crmorg5b_fundir y, en caliente,
-- 20261219T2231_crmorg5b_casar_unir_en_caliente y 20261219T2232_crmorg5b_separar). Todo en una transacción con ROLLBACK. Nombra
-- lo que añade y cambia: public._conta_crm_persona_fundir(uuid, uuid, uuid), public.conta_crm_persona_unir(uuid, uuid, text),
-- public.conta_crm_persona_separar(uuid, uuid), public.conta_crm_reparto_casar(uuid, text, uuid),
-- public.conta_crm_reparto_unir_usuarios(uuid, uuid, uuid), public.conta_crm_persona_deshacer_baja(uuid, uuid).
--
-- Cuenta A de la semilla C01 (administradora a1, empleadas a6 y a7). Datos inventados.
--   1 · «Es este usuario» con dos fichas: la de Bitrix24 se funde en la del usuario (Bitrix24, áreas, jefatura) y queda
--       de baja. Ya no queda una ficha vacía en su departamento.
--   2 · «Unir usuarios»: la ficha del que se une pasa a la del bueno y queda de baja; el recuento lo dice.
--   3 · Una ficha suelta (sin usuario) se une con su persona: clientes y tareas apartadas pasan.
--   4 · Nunca se tocan usuarios: user_profiles, igual antes y después.
--   5 · Seguridad: anon no llama a nada; fundir no es pública; una empleada no une.
--   6 · (revisión del #1431) Unir usuarios con dos Bitrix24 distintos no falla ni funde; el suplente cruzado queda a null;
--       deshacer_baja de una ficha fundida se niega («usa Separar»); separar devuelve todo, comprobado id a id; la guarda
--       de user_id distinto solo la salta «Unir usuarios».

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CRMORG5B: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public._conta_crm_persona_fundir(uuid, uuid, uuid)') is null then raise exception 'PRUEBA CRMORG5B · 0: falta la 2230 delante.'; end if;
  if to_regprocedure('public.conta_crm_persona_separar(uuid, uuid)') is null then raise exception 'PRUEBA CRMORG5B · 0: falta la 2232 delante.'; end if;
end $$;

create temporary table og5b (k text primary key, ref uuid, txt text) on commit drop;
grant all on og5b to authenticated, anon, service_role;

do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; pb uuid; pu uuid; p7 uuid; ps uuid; d uuid; c1 uuid;
begin
  insert into og5b (k, txt) select 'perfiles', md5(string_agg(to_jsonb(p)::text, ',' order by p.id)) from public.user_profiles p where p.account_id = a;
  insert into public.conta_crm_bitrix_usuario (account_id, bitrix_id, nombre, activo, tipo) values (a, 'bx81', 'Ana Repetida', true, 'employee'),
    (a, 'bx82', 'Bitrix Dos Inventado', true, 'employee'), (a, 'bx83', 'Bitrix Tres Inventado', true, 'employee');
  insert into public.conta_crm_persona (account_id, bitrix_id, nombre, cargo) values (a, 'bx81', 'Ana Repetida', 'Directora inventada') returning id into pb;
  insert into public.conta_crm_persona (account_id, user_id) values (a, 'c01a0000-0000-4000-8000-0000000000a6') returning id into pu;
  insert into public.conta_crm_persona (account_id, user_id, nombre) values (a, 'c01a0000-0000-4000-8000-0000000000a7', 'Elena Repetida') returning id into p7;
  insert into public.conta_crm_persona (account_id, nombre) values (a, 'Ficha Suelta Inventada') returning id into ps;
  insert into public.conta_crm_departamento (account_id, nombre, area, responsable_id) values (a, 'Dirección inventada', 'general', pb) returning id into d;
  update public.conta_crm_persona set departamento_id = d where id = pb;
  insert into public.conta_crm_persona_area (account_id, persona_id, area, papel, capacidad) values
    (a, pb, 'general', 'miembro', 40), (a, p7, 'fiscal', 'miembro', 90), (a, ps, 'renta', 'apoyo', null);
  insert into public.party (account_id, name, tax_id, source) values (a, 'Cliente Prueba Repetidos SL', public.party_nif('B00000060'), 'manual') returning id into c1;
  insert into public.conta_crm_cliente_responsable (account_id, party_id, area, persona_id, estado, origen, aceptada_at)
    values (a, c1, 'renta', ps, 'propuesta', 'sumied', now()), (a, c1, 'fiscal', ps, 'propuesta', 'sumied', now());
  -- (el MISMO cliente en dos áreas: son dos filas y UN cliente; todas las frases cuentan clientes distintos)
  insert into public.conta_crm_tarea (account_id, titulo, area, para_persona_id) values (a, 'Tarea de prueba apartada para la suelta', 'renta', ps);
  insert into og5b (k, ref) values ('pb', pb), ('pu', pu), ('p7', p7), ('ps', ps), ('d', d);
end $$;

select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;

-- ── 1 · «Es este usuario» con dos fichas ─────────────────────────────────────────────────────────────────────────
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; j jsonb; pb public.conta_crm_persona; pu public.conta_crm_persona;
begin
  j := public.conta_crm_reparto_casar(a, 'bx81', 'c01a0000-0000-4000-8000-0000000000a6');
  select * into pb from public.conta_crm_persona where id = (select ref from og5b where k = 'pb');
  select * into pu from public.conta_crm_persona where id = (select ref from og5b where k = 'pu');
  if pb.baja_at is null or (pb.baja_traspaso ->> 'fundida_en')::uuid is distinct from pu.id then
    raise exception 'PRUEBA CRMORG5B · 1a: la ficha de Bitrix24 queda de baja, fundida en la del usuario. Sale %', to_jsonb(pb);
  end if;
  if pu.bitrix_id is distinct from 'bx81' or pu.cargo is distinct from 'Directora inventada' or pu.nombre is distinct from 'Ana Repetida' then
    raise exception 'PRUEBA CRMORG5B · 1b: la del usuario se lleva Bitrix24 y los datos que le faltaban. Sale %', to_jsonb(pu);
  end if;
  if (select responsable_id from public.conta_crm_departamento where id = (select ref from og5b where k = 'd')) is distinct from pu.id then
    raise exception 'PRUEBA CRMORG5B · 1c: dirige su equipo';
  end if;
  if not exists (select 1 from public.conta_crm_persona_area where persona_id = pu.id and area = 'general' and capacidad = 40)
     or exists (select 1 from public.conta_crm_persona_area where persona_id = pb.id) then
    raise exception 'PRUEBA CRMORG5B · 1d: sus áreas pasan';
  end if;
  -- Ya no sale en el organigrama: ninguna ficha vacía en «Dirección».
  if exists (select 1 from jsonb_array_elements(public.conta_crm_organigrama(a) -> 'personas') x where (x ->> 'id')::uuid = pb.id) then
    raise exception 'PRUEBA CRMORG5B · 1e: la fundida no sale en el organigrama';
  end if;
end $$;

-- ── 6a · «Unir usuarios» con dos Bitrix24 distintos: no falla, no funde y lo dice ──────────────────────�
reset role;
update public.conta_crm_persona set bitrix_id = 'bx82' where id = (select ref from og5b where k = 'p7');
update public.conta_crm_persona set bitrix_id = 'bx83' where id = (select ref from og5b where k = 'pu');
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; j jsonb;
begin
  begin
    j := public.conta_crm_reparto_unir_usuarios(a, 'c01a0000-0000-4000-8000-0000000000a7', 'c01a0000-0000-4000-8000-0000000000a6');
    if j ->> 'frase' not like '%no se funden: tienen un usuario de Bitrix24 distinto.' then raise exception 'PRUEBA CRMORG5B · 6a1: la frase lo dice. Sale %', j; end if;
    if (select baja_at from public.conta_crm_persona where id = (select ref from og5b where k = 'p7')) is not null then
      raise exception 'PRUEBA CRMORG5B · 6a2: las fichas no se funden';
    end if;
    raise exception 'FIN' using errcode = 'P0099';
  exception when sqlstate 'P0099' then null; end;
end $$;
reset role;
update public.conta_crm_persona set bitrix_id = null where id in (select ref from og5b where k in ('p7', 'pu'));
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;

-- ── 2 · «Unir usuarios»: a7 en a6 ────────────────────────────────────────────────────────────────────────────────
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; j jsonb; p7 public.conta_crm_persona;
begin
  j := public.conta_crm_reparto_unir_usuarios(a, 'c01a0000-0000-4000-8000-0000000000a7', 'c01a0000-0000-4000-8000-0000000000a6');
  select * into p7 from public.conta_crm_persona where id = (select ref from og5b where k = 'p7');
  if p7.baja_at is null or p7.user_id is distinct from 'c01a0000-0000-4000-8000-0000000000a7' then
    raise exception 'PRUEBA CRMORG5B · 2a: la ficha del unido, de baja y con su usuario intacto. Sale %', to_jsonb(p7);
  end if;
  if not exists (select 1 from public.conta_crm_persona_area where persona_id = (select ref from og5b where k = 'pu') and area = 'fiscal') then
    raise exception 'PRUEBA CRMORG5B · 2b: Fiscal pasa al bueno';
  end if;
  if (j -> 'ficha' ->> 'areas')::int is distinct from 1 or j ->> 'frase' not like '%Su ficha del equipo (áreas y equipo) pasa también.' then
    raise exception 'PRUEBA CRMORG5B · 2c: el recuento y la frase lo dicen. Sale %', j;
  end if;
end $$;

-- ── 6· · conta_crm_montar_datos (cambia en caliente): un cliente en dos áreas es UN cliente; «llevaba» lo cuenta en cada área ─────�
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; ps uuid := (select ref from og5b where k = 'ps'); x jsonb;
begin
  select e into x from jsonb_array_elements(public.conta_crm_montar_datos(a) -> 'personas') e where (e ->> 'persona_id')::uuid = ps;
  if x is null then raise exception 'PRUEBA CRMORG5B · 6p: la ficha suelta sale en los datos del asistente'; end if;
  if (x ->> 'clientes')::int is distinct from 1 or (x -> 'llevaba' ->> 'renta')::int is distinct from 1 or (x -> 'llevaba' ->> 'fiscal')::int is distinct from 1 then
    raise exception 'PRUEBA CRMORG5B · 6q: un cliente en dos áreas: clientes 1 y llevaba 1 en cada área. Sale %', x;
  end if;
end $$;

-- Antes de unir la suelta: la foto de lo suyo y de la persona (para comprobar el separar id a id), y el suplente cruzado.
reset role;
update public.conta_crm_persona set suplente_id = (select ref from og5b where k = 'ps') where id = (select ref from og5b where k = 'pu');
insert into og5b (k, txt)
select 'foto_ps', (select coalesce(string_agg(x, ',' order by x), '') from (
    select 'cli:' || id::text as x from public.conta_crm_cliente_responsable where persona_id = (select ref from og5b where k = 'ps')
    union all select 'tar:' || id::text from public.conta_crm_tarea where para_persona_id = (select ref from og5b where k = 'ps')
    union all select 'area:' || area || ':' || papel from public.conta_crm_persona_area where persona_id = (select ref from og5b where k = 'ps')) z);
insert into og5b (k, txt)
select 'foto_pu', (select coalesce(string_agg(x, ',' order by x), '') from (
    select 'cli:' || id::text as x from public.conta_crm_cliente_responsable where persona_id = (select ref from og5b where k = 'pu')
    union all select 'tar:' || id::text from public.conta_crm_tarea where para_persona_id = (select ref from og5b where k = 'pu')
    union all select 'area:' || area || ':' || papel || ':' || coalesce(capacidad::text, '') from public.conta_crm_persona_area where persona_id = (select ref from og5b where k = 'pu')) z);
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;

-- ── 3 · Una ficha suelta con su persona ──────────────────────────────────────────────────────────────────────────
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; j jsonb; pu uuid := (select ref from og5b where k = 'pu');
begin
  j := public.conta_crm_persona_unir(a, (select ref from og5b where k = 'ps'), 'u:c01a0000-0000-4000-8000-0000000000a6');
  if j ->> 'frase' <> 'Unidas en Ana Repetida. Pasan 1 área, 1 cliente y 1 tarea apartada. Se puede separar después.' then raise exception 'PRUEBA CRMORG5B · 3a: la frase. Sale %', j; end if;
  if not exists (select 1 from public.conta_crm_cliente_responsable where account_id = a and persona_id = pu and area = 'renta')
     or not exists (select 1 from public.conta_crm_tarea where account_id = a and para_persona_id = pu) then
    raise exception 'PRUEBA CRMORG5B · 3b: el cliente y la tarea apartada pasan';
  end if;
  j := public.conta_crm_persona_unir(a, (select ref from og5b where k = 'ps'), 'u:c01a0000-0000-4000-8000-0000000000a6');
  if not (j ->> 'ya')::boolean then raise exception 'PRUEBA CRMORG5B · 3c: dos veces no hace nada. Sale %', j; end if;
  begin perform public.conta_crm_persona_unir(a, pu, 'p:' || (select ref from og5b where k = 'pb'));
    raise exception 'PRUEBA CRMORG5B · 3d: una ficha con usuario no se une así';
  exception when sqlstate '22023' then null; end;
end $$;

-- ── 6b · Suplente cruzado, deshacer_baja de una fundida y separar ───────────────────────────────�
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; ps uuid := (select ref from og5b where k = 'ps'); pu uuid := (select ref from og5b where k = 'pu'); j jsonb;
  foto_ps text; foto_pu text;
begin
  -- Suplente cruzado: la persona tenía de suplente a la suelta; al fundirse no se queda con ella.
  if (select suplente_id from public.conta_crm_persona where id = pu) is not null then
    raise exception 'PRUEBA CRMORG5B · 6b: el suplente cruzado queda a null';
  end if;
  -- Una ficha fundida no se desbaja.
  begin perform public.conta_crm_persona_deshacer_baja(a, ps);
    raise exception 'PRUEBA CRMORG5B · 6c: deshacer_baja de una fundida se niega';
  exception when sqlstate '22023' then
    if sqlerrm <> 'Esta ficha se fundió: usa Separar.' then raise exception 'PRUEBA CRMORG5B · 6c: el mensaje. Sale %', sqlerrm; end if;
  end;
  -- Separar: vuelve todo, id a id.
  j := public.conta_crm_persona_separar(a, ps);
  if (select baja_at from public.conta_crm_persona where id = ps) is not null or (select baja_traspaso from public.conta_crm_persona where id = ps) is not null then
    raise exception 'PRUEBA CRMORG5B · 6d: la ficha vuelve al equipo. Sale %', j;
  end if;
  if (j ->> 'clientes')::int is distinct from 1 or j ->> 'frase' not like '% con sus 1 cliente, %' and j ->> 'frase' not like '%vuelve al equipo con sus 1 cliente, %' then
    raise exception 'PRUEBA CRMORG5B · 6d2: un cliente en dos áreas es UN cliente al separar. Sale %', j;
  end if;
  -- Separar solo deshace la unión de una ficha suelta: la que fundió «Unir usuarios» (con usuario) y la que fundió «Es este usuario» (con Bitrix24) se niegan.
  begin perform public.conta_crm_persona_separar(a, (select ref from og5b where k = 'p7'));
    raise exception 'PRUEBA CRMORG5B · 6d3: separar una fusión de Unir usuarios se niega';
  exception when sqlstate '22023' then null; end;
  begin perform public.conta_crm_persona_separar(a, (select ref from og5b where k = 'pb'));
    raise exception 'PRUEBA CRMORG5B · 6d4: separar una fusión de Es este usuario se niega';
  exception when sqlstate '22023' then null; end;
  select coalesce(string_agg(x, ',' order by x), '') into foto_ps from (
    select 'cli:' || id::text as x from public.conta_crm_cliente_responsable where persona_id = ps
    union all select 'tar:' || id::text from public.conta_crm_tarea where para_persona_id = ps
    union all select 'area:' || area || ':' || papel from public.conta_crm_persona_area where persona_id = ps) z;
  select coalesce(string_agg(x, ',' order by x), '') into foto_pu from (
    select 'cli:' || id::text as x from public.conta_crm_cliente_responsable where persona_id = pu
    union all select 'tar:' || id::text from public.conta_crm_tarea where para_persona_id = pu
    union all select 'area:' || area || ':' || papel || ':' || coalesce(capacidad::text, '') from public.conta_crm_persona_area where persona_id = pu) z;
  if foto_ps is distinct from (select txt from og5b where k = 'foto_ps') then raise exception 'PRUEBA CRMORG5B · 6e: lo de la suelta vuelve id a id. Antes %, ahora %', (select txt from og5b where k = 'foto_ps'), foto_ps; end if;
  if foto_pu is distinct from (select txt from og5b where k = 'foto_pu') then raise exception 'PRUEBA CRMORG5B · 6f: la persona queda como estaba. Antes %, ahora %', (select txt from og5b where k = 'foto_pu'), foto_pu; end if;
  if (select suplente_id from public.conta_crm_persona where id = pu) is distinct from ps then raise exception 'PRUEBA CRMORG5B · 6g: el suplente vuelve'; end if;
  begin perform public.conta_crm_persona_separar(a, ps); raise exception 'PRUEBA CRMORG5B · 6h: separar dos veces se niega';
  exception when sqlstate '22023' then null; end;
end $$;

-- ── 6c · La guarda de user_id distinto: fundir se niega; «Unir usuarios» la salta con su ajuste local ──────�
reset role;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; p1 uuid; pu uuid := (select ref from og5b where k = 'pu');
begin
  select id into p1 from public.conta_crm_persona where account_id = a and user_id = 'c01a0000-0000-4000-8000-0000000000a1';
  if p1 is null then
    insert into public.conta_crm_persona (account_id, user_id) values (a, 'c01a0000-0000-4000-8000-0000000000a1') returning id into p1;
  end if;
  begin perform public._conta_crm_persona_fundir(a, p1, pu);
    raise exception 'PRUEBA CRMORG5B · 6i: dos user_id distintos no se funden';
  exception when sqlstate '22023' then null; end;
  begin
    perform set_config('conta_crm.unir_usuarios', 'on', true);
    perform public._conta_crm_persona_fundir(a, p1, pu);
    if (select baja_at from public.conta_crm_persona where id = p1) is null then raise exception 'PRUEBA CRMORG5B · 6j: con el ajuste de Unir usuarios sí funde'; end if;
    raise exception 'FIN' using errcode = 'P0099';
  exception when sqlstate 'P0099' then null; end;
end $$;

-- ── 6d · Montar con A, fundir A en B y deshacer el montaje: A sigue de baja y fundida; B conserva lo suyo ─────�
reset role;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; fa uuid; fb uuid;
begin
  insert into public.conta_crm_persona (account_id, nombre) values (a, 'Ficha A Inventada') returning id into fa;
  insert into public.conta_crm_persona (account_id, nombre) values (a, 'Ficha B Inventada') returning id into fb;
  insert into public.conta_crm_persona_area (account_id, persona_id, area, papel, capacidad) values (a, fb, 'contable', 'miembro', 77);
  insert into og5b values ('fa', fa), ('fb', fb);
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; fa uuid := (select ref from og5b where k = 'fa'); fb uuid := (select ref from og5b where k = 'fb');
  j jsonb; mid uuid;
begin
  j := public.conta_crm_montar(a, jsonb_build_object('areas', '["fiscal","laboral"]'::jsonb, 'bitrix', '[]'::jsonb, 'personas', jsonb_build_array(
    jsonb_build_object('clave', 'p:' || fa, 'areas', '[{"area":"fiscal","capacidad":10}]'::jsonb, 'jefe_de', '["fiscal"]'::jsonb),
    jsonb_build_object('clave', 'p:' || fb, 'areas', '[{"area":"laboral","capacidad":55}]'::jsonb, 'jefe_de', '[]'::jsonb))));
  mid := (j ->> 'id')::uuid;
  j := public.conta_crm_persona_unir(a, fa, 'p:' || fb);
  if (select baja_at from public.conta_crm_persona where id = fa) is null then raise exception 'PRUEBA CRMORG5B · 6k: A se funde en B'; end if;
  j := public.conta_crm_montar_deshacer(a, mid);
  if j ->> 'frase' not like '%Una ficha fundida se queda como está: usa «Separar» si hace falta.' or (j ->> 'fundidas')::int <> 1 then
    raise exception 'PRUEBA CRMORG5B · 6l: la frase lo dice. Sale %', j;
  end if;
  -- A sigue de baja y fundida en B, sin áreas ni jefaturas.
  if (select baja_at from public.conta_crm_persona where id = fa) is null or (select (baja_traspaso ->> 'fundida_en')::uuid from public.conta_crm_persona where id = fa) is distinct from fb
     or exists (select 1 from public.conta_crm_persona_area where persona_id = fa)
     or exists (select 1 from public.conta_crm_departamento where account_id = a and responsable_id = fa and borrado_at is null) then
    raise exception 'PRUEBA CRMORG5B · 6m: A sigue de baja y fundida, sin áreas ni jefatura';
  end if;
  -- B conserva lo suyo (lo que tenía antes del montaje: Contable con 77); lo del montaje se deshace.
  if (select string_agg(area || ':' || coalesce(capacidad::text, ''), ',' order by area) from public.conta_crm_persona_area where persona_id = fb) is distinct from 'contable:77' then
    raise exception 'PRUEBA CRMORG5B · 6n: B conserva lo suyo. Tiene %', (select string_agg(area || ':' || coalesce(capacidad::text, ''), ',' order by area) from public.conta_crm_persona_area where persona_id = fb);
  end if;
  if (select baja_at from public.conta_crm_persona where id = fb) is not null then raise exception 'PRUEBA CRMORG5B · 6o: B sigue activa'; end if;
end $$;
reset role;

-- ── 4 · Nunca se tocan usuarios ──────────────────────────────────────────────────────────────────────────────────
reset role;
do $$ begin
  if (select md5(string_agg(to_jsonb(p)::text, ',' order by p.id)) from public.user_profiles p where p.account_id = 'c01a0000-0000-4000-8000-00000000000a')
     is distinct from (select txt from og5b where k = 'perfiles') then
    raise exception 'PRUEBA CRMORG5B · 4: user_profiles ha cambiado';
  end if;
end $$;

-- ── 5 · Seguridad ────────────────────────────────────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a6', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
begin
  begin perform public.conta_crm_persona_unir(a, gen_random_uuid(), 'u:c01a0000-0000-4000-8000-0000000000a6'); raise exception 'PRUEBA CRMORG5B · 5a: una empleada no une';
  exception when sqlstate '42501' then null; end;
  begin perform public._conta_crm_persona_fundir(a, gen_random_uuid(), gen_random_uuid()); raise exception 'PRUEBA CRMORG5B · 5b: fundir no es pública';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role anon;
do $$
begin
  begin perform public.conta_crm_persona_unir('c01a0000-0000-4000-8000-00000000000a', gen_random_uuid(), 'u:x'); raise exception 'PRUEBA CRMORG5B · 5c: anon no une';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

do $$ begin raise notice 'PRUEBA CRMORG5B: todo bien.'; end $$;
rollback;
