-- supabase/staging/sql/20261214_crm24_ficha_escribir_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba del CRM24 (20261214T2012_crm24_ficha_escribir), que el ensayo pone
-- delante en la misma sesión. Todo en una transacción con ROLLBACK. Nombra lo que añade: public.conta_crm_cliente_nota,
-- la columna public.conta_crm_tarea.party_id, public._conta_crm_ficha_puedo(uuid, uuid),
-- public.conta_crm_cliente_nota_guardar(uuid, uuid, uuid, text, text, boolean), public.conta_crm_cliente_nota_borrar(uuid, uuid),
-- public.conta_crm_cliente_tarea(uuid, uuid, jsonb) y public.conta_crm_cliente_alta(uuid, text, text).
--
-- Cuenta A de la semilla C01 (su administradora, a1) y la B (b1). Datos inventados (NIF de ceros con su letra).
--   1 · Alta: una empresa nueva de Bitrix sin cliente crea el cliente, con su NIF; su negociación pasa a él; queda
--       como = 'a_mano', con estado estimado y nota de sistema. Repetirla no crea otro.
--   2 · Alta por NIF: un contacto suelto cuyo NIF ya tiene cliente se UNE a él, sin crear otro.
--   3 · El motor de identidad (CRM21), si está, no pisa lo dado de alta.
--   4 · Notas: escribir, fijar (solo una fijada), cambiar, borrar sin perderla; la de sistema no se toca.
--   5 · Tarea del cliente: se crea con conta_crm_tarea_crear y queda colgada del cliente.
--   6 · Permisos: la cuenta B no escribe ni da de alta en la A; el anónimo no lee; nadie escribe las notas a mano.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CRM24: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_cliente_alta(uuid,text,text)') is null then raise exception 'PRUEBA CRM24 · 0: falta la 2012 delante.'; end if;
  if to_regclass('public.conta_crm_fuente') is null then raise exception 'PRUEBA CRM24 · 0: falta la 1600 (CRM21) en esta base.'; end if;
end $$;

create temporary table crm24 (k text primary key, ref uuid) on commit drop;
grant all on crm24 to authenticated;

-- ── Semilla ──────────────────────────────────────────────────────────────────────────────────────────────────────
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_p uuid;
begin
  insert into public.party (account_id, name, tax_id) values (a, 'Ya Cliente CRM24', '00000003A') returning id into v_p;
  insert into crm24 values ('ya', v_p);
  insert into public.conta_crm_fuente (account_id, crm, tipo, externo_id, nombre, nif, nif_estado, empresa_externo, contacto_externo) values
    (a, 'bitrix24', 'company', '924101', 'Nueva Empresa CRM24 SL', 'B00000000', 'valido', null, null),
    (a, 'bitrix24', 'deal',    '924301', 'Alta autónomo CRM24', null, 'falta', '924101', null),
    (a, 'bitrix24', 'contact', '924201', 'Contacto Con NIF CRM24', '00000003A', 'valido', null, null),
    (a, 'bitrix24', 'lead',    '924401', 'Renta CRM24', null, 'falta', null, '924201'),
    (a, 'bitrix24', 'company', '924102', 'Borrada CRM24', null, 'falta', null, null);
  update public.conta_crm_fuente set borrado_externo_at = now() where account_id = a and externo_id = '924102';
end $$;

select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;

-- ── 1 y 2 · El alta ──────────────────────────────────────────────────────────────────────────────────────────────
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_ya uuid := (select ref from crm24 where k = 'ya');
        r jsonb; r2 jsonb; v_p uuid; f record;
