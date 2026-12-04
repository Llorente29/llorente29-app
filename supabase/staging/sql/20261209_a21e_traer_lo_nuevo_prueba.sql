-- supabase/staging/sql/20261209_a21e_traer_lo_nuevo_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261209T2300 (A21e), con \i dentro de la transacción y ROLLBACK: staging no cambia.
-- Lo que cambia: public.conta_traer_lo_nuevo_conocidos y public.conta_traer_lo_nuevo (las dos, nuevas).
--
-- En la primera empresa de la cuenta A, como el administrador a1, con el día de inicio el 01/11/2026 y un trozo INVENTADO de
-- noviembre de ERP10 (una emitida con IVA, una recibida y un cobro por el banco). Los caminos:
--   1. Sin sesión de la cuenta, ninguna de las dos deja; lo de antes del día de inicio no se trae por aquí.
--   2. Se trae: los tres asientos validados (serie 8, con su número de ERP10), la emitida y la recibida «traídas», las cuentas y
--      los terceros que faltaban; la carga, «dada_por_buena» y marcada lo_nuevo. Lo conocido lo dice conta_traer_lo_nuevo_conocidos.
--   3. Otra vez lo mismo: no entra nada (ya estaba) y no se crea ninguna carga.
--   4. Un asiento que no cuadra: para y no entra nada (ni lo bueno del mismo trozo).
--   5. Lo que salió de Sumied a ERP10 (conta_erp10_envio) se salta.
--   6. La vuelta atrás: las dos funciones, fuera.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA A21e: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
\i supabase/migrations/20261209T2300_a21e_traer_lo_nuevo.sql
set local statement_timeout = '120s';
create temp table _a21e (k text primary key, v text) on commit drop;
grant all on _a21e to authenticated;
create function pg_temp.p(k text) returns text language sql as $$ select v from _a21e where _a21e.k = $1 $$;
grant execute on function pg_temp.p(text) to authenticated;

-- La empresa: la primera de la cuenta A, con 2026 y el día de inicio el 01/11/2026. Y el trozo inventado.
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; c uuid; d jsonb;
  ap jsonb; fe jsonb;
