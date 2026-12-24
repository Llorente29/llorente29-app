-- supabase/staging/sql/20261224_ren5_renta_anterior_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261224T0915 (REN5). Todo en una transacción con ROLLBACK, con la cuenta A de las semillas (c01a…) y gente inventada.
--    1. quien no lleva Renta ni mira ni carga;
--    2. mirar: de quién es cada una, y no guarda nada;
--    3. cargar: guarda, repetir sustituye, y lo que no vale para con su nombre y no deja nada a medias;
--    4. rellena la renta ya abierta sin familia, y la que se abre después; no pisa lo puesto por una persona;
--    5. quitar: con lo que puso Sumied, sí; con lo que tocó una persona, no;
--    6. la RLS de la tabla, como usuario; nadie con sesión escribe directo;
--    7. la vuelta atrás, con datos.
begin;
do $$
declare
  c constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; yo constant uuid := 'c01a0000-0000-4000-8000-0000000000a1'; otro constant uuid := 'c01a0000-0000-4000-8000-0000000000a6';
  ella text; el text; p1 uuid; p2 uuid; p3 uuid; j jsonb; r record; d1 uuid; d2 uuid; d3 uuid; una jsonb; dos jsonb; tres jsonb;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA REN5: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  ella := jsonb_build_object('sub', yo, 'role', 'authenticated')::text; el := jsonb_build_object('sub', otro, 'role', 'authenticated')::text;
  update public.conta_crm_regla set activa = false where account_id = c;
  delete from public.conta_renta_declaracion where account_id = c;
  delete from public.conta_crm_rol where account_id = c and user_id = otro;
  insert into public.conta_crm_rol (account_id, user_id, rol) values (c, otro, 'empleado');
  delete from public.conta_crm_persona_area where account_id = c and area = 'renta';
  insert into public.party (account_id, name, tax_id, source) values (c, 'Ana Prueba Anterior', '00000000T', 'manual') returning id into p1;
  insert into public.party (account_id, name, tax_id, source) values (c, 'Beto Prueba Anterior', '00000001R', 'manual') returning id into p2;
  insert into public.party (account_id, name, tax_id, source) values (c, 'Carla Prueba Anterior', '00000002W', 'manual') returning id into p3;
  una := '{"nif": "00000000T", "ejercicio": 2025, "nombre": "PRUEBA ANTERIOR ANA", "resultado": -12345, "datos": {"modalidad": "conjunta", "comunidad": "madrid", "personas": [
    {"papel": "declarante", "nombre": "PRUEBA ANTERIOR ANA", "nif": "00000000T", "nacimiento": "1980-05-01"},
    {"papel": "conyuge", "nombre": "INVENTADO UNO", "nif": "00000003A", "nacimiento": "1979-02-03", "discapacidad": 33},
    {"papel": "descendiente", "nombre": "INVENTADA DOS", "nacimiento": "2015-06-07", "vinculacion": "B"}]}}';
  dos := jsonb_set(jsonb_set(una, '{nif}', '"00000001R"'), '{nombre}', '"PRUEBA ANTERIOR BETO"');
  tres := jsonb_set(jsonb_set(una, '{nif}', '"00000009D"'), '{nombre}', '"NADIE CONOCIDO"');

  -- 1
  perform set_config('request.jwt.claims', el, true);
  begin perform * from public.conta_renta_anterior_mirar(c, 2025, array['00000000T']); raise exception 'PRUEBA REN5 · 1: mira.'; exception when insufficient_privilege then null; end;
  begin perform public.conta_renta_anterior_cargar(c, jsonb_build_array(una)); raise exception 'PRUEBA REN5 · 1: carga.'; exception when insufficient_privilege then null; end;

  -- 2
  perform set_config('request.jwt.claims', ella, true);
  perform public.conta_renta_abrir(c, 2026, array[p1]);
  select id into d1 from public.conta_renta_declaracion where account_id = c and titular_party_id = p1;
  select * into r from public.conta_renta_anterior_mirar(c, 2025, array['00000000T', '00000009D']) x where x.nif = '00000000T';
  if r.cliente is distinct from p1 or r.ya or not r.abierta then raise exception 'PRUEBA REN5 · 2: %', r; end if;
  select * into r from public.conta_renta_anterior_mirar(c, 2025, array['00000000T', '00000009D']) x where x.nif = '00000009D';
  if r.nif is null or r.cliente is not null or r.abierta then raise exception 'PRUEBA REN5 · 2: quien no es cliente: %', r; end if;
  if exists (select 1 from public.conta_renta_anterior where account_id = c) then raise exception 'PRUEBA REN5 · 2: mirar guarda.'; end if;

  -- 3 y 4: rellena la abierta
  begin perform public.conta_renta_anterior_cargar(c, jsonb_build_array(una, jsonb_set(dos, '{datos,personas,0,nacimiento}', '"2099-01-01"'))); raise exception 'PRUEBA REN5 · 3: vale una fecha imposible.';
  exception when others then if sqlerrm not like '%PRUEBA ANTERIOR BETO%' then raise; end if; end;
  if exists (select 1 from public.conta_renta_anterior where account_id = c) then raise exception 'PRUEBA REN5 · 3: carga a medias.'; end if;
  j := public.conta_renta_anterior_cargar(c, jsonb_build_array(una, dos, tres));
  if j <> '{"nuevas": 3, "sustituidas": 0, "rellenadas": 1}' then raise exception 'PRUEBA REN5 · 3: %', j; end if;
  j := public.conta_renta_anterior_cargar(c, jsonb_build_array(una));
  if j <> '{"nuevas": 0, "sustituidas": 1, "rellenadas": 0}' then raise exception 'PRUEBA REN5 · 3: repetir: %', j; end if;
  if (select string_agg(papel || ':' || coalesce(fecha_nacimiento::text, '-') || ':' || coalesce(discapacidad, 0), ' ' order by orden) from public.conta_renta_persona where declaracion_id = d1)
     <> 'declarante:1980-05-01:0 conyuge:1979-02-03:33 descendiente:2015-06-07:0' then raise exception 'PRUEBA REN5 · 4: la familia no es esa.'; end if;
  if (select datos ->> 'comunidad' from public.conta_renta_persona where declaracion_id = d1 and papel = 'declarante') <> 'madrid' then raise exception 'PRUEBA REN5 · 4: sin comunidad.'; end if;
  perform public.conta_renta_abrir(c, 2026, array[p2, p3]);
  select id into d2 from public.conta_renta_declaracion where account_id = c and titular_party_id = p2;
  select id into d3 from public.conta_renta_declaracion where account_id = c and titular_party_id = p3;
  if (select count(*) from public.conta_renta_persona where declaracion_id = d2) <> 3 then raise exception 'PRUEBA REN5 · 4: al abrir no se rellena.'; end if;
  if (select count(*) from public.conta_renta_persona where declaracion_id = d3) <> 1 then raise exception 'PRUEBA REN5 · 4: se rellena la de otra persona.'; end if;
  -- Lo que puso una persona no se pisa.
  perform public.conta_renta_familia_guardar(d3, 'individual', (select jsonb_agg(jsonb_build_object('id', x.id, 'papel', x.papel, 'nombre', x.nombre, 'nacimiento', '1990-01-01', 'datos', '{"origen": "persona"}'::jsonb)) from public.conta_renta_persona x where x.declaracion_id = d3));
  j := public.conta_renta_anterior_cargar(c, jsonb_build_array(jsonb_set(jsonb_set(una, '{nif}', '"00000002W"'), '{nombre}', '"PRUEBA ANTERIOR CARLA"')));
  if (j ->> 'rellenadas')::int <> 0 or (select fecha_nacimiento from public.conta_renta_persona where declaracion_id = d3) <> date '1990-01-01' then raise exception 'PRUEBA REN5 · 4: pisa lo de una persona.'; end if;

  -- 5
  begin perform public.conta_renta_quitar(c, array[d3]); raise exception 'PRUEBA REN5 · 5: quita una con datos de una persona.'; exception when others then if sqlerrm not like '%ya tiene datos%' then raise; end if; end;
  if public.conta_renta_quitar(c, array[d2]) <> 1 then raise exception 'PRUEBA REN5 · 5: lo que puso Sumied impide quitarla.'; end if;

  -- 6
  if has_function_privilege('anon', 'public.conta_renta_anterior_cargar(uuid, jsonb)', 'execute') or has_function_privilege('authenticated', 'public._conta_renta_rellenar(uuid)', 'execute') then raise exception 'PRUEBA REN5 · 6: permisos de más.'; end if;
  if exists (select 1 from public.conta_acceso_recurso where recurso = 'conta_renta_anterior' and propia) and not exists (select 1 from pg_policies where tablename = 'conta_renta_anterior' and policyname = 'acc_limite') then raise exception 'PRUEBA REN5 · 6: la tabla nueva sin los permisos de ERP10.'; end if;
