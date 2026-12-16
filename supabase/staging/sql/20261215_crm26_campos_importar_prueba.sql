-- supabase/staging/sql/20261215_crm26_campos_importar_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba del CRM26 (20261215T1400_crm26_campos_importar, que solo añade), que el
-- ensayo pone delante en la misma sesión. Todo en una transacción con ROLLBACK. Nombra lo que añade:
-- public.conta_crm_plantilla_cliente, public.conta_crm_cliente_dato, public.conta_crm_importacion,
-- public._conta_crm_campos_admin(uuid), public._conta_crm_ve_sensibles(uuid), public._conta_crm_cliente_objeto(uuid),
-- public._conta_crm_clave_de(uuid, text), public._conta_crm_campo_valor(text, jsonb, text, jsonb),
-- public.conta_crm_cliente_campos(uuid), public.conta_crm_cliente_sector(uuid, text),
-- public.conta_crm_cliente_campo_guardar(uuid, uuid, text, text, text[], boolean),
-- public.conta_crm_cliente_campo_ocultar(uuid, uuid, boolean), public.conta_crm_cliente_campo_ordenar(uuid, uuid[]),
-- public.conta_crm_cliente_datos(uuid, uuid), public.conta_crm_cliente_dato_guardar(uuid, uuid, text, jsonb) y
-- public.conta_crm_clientes_importar(uuid, jsonb, text, boolean). La 1700 (arreglos) redefine esta y public._conta_crm_campo_valor(text, jsonb, text, jsonb).
--
-- Cuenta A de la semilla C01 (administradora a1, empleada a7) y la B (b1). Datos inventados (NIF de ceros con su letra).
--   1 · Sector: aplicar «asesoría» añade sus campos y los de todos; dos veces no duplica. Campo propio, lista, ocultar, ordenar.
--   2 · Valores: guardar (fecha, lista, número), nota de sistema; un valor que no casa se rechaza; vaciar.
--   3 · Sensibles: la empleada no ve el IBAN ni lo cambia, ni configura campos ni importa.
--   4 · Importar: la vista previa no deja nada; de verdad crea, completa por NIF y por correo, avisa del NIF malo, del
--       valor que no casa y del mismo nombre, y la fila sin nombre es un error. Queda el rastro.
--   5 · Permisos: la cuenta B no toca la A; nadie lee ni escribe los valores a mano.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CRM26: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_clientes_importar(uuid,jsonb,text,boolean)') is null then raise exception 'PRUEBA CRM26 · 0: falta la 1400 delante.'; end if;
  if to_regprocedure('public._conta_crm_ficha_puedo(uuid,uuid)') is null then raise exception 'PRUEBA CRM26 · 0: falta la 2012 (CRM24) en esta base.'; end if;
end $$;

-- El catálogo de sectores es de la CRM02; si esta base no lo tiene (la local no trae sus filas), se pone para la prueba.
insert into public.conta_crm_plantilla (clave, nombre, descripcion, orden, contenido)
values ('asesoria', 'Asesoría y gestoría', 'Prueba CRM26', 10, '{}'::jsonb) on conflict (clave) do nothing;
insert into public.conta_crm_plantilla_cliente (plantilla, atributos)
values ('asesoria', '[{"clave": "tipo_cliente", "nombre": "Tipo de cliente", "tipo": "lista", "opciones": {"opciones": [{"clave": "autonomo", "nombre": "Autónomo"}, {"clave": "sociedad", "nombre": "Sociedad"}]}},
                      {"clave": "fecha_alta", "nombre": "Fecha de alta en el despacho", "tipo": "fecha"},
                      {"clave": "trabajadores", "nombre": "Trabajadores", "tipo": "numero"},
                      {"clave": "iban", "nombre": "IBAN", "tipo": "texto", "sensible": true}]')
on conflict (plantilla) do nothing;

create temporary table crm26 (k text primary key, ref uuid, j jsonb) on commit drop;
grant all on crm26 to authenticated, anon;

do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; p uuid;
begin
  insert into public.party (account_id, name, tax_id, source) values (a, 'Cliente Prueba Veintiseis SL', public.party_nif('B00000000'), 'manual') returning id into p;
  insert into crm26 values ('p1', p, null);
  insert into public.party (account_id, name, source) values (a, 'Persona Inventada Fulanez', 'manual') returning id into p;
  insert into crm26 values ('p2', p, null);
  insert into public.conta_crm_cliente_dato (party_id, account_id, datos) values (p, a, '{"correo": "fulanez@ejemplo.invalid"}');
end $$;

