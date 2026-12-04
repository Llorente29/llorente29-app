-- supabase/staging/sql/20261210_a24_tipo_de_gasto_traido_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261210T0200 y la 0210 (A24), con \i dentro de la transacción y ROLLBACK: staging no cambia.
-- Lo que cambia: public.import_run (un disparador nuevo, diferido: a24_gasto_traido_al_dar_por_buena) y lo nuevo:
-- _conta_gasto_traido_de, _conta_gasto_traido_poner, _conta_gasto_traido_al_dar_por_buena, conta_gasto_traido y
-- conta_gasto_traido_vez.
--
-- Datos inventados, en una empresa de la cuenta A. Los caminos:
--   1. Dar por buena una carga (import_run carga → dada_por_buena) pone, al confirmar, la «Subcuenta de gasto» y el tipo
--      de gasto de cada proveedor por sus facturas traídas:
--        P1, 2 facturas a la 629…           → su 629…, tipo «otros servicios»;
--        P2, 2 a la 623… y 1 a la 629…      → la 623… (la que más), tipo «profesionales», mezclada, con el reparto;
--        P3, 1 a la 602…                    → su 602…, sin tipo (602 tiene dos: no se elige);
--        P4, ya tenía «Subcuenta de gasto»  → no se toca;
--        P5, ya tenía tipo de gasto         → la subcuenta sí, el tipo se queda el suyo;
--        P6, sin facturas traídas           → nada (sigue preguntando).
--      Y la pasada queda en conta_gasto_traido_vez; el historial del plan, con el porqué.
--   2. Otra vez: no pone nada nuevo. Si una persona quita la subcuenta de P1, no se la vuelve a poner.
--   3. Nadie de fuera lo lee ni lo ejecuta (las tablas y las funciones, cerradas).
--   4. La 0210 (los datos): un proveedor nuevo con facturas traídas (P7) recibe lo suyo, con «A24 · de lo traído».
--   5. La vuelta atrás de la 0210 quita solo lo de P7; la de la 0200, lo demás puesto, y nada de lo que había (P4 y el
--      tipo de P5 se quedan); el disparador, las funciones y las tablas, fuera.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA A24: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
\i supabase/migrations/20261210T0200_a24_tipo_de_gasto_traido.sql
set local statement_timeout = '120s';
create temp table _a24 (k text primary key, v text) on commit drop;
create function pg_temp.p(k text) returns uuid language sql as $$ select v::uuid from _a24 where _a24.k = $1 $$;

-- Los datos inventados.
do $$
declare
  a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; e uuid; fy uuid; v_plan text; r uuid;
  c400 uuid; c629 uuid; c623 uuid; c602 uuid; c628 uuid; p uuid; v_ent uuid; v_c6 uuid; n int := 0; i int;
  cat_rent uuid;
