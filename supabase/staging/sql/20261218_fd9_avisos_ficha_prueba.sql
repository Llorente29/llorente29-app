-- supabase/staging/sql/20261218_fd9_avisos_ficha_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de FD9 (20261218T1645_fd9_avisos_ficha), que el ensayo pone delante en
-- la misma sesión. Todo en una transacción con ROLLBACK. Nombra lo que añade: public.conta_crm_ficha_aviso_descarte,
-- public._conta_crm_ficha_avisos_calc(uuid, uuid, date), public.conta_crm_ficha_avisos(uuid, uuid),
-- public.conta_crm_ficha_aviso_descartar(uuid, uuid, text, text, text, text, jsonb) y
-- public.conta_crm_ficha_aviso_deshacer(uuid, uuid).
--
-- Cuenta A de la semilla C01 (administradora a1, empleada a6) y la B (b1). Datos inventados.
--   1 · Certificado caducado: aviso rojo; a <30 días: ámbar; con otro vigente del mismo tipo: no sale.
--   2 · Trámite parado más de dias_max: sale; dentro del plazo: no.
--   3 · Descartar con motivo: el aviso sigue en la lista (regla 7) con su descarte; motivo corto, error 22023; huella
--       vieja, error P0002; dos veces, «Ya estaba descartado».
--   4 · LA HUELLA: cambia la fecha de caducidad → el aviso vuelve sin descarte; el descarte viejo queda en el historial.
--   5 · Deshacer: la empleada no deshace lo que descartó la administradora (42501); la administradora sí, y vuelve a salir.
--   6 · Seguridad: B no lee ni descarta ni deshace los avisos del cliente de A (ni nombrando su cuenta ni la de A); una
--       persona no llama a la función interna de cálculo.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA FD9: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_ficha_avisos(uuid,uuid)') is null then raise exception 'PRUEBA FD9 · 0: falta la 1645 delante.'; end if;
end $$;

create temporary table fd9 (k text primary key, ref uuid, t text, j jsonb) on commit drop;
grant all on fd9 to authenticated, anon;

-- ── Preparación (servidor) ───────────────────────────────────────────────────────────────────────────────────────────
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; b constant uuid := 'c01b0000-0000-4000-8000-00000000000b';
  p uuid; pb uuid; o uuid; e uuid; pa uuid; pa2 uuid; c1 uuid; c2 uuid; c3 uuid; r1 uuid; r2 uuid; hoy date := public._conta_crm_hoy();
begin
  insert into public.party (account_id, name, source) values (a, 'Avisos Inventados SL', 'manual') returning id into p;
  insert into public.party (account_id, name, source) values (b, 'Cliente De Otra Cuenta SL', 'manual') returning id into pb;
  -- 1 · Certificados: uno caducado, uno a 10 días y uno caducado con otro vigente del mismo tipo.
  insert into public.conta_cyn_certificado (account_id, party_id, tipo, titular_nombre, caduca_el)
    values (a, p, 'persona_fisica', 'Titular Inventado Uno', hoy - 5) returning id into c1;
  insert into public.conta_cyn_certificado (account_id, party_id, tipo, titular_nombre, caduca_el)
    values (a, p, 'representante_pj', 'Titular Inventado Dos', hoy + 10) returning id into c2;
  insert into public.conta_cyn_certificado (account_id, party_id, tipo, titular_nombre, caduca_el)
    values (a, p, 'sello', 'Titular Inventado Tres', hoy - 40) returning id into c3;
  insert into public.conta_cyn_certificado (account_id, party_id, tipo, titular_nombre, caduca_el)
    values (a, p, 'sello', 'Titular Inventado Tres', hoy + 300);
  -- 2 · Un embudo con un paso de 7 días: un registro parado 20 días y otro de hace 2.
  select id into o from public.conta_crm_objeto where account_id = a order by (clave = 'cliente') desc, creado_at limit 1;
  if o is null then
    insert into public.conta_crm_objeto (account_id, clave, nombre, nombre_plural) values (a, 'cliente', 'Cliente', 'Clientes') returning id into o;
  end if;
  insert into public.conta_crm_embudo (account_id, objeto_id, clave, nombre) values (a, o, 'fd9_prueba', 'Embudo FD9') returning id into e;
  insert into public.conta_crm_paso (account_id, embudo_id, clave, nombre, dias_max) values (a, e, 'fd9_paso', 'Paso FD9', 7) returning id into pa;
  insert into public.conta_crm_registro (account_id, objeto_id, embudo_id, paso_id, titulo, party_id, paso_desde)
    values (a, o, e, pa, 'Trámite parado inventado', p, now() - interval '20 days') returning id into r1;
  insert into public.conta_crm_registro (account_id, objeto_id, embudo_id, paso_id, titulo, party_id, paso_desde)
    values (a, o, e, pa, 'Trámite al día inventado', p, now() - interval '2 days') returning id into r2;
  -- Al insertar, un disparador pone paso_desde = now(): se mueve después.
  update public.conta_crm_registro set paso_desde = now() - interval '20 days' where id = r1;
  update public.conta_crm_registro set paso_desde = now() - interval '2 days' where id = r2;
  insert into fd9 (k, ref) values ('a', a), ('b', b), ('p', p), ('pb', pb), ('c1', c1), ('c2', c2), ('c3', c3), ('r1', r1), ('r2', r2);
