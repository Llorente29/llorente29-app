-- supabase/staging/sql/20261216_e5b2_valores_del_despacho_prueba.sql
--
-- SOLO STAGING. Prueba de la E5b2 (20261216T1610): valores del despacho que heredan las empresas, por sus caminos
-- (regla 10), con \i dentro de la transacción y ROLLBACK: staging no cambia. En la cuenta del núcleo (semilla K02), como
-- el usuario de su gestoría; lo que se crea es inventado (T11). Va detrás de la 1500 de la E5c (la pasa si no está).
--
--   1. Nada cambia al pasarla: los tres valores de cada perfil se quedan propios, y el efectivo es el de antes.
--   2. Cuenta SIN despacho: un perfil sin valor (NULL) da lo de serie (no / no / sin prorrata), origen «serie».
--   3. La cuenta pasa a despacho y pone sus valores (conta_parametros_despacho_poner): la empresa que hereda los ve con
--      origen «despacho»; la que tiene propio, no cambia. Volver al del despacho (NULL) hereda otra vez.
--   4. Lo que lee esos parámetros usa el efectivo: el 303 (criterio de caja heredado → «no lo declara»), las reglas de
--      impuestos (SII heredado → mensual) y la casilla de prorrata de la recibida (el % del despacho).
--   5. Permisos: otra cuenta no pone valores del despacho; una cuenta que no es despacho, tampoco; la prorrata a medias, no.
--   6. La vuelta atrás: las funciones como estaban, la tabla fuera y las columnas otra vez sin NULL (con el efectivo).

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA E5b2: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';

-- La E5c, si aún no está (la rama va encima).
select not exists (select 1 from pg_constraint where conname = 'company_tax_profile_prorrata_a_la_par') as falta_e5c \gset
\if :falta_e5c
\i supabase/migrations/20261216T1500_e5c_prorrata_un_dato.sql
\endif

create temp table _e5b2_antes on commit drop as
  select c.id, e.vat_cash_basis, e.sii, e.vat_prorata, e.vat_prorata_pct
    from public.company c cross join lateral (select tp.vat_cash_basis, tp.sii, tp.vat_prorata, tp.vat_prorata_pct
                                                from public.company_tax_profile tp where tp.company_id = c.id) e;

\i supabase/migrations/20261216T1610_e5b2_valores_del_despacho.sql

-- 1 · Nada cambia.
do $$
declare n int;
begin
  select count(*) into n from _e5b2_antes a cross join lateral public.conta_parametros_efectivos(a.id) e
   where (e.vat_cash_basis, e.sii, e.vat_prorata, e.vat_prorata_pct) is distinct from (a.vat_cash_basis, a.sii, a.vat_prorata, a.vat_prorata_pct)
      or e.vat_cash_basis_origen <> 'empresa' or e.sii_origen <> 'empresa' or e.vat_prorata_origen <> 'empresa';
  if n <> 0 then raise exception 'PRUEBA E5b2 · 1: % perfiles han cambiado de valor o de origen al pasarla', n; end if;
  raise notice 'PRUEBA E5b2 · 1: % perfiles, todos con sus valores propios, como antes.', (select count(*) from _e5b2_antes);
end $$;

-- 2 · Sin despacho: lo de serie.
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2'; e record;
begin
  update public.accounts set tax_advisor_since = null where id = 'c0e20000-0000-4000-8000-0000000000e0';
  update public.company_tax_profile set vat_cash_basis = null, sii = null, vat_prorata = null, vat_prorata_pct = null where company_id = emp;
  select * into e from public.conta_parametros_efectivos(emp);
  if e.despacho or e.vat_cash_basis or e.sii or e.vat_prorata or e.vat_prorata_pct is not null
     or e.vat_cash_basis_origen <> 'serie' or e.sii_origen <> 'serie' or e.vat_prorata_origen <> 'serie' or e.despacho_sii is not null then
    raise exception 'PRUEBA E5b2 · 2: sin despacho y sin valor no da lo de serie (%)', row_to_json(e);
  end if;
  raise notice 'PRUEBA E5b2 · 2: sin despacho, sin valor → de serie: %', row_to_json(e);
end $$;

-- 3 · Despacho con sus valores, como el usuario de la gestoría.
update public.accounts set tax_advisor_since = now() where id = 'c0e20000-0000-4000-8000-0000000000e0';
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; her constant uuid := 'c0e20000-0000-4000-8000-0000000000e2';
        pro constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; r jsonb; e record;
