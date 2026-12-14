-- supabase/staging/sql/20261214_crm21_identidad_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba del CRM21 (20261214T1600_crm21_identidad), que el ensayo pone delante
-- en la misma sesión. Todo en una transacción con ROLLBACK. Nombra lo que añade: public.conta_crm_fuente,
-- public.conta_crm_duplicado, public.conta_crm_cliente_estado, public.conta_crm_identidad,
-- public._conta_crm_clave_nombre(text), public._conta_crm_nif_estado(text), public.conta_crm_identidad_calcular(uuid),
-- public.conta_crm_identidad_resumen(uuid) y public._conta_crm_identidad_despertar().
--
-- Cuenta A de la semilla C01 y la B. Datos inventados (NIF de ceros con su letra, teléfonos 600 000 00x).
--   1 · Uniones: la de gestoría, el mismo NIF (dos empresas de Bitrix, un cliente), el mismo teléfono y nombre
--       (contacto), lo que cuelga de una empresa o contacto (negociación, prospecto); el NIF de relleno no une.
--   2 · Lo nuevo de Bitrix sin cliente de Sumied sale en el resumen; un contacto suelto también.
--   3 · Duplicados: mismo nombre sin NIF = confirmar; teléfono compartido persona-sociedad = relación administrador.
--   4 · Estado: cobro activo en GoCardless = activo con su porqué; «solo renta»; sin cobro = inactivo.
--   5 · Segunda pasada sin cambios: no escribe nada. Lo unido a mano no se pisa.
--   6 · La otra cuenta no ve ni recalcula; el anónimo no lee; nadie escribe en las tablas a mano.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CRM21: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_identidad_calcular(uuid)') is null then raise exception 'PRUEBA CRM21 · 0: falta la 1600 delante.'; end if;
end $$;

create temporary table crm21 (k text primary key, ref uuid) on commit drop;
grant all on crm21 to authenticated;

-- ── Semilla ──────────────────────────────────────────────────────────────────────────────────────────────────────
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; b constant uuid := 'c01b0000-0000-4000-8000-00000000000b';
        v_co uuid; v_p1 uuid; v_p2 uuid; v_p3 uuid; v_p4 uuid;
begin
  insert into public.company (account_id, legal_name) values (a, 'Empresa Prueba CRM21 SL') returning id into v_co;
  insert into public.party (account_id, name, tax_id) values (a, 'Empresa Uno CRM21 SL', 'B00000000') returning id into v_p1;
  insert into public.party (account_id, name, tax_id) values (a, 'Ana Prueba Uno', '00000000T') returning id into v_p2;
  insert into public.party (account_id, name, tax_id) values (a, 'Persona Renta CRM21', '00000001R') returning id into v_p3;
  insert into public.party (account_id, name, tax_id) values (a, 'Relleno CRM21', '00000002W') returning id into v_p4;
  insert into public.party_role (account_id, party_id, role) values (a, v_p1, 'customer'), (a, v_p2, 'customer');
  insert into public.conta_gestoria_cliente (party_id, account_id, bitrix_id, situacion, crm, tipo_ficha, id_externo)
  values (v_p1, a, '921101', 'activo', 'bitrix24', 'empresa', '921101'),
         (v_p3, a, '921103', 'solo_renta', 'bitrix24', 'empresa', '921103');
  insert into public.conta_crm_bitrix_crudo (account_id, tipo, bitrix_id, n, datos, huella) values
    (a, 'company', '921101', '{"titulo": "Empresa Uno CRM21 SL", "nif": "B00000000"}', '{}', 'h'),
    (a, 'company', '921102', '{"titulo": "Empresa Uno CRM21 S.L.", "nif": "B-00000000"}', '{}', 'h'),
    (a, 'company', '921103', '{"titulo": "Persona Renta CRM21", "nif": "00000001R"}', '{}', 'h'),
    (a, 'company', '921104', '{"titulo": "Ana Prueba Uno", "nif": "00000000T", "telefono": "600 000 001"}', '{}', 'h'),
    (a, 'company', '921105', '{"titulo": "Nueva Empresa CRM21", "creado": "2026-12-14T10:00:00+01:00"}', '{}', 'h'),
    (a, 'company', '921106', '{"titulo": "persona renta crm21"}', '{}', 'h'),
    (a, 'company', '921107', '{"titulo": "Relleno Uno CRM21", "nif": "00000002W"}', '{}', 'h'),
    (a, 'company', '921108', '{"titulo": "Relleno Dos CRM21", "nif": "00000002W"}', '{}', 'h'),
    (a, 'company', '921109', '{"titulo": "Relleno Tres CRM21", "nif": "00000002W"}', '{}', 'h'),
    (a, 'company', '921110', '{"titulo": "Sociedad De Ana CRM21", "nif": "A00000000", "telefono": "+34600000001"}', '{}', 'h'),
    (a, 'contact', '921201', '{"telefono": "600000001"}', '{"NAME": "Ana", "LAST_NAME": "Prueba Uno"}', 'h'),
    (a, 'contact', '921202', '{}', '{"NAME": "Juan", "LAST_NAME": "Suelto CRM21"}', 'h'),
    (a, 'deal', '921301', '{"titulo": "Alta autónomo"}', '{"COMPANY_ID": "921101", "CONTACT_ID": "0"}', 'h'),
    (a, 'lead', '921401', '{"titulo": "Renta 2026"}', '{"CONTACT_ID": "921201", "NAME": "Otra Cosa"}', 'h'),
    (b, 'company', '921901', '{"titulo": "De la cuenta B CRM21"}', '{}', 'h');
  insert into public.conta_gc_cliente (company_id, gc_id, account_id, party_id, mandatos_vivos, suscripciones_activas)
  values (v_co, 'CU_CRM21_1', a, v_p1, 1, 1), (v_co, 'CU_CRM21_2', a, v_p2, 0, 0);
  insert into public.conta_gc_suscripcion (company_id, gc_id, account_id, gc_cliente_id, estado, al_mes)
  values (v_co, 'SB_CRM21_1', a, 'CU_CRM21_1', 'active', 50);
  insert into crm21 values ('p1', v_p1), ('p2', v_p2), ('p3', v_p3), ('p4', v_p4);
