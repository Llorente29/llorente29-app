-- supabase/staging/sql/20261228_d5szpu_soc5_abono_con_retencion_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261228T2215 (el abono de un profesional, con su retención en negativo, entra en el alta de una sociedad) y de su vuelta atrás, con \i
-- dentro de la transacción y ROLLBACK: staging no cambia. Las sociedades se crean aquí, INVENTADAS (T11).
-- Lo que cambia: supplier_invoice_retencion_completa, la regla de public.supplier_invoice.
--   1. Con la regla de antes, el alta se para (lo de la 1025 y la 1299).
--   2. Con la nueva entran la factura y su abono, por el alta y por lo de después del día de inicio, cada uno con su signo; y los asientos dejan el mayor a cero.
--   3. Lo que sigue sin caber: una retención negativa en una factura normal, y una retención sin su tipo.
--   4. La vuelta atrás: con un abono dentro se niega; sin él, la regla queda como estaba.
--
-- sin usuario: lo del alta lo llama el servidor; aquí se llama por dentro.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA d5szpu: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '180s';
create function pg_temp.regla() returns text language sql as $f$ select pg_get_constraintdef(oid) from pg_constraint where conrelid = 'public.supplier_invoice'::regclass and conname = 'supplier_invoice_retencion_completa' $f$;
-- Si esta base ya la tiene, se empieza por como estaba.
\i supabase/vuelta-atras/20261228T2215_d5szpu_soc5_abono_con_retencion.down.sql
create temp table _d6 on commit drop as select pg_temp.regla() antes;

-- Una compra como la manda el programa (céntimos): su asiento y su factura. ------------------------------------------------------------
create function pg_temp.ap(p_cuenta text, p_debe int, p_haber int, p_mas jsonb default '{}') returns jsonb language sql as $f$
  select jsonb_build_object('concepto', 'x', 'cuenta', p_cuenta, 'nombre', 'INVENTADA', 'debe', p_debe, 'haber', p_haber) || p_mas $f$;
create function pg_temp.compra(p_doc text, p_fecha text, p_numero text, p_base int, p_cuota int, p_ret int default 0, p_pendiente int default 0, p_fecha_fac text default null) returns jsonb language sql as $f$
  select jsonb_build_object(
    'a', jsonb_build_object('clave', '2.' || p_doc, 'serie', '2', 'documento', p_doc, 'fecha', p_fecha, 'concepto', p_numero || '-INVENTADO', 'apuntesLeidos', case when p_ret <> 0 then 4 else 3 end, 'apuntes',
      jsonb_build_array(pg_temp.ap('62300000', p_base, 0), pg_temp.ap('47200021', p_cuota, 0, jsonb_build_object('iva', jsonb_build_object('tipo', 21, 'base', p_base, 'libro', 'received'))))
      || case when p_ret <> 0 then jsonb_build_array(pg_temp.ap('47510015', 0, p_ret, jsonb_build_object('retencion', jsonb_build_object('tipo', 15, 'base', p_base)))) else '[]'::jsonb end
      || jsonb_build_array(pg_temp.ap('41000001', 0, p_base + p_cuota - p_ret))),
    'f', jsonb_build_object('libro', 'recibidas', 'numero', p_numero, 'serie', null, 'numeroSolo', null, 'fecha', coalesce(p_fecha_fac, p_fecha), 'nif', 'A00000000', 'nombre', 'PROVEEDOR INVENTADO D6',
      'tramos', jsonb_build_array(jsonb_build_object('tipo', 21, 'base', p_base, 'cuota', p_cuota)), 'base', p_base, 'cuota', p_cuota, 'total', p_base + p_cuota - p_ret,
      'retencion', case when p_ret <> 0 then jsonb_build_object('tipo', 15, 'importe', p_ret) end, 'asiento', '2.' || p_doc || '|' || p_fecha, 'pendiente', p_pendiente)) $f$;
