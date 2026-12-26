-- supabase/staging/sql/20261226_d5szpu_soc4_dos_veces_en_erp10_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261226T1540 (la compra que ERP10 tiene dos veces entra las dos veces en el alta de una sociedad), de la 20261226T1550 (las siete de la 717, la
-- 1407 y la 1476) y de sus vueltas atrás, con \i dentro de la transacción y ROLLBACK: staging no cambia. Las cuatro sociedades se crean aquí, INVENTADAS (T11).
-- Lo que cambia: public._conta_traer_seguir y public._conta_traer_lo_nuevo. Lo que toca: public.supplier_invoice y public.supplier_invoice_tax.
--   1. Durante el alta: entran las siete, marcadas, atadas a su asiento y con su aviso; y también una de las de después del día de inicio.
--   2. Lo que no cambia: la que ya está por la bandeja no entra otra vez, y fuera del alta (a mano o la traída sola) tampoco la que ERP10 tiene dos veces.
--   3. La 1550, sobre las sociedades como las dejó el alta de antes: queda lo mismo que en 1, sin mover un asiento ni el libro. Dos veces no cambia nada.
--   4. Las vueltas atrás.
--
-- sin usuario: lo del alta lo llama el servidor; aquí se llama por dentro. Los permisos de lo nuevo, en 1.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA d5szpu: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '180s';

create function pg_temp.huella() returns text language sql as $f$
  select md5(pg_get_functiondef('public._conta_traer_seguir(uuid,timestamptz)'::regprocedure)) || md5(pg_get_functiondef('public._conta_traer_lo_nuevo(uuid,date,date,jsonb,text,boolean)'::regprocedure)) $f$;
-- Si esta base ya la tiene, se empieza por como estaban.
do $$ begin
  if exists (select 1 from public.funcion_respaldo where migracion = '20261226T1540_d5szpu_soc4_dos_veces_en_erp10') then
    perform public._restaurar_funcion('public._conta_traer_seguir(uuid,timestamptz)', '20261226T1540_d5szpu_soc4_dos_veces_en_erp10');
    perform public._restaurar_funcion('public._conta_traer_lo_nuevo(uuid,date,date,jsonb,text,boolean)', '20261226T1540_d5szpu_soc4_dos_veces_en_erp10');
  end if;
end $$;
create temp table _d5 on commit drop as select pg_temp.huella() antes, null::text despues, null::text programa, null::text demas;

-- Una compra como la manda el programa (céntimos): su asiento y su factura. ------------------------------------------------------------
create function pg_temp.ap(p_cuenta text, p_debe int, p_haber int, p_mas jsonb default '{}') returns jsonb language sql as $f$
  select jsonb_build_object('concepto', 'x', 'cuenta', p_cuenta, 'nombre', 'INVENTADA', 'debe', p_debe, 'haber', p_haber) || p_mas $f$;
create function pg_temp.compra(p_doc text, p_fecha text, p_numero text, p_base int, p_cuota int, p_ret int default 0, p_pendiente int default 0, p_fecha_fac text default null) returns jsonb language sql as $f$
  select jsonb_build_object(
    'a', jsonb_build_object('clave', '2.' || p_doc, 'serie', '2', 'documento', p_doc, 'fecha', p_fecha, 'concepto', p_numero || '-INVENTADO', 'apuntesLeidos', case when p_ret > 0 then 4 else 3 end, 'apuntes',
      jsonb_build_array(pg_temp.ap('62300000', p_base, 0), pg_temp.ap('47200021', p_cuota, 0, jsonb_build_object('iva', jsonb_build_object('tipo', 21, 'base', p_base, 'libro', 'received'))))
      || case when p_ret > 0 then jsonb_build_array(pg_temp.ap('47510015', 0, p_ret, jsonb_build_object('retencion', jsonb_build_object('tipo', 15, 'base', p_base)))) else '[]'::jsonb end
      || jsonb_build_array(pg_temp.ap('41000001', 0, p_base + p_cuota - p_ret))),
    'f', jsonb_build_object('libro', 'recibidas', 'numero', p_numero, 'serie', null, 'numeroSolo', null, 'fecha', coalesce(p_fecha_fac, p_fecha), 'nif', 'A00000000', 'nombre', 'PROVEEDOR INVENTADO D5',
      'tramos', jsonb_build_array(jsonb_build_object('tipo', 21, 'base', p_base, 'cuota', p_cuota)), 'base', p_base, 'cuota', p_cuota, 'total', p_base + p_cuota - p_ret,
      'retencion', case when p_ret > 0 then jsonb_build_object('tipo', 15, 'importe', p_ret) end, 'asiento', '2.' || p_doc || '|' || p_fecha, 'pendiente', p_pendiente)) $f$;