-- ── 1 · Sector y campos (a1, administradora) ────────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; n int; c jsonb; v_id uuid; v_id2 uuid;
begin
  n := public.conta_crm_cliente_sector(a, 'asesoria');
  c := public.conta_crm_cliente_campos(a);
  if c ->> 'sector' <> 'asesoria' then raise exception 'PRUEBA CRM26 · 1a: el sector no queda (%).', c ->> 'sector'; end if;
  if not exists (select 1 from jsonb_array_elements(c -> 'campos') x where x ->> 'clave' = 'correo')
     or not exists (select 1 from jsonb_array_elements(c -> 'campos') x where x ->> 'clave' = 'tipo_cliente') then
    raise exception 'PRUEBA CRM26 · 1b: faltan los campos de todos o los del sector: %', c -> 'campos';
  end if;
  if public.conta_crm_cliente_sector(a, 'asesoria') <> 0 then raise exception 'PRUEBA CRM26 · 1c: aplicar dos veces añade campos.'; end if;
  v_id := public.conta_crm_cliente_campo_guardar(a, null, 'Régimen de IVA propio', 'lista', array['General', 'Módulos', 'general'], false);
  if (select jsonb_array_length(opciones -> 'opciones') from public.conta_crm_atributo where id = v_id) <> 2 then
    raise exception 'PRUEBA CRM26 · 1d: la lista no quita las opciones repetidas.';
  end if;
  if (select clave from public.conta_crm_atributo where id = v_id) <> 'regimen_de_iva_propio' then raise exception 'PRUEBA CRM26 · 1e: clave mal hecha.'; end if;
  begin
    perform public.conta_crm_cliente_campo_guardar(a, null, 'régimen de iva propio', 'texto', null, false);
    raise exception 'PRUEBA CRM26 · 1f: deja dos campos con el mismo nombre.';
  exception when unique_violation then null; end;
  -- Renombrar una opción conserva su clave; el tipo no cambia.
  perform public.conta_crm_cliente_campo_guardar(a, v_id, 'Régimen propio', 'texto', array['General', 'Estimación objetiva'], false);
  if (select tipo from public.conta_crm_atributo where id = v_id) <> 'lista' then raise exception 'PRUEBA CRM26 · 1g: cambió el tipo.'; end if;
  perform public.conta_crm_cliente_campo_ocultar(a, v_id, true);
  if not (select (x ->> 'oculto')::boolean from jsonb_array_elements(public.conta_crm_cliente_campos(a) -> 'campos') x where (x ->> 'id')::uuid = v_id) then
    raise exception 'PRUEBA CRM26 · 1h: no se oculta.';
  end if;
  select id into v_id2 from public.conta_crm_atributo where account_id = a and clave = 'iban';
  perform public.conta_crm_cliente_campo_ordenar(a, array[v_id2]);
  if (select (public.conta_crm_cliente_campos(a) -> 'campos' -> 0 ->> 'clave')) <> 'iban' then raise exception 'PRUEBA CRM26 · 1i: no ordena.'; end if;
end $$;

-- ── 2 · Valores ─────────────────────────────────────────────────────────────────────────────────────────────────
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; p uuid := (select ref from crm26 where k = 'p1'); d jsonb;
begin
  perform public.conta_crm_cliente_dato_guardar(a, p, 'fecha_alta', '"03/02/2025"');
  perform public.conta_crm_cliente_dato_guardar(a, p, 'tipo_cliente', '"sociedad"');
  perform public.conta_crm_cliente_dato_guardar(a, p, 'trabajadores', '"1.234,5"');
  perform public.conta_crm_cliente_dato_guardar(a, p, 'iban', '"ES00 0000 0000 0000 0000 0000"');
  d := public.conta_crm_cliente_datos(a, p) -> 'datos';
  if d ->> 'fecha_alta' <> '2025-02-03' or d ->> 'tipo_cliente' <> 'sociedad' or (d ->> 'trabajadores')::numeric <> 1234.5 or d ->> 'iban' is null then
    raise exception 'PRUEBA CRM26 · 2a: valores mal guardados: %', d;
  end if;
  if not exists (select 1 from public.conta_crm_cliente_nota where party_id = p and tipo = 'sistema' and texto like 'Cambió «Tipo de cliente»: vacío → Sociedad%') then
    raise exception 'PRUEBA CRM26 · 2b: falta la nota del cambio.';
  end if;
  if exists (select 1 from public.conta_crm_cliente_nota where party_id = p and texto like '%ES00%') then
    raise exception 'PRUEBA CRM26 · 2c: la nota apunta un dato delicado.';
  end if;
  begin perform public.conta_crm_cliente_dato_guardar(a, p, 'fecha_alta', '"31/02/2025"'); raise exception 'PRUEBA CRM26 · 2d: acepta una fecha imposible.';
  exception when invalid_parameter_value then null; end;
  begin perform public.conta_crm_cliente_dato_guardar(a, p, 'tipo_cliente', '"Cooperativa"'); raise exception 'PRUEBA CRM26 · 2e: acepta una opción que no existe.';
  exception when invalid_parameter_value then null; end;
  perform public.conta_crm_cliente_dato_guardar(a, p, 'trabajadores', '""');
  if (public.conta_crm_cliente_datos(a, p) -> 'datos') ? 'trabajadores' then raise exception 'PRUEBA CRM26 · 2f: no se vacía.'; end if;
