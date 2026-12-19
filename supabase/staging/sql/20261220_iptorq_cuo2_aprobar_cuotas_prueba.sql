-- supabase/staging/sql/20261220_iptorq_cuo2_aprobar_cuotas_prueba.sql
--
-- SOLO STAGING / BASE LOCAL. Prueba de CUO2 (20261220T0010_iptorq_cuo2_aprobar_cuotas), con CB1, CB2, CB3 y SEL2 puestas delante.
-- Todo en una transacción con ROLLBACK. Datos INVENTADOS (T11). Autónoma emisora con tres clientes con cuota en enero de 2027, cada una atada a su
-- suscripción de GoCardless. Personas: una administradora que aprueba (ADM) y una encargada que no (ENC).
-- Se comprueba: sin aprobadores nada cambia; no aprueba quien no tiene el permiso; no aprueba si una cuota no cuadra con GoCardless; aprueba con
-- n y total; un cambio por quien no aprueba falla (42501) en conta_linea y en conta_tarifa; por quien aprueba pasa y deja la cuota «cambiada»; emitir no
-- numera lo cambiado ni lo sin aprobar; volver a aprobar lo libera; una tanda con set_config pasa y queda apuntada; el candado del cargo para.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA CUO2: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_cuota_aprobar(uuid,text,integer,bigint)') is null then raise exception 'PRUEBA CUO2 · 0: falta la migración de CUO2.'; end if;
end $$;
set local statement_timeout = '60s';
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select set_config('request.jwt.claim.role', 'service_role', true);

do $$
declare
  a uuid := 'c2a20000-0000-4000-8000-000000000001';
  e uuid := 'c2a20000-0000-4000-8000-000000000002';
  adm uuid := 'c2a20000-0000-4000-8000-0000000000a1';
  enc uuid := 'c2a20000-0000-4000-8000-0000000000a2';
  v_srv uuid; v_ret uuid; p uuid; k text; n int; correo text; ps uuid[] := '{}'; ls uuid[] := '{}'; rs uuid[] := '{}'; lid uuid; rid uuid;
  nombres text[] := array['Alfa', 'Beta', 'Gamma']; imp int[] := array[12100, 6050, 3025];
