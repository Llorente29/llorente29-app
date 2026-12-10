-- supabase/staging/sql/20261210_f27_rectificativas_serie_2_prueba.sql
--
-- SOLO STAGING. Prueba del F27 (20261210T1400_f27_numerar_con_erp10_leido y 20261210T1401_f27_rectificativas_en_la_serie_2),
-- que el ensayo de staging pone delante en la misma sesión. Todo en una transacción con ROLLBACK: staging no cambia. Nombra lo
-- que cambia y lo nuevo: public.conta_venta_corregir(uuid,text,text,text) y public.conta_venta_emitir(uuid,text) (cambian),
-- public._conta_qbo_serie_rectificativas(uuid) y public._conta_qbo_numerar_leido(uuid,text,int) (nuevas).
--
-- En la empresa A de la cuenta de prueba (la de la V01, con sus 477 enlazadas), como su administrador a1. Lo de QBO, inventado
-- dentro de la transacción (T11), con los números reales de QBO del 10/12: la serie 2 con la numeración de QBO empezando en la
-- 37 (como la tiene QBO), conectada con la facturación de ERP10, y ERP10 que ya va por la 2026/2/37. Por sus CAMINOS:
--   1. Una factura emitida y «Corregir · anular»: la rectificativa se prepara en la serie 2 (no en la «R»).
--   2. Sin ERP10 leído ahora, no se numera y lo dice (leer_cegid); la rectificativa sigue en borrador y no gasta número.
--   3. Con ERP10 leído ahora (va por la 37): sale la 2026/2/38, no la 37 que ya usó ERP10; su asiento cuadra.
--   4. Lo traído de ERP10 cuenta: con una traída en «20262» hasta la 40, la siguiente rectificativa es la 41.
--   5. Una lectura de hace 31 minutos no vale.
--   6. Sin la conexión con la facturación de ERP10, la rectificativa va en la «R» de siempre, con su contador.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA F27: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public._conta_qbo_numerar_leido(uuid,text,int)') is null then raise exception 'PRUEBA F27 · 0: falta la 1400 delante.'; end if;
  if strpos(pg_get_functiondef('public.conta_venta_emitir(uuid,text)'::regprocedure), '_conta_qbo_numerar_leido') = 0 then raise exception 'PRUEBA F27 · 0: falta la 1401 delante.'; end if;
end $$;
create temp table _f27 (k text primary key, v text) on commit drop;
grant all on _f27 to authenticated;

-- Preparar (como postgres): la empresa A, la serie 2 de QBO y la conexión con la facturación de ERP10.
do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_e uuid; v_anio int := extract(year from (now() at time zone 'Europe/Madrid'))::int; v_con uuid;
begin
  select c.id into v_e from public.company c where c.account_id = v_acc
     and exists (select 1 from public.company_account_link k where k.company_id = c.id and k.entity = 'tax_rate' and k.role = 'repercutido')
   order by c.created_at limit 1;
  if v_e is null then raise exception 'PRUEBA F27 · 0: la cuenta A no tiene una empresa con sus 477 enlazadas.'; end if;
  delete from public.invoice_series where company_id = v_e and code = '2';
  insert into public.invoice_series (account_id, company_id, code, name, doc_type, digits, reset_yearly, starts_at, is_active, formato)
  values (v_acc, v_e, '2', 'Serie 2', 'invoice', 6, true, 37, true, '{año}/{serie}/{número}');
  delete from public.customer_invoice_counter where company_id = v_e and series_code = '2';
  select id into v_con from public.connector where code = 'diezrec';
  if v_con is null then raise exception 'PRUEBA F27 · 0: falta el conector diezrec (Q10).'; end if;
  delete from public.account_connector where company_id = v_e and connector_id = v_con;
  insert into public.account_connector (account_id, connector_id, scope, company_id, external_account_id, status, config, created_by_name)
  values (v_acc, v_con, 'company', v_e, '1000', 'connected', '{}'::jsonb, 'Prueba F27');
  delete from public.conta_cegid_factura where company_id = v_e and ejercicio = v_anio and serie = '2';
  delete from public.conta_cegid_serie_leida where company_id = v_e and ejercicio = v_anio and serie = '2';
  insert into _f27 values ('empresa', v_e::text), ('anio', v_anio::text), ('con', v_con::text),
    ('t21', (select id::text from public.tax_rate where code = 'iva_general' and company_id is null)),
    ('c705', (select id::text from public.company_account where company_id = v_e and code = '70500000'));
  if exists (select 1 from _f27 where v is null) then raise exception 'PRUEBA F27 · 0: falta algo de la empresa A (%).', (select string_agg(k, ', ') from _f27 where v is null); end if;
