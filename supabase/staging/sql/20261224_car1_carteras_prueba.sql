-- supabase/staging/sql/20261224_car1_carteras_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba del CAR1 (20261224T0300_f69uny_car1_carteras y
-- 20261224T0301_f69uny_car1_carteras_enlace), que van delante en la misma sesión. Todo en una transacción con ROLLBACK.
-- Nombra lo que cambia: public.conta_crm_persona (dos disparadores), public.conta_crm_cliente_responsable_proponer(uuid),
-- public._conta_crm_persona_fundir(uuid, uuid, uuid), public.conta_crm_persona_separar(uuid, uuid) y
-- public._conta_crm_bch_t_cliente_responsable() (en silencio no reparte la cola: punto 1f).
--
-- Cuenta A de la semilla C01 (administradora a1, empleadas a6, a7 y a8) y la B (b1). Gente y clientes inventados.
--   1 · Titular con usuario: sus clientes, vigentes con la cartera, y el general también.
--   2 · Titular sin usuario: a la espera, y la vigente anterior sigue.
--   3 · Al tener usuario: pasan a vigentes, sin avisos, correos ni altas.
--   4 · Recalcular con filas a la espera no falla ni las pisa.
--   5 · Excepción respetada; con «cambiar también», no.
--   6 · Cambiar titular y deshacer deja las filas como estaban.
--   7 · Deshacer con un cambio a mano en medio.
--   8 · Un cliente en dos carteras de la misma área: imposible.
--   9 · Baja de titular: error; fundir pasa la cartera; separar la devuelve.
--  10 · anon y quien no administra: 42501.
--  11 · La cuenta B no ve ni toca nada de A.
--  12 · «Lleva el general», encender y apagar.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CAR1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_carteras(uuid)') is null then raise exception 'PRUEBA CAR1 · 0: faltan las migraciones delante.'; end if;
end $$;

create temporary table car (k text primary key, ref uuid) on commit drop;
grant all on car to authenticated, anon, service_role;

do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; p uuid; i int; pe uuid;
begin
  -- Cinco clientes activos (el 4 y el 5 sociedades) y el de B.
  for i in 1..5 loop
    insert into public.party (account_id, name, tax_id, source)
    values (a, 'Cliente Prueba Cartera ' || i, public.party_nif(case when i >= 4 then 'B0000009' || i else '0000009' || i || 'T' end), 'manual') returning id into p;
    insert into car values ('p' || i, p);
    insert into public.conta_crm_cliente_estado (party_id, account_id, estado, porque, cobro_al_mes) values (p, a, 'activo', 'prueba', 10 * i);
  end loop;
  insert into public.party (account_id, name, tax_id, source) values ('c01b0000-0000-4000-8000-00000000000b', 'Cliente Prueba Cartera B', public.party_nif('B00000098'), 'manual') returning id into p;
  insert into car values ('pb', p);
  -- Personas: ana (con usuario a7), bea (usuario a8), sin (sin usuario), luis (sin usuario).
  insert into public.conta_crm_persona (account_id, nombre, user_id) values (a, 'Ana Prueba', 'c01a0000-0000-4000-8000-0000000000a7') returning id into pe; insert into car values ('ana', pe);
  insert into public.conta_crm_persona (account_id, nombre, user_id) values (a, 'Bea Ejemplo', 'c01a0000-0000-4000-8000-0000000000a8') returning id into pe; insert into car values ('bea', pe);
  insert into public.conta_crm_persona (account_id, nombre) values (a, 'Sin Usuario') returning id into pe; insert into car values ('sin', pe);
  insert into public.conta_crm_persona (account_id, nombre) values (a, 'Luis Ejemplo') returning id into pe; insert into car values ('luis', pe);
end $$;

create function pg_temp.vig(p_party text, p_area text) returns uuid language sql as $$
  select r.user_id from public.conta_crm_cliente_responsable r where r.account_id = 'c01a0000-0000-4000-8000-00000000000a'
     and r.party_id = (select ref from car where k = p_party) and r.area = p_area and r.estado = 'vigente' $$;