create function pg_temp.datos(p_x jsonb) returns jsonb language sql as $f$
  select jsonb_build_object('version', 1, 'programa', 'erp10', 'ficheros', '[]'::jsonb, 'largos', '[8]'::jsonb,
    'asientos', (select jsonb_agg(y->'a') from jsonb_array_elements(p_x) y), 'facturas', (select jsonb_agg(y->'f') from jsonb_array_elements(p_x) y),
    'cuentas', (select jsonb_agg(distinct jsonb_build_object('codigo', z->>'cuenta', 'nombre', 'INVENTADA')) from jsonb_array_elements(p_x) y, jsonb_array_elements(y->'a'->'apuntes') z),
    'terceros', jsonb_build_array(jsonb_build_object('clase', 'proveedor', 'codigo', '41000001', 'nombre', 'PROVEEDOR INVENTADO D5', 'nombreComercial', '', 'nif', 'A00000000')),
    'aprendido', '[]'::jsonb, 'pendientesNoExactos', '[]'::jsonb, 'raros', '[]'::jsonb, 'inmovilizado', null, 'frases', '[]'::jsonb,
    'sumas', (select jsonb_agg(q) from (select z->>'cuenta' as cuenta, 'INVENTADA' as nombre, sum((z->>'debe')::int) as debe, sum((z->>'haber')::int) as haber from jsonb_array_elements(p_x) y, jsonb_array_elements(y->'a'->'apuntes') z group by 1) q)) $f$;
create function pg_temp.sociedad(p_c uuid, p_x jsonb, p_alta boolean) returns void language plpgsql as $f$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; u constant uuid := 'c0e20000-0000-4000-8000-0000000000e1'; r jsonb;
begin
  insert into public.company (id, account_id, legal_name, tax_id, tax_id_type, entity_kind, setup_step, setup_completed_at) values (p_c, a, 'Prueba d5szpu ' || right(p_c::text, 6), 'D5SZPU' || right(p_c::text, 6), 'foreign', 'company', 'hecho', now());
  insert into public.company_tax_profile (account_id, company_id, tax_territory, chart_kind, account_digits, tax_forms) values (a, p_c, 'peninsula_baleares', 'pymes', 8, array['303']);
  insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on) values (a, p_c, '2026', '2026-01-01', '2026-12-31');
  if p_alta then
    insert into public.conta_alta_sociedad (account_id, codigo, orden, estado, paso, turno, reservada_en, inicio, ejercicios, ficha, ok_por, ok_por_nombre, ok_texto, company_id)
    values (a, (99400 + (select count(*) from public.conta_alta_sociedad))::text, 1, 'en_curso', 'libros', gen_random_uuid(), now(), '2026-10-01', '{2026}', '{"nif":"B00000000","nombre":"INVENTADA","digitos":8}', u, 'Prueba', 'Prueba', p_c);
  end if;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', u, 'role', 'authenticated')::text, true);
  perform public.conta_fijar_corte(p_c, date '2026-11-30', 'erp10');
  r := public.conta_traer_cargar(p_c, '2026', pg_temp.datos(p_x), 'Prueba d5szpu');
  while coalesce((r->>'acabado')::boolean, true) is false loop r := public.conta_traer_seguir((r->>'carga')::uuid); end loop;
  update public.import_run set detail = detail || '{"sumas_de": "lectura_completa"}' where id = (r->>'carga')::uuid;   -- como el alta (conta_alta_sociedad_traer)
  perform public.conta_traer_dar_por_bueno((r->>'carga')::uuid, 'Prueba d5szpu');
