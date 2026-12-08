-- supabase/staging/sql/20261216_e7a_empresas_del_despacho_prueba.sql
--
-- SOLO STAGING. Prueba de la tanda E7a (20261216T0100, 0101 y 0102: «Selección de empresa» y Despacho › Empresas), con
-- \i dentro de la transacción y ROLLBACK: staging no cambia. Con la asesoría de la semilla P01 (Asesoría de Prueba Centro,
-- …a0, despacho desde tax_advisor_since; su administradora …a1 y su encargada …a2) y la cuenta del núcleo (…e0, sin
-- despacho; su persona …e1):
--   1. La 0100: el ajuste de fábrica en todas las cuentas ('sumied'), las dos tablas (vaciadas dentro del ROLLBACK si la
--      tanda ya iba de verdad en staging); nada más cambia.
--   2. La 0101: una fila por cada empresa de la propia cuenta de cada despacho (la de P01), ninguna de una cuenta que no
--      es despacho; pasarla dos veces deja lo mismo.
--   3. La 0102: en staging no está QBO; no cambia ninguna cuenta.
--   4. La administradora del despacho: la lista con su despacho y su empresa; la estrella y «la he abierto»; las personas
--      del despacho; el responsable (una de fuera, no); el ajuste. La encargada no cambia el ajuste.
--   5. Sin despacho (la persona del núcleo): las empresas de su cuenta, sin despacho; la estrella de una empresa que no es de su
--      lista, no; el responsable de un despacho que no es suyo, no.
--   6. Las tres vueltas atrás (0102, 0101, 0100): todo como estaba.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA E7A: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if not exists (select 1 from public.accounts where id = 'd5ac0000-0000-4000-8000-0000000000a0' and tax_advisor_since is not null) then
    raise exception 'PRUEBA E7A: falta la asesoría de la semilla P01 (despacho). Pasa la semilla antes.';
  end if;
end $$;
create temp table _antes on commit drop as select id, name from public.accounts;

-- 1 · La 0100 ──────────────────────────────────────────────────────────────────────────────────────────────────────────
\i supabase/migrations/20261216T0100_e7a_empresas_del_despacho.sql
-- La tanda solo añade y va de verdad en staging (antes de esta prueba, en la misma transacción, o de un run anterior):
-- lo que hayan dejado las e2e o la 0101 se quita aquí, dentro del ROLLBACK, para empezar de cero. Staging no cambia.
delete from public.conta_empresa_usuario;
delete from public.conta_despacho_empresa;
update public.accounts set despacho_empresas_de = 'sumied' where despacho_empresas_de <> 'sumied';
do $$
declare v_n int;
begin
  select count(*) into v_n from public.accounts where despacho_empresas_de <> 'sumied';
  if v_n <> 0 then raise exception 'PRUEBA E7A 1a: % cuentas sin el ajuste de fábrica.', v_n; end if;
  if exists (select 1 from public.conta_despacho_empresa) or exists (select 1 from public.conta_empresa_usuario) then
    raise exception 'PRUEBA E7A 1b: las tablas nuevas no nacen vacías.';
  end if;
  select count(*) into v_n from public.accounts a join _antes b using (id) where a.name is distinct from b.name;
  if v_n <> 0 then raise exception 'PRUEBA E7A 1c: la 0100 ha cambiado % cuentas.', v_n; end if;
end $$;

-- 2 · La 0101 ──────────────────────────────────────────────────────────────────────────────────────────────────────────
\i supabase/migrations/20261216T0101_e7a_empresas_del_despacho_datos.sql
do $$
declare v_propias int; v_filas int;
begin
  select count(*) into v_propias from public.company c join public.accounts a on a.id = c.account_id where a.tax_advisor_since is not null and a.deleted_at is null;
  select count(*) into v_filas from public.conta_despacho_empresa d join public.company c on c.id = d.company_id and c.account_id = d.account_id;
  if v_filas <> v_propias then raise exception 'PRUEBA E7A 2a: % empresas propias de despachos y % filas.', v_propias, v_filas; end if;
  if not exists (select 1 from public.conta_despacho_empresa where account_id = 'd5ac0000-0000-4000-8000-0000000000a0' and company_id = 'd5ac0000-0000-4000-8000-0000000000a9') then
    raise exception 'PRUEBA E7A 2b: falta la empresa de la asesoría P01.';
  end if;
  if exists (select 1 from public.conta_despacho_empresa d join public.accounts a on a.id = d.account_id where a.tax_advisor_since is null) then
    raise exception 'PRUEBA E7A 2c: hay filas de una cuenta que no es despacho.';
  end if;
