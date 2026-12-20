-- supabase/staging/sql/20261219_crmorg5_montar_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba del CRMORG5 (20261219T2130_crmorg5_montar y su 2140), detrás de los
-- PR 1, 2 y 3 del organigrama. Todo en una transacción con ROLLBACK. Nombra lo que añade:
-- public.conta_crm_montar_datos(uuid), public.conta_crm_montar(uuid, jsonb), public.conta_crm_montar_deshacer(uuid, uuid),
-- y la tabla public.conta_crm_montaje.
--
-- Cuenta A de la semilla C01 (administradora a1, empleada a6) y la B. Datos inventados.
--   1 · Los datos: con Bitrix24, cada persona trae sus departamentos y lo que llevaba por área.
--   2 · Montar: un equipo por área (adopta el copiado de Bitrix24 sin área, crea los que faltan), su jefe, la gente con
--       su capacidad, la correspondencia de Bitrix24 y la frase «Listo: …».
--   3 · Montar otra vez con lo mismo no crea equipos nuevos.
--   4 · Deshacer: todo como estaba (y solo el último).
--   5 · Seguridad: anon no llama a nada; una empleada no monta; otra cuenta no se cuela.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CRMORG5: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_montar(uuid, jsonb)') is null then raise exception 'PRUEBA CRMORG5 · 0: falta la 2130 delante.'; end if;
end $$;

create temporary table og5 (k text primary key, ref uuid, n int) on commit drop;
grant all on og5 to authenticated, anon, service_role;

-- Bitrix24 inventado: «Contabilidad» (jefa bx91) y «Dirección»; dos personas suyas, y un departamento ya copiado.
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; p1 uuid; p2 uuid; d uuid;
begin
  -- Staging ya tiene clientes y áreas en la cuenta A: se mide contra lo que hay antes.
  insert into og5 (k, n) select 'contable_antes', count(distinct r.party_id) from public.conta_crm_cliente_responsable r
   where r.account_id = a and r.area = 'contable' and r.estado in ('vigente', 'propuesta') and r.descartada_por is null;
  insert into og5 (k, n) select 'bitrix_antes', count(*) from public.conta_crm_bitrix_departamento b where b.account_id = a;
  insert into public.conta_crm_bitrix_departamento (account_id, bitrix_id, nombre, jefe, orden) values
    (a, 'dx1', 'Contabilidad', 'bx91', 1), (a, 'dx2', 'Dirección', null, 2);
  insert into public.conta_crm_bitrix_usuario (account_id, bitrix_id, nombre, activo, tipo, departamentos) values
    (a, 'bx91', 'Carmen Inventada', true, 'employee', array['dx1']),
    (a, 'bx92', 'Tomás Inventado', true, 'employee', array['dx1', 'dx2']);
  insert into public.conta_crm_departamento (account_id, nombre) values (a, 'Contabilidad') returning id into d;
  insert into public.conta_crm_departamento_bitrix (account_id, bitrix_id, departamento_id) values (a, 'dx1', d);
  insert into public.party (account_id, name, tax_id, source) values (a, 'Cliente Prueba Montar Uno SL', public.party_nif('B00000050'), 'manual') returning id into p1;
  insert into public.party (account_id, name, tax_id, source) values (a, 'Cliente Prueba Montar Dos SL', public.party_nif('B00000051'), 'manual') returning id into p2;
  insert into public.conta_crm_cliente_responsable (account_id, party_id, area, estado, origen, bitrix_usuario, bitrix_campo)
    values (a, p1, 'contable', 'propuesta', 'bitrix', 'bx91', 'ASSIGNED_BY_ID'), (a, p2, 'contable', 'propuesta', 'bitrix', 'bx91', 'ASSIGNED_BY_ID');
  insert into og5 values ('d', d);
end $$;

select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;

-- ── 1 · Los datos ────────────────────────────────────────────────────────────────────────────────────────────────
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; j jsonb; c jsonb;
begin
  j := public.conta_crm_montar_datos(a);
  if not (j ->> 'con_bitrix')::boolean then raise exception 'PRUEBA CRMORG5 · 1a: hay Bitrix24. Sale %', j ->> 'con_bitrix'; end if;
  select x into c from jsonb_array_elements(j -> 'personas') x where x ->> 'bitrix_id' = 'bx91';
  if c is null or (c -> 'llevaba' ->> 'contable')::int is distinct from 2 or c -> 'bitrix_departamentos' <> '["dx1"]' then
    raise exception 'PRUEBA CRMORG5 · 1b: Carmen llevaba 2 de Contable en dx1. Sale %', c;
  end if;
  if (j -> 'clientes_por_area' ->> 'contable')::int is distinct from (select n from og5 where k = 'contable_antes') + 2 then raise exception 'PRUEBA CRMORG5 · 1c: clientes por área. Sale %', j -> 'clientes_por_area'; end if;
  if jsonb_array_length(j -> 'bitrix') <> (select n from og5 where k = 'bitrix_antes') + 2 then raise exception 'PRUEBA CRMORG5 · 1d: dos departamentos de Bitrix24 más'; end if;