create function pg_temp.foto() returns text language sql as $$
  select coalesce(string_agg(r.party_id || ' ' || r.area || ' ' || r.estado || ' ' || coalesce(r.user_id::text, '-') || ' ' || coalesce(r.persona_id::text, '-') || ' ' || coalesce(r.cartera_id::text, '-'), e'\n'
           order by r.party_id, r.area, r.estado, r.id), '')
    from public.conta_crm_cliente_responsable r join car c on c.ref = r.party_id where r.estado in ('vigente', 'propuesta') $$;
grant execute on function pg_temp.vig(text, text), pg_temp.foto() to authenticated;

-- Una tarea en la cola del cliente 1: en silencio no se reparte ni avisa.
insert into public.conta_crm_tarea (account_id, titulo, party_id, cola)
  select 'c01a0000-0000-4000-8000-00000000000a', 'Tarea inventada de cola', ref, 'bandeja' from car where k = 'p1';
set constraints all immediate;
set constraints all deferred;

-- ── 1 y 2 · Crear carteras, poner clientes, titular con y sin usuario ──────────────────────────────────────────
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; j jsonb; c1 uuid; c2 uuid;
  p1 uuid := (select ref from car where k = 'p1'); p2 uuid := (select ref from car where k = 'p2'); p3 uuid := (select ref from car where k = 'p3'); p4 uuid := (select ref from car where k = 'p4');
begin
  j := public.conta_crm_cartera_guardar(a, null, '{"nombre":"Roble","area":"contable"}'); c1 := (j ->> 'id')::uuid;
  if j ->> 'frase' <> 'Cartera Roble creada.' then raise exception 'PRUEBA CAR1 · 1a: %', j; end if;
  j := public.conta_crm_cartera_guardar(a, null, '{"nombre":"Olivo","area":"contable"}'); c2 := (j ->> 'id')::uuid;
  insert into car values ('c1', c1), ('c2', c2);
  begin perform public.conta_crm_cartera_guardar(a, null, '{"nombre":"roble","area":"contable"}'); raise exception 'PRUEBA CAR1 · 1b: nombre repetido';
  exception when unique_violation then null; end;
  perform public.conta_crm_cartera_titular(a, c1, (select ref from car where k = 'ana'), false, false);
  j := public.conta_crm_cartera_mover(a, array[p1, p2, p3], 'contable', c1, false);
  if (j ->> 'clientes')::int <> 3 or j ->> 'frase' <> '3 clientes pasan a Roble.' then raise exception 'PRUEBA CAR1 · 1c: %', j; end if;
  if pg_temp.vig('p1', 'contable') is distinct from 'c01a0000-0000-4000-8000-0000000000a7' or pg_temp.vig('p3', 'general') is distinct from 'c01a0000-0000-4000-8000-0000000000a7' then
    raise exception 'PRUEBA CAR1 · 1d: contable y general a nombre de Ana';
  end if;
  if (select count(*) from public.conta_crm_cliente_responsable r join car c on c.ref = r.party_id where r.cartera_id = c1 and r.estado = 'vigente') <> 6 then
    raise exception 'PRUEBA CAR1 · 1e: las 6 vigentes llevan la cartera';
  end if;
  -- 2 · p4 ya lo lleva Bea (de Bitrix, no es excepción); la cartera de Sin Usuario lo deja a la espera.
  perform public.conta_crm_cliente_responsable_poner(a, p4, 'contable', 'c01a0000-0000-4000-8000-0000000000a8');
  update car set ref = ref where false;
