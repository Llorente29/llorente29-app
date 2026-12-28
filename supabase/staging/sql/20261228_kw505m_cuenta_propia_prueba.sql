-- supabase/staging/sql/20261228_kw505m_cuenta_propia_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261228T1700 (LAB3f · _lab_cegid_pedir no lee las empresas con su propia cuenta) y de su vuelta atrás.
-- En una transacción con ROLLBACK. Todo inventado (T11). Se puede pasar aunque la migración ya esté puesta. Se lanza desde la raíz del repositorio.
-- sin usuario: _lab_cegid_pedir es solo del servidor; quién puede llamarla lo prueba la de la 1530.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '623d946a-a0ce-4f34-8c00-9761dfed8331', '00000000-0000-0000-0000-000000000001', 'f4e1c0b2-0000-4000-8000-000000000000')) then
    raise exception 'PRUEBA Actualizar: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select exists (select 1 from public.funcion_respaldo where firma = 'public._lab_cegid_pedir(uuid,uuid,boolean)' and migracion = '20261228T1700') as ya_esta \gset
\if :ya_esta
\i supabase/vuelta-atras/20261228T1700_kw505m_cegid_cuenta_propia.down.sql
\endif
select md5(prosrc) as antes from pg_proc where oid = 'public._lab_cegid_pedir(uuid,uuid,boolean)'::regprocedure \gset
\i supabase/migrations/20261228T1700_kw505m_cegid_cuenta_propia.sql
\i supabase/vuelta-atras/20261228T1700_kw505m_cegid_cuenta_propia.down.sql
select md5(prosrc) = :'antes' as igual from pg_proc where oid = 'public._lab_cegid_pedir(uuid,uuid,boolean)'::regprocedure \gset
\if :igual
\else
  do $$ begin raise exception 'Cuenta propia: la vuelta atrás no la deja como estaba'; end $$;
\endif
\i supabase/migrations/20261228T1700_kw505m_cegid_cuenta_propia.sql

create function pg_temp.i(n text) returns uuid language sql immutable as $$ select ('3f3f0000-0000-4000-8000-0000000000' || n)::uuid $$;
create function pg_temp.igual(p_que text, a text, b text) returns void language plpgsql as $$
begin
  if a is distinct from b then raise exception 'PRUEBA Cuenta propia · %: salió «%» y se esperaba «%»', p_que, a, b; end if;
  raise notice 'ok · % = %', p_que, a;
end $$;
insert into public.accounts (id, name, slug, product_brand) values (pg_temp.i('a1'), 'Despacho de Prueba Cuenta Propia', 'prueba-lab3f-cp', 'sumied'), (pg_temp.i('b1'), 'Cliente con Cuenta de Prueba', 'prueba-lab3f-cp-b', null);
insert into public.company (id, account_id, legal_name, tax_id, is_active) values (pg_temp.i('c4'), pg_temp.i('a1'), 'Empresa Inventada, S.L.', 'B00000111', true), (pg_temp.i('c6'), pg_temp.i('a1'), 'Tercera Empresa Inventada, S.L.', 'B00000333', true), (pg_temp.i('c5'), pg_temp.i('b1'), 'Otra Empresa Inventada, S.L.', 'B00000222', true);
insert into public.conta_despacho_empresa (id, account_id, codigo, company_id) values (pg_temp.i('d5'), pg_temp.i('a1'), '9101', pg_temp.i('c4')), (pg_temp.i('d6'), pg_temp.i('a1'), '9102', pg_temp.i('c5'));
insert into public.lab_import_lote (id, account_id, formato, via, estado, fichero_nombre, fichero_huella, subido_por) values
  (pg_temp.i('f1'), pg_temp.i('a1'), 'listado', 'conexion', 'ensayado', 'Conexión con Cegid · Empresa Inventada (9101)', repeat('a1', 32), null), (pg_temp.i('f2'), pg_temp.i('a1'), 'listado', 'conexion', 'ensayado', 'Conexión con Cegid · Otra (9102)', repeat('b2', 32), null);
insert into public.lab_import_fila (lote_id, account_id, hoja, fila_n, datos, huella) values (pg_temp.i('f1'), pg_temp.i('a1'), 'trabajadores', 1, '{"Código":"1"}', 'h'), (pg_temp.i('f2'), pg_temp.i('a1'), 'trabajadores', 1, '{"Código":"1"}', 'h');

select pg_temp.igual('se pide', public._lab_cegid_pedir(pg_temp.i('a1'), null, false)::text, 'true');
select pg_temp.igual('la suya se lee; la que tiene cuenta propia, no, y se dice', (select string_agg(codigo || ' ' || estado || ' ' || coalesce(left(motivo, 32), '-'), ', ' order by codigo) from public.lab_cegid_empresa where account_id = pg_temp.i('a1')), '9101 pendiente -, 9102 fallo Tiene su propia cuenta en Folvy:');
select pg_temp.igual('lo leído de ella se borra, y solo eso', (select string_agg(l.estado || ' ' || (select count(*) from public.lab_import_fila f where f.lote_id = l.id), ', ' order by l.id) from public.lab_import_lote l where l.account_id = pg_temp.i('a1')), 'ensayado 1, descartado 0');
update public.lab_cegid_empresa set cuenta = '{"personas":1}', revisar = '[{"fila":1,"codigo":1,"que":"duda"}]' where account_id = pg_temp.i('a1');
update public.lab_cegid_vuelta set acabada_en = now() where account_id = pg_temp.i('a1');
select pg_temp.igual('en la de la mañana, igual', public._lab_cegid_pedir(pg_temp.i('a1'), null, true)::text || (select string_agg(' ' || estado, '' order by codigo) from public.lab_cegid_empresa where account_id = pg_temp.i('a1')), 'true pendiente fallo');
select pg_temp.igual('y de una lectura de antes no queda nada por revisar', (select string_agg(jsonb_array_length(revisar)::text, ',' order by codigo) from public.lab_cegid_empresa where account_id = pg_temp.i('a1')), '1,0');

rollback;