end $$;

-- ── 2 · Montar ───────────────────────────────────────────────────────────────────────────────────────────────────
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; j jsonb; v_plan jsonb; n int; d uuid; jefe uuid; pc uuid;
begin
  v_plan := jsonb_build_object(
    'areas', '["general","contable","laboral"]'::jsonb,
    'bitrix', '[{"bitrix_id":"dx1","area":"contable"},{"bitrix_id":"dx2","area":"general"}]'::jsonb,
    'personas', jsonb_build_array(
      jsonb_build_object('clave', 'b:bx91', 'areas', '[{"area":"contable","capacidad":10}]'::jsonb, 'jefe_de', '["contable"]'::jsonb),
      jsonb_build_object('clave', 'b:bx92', 'areas', '[{"area":"contable","capacidad":null},{"area":"general","capacidad":"20"}]'::jsonb, 'jefe_de', '[]'::jsonb),
      jsonb_build_object('clave', 'u:c01a0000-0000-4000-8000-0000000000a6', 'areas', '[{"area":"laboral","capacidad":30}]'::jsonb, 'jefe_de', '["laboral"]'::jsonb)));
  j := public.conta_crm_montar(a, v_plan);
  if j ->> 'frase' !~ '^Listo: 3 áreas, 3 personas y \d+ clientes? repartidos?\.$' or (j ->> 'clientes')::int < 2 then raise exception 'PRUEBA CRMORG5 · 2a: la frase. Sale %', j; end if;
  -- Ligado a los datos de la propia prueba: el jefe del equipo de Laboral es la persona sembrada u:…a6 (y las tres personas sembradas quedan en 4 filas de área: bx91 Contable, bx92 Contable y General, a6 Laboral).
  if not exists (select 1 from public.conta_crm_departamento d join public.conta_crm_persona pe on pe.id = d.responsable_id and pe.account_id = a
                  where d.account_id = a and d.borrado_at is null and d.area = 'laboral' and pe.user_id = 'c01a0000-0000-4000-8000-0000000000a6')
     or (select count(*) from public.conta_crm_persona_area pa join public.conta_crm_persona pe on pe.id = pa.persona_id
          where pa.account_id = a and (pe.bitrix_id in ('bx91', 'bx92') or pe.user_id = 'c01a0000-0000-4000-8000-0000000000a6')) <> 4 then
    raise exception 'PRUEBA CRMORG5 · 2b: un equipo por área elegida. Sale %', j;
  end if;
  insert into og5 values ('m1', (j ->> 'id')::uuid);
  select d2.area, d2.responsable_id into strict n, jefe from (select 1) z, lateral (select 0 as area, responsable_id from public.conta_crm_departamento where id = (select ref from og5 where k = 'd')) d2;
  select pe.id into pc from public.conta_crm_persona pe where pe.account_id = a and pe.bitrix_id = 'bx91';
  if (select nombre from public.conta_crm_persona where id = pc) is distinct from 'Carmen Inventada' then
    raise exception 'PRUEBA CRMORG5 · 2c0: la ficha creada lleva el nombre que se ve en Equipo';
  end if;
  if (select area from public.conta_crm_departamento where id = (select ref from og5 where k = 'd')) <> 'contable' or jefe is distinct from pc then
    raise exception 'PRUEBA CRMORG5 · 2c: Contabilidad es de Contable y su jefa es Carmen';
  end if;
  select count(*) into n from public.conta_crm_persona_area pa where pa.account_id = a
     and pa.persona_id = (select id from public.conta_crm_persona where account_id = a and bitrix_id = 'bx92');
  if n <> 2 then raise exception 'PRUEBA CRMORG5 · 2d: Tomás en dos áreas. Sale %', n; end if;
  select d2.id into d from public.conta_crm_departamento_bitrix m join public.conta_crm_departamento d2 on d2.id = m.departamento_id
   where m.account_id = a and m.bitrix_id = 'dx2' and d2.area = 'general';
  if d is null then raise exception 'PRUEBA CRMORG5 · 2e: «Dirección» corresponde al equipo de General'; end if;
  if (select d3.area from public.conta_crm_persona pe join public.conta_crm_departamento d3 on d3.id = pe.departamento_id
       where pe.account_id = a and pe.user_id = 'c01a0000-0000-4000-8000-0000000000a6') is distinct from 'laboral' then
    raise exception 'PRUEBA CRMORG5 · 2f: a6 queda en el departamento de Laboral';
  end if;
  begin perform public.conta_crm_montar(a, '{"areas":["marketing"]}');
    raise exception 'PRUEBA CRMORG5 · 2g: un área inventada no vale';
  exception when sqlstate '22023' then null; end;
  begin perform public.conta_crm_montar(a, '{"areas":["fiscal"],"personas":[{"clave":"b:bx91","areas":[{"area":"renta"}]}]}');
    raise exception 'PRUEBA CRMORG5 · 2h: un área no elegida no vale';
  exception when sqlstate '22023' then null; end;

  -- ── 3 · Otra vez lo mismo: ningún equipo nuevo ─────────────────────────────────────────────────────────────────
  j := public.conta_crm_montar(a, v_plan);
  if (j ->> 'equipos_nuevos')::int <> 0 then raise exception 'PRUEBA CRMORG5 · 3a: segunda vez, sin equipos nuevos. Sale %', j; end if;
  insert into og5 values ('m2', (j ->> 'id')::uuid);