end $$;
reset role;
update public.conta_crm_cliente_responsable set origen = 'bitrix', bitrix_campo = 'UF_CRM_CAR1' where party_id = (select ref from car where k = 'p4') and estado = 'vigente';
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; j jsonb; p4 uuid := (select ref from car where k = 'p4');
begin
  perform public.conta_crm_cartera_titular(a, (select ref from car where k = 'c2'), (select ref from car where k = 'sin'), false, false);
  j := public.conta_crm_cartera_mover(a, array[p4], 'contable', (select ref from car where k = 'c2'), false);
  if (j ->> 'a_la_espera')::int <> 1 then raise exception 'PRUEBA CAR1 · 2a: %', j; end if;
  if pg_temp.vig('p4', 'contable') is distinct from 'c01a0000-0000-4000-8000-0000000000a8' then raise exception 'PRUEBA CAR1 · 2b: la vigente sigue mandando'; end if;
  if (select count(*) from public.conta_crm_cliente_responsable where party_id = p4 and estado = 'propuesta' and user_id is null and aceptada_at is not null) <> 2 then
    raise exception 'PRUEBA CAR1 · 2c: contable y general a la espera';
  end if;
  j := public.conta_crm_carteras(a);
  if (j ->> 'activos')::int < 5 or (select (x ->> 'a_la_espera')::int from jsonb_array_elements(j -> 'carteras') x where x ->> 'nombre' = 'Olivo') <> 1 then
    raise exception 'PRUEBA CAR1 · 2d: %', j;
  end if;
  -- La cifra cuadra a la vista: activos = carteras + sin cartera.
  if (j ->> 'activos')::int <> (select sum((x ->> 'clientes')::int) from jsonb_array_elements(j -> 'carteras') x where x ->> 'area' = 'contable')
       + (select (x ->> 'clientes')::int from jsonb_array_elements(j -> 'sin_cartera') x where x ->> 'area' = 'contable') then
    raise exception 'PRUEBA CAR1 · 2e: no cuadra %', j;
  end if;
  -- Sin cartera: p5 sociedad, con el ajuste, a Olivo.
  perform public.conta_crm_cartera_ajuste_guardar(a, jsonb_build_object('sociedades_a', (select ref from car where k = 'c2')));
  j := public.conta_crm_cartera_clientes(a, null, 'contable');
  if not exists (select 1 from jsonb_array_elements(j) x where (x ->> 'party_id')::uuid = (select ref from car where k = 'p5') and x ->> 'porque' = 'Es una sociedad: van a Olivo.') then
    raise exception 'PRUEBA CAR1 · 2f: la sugerida %', j;
  end if;
  if jsonb_array_length(public.conta_crm_cartera_clientes(a, (select ref from car where k = 'c1'), null)) <> 3 then raise exception 'PRUEBA CAR1 · 2g: la lista'; end if;
end $$;

reset role;
do $$
begin
  if exists (select 1 from public.conta_crm_tarea where titulo = 'Tarea inventada de cola' and responsable_id is not null)
     or exists (select 1 from public.conta_crm_aviso where texto like '%Tarea inventada de cola%') then
    raise exception 'PRUEBA CAR1 · 1f: en silencio, la cola no se reparte ni avisa';
  end if;
end $$;

-- ── 4 · Recalcular con filas a la espera ───────────────────────────────────────────────────────────────────────
-- p5 entra en Olivo (sin usuario): contable y general a la espera, sin vigente. Bitrix24 dice que la contable es de Ana.
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
begin
  perform public.conta_crm_cartera_mover(a, array[(select ref from car where k = 'p5')], 'contable', (select ref from car where k = 'c2'), false);
end $$;
reset role;
update public.conta_crm_persona set bitrix_id = 'car1-901' where id = (select ref from car where k = 'ana');
insert into public.conta_crm_bitrix_campo_area (account_id, campo, area, estado) values ('c01a0000-0000-4000-8000-00000000000a', 'UF_CRM_CAR1', 'contable', 'confirmado');
insert into public.conta_crm_fuente (account_id, tipo, externo_id, party_id)
  select 'c01a0000-0000-4000-8000-00000000000a', 'company', 'car1-p5', ref from car where k = 'p5';