end $f$;
create function pg_temp.cuatro(p_alta boolean) returns void language sql as $f$
  select pg_temp.sociedad('f5fa16e2-138c-4722-ab33-667c3e716866', jsonb_build_array(pg_temp.compra('1', '2026-06-03', '0281', 21420, 4498), pg_temp.compra('2', '2026-06-05', '7683', 1021, 214),
    pg_temp.compra('3', '2026-06-15', '8120', 21120, 4435), pg_temp.compra('4', '2026-06-15', '0038', 83026, 17435)), false);
  select pg_temp.sociedad('62f33e24-d1fe-44b2-9c7d-d58617466689', jsonb_build_array(pg_temp.compra('3', '2026-01-29', '2026/1/23', 10000, 2100, 1500, 3840),
    pg_temp.compra('14', '2026-06-19', '2026/1/23', 10000, 2100, 1500, 10600, '2026-01-29')), p_alta);
  select pg_temp.sociedad('01183c83-ece5-4eb9-adb1-5864755df5af', jsonb_build_array(pg_temp.compra('7', '2026-02-10', '2026/1/86', 4000, 840), pg_temp.compra('36', '2026-06-19', '2026/1/86', 4000, 840, 0, 0, '2026-02-10')), p_alta);
  select pg_temp.sociedad('e32eebba-66dd-436d-b4d5-7f7f7b33f914', jsonb_build_array(pg_temp.compra('16', '2026-06-03', '0281', 21420, 4498), pg_temp.compra('18', '2026-06-05', '7683', 1021, 214),
    pg_temp.compra('22', '2026-06-15', '8120', 21120, 4435), pg_temp.compra('23', '2026-06-15', '0038', 83026, 17435, 0, 100461),
    pg_temp.compra('157', '2026-11-23', '6484', 26159, 5493, 0, 31652), pg_temp.compra('158', '2026-11-23', '6484', 26159, 5493, 0, 31652)), p_alta);
$f$;
create function pg_temp.queda() returns text language sql as $f$
  select count(*) || ' (' || count(i.not_duplicate_confirmed_at) || ' marcadas): ' || md5(string_agg(concat_ws('|', i.company_id, j.external_number, i.invoice_number, i.invoice_date, i.status, i.source, i.tax_base_total, i.tax_total, i.grand_total, i.withholding_amount,
      i.withholding_base, w.rate, i.import_pending::numeric(12,2), i.not_duplicate_confirmed_by_name, i.created_by_name, i.approved_by_name, i.supplier_id is not null,
      (select string_agg(concat_ws(':', z.vat_pct, z.base, z.vat_amount), ',') from public.supplier_invoice_tax z where z.supplier_invoice_id = i.id)), ' ' order by i.company_id, j.external_number::int))
    from public.supplier_invoice i join public.journal_entry j on j.id = i.journal_entry_id left join public.withholding_rate w on w.id = i.withholding_rate_id
   where i.company_id in ('62f33e24-d1fe-44b2-9c7d-d58617466689', '01183c83-ece5-4eb9-adb1-5864755df5af', 'e32eebba-66dd-436d-b4d5-7f7f7b33f914') $f$;
create function pg_temp.lo_demas() returns text language sql as $f$
  select concat_ws(' · ', (select md5(string_agg(j.id || coalesce(j.hash, ''), ',' order by j.id)) from public.journal_entry j join public.company c on c.id = j.company_id where c.legal_name like 'Prueba d5szpu %'),
    (select count(*) || ' ' || sum(b.tax_base) || ' ' || sum(b.tax_amount) from public.vat_book_entry b join public.company c on c.id = b.company_id where c.legal_name like 'Prueba d5szpu %')) $f$;

