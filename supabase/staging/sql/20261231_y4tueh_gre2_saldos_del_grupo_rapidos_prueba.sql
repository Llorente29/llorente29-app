-- supabase/staging/sql/20261231_y4tueh_gre2_saldos_del_grupo_rapidos_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261231T2300 (GRE2 · los saldos del grupo, por empresa y fecha) y de su vuelta atrás. En una transacción con ROLLBACK. Todo inventado.
--   1 · Las dos funciones de antes, guardadas aparte para comparar. 2 · conta_saldos_cuentas da lo mismo, fila a fila, en cada empresa y periodo (y por local).
--   3 · _conta_grupo_entre, también. 4 · Las cifras son las esperadas, y no entra nada de otra empresa. 5 · Permisos. 6 · Vuelta atrás.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA GRE2: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

-- 1 · Las de antes, con otro nombre ─────────────────────────────────────────────────────────────────────────────────────
\i supabase/migrations/20261231T2300_y4tueh_gre2_saldos_del_grupo_rapidos.sql
\i supabase/migrations/20261231T2300_y4tueh_gre2_saldos_del_grupo_rapidos.sql
\i supabase/vuelta-atras/20261231T2300_y4tueh_gre2_saldos_del_grupo_rapidos.down.sql
do $$ begin
  if pg_get_functiondef('public.conta_saldos_cuentas'::regproc) like '%public.journal_entry x%' or pg_get_functiondef('public._conta_grupo_entre'::regproc) like '%public.journal_entry x%' then
    raise exception 'PRUEBA GRE2: la vuelta atrás no ha dejado las funciones de antes.';
  end if;
  execute replace(pg_get_functiondef('public.conta_saldos_cuentas'::regproc), 'FUNCTION public.conta_saldos_cuentas(', 'FUNCTION pg_temp.saldos_antes(');
  execute replace(pg_get_functiondef('public._conta_grupo_entre'::regproc), 'FUNCTION public._conta_grupo_entre(', 'FUNCTION pg_temp.entre_antes(');
end $$;
\i supabase/migrations/20261231T2300_y4tueh_gre2_saldos_del_grupo_rapidos.sql
set local session_replication_role = replica;

-- Un despacho con Norte (c1) y Sur (c2), del mismo grupo, con dos ejercicios cada una. Norte vende a Sur. ─────────────────
create function pg_temp.i(n text) returns uuid language sql immutable as $$ select ('9a020000-0000-4000-8000-0000000000' || n)::uuid $$;
insert into public.accounts (id, name, slug, tax_advisor_since) values (pg_temp.i('a0'), 'Despacho de Prueba GRE2', 'prueba-gre2', now());
insert into public.accounts (id, name, slug) values (pg_temp.i('d0'), 'Ajena de Prueba GRE2', 'prueba-gre2-d');
insert into auth.users (id, email) values (pg_temp.i('e1'), 'jefa@prueba-gre2.example'), (pg_temp.i('e3'), 'fuera@prueba-gre2.example');
insert into public.user_profiles (user_id, account_id, role, active, display_name) values (pg_temp.i('e1'), pg_temp.i('a0'), 'admin', true, 'Jefa'), (pg_temp.i('e3'), pg_temp.i('d0'), 'admin', true, 'De fuera');
insert into public.company (id, account_id, legal_name, tax_id) values
  (pg_temp.i('c1'), pg_temp.i('a0'), 'Norte Inventada, S.L.', 'B00000011'), (pg_temp.i('c2'), pg_temp.i('a0'), 'Sur Inventada, S.L.', 'B00000022');
insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on)
select c.account_id, c.id, a, (a || '-01-01')::date, (a || '-12-31')::date from public.company c, unnest(array['2025', '2026']) a where c.id in (pg_temp.i('c1'), pg_temp.i('c2'));
insert into public.party (id, account_id, name, tax_id) values (pg_temp.i('f1'), pg_temp.i('a0'), 'Sur Inventada, S.L.', 'B00000022');
insert into public.supplier (id, account_id, name, tax_id) values (pg_temp.i('f2'), pg_temp.i('a0'), 'Norte Inventada, S.L.', 'B00000011');
insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source)
select pg_temp.i('a0'), c, 'general', x, left(x, 3), 'Cuenta ' || x, 'own', 'manual'
  from unnest(array[pg_temp.i('c1'), pg_temp.i('c2')]) c, unnest(array['10000000', '12900000', '40000001', '43000001', '43000002', '57200001', '60000001', '70000001']) x;
insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source)
select a.account_id, a.company_id, a.id, case a.code when '43000001' then 'customer' else 'supplier' end, case a.code when '43000001' then pg_temp.i('f1') else pg_temp.i('f2') end::text, 'principal', 'manual'
  from public.company_account a where (a.company_id = pg_temp.i('c1') and a.code = '43000001') or (a.company_id = pg_temp.i('c2') and a.code = '40000001');