insert into public.conta_crm_bitrix_crudo (account_id, tipo, bitrix_id, datos, huella)
  values ('c01a0000-0000-4000-8000-00000000000a', 'company', 'car1-p5', '{"UF_CRM_CAR1":"car1-901"}', 'x');
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; p5 uuid := (select ref from car where k = 'p5');
begin
  perform public.conta_crm_cliente_responsable_proponer(a);
  if (select count(*) from public.conta_crm_cliente_responsable where party_id = p5 and area = 'contable' and estado = 'propuesta' and persona_id = (select ref from car where k = 'sin') and origen = 'sumied') <> 1 then
    raise exception 'PRUEBA CAR1 · 4: la propuesta de la cartera no se pisa';
  end if;
end $$;

-- ── 8 · Un cliente, una cartera por área ───────────────────────────────────────────────────────────────────────
reset role;
do $$
begin
  insert into public.conta_crm_cartera_cliente (account_id, party_id, area, cartera_id)
  values ('c01a0000-0000-4000-8000-00000000000a', (select ref from car where k = 'p1'), 'contable', (select ref from car where k = 'c2'));
  raise exception 'PRUEBA CAR1 · 8: un cliente en dos carteras de la misma área';
exception when unique_violation then null;
end $$;

-- ── 9a · No se da de baja al titular ───────────────────────────────────────────────────────────────────────────
do $$
begin
  update public.conta_crm_persona set baja_at = now() where id = (select ref from car where k = 'sin');
  raise exception 'PRUEBA CAR1 · 9a: la baja de un titular tenía que fallar';
exception when invalid_parameter_value then
  if sqlerrm <> 'Lleva Olivo (2 clientes). Cambia antes el titular.' then raise exception 'PRUEBA CAR1 · 9a: %', sqlerrm; end if;
end $$;

-- ── 9b · Fundir pasa la cartera (y lo que está a la espera pasa a nombre de quien ya tiene usuario); separar la devuelve ─
savepoint s9;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
begin
  perform public._conta_crm_persona_fundir(a, (select ref from car where k = 'sin'), (select ref from car where k = 'bea'));
  if (select titular_id from public.conta_crm_cartera where id = (select ref from car where k = 'c2')) <> (select ref from car where k = 'bea') then
    raise exception 'PRUEBA CAR1 · 9b: la cartera pasa a Bea';
  end if;
  if pg_temp.vig('p5', 'contable') is distinct from 'c01a0000-0000-4000-8000-0000000000a8' then raise exception 'PRUEBA CAR1 · 9c: lo que esperaba, a nombre de Bea'; end if;
end $$;
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
begin
  perform public.conta_crm_persona_separar(a, (select ref from car where k = 'sin'));
  if (select titular_id from public.conta_crm_cartera where id = (select ref from car where k = 'c2')) <> (select ref from car where k = 'sin') then
    raise exception 'PRUEBA CAR1 · 9d: separar devuelve la cartera';
  end if;
end $$;
reset role;
rollback to savepoint s9;

-- ── 3 · Al tener usuario: vigentes y en silencio ───────────────────────────────────────────────────────────────
-- Los avisos de lo anterior (se mandan al cerrar la transacción) se sueltan antes de contar.
set constraints all immediate;
set constraints all deferred;
savepoint s3;
create temporary table car3 on commit drop as select
  (select count(*) from public.conta_crm_aviso) as avisos, (select count(*) from public.conta_crm_correo_cola) as correos,
  (select count(*) from public.conta_crm_alta_pendiente) as altas;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
