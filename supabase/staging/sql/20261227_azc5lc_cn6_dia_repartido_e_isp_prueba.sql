-- supabase/staging/sql/20261227_azc5lc_cn6_dia_repartido_e_isp_prueba.sql
--
-- SOLO STAGING (y una base local). Prueba de la 20261227T0520_azc5lc_cn6_dia_repartido_e_isp (CN6 · el cuadre de cada noche, el día repartido y las autoliquidadas),
-- con \i dentro de la transacción y ROLLBACK: staging no cambia. En la gestoría del núcleo (semilla K02), todo inventado (T11).
--   1. El asiento de un día del TPV repartido en tres facturas lleva las tres claves de ERP10 (y la de su cobro), como con R16b. Es lo que se perdió.
--   2. Un asiento que salió en un solo documento lleva solo la suya, y uno sin envío, ninguna.
--   3. Las marcas del TPV siguen (20261226T1100): las ventas del día y su cobro, sí; los demás, no.
--   4. Una autoliquidada con su ficha a 0 % se compara con el IVA de su asiento (21 %); con su ficha al 21 %, igual que antes.
--   5. Una sin IVA que entró en ERP10 como asiento no se busca entre las recibidas; si entró como recibida, sí.
--   6. Permisos, y la vuelta atrás.

-- sin usuario: las dos funciones son solo del servicio (punto 6).

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA CN6 ISP: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
create temp table cn6u_antes as
  select t.f, coalesce((select r.huella from public.funcion_respaldo r where r.migracion = '20261227T0520_azc5lc_cn6_dia_repartido_e_isp' and r.firma = t.f), md5(pg_get_functiondef(t.f::regprocedure))) as huella
    from (values ('public.conta_erp10_cuadre_sociedad_recibidas(uuid, date, date)'), ('public.conta_erp10_cuadre_sociedad_asientos(uuid, date, date)')) t(f);
\i supabase/migrations/20261227T0520_azc5lc_cn6_dia_repartido_e_isp.sql
\i supabase/migrations/20261227T0520_azc5lc_cn6_dia_repartido_e_isp.sql

do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2'; d1 constant date := '2026-11-12';
  v_y uuid; v_430 uuid; v_572 uuid; v_700 uuid; v_400 uuid; v_629 uuid; v_472 uuid; v_477 uuid; v_isp uuid; r record; j jsonb; i uuid;
