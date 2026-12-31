-- supabase/staging/sql/20261231_ub1x7q_orden_unica_cobro_prueba.sql
--
-- SOLO STAGING / BASE LOCAL. Prueba de UB1 (20261231T1600_ub1x7q_orden_unica_cobro). Todo en una transacción con ROLLBACK. Datos INVENTADOS (T11). No sale
-- ningún correo ni ningún cargo: los pasos de fuera (aviso, pausa, cargo) se simulan escribiendo lo que dejaría el servidor.
-- Clientes: Alfa (cuota + suelto ya en GoCardless), Beta (dos suscripciones), Gamma (una), Delta (solo un suelto), Épsilon (con una duda) y Zeta (una). Y un
-- cargo de GoCardless sin ficha en Sumied. El mes es enero de 2041 para que la prueba no caduque.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA UB1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_cobro_orden_permiso(uuid,uuid,text,uuid,text,bigint,text)') is null then raise exception 'PRUEBA UB1 · 0: falta la migración de UB1.'; end if;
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
  a uuid := 'b1b10000-0000-4000-8000-000000000001'; e uuid := 'b1b10000-0000-4000-8000-000000000002'; adm uuid := 'b1b10000-0000-4000-8000-0000000000a1'; otra uuid := 'b1b10000-0000-4000-8000-0000000000a2';
  v_srv uuid; p uuid; k text; n int; x record; u uuid;
  nombres text[] := array['Alfa', 'Beta', 'Gamma', 'Delta', 'Epsilon', 'Zeta'];
begin
  insert into public.accounts (id, name, slug) values (a, 'Cuenta de prueba UB1', 'prueba-ub1');
  insert into public.company (id, account_id, legal_name, entity_kind) values (e, a, 'Emisora de Prueba UB1', 'self_employed');
  foreach u in array array[adm, otra] loop
    insert into auth.users (instance_id, id, aud, role, email) values ('00000000-0000-0000-0000-000000000000', u, 'authenticated', 'authenticated', 'ub1-' || right(u::text, 2) || '@example.invalid');
    insert into public.user_profiles (user_id, account_id, role, active, display_name) values (u, a, 'admin', true, 'Persona UB1 ' || right(u::text, 2));
    insert into public.conta_cobro_aprobador (company_id, account_id, user_id) values (e, a, u);
  end loop;
  insert into public.platform_admins (user_id, full_name, role, active) values (adm, 'Persona UB1', 'admin', true);
  insert into public.conta_cobro_exige_aprobacion (company_id, account_id, desde_mes) values (e, a, '2041-01');
  insert into public.conta_servicio (account_id, company_id, clave, nombre, forma) values (a, e, 'ub1', 'Gestión inventada', 'fijo_mes') returning id into v_srv;
  insert into public.conta_cobro_gocardless (company_id, account_id, entorno) values (e, a, 'real');
  for n in 1..6 loop
    k := 'CUUB' || n; p := ('b1b10000-0000-4000-8000-0000000000b' || n)::uuid;
    insert into public.party (id, account_id, name, tax_id) values (p, a, nombres[n] || ' Inventada SL', 'B0000005' || n);
    insert into public.customer_fiscal (party_id, account_id, entity_kind, email, fiscal_street, fiscal_postal_code, fiscal_city) values (p, a, 'company', 'ub1-' || n || '@ejemplo.invalid', 'Calle Inventada ' || n, '28001', 'Madrid');
    insert into public.conta_gc_cliente (company_id, gc_id, account_id, nombre, correo, party_id) values (e, k, a, 'Pagador ' || k, 'ub1-' || n || '@ejemplo.invalid', p);
    insert into public.conta_gc_enlace (company_id, gc_cliente_id, account_id, party_id, por, estado) values (e, k, a, p, 'correo', 'atado');
    insert into public.conta_gc_mandato (company_id, gc_id, account_id, gc_cliente_id, estado, creado, cuenta_final) values (e, 'MD' || k, a, k, 'active', now(), '1234');
    insert into public.conta_cobro_cliente (company_id, party_id, account_id, gc_cliente_id) values (e, p, a, k) on conflict (company_id, party_id) do update set gc_cliente_id = excluded.gc_cliente_id;
  end loop;
  insert into public.conta_gc_cliente (company_id, gc_id, account_id, nombre, correo) values (e, 'CUUB9', a, 'Pagador sin ficha', 'ub1-9@ejemplo.invalid');
  insert into public.conta_gc_mandato (company_id, gc_id, account_id, gc_cliente_id, estado, creado, cuenta_final) values (e, 'MDCUUB9', a, 'CUUB9', 'active', now(), '1234');
  for x in select * from (values ('SBUBX1', 1, 12100), ('SBUBX2A', 2, 3025), ('SBUBX2B', 2, 3025), ('SBUBX3', 3, 3000), ('SBUBX5', 5, 2420), ('SBUBX6', 6, 4000)) v(gc, c, cent) loop
    insert into public.conta_gc_suscripcion (company_id, gc_id, account_id, gc_cliente_id, mandato_gc_id, nombre, importe, intervalo, cada, estado, al_mes, proximo_cobro_importe, proximo_cobro_fecha)
      values (e, x.gc, a, 'CUUB' || x.c, 'MDCUUB' || x.c, 'Cuota', x.cent / 100.0, 'monthly', 1, 'active', x.cent / 100.0, x.cent / 100.0, date '2041-01-04');
  end loop;
  insert into public.conta_gc_cobro (company_id, gc_id, account_id, mandato_gc_id, suscripcion_gc_id, estado, fecha, importe, descripcion) values
    (e, 'PMU1', a, 'MDCUUB1', null, 'pending_submission', date '2041-01-04', 48.40, 'Certificado inventado'),
    (e, 'PMU4', a, 'MDCUUB4', null, 'pending_submission', date '2041-01-04', 53.00, 'Gestión suelta'),
    (e, 'PMU9', a, 'MDCUUB9', null, 'pending_submission', date '2041-01-04', 77.00, 'De alguien sin ficha');
  for x in select * from (values (1, 12100, 'SBUBX1'), (2, 6050, 'SBUBX2A'), (3, 3000, 'SBUBX3'), (5, 2420, 'SBUBX5'), (6, 4000, 'SBUBX6')) v(c, cent, sub) loop
    insert into public.conta_linea (account_id, company_id, party_id, servicio_id, origen, desde, importe_propio, suscripcion_gc_id)
      values (a, e, ('b1b10000-0000-4000-8000-0000000000b' || x.c)::uuid, v_srv, 'gocardless', date '2026-01-01', x.cent / 100.0, x.sub);
  end loop;
