-- supabase/staging/sql/20261223_naajzb_eliminar_empresa_tiempo_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261223T2000 («Eliminar empresa» no se corta a los 8 s), con \i dentro de la transacción y ROLLBACK.
--   0. public.conta_empresa_eliminar: mismo cuerpo, misma guarda (SECURITY DEFINER, search_path) y mismos permisos; solo cambia su límite de tiempo.
--   1. Los doce índices están, son parciales y válidos; y la búsqueda de la clave ajena los usa.
--   2. Una empresa importada con 600 asientos traídos se elimina entera, y otra empresa de la misma cuenta sigue igual.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA NAAJZB: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
create temp table antes on commit drop as
  select md5(prosrc) cuerpo, prosecdef, proacl::text permisos from pg_proc where oid = 'public.conta_empresa_eliminar(uuid, text)'::regprocedure;
\i supabase/migrations/20261223T2000_naajzb_eliminar_empresa_tiempo.sql

-- 0 · Solo cambia el límite ──────────────────────────────────────────────
do $$
declare p pg_proc; a antes;
begin
  select * into p from pg_proc where oid = 'public.conta_empresa_eliminar(uuid, text)'::regprocedure;
  select * into a from antes;
  if md5(p.prosrc) <> a.cuerpo or p.prosecdef is distinct from a.prosecdef or p.proacl::text is distinct from a.permisos then
    raise exception 'NAAJZB 0: conta_empresa_eliminar ha cambiado en algo más que su límite de tiempo';
  end if;
  if not ('statement_timeout=55s' = any (p.proconfig)) or not exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%') then
    raise exception 'NAAJZB 0: cabecera %', p.proconfig;
  end if;
end $$;

-- 1 · Los índices ──────────────────────────────────────────────────────────
do $$
declare r record; l record; v_usa boolean; v_n int := 0;
begin
  for r in select * from (values
      ('journal_entry', 'voided_by_entry_id'), ('supplier_invoice', 'payment_entry_id'), ('vat_book_entry', 'voided_by_entry_id'),
      ('document_activity', 'journal_entry_id'), ('tax_return_line', 'journal_line_id'), ('customer_invoice_payment', 'entry_id'),
      ('supplier_invoice_payment', 'entry_id'), ('sales_day_summary', 'entry_id'), ('external_send', 'entry_id'),
      ('bank_match', 'journal_entry_id'), ('conta_gc_asiento', 'entry_id'), ('conta_erp10_salida_partida', 'entry_id')) x(t, c)
  loop
    if not exists (select 1 from pg_index i where i.indexrelid = to_regclass(format('public.idx_fk_%s__%s', r.t, r.c))
                      and i.indrelid = to_regclass('public.' || r.t) and i.indisvalid and i.indpred is not null) then
      raise exception 'NAAJZB 1: falta el índice de %.%', r.t, r.c;
    end if;
    -- El plan genérico (el de la clave ajena) puede usar el índice parcial.
    set local enable_seqscan = off; set local plan_cache_mode = force_generic_plan;
    execute format('prepare naajzb_q(uuid) as select 1 from public.%I x where $1 operator(pg_catalog.=) %I for key share of x', r.t, r.c);
    v_usa := false;
    for l in execute 'explain execute naajzb_q(''00000000-0000-4000-8000-000000000000'')' loop
      v_usa := v_usa or l."QUERY PLAN" like '%Index%';
    end loop;
    deallocate naajzb_q;
    if not v_usa then raise exception 'NAAJZB 1: la búsqueda por %.% no usa ningún índice', r.t, r.c; end if;
    v_n := v_n + 1;
  end loop;
  set local enable_seqscan = on; set local plan_cache_mode = auto;
  if v_n <> 12 then raise exception 'NAAJZB 1: % índices', v_n; end if;
end $$;

-- 2 · Eliminar una de 600 asientos ─────────────────────────────────────────
create temp table naajzb (clave text primary key, valor text) on commit drop;
do $$
declare
  v_cuenta constant uuid := 'a0230000-0000-4000-8000-00000000000a';
  v_otra constant uuid := 'a0230000-0000-4000-8000-0000000000b1';
  v_user constant uuid := 'c01a0000-0000-4000-8000-0000000000a1';
  r jsonb; v_emp uuid; v_run uuid; v_reg uuid; v_as jsonb;
