-- supabase/staging/sql/20261214_crm25_relaciones_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba del CRM25 (20261214T2135_crm25_relaciones, que añade, y
-- 20261214T2136_crm25_motor_uniones, que cambia public.conta_crm_identidad_calcular), que el ensayo pone delante en la
-- misma sesión. Todo en una transacción con ROLLBACK. Nombra lo que añade: public.conta_crm_relacion,
-- public.conta_crm_union, public.conta_crm_unir_ver(uuid, uuid, uuid, uuid), public.conta_crm_unir(uuid, uuid, uuid, uuid),
-- public.conta_crm_unir_deshacer(uuid, uuid), public.conta_crm_duplicado_descartar(uuid, uuid),
-- public.conta_crm_duplicado_reabrir(uuid, uuid), public.conta_crm_duplicado_relacionar(uuid, uuid, text, numeric, text),
-- public.conta_crm_relacion_guardar(uuid, uuid, uuid, uuid, text, text, numeric, text),
-- public.conta_crm_relacion_decidir(uuid, uuid, boolean), public.conta_crm_relacion_borrar(uuid, uuid),
-- public.conta_crm_relaciones_proponer(uuid) y public.conta_crm_bandeja(uuid).
--
-- Cuenta A de la semilla C01 (su administradora, a1) y la B (b1). Datos inventados (NIF de ceros con su letra).
--   1 · El motor (cambiado) propone el duplicado y la relación de Bitrix24 (administradora y socia al 60 %).
--   2 · Unir en seco no deja nada; unir de verdad: la otra se archiva, sus fichas de Bitrix24, su nota y su negociación
--       pasan a la que queda (a mano), su estado estimado se va y la propuesta queda aceptada.
--   3 · El motor, después, no devuelve nada a la archivada, y una negociación nueva de esa empresa va a la que queda.
--   4 · Deshacer: todo como estaba (también lo del CRM) y la propuesta vuelve a la bandeja.
--   5 · Relaciones: confirmar, apuntar a mano, el % solo en socios, quitar una de Bitrix24 (no vuelve a proponerse).
--   6 · Descartar, reabrir y convertir una propuesta del motor en relación. La bandeja.
--   7 · Permisos: la cuenta B no une ni decide en la A; el anónimo no llama; nadie escribe las tablas a mano.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CRM25: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_unir(uuid,uuid,uuid,uuid)') is null then raise exception 'PRUEBA CRM25 · 0: falta la 2135 delante.'; end if;
  if to_regprocedure('public.conta_crm_cliente_nota_guardar(uuid,uuid,uuid,text,text,boolean)') is null then raise exception 'PRUEBA CRM25 · 0: falta la 2012 (CRM24) en esta base.'; end if;
  if to_regprocedure('public._conta_cliente_juntar(uuid,uuid,uuid,text,text,boolean)') is null then raise exception 'PRUEBA CRM25 · 0: falta la junta del R23m en esta base.'; end if;
end $$;

create temporary table crm25 (k text primary key, ref uuid) on commit drop;
grant all on crm25 to authenticated, anon;

