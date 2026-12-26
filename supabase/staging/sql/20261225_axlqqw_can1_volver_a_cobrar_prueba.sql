-- supabase/staging/sql/20261225_axlqqw_can1_volver_a_cobrar_prueba.sql
--
-- SOLO STAGING / BASE LOCAL. Prueba de CAN1 (20261225T1300_axlqqw_can1_volver_a_cobrar). Todo en una transacción con ROLLBACK. Datos INVENTADOS (T11).
-- Una empresa que exige aprobar desde enero de 2027, con dos clientes con su suscripción pausada por Sumied, su nota emitida, su aviso y su cargo.
-- Se comprueba: que solo se vuelve a cobrar con el cargo CANCELADO, y el suyo; que la nota queda igual (número, importe, líneas, aviso) y por enviar con un
-- intento más; que el mismo cancelado no se reabre dos veces; que lo siguiente (otro cargo, otra cancelación) sigue contando; que con el cargo cancelado y la
-- suscripción reanudada sale la factura, y con el cargo vivo, no; que reabrir no pausa plazos y una devolución sí; los permisos; y la vuelta atrás.
-- sin usuario: conta_cobro_reabrir_cancelado y conta_cobro_para_enviar son solo de service_role; se prueba también que una persona no puede.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA CAN1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_cobro_reabrir_cancelado(uuid,text,text)') is null then raise exception 'PRUEBA CAN1 · 0: falta la migración de CAN1.'; end if;
end $$;
set local statement_timeout = '60s';
create or replace function pg_temp.como(sub text) returns void language sql as $$
  select set_config('request.jwt.claims', case when sub is null then '{"role":"service_role"}' else format('{"sub":"%s","role":"authenticated"}', sub) end, true),
         set_config('request.jwt.claim.sub', coalesce(sub, ''), true),
         set_config('request.jwt.claim.role', case when sub is null then 'service_role' else 'authenticated' end, true);
$$;
select pg_temp.como(null);

do $$
declare
  a uuid := 'ca410000-0000-4000-8000-000000000001'; e uuid := 'ca410000-0000-4000-8000-000000000002'; adm uuid := 'ca410000-0000-4000-8000-0000000000a1';
  v_srv uuid; p uuid; k text; n int; lid uuid; v_cent int; j jsonb; c jsonb;
  nombres text[] := array['Alfa', 'Beta'];