end $$;

-- ── 1 y 2 · Lo que sale (como a1) ────────────────────────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a uuid := (select ref from fd9 where k = 'a'); p uuid := (select ref from fd9 where k = 'p'); j jsonb; x jsonb;
begin
  j := public.conta_crm_ficha_avisos(a, p);
  insert into fd9 (k, j) values ('lectura1', j);
  select e into x from jsonb_array_elements(j->'avisos') e where e->>'clave' = (select ref from fd9 where k = 'c1')::text;
  if x is null or x->>'tono' <> 'rojo' or x->>'aviso_id' <> 'certificado' then raise exception 'PRUEBA FD9 · 1a: el caducado sale rojo (%)', j; end if;
  select e into x from jsonb_array_elements(j->'avisos') e where e->>'clave' = (select ref from fd9 where k = 'c2')::text;
  if x is null or x->>'tono' <> 'ambar' then raise exception 'PRUEBA FD9 · 1b: el de 10 días sale ámbar'; end if;
  if exists (select 1 from jsonb_array_elements(j->'avisos') e where e->>'clave' = (select ref from fd9 where k = 'c3')::text) then
    raise exception 'PRUEBA FD9 · 1c: con otro vigente del mismo tipo no sale';
  end if;
  if not exists (select 1 from jsonb_array_elements(j->'avisos') e where e->>'aviso_id' = 'tramite_parado' and e->>'clave' = (select ref from fd9 where k = 'r1')::text
                   and (e->'datos'->>'dias')::int = 20) then
    raise exception 'PRUEBA FD9 · 2a: el trámite parado 20 días sale';
  end if;
  if exists (select 1 from jsonb_array_elements(j->'avisos') e where e->>'clave' = (select ref from fd9 where k = 'r2')::text) then
    raise exception 'PRUEBA FD9 · 2b: el de hace 2 días no sale';
  end if;
  if exists (select 1 from jsonb_array_elements(j->'avisos') e where e->>'tono' = 'gris') then
    raise exception 'PRUEBA FD9 · 2c: ninguna fuente falla (%)', (select jsonb_agg(e) from jsonb_array_elements(j->'avisos') e where e->>'tono' = 'gris');
  end if;
end $$;

-- ── 3 · Descartar ────────────────────────────────────────────────────────────────────────────────────────────────────
do $$
declare a uuid := (select ref from fd9 where k = 'a'); p uuid := (select ref from fd9 where k = 'p'); c1 text := (select ref from fd9 where k = 'c1')::text;
  h text; r jsonb; j jsonb; x jsonb;
begin
  select e->>'huella' into h from jsonb_array_elements((select f.j from fd9 f where f.k = 'lectura1')->'avisos') e where e->>'clave' = c1;
  begin
    perform public.conta_crm_ficha_aviso_descartar(a, p, 'certificado', c1, h, 'no', '{}'::jsonb);
    raise exception 'PRUEBA FD9 · 3a: un motivo de 2 letras no vale';
  exception when sqlstate '22023' then null; end;
  begin
    perform public.conta_crm_ficha_aviso_descartar(a, p, 'certificado', c1, md5('otra'), 'Ya está renovado', '{}'::jsonb);
    raise exception 'PRUEBA FD9 · 3b: con una huella que no es la de ahora no se descarta';
  exception when sqlstate 'P0002' then null; end;
  r := public.conta_crm_ficha_aviso_descartar(a, p, 'certificado', c1, h, 'Ya está renovado', '{"titulo": "Certificado caducado"}'::jsonb);
  if r->>'frase' not like 'Descartado para todos: «Ya está renovado»%' then raise exception 'PRUEBA FD9 · 3c: frase con contenido (%)', r; end if;
  insert into fd9 (k, ref) values ('d1', (r->>'id')::uuid);
  r := public.conta_crm_ficha_aviso_descartar(a, p, 'certificado', c1, h, 'Otra vez', '{}'::jsonb);
  if r->>'frase' <> 'Ya estaba descartado.' or (r->>'id')::uuid <> (select ref from fd9 where k = 'd1') then raise exception 'PRUEBA FD9 · 3d: dos veces no duplica'; end if;
  j := public.conta_crm_ficha_avisos(a, p);
  select e into x from jsonb_array_elements(j->'avisos') e where e->>'clave' = c1;
  if x is null then raise exception 'PRUEBA FD9 · 3e: el descartado sigue en la lista (regla 7)'; end if;
  if x->'descarte'->>'motivo' <> 'Ya está renovado' then raise exception 'PRUEBA FD9 · 3f: con su descarte'; end if;
  if jsonb_array_length(j->'historial') <> 1 then raise exception 'PRUEBA FD9 · 3g: el historial tiene el descarte'; end if;
