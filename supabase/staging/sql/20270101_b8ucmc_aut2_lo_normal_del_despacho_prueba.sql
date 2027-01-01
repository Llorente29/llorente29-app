-- supabase/staging/sql/20270101_b8ucmc_aut2_lo_normal_del_despacho_prueba.sql
--
-- SOLO STAGING O LOCAL. Prueba de la AUT2 (20270101T1400): lo normal del despacho, por sus caminos y en una transacción con ROLLBACK, en la cuenta del
-- núcleo (semilla K02) y con empresas inventadas (T11). Nombra lo que cambia: public.conta_ajustes_compras_guardar, public.company y
-- public.company_tax_profile.
--   1. Al pasarla no cambia ninguna empresa, y ninguna sigue al despacho.
--   2. Una cuenta que no es despacho no puede, y sin lo normal dicho nadie lo sigue.
--   3. Guardar lo normal no toca a las que tienen lo suyo; seguirlo pone a cada una el de su tipo; cambiarlo cambia solo a las que lo siguen.
--   4. Lo que una persona pone en una empresa es suyo y deja de seguir; volver a seguirlo no toca «recibe la mercancía».
--   5. Una empresa nueva nace siguiéndolo, y al decir que es autónoma toma el que le toca. En una cuenta sin lo normal dicho, no se le pone nada.
--   6. Permisos: otra cuenta, no; una empresa de otra cuenta, tampoco; lo interno no se llama desde una sesión; la tabla no se escribe a pelo.
--   7. La vuelta atrás: la función como estaba, y fuera lo nuevo, sin cambiar lo que hace cada empresa.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA AUT2: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';
-- Los cierres que va a necesitar, todos al principio y sin esperar con unos cogidos (o todos o ninguno, y se vuelve a probar). Si no, la transacción los sube a
-- mitad, la vuelta atrás pide el de accounts (la clave ajena de la tabla) y se cruza con lo que corre en staging: «deadlock detected», runs 53138447828 y 53141555180.
do $$ begin
  for i in 1..100 loop
    begin
      lock table public.accounts, public.company, public.company_tax_profile, public.company_purchase_setting in access exclusive mode nowait;
      return;
    exception when lock_not_available then perform pg_sleep(0.1);
    end;
  end loop;
  raise exception 'PRUEBA AUT2: en 10 segundos no se han podido cerrar las tablas.';
end $$;
create temp table _aut2_antes on commit drop as select company_id, post_safe_invoices, receives_goods from public.company_purchase_setting;
create temp table _aut2_def on commit drop as select md5(pg_get_functiondef('public.conta_ajustes_compras_guardar(uuid,boolean,boolean,text)'::regprocedure)) h;
\i supabase/migrations/20270101T1400_b8ucmc_aut2_lo_normal_del_despacho.sql
-- Dos veces: la segunda no rompe nada.
\i supabase/migrations/20270101T1400_b8ucmc_aut2_lo_normal_del_despacho.sql

do $$
declare n int;
begin
  select count(*) into n from public.company_purchase_setting s full join _aut2_antes a using (company_id)
   where (s.post_safe_invoices, s.receives_goods) is distinct from (a.post_safe_invoices, a.receives_goods) or s.segun_despacho;
  if n <> 0 then raise exception 'PRUEBA AUT2 · 1: % empresas han cambiado al pasarla', n; end if;
  if has_function_privilege('authenticated', 'public._conta_automatizacion_toca(uuid)', 'execute')
     or has_function_privilege('anon', 'public.conta_automatizacion_despacho_poner(uuid,boolean,boolean,text)', 'execute')
     or has_function_privilege('anon', 'public.conta_automatizacion_seguir(uuid,uuid[],text)', 'execute')
     or has_table_privilege('authenticated', 'public.conta_automatizacion_despacho', 'insert, update, delete') then
    raise exception 'PRUEBA AUT2 · 6: se puede llamar o escribir lo interno';
  end if;
  raise notice 'PRUEBA AUT2 · 1: ninguna empresa cambia al pasarla (% con ajuste).', (select count(*) from public.company_purchase_setting);
end $$;

