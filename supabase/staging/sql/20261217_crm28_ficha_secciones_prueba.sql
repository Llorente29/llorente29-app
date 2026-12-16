-- supabase/staging/sql/20261217_crm28_ficha_secciones_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba del CRM28 (20261217T1100_crm28_ficha_secciones), que el ensayo pone delante
-- en la misma sesión. Todo en una transacción con ROLLBACK. Nombra lo que cambia y añade:
-- public.conta_crm_cliente_campos(uuid) y public.conta_crm_cliente_datos(uuid, uuid) (cambian en caliente, misma firma),
-- public.conta_crm_cliente_campo_seccion(uuid, uuid, text), public.conta_crm_dato_ver(uuid, uuid, text),
-- public.conta_crm_cliente_seccion_defecto y public.conta_crm_dato_ver_apunte.
--
-- Cuenta A de la semilla C01 (administradora a1, empleada a7) y la B (b1). Datos inventados.
--   1 · Secciones: cada campo sale con la suya (la del catálogo o la elegida); elegir sección exige una de la lista.
--   2 · Lo delicado: ni el administrador lo recibe en los valores; «ver» lo enseña y apunta quién y cuándo (sin el valor).
--   3 · La empleada: no ve lo delicado, no lo «ve», no cambia secciones y no lee los apuntes.
--   4 · Otra cuenta (b1): no ve ni apunta nada de la A.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CRM28: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_dato_ver(uuid,uuid,text)') is null then raise exception 'PRUEBA CRM28 · 0: falta la 1100 delante.'; end if;
  if to_regprocedure('public.conta_crm_cliente_dato_guardar(uuid,uuid,text,jsonb)') is null then raise exception 'PRUEBA CRM28 · 0: falta la 1400 (CRM26) en esta base.'; end if;
end $$;

insert into public.conta_crm_plantilla (clave, nombre, descripcion, orden, contenido)
values ('asesoria', 'Asesoría y gestoría', 'Prueba CRM28', 10, '{}'::jsonb) on conflict (clave) do nothing;
insert into public.conta_crm_plantilla_cliente (plantilla, atributos)
values ('asesoria', '[{"clave": "tipo_cliente", "nombre": "Tipo de cliente", "tipo": "lista", "opciones": {"opciones": [{"clave": "autonomo", "nombre": "Autónomo"}, {"clave": "sociedad", "nombre": "Sociedad"}]}},
                      {"clave": "trabajadores", "nombre": "Trabajadores", "tipo": "numero"},
                      {"clave": "iban", "nombre": "IBAN", "tipo": "texto", "sensible": true}]')
on conflict (plantilla) do nothing;

create temporary table crm28 (k text primary key, ref uuid, j jsonb) on commit drop;
grant all on crm28 to authenticated, anon;

do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; p uuid;
begin
  insert into public.party (account_id, name, tax_id, source) values (a, 'Cliente Prueba Veintiocho SL', public.party_nif('B00000000'), 'manual') returning id into p;
  insert into crm28 values ('p1', p, null);
end $$;