update public.conta_crm_persona set user_id = 'c01a0000-0000-4000-8000-0000000000a6' where id = (select ref from car where k = 'sin');
set constraints all immediate;
do $$
declare b car3;
begin
  select * into b from car3;
  if pg_temp.vig('p4', 'contable') is distinct from 'c01a0000-0000-4000-8000-0000000000a6' or pg_temp.vig('p5', 'general') is distinct from 'c01a0000-0000-4000-8000-0000000000a6' then
    raise exception 'PRUEBA CAR1 · 3a: a la espera -> vigentes';
  end if;
  if exists (select 1 from public.conta_crm_cliente_responsable where persona_id = (select ref from car where k = 'sin') and estado = 'propuesta') then
    raise exception 'PRUEBA CAR1 · 3b: no queda nada a la espera';
  end if;
  if b.avisos <> (select count(*) from public.conta_crm_aviso) or b.correos <> (select count(*) from public.conta_crm_correo_cola)
     or b.altas <> (select count(*) from public.conta_crm_alta_pendiente) then
    raise exception 'PRUEBA CAR1 · 3c: ha avisado';
  end if;
end $$;
rollback to savepoint s3;

-- ── 5 · Excepción respetada; con «cambiar también», no ─────────────────────────────────────────────────────────
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; c1 uuid := (select ref from car where k = 'c1'); j jsonb;
  p1 uuid := (select ref from car where k = 'p1');
begin
  -- A p1 le ponen a mano a Bea en contable.
  perform public.conta_crm_cliente_responsable_poner(a, p1, 'contable', 'c01a0000-0000-4000-8000-0000000000a8');
  if (select (x ->> 'excepciones')::int from jsonb_array_elements(public.conta_crm_carteras(a) -> 'carteras') x where x ->> 'nombre' = 'Roble') <> 1 then
    raise exception 'PRUEBA CAR1 · 5a: una excepción';
  end if;
  j := public.conta_crm_cartera_titular(a, c1, (select ref from car where k = 'luis'), false, false);
  if (j ->> 'en_parte')::int <> 1 or j ->> 'frase' not like '3 clientes de Roble pasan de Ana Prueba a Luis Ejemplo. 1 tiene además un área puesta a mano que no cambia.%' then
    raise exception 'PRUEBA CAR1 · 5b: %', j;
  end if;
  j := public.conta_crm_cartera_titular(a, c1, (select ref from car where k = 'bea'), false, false);
  if pg_temp.vig('p2', 'contable') is distinct from 'c01a0000-0000-4000-8000-0000000000a8' then raise exception 'PRUEBA CAR1 · 5c: p2 pasa a Bea'; end if;
  j := public.conta_crm_cartera_titular(a, c1, (select ref from car where k = 'ana'), true, false);
  if pg_temp.vig('p1', 'contable') is distinct from 'c01a0000-0000-4000-8000-0000000000a7' or (j ->> 'excepciones')::int <> 0 then
    raise exception 'PRUEBA CAR1 · 5d: con «cambiar también», también p1';
  end if;
end $$;

-- ── 6 y 7 · Cambiar titular y deshacer; y con un cambio a mano en medio ────────────────────────────────────────
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; c1 uuid := (select ref from car where k = 'c1'); j jsonb; antes text;
  p3 uuid := (select ref from car where k = 'p3');