begin
  select co.id into e from public.company co where co.account_id = a order by co.created_at, co.id limit 1;
  if e is null then raise exception 'PRUEBA A24: la cuenta A no tiene empresas.'; end if;
  select id into fy from public.fiscal_year where company_id = e and date '2026-06-15' between starts_on and ends_on;
  if fy is null then
    insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on) values (a, e, '2026', '2026-01-01', '2026-12-31') returning id into fy;
  end if;
  v_plan := coalesce((select plan from public.company_account where company_id = e limit 1), 'pymes');
  select id into cat_rent from public.expense_category where account_id is null and is_active and pgc_account_hint = '621' limit 1;
  if cat_rent is null or (select count(*) from public.expense_category where account_id is null and is_active and pgc_account_hint = '629') <> 1
     or (select count(*) from public.expense_category where account_id is null and is_active and pgc_account_hint = '623') <> 1
     or (select count(*) from public.expense_category where account_id is null and is_active and pgc_account_hint = '602') < 2 then
    raise exception 'PRUEBA A24: los tipos de gasto del sistema no son los de producción (621, 623 y 629 uno; 602 dos).';
  end if;
  insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source) values
    (a, e, v_plan, '40000924', '4000', 'Proveedores A24', 'own', 'manual') returning id into c400;
  insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source) values
    (a, e, v_plan, '62900924', '629', 'Reparto A24', 'own', 'manual') returning id into c629;
  insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source) values
    (a, e, v_plan, '62300924', '623', 'Abogados A24', 'own', 'manual') returning id into c623;
  insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source) values
    (a, e, v_plan, '60200924', '602', 'Envases A24', 'own', 'manual') returning id into c602;
  insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source) values
    (a, e, v_plan, '62800924', '628', 'Luz A24', 'own', 'manual') returning id into c628;
  insert into public.import_run (account_id, company_id, program, kind, status, finished_at) values (a, e, 'erp10', 'carga', 'en_prueba', now()) returning id into r;
  insert into _a24 values ('empresa', e), ('carga', r), ('c629', c629), ('c623', c623), ('c602', c602), ('c628', c628), ('rent', cat_rent), ('a', a), ('fy', fy), ('c400', c400);

  -- Los proveedores y sus facturas traídas (cuenta: la 6… de cada factura).
  for i in 1..7 loop
    insert into public.supplier (account_id, name, tax_id, is_active, created_by_name)
    values (a, 'Proveedor A24 · P' || i, null, true, 'Prueba A24') returning id into p;
    insert into _a24 values ('P' || i, p);
  end loop;
  -- P4 ya tenía su «Subcuenta de gasto» (a mano); P5, su tipo de gasto.
  insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source)
  values (a, e, c628, 'supplier', pg_temp.p('P4')::text, 'gasto', 'manual');
  update public.supplier set expense_category_id = cat_rent where id = pg_temp.p('P5');
  for p, v_c6 in select x.p, x.c from (values
      (pg_temp.p('P1'), pg_temp.p('c629')), (pg_temp.p('P1'), pg_temp.p('c629')),
      (pg_temp.p('P2'), pg_temp.p('c623')), (pg_temp.p('P2'), pg_temp.p('c623')), (pg_temp.p('P2'), pg_temp.p('c629')),
      (pg_temp.p('P3'), pg_temp.p('c602')),
      (pg_temp.p('P4'), pg_temp.p('c629')),
      (pg_temp.p('P5'), pg_temp.p('c629'))) as x(p, c) loop
    n := n + 1;
    insert into public.journal_entry (account_id, company_id, fiscal_year_id, series, entry_date, concept, source_type, status, external_program, import_run_id, created_by_name)
    values (a, e, fy, 8, date '2026-03-01' + n, 'A24 traída ' || n, 'migrated', 'borrador', 'ERP10', r, 'Prueba A24') returning id into v_ent;
    insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, is_common) values
      (a, e, v_ent, 1, v_c6, 100, 0, true), (a, e, v_ent, 2, c400, 0, 100, true);
    insert into public.supplier_invoice (account_id, company_id, supplier_id, doc_kind, invoice_number, invoice_date, status, source, grand_total, journal_entry_id, created_by_name)
    values (a, e, p, 'invoice', 'A24-' || n, date '2026-03-01' + n, 'aprobada', 'traida', 100, v_ent, 'Prueba A24');
  end loop;
end $$;

-- 1 · Darla por buena: el disparador, al confirmar (aquí, al hacerlo inmediato).
update public.import_run set status = 'dada_por_buena' where id = pg_temp.p('carga');
set constraints public.a24_gasto_traido_al_dar_por_buena immediate;
do $$
declare e uuid := pg_temp.p('empresa'); g public.conta_gasto_traido; v text; x record;
  gasto text := 'select a.code from public.company_account_link k join public.company_account a on a.id = k.company_account_id where k.company_id = $1 and k.entity = ''supplier'' and k.entity_id = $2 and k.role = ''gasto''';
