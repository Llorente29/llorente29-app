-- supabase/staging/sql/20261221_8zwoxw_cuo4_aprobar_todo_prueba.sql
--
-- SOLO STAGING / BASE LOCAL. Prueba de CUO4 (20261221T2300_8zwoxw_cuo4_aprobar_todo). Todo en una transacción con ROLLBACK. Datos INVENTADOS (T11).
-- Una empresa donde se exige aprobar desde enero de 2027, con cinco clientes: Alfa (cuota + cargo suelto), Beta (dos suscripciones), Gamma (anual en enero,
-- con un atrasado de diciembre que se vuelve a pasar), Delta (solo un suelto) y Épsilon (dejado fuera). Un trabajo extra aparte de Beta.
-- Se comprueba: la vara cargo a cargo; que sin nadie que apruebe no se numera ni se factura; que no se aprueba si falta o sobra un cargo o un céntimo; que
-- aprobado todo, sale; que un suelto nuevo, otro importe de GoCardless o un extra nuevo frenan SOLO a su cliente; las facturas; el extra aparte; la
-- vigilancia; y que una empresa sin la exigencia sigue como estaba.
-- sin usuario: _conta_cuota_aprobar y las vistas del servidor son solo de service_role (con sus claims); quien aprueba va por su id.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA CUO4: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public._conta_gc_del_mes(uuid,text)') is null then raise exception 'PRUEBA CUO4 · 0: falta la migración de CUO4.'; end if;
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
  a uuid := 'c4a40000-0000-4000-8000-000000000001'; e uuid := 'c4a40000-0000-4000-8000-000000000002'; adm uuid := 'c4a40000-0000-4000-8000-0000000000a1';
  v_srv uuid; p uuid; k text; n int; lid uuid; x record;
  nombres text[] := array['Alfa', 'Beta', 'Gamma', 'Delta', 'Epsilon'];
begin
  insert into public.accounts (id, name, slug) values (a, 'Cuenta de prueba CUO4', 'prueba-cuo4');
  insert into public.company (id, account_id, legal_name, entity_kind) values (e, a, 'Emisora de Prueba CUO4', 'self_employed');
  insert into auth.users (instance_id, id, aud, role, email) values ('00000000-0000-0000-0000-000000000000', adm, 'authenticated', 'authenticated', 'cuo4-adm@example.invalid');
  insert into public.user_profiles (user_id, account_id, role, active, display_name) values (adm, a, 'admin', true, 'Administradora CUO4');
  insert into public.conta_servicio (account_id, company_id, clave, nombre, forma) values (a, e, 'cuo4', 'Gestión inventada', 'fijo_mes') returning id into v_srv;
  insert into public.conta_cobro_gocardless (company_id, account_id, entorno) values (e, a, 'real');
  for n in 1..5 loop
    k := 'CUC4' || n; p := ('c4a40000-0000-4000-8000-0000000000b' || n)::uuid;
    insert into public.party (id, account_id, name, tax_id) values (p, a, nombres[n] || ' Inventada SL', 'B0000004' || n);
    insert into public.customer_fiscal (party_id, account_id, entity_kind, email, fiscal_street, fiscal_postal_code, fiscal_city) values (p, a, 'company', 'cuo4-' || n || '@ejemplo.invalid', 'Calle Inventada ' || n, '28001', 'Madrid');
    insert into public.conta_gc_cliente (company_id, gc_id, account_id, nombre, correo, party_id) values (e, k, a, 'Pagador ' || k, 'cuo4-' || n || '@ejemplo.invalid', p);
    insert into public.conta_gc_enlace (company_id, gc_cliente_id, account_id, party_id, por, estado) values (e, k, a, p, 'correo', 'atado');
    insert into public.conta_gc_mandato (company_id, gc_id, account_id, gc_cliente_id, estado, creado, cuenta_final) values (e, 'MD' || k, a, k, 'active', now(), '1234');
    insert into public.conta_cobro_cliente (company_id, party_id, account_id, gc_cliente_id) values (e, p, a, k) on conflict (company_id, party_id) do update set gc_cliente_id = excluded.gc_cliente_id;
  end loop;
  -- Suscripciones: Alfa (próximo en enero), Beta (dos; una con el próximo en diciembre, que en enero vuelve a cobrar), Gamma (anual en enero), Épsilon.
  for x in select * from (values ('SB1', 1, 12100, 'monthly', date '2027-01-04'), ('SB2A', 2, 3025, 'monthly', date '2027-01-04'), ('SB2B', 2, 3025, 'monthly', date '2026-12-24'),
                                 ('SB3', 3, 30000, 'yearly', date '2027-01-15'), ('SB5', 5, 2420, 'monthly', date '2027-01-04'), ('SBF', 1, 9999, 'monthly', date '2027-02-04')) v(gc, c, cent, inter, prox) loop
    insert into public.conta_gc_suscripcion (company_id, gc_id, account_id, gc_cliente_id, mandato_gc_id, nombre, importe, intervalo, cada, estado, al_mes, proximo_cobro_importe, proximo_cobro_fecha)
      values (e, x.gc, a, 'CUC4' || x.c, 'MDCUC4' || x.c, 'Cuota', x.cent / 100.0, x.inter, 1, 'active', x.cent / 100.0, x.cent / 100.0, x.prox);
  end loop;
  -- Sueltos: Alfa 48,40 y Delta 53,00; uno cancelado y uno devuelto que no cuentan. Atrasado: la anual de Gamma tiene un cargo viejo que se pasa el 7/01.
  insert into public.conta_gc_cobro (company_id, gc_id, account_id, mandato_gc_id, suscripcion_gc_id, estado, fecha, importe, descripcion) values
    (e, 'PM4S1', a, 'MDCUC41', null, 'pending_submission', date '2027-01-04', 48.40, 'Certificado inventado'),
    (e, 'PM4S4', a, 'MDCUC44', null, 'pending_submission', date '2027-01-04', 53.00, 'Gestión suelta'),
    (e, 'PM4X1', a, 'MDCUC41', null, 'cancelled', date '2027-01-05', 10.00, 'Cancelado'),
    (e, 'PM4X2', a, 'MDCUC41', null, 'failed', date '2027-01-05', 11.00, 'Devuelto'),
    (e, 'PM3A3', a, 'MDCUC43', 'SB3', 'pending_submission', date '2027-01-07', 25.00, null),
    (e, 'PM400', a, 'MDCUC41', 'SB1', 'paid_out', date '2026-12-04', 121.00, null);
  for x in select * from (values (1, 12100, 'SB1'), (2, 6050, 'SB2A'), (3, 30000, 'SB3'), (5, 2420, 'SB5')) v(c, cent, sub) loop
    p := ('c4a40000-0000-4000-8000-0000000000b' || x.c)::uuid;
    insert into public.conta_linea (account_id, company_id, party_id, servicio_id, origen, desde, importe_propio, suscripcion_gc_id) values (a, e, p, v_srv, 'gocardless', date '2026-01-01', x.cent / 100.0, x.sub) returning id into lid;
    insert into public.conta_recibo (id, account_id, company_id, party_id, mes, clave, lineas, total_cent, cobrar_cent, decision)
      values (('c4a40000-0000-4000-8000-0000000000c' || x.c)::uuid, a, e, p, '2027-01', 'recibo:' || e || ':' || p || ':2027-01', jsonb_build_array(jsonb_build_object('asignacionId', lid, 'texto', 'Gestión inventada', 'importeCent', x.cent)), x.cent, x.cent, 'aprobado');
  end loop;
  insert into public.conta_cargo_extra (id, account_id, company_id, party_id, mes, concepto, base_cent, iva_pct, iva_cent, retencion_pct, retencion_cent, total_cent, plazo, plazos, forma, medio, estado_aprobacion)
    values ('c4a40000-0000-4000-8000-0000000000d1', a, e, 'c4a40000-0000-4000-8000-0000000000b2', '2027-01', 'Escrito inventado', 10000, 21, 2100, 0, 0, 12100, 1, 1, 'aparte', 'domiciliacion', 'no_hace_falta');
  insert into public.conta_extra_nota (id, account_id, company_id, party_id, cargo_extra_id, medio, lineas, total_cent, estado)
    values ('c4a40000-0000-4000-8000-0000000000e1', a, e, 'c4a40000-0000-4000-8000-0000000000b2', 'c4a40000-0000-4000-8000-0000000000d1', 'domiciliacion', '[]', 12100, 'preparada');
