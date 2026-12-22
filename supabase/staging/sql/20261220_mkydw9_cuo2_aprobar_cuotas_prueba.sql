-- supabase/staging/sql/20261220_mkydw9_cuo2_aprobar_cuotas_prueba.sql
--
-- SOLO STAGING / BASE LOCAL. Prueba de CUO2 (20261220T0100_mkydw9_cuo2_aprobar_cuotas), con CB1, CB2, CB3 y SEL2 puestas delante.
-- Todo en una transacción con ROLLBACK. Datos INVENTADOS (T11). Autónoma emisora con tres clientes con cuota en enero de 2027, cada una atada a su
-- suscripción de GoCardless y con su nota preparada. Personas: una administradora que aprueba (ADM) y una encargada que no (ENC).
-- Lo que se aprueba lo calcula conta-cobro (la misma función que la nota) y llega a _conta_cuota_aprobar; aquí se le pasa a mano lo que pasaría.
-- Se comprueba: sin aprobadores nada cambia; aprobar solo por el servidor y en nombre de quien tiene el permiso; no aprueba con problemas, con un
-- importe distinto de GoCardless ni con n o total distintos de lo confirmado; aprueba y emitir numera; quien no aprueba no cambia cuota, tarifa, precio,
-- IVA ni retención (42501); quien aprueba sí, y su cliente frena; una nota con otro importe u otros conceptos que lo aprobado frena; el servidor sin motivo
-- no cambia una cuota aprobada (la lectura de GoCardless) y con motivo sí, apuntado; volver a aprobar libera; el candado del cargo para; un mes pasado se aprueba.
-- sin usuario: las personas solo escriben cuotas, tarifas y precios por funciones SECURITY DEFINER (authenticated no tiene INSERT/UPDATE en esas
-- tablas), que corren con su auth.uid(); aquí se simula igual: como postgres con sus claims, que es lo que ve el disparador del candado.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA CUO2: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public._conta_cuota_aprobar(uuid,text,uuid,text,integer,bigint,jsonb,jsonb)') is null then raise exception 'PRUEBA CUO2 · 0: falta la migración de CUO2.'; end if;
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
  v_srv uuid; v_ret uuid; p uuid; k text; n int; v_correo text; ps uuid[] := '{}'; ls uuid[] := '{}'; rs uuid[] := '{}'; lid uuid; rid uuid;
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
    v_correo := lower(nombres[n]) || '@ejemplo.invalid';
    insert into public.customer_fiscal (party_id, account_id, entity_kind, email, fiscal_street, fiscal_postal_code, fiscal_city, withholding_rate_id)
      values (p, a, 'company', v_correo, 'Calle Inventada ' || n, '28001', 'Madrid', v_ret);
    insert into public.conta_gc_cliente (company_id, gc_id, account_id, nombre, correo, party_id) values (e, k, a, 'Pagador ' || k, v_correo, p);
    insert into public.conta_gc_enlace (company_id, gc_cliente_id, account_id, party_id, por, estado) values (e, k, a, p, 'correo', 'atado');
    insert into public.conta_gc_mandato (company_id, gc_id, account_id, gc_cliente_id, estado, creado, cuenta_final) values (e, 'MD' || k, a, k, 'active', now(), '1234');
    insert into public.conta_gc_suscripcion (company_id, gc_id, account_id, gc_cliente_id, mandato_gc_id, nombre, importe, estado, al_mes, proximo_cobro_importe, proximo_cobro_fecha)
      values (e, 'SB' || k, a, k, 'MD' || k, 'Cuota', imp[n] / 100.0, 'active', imp[n] / 100.0, imp[n] / 100.0, date '2027-01-04');
    insert into public.conta_cobro_cliente (company_id, party_id, account_id, gc_cliente_id) values (e, p, a, k) on conflict (company_id, party_id) do update set gc_cliente_id = excluded.gc_cliente_id;
    insert into public.conta_linea (account_id, company_id, party_id, servicio_id, origen, desde, importe_propio, suscripcion_gc_id) values (a, e, p, v_srv, 'gocardless', date '2026-01-01', imp[n] / 100.0, 'SB' || k) returning id into lid;
    ls := ls || lid;
    insert into public.conta_recibo (account_id, company_id, party_id, mes, clave, lineas, total_cent, cobrar_cent, decision)
      values (a, e, p, '2027-01', 'recibo:' || e || ':' || p || ':2027-01', jsonb_build_array(jsonb_build_object('asignacionId', lid, 'texto', 'Gestión inventada', 'importeCent', imp[n])),
              imp[n], imp[n], 'aprobado') returning id into rid;
    rs := rs || rid;
  end loop;
  perform set_config('t.ls', array_to_string(ls, ','), true);
  perform set_config('t.rs', array_to_string(rs, ','), true);
  perform set_config('t.ps', array_to_string(ps, ','), true);
  perform set_config('t.srv', v_srv::text, true);