begin
  select co.id into c from public.company co join public.company_tax_profile p on p.company_id = co.id
   where co.account_id = v_acc and p.account_digits = 8
     and not exists (select 1 from public.journal_entry e where e.company_id = co.id and e.source_type = 'migrated' and e.entry_date >= date '2026-11-01')
   order by co.created_at, co.id limit 1;
  if c is null then raise exception 'PRUEBA A21e: la cuenta A no tiene ninguna empresa de 8 dígitos sin traídos de noviembre.'; end if;
  if not exists (select 1 from public.fiscal_year where company_id = c and starts_on = '2026-01-01') then
    insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on) values (v_acc, c, '2026', '2026-01-01', '2026-12-31');
  end if;
  update public.bank_settings set cutover_date = null where company_id = c;
  perform public.conta_fijar_corte(c, date '2026-10-31', 'erp10');
  if public.conta_dia_de_inicio(c) is distinct from date '2026-11-01' then
    raise exception 'PRUEBA A21e: el día de inicio de la empresa no ha quedado el 01/11/2026 (%).', public.conta_dia_de_inicio(c);
  end if;
  -- Lo de ERP10: la emitida 1/9001, la recibida 2/9001 y el cobro 3/9001 (importes en céntimos, como paraLaBase).
  ap := jsonb_build_array(
    jsonb_build_object('clave', '1.9001', 'serie', '1', 'documento', '9001', 'fecha', '2026-11-03', 'concepto', 'Factura inventada A21e', 'apuntesLeidos', 3,
      'apuntes', jsonb_build_array(
        jsonb_build_object('cuenta', '43000921', 'nombre', 'CLIENTE INVENTADO A21E', 'concepto', 'Factura', 'debe', 12100, 'haber', 0),
        jsonb_build_object('cuenta', '70500000', 'nombre', 'Prestaciones de servicios', 'concepto', 'Factura', 'debe', 0, 'haber', 10000),
        jsonb_build_object('cuenta', '47700000', 'nombre', 'HP IVA repercutido', 'concepto', 'Factura', 'debe', 0, 'haber', 2100,
                           'iva', jsonb_build_object('tipo', 21, 'base', 10000, 'libro', 'issued')))),
    jsonb_build_object('clave', '2.9001', 'serie', '2', 'documento', '9001', 'fecha', '2026-11-05', 'concepto', 'Recibida inventada A21e', 'apuntesLeidos', 3,
      'apuntes', jsonb_build_array(
        jsonb_build_object('cuenta', '62900000', 'nombre', 'Otros servicios', 'concepto', 'Recibida', 'debe', 5000, 'haber', 0),
        jsonb_build_object('cuenta', '47200000', 'nombre', 'HP IVA soportado', 'concepto', 'Recibida', 'debe', 1050, 'haber', 0,
                           'iva', jsonb_build_object('tipo', 21, 'base', 5000, 'libro', 'received')),
        jsonb_build_object('cuenta', '41000921', 'nombre', 'ACREEDOR INVENTADO A21E', 'concepto', 'Recibida', 'debe', 0, 'haber', 6050))),
    jsonb_build_object('clave', '3.9001', 'serie', '3', 'documento', '9001', 'fecha', '2026-11-10', 'concepto', 'Cobro inventado A21e', 'apuntesLeidos', 2,
      'apuntes', jsonb_build_array(
        jsonb_build_object('cuenta', '57200000', 'nombre', 'Bancos', 'concepto', 'Cobro', 'debe', 12100, 'haber', 0),
        jsonb_build_object('cuenta', '43000921', 'nombre', 'CLIENTE INVENTADO A21E', 'concepto', 'Cobro', 'debe', 0, 'haber', 12100))));
  fe := jsonb_build_array(
    jsonb_build_object('libro', 'expedidas', 'numero', 'A21E-9001', 'serie', 'A21E', 'numeroSolo', '9001', 'fecha', '2026-11-03', 'operacion', null,
      'periodo', '4T', 'ejercicio', '2026', 'nif', null, 'nombre', 'CLIENTE INVENTADO A21E',
      'tramos', jsonb_build_array(jsonb_build_object('base', 10000, 'tipo', 21, 'cuota', 2100)), 'base', 10000, 'cuota', 2100, 'total', 12100,
      'retencion', null, 'asiento', '1.9001|2026-11-03', 'pendiente', 0),
    jsonb_build_object('libro', 'recibidas', 'numero', 'R-A21E-1', 'serie', null, 'numeroSolo', null, 'fecha', '2026-11-05', 'operacion', null,
      'periodo', '4T', 'ejercicio', '2026', 'nif', 'B00000000', 'nombre', 'ACREEDOR INVENTADO A21E',
      'tramos', jsonb_build_array(jsonb_build_object('base', 5000, 'tipo', 21, 'cuota', 1050)), 'base', 5000, 'cuota', 1050, 'total', 6050,
      'retencion', null, 'asiento', '2.9001|2026-11-05', 'pendiente', 6050));
  d := jsonb_build_object('version', 1, 'asientos', ap, 'facturas', fe,
    'cuentas', jsonb_build_array(
      jsonb_build_object('codigo', '43000921', 'nombre', 'CLIENTE INVENTADO A21E'), jsonb_build_object('codigo', '41000921', 'nombre', 'ACREEDOR INVENTADO A21E'),
      jsonb_build_object('codigo', '70500000', 'nombre', 'Prestaciones de servicios'), jsonb_build_object('codigo', '47700000', 'nombre', 'HP IVA repercutido'),
      jsonb_build_object('codigo', '62900000', 'nombre', 'Otros servicios'), jsonb_build_object('codigo', '47200000', 'nombre', 'HP IVA soportado'),
      jsonb_build_object('codigo', '57200000', 'nombre', 'Bancos')),
    'terceros', jsonb_build_array(
      jsonb_build_object('clase', 'cliente', 'codigo', '43000921', 'nombre', 'CLIENTE INVENTADO A21E', 'nombreComercial', '', 'nif', null),
      jsonb_build_object('clase', 'proveedor', 'codigo', '41000921', 'nombre', 'ACREEDOR INVENTADO A21E', 'nombreComercial', '', 'nif', 'B00000000')));
  insert into _a21e values ('empresa', c), ('cuenta', v_acc), ('datos', d::text);
end $$;
set local role authenticated;