begin
  r := public.conta_crm_cliente_alta(a, 'company', '924101');
  if (r ->> 'nuevo')::boolean is not true or (r ->> 'colgadas')::int <> 1 then raise exception 'PRUEBA CRM24 · 1: el alta no crea el cliente o no cuelga la negociación: %', r; end if;
  v_p := (r ->> 'party_id')::uuid;
  if not exists (select 1 from public.party where id = v_p and account_id = a and name = 'Nueva Empresa CRM24 SL' and tax_id = 'B00000000' and source = 'crm') then
    raise exception 'PRUEBA CRM24 · 1: el cliente creado no tiene su nombre, su NIF o su origen.';
  end if;
  select * into f from public.conta_crm_fuente where account_id = a and tipo = 'company' and externo_id = '924101';
  if f.party_id is distinct from v_p or f.como <> 'a_mano' then raise exception 'PRUEBA CRM24 · 1: la empresa no queda unida a mano: % %', f.party_id, f.como; end if;
  if not exists (select 1 from public.conta_crm_fuente where account_id = a and tipo = 'deal' and externo_id = '924301' and party_id = v_p and como = 'empresa') then
    raise exception 'PRUEBA CRM24 · 1: la negociación no pasa al cliente nuevo.';
  end if;
  if not exists (select 1 from public.conta_crm_cliente_estado where party_id = v_p and estado = 'inactivo' and estimado) then
    raise exception 'PRUEBA CRM24 · 1: el cliente nuevo no tiene estado estimado.';
  end if;
  if not exists (select 1 from public.conta_crm_cliente_nota where party_id = v_p and tipo = 'sistema' and texto like 'Dado de alta en Sumied desde Bitrix24%') then
    raise exception 'PRUEBA CRM24 · 1: falta la nota de sistema del alta.';
  end if;
  r2 := public.conta_crm_cliente_alta(a, 'company', '924101');
  if (r2 ->> 'ya_estaba')::boolean is not true or (r2 ->> 'party_id')::uuid <> v_p then raise exception 'PRUEBA CRM24 · 1: repetir el alta no dice que ya estaba: %', r2; end if;
  if (select count(*) from public.party where account_id = a and name = 'Nueva Empresa CRM24 SL') <> 1 then raise exception 'PRUEBA CRM24 · 1: repetir el alta ha creado otro cliente.'; end if;
  begin
    perform public.conta_crm_cliente_alta(a, 'company', '924102');
    raise exception 'PRUEBA CRM24 · 1: se ha dado de alta una empresa borrada en Bitrix.';
  exception when invalid_parameter_value then null; end;
  insert into crm24 values ('nueva', v_p);

  -- 2 · Por NIF: el contacto se une al cliente que ya existe.
  r := public.conta_crm_cliente_alta(a, 'contact', '924201');
  if (r ->> 'nuevo')::boolean is not false or (r ->> 'party_id')::uuid <> v_ya then raise exception 'PRUEBA CRM24 · 2: el contacto con NIF no se une al cliente que ya existe: %', r; end if;
  if not exists (select 1 from public.conta_crm_fuente where account_id = a and tipo = 'lead' and externo_id = '924401' and party_id = v_ya and como = 'contacto') then
    raise exception 'PRUEBA CRM24 · 2: el prospecto del contacto no pasa al cliente.';
  end if;
end $$;

select set_config('request.jwt.claims', '', true);
reset role;

-- ── 3 · El motor de identidad no pisa lo dado de alta ────────────────────────────────────────────────────────────
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_p uuid := (select ref from crm24 where k = 'nueva');
begin
  -- Sin copia de Bitrix24 de verdad, el motor recalcula desde conta_crm_bitrix_crudo: se siembra la misma empresa.
  insert into public.conta_crm_bitrix_crudo (account_id, tipo, bitrix_id, n, datos, huella)
  values (a, 'company', '924101', '{"titulo": "Nueva Empresa CRM24 SL", "nif": "B00000000"}', '{}', 'h');
  perform public.conta_crm_identidad_calcular(a);
  if not exists (select 1 from public.conta_crm_fuente where account_id = a and tipo = 'company' and externo_id = '924101' and party_id = v_p and como = 'a_mano') then
    raise exception 'PRUEBA CRM24 · 3: el motor ha pisado el alta.';
  end if;
end $$;

select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;

-- ── 4 y 5 · Notas y tareas ───────────────────────────────────────────────────────────────────────────────────────
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_p uuid := (select ref from crm24 where k = 'nueva');
        n1 uuid; n2 uuid; v_sis uuid; t uuid;
