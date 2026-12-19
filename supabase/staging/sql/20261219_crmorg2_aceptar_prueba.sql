-- supabase/staging/sql/20261219_crmorg2_aceptar_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba del CRMORG2 (20261219T1830_crmorg2_mercantil_y_aceptar y
-- 20261219T1831_crmorg2_descartadas_datos), que el ensayo pone delante en la misma sesión, tras el esquema del PR 1
-- (20261219T1300_crmorg1_esquema). Todo en una transacción con ROLLBACK. Nombra lo que cambia y lo que añade:
-- public.conta_crm_cliente_responsable (su check de area), public.conta_crm_bitrix_campo_area (su check de area),
-- public._conta_crm_responsable_poner(uuid, uuid, text, uuid, text, text), public._conta_crm_responsable_aceptar_fila(uuid),
-- public.conta_crm_cliente_responsable_aceptar(uuid, uuid, text), public.conta_crm_cliente_responsable_descartar(uuid, uuid, text),
-- public.conta_crm_cliente_responsable_poner(uuid, uuid, text, uuid).
--
-- Cuenta A de la semilla C01 (administradora a1, empleadas a6, a7 y a8) y la B (b1). Datos inventados.
--   1 · Mercantil: los dos check la admiten; un área inventada, no.
--   2 · Aceptar: la propia fila pasa a vigente con persona_id, motivo, origen y pista de Bitrix24; la anterior, a historial.
--   3 · Aceptar sin usuario: queda aceptada a la espera; descartar la deja «por el usuario».
--   4 · Cambiar a mano (poner): persona_id en la vigente y la propuesta, «sustituida».
--   5 · Aceptar a quien ya lo lleva: no cambia nada y la propuesta queda «sustituida».
--   6 · Seguridad: anon no llama; la empleada no cambia lo que lleva otra; otra cuenta no se cuela; _aceptar_fila no es pública.
--   7 · El arreglo de datos de las descartadas de hoy (sustituida / usuario), y que se puede pasar dos veces.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CRMORG2: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public._conta_crm_responsable_aceptar_fila(uuid)') is null then raise exception 'PRUEBA CRMORG2 · 0: falta la 1830 delante.'; end if;
  if not exists (select 1 from information_schema.columns where table_name = 'conta_crm_cliente_responsable' and column_name = 'descartada_por') then
    raise exception 'PRUEBA CRMORG2 · 0: falta el esquema del PR 1 (1300) delante.';
  end if;
end $$;

create temporary table og2 (k text primary key, ref uuid) on commit drop;
grant all on og2 to authenticated, anon, service_role;

-- El cliente, otro de la B y las personas del equipo (todo inventado).
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; p uuid; pe1 uuid; pe7 uuid; pe9 uuid;
begin
  insert into public.party (account_id, name, tax_id, source) values (a, 'Cliente Prueba Org Dos SL', public.party_nif('B00000020'), 'manual') returning id into p;
  insert into og2 values ('p', p);
  insert into public.party (account_id, name, tax_id, source) values ('c01b0000-0000-4000-8000-00000000000b', 'Cliente Prueba Org Tres SL', public.party_nif('B00000021'), 'manual') returning id into p;
  insert into og2 values ('pb', p);
  insert into public.conta_crm_persona (account_id, nombre, user_id) values (a, 'Ana Prueba', 'c01a0000-0000-4000-8000-0000000000a1') returning id into pe1;
  insert into public.conta_crm_persona (account_id, nombre, user_id) values (a, 'Elena Ejemplo', 'c01a0000-0000-4000-8000-0000000000a7') returning id into pe7;
  insert into public.conta_crm_persona (account_id, nombre) values (a, 'Luis Ejemplo') returning id into pe9;
  insert into og2 values ('pe1', pe1), ('pe7', pe7), ('pe9', pe9);
end $$;

-- ── 1 · Mercantil, área (D2) ─────────────────────────────────────────────────────────────────────────────────────
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
begin
  insert into public.conta_crm_bitrix_campo_area (account_id, campo, area, etiqueta) values (a, 'UF_CRM_ORG2MER', 'mercantil', 'Responsable Mercantil');
  begin insert into public.conta_crm_bitrix_campo_area (account_id, campo, area) values (a, 'UF_CRM_ORG2XXX', 'marketing');
    raise exception 'PRUEBA CRMORG2 · 1a: un área inventada no cabe en el mapa';
  exception when check_violation then null; end;
  begin insert into public.conta_crm_cliente_responsable (account_id, party_id, area, user_id, estado, origen)
      values (a, (select ref from og2 where k = 'p'), 'marketing', 'c01a0000-0000-4000-8000-0000000000a1', 'vigente', 'sumied');
    raise exception 'PRUEBA CRMORG2 · 1b: un área inventada no cabe en el responsable';
  exception when check_violation then null; end;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; p uuid := (select ref from og2 where k = 'p'); j jsonb;