end $$;

-- ── 3 · Sensibles y permisos de la empleada (a7) ────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a7', 'role', 'authenticated')::text, true);
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; p uuid := (select ref from crm26 where k = 'p1'); r jsonb;
begin
  r := public.conta_crm_cliente_datos(a, p);
  if (r -> 'datos') ? 'iban' or not (r -> 'tapados') ? 'iban' then raise exception 'PRUEBA CRM26 · 3a: la empleada ve el IBAN: %', r; end if;
  if r -> 'datos' ->> 'tipo_cliente' <> 'sociedad' then raise exception 'PRUEBA CRM26 · 3b: la empleada no ve lo normal.'; end if;
  begin perform public.conta_crm_cliente_dato_guardar(a, p, 'iban', '"ES11"'); raise exception 'PRUEBA CRM26 · 3c: la empleada cambia el IBAN.';
  exception when insufficient_privilege then null; end;
  begin perform public.conta_crm_cliente_campo_guardar(a, null, 'Otro', 'texto', null, false); raise exception 'PRUEBA CRM26 · 3d: la empleada crea campos.';
  exception when insufficient_privilege then null; end;
  begin perform public.conta_crm_clientes_importar(a, '[{"n": 2, "nombre": "X"}]', 'x.csv', true); raise exception 'PRUEBA CRM26 · 3e: la empleada importa.';
  exception when insufficient_privilege then null; end;
  begin perform 1 from public.conta_crm_cliente_dato limit 1; raise exception 'PRUEBA CRM26 · 3f: se lee la tabla a mano.';
  exception when insufficient_privilege then null; end;
end $$;

-- ── 4 · Importar (a1) ───────────────────────────────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; r jsonb; v_antes int; f jsonb;
  v_filas constant jsonb := jsonb_build_array(
    jsonb_build_object('n', 2, 'nombre', 'Importada Nueva Inventada SL', 'nif', '', 'correo', 'nueva@ejemplo.invalid', 'telefono', '600 000 000',
                       'campos', jsonb_build_object('tipo_cliente', 'Sociedad', 'fecha_alta', '2024-05-01', 'trabajadores', 'muchos')),
    jsonb_build_object('n', 3, 'nombre', 'Cliente Prueba Veintiseis SL', 'nif', 'b00000000', 'campos', jsonb_build_object('tipo_cliente', 'Autónomo', 'trabajadores', '3')),
    jsonb_build_object('n', 4, 'nombre', 'Otro nombre de Fulanez', 'correo', 'FULANEZ@ejemplo.invalid', 'campos', jsonb_build_object('fecha_alta', '01/01/2020')),
    jsonb_build_object('n', 5, 'nombre', '', 'nif', 'X0000000T'),
    jsonb_build_object('n', 6, 'nombre', 'Persona Inventada Fulánez', 'nif', '12345', 'correo', 'otra@ejemplo.invalid'),
    jsonb_build_object('n', 7, 'nombre', 'Repetida En El Fichero', 'correo', 'nueva@ejemplo.invalid'));
