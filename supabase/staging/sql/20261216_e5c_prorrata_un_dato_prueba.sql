-- supabase/staging/sql/20261216_e5c_prorrata_un_dato_prueba.sql
--
-- SOLO STAGING. Prueba de la E5c (20261216T1500): la prorrata en un solo dato (company_tax_profile), por sus caminos
-- (regla 10), con \i dentro de la transacción y ROLLBACK: staging no cambia. En la cuenta del núcleo (semilla K02), como
-- el usuario de su gestoría; lo que se crea es inventado (T11).
--
--   1. El paso de la columna vieja al perfil: la gestoría (con perfil) con un 80 % en company.vat_prorrata_pct queda con
--      la casilla y el 80 % en company_tax_profile; la empresa de ejemplo (sin perfil, se le quita en la prueba) con un
--      33,5 %, con su perfil creado; las demás, como estaban (la del 38 % de la semilla P01, también).
--   2. company_tax_profile_prorrata_a_la_par: la casilla sin %, un % sin la casilla y el 100 %, rechazados; marcar con su
--      % y desmarcar sin %, admitidos (como guarda Parámetros, con el upsert del usuario).
--   3. conta_recibida_prorrata: marcada, dice el % del PERFIL (no el de la columna vieja); sin prorrata en el perfil, dice
--      que se deduce todo y lleva a Parámetros.
--   4. conta_empresa_prorrata (la del front de antes): escribe en el perfil, la casilla y el % juntos; 100 es sin prorrata;
--      otra cuenta, rechazada.
--   5. La vuelta atrás: las dos funciones como estaban (leen company.vat_prorrata_pct) y sin la restricción.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA E5c: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';

-- Lo de antes: la gestoría con un 80 % en la columna vieja; la empresa de ejemplo con un 33,5 % y sin perfil.
create temp table _e5c_antes on commit drop as
  select company_id, vat_prorata, vat_prorata_pct from public.company_tax_profile
   where company_id not in ('c0e20000-0000-4000-8000-0000000000e3', 'c0e20000-0000-4000-8000-0000000000e2');
update public.company set vat_prorrata_pct = 80 where id = 'c0e20000-0000-4000-8000-0000000000e3';
update public.company set vat_prorrata_pct = 33.5 where id = 'c0e20000-0000-4000-8000-0000000000e2';
update public.company_tax_profile set vat_prorata = false, vat_prorata_pct = null where company_id = 'c0e20000-0000-4000-8000-0000000000e3';
delete from public.company_tax_profile where company_id = 'c0e20000-0000-4000-8000-0000000000e2';

-- Una recibida sin contabilizar de la gestoría, para la casilla.
do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
begin
  insert into public.supplier (id, account_id, name, tax_id, country_code, vat_regime) values
    ('c0f5c000-0000-4000-8000-0000000000c1', a, 'Proveedor de Prueba E5c, S.L.', 'B00005500', 'ES', 'general');
  insert into public.supplier_invoice (id, account_id, company_id, supplier_id, doc_kind, invoice_number, invoice_date, status, source,
                                       tax_base_total, tax_total, grand_total, needs_review, created_by_name, created_at)
  values ('c0f5c000-0000-4000-8000-0000000000f1', a, emp, 'c0f5c000-0000-4000-8000-0000000000c1', 'invoice', 'E5C-PRORRATA', date '2026-11-05',
          'en_revision', 'manual', 100, 21, 121, true, 'prueba E5c', timestamptz '2026-11-05 10:00+01');
end $$;

\i supabase/migrations/20261216T1500_e5c_prorrata_un_dato.sql

-- 1 · El paso al perfil.
do $$
declare n int;
begin
  if not exists (select 1 from public.company_tax_profile where company_id = 'c0e20000-0000-4000-8000-0000000000e3' and vat_prorata and vat_prorata_pct = 80) then
    raise exception 'PRUEBA E5c · 1: el 80 %% de la gestoría no ha pasado al perfil';
  end if;
  if not exists (select 1 from public.company_tax_profile where company_id = 'c0e20000-0000-4000-8000-0000000000e2' and vat_prorata and vat_prorata_pct = 33.5
                    and account_id = 'c0e20000-0000-4000-8000-0000000000e0') then
    raise exception 'PRUEBA E5c · 1: la empresa sin perfil no tiene ahora el suyo con el 33,5 %%';
  end if;
  select count(*) into n from (select * from _e5c_antes except select company_id, vat_prorata, vat_prorata_pct from public.company_tax_profile) x;
  if n <> 0 then raise exception 'PRUEBA E5c · 1: se han movido % perfiles que no tenían nada que pasar', n; end if;
  raise notice 'PRUEBA E5c · 1: 80 %% y 33,5 %% (sin perfil: creado) al perfil; los demás (% perfiles, con el 38 %% de la P01), igual.', (select count(*) from _e5c_antes);
end $$;