-- ── 1 · Secciones (a1, administradora) ───────────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; c jsonb; v_id uuid;
begin
  perform public.conta_crm_cliente_sector(a, 'asesoria');
  c := public.conta_crm_cliente_campos(a);
  if (select x ->> 'seccion' from jsonb_array_elements(c -> 'campos') x where x ->> 'clave' = 'iban') is distinct from 'cobro' then
    raise exception 'PRUEBA CRM28 · 1a: el IBAN no sale en «cobro»: %', c -> 'campos';
  end if;
  if (select x ->> 'seccion' from jsonb_array_elements(c -> 'campos') x where x ->> 'clave' = 'tipo_cliente') is distinct from 'alta' then
    raise exception 'PRUEBA CRM28 · 1b: «Tipo de cliente» no sale en «alta».';
  end if;
  if (select x ->> 'seccion' from jsonb_array_elements(c -> 'campos') x where x ->> 'clave' = 'trabajadores') is distinct from 'laboral' then
    raise exception 'PRUEBA CRM28 · 1c: «Trabajadores» no sale en «laboral».';
  end if;
  -- Un campo de la cuenta, sin sección: «Otros datos» (nula) hasta que se elige.
  v_id := public.conta_crm_cliente_campo_guardar(a, null, 'Dato propio de prueba', 'texto', null, false);
  if (select x ->> 'seccion' from jsonb_array_elements(public.conta_crm_cliente_campos(a) -> 'campos') x where (x ->> 'id')::uuid = v_id) is not null then
    raise exception 'PRUEBA CRM28 · 1d: un campo nuevo sin sección sale con una.';
  end if;
  perform public.conta_crm_cliente_campo_seccion(a, v_id, 'socios');
  if (select x ->> 'seccion' from jsonb_array_elements(public.conta_crm_cliente_campos(a) -> 'campos') x where (x ->> 'id')::uuid = v_id) <> 'socios' then
    raise exception 'PRUEBA CRM28 · 1e: no queda la sección elegida.';
  end if;
  -- La elegida manda sobre la del catálogo.
  perform public.conta_crm_cliente_campo_seccion(a, (select id from public.conta_crm_atributo where account_id = a and clave = 'iban'), 'socios');
  if (select x ->> 'seccion' from jsonb_array_elements(public.conta_crm_cliente_campos(a) -> 'campos') x where x ->> 'clave' = 'iban') <> 'socios' then
    raise exception 'PRUEBA CRM28 · 1f: la sección elegida no manda sobre la del catálogo.';
  end if;
  begin perform public.conta_crm_cliente_campo_seccion(a, v_id, 'inventada'); raise exception 'PRUEBA CRM28 · 1g: acepta una sección que no existe.';
  exception when invalid_parameter_value then null; end;
  begin perform public.conta_crm_cliente_campo_seccion(a, v_id, null); raise exception 'PRUEBA CRM28 · 1h: acepta no elegir sección.';
  exception when invalid_parameter_value then null; end;
  begin perform public.conta_crm_cliente_campo_seccion(a, gen_random_uuid(), 'fiscal'); raise exception 'PRUEBA CRM28 · 1i: cambia un campo que no existe.';
  exception when no_data_found then null; end;
  perform public.conta_crm_cliente_campo_seccion(a, (select id from public.conta_crm_atributo where account_id = a and clave = 'iban'), 'cobro');
end $$;

-- ── 2 · Lo delicado y «ver» (a1) ─────────────────────────────────────────────────────────────────────────────
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; p uuid := (select ref from crm28 where k = 'p1'); d jsonb; v jsonb;
begin
  perform public.conta_crm_cliente_dato_guardar(a, p, 'tipo_cliente', '"sociedad"');
  perform public.conta_crm_cliente_dato_guardar(a, p, 'iban', '"ES00 0000 0000 0000 0000 0000"');
  d := public.conta_crm_cliente_datos(a, p);
  if (d -> 'datos') ? 'iban' then raise exception 'PRUEBA CRM28 · 2a: el administrador recibe el IBAN en los valores: %', d; end if;
  if not (d -> 'tapados') ? 'iban' or d ->> 'puede_ver' <> 'true' then raise exception 'PRUEBA CRM28 · 2b: «tapados» o «puede_ver» mal: %', d; end if;
  if d -> 'datos' ->> 'tipo_cliente' <> 'sociedad' then raise exception 'PRUEBA CRM28 · 2c: lo normal no sale.'; end if;
  if exists (select 1 from public.conta_crm_dato_ver_apunte where party_id = p) then raise exception 'PRUEBA CRM28 · 2d: hay apuntes antes de ver.'; end if;
  v := public.conta_crm_dato_ver(a, p, 'iban');
  if v #>> '{}' <> 'ES00 0000 0000 0000 0000 0000' then raise exception 'PRUEBA CRM28 · 2e: «ver» no da el IBAN: %', v; end if;
  if (select count(*) from public.conta_crm_dato_ver_apunte where party_id = p and clave = 'iban' and user_id = 'c01a0000-0000-4000-8000-0000000000a1') <> 1 then
    raise exception 'PRUEBA CRM28 · 2f: no apunta quién lo ve.';
  end if;
  if exists (select 1 from public.conta_crm_dato_ver_apunte where party_id = p and (to_jsonb(conta_crm_dato_ver_apunte)::text like '%ES00%')) then
    raise exception 'PRUEBA CRM28 · 2g: el apunte guarda el valor.';
  end if;
  -- Un dato que no es delicado no se apunta.
  perform public.conta_crm_dato_ver(a, p, 'tipo_cliente');
  if (select count(*) from public.conta_crm_dato_ver_apunte where party_id = p) <> 1 then raise exception 'PRUEBA CRM28 · 2h: apunta un dato que no es delicado.'; end if;
  begin perform public.conta_crm_dato_ver(a, p, 'no_existe'); raise exception 'PRUEBA CRM28 · 2i: «ver» un campo que no existe.';
  exception when no_data_found then null; end;
  begin perform public.conta_crm_dato_ver(a, gen_random_uuid(), 'iban'); raise exception 'PRUEBA CRM28 · 2j: «ver» de un cliente que no está.';
  exception when no_data_found then null; end;