end $$;
create temp table _n on commit drop as select 'b1b10000-0000-4000-8000-000000000002'::uuid e, 'b1b10000-0000-4000-8000-0000000000a1'::uuid adm, 'b1b10000-0000-4000-8000-0000000000a2'::uuid otra, null::uuid o, null::uuid o2;
create or replace function pg_temp.p(n int) returns uuid language sql as $$ select ('b1b10000-0000-4000-8000-0000000000b' || n)::uuid $$;

-- Lo que mandaría conta-cobro: los recibos y lo del mes por cliente (Épsilon ya fuera, por su duda).
create or replace function pg_temp.recibos(sin int[] default '{5}') returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('party_id', l.party_id, 'clave', 'recibo:' || l.company_id || ':' || l.party_id || ':2041-01', 'total_cent', round(l.importe_propio * 100)::int, 'cobrar_cent', round(l.importe_propio * 100)::int,
    'lineas', jsonb_build_array(jsonb_build_object('asignacionId', l.id, 'texto', 'Gestión inventada', 'importeCent', round(l.importe_propio * 100)::int)), 'parado', '[]'::jsonb) order by l.party_id)
    from public.conta_linea l where l.company_id = (select e from _n) and not (l.party_id = any (select pg_temp.p(s) from unnest(sin) s))