-- ── Semilla ──────────────────────────────────────────────────────────────────────────────────────────────────────
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_c uuid; p1 uuid; p2 uuid; p3 uuid; p4 uuid;
begin
  insert into public.company (account_id, legal_name) values (a, 'Despacho CRM25 SL') returning id into v_c;
  insert into public.party (account_id, name) values (a, 'Duplicado Uno CRM25') returning id into p1;
  insert into public.party (account_id, name, tax_id) values (a, 'Duplicado Uno CRM25', '00000005M') returning id into p2;
  insert into public.party (account_id, name, tax_id) values (a, 'Sociedad CRM25 SL', 'B00000000') returning id into p3;
  insert into public.party (account_id, name, tax_id) values (a, 'Persona Socia CRM25', '00000004G') returning id into p4;
  insert into public.party_role (account_id, party_id, role) values (a, p1, 'customer'), (a, p2, 'customer'), (a, p3, 'customer'), (a, p4, 'customer');
  insert into crm25 values ('c', v_c), ('p1', p1), ('p2', p2), ('p3', p3), ('p4', p4);
  insert into public.conta_gestoria_cliente (party_id, account_id, bitrix_id, id_externo, crm, tipo_ficha) values
    (p1, a, '925101', '925101', 'bitrix24', 'empresa'), (p2, a, '925102', '925102', 'bitrix24', 'empresa');
  insert into public.conta_crm_bitrix_crudo (account_id, tipo, bitrix_id, n, datos, huella) values
    (a, 'company', '925101', '{"titulo": "Duplicado Uno CRM25", "telefono": "600000001"}', '{}', 'h1'),
    (a, 'company', '925102', '{"titulo": "Duplicado Uno CRM25", "nif": "00000005M"}', '{}', 'h2'),
    (a, 'deal', '925301', '{"titulo": "Asesoría CRM25"}', '{"COMPANY_ID": "925102"}', 'h3'),
    (a, 'company', '925103', '{"titulo": "Sociedad CRM25 SL", "nif": "B00000000"}',
       '{"UF_CRM_67DAAFF2AD289": "PERSONA SOCIA CRM25", "UF_CRM_67BF4277D3AAC": "00000004G", "UF_CRM_6911DE1D878C7": "60 %",
         "UF_CRM_67DAAFF34645B": "Otro Administrador CRM25"}', 'h4');
end $$;

-- ── 1 · El motor propone ─────────────────────────────────────────────────────────────────────────────────────────
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; r jsonb; d uuid; v_rel record;
        p1 uuid := (select ref from crm25 where k = 'p1'); p2 uuid := (select ref from crm25 where k = 'p2');
        p3 uuid := (select ref from crm25 where k = 'p3'); p4 uuid := (select ref from crm25 where k = 'p4');
begin
  r := public.conta_crm_identidad_calcular(a);
  if (r ->> 'relaciones_propuestas') is null then raise exception 'PRUEBA CRM25 · 1: el motor no llama a las propuestas de Bitrix24: %', r; end if;
  if (select party_id from public.conta_crm_fuente where account_id = a and tipo = 'deal' and externo_id = '925301') is distinct from p2 then
    raise exception 'PRUEBA CRM25 · 1: la negociación no cuelga de su empresa.';
  end if;
  select id into d from public.conta_crm_duplicado where account_id = a and a_fuente = 'company:925101' and b_fuente = 'company:925102' and clase = 'confirmar' and estado = 'abierta';
  if d is null then raise exception 'PRUEBA CRM25 · 1: el motor no propone el duplicado.'; end if;
  insert into crm25 values ('dup', d);
  select * into v_rel from public.conta_crm_relacion where account_id = a and party_id = p3 and origen = 'bitrix' and papel = 'admin_socio';
  if v_rel.id is null or v_rel.con_party is distinct from p4 or v_rel.porcentaje <> 60 or v_rel.estado <> 'propuesta' then
    raise exception 'PRUEBA CRM25 · 1: la administradora y socia de Bitrix24 no sale bien: % % % %', v_rel.id, v_rel.con_party, v_rel.porcentaje, v_rel.estado;
  end if;
  insert into crm25 values ('rel_bitrix', v_rel.id);
  if not exists (select 1 from public.conta_crm_relacion where account_id = a and party_id = p3 and papel = 'administrador' and con_party is null and con_nombre = 'Otro Administrador Crm25') then
    raise exception 'PRUEBA CRM25 · 1: el administrador sin ficha no se propone con su nombre.';
  end if;
  -- Proponer otra vez no repite nada.
  if public.conta_crm_relaciones_proponer(a) <> 0 then raise exception 'PRUEBA CRM25 · 1: proponer dos veces cambia algo.'; end if;
  insert into public.conta_crm_cliente_nota (account_id, party_id, tipo, texto) values (a, p2, 'nota', 'Nota de la que se va CRM25');
end $$;

select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;

-- ── 2 · Unir ─────────────────────────────────────────────────────────────────────────────────────────────────────
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; r jsonb; u uuid;
        p1 uuid := (select ref from crm25 where k = 'p1'); p2 uuid := (select ref from crm25 where k = 'p2'); d uuid := (select ref from crm25 where k = 'dup');