begin
  j := public.conta_crm_cliente_responsable_poner(a, p, 'mercantil', 'c01a0000-0000-4000-8000-0000000000a7');
  if (j ->> 'igual')::boolean or (j ->> 'despues')::uuid is distinct from 'c01a0000-0000-4000-8000-0000000000a7'::uuid then
    raise exception 'PRUEBA CRMORG2 · 1c: poner en mercantil. Sale %', j;
  end if;
  if not exists (select 1 from public.conta_crm_cliente_responsable where account_id = a and party_id = p and area = 'mercantil' and estado = 'vigente') then
    raise exception 'PRUEBA CRMORG2 · 1d: la vigente de mercantil tenía que quedar';
  end if;
end $$;

-- ── 2 · Aceptar la propia fila ───────────────────────────────────────────────────────────────────────────────────
reset role;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; p uuid := (select ref from og2 where k = 'p');
  pe1 uuid := (select ref from og2 where k = 'pe1'); pe7 uuid := (select ref from og2 where k = 'pe7'); f1 uuid; f2 uuid;
begin
  -- fiscal: sin vigente. laboral: ya lo lleva a7 (vigente de antes) y se propone a a1.
  insert into public.conta_crm_cliente_responsable (account_id, party_id, area, user_id, persona_id, estado, origen, bitrix_campo, bitrix_usuario, motivo)
    values (a, p, 'fiscal', 'c01a0000-0000-4000-8000-0000000000a1', pe1, 'propuesta', 'bitrix', 'UF_CRM_ORG2FIS', '9201', '{"regla": "bitrix", "texto": "Lo llevaba en Bitrix24"}'::jsonb) returning id into f1;
  insert into public.conta_crm_cliente_responsable (account_id, party_id, area, user_id, persona_id, estado, origen, bitrix_campo, bitrix_usuario, motivo)
    values (a, p, 'laboral', 'c01a0000-0000-4000-8000-0000000000a7', pe7, 'vigente', 'sumied', null, null, null);
  insert into public.conta_crm_cliente_responsable (account_id, party_id, area, user_id, persona_id, estado, origen, motivo)
    values (a, p, 'laboral', 'c01a0000-0000-4000-8000-0000000000a1', pe1, 'propuesta', 'sumied', '{"regla": "carga"}'::jsonb) returning id into f2;
  insert into og2 values ('f1', f1), ('f2', f2);
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; p uuid := (select ref from og2 where k = 'p');
  f1 uuid := (select ref from og2 where k = 'f1'); f2 uuid := (select ref from og2 where k = 'f2'); j jsonb; r record; n integer;