begin
  insert into public.accounts (id, name, slug) values (a, 'Cuenta de prueba CUO2', 'prueba-cuo2');
  insert into public.company (id, account_id, legal_name, entity_kind) values (e, a, 'Autónoma de Prueba CUO2', 'self_employed');
  insert into auth.users (instance_id, id, aud, role, email) values
    ('00000000-0000-0000-0000-000000000000', adm, 'authenticated', 'authenticated', 'cuo2-adm@example.invalid'),
    ('00000000-0000-0000-0000-000000000000', enc, 'authenticated', 'authenticated', 'cuo2-enc@example.invalid');
  insert into public.user_profiles (user_id, account_id, role, active, display_name) values (adm, a, 'admin', true, 'Administradora CUO2'), (enc, a, 'manager', true, 'Encargada CUO2');
  select id into v_ret from public.withholding_rate where code = 'profesional' and is_system limit 1;
  insert into public.conta_servicio (account_id, company_id, clave, nombre, forma) values (a, e, 'cuo2', 'Gestión inventada', 'fijo_mes') returning id into v_srv;
  insert into public.conta_cobro_gocardless (company_id, account_id, entorno) values (e, a, 'real');
  for n in 1..3 loop
    k := 'CUC2' || n;
    insert into public.party (account_id, name, tax_id) values (a, nombres[n] || ' Inventada SL', 'B0000003' || n) returning id into p;
    ps := ps || p;
    correo := lower(nombres[n]) || '@ejemplo.invalid';
    insert into public.customer_fiscal (party_id, account_id, entity_kind, email, fiscal_street, fiscal_postal_code, fiscal_city, withholding_rate_id)
      values (p, a, 'company', correo, 'Calle Inventada ' || n, '28001', 'Madrid', v_ret);
    insert into public.conta_gc_cliente (company_id, gc_id, account_id, nombre, correo, party_id) values (e, k, a, 'Pagador ' || k, correo, p);
    insert into public.conta_gc_enlace (company_id, gc_cliente_id, account_id, party_id, por, estado) values (e, k, a, p, 'correo', 'atado');
    insert into public.conta_gc_mandato (company_id, gc_id, account_id, gc_cliente_id, estado, creado, cuenta_final) values (e, 'MD' || k, a, k, 'active', now(), '1234');
    insert into public.conta_gc_suscripcion (company_id, gc_id, account_id, gc_cliente_id, mandato_gc_id, nombre, importe, estado, al_mes, proximo_cobro_importe, proximo_cobro_fecha)
      values (e, 'SB' || k, a, k, 'MD' || k, 'Cuota', imp[n] / 100.0, 'active', imp[n] / 100.0, imp[n] / 100.0, date '2027-01-04');
    insert into public.conta_cobro_cliente (company_id, party_id, account_id, gc_cliente_id) values (e, p, a, k) on conflict (company_id, party_id) do update set gc_cliente_id = excluded.gc_cliente_id;
    insert into public.conta_linea (account_id, company_id, party_id, servicio_id, origen, desde, importe_propio, suscripcion_gc_id) values (a, e, p, v_srv, 'gocardless', date '2026-01-01', imp[n] / 100.0, 'SB' || k) returning id into lid;
    ls := ls || lid;
    insert into public.conta_recibo (account_id, company_id, party_id, mes, clave, lineas, total_cent, cobrar_cent, decision)
      values (a, e, p, '2027-01', 'recibo:' || e || ':' || p || ':2027-01', '[]', imp[n], imp[n], 'aprobado') returning id into rid;
    rs := rs || rid;
  end loop;
  perform set_config('t.ls', array_to_string(ls, ','), true);
  perform set_config('t.rs', array_to_string(rs, ','), true);
  perform set_config('t.ps', array_to_string(ps, ','), true);
  perform set_config('t.srv', v_srv::text, true);
end $$;

-- 1 · Sin ninguna persona que apruebe, el candado no rige: se puede cambiar una cuota y no frena nada (emitir sigue como siempre).
do $$
declare ls uuid[] := string_to_array(current_setting('t.ls'), ',')::uuid[]; rs uuid[] := string_to_array(current_setting('t.rs'), ',')::uuid[];
        e uuid := 'c2a20000-0000-4000-8000-000000000002'; j jsonb;
begin
  update public.conta_linea set importe_propio = 121.00, updated_by_name = 'Prueba' where id = ls[1];
  if exists (select 1 from public._conta_cuota_frenan(e, '2027-01')) then raise exception 'PRUEBA CUO2 · 1: sin aprobadores frena algo.'; end if;
end $$;