begin
  r := public.conta_crm_unir_ver(a, p1, p2, d);
  if (r ->> 'puede')::boolean is not true or (r -> 'queda' ->> 'id')::uuid is distinct from p1 or (r -> 'crm' ->> 'fuentes')::int <> 2 then
    raise exception 'PRUEBA CRM25 · 2: en seco no dice lo que pasaría: %', r;
  end if;
  if exists (select 1 from public.party where id = p2 and archived_at is not null) or exists (select 1 from public.conta_crm_union where account_id = a)
     or (select party_id from public.conta_crm_fuente where account_id = a and tipo = 'company' and externo_id = '925102') is distinct from p2 then
    raise exception 'PRUEBA CRM25 · 2: en seco ha dejado algo.';
  end if;

  r := public.conta_crm_unir(a, p1, p2, d);
  u := (r ->> 'crmUnion')::uuid;
  insert into crm25 values ('union', u);
  if not exists (select 1 from public.party where id = p2 and archived_at is not null) then raise exception 'PRUEBA CRM25 · 2: la que se va no se archiva.'; end if;
  if exists (select 1 from public.conta_crm_fuente where account_id = a and party_id = p2)
     or (select count(*) from public.conta_crm_fuente where account_id = a and party_id = p1 and como = 'a_mano') <> 2 then
    raise exception 'PRUEBA CRM25 · 2: las fichas de Bitrix24 no pasan a la que queda, unidas a mano.';
  end if;
  if not exists (select 1 from public.conta_crm_cliente_nota where party_id = p1 and texto = 'Nota de la que se va CRM25')
     or not exists (select 1 from public.conta_crm_cliente_nota where party_id = p1 and tipo = 'sistema' and texto like '%unió esta ficha%') then
    raise exception 'PRUEBA CRM25 · 2: la nota no pasa o falta la de sistema.';
  end if;
  if exists (select 1 from public.conta_crm_cliente_estado where party_id = p2) then raise exception 'PRUEBA CRM25 · 2: la archivada sigue con estado.'; end if;
  if (select estado from public.conta_crm_duplicado where id = d) <> 'aceptada' then raise exception 'PRUEBA CRM25 · 2: la propuesta no queda aceptada.'; end if;
  begin
    perform public.conta_crm_unir(a, p1, p2, d);
    raise exception 'PRUEBA CRM25 · 2: deja unir dos veces.';
  exception when sqlstate 'P0001' then null; end;
end $$;

-- ── 3 · El motor, después de unir ────────────────────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', '', true);
reset role;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
        p1 uuid := (select ref from crm25 where k = 'p1'); p2 uuid := (select ref from crm25 where k = 'p2'); d uuid := (select ref from crm25 where k = 'dup');
begin
  insert into public.conta_crm_bitrix_crudo (account_id, tipo, bitrix_id, n, datos, huella) values
    (a, 'deal', '925302', '{"titulo": "Renta CRM25"}', '{"COMPANY_ID": "925102"}', 'h5');
  perform public.conta_crm_identidad_calcular(a);
  if exists (select 1 from public.conta_crm_fuente where account_id = a and party_id = p2) then raise exception 'PRUEBA CRM25 · 3: el motor devuelve algo a la archivada.'; end if;
  if (select party_id from public.conta_crm_fuente where account_id = a and tipo = 'deal' and externo_id = '925302') is distinct from p1 then
    raise exception 'PRUEBA CRM25 · 3: la negociación nueva de la empresa unida no va a la que queda.';
  end if;
  if exists (select 1 from public.conta_crm_cliente_estado where party_id = p2) then raise exception 'PRUEBA CRM25 · 3: el motor devuelve el estado a la archivada.'; end if;
  if (select estado from public.conta_crm_duplicado where id = d) <> 'aceptada' then raise exception 'PRUEBA CRM25 · 3: el motor reabre la propuesta.'; end if;
end $$;

select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;

-- ── 4 · Deshacer ─────────────────────────────────────────────────────────────────────────────────────────────────
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
        p1 uuid := (select ref from crm25 where k = 'p1'); p2 uuid := (select ref from crm25 where k = 'p2'); d uuid := (select ref from crm25 where k = 'dup');