end $$;
create temp table _n on commit drop as select 'c4a40000-0000-4000-8000-000000000002'::uuid e, 'c4a40000-0000-4000-8000-0000000000a1'::uuid adm;

-- Lo que mandaría conta-cobro (aprobacion.ts): los recibos y todo lo del mes, por cliente, sin los dejados fuera.
create or replace function pg_temp.cl(e uuid) returns jsonb language sql as $$
  with t as (select public.conta_cobro_todo_del_mes(e, '2027-01') j),
  g as (select (x->>'party_id')::uuid p, x from t, jsonb_array_elements(t.j->'gc') x), ex as (select (x->>'party_id')::uuid p, x from t, jsonb_array_elements(t.j->'extras') x),
  q as (select y.id, y.name, coalesce(r.cobrar_cent, 0) cobrar, coalesce(r.lineas, '[]'::jsonb) lineas, coalesce((select jsonb_agg(g.x) from g where g.p = y.id), '[]'::jsonb) gc, coalesce((select jsonb_agg(ex.x) from ex where ex.p = y.id), '[]'::jsonb) extras,
               coalesce((select sum((g.x->>'cent')::bigint) from g where g.p = y.id and g.x->>'tipo' <> 'cuota'), 0) s, coalesce((select sum((ex.x->>'cent')::bigint) from ex where ex.p = y.id), 0) t,
               (select sum((g.x->>'cent')::bigint) from g where g.p = y.id and g.x->>'tipo' = 'cuota') gcc
          from public.party y left join public.conta_recibo r on r.party_id = y.id and r.company_id = e and r.mes = '2027-01'
         where y.account_id = (select account_id from public.company where id = e) and not exists (select 1 from t, jsonb_array_elements(t.j->'fuera') f where (f->>'party_id')::uuid = y.id))
  select jsonb_agg(jsonb_build_object('party_id', id, 'cliente', name, 'cobrar_cent', cobrar, 'gc_cent', gcc, 'pausada', false, 'lineas', lineas, 'gc', gc, 'extras', extras, 'sueltos_cent', s, 'extras_cent', t, 'total_cent', cobrar + s + t) order by name) from q where cobrar + s + t > 0
$$;
create or replace function pg_temp.total(c jsonb) returns bigint language sql as $$ select sum((x->>'total_cent')::bigint)::bigint from jsonb_array_elements(c) x $$;
create or replace function pg_temp.aprobar(c jsonb) returns jsonb language sql as $$
  select public._conta_cuota_aprobar('c4a40000-0000-4000-8000-000000000002', '2027-01', 'c4a40000-0000-4000-8000-0000000000a1', 'Administradora CUO4', jsonb_array_length(c), pg_temp.total(c), c, '[]')
$$;
create or replace function pg_temp.falla(c jsonb, parecido text, paso text) returns void language plpgsql as $$
declare m text;
begin
  begin perform pg_temp.aprobar(c); exception when others then m := sqlerrm; end;
  if m is null then raise exception 'PRUEBA CUO4 · %: aprobó.', paso; end if;
  if m not like parecido then raise exception 'PRUEBA CUO4 · %: %', paso, m; end if;
end $$;

