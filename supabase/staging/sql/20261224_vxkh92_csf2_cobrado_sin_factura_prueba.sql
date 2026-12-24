-- supabase/staging/sql/20261224_vxkh92_csf2_cobrado_sin_factura_prueba.sql
--
-- SOLO STAGING. Prueba de CSF2 (20261224T2200_vxkh92_csf2_cobrado_sin_factura), con la 2200 puesta delante. Todo en una transacción con ROLLBACK.
-- Datos INVENTADOS (T11), en una cuenta propia.
--   1 · la lista: solo lo cobrado sin factura (ni lo fallido, ni lo que ya la tiene, tampoco por partes, ni lo que no paga un cliente), con su porqué.
--   2 · una factura suya sin cobro atado se dice («puede ser»); la que ya paga otro cobro, no.   3 · la pantalla: las mismas filas; suman la cifra.
--   4 · el correo: solo lo de más de tres días, UNO al día; sin nada nuevo no hay otro.   5 · los lunes se recuerda, desde «lunes_desde».
--   9 · a medias, anulada, a cuenta de otra, «no se factura», tarjeta decidida, banco sin cruzar y el encargado de otras empresas.
--   6 · con factura deja la lista y lo avisado.   7 · si el control falla, el correo lo dice.   8 · permisos y otra cuenta.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA CSF2: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_cobrado_sin_factura_vigilar(date)') is null then raise exception 'PRUEBA CSF2 · 0: falta la 2200.'; end if;
end $$;
set local statement_timeout = '60s';

do $$
declare
  a uuid := 'c5f20000-0000-4000-8000-000000000001'; e uuid := 'c5f20000-0000-4000-8000-000000000002'; o uuid := 'c5f20000-0000-4000-8000-000000000003';
  u uuid := 'c5f20000-0000-4000-8000-0000000000a1'; f uuid := 'c5f20000-0000-4000-8000-0000000000a2';
  t uuid := 'c5f20000-0000-4000-8000-0000000000b0'; st uuid := 'c5f20000-0000-4000-8000-0000000000b1';
  p1 uuid := 'c5f20000-0000-4000-8000-0000000000c1'; p2 uuid := 'c5f20000-0000-4000-8000-0000000000c2';
  r record; m text; j jsonb; n int;