end $$;
create temp table _filas on commit drop as select account_id, company_id, codigo, origen, party_id from public.conta_despacho_empresa;
\i supabase/migrations/20261216T0101_e7a_empresas_del_despacho_datos.sql
do $$ begin
  if (select count(*) from public.conta_despacho_empresa) <> (select count(*) from _filas) then
    raise exception 'PRUEBA E7A 2d: pasar la 0101 dos veces no deja lo mismo.';
  end if;
end $$;

-- 3 · La 0102 ──────────────────────────────────────────────────────────────────────────────────────────────────────────
\i supabase/migrations/20261216T0102_e7a_qbo_empresas_de_erp10.sql
do $$ begin
  if exists (select 1 from public.accounts where despacho_empresas_de <> 'sumied') then raise exception 'PRUEBA E7A 3: la 0102 ha cambiado una cuenta.'; end if;
end $$;

-- 4 · La administradora del despacho ───────────────────────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', '{"sub": "d5ac0000-0000-4000-8000-0000000000a1", "role": "authenticated"}', true);
set local role authenticated;
do $$
declare
  d constant uuid := 'd5ac0000-0000-4000-8000-0000000000a0';
  emp constant uuid := 'd5ac0000-0000-4000-8000-0000000000a9';
  marta constant uuid := 'd5ac0000-0000-4000-8000-0000000000a2';
  l jsonb; f jsonb; r jsonb;
begin
  l := public.conta_seleccion_empresas();
  if (l->'despacho'->>'id')::uuid is distinct from d then raise exception 'PRUEBA E7A 4a: la lista no es la de su despacho: %', l->'despacho'; end if;
  if (l->'despacho'->>'administrador')::boolean is not true then raise exception 'PRUEBA E7A 4b: no sale como administradora.'; end if;
  select x into f from jsonb_array_elements(l->'empresas') x where (x->>'empresa')::uuid = emp;
  if f is null or (f->>'puede_abrir')::boolean is not true or (f->>'fijada')::boolean then raise exception 'PRUEBA E7A 4c: su empresa no sale bien: %', f; end if;

  perform public.conta_empresa_fijar(emp, true);
  perform public.conta_empresa_abierta(emp);
  select x into f from jsonb_array_elements(public.conta_seleccion_empresas()->'empresas') x where (x->>'empresa')::uuid = emp;
  if (f->>'fijada')::boolean is not true or f->>'abierta_en' is null or f->>'ultima_en' is null then raise exception 'PRUEBA E7A 4d: ni fijada ni abierta: %', f; end if;

  if not exists (select 1 from jsonb_array_elements(public.conta_despacho_responsables(d)) p where (p->>'id')::uuid = marta) then
    raise exception 'PRUEBA E7A 4e: Marta no sale entre las personas del despacho.';
  end if;
  r := public.conta_despacho_empresa_responsable(d, emp, marta);
  if r->>'texto' not like 'Responsable: %' then raise exception 'PRUEBA E7A 4f: %', r; end if;
  select x into f from jsonb_array_elements(public.conta_seleccion_empresas()->'empresas') x where (x->>'empresa')::uuid = emp;
  if (f->>'responsable')::uuid is distinct from marta or f->>'responsable_nombre' is null then raise exception 'PRUEBA E7A 4g: sin su responsable: %', f; end if;
  begin
    perform public.conta_despacho_empresa_responsable(d, emp, 'c0e20000-0000-4000-8000-0000000000e1');
    raise exception 'PRUEBA E7A 4h: ha dejado poner de responsable a alguien de fuera.';
  exception when sqlstate '22023' then null;
  end;
  r := public.conta_despacho_empresas_de_poner(d, 'erp10');
  if r->>'empresas_de' <> 'erp10' then raise exception 'PRUEBA E7A 4i: %', r; end if;
  begin
    perform public.conta_despacho_empresa_enlazar(d, emp, emp);
    raise exception 'PRUEBA E7A 4j: ha dejado enlazar una empresa de la propia cuenta del despacho.';
  exception when sqlstate '22023' then null;
  end;