begin
  antes := pg_temp.foto();
  j := public.conta_crm_cartera_titular(a, c1, (select ref from car where k = 'luis'), false, false);
  if pg_temp.foto() = antes then raise exception 'PRUEBA CAR1 · 6a: tenía que cambiar algo'; end if;
  j := public.conta_crm_cartera_deshacer(a, (j ->> 'cambio')::uuid);
  if pg_temp.foto() <> antes or j ->> 'frase' <> 'Deshecho.' then raise exception 'PRUEBA CAR1 · 6b: % / % / %', j, antes, pg_temp.foto(); end if;
  if (select titular_id from public.conta_crm_cartera where id = c1) <> (select ref from car where k = 'ana') then raise exception 'PRUEBA CAR1 · 6c: vuelve Ana'; end if;

  j := public.conta_crm_cartera_titular(a, c1, (select ref from car where k = 'bea'), false, false);
  perform public.conta_crm_cliente_responsable_poner(a, p3, 'contable', 'c01a0000-0000-4000-8000-0000000000a6');
  j := public.conta_crm_cartera_deshacer(a, (j ->> 'cambio')::uuid);
  if (j ->> 'sin_tocar')::int <> 1 or j ->> 'frase' <> 'Deshecho. 1 cliente no, porque alguien lo cambió después.' then raise exception 'PRUEBA CAR1 · 7a: %', j; end if;
  if pg_temp.vig('p3', 'contable') is distinct from 'c01a0000-0000-4000-8000-0000000000a6' or pg_temp.vig('p2', 'contable') is distinct from 'c01a0000-0000-4000-8000-0000000000a7' then
    raise exception 'PRUEBA CAR1 · 7b: p3 se queda y p2 vuelve';
  end if;
  -- Deshacer también un movimiento: vuelve la pertenencia.
  j := public.conta_crm_cartera_mover(a, array[(select ref from car where k = 'p2')], 'contable', null, false);
  if j ->> 'frase' <> '1 cliente sale de su cartera.' then raise exception 'PRUEBA CAR1 · 7c: %', j; end if;
  perform public.conta_crm_cartera_deshacer(a, (j ->> 'cambio')::uuid);
  if (select cartera_id from public.conta_crm_cartera_cliente where party_id = (select ref from car where k = 'p2') and area = 'contable') is distinct from c1 then
    raise exception 'PRUEBA CAR1 · 7d: p2 vuelve a Roble';
  end if;
  begin perform public.conta_crm_cartera_borrar(a, c1); raise exception 'PRUEBA CAR1 · 7e: borrar con clientes';
  exception when invalid_parameter_value then null; end;
end $$;

-- ── 12 · Lleva el general: apagar y encender ───────────────────────────────────────────────────────────────────
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; c1 uuid := (select ref from car where k = 'c1'); j jsonb;
begin
  j := public.conta_crm_cartera_guardar(a, c1, '{"lleva_general":false}');
  if exists (select 1 from public.conta_crm_cliente_responsable r join car c on c.ref = r.party_id where r.area = 'general' and r.estado = 'vigente' and r.cartera_id = c1) then
    raise exception 'PRUEBA CAR1 · 12a: quedan generales de la cartera';
  end if;
  if pg_temp.vig('p2', 'contable') is null then raise exception 'PRUEBA CAR1 · 12b: la contable no se toca'; end if;
  j := public.conta_crm_cartera_guardar(a, c1, '{"lleva_general":true}');
  if pg_temp.vig('p2', 'general') is distinct from 'c01a0000-0000-4000-8000-0000000000a7' then raise exception 'PRUEBA CAR1 · 12c: vuelve a llevar el general %', j; end if;
end $$;

-- ── 13 · Lo que encontró la revisión ───────────────────────────────────────────────────────────────────────────
reset role;
savepoint s13;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; j jsonb; c3 uuid; p uuid; eva uuid;
  luis uuid := (select ref from car where k = 'luis'); ana uuid := (select ref from car where k = 'ana'); bea uuid := (select ref from car where k = 'bea');
  u7 constant uuid := 'c01a0000-0000-4000-8000-0000000000a7'; u8 constant uuid := 'c01a0000-0000-4000-8000-0000000000a8';