begin
  insert into public.accounts (id, name, slug) values (a, 'Cuenta de prueba CAN1', 'prueba-can1');
  insert into public.company (id, account_id, legal_name, entity_kind) values (e, a, 'Emisora de Prueba CAN1', 'self_employed');
  insert into auth.users (instance_id, id, aud, role, email) values ('00000000-0000-0000-0000-000000000000', adm, 'authenticated', 'authenticated', 'can1-adm@example.invalid');
  insert into public.user_profiles (user_id, account_id, role, active, display_name) values (adm, a, 'admin', true, 'Administradora CAN1');
  insert into public.conta_servicio (account_id, company_id, clave, nombre, forma) values (a, e, 'can1', 'Gestión inventada', 'fijo_mes') returning id into v_srv;
  insert into public.conta_cobro_gocardless (company_id, account_id, entorno) values (e, a, 'real');
  insert into public.conta_cobro_mes (company_id, account_id, mes, cargo_el) values (e, a, '2027-01', date '2027-01-04');
  for n in 1..2 loop
    k := 'CUCAN' || n; p := ('ca410000-0000-4000-8000-0000000000b' || n)::uuid; v_cent := case n when 1 then 12100 else 6050 end;
    insert into public.party (id, account_id, name, tax_id) values (p, a, nombres[n] || ' Inventada SL', 'B0000005' || n);
    insert into public.customer_fiscal (party_id, account_id, entity_kind, email, fiscal_street, fiscal_postal_code, fiscal_city) values (p, a, 'company', 'can1-' || n || '@ejemplo.invalid', 'Calle Inventada ' || n, '28001', 'Madrid');
    insert into public.conta_gc_cliente (company_id, gc_id, account_id, nombre, correo, party_id) values (e, k, a, 'Pagador ' || k, 'can1-' || n || '@ejemplo.invalid', p);
    insert into public.conta_gc_enlace (company_id, gc_cliente_id, account_id, party_id, por, estado) values (e, k, a, p, 'correo', 'atado');
    insert into public.conta_gc_mandato (company_id, gc_id, account_id, gc_cliente_id, estado, creado, cuenta_final) values (e, 'MD' || k, a, k, 'active', now(), '1234');
    insert into public.conta_cobro_cliente (company_id, party_id, account_id, gc_cliente_id) values (e, p, a, k) on conflict (company_id, party_id) do update set gc_cliente_id = excluded.gc_cliente_id;
    insert into public.conta_gc_suscripcion (company_id, gc_id, account_id, gc_cliente_id, mandato_gc_id, nombre, importe, intervalo, cada, estado, al_mes, proximo_cobro_importe, proximo_cobro_fecha)
      values (e, 'SBCAN' || n, a, k, 'MD' || k, 'Cuota', v_cent / 100.0, 'monthly', 1, 'active', v_cent / 100.0, v_cent / 100.0, date '2027-01-04');
    insert into public.conta_linea (account_id, company_id, party_id, servicio_id, origen, desde, importe_propio, suscripcion_gc_id) values (a, e, p, v_srv, 'gocardless', date '2026-01-01', v_cent / 100.0, 'SBCAN' || n) returning id into lid;
    insert into public.conta_recibo (id, account_id, company_id, party_id, mes, clave, lineas, total_cent, cobrar_cent, decision)
      values (('ca410000-0000-4000-8000-0000000000c' || n)::uuid, a, e, p, '2027-01', 'recibo:' || e || ':' || p || ':2027-01', jsonb_build_array(jsonb_build_object('asignacionId', lid, 'texto', 'Gestión inventada', 'importeCent', v_cent)), v_cent, v_cent, 'aprobado');
  end loop;
  insert into public.conta_cobro_exige_aprobacion (company_id, account_id, desde_mes) values (e, a, '2027-01');
  insert into public.conta_cobro_aprobador (company_id, account_id, user_id) values (e, a, adm);
  select jsonb_agg(jsonb_build_object('party_id', y.id, 'cliente', y.name, 'cobrar_cent', r.cobrar_cent, 'gc_cent', r.cobrar_cent, 'pausada', false, 'lineas', r.lineas,
           'gc', (select jsonb_agg(g) from jsonb_array_elements(public.conta_cobro_todo_del_mes(e, '2027-01')->'gc') g where (g->>'party_id')::uuid = y.id),
           'extras', '[]'::jsonb, 'sueltos_cent', 0, 'extras_cent', 0, 'total_cent', r.cobrar_cent) order by y.name)
    into c from public.conta_recibo r join public.party y on y.id = r.party_id where r.company_id = e;
  perform public._conta_cuota_aprobar(e, '2027-01', adm, 'Administradora CAN1', 2, 18150, c, '[]');
  j := public.conta_notas_emitir(e, '2027-01', 'Prueba', array['ca410000-0000-4000-8000-0000000000c1'::uuid, 'ca410000-0000-4000-8000-0000000000c2'::uuid], 18150);
  if (j->>'n')::int <> 2 then raise exception 'PRUEBA CAN1 · preparar: no se han numerado las notas: %', j; end if;
  update public.conta_recibo set cargo_el = date '2027-01-04' where company_id = e;
  perform public._conta_cobro_evento(r.id, 'aviso_cargo', 'Aviso de prueba', jsonb_build_object('total_cent', r.cobrar_cent, 'cargo_el', '2027-01-04'), 'Prueba') from public.conta_recibo r where r.company_id = e;
  -- Pausadas por Sumied, como el 29/12.
  update public.conta_gc_suscripcion set estado = 'paused', proximo_cobro_fecha = null, proximo_cobro_importe = null where company_id = e;
  insert into public.conta_cobro_pausa (lote, company_id, account_id, entorno, accion, estado, gc_suscripcion_id, gc_cliente_id, importe_cent, proximo_antes)
    select gen_random_uuid(), e, a, 'real', 'pausar', 'hecha', s.gc_id, s.gc_cliente_id, round(s.importe * 100)::int, date '2027-01-04' from public.conta_gc_suscripcion s where s.company_id = e;
  if exists (select 1 from jsonb_array_elements(public.conta_cobro_candado(e, '2027-01')) x where (x->>'ok')::boolean is not true) then raise exception 'PRUEBA CAN1 · preparar: el candado para: %', public.conta_cobro_candado(e, '2027-01'); end if;