-- 2 · La administradora (ADM) se pone como aprobadora; la encargada (ENC), no. ENC no puede ponerla ni aprobar.
select set_config('request.jwt.claims', '{"sub":"c2a20000-0000-4000-8000-0000000000a2","role":"authenticated"}', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
do $$
declare e uuid := 'c2a20000-0000-4000-8000-000000000002'; ok boolean;
begin
  begin perform public.conta_cobro_aprobador_poner(e, 'c2a20000-0000-4000-8000-0000000000a2'); ok := false; exception when sqlstate '42501' then ok := true; end;
  if not ok then raise exception 'PRUEBA CUO2 · 2a: una encargada se pone aprobadora.'; end if;
end $$;
select set_config('request.jwt.claims', '{"sub":"c2a20000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
do $$
declare e uuid := 'c2a20000-0000-4000-8000-000000000002'; j jsonb;
begin
  j := public.conta_cobro_aprobador_poner(e, 'c2a20000-0000-4000-8000-0000000000a1');
  j := public.conta_cobro_aprobadores(e);
  if jsonb_array_length(j->'aprobadores') <> 1 or j->'aprobadores'->0->>'nombre' <> 'Administradora CUO2' or (j->>'soy_admin')::boolean is not true then raise exception 'PRUEBA CUO2 · 2b: %', j; end if;
end $$;

-- 3 · Antes de aprobar: emitir no numera (las cuotas no están aprobadas) y lo dice.
do $$
declare e uuid := 'c2a20000-0000-4000-8000-000000000002'; rs uuid[] := string_to_array(current_setting('t.rs'), ',')::uuid[]; j jsonb;
begin
  j := public.conta_notas_emitir(e, '2027-01', null, array[rs[1]], 12100);
  if (j->>'n')::int <> 0 or j->>'frase' not like '%no están aprobadas%' then raise exception 'PRUEBA CUO2 · 3: emite sin cuotas aprobadas: %', j; end if;
end $$;

-- 4 · La vista, antes de aprobar: la Alfa se cambió a 121,00 y GoCardless dice 121,00 → cuadran las tres (n=3, total 213,75 €... 12100+6050+3025 = 21175).
do $$
declare e uuid := 'c2a20000-0000-4000-8000-000000000002'; v jsonb;
begin
  v := public.conta_cuota_aprobar_vista(e, '2027-01');
  if (v->>'n')::int <> 3 or (v->>'total_cent')::bigint <> 21175 or (v->>'aprobable')::boolean is not true or (v->>'soy_aprobador')::boolean is not true then raise exception 'PRUEBA CUO2 · 4: %', v; end if;
end $$;

-- 4b · Si una no cuadra con GoCardless, no se aprueba y dice cuál.
do $$
declare e uuid := 'c2a20000-0000-4000-8000-000000000002'; ok boolean;
begin
  update public.conta_gc_suscripcion set proximo_cobro_importe = 61.00 where gc_id = 'SBCUC22';
  begin perform public.conta_cuota_aprobar(e, '2027-01', 3, 21175); ok := false;
  exception when sqlstate 'P0001' then ok := sqlerrm like '%Beta Inventada SL%Sumied cobraría 60,50 € y GoCardless 61,00 €%'; end;
  if not ok then raise exception 'PRUEBA CUO2 · 4b: aprobó con una cuota que no cuadra o no lo dijo.'; end if;
  update public.conta_gc_suscripcion set proximo_cobro_importe = 60.50 where gc_id = 'SBCUC22';
end $$;

-- 5 · Aprobar con un n o un total que no son los confirmados: no aprueba.
do $$
declare e uuid := 'c2a20000-0000-4000-8000-000000000002'; ok boolean;
begin
  begin perform public.conta_cuota_aprobar(e, '2027-01', 3, 21174); ok := false; exception when sqlstate 'P0001' then ok := sqlerrm like '%Lo que confirmaste ya no es lo que hay%'; end;
  if not ok then raise exception 'PRUEBA CUO2 · 5: aprobó con otro total.'; end if;
  if exists (select 1 from public.conta_cuota_aprobacion where company_id = e) then raise exception 'PRUEBA CUO2 · 5b: quedó una aprobación.'; end if;
end $$;

-- 5c · La encargada (sin permiso) no aprueba.
select set_config('request.jwt.claims', '{"sub":"c2a20000-0000-4000-8000-0000000000a2","role":"authenticated"}', true);
do $$
declare e uuid := 'c2a20000-0000-4000-8000-000000000002'; ok boolean;
begin
  begin perform public.conta_cuota_aprobar(e, '2027-01', 3, 21175); ok := false; exception when sqlstate '42501' then ok := true; end;
  if not ok then raise exception 'PRUEBA CUO2 · 5c: aprobó quien no tiene el permiso.'; end if;
end $$;

-- 6 · La administradora aprueba: frase con contenido.
select set_config('request.jwt.claims', '{"sub":"c2a20000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
do $$
declare e uuid := 'c2a20000-0000-4000-8000-000000000002'; j jsonb; v jsonb;
begin
  j := public.conta_cuota_aprobar(e, '2027-01', 3, 21175);
  if j->>'frase' <> 'Aprobadas 3 cuotas de enero de 2027: 211,75 €. Solo pueden cambiarlas: Administradora CUO2.' then raise exception 'PRUEBA CUO2 · 6a: %', j; end if;
  v := public.conta_cuota_aprobar_vista(e, '2027-01');
  if v->'aprobacion' is null or (select count(*) from jsonb_each_text(v->'estados') where value = 'aprobada') <> 3 then raise exception 'PRUEBA CUO2 · 6b: %', v; end if;
end $$;

-- 7 · La encargada (sin permiso) NO puede cambiar una cuota aprobada: ni la línea, ni la tarifa, ni dar de alta otra viva ese mes.
select set_config('request.jwt.claims', '{"sub":"c2a20000-0000-4000-8000-0000000000a2","role":"authenticated"}', true);
do $$
declare ls uuid[] := string_to_array(current_setting('t.ls'), ',')::uuid[]; ps uuid[] := string_to_array(current_setting('t.ps'), ',')::uuid[];
        e uuid := 'c2a20000-0000-4000-8000-000000000002'; a uuid := 'c2a20000-0000-4000-8000-000000000001'; srv uuid := current_setting('t.srv')::uuid; ok boolean;
begin
  begin update public.conta_linea set importe_propio = 99 where id = ls[2]; ok := false; exception when sqlstate '42501' then ok := sqlerrm like 'Cuota aprobada: solo la cambia quien tiene permiso%'; end;
  if not ok then raise exception 'PRUEBA CUO2 · 7a: una encargada sin permiso cambió el importe.'; end if;
  begin update public.conta_linea set detalle = 'otro concepto' where id = ls[2]; ok := false; exception when sqlstate '42501' then ok := true; end;
  if not ok then raise exception 'PRUEBA CUO2 · 7b: cambió el concepto.'; end if;
  begin delete from public.conta_linea where id = ls[3]; ok := false; exception when sqlstate '42501' then ok := true; end;
  if not ok then raise exception 'PRUEBA CUO2 · 7c: borró una cuota aprobada.'; end if;
  begin insert into public.conta_linea (account_id, company_id, party_id, servicio_id, origen, desde, importe_propio) values (a, e, ps[1], srv, 'manual', date '2026-01-01', 10); ok := false; exception when sqlstate '42501' then ok := true; end;
  if not ok then raise exception 'PRUEBA CUO2 · 7d: dio de alta una cuota viva ese mes.'; end if;
  -- Lo que no es de la cuota no se frena: el nombre del trabajador no cambia el importe.
  if exists (select 1 from public.conta_cuota_cambio_tras_aprobar) then raise exception 'PRUEBA CUO2 · 7e: quedó un cambio apuntado de un intento fallido.'; end if;
end $$;

-- 7f · La tarifa: una cuota con tarifa (sin importe propio) se aprueba y su tarifa no la cambia quien no aprueba. Se prepara como administradora.
select set_config('request.jwt.claims', '{"sub":"c2a20000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
do $$
declare ls uuid[] := string_to_array(current_setting('t.ls'), ',')::uuid[]; ps uuid[] := string_to_array(current_setting('t.ps'), ',')::uuid[];
        e uuid := 'c2a20000-0000-4000-8000-000000000002'; a uuid := 'c2a20000-0000-4000-8000-000000000001'; srv uuid := current_setting('t.srv')::uuid; v jsonb; t uuid;
begin
  -- La Gamma pasa a precio de tarifa (30,25 €): importe propio fuera, tarifa propia desde 2026-01 (se cambia como administradora con permiso → queda «cambiada»).
  insert into public.conta_tarifa (account_id, company_id, servicio_id, party_id, importe, periodo, desde, origen) values (a, e, srv, ps[3], 30.25, 'mes', date '2026-01-01', 'manual') returning id into t;
  perform set_config('t.tarifa', t::text, true);
  update public.conta_linea set importe_propio = null where id = ls[3];
  v := public.conta_cuota_aprobar_vista(e, '2027-01');
  if (select count(*) from jsonb_each_text(v->'estados') where value = 'cambiada') <> 1 or (v->>'cambiadas')::int < 1 then raise exception 'PRUEBA CUO2 · 7f: el cambio por una persona con permiso no deja la cuota «cambiada»: %', v; end if;
  if (select origen from public.conta_cuota_cambio_tras_aprobar where linea_id = ls[3] and resuelta_at is null order by cuando limit 1) <> 'persona' then raise exception 'PRUEBA CUO2 · 7g: origen mal.'; end if;
end $$;

-- 8 · Con una cuota cambiada tras aprobar, emitir no la numera (aunque su cliente esté aprobado y listo) y dice por qué; las otras sí.
do $$
declare e uuid := 'c2a20000-0000-4000-8000-000000000002'; rs uuid[] := string_to_array(current_setting('t.rs'), ',')::uuid[]; j jsonb;
begin
  j := public.conta_notas_emitir(e, '2027-01', null, array[rs[3]], 3025);
  if (j->>'n')::int <> 0 or j->>'frase' not like '%Gamma Inventada SL%no están aprobadas%' then raise exception 'PRUEBA CUO2 · 8a: %', j; end if;
  j := public.conta_notas_emitir(e, '2027-01', null, array[rs[1], rs[2]], 12100 + 6050);
  if (j->>'n')::int <> 2 then raise exception 'PRUEBA CUO2 · 8b: no emite las aprobadas y sin cambios: %', j; end if;
end $$;

-- 9 · Volver a aprobar libera la cuota (la anterior pasa a «sustituida»), y ahora emitir la numera.
do $$
declare e uuid := 'c2a20000-0000-4000-8000-000000000002'; rs uuid[] := string_to_array(current_setting('t.rs'), ',')::uuid[]; j jsonb; v jsonb;
begin
  v := public.conta_cuota_aprobar_vista(e, '2027-01');
  j := public.conta_cuota_aprobar(e, '2027-01', (v->>'n')::int, (v->>'total_cent')::bigint);
  if (select count(*) from public.conta_cuota_aprobacion where company_id = e and estado = 'vigente') <> 1 or (select count(*) from public.conta_cuota_aprobacion where company_id = e and estado = 'sustituida') <> 1 then raise exception 'PRUEBA CUO2 · 9a: vigentes/sustituidas mal.'; end if;
  if exists (select 1 from public.conta_cuota_cambio_tras_aprobar where company_id = e and resuelta_at is null) then raise exception 'PRUEBA CUO2 · 9b: quedan cambios sin resolver.'; end if;
  j := public.conta_notas_emitir(e, '2027-01', null, array[rs[3]], 3025);
  if (j->>'n')::int <> 1 then raise exception 'PRUEBA CUO2 · 9c: %', j; end if;
end $$;

-- 10 · La tarifa por quien no aprueba: falla; el servidor sin motivo pasa pero queda «cambiada» (origen servidor); una tanda con motivo, igual con su motivo.
select set_config('request.jwt.claims', '{"sub":"c2a20000-0000-4000-8000-0000000000a2","role":"authenticated"}', true);
do $$
declare t uuid := current_setting('t.tarifa')::uuid; ok boolean;
begin
  begin update public.conta_tarifa set importe = 40 where id = t; ok := false; exception when sqlstate '42501' then ok := true; end;
  if not ok then raise exception 'PRUEBA CUO2 · 10a: cambió una tarifa de una cuota aprobada quien no tiene el permiso.'; end if;
end $$;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select set_config('request.jwt.claim.role', 'service_role', true);
do $$
declare ls uuid[] := string_to_array(current_setting('t.ls'), ',')::uuid[]; e uuid := 'c2a20000-0000-4000-8000-000000000002'; v jsonb;
begin
  -- El servidor (sin persona) cambia el importe de la Beta: pasa, queda apuntado como «servidor» y la cuota pasa a «cambiada».
  update public.conta_linea set importe_propio = 60.50, detalle = 'x', updated_by_name = 'Lectura nocturna' where id = ls[2];
  if (select origen from public.conta_cuota_cambio_tras_aprobar where linea_id = ls[2] and resuelta_at is null) <> 'servidor' then raise exception 'PRUEBA CUO2 · 10b.'; end if;
  -- Una tanda con motivo.
  perform set_config('conta.cuota_tanda', 'Tanda de prueba CUO2', true);
  update public.conta_linea set detalle = 'y' where id = ls[1];
  if (select motivo from public.conta_cuota_cambio_tras_aprobar where linea_id = ls[1] and resuelta_at is null) <> 'Tanda de prueba CUO2' or (select origen from public.conta_cuota_cambio_tras_aprobar where linea_id = ls[1] and resuelta_at is null) <> 'tanda' then raise exception 'PRUEBA CUO2 · 10c.'; end if;
  perform set_config('conta.cuota_tanda', '', true);
  v := public.conta_cuota_aprobar_vista(e, '2027-01');
  if (select count(*) from jsonb_each_text(v->'estados') where value = 'cambiada') <> 2 then raise exception 'PRUEBA CUO2 · 10d: %', v; end if;
  -- Y el registro de siempre (conta_gestoria_cambio) apunta todo igual.
  if (select count(*) from public.conta_gestoria_cambio where registro_id = ls[1] and accion = 'cambio') < 1 then raise exception 'PRUEBA CUO2 · 10e: falta el registro de siempre.'; end if;
end $$;

-- 11 · El candado del cargo: la Alfa (cambiada) con su aviso bien hecho no se carga; lo dice. (Su nota se numera antes por la vía de servicio.)
do $$
declare e uuid := 'c2a20000-0000-4000-8000-000000000002'; rs uuid[] := string_to_array(current_setting('t.rs'), ',')::uuid[]; c jsonb; x jsonb;
begin
  perform public._conta_cobro_evento(rs[1], 'aviso_cargo', 'Aviso de prueba', jsonb_build_object('total_cent', 12100), 'Persona de prueba');
  perform public._conta_cobro_evento(rs[2], 'aviso_cargo', 'Aviso de prueba', jsonb_build_object('total_cent', 6050), 'Persona de prueba');
  perform public._conta_cobro_evento(rs[3], 'aviso_cargo', 'Aviso de prueba', jsonb_build_object('total_cent', 3025), 'Persona de prueba');
  c := public.conta_cobro_candado(e, '2027-01');
  select y into x from jsonb_array_elements(c) y where y->>'recibo_id' = rs[1]::text;
  if (x->>'ok')::boolean or x->>'motivo' not like '%no se carga%cambió después de aprobarla%' then raise exception 'PRUEBA CUO2 · 11a: %', c; end if;
  select y into x from jsonb_array_elements(c) y where y->>'recibo_id' = rs[3]::text;
  if not (x->>'ok')::boolean then raise exception 'PRUEBA CUO2 · 11b: la Gamma (aprobada de nuevo) no sale: %', c; end if;
end $$;

-- 12 · Permisos de las funciones.
do $$
begin
  if has_function_privilege('anon', 'public.conta_cuota_aprobar(uuid,text,integer,bigint)', 'execute') then raise exception 'PRUEBA CUO2 · 12a: anon aprueba.'; end if;
  if has_function_privilege('authenticated', 'public._conta_cuota_frenan(uuid,text)', 'execute') then raise exception 'PRUEBA CUO2 · 12b: authenticated lee los frenos.'; end if;
  if has_table_privilege('authenticated', 'public.conta_cuota_aprobacion', 'insert') then raise exception 'PRUEBA CUO2 · 12c: authenticated escribe aprobaciones.'; end if;
  raise notice 'PRUEBA CUO2: todo bien.';
end $$;
rollback;