begin
  j := public.conta_crm_cliente_responsable_aceptar(a, p, 'fiscal');
  if (j ->> 'despues')::uuid is distinct from 'c01a0000-0000-4000-8000-0000000000a1'::uuid or (j ->> 'a_la_espera')::boolean or (j ->> 'igual')::boolean then
    raise exception 'PRUEBA CRMORG2 · 2a: aceptar fiscal → a1. Sale %', j;
  end if;
  select * into r from public.conta_crm_cliente_responsable where id = f1;
  if r.estado <> 'vigente' or r.origen <> 'bitrix' or r.bitrix_campo <> 'UF_CRM_ORG2FIS' or r.bitrix_usuario <> '9201' or r.persona_id is null
     or r.motivo ->> 'regla' <> 'bitrix' or r.aceptada_at is null or r.aceptada_por is distinct from 'c01a0000-0000-4000-8000-0000000000a1'::uuid or r.descartada_por is not null then
    raise exception 'PRUEBA CRMORG2 · 2b: la propia fila pasa a vigente con persona, motivo, origen y pista. Sale %', to_jsonb(r);
  end if;
  select count(*) into n from public.conta_crm_cliente_responsable where account_id = a and party_id = p and area = 'fiscal';
  if n <> 1 then raise exception 'PRUEBA CRMORG2 · 2c: aceptar no crea otra fila (1). Sale %', n; end if;
  if (select user_id from public.conta_crm_responsable_de(a, p, 'fiscal')) is distinct from 'c01a0000-0000-4000-8000-0000000000a1'::uuid then
    raise exception 'PRUEBA CRMORG2 · 2d: tras aceptar, manda a1';
  end if;
  -- Con vigente de antes: pasa a anterior y la propuesta ocupa su sitio.
  j := public.conta_crm_cliente_responsable_aceptar(a, p, 'laboral');
  if (j ->> 'antes')::uuid is distinct from 'c01a0000-0000-4000-8000-0000000000a7'::uuid then raise exception 'PRUEBA CRMORG2 · 2e: devuelve el de antes (a7). Sale %', j; end if;
  select count(*) into n from public.conta_crm_cliente_responsable where account_id = a and party_id = p and area = 'laboral' and estado = 'vigente';
  if n <> 1 or (select estado from public.conta_crm_cliente_responsable where id = f2) <> 'vigente' then raise exception 'PRUEBA CRMORG2 · 2f: un solo vigente, y es la propia fila'; end if;
  if (select count(*) from public.conta_crm_cliente_responsable where account_id = a and party_id = p and area = 'laboral' and estado = 'anterior' and user_id = 'c01a0000-0000-4000-8000-0000000000a7' and hasta_at is not null) <> 1 then
    raise exception 'PRUEBA CRMORG2 · 2g: el de antes (a7) queda en el historial';
  end if;
  if exists (select 1 from public.conta_crm_cliente_responsable where account_id = a and party_id = p and estado = 'descartada') then
    raise exception 'PRUEBA CRMORG2 · 2h: aceptar no deja nada «descartada»';
  end if;
  begin perform public.conta_crm_cliente_responsable_aceptar(a, p, 'laboral'); raise exception 'PRUEBA CRMORG2 · 2i: sin propuesta pendiente tenía que fallar';
  exception when sqlstate 'P0002' then null; end;
end $$;

-- ── 3 · Aceptar sin usuario: a la espera; descartar ──────────────────────────────────────────────────────────────
reset role;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; p uuid := (select ref from og2 where k = 'p'); pe9 uuid := (select ref from og2 where k = 'pe9'); f uuid;
begin
  insert into public.conta_crm_cliente_responsable (account_id, party_id, area, user_id, persona_id, estado, origen, motivo)
    values (a, p, 'contable', null, pe9, 'propuesta', 'sumied', '{"regla": "carga"}'::jsonb) returning id into f;
  insert into og2 values ('f3', f);
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; p uuid := (select ref from og2 where k = 'p'); f uuid := (select ref from og2 where k = 'f3'); j jsonb; r record;
begin
  j := public.conta_crm_cliente_responsable_aceptar(a, p, 'contable');
  if not (j ->> 'a_la_espera')::boolean or (j ->> 'despues') is not null then raise exception 'PRUEBA CRMORG2 · 3a: sin usuario queda a la espera. Sale %', j; end if;
  select * into r from public.conta_crm_cliente_responsable where id = f;
  if r.estado <> 'propuesta' or r.aceptada_at is null or r.aceptada_por is distinct from 'c01a0000-0000-4000-8000-0000000000a1'::uuid or r.user_id is not null then
    raise exception 'PRUEBA CRMORG2 · 3b: sigue propuesta, con aceptada_at y aceptada_por. Sale %', to_jsonb(r);
  end if;
  if exists (select 1 from public.conta_crm_cliente_responsable where account_id = a and party_id = p and area = 'contable' and estado = 'vigente') then
    raise exception 'PRUEBA CRMORG2 · 3c: sin usuario, no hay vigente';
  end if;
  j := public.conta_crm_cliente_responsable_descartar(a, p, 'contable');
  if (j ->> 'descartadas')::int <> 1 then raise exception 'PRUEBA CRMORG2 · 3d: descartar una. Sale %', j; end if;
  select * into r from public.conta_crm_cliente_responsable where id = f;
  if r.estado <> 'descartada' or r.descartada_por <> 'usuario' or r.hasta_at is null then raise exception 'PRUEBA CRMORG2 · 3e: descartada por el usuario. Sale %', to_jsonb(r); end if;
end $$;