\i supabase/migrations/20261226T1540_d5szpu_soc4_dos_veces_en_erp10.sql
update _d5 set despues = pg_temp.huella();
\i supabase/migrations/20261226T1540_d5szpu_soc4_dos_veces_en_erp10.sql

-- 1 y 2 · -------------------------------------------------------------------------------------------------------------------------------
do $$
declare v text; n int; r jsonb; e constant uuid := 'e32eebba-66dd-436d-b4d5-7f7f7b33f914'; s uuid;
begin
  if (select antes = despues or despues <> pg_temp.huella() from _d5) then raise exception 'PRUEBA d5szpu · 1: no cambia, o la segunda vez vuelve a cambiar.'; end if;
  if has_function_privilege('anon', 'public._conta_alta_sociedad_doble(uuid,uuid,text,numeric)', 'execute') or has_function_privilege('authenticated', 'public._conta_alta_sociedad_doble(uuid,uuid,text,numeric)', 'execute') then
    raise exception 'PRUEBA d5szpu · 1: la nueva la puede llamar cualquiera.'; end if;
  begin
    delete from public.conta_alta_sociedad;
    perform pg_temp.cuatro(true);
    v := pg_temp.queda();
    if v not like '10 (7 marcadas)%' then raise exception 'PRUEBA d5szpu · 1: no entran las diez, siete marcadas: %', v; end if;
    select count(*) into n from public.import_run i, jsonb_array_elements(i.detail->'mirar') m where m->>'frase' like '%está dos veces en ERP10%' and i.company_id in (select company_id from public.conta_alta_sociedad);
    if n <> 7 then raise exception 'PRUEBA d5szpu · 1: hay % avisos, y eran 7.', n; end if;
    if (select string_agg(j.external_number || ':' || i.status || ':' || round(i.import_pending, 2), ' ' order by i.company_id, j.external_number) from public.supplier_invoice i join public.journal_entry j on j.id = i.journal_entry_id
         where i.company_id in (select company_id from public.conta_alta_sociedad) and j.external_number in ('3', '14', '23', '157', '158')) is distinct from '14:pagada:0.00 3:aprobada:38.40 157:aprobada:316.52 158:pagada:0.00 23:aprobada:1004.61' then
      raise exception 'PRUEBA d5szpu · 1: lo pendiente no es lo que se debe una sola vez.'; end if;
    -- Después del día de inicio, dentro del alta: una dos veces entra las dos; la que ya está en la bandeja, no.
    select supplier_id into s from public.supplier_invoice where company_id = e limit 1;
    insert into public.supplier_invoice (account_id, supplier_id, invoice_number, invoice_date, status, source, tax_base_total, tax_total, grand_total) values ('c0e20000-0000-4000-8000-0000000000e0', s, 'D5-900', '2026-12-01', 'en_revision', 'ocr', 10, 2.1, 12.1);
    r := public.conta_traer_lo_nuevo(e, '2026-12-01', '2026-12-31', pg_temp.datos(jsonb_build_array(pg_temp.compra('901', '2026-12-02', 'D5-901', 2000, 420), pg_temp.compra('902', '2026-12-03', 'D5-901', 2000, 420), pg_temp.compra('903', '2026-12-04', 'D5-900', 1000, 210))), 'Prueba d5szpu');
    select string_agg(j.external_number || ':' || coalesce(i.not_duplicate_confirmed_by_name, 'normal'), ' ' order by j.external_number) into v from public.supplier_invoice i join public.journal_entry j on j.id = i.journal_entry_id where i.company_id = e and j.external_number like '90_';
    if v is distinct from '901:normal 902:ERP10 la tiene dos veces' then raise exception 'PRUEBA d5szpu · 2: después del día de inicio: % · %', v, r; end if;
    -- Acabada el alta, a mano: el asiento entra y la factura no, como siempre. Y la traída sola se para.
    update public.conta_alta_sociedad set estado = 'dentro', turno = null, reservada_en = null, paso = 'hecho', dentro_en = now();
    r := public.conta_traer_lo_nuevo(e, '2026-12-01', '2026-12-31', pg_temp.datos(jsonb_build_array(pg_temp.compra('904', '2026-12-05', 'D5-901', 2000, 420))), 'Prueba d5szpu');
    if exists (select 1 from public.supplier_invoice i join public.journal_entry j on j.id = i.journal_entry_id where i.company_id = e and j.external_number = '904') then raise exception 'PRUEBA d5szpu · 2: fuera del alta también entra.'; end if;
    begin
      perform public._conta_traer_lo_nuevo(e, '2026-12-01', '2026-12-31', pg_temp.datos(jsonb_build_array(pg_temp.compra('905', '2026-12-05', 'D5-901', 2000, 420))), 'Prueba d5szpu', true);
      raise exception 'PRUEBA d5szpu · 2: la traída sola la deja pasar.';
    exception when check_violation then null;
    end;
    raise exception using errcode = 'D5000', message = pg_temp.queda();
  exception when sqlstate 'D5000' then null;
  end;
  begin
    perform pg_temp.cuatro(true);
    raise exception using errcode = 'D5000', message = pg_temp.queda();
  exception when sqlstate 'D5000' then update _d5 set programa = sqlerrm;
  end;
  raise notice 'PRUEBA d5szpu · 1: en el alta entran las diez, siete marcadas y con su aviso. OK';
  raise notice 'PRUEBA d5szpu · 2: la de la bandeja, la de fuera del alta y la de la traída sola, como siempre. OK';
