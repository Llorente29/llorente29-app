-- supabase/staging/sql/20261229_kw505m_misma_persona_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261229T0910 (LAB3f · _lab_misma_persona) y de su vuelta atrás. En una transacción con ROLLBACK. Todo inventado (T11).
-- Se puede pasar aunque la migración ya esté puesta. Se lanza desde la raíz del repositorio. Lo demás de «igual que en Cegid» lo prueba la de la 0800.
-- sin usuario: _lab_misma_persona es solo del servidor; que nadie más la puede llamar se comprueba abajo.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '623d946a-a0ce-4f34-8c00-9761dfed8331', '00000000-0000-0000-0000-000000000001', 'f4e1c0b2-0000-4000-8000-000000000000')) then
    raise exception 'PRUEBA Misma persona: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select exists (select 1 from public.funcion_respaldo where firma = 'public._lab_misma_persona(uuid,jsonb)' and migracion = '20261229T0910') as ya_esta \gset
\if :ya_esta
\i supabase/vuelta-atras/20261229T0910_kw505m_misma_persona_por_nacimiento.down.sql
\endif
select md5(prosrc) as antes from pg_proc where oid = 'public._lab_misma_persona(uuid,jsonb)'::regprocedure \gset
\i supabase/migrations/20261229T0910_kw505m_misma_persona_por_nacimiento.sql
\i supabase/vuelta-atras/20261229T0910_kw505m_misma_persona_por_nacimiento.down.sql
select md5(prosrc) = :'antes' as igual from pg_proc where oid = 'public._lab_misma_persona(uuid,jsonb)'::regprocedure \gset
\if :igual
\else
  do $$ begin raise exception 'Misma persona: la vuelta atrás no la deja como estaba'; end $$;
\endif
\i supabase/migrations/20261229T0910_kw505m_misma_persona_por_nacimiento.sql

create function pg_temp.igual(p_que text, a text, b text) returns void language plpgsql as $$
begin
  if a is distinct from b then raise exception 'PRUEBA Misma persona · %: salió «%» y se esperaba «%»', p_que, a, b; end if;
  raise notice 'ok · % = %', p_que, a;
end $$;
insert into public.accounts (id, name, slug, product_brand) values ('3f3f0000-0000-4000-8000-0000000000a0', 'Despacho de Prueba Misma', 'prueba-lab3f-misma', 'sumied');
insert into public.employees (id, account_id, name, dni, birth_date, active) values ('3f3f0000-0000-4000-8000-0000000000e1', '3f3f0000-0000-4000-8000-0000000000a0', 'UNO INVENTADO', '00000001R', '1990-01-01', true);
create function pg_temp.es(p jsonb) returns text language sql as $$
  select public._lab_misma_persona('3f3f0000-0000-4000-8000-0000000000e1', '{"nif":"00000001R","nombre":"UNO","apellido1":"INVENTADO","nacimiento":"1990-01-01"}'::jsonb || p)::text $$;
select pg_temp.igual('igual en todo', pg_temp.es('{}'), 'true');
select pg_temp.igual('mismo NIF y nacimiento, con otro nombre de pila', pg_temp.es('{"nombre":"UNAI"}'), 'true');
select pg_temp.igual('mismo NIF y nombre, sin nacimiento', pg_temp.es('{"nacimiento":null}'), 'true');
select pg_temp.igual('el NIF de otro, mal puesto', pg_temp.es('{"nombre":"DOS","nacimiento":"1991-01-01"}'), 'false');
select pg_temp.igual('y sin nacimiento, tampoco', pg_temp.es('{"nombre":"DOS","nacimiento":null}'), 'false');
select pg_temp.igual('otro NIF y otro nombre, con el mismo nacimiento', pg_temp.es('{"nif":"00000002W","nombre":"DOS"}'), 'false');
insert into public.lab_persona (employee_id, account_id, naf) values ('3f3f0000-0000-4000-8000-0000000000e1', '3f3f0000-0000-4000-8000-0000000000a0', '280000000192');
select pg_temp.igual('mismo NIF y nacimiento, con otro nombre y otra afiliación', pg_temp.es('{"nombre":"DOS","naf":"280000000293"}'), 'false');
select pg_temp.igual('y si en Cegid falta la afiliación, basta el nacimiento', pg_temp.es('{"nombre":"UNAI"}'), 'true');
select pg_temp.igual('sigue siendo solo del servidor', has_function_privilege('authenticated', 'public._lab_misma_persona(uuid,jsonb)', 'execute')::text || has_function_privilege('anon', 'public._lab_misma_persona(uuid,jsonb)', 'execute')::text, 'falsefalse');

rollback;