end $$;

-- ── 1 a 4 · La primera pasada ────────────────────────────────────────────────────────────────────────────────────
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
        v_p1 uuid := (select ref from crm21 where k = 'p1'); v_p2 uuid := (select ref from crm21 where k = 'p2');
        v_p3 uuid := (select ref from crm21 where k = 'p3');
        r jsonb; f record; s record; v_res jsonb;
begin
  r := public.conta_crm_identidad_calcular(a);
  if (r ->> 'fuentes_nuevas')::int < 14 then raise exception 'PRUEBA CRM21 · 1: la pasada no da las 14 fuentes nuevas: %', r; end if;

  -- 1 · Uniones.
  for f in select * from (values ('company', '921101', v_p1, 'gestoria'), ('company', '921102', v_p1, 'nif'),
                                 ('company', '921103', v_p3, 'gestoria'), ('company', '921104', v_p2, 'nif'),
                                 ('contact', '921201', v_p2, 'telefono'), ('deal', '921301', v_p1, 'empresa'),
                                 ('lead', '921401', v_p2, 'contacto')) x(tipo, id, party, como) loop
    if not exists (select 1 from public.conta_crm_fuente where account_id = a and tipo = f.tipo and externo_id = f.id
                      and party_id = f.party and como = f.como and unido_at is not null) then
      raise exception 'PRUEBA CRM21 · 1: % % no está unida a su cliente por %: %', f.tipo, f.id, f.como,
        (select row_to_json(x) from public.conta_crm_fuente x where account_id = a and tipo = f.tipo and externo_id = f.id);
    end if;
  end loop;
  if exists (select 1 from public.conta_crm_fuente where account_id = a and tipo = 'company' and externo_id in ('921107', '921108', '921109')
                and (party_id is not null or nif_estado <> 'relleno')) then
    raise exception 'PRUEBA CRM21 · 1: el NIF de relleno ha unido o no está marcado como relleno.';
  end if;
  if (select clave_nombre from public.conta_crm_fuente where account_id = a and tipo = 'contact' and externo_id = '921201') <> 'ana prueba uno' then
    raise exception 'PRUEBA CRM21 · 1: la clave del nombre no es la esperada.';
  end if;

  -- 2 · Lo nuevo, sin cliente.
  v_res := public.conta_crm_identidad_resumen(a);
  if not exists (select 1 from jsonb_array_elements(v_res -> 'nuevas') e where e ->> 'externo_id' = '921105' and e ->> 'tipo' = 'company') then
    raise exception 'PRUEBA CRM21 · 2: la empresa nueva de Bitrix no sale entre las nuevas: %', v_res -> 'nuevas';
  end if;
  if not exists (select 1 from jsonb_array_elements(v_res -> 'nuevas') e where e ->> 'externo_id' = '921202' and e ->> 'tipo' = 'contact') then
    raise exception 'PRUEBA CRM21 · 2: el contacto suelto no sale entre las nuevas.';
  end if;
  if (v_res -> 'sin_cliente' ->> 'empresas')::int < 6 then raise exception 'PRUEBA CRM21 · 2: faltan empresas sin cliente: %', v_res -> 'sin_cliente'; end if;
  if exists (select 1 from public.conta_crm_fuente where externo_id = '921901' and account_id = a) then
    raise exception 'PRUEBA CRM21 · 2: lo de la cuenta B ha entrado en la A.';
  end if;

  -- 3 · Duplicados.
  if not exists (select 1 from public.conta_crm_duplicado where account_id = a and a_fuente = 'company:921103' and b_fuente = 'company:921106'
                    and clase = 'confirmar' and estado = 'abierta') then
    raise exception 'PRUEBA CRM21 · 3: el mismo nombre sin NIF no sale para confirmar.';
  end if;
  if not exists (select 1 from public.conta_crm_duplicado where account_id = a and a_fuente = 'company:921104' and b_fuente = 'company:921110'
                    and clase = 'relacion' and papel = 'administrador') then
    raise exception 'PRUEBA CRM21 · 3: el teléfono compartido persona-sociedad no sale como relación de administrador: %',
      (select json_agg(d) from public.conta_crm_duplicado d where account_id = a);
  end if;
  if exists (select 1 from public.conta_crm_duplicado where account_id = a and 'company:921102' in (a_fuente, b_fuente)) then
    raise exception 'PRUEBA CRM21 · 3: el mismo NIF ya es el mismo cliente y no debe salir como duplicado.';
  end if;

  -- 4 · Estado.
  select * into s from public.conta_crm_cliente_estado where party_id = v_p1;
  if s.estado <> 'activo' or not s.estimado or s.revisar or s.cobro_al_mes <> 50
     or s.porque <> 'Cobro activo en GoCardless de Empresa Prueba CRM21 SL (50,00 €/mes)' then
    raise exception 'PRUEBA CRM21 · 4: el cliente con cobro activo no sale activo con su porqué: %', row_to_json(s);
  end if;
  select * into s from public.conta_crm_cliente_estado where party_id = v_p2;
  if s.estado <> 'inactivo' or s.porque <> 'Sin cobro activo en GoCardless' or s.fuentes <> 3 then
    raise exception 'PRUEBA CRM21 · 4: el cliente sin cobro no sale inactivo con sus 3 fuentes: %', row_to_json(s);
  end if;
  select * into s from public.conta_crm_cliente_estado where party_id = v_p3;
  if s.estado <> 'inactivo' or not s.solo_renta or s.solo_renta_porque is null then
    raise exception 'PRUEBA CRM21 · 4: «solo renta» no sale: %', row_to_json(s);
  end if;