begin
  perform public.conta_crm_unir_deshacer(a, (select ref from crm25 where k = 'union'));
  if exists (select 1 from public.party where id = p2 and archived_at is not null) then raise exception 'PRUEBA CRM25 · 4: la que se fue sigue archivada.'; end if;
  if (select party_id from public.conta_crm_fuente where account_id = a and tipo = 'company' and externo_id = '925102') is distinct from p2
     or (select como from public.conta_crm_fuente where account_id = a and tipo = 'company' and externo_id = '925102') <> 'gestoria' then
    raise exception 'PRUEBA CRM25 · 4: su empresa de Bitrix24 no vuelve como estaba.';
  end if;
  if not exists (select 1 from public.conta_crm_cliente_nota where party_id = p2 and texto = 'Nota de la que se va CRM25') then raise exception 'PRUEBA CRM25 · 4: su nota no vuelve.'; end if;
  if not exists (select 1 from public.conta_crm_cliente_estado where party_id = p2) then raise exception 'PRUEBA CRM25 · 4: su estado no vuelve.'; end if;
  if (select estado from public.conta_crm_duplicado where id = d) <> 'abierta' then raise exception 'PRUEBA CRM25 · 4: la propuesta no vuelve a la bandeja.'; end if;
end $$;

-- ── 5 · Relaciones ───────────────────────────────────────────────────────────────────────────────────────────────
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v uuid; v_otro uuid;
        p3 uuid := (select ref from crm25 where k = 'p3'); rb uuid := (select ref from crm25 where k = 'rel_bitrix');
begin
  perform public.conta_crm_relacion_decidir(a, rb, true);
  if (select estado from public.conta_crm_relacion where id = rb) <> 'confirmada' then raise exception 'PRUEBA CRM25 · 5: no se confirma.'; end if;
  v := public.conta_crm_relacion_guardar(a, null, p3, null, 'Cónyuge Inventada CRM25', 'conyuge', null, 'Casada con la socia');
  if not exists (select 1 from public.conta_crm_relacion where id = v and estado = 'confirmada' and origen = 'a_mano') then raise exception 'PRUEBA CRM25 · 5: la de a mano no se apunta.'; end if;
  begin
    perform public.conta_crm_relacion_guardar(a, null, p3, null, 'Otra Persona CRM25', 'conyuge', 50, null);
    raise exception 'PRUEBA CRM25 · 5: deja poner un porcentaje a quien no es socio.';
  exception when sqlstate '22023' then null; end;
  select id into v_otro from public.conta_crm_relacion where account_id = a and party_id = p3 and papel = 'administrador' and origen = 'bitrix';
  perform public.conta_crm_relacion_borrar(a, v_otro);
  perform public.conta_crm_relacion_borrar(a, v);
  if (select estado from public.conta_crm_relacion where id = v_otro) <> 'descartada' or (select borrado_at from public.conta_crm_relacion where id = v) is null then
    raise exception 'PRUEBA CRM25 · 5: quitar no descarta la de Bitrix24 o no borra la de a mano.';
  end if;
end $$;

select set_config('request.jwt.claims', '', true);
reset role;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_d uuid;
begin
  perform public.conta_crm_relaciones_proponer(a);
  if (select estado from public.conta_crm_relacion where account_id = a and papel = 'administrador' and origen = 'bitrix'
       and party_id = (select ref from crm25 where k = 'p3')) <> 'descartada' then
    raise exception 'PRUEBA CRM25 · 5: lo descartado vuelve a proponerse.';
  end if;
  insert into public.conta_crm_duplicado (account_id, clase, a_fuente, b_fuente, a_party, b_party, motivo, papel)
  values (a, 'relacion', 'company:925103', 'company:925199', (select ref from crm25 where k = 'p3'), (select ref from crm25 where k = 'p4'),
          'Comparten teléfono: persona y sociedad (¿administrador o socio?)', 'administrador')
  returning id into v_d;
  insert into crm25 values ('dup_rel', v_d);
end $$;

select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;