end $$;

-- Lo que conta-cobro mandaría al aprobar: un cliente por nota, con su importe, lo de GoCardless y sus líneas tal como las calculó.
create or replace function pg_temp.clientes(e uuid, mes text) returns jsonb language sql as $$
  select coalesce(jsonb_agg(jsonb_build_object('party_id', r.party_id, 'cliente', p.name, 'cobrar_cent', r.cobrar_cent, 'gc_cent', r.cobrar_cent, 'pausada', false, 'lineas', r.lineas) order by p.name), '[]'::jsonb)
    from public.conta_recibo r join public.party p on p.id = r.party_id where r.company_id = e and r.mes = mes
$$;
create or replace function pg_temp.como(sub text) returns void language sql as $$
  select set_config('request.jwt.claims', case when sub is null then '{"role":"service_role"}' else format('{"sub":"%s","role":"authenticated"}', sub) end, true),
         set_config('request.jwt.claim.role', case when sub is null then 'service_role' else 'authenticated' end, true);
$$;

-- 1 · Sin ninguna persona que apruebe, el candado no rige: se puede cambiar una cuota y no frena nada.
do $$
declare ls uuid[] := string_to_array(current_setting('t.ls'), ',')::uuid[]; e uuid := 'c2a20000-0000-4000-8000-000000000002';
begin
  update public.conta_linea set detalle = 'sin candado', updated_by_name = 'Prueba' where id = ls[1];
  update public.conta_linea set detalle = null where id = ls[1];
  if exists (select 1 from public._conta_cuota_frenan(e, '2027-01')) then raise exception 'PRUEBA CUO2 · 1: sin aprobadores frena algo.'; end if;
end $$;

-- 2 · La administradora (ADM) se pone como aprobadora; la encargada (ENC) no puede.
select pg_temp.como('c2a20000-0000-4000-8000-0000000000a2');
do $$
declare e uuid := 'c2a20000-0000-4000-8000-000000000002'; ok boolean;
begin
  begin perform public.conta_cobro_aprobador_poner(e, 'c2a20000-0000-4000-8000-0000000000a2'); ok := false; exception when sqlstate '42501' then ok := true; end;
  if not ok then raise exception 'PRUEBA CUO2 · 2a: una encargada se pone aprobadora.'; end if;
end $$;
select pg_temp.como('c2a20000-0000-4000-8000-0000000000a1');
do $$
declare e uuid := 'c2a20000-0000-4000-8000-000000000002'; j jsonb;
begin
  j := public.conta_cobro_aprobador_poner(e, 'c2a20000-0000-4000-8000-0000000000a1');
  j := public.conta_cobro_aprobadores(e);
  if jsonb_array_length(j->'aprobadores') <> 1 or j->'aprobadores'->0->>'nombre' <> 'Administradora CUO2' or (j->>'soy_admin')::boolean is not true then raise exception 'PRUEBA CUO2 · 2b: %', j; end if;
end $$;