-- 1 · La vara: cargo a cargo.
do $$
declare v text;
begin
  select string_agg(o_gc_id || '=' || o_tipo || ':' || o_cent || ':' || right(o_party::text, 1), ' ' order by o_gc_id) into v from public._conta_gc_del_mes((select e from _n), '2027-01');
  if v is distinct from 'PM3A3=atrasado:2500:3 PM4S1=suelto:4840:1 PM4S4=suelto:5300:4 SB1=cuota:12100:1 SB2A=cuota:3025:2 SB2B=cuota:3025:2 SB3=cuota:30000:3 SB5=cuota:2420:5' then raise exception 'PRUEBA CUO4 · 1: %', v; end if;
  -- El cargo de la suscripción ya creado (la lectura llegó entre medias) no se cuenta dos veces.
  insert into public.conta_gc_cobro (company_id, gc_id, account_id, mandato_gc_id, suscripcion_gc_id, estado, fecha, importe) select e, 'PM4B1', 'c4a40000-0000-4000-8000-000000000001', 'MDCUC41', 'SB1', 'pending_submission', date '2027-01-04', 121.00 from _n;
  if (select count(*) from public._conta_gc_del_mes((select e from _n), '2027-01') where o_party = 'c4a40000-0000-4000-8000-0000000000b1') <> 2 then raise exception 'PRUEBA CUO4 · 1b: la cuota de Alfa sale dos veces.'; end if;
end $$;

-- 2 · Sin la exigencia y sin aprobadores, todo sigue igual; con ella, sin nadie que apruebe, no se numera nada ni se factura.
do $$
declare e uuid := (select n.e from _n n); j jsonb; m text;
begin
  if exists (select 1 from public._conta_cuota_frenan(e, '2027-01')) or public._conta_cobro_factura_porque(e, 'PM4B1') is not null then raise exception 'PRUEBA CUO4 · 2: frena sin la exigencia.'; end if;
  insert into public.conta_cobro_exige_aprobacion (company_id, account_id, desde_mes) values (e, 'c4a40000-0000-4000-8000-000000000001', '2027-01');
  j := public.conta_notas_emitir(e, '2027-01', 'Prueba', array['c4a40000-0000-4000-8000-0000000000c1'::uuid], 12100);
  if (j->>'n')::int <> 0 then raise exception 'PRUEBA CUO4 · 2b: numera sin aprobar: %', j; end if;
  if (select count(distinct o_party) from public._conta_cuota_frenan(e, '2027-01')) <> 4 then raise exception 'PRUEBA CUO4 · 2c.'; end if;
  m := public._conta_cobro_factura_porque(e, 'PM4B1');
  if m is distinct from 'el cobro de enero de 2027 no está aprobado' then raise exception 'PRUEBA CUO4 · 2d: %', m; end if;
  if public._conta_cobro_factura_porque(e, 'PM400') is not null then raise exception 'PRUEBA CUO4 · 2e: bloquea diciembre.'; end if;
  if public._conta_cobro_factura_porque(e, 'mov:x') is not null or public._conta_cobro_factura_porque(e, 'tpv:x') is not null then raise exception 'PRUEBA CUO4 · 2f: bloquea un pago por banco o tarjeta.'; end if;
  if public._conta_extra_sin_aprobar('c4a40000-0000-4000-8000-0000000000d1') not like '%no está aprobado%' then raise exception 'PRUEBA CUO4 · 2g.'; end if;
  begin perform public.conta_extra_nota_emitir('c4a40000-0000-4000-8000-0000000000e1', 12100); m := null; exception when sqlstate '22023' then m := sqlerrm; end;
  if m is distinct from 'El cobro de enero de 2027 no está aprobado. No se emite.' then raise exception 'PRUEBA CUO4 · 2h (emitir el extra aparte): %', m; end if;
  insert into public.conta_cobro_aprobador (company_id, account_id, user_id) values (e, 'c4a40000-0000-4000-8000-000000000001', (select adm from _n));
end $$;

-- 3 · No se aprueba si falta algo, si sobra algo o si no cuadra un céntimo.
do $$
declare e uuid := (select n.e from _n n); c jsonb;
begin
  insert into public.conta_cobro_fuera_mes (account_id, company_id, party_id, mes, motivo) values ('c4a40000-0000-4000-8000-000000000001', e, 'c4a40000-0000-4000-8000-0000000000b5', '2027-01', 'Se va en enero');
  c := pg_temp.cl(e);  -- Alfa, Beta, Delta, Gamma
  if jsonb_array_length(c) <> 4 or pg_temp.total(c) <> 12100 + 4840 + 6050 + 12100 + 5300 + 30000 + 2500 then raise exception 'PRUEBA CUO4 · 3: % %', jsonb_array_length(c), pg_temp.total(c); end if;
  perform pg_temp.falla((select jsonb_agg(x - 'gc') from jsonb_array_elements(c) x), '%falta el detalle de todo%', '3a (servidor de antes)');
  perform pg_temp.falla(c - 2, '%GoCardless cobra 53,00 € a Delta Inventada SL y no está en lo que se aprueba%', '3b (falta un suelto)');
  perform pg_temp.falla(jsonb_set(jsonb_set(jsonb_set(c, '{0,gc}', (select jsonb_agg(case when g->>'gc_id' = 'PM4S1' then jsonb_set(g, '{cent}', '4839') else g end) from jsonb_array_elements(c->0->'gc') g)), '{0,sueltos_cent}', '4839'), '{0,total_cent}', '16939'),
    '%Alfa Inventada SL: GoCardless cobra 48,40 € y se aprobaría 48,39 €%', '3c (un céntimo en un suelto)');
  perform pg_temp.falla(jsonb_set(c, '{0,total_cent}', '16941'), '%lo que suma no es lo que se cobra a: Alfa Inventada SL%', '3d (el total no suma)');
  perform pg_temp.falla(jsonb_set(jsonb_set(jsonb_set(c, '{0,cobrar_cent}', '12101'), '{0,gc_cent}', '12101'), '{0,total_cent}', '16941'), '%lo que suma no es%', '3e (la cuota no es la de GoCardless)');
  perform pg_temp.falla(jsonb_set(jsonb_set(jsonb_set(c, '{1,extras}', '[]'), '{1,extras_cent}', '0'), '{1,total_cent}', '6050'), '%los trabajos extra han cambiado%', '3f (falta un trabajo extra)');
  perform pg_temp.falla(c || jsonb_build_array(c->0), '%repetido%', '3g');
