-- supabase/staging/sql/20261201_r23u_sin_decision_de_persona_prueba.sql
--
-- SOLO STAGING. Prueba de la 0612 del R23u (las marcas «Revisada al decidir» sin decisión de una persona) y de su vuelta atrás
-- exacta. Todo en una transacción con ROLLBACK: staging no cambia. Como la 0612 solo actúa en la empresa de QBO, crea dentro de
-- la transacción una empresa con ese id en la cuenta A, con todo INVENTADO (T11), en noviembre de 2026, serie 1:
--   · 9725: su marca dice «unir su GoCardless a la ficha», pero la ficha la firmó la sincronización («GoCardless») y su atado,
--     una tanda sin persona («K14f · …») → queda sin revisar;
--   · 9001: la misma marca, pero la ficha se ató el 30/11 por una persona («QBO vía Julio (30/11, R23n)») → queda revisada
--     al decidir por eso;
--   · 9536: «Está bien» de antes y después un cobro del banco decidido por una persona → no se toca.
-- Y la vuelta atrás deja conta_factura_revision exactamente como estaba (la huella de todas sus filas).
-- sin usuario: la 0612 es una migración de datos que corre como el dueño de la base (no la llama ninguna pantalla); su regla
-- (_conta_factura_decidida) la prueba como usuario 20261201_r23u_serie3_y_revision_prueba.sql.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA R23u · 0612: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if exists (select 1 from public.company where id = '58e574ec-012a-4483-9f5b-3501cc023ba4') then
    raise exception 'PRUEBA R23u · 0612: esta base tiene la empresa de QBO. No se toca nada.';
  end if;
  if to_regprocedure('public._conta_es_automatico(text)') is null then raise exception 'PRUEBA R23u · 0612: falta la 20261201T0610 delante.'; end if;
end $$;
set local statement_timeout = '120s';
create temp table _r23u_huella (antes text) on commit drop;

do $$
declare
  v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4'; v_p uuid; n int;
begin
  insert into public.company (id, account_id, legal_name, trade_name, tax_id) values (e, v_acc, 'Prueba R23u 0612, S.L.', 'Prueba R23u 0612', 'B00000612');
  for n in select unnest(array[9725, 9001, 9536]) loop
    insert into public.party (account_id, name) values (v_acc, 'Cliente R23u ' || n) returning id into v_p;
    alter table public.conta_cobro_cliente disable trigger conta_r23r_revisada_al_decidir;
    insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente, gc_casado_por, updated_at, updated_by_name)
    values (e, v_p, v_acc, n, case when n in (9725, 9001) then 'persona' end, '2026-12-01T00:00:00Z', 'GoCardless');
    alter table public.conta_cobro_cliente enable trigger conta_r23r_revisada_al_decidir;
    alter table public.conta_cegid_atado disable trigger conta_r23r_revisada_al_decidir;
    if n = 9725 then insert into public.conta_cegid_atado (company_id, account_id, party_id, codigo, como, quien, at) values (e, v_acc, v_p, n, 'a_mano', 'K14f · códigos de Cegid de prueba', '2026-11-27T07:53:28Z'); end if;
    if n = 9001 then insert into public.conta_cegid_atado (company_id, account_id, party_id, codigo, como, quien, at) values (e, v_acc, v_p, n, 'a_mano', 'QBO vía Julio (30/11, R23n)', '2026-11-30T17:21:48Z'); end if;
    alter table public.conta_cegid_atado enable trigger conta_r23r_revisada_al_decidir;
  end loop;
  alter table public.conta_cegid_incidencia disable trigger conta_r23r_revisada_al_decidir;
  insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, concepto, serie, texto, base, total, estado, mandada_at, mandada_por, parte, origen_clave) values
    (e, v_acc, 'PM0R23U0612000000000000725', '2026-11', 9725, '00001', '1', 'GESTORIA MENSUAL', 60, 72.6, 'mandada', '2026-11-30T18:00:00Z', 'prueba@example.invalid', null, null),
    (e, v_acc, 'PM0R23U0612000000000001001', '2026-11', 9001, '00001', '1', 'GESTORIA MENSUAL', 10, 12.1, 'mandada', '2026-11-30T18:00:00Z', 'prueba@example.invalid', null, null),
    (e, v_acc, 'PM0R23U0612000000000000536', '2026-11', 9536, '00001', '1', 'GESTORIA MENSUAL', 60, 72.6, 'mandada', '2026-11-29T18:00:00Z', 'prueba@example.invalid', null, null),
    (e, v_acc, 'mov:00000000-0000-4000-8000-000000000536', '2026-11', 9536, '00001', '1', 'GESTORIA', 200, 242, 'mandada', '2026-11-30T18:00:00Z', 'prueba@example.invalid', 'decision', 'mov:00000000-0000-4000-8000-000000000536');
  alter table public.conta_cegid_incidencia enable trigger conta_r23r_revisada_al_decidir;
  insert into public.conta_banco_decision (company_id, account_id, clave, decision, concepto, cliente, texto, quien, at)
  values (e, v_acc, 'mov:00000000-0000-4000-8000-000000000536', 'facturar', '00001', 9536, 'Gestoría', 'QBO vía Julio (30/11, R23l)', '2026-11-30T12:10:01Z');
  -- 9536: «Está bien» de antes (72,60) y su marca al decidir de hoy (la escribe la regla, igual que la escribiría la 2345).
  insert into public.conta_factura_revision (account_id, company_id, mes, serie, cliente, total, estado, quien, at)
  values (v_acc, e, '2026-11-01', '1', 9536, 72.6, 'bien', 'Persona de Prueba', '2026-11-30T08:00:00Z');
  if not public._conta_factura_revisar_por_decision(e, '2026-11', '1', 9536) then raise exception 'PRUEBA R23u · 0612 · 0: la 9536 no queda revisada al decidir.'; end if;
  -- 9725 y 9001: la marca que dejó la sincronización de GoCardless (como la 2345 el 01/12).
  insert into public.conta_factura_revision (account_id, company_id, mes, serie, cliente, total, estado, quien, at, por_decision, decision_at) values
    (v_acc, e, '2026-11-01', '1', 9725, 72.6, 'bien', 'Julio (decisión del 01/12)', '2026-12-01T04:47:00Z', 'Revisada al decidir: unir su GoCardless a la ficha', '2026-12-01T00:00:00Z'),
    (v_acc, e, '2026-11-01', '1', 9001, 12.1, 'bien', 'Julio (decisión del 01/12)', '2026-12-01T04:47:00Z', 'Revisada al decidir: unir su GoCardless a la ficha', '2026-12-01T00:00:00Z');
  insert into _r23u_huella select md5(string_agg(to_jsonb(r)::text, '|' order by r.id)) from public.conta_factura_revision r where r.company_id = e;