begin
  v_antes := (select count(*) from public.party where account_id = a);
  r := public.conta_crm_clientes_importar(a, v_filas, 'prueba.xlsx', true);
  if (select count(*) from public.party where account_id = a) <> v_antes or exists (select 1 from public.conta_crm_importacion where account_id = a) then
    raise exception 'PRUEBA CRM26 · 4a: la vista previa deja cosas.';
  end if;
  if (r ->> 'nuevos')::int <> 2 or (r ->> 'completados')::int <> 3 or (r ->> 'errores')::int <> 1 then
    raise exception 'PRUEBA CRM26 · 4b: la vista previa cuenta mal: %', r - 'detalle';
  end if;
  r := public.conta_crm_clientes_importar(a, v_filas, 'prueba.xlsx', false);
  if (r ->> 'nuevos')::int <> 2 or (r ->> 'completados')::int <> 3 or (r ->> 'errores')::int <> 1 or r ->> 'importacion' is null then
    raise exception 'PRUEBA CRM26 · 4c: la importación cuenta mal: %', r - 'detalle';
  end if;
  f := (select x from jsonb_array_elements(r -> 'detalle') x where (x ->> 'n')::int = 2);
  if f ->> 'accion' <> 'nuevo' or not exists (select 1 from jsonb_array_elements_text(f -> 'avisos') t where t like '%no es un número%') then
    raise exception 'PRUEBA CRM26 · 4d: fila 2: %', f;
  end if;
  if (public.conta_crm_cliente_datos(a, (f ->> 'party_id')::uuid) -> 'datos' ->> 'telefono') <> '+34600000000' then
    raise exception 'PRUEBA CRM26 · 4e: el teléfono no se normaliza.';
  end if;
  if not exists (select 1 from public.conta_crm_cliente_estado where party_id = (f ->> 'party_id')::uuid and estado = 'inactivo') then
    raise exception 'PRUEBA CRM26 · 4f: la nueva no tiene estado estimado.';
  end if;
  f := (select x from jsonb_array_elements(r -> 'detalle') x where (x ->> 'n')::int = 3);
  if f ->> 'accion' <> 'completar' or f ->> 'como' <> 'nif' or (f ->> 'party_id')::uuid <> (select ref from crm26 where k = 'p1')
     or not exists (select 1 from jsonb_array_elements_text(f -> 'avisos') t where t like '«Tipo de cliente» ya tiene otro valor%') then
    raise exception 'PRUEBA CRM26 · 4g: fila 3 (por NIF): %', f;
  end if;
  if (public.conta_crm_cliente_datos(a, (select ref from crm26 where k = 'p1')) -> 'datos' ->> 'tipo_cliente') <> 'sociedad'
     or (public.conta_crm_cliente_datos(a, (select ref from crm26 where k = 'p1')) -> 'datos' ->> 'trabajadores')::numeric <> 3 then
    raise exception 'PRUEBA CRM26 · 4h: completar pisa o no rellena lo vacío.';
  end if;
  f := (select x from jsonb_array_elements(r -> 'detalle') x where (x ->> 'n')::int = 4);
  if f ->> 'como' <> 'correo' or (f ->> 'party_id')::uuid <> (select ref from crm26 where k = 'p2') then raise exception 'PRUEBA CRM26 · 4i: fila 4 (por correo): %', f; end if;
  f := (select x from jsonb_array_elements(r -> 'detalle') x where (x ->> 'n')::int = 5);
  if f ->> 'accion' <> 'error' then raise exception 'PRUEBA CRM26 · 4j: la fila sin nombre no es error: %', f; end if;
  f := (select x from jsonb_array_elements(r -> 'detalle') x where (x ->> 'n')::int = 6);
  if f ->> 'accion' <> 'nuevo' or jsonb_array_length(f -> 'avisos') < 2 then raise exception 'PRUEBA CRM26 · 4k: fila 6 (NIF malo y mismo nombre): %', f; end if;
  f := (select x from jsonb_array_elements(r -> 'detalle') x where (x ->> 'n')::int = 7);
  if f ->> 'accion' <> 'completar' or f ->> 'como' <> 'correo' then raise exception 'PRUEBA CRM26 · 4l: repetida en el fichero: %', f; end if;
  if (select nuevos from public.conta_crm_importacion where id = (r ->> 'importacion')::uuid) <> 2 then raise exception 'PRUEBA CRM26 · 4m: sin rastro.'; end if;
end $$;