end $$;

-- 4 · Se aprueba todo: el total y el desglose; ya nada frena y la nota sale.
do $$
declare e uuid := (select n.e from _n n); j jsonb;
begin
  j := pg_temp.aprobar(pg_temp.cl(e));
  if j->>'frase' <> 'Aprobado el cobro de enero de 2027: 4 clientes, 4 cuotas, 3 cargos sueltos, 1 trabajo extra, 728,90 €. Solo pueden cambiarlas: Administradora CUO4.' then raise exception 'PRUEBA CUO4 · 4: %', j->>'frase'; end if;
  if j->'desglose' <> '{"cuotas":{"n":4,"cent":48150},"sueltos":{"n":3,"cent":12640},"extras":{"n":1,"cent":12100},"comparada":true}'::jsonb then raise exception 'PRUEBA CUO4 · 4b: %', j->'desglose'; end if;
  if exists (select 1 from public._conta_cuota_frenan(e, '2027-01') where o_party <> 'c4a40000-0000-4000-8000-0000000000b5') then raise exception 'PRUEBA CUO4 · 4c: %', (select string_agg(o_motivo, ';') from public._conta_cuota_frenan(e, '2027-01')); end if;
  if not exists (select 1 from public._conta_cuota_frenan(e, '2027-01') where o_party = 'c4a40000-0000-4000-8000-0000000000b5') then raise exception 'PRUEBA CUO4 · 4d: la nota del dejado fuera no frena.'; end if;
  j := public.conta_notas_emitir(e, '2027-01', 'Prueba', array['c4a40000-0000-4000-8000-0000000000c1'::uuid], 12100);
  if (j->>'n')::int <> 1 then raise exception 'PRUEBA CUO4 · 4e: %', j; end if;
  if public._conta_extra_sin_aprobar('c4a40000-0000-4000-8000-0000000000d1') is not null then raise exception 'PRUEBA CUO4 · 4f.'; end if;
  if public.conta_extra_nota_emitir('c4a40000-0000-4000-8000-0000000000e1', 12100)->>'numero' is null then raise exception 'PRUEBA CUO4 · 4h: no emite el extra aprobado.'; end if;
  update public.conta_extra_nota set estado = 'avisada', aviso_at = now() where id = 'c4a40000-0000-4000-8000-0000000000e1';
  j := public.conta_cuota_aprobacion_estado(e, '2027-01');
  if (j->>'exige')::boolean is not true or (j->'aprobacion'->'desglose'->'sueltos'->>'cent')::int <> 12640 then raise exception 'PRUEBA CUO4 · 4g: %', j; end if;
end $$;

-- 5 · Las facturas: la cuota y el suelto aprobados sí; otro importe, un cargo nuevo o un segundo cargo de la misma suscripción, no.
do $$
declare e uuid := (select n.e from _n n); m text; a uuid := 'c4a40000-0000-4000-8000-000000000001';
begin
  if public._conta_cobro_factura_porque(e, 'PM4B1') is not null or public._conta_cobro_factura_porque(e, 'PM4B1:reparto') is not null or public._conta_cobro_factura_porque(e, 'PM4S1') is not null
     or public._conta_cobro_factura_porque(e, 'PM3A3') is not null then raise exception 'PRUEBA CUO4 · 5: no deja facturar lo aprobado.'; end if;
  insert into public.conta_gc_cobro (company_id, gc_id, account_id, mandato_gc_id, suscripcion_gc_id, estado, fecha, importe) values
    (e, 'PM4B2', a, 'MDCUC42', 'SB2A', 'confirmed', date '2027-01-04', 30.26), (e, 'PM4N1', a, 'MDCUC44', null, 'confirmed', date '2027-01-10', 7.00), (e, 'PM4C1', a, 'MDCUC41', 'SB1', 'confirmed', date '2027-01-20', 121.00);
  m := public._conta_cobro_factura_porque(e, 'PM4B2'); if m not like 'GoCardless cobró 30,26 € el 04/01 y no está en lo aprobado%' then raise exception 'PRUEBA CUO4 · 5b: %', m; end if;
  m := public._conta_cobro_factura_porque(e, 'PM4N1'); if m not like 'GoCardless cobró 7,00 €%' then raise exception 'PRUEBA CUO4 · 5c: %', m; end if;
  -- De los dos cargos de la suscripción de Alfa en enero, solo uno está aprobado (el último es la cuota).
  if (public._conta_cobro_factura_porque(e, 'PM4B1') is null) = (public._conta_cobro_factura_porque(e, 'PM4C1') is null) then raise exception 'PRUEBA CUO4 · 5d: dos cuotas de la misma suscripción.'; end if;
  -- El disparador: atar una factura a un cobro sin aprobar, no (salta antes de mirar la factura); el de banco pasa y lo para la clave ajena.
  begin insert into public.conta_gc_cobro_factura (company_id, account_id, gc_id, invoice_id) values (e, a, 'PM4N1', gen_random_uuid()); m := null; exception when sqlstate '23514' then m := sqlerrm; end;
  if m is null or m not like 'No se factura: GoCardless cobró 7,00 €%' then raise exception 'PRUEBA CUO4 · 5e: %', m; end if;
  begin insert into public.conta_gc_cobro_factura (company_id, account_id, gc_id, invoice_id) values (e, a, 'mov:prueba', gen_random_uuid()); m := 'pasó'; exception when sqlstate '23514' then m := 'cuo4'; when others then m := 'pasó'; end;
  if m <> 'pasó' then raise exception 'PRUEBA CUO4 · 5f: frena un pago por banco.'; end if;
  -- El que cobra Sumied con su nota: el importe y los conceptos aprobados.
  insert into public.conta_gc_cobro (company_id, gc_id, account_id, mandato_gc_id, estado, fecha, importe) values (e, 'PM4R3', a, 'MDCUC43', 'confirmed', date '2027-01-15', 300.00);
  update public.conta_recibo set gc_cobro_id = 'PM4R3' where id = 'c4a40000-0000-4000-8000-0000000000c3';
  if public._conta_cobro_factura_porque(e, 'PM4R3') is not null then raise exception 'PRUEBA CUO4 · 5g: %', public._conta_cobro_factura_porque(e, 'PM4R3'); end if;
  update public.conta_gc_cobro set importe = 300.01 where gc_id = 'PM4R3' and company_id = e;
  if public._conta_cobro_factura_porque(e, 'PM4R3') not like 'el cargo es de 300,01 € y su nota de 300,00 €' then raise exception 'PRUEBA CUO4 · 5h.'; end if;
  -- El de una cuota de enero que GoCardless vuelve a pasar en febrero: lo aprobó enero.
  update public.conta_gc_cobro set fecha = date '2027-02-08', importe = 30.25 where gc_id = 'PM4B2' and company_id = e;
  if public._conta_cobro_factura_porque(e, 'PM4B2') is not null then raise exception 'PRUEBA CUO4 · 5i: %', public._conta_cobro_factura_porque(e, 'PM4B2'); end if;
  delete from public.conta_gc_cobro where company_id = e and gc_id in ('PM4B2', 'PM4C1', 'PM4R3');
  update public.conta_recibo set gc_cobro_id = null where id = 'c4a40000-0000-4000-8000-0000000000c3';
