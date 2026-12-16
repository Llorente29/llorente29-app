-- supabase/staging/sql/20261216_sal1_registro_salida_libro_prueba.sql
--
-- SOLO STAGING. Prueba del SAL1 (20261216T0700_1tkvjb_sal1_registro_salida_libro), que el ensayo de staging pone delante en
-- la misma sesión. Todo en una transacción con ROLLBACK: staging no cambia. En la empresa A de la cuenta de prueba (la de la
-- semilla R23i, c01a…0a), con su administradora (…a1). Datos inventados dentro de la transacción (T11).
--   1. Sin modo «libro de ingresos», no se apunta nada.
--   2. Con el modo: se apuntan dos facturas de diciembre; queda la salida con su fichero, cuántas y su total.
--   3. Volver a apuntar una que ya salió: para sin apuntar nada (tampoco la nueva que iba con ella).
--   4. Una de otro mes, un borrador, una de otra empresa, una repetida en la lista o una que ERP10 ya tiene: para.
--   5. Deshacer sin motivo, no. Con motivo, sí: las dos vuelven a estar por salir y se pueden apuntar otra vez.
--   6. Deshacer una salida de la que ERP10 ya tiene una factura: no deja. Deshacer dos veces, tampoco.
--   7. Alguien de fuera de la cuenta no apunta ni deshace; las tablas no se escriben directas, solo con las funciones.
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA SAL1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_erp10_libro_apuntar(uuid,date,text,jsonb,jsonb,text)') is null
     or to_regprocedure('public.conta_erp10_libro_retirar(uuid,text,text)') is null then
    raise exception 'PRUEBA SAL1 · 0: falta la 20261216T0700 delante.';
  end if;
end $$;
create temp table _sal1 (k text primary key, v text) on commit drop;
grant all on _sal1 to authenticated, service_role;

-- Preparar (como postgres): la empresa A sin modo; cuatro facturas inventadas de la serie S1P (tres de diciembre de 2026 y
-- una de noviembre) y un borrador; y una factura de la otra empresa de la cuenta.
do $$
declare
  v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
  v_e uuid; v_e2 uuid; v_id uuid; i int;
begin
  select c.id into v_e from public.company c where c.account_id = v_acc order by c.created_at limit 1;
  select c.id into v_e2 from public.company c where c.account_id = v_acc and c.id <> v_e order by c.created_at limit 1;
  if v_e is null or v_e2 is null then raise exception 'PRUEBA SAL1 · 0: la cuenta A no tiene dos empresas.'; end if;
  delete from public.conta_erp10_libro_ingresos where company_id = v_e;
  insert into _sal1 values ('empresa', v_e::text), ('otra', v_e2::text);
  for i in 1..3 loop
    insert into public.customer_invoice (account_id, company_id, status, origin, series_code, fiscal_year, number, number_text, issue_date, customer, base, tax, total)
    values (v_acc, v_e, 'emitida', 'a_mano', 'S1P', 2026, 900 + i, '2026/S1P/' || (900 + i), date '2026-12-01' + i,
            jsonb_build_object('nombre', 'Cliente Prueba SAL1', 'nif', 'B00000000'), 100, 21, 121)
    returning id into v_id;
    insert into _sal1 values ('f' || i, v_id::text);
  end loop;
  insert into public.customer_invoice (account_id, company_id, status, origin, series_code, fiscal_year, number, number_text, issue_date, customer, base, tax, total)
  values (v_acc, v_e, 'emitida', 'a_mano', 'S1P', 2026, 899, '2026/S1P/899', date '2026-11-28', jsonb_build_object('nombre', 'Cliente Prueba SAL1'), 100, 21, 121)
  returning id into v_id;
  insert into _sal1 values ('noviembre', v_id::text);
  insert into public.customer_invoice (account_id, company_id, status, origin, series_code, fiscal_year, issue_date, customer, base, tax, total)
  values (v_acc, v_e, 'borrador', 'a_mano', 'S1P', 2026, date '2026-12-10', jsonb_build_object('nombre', 'Cliente Prueba SAL1'), 100, 21, 121)
  returning id into v_id;
  insert into _sal1 values ('borrador', v_id::text);
  insert into public.customer_invoice (account_id, company_id, status, origin, series_code, fiscal_year, number, number_text, issue_date, customer, base, tax, total)
  values (v_acc, v_e2, 'emitida', 'a_mano', 'S1P', 2026, 950, '2026/S1P/950', date '2026-12-05', jsonb_build_object('nombre', 'Cliente Prueba SAL1'), 100, 21, 121)
  returning id into v_id;
  insert into _sal1 values ('ajena', v_id::text);
end $$;