end $$;

-- ── 4 · Deshacer ─────────────────────────────────────────────────────────────────────────────────────────────────
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; j jsonb;
begin
  begin perform public.conta_crm_montar_deshacer(a, (select ref from og5 where k = 'm1'));
    raise exception 'PRUEBA CRMORG5 · 4a: solo se deshace el último';
  exception when sqlstate '22023' then null; end;
  j := public.conta_crm_montar_deshacer(a, (select ref from og5 where k = 'm2'));
  j := public.conta_crm_montar_deshacer(a, (select ref from og5 where k = 'm1'));
  if exists (select 1 from public.conta_crm_persona_area pa join public.conta_crm_persona pe on pe.id = pa.persona_id
              where pa.account_id = a and pe.bitrix_id in ('bx91', 'bx92')) then raise exception 'PRUEBA CRMORG5 · 4b: sin áreas, como antes'; end if;
  if (select area from public.conta_crm_departamento where id = (select ref from og5 where k = 'd')) is not null
     or (select responsable_id from public.conta_crm_departamento where id = (select ref from og5 where k = 'd')) is not null then
    raise exception 'PRUEBA CRMORG5 · 4c: Contabilidad sin área ni jefe, como antes';
  end if;
  if exists (select 1 from public.conta_crm_montaje m, jsonb_array_elements(m.antes -> 'departamentos_creados') e
               join public.conta_crm_departamento d on d.id = (e #>> '{}')::uuid
              where m.id = (select ref from og5 where k = 'm1') and d.borrado_at is null) then
    raise exception 'PRUEBA CRMORG5 · 4d: los equipos creados, fuera';
  end if;
  if exists (select 1 from public.conta_crm_persona where account_id = a and bitrix_id in ('bx91', 'bx92')) then
    raise exception 'PRUEBA CRMORG5 · 4g: las fichas que creó, fuera';
  end if;
  if exists (select 1 from public.conta_crm_departamento_bitrix where account_id = a and bitrix_id = 'dx2') then
    raise exception 'PRUEBA CRMORG5 · 4e: «Dirección» sin correspondencia, como antes';
  end if;
  if (select departamento_id from public.conta_crm_departamento_bitrix where account_id = a and bitrix_id = 'dx1') <> (select ref from og5 where k = 'd') then
    raise exception 'PRUEBA CRMORG5 · 4f: «Contabilidad» sigue con el suyo';
  end if;
end $$;

-- ── 5 · Seguridad ────────────────────────────────────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a6', 'role', 'authenticated')::text, true);
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
begin
  begin perform public.conta_crm_montar(a, '{"areas":["general"]}'); raise exception 'PRUEBA CRMORG5 · 5a: una empleada no monta';
  exception when sqlstate '42501' then null; end;
  begin perform public.conta_crm_montar_datos(a); raise exception 'PRUEBA CRMORG5 · 5b: una empleada no lee los datos';
  exception when sqlstate '42501' then null; end;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$
begin
  begin perform public.conta_crm_montar('c01b0000-0000-4000-8000-00000000000b', '{"areas":["general"]}'); raise exception 'PRUEBA CRMORG5 · 5c: otra cuenta, no';
  exception when sqlstate '42501' then null; end;
end $$;
reset role;
set local role anon;
do $$
begin
  begin perform public.conta_crm_montar_datos('c01a0000-0000-4000-8000-00000000000a'); raise exception 'PRUEBA CRMORG5 · 5d: anon no lee';
  exception when insufficient_privilege then null; end;
  begin perform public.conta_crm_montar('c01a0000-0000-4000-8000-00000000000a', '{}'); raise exception 'PRUEBA CRMORG5 · 5e: anon no monta';
  exception when insufficient_privilege then null; end;
  begin perform public.conta_crm_montar_deshacer('c01a0000-0000-4000-8000-00000000000a', gen_random_uuid()); raise exception 'PRUEBA CRMORG5 · 5f: anon no deshace';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

do $$ begin raise notice 'PRUEBA CRMORG5: todo bien.'; end $$;
rollback;