end $$;

-- 6 · QBO: la comprobación antes de emitir lo dice cliente a cliente (con la persona). Con diciembre, que hoy se puede emitir: se exige un momento.
do $$
declare e uuid := (select n.e from _n n); j jsonb;
begin
  update public.conta_cobro_exige_aprobacion set desde_mes = '2026-12' where company_id = e;
  perform pg_temp.como('c4a40000-0000-4000-8000-0000000000a1');
  j := public.conta_qbo_comprobar(e, '2026-12', '1', jsonb_build_array(jsonb_build_object('cliente', 7, 'cobros', jsonb_build_array('PM400'))));
  perform pg_temp.como(null);
  update public.conta_cobro_exige_aprobacion set desde_mes = '2027-01' where company_id = e;
  if jsonb_array_length(j->'fallos') = 0 and j->>'lote' is not null then raise notice 'PRUEBA CUO4 · 6: hoy no se puede emitir ese mes (%), no se llega a mirar.', j->>'lote';
  elsif j->'fallos'->0->>'porque' <> 'No se factura: el cobro de diciembre de 2026 no está aprobado.' then raise exception 'PRUEBA CUO4 · 6: %', j; end if;
end $$;

-- 7 · Algo cambia después: frena SOLO su cliente, y volver a aprobar lo libera.
do $$
declare e uuid := (select n.e from _n n); f text; j jsonb;
begin
  -- El suelto nuevo de Delta (PM4N1, 7,00 €), otro importe en Gamma y un extra nuevo en la nota de Beta.
  update public.conta_gc_suscripcion set proximo_cobro_importe = 300.01 where company_id = e and gc_id = 'SB3';
  insert into public.conta_cargo_extra (id, account_id, company_id, party_id, mes, concepto, base_cent, iva_pct, iva_cent, retencion_pct, retencion_cent, total_cent, plazo, plazos, forma, medio, estado_aprobacion)
    values ('c4a40000-0000-4000-8000-0000000000d2', 'c4a40000-0000-4000-8000-000000000001', e, 'c4a40000-0000-4000-8000-0000000000b2', '2027-01', 'Extra con la cuota', 500, 0, 0, 0, 0, 500, 1, 1, 'cuota', 'domiciliacion', 'no_hace_falta');
  update public.conta_recibo set lineas = lineas where id = 'c4a40000-0000-4000-8000-0000000000c2';  -- la nota lo recoge (disparador de TE1)
  select string_agg(right(o_party::text, 1) || ': ' || o_motivo, ' | ' order by o_party, o_motivo) into f from public._conta_cuota_frenan(e, '2027-01') where o_party <> 'c4a40000-0000-4000-8000-0000000000b5';
  if f is distinct from '2: sus trabajos extra no son los aprobados: hay que volver a aprobar | 3: GoCardless le cobra 300,01 € y se aprobó 300,00 €: hay que volver a aprobar | 4: GoCardless le cobra además un cargo suelto de 7,00 € sin aprobar: hay que volver a aprobar' then raise exception 'PRUEBA CUO4 · 7: %', f; end if;
  if public._conta_extra_sin_aprobar('c4a40000-0000-4000-8000-0000000000d1') not like 'Este cliente no cuadra%' then raise exception 'PRUEBA CUO4 · 7b.'; end if;
  if public.conta_extra_nota_candado('c4a40000-0000-4000-8000-0000000000e1', 12100, (select cargo_el from public.conta_extra_nota where id = 'c4a40000-0000-4000-8000-0000000000e1'), true)->>'motivo' not like 'Este cliente no cuadra%' then raise exception 'PRUEBA CUO4 · 7e: el cargo del extra sale con el cliente sin cuadrar.'; end if;
  update public.conta_gc_suscripcion set proximo_cobro_importe = 300.00 where company_id = e and gc_id = 'SB3';
  update public.conta_cargo_extra set anulado_at = now(), anulado_motivo = 'Prueba' where id = 'c4a40000-0000-4000-8000-0000000000d2';
  update public.conta_recibo set lineas = (select jsonb_agg(l) from jsonb_array_elements(lineas) l where not (l ? 'extraId')), cobrar_cent = 6050, total_cent = 6050 where id = 'c4a40000-0000-4000-8000-0000000000c2';
  j := pg_temp.aprobar(pg_temp.cl(e));
  if exists (select 1 from public._conta_cuota_frenan(e, '2027-01') where o_party <> 'c4a40000-0000-4000-8000-0000000000b5') or public._conta_cobro_factura_porque(e, 'PM4N1') is not null then raise exception 'PRUEBA CUO4 · 7c: %', j; end if;
  if public.conta_extra_nota_candado('c4a40000-0000-4000-8000-0000000000e1', 12100, (select cargo_el from public.conta_extra_nota where id = 'c4a40000-0000-4000-8000-0000000000e1'), true)->>'motivo' not like 'El aviso que recibió%' then raise exception 'PRUEBA CUO4 · 7f: el candado del extra aprobado no sigue con lo de siempre.'; end if;
  -- Dejado fuera después de aprobar (en una empresa de factura sola, la frase lo dice): su cobro no se factura hasta volver a incluirlo.
  insert into public.conta_qbo_solo (company_id, account_id) values (e, 'c4a40000-0000-4000-8000-000000000001') on conflict do nothing;
  perform pg_temp.como('c4a40000-0000-4000-8000-0000000000a1');
  j := public.conta_previsto_dejar_fuera(e, '2027-01', 'c4a40000-0000-4000-8000-0000000000b4', 'Prueba');
  perform pg_temp.como(null);
  if j->>'frase' not like '%vuelve a incluirlo y aprueba.%' then raise exception 'PRUEBA CUO4 · 7g: %', j; end if;
  if public._conta_cobro_factura_porque(e, 'PM4N1') not like 'el cliente está dejado fuera%' then raise exception 'PRUEBA CUO4 · 7d.'; end if;