-- 3 · Antes de aprobar: emitir no numera y lo dice; el estado no tiene aprobación.
do $$
declare e uuid := 'c2a20000-0000-4000-8000-000000000002'; rs uuid[] := string_to_array(current_setting('t.rs'), ',')::uuid[]; j jsonb;
begin
  j := public.conta_notas_emitir(e, '2027-01', null, array[rs[1]], 12100);
  if (j->>'n')::int <> 0 or j->>'frase' not like '%no están aprobadas%' then raise exception 'PRUEBA CUO2 · 3: emite sin cuotas aprobadas: %', j; end if;
  j := public.conta_cuota_aprobacion_estado(e, '2027-01');
  if j->'aprobacion' <> 'null'::jsonb or (j->>'soy_aprobador')::boolean is not true then raise exception 'PRUEBA CUO2 · 3b: %', j; end if;
end $$;

-- 4 · Aprobar no lo llama una persona directamente: solo el servidor (que ha calculado con conta-cobro).
do $$
declare e uuid := 'c2a20000-0000-4000-8000-000000000002'; ok boolean;
begin
  begin perform public._conta_cuota_aprobar(e, '2027-01', 'c2a20000-0000-4000-8000-0000000000a1', 'x', 3, 21175, pg_temp.clientes(e, '2027-01'), '[]'); ok := false;
  exception when sqlstate '42501' then ok := true; end;
  if not ok then raise exception 'PRUEBA CUO2 · 4: una persona aprueba sin pasar por el servidor.'; end if;
end $$;
select pg_temp.como(null);
do $$
declare e uuid := 'c2a20000-0000-4000-8000-000000000002'; ok boolean; c jsonb := pg_temp.clientes('c2a20000-0000-4000-8000-000000000002', '2027-01');
        adm uuid := 'c2a20000-0000-4000-8000-0000000000a1'; enc uuid := 'c2a20000-0000-4000-8000-0000000000a2';
begin
  -- 4a · En nombre de quien no tiene el permiso: no.
  begin perform public._conta_cuota_aprobar(e, '2027-01', enc, 'Encargada CUO2', 3, 21175, c, '[]'); ok := false; exception when sqlstate '42501' then ok := true; end;
  if not ok then raise exception 'PRUEBA CUO2 · 4a: aprobó quien no tiene el permiso.'; end if;
  -- 4b · Con un problema (lo que conta-cobro ve frente a GoCardless): no, y dice cuál.
  begin perform public._conta_cuota_aprobar(e, '2027-01', adm, 'Administradora CUO2', 3, 21175, c, '[{"cliente":"Beta Inventada SL","motivo":"Sumied cobraría 60,50 € y GoCardless 61,00 €"}]'); ok := false;
  exception when sqlstate 'P0001' then ok := sqlerrm like '%Beta Inventada SL%Sumied cobraría 60,50 € y GoCardless 61,00 €%'; end;
  if not ok then raise exception 'PRUEBA CUO2 · 4b: aprobó con un problema o no lo dijo.'; end if;
  -- 4c · Un cliente cuyo importe no es el de GoCardless (y no está pausado): no.
  begin perform public._conta_cuota_aprobar(e, '2027-01', adm, 'Administradora CUO2', 3, 21175, jsonb_set(c, '{1,gc_cent}', '6100'), '[]'); ok := false;
  exception when sqlstate 'P0001' then ok := sqlerrm like '%no cuadra con GoCardless%Beta Inventada SL%'; end;
  if not ok then raise exception 'PRUEBA CUO2 · 4c: aprobó un importe distinto de GoCardless.'; end if;
  -- 4d · Pausada por Sumied: desde la pausa manda lo aprobado y no se compara.
  -- 4e · n o total distintos de lo confirmado: no.
  begin perform public._conta_cuota_aprobar(e, '2027-01', adm, 'Administradora CUO2', 3, 21174, c, '[]'); ok := false;
  exception when sqlstate 'P0001' then ok := sqlerrm like '%Lo que confirmaste ya no es lo que hay%'; end;
  if not ok then raise exception 'PRUEBA CUO2 · 4e: aprobó con otro total.'; end if;
  if exists (select 1 from public.conta_cuota_aprobacion where company_id = e) then raise exception 'PRUEBA CUO2 · 4f: quedó una aprobación.'; end if;
end $$;