-- 1 · Sin sesión de la cuenta no deja; y lo de antes del día de inicio, tampoco ------------------------------------------
do $$
declare ok1 boolean := false; ok2 boolean := false; ok3 boolean := false;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000a21e0', 'role', 'authenticated')::text, true);
  begin perform public.conta_traer_lo_nuevo_conocidos(pg_temp.p('empresa')::uuid, date '2026-11-01', date '2026-11-30');
  exception when sqlstate 'P0002' then ok1 := true; end;
  begin perform public.conta_traer_lo_nuevo(pg_temp.p('empresa')::uuid, date '2026-11-01', date '2026-11-30', pg_temp.p('datos')::jsonb, 'Prueba A21e');
  exception when sqlstate '42501' then ok2 := true; end;
  perform set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
  begin perform public.conta_traer_lo_nuevo(pg_temp.p('empresa')::uuid, date '2026-10-01', date '2026-11-30', pg_temp.p('datos')::jsonb, 'Prueba A21e');
  exception when others then ok3 := sqlerrm like 'Lo de antes del 01/11/2026 se trae con «Traer de ERP10»%'; end;
  if not (ok1 and ok2 and ok3) then raise exception 'PRUEBA A21e · 1: sin sesión o antes del día de inicio no para (% % %).', ok1, ok2, ok3; end if;
  raise notice 'PRUEBA A21e · 1: sin sesión de la cuenta no deja, y lo de antes del día de inicio no se trae por aquí. OK';
end $$;

-- 2 · Se trae: validado, con sus facturas, cuentas y terceros ------------------------------------------------------------
do $$
declare r jsonb; c uuid := pg_temp.p('empresa')::uuid; v_r public.import_run; n int; k jsonb;
begin
  r := public.conta_traer_lo_nuevo(c, date '2026-11-01', date '2026-11-30', pg_temp.p('datos')::jsonb, 'Prueba A21e');
  select * into v_r from public.import_run where id = (r->>'carga')::uuid;
  if (r->>'asientos')::int <> 3 or (r->>'emitidas')::int <> 1 or (r->>'recibidas')::int <> 1 or (r->>'saltados')::int <> 0
     or v_r.status <> 'dada_por_buena' or v_r.kind <> 'carga' or (v_r.detail->>'lo_nuevo')::boolean is not true then
    raise exception 'PRUEBA A21e · 2: no ha entrado lo que tocaba: % · %', r, to_jsonb(v_r) - 'detail';
  end if;
  select count(*) into n from public.journal_entry j where j.import_run_id = v_r.id and j.status = 'validado' and j.series = 8 and j.number is not null
     and j.source_type = 'migrated' and j.external_program = 'ERP10' and j.external_year = '2026' and j.external_number = '9001';
  if n <> 3 then raise exception 'PRUEBA A21e · 2: los asientos no están validados con su número de ERP10 (% de 3).', n; end if;
  if not exists (select 1 from public.customer_invoice ci join public.journal_entry j on j.id = ci.entry_id
                  where ci.import_run_id = v_r.id and ci.origin = 'traida' and ci.status = 'emitida' and ci.series_code = 'A21E' and ci.number = 9001
                    and j.external_series = '1' and ci.total = 121) then
    raise exception 'PRUEBA A21e · 2: falta la emitida traída, atada a su asiento.';
  end if;
  if not exists (select 1 from public.supplier_invoice si join public.journal_entry j on j.id = si.journal_entry_id
                  where si.import_run_id = v_r.id and si.source = 'traida' and si.status = 'aprobada' and si.invoice_number = 'R-A21E-1'
                    and j.external_series = '2' and si.grand_total = 60.50) then
    raise exception 'PRUEBA A21e · 2: falta la recibida traída, atada a su asiento.';
  end if;
  if (select count(*) from public.company_account where company_id = c and code in ('43000921', '41000921')) <> 2 then
    raise exception 'PRUEBA A21e · 2: no se han creado las cuentas del cliente y del proveedor.';
  end if;
  if not exists (select 1 from public.journal_line l join public.journal_entry j on j.id = l.entry_id
                  where j.import_run_id = v_r.id and j.external_series = '1' and l.vat_book = 'issued' and l.tax_base = 100) then
    raise exception 'PRUEBA A21e · 2: el IVA de la emitida no ha entrado con su tipo y su base.';
  end if;
  k := public.conta_traer_lo_nuevo_conocidos(c, date '2026-11-01', date '2026-11-30');
  if (k->>'inicio')::date <> date '2026-11-01' or not (k->'traidos') @> '["2026|1|9001", "2026|2|9001", "2026|3|9001"]'::jsonb then
    raise exception 'PRUEBA A21e · 2: lo conocido no dice lo traído: %', k;
  end if;
  insert into _a21e values ('carga', v_r.id);
  raise notice 'PRUEBA A21e · 2: «%» OK', r->>'texto';
end $$;