end $$;
create temp table _n on commit drop as select 'ca410000-0000-4000-8000-000000000002'::uuid e, 'ca410000-0000-4000-8000-0000000000c1'::uuid r1, 'ca410000-0000-4000-8000-0000000000c2'::uuid r2;
create temp table _antes on commit drop as select id, numero, clave, lineas, total_cent, cobrar_cent, decision, cargo_el, mes from public.conta_recibo where company_id = (select e from _n);

-- El error con el que falla volver a cobrar, o null si no falla.
create or replace function pg_temp.falla(r uuid, gc text) returns text language plpgsql as $$
begin perform public.conta_cobro_reabrir_cancelado(r, gc, 'Prueba'); return null; exception when others then return sqlerrm; end $$;
-- Mandar el cargo de la nota (lo que hace conta-cobro al volver de GoCardless) y lo que GoCardless dice después.
create or replace function pg_temp.mandar(r uuid, gc text) returns void language sql as $$
  select public.conta_cobro_enviado(r, gc, 'pending_submission', date '2027-01-05', 'MDCUCAN1', 'real', null, 'Prueba') $$;
create or replace function pg_temp.dice(gc text, est text) returns void language plpgsql as $$
begin update public.conta_gc_cobro set estado = est where company_id = (select e from _n) and gc_id = gc; perform public.conta_cobro_seguir((select e from _n)); end $$;

-- 1 · Antes: el intento va en lo que se envía, y sin cargo cancelado no se vuelve a cobrar nada.
do $$
declare n record; x jsonb; m text;
begin
  select * into n from _n;
  select z into x from jsonb_array_elements(public.conta_cobro_para_enviar(n.e, '2027-01')) z where (z->>'id')::uuid = n.r1;
  if (x->>'intento')::int is distinct from 0 or (x->>'cobrar_cent')::int <> 12100 then raise exception 'PRUEBA CAN1 · 1: %', x; end if;
  m := pg_temp.falla(n.r1, 'PMCAN1'); if m is null or m not like '%ya no tiene ese cargo%' then raise exception 'PRUEBA CAN1 · 1b (sin cargo): %', m; end if;
  perform pg_temp.mandar(n.r1, 'PMCAN1'); perform pg_temp.mandar(n.r2, 'PMCAN2');
  if exists (select 1 from jsonb_array_elements(public.conta_cobro_para_enviar(n.e, '2027-01'))) then raise exception 'PRUEBA CAN1 · 1c: con cargo sigue por enviar.'; end if;
  -- Con el cargo vivo, en el banco, devuelto o cobrado, no se vuelve a cobrar.
  foreach m in array array['pending_submission', 'submitted', 'failed', 'charged_back'] loop
    begin
      perform pg_temp.dice('PMCAN1', m);
      if coalesce(pg_temp.falla(n.r1, 'PMCAN1'), '') not like '%no consta cancelado%' then raise exception 'PRUEBA CAN1 · 1d: con el cargo % deja volver a cobrar.', m; end if;
      raise exception 'deshacer';
    exception when others then if sqlerrm <> 'deshacer' then raise; end if; end;
  end loop;
  begin
    update public.conta_recibo set estado = 'cobrado', gc_estado = 'confirmed' where id = n.r1;
    if coalesce(pg_temp.falla(n.r1, 'PMCAN1'), '') not like '%no consta cancelado%' then raise exception 'PRUEBA CAN1 · 1e: cobrado.'; end if;
    raise exception 'deshacer';
  exception when others then if sqlerrm <> 'deshacer' then raise; end if; end;
end $$;