-- ── 6 · Descartar, reabrir, relacionar y la bandeja ──────────────────────────────────────────────────────────────
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; d uuid := (select ref from crm25 where k = 'dup'); dr uuid := (select ref from crm25 where k = 'dup_rel');
        p3 uuid := (select ref from crm25 where k = 'p3'); p4 uuid := (select ref from crm25 where k = 'p4'); v uuid; b jsonb;
begin
  b := public.conta_crm_bandeja(a);
  if jsonb_array_length(b -> 'duplicados') < 2 or not (b -> 'duplicados' @> jsonb_build_array(jsonb_build_object('id', d, 'clase', 'confirmar'))) then
    raise exception 'PRUEBA CRM25 · 6: la bandeja no trae las propuestas: %', b -> 'duplicados';
  end if;
  if (b -> 'duplicados' -> 0 -> 'a' ->> 'nombre') is null then raise exception 'PRUEBA CRM25 · 6: la bandeja no trae las dos fichas.'; end if;
  if jsonb_array_length(b -> 'uniones') <> 1 or (b -> 'uniones' -> 0 ->> 'deshecha')::boolean is not true then raise exception 'PRUEBA CRM25 · 6: la bandeja no trae la unión deshecha.'; end if;
  perform public.conta_crm_duplicado_descartar(a, d);
  if (select estado from public.conta_crm_duplicado where id = d) <> 'descartada' then raise exception 'PRUEBA CRM25 · 6: no se descarta.'; end if;
  perform public.conta_crm_duplicado_reabrir(a, d);
  if (select estado from public.conta_crm_duplicado where id = d) <> 'abierta' then raise exception 'PRUEBA CRM25 · 6: no se reabre.'; end if;
  v := public.conta_crm_duplicado_relacionar(a, dr, 'titular', null, null);
  if not exists (select 1 from public.conta_crm_relacion where id = v and party_id = p3 and con_party = p4 and origen = 'motor' and papel = 'titular') then
    raise exception 'PRUEBA CRM25 · 6: la relación del motor no queda en la sociedad.';
  end if;
  if (select estado from public.conta_crm_duplicado where id = dr) <> 'aceptada' then raise exception 'PRUEBA CRM25 · 6: la propuesta de relación no queda aceptada.'; end if;
end $$;

-- ── 7 · Permisos ─────────────────────────────────────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', json_build_object('sub', 'c01b0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
begin
  begin
    perform public.conta_crm_unir(a, (select ref from crm25 where k = 'p1'), (select ref from crm25 where k = 'p2'), null);
    raise exception 'PRUEBA CRM25 · 7: la cuenta B une en la A.';
  exception when insufficient_privilege then null; end;
  begin
    perform public.conta_crm_duplicado_descartar(a, (select ref from crm25 where k = 'dup'));
    raise exception 'PRUEBA CRM25 · 7: la cuenta B descarta en la A.';
  exception when insufficient_privilege then null; end;
  begin
    perform public.conta_crm_bandeja(a);
    raise exception 'PRUEBA CRM25 · 7: la cuenta B lee la bandeja de la A.';
  exception when insufficient_privilege then null; end;
  if exists (select 1 from public.conta_crm_relacion where account_id = a) then raise exception 'PRUEBA CRM25 · 7: la cuenta B ve las relaciones de la A.'; end if;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$ begin
  insert into public.conta_crm_relacion (account_id, party_id, con_nombre, papel) values ('c01a0000-0000-4000-8000-00000000000a', (select ref from crm25 where k = 'p3'), 'A mano', 'otro');
  raise exception 'PRUEBA CRM25 · 7: se escribe la tabla de relaciones a mano.';
exception when insufficient_privilege then null; end $$;
select set_config('request.jwt.claims', '', true);
reset role;
set local role anon;
do $$ begin
  perform public.conta_crm_bandeja('c01a0000-0000-4000-8000-00000000000a');
  raise exception 'PRUEBA CRM25 · 7: el anónimo lee la bandeja.';
exception when insufficient_privilege then null; end $$;
reset role;

select 'PRUEBA CRM25 · en verde' as resultado;
rollback;
