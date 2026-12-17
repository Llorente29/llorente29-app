-- supabase/staging/sql/20261217_fd10_responsables_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba del FD10 (20261217T1530_fd10_responsables), que el ensayo pone delante
-- en la misma sesión. Todo en una transacción con ROLLBACK. Nombra lo que añade:
-- public.conta_crm_cliente_responsable, public.conta_crm_bitrix_campo_area, public.conta_crm_responsable_de(uuid, uuid, text),
-- public.conta_crm_cliente_responsables(uuid, uuid), public.conta_crm_cliente_responsable_poner(uuid, uuid, text, uuid),
-- public.conta_crm_cliente_responsable_aceptar(uuid, uuid, text), public.conta_crm_cliente_responsable_descartar(uuid, uuid, text),
-- public.conta_crm_bitrix_campo_area_proponer(uuid), public.conta_crm_bitrix_campo_area_guardar(uuid, text, text),
-- public.conta_crm_cliente_responsable_proponer(uuid) y la que cambia: public.conta_crm_cartera_de(uuid, uuid).
--
-- Cuenta A de la semilla C01 (administradora a1, empleadas a6 y a7) y la B (b1). Datos inventados.
--   1 · Sin nada asignado: manda el responsable de sus fichas del CRM; con dos distintos, nadie (y lo dice).
--   2 · El mapa de Bitrix24 por la etiqueta (laboral y fiscal; dos campos de «contable» no se proponen) y las propuestas:
--       la de general (usuario unido) se acepta; la de laboral (sin usuario en Sumied) no, y se descarta sin volver.
--   3 · Poner y quitar: el área manda sobre el general; el historial guarda el anterior; nunca dos vigentes.
--   4 · Quien está de baja se salta y se dice. Una persona sin usuario activo no se puede poner.
--   5 · La empleada no cambia lo que lleva otra; otra cuenta (b1) no ve ni cambia nada de la A.
--   6 · La administradora de la A no cuelga nada de un cliente de la B pasando su propia cuenta (el cliente se comprueba).
--   7 · conta_crm_cartera_de (misma firma que la de FD12a): el general y el de un área lo tienen; quien solo sale en una ficha
--       del CRM pero no lo lleva, no; una cartera vacía es vacía; otra cuenta no se cuela.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA FD10: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_responsable_de(uuid,uuid,text)') is null then raise exception 'PRUEBA FD10 · 0: falta la 1530 delante.'; end if;
end $$;

create temporary table fd10 (k text primary key, ref uuid, j jsonb) on commit drop;
grant all on fd10 to authenticated, anon;

-- El cliente, dos fichas del CRM, su empresa en la copia de Bitrix24 y lo medido del portal (todo inventado).
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; p uuid; o uuid; r1 uuid;
begin
  insert into public.party (account_id, name, tax_id, source) values (a, 'Cliente Prueba Diez SL', public.party_nif('B00000010'), 'manual') returning id into p;
  insert into public.conta_crm_objeto (account_id, clave, nombre, nombre_plural) values (a, 'fd10_cliente', 'Cliente FD10', 'Clientes FD10') returning id into o;
  insert into public.conta_crm_registro (account_id, objeto_id, titulo, party_id, responsable_id)
    values (a, o, 'Cliente Prueba Diez (ficha 1)', p, 'c01a0000-0000-4000-8000-0000000000a7') returning id into r1;
  insert into public.conta_crm (account_id, crm, entorno, campos_medidos) values (a, 'bitrix24', 'pruebas', jsonb_build_object(
    'ASSIGNED_BY_ID', jsonb_build_object('type', 'user', 'title', 'Responsable'),
    'UF_CRM_FD10LAB', jsonb_build_object('type', 'employee', 'formLabel', 'Responsable Laboral'),
    'UF_CRM_FD10FIS', jsonb_build_object('type', 'employee', 'formLabel', 'Gestor fiscal'),
    'UF_CRM_FD10CO1', jsonb_build_object('type', 'employee', 'formLabel', 'Contable'),
    'UF_CRM_FD10CO2', jsonb_build_object('type', 'employee', 'formLabel', 'Contabilidad (antiguo)'),
    'UF_CRM_FD10TXT', jsonb_build_object('type', 'string', 'formLabel', 'Laboral: notas')))
  on conflict do nothing;
  insert into public.conta_crm_bitrix_usuario (account_id, bitrix_id, nombre, user_id) values
    (a, '9101', 'Ana Prueba', 'c01a0000-0000-4000-8000-0000000000a1'), (a, '9102', 'Luis Ejemplo', null)
  on conflict do nothing;
  insert into public.conta_crm_bitrix_crudo (account_id, tipo, bitrix_id, datos, huella)
    values (a, 'company', '99010', '{"ASSIGNED_BY_ID": "9101", "UF_CRM_FD10LAB": "9102", "UF_CRM_FD10FIS": ""}'::jsonb, 'fd10');
  insert into public.conta_crm_fuente (account_id, crm, tipo, externo_id, party_id, nombre) values (a, 'bitrix24', 'company', '99010', p, 'Cliente Prueba Diez SL');
  insert into fd10 values ('p', p, null), ('o', o, null), ('r1', r1, null);
  insert into public.party (account_id, name, tax_id, source) values ('c01b0000-0000-4000-8000-00000000000b', 'Cliente Prueba Once SL', public.party_nif('B00000011'), 'manual') returning id into p;
  insert into fd10 values ('pb', p, null);