-- 5 · Se aprueba (en nombre de ADM): frase con contenido; nada frena; emitir numera la Alfa.
do $$
declare e uuid := 'c2a20000-0000-4000-8000-000000000002'; rs uuid[] := string_to_array(current_setting('t.rs'), ',')::uuid[]; j jsonb;
begin
  j := public._conta_cuota_aprobar(e, '2027-01', 'c2a20000-0000-4000-8000-0000000000a1', 'Administradora CUO2', 3, 21175, jsonb_set(pg_temp.clientes(e, '2027-01'), '{2,pausada}', 'true'), '[]');
  if j->>'frase' <> 'Aprobado el cobro de enero de 2027: 3 clientes, 3 cuotas, 211,75 €. Solo pueden cambiarlas: Administradora CUO2.' then raise exception 'PRUEBA CUO2 · 5: %', j->>'frase'; end if;
  if exists (select 1 from public._conta_cuota_frenan(e, '2027-01')) then raise exception 'PRUEBA CUO2 · 5b: frena algo recién aprobado.'; end if;
  j := public.conta_notas_emitir(e, '2027-01', 'Prueba', array[rs[1]], 12100);
  if (j->>'n')::int <> 1 then raise exception 'PRUEBA CUO2 · 5c: no numera lo aprobado: %', j; end if;
end $$;

-- 6 · La encargada no cambia nada de lo que mueve el precio o el concepto: cuota, tarifa del cliente, precio general, IVA, retención.
select pg_temp.como('c2a20000-0000-4000-8000-0000000000a2');
do $$
declare e uuid := 'c2a20000-0000-4000-8000-000000000002'; a uuid := 'c2a20000-0000-4000-8000-000000000001';
        ls uuid[] := string_to_array(current_setting('t.ls'), ',')::uuid[]; ps uuid[] := string_to_array(current_setting('t.ps'), ',')::uuid[];
        srv uuid := current_setting('t.srv')::uuid; ok boolean; paso text;
begin
  foreach paso in array array['linea', 'tarifa', 'precio', 'iva', 'retencion'] loop
    begin
      case paso
        when 'linea' then update public.conta_linea set importe_propio = 70.00 where id = ls[2];
        when 'tarifa' then insert into public.conta_tarifa (account_id, company_id, servicio_id, party_id, importe, periodo, desde) values (a, e, srv, ps[2], 50, 'mes', date '2027-01-01');
        when 'precio' then insert into public.conta_precio (account_id, company_id, servicio_id, forma, periodo, importe, desde) values (a, e, srv, 'fijo', 'mes', 40, date '2027-01-01');
        when 'iva' then insert into public.conta_gestoria_ajustes (company_id, account_id, iva_pct) values (e, a, 10) on conflict (company_id) do update set iva_pct = 10;
        when 'retencion' then update public.customer_fiscal set withholding_rate_id = null where party_id = ps[2];
      end case;
      ok := false;
    exception when sqlstate '42501' then ok := sqlerrm like 'Cuota aprobada: solo la cambia quien tiene permiso%';
    end;
    if not ok then raise exception 'PRUEBA CUO2 · 6 (%): la encargada cambia lo aprobado.', paso; end if;
  end loop;
  -- 6b · Guardar otro ajuste de la empresa (insert … on conflict) sin tocar el IVA: pasa.
  insert into public.conta_gestoria_ajustes (company_id, account_id, mitad_de_mes) values (e, a, 'mes_entero') on conflict (company_id) do update set mitad_de_mes = excluded.mitad_de_mes;
end $$;
reset role;
-- Lo que no mueve nada sí puede (p. ej., las notas de la ficha).
do $$ begin
  update public.customer_fiscal set notes = 'nota de prueba' where party_id = (string_to_array(current_setting('t.ps'), ',')::uuid[])[2];
end $$;

-- 7 · La administradora sí cambia la Beta: queda apuntado y su nota frena (emitir no la numera); el estado dice «cambiada».
select pg_temp.como('c2a20000-0000-4000-8000-0000000000a1');
do $$
declare ls uuid[] := string_to_array(current_setting('t.ls'), ',')::uuid[];
begin
  update public.conta_linea set importe_propio = 70.00 where id = ls[2];