end $$;

set local role authenticated;
do $$
begin
  perform set_config('request.jwt.claims', '{"sub":"c01a0000-0000-4000-8000-0000000000a6","role":"authenticated"}', true);
  if exists (select 1 from public.conta_renta_anterior) then raise exception 'PRUEBA REN5 · 6: sin llevar Renta se ven.'; end if;
  perform set_config('request.jwt.claims', '{"sub":"c01a0000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
  if (select count(*) from public.conta_renta_anterior) <> 4 then raise exception 'PRUEBA REN5 · 6: quien lleva Renta no las ve.'; end if;
  begin update public.conta_renta_anterior set nombre = 'x'; raise exception 'PRUEBA REN5 · 6: se escribe directo en la tabla.'; exception when insufficient_privilege then null; end;
end $$;
reset role;

-- 7
\i supabase/vuelta-atras/20261224T0915_k3xvyw_ren5_renta_anterior.down.sql
do $$
begin
  if (select count(*) from public.conta_renta_persona where account_id = 'c01a0000-0000-4000-8000-00000000000a') <> 4 then raise exception 'PRUEBA REN5 · 7: la vuelta atrás se lleva familias.'; end if;
  if to_regclass('public.conta_renta_anterior') is not null or to_regprocedure('public.conta_renta_anterior_cargar(uuid,jsonb)') is not null
     or exists (select 1 from pg_trigger where tgname = 'conta_renta_persona_rellenar')
     or pg_get_functiondef('public.conta_renta_quitar(uuid,uuid[])'::regprocedure) like '%renta_anterior%' then raise exception 'PRUEBA REN5 · 7: la vuelta atrás no deja lo de antes.'; end if;
  raise notice 'PRUEBA REN5: todo bien.';
end $$;
rollback;