end $$;

-- ── 4 · La huella: cambia el dato, el aviso vuelve ───────────────────────────────────────────────────────────────────
reset role;
update public.conta_cyn_certificado set caduca_el = caduca_el - 1 where id = (select ref from fd9 where k = 'c1');
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a uuid := (select ref from fd9 where k = 'a'); p uuid := (select ref from fd9 where k = 'p'); c1 text := (select ref from fd9 where k = 'c1')::text;
  j jsonb; x jsonb;
begin
  j := public.conta_crm_ficha_avisos(a, p);
  select e into x from jsonb_array_elements(j->'avisos') e where e->>'clave' = c1;
  if x is null or x->'descarte' <> 'null'::jsonb then raise exception 'PRUEBA FD9 · 4a: con otra fecha el aviso vuelve sin descarte (%)', x; end if;
  if jsonb_array_length(j->'historial') <> 1 then raise exception 'PRUEBA FD9 · 4b: el descarte viejo queda en el historial'; end if;
end $$;
reset role;
update public.conta_cyn_certificado set caduca_el = caduca_el + 1 where id = (select ref from fd9 where k = 'c1');

-- ── 5 · Deshacer ─────────────────────────────────────────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a6', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$ begin
  perform public.conta_crm_ficha_aviso_deshacer((select ref from fd9 where k = 'a'), (select ref from fd9 where k = 'd1'));
  raise exception 'PRUEBA FD9 · 5a: la empleada no deshace lo que descartó otra persona';
exception when sqlstate '42501' then null; end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a uuid := (select ref from fd9 where k = 'a'); p uuid := (select ref from fd9 where k = 'p'); c1 text := (select ref from fd9 where k = 'c1')::text;
  r jsonb; j jsonb; x jsonb;
begin
  r := public.conta_crm_ficha_aviso_deshacer(a, (select ref from fd9 where k = 'd1'));
  if r->>'frase' <> 'El aviso vuelve a salir para todos.' then raise exception 'PRUEBA FD9 · 5b: deshacer con contenido (%)', r; end if;
  j := public.conta_crm_ficha_avisos(a, p);
  select e into x from jsonb_array_elements(j->'avisos') e where e->>'clave' = c1;
  if x->'descarte' <> 'null'::jsonb then raise exception 'PRUEBA FD9 · 5c: deshecho, vuelve a salir'; end if;
  if (select e->>'deshecho_at' from jsonb_array_elements(j->'historial') e limit 1) is null then raise exception 'PRUEBA FD9 · 5d: el historial dice que se deshizo'; end if;
end $$;

-- ── 6 · Seguridad ────────────────────────────────────────────────────────────────────────────────────────────────────
reset role;
select set_config('request.jwt.claims', json_build_object('sub', 'c01b0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a uuid := (select ref from fd9 where k = 'a'); b uuid := (select ref from fd9 where k = 'b'); p uuid := (select ref from fd9 where k = 'p');
begin
  begin perform public.conta_crm_ficha_avisos(a, p); raise exception 'PRUEBA FD9 · 6a: B no lee nombrando la cuenta de A';
  exception when sqlstate '42501' then null; end;
  begin perform public.conta_crm_ficha_avisos(b, p); raise exception 'PRUEBA FD9 · 6b: B no lee el cliente de A con su cuenta';
  exception when sqlstate '42501' then null; end;
  begin perform public.conta_crm_ficha_aviso_descartar(b, p, 'certificado', 'x', md5('x'), 'Motivo de B', '{}'::jsonb);
    raise exception 'PRUEBA FD9 · 6c: B no descarta en el cliente de A';
  exception when sqlstate '42501' then null; end;
  begin perform public.conta_crm_ficha_aviso_deshacer(b, (select ref from fd9 where k = 'd1'));
    raise exception 'PRUEBA FD9 · 6d: B no deshace un descarte de A';
  exception when sqlstate '42501' then null; end;
  begin perform public._conta_crm_ficha_avisos_calc(a, p, current_date);
    raise exception 'PRUEBA FD9 · 6e: una persona no llama al cálculo interno';
  exception when sqlstate '42501' then null; end;
  if exists (select 1 from public.conta_crm_ficha_aviso_descarte) then raise exception 'PRUEBA FD9 · 6f: B no ve los descartes de A (RLS)'; end if;
end $$;
reset role;

select 'PRUEBA FD9: todo en verde' as resultado;
rollback;