end $$;
do $$
declare e uuid := 'c2a20000-0000-4000-8000-000000000002'; ls uuid[] := string_to_array(current_setting('t.ls'), ',')::uuid[]; rs uuid[] := string_to_array(current_setting('t.rs'), ',')::uuid[];
        ps uuid[] := string_to_array(current_setting('t.ps'), ',')::uuid[]; j jsonb;
begin
  if not exists (select 1 from public.conta_cuota_cambio_tras_aprobar where linea_id = ls[2] and party_id = ps[2] and origen = 'persona' and quien_name is not null) then raise exception 'PRUEBA CUO2 · 7: no quedó apuntado.'; end if;
  if not exists (select 1 from public._conta_cuota_frenan(e, '2027-01') where o_party = ps[2] and o_motivo like '%después de aprobar%') then raise exception 'PRUEBA CUO2 · 7b: la Beta no frena.'; end if;
  j := public.conta_notas_emitir(e, '2027-01', null, array[rs[2]], 6050);
  if (j->>'n')::int <> 0 then raise exception 'PRUEBA CUO2 · 7c: numera una cuota cambiada: %', j; end if;
  j := public.conta_cuota_aprobacion_estado(e, '2027-01');
  if j->'estados'->>(ps[2]::text) <> 'cambiada' or j->'estados'->>(ps[1]::text) <> 'aprobada' or (j->>'frenan')::int <> 1 or jsonb_array_length(j->'cambios') <> 1 then raise exception 'PRUEBA CUO2 · 7d: %', j; end if;
end $$;

-- 8 · Una nota con otro importe o con otros conceptos que lo aprobado frena (la Gamma), con la misma vara.
select pg_temp.como(null);
do $$
declare e uuid := 'c2a20000-0000-4000-8000-000000000002'; rs uuid[] := string_to_array(current_setting('t.rs'), ',')::uuid[]; ps uuid[] := string_to_array(current_setting('t.ps'), ',')::uuid[]; m jsonb;
begin
  update public.conta_recibo set cobrar_cent = 3000 where id = rs[3];
  m := public.conta_cuota_frenan_mapa(e, '2027-01');
  if m->>(ps[3]::text) not like '%se aprobó 30,25 € y la nota es de 30,00 €%' then raise exception 'PRUEBA CUO2 · 8a: %', m; end if;
  update public.conta_recibo set cobrar_cent = 3025, lineas = jsonb_set(lineas, '{0,texto}', '"Otra cosa"') where id = rs[3];
  m := public.conta_cuota_frenan_mapa(e, '2027-01');
  if m->>(ps[3]::text) not like '%conceptos no son los aprobados%' then raise exception 'PRUEBA CUO2 · 8b: %', m; end if;
  update public.conta_recibo set lineas = jsonb_set(lineas, '{0,texto}', '"Gestión inventada"') where id = rs[3];
  if public.conta_cuota_frenan_mapa(e, '2027-01') ? ps[3]::text then raise exception 'PRUEBA CUO2 · 8c: la Gamma sigue frenando.'; end if;
  -- 8d · Un cargo extra (línea con extraId, que suma a la nota) no es una cuota: no frena.
  update public.conta_recibo set cobrar_cent = 3025 + 1000, lineas = lineas || '[{"texto":"Cargo extra inventado","importeCent":1000,"extraId":"00000000-0000-4000-8000-0000000000e1"}]'::jsonb where id = rs[3];
  if public.conta_cuota_frenan_mapa(e, '2027-01') ? ps[3]::text then raise exception 'PRUEBA CUO2 · 8d: un cargo extra frena: %', public.conta_cuota_frenan_mapa(e, '2027-01'); end if;
  update public.conta_recibo set cobrar_cent = 3025, lineas = (select jsonb_agg(l) from jsonb_array_elements(lineas) l where not (l ? 'extraId')) where id = rs[3];
end $$;

-- 9 · El servidor (la lectura nocturna de GoCardless) no cambia una cuota aprobada sin motivo; con motivo (tanda), sí, apuntado; añadir sí puede.
do $$
declare e uuid := 'c2a20000-0000-4000-8000-000000000002'; a uuid := 'c2a20000-0000-4000-8000-000000000001'; ls uuid[] := string_to_array(current_setting('t.ls'), ',')::uuid[];
        ps uuid[] := string_to_array(current_setting('t.ps'), ',')::uuid[]; srv uuid := current_setting('t.srv')::uuid; ok boolean;