begin
  execute gasto into v using e, pg_temp.p('P1')::text;
  if v is distinct from '62900924' then raise exception 'PRUEBA A24 · 1: P1 tiene de gasto %, no la 62900924.', v; end if;
  if (select ec.pgc_account_hint from public.supplier s join public.expense_category ec on ec.id = s.expense_category_id where s.id = pg_temp.p('P1')) is distinct from '629' then
    raise exception 'PRUEBA A24 · 1: P1 no tiene el tipo de gasto de la 629.';
  end if;
  execute gasto into v using e, pg_temp.p('P2')::text;
  select * into g from public.conta_gasto_traido where company_id = e and supplier_id = pg_temp.p('P2');
  if v is distinct from '62300924' or g.cuentas <> 2 or g.facturas <> 3 or g.porque not like '%Las demás: 62900924 (1)%' then
    raise exception 'PRUEBA A24 · 2: P2 (mezclada) sale % · % cuentas · % facturas · «%».', v, g.cuentas, g.facturas, g.porque;
  end if;
  if (select ec.pgc_account_hint from public.supplier s join public.expense_category ec on ec.id = s.expense_category_id where s.id = pg_temp.p('P2')) is distinct from '623' then
    raise exception 'PRUEBA A24 · 1: P2 no tiene el tipo de gasto de la 623.';
  end if;
  execute gasto into v using e, pg_temp.p('P3')::text;
  if v is distinct from '60200924' or (select expense_category_id from public.supplier where id = pg_temp.p('P3')) is not null then
    raise exception 'PRUEBA A24 · 1: P3 (602) sale % y con tipo de gasto.', v;
  end if;
  execute gasto into v using e, pg_temp.p('P4')::text;
  if v is distinct from '62800924' or exists (select 1 from public.conta_gasto_traido where supplier_id = pg_temp.p('P4')) then
    raise exception 'PRUEBA A24 · 1: a P4 se le ha tocado la subcuenta que ya tenía (%).', v;
  end if;
  execute gasto into v using e, pg_temp.p('P5')::text;
  if v is distinct from '62900924' or (select expense_category_id from public.supplier where id = pg_temp.p('P5')) is distinct from pg_temp.p('rent')
     or (select expense_category_id from public.conta_gasto_traido where supplier_id = pg_temp.p('P5')) is not null then
    raise exception 'PRUEBA A24 · 1: P5 sale % o se le ha cambiado su tipo de gasto.', v;
  end if;
  execute gasto into v using e, pg_temp.p('P6')::text;
  if v is not null then raise exception 'PRUEBA A24 · 1: P6, sin facturas traídas, tiene subcuenta %.', v; end if;
  select * into x from public.conta_gasto_traido_vez where company_id = e and carga = pg_temp.p('carga');
  if x.enlaces <> 4 or x.tipos <> 2 or x.mezcladas <> 1 or x.error is not null then
    raise exception 'PRUEBA A24 · 1: la pasada dice % subcuentas, % tipos, % mezcladas, error «%».', x.enlaces, x.tipos, x.mezcladas, x.error;
  end if;
  if (select count(*) from public.company_account_log where company_id = e and despues->>'de' = 'a24_lo_traido' and source = 'migrated') <> 4 then
    raise exception 'PRUEBA A24 · 1: el historial del plan no tiene las 4 líneas.';
  end if;
  raise notice 'PRUEBA A24 · 1: al dar por buena la carga, cada proveedor con su subcuenta y su tipo de gasto, sin pisar nada. OK';

  -- 2 · Otra vez, nada nuevo; quitada a mano, no vuelve.
  if (public._conta_gasto_traido_poner(e, null, 'Prueba A24')->>'enlaces')::int <> 0 then raise exception 'PRUEBA A24 · 2: la segunda vez pone algo.'; end if;
  delete from public.company_account_link where company_id = e and entity = 'supplier' and entity_id = pg_temp.p('P1')::text and role = 'gasto';
  if (public._conta_gasto_traido_poner(e, null, 'Prueba A24')->>'enlaces')::int <> 0 then raise exception 'PRUEBA A24 · 2: vuelve a poner la que quitó una persona.'; end if;
  raise notice 'PRUEBA A24 · 2: otra vez no pone nada; lo quitado a mano no vuelve. OK';
end $$;

-- 3 · Cerrado.
do $$ begin
  if has_table_privilege('authenticated', 'public.conta_gasto_traido', 'select') or has_table_privilege('authenticated', 'public.conta_gasto_traido_vez', 'select') then
    raise exception 'PRUEBA A24 · 3: authenticated lee las tablas.';
  end if;
  if has_function_privilege('authenticated', 'public._conta_gasto_traido_poner(uuid,uuid,text)', 'execute')
     or has_function_privilege('authenticated', 'public._conta_gasto_traido_de(uuid)', 'execute') then
    raise exception 'PRUEBA A24 · 3: authenticated ejecuta las funciones.';
  end if;
  raise notice 'PRUEBA A24 · 3: tablas y funciones cerradas. OK';
end $$;