end $$;

-- ── 1 · Sin nada asignado ─────────────────────────────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; p uuid := (select ref from fd10 where k = 'p'); d record;
begin
  select * into d from public.conta_crm_responsable_de(a, p, 'laboral');
  if d.user_id is distinct from 'c01a0000-0000-4000-8000-0000000000a7'::uuid or d.fuente <> 'fichas' then
    raise exception 'PRUEBA FD10 · 1a: sin nada, manda el de sus fichas (a7, fichas). Sale % / %', d.user_id, d.fuente;
  end if;
  begin perform * from public.conta_crm_responsable_de(a, p, 'marketing'); raise exception 'PRUEBA FD10 · 1b: un área desconocida tenía que fallar';
  exception when sqlstate '22023' then null; end;
end $$;
reset role;
insert into public.conta_crm_registro (account_id, objeto_id, titulo, party_id, responsable_id)
  select 'c01a0000-0000-4000-8000-00000000000a', (select ref from fd10 where k = 'o'), 'Cliente Prueba Diez (ficha 2)', (select ref from fd10 where k = 'p'), 'c01a0000-0000-4000-8000-0000000000a6';
set local role authenticated;
do $$
declare d record;
begin
  select * into d from public.conta_crm_responsable_de('c01a0000-0000-4000-8000-00000000000a', (select ref from fd10 where k = 'p'), 'fiscal');
  if d.user_id is not null or d.fuente <> 'nadie' or d.aviso not like '%2 responsables distintos%' then
    raise exception 'PRUEBA FD10 · 1c: con dos fichas que no dicen lo mismo, nadie y el porqué. Sale % / % / %', d.user_id, d.fuente, d.aviso;
  end if;
end $$;