-- ── 4 · Cambiar a mano: persona_id y «sustituida» ────────────────────────────────────────────────────────────────
reset role;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; p uuid := (select ref from og2 where k = 'p'); f uuid;
begin
  insert into public.conta_crm_cliente_responsable (account_id, party_id, area, user_id, persona_id, estado, origen, motivo)
    values (a, p, 'renta', 'c01a0000-0000-4000-8000-0000000000a1', (select ref from og2 where k = 'pe1'), 'propuesta', 'sumied', '{"regla": "carga"}'::jsonb) returning id into f;
  insert into og2 values ('f4', f);
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; p uuid := (select ref from og2 where k = 'p'); f uuid := (select ref from og2 where k = 'f4'); j jsonb; r record;
begin
  j := public.conta_crm_cliente_responsable_poner(a, p, 'renta', 'c01a0000-0000-4000-8000-0000000000a7');
  select * into r from public.conta_crm_cliente_responsable where account_id = a and party_id = p and area = 'renta' and estado = 'vigente';
  if r.user_id is distinct from 'c01a0000-0000-4000-8000-0000000000a7'::uuid or r.persona_id is distinct from (select ref from og2 where k = 'pe7') or r.origen <> 'sumied' then
    raise exception 'PRUEBA CRMORG2 · 4a: la vigente de poner lleva persona_id (la de a7). Sale %', to_jsonb(r);
  end if;
  select * into r from public.conta_crm_cliente_responsable where id = f;
  if r.estado <> 'descartada' or r.descartada_por <> 'sustituida' then raise exception 'PRUEBA CRMORG2 · 4b: la propuesta queda «sustituida», no rechazada. Sale %', to_jsonb(r); end if;
  -- Quitar al de a7 (p_user nulo) no deja ninguna vigente y no falla.
  j := public.conta_crm_cliente_responsable_poner(a, p, 'renta', null);
  if exists (select 1 from public.conta_crm_cliente_responsable where account_id = a and party_id = p and area = 'renta' and estado = 'vigente') then
    raise exception 'PRUEBA CRMORG2 · 4c: quitar no deja vigente';
  end if;
  -- Un usuario sin persona (a6 no tiene en esta prueba) se pone igual, con persona_id nulo: no es un fallo.
  j := public.conta_crm_cliente_responsable_poner(a, p, 'renta', 'c01a0000-0000-4000-8000-0000000000a6');
  if (select persona_id from public.conta_crm_cliente_responsable where account_id = a and party_id = p and area = 'renta' and estado = 'vigente') is not null then
    raise exception 'PRUEBA CRMORG2 · 4d: sin persona en el equipo, persona_id nulo';
  end if;
end $$;

-- ── 5 · Aceptar a quien ya lo lleva ──────────────────────────────────────────────────────────────────────────────
reset role;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; p uuid := (select ref from og2 where k = 'p'); f uuid;
begin
  insert into public.conta_crm_cliente_responsable (account_id, party_id, area, user_id, persona_id, estado, origen, motivo)
    values (a, p, 'renta', 'c01a0000-0000-4000-8000-0000000000a6', null, 'propuesta', 'sumied', '{"regla": "carga"}'::jsonb) returning id into f;
  insert into og2 values ('f5', f);
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; p uuid := (select ref from og2 where k = 'p'); f uuid := (select ref from og2 where k = 'f5'); j jsonb; n integer;
begin
  select count(*) into n from public.conta_crm_cliente_responsable where account_id = a and party_id = p and area = 'renta' and estado = 'vigente';
  j := public.conta_crm_cliente_responsable_aceptar(a, p, 'renta');
  if not (j ->> 'igual')::boolean then raise exception 'PRUEBA CRMORG2 · 5a: ya lo llevaba a6 → igual. Sale %', j; end if;
  if (select count(*) from public.conta_crm_cliente_responsable where account_id = a and party_id = p and area = 'renta' and estado = 'vigente') <> n
     or (select descartada_por from public.conta_crm_cliente_responsable where id = f) <> 'sustituida' then
    raise exception 'PRUEBA CRMORG2 · 5b: la vigente no cambia y la propuesta queda «sustituida»';
  end if;
end $$;