begin
  begin update public.conta_linea set importe_propio = 33.00, updated_by_name = 'GoCardless (lectura de cada noche)' where id = ls[3]; ok := false;
  exception when sqlstate '42501' then ok := sqlerrm like '%el servidor no la cambia sin motivo%'; end;
  if not ok then raise exception 'PRUEBA CUO2 · 9a: el servidor pisó una cuota aprobada.'; end if;
  perform set_config('conta.cuota_tanda', 'Tanda de prueba', true);
  update public.conta_linea set detalle = 'por tanda', updated_by_name = 'Tanda' where id = ls[3];
  perform set_config('conta.cuota_tanda', '', true);
  if not exists (select 1 from public.conta_cuota_cambio_tras_aprobar where linea_id = ls[3] and origen = 'tanda' and motivo = 'Tanda de prueba') then raise exception 'PRUEBA CUO2 · 9b: la tanda no quedó apuntada.'; end if;
  insert into public.conta_linea (account_id, company_id, party_id, servicio_id, origen, desde, importe_propio) values (a, e, ps[1], srv, 'manual', date '2026-12-01', 5.00);
  if not exists (select 1 from public.conta_cuota_cambio_tras_aprobar where party_id = ps[1] and origen = 'servidor') then raise exception 'PRUEBA CUO2 · 9c: la cuota nueva no quedó apuntada.'; end if;
end $$;

-- 10 · El candado del cargo: la Alfa (numerada) con su aviso cuadra con GoCardless; con una cuota nueva sin aprobar, no se carga.
do $$
declare e uuid := 'c2a20000-0000-4000-8000-000000000002'; rs uuid[] := string_to_array(current_setting('t.rs'), ',')::uuid[]; c jsonb;
begin
  perform public._conta_cobro_evento(rs[1], 'aviso_cargo', 'Aviso de prueba', jsonb_build_object('total_cent', 12100), 'Prueba');
  select x into c from jsonb_array_elements(public.conta_cobro_candado(e, '2027-01')) x where (x->>'recibo_id')::uuid = rs[1];
  if (c->>'ok')::boolean or c->>'motivo' not like '%no se carga: una de sus cuotas se cambió después de aprobar%' then raise exception 'PRUEBA CUO2 · 10: %', c; end if;
end $$;

-- 11 · Volver a aprobar (con las notas ya rehechas) libera: nada frena y los cambios quedan resueltos.
do $$
declare e uuid := 'c2a20000-0000-4000-8000-000000000002'; rs uuid[] := string_to_array(current_setting('t.rs'), ',')::uuid[]; j jsonb; c jsonb;
begin
  update public.conta_recibo set cobrar_cent = 7000, total_cent = 7000, lineas = jsonb_set(lineas, '{0,importeCent}', '7000') where id = rs[2];
  c := pg_temp.clientes(e, '2027-01');
  j := public._conta_cuota_aprobar(e, '2027-01', 'c2a20000-0000-4000-8000-0000000000a1', 'Administradora CUO2', 3, 22125, c, '[]');
  if exists (select 1 from public._conta_cuota_frenan(e, '2027-01')) then raise exception 'PRUEBA CUO2 · 11: sigue frenando tras volver a aprobar.'; end if;
  if exists (select 1 from public.conta_cuota_cambio_tras_aprobar where company_id = e and resuelta_at is null) then raise exception 'PRUEBA CUO2 · 11b: quedan cambios abiertos.'; end if;
  if (select count(*) from public.conta_cuota_aprobacion where company_id = e and mes = '2027-01') <> 2
     or (select count(*) from public.conta_cuota_aprobacion where company_id = e and mes = '2027-01' and estado = 'vigente') <> 1 then raise exception 'PRUEBA CUO2 · 11c: la anterior no quedó sustituida.'; end if;
  select x into c from jsonb_array_elements(public.conta_cobro_candado(e, '2027-01')) x where (x->>'recibo_id')::uuid = rs[1];
  if not (c->>'ok')::boolean then raise exception 'PRUEBA CUO2 · 11d: el cargo de la Alfa no sale: %', c; end if;