-- ── 4b · Arreglos de la revisión (1700): NIF extranjero y archivado, correo compartido con otro NIF, «1.500» ──────
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; r jsonb; f jsonb; v_arch uuid; v_p1 uuid := (select ref from crm26 where k = 'p1');
begin
  if to_regprocedure('public._conta_crm_campo_valor(text,jsonb,text,jsonb)') is null then raise exception 'PRUEBA CRM26 · 4b: falta la 1700.'; end if;
  insert into public.party (account_id, name, tax_id, source, archived_at) values (a, 'Archivada Inventada SL', public.party_nif('B00000000') || 'X', 'manual', now())
    on conflict do nothing;
  insert into public.party (account_id, name, tax_id, source, archived_at) values (a, 'Archivada Dos SL', public.party_nif('X1234567L'), 'manual', now()) returning id into v_arch;
  r := public.conta_crm_clientes_importar(a, jsonb_build_array(
         jsonb_build_object('n', 2, 'nombre', 'Quiere volver', 'nif', 'X1234567L'),
         jsonb_build_object('n', 3, 'nombre', 'SL del autonomo', 'nif', 'B00000000', 'correo', 'FULANEZ@ejemplo.invalid'),
         jsonb_build_object('n', 4, 'nombre', 'Sociedad Nueva Inventada', 'nif', 'A58818501', 'correo', 'fulanez@ejemplo.invalid'),
         jsonb_build_object('n', 5, 'nombre', 'Extranjera Uno', 'nif', 'Y1234567X'),
         jsonb_build_object('n', 6, 'nombre', 'Extranjera Dos', 'nif', 'Y1234567X'),
         jsonb_build_object('n', 7, 'nombre', 'Persona Inventada Fulánez', 'nif', '00000000T', 'correo', 'fulanez@ejemplo.invalid')), 'arreglos.csv', true);
  f := (select x from jsonb_array_elements(r -> 'detalle') x where (x ->> 'n')::int = 2);
  if f ->> 'accion' <> 'error' or f ->> 'error' not like '%archivado%' then raise exception 'PRUEBA CRM26 · 4b1: un NIF archivado no da error de fila: %', f; end if;
  f := (select x from jsonb_array_elements(r -> 'detalle') x where (x ->> 'n')::int = 3);
  if f ->> 'accion' <> 'completar' or f ->> 'como' <> 'nif' then raise exception 'PRUEBA CRM26 · 4b2: el NIF existente no gana: %', f; end if;
  f := (select x from jsonb_array_elements(r -> 'detalle') x where (x ->> 'n')::int = 4);
  if f ->> 'accion' <> 'nuevo' then raise exception 'PRUEBA CRM26 · 4b3: un correo compartido con otro NIF casa con el cliente equivocado: %', f; end if;
  f := (select x from jsonb_array_elements(r -> 'detalle') x where (x ->> 'n')::int = 7);
  if f ->> 'accion' <> 'completar' or not exists (select 1 from jsonb_array_elements_text(f -> 'avisos') t where t like 'No tenía NIF%') then
    raise exception 'PRUEBA CRM26 · 4b3b: el mismo nombre sin NIF no se completa con el NIF del fichero: %', f;
  end if;
  if (select (x ->> 'accion') from jsonb_array_elements(r -> 'detalle') x where (x ->> 'n')::int = 5) <> 'nuevo'
     or (select (x ->> 'accion') from jsonb_array_elements(r -> 'detalle') x where (x ->> 'n')::int = 6) <> 'completar' then
    raise exception 'PRUEBA CRM26 · 4b4: el mismo NIF extranjero en dos filas: %', r -> 'detalle';
  end if;
  if public._conta_crm_campo_valor('numero', '{}', 'N', '"1.500"') <> '1500'::jsonb or public._conta_crm_campo_valor('numero', '{}', 'N', '"1.500,5"') <> '1500.5'::jsonb then
    raise exception 'PRUEBA CRM26 · 4b5: «1.500» mal leído.';
  end if;
  -- Un p_probar nulo no importa.
  r := public.conta_crm_clientes_importar(a, jsonb_build_array(jsonb_build_object('n', 2, 'nombre', 'Nula Inventada')), 'nulo.csv', null);
  if (r ->> 'probar')::boolean is distinct from true or exists (select 1 from public.party where account_id = a and name = 'Nula Inventada') then
    raise exception 'PRUEBA CRM26 · 4b6: p_probar nulo importa de verdad.';
  end if;
end $$;

-- ── 5 · Otra cuenta (b1) ────────────────────────────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', json_build_object('sub', 'c01b0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; p uuid := (select ref from crm26 where k = 'p1');
begin
  begin perform public.conta_crm_cliente_datos(a, p); raise exception 'PRUEBA CRM26 · 5a: la B lee la A.';
  exception when insufficient_privilege then null; end;
  begin perform public.conta_crm_cliente_dato_guardar(a, p, 'fecha_alta', '"2020-01-01"'); raise exception 'PRUEBA CRM26 · 5b: la B escribe en la A.';
  exception when insufficient_privilege then null; end;
  begin perform public.conta_crm_clientes_importar(a, '[{"n": 2, "nombre": "X"}]', 'x.csv', false); raise exception 'PRUEBA CRM26 · 5c: la B importa en la A.';
  exception when insufficient_privilege then null; end;
  if exists (select 1 from public.conta_crm_importacion) then raise exception 'PRUEBA CRM26 · 5d: la B ve importaciones de la A.'; end if;
end $$;
select set_config('request.jwt.claims', '', true);
reset role;

do $$ begin raise notice 'PRUEBA CRM26 en verde.'; end $$;
rollback;