create function pg_temp.datos(p_x jsonb) returns jsonb language sql as $f$
  select jsonb_build_object('version', 1, 'programa', 'erp10', 'ficheros', '[]'::jsonb, 'largos', '[8]'::jsonb,
    'asientos', (select jsonb_agg(y->'a') from jsonb_array_elements(p_x) y), 'facturas', (select jsonb_agg(y->'f') from jsonb_array_elements(p_x) y),
    'cuentas', (select jsonb_agg(distinct jsonb_build_object('codigo', z->>'cuenta', 'nombre', 'INVENTADA')) from jsonb_array_elements(p_x) y, jsonb_array_elements(y->'a'->'apuntes') z),
    'terceros', jsonb_build_array(jsonb_build_object('clase', 'proveedor', 'codigo', '41000001', 'nombre', 'PROVEEDOR INVENTADO D6', 'nombreComercial', '', 'nif', 'A00000000')),
    'aprendido', '[]'::jsonb, 'pendientesNoExactos', '[]'::jsonb, 'raros', '[]'::jsonb, 'inmovilizado', null, 'frases', '[]'::jsonb,
    'sumas', (select jsonb_agg(q) from (select z->>'cuenta' as cuenta, 'INVENTADA' as nombre, sum((z->>'debe')::int) as debe, sum((z->>'haber')::int) as haber from jsonb_array_elements(p_x) y, jsonb_array_elements(y->'a'->'apuntes') z group by 1) q)) $f$;
create function pg_temp.sociedad(p_c uuid, p_x jsonb, p_alta boolean) returns void language plpgsql as $f$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; u constant uuid := 'c0e20000-0000-4000-8000-0000000000e1'; r jsonb;
begin
  insert into public.company (id, account_id, legal_name, tax_id, tax_id_type, entity_kind, setup_step, setup_completed_at) values (p_c, a, 'Prueba d5szpu soc5 ' || right(p_c::text, 6), 'D5SZPU' || right(p_c::text, 6), 'foreign', 'company', 'hecho', now());
  insert into public.company_tax_profile (account_id, company_id, tax_territory, chart_kind, account_digits, tax_forms) values (a, p_c, 'peninsula_baleares', 'pymes', 8, array['303']);
  insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on) values (a, p_c, '2026', '2026-01-01', '2026-12-31');
  if p_alta then
    insert into public.conta_alta_sociedad (account_id, codigo, orden, estado, paso, turno, reservada_en, inicio, ejercicios, ficha, ok_por, ok_por_nombre, ok_texto, company_id)
    values (a, (99500 + (select count(*) from public.conta_alta_sociedad))::text, 1, 'en_curso', 'libros', gen_random_uuid(), now(), '2026-10-01', '{2026}', '{"nif":"B00000000","nombre":"INVENTADA","digitos":8}', u, 'Prueba', 'Prueba', p_c);
  end if;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', u, 'role', 'authenticated')::text, true);
  perform public.conta_fijar_corte(p_c, date '2026-11-30', 'erp10');
  r := public.conta_traer_cargar(p_c, '2026', pg_temp.datos(p_x), 'Prueba d5szpu soc5');
  while coalesce((r->>'acabado')::boolean, true) is false loop r := public.conta_traer_seguir((r->>'carga')::uuid); end loop;
  update public.import_run set detail = detail || '{"sumas_de": "lectura_completa"}' where id = (r->>'carga')::uuid;   -- como el alta (conta_alta_sociedad_traer)
  perform public.conta_traer_dar_por_bueno((r->>'carga')::uuid, 'Prueba d5szpu soc5');
end $f$;
create function pg_temp.una(p_c uuid) returns void language sql as $f$
  select pg_temp.sociedad(p_c, jsonb_build_array(pg_temp.compra('1', '2026-02-10', 'D6-1', 216000, 45360, 32400), pg_temp.compra('2', '2026-02-27', 'D6-2', -216000, -45360, -32400)), true) $f$;

-- 1 · ------------------------------------------------------------------------------------------------------------------------------------
do $$ begin
  begin
    perform pg_temp.una('c0e25000-0000-4000-8000-000000000001');
  exception when check_violation then
    if sqlerrm not like '%supplier_invoice_retencion_completa%' then raise; end if;
    return;
  end;
  raise exception 'PRUEBA d5szpu · 1: con la regla de antes el abono entra.';
end $$;