end $$;

-- 8 · La vigilancia de una empresa que solo está aquí (QBO): su ventana, el total de todo y sin avisar de un suelto aprobado.
do $$
declare e uuid := (select n.e from _n n); j jsonb; t text; c jsonb;
begin
  delete from public.conta_cobro_fuera_mes where company_id = e and party_id = 'c4a40000-0000-4000-8000-0000000000b4';
  c := pg_temp.cl(e);
  if (public.conta_cuotas_vigilar_guardar(e, '2027-01', date '2026-12-23', c, '[]', false) ->> 'hace')::boolean then raise exception 'PRUEBA CUO4 · 8: vigila sin ventana.'; end if;
  update public.conta_cobro_exige_aprobacion set vigila_mes = '2027-01', vigila_desde = date '2026-12-22', vigila_hasta = date '2027-01-11' where company_id = e;
  j := public.conta_cuotas_vigilar_guardar(e, '2027-01', date '2026-12-23', c, '[]', false);
  select message into t from public.system_alert_queue where debounce_kind = 'cuotas_vigilar-' || e || '-2026-12-23';
  if not (j->>'hace')::boolean or t not like '%Todo lo que se cobra: 735,90 € (cuotas 481,50 €, cargos sueltos 133,40 €, trabajos extra 121,00 €)%' then raise exception 'PRUEBA CUO4 · 8b: % %', j, t; end if;
  -- El cron la despierta en su ventana y no fuera de ella (en local no hay Vault ni pg_net: que lo intente ya dice que la ha encontrado).
  if (public.conta_cobro_exige_vigilar_despertar(date '2027-03-01')->>'empresas')::int <> 0 then raise exception 'PRUEBA CUO4 · 8d: despierta fuera de la ventana.'; end if;
  begin
    if (public.conta_cobro_exige_vigilar_despertar(date '2027-01-10')->>'empresas')::int < 1 then raise exception 'PRUEBA CUO4 · 8e: no despierta en la ventana.'; end if;
  exception when others then if sqlerrm like 'PRUEBA CUO4%' or sqlerrm !~* 'cron_secret|vault|net\.|http_post|_project_url' then raise; end if; end;
  if t like '%creado fuera de Sumied%' then raise exception 'PRUEBA CUO4 · 8c: avisa de un suelto aprobado: %', t; end if;
end $$;