-- ── 2 · El mapa y las propuestas de Bitrix24 ─────────────────────────────────────────────────────────────────────
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; p uuid := (select ref from fd10 where k = 'p'); j jsonb; n integer;
begin
  j := public.conta_crm_bitrix_campo_area_proponer(a);
  select count(*) into n from public.conta_crm_bitrix_campo_area where account_id = a;
  if n <> 3 or not exists (select 1 from public.conta_crm_bitrix_campo_area where account_id = a and campo = 'UF_CRM_FD10LAB' and area = 'laboral' and estado = 'propuesto')
     or not exists (select 1 from public.conta_crm_bitrix_campo_area where account_id = a and campo = 'UF_CRM_FD10FIS' and area = 'fiscal')
     or not exists (select 1 from public.conta_crm_bitrix_campo_area where account_id = a and campo = 'ASSIGNED_BY_ID' and area = 'general')
     or exists (select 1 from public.conta_crm_bitrix_campo_area where account_id = a and area = 'contable') then
    raise exception 'PRUEBA FD10 · 2a: el mapa tenía que ser general, laboral y fiscal (dos de contable = ninguno; el de texto, fuera). Sale %', j;
  end if;
  j := public.conta_crm_cliente_responsable_proponer(a);
  if (j ->> 'propuestas')::int <> 2 or (j ->> 'sin_usuario')::int <> 1 then
    raise exception 'PRUEBA FD10 · 2b: dos propuestas (general con usuario, laboral sin). Sale %', j;
  end if;
  -- La propuesta no cambia quién lo lleva hasta que se acepta.
  if (select fuente from public.conta_crm_responsable_de(a, p, 'general')) <> 'nadie' then
    raise exception 'PRUEBA FD10 · 2c: una propuesta no manda hasta aceptarla';
  end if;
  j := public.conta_crm_cliente_responsable_aceptar(a, p, 'general');
  if (j ->> 'despues')::uuid is distinct from 'c01a0000-0000-4000-8000-0000000000a1'::uuid then raise exception 'PRUEBA FD10 · 2d: aceptar general → a1. Sale %', j; end if;
  if (select origen from public.conta_crm_cliente_responsable where account_id = a and party_id = p and area = 'general' and estado = 'vigente') <> 'bitrix' then
    raise exception 'PRUEBA FD10 · 2e: lo aceptado guarda su origen (bitrix)';
  end if;
  begin perform public.conta_crm_cliente_responsable_aceptar(a, p, 'laboral'); raise exception 'PRUEBA FD10 · 2f: sin usuario en Sumied no se acepta';
  exception when sqlstate '22023' then null; end;
  perform public.conta_crm_cliente_responsable_descartar(a, p, 'laboral');
  j := public.conta_crm_cliente_responsable_proponer(a);
  if (j ->> 'propuestas')::int <> 0 then
    raise exception 'PRUEBA FD10 · 2g: rehacer no vuelve a proponer lo descartado ni donde ya hay vigente. Sale %', j;
  end if;
  -- El mapa lo confirma o descarta el administrador.
  perform public.conta_crm_bitrix_campo_area_guardar(a, 'UF_CRM_FD10FIS', null);
  if (select estado from public.conta_crm_bitrix_campo_area where account_id = a and campo = 'UF_CRM_FD10FIS') <> 'descartado' then
    raise exception 'PRUEBA FD10 · 2h: descartar un campo del mapa';
  end if;
end $$;