$$;
create or replace function pg_temp.cl(sin int[] default '{5}') returns jsonb language sql as $$
  with t as (select public.conta_cobro_todo_del_mes((select e from _n), '2041-01') j), g as (select (x->>'party_id')::uuid p, x from t, jsonb_array_elements(t.j->'gc') x where x->>'party_id' is not null),
  q as (select y.id, y.name, coalesce((r.x->>'cobrar_cent')::bigint, 0) cobrar, coalesce(r.x->'lineas', '[]'::jsonb) lineas, coalesce((select jsonb_agg(g.x) from g where g.p = y.id), '[]'::jsonb) gc,
               coalesce((select sum((g.x->>'cent')::bigint) from g where g.p = y.id and g.x->>'tipo' <> 'cuota'), 0) s, (select sum((g.x->>'cent')::bigint) from g where g.p = y.id and g.x->>'tipo' = 'cuota') gcc
          from public.party y left join (select x from jsonb_array_elements(pg_temp.recibos(sin)) x) r on (r.x->>'party_id')::uuid = y.id
         where y.account_id = 'b1b10000-0000-4000-8000-000000000001' and not (y.id = any (select pg_temp.p(s) from unnest(sin) s)))
  select jsonb_agg(jsonb_build_object('party_id', id, 'cliente', name, 'cobrar_cent', cobrar, 'gc_cent', gcc, 'pausada', false, 'lineas', lineas, 'gc', gc, 'extras', '[]'::jsonb, 'sueltos_cent', s, 'extras_cent', 0, 'total_cent', cobrar + s) order by name) from q where cobrar + s > 0
$$;
-- Total: 12100+4840 + 6050 + 3000 + 5300 + 4000 = 35290, 5 clientes. Notas: 12100+6050+3000+4000 = 25150, 4 clientes.
create or replace function pg_temp.decir(quien uuid, n int default 5, total bigint default 35290, notas int default 4, cent bigint default 25150, sin_ficha text[] default '{PMU9}', mes text default '2041-01') returns jsonb language sql as $$
  select public.conta_cobro_orden_decir((select e from _n), mes, quien, 'Persona UB1 a1', n, total, notas, cent, pg_temp.cl(), jsonb_build_array(jsonb_build_object('party_id', pg_temp.p(5), 'motivo', 'baja con cuota viva')), sin_ficha, pg_temp.recibos('{}'), '[]')
$$;
create or replace function pg_temp.falla(orden text, parecido text, paso text) returns void language plpgsql as $$
declare m text;
begin
  begin execute orden; exception when others then m := sqlerrm; end;
  if m is null then raise exception 'PRUEBA UB1 · %: no falló.', paso; end if;
  if m not like parecido then raise exception 'PRUEBA UB1 · %: %', paso, m; end if;
end $$;
-- El permiso de un paso, en dos palabras: '' si se da, o por qué no.
create or replace function pg_temp.permiso(n int, paso text, cent bigint, sub text default null, mes text default '2041-01', emp uuid default null) returns text language sql as $$
  select coalesce(j->>'porque', '') from public.conta_cobro_orden_permiso((select o from _n), coalesce(emp, (select e from _n)), mes, pg_temp.p(n), paso, cent, sub) j
$$;
create or replace function pg_temp.estado(n int) returns jsonb language sql as $$ select x from jsonb_array_elements(public.conta_cobro_orden_estado((select o from _n))->'clientes') x where (x->>'party_id')::uuid = pg_temp.p(n) $$;
-- Lo que dejaría el servidor al salir de verdad un aviso o un cargo.
create or replace function pg_temp.sale_aviso(n int) returns void language sql as $$
  select public._conta_cobro_evento(r.id, 'aviso_cargo', 'Aviso (prueba)', jsonb_build_object('total_cent', r.cobrar_cent), 'Prueba') from public.conta_recibo r where r.company_id = (select e from _n) and r.party_id = pg_temp.p(n) and r.mes = '2041-01'
$$;
create or replace function pg_temp.sale_cargo(n int) returns void language sql as $$ update public.conta_recibo set gc_cobro_id = 'PMNUEVO' || n, estado = 'enviado' where company_id = (select e from _n) and party_id = pg_temp.p(n) and mes = '2041-01' $$;