-- 8b · Lo que pasa a mitad de mes (cada caso se deshace al acabar).
do $$
declare e uuid := (select n.e from _n n); a uuid := 'c4a40000-0000-4000-8000-000000000001'; c jsonb; j jsonb; v text; m text;
begin
  -- Un cargo de diciembre (su id es anterior al de los cargos de aquel mes) que se vuelve a pasar el 5/01 es atrasado, no la cuota.
  begin
    insert into public.conta_gc_cobro (company_id, gc_id, account_id, mandato_gc_id, suscripcion_gc_id, estado, fecha, importe) values
      (e, 'PM3V1', a, 'MDCUC42', 'SB2A', 'paid_out', date '2026-11-04', 30.25), (e, 'PM3V2', a, 'MDCUC42', 'SB2A', 'pending_submission', date '2027-01-05', 30.25);
    select string_agg(o_gc_id || '=' || o_tipo, ' ' order by o_gc_id) into v from public._conta_gc_del_mes(e, '2027-01') where o_party = 'c4a40000-0000-4000-8000-0000000000b2';
    if v is distinct from 'PM3V2=atrasado SB2A=cuota SB2B=cuota' then raise exception 'PRUEBA CUO4 · 11a: %', v; end if;
    -- Con el cargo de enero ya creado, el atrasado de diciembre (que no se exigía) se puede facturar; el de enero, con su aprobación.
    update public.conta_gc_suscripcion set proximo_cobro_fecha = date '2027-02-04' where company_id = e and gc_id = 'SB2A';
    insert into public.conta_gc_cobro (company_id, gc_id, account_id, mandato_gc_id, suscripcion_gc_id, estado, fecha, importe) values (e, 'PM5V3', a, 'MDCUC42', 'SB2A', 'confirmed', date '2027-01-04', 30.25);
    if public._conta_cobro_factura_porque(e, 'PM3V2') is not null or public._conta_cobro_factura_porque(e, 'PM5V3') is not null then raise exception 'PRUEBA CUO4 · 11b: % / %', public._conta_cobro_factura_porque(e, 'PM3V2'), public._conta_cobro_factura_porque(e, 'PM5V3'); end if;
    -- Con el cargo del mes ya creado y la suscripción sin releer (aún dice 4/01), la cuota se cuenta una vez, aunque no haya cargo en diciembre.
    update public.conta_gc_suscripcion set proximo_cobro_fecha = date '2027-01-04' where company_id = e and gc_id = 'SB2A';
    delete from public.conta_gc_cobro where company_id = e and gc_id = 'PM3V2';
    if (select count(*) from public._conta_gc_del_mes(e, '2027-01') where o_party = 'c4a40000-0000-4000-8000-0000000000b2') <> 2 then raise exception 'PRUEBA CUO4 · 11o: la cuota recién cargada sale dos veces.'; end if;
    raise exception 'deshacer';
  exception when others then if sqlerrm <> 'deshacer' then raise; end if; end;
  -- Ya cobrado con la nota de Sumied, la suscripción reanudada antes de tiempo le cobraría otra vez: frena y no se factura el segundo cargo. Y el mismo
  -- cargo en dos fichas no se aprueba.
  begin
    insert into public.conta_gc_cobro (company_id, gc_id, account_id, mandato_gc_id, suscripcion_gc_id, estado, fecha, importe) values
      (e, 'PM5R3', a, 'MDCUC43', null, 'confirmed', date '2027-01-04', 300.00), (e, 'PM5T3', a, 'MDCUC43', 'SB3', 'confirmed', date '2027-01-15', 300.00);
    update public.conta_recibo set gc_cobro_id = 'PM5R3' where id = 'c4a40000-0000-4000-8000-0000000000c3';
    select string_agg(o_motivo, ' | ') into v from public._conta_cuota_frenan(e, '2027-01') where o_party = 'c4a40000-0000-4000-8000-0000000000b3';
    if v is distinct from 'ya se le cobró con su nota y GoCardless le cobra otra vez 300,00 € por su suscripción: hay que quitar uno de los dos' then raise exception 'PRUEBA CUO4 · 11p: %', v; end if;
    if public._conta_cobro_factura_porque(e, 'PM5R3') is not null or coalesce(public._conta_cobro_factura_porque(e, 'PM5T3'), '') not like 'a este cliente ya se le cobró%' then raise exception 'PRUEBA CUO4 · 11q: % / %', public._conta_cobro_factura_porque(e, 'PM5R3'), public._conta_cobro_factura_porque(e, 'PM5T3'); end if;
    -- Si la nota se unió al cargo de la propia suscripción, no hay dos cobros.
    delete from public.conta_gc_cobro where company_id = e and gc_id = 'PM5R3';
    update public.conta_recibo set gc_cobro_id = 'PM5T3' where id = 'c4a40000-0000-4000-8000-0000000000c3';
    if exists (select 1 from public._conta_cuota_frenan(e, '2027-01') where o_party = 'c4a40000-0000-4000-8000-0000000000b3') or public._conta_cobro_factura_porque(e, 'PM5T3') is not null then raise exception 'PRUEBA CUO4 · 11r.'; end if;
    c := pg_temp.cl(e);
    perform pg_temp.falla(jsonb_set(c, '{1,gc,0,gc_id}', '"SB1"'), '%el mismo cargo de GoCardless está dos veces%', '11s');
    raise exception 'deshacer';
  exception when others then if sqlerrm <> 'deshacer' then raise; end if; end;
  -- Alfa ya cargado (PM4B1) y se va: sin suscripción ni cuota. No frena y se vuelve a aprobar conservando lo suyo; a otro sin cargar, no se le conserva nada.
  begin
    c := pg_temp.cl(e);
    if (select string_agg(right(o_party::text, 1), '' order by o_party) from public._conta_cobro_cerrados(e, '2027-01')) is distinct from '1' then raise exception 'PRUEBA CUO4 · 11c: cerrados.'; end if;
    update public.conta_gc_suscripcion set estado = 'cancelled', proximo_cobro_fecha = null where company_id = e and gc_id in ('SB1', 'SB2A');
    update public.conta_gc_cobro set fecha = date '2027-02-03' where company_id = e and gc_id = 'PM4B1';  -- GoCardless lo pasa a febrero
    select string_agg(right(o_party::text, 1) || ': ' || o_motivo, ' | ') into v from public._conta_cuota_frenan(e, '2027-01') where o_party <> 'c4a40000-0000-4000-8000-0000000000b5';
    if v is distinct from '2: GoCardless ya no le cobra 30,25 € que se aprobaron: hay que volver a aprobar' then raise exception 'PRUEBA CUO4 · 11d: %', v; end if;
    -- En QBO, al cliente que no cuadra no se le factura ninguno de sus cargos; a los demás, sí.
    if not exists (select 1 from public._conta_cobros_frenados(e, '2027-01') where o_id = 'SB2B') or exists (select 1 from public._conta_cobros_frenados(e, '2027-01') where o_id in ('SB1', 'SB3', 'PM4S1')) then raise exception 'PRUEBA CUO4 · 11e.'; end if;
    perform pg_temp.falla(c, '%30,25 € de Beta Inventada SL ya no están en GoCardless%', '11f');
    c := (select jsonb_agg(case when x->>'cliente' like 'Beta%' then x || jsonb_build_object('gc', (select jsonb_agg(g) from jsonb_array_elements(x->'gc') g where g->>'gc_id' <> 'SB2A'), 'cobrar_cent', 3025, 'gc_cent', 3025, 'total_cent', 15125)
                                when x->>'cliente' like 'Alfa%' then x || '{"gc_cent": null, "pausada": true}'::jsonb else x end) from jsonb_array_elements(c) x);
    j := pg_temp.aprobar(c);
    if (j->>'n_cuotas')::int <> 3 then raise exception 'PRUEBA CUO4 · 11g: %', j; end if;
    -- Lo conservado es lo aprobado: con otro importe, no.
    c := (select jsonb_agg(case when x->>'cliente' like 'Alfa%' then x || jsonb_build_object('cobrar_cent', 12000, 'total_cent', 12000 + (x->>'sueltos_cent')::bigint) else x end) from jsonb_array_elements(c) x);
    perform pg_temp.falla(c, '%lo que suma no es lo que se cobra a: Alfa%', '11h');
    raise exception 'deshacer';
  exception when others then if sqlerrm <> 'deshacer' then raise; end if; end;
  -- Tras la pausa (aunque GoCardless no contestara, y con una reanudación fallida): a los pausados no se les compara; a quien aún cobra GoCardless, sí.
  begin
    c := pg_temp.cl(e);
    update public.conta_gc_suscripcion set estado = 'paused', proximo_cobro_fecha = null where company_id = e and gc_id = 'SB3';
    insert into public.conta_cobro_pausa (lote, company_id, account_id, entorno, accion, estado, gc_suscripcion_id, gc_cliente_id, importe_cent, proximo_antes, creado_at) values
      (gen_random_uuid(), e, a, 'pruebas', 'pausar', 'sin_respuesta', 'SB3', 'CUC43', 30000, date '2027-01-15', now() - interval '2 hours'),
      (gen_random_uuid(), e, a, 'pruebas', 'reanudar', 'fallo', 'SB3', 'CUC43', 30000, null, now() - interval '1 hour');
    if not public._conta_cobro_pausada(e) or public._conta_cobro_se_compara(e) or (select o_pausada from public._conta_gc_del_mes(e, '2027-01') where o_gc_id = 'SB3') is not true then raise exception 'PRUEBA CUO4 · 11i.'; end if;
    perform pg_temp.falla((select jsonb_agg(case when x->>'cliente' like 'Beta%' then x || jsonb_build_object('cobrar_cent', 6051, 'pausada', true, 'total_cent', (x->>'total_cent')::bigint + 1) else x end) from jsonb_array_elements(c) x), '%lo que suma no es lo que se cobra a: Beta%', '11j');
    perform pg_temp.aprobar((select jsonb_agg(case when x->>'cliente' like 'Gamma%' then x || '{"cobrar_cent": 29000, "total_cent": 31500, "pausada": true}'::jsonb else x end) from jsonb_array_elements(c) x));
    raise exception 'deshacer';
  exception when others then if sqlerrm <> 'deshacer' then raise; end if; end;
  -- Un extra aparte cuyo cargo cae en febrero se aprueba en febrero; un suelto aprobado que se vuelve a pasar meses después se factura.
  begin
    update public.conta_extra_nota set cargo_el = date '2027-02-02' where id = 'c4a40000-0000-4000-8000-0000000000e1';
    if exists (select 1 from public._conta_cobro_extras_del_mes(e, '2027-01')) or not exists (select 1 from public._conta_cobro_extras_del_mes(e, '2027-02')) then raise exception 'PRUEBA CUO4 · 11k.'; end if;
    m := public._conta_extra_sin_aprobar('c4a40000-0000-4000-8000-0000000000d1');
    if m is distinct from 'El cobro de febrero de 2027 no está aprobado' then raise exception 'PRUEBA CUO4 · 11l: %', m; end if;
    update public.conta_gc_cobro set fecha = date '2027-04-05' where company_id = e and gc_id = 'PM4S1';
    if public._conta_cobro_factura_porque(e, 'PM4S1') is not null then raise exception 'PRUEBA CUO4 · 11m: %', public._conta_cobro_factura_porque(e, 'PM4S1'); end if;
    raise exception 'deshacer';
  exception when others then if sqlerrm <> 'deshacer' then raise; end if; end;
  -- El dejado fuera no cuenta como «ya no coincide» en la pantalla (su nota sigue sin salir).
  j := public.conta_cuota_aprobacion_estado(e, '2027-01');
  if (j->>'frenan')::int <> 0 or j->'estados' ? 'c4a40000-0000-4000-8000-0000000000b5' then raise exception 'PRUEBA CUO4 · 11n: %', j; end if;