begin
  select id into v_y from public.fiscal_year where company_id = emp and d1 between starts_on and ends_on;
  select id into v_isp from public.tax_rate where code = 'isp' and rate = 21;
  if v_y is null or v_isp is null then raise exception 'PRUEBA CN6 ISP · 0: falta el ejercicio 2026 del núcleo (semilla K02) o el tipo «isp».'; end if;
  v_430 := public._conta_cobro_cuenta(emp, '43000396', 'Clientes de contado', 'prueba CN6');
  v_572 := public._conta_cobro_cuenta(emp, '57200396', 'Banco', 'prueba CN6');
  v_700 := public._conta_cobro_cuenta(emp, '70500396', 'Ventas', 'prueba CN6');
  v_400 := public._conta_cobro_cuenta(emp, '40000396', 'Proveedor de Prueba CN6, S.L.', 'prueba CN6');
  v_629 := public._conta_cobro_cuenta(emp, '62900396', 'Gastos varios', 'prueba CN6');
  v_472 := public._conta_cobro_cuenta(emp, '47200021', 'IVA soportado', 'prueba CN6');
  v_477 := public._conta_cobro_cuenta(emp, '47700021', 'IVA repercutido', 'prueba CN6');

  -- 1 las ventas de un día · 2 su cobro · 3 un documento · 4 sin envío · 5 y 6 autoliquidadas · 7 y 8 sin IVA
  for r in select * from (values (1, 'sales_day', 110), (2, 'sales_day_payment', 110), (3, 'manual', 121), (4, 'manual', 50), (5, 'manual', 40), (6, 'manual', 40), (7, 'manual', 70), (8, 'manual', 80)) t(n, origen, total) loop
    i := ('c6b00000-0000-4000-8000-0000000000e' || r.n)::uuid;
    insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, entry_date, document_date, concept, source_type, status, confidence, reason)
    values (i, a, emp, v_y, 1, d1, d1, 'Prueba CN6 ' || r.n, r.origen, 'propuesto', 'seguro', 'Prueba CN6');
    insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, concept) values
      (a, emp, i, 1, case when r.n = 2 then v_572 when r.n < 5 then v_430 else v_629 end, r.total, 0, 'prueba'),
      (a, emp, i, 2, case when r.n = 2 then v_430 when r.n < 5 then v_700 else v_400 end, 0, r.total, 'prueba');
    if r.n in (5, 6) then
      insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, concept, tax_rate_id, tax_base, vat_book) values
        (a, emp, i, 3, v_472, 8.4, 0, 'iva', v_isp, 40, 'received'), (a, emp, i, 4, v_477, 0, 8.4, 'iva', v_isp, 40, 'issued');
    end if;
    update public.journal_entry set status = 'validado', number = 990300 + r.n, validated_at = now(), hash = 'prueba-cn6u-' || r.n, chain_seq = 990300 + r.n where id = i;
    if r.n >= 5 then
      insert into public.supplier_invoice (id, account_id, company_id, invoice_number, invoice_date, issuer_tax_id, tax_base_total, tax_total, grand_total, status, doc_kind, journal_entry_id)
      values (('c6b00000-0000-4000-8000-0000000000c' || r.n)::uuid, a, emp, 'CN6U-' || r.n, d1, 'CN6U0000' || r.n, r.total, 0, r.total, 'aprobada', 'invoice', i);
      delete from public.supplier_invoice_tax where supplier_invoice_id = ('c6b00000-0000-4000-8000-0000000000c' || r.n)::uuid;
      insert into public.supplier_invoice_tax (account_id, supplier_invoice_id, vat_pct, base, vat_amount)
      values (a, ('c6b00000-0000-4000-8000-0000000000c' || r.n)::uuid, case when r.n = 6 then 21 else 0 end, r.total, case when r.n = 6 then 8.4 else 0 end);
    end if;
  end loop;
  insert into public.conta_erp10_envio (account_id, company_id, entry_id, clase, estado, erp10_ejercicio, erp10_serie, erp10_documento, cobro_serie, cobro_documento, partes) values
    (a, emp, 'c6b00000-0000-4000-8000-0000000000e1', 'emitida', 'en_erp10', '2026', '1', 51, '1', 54,
     '[{"numero":"501-520","ejercicio":"2026","serie":"1","documento":51,"clase":"serie"},{"numero":"507","ejercicio":"2026","serie":"1","documento":52,"clase":"nif"},{"numero":"520","ejercicio":"2026","serie":"1","documento":53,"clase":"devolucion"}]'),
    (a, emp, 'c6b00000-0000-4000-8000-0000000000e3', 'emitida', 'en_erp10', '2026', '1', 60, null, null, null),
    (a, emp, 'c6b00000-0000-4000-8000-0000000000e7', 'asiento', 'en_erp10', '2026', '1', 61, null, null, null),
    (a, emp, 'c6b00000-0000-4000-8000-0000000000e8', 'recibida', 'en_erp10', '2026', '2', 62, null, null, null);

  select jsonb_object_agg(right(x ->> 'id', 1), jsonb_build_array(x -> 'claves', x -> 'delTpv')) into j
    from jsonb_array_elements(public.conta_erp10_cuadre_sociedad_asientos(emp, d1, d1)) x where x ->> 'id' like 'c6b00000%';
  if j -> '1' -> 0 is distinct from '["2026|1|51", "2026|1|54", "2026|1|52", "2026|1|53"]'::jsonb then raise exception 'PRUEBA CN6 ISP · 1: el día repartido, con todas sus claves: %', j -> '1'; end if;
  if j -> '3' -> 0 is distinct from '["2026|1|60"]'::jsonb or j -> '4' -> 0 is distinct from '[]'::jsonb then raise exception 'PRUEBA CN6 ISP · 2: una sola clave, o ninguna: %', j; end if;
  if (select jsonb_object_agg(k, v -> 1) from jsonb_each(j) z(k, v) where k <= '4') is distinct from '{"1": true, "2": true, "3": false, "4": false}'::jsonb then raise exception 'PRUEBA CN6 ISP · 3: las marcas del TPV: %', j; end if;

  select jsonb_object_agg(right(x ->> 'asientoId', 1), x) into j from jsonb_array_elements(public.conta_erp10_cuadre_sociedad_recibidas(emp, d1, d1)) x where x ->> 'asientoId' like 'c6b00000%';
  for r in select unnest(array['5', '6']) n loop
    if jsonb_array_length(j -> r.n -> 'tramos') <> 1 or (j -> r.n -> 'tramos' -> 0 ->> 'base')::numeric <> 4000 or (j -> r.n -> 'tramos' -> 0 ->> 'tipo')::numeric <> 21
       or (j -> r.n -> 'tramos' -> 0 ->> 'cuota')::numeric <> 840 or j -> r.n ->> 'total' <> '4000' then raise exception 'PRUEBA CN6 ISP · 4: la autoliquidada %, al 21 %% y sin sumar al total: %', r.n, j -> r.n; end if;
  end loop;
  if j ? '7' or j -> '8' ->> 'documento' is distinct from '62' or (j -> '8' -> 'tramos' -> 0 ->> 'tipo')::numeric <> 0 or (select count(*) from jsonb_object_keys(j)) <> 3 then
    raise exception 'PRUEBA CN6 ISP · 5: la que entró como asiento, fuera; la que entró como recibida, dentro: %', j; end if;
end $$;

do $$
declare f text;
begin
  foreach f in array array['public.conta_erp10_cuadre_sociedad_recibidas(uuid, date, date)', 'public.conta_erp10_cuadre_sociedad_asientos(uuid, date, date)'] loop
    if has_function_privilege('anon', f, 'execute') or has_function_privilege('authenticated', f, 'execute') or not has_function_privilege('service_role', f, 'execute') then raise exception 'PRUEBA CN6 ISP · 6: % es solo del servicio.', f; end if;
  end loop;
end $$;
\i supabase/vuelta-atras/20261227T0520_azc5lc_cn6_dia_repartido_e_isp.down.sql
do $$ begin
  if exists (select 1 from cn6u_antes t where md5(pg_get_functiondef(t.f::regprocedure)) is distinct from t.huella) then raise exception 'PRUEBA CN6 ISP · 6: la vuelta atrás tiene que dejar las dos como estaban.'; end if;
  raise notice 'PRUEBA CN6 ISP: comprobaciones en verde';
end $$;
rollback;