create temp sequence _n;
-- Un asiento: 'cuenta:debe:haber …'. El borrador no lleva número, y no cuenta.
create function pg_temp.asi(e text, dia date, de text, est text, lineas text) returns uuid language plpgsql as $$
declare v uuid := gen_random_uuid(); x text; p int := 0; n int := case when est <> 'borrador' then nextval('_n') end;
begin
  insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, number, entry_date, concept, source_type, status, validated_at, chain_seq, hash, voided_at, voided_by_entry_id, void_reason)
  select v, f.account_id, f.company_id, f.id, 1, n, dia, 'Prueba GRE2', de, est, case when n is not null then now() end, n, n::text, case when est = 'anulado' then now() end, case when est = 'anulado' then v end, case when est = 'anulado' then 'Prueba' end from public.fiscal_year f where f.company_id = pg_temp.i(e) and dia between f.starts_on and f.ends_on;
  foreach x in array string_to_array(lineas, ' ') loop
    p := p + 1;
    insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit)
    select a.account_id, a.company_id, v, p, a.id, split_part(x, ':', 2)::numeric, split_part(x, ':', 3)::numeric from public.company_account a where a.company_id = pg_temp.i(e) and a.code = split_part(x, ':', 1);
  end loop;
  return v;
end $$;
select pg_temp.asi('c1', '2025-06-10', 'manual',  'validado',  '43000002:50:0 70000001:0:50');
select pg_temp.asi('c1', '2026-01-01', 'opening', 'validado',  '43000002:50:0 10000000:0:50');
select pg_temp.asi('c1', '2026-02-10', 'manual',  'validado',  '43000001:100:0 70000001:0:100');
select pg_temp.asi('c1', '2026-05-10', 'manual',  'validado',  '43000001:30.05:0 70000001:0:30.05');
select pg_temp.asi('c1', '2026-05-11', 'manual',  'anulado',   '43000002:7:0 70000001:0:7');
select pg_temp.asi('c1', '2026-05-12', 'manual',  'borrador', '43000002:900:0 70000001:0:900');
select pg_temp.asi('c1', '2026-06-01', 'manual',  'validado',  '57200001:100:0 43000001:0:100');
select pg_temp.asi('c1', '2026-06-02', 'manual',  'validado',  '43000001:11:0 43000002:5:0 70000001:0:16');
select pg_temp.asi('c2', '2026-02-10', 'manual',  'validado',  '60000001:100:0 40000001:0:100');
select pg_temp.asi('c2', '2026-05-10', 'manual',  'validado',  '60000001:30.05:0 40000001:0:30.05');
insert into public.fiscal_year_closing (account_id, company_id, fiscal_year_id, regularization_entry_id, closing_entry_id)
select f.account_id, f.company_id, f.id, pg_temp.asi('c1', '2026-12-31', 'manual', 'validado', '70000001:153.05:0 12900000:0:153.05'), pg_temp.asi('c1', '2026-12-31', 'closing', 'validado', '12900000:153.05:0 43000001:0:41.05 57200001:0:100 43000002:0:12')
  from public.fiscal_year f where f.company_id = pg_temp.i('c1') and f.code = '2026';
insert into public.conta_grupo_empresas (id, account_id, nombre) values (pg_temp.i('90'), pg_temp.i('a0'), 'Grupo de Prueba GRE2');
insert into public.conta_grupo_empresas_miembro (grupo_id, company_id) values (pg_temp.i('90'), pg_temp.i('c1')), (pg_temp.i('90'), pg_temp.i('c2'));

-- La migración otra vez, ahora con datos: su propia comparación tiene que salir igual.
\i supabase/migrations/20261231T2300_y4tueh_gre2_saldos_del_grupo_rapidos.sql