-- 2 · La casilla y su %, a la par (como guarda Parámetros: el upsert del usuario de la gestoría).
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0';
begin
  begin
    update public.company_tax_profile set vat_prorata_pct = null where company_id = emp;
    raise exception 'PRUEBA E5c · 2: la casilla sin %% se ha admitido';
  exception when check_violation then raise notice 'PRUEBA E5c · 2: casilla sin %% → %', sqlerrm;
  end;
  begin
    update public.company_tax_profile set vat_prorata = false where company_id = emp;
    raise exception 'PRUEBA E5c · 2: un %% sin la casilla se ha admitido';
  exception when check_violation then raise notice 'PRUEBA E5c · 2: %% sin casilla → rechazado';
  end;
  begin
    update public.company_tax_profile set vat_prorata_pct = 100 where company_id = emp;
    raise exception 'PRUEBA E5c · 2: el 100 %% se ha admitido';
  exception when check_violation then raise notice 'PRUEBA E5c · 2: el 100 %% → rechazado';
  end;
  insert into public.company_tax_profile (company_id, account_id, vat_prorata, vat_prorata_pct) values (emp, a, false, null)
  on conflict (company_id) do update set vat_prorata = excluded.vat_prorata, vat_prorata_pct = excluded.vat_prorata_pct;
  if exists (select 1 from public.company_tax_profile where company_id = emp and (vat_prorata or vat_prorata_pct is not null)) then
    raise exception 'PRUEBA E5c · 2: desmarcar desde Parámetros no ha quitado la prorrata';
  end if;
  insert into public.company_tax_profile (company_id, account_id, vat_prorata, vat_prorata_pct) values (emp, a, true, 75.5)
  on conflict (company_id) do update set vat_prorata = excluded.vat_prorata, vat_prorata_pct = excluded.vat_prorata_pct;
  if not exists (select 1 from public.company_tax_profile where company_id = emp and vat_prorata and vat_prorata_pct = 75.5) then
    raise exception 'PRUEBA E5c · 2: marcar con el 75,5 %% desde Parámetros no se ha guardado';
  end if;
  raise notice 'PRUEBA E5c · 2: desmarcar y marcar con su %% (upsert de Parámetros), sí; casilla sin %%, %% sin casilla y 100 %%, no.';
end $$;

-- 3 · La casilla de la recibida dice el % del perfil (75,5), no el de la columna vieja (80).
do $$
declare f constant uuid := 'c0f5c000-0000-4000-8000-0000000000f1'; r jsonb;
begin
  r := public.conta_recibida_prorrata(f, true, 'Prueba E5c');
  if r ->> 'texto' not like '%se deduce el 75,5 %%%' then raise exception 'PRUEBA E5c · 3: no dice el %% del perfil (%)', r ->> 'texto'; end if;
  raise notice 'PRUEBA E5c · 3: marcada → %', r ->> 'texto';
  r := public.conta_recibida_prorrata(f, false, 'Prueba E5c');
  update public.company_tax_profile set vat_prorata = false, vat_prorata_pct = null where company_id = 'c0e20000-0000-4000-8000-0000000000e3';
  r := public.conta_recibida_prorrata(f, true, 'Prueba E5c');
  if r ->> 'texto' not like '%no tiene prorrata (Definiciones › Parámetros)%' then raise exception 'PRUEBA E5c · 3: sin prorrata en el perfil (%)', r ->> 'texto'; end if;
  raise notice 'PRUEBA E5c · 3: sin prorrata → %', r ->> 'texto';
end $$;

-- 4 · La función del front de antes escribe en el perfil.
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; r jsonb;
begin
  r := public.conta_empresa_prorrata(emp, 60);
  if not exists (select 1 from public.company_tax_profile where company_id = emp and vat_prorata and vat_prorata_pct = 60) then
    raise exception 'PRUEBA E5c · 4: el 60 %% no está en el perfil (%)', r;
  end if;
  if (select vat_prorrata_pct from public.company where id = emp) is distinct from 80 then
    raise exception 'PRUEBA E5c · 4: ha escrito en la columna vieja';
  end if;
  r := public.conta_empresa_prorrata(emp, 100);
  if exists (select 1 from public.company_tax_profile where company_id = emp and (vat_prorata or vat_prorata_pct is not null)) then
    raise exception 'PRUEBA E5c · 4: el 100 %% no deja el perfil sin prorrata';
  end if;
  r := public.conta_empresa_prorrata(emp, null);
  if r ->> 'texto' not like 'No había nada%' then raise exception 'PRUEBA E5c · 4: vacío sobre vacío ha guardado algo (%)', r; end if;
  begin
    perform public.conta_empresa_prorrata((select id from public.company where account_id = 'c01a0000-0000-4000-8000-00000000000a' limit 1), 50);
    raise exception 'PRUEBA E5c · 4: la prorrata de otra cuenta se ha cambiado';
  exception when insufficient_privilege then raise notice 'PRUEBA E5c · 4: otra cuenta → %', sqlerrm;
  end;
  raise notice 'PRUEBA E5c · 4: conta_empresa_prorrata escribe la casilla y el %% en el perfil; 100 es sin prorrata.';
end $$;
reset role;
select set_config('request.jwt.claims', '', true);

-- 5 · La vuelta atrás.
set constraints all immediate;
\i supabase/vuelta-atras/20261216T1500_e5c_prorrata_un_dato.down.sql
do $$ begin
  if exists (select 1 from pg_constraint where conname = 'company_tax_profile_prorrata_a_la_par') then
    raise exception 'PRUEBA E5c · 5: la vuelta atrás no quita la restricción';
  end if;
  if strpos(pg_get_functiondef('public.conta_recibida_prorrata(uuid,boolean,text)'::regprocedure), 'company_tax_profile') > 0
     or strpos(pg_get_functiondef('public.conta_empresa_prorrata(uuid,numeric)'::regprocedure), 'company_tax_profile') > 0 then
    raise exception 'PRUEBA E5c · 5: las funciones no han vuelto a las de la K13r';
  end if;
  raise notice 'PRUEBA E5c · 5: la vuelta atrás devuelve las dos funciones a la K13r y quita la restricción.';
end $$;

rollback;