-- 2 · Cancelado: la nota vuelve a estar por enviar, igual que estaba, con un intento más. Y el mismo cancelado, una sola vez.
do $$
declare n record; x jsonb; m text; v int;
begin
  select * into n from _n;
  perform pg_temp.dice('PMCAN1', 'cancelled');
  if (select estado from public.conta_recibo where id = n.r1) <> 'cancelado' then raise exception 'PRUEBA CAN1 · 2: no consta cancelado.'; end if;
  m := pg_temp.falla(n.r1, 'PMCAN2'); if m is null or m not like '%ya no tiene ese cargo%' then raise exception 'PRUEBA CAN1 · 2b (el cargo de otra nota): %', m; end if;
  -- Una persona no puede, aunque sea la administradora; solo el servidor.
  perform pg_temp.como('ca410000-0000-4000-8000-0000000000a1');
  m := pg_temp.falla(n.r1, 'PMCAN1'); perform pg_temp.como(null);
  if m is null or m not like '%solo el servidor%' then raise exception 'PRUEBA CAN1 · 2c: %', m; end if;
  x := public.conta_cobro_reabrir_cancelado(n.r1, 'PMCAN1', 'Prueba');
  if (x->>'intento')::int <> 1 or (x->>'cobrar_cent')::int <> 12100 then raise exception 'PRUEBA CAN1 · 2d: %', x; end if;
  select count(*) into v from public.conta_recibo r join _antes b using (id) where r.company_id = n.e
     and (r.numero, r.clave, r.lineas, r.total_cent, r.cobrar_cent, r.decision, r.cargo_el, r.mes) is distinct from (b.numero, b.clave, b.lineas, b.total_cent, b.cobrar_cent, b.decision, b.cargo_el, b.mes) and r.id = n.r1;
  if v <> 0 then raise exception 'PRUEBA CAN1 · 2e: la nota no ha quedado igual.'; end if;
  if (select (estado, gc_cobro_id is null, gc_estado is null, enviado_at is null) from public.conta_recibo where id = n.r1) is distinct from ('preparado'::text, true, true, true) then raise exception 'PRUEBA CAN1 · 2f: no queda por enviar.'; end if;
  select z into x from jsonb_array_elements(public.conta_cobro_para_enviar(n.e, '2027-01')) z where (z->>'id')::uuid = n.r1;
  if (x->>'intento')::int is distinct from 1 or (x->>'cobrar_cent')::int <> 12100 or x->>'cargo_el' <> '2027-01-04' then raise exception 'PRUEBA CAN1 · 2g: %', x; end if;
  if exists (select 1 from jsonb_array_elements(public.conta_cobro_candado(n.e, '2027-01')) z where (z->>'id')::uuid = n.r1 and (z->>'ok')::boolean is not true) then raise exception 'PRUEBA CAN1 · 2h: el candado la para: %', public.conta_cobro_candado(n.e, '2027-01'); end if;
  if not exists (select 1 from public.conta_recibo_evento where recibo_id = n.r1 and tipo = 'cargo_reabierto' and detalle->>'cobro_cancelado' = 'PMCAN1') then raise exception 'PRUEBA CAN1 · 2i: no queda apuntado.'; end if;
  if exists (select 1 from public.conta_recibo where id = n.r2 and (cargo_intento <> 0 or gc_cobro_id <> 'PMCAN2')) then raise exception 'PRUEBA CAN1 · 2j: ha tocado la otra nota.'; end if;
  -- Dos veces a la vez, o dos veces seguidas: la segunda no hace nada (el intento no sube, la clave es la misma y GoCardless crea un solo cargo).
  m := pg_temp.falla(n.r1, 'PMCAN1'); if m is null or m not like '%ya no tiene ese cargo%' then raise exception 'PRUEBA CAN1 · 2k: %', m; end if;
  if (select cargo_intento from public.conta_recibo where id = n.r1) <> 1 then raise exception 'PRUEBA CAN1 · 2l: el intento ha subido dos veces.'; end if;
end $$;