-- 1 · Apagado de serie, solo quien puede, ni un céntimo ni un cliente distinto; y al fallar no queda nada a medias.
do $$
declare v record;
begin
  select * into v from _n;
  perform pg_temp.falla('select pg_temp.decir((select adm from _n))', '%no está encendido%', '1a (apagado)');
  insert into public.conta_cobro_un_boton (company_id, account_id, desde_mes) values (v.e, 'b1b10000-0000-4000-8000-000000000001', '2041-01');
  perform pg_temp.falla('select pg_temp.decir((select otra from _n))', '%lo manda Julio%', '1b (otra persona)');
  perform pg_temp.falla('select pg_temp.decir((select adm from _n), mes => ''2040-12'')', '%no está encendido%', '1c (un mes de antes)');
  perform pg_temp.falla('select pg_temp.decir((select adm from _n), total => 35291)', '%ya no es lo que hay%', '1d (un céntimo)');
  perform pg_temp.falla('select pg_temp.decir((select adm from _n), n => 6)', '%ya no es lo que hay%', '1e (un cliente)');
  perform pg_temp.falla('select pg_temp.decir((select adm from _n), cent => 25149)', '%ya no es lo que hay%', '1f (los cargos)');
  perform pg_temp.falla('select pg_temp.decir((select adm from _n), sin_ficha => ''{}'')', '%77,00 €%', '1g (un cargo sin ficha que no se ha dicho)');
  if exists (select 1 from public.conta_cobro_orden) or exists (select 1 from public.conta_cuota_aprobacion where company_id = v.e) or exists (select 1 from public.conta_recibo where company_id = v.e) or exists (select 1 from public.conta_cobro_fuera_mes where company_id = v.e) then
    raise exception 'PRUEBA UB1 · 1h: algo se quedó a medias.';
  end if;
end $$;

-- 1bis · Si el mes ya estaba aprobado con lo mismo, el «Sí» usa esa aprobación; y sin el «Sí», un cargo sin ficha sigue impidiendo aprobar.
do $$
declare v record; j jsonb; ap uuid;
begin
  select * into v from _n;
  begin
    insert into public.conta_cobro_fuera_mes (account_id, company_id, party_id, mes, motivo) values ('b1b10000-0000-4000-8000-000000000001', v.e, pg_temp.p(5), '2041-01', 'Se va en enero');
    perform pg_temp.falla('select public._conta_cuota_aprobar((select e from _n), ''2041-01'', (select adm from _n), ''X'', 5, 35290, pg_temp.cl(), ''[]'')', '%77,00 €%', '1bis a (sin ficha, a mano)');
    delete from public.conta_gc_cobro where company_id = v.e and gc_id = 'PMU9';
    perform public.conta_cobro_guardar(v.e, '2041-01', pg_temp.recibos(), '[]', 'X');
    ap := (public._conta_cuota_aprobar(v.e, '2041-01', v.adm, 'X', 5, 35290, pg_temp.cl(), '[]')->>'id')::uuid;
    j := pg_temp.decir(v.adm);
    if (j->>'aprobacion')::uuid is distinct from ap or (select count(*) from public.conta_cuota_aprobacion where company_id = v.e) <> 1 then raise exception 'PRUEBA UB1 · 1bis b: dos aprobaciones del mismo mes.'; end if;
    raise exception 'deshacer';
  exception when others then if sqlerrm <> 'deshacer' then raise; end if; end;
end $$;

-- 2 · El «Sí»: una sola aprobación, la de «Cuotas del mes»; el de la duda, fuera él solo; y no se manda dos veces.
do $$
declare v record; j jsonb;
begin
  select * into v from _n;
  j := pg_temp.decir(v.adm);
  update _n set o = (j->>'orden')::uuid;
  if j->>'n' <> '5' or j->>'n_notas' <> '4' then raise exception 'PRUEBA UB1 · 2a: %', j; end if;
  if (select count(*) from public.conta_cuota_aprobacion where company_id = v.e and estado = 'vigente' and id = (j->>'aprobacion')::uuid and total_cent = 35290 and n = 5) <> 1
     or (select count(*) from public.conta_cuota_aprobacion where company_id = v.e) <> 1 then raise exception 'PRUEBA UB1 · 2b: no hay una sola aprobación.'; end if;
  if (select string_agg(right(party_id::text, 1), '' order by party_id) from public.conta_cobro_fuera_mes where company_id = v.e and vuelto_at is null) <> '5' then raise exception 'PRUEBA UB1 · 2c: fuera no es solo Épsilon.'; end if;
  if (select string_agg(right(party_id::text, 1) || decision, ' ' order by party_id) from public.conta_recibo where company_id = v.e) <> '1aprobado 2aprobado 3aprobado 5este_mes_no 6aprobado' then raise exception 'PRUEBA UB1 · 2d.'; end if;
  if (select string_agg(right(party_id::text, 1) || ':' || nota_cent || ':' || jsonb_array_length(pausas), ' ' order by party_id) from public.conta_cobro_orden_cliente) <> '1:12100:1 2:6050:2 3:3000:1 4:0:0 6:4000:1' then raise exception 'PRUEBA UB1 · 2e.'; end if;
  perform pg_temp.falla('select pg_temp.decir((select adm from _n))', '%ya lo mandó%', '2f (dos veces)');