begin
  insert into auth.users (id, email) values (u, 'admin@csf2-prueba.test'), (f, 'fuera@csf2-prueba.test');
  insert into public.accounts (id, name, slug, status, business_type, product_brand) values
    (a, 'Cuenta de prueba CSF2', 'prueba-csf2', 'active', 'otra_actividad', 'contabilidad'), (o, 'Otra de prueba CSF2', 'prueba-csf2-otra', 'active', 'otra_actividad', 'contabilidad');
  insert into public.user_profiles (user_id, account_id, role, active, display_name, terms_accepted_at, welcome_completed_at) values
    (u, a, 'admin', true, 'Prueba CSF2', now(), now()), (f, o, 'admin', true, 'Fuera CSF2', now(), now());
  insert into public.company (id, account_id, legal_name, entity_kind) values (e, a, 'Emisora de Prueba CSF2', 'self_employed');
  insert into public.party (id, account_id, name) values (p1, a, 'Ana Lista Inventada'), (p2, a, 'Berta Banco Inventada');
  insert into public.conta_gc_cliente (company_id, gc_id, account_id, nombre, party_id) values (e, 'CU-CSF2', a, 'Ana Lista Inventada', p1);
  insert into public.conta_gc_mandato (company_id, gc_id, account_id, gc_cliente_id, estado, creado) values (e, 'MD-CSF2', a, 'CU-CSF2', 'active', now());
  -- 1 con factura · 2 con factura por partes · 3 sin factura · 4 fallido · 5 de antes de «desde» · 6 de hace dos días
  insert into public.conta_gc_cobro (company_id, gc_id, account_id, mandato_gc_id, estado, importe, fecha, descripcion) values
    (e, 'PM-CSF2-1', a, 'MD-CSF2', 'paid_out', 10, '2026-12-01', 'Cuota'), (e, 'PM-CSF2-2', a, 'MD-CSF2', 'paid_out', 20, '2026-12-01', 'Cuota'),
    (e, 'PM-CSF2-3', a, 'MD-CSF2', 'confirmed', 30, '2026-12-02', 'Cuota'), (e, 'PM-CSF2-4', a, 'MD-CSF2', 'failed', 40, '2026-12-02', 'Cuota'),
    (e, 'PM-CSF2-5', a, 'MD-CSF2', 'paid_out', 50, '2026-10-30', 'Cuota'), (e, 'PM-CSF2-6', a, 'MD-CSF2', 'paid_out', 60, '2026-12-07', 'Cuota');
  insert into public.treasury_account (id, account_id, company_id, kind, name, iban) values (t, a, e, 'bank', 'Banco Prueba CSF2', 'ES9199990001510200012345');
  insert into public.bank_statement (id, account_id, company_id, treasury_account_id, source, format, period_from, period_to, movements_count, new_count, repeated_count, continuity, unchecked_reason)
  values (st, a, e, t, 'fichero', 'n43', '2026-12-01', '2026-12-09', 6, 6, 0, 'sin_saldo', 'PRUEBA CSF2');
  -- 1 casado · 2 sin saber de quién · 3 una compra devuelta · 4 «no es un cobro» · 5 con factura · 6 el total del día del TPV
  for r in select * from (values (1, 'transferencia', 'casado', false), (2, 'transferencia', 'sin_cliente', false), (3, 'otra', 'sin_cliente', false), (4, 'transferencia', 'sin_cliente', true),
                                 (5, 'bizum', 'casado', false), (6, 'tarjeta', 'tarjeta', false)) x(n, via, estado, ninguno) loop
    insert into public.bank_movement (id, account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, fingerprint, soft_fingerprint, bank_concept)
    values (('c5f20000-0000-4000-8000-0000000001a' || r.n)::uuid, a, e, t, st, '2026-12-03', '2026-12-03', 100 * r.n, 'csf2-' || r.n, 'csf2-' || r.n, 'PRUEBA CSF2 ' || r.n);
    insert into public.conta_banco_cobro (movement_id, account_id, company_id, fecha, importe, via, estado, porque, mes, motor, party_id, recargo, cobro, decidido_ninguno)
    values (('c5f20000-0000-4000-8000-0000000001a' || r.n)::uuid, a, e, '2026-12-03', 100 * r.n, r.via, r.estado, 'prueba CSF2', '2026-12-01', 'prueba', case when r.estado = 'casado' then p2 end, 0, 0, r.ninguno)
    on conflict (movement_id) do update set via = excluded.via, estado = excluded.estado, party_id = excluded.party_id, decidido_ninguno = excluded.decidido_ninguno;
  end loop;
  insert into public.customer_invoice (id, account_id, company_id, status, doc_type, origin, series_code, fiscal_year, number, number_text, issue_date, party_id, base, tax, total) values
    ('c5f20000-0000-4000-8000-0000000000d1', a, e, 'emitida', 'factura', 'automatica', 'CSF2', 2026, 1, 'CSF2/1', '2026-12-04', p1, 30, 0, 30),
    ('c5f20000-0000-4000-8000-0000000000d2', a, e, 'emitida', 'factura', 'automatica', 'CSF2', 2026, 2, 'CSF2/2', '2026-12-04', p2, 100, 0, 100),
    ('c5f20000-0000-4000-8000-0000000000d3', a, e, 'emitida', 'factura', 'automatica', 'CSF2', 2026, 3, 'CSF2/3', '2026-12-04', p2, 500, 0, 500);
  insert into public.conta_gc_cobro_factura (company_id, account_id, gc_id, invoice_id) values
    (e, a, 'PM-CSF2-1', 'c5f20000-0000-4000-8000-0000000000d1'), (e, a, 'PM-CSF2-2:l2', 'c5f20000-0000-4000-8000-0000000000d1'), (e, a, 'mov:c5f20000-0000-4000-8000-0000000001a5', 'c5f20000-0000-4000-8000-0000000000d3');
  insert into public.conta_cobro_emision (company_id, account_id, clave, mes, tipo, entra, motivo) values (e, a, 'PM-CSF2-3', '2026-12', 'gc', false, 'Le falta la dirección en su ficha.');

  -- 1 y 2 · la lista
  select string_agg(format('%s=%s %s [%s]', replace(replace(x.clave, 'c5f20000-0000-4000-8000-0000000001a', ''), 'PM-CSF2-', 'gc'), x.cent, x.motivo, coalesce(x.puede_ser, '')), ' | ' order by x.clave collate "C") into m
    from public._conta_cobrado_sin_factura(e, '2026-11-01') x;
  if m is distinct from 'gc3=3000 Le falta la dirección en su ficha. [] | gc6=6000 Aún no se ha preparado su factura. [] | mov:1=10000 Aún no se ha preparado su factura. [CSF2/2] | mov:2=20000 No se sabe quién paga. [] | tpvdia:6=60000 Pago con tarjeta: el banco no dice quién pagó. []' then
    raise exception 'PRUEBA CSF2 · 1: %', m; end if;

  -- 3 · la pantalla
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true); perform set_config('request.jwt.claim.sub', u::text, true);
  if public.conta_cobrado_sin_factura(e) <> '{"aplica": false}'::jsonb then raise exception 'PRUEBA CSF2 · 3a: sin vigilar no aplica.'; end if;
  insert into public.conta_cobrado_vigilancia_config (company_id, account_id, desde, lunes_desde) values (e, a, '2026-11-01', '2026-12-21');
  set local role authenticated;
  j := public.conta_cobrado_sin_factura(e);
  reset role;
  if (j ->> 'cobros')::int <> 5 or (j ->> 'cent')::bigint <> 99000 or (select sum((x ->> 'cent')::bigint) from jsonb_array_elements(j -> 'filas') x) <> 99000 or j ->> 'desde' <> '2026-11-01' then raise exception 'PRUEBA CSF2 · 3b: %', j; end if;

  -- 4 · el correo (miércoles 9): lo de más de tres días son cuatro, 930,00 €
  j := public.conta_cobrado_sin_factura_vigilar('2026-12-09');
  select max(subject) || ' # ' || max(message) into m from public.system_alert_queue where debounce_kind = 'cobrado_sin_factura-' || e || '-2026-12-09';
  if (j ->> 'correos')::int <> 1 or m is null or m not like '%4 cobros nuevos sin factura (930,00 €) # %4, 930,00 € (nuevos: 4, 930,00 €; ya avisados: 0, 0,00 €)%' or m not like '%Ana Lista Inventada · 30,00 € · GoCardless · Le falta la dirección%'
     or m not like '%Puede ser la factura CSF2/2.%' or m like '%60,00 €%GoCardless%Aún%' then raise exception 'PRUEBA CSF2 · 4a: % %', j, m; end if;
  j := public.conta_cobrado_sin_factura_vigilar('2026-12-09');
  if (j ->> 'correos')::int <> 0 then raise exception 'PRUEBA CSF2 · 4b: dos el mismo día: %', j; end if;
  -- El jueves 11 ya cuenta el del día 7: uno nuevo y cuatro avisados. El 12, nada nuevo.
  j := public.conta_cobrado_sin_factura_vigilar('2026-12-11');
  select max(subject) || ' # ' || max(message) into m from public.system_alert_queue where debounce_kind = 'cobrado_sin_factura-' || e || '-2026-12-11';
  if (j ->> 'correos')::int <> 1 or m not like '%1 cobro nuevo sin factura (60,00 €) # %5, 990,00 € (nuevos: 1, 60,00 €; ya avisados: 4, 930,00 €)%' or m like '%Berta%' then raise exception 'PRUEBA CSF2 · 4c: % %', j, m; end if;
  if (public.conta_cobrado_sin_factura_vigilar('2026-12-12') ->> 'correos')::int <> 0 then raise exception 'PRUEBA CSF2 · 4d: sin nada nuevo no hay correo.'; end if;

  -- 5 · los lunes: el 14 aún no toca; el 21, sí
  if (public.conta_cobrado_sin_factura_vigilar('2026-12-14') ->> 'correos')::int <> 0 then raise exception 'PRUEBA CSF2 · 5a: antes de «lunes_desde».'; end if;
  j := public.conta_cobrado_sin_factura_vigilar('2026-12-21');
  select max(subject) || ' # ' || max(message) into m from public.system_alert_queue where debounce_kind = 'cobrado_sin_factura-' || e || '-2026-12-21';
  if (j ->> 'correos')::int <> 1 or m not like '%siguen 5 cobros sin factura (990,00 €)%Berta%' then raise exception 'PRUEBA CSF2 · 5b: % %', j, m; end if;

  -- 6 · el del banco ya tiene factura
  insert into public.conta_gc_cobro_factura (company_id, account_id, gc_id, invoice_id) values (e, a, 'mov:c5f20000-0000-4000-8000-0000000001a1', 'c5f20000-0000-4000-8000-0000000000d2');
  perform public.conta_cobrado_sin_factura_vigilar('2026-12-22');
  select count(*) into n from public.conta_cobrado_vigilancia_visto where company_id = e;
  if n <> 4 or (public.conta_cobrado_sin_factura(e) ->> 'cent')::bigint <> 89000 then raise exception 'PRUEBA CSF2 · 6: % avisados', n; end if;

  -- 7 · si falla, se dice
  alter table public.conta_gc_cobro_factura rename to conta_gc_cobro_factura_x;
  j := public.conta_cobrado_sin_factura_vigilar('2026-12-23');
  alter table public.conta_gc_cobro_factura_x rename to conta_gc_cobro_factura;
  select message into m from public.system_alert_queue where debounce_kind = 'cobrado_sin_factura-' || e || '-2026-12-23';
  if (j ->> 'correos')::int <> 1 or m not like '%no ha podido pasar hoy%error 42P01%' then raise exception 'PRUEBA CSF2 · 7: % %', j, m; end if;

  -- 8 · permisos
  if has_function_privilege('authenticated', 'public.conta_cobrado_sin_factura_vigilar(date)', 'execute') or has_function_privilege('authenticated', 'public._conta_cobrado_sin_factura(uuid, date)', 'execute')
     or has_function_privilege('anon', 'public.conta_cobrado_sin_factura(uuid)', 'execute') or not has_function_privilege('authenticated', 'public.conta_cobrado_sin_factura(uuid)', 'execute')
     or has_table_privilege('authenticated', 'public.conta_cobrado_vigilancia_config', 'select') or has_table_privilege('authenticated', 'public.conta_cobrado_vigilancia_visto', 'select') then
    raise exception 'PRUEBA CSF2 · 8a: permisos.'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', f, 'role', 'authenticated')::text, true); perform set_config('request.jwt.claim.sub', f::text, true);
  begin
    set local role authenticated;
    perform public.conta_cobrado_sin_factura(e);
    raise exception 'PRUEBA CSF2 · 8b: otra cuenta la ve.';
  exception when no_data_found then reset role; end;
  reset role;

  -- 9 · los casos que se escapaban: a medias, anulada, a cuenta de otra, «no se factura», tarjeta decidida y el banco sin cruzar
  insert into public.customer_invoice (id, account_id, company_id, status, doc_type, origin, series_code, fiscal_year, number, number_text, issue_date, party_id, base, tax, total) values
    ('c5f20000-0000-4000-8000-0000000000e1', a, e, 'emitida', 'factura', 'automatica', 'CSF2', 2026, 11, 'CSF2/11', '2027-01-04', p2, 40, 0, 40),
    ('c5f20000-0000-4000-8000-0000000000e2', a, e, 'anulada', 'factura', 'automatica', 'CSF2', 2026, 12, 'CSF2/12', '2027-01-04', p1, 71, 0, 71),
    ('c5f20000-0000-4000-8000-0000000000e3', a, e, 'emitida', 'factura', 'automatica', 'CSF2', 2026, 13, 'CSF2/13', '2027-01-04', p2, 20, 0, 20);
  insert into public.conta_gc_cobro (company_id, gc_id, account_id, mandato_gc_id, estado, importe, fecha) values
    (e, 'PM-CSF2-A', a, 'MD-CSF2', 'paid_out', 100, '2027-01-04'), (e, 'PM-CSF2-B', a, 'MD-CSF2', 'paid_out', 71, '2027-01-04'), (e, 'PM-CSF2-C', a, 'MD-CSF2', 'paid_out', 72, '2027-01-04');
  insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, concepto, serie, texto, base, total, estado) values
    (e, a, 'PM-CSF2-A', '2027-01', 1, 'p', '1', 'prueba CSF2', 60, 60, 'mandada'), (e, a, 'PM-CSF2-A:reparto', '2027-01', 2, 'p', '1', 'prueba CSF2', 40, 40, 'mandada');
  insert into public.conta_factura_correccion (account_id, company_id, mes, cliente, serie, clave, tipo, datos, quien) values (a, e, '2027-01-01', 1, '1', 'PM-CSF2-C', 'no_se_factura', '{"motivo": "ya_facturado", "factura": "2026/1/1"}', 'Prueba CSF2');
  for r in select * from (values (7, 'transferencia', 50), (8, 'tarjeta', 90), (9, '', 91)) x(n, via, euros) loop
    insert into public.bank_movement (id, account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, fingerprint, soft_fingerprint, bank_concept)
    values (('c5f20000-0000-4000-8000-0000000001a' || r.n)::uuid, a, e, t, st, '2027-01-04', '2027-01-04', r.euros, 'csf2-' || r.n, 'csf2-' || r.n, 'PRUEBA CSF2 ' || r.n);
    if r.via <> '' then
      insert into public.conta_banco_cobro (movement_id, account_id, company_id, fecha, importe, via, estado, porque, mes, motor, party_id, recargo, cobro, decidido_ninguno)
      values (('c5f20000-0000-4000-8000-0000000001a' || r.n)::uuid, a, e, '2027-01-04', r.euros, r.via, case when r.via = 'tarjeta' then 'tarjeta' else 'casado' end, 'prueba CSF2', '2027-01-01', 'prueba', case when r.via <> 'tarjeta' then p2 end, 0, 0, false)
      on conflict (movement_id) do update set via = excluded.via, estado = excluded.estado, party_id = excluded.party_id;
    end if;
  end loop;
  insert into public.conta_banco_cobro_tarjeta (company_id, account_id, pagado_en, importe, movement_id, estado, porque, crm_id, etapa) values
    (e, a, '2027-01-04T10:00:00Z', 90, 'c5f20000-0000-4000-8000-0000000001a8', 'por_confirmar', 'prueba CSF2', '1', 'factura_final');
  insert into public.conta_banco_decision (company_id, account_id, clave, decision, concepto, cliente, quien) values
    (e, a, 'mov:c5f20000-0000-4000-8000-0000000001a7', 'facturar', '0001', 2, 'Prueba CSF2');
  insert into public.conta_banco_decision_parte (company_id, account_id, clave, factura, cent) values (e, a, 'mov:c5f20000-0000-4000-8000-0000000001a7', '1/99', 3000);
  insert into public.conta_gc_cobro_factura (company_id, account_id, gc_id, invoice_id) values (e, a, 'PM-CSF2-A:reparto', 'c5f20000-0000-4000-8000-0000000000e1'),
    (e, a, 'PM-CSF2-B', 'c5f20000-0000-4000-8000-0000000000e2'), (e, a, 'mov:c5f20000-0000-4000-8000-0000000001a7', 'c5f20000-0000-4000-8000-0000000000e3');
  select string_agg(format('%s=%s %s', replace(replace(x.clave, 'c5f20000-0000-4000-8000-0000000001a', ''), 'PM-CSF2-', 'gc'), x.cent, x.motivo), ' | ' order by x.clave collate "C") into m
    from public._conta_cobrado_sin_factura(e, '2027-01-01') x;
  if m is distinct from 'gcA=6000 Falta por facturar una parte: 60,00 € de 100,00 €. | gcB=7100 Aún no se ha preparado su factura. | mov:9=9100 El cruce del banco aún no la ha mirado.' then
    raise exception 'PRUEBA CSF2 · 9a: %', m; end if;
  insert into public.conta_banco_decision (company_id, account_id, clave, decision, concepto, cliente, quien) values (e, a, public._conta_qbo_clave_tpv('2027-01-04T10:00:00Z', 90), 'facturar', '0001', 2, 'Prueba CSF2');
  if (select x.motivo from public._conta_cobrado_sin_factura(e, '2027-01-01') x where x.cent = 9000) is distinct from 'Decidido: falta emitir su factura.' then raise exception 'PRUEBA CSF2 · 9b: la tarjeta decidida.'; end if;
  -- Un encargado que solo lleva otras empresas no la ve.
  perform set_config('request.jwt.claims', '', true); perform set_config('request.jwt.claim.sub', '', true);
  update public.user_profiles set role = 'manager' where user_id = u;
  insert into public.conta_acceso (account_id, user_id, perfil, todas_empresas, empresas) values (a, u, 'contable', false, '{}');
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true); perform set_config('request.jwt.claim.sub', u::text, true);
  perform set_config('folvy.cuenta_activa', '', true);
  begin
    set local role authenticated;
    perform public.conta_cobrado_sin_factura(e);
    raise exception 'PRUEBA CSF2 · 9c: el encargado de otras empresas la ve.';
  exception when insufficient_privilege then reset role; if sqlerrm not like 'No tienes permiso para esta empresa%' then raise exception 'PRUEBA CSF2 · 9c: %', sqlerrm; end if; end;
  raise notice 'PRUEBA CSF2: todo bien.';
end $$;
rollback;
