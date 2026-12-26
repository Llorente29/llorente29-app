-- supabase/staging/sql/20261226_azc5lc_cn6_ventas_del_tpv_prueba.sql
--
-- SOLO STAGING (y una base local). Prueba de la 20261226T1100_azc5lc_cn6_ventas_del_tpv (CN6 · el cuadre de cada noche, también con las ventas del TPV),
-- con \i dentro de la transacción y ROLLBACK: staging no cambia. En la gestoría del núcleo (semilla K02), todo inventado (T11).
--   1. De una traída, un día del TPV repartido en tres facturas (tickets, cliente con NIF y devolución) da tres, cada una con su documento de ERP10.
--   2. Una emitida sin ficha que salió en un solo documento lleva el del envío.
--   3. La que emite con el plan general (QBO) no cambia: esas no salen.
--   4. Los asientos del día del TPV y de su cobro se marcan; los demás, no.
--   5. Permisos, y la vuelta atrás.

-- sin usuario: las dos funciones son solo del servicio (punto 5).

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA CN6 TPV: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
create temp table cn6t_antes as
  select t.f, coalesce((select r.huella from public.funcion_respaldo r where r.migracion = '20261226T1100_azc5lc_cn6_ventas_del_tpv' and r.firma = t.f), md5(pg_get_functiondef(t.f::regprocedure))) as huella
    from (values ('public.conta_erp10_cuadre_sociedad_emitidas(uuid, date, date)'), ('public.conta_erp10_cuadre_sociedad_asientos(uuid, date, date)')) t(f);
\i supabase/migrations/20261226T1100_azc5lc_cn6_ventas_del_tpv.sql
\i supabase/migrations/20261226T1100_azc5lc_cn6_ventas_del_tpv.sql

do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2'; d1 constant date := '2026-11-12';
  v_y uuid; v_430 uuid; v_572 uuid; v_700 uuid; r record; j jsonb;