-- 2, 3 y 4 · Lo mismo que antes, y lo esperado ─────────────────────────────────────────────────────────────────────────────
do $$
declare e uuid; r record; b boolean; n int; filas int := 0; entre int := 0;
begin
  foreach e in array array[pg_temp.i('c1'), pg_temp.i('c2')] loop
    for r in select * from (values (date '2025-01-01', date '2025-12-31'), ('2026-01-01', '2026-12-31'), ('2026-04-01', '2026-06-30'), ('2026-05-11', '2026-05-11'), ('2025-03-01', '2026-03-31'), ('2024-01-01', '2024-12-31')) v(d, h) loop
      foreach b in array array[false, true] loop
        select count(*) into n from ((select * from public.conta_saldos_cuentas(e, r.d, r.h, b) except all select * from pg_temp.saldos_antes(e, r.d, r.h, b))
                                     union all (select * from pg_temp.saldos_antes(e, r.d, r.h, b) except all select * from public.conta_saldos_cuentas(e, r.d, r.h, b))) x;
        if n <> 0 then raise exception 'PRUEBA GRE2 2: % filas distintas en % del % al %', n, e, r.d, r.h; end if;
      end loop;
      filas := filas + (select count(*) from public.conta_saldos_cuentas(e, r.d, r.h));
      select count(*) into n from ((select * from public._conta_grupo_entre(pg_temp.i('90'), e, r.d, r.h) except all select * from pg_temp.entre_antes(pg_temp.i('90'), e, r.d, r.h))
                                   union all (select * from pg_temp.entre_antes(pg_temp.i('90'), e, r.d, r.h) except all select * from public._conta_grupo_entre(pg_temp.i('90'), e, r.d, r.h))) x;
      if n <> 0 then raise exception 'PRUEBA GRE2 3: % filas distintas entre ellas en % del % al %', n, e, r.d, r.h; end if;
      entre := entre + (select count(*) from public._conta_grupo_entre(pg_temp.i('90'), e, r.d, r.h));
    end loop;
  end loop;
  if filas < 20 or entre < 6 then raise exception 'PRUEBA GRE2: se han comparado muy pocas filas (% y %).', filas, entre; end if;
  if (select (periodo_haber, regularizacion_debe) from public.conta_saldos_cuentas(pg_temp.i('c1'), '2026-01-01', '2026-12-31') where code = '70000001') is distinct from (153.05::numeric, 153.05::numeric) then
    raise exception 'PRUEBA GRE2 4: las ventas de Norte no son 153,05.'; end if;
  if (select periodo_debe from public._conta_grupo_entre(pg_temp.i('90'), pg_temp.i('c2'), '2026-01-01', '2026-12-31') where code = '60000001') is distinct from 130.05 then
    raise exception 'PRUEBA GRE2 4: las compras de Sur a Norte no son 130,05.'; end if;
  raise notice 'PRUEBA GRE2 · iguales: % filas de saldos y % entre ellas', filas, entre;
end $$;

-- 5 · Los permisos, los de siempre ─────────────────────────────────────────────────────────────────────────────────────────
do $$ begin
  if has_function_privilege('authenticated', 'public._conta_grupo_entre(uuid,uuid,date,date)', 'execute') then raise exception 'PRUEBA GRE2 5: _conta_grupo_entre no puede llamarla un usuario.'; end if;
  if not has_function_privilege('authenticated', 'public.conta_saldos_cuentas(uuid,date,date,boolean)', 'execute') then raise exception 'PRUEBA GRE2 5: conta_saldos_cuentas la llama el usuario.'; end if;
  if (select prosecdef from pg_proc where oid = 'public.conta_saldos_cuentas'::regproc) or not (select prosecdef from pg_proc where oid = 'public._conta_grupo_entre'::regproc) then raise exception 'PRUEBA GRE2 5: ha cambiado con qué permisos leen.'; end if;
end $$;

-- Como usuaria: la del despacho ve las cifras (y el informe del grupo sale entero); la de otra cuenta, nada.
select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', '9a020000-0000-4000-8000-0000000000e1')::text, true);
set local role authenticated;
do $$ declare v_r jsonb; begin
  if (select periodo_haber from public.conta_saldos_cuentas('9a020000-0000-4000-8000-0000000000c1', '2026-01-01', '2026-12-31') where code = '70000001') is distinct from 153.05 then raise exception 'PRUEBA GRE2 5: la jefa no ve sus saldos.'; end if;
  v_r := public.conta_grupo_saldos('9a020000-0000-4000-8000-000000000090', '9a020000-0000-4000-8000-0000000000c2', '2026-01-01', '2026-12-31');
  if jsonb_array_length(v_r -> 'saldos') <> 2 or jsonb_array_length(v_r -> 'entre') <> 2 then raise exception 'PRUEBA GRE2 5: el informe del grupo no sale entero: %', v_r; end if;
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', '9a020000-0000-4000-8000-0000000000e3')::text, true);
set local role authenticated;
do $$ begin
  if exists (select 1 from public.conta_saldos_cuentas('9a020000-0000-4000-8000-0000000000c1', '2026-01-01', '2026-12-31')) then raise exception 'PRUEBA GRE2 5: una cuenta ajena ve los saldos.'; end if;
end $$;
reset role;
do $$ begin raise notice 'PRUEBA GRE2 · 5: la jefa ve sus cifras y el informe; de fuera, nada.'; end $$;

-- 6 · La vuelta atrás ──────────────────────────────────────────────────────────────────────────────────────────────────────
\i supabase/vuelta-atras/20261231T2300_y4tueh_gre2_saldos_del_grupo_rapidos.down.sql
do $$ begin
  if replace(pg_get_functiondef('public.conta_saldos_cuentas'::regproc), 'FUNCTION public.conta_saldos_cuentas(', '') is distinct from regexp_replace(pg_get_functiondef('pg_temp.saldos_antes'::regproc), 'FUNCTION pg_temp[_0-9]*\.saldos_antes\(', '')
     or replace(pg_get_functiondef('public._conta_grupo_entre'::regproc), 'FUNCTION public._conta_grupo_entre(', '') is distinct from regexp_replace(pg_get_functiondef('pg_temp.entre_antes'::regproc), 'FUNCTION pg_temp[_0-9]*\.entre_antes\(', '') then
    raise exception 'PRUEBA GRE2 6: la vuelta atrás no deja las funciones como estaban.';
  end if;
end $$;
rollback;
select 'PRUEBA GRE2 superada' as resultado;