end $$;

\i supabase/migrations/20261201T0612_r23u_sin_decision_de_persona.sql

do $$
declare e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4'; r public.conta_factura_revision; n int;
begin
  if exists (select 1 from public.conta_factura_revision where company_id = e and cliente = 9725 and sustituido_at is null) then
    raise exception 'PRUEBA R23u · 0612 · 1: la 9725 (sin decisión de una persona) sigue revisada.';
  end if;
  select * into r from public.conta_factura_revision where company_id = e and cliente = 9001 and sustituido_at is null;
  if r.por_decision is distinct from 'Revisada al decidir: atar la ficha al cliente 9001' or r.decision_at <> '2026-11-30T17:21:48Z' then
    raise exception 'PRUEBA R23u · 0612 · 2: la 9001 no queda revisada al decidir por su atado de una persona (%).', r.por_decision;
  end if;
  select count(*) into n from public.conta_factura_revision_r23u where id in (select id from public.conta_factura_revision where company_id = e and cliente = 9536);
  if n <> 0 then raise exception 'PRUEBA R23u · 0612 · 3: la 9536 (decisión de una persona, la misma) se ha tocado.'; end if;
  raise notice 'PRUEBA R23u · 0612: la 9725 sin revisar; la 9001 «%», del %; la 9536, como estaba.', r.por_decision, r.decision_at;
end $$;

\i supabase/vuelta-atras/20261201T0612_r23u_sin_decision_de_persona.down.sql

do $$ begin
  if (select md5(string_agg(to_jsonb(r)::text, '|' order by r.id)) from public.conta_factura_revision r where r.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4') <> (select antes from _r23u_huella)
     or to_regclass('public.conta_factura_revision_r23u') is not null then
    raise exception 'PRUEBA R23u · 0612 · 4: la vuelta atrás no deja conta_factura_revision exactamente como estaba.';
  end if;
  raise notice 'PRUEBA R23u · 0612 · 4: la vuelta atrás deja conta_factura_revision exactamente como estaba (la huella de sus filas).';
end $$;

rollback;