begin
  insert into public.party (account_id, name, tax_id, source) values (a, 'Cliente Prueba Revision', public.party_nif('00000097T'), 'manual') returning id into p;
  insert into public.conta_crm_persona (account_id, nombre) values (a, 'Eva Inventada') returning id into eva;
  c3 := (public.conta_crm_cartera_guardar(a, null, '{"nombre":"Cedro","area":"contable"}') ->> 'id')::uuid;
  perform public.conta_crm_cartera_mover(a, array[p], 'contable', c3, false);
  -- 13a · Puesta a mano después de entrar, adoptada, y apagar el general: se queda quien estaba.
  perform public.conta_crm_cliente_responsable_poner(a, p, 'general', u7);
  perform public.conta_crm_cartera_titular(a, c3, ana, false, false);
  perform public.conta_crm_cartera_guardar(a, c3, '{"lleva_general":false}');
  if not exists (select 1 from public.conta_crm_cliente_responsable where party_id = p and area = 'general' and estado = 'vigente' and user_id = u7 and cartera_id is null) then
    raise exception 'PRUEBA CAR1 · 13a: la adoptada se queda al apagar el general';
  end if;
  -- 13b · Con una excepción, la espera del titular anterior no sobrevive.
  perform public.conta_crm_cliente_responsable_poner(a, p, 'contable', u8);
  perform public.conta_crm_cartera_titular(a, c3, luis, true, false);
  perform public.conta_crm_cartera_titular(a, c3, eva, false, false);
  if exists (select 1 from public.conta_crm_cliente_responsable where party_id = p and estado = 'propuesta' and persona_id = luis) then
    raise exception 'PRUEBA CAR1 · 13b: queda la espera del titular de antes';
  end if;
  -- 13c · No se deshace hacia una persona de baja.
  j := public.conta_crm_cartera_titular(a, c3, bea, false, false);
  update public.conta_crm_persona set baja_at = now() where id = eva;
  begin perform public.conta_crm_cartera_deshacer(a, (j ->> 'cambio')::uuid); raise exception 'PRUEBA CAR1 · 13c: deshacer hacia alguien de baja';
  exception when invalid_parameter_value then null; end;
  -- 13d · No se cambia el área del general con carteras que lo llevan.
  begin perform public.conta_crm_cartera_ajuste_guardar(a, '{"area_general":"fiscal"}'); raise exception 'PRUEBA CAR1 · 13d: cambiar el área general';
  exception when invalid_parameter_value then null; end;
end $$;
rollback to savepoint s13;

-- ── 10 y 11 · Seguridad ────────────────────────────────────────────────────────────────────────────────────────
reset role;
set local role anon;
do $$
begin
  begin perform public.conta_crm_carteras('c01a0000-0000-4000-8000-00000000000a'); raise exception 'PRUEBA CAR1 · 10a: anon';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a7', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
begin
  perform public.conta_crm_carteras(a);
  begin perform public.conta_crm_cartera_guardar(a, null, '{"nombre":"Cedro","area":"contable"}'); raise exception 'PRUEBA CAR1 · 10b: quien no administra';
  exception when insufficient_privilege then null; end;
  begin insert into public.conta_crm_cartera (account_id, nombre, area) values (a, 'Directa', 'contable'); raise exception 'PRUEBA CAR1 · 10c: escritura directa';
  exception when insufficient_privilege then null; end;
  begin perform public._conta_crm_cartera_mover_hacer(a, array[(select ref from car where k = 'p1')], 'contable', null); raise exception 'PRUEBA CAR1 · 10d: la interna';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', 'c01b0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; b constant uuid := 'c01b0000-0000-4000-8000-00000000000b';
begin
  if exists (select 1 from public.conta_crm_cartera where account_id = a) or exists (select 1 from public.conta_crm_cartera_cliente where account_id = a) then
    raise exception 'PRUEBA CAR1 · 11a: B ve lo de A';
  end if;
  begin perform public.conta_crm_carteras(a); raise exception 'PRUEBA CAR1 · 11b: B lee A'; exception when insufficient_privilege then null; end;
  begin perform public.conta_crm_cartera_titular(a, (select ref from car where k = 'c1'), null, false, false); raise exception 'PRUEBA CAR1 · 11c: B toca A';
  exception when insufficient_privilege then null; end;
  begin perform public.conta_crm_cartera_mover(b, array[(select ref from car where k = 'p1')], 'contable', null, false); raise exception 'PRUEBA CAR1 · 11d: B con un cliente de A';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

rollback;