end $$;

-- Lo que en producción escribe el servidor (conta-cegid-leer, la carga de ERP10, Ajustes): aquí, como postgres (security definer).
create function pg_temp.leer_erp10(ultimo int, hace interval) returns void language sql security definer as $$
  insert into public.conta_cegid_serie_leida (company_id, account_id, ejercicio, serie, ultimo, leido_at)
  select (select v::uuid from _f27 where k = 'empresa'), 'c01a0000-0000-4000-8000-00000000000a', (select v::int from _f27 where k = 'anio'), '2', ultimo, now() - hace
  on conflict (company_id, ejercicio, serie) do update set ultimo = excluded.ultimo, leido_at = excluded.leido_at $$;
grant execute on function pg_temp.leer_erp10(int, interval) to authenticated;
create function pg_temp.traida_hasta(n int) returns void language sql security definer as $$
  insert into public.customer_invoice (account_id, company_id, status, doc_type, origin, series_code, fiscal_year, number, number_text, issue_date, customer, base, tax, total)
  select 'c01a0000-0000-4000-8000-00000000000a', (select v::uuid from _f27 where k = 'empresa'), 'emitida', 'factura', 'traida', a || '2', a, n, a || '/2/' || n,
         (now() at time zone 'Europe/Madrid')::date, '{}'::jsonb, 0, 0, 0
    from (select v::int a from _f27 where k = 'anio') x $$;
grant execute on function pg_temp.traida_hasta(int) to authenticated;
create function pg_temp.sin_conexion() returns void language sql security definer as $$
  delete from public.account_connector where company_id = (select v::uuid from _f27 where k = 'empresa') and connector_id = (select v::uuid from _f27 where k = 'con') $$;
grant execute on function pg_temp.sin_conexion() to authenticated;

-- Como el administrador a1.
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare
  v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
  v_e uuid := (select v::uuid from _f27 where k = 'empresa'); v_anio int := (select v::int from _f27 where k = 'anio');
  v_t21 uuid := (select v::uuid from _f27 where k = 't21'); v_c705 uuid := (select v::uuid from _f27 where k = 'c705');
  v_cli uuid; r jsonb; v_f uuid; v_r uuid; v_d numeric; v_h numeric; v_ok boolean;