end $$;

-- ── 3 · La empleada (a7) ─────────────────────────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a7', 'role', 'authenticated')::text, true);
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; p uuid := (select ref from crm28 where k = 'p1'); d jsonb;
begin
  d := public.conta_crm_cliente_datos(a, p);
  if (d -> 'datos') ? 'iban' or not (d -> 'tapados') ? 'iban' or d ->> 'puede_ver' <> 'false' then raise exception 'PRUEBA CRM28 · 3a: la empleada ve el IBAN o puede ver: %', d; end if;
  begin perform public.conta_crm_dato_ver(a, p, 'iban'); raise exception 'PRUEBA CRM28 · 3b: la empleada «ve» el IBAN.';
  exception when insufficient_privilege then null; end;
  begin perform public.conta_crm_cliente_campo_seccion(a, (select id from public.conta_crm_atributo where account_id = a and clave = 'iban'), 'fiscal');
    raise exception 'PRUEBA CRM28 · 3c: la empleada cambia la sección de un campo.';
  exception when insufficient_privilege then null; end;
  if exists (select 1 from public.conta_crm_dato_ver_apunte) then raise exception 'PRUEBA CRM28 · 3d: la empleada lee los apuntes.'; end if;
  begin insert into public.conta_crm_dato_ver_apunte (account_id, party_id, clave) values (a, p, 'iban'); raise exception 'PRUEBA CRM28 · 3e: se escribe un apunte a mano.';
  exception when insufficient_privilege then null; end;
end $$;

-- ── 4 · Otra cuenta (b1) ─────────────────────────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', json_build_object('sub', 'c01b0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; p uuid := (select ref from crm28 where k = 'p1');
begin
  begin perform public.conta_crm_dato_ver(a, p, 'iban'); raise exception 'PRUEBA CRM28 · 4a: la B «ve» un dato de la A.';
  exception when insufficient_privilege then null; end;
  begin perform public.conta_crm_cliente_campos(a); raise exception 'PRUEBA CRM28 · 4b: la B lee los campos de la A.';
  exception when insufficient_privilege then null; end;
  begin perform public.conta_crm_cliente_campo_seccion(a, gen_random_uuid(), 'fiscal'); raise exception 'PRUEBA CRM28 · 4c: la B cambia secciones de la A.';
  exception when insufficient_privilege then null; end;
  if exists (select 1 from public.conta_crm_dato_ver_apunte) then raise exception 'PRUEBA CRM28 · 4d: la B ve apuntes de la A.'; end if;
end $$;
select set_config('request.jwt.claims', '', true);
reset role;

do $$ begin raise notice 'PRUEBA CRM28 en verde.'; end $$;
rollback;