end $$;

-- 3 · Un servidor a la vez.
do $$
declare v record; t1 uuid := gen_random_uuid(); t2 uuid := gen_random_uuid();
begin
  select * into v from _n;
  if not public.conta_cobro_orden_turno(v.o, t1) or public.conta_cobro_orden_turno(v.o, t2) then raise exception 'PRUEBA UB1 · 3a: dos turnos a la vez.'; end if;
  perform public.conta_cobro_orden_soltar(v.o, t2, true);
  if public.conta_cobro_orden_turno(v.o, t2) then raise exception 'PRUEBA UB1 · 3b: soltó el turno de otro.'; end if;
  update public.conta_cobro_orden set turno_hasta = now() - interval '1 second' where id = v.o;
  if not public.conta_cobro_orden_turno(v.o, t2) then raise exception 'PRUEBA UB1 · 3c: un servidor caído lo deja colgado.'; end if;
  perform public.conta_cobro_orden_soltar(v.o, t2, true);
end $$;

-- 4 · Notas: a Zeta le cambia la cuota en GoCardless después del «Sí»; queda fuera él y salen las otras tres. Repetir no numera dos veces.
do $$
declare v record; j jsonb;
begin
  select * into v from _n;
  if pg_temp.permiso(1, 'aviso', 12100) <> 'aún no tiene su nota' then raise exception 'PRUEBA UB1 · 4a: avisa sin nota.'; end if;
  update public.conta_gc_suscripcion set importe = 45, proximo_cobro_importe = 45 where company_id = v.e and gc_id = 'SBUBX6';
  j := public.conta_cobro_orden_notas(v.o, array[pg_temp.p(1), pg_temp.p(2), pg_temp.p(3), pg_temp.p(6)]);
  if (j->>'n')::int <> 3 then raise exception 'PRUEBA UB1 · 4b: %', j; end if;
  if (pg_temp.estado(6)->>'fuera') is null or (select numero from public.conta_recibo where company_id = v.e and party_id = pg_temp.p(6)) is not null then raise exception 'PRUEBA UB1 · 4c: Zeta no queda fuera.'; end if;
  if pg_temp.estado(1)->'hechos' <> '["nota"]' or pg_temp.estado(2)->'hechos' <> '["nota"]' then raise exception 'PRUEBA UB1 · 4d: %', pg_temp.estado(1); end if;
  j := public.conta_cobro_orden_notas(v.o, array[pg_temp.p(1), pg_temp.p(2), pg_temp.p(3), pg_temp.p(6)]);
  if (j->>'n')::int <> 0 or (select count(*) from public.conta_recibo where company_id = v.e and numero is not null) <> 3 then raise exception 'PRUEBA UB1 · 4e: numera otra vez.'; end if;
end $$;