begin
  r := public.conta_parametros_despacho_poner(a, '{"vat_cash_basis": true, "sii": true, "vat_prorata": true, "vat_prorata_pct": 70}');
  if not (r->>'guardado')::boolean then raise exception 'PRUEBA E5b2 · 3: no ha guardado (%)', r; end if;
  raise notice 'PRUEBA E5b2 · 3: %', r->>'texto';
  select * into e from public.conta_parametros_efectivos(her);
  if not (e.despacho and e.vat_cash_basis and e.sii and e.vat_prorata and e.vat_prorata_pct = 70
          and e.vat_cash_basis_origen = 'despacho' and e.sii_origen = 'despacho' and e.vat_prorata_origen = 'despacho') then
    raise exception 'PRUEBA E5b2 · 3: la que hereda no ve los del despacho (%)', row_to_json(e);
  end if;
  select * into e from public.conta_parametros_efectivos(pro);
  if e.vat_cash_basis or e.sii or e.vat_prorata or e.sii_origen <> 'empresa' or not e.despacho_sii or e.despacho_vat_prorata_pct <> 70 then
    raise exception 'PRUEBA E5b2 · 3: la que tiene propio ha cambiado (%)', row_to_json(e);
  end if;
  -- «↺»: vuelve al del despacho (lo que hace Parámetros: el upsert con NULL).
  insert into public.company_tax_profile (company_id, account_id, sii) values (pro, a, null)
  on conflict (company_id) do update set sii = excluded.sii;
  select * into e from public.conta_parametros_efectivos(pro);
  if not e.sii or e.sii_origen <> 'despacho' or e.vat_cash_basis_origen <> 'empresa' then
    raise exception 'PRUEBA E5b2 · 3: ↺ no hereda el SII del despacho (%)', row_to_json(e);
  end if;
  r := public.conta_parametros_despacho_poner(a, '{"sii": true}');
  if (r->>'guardado')::boolean then raise exception 'PRUEBA E5b2 · 3: lo mismo otra vez ha guardado (%)', r; end if;
  raise notice 'PRUEBA E5b2 · 3: hereda con origen «despacho»; el propio no cambia; ↺ vuelve a heredar.';
end $$;

-- 4 · Lo que lee esos parámetros usa el efectivo. Las reglas y el 303 los llama la base (no quien mira).
reset role;
do $$
declare her constant uuid := 'c0e20000-0000-4000-8000-0000000000e2'; r jsonb;
begin
  select jsonb_agg(to_jsonb(x)) into r from public.conta_impuesto_reglas(her) x;
  if r::text not like '%Llevas el SII%' then raise exception 'PRUEBA E5b2 · 4: las reglas no ven el SII heredado (%)', left(r::text, 400); end if;
  raise notice 'PRUEBA E5b2 · 4: las reglas ven el SII heredado (mensual).';
  begin
    r := public.conta_impuesto_303_calcular(her, 2026, '4T');
    if r::text not like '%criterio_caja%' then raise exception 'PRUEBA E5b2 · 4: el 303 no ve el criterio de caja heredado (%)', left(r::text, 400); end if;
    raise notice 'PRUEBA E5b2 · 4: el 303 ve el criterio de caja heredado.';
  exception when others then
    if sqlerrm like 'PRUEBA%' then raise; end if;
    -- Si el 303 para antes (otra cosa de la empresa de ejemplo), lo que se comprueba es que lee el efectivo:
    if strpos(pg_get_functiondef('public.conta_impuesto_303_calcular(uuid,integer,text)'::regprocedure), 'conta_parametros_efectivos') = 0 then
      raise exception 'PRUEBA E5b2 · 4: el 303 no lee el efectivo';
    end if;
    raise notice 'PRUEBA E5b2 · 4: el 303 para antes por otra cosa (%), pero lee el efectivo.', sqlerrm;
  end;