end $$;

-- 3 · Las siete, sobre lo que dejó el alta de antes. ---------------------------------------------------------------------------------------
\i supabase/migrations/20261226T1550_d5szpu_soc4_siete_compras_dos_veces.sql
select pg_temp.cuatro(false);
do $$ begin
  if pg_temp.queda() not like '3 (0 marcadas)%' then raise exception 'PRUEBA d5szpu · 3: el punto de partida no es el que era: %', pg_temp.queda(); end if;
  update _d5 set demas = pg_temp.lo_demas();
end $$;
create temp table _antes on commit drop as select pg_temp.queda() q;
\i supabase/migrations/20261226T1550_d5szpu_soc4_siete_compras_dos_veces.sql
\i supabase/migrations/20261226T1550_d5szpu_soc4_siete_compras_dos_veces.sql
do $$ begin
  if pg_temp.queda() is distinct from (select programa from _d5) then raise exception 'PRUEBA d5szpu · 3: la corrección (%) no deja lo que hace el programa (%).', pg_temp.queda(), (select programa from _d5); end if;
  if pg_temp.lo_demas() is distinct from (select demas from _d5) then raise exception 'PRUEBA d5szpu · 3: ha movido un asiento o el libro.'; end if;
  raise notice 'PRUEBA d5szpu · 3: la corrección deja lo mismo que el programa, %, y ni un asiento cambia. OK', pg_temp.queda();
end $$;

-- 4 · Las vueltas atrás. --------------------------------------------------------------------------------------------------------------------
\i supabase/vuelta-atras/20261226T1550_d5szpu_soc4_siete_compras_dos_veces.down.sql
\i supabase/vuelta-atras/20261226T1540_d5szpu_soc4_dos_veces_en_erp10.down.sql
do $$ begin
  if pg_temp.queda() is distinct from (select q from _antes) or pg_temp.lo_demas() is distinct from (select demas from _d5) then raise exception 'PRUEBA d5szpu · 4: las facturas no quedan como estaban.'; end if;
  if pg_temp.huella() is distinct from (select antes from _d5) or to_regprocedure('public._conta_alta_sociedad_doble(uuid,uuid,text,numeric)') is not null then raise exception 'PRUEBA d5szpu · 4: las funciones no quedan como estaban.'; end if;
  raise notice 'PRUEBA d5szpu · 4: las vueltas atrás lo dejan todo como estaba. OK';
end $$;
rollback;