-- 5 · El permiso: solo ese cliente, ese mes, ese importe, en su orden y una vez.
do $$
declare v record; r text;
begin
  select * into v from _n;
  if pg_temp.permiso(5, 'aviso', 2420) <> 'ese cliente no estaba en lo que se confirmó' then raise exception 'PRUEBA UB1 · 5a.'; end if;
  if pg_temp.permiso(6, 'aviso', 4000) not like 'ese cliente ha quedado fuera%' then raise exception 'PRUEBA UB1 · 5b.'; end if;
  if pg_temp.permiso(1, 'aviso', 12101) not like 'se confirmó 121,00 €%' then raise exception 'PRUEBA UB1 · 5c: %', pg_temp.permiso(1, 'aviso', 12101); end if;
  if pg_temp.permiso(1, 'aviso', null) = '' then raise exception 'PRUEBA UB1 · 5d: sin importe.'; end if;
  if pg_temp.permiso(1, 'aviso', 12100, mes => '2041-02') not like 'no hay un «Sí»%' or pg_temp.permiso(1, 'aviso', 12100, emp => gen_random_uuid()) not like 'no hay un «Sí»%' then raise exception 'PRUEBA UB1 · 5e.'; end if;
  if pg_temp.permiso(1, 'cargo', 12100) <> 'aún no tiene su aviso' or pg_temp.permiso(1, 'pausa', 12100, 'SBUBX1') <> 'aún no tiene su aviso' then raise exception 'PRUEBA UB1 · 5f: carga o pausa sin avisar.'; end if;
  if pg_temp.permiso(1, 'aviso', 12100) <> '' then raise exception 'PRUEBA UB1 · 5g: no deja avisar.'; end if;
  -- Cortado justo después de pedir permiso: no se sabe si salió, no se repite.
  if pg_temp.permiso(1, 'aviso', 12100) <> 'no se sabe si su aviso salió' then raise exception 'PRUEBA UB1 · 5h: avisa dos veces.'; end if;
  -- Cortado justo después de salir y sin contarlo: consta en su historia, sigue sin repetir.
  perform pg_temp.sale_aviso(1);
  if pg_temp.estado(1)->'hechos' <> '["aviso", "nota"]' or pg_temp.permiso(1, 'aviso', 12100) <> 'ya estaba hecho' then raise exception 'PRUEBA UB1 · 5i: %', pg_temp.estado(1); end if;
  -- Pausar: solo su suscripción por su importe; y cargar, solo cuando están todas pausadas.
  if pg_temp.permiso(1, 'pausa', 3025, 'SBUBX2A') = '' or pg_temp.permiso(1, 'pausa', 12000, 'SBUBX1') = '' then raise exception 'PRUEBA UB1 · 5j.'; end if;
  if pg_temp.permiso(1, 'cargo', 12100) <> 'aún no están pausadas sus suscripciones' then raise exception 'PRUEBA UB1 · 5k: cobro doble.'; end if;
  if pg_temp.permiso(1, 'pausa', 12100, 'SBUBX1') <> '' then raise exception 'PRUEBA UB1 · 5l.'; end if;
  update public.conta_gc_suscripcion set estado = 'paused' where company_id = v.e and gc_id = 'SBUBX1';
  if not (pg_temp.estado(1)->'hechos' ? 'pausa') or pg_temp.permiso(1, 'cargo', 12100) <> '' then raise exception 'PRUEBA UB1 · 5m: %', pg_temp.estado(1); end if;
  if pg_temp.permiso(1, 'cargo', 12100) <> '' then raise exception 'PRUEBA UB1 · 5n: el cargo cortado se puede repetir (GoCardless no lo duplica).'; end if;
  perform pg_temp.sale_cargo(1);
  if not (pg_temp.estado(1)->'hechos' ? 'cargo') or pg_temp.permiso(1, 'cargo', 12100) <> 'ya estaba hecho' then raise exception 'PRUEBA UB1 · 5o.'; end if;
  if pg_temp.estado(1)->>'parado' is not null then raise exception 'PRUEBA UB1 · 5p: %', pg_temp.estado(1)->>'parado'; end if;
end $$;

