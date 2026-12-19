-- supabase/staging/sql/20261219_cb5_vigilar_cobro_prueba.sql
--
-- SOLO STAGING. Prueba de CB5 (20261219T1800_0c4vr0_cb5_vigilar_cobro), con CB1 (1130), CB2 (1330) y CB3 (1500) puestas delante.
-- Todo en una transacción con ROLLBACK. Datos INVENTADOS (T11). Emisora autónoma con dos fichas: A (todo en orden) y B (sin mandato: frena).
--   1 · noche 1: sale UN correo (B frena), con B en el texto y sin importes; la foto guarda 2 fichas.   2 · pasarla otra vez: no duplica correo.
--   3 · noche 2 sin cambios: B sigue frenando y hay correo nuevo, pero sin «CAMBIOS».   4 · B recibe mandato: noche 3 dice que B pasa de frena a aviso.
--   5 · última noche con todo verde: manda el cierre.   6 · fuera de la ventana no hace nada.   7 · permisos: solo el servicio.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA CB5: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_cobro_vigilar(date)') is null then raise exception 'PRUEBA CB5 · 0: falta la 1800.'; end if;
  if to_regprocedure('public._conta_cobro_comprobar_filas(uuid,text,uuid)') is null then raise exception 'PRUEBA CB5 · 0: falta CB1 delante.'; end if;
end $$;
set local statement_timeout = '60s';
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select set_config('request.jwt.claim.role', 'service_role', true);

do $$
declare
  a uuid := 'cb500000-0000-4000-8000-000000000001'; e uuid := 'cb500000-0000-4000-8000-000000000002';
  v_ret uuid; v_srv uuid; pa uuid; pb uuid; j jsonb; n0 int; n1 int; t text;