\i supabase/migrations/20261228T2215_d5szpu_soc5_abono_con_retencion.sql
\i supabase/migrations/20261228T2215_d5szpu_soc5_abono_con_retencion.sql

-- 2 y 3 · --------------------------------------------------------------------------------------------------------------------------------
do $$
declare v text; c constant uuid := 'c0e25000-0000-4000-8000-000000000001'; r jsonb; s uuid; w uuid;
begin
  if (select antes = pg_temp.regla() from _d6) then raise exception 'PRUEBA d5szpu · 2: la regla no cambia.'; end if;
  if not (select convalidated from pg_constraint where conrelid = 'public.supplier_invoice'::regclass and conname = 'supplier_invoice_retencion_completa') then raise exception 'PRUEBA d5szpu · 2: la regla queda sin comprobar.'; end if;
  begin
    perform pg_temp.una(c);
    r := public.conta_traer_lo_nuevo(c, '2026-12-01', '2026-12-31', pg_temp.datos(jsonb_build_array(pg_temp.compra('3', '2026-12-02', 'D6-3', -249000, -52290, -37350))), 'Prueba d5szpu soc5');
    select string_agg(concat_ws(':', i.invoice_number, i.tax_base_total::numeric(12,2), i.tax_total::numeric(12,2), i.withholding_amount::numeric(12,2), i.withholding_base::numeric(12,2), i.grand_total::numeric(12,2), w.rate::int), ' ' order by i.invoice_number), min(i.supplier_id::text)::uuid, min(w.id::text)::uuid
      into v, s, w from public.supplier_invoice i join public.withholding_rate w on w.id = i.withholding_rate_id where i.company_id = c;
    if v is distinct from 'D6-1:2160.00:453.60:324.00:2160.00:2289.60:15 D6-2:-2160.00:-453.60:-324.00:-2160.00:-2289.60:15 D6-3:-2490.00:-522.90:-373.50:-2490.00:-2639.40:15' then
      raise exception 'PRUEBA d5szpu · 2: entran así: % · %', v, r; end if;
    if exists (select 1 from public.journal_line l join public.journal_entry j on j.id = l.entry_id where j.company_id = c and j.entry_date < '2026-12-01' group by l.account_id having sum(l.debit) <> sum(l.credit)) then
      raise exception 'PRUEBA d5szpu · 2: la factura y su abono no dejan el mayor a cero.'; end if;
    begin
      update public.supplier_invoice set withholding_amount = -1 where company_id = c and invoice_number = 'D6-1';
      raise exception 'PRUEBA d5szpu · 3: una factura normal admite una retención negativa.' using errcode = 'D5000';
    exception when check_violation then null; end;
    begin
      update public.supplier_invoice set withholding_rate_id = null where company_id = c and invoice_number = 'D6-2';
      raise exception 'PRUEBA d5szpu · 3: un abono admite la retención sin su tipo.' using errcode = 'D5000';
    exception when check_violation then null; end;
  end;
end $$;

-- 4 · ------------------------------------------------------------------------------------------------------------------------------------
savepoint con_abono;
\set ON_ERROR_STOP 0
\i supabase/vuelta-atras/20261228T2215_d5szpu_soc5_abono_con_retencion.down.sql
rollback to savepoint con_abono;
\set ON_ERROR_STOP 1
do $$ begin
  if (select antes = pg_temp.regla() from _d6) or not exists (select 1 from public.supplier_invoice where withholding_amount < 0) then raise exception 'PRUEBA d5szpu · 4: con un abono dentro, la vuelta atrás no se niega.'; end if;
end $$;
update public.supplier_invoice set withholding_amount = null, withholding_rate_id = null where withholding_amount < 0;
set constraints all immediate;
\i supabase/vuelta-atras/20261228T2215_d5szpu_soc5_abono_con_retencion.down.sql
do $$ begin
  if (select antes <> pg_temp.regla() from _d6) then raise exception 'PRUEBA d5szpu · 4: la vuelta atrás no deja la regla como estaba.'; end if;
end $$;
select 'SOC5 · ABONO CON RETENCIÓN · CORRECTA' as resultado;
rollback;