-- 4 · La 0210: P7, con facturas traídas nuevas (sin pasar por el disparador), recibe lo suyo.
do $$
declare v_ent uuid;
begin
  insert into public.journal_entry (account_id, company_id, fiscal_year_id, series, entry_date, concept, source_type, status, external_program, import_run_id, created_by_name)
  values (pg_temp.p('a'), pg_temp.p('empresa'), pg_temp.p('fy'), 8, date '2026-04-01', 'A24 traída P7', 'migrated', 'borrador', 'ERP10', pg_temp.p('carga'), 'Prueba A24') returning id into v_ent;
  insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, is_common) values
    (pg_temp.p('a'), pg_temp.p('empresa'), v_ent, 1, pg_temp.p('c628'), 50, 0, true), (pg_temp.p('a'), pg_temp.p('empresa'), v_ent, 2, pg_temp.p('c400'), 0, 50, true);
  insert into public.supplier_invoice (account_id, company_id, supplier_id, doc_kind, invoice_number, invoice_date, status, source, grand_total, journal_entry_id, created_by_name)
  values (pg_temp.p('a'), pg_temp.p('empresa'), pg_temp.p('P7'), 'invoice', 'A24-P7', date '2026-04-01', 'aprobada', 'traida', 50, v_ent, 'Prueba A24');
end $$;
\i supabase/migrations/20261210T0210_a24_tipo_de_gasto_traido_datos.sql
do $$ begin
  if not exists (select 1 from public.conta_gasto_traido where supplier_id = pg_temp.p('P7') and code = '62800924' and quien = 'A24 · de lo traído') then
    raise exception 'PRUEBA A24 · 4: la 0210 no le pone a P7 su 62800924.';
  end if;
  if (select ec.pgc_account_hint from public.supplier s join public.expense_category ec on ec.id = s.expense_category_id where s.id = pg_temp.p('P7')) is distinct from '628' then
    raise exception 'PRUEBA A24 · 4: P7 no tiene el tipo de gasto de la 628.';
  end if;
  raise notice 'PRUEBA A24 · 4: la 0210 pone lo de lo traído que faltaba. OK';
end $$;

-- 5 · La vuelta atrás.
\i supabase/vuelta-atras/20261210T0210_a24_tipo_de_gasto_traido_datos.down.sql
do $$ begin
  if exists (select 1 from public.company_account_link where entity = 'supplier' and entity_id = pg_temp.p('P7')::text and role = 'gasto')
     or (select expense_category_id from public.supplier where id = pg_temp.p('P7')) is not null
     or not exists (select 1 from public.company_account_link where entity = 'supplier' and entity_id = pg_temp.p('P2')::text and role = 'gasto') then
    raise exception 'PRUEBA A24 · 5: la vuelta atrás de la 0210 no quita solo lo de P7.';
  end if;
end $$;
\i supabase/vuelta-atras/20261210T0200_a24_tipo_de_gasto_traido.down.sql
do $$ begin
  if exists (select 1 from public.company_account_link where entity = 'supplier' and role = 'gasto'
               and entity_id in (pg_temp.p('P2')::text, pg_temp.p('P3')::text, pg_temp.p('P5')::text)) then
    raise exception 'PRUEBA A24 · 5: la vuelta atrás de la 0200 deja subcuentas de gasto puestas.';
  end if;
  if (select expense_category_id from public.supplier where id = pg_temp.p('P2')) is not null then raise exception 'PRUEBA A24 · 5: P2 conserva el tipo puesto.'; end if;
  if (select expense_category_id from public.supplier where id = pg_temp.p('P5')) is distinct from pg_temp.p('rent') then raise exception 'PRUEBA A24 · 5: P5 pierde su tipo de gasto.'; end if;
  if not exists (select 1 from public.company_account_link where entity = 'supplier' and entity_id = pg_temp.p('P4')::text and role = 'gasto') then
    raise exception 'PRUEBA A24 · 5: P4 pierde la subcuenta que tenía.';
  end if;
  if exists (select 1 from public.company_account_log where despues->>'de' = 'a24_lo_traido') then raise exception 'PRUEBA A24 · 5: quedan líneas en el historial.'; end if;
  if to_regclass('public.conta_gasto_traido') is not null or to_regclass('public.conta_gasto_traido_vez') is not null
     or to_regprocedure('public._conta_gasto_traido_poner(uuid,uuid,text)') is not null
     or exists (select 1 from pg_trigger where tgname = 'a24_gasto_traido_al_dar_por_buena') then
    raise exception 'PRUEBA A24 · 5: la vuelta atrás no lo quita todo.';
  end if;
  raise notice 'PRUEBA A24 · 5: vuelta atrás, solo lo puesto. OK';
end $$;
rollback;