-- ── 6 · Seguridad ────────────────────────────────────────────────────────────────────────────────────────────────
reset role;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; f uuid;
begin
  -- El general lo lleva a1 (manda sobre quién cambia el cliente) y se propone a a7 en el área general.
  insert into public.conta_crm_cliente_responsable (account_id, party_id, area, user_id, persona_id, estado, origen)
    values (a, (select ref from og2 where k = 'p'), 'general', 'c01a0000-0000-4000-8000-0000000000a1', (select ref from og2 where k = 'pe1'), 'vigente', 'sumied');
  insert into public.conta_crm_cliente_responsable (account_id, party_id, area, user_id, persona_id, estado, origen)
    values (a, (select ref from og2 where k = 'p'), 'general', 'c01a0000-0000-4000-8000-0000000000a7', (select ref from og2 where k = 'pe7'), 'propuesta', 'sumied') returning id into f;
  insert into og2 values ('f6', f);
end $$;
set local role anon;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; p uuid := (select ref from og2 where k = 'p'); f uuid := (select ref from og2 where k = 'f6');
begin
  begin perform public.conta_crm_cliente_responsable_aceptar(a, p, 'general'); raise exception 'PRUEBA CRMORG2 · 6a: anon no acepta';
  exception when insufficient_privilege then null; end;
  begin perform public.conta_crm_cliente_responsable_descartar(a, p, 'general'); raise exception 'PRUEBA CRMORG2 · 6b: anon no descarta';
  exception when insufficient_privilege then null; end;
  begin perform public.conta_crm_cliente_responsable_poner(a, p, 'general', null); raise exception 'PRUEBA CRMORG2 · 6c: anon no pone';
  exception when insufficient_privilege then null; end;
  begin perform public._conta_crm_responsable_aceptar_fila(f); raise exception 'PRUEBA CRMORG2 · 6d: anon no llama a aceptar_fila';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare f uuid := (select ref from og2 where k = 'f6');
begin
  begin perform public._conta_crm_responsable_aceptar_fila(f); raise exception 'PRUEBA CRMORG2 · 6e: ni la administradora llama a aceptar_fila por RPC (es interna)';
  exception when insufficient_privilege then null; end;
  begin perform public._conta_crm_responsable_poner('c01a0000-0000-4000-8000-00000000000a', (select ref from og2 where k = 'p'), 'general', null, 'sumied', null);
    raise exception 'PRUEBA CRMORG2 · 6f: _poner sigue siendo interna';
  exception when insufficient_privilege then null; end;
end $$;
-- La empleada no cambia lo que lleva otra.
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a7', 'role', 'authenticated')::text, true);
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; p uuid := (select ref from og2 where k = 'p');
begin
  if public._conta_crm_cambio() <> 'todo' then
    begin perform public.conta_crm_cliente_responsable_aceptar(a, p, 'general'); raise exception 'PRUEBA CRMORG2 · 6g: la empleada no acepta lo de un cliente que lleva otra';
    exception when insufficient_privilege then null; end;
    begin perform public.conta_crm_cliente_responsable_descartar(a, p, 'general'); raise exception 'PRUEBA CRMORG2 · 6h: la empleada no descarta';
    exception when insufficient_privilege then null; end;
  end if;