end $$;

-- ── 5 · Segunda pasada: nada que escribir; lo unido a mano se queda ──────────────────────────────────────────────
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_p2 uuid := (select ref from crm21 where k = 'p2'); r jsonb;
begin
  r := public.conta_crm_identidad_calcular(a);
  if (r ->> 'fuentes_nuevas')::int <> 0 or (r ->> 'fuentes_cambiadas')::int <> 0 or (r ->> 'duplicados_nuevos')::int <> 0
     or (r ->> 'estados_cambiados')::int <> 0 then
    raise exception 'PRUEBA CRM21 · 5: la segunda pasada sin cambios ha escrito algo: %', r;
  end if;
  update public.conta_crm_fuente set party_id = v_p2, como = 'a_mano' where account_id = a and tipo = 'company' and externo_id = '921105';
  perform public.conta_crm_identidad_calcular(a);
  if not exists (select 1 from public.conta_crm_fuente where account_id = a and tipo = 'company' and externo_id = '921105' and party_id = v_p2 and como = 'a_mano') then
    raise exception 'PRUEBA CRM21 · 5: el motor ha pisado una unión hecha a mano.';
  end if;
  -- Una empresa borrada en Bitrix: la fuente lo dice y deja de proponerse como duplicado.
  update public.conta_crm_bitrix_crudo set borrado_bitrix_at = now() where account_id = a and tipo = 'company' and bitrix_id = '921106';
  perform public.conta_crm_identidad_calcular(a);
  if not exists (select 1 from public.conta_crm_duplicado where account_id = a and a_fuente = 'company:921103' and b_fuente = 'company:921106' and ya_no_at is not null) then
    raise exception 'PRUEBA CRM21 · 5: el duplicado de una empresa borrada en Bitrix sigue vivo.';
  end if;
end $$;

-- ── 6 · Permisos ─────────────────────────────────────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', json_build_object('sub', 'c01b0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
begin
  if exists (select 1 from public.conta_crm_fuente where account_id = a) or exists (select 1 from public.conta_crm_cliente_estado where account_id = a) then
    raise exception 'PRUEBA CRM21 · 6: la cuenta B ve las fuentes o el estado de la A.';
  end if;
  begin
    perform public.conta_crm_identidad_calcular(a);
    raise exception 'PRUEBA CRM21 · 6: la cuenta B ha recalculado la A.';
  exception when insufficient_privilege then null; end;
  begin
    perform public.conta_crm_identidad_resumen(a);
    raise exception 'PRUEBA CRM21 · 6: la cuenta B ha leído el resumen de la A.';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.conta_crm_fuente (account_id, tipo, externo_id) values ('c01b0000-0000-4000-8000-00000000000b', 'company', 'x');
    raise exception 'PRUEBA CRM21 · 6: se ha escrito a mano en conta_crm_fuente.';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claims', '', true);
reset role;
set local role anon;
do $$ begin
  perform 1 from public.conta_crm_fuente limit 1;
  raise exception 'PRUEBA CRM21 · 6: el anónimo lee conta_crm_fuente.';
exception when insufficient_privilege then null; end $$;
reset role;

select 'PRUEBA CRM21 · en verde' as resultado;
rollback;