begin
  n1 := public.conta_crm_cliente_nota_guardar(a, v_p, null, 'nota', '  Pide el modelo 303 por correo  ', true);
  n2 := public.conta_crm_cliente_nota_guardar(a, v_p, null, 'llamada', 'Llamada: confirma la cita', null);
  if (select texto from public.conta_crm_cliente_nota where id = n1) <> 'Pide el modelo 303 por correo' then raise exception 'PRUEBA CRM24 · 4: la nota no se guarda recortada.'; end if;
  perform public.conta_crm_cliente_nota_guardar(a, v_p, n2, null, null, true);
  if (select count(*) from public.conta_crm_cliente_nota where party_id = v_p and fijada) <> 1 or not (select fijada from public.conta_crm_cliente_nota where id = n2) then
    raise exception 'PRUEBA CRM24 · 4: fijar no deja una sola fijada.';
  end if;
  perform public.conta_crm_cliente_nota_guardar(a, v_p, n1, null, 'Pide el 303 y el 111', null);
  if not exists (select 1 from public.conta_crm_cliente_nota where id = n1 and texto = 'Pide el 303 y el 111' and editado_at is not null) then raise exception 'PRUEBA CRM24 · 4: cambiar la nota no la cambia.'; end if;
  perform public.conta_crm_cliente_nota_borrar(a, n2);
  if not exists (select 1 from public.conta_crm_cliente_nota where id = n2 and borrado_at is not null and not fijada) then raise exception 'PRUEBA CRM24 · 4: borrar pierde la nota o la deja fijada.'; end if;
  select id into v_sis from public.conta_crm_cliente_nota where party_id = v_p and tipo = 'sistema' limit 1;
  begin
    perform public.conta_crm_cliente_nota_borrar(a, v_sis);
    raise exception 'PRUEBA CRM24 · 4: se ha borrado la nota de sistema.';
  exception when insufficient_privilege then null; end;
  begin
    perform public.conta_crm_cliente_nota_guardar(a, v_p, null, 'nota', '   ', null);
    raise exception 'PRUEBA CRM24 · 4: se ha guardado una nota vacía.';
  exception when invalid_parameter_value then null; end;

  -- 5 · La tarea del cliente.
  t := public.conta_crm_cliente_tarea(a, v_p, jsonb_build_object('titulo', 'Pedir el 303 del trimestre', 'vence_at', now() + interval '2 days'));
  if not exists (select 1 from public.conta_crm_tarea where id = t and party_id = v_p and titulo = 'Pedir el 303 del trimestre') then
    raise exception 'PRUEBA CRM24 · 5: la tarea no queda colgada del cliente.';
  end if;
end $$;

-- ── 6 · Permisos ─────────────────────────────────────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', json_build_object('sub', 'c01b0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_p uuid := (select ref from crm24 where k = 'nueva');
begin
  if exists (select 1 from public.conta_crm_cliente_nota where account_id = a) then raise exception 'PRUEBA CRM24 · 6: la cuenta B ve las notas de la A.'; end if;
  begin
    perform public.conta_crm_cliente_nota_guardar(a, v_p, null, 'nota', 'Desde la B', null);
    raise exception 'PRUEBA CRM24 · 6: la cuenta B ha escrito una nota en la A.';
  exception when insufficient_privilege then null; end;
  begin
    perform public.conta_crm_cliente_alta(a, 'company', '924102');
    raise exception 'PRUEBA CRM24 · 6: la cuenta B ha dado de alta en la A.';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.conta_crm_cliente_nota (account_id, party_id, texto) values (a, v_p, 'a mano');
    raise exception 'PRUEBA CRM24 · 6: se ha escrito una nota a mano.';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claims', '', true);
reset role;
set local role anon;
do $$ begin
  perform 1 from public.conta_crm_cliente_nota limit 1;
  raise exception 'PRUEBA CRM24 · 6: el anónimo lee conta_crm_cliente_nota.';
exception when insufficient_privilege then null; end $$;
reset role;

select 'PRUEBA CRM24 · en verde' as resultado;
rollback;