begin
  -- 1 · Una factura emitida y su rectificativa, en la serie 2.
  r := public.party_save_customer(v_acc, null, 'Cliente Prueba F27', '12345678Z', '{}'::jsonb, 'Prueba F27');
  v_cli := (r->>'party_id')::uuid;
  r := public.conta_venta_guardar(v_e, null, jsonb_build_object('cliente_id', v_cli, 'fecha', (now() at time zone 'Europe/Madrid')::date),
    jsonb_build_array(jsonb_build_object('concepto', 'Cambio de tramo', 'cantidad', 1, 'precio', 40, 'descuento', 0, 'tipo_id', v_t21, 'cuenta_id', v_c705)), 'Prueba F27');
  v_f := (r->>'id')::uuid;
  perform public.conta_venta_emitir(v_f, 'Prueba F27');
  r := public.conta_venta_corregir(v_f, 'anular', 'Cobrado de más (prueba F27)', 'Prueba F27');
  v_r := (r->>'id')::uuid;
  if (select series_code from public.customer_invoice where id = v_r) <> '2' then
    raise exception 'PRUEBA F27 · 1: la rectificativa se prepara en la serie % y no en la 2.', (select series_code from public.customer_invoice where id = v_r);
  end if;
  raise notice '1 · la rectificativa de QBO, en la serie 2';

  -- 2 · Sin ERP10 leído ahora, no se numera.
  begin
    perform public.conta_venta_emitir(v_r, 'Prueba F27');
    raise exception 'PRUEBA F27 · 2: se ha emitido sin leer ERP10.';
  exception when check_violation then
    if sqlerrm not like 'Antes de emitir, Sumied vuelve a leer de ERP10 la última factura de la serie 2%' then raise exception 'PRUEBA F27 · 2: dijo «%».', sqlerrm; end if;
  end;
  if (select status from public.customer_invoice where id = v_r) <> 'borrador' then raise exception 'PRUEBA F27 · 2: la rectificativa no sigue en borrador.'; end if;
  raise notice '2 · sin ERP10 leído, no se emite y lo dice';

  -- 3 · ERP10 va por la 37 (la hecha a mano): sale la 38.
  perform pg_temp.leer_erp10(37, interval '0');
  r := public.conta_venta_emitir(v_r, 'Prueba F27');
  if r->>'numero' <> v_anio || '/2/38' then raise exception 'PRUEBA F27 · 3: el número es % y no %/2/38.', r->>'numero', v_anio; end if;
  select sum(debit), sum(credit) into v_d, v_h from public.journal_line where entry_id = (r->>'asiento')::uuid;
  if v_d <> v_h or v_d <> 48.4 then raise exception 'PRUEBA F27 · 3: el asiento no cuadra a 48,40 (debe %, haber %).', v_d, v_h; end if;
  if (select status from public.customer_invoice where id = v_f) <> 'anulada' then raise exception 'PRUEBA F27 · 3: la original no queda anulada.'; end if;
  raise notice '3 · %, con su asiento de 48,40', r->>'numero';

  -- 4 · Lo traído de ERP10 cuenta: una traída «20262» hasta la 40 (la mete la carga; aquí, a mano).
  perform pg_temp.traida_hasta(40);
  r := public.conta_venta_guardar(v_e, null, jsonb_build_object('cliente_id', v_cli, 'fecha', (now() at time zone 'Europe/Madrid')::date),
    jsonb_build_array(jsonb_build_object('concepto', 'Otra (prueba F27)', 'cantidad', 1, 'precio', 10, 'descuento', 0, 'tipo_id', v_t21, 'cuenta_id', v_c705)), 'Prueba F27');
  v_f := (r->>'id')::uuid;
  perform public.conta_venta_emitir(v_f, 'Prueba F27');
  v_r := (public.conta_venta_corregir(v_f, 'anular', 'Prueba F27', 'Prueba F27')->>'id')::uuid;
  r := public.conta_venta_emitir(v_r, 'Prueba F27');
  if r->>'numero' <> v_anio || '/2/41' then raise exception 'PRUEBA F27 · 4: el número es % y no %/2/41.', r->>'numero', v_anio; end if;
  raise notice '4 · con una traída hasta la 40: %', r->>'numero';

  -- 5 · Una lectura de hace 31 minutos no vale.
  perform pg_temp.leer_erp10(37, interval '31 minutes');
  r := public.conta_venta_guardar(v_e, null, jsonb_build_object('cliente_id', v_cli, 'fecha', (now() at time zone 'Europe/Madrid')::date),
    jsonb_build_array(jsonb_build_object('concepto', 'Y otra (prueba F27)', 'cantidad', 1, 'precio', 10, 'descuento', 0, 'tipo_id', v_t21, 'cuenta_id', v_c705)), 'Prueba F27');
  v_f := (r->>'id')::uuid;
  perform public.conta_venta_emitir(v_f, 'Prueba F27');
  v_r := (public.conta_venta_corregir(v_f, 'anular', 'Prueba F27', 'Prueba F27')->>'id')::uuid;
  v_ok := false;
  begin perform public.conta_venta_emitir(v_r, 'Prueba F27'); exception when check_violation then v_ok := sqlerrm like 'Antes de emitir%'; end;
  if not v_ok then raise exception 'PRUEBA F27 · 5: con una lectura de hace 31 minutos se ha emitido (o ha dicho otra cosa).'; end if;
  raise notice '5 · una lectura de hace 31 minutos no vale';

  -- 6 · Sin la conexión con la facturación de ERP10, en la «R».
  perform pg_temp.sin_conexion();
  r := public.conta_venta_guardar(v_e, null, jsonb_build_object('cliente_id', v_cli, 'fecha', (now() at time zone 'Europe/Madrid')::date),
    jsonb_build_array(jsonb_build_object('concepto', 'Sin ERP10 (prueba F27)', 'cantidad', 1, 'precio', 10, 'descuento', 0, 'tipo_id', v_t21, 'cuenta_id', v_c705)), 'Prueba F27');
  v_f := (r->>'id')::uuid;
  perform public.conta_venta_emitir(v_f, 'Prueba F27');
  v_r := (public.conta_venta_corregir(v_f, 'anular', 'Prueba F27', 'Prueba F27')->>'id')::uuid;
  if (select series_code from public.customer_invoice where id = v_r) <> 'R' then raise exception 'PRUEBA F27 · 6: sin la conexión, la rectificativa no va en la «R».'; end if;
  r := public.conta_venta_emitir(v_r, 'Prueba F27');
  raise notice '6 · sin la conexión, en la «R»: %', r->>'numero';
end $$;
reset role;
rollback;