-- ── 3 · Poner y quitar ───────────────────────────────────────────────────────────────────────────────────────────
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; p uuid := (select ref from fd10 where k = 'p'); j jsonb; d record; n integer;
begin
  if (select user_id from public.conta_crm_responsable_de(a, p, 'laboral')) is distinct from 'c01a0000-0000-4000-8000-0000000000a1'::uuid then
    raise exception 'PRUEBA FD10 · 3a: sin el de laboral, manda el general (a1)';
  end if;
  j := public.conta_crm_cliente_responsable_poner(a, p, 'laboral', 'c01a0000-0000-4000-8000-0000000000a6');
  select * into d from public.conta_crm_responsable_de(a, p, 'laboral');
  if d.user_id is distinct from 'c01a0000-0000-4000-8000-0000000000a6'::uuid or d.fuente <> 'area' then raise exception 'PRUEBA FD10 · 3b: el área manda. Sale % / %', d.user_id, d.fuente; end if;
  j := public.conta_crm_cliente_responsable_poner(a, p, 'laboral', 'c01a0000-0000-4000-8000-0000000000a7');
  if (j ->> 'antes')::uuid is distinct from 'c01a0000-0000-4000-8000-0000000000a6'::uuid then raise exception 'PRUEBA FD10 · 3c: devuelve el de antes. Sale %', j; end if;
  select count(*) into n from public.conta_crm_cliente_responsable where account_id = a and party_id = p and area = 'laboral' and estado = 'anterior' and hasta_at is not null;
  if n <> 1 then raise exception 'PRUEBA FD10 · 3d: el historial guarda el anterior (1). Sale %', n; end if;
  select count(*) into n from public.conta_crm_cliente_responsable where account_id = a and party_id = p and area = 'laboral' and estado = 'vigente';
  if n <> 1 then raise exception 'PRUEBA FD10 · 3e: un solo vigente por área. Sale %', n; end if;
  j := public.conta_crm_cliente_responsable_poner(a, p, 'laboral', null);
  if (select fuente from public.conta_crm_responsable_de(a, p, 'laboral')) <> 'general' then raise exception 'PRUEBA FD10 · 3f: quitar el de área devuelve al general'; end if;
  select count(*) into n from public.conta_crm_cliente_responsables(a, p);
  if n <> 5 or not (select bool_and(puede_cambiar) from public.conta_crm_cliente_responsables(a, p)) then raise exception 'PRUEBA FD10 · 3g: cinco áreas y la administradora puede cambiar'; end if;
  -- Escribir a mano en la tabla no se puede (solo por las funciones).
  begin insert into public.conta_crm_cliente_responsable (account_id, party_id, area, user_id, estado, origen) values (a, p, 'renta', 'c01a0000-0000-4000-8000-0000000000a1', 'vigente', 'sumied');
    raise exception 'PRUEBA FD10 · 3h: escribir a mano tenía que fallar';
  exception when insufficient_privilege then null; end;
  begin perform public.conta_crm_cliente_responsable_poner(a, p, 'renta', 'c01b0000-0000-4000-8000-0000000000b1');
    raise exception 'PRUEBA FD10 · 3i: alguien de otra cuenta no puede llevar este cliente';
  exception when sqlstate '22023' then null; end;
end $$;

-- ── 4 · Quien está de baja se salta ──────────────────────────────────────────────────────────────────────────────
reset role;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; p uuid := (select ref from fd10 where k = 'p'); d record;
begin
  perform public.conta_crm_cliente_responsable_poner(a, p, 'renta', 'c01a0000-0000-4000-8000-0000000000a8');
  update public.user_profiles set active = false where account_id = a and user_id = 'c01a0000-0000-4000-8000-0000000000a8';
  select * into d from public.conta_crm_responsable_de(a, p, 'renta');
  if d.user_id is distinct from 'c01a0000-0000-4000-8000-0000000000a1'::uuid or d.fuente <> 'general' or d.aviso is null then
    raise exception 'PRUEBA FD10 · 4: el de renta de baja → el general, con aviso. Sale % / % / %', d.user_id, d.fuente, d.aviso;
  end if;
  update public.user_profiles set active = true where account_id = a and user_id = 'c01a0000-0000-4000-8000-0000000000a8';
end $$;

-- ── 5 · La empleada y otra cuenta ────────────────────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a7', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; p uuid := (select ref from fd10 where k = 'p');
begin
  if public._conta_crm_cambio() <> 'todo' then
    begin perform public.conta_crm_cliente_responsable_poner(a, p, 'fiscal', 'c01a0000-0000-4000-8000-0000000000a7');
      raise exception 'PRUEBA FD10 · 5a: la empleada no cambia un cliente que lleva otra (a1)';
    exception when insufficient_privilege then null; end;
  end if;
  begin perform public.conta_crm_bitrix_campo_area_proponer(a); raise exception 'PRUEBA FD10 · 5b: el mapa es solo del administrador';
  exception when insufficient_privilege then null; end;
  if (select user_id from public.conta_crm_responsable_de(a, p, 'contable')) is null then raise exception 'PRUEBA FD10 · 5c: la empleada sí lee quién lo lleva'; end if;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'c01b0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; p uuid := (select ref from fd10 where k = 'p');
begin
  if exists (select 1 from public.conta_crm_cliente_responsable where account_id = a) then raise exception 'PRUEBA FD10 · 5d: otra cuenta no ve los responsables de la A'; end if;
  begin perform * from public.conta_crm_responsable_de(a, p, 'general'); raise exception 'PRUEBA FD10 · 5e: otra cuenta no pregunta por la A';
  exception when insufficient_privilege then null; end;
  begin perform public.conta_crm_cliente_responsable_poner(a, p, 'general', 'c01b0000-0000-4000-8000-0000000000b1'); raise exception 'PRUEBA FD10 · 5f: otra cuenta no cambia la A';
  exception when insufficient_privilege then null; end;