end $$;

-- 9 · Permisos: ni una persona ni un anónimo llaman a lo del servidor.
do $$
declare f text;
begin
  foreach f in array array['public._conta_gc_del_mes(uuid,text)', 'public._conta_gc_tope_anterior(uuid,text)', 'public.conta_cobro_todo_del_mes(uuid,text)', 'public._conta_cobro_factura_porque(uuid,text)', 'public._conta_extra_sin_aprobar(uuid)', 'public._conta_cobro_cerrados(uuid,text)', 'public._conta_cobros_frenados(uuid,text)', 'public._conta_extra_mes_cobro(uuid)', 'public._conta_cuota_aprobar(uuid,text,uuid,text,integer,bigint,jsonb,jsonb)'] loop
    if has_function_privilege('authenticated', f, 'execute') or has_function_privilege('anon', f, 'execute') then raise exception 'PRUEBA CUO4 · 9: %', f; end if;
  end loop;
  if has_table_privilege('authenticated', 'public.conta_cobro_exige_aprobacion', 'insert') then raise exception 'PRUEBA CUO4 · 9b.'; end if;
end $$;

-- 10 · La vuelta atrás: con un cobro aprobado con todo se niega; sin él, repone CUO2 y CUO3 y no deja nada.
do $$ begin
  if not exists (select 1 from public.conta_cuota_aprobacion where desglose is not null and estado = 'vigente') then raise exception 'PRUEBA CUO4 · 10: falta la aprobación de la prueba.'; end if;
end $$;
delete from public.conta_cuota_aprobacion where company_id = 'c4a40000-0000-4000-8000-000000000002';
\i supabase/vuelta-atras/20261221T2300_8zwoxw_cuo4_aprobar_todo.down.sql
do $$ begin
  if to_regprocedure('public._conta_gc_del_mes(uuid,text)') is not null or to_regclass('public.conta_cobro_exige_aprobacion') is not null then raise exception 'PRUEBA CUO4 · 10b: queda algo.'; end if;
  if position('desglose' in (select prosrc from pg_proc where oid = 'public._conta_cuota_aprobar(uuid,text,uuid,text,integer,bigint,jsonb,jsonb)'::regprocedure)) > 0 then raise exception 'PRUEBA CUO4 · 10c: no repuso CUO2.'; end if;
end $$;
select 'PRUEBA CUO4: todo en verde' as resultado;
rollback;