-- 6 · Los fallos: tres intentos y fuera él solo; un límite de Google espera y no cuenta; parar frena todo.
do $$
declare v record; n int; j jsonb;
begin
  select * into v from _n;
  perform public.conta_cobro_orden_apuntar(v.o, pg_temp.p(2), 'aviso', 'esperar', 'límite');
  if (select intentos from public.conta_cobro_orden_cliente where party_id = pg_temp.p(2)) <> 0 or not (pg_temp.estado(2)->>'espera')::boolean then raise exception 'PRUEBA UB1 · 6a.'; end if;
  for n in 1..3 loop
    if pg_temp.permiso(3, 'aviso', 3000) <> '' then raise exception 'PRUEBA UB1 · 6b: intento %.', n; end if;
    perform public.conta_cobro_orden_apuntar(v.o, pg_temp.p(3), 'aviso', 'reintentar', 'el correo no contesta');
  end loop;
  if pg_temp.estado(3)->>'fuera' is distinct from 'el correo no contesta' then raise exception 'PRUEBA UB1 · 6c: %', pg_temp.estado(3); end if;
  perform pg_temp.como(v.otra::text);
  perform public.conta_cobro_orden_mando(v.o, 'parar');
  perform pg_temp.falla(format('select public.conta_cobro_orden_mando(%L, ''seguir'')', v.o), '%Lo sigue quien dijo%', '6d');
  perform pg_temp.como(null);
  if pg_temp.permiso(2, 'aviso', 6050) <> 'el cobro está parado o ya acabó' or public.conta_cobro_orden_turno(v.o, gen_random_uuid()) then raise exception 'PRUEBA UB1 · 6e: parado y sigue.'; end if;
  perform pg_temp.como(v.adm::text);
  perform public.conta_cobro_orden_mando(v.o, 'seguir');
  perform pg_temp.como(null);
  perform pg_temp.falla(format('select public.conta_cobro_orden_acabar(%L)', v.o), '%Aún faltan 1 clientes%', '6f (acabar antes de tiempo)');
end $$;

-- 7 · El final: hechos + fuera = lo confirmado, con contenido y con su aviso. La suma, a la vista (norma 9).
do $$
declare v record; j jsonb;
begin
  select * into v from _n;
  if pg_temp.permiso(2, 'aviso', 6050) <> '' then raise exception 'PRUEBA UB1 · 7a.'; end if;
  perform pg_temp.sale_aviso(2); perform pg_temp.estado(2);
  update public.conta_gc_suscripcion set estado = 'paused' where company_id = v.e and gc_id = 'SBUBX2A';
  if pg_temp.estado(2)->'hechos' ? 'pausa' then raise exception 'PRUEBA UB1 · 7b: con una pausada de dos ya da la pausa por hecha.'; end if;
  update public.conta_gc_suscripcion set estado = 'paused' where company_id = v.e and gc_id = 'SBUBX2B';
  if not (pg_temp.estado(2)->'hechos' ? 'pausa') or pg_temp.permiso(2, 'cargo', 6050) <> '' then raise exception 'PRUEBA UB1 · 7c.'; end if;
  perform pg_temp.sale_cargo(2); perform pg_temp.estado(2);
  j := public.conta_cobro_orden_acabar(v.o);
  if (j->>'n')::int <> 3 or (j->>'cent')::int <> 12100 + 4840 + 6050 + 5300 or (j->>'n_fuera')::int <> 2 or (j->>'cent')::int + (j->>'fuera_cent')::int <> 35290 or (j->>'cargos')::int <> 2 then raise exception 'PRUEBA UB1 · 7d: %', j; end if;
  if j->>'frase' not like 'Cobro de enero de 2041: 3 clientes, 282,90 €. De los 5 que confirmaste, 2 quedan fuera por 70,00 €: Gamma%' then raise exception 'PRUEBA UB1 · 7e: %', j->>'frase'; end if;
  if (select count(*) from public.conta_crm_aviso where user_id = v.adm and texto = j->>'frase') <> 1 then raise exception 'PRUEBA UB1 · 7f: no avisa a quien lo mandó.'; end if;
  if public.conta_cobro_orden_acabar(v.o) <> j or (select count(*) from public.conta_crm_aviso where user_id = v.adm) <> 1 then raise exception 'PRUEBA UB1 · 7g: acaba dos veces.'; end if;
end $$;