-- Lo que ERP10 ya tiene (lo escribe en producción la traída de ERP10, conta_estimacion_traer_erp10_ingresos).
create function pg_temp.en_erp10(p_factura text, p_numero int) returns void language sql as $$
  insert into public.conta_estimacion_erp10 (account_id, company_id, tipo, ejercicio, actividad, numero, documento_id, como, traida_por_nombre)
  values ('c01a0000-0000-4000-8000-00000000000a', (select v::uuid from _sal1 where k = 'empresa'), 'emitida', 2026, 2, p_numero,
          (select v::uuid from _sal1 where k = p_factura), 'ya_guardada', 'Prueba SAL1') $$;
grant execute on function pg_temp.en_erp10(text, int) to authenticated;

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);

create function pg_temp.lista(variadic p text[]) returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('invoice_id', (select v from _sal1 where k = x), 'huella', 'h-' || x)) from unnest(p) x $$;
-- Apunta y devuelve el código del error (o «ok»).
create function pg_temp.apuntar(p jsonb) returns text language plpgsql as $$
begin
  perform public.conta_erp10_libro_apuntar((select v::uuid from _sal1 where k = 'empresa'), date '2026-12-01', 'excel',
    jsonb_build_object('nombre', 'libro-de-ingresos.xlsx', 'huella', 'abc'), p, 'Prueba SAL1');
  return 'ok';
exception when others then return sqlstate;
end $$;
create function pg_temp.vivas() returns int language sql as $$
  select count(*)::int from public.conta_erp10_libro_salida_factura where company_id = (select v::uuid from _sal1 where k = 'empresa') and estado = 'salida' $$;

-- 1. Sin modo.
do $$ begin
  if pg_temp.apuntar(pg_temp.lista('f1')) <> '23514' then raise exception 'PRUEBA SAL1 · 1: apuntó sin el modo libro de ingresos.'; end if;
  raise notice 'PRUEBA SAL1 · 1 bien.';
end $$;
reset role;
insert into public.conta_erp10_libro_ingresos (company_id, account_id, modo, actividad, grupos)
values ((select v::uuid from _sal1 where k = 'empresa'), 'c01a0000-0000-4000-8000-00000000000a', 'libro_ingresos', '2', '{"*": "01"}');
set local role authenticated;

-- 2 y 3. Apuntar dos; volver a apuntar una de ellas con otra nueva.
do $$
declare r jsonb; s record;
begin
  r := public.conta_erp10_libro_apuntar((select v::uuid from _sal1 where k = 'empresa'), date '2026-12-20', 'excel',
    jsonb_build_object('nombre', 'libro-de-ingresos.xlsx', 'huella', 'abc'), pg_temp.lista('f1', 'f2'), 'Prueba SAL1');
  if (r->>'facturas')::int <> 2 or (r->>'total')::numeric <> 242 or r->>'texto' not like 'Apuntado: 2 facturas de 12/2026 salen a ERP10 en libro-de-ingresos.xlsx.' then
    raise exception 'PRUEBA SAL1 · 2: %', r;
  end if;
  select * into s from public.conta_erp10_libro_salida where id = (r->>'salida')::uuid;
  if s.mes <> date '2026-12-01' or s.fichero <> 'libro-de-ingresos.xlsx' or s.huella <> 'abc' or s.creado_por_nombre <> 'Prueba SAL1' or s.via <> 'excel' then
    raise exception 'PRUEBA SAL1 · 2b: %', row_to_json(s);
  end if;
  if (select string_agg(numero || ':' || huella, ',' order by numero) from public.conta_erp10_libro_salida_factura where salida_id = s.id) <> '2026/S1P/901:h-f1,2026/S1P/902:h-f2' then
    raise exception 'PRUEBA SAL1 · 2c: las facturas apuntadas no son las dos.';
  end if;
  insert into _sal1 values ('salida1', s.id::text);
  if pg_temp.apuntar(pg_temp.lista('f3', 'f2')) <> '23505' then raise exception 'PRUEBA SAL1 · 3: apuntó una que ya había salido.'; end if;
  if pg_temp.vivas() <> 2 then raise exception 'PRUEBA SAL1 · 3b: quedó apuntada la nueva que iba con la repetida.'; end if;
  raise notice 'PRUEBA SAL1 · 2-3 bien.';
end $$;