-- 3 · Se vuelve a cobrar: un cargo nuevo, uno solo; otro distinto no entra; y si se cancela también, se puede otra vez, con el intento 2.
do $$
declare n record; m text; x jsonb;
begin
  select * into n from _n;
  perform pg_temp.mandar(n.r1, 'PMCAN1B');
  perform pg_temp.mandar(n.r1, 'PMCAN1B');  -- la misma respuesta dos veces: sigue siendo uno
  begin perform pg_temp.mandar(n.r1, 'PMCAN1C'); m := null; exception when others then m := sqlerrm; end;
  if m is null or m not like '%ya tiene otro cobro%' then raise exception 'PRUEBA CAN1 · 3: deja apuntar un segundo cargo: %', m; end if;
  if (select gc_cobro_id || '/' || estado from public.conta_recibo where id = n.r1) <> 'PMCAN1B/enviado' then raise exception 'PRUEBA CAN1 · 3b.'; end if;
  m := pg_temp.falla(n.r1, 'PMCAN1'); if m is null then raise exception 'PRUEBA CAN1 · 3c: reabre con el cargo viejo teniendo uno vivo.'; end if;
  -- El cargo viejo, cancelado, no vuelve a mover la nota.
  perform public.conta_cobro_seguir(n.e);
  if (select gc_cobro_id || '/' || estado from public.conta_recibo where id = n.r1) <> 'PMCAN1B/enviado' then raise exception 'PRUEBA CAN1 · 3d.'; end if;
  begin
    perform pg_temp.dice('PMCAN1B', 'cancelled');
    x := public.conta_cobro_reabrir_cancelado(n.r1, 'PMCAN1B', 'Prueba');
    if (x->>'intento')::int <> 2 then raise exception 'PRUEBA CAN1 · 3e: %', x; end if;
    raise exception 'deshacer';
  exception when others then if sqlerrm <> 'deshacer' then raise; end if; end;
  -- Cobrado el nuevo, se factura (nada lo frena).
  if public._conta_cobro_factura_porque(n.e, 'PMCAN1B') is not null then raise exception 'PRUEBA CAN1 · 3f: %', public._conta_cobro_factura_porque(n.e, 'PMCAN1B'); end if;
end $$;

-- 4 · La otra salida: con el cargo de la nota cancelado y la suscripción reanudada, lo que cobra GoCardless se factura. Con el cargo de la nota vivo, no.
do $$
declare n record; m text; a uuid := 'ca410000-0000-4000-8000-000000000001';
begin
  select * into n from _n;
  update public.conta_gc_suscripcion set estado = 'active', proximo_cobro_fecha = date '2027-02-04' where company_id = n.e and gc_id = 'SBCAN2';
  insert into public.conta_gc_cobro (company_id, gc_id, account_id, mandato_gc_id, suscripcion_gc_id, estado, fecha, importe) values (n.e, 'PMSUB2', a, 'MDCUCAN2', 'SBCAN2', 'confirmed', date '2027-01-05', 60.50);
  m := public._conta_cobro_factura_porque(n.e, 'PMSUB2');
  if m is null or m not like 'a este cliente ya se le cobró enero de 2027 con su nota%' then raise exception 'PRUEBA CAN1 · 4: con el cargo de la nota vivo tiene que frenar: %', m; end if;
  if not (select o_por_nota from public._conta_cobro_cerrados(n.e, '2027-01') where o_party = 'ca410000-0000-4000-8000-0000000000b2') then raise exception 'PRUEBA CAN1 · 4b.'; end if;
  perform pg_temp.dice('PMCAN2', 'cancelled');
  if public._conta_cobro_factura_porque(n.e, 'PMSUB2') is not null then raise exception 'PRUEBA CAN1 · 4c: no deja facturar: %', public._conta_cobro_factura_porque(n.e, 'PMSUB2'); end if;
  if (select o_por_nota from public._conta_cobro_cerrados(n.e, '2027-01') where o_party = 'ca410000-0000-4000-8000-0000000000b2') is distinct from false then raise exception 'PRUEBA CAN1 · 4d: el mes no lo cierra el cargo de la suscripción.'; end if;
  if exists (select 1 from public._conta_cuota_frenan(n.e, '2027-01') where o_party = 'ca410000-0000-4000-8000-0000000000b2') then raise exception 'PRUEBA CAN1 · 4e: %', (select string_agg(o_motivo, '; ') from public._conta_cuota_frenan(n.e, '2027-01')); end if;
  -- Aunque la copia del cargo no esté, vale lo que dice la nota.
  begin
    delete from public.conta_gc_cobro where company_id = n.e and gc_id = 'PMCAN2';
    if public._conta_cobro_factura_porque(n.e, 'PMSUB2') is not null then raise exception 'PRUEBA CAN1 · 4f.'; end if;
    raise exception 'deshacer';
  exception when others then if sqlerrm <> 'deshacer' then raise; end if; end;
