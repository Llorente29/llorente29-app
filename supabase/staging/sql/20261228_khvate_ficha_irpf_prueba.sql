-- supabase/staging/sql/20261228_khvate_ficha_irpf_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261228T0100 (la última nómina de la ficha, por NIF) y de su vuelta atrás.
-- En una transacción con ROLLBACK. Todo inventado (T11). Se puede pasar aunque la migración ya esté puesta.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '623d946a-a0ce-4f34-8c00-9761dfed8331', '00000000-0000-0000-0000-000000000001', 'f4e1c0b2-0000-4000-8000-000000000000')) then
    raise exception 'PRUEBA IRPF FICHA: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
\i supabase/migrations/20261228T0100_khvate_ficha_irpf_por_nif.sql
\i supabase/vuelta-atras/20261228T0100_khvate_ficha_irpf_por_nif.down.sql
\i supabase/migrations/20261228T0100_khvate_ficha_irpf_por_nif.sql
\i supabase/migrations/20261228T0100_khvate_ficha_irpf_por_nif.sql

select set_config('request.jwt.claims', '{"role":"service_role"}', true);
create function pg_temp.i(n text) returns uuid language sql immutable as $$ select ('5e5e0000-0000-4000-8000-0000000000' || n)::uuid $$;
create function pg_temp.como(p_user text, p_sql text) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.i(p_user), 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin execute p_sql into r; exception when others then perform set_config('role', 'none', true); perform set_config('request.jwt.claims', '{"role":"service_role"}', true); raise; end;
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  return r;
end $$;
create function pg_temp.falla(p_user text, q text, con text) returns void language plpgsql as $$
begin
  begin perform pg_temp.como(p_user, q);
  exception when others then
    if position(con in sqlerrm) > 0 then raise notice 'ok · rechazado: %', sqlerrm; return; end if;
    raise exception 'FALLA: falló con «%», no con «%»', sqlerrm, con;
  end;
  raise exception 'FALLA: no falló, se esperaba «%»: %', con, q;
end $$;
create function pg_temp.igual(p_que text, a text, b text) returns void language plpgsql as $$
begin
  if a is distinct from b then raise exception 'PRUEBA IRPF · %: salió «%» y se esperaba «%»', p_que, a, b; end if;
  raise notice 'ok · % = %', p_que, a;
end $$;
insert into public.accounts (id, name, slug, product_brand) values (pg_temp.i('a0'), 'Despacho de Prueba IRPF', 'prueba-irpf', 'sumied');
insert into public.company (id, account_id, legal_name, tax_id, is_active) values
  (pg_temp.i('c1'), pg_temp.i('a0'), 'Empresa A Inventada, S.L.', 'B00000111', true), (pg_temp.i('c2'), pg_temp.i('a0'), 'Empresa B Inventada, S.L.', 'B00000222', true);
insert into auth.users (id, email) select pg_temp.i(n), n || '@prueba-irpf.example' from unnest(array['e1']) n;
insert into public.user_profiles (user_id, account_id, role, active, display_name) values (pg_temp.i('e1'), pg_temp.i('a0'), 'admin', true, 'Admin A');
insert into public.lab_permiso (account_id, user_id) values (pg_temp.i('a0'), pg_temp.i('e1'));
-- Uno está en su empresa. Dos se corrigió de empresa: apunta al paquete de la A con un código que allí es de Uno. Tres no tiene NIF.
insert into public.employees (id, account_id, company_id, name, dni) values
  (pg_temp.i('11'), pg_temp.i('a0'), pg_temp.i('c1'), 'Persona Inventada Uno', '00000007F'),
  (pg_temp.i('12'), pg_temp.i('a0'), pg_temp.i('c2'), 'Persona Inventada Dos', '00000012N'),
  (pg_temp.i('13'), pg_temp.i('a0'), pg_temp.i('c1'), 'Persona Inventada Tres', null);
insert into public.lab_import_lote (id, account_id, company_id, fichero_nombre, fichero_huella, estado, subido_at, resumen) values
  (pg_temp.i('71'), pg_temp.i('a0'), pg_temp.i('c1'), 'uno.xlsx', 'h1', 'leido', now() - interval '2 days', '{"volcado": {}}'),
  (pg_temp.i('72'), pg_temp.i('a0'), pg_temp.i('c1'), 'dos.xlsx', 'h2', 'leido', now() - interval '1 day', '{"volcado": {}}'),
  (pg_temp.i('73'), pg_temp.i('a0'), pg_temp.i('c2'), 'otra.xlsx', 'h3', 'leido', now(), '{"volcado": {}}'),
  (pg_temp.i('74'), pg_temp.i('a0'), pg_temp.i('c1'), 'mal.xlsx', 'h4', 'deshecho', now(), '{"volcado": {}}');
create function pg_temp.fila(lote text, n int, nif text, mes int, retencion numeric) returns void language sql as $$
  insert into public.lab_import_fila (lote_id, account_id, hoja, fila_n, datos, huella) values (pg_temp.i(lote), pg_temp.i('a0'), 'nominas', n,
    jsonb_build_object('trabajador', 7, 'nif', nif, 'anio', 2026, 'mes', mes, 'recibo', 1, 'Retención', retencion, 'Base I.R.P.F.', 1000), lote || '-' || n) $$;
select pg_temp.fila('71', 1, '00000007-f', 5, 20), pg_temp.fila('72', 1, '00000007F', 5, 30), pg_temp.fila('73', 1, '00000012N', 4, 44), pg_temp.fila('74', 1, '00000007F', 9, 88);
insert into public.lab_persona (employee_id, account_id, company_id, codigo_cegid, lote_id, irpf_cegid_pct) values
  (pg_temp.i('11'), pg_temp.i('a0'), pg_temp.i('c1'), '7', pg_temp.i('71'), 2),
  (pg_temp.i('12'), pg_temp.i('a0'), pg_temp.i('c2'), '7', pg_temp.i('71'), 4),
  (pg_temp.i('13'), pg_temp.i('a0'), pg_temp.i('c1'), '8', pg_temp.i('71'), 6);

create function pg_temp.n(p_emp text) returns jsonb language sql as $$ select pg_temp.como('e1', format('select public.lab_ficha(%L)', pg_temp.i(p_emp))) -> 'irpf' -> 'nomina_cegid' $$;
select pg_temp.igual('Uno · periodo (el paquete deshecho no cuenta)', pg_temp.n('11') ->> 'periodo', '05/2026');
select pg_temp.igual('Uno · manda la última subida', pg_temp.n('11') ->> 'retencion', '30');
select pg_temp.igual('Dos · la suya, no la del mismo código', pg_temp.n('12') ->> 'retencion', '44');
select pg_temp.igual('Tres · sin NIF no sale ninguna', pg_temp.n('13') ->> 'periodo', null);
rollback;
