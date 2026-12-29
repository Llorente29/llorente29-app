-- supabase/staging/sql/20261229_x4pw9k_ficha_igual_cegid_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261229T1000 (LAB3g · _lab_cegid_ficha) y de su vuelta atrás. En una transacción con ROLLBACK. Todo inventado (T11).
-- Se puede pasar aunque la migración ya esté puesta. Se lanza desde la raíz del repositorio.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '623d946a-a0ce-4f34-8c00-9761dfed8331', '00000000-0000-0000-0000-000000000001', 'f4e1c0b2-0000-4000-8000-000000000000')) then
    raise exception 'PRUEBA Ficha igual que Cegid: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select exists (select 1 from public.funcion_respaldo where firma = 'public._lab_cegid_listado(uuid,text,jsonb)' and migracion = '20261229T1000') as ya_esta \gset
\if :ya_esta
\i supabase/vuelta-atras/20261229T1000_x4pw9k_ficha_igual_cegid.down.sql
\endif
select md5(prosrc) as antes from pg_proc where oid = 'public._lab_cegid_listado(uuid,text,jsonb)'::regprocedure \gset
\i supabase/migrations/20261229T1000_x4pw9k_ficha_igual_cegid.sql
\i supabase/vuelta-atras/20261229T1000_x4pw9k_ficha_igual_cegid.down.sql
select md5(prosrc) = :'antes' as igual from pg_proc where oid = 'public._lab_cegid_listado(uuid,text,jsonb)'::regprocedure \gset
\if :igual
\else
  do $$ begin raise exception 'Ficha igual que Cegid: la vuelta atrás no la deja como estaba'; end $$;
\endif
\i supabase/migrations/20261229T1000_x4pw9k_ficha_igual_cegid.sql
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

create function pg_temp.igual(p_que text, a text, b text) returns void language plpgsql as $$
begin
  if a is distinct from b then raise exception 'PRUEBA Ficha igual que Cegid · %: salió «%» y se esperaba «%»', p_que, a, b; end if;
  raise notice 'ok · % = %', p_que, a;
end $$;

insert into public.accounts (id, name, slug, product_brand) values ('3f3f1000-0000-4000-8000-0000000000a0', 'Despacho de Prueba Ficha', 'prueba-lab3g-ficha', 'sumied');
insert into public.employees (id, account_id, name, dni, birth_date, active) values
  ('3f3f1000-0000-4000-8000-0000000000e1', '3f3f1000-0000-4000-8000-0000000000a0', 'UNO INVENTADO', '00000001R', '1990-01-01', true),
  ('3f3f1000-0000-4000-8000-0000000000e2', '3f3f1000-0000-4000-8000-0000000000a0', 'DOS INVENTADO', '00000002W', '1991-01-01', false),
  ('3f3f1000-0000-4000-8000-0000000000e3', '3f3f1000-0000-4000-8000-0000000000a0', 'TRES INVENTADO', '00000003A', '1992-01-01', true);
insert into public.lab_persona (employee_id, account_id) select id, account_id from public.employees where account_id = '3f3f1000-0000-4000-8000-0000000000a0';
insert into public.lab_contrato (account_id, employee_id, numero, clave, fecha_alta, origen)
  select account_id, id, 'A1', '402', '2024-01-01', 'sumied' from public.employees where account_id = '3f3f1000-0000-4000-8000-0000000000a0';
insert into public.lab_persona_concepto (account_id, employee_id, concepto_codigo, concepto_nombre, importe, periodicidad, origen, vigente_desde)
  values ('3f3f1000-0000-4000-8000-0000000000a0', '3f3f1000-0000-4000-8000-0000000000e1', '1', 'SALARIO', 100, 'mes', 'pactado', '2024-01-01'),
         ('3f3f1000-0000-4000-8000-0000000000a0', '3f3f1000-0000-4000-8000-0000000000e3', '1', 'SALARIO', 50, 'mes', 'pactado', '2024-01-01');
insert into public.lab_import_lote (id, account_id, origen, fichero_nombre, fichero_huella, estado, formato, via)
  values ('3f3f1000-0000-4000-8000-0000000000b1', '3f3f1000-0000-4000-8000-0000000000a0', 'listado', 'Conexión con Cegid · Empresa Inventada (9999)', 'prueba-lab3g', 'ensayado', 'listado', 'conexion');