-- 3 · Otra vez lo mismo: no entra nada ni se crea ninguna carga -----------------------------------------------------------
do $$
declare r jsonb; n0 int; n1 int;
begin
  select count(*) into n0 from public.import_run where company_id = pg_temp.p('empresa')::uuid;
  r := public.conta_traer_lo_nuevo(pg_temp.p('empresa')::uuid, date '2026-11-01', date '2026-11-30', pg_temp.p('datos')::jsonb, 'Prueba A21e');
  select count(*) into n1 from public.import_run where company_id = pg_temp.p('empresa')::uuid;
  if (r->>'asientos')::int <> 0 or (r->>'saltados')::int <> 3 or n1 <> n0 or r->>'carga' is not null then
    raise exception 'PRUEBA A21e · 3: lo traído vuelve a entrar o deja una carga: % (% → %)', r, n0, n1;
  end if;
  raise notice 'PRUEBA A21e · 3: otra vez, no entra nada («%»). OK', r->>'texto';
end $$;

-- 4 · Un asiento que no cuadra: para, y no entra nada del trozo -------------------------------------------------------------
do $$
declare d jsonb := pg_temp.p('datos')::jsonb; ok boolean := false; n0 int; n1 int;
begin
  d := jsonb_set(d, '{asientos}', jsonb_build_array(
    jsonb_set(jsonb_set(d->'asientos'->2, '{documento}', '"9002"'), '{clave}', '"3.9002"'),
    jsonb_set(jsonb_set(jsonb_set(d->'asientos'->2, '{documento}', '"9003"'), '{clave}', '"3.9003"'), '{apuntes,0,debe}', '99')));
  select count(*) into n0 from public.journal_entry where company_id = pg_temp.p('empresa')::uuid;
  begin perform public.conta_traer_lo_nuevo(pg_temp.p('empresa')::uuid, date '2026-11-01', date '2026-11-30', d, 'Prueba A21e');
  exception when others then ok := sqlerrm like 'El asiento 3/9003 del 10/11/2026 de ERP10 no cuadra%'; end;
  select count(*) into n1 from public.journal_entry where company_id = pg_temp.p('empresa')::uuid;
  if not ok or n1 <> n0 then raise exception 'PRUEBA A21e · 4: un asiento que no cuadra no para todo el trozo (% % → %).', ok, n0, n1; end if;
  raise notice 'PRUEBA A21e · 4: un asiento que no cuadra para el trozo entero. OK';
end $$;

-- 5 · Lo que salió de Sumied a ERP10 se salta -------------------------------------------------------------------------------
reset role;
do $$
declare d jsonb := pg_temp.p('datos')::jsonb; v_e uuid;
begin
  select id into v_e from public.journal_entry where import_run_id = pg_temp.p('carga')::uuid and external_series = '3';
  insert into public.conta_erp10_envio (account_id, company_id, entry_id, clase, estado, erp10_ejercicio, erp10_serie, erp10_documento, intentos)
  values (pg_temp.p('cuenta')::uuid, pg_temp.p('empresa')::uuid, v_e, 'asiento', 'en_erp10', '2026', '3', 9004, 1);
  d := jsonb_set(d, '{asientos}', jsonb_build_array(jsonb_set(jsonb_set(d->'asientos'->2, '{documento}', '"9004"'), '{clave}', '"3.9004"')));
  insert into _a21e values ('salido', d::text);
end $$;
set local role authenticated;
do $$
declare r jsonb; k jsonb;
begin
  r := public.conta_traer_lo_nuevo(pg_temp.p('empresa')::uuid, date '2026-11-01', date '2026-11-30', pg_temp.p('salido')::jsonb, 'Prueba A21e');
  k := public.conta_traer_lo_nuevo_conocidos(pg_temp.p('empresa')::uuid, date '2026-11-01', date '2026-11-30');
  if (r->>'asientos')::int <> 0 or (r->>'saltados')::int <> 1 or not (k->'de_sumied') @> '["2026|3|9004"]'::jsonb then
    raise exception 'PRUEBA A21e · 5: lo salido de Sumied no se salta: % · %', r, k->'de_sumied';
  end if;
  raise notice 'PRUEBA A21e · 5: lo que salió de Sumied a ERP10 se salta. OK';
end $$;
reset role;

\i supabase/vuelta-atras/20261209T2300_a21e_traer_lo_nuevo.down.sql
do $$ begin
  if to_regprocedure('public.conta_traer_lo_nuevo(uuid,date,date,jsonb,text)') is not null
     or to_regprocedure('public.conta_traer_lo_nuevo_conocidos(uuid,date,date)') is not null then
    raise exception 'PRUEBA A21e · 6: la vuelta atrás no quita las funciones.';
  end if;
  raise notice 'PRUEBA A21e · 6: la vuelta atrás las quita. OK';
end $$;
rollback;