end $$;

-- 5 · Los plazos de un trabajo extra: que la nota se quede sin cargo no los pausa; una devolución, sí (como hasta ahora).
do $$
declare n record; t uuid := 'ca410000-0000-4000-8000-0000000000f1'; a uuid := 'ca410000-0000-4000-8000-000000000001'; p int; v int;
begin
  select * into n from _n;
  alter table public.conta_cargo_extra disable trigger user;
  for p in 1..2 loop
    insert into public.conta_cargo_extra (account_id, company_id, party_id, mes, concepto, base_cent, iva_pct, iva_cent, retencion_pct, retencion_cent, total_cent, plazo, plazos, forma, medio, estado_aprobacion, trabajo_id)
      values (a, n.e, 'ca410000-0000-4000-8000-0000000000b1', case p when 1 then '2027-01' else '2027-02' end, 'Trabajo inventado', 1000, 0, 0, 0, 0, 1000, p, 2, 'cuota', 'domiciliacion', 'no_hace_falta', t);
  end loop;
  begin
    perform pg_temp.dice('PMCAN1B', 'cancelled');
    perform public.conta_cobro_reabrir_cancelado(n.r1, 'PMCAN1B', 'Prueba');
    select count(*) into v from public.conta_cargo_extra where trabajo_id = t and pausado_at is not null;
    if v <> 0 then raise exception 'PRUEBA CAN1 · 5: volver a cobrar ha pausado plazos.'; end if;
    raise exception 'deshacer';
  exception when others then if sqlerrm <> 'deshacer' then raise; end if; end;
  perform pg_temp.dice('PMCAN1B', 'failed');
  select count(*) into v from public.conta_cargo_extra where trabajo_id = t and pausado_at is not null;
  if v <> 1 then raise exception 'PRUEBA CAN1 · 5b: una devolución ya no pausa el plazo siguiente (%).', v; end if;
end $$;

-- 6 · Permisos y vuelta atrás: se niega con una nota vuelta a cobrar; sin ella, repone las cuatro funciones y no deja nada.
do $$ begin
  if has_function_privilege('authenticated', 'public.conta_cobro_reabrir_cancelado(uuid,text,text)', 'execute') or has_function_privilege('anon', 'public.conta_cobro_reabrir_cancelado(uuid,text,text)', 'execute')
     or not has_function_privilege('service_role', 'public.conta_cobro_reabrir_cancelado(uuid,text,text)', 'execute') then raise exception 'PRUEBA CAN1 · 6.'; end if;
  if not exists (select 1 from public.conta_recibo where cargo_intento > 0) then raise exception 'PRUEBA CAN1 · 6b: la prueba no ha dejado ninguna nota vuelta a cobrar.'; end if;
end $$;
update public.conta_recibo set cargo_intento = 0 where company_id = 'ca410000-0000-4000-8000-000000000002';
\i supabase/vuelta-atras/20261225T1300_axlqqw_can1_volver_a_cobrar.down.sql
do $$ begin
  if to_regprocedure('public.conta_cobro_reabrir_cancelado(uuid,text,text)') is not null or exists (select 1 from information_schema.columns where table_name = 'conta_recibo' and column_name = 'cargo_intento') then raise exception 'PRUEBA CAN1 · 6c: queda algo.'; end if;
  if exists (select 1 from pg_proc where proname in ('_conta_cobro_factura_porque', '_conta_cobro_cerrados', 'conta_cobro_para_enviar', '_conta_trabajo_extra_pausar_tras_devolucion') and (prosrc like '%CAN1%' or prosrc like '%cargo_intento%')) then raise exception 'PRUEBA CAN1 · 6d: no repuso las funciones.'; end if;
end $$;
select 'PRUEBA CAN1: todo en verde' as resultado;
rollback;