-- 8 · Permisos: ni una persona ni un anónimo llaman a lo del servidor ni escriben en las tablas; y la duda se contesta por un importe.
do $$
declare f text; t text; v record;
begin
  select * into v from _n;
  foreach f in array array['public.conta_cobro_orden_datos(uuid,text)', 'public.conta_cobro_orden_decir(uuid,text,uuid,text,integer,bigint,integer,bigint,jsonb,jsonb,text[],jsonb,jsonb)', 'public.conta_cobro_orden_turno(uuid,uuid)', 'public.conta_cobro_orden_soltar(uuid,uuid,boolean,text)',
    'public.conta_cobro_orden_estado(uuid)', 'public.conta_cobro_orden_notas(uuid,uuid[])', 'public.conta_cobro_orden_permiso(uuid,uuid,text,uuid,text,bigint,text)', 'public.conta_cobro_orden_apuntar(uuid,uuid,text,text,text)', 'public.conta_cobro_orden_acabar(uuid)',
    'public._conta_cobro_orden_avisar(uuid,text)', 'public.conta_cobro_orden_despertar()'] loop
    if has_function_privilege('authenticated', f, 'execute') or has_function_privilege('anon', f, 'execute') then raise exception 'PRUEBA UB1 · 8a: %', f; end if;
  end loop;
  foreach t in array array['conta_cobro_un_boton', 'conta_cobro_orden', 'conta_cobro_orden_cliente', 'conta_cobro_duda_vista'] loop
    if has_table_privilege('authenticated', 'public.' || t, 'insert, update, delete') or has_table_privilege('anon', 'public.' || t, 'select') then raise exception 'PRUEBA UB1 · 8b: %', t; end if;
  end loop;
  perform pg_temp.como(v.adm::text);
  perform pg_temp.falla(format('select public.conta_cobro_orden_permiso(%L, %L, ''2041-01'', pg_temp.p(1), ''cargo'', 12100)', v.o, v.e), '%Solo el servidor%', '8c');
  perform pg_temp.falla('select public.conta_cobro_duda_contestar((select e from _n), ''2041-02'', pg_temp.p(5), ''suelto'', 2420)', '%hay que arreglarla%', '8d');
  perform public.conta_cobro_duda_contestar(v.e, '2041-02', pg_temp.p(5), 'baja', 2420);
  perform pg_temp.como(null);
  if public.conta_cobro_orden_datos(v.e, '2041-02')->'vistas'->0->>'cent' <> '2420' then raise exception 'PRUEBA UB1 · 8e.'; end if;
end $$;

-- 8bis · Como usuario: quien es de la cuenta ve la orden; otra persona no ve nada.
select pg_temp.como('b1b10000-0000-4000-8000-0000000000a2');
set local role authenticated;
do $$ begin
  if (select count(*) from public.conta_cobro_orden) <> 1 or (select count(*) from public.conta_cobro_orden_cliente) <> 5 or (select count(*) from public.conta_cobro_un_boton) <> 1 then raise exception 'PRUEBA UB1 · 8f: no ve su orden.'; end if;
end $$;
reset role;
select pg_temp.como('b1b10000-0000-4000-8000-0000000000ff');
set local role authenticated;
do $$ begin
  if exists (select 1 from public.conta_cobro_orden) or exists (select 1 from public.conta_cobro_orden_cliente) or exists (select 1 from public.conta_cobro_un_boton) or exists (select 1 from public.conta_cobro_duda_vista) then raise exception 'PRUEBA UB1 · 8g: ve la orden de otra cuenta.'; end if;
end $$;
reset role;
select pg_temp.como(null);

-- 9 · La migración se puede pasar otra vez, y la vuelta atrás no deja nada.
\i supabase/migrations/20261231T1600_ub1x7q_orden_unica_cobro.sql
\i supabase/vuelta-atras/20261231T1600_ub1x7q_orden_unica_cobro.down.sql
do $$ begin
  if to_regclass('public.conta_cobro_orden') is not null or exists (select 1 from pg_proc where proname like '%cobro\_orden\_%') then raise exception 'PRUEBA UB1 · 9a: queda algo.'; end if;
  if position('UB1' in (select prosrc from pg_proc where oid = 'public._conta_cuota_aprobar(uuid,text,uuid,text,integer,bigint,jsonb,jsonb)'::regprocedure)) > 0 then raise exception 'PRUEBA UB1 · 9b: no repuso la de antes.'; end if;
end $$;
select 'PRUEBA UB1: todo en verde' as resultado;
rollback;