-- Dos sociedades y dos autónomas inventadas. La cuenta, aún sin ser despacho.
update public.accounts set tax_advisor_since = null where id = 'c0e20000-0000-4000-8000-0000000000e0';
insert into public.company (id, account_id, legal_name, entity_kind) values
  ('a0720000-0000-4000-8000-000000000001', 'c0e20000-0000-4000-8000-0000000000e0', 'Sociedad Inventada Uno, S.L.', 'company'),
  ('a0720000-0000-4000-8000-000000000002', 'c0e20000-0000-4000-8000-0000000000e0', 'Sociedad Inventada Dos, S.L.', 'company'),
  ('a0720000-0000-4000-8000-000000000003', 'c0e20000-0000-4000-8000-0000000000e0', 'Autónoma Inventada Uno', 'company'),
  ('a0720000-0000-4000-8000-000000000004', 'c0e20000-0000-4000-8000-0000000000e0', 'Autónoma Inventada Dos', 'company');
insert into public.company_tax_profile (company_id, account_id, tax_regime) values
  ('a0720000-0000-4000-8000-000000000003', 'c0e20000-0000-4000-8000-0000000000e0', 'directa_simplificada'),
  ('a0720000-0000-4000-8000-000000000004', 'c0e20000-0000-4000-8000-0000000000e0', 'objetiva')
  on conflict (company_id) do update set tax_regime = excluded.tax_regime;
insert into public.company_purchase_setting (company_id, account_id, receives_goods, post_safe_invoices) values
  ('a0720000-0000-4000-8000-000000000001', 'c0e20000-0000-4000-8000-0000000000e0', true, false),
  ('a0720000-0000-4000-8000-000000000003', 'c0e20000-0000-4000-8000-0000000000e0', false, false)
  on conflict (company_id) do update set receives_goods = excluded.receives_goods, post_safe_invoices = false;

create function pg_temp.falla(p_sql text, p_que text) returns void language plpgsql as $$
begin
  begin execute p_sql; exception when others then
    if sqlerrm !~ p_que then raise exception 'PRUEBA AUT2: falla por otra cosa: %', sqlerrm; end if;
    return;
  end;
  raise exception 'PRUEBA AUT2: tenía que fallar: %', p_sql;
end $$;
-- Lo que hace cada inventada: «x» solas, «-» prepara; con «d» si sigue al despacho.
create function pg_temp.foto() returns text language sql as $$
  select string_agg(case when s.company_id is null then '.' when s.post_safe_invoices then 'x' else '-' end || case when s.segun_despacho then 'd' else '' end, ' ' order by c.id)
    from public.company c left join public.company_purchase_setting s on s.company_id = c.id where c.id::text like 'a0720000-%'
$$;
create function pg_temp.es(p_que text, p_foto text) returns void language plpgsql as $$
begin
  if pg_temp.foto() is distinct from p_foto then raise exception 'PRUEBA AUT2 · %: esperaba [%] y hay [%]', p_que, p_foto, pg_temp.foto(); end if;
  raise notice 'PRUEBA AUT2 · %: [%]', p_que, p_foto;
end $$;
select pg_temp.es('5 · una cuenta sin lo normal dicho no pone nada', '- . - .');

select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
select pg_temp.falla($$select public.conta_automatizacion_despacho_poner('c0e20000-0000-4000-8000-0000000000e0', true, false)$$, 'no es un despacho');
reset role;
update public.accounts set tax_advisor_since = now() where id = 'c0e20000-0000-4000-8000-0000000000e0';
set local role authenticated;
select pg_temp.falla($$select public.conta_automatizacion_seguir('c0e20000-0000-4000-8000-0000000000e0', array['a0720000-0000-4000-8000-000000000001']::uuid[])$$, 'todavía no ha dicho');
select public.conta_automatizacion_despacho_poner('c0e20000-0000-4000-8000-0000000000e0', true, false, 'Persona Inventada');
select pg_temp.es('3 · guardar lo normal no toca a las que tienen lo suyo', '- . - .');
select public.conta_automatizacion_seguir('c0e20000-0000-4000-8000-0000000000e0',
  array(select id from public.company where id::text like 'a0720000-%'), 'Persona Inventada') as sigue \gset