begin
  insert into public.accounts (id, name, slug) values (a, 'Cuenta de prueba CB5', 'prueba-cb5');
  insert into public.company (id, account_id, legal_name, entity_kind) values (e, a, 'Autónoma de Prueba CB5', 'self_employed');
  select id into v_ret from public.withholding_rate where code = 'profesional' and is_system limit 1;
  insert into public.conta_servicio (account_id, company_id, clave, nombre, forma) values (a, e, 'cb5', 'Gestión inventada', 'fijo_mes') returning id into v_srv;
  insert into public.party (account_id, name, tax_id) values (a, 'Ana Lista Inventada SL', 'B00000051') returning id into pa;
  insert into public.party (account_id, name, tax_id) values (a, 'Berta Frena Inventada SL', 'B00000052') returning id into pb;
  insert into public.customer_fiscal (party_id, account_id, entity_kind, email, fiscal_street, fiscal_postal_code, fiscal_city, withholding_rate_id) values
    (pa, a, 'company', 'ana@ejemplo.invalid', 'Calle Inventada 1', '28001', 'Madrid', v_ret),
    (pb, a, 'company', 'berta@ejemplo.invalid', 'Calle Inventada 2', '28001', 'Madrid', v_ret);
  insert into public.conta_gc_cliente (company_id, gc_id, account_id, nombre, correo, party_id) values (e, 'CUA', a, 'Pagador Ana', 'ana@gc.example', pa), (e, 'CUB', a, 'Pagador Berta', 'berta@gc.example', pb);
  insert into public.conta_gc_enlace (company_id, gc_cliente_id, account_id, party_id, por, estado, candidatas) values (e, 'CUA', a, pa, 'nif', 'atado', '{}'), (e, 'CUB', a, pb, 'nif', 'atado', '{}');
  insert into public.conta_gc_mandato (company_id, gc_id, account_id, gc_cliente_id, estado, creado, cuenta_final) values (e, 'MDA', a, 'CUA', 'active', now(), '1234');
  insert into public.conta_gc_suscripcion (company_id, gc_id, account_id, gc_cliente_id, mandato_gc_id, nombre, importe, estado, al_mes) values
    (e, 'SBA', a, 'CUA', 'MDA', 'Cuota', 121, 'active', 121), (e, 'SBB', a, 'CUB', 'MDB', 'Cuota', 121, 'active', 121);
  insert into public.conta_linea (account_id, company_id, party_id, servicio_id, origen, desde, importe_propio, suscripcion_gc_id) values
    (a, e, pa, v_srv, 'gocardless', date '2026-01-01', 121, 'SBA'), (a, e, pb, v_srv, 'gocardless', date '2026-01-01', 121, 'SBB');
  insert into public.conta_cobro_vigilancia_config (company_id, account_id, mes, desde, hasta) values (e, a, '2027-01', date '2026-12-22', date '2026-12-24');

  -- 1 · noche 1
  select count(*) into n0 from public.system_alert_queue where debounce_kind like 'cobro_vigilar-' || e || '%';
  j := public.conta_cobro_vigilar(date '2026-12-22');
  if (j ->> 'empresas')::int <> 1 or (j ->> 'correos')::int <> 1 then raise exception 'PRUEBA CB5 · 1a: %', j; end if;
  if (select count(*) from public.conta_cobro_vigilancia_foto where company_id = e and noche = date '2026-12-22') <> 2 then raise exception 'PRUEBA CB5 · 1b: la foto no tiene 2 fichas.'; end if;
  if (select estado from public.conta_cobro_vigilancia_foto where company_id = e and party_id = pb limit 1) <> 'frena' then raise exception 'PRUEBA CB5 · 1c: B no frena.'; end if;
  select message into t from public.system_alert_queue where debounce_kind = 'cobro_vigilar-' || e || '-2026-12-22';
  if t is null or t not like '%Berta Frena Inventada SL%' or t like '%Ana Lista%' or t like '%CAMBIOS%' or t not like '%Primera noche%' or t ~ '[0-9]+[.,][0-9]{2} ?€' then raise exception 'PRUEBA CB5 · 1d: %', t; end if;
  -- 2 · pasarla otra vez: la foto se rehace y no hay segundo correo
  j := public.conta_cobro_vigilar(date '2026-12-22');
  if (j ->> 'correos')::int <> 0 or (select count(*) from public.conta_cobro_vigilancia_foto where company_id = e and noche = date '2026-12-22') <> 2 then raise exception 'PRUEBA CB5 · 2: %', j; end if;
  -- 3 · noche 2 sin cambios: correo (B frena) sin cambios
  j := public.conta_cobro_vigilar(date '2026-12-23');
  select message into t from public.system_alert_queue where debounce_kind = 'cobro_vigilar-' || e || '-2026-12-23';
  if (j ->> 'correos')::int <> 1 or t like '%CAMBIOS%' or t not like '%Berta Frena%' then raise exception 'PRUEBA CB5 · 3: % %', j, t; end if;
  -- 4 · B recibe su mandato: noche 3 (última) dice que cambia a lista, y como es la última sale aunque ya nadie frene
  insert into public.conta_gc_mandato (company_id, gc_id, account_id, gc_cliente_id, estado, creado, cuenta_final) values (e, 'MDB', a, 'CUB', 'active', now(), '5678');
  j := public.conta_cobro_vigilar(date '2026-12-24');
  select message into t from public.system_alert_queue where debounce_kind = 'cobro_vigilar-' || e || '-2026-12-24';
  if (j ->> 'correos')::int <> 1 or t not like '%Berta Frena Inventada SL: pasa de frena a aviso%' or t not like '%0 frenan%' or t not like '%última noche%' then raise exception 'PRUEBA CB5 · 4: % %', j, t; end if;
  -- 5 · una noche de la ventana sin cambios ni frenos no manda nada (se vuelve a pasar la 24 con la ventana ampliada)
  update public.conta_cobro_vigilancia_config set hasta = date '2026-12-26' where company_id = e;
  j := public.conta_cobro_vigilar(date '2026-12-25');
  if (j ->> 'empresas')::int <> 1 or (j ->> 'correos')::int <> 0 then raise exception 'PRUEBA CB5 · 5: %', j; end if;
  -- 6 · fuera de la ventana no hace nada
  j := public.conta_cobro_vigilar(date '2026-12-30');
  if (j ->> 'empresas')::int <> 0 then raise exception 'PRUEBA CB5 · 6: %', j; end if;
  -- 6b · si la vara falla, el correo lo dice (solo el código)
  alter table public.conta_gc_mandato rename to conta_gc_mandato_x;
  update public.conta_cobro_vigilancia_config set hasta = date '2026-12-31' where company_id = e;
  j := public.conta_cobro_vigilar(date '2026-12-27');
  alter table public.conta_gc_mandato_x rename to conta_gc_mandato;
  select message into t from public.system_alert_queue where debounce_kind = 'cobro_vigilar-' || e || '-2026-12-27';
  if (j ->> 'correos')::int <> 1 or t not like '%no ha podido pasar%error %' then raise exception 'PRUEBA CB5 · 6b: % %', j, t; end if;
  -- 7 · permisos
  if has_function_privilege('anon', 'public.conta_cobro_vigilar(date)', 'execute') or has_function_privilege('authenticated', 'public.conta_cobro_vigilar(date)', 'execute')
     or not has_function_privilege('service_role', 'public.conta_cobro_vigilar(date)', 'execute') then raise exception 'PRUEBA CB5 · 7: permisos.'; end if;
  raise notice 'PRUEBA CB5: todo bien.';
end $$;
rollback;