-- 4. Lo que no puede apuntarse.
do $$ begin
  if pg_temp.apuntar(pg_temp.lista('noviembre')) <> '23514' then raise exception 'PRUEBA SAL1 · 4a: apuntó una de otro mes.'; end if;
  if pg_temp.apuntar(pg_temp.lista('borrador')) <> '23514' then raise exception 'PRUEBA SAL1 · 4b: apuntó un borrador.'; end if;
  if pg_temp.apuntar(pg_temp.lista('ajena')) <> '23514' then raise exception 'PRUEBA SAL1 · 4c: apuntó una de otra empresa.'; end if;
  if pg_temp.apuntar(pg_temp.lista('f3', 'f3')) <> '23505' then raise exception 'PRUEBA SAL1 · 4d: apuntó la misma dos veces.'; end if;
  if pg_temp.apuntar('[{"invoice_id": "x"}]'::jsonb) <> '22023' then raise exception 'PRUEBA SAL1 · 4e: aceptó una lista mala.'; end if;
  if pg_temp.apuntar('[]'::jsonb) <> '22023' then raise exception 'PRUEBA SAL1 · 4f: aceptó una lista vacía.'; end if;
  begin
    perform public.conta_erp10_libro_apuntar((select v::uuid from _sal1 where k = 'empresa'), date '2026-12-01', 'excel', '{}'::jsonb, pg_temp.lista('f3'));
    raise exception 'PRUEBA SAL1 · 4g: apuntó un Excel sin fichero.';
  exception when sqlstate '22023' then null;
  end;
  if pg_temp.vivas() <> 2 then raise exception 'PRUEBA SAL1 · 4h: algo se apuntó.'; end if;
  raise notice 'PRUEBA SAL1 · 4 bien.';
end $$;
reset role;
select pg_temp.en_erp10('f3', 903);
set local role authenticated;
do $$ begin
  if pg_temp.apuntar(pg_temp.lista('f3')) <> '23505' then raise exception 'PRUEBA SAL1 · 4i: apuntó una que ERP10 ya tiene.'; end if;
  raise notice 'PRUEBA SAL1 · 4i bien.';
end $$;

-- 5. Deshacer.
do $$
declare s uuid := (select v::uuid from _sal1 where k = 'salida1'); r jsonb;
begin
  begin perform public.conta_erp10_libro_retirar(s, ' '); raise exception 'PRUEBA SAL1 · 5a: deshizo sin motivo.';
  exception when sqlstate '22023' then null; end;
  r := public.conta_erp10_libro_retirar(s, 'No se llegó a importar', 'Prueba SAL1');
  if (r->>'facturas')::int <> 2 or r->>'texto' <> 'Deshecha: 2 facturas de 12/2026 vuelven a estar por salir.' then raise exception 'PRUEBA SAL1 · 5b: %', r; end if;
  if pg_temp.vivas() <> 0 then raise exception 'PRUEBA SAL1 · 5c: siguen vivas.'; end if;
  if (select retirada_motivo from public.conta_erp10_libro_salida where id = s) <> 'No se llegó a importar' then raise exception 'PRUEBA SAL1 · 5d: sin motivo apuntado.'; end if;
  begin perform public.conta_erp10_libro_retirar(s, 'otra vez'); raise exception 'PRUEBA SAL1 · 6b: deshizo dos veces.';
  exception when sqlstate '23514' then null; end;
  if pg_temp.apuntar(pg_temp.lista('f1', 'f2')) <> 'ok' or pg_temp.vivas() <> 2 then raise exception 'PRUEBA SAL1 · 5e: no se pudieron apuntar otra vez.'; end if;
  raise notice 'PRUEBA SAL1 · 5 bien.';
end $$;

-- 6. Deshacer con una ya en ERP10.
reset role;
select pg_temp.en_erp10('f1', 901);
set local role authenticated;
do $$
declare s uuid := (select f.salida_id from public.conta_erp10_libro_salida_factura f where f.estado = 'salida' and f.invoice_id = (select v::uuid from _sal1 where k = 'f1'));
begin
  begin perform public.conta_erp10_libro_retirar(s, 'No se llegó a importar'); raise exception 'PRUEBA SAL1 · 6a: deshizo una salida que ERP10 ya tiene.';
  exception when sqlstate '23514' then null; end;
  if pg_temp.vivas() <> 2 then raise exception 'PRUEBA SAL1 · 6c: se movió algo.'; end if;
  raise notice 'PRUEBA SAL1 · 6 bien.';
end $$;

-- 7. De fuera de la cuenta, y escribir directo.
do $$
declare s uuid := (select f.salida_id from public.conta_erp10_libro_salida_factura f where f.estado = 'salida' limit 1); ok boolean;
begin
  begin update public.conta_erp10_libro_salida_factura set estado = 'retirada'; ok := false; exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'PRUEBA SAL1 · 7a: la tabla se escribe sin pasar por la función.'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', 'f1f1f1f1-0000-4000-8000-0000000000f1', 'role', 'authenticated')::text, true);
  if pg_temp.apuntar(pg_temp.lista('f3')) <> 'P0002' then raise exception 'PRUEBA SAL1 · 7b: alguien de fuera ha apuntado.'; end if;
  begin perform public.conta_erp10_libro_retirar(s, 'de fuera'); ok := false; exception when sqlstate 'P0002' then ok := true; end;
  if not ok then raise exception 'PRUEBA SAL1 · 7c: alguien de fuera ha deshecho.'; end if;
  if exists (select 1 from public.conta_erp10_libro_salida) then raise exception 'PRUEBA SAL1 · 7d: alguien de fuera ve las salidas.'; end if;
  raise notice 'PRUEBA SAL1 · 7 bien.';
end $$;
rollback;