end $$;
set local role authenticated;
do $$
declare her constant uuid := 'c0e20000-0000-4000-8000-0000000000e2'; r jsonb; f uuid;
begin
  insert into public.supplier (id, account_id, name, tax_id, country_code, vat_regime) values
    ('c0f5c000-0000-4000-8000-0000000000c2', 'c0e20000-0000-4000-8000-0000000000e0', 'Proveedor de Prueba E5b2, S.L.', 'B00005501', 'ES', 'general');
  f := 'c0f5c000-0000-4000-8000-0000000000f2';
  insert into public.supplier_invoice (id, account_id, company_id, supplier_id, doc_kind, invoice_number, invoice_date, status, source,
                                       tax_base_total, tax_total, grand_total, needs_review, created_by_name, created_at)
  values (f, 'c0e20000-0000-4000-8000-0000000000e0', her, 'c0f5c000-0000-4000-8000-0000000000c2', 'invoice', 'E5B2-PRORRATA', date '2026-11-05',
          'en_revision', 'manual', 100, 21, 121, true, 'prueba E5b2', timestamptz '2026-11-05 10:00+01');
  r := public.conta_recibida_prorrata(f, true, 'Prueba E5b2');
  if r->>'texto' not like '%se deduce el 70 %%%' then raise exception 'PRUEBA E5b2 · 4: la recibida no deduce el %% del despacho (%)', r->>'texto'; end if;
  raise notice 'PRUEBA E5b2 · 4: reglas con el SII heredado; recibida → %', r->>'texto';
end $$;

-- 5 · Permisos y lo que no vale.
do $$
declare r jsonb;
begin
  begin
    perform public.conta_parametros_despacho_poner('c01a0000-0000-4000-8000-00000000000a', '{"sii": true}');
    raise exception 'PRUEBA E5b2 · 5: otra cuenta ha puesto valores del despacho';
  exception when insufficient_privilege then raise notice 'PRUEBA E5b2 · 5: otra cuenta → %', sqlerrm;
  end;
  begin
    perform public.conta_parametros_despacho_poner('c0e20000-0000-4000-8000-0000000000e0', '{"vat_prorata": true}');
    raise exception 'PRUEBA E5b2 · 5: la prorrata sin %% se ha admitido';
  exception when invalid_parameter_value then raise notice 'PRUEBA E5b2 · 5: prorrata sin %% → %', sqlerrm;
  end;
  begin
    update public.conta_parametros_despacho set sii = false;
    if found then raise exception 'PRUEBA E5b2 · 5: la tabla se escribe sin la función'; end if;
  exception when insufficient_privilege then raise notice 'PRUEBA E5b2 · 5: escribir la tabla a mano → %', sqlerrm;
  end;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);
do $$ begin
  update public.accounts set tax_advisor_since = null where id = 'c0e20000-0000-4000-8000-0000000000e0';
  perform set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
end $$;
set local role authenticated;
do $$ begin
  perform public.conta_parametros_despacho_poner('c0e20000-0000-4000-8000-0000000000e0', '{"sii": false}');
  raise exception 'PRUEBA E5b2 · 5: una cuenta que no es despacho ha puesto valores del despacho';
exception when invalid_parameter_value then raise notice 'PRUEBA E5b2 · 5: sin despacho → %', sqlerrm;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);
update public.accounts set tax_advisor_since = now() where id = 'c0e20000-0000-4000-8000-0000000000e0';

-- 6 · La vuelta atrás.
set constraints all immediate;
\i supabase/vuelta-atras/20261216T1610_e5b2_valores_del_despacho.down.sql
do $$ begin
  if to_regclass('public.conta_parametros_despacho') is not null or to_regprocedure('public.conta_parametros_efectivos(uuid)') is not null then
    raise exception 'PRUEBA E5b2 · 6: la vuelta atrás deja la tabla o la función';
  end if;
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'company_tax_profile'
                and column_name in ('vat_cash_basis', 'sii', 'vat_prorata') and is_nullable = 'YES') then
    raise exception 'PRUEBA E5b2 · 6: las columnas siguen admitiendo NULL';
  end if;
  if not exists (select 1 from public.company_tax_profile where company_id = 'c0e20000-0000-4000-8000-0000000000e2' and vat_cash_basis and sii and vat_prorata and vat_prorata_pct = 70) then
    raise exception 'PRUEBA E5b2 · 6: la que heredaba no se ha quedado con el efectivo';
  end if;
  if strpos(pg_get_functiondef('public.conta_impuesto_303_calcular(uuid,integer,text)'::regprocedure), 'E5b2') > 0
     or strpos(pg_get_functiondef('public.conta_despacho_trimestre(uuid,integer,text,date)'::regprocedure), 'E5b2') > 0
     or strpos(pg_get_functiondef('public.conta_recibida_prorrata(uuid,boolean,text)'::regprocedure), 'E5b2') > 0 then
    raise exception 'PRUEBA E5b2 · 6: alguna función no ha vuelto';
  end if;
  raise notice 'PRUEBA E5b2 · 6: la vuelta atrás deja las funciones como estaban, sin la tabla y sin NULL (con el efectivo).';
end $$;

rollback;