end $$;
select set_config('request.jwt.claims', '{"sub": "d5ac0000-0000-4000-8000-0000000000a2", "role": "authenticated"}', true);
do $$ begin
  begin
    perform public.conta_despacho_empresas_de_poner('d5ac0000-0000-4000-8000-0000000000a0', 'sumied');
    raise exception 'PRUEBA E7A 4k: la encargada ha cambiado el ajuste del despacho.';
  exception when sqlstate '42501' then null;
  end;
end $$;

-- 5 · Sin despacho (la persona del núcleo) ─────────────────────────────────────────────────────────────────────────────
reset role;
select set_config('prueba.empresas_nucleo', (select count(*)::text from public.company where account_id = 'c0e20000-0000-4000-8000-0000000000e0'), true);
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "c0e20000-0000-4000-8000-0000000000e1", "role": "authenticated"}', true);
do $$
declare l jsonb;
begin
  l := public.conta_seleccion_empresas();
  if l->'despacho' <> 'null'::jsonb then raise exception 'PRUEBA E7A 5a: sale un despacho: %', l->'despacho'; end if;
  if jsonb_array_length(l->'empresas') <> current_setting('prueba.empresas_nucleo')::int then
    raise exception 'PRUEBA E7A 5b: % empresas, y son %.', jsonb_array_length(l->'empresas'), current_setting('prueba.empresas_nucleo');
  end if;
  if exists (select 1 from jsonb_array_elements(l->'empresas') x where (x->>'cuenta')::uuid <> 'c0e20000-0000-4000-8000-0000000000e0' or (x->>'puede_abrir')::boolean is not true) then
    raise exception 'PRUEBA E7A 5c: una empresa que no es suya o que no puede abrir.';
  end if;
  begin
    perform public.conta_empresa_fijar('d5ac0000-0000-4000-8000-0000000000a9', true);
    raise exception 'PRUEBA E7A 5d: ha fijado una empresa que no es de su lista.';
  exception when sqlstate '42501' then null;
  end;
  begin
    perform public.conta_despacho_empresa_responsable('d5ac0000-0000-4000-8000-0000000000a0', 'd5ac0000-0000-4000-8000-0000000000a9', null);
    raise exception 'PRUEBA E7A 5e: ha cambiado el responsable de un despacho que no es suyo.';
  exception when sqlstate '42501' then null;
  end;
  if exists (select 1 from public.conta_despacho_empresa) then raise exception 'PRUEBA E7A 5f: ve filas de un despacho que no es suyo.'; end if;
end $$;
select set_config('request.jwt.claims', '', true);
reset role;

-- 6 · Las vueltas atrás (0102, 0101, 0100) ─────────────────────────────────────────────────────────────────────────────
\i supabase/vuelta-atras/20261216T0102_e7a_qbo_empresas_de_erp10.down.sql
\i supabase/vuelta-atras/20261216T0101_e7a_empresas_del_despacho_datos.down.sql
do $$ begin
  -- La que tocó la persona (responsable) se queda; las demás que puso la 0101, fuera.
  if (select count(*) from public.conta_despacho_empresa) <> 1 then raise exception 'PRUEBA E7A 6a: la vuelta atrás de la 0101 no deja solo la cambiada.'; end if;
end $$;
\i supabase/vuelta-atras/20261216T0100_e7a_empresas_del_despacho.down.sql
do $$ begin
  if to_regclass('public.conta_despacho_empresa') is not null or to_regclass('public.conta_empresa_usuario') is not null then
    raise exception 'PRUEBA E7A 6b: quedan tablas.';
  end if;
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'accounts' and column_name = 'despacho_empresas_de') then
    raise exception 'PRUEBA E7A 6c: queda el ajuste.';
  end if;
  if exists (select 1 from pg_proc where proname in ('conta_seleccion_empresas', 'conta_empresa_fijar', 'conta_empresa_abierta', 'conta_despacho_responsables',
      'conta_despacho_empresa_responsable', 'conta_despacho_empresa_enlazar', 'conta_despacho_empresas_de_poner', '_conta_mi_despacho', '_conta_es_de_la_cuenta',
      '_conta_empresa_en_mi_lista', '_conta_despacho_fila')) then
    raise exception 'PRUEBA E7A 6d: quedan funciones.';
  end if;
end $$;
select 'PRUEBA E7A: todo bien' as resultado;
rollback;