\echo :sigue
select pg_temp.es('3 · cada una, el de su tipo', '-d -d xd xd');
do $$ begin
  if not (select receives_goods from public.company_purchase_setting where company_id = 'a0720000-0000-4000-8000-000000000001') then raise exception 'PRUEBA AUT2 · 4: se ha perdido «recibe la mercancía»'; end if;
end $$;
select public.conta_ajustes_compras_guardar('a0720000-0000-4000-8000-000000000003', false, false, 'Persona Inventada') is not null as guardado;
select pg_temp.es('4 · lo que se pone en una es suyo', '-d -d - xd');
do $$
declare r jsonb := public.conta_automatizacion_despacho_poner('c0e20000-0000-4000-8000-0000000000e0', false, true, 'Persona Inventada');
begin
  if (r->>'siguen')::int <> 3 or (r->>'cambian')::int <> 3 then raise exception 'PRUEBA AUT2 · 3: las cuentas no salen: %', r; end if;
end $$;
select pg_temp.es('3 · cambiar lo normal, solo en las que lo siguen', 'xd xd - -d');

-- 6 · Permisos.
select pg_temp.falla($$select public.conta_automatizacion_despacho_poner('c01a0000-0000-4000-8000-00000000000a', true, true)$$, 'administrador o un encargado');
select pg_temp.falla(format('select public.conta_automatizacion_seguir(%L, array[%L]::uuid[])', 'c0e20000-0000-4000-8000-0000000000e0',
  '00000000-0000-4000-8000-000000000abc'), 'no es de la cuenta');
select pg_temp.falla($$select public.conta_automatizacion_seguir('c0e20000-0000-4000-8000-0000000000e0', '{}')$$, 'ninguna empresa');
reset role;

-- 5 · La nueva nace siguiéndolo; al decir que es autónoma, toma el de los autónomos.
insert into public.company (id, account_id, legal_name, entity_kind) values ('a0720000-0000-4000-8000-000000000005', 'c0e20000-0000-4000-8000-0000000000e0', 'Nueva Inventada', 'company');
select pg_temp.es('5 · la nueva sigue al despacho', 'xd xd - -d xd');
insert into public.company_tax_profile (company_id, account_id, tax_regime) values ('a0720000-0000-4000-8000-000000000005', 'c0e20000-0000-4000-8000-0000000000e0', 'directa_normal')
  on conflict (company_id) do update set tax_regime = excluded.tax_regime;
select pg_temp.es('5 · y al ser autónoma toma el suyo', 'xd xd - -d -d');
update public.company_tax_profile set tax_regime = 'directa_normal' where company_id = 'a0720000-0000-4000-8000-000000000003';
select pg_temp.es('5 · la que tiene lo suyo no se mueve', 'xd xd - -d -d');

-- 7 · La vuelta atrás.
create temp table _aut2_fin on commit drop as select company_id, post_safe_invoices from public.company_purchase_setting;
\i supabase/vuelta-atras/20270101T1400_b8ucmc_aut2_lo_normal_del_despacho.down.sql
do $$ begin
  if (select h from _aut2_def) <> md5(pg_get_functiondef('public.conta_ajustes_compras_guardar(uuid,boolean,boolean,text)'::regprocedure)) then raise exception 'PRUEBA AUT2 · 7: la función no vuelve a ser la de antes'; end if;
  if to_regclass('public.conta_automatizacion_despacho') is not null or to_regprocedure('public._conta_automatizacion_toca(uuid)') is not null
     or exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'company_purchase_setting' and column_name = 'segun_despacho')
     or exists (select 1 from pg_trigger where tgname like 'conta_automatizacion_%') then raise exception 'PRUEBA AUT2 · 7: queda algo de lo nuevo'; end if;
  if exists (select 1 from _aut2_fin f join public.company_purchase_setting s using (company_id) where s.post_safe_invoices <> f.post_safe_invoices) then raise exception 'PRUEBA AUT2 · 7: alguna empresa cambia al volver atrás'; end if;
  raise notice 'PRUEBA AUT2 · 7: la vuelta atrás deja la función como estaba y a cada empresa con lo que hacía.';
end $$;
rollback;