end $$;
-- Otra cuenta (b1): ni la cuenta ni el cliente ni la fila.
select set_config('request.jwt.claims', json_build_object('sub', 'c01b0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; p uuid := (select ref from og2 where k = 'p');
begin
  begin perform public.conta_crm_cliente_responsable_aceptar(a, p, 'general'); raise exception 'PRUEBA CRMORG2 · 6i: otra cuenta no acepta en la A';
  exception when insufficient_privilege then null; end;
  begin perform public.conta_crm_cliente_responsable_descartar(a, p, 'general'); raise exception 'PRUEBA CRMORG2 · 6j: otra cuenta no descarta en la A';
  exception when insufficient_privilege then null; end;
  begin perform public.conta_crm_cliente_responsable_aceptar('c01b0000-0000-4000-8000-00000000000b', p, 'general'); raise exception 'PRUEBA CRMORG2 · 6k: un cliente de la A con la cuenta propia (B)';
  exception when insufficient_privilege then null; end;
end $$;
-- La fila de la A, vista desde la B por la función interna (que solo corre como servicio): no dice si existe.
reset role;
select set_config('request.jwt.claims', '', true);
set local role service_role;
do $$
declare f uuid := (select ref from og2 where k = 'f6');
begin
  begin perform public._conta_crm_responsable_aceptar_fila('00000000-0000-4000-8000-0000000000ff');
    raise exception 'PRUEBA CRMORG2 · 6l: una fila que no existe tenía que fallar';
  exception when insufficient_privilege then null; end;
  -- como servicio sin usuario (auth.uid() nulo) sí puede: lo usan las funciones del reparto.
  perform public._conta_crm_responsable_aceptar_fila(f);
  if (select estado from public.conta_crm_cliente_responsable where id = f) <> 'vigente' then raise exception 'PRUEBA CRMORG2 · 6m: el servicio acepta la fila'; end if;
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', 'c01b0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
set local role service_role;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; g uuid;
begin
  reset role;
  insert into public.conta_crm_cliente_responsable (account_id, party_id, area, user_id, persona_id, estado, origen)
    values (a, (select ref from og2 where k = 'p'), 'mercantil', 'c01a0000-0000-4000-8000-0000000000a1', (select ref from og2 where k = 'pe1'), 'propuesta', 'sumied') returning id into g;
  insert into og2 values ('f7', g);
  set local role service_role;
  begin perform public._conta_crm_responsable_aceptar_fila(g); raise exception 'PRUEBA CRMORG2 · 6n: con el usuario de la B, la fila de la A tenía que fallar';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- ── 7 · El arreglo de datos de las descartadas de hoy ────────────────────────────────────────────────────────────
-- Dos pares viejos: uno con descartada y una vigente que nace en el mismo instante (lo hizo «poner»); otro con una descartada sola.
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; p uuid; t timestamptz := timestamptz '2026-12-10 10:00:00+01'; n integer;
begin
  insert into public.party (account_id, name, tax_id, source) values (a, 'Cliente Prueba Org Cuatro SL', public.party_nif('B00000022'), 'manual') returning id into p;
  insert into public.conta_crm_cliente_responsable (account_id, party_id, area, user_id, estado, origen, bitrix_campo, desde_at, hasta_at)
    values (a, p, 'fiscal', 'c01a0000-0000-4000-8000-0000000000a1', 'descartada', 'bitrix', 'UF_CRM_ORG2FIS', t - interval '3 days', t);
  insert into public.conta_crm_cliente_responsable (account_id, party_id, area, user_id, estado, origen, desde_at)
    values (a, p, 'fiscal', 'c01a0000-0000-4000-8000-0000000000a7', 'vigente', 'sumied', t);
  insert into public.conta_crm_cliente_responsable (account_id, party_id, area, user_id, estado, origen, bitrix_campo, desde_at, hasta_at)
    values (a, p, 'laboral', 'c01a0000-0000-4000-8000-0000000000a1', 'descartada', 'bitrix', 'UF_CRM_ORG2LAB', t - interval '3 days', t);
  insert into og2 values ('pd', p);
  -- El arreglo (el mismo update de 20261219T1831_crmorg2_descartadas_datos), dos veces.
  for n in 1..2 loop
    update public.conta_crm_cliente_responsable d
       set descartada_por = case
             when exists (
               select 1 from public.conta_crm_cliente_responsable v
                where v.account_id = d.account_id and v.party_id = d.party_id and v.area = d.area
                  and v.estado in ('vigente', 'anterior') and v.desde_at = d.hasta_at)
             then 'sustituida' else 'usuario' end
     where d.estado = 'descartada' and d.descartada_por is null;
  end loop;
  if (select descartada_por from public.conta_crm_cliente_responsable where party_id = p and area = 'fiscal' and estado = 'descartada') is distinct from 'sustituida' then
    raise exception 'PRUEBA CRMORG2 · 7a: la que sustituyó un «poner» (vigente en el mismo instante) es sustituida';
  end if;
  if (select descartada_por from public.conta_crm_cliente_responsable where party_id = p and area = 'laboral' and estado = 'descartada') is distinct from 'usuario' then
    raise exception 'PRUEBA CRMORG2 · 7b: la sola es del usuario (lo prudente)';
  end if;
  -- Lo ya rellenado por las funciones no se toca.
  if (select descartada_por from public.conta_crm_cliente_responsable where id = (select ref from og2 where k = 'f5')) is distinct from 'sustituida' then
    raise exception 'PRUEBA CRMORG2 · 7c: el arreglo no cambia lo que ya tiene valor';
  end if;
end $$;

select set_config('request.jwt.claims', '', true);
select 'PRUEBA CRMORG2: todo en verde' as resultado;
rollback;