begin
  select id into v_y from public.fiscal_year where company_id = emp and d1 between starts_on and ends_on;
  if v_y is null then raise exception 'PRUEBA CN6 TPV · 0: falta el ejercicio 2026 del núcleo (semilla K02).'; end if;
  insert into public.conta_erp10_salida_empresa (company_id, account_id, encendida, codigo_erp10, largo_subcuenta, desde, cambiado_por_nombre) values (emp, a, true, '99921', 8, '2026-11-01', 'prueba CN6')
  on conflict (company_id) do update set encendida = true, codigo_erp10 = excluded.codigo_erp10;
  update public.conta_erp10_salida_empresa set es_pruebas = false where company_id = emp;
  delete from public.conta_erp10_libro_ingresos where company_id = emp;
  insert into public.conta_erp10_cuadre_sociedad_ajuste (company_id, account_id, motivo) values (emp, a, 'Prueba CN6') on conflict (company_id) do update set se_cuadra = true;
  v_430 := public._conta_cobro_cuenta(emp, '43000396', 'Clientes de contado', 'prueba CN6');
  v_572 := public._conta_cobro_cuenta(emp, '57200396', 'Banco', 'prueba CN6');
  v_700 := public._conta_cobro_cuenta(emp, '70500396', 'Ventas', 'prueba CN6');

  -- 1 las ventas de un día · 2 su cobro · 3 una emitida sin ficha
  for r in select * from (values (1, 'sales_day', 110), (2, 'sales_day_payment', 110), (3, 'manual', 121)) t(n, origen, total) loop
    insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, entry_date, document_date, concept, source_type, status, confidence, reason)
    values (('c6b00000-0000-4000-8000-0000000000e' || r.n)::uuid, a, emp, v_y, 1, d1, d1, 'Prueba CN6 TPV ' || r.n, r.origen, 'propuesto', 'seguro', 'Prueba CN6');
    insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, concept) values
      (a, emp, ('c6b00000-0000-4000-8000-0000000000e' || r.n)::uuid, 1, case when r.n = 2 then v_572 else v_430 end, r.total, 0, 'prueba'),
      (a, emp, ('c6b00000-0000-4000-8000-0000000000e' || r.n)::uuid, 2, case when r.n = 2 then v_430 else v_700 end, 0, r.total, 'prueba');
    update public.journal_entry set status = 'validado', number = 990200 + r.n, validated_at = now(), hash = 'prueba-cn6t-' || r.n, chain_seq = 990200 + r.n where id = ('c6b00000-0000-4000-8000-0000000000e' || r.n)::uuid;
  end loop;
  insert into public.vat_book_entry (account_id, company_id, entry_id, book, invoice_type, issue_date, number, number_to, counterpart_tax_id, tax_base, tax_rate, tax_amount, total, source_type)
  select a, emp, ('c6b00000-0000-4000-8000-0000000000e' || t.n)::uuid, 'issued', t.tipo, d1, t.num, t.hasta, t.nif, t.b, t.iva, t.c, t.b + t.c, t.o
    from (values (1, 'F4', '501', '520', null, 80, 10, 8, 'sales_day'), (1, 'F4', '501', '520', null, 10, 21, 2.1, 'sales_day'), (1, 'F1', '507', null, '00000001R', 20, 10, 2, 'sales_day'),
                 (1, 'R5', '520', null, null, -11, 10, -1.1, 'sales_day'), (3, 'F1', 'CN6-1', null, '00000001R', 100, 21, 21, 'manual')) t(n, tipo, num, hasta, nif, b, iva, c, o);
  insert into public.conta_erp10_envio (account_id, company_id, entry_id, clase, estado, erp10_ejercicio, erp10_serie, erp10_documento, partes) values
    (a, emp, 'c6b00000-0000-4000-8000-0000000000e1', 'emitida', 'en_erp10', '2026', '1', 51,
     '[{"numero":"501-520","ejercicio":"2026","serie":"1","documento":51,"clase":"serie"},{"numero":"507","ejercicio":"2026","serie":"1","documento":52,"clase":"nif"},{"numero":"520","ejercicio":"2026","serie":"1","documento":53,"clase":"devolucion"}]'),
    (a, emp, 'c6b00000-0000-4000-8000-0000000000e3', 'emitida', 'en_erp10', '2026', '1', 60, null);

  if not public.conta_erp10_cuadre_es_traida(emp) then raise exception 'PRUEBA CN6 TPV · 0: puesta a mano, es traída.'; end if;
  select jsonb_object_agg(x ->> 'factura', jsonb_build_array(x -> 'documento', x -> 'total', jsonb_array_length(x -> 'tramos'), x -> 'nif', x -> 'asientoId')) into j
    from jsonb_array_elements(public.conta_erp10_cuadre_sociedad_emitidas(emp, d1, d1)) x where x ->> 'asientoId' like 'c6b00000%';
  -- 1 · Tres facturas de un asiento
  if j -> '501-520' is distinct from '[51, 10010, 2, "", "c6b00000-0000-4000-8000-0000000000e1"]'::jsonb or j -> '507' is distinct from '[52, 2200, 1, "00000001R", "c6b00000-0000-4000-8000-0000000000e1"]'::jsonb
     or j -> '520' is distinct from '[53, -1210, 1, "", "c6b00000-0000-4000-8000-0000000000e1"]'::jsonb then raise exception 'PRUEBA CN6 TPV · 1: cada factura del día, con su documento: %', j; end if;
  -- 2 · La de un solo documento
  if j -> 'CN6-1' is distinct from '[60, 12100, 1, "00000001R", "c6b00000-0000-4000-8000-0000000000e3"]'::jsonb or (select count(*) from jsonb_object_keys(j)) <> 4 then
    raise exception 'PRUEBA CN6 TPV · 2: la emitida sin ficha, con el documento de su envío: %', j; end if;
  -- 4 · Las marcas
  select jsonb_object_agg(right(x ->> 'id', 1), x -> 'delTpv') into j from jsonb_array_elements(public.conta_erp10_cuadre_sociedad_asientos(emp, d1, d1)) x where x ->> 'id' like 'c6b00000%';
  if j is distinct from '{"1": true, "2": true, "3": false}'::jsonb then raise exception 'PRUEBA CN6 TPV · 4: las ventas del TPV y su cobro, marcados: %', j; end if;
  -- 3 · Con el plan general, nada nuevo
  insert into public.conta_erp10_libro_ingresos (company_id, account_id, modo) values (emp, a, 'plan_general');
  if exists (select 1 from jsonb_array_elements(public.conta_erp10_cuadre_sociedad_emitidas(emp, d1, d1)) x where x ->> 'asientoId' like 'c6b00000%') then
    raise exception 'PRUEBA CN6 TPV · 3: la que emite con el plan general no cambia.'; end if;
end $$;

do $$
declare f text;
begin
  foreach f in array array['public.conta_erp10_cuadre_sociedad_emitidas(uuid, date, date)', 'public.conta_erp10_cuadre_sociedad_asientos(uuid, date, date)'] loop
    if has_function_privilege('anon', f, 'execute') or has_function_privilege('authenticated', f, 'execute') or not has_function_privilege('service_role', f, 'execute') then raise exception 'PRUEBA CN6 TPV · 5: % es solo del servicio.', f; end if;
  end loop;
end $$;
\i supabase/vuelta-atras/20261226T1100_azc5lc_cn6_ventas_del_tpv.down.sql
do $$ begin
  if exists (select 1 from cn6t_antes t where md5(pg_get_functiondef(t.f::regprocedure)) is distinct from t.huella) then raise exception 'PRUEBA CN6 TPV · 5: la vuelta atrás tiene que dejar las dos como estaban.'; end if;
  raise notice 'PRUEBA CN6 TPV: comprobaciones en verde';
end $$;
rollback;