end $$;
-- ── 6 · Un cliente de otra cuenta con la cuenta propia ───────────────────────────────────────────────────────────
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; pb uuid := (select ref from fd10 where k = 'pb');
begin
  begin perform public.conta_crm_cliente_responsable_poner(a, pb, 'laboral', 'c01a0000-0000-4000-8000-0000000000a1');
    raise exception 'PRUEBA FD10 · 6a: poner sobre un cliente de la B tenía que fallar';
  exception when insufficient_privilege then null; end;
  begin perform * from public.conta_crm_responsable_de(a, pb, 'general'); raise exception 'PRUEBA FD10 · 6b: preguntar por un cliente de la B';
  exception when insufficient_privilege then null; end;
  begin perform * from public.conta_crm_cliente_responsables(a, pb); raise exception 'PRUEBA FD10 · 6c: leer los de un cliente de la B';
  exception when insufficient_privilege then null; end;
  begin perform public.conta_crm_cliente_responsable_aceptar(a, pb, 'general'); raise exception 'PRUEBA FD10 · 6d: aceptar en un cliente de la B';
  exception when insufficient_privilege then null; end;
  begin perform public.conta_crm_cliente_responsable_descartar(a, pb, 'general'); raise exception 'PRUEBA FD10 · 6e: descartar en un cliente de la B';
  exception when insufficient_privilege then null; end;
end $$;
-- ── 7 · La cartera (conta_crm_cartera_de) ────────────────────────────────────────────────────────────────────────
-- Estado aquí: general a1 (aceptado de Bitrix24), renta a8, laboral sin propio; sus fichas del CRM, de a7 y de a6.
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; p uuid := (select ref from fd10 where k = 'p');
begin
  if to_regprocedure('public.conta_crm_cartera_de(uuid,uuid)') is null then raise exception 'PRUEBA FD10 · 7: falta conta_crm_cartera_de (la 1340 de FD12a va antes)'; end if;
  if not p = any (array(select public.conta_crm_cartera_de(a, 'c01a0000-0000-4000-8000-0000000000a1'))) then raise exception 'PRUEBA FD10 · 7a: el general lo tiene en su cartera'; end if;
  if not p = any (array(select public.conta_crm_cartera_de(a, 'c01a0000-0000-4000-8000-0000000000a8'))) then raise exception 'PRUEBA FD10 · 7b: el de renta lo tiene en su cartera'; end if;
  if p = any (array(select public.conta_crm_cartera_de(a, 'c01a0000-0000-4000-8000-0000000000a6'))) then raise exception 'PRUEBA FD10 · 7c: quien solo sale en una ficha del CRM (y hay general) no lo lleva'; end if;
  if exists (select public.conta_crm_cartera_de(a, 'c01a0000-0000-4000-8000-0000000000a6')) then raise exception 'PRUEBA FD10 · 7d: una cartera vacía es vacía'; end if;
  if exists (select public.conta_crm_cartera_de(a, null)) then raise exception 'PRUEBA FD10 · 7e: sin responsable, vacía'; end if;
  if exists (select public.conta_crm_cartera_de('c01b0000-0000-4000-8000-00000000000b', 'c01a0000-0000-4000-8000-0000000000a1')) then
    raise exception 'PRUEBA FD10 · 7f: con otra cuenta no sale nada de la A';
  end if;
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', 'c01b0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare n integer;
begin
  begin
    select count(*) into n from public.conta_crm_cartera_de('c01a0000-0000-4000-8000-00000000000a', 'c01a0000-0000-4000-8000-0000000000a1');
    if n <> 0 then raise exception 'PRUEBA FD10 · 7g: alguien de la B no ve la cartera de la A. Sale %', n; end if;
  exception when insufficient_privilege then null; end;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);
select 'PRUEBA FD10: todo en verde' as resultado;
rollback;