end $$;

-- 12 · Un mes pasado se puede aprobar (no se bloquea), y su aprobación no pone candado (el mes ya pasó).
do $$
declare e uuid := 'c2a20000-0000-4000-8000-000000000002'; ps uuid[] := string_to_array(current_setting('t.ps'), ',')::uuid[]; j jsonb;
        ls uuid[] := string_to_array(current_setting('t.ls'), ',')::uuid[];
begin
  j := public._conta_cuota_aprobar(e, '2026-11', 'c2a20000-0000-4000-8000-0000000000a1', 'Administradora CUO2', 1, 100,
         jsonb_build_array(jsonb_build_object('party_id', ps[1], 'cliente', 'Alfa', 'cobrar_cent', 100, 'gc_cent', null, 'lineas', '[]'::jsonb)), '[]');
  if j->>'frase' not like 'Aprobado el cobro de noviembre de 2026: 1 clientes, 0 cuotas, 1,00 €%' then raise exception 'PRUEBA CUO2 · 12: %', j->>'frase'; end if;
end $$;

-- 12b · Una aprobadora desactivada ya no aprueba ni pasa el candado.
do $$
declare e uuid := 'c2a20000-0000-4000-8000-000000000002'; ok boolean;
begin
  update public.user_profiles set active = false where user_id = 'c2a20000-0000-4000-8000-0000000000a1';
  begin perform public._conta_cuota_aprobar(e, '2027-01', 'c2a20000-0000-4000-8000-0000000000a1', 'x', 3, 22125, pg_temp.clientes(e, '2027-01'), '[]'); ok := false;
  exception when sqlstate '42501' then ok := true; end;
  update public.user_profiles set active = true where user_id = 'c2a20000-0000-4000-8000-0000000000a1';
  if not ok then raise exception 'PRUEBA CUO2 · 12b: aprueba una persona desactivada.'; end if;
end $$;

-- 13 · Quitar a la única aprobadora con cuotas aprobadas de un mes que viene: no.
select pg_temp.como('c2a20000-0000-4000-8000-0000000000a1');
do $$
declare e uuid := 'c2a20000-0000-4000-8000-000000000002'; ok boolean;
begin
  begin perform public.conta_cobro_aprobador_quitar(e, 'c2a20000-0000-4000-8000-0000000000a1'); ok := false; exception when sqlstate 'P0001' then ok := true; end;
  if not ok then raise exception 'PRUEBA CUO2 · 13: quitó a la única aprobadora.'; end if;
end $$;

-- 14 · La vuelta atrás, sobre estos datos: quita el candado (un cambio de la encargada vuelve a pasar) y deja el registro.
reset role;
\i supabase/vuelta-atras/20261220T0100_mkydw9_cuo2_aprobar_cuotas.down.sql
do $$
declare ls uuid[] := string_to_array(current_setting('t.ls'), ',')::uuid[]; e uuid := 'c2a20000-0000-4000-8000-000000000002';
begin
  perform set_config('request.jwt.claims', '{"sub":"c2a20000-0000-4000-8000-0000000000a2","role":"authenticated"}', true);
  update public.conta_linea set detalle = 'tras la vuelta atrás' where id = ls[2];
  if to_regprocedure('public._conta_cuota_aprobar(uuid,text,uuid,text,integer,bigint,jsonb,jsonb)') is not null then raise exception 'PRUEBA CUO2 · 14: queda la función de aprobar.'; end if;
  if (select count(*) from public.conta_cuota_aprobacion where company_id = e) = 0 then raise exception 'PRUEBA CUO2 · 14b: se perdió el registro de lo aprobado.'; end if;
  if pg_get_functiondef('public.conta_cobro_candado(uuid,text)'::regprocedure) like '%_conta_cuota_frenan%' then raise exception 'PRUEBA CUO2 · 14c: el candado del cargo no volvió a SEL2.'; end if;
end $$;

select 'PRUEBA CUO2: todo en verde' as resultado;
rollback;
