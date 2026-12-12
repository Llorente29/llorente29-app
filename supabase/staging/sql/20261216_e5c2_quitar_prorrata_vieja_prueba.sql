-- supabase/staging/sql/20261216_e5c2_quitar_prorrata_vieja_prueba.sql
--
-- SOLO STAGING. Prueba de la E5c-2 (20261216T1510), con \i dentro de la transacción y ROLLBACK: staging no cambia. Va
-- detrás de la 1500 (E5c), que se aplica antes en la misma prueba si staging aún no la tiene.
--   1. Con un % en la columna vieja que no está en el perfil, la 1510 para (se prueba la guarda sola, sin borrar nada).
--   2. La 1510: sin la columna company.vat_prorrata_pct ni conta_empresa_prorrata; conta_recibida_prorrata sigue
--      funcionando (lee el perfil).
--   3. La vuelta atrás: la columna, rellena con el % del perfil, y la función, con sus permisos.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA E5c-2: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';
-- El manifiesto de staging pasa la 1510 antes que esta prueba, en la misma sesión: si ya está, se deshace primero (con su
-- vuelta atrás) para probarla desde el principio; y si staging aún no tiene la 1500 (la E5c), se pasa antes.
select (to_regprocedure('public.conta_empresa_prorrata(uuid,numeric)') is null) as ya_1510 \gset
\if :ya_1510
\i supabase/vuelta-atras/20261216T1510_e5c2_quitar_prorrata_vieja.down.sql
\endif
select not exists (select 1 from pg_constraint where conname = 'company_tax_profile_prorrata_a_la_par') as falta_1500 \gset
\if :falta_1500
\i supabase/migrations/20261216T1500_e5c_prorrata_un_dato.sql
\endif

-- 1 · La guarda: un % en la columna vieja que no está en el perfil.
update public.company set vat_prorrata_pct = 70 where id = 'c0e20000-0000-4000-8000-0000000000e3';
do $$
declare v_msg text;
begin
  begin
    if exists (select 1 from public.company c left join public.company_tax_profile tp on tp.company_id = c.id
                where c.vat_prorrata_pct is not null and c.vat_prorrata_pct < 100
                  and (tp.company_id is null or not tp.vat_prorata or tp.vat_prorata_pct is distinct from c.vat_prorrata_pct)) then
      v_msg := 'la guarda de la 1510 pararía';
    end if;
  end;
  if v_msg is null then raise exception 'PRUEBA E5c-2 · 1: con el 70 %% sin pasar al perfil, la guarda no pararía'; end if;
  raise notice 'PRUEBA E5c-2 · 1: con un %% en la columna vieja fuera del perfil, %.', v_msg;
end $$;
update public.company set vat_prorrata_pct = null where id = 'c0e20000-0000-4000-8000-0000000000e3';
update public.company_tax_profile set vat_prorata = true, vat_prorata_pct = 45 where company_id = 'c0e20000-0000-4000-8000-0000000000e3';

\i supabase/migrations/20261216T1510_e5c2_quitar_prorrata_vieja.sql

-- 2 · Sin la columna ni la función; la casilla de la recibida sigue.
do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'company' and column_name = 'vat_prorrata_pct')
     or to_regprocedure('public.conta_empresa_prorrata(uuid,numeric)') is not null then
    raise exception 'PRUEBA E5c-2 · 2: queda la columna vieja o la función';
  end if;
  insert into public.supplier (id, account_id, name, tax_id, country_code, vat_regime) values
    ('c0f5c200-0000-4000-8000-0000000000c1', a, 'Proveedor de Prueba E5c-2, S.L.', 'B00005520', 'ES', 'general');
  insert into public.supplier_invoice (id, account_id, company_id, supplier_id, doc_kind, invoice_number, invoice_date, status, source,
                                       tax_base_total, tax_total, grand_total, needs_review, created_by_name, created_at)
  values ('c0f5c200-0000-4000-8000-0000000000f1', a, emp, 'c0f5c200-0000-4000-8000-0000000000c1', 'invoice', 'E5C2-PRORRATA', date '2026-11-05',
          'en_revision', 'manual', 100, 21, 121, true, 'prueba E5c-2', timestamptz '2026-11-05 10:00+01');
end $$;
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare r jsonb;
begin
  r := public.conta_recibida_prorrata('c0f5c200-0000-4000-8000-0000000000f1', true, 'Prueba E5c-2');
  if r ->> 'texto' not like '%se deduce el 45 %%%' then raise exception 'PRUEBA E5c-2 · 2: la recibida no dice el 45 %% del perfil (%)', r ->> 'texto'; end if;
  raise notice 'PRUEBA E5c-2 · 2: sin la columna ni la función; la recibida → %', r ->> 'texto';
end $$;
reset role;
select set_config('request.jwt.claims', '', true);

-- 3 · La vuelta atrás.
set constraints all immediate;
\i supabase/vuelta-atras/20261216T1510_e5c2_quitar_prorrata_vieja.down.sql
do $$ begin
  if (select vat_prorrata_pct from public.company where id = 'c0e20000-0000-4000-8000-0000000000e3') is distinct from 45 then
    raise exception 'PRUEBA E5c-2 · 3: la columna no ha vuelto con el 45 %% del perfil';
  end if;
  if to_regprocedure('public.conta_empresa_prorrata(uuid,numeric)') is null
     or not has_function_privilege('authenticated', 'public.conta_empresa_prorrata(uuid,numeric)', 'execute')
     or has_function_privilege('anon', 'public.conta_empresa_prorrata(uuid,numeric)', 'execute') then
    raise exception 'PRUEBA E5c-2 · 3: la función no ha vuelto, o sin sus permisos';
  end if;
  raise notice 'PRUEBA E5c-2 · 3: la vuelta atrás devuelve la columna (con el %% del perfil) y la función, con sus permisos.';
end $$;

rollback;