insert into public.lab_import_fila (lote_id, account_id, hoja, fila_n, datos, huella, accion, destino_tabla, destino_id) values
  ('3f3f1000-0000-4000-8000-0000000000b1', '3f3f1000-0000-4000-8000-0000000000a0', 'trabajadores', 1,
   '{"IRPF del contrato (%)":"12.5","Sueldo del contrato":"[{\"codigo\":1,\"nombre\":\"SALARIO\",\"importe\":1221,\"modalidad\":2},{\"codigo\":60,\"nombre\":\"P.P EXTRAS\",\"importe\":203.5,\"modalidad\":2},{\"codigo\":9,\"nombre\":\"DIETAS\",\"importe\":20,\"modalidad\":3}]"}', 'p1', 'completar', 'employees', '3f3f1000-0000-4000-8000-0000000000e1'),
  ('3f3f1000-0000-4000-8000-0000000000b1', '3f3f1000-0000-4000-8000-0000000000a0', 'trabajadores', 2,
   '{"Baja":"2024-06-01","IRPF del contrato (%)":"9","Sueldo del contrato":"[{\"codigo\":1,\"nombre\":\"X\",\"importe\":5,\"modalidad\":2}]"}', 'p2', 'igual', 'employees', '3f3f1000-0000-4000-8000-0000000000e2'),
  ('3f3f1000-0000-4000-8000-0000000000b1', '3f3f1000-0000-4000-8000-0000000000a0', 'trabajadores', 3,
   '{"Sueldo del contrato":"[{\"codigo\":9,\"nombre\":\"DIETAS\",\"importe\":20,\"modalidad\":3}]"}', 'p3', 'igual', 'employees', '3f3f1000-0000-4000-8000-0000000000e3');

select pg_temp.igual('primera pasada: un IRPF y un sueldo', public._lab_cegid_ficha('3f3f1000-0000-4000-8000-0000000000b1')::text,
  '{"irpf": 1, "sueldos": 1, "personas": 2, "lineas_sin_traer": 2}');
select pg_temp.igual('segunda pasada: nada que cambiar', public._lab_cegid_ficha('3f3f1000-0000-4000-8000-0000000000b1')::text,
  '{"irpf": 0, "sueldos": 0, "personas": 2, "lineas_sin_traer": 2}');
select pg_temp.igual('IRPF', (select irpf_cegid_pct::text from public.lab_persona where employee_id = '3f3f1000-0000-4000-8000-0000000000e1'), '12.5');
select pg_temp.igual('el de baja, sin tocar', (select coalesce(irpf_cegid_pct::text, '-') from public.lab_persona where employee_id = '3f3f1000-0000-4000-8000-0000000000e2'), '-');
select pg_temp.igual('conceptos abiertos del primero', (select string_agg(concepto_codigo || '=' || importe, ',' order by concepto_codigo) from public.lab_persona_concepto
  where employee_id = '3f3f1000-0000-4000-8000-0000000000e1' and vigente_hasta is null), '1=1221.00,60=203.50');
select pg_temp.igual('el de antes, cerrado y no borrado', (select count(*)::text from public.lab_persona_concepto where employee_id = '3f3f1000-0000-4000-8000-0000000000e1' and vigente_hasta is not null), '1');
select pg_temp.igual('sin conceptos mensuales, no se borra su sueldo', (select string_agg(concepto_codigo || '=' || importe, ',') from public.lab_persona_concepto
  where employee_id = '3f3f1000-0000-4000-8000-0000000000e3' and vigente_hasta is null), '1=50');
select pg_temp.igual('queda en el historial', (select count(*)::text from public.lab_cambio where employee_id = '3f3f1000-0000-4000-8000-0000000000e1' and motivo = 'Listado de Cegid'), '2');
select pg_temp.igual('solo del servidor', has_function_privilege('authenticated', 'public._lab_cegid_ficha(uuid)', 'execute')::text || has_function_privilege('anon', 'public._lab_cegid_ficha(uuid)', 'execute')::text, 'falsefalse');

rollback;