begin
  insert into public.accounts (id, name, slug) values (v_cuenta, 'Cuenta de prueba NAAJZB', 'prueba-naajzb-' || substr(md5(random()::text), 1, 8));
  insert into public.user_profiles (user_id, account_id, role, active) values (v_user, v_cuenta, 'admin', true);
  insert into public.company (id, account_id, legal_name, tax_id) values (v_otra, v_cuenta, 'OTRA EMPRESA A02, S.L.', 'B99101033');
  insert into public.company_tax_profile (company_id, account_id, chart_kind, account_digits, tax_forms) values (v_otra, v_cuenta, 'pymes', 8, '{}');
  r := public.conta_importar_empresa_erp10_alta(v_cuenta, jsonb_build_object('codigo', 99102, 'aplicacion', 'contabilidad',
    'nombre', 'EMPRESA A ELIMINAR A02, S.L.', 'nif', 'B99101017', 'cp', '28001', 'poblacion', 'MADRID', 'provincia', 'MADRID',
    'digitos', 8, 'fichero', 'CONC99102.zip'), null, 'Prueba NAAJZB');
  v_emp := (r ->> 'company_id')::uuid; v_run := (r ->> 'run_id')::uuid; v_reg := (r ->> 'registro_id')::uuid;
  perform public.conta_diez_ejercicio(v_emp, '2025', '2025-01-01', '2025-12-31');
  perform public.conta_diez_subcuentas(v_emp, v_run, '[{"code":"40000001","nombre":"PROVEEDOR A02"},{"code":"57200001","nombre":"BANCO A02"}]'::jsonb);
  for t in 0 .. 2 loop
    select jsonb_agg(jsonb_build_object('ejercicio', '2025', 'serie', 4, 'numero', n, 'fecha', '2025-02-01', 'concepto', 'Traído ' || n,
             'tipoAsiento', 0, 'huella', 'naajzb-' || n, 'lineas', jsonb_build_array(
               jsonb_build_object('posicion', 1, 'cuenta', '57200001', 'debe', 100, 'haber', 0),
               jsonb_build_object('posicion', 2, 'cuenta', '40000001', 'debe', 0, 'haber', 100))) order by n)
      into v_as from generate_series(t * 200 + 1, t * 200 + 200) n;
    r := public.conta_diez_importar(v_emp, v_run, v_as);
    if (r ->> 'traidos')::int <> 200 then raise exception 'NAAJZB 2: tanda % %', t, r; end if;
  end loop;
  perform public.conta_importar_empresa_erp10_fin(v_reg, true, 'Dada de alta, inactiva', '{}'::jsonb);
  insert into naajzb values ('emp', v_emp::text), ('otra', public._conta_empresa_filas(v_otra)::text);
end $$;

select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
select set_config('folvy.cuenta_activa', 'c01a0000-0000-4000-8000-0000000000a1:a0230000-0000-4000-8000-00000000000a', true);
do $$
declare v_emp uuid := (select valor from naajzb where clave = 'emp')::uuid; r jsonb; t0 timestamptz := clock_timestamp();
begin
  r := public.conta_empresa_eliminar(v_emp, 'EMPRESA A ELIMINAR A02, S.L.');
  raise notice 'NAAJZB 2: % (% ms)', r ->> 'texto', round(extract(epoch from clock_timestamp() - t0) * 1000);
  if (r -> 'filas' ->> 'journal_entry')::int <> 600 or (r -> 'filas' ->> 'journal_line')::int <> 1200 then raise exception 'NAAJZB 2: filas %', r; end if;
end $$;
select set_config('request.jwt.claims', '', true);
do $$
begin
  if public._conta_empresa_filas((select valor from naajzb where clave = 'emp')::uuid) <> '{}'::jsonb then raise exception 'NAAJZB 2: quedan filas'; end if;
  if public._conta_empresa_filas('a0230000-0000-4000-8000-0000000000b1') <> (select valor from naajzb where clave = 'otra')::jsonb then
    raise exception 'NAAJZB 2: la otra empresa ha cambiado';
  end if;
  raise notice 'NAAJZB · «Eliminar empresa» sin cortarse: todo bien.';
end $$;
rollback;
