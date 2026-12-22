-- supabase/staging/sql/20261223_xnb8jd_traer_autoliquidadas_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261223T1400 (una compra autoliquidada traída de ERP10 entra autoliquidada) y de su vuelta atrás, con \i dentro de
-- la transacción y ROLLBACK: staging no cambia. Datos INVENTADOS (T11), en la empresa del núcleo (semilla K02).
-- Lo que cambia: public._conta_traer_lo_nuevo, public._conta_traer_seguir, public.conta_libro_apuntes_347 y public._conta_349_lineas.
-- Los caminos:
--   1. Se aplica dos veces y la segunda no cambia nada; _conta_traer_tipo_iva no se llama con sesión.
--   2. Sola, una con la 477 distinta de la 472 no entra y dice por qué. Con el botón: la autoliquidada entra como inversión del sujeto pasivo; la de un proveedor de la UE con NIF-IVA, como
--      intracomunitaria; su abono, en negativo; una normal y una emitida, como siempre; y la dudosa, sin tipo y en «lo que hay que mirar».
--   3. La carga entera (conta_traer_cargar y conta_traer_seguir): lo mismo.
--   4. El 303 del 4T: lo que se devenga es lo que se deduce.
--   4b. El 349: la de la UE y su abono, con el NIF, el país y el nombre de su proveedor.
--   5. El 347: una autoliquidada nacida en Sumied cuenta por su base (40, no 48,40); una normal, con su IVA.
--   6. La vuelta atrás deja las cuatro como estaban y quita la nueva.
--
-- sin usuario: lo de dentro lo llama el servicio; el botón y la carga sí se prueban como «authenticated» (2 y 3), dentro del bloque.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA xnb8jd: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';

-- 0 · El 347, como está en producción: staging puede tener el de antes de la 20261223T1000 y la T1130 (allí solo pasó su prueba).
\i supabase/migrations/20261223T1000_z4r10c_347_lo_traido_con_su_nif.sql
\i supabase/migrations/20261223T1130_z4r10c_347_sin_los_suplidos.sql

-- 1 · Dos veces. -------------------------------------------------------------------------------------------------------------
create temp table _x8f on commit drop as
  select f.firma, coalesce((select r.huella from public.funcion_respaldo r where r.migracion = '20261223T1400_xnb8jd_traer_autoliquidadas' and r.firma = f.firma),
                           md5(pg_get_functiondef(f.firma::regprocedure))) as antes, null::text as despues
    from (values ('public._conta_traer_lo_nuevo(uuid,date,date,jsonb,text,boolean)'), ('public._conta_traer_seguir(uuid,timestamp with time zone)'), ('public.conta_libro_apuntes_347(uuid,integer)'), ('public._conta_349_lineas(uuid,integer,text)')) f(firma);
\i supabase/migrations/20261223T1400_xnb8jd_traer_autoliquidadas.sql
update _x8f set despues = md5(pg_get_functiondef(firma::regprocedure));
\i supabase/migrations/20261223T1400_xnb8jd_traer_autoliquidadas.sql
do $$ begin
  if exists (select 1 from _x8f where despues = antes or despues <> md5(pg_get_functiondef(firma::regprocedure))) then
    raise exception 'PRUEBA xnb8jd · 1: no cambia las cuatro, o la segunda vez las vuelve a cambiar.';
  end if;
  if has_function_privilege('authenticated', 'public._conta_traer_tipo_iva(jsonb,jsonb,jsonb)', 'execute') or has_function_privilege('anon', 'public._conta_traer_tipo_iva(jsonb,jsonb,jsonb)', 'execute') then
    raise exception 'PRUEBA xnb8jd · 1: la función de dentro se puede llamar con sesión.';
  end if;
  raise notice 'PRUEBA xnb8jd · 1: se aplica dos veces y la segunda no cambia nada. OK';
end $$;

-- Una recibida de ERP10 en la forma de la carga, en céntimos. p_477: lo que lleva su 477 (null, una normal).
create function pg_temp.asiento(p_doc text, p_fecha text, p_cuenta text, p_base int, p_477 int) returns jsonb language sql as $f$
  with k as (select p_base as b, round(p_base * 0.21)::int as i)
  select jsonb_build_object('clave', '2.' || p_doc, 'serie', '2', 'documento', p_doc, 'fecha', p_fecha, 'concepto', 'Inventado xnb8jd ' || p_doc, 'apuntesLeidos', case when p_477 is null then 3 else 4 end, 'apuntes', (
    select jsonb_agg(jsonb_build_object('concepto', 'x', 'cuenta', y.c, 'debe', greatest(y.d, 0), 'haber', greatest(-y.d, 0)) || coalesce(y.x, '{}') order by y.o)
      from (values (1, '62900000', b, null::jsonb), (2, '47200000', i, jsonb_build_object('iva', jsonb_build_object('tipo', 21, 'base', abs(b), 'libro', 'received'))),
                   (3, '47700000', -p_477, null), (4, p_cuenta, -(b + i - coalesce(p_477, 0)), null)) y(o, c, d, x) where y.d is not null)) from k $f$;
create function pg_temp.datos(p_asientos jsonb) returns jsonb language sql as $f$
  select jsonb_build_object('version', 1, 'programa', 'erp10', 'ficheros', '[]'::jsonb, 'largos', '[8]'::jsonb, 'asientos', p_asientos,
    'facturas', (select jsonb_agg(jsonb_build_object('libro', 'recibidas', 'numero', 'X8-' || (a->>'documento'), 'serie', 'X8', 'numeroSolo', a->>'documento', 'fecha', a->>'fecha',
        'nif', case when a->'apuntes'->-1->>'cuenta' = '41000912' then 'DE000000000' else 'B00000000' end, 'nombre', 'INVENTADO', 'tramos', jsonb_build_array(jsonb_build_object('base', s.b, 'tipo', 21, 'cuota', s.i)),
        'base', s.b, 'cuota', s.i, 'total', s.t, 'retencion', null, 'asiento', (a->>'clave') || '|' || (a->>'fecha'), 'pendiente', s.t))
      from jsonb_array_elements(p_asientos) a cross join lateral (
        select sum((x->>'debe')::int - (x->>'haber')::int) filter (where x->>'cuenta' = '62900000') b, sum((x->>'debe')::int - (x->>'haber')::int) filter (where x->>'cuenta' = '47200000') i,
               sum((x->>'haber')::int - (x->>'debe')::int) filter (where x->>'cuenta' like '41%') t from jsonb_array_elements(a->'apuntes') x) s),
    'cuentas', jsonb_build_array(jsonb_build_object('codigo', '41000911', 'nombre', 'PROVEEDOR INVENTADO X8'), jsonb_build_object('codigo', '41000912', 'nombre', 'PROVEEDOR INVENTADO DE LA UE X8'),
      jsonb_build_object('codigo', '62900000', 'nombre', 'Otros'), jsonb_build_object('codigo', '47200000', 'nombre', 'IVA'), jsonb_build_object('codigo', '47700000', 'nombre', 'IVA')),
    'terceros', jsonb_build_array(jsonb_build_object('clase', 'proveedor', 'codigo', '41000911', 'nombre', 'PROVEEDOR INVENTADO X8', 'nombreComercial', '', 'nif', 'B00000000'),
      jsonb_build_object('clase', 'proveedor', 'codigo', '41000912', 'nombre', 'PROVEEDOR INVENTADO DE LA UE X8', 'nombreComercial', '', 'nif', 'DE000000000')),
    'aprendido', '[]'::jsonb, 'pendientesNoExactos', '[]'::jsonb, 'raros', '[]'::jsonb, 'sumas', '[]'::jsonb, 'inmovilizado', null, 'frases', '[]'::jsonb) $f$;
-- Lo que hay en el libro y en los apuntes de lo traído: documento, tipo, autoliquidada, clave, calificación, base, cuota y a deducir.
create function pg_temp.queda(p_company uuid) returns text language sql as $f$
  select string_agg(concat_ws(':', j.external_number, coalesce(t.code, 'sin tipo'), v.reverse_charge, v.operation_key, v.qualification, v.tax_base, v.tax_amount, v.deductible_amount), ' ' order by j.external_number::int)
    from public.journal_entry j join public.journal_line l on l.entry_id = j.id join public.company_account c on c.id = l.company_account_id and c.code = '47200000'
    left join public.tax_rate t on t.id = l.tax_rate_id left join public.vat_book_entry v on v.line_id = l.id and v.voided_at is null
   where j.company_id = p_company and j.external_number::int between 9101 and 9109 $f$;

create temp table _x8 on commit drop as select null::uuid as empresa, null::jsonb as r303;
grant all on _x8 to authenticated;

-- 2 · Lo nuevo. --------------------------------------------------------------------------------------------------------------
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2'; a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; r jsonb; v text;
  v_bien constant text := '9101:isp:t:01:S2:100.00:21.00:21.00 9102:ue_compra:t:09:S2:200.00:42.00:42.00 9103:ue_compra:t:09:S2:-50.00:-10.50:-10.50 9104:iva_general:f:01:S1:300.00:63.00:63.00 9105:sin tipo';
begin
  delete from public.conta_erp10_libro_ingresos where company_id = emp;
  update public.bank_settings set cutover_date = null where company_id = emp;
  perform set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
  perform public.conta_fijar_corte(emp, date '2026-10-31', 'erp10');
  -- El de la UE, con su NIF-IVA en su ficha: lo sabe Sumied, no ERP10.
  insert into public.supplier (account_id, name, tax_id, tax_id_type, country_code) values (a, 'PROVEEDOR INVENTADO DE LA UE X8', 'DE000000000', 'vat_eu', 'DE');
  update _x8 set r303 = public.conta_impuesto_303_desde_libro(emp, 2026, '4T');
  begin
    perform public._conta_traer_lo_nuevo(emp, '2026-11-07', '2026-11-07', pg_temp.datos(jsonb_build_array(pg_temp.asiento('9105', '2026-11-07', '41000911', 40000, 100))), 'Prueba xnb8jd', true);
    raise exception 'PRUEBA xnb8jd · 2: sola, la dudosa ha entrado.';
  exception when sqlstate '23514' then
    if sqlerrm not like 'Lleva IVA repercutido%' then raise; end if;
  end;
  perform set_config('role', 'authenticated', true);
  r := public.conta_traer_lo_nuevo(emp, '2026-11-01', '2026-11-30', pg_temp.datos(jsonb_build_array(
    pg_temp.asiento('9101', '2026-11-03', '41000911', 10000, 2100), pg_temp.asiento('9102', '2026-11-04', '41000912', 20000, 4200), pg_temp.asiento('9103', '2026-11-05', '41000912', -5000, -1050),
    pg_temp.asiento('9104', '2026-11-06', '41000911', 30000, null), pg_temp.asiento('9105', '2026-11-07', '41000911', 40000, 100))), 'Prueba xnb8jd');
  perform set_config('role', 'none', true);
  v := pg_temp.queda(emp);
  if (r->>'asientos')::int <> 5 or v is distinct from v_bien then raise exception 'PRUEBA xnb8jd · 2: lo nuevo no entra bien: % · %', v, r; end if;
  if r->'mirar'->0->>'frase' not like 'El asiento 9105 del 07/11/2026 lleva IVA repercutido%' or jsonb_array_length(r->'mirar') <> 1 then raise exception 'PRUEBA xnb8jd · 2: la dudosa no se dice: %', r->'mirar'; end if;
  raise notice 'PRUEBA xnb8jd · 2: lo nuevo: %. OK', v;
end $$;

-- 4 · El 303, con lo de antes (2): la 9101 y las dos de la UE, a los dos lados; la normal, a deducir. ----------------------------------------------
do $$
declare x jsonb := public.conta_impuesto_303_desde_libro('c0e20000-0000-4000-8000-0000000000e2', 2026, '4T'); v text;
begin
  select string_agg(q.c || ':' || (coalesce((x->'casillas'->>q.c)::numeric, 0) - coalesce((z.r303->'casillas'->>q.c)::numeric, 0)), ' ' order by q.c) into v
    from _x8 z cross join (values ('11'), ('13'), ('29'), ('37')) q(c);
  if v <> '11:31.50 13:21.00 29:84.00 37:31.50' then raise exception 'PRUEBA xnb8jd · 4: el 303 no sale bien: %', v; end if;
  raise notice 'PRUEBA xnb8jd · 4: el 303 del 4T: %. OK', v;
  -- 4b · El 349, con su proveedor.
  select string_agg(concat_ws(':', z.f->>'nif_ue', z.f->>'pais', z.f->>'nombre', z.f->>'base'), ' ' order by (z.f->>'base')::numeric) into v
    from (select to_jsonb(q) f from public._conta_349_lineas('c0e20000-0000-4000-8000-0000000000e2', 2026, '4T') q) z where z.f->>'nif_ue' = 'DE000000000';
  if v is distinct from 'DE000000000:DE:PROVEEDOR INVENTADO DE LA UE X8:-50.00 DE000000000:DE:PROVEEDOR INVENTADO DE LA UE X8:200.00' then
    raise exception 'PRUEBA xnb8jd · 4b: el 349 no lleva su proveedor: % · %', v, (select jsonb_agg(to_jsonb(q)) from public._conta_349_lineas('c0e20000-0000-4000-8000-0000000000e2', 2026, '4T') q); end if;
  raise notice 'PRUEBA xnb8jd · 4b: el 349: %. OK', v;
end $$;

-- 3 · La carga entera, en una empresa nueva. -----------------------------------------------------------------------------------
do $$
declare v_acc constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; c uuid; r jsonb; v text; d7 text := lpad(floor(random() * 1e7)::bigint::text, 7, '0'); s int := 0; x int;
begin
  for i in 1..7 loop
    x := substr(d7, i, 1)::int;
    if i % 2 = 1 then x := x * 2; s := s + x / 10 + x % 10; else s := s + x; end if;
  end loop;
  insert into public.company (account_id, legal_name, tax_id, tax_id_type, entity_kind, setup_step, setup_completed_at)
  values (v_acc, 'Prueba xnb8jd inventada', 'B' || d7 || ((10 - s % 10) % 10)::text, 'nif_es', 'company', 'hecho', now()) returning id into c;
  insert into public.company_tax_profile (account_id, company_id, tax_territory, chart_kind, account_digits, tax_forms) values (v_acc, c, 'peninsula_baleares', 'pymes', 8, array['303']);
  insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on) values (v_acc, c, '2026', '2026-01-01', '2026-12-31');
  perform set_config('role', 'authenticated', true);
  r := public.conta_traer_cargar(c, '2026', pg_temp.datos(jsonb_build_array(
    pg_temp.asiento('9101', '2026-03-03', '41000911', 10000, 2100), pg_temp.asiento('9102', '2026-03-04', '41000912', 20000, 4200), pg_temp.asiento('9103', '2026-03-05', '41000912', -5000, -1050),
    pg_temp.asiento('9104', '2026-03-06', '41000911', 30000, null), pg_temp.asiento('9105', '2026-03-07', '41000911', 40000, 100))), 'Prueba xnb8jd');
  while coalesce((r->>'acabado')::boolean, true) is false loop r := public.conta_traer_seguir((r->>'carga')::uuid); end loop;
  perform set_config('role', 'none', true);
  select string_agg(j.external_number || ':' || coalesce(t.code, 'sin tipo'), ' ' order by j.external_number) into v
    from public.journal_entry j join public.journal_line l on l.entry_id = j.id join public.company_account k on k.id = l.company_account_id and k.code = '47200000' left join public.tax_rate t on t.id = l.tax_rate_id where j.company_id = c;
  if not exists (select 1 from public.import_run i, jsonb_array_elements(i.detail->'mirar') m where i.id = (r->>'carga')::uuid and m->>'frase' like 'El asiento 9105 del 07/03/2026 lleva IVA repercutido%') then raise exception 'PRUEBA xnb8jd · 3: la dudosa no se dice.'; end if;
  if v is distinct from '9101:isp 9102:ue_compra 9103:ue_compra 9104:iva_general 9105:sin tipo' then raise exception 'PRUEBA xnb8jd · 3: la carga entera no entra bien: % · %', v, r; end if;
  raise notice 'PRUEBA xnb8jd · 3: la carga entera: %. OK', v;
end $$;

-- 5 · El 347 de lo nacido en Sumied. -------------------------------------------------------------------------------------------
set local session_replication_role = replica;   -- (con «set»: en Supabase, set_config no deja)
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2'; a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0';
begin
  insert into public.vat_book_entry (account_id, company_id, entry_id, book, invoice_type, number, issue_date, counterpart_tax_id, counterpart_name, operation_key, qualification, tax_base, tax_rate, tax_amount, total, reverse_charge, source_type)
  values (a, emp, gen_random_uuid(), 'received', 'F1', 'X8-SUMIED', '2026-12-04', 'B00000000', 'Inventado', '01', 'S2', 40, 21, 8.40, 48.40, true, 'supplier_invoice'),
         (a, emp, gen_random_uuid(), 'received', 'F1', 'X8-NORMAL', '2026-12-04', 'B00000000', 'Inventado', '01', 'S1', 40, 21, 8.40, 48.40, false, 'supplier_invoice'),
         (a, emp, gen_random_uuid(), 'issued', 'F1', 'X8-VENTA', '2026-12-04', 'B00000000', 'Inventado', '01', 'S2', 40, 21, 0, 40, true, 'customer_invoice');
end $$;
set local session_replication_role = origin;
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2'; v text;
begin
  select string_agg(x.number || ':' || x.total, ' ' order by x.number) into v from public.conta_libro_apuntes_347(emp, 2026) x where x.number in ('X8-SUMIED', 'X8-NORMAL', 'X8-VENTA');
  if v is distinct from 'X8-NORMAL:48.40 X8-SUMIED:40.00 X8-VENTA:40.00' then raise exception 'PRUEBA xnb8jd · 5: el 347 no cuenta bien: %', v; end if;
  raise notice 'PRUEBA xnb8jd · 5: el 347: %. OK', v;
end $$;

-- 6 · La vuelta atrás. ---------------------------------------------------------------------------------------------------------
\i supabase/vuelta-atras/20261223T1400_xnb8jd_traer_autoliquidadas.down.sql
do $$ begin
  if exists (select 1 from _x8f where antes <> md5(pg_get_functiondef(firma::regprocedure))) or to_regprocedure('public._conta_traer_tipo_iva(jsonb,jsonb,jsonb)') is not null then
    raise exception 'PRUEBA xnb8jd · 6: la vuelta atrás no lo deja como estaba.';
  end if;
  raise notice 'PRUEBA xnb8jd · 6: vuelta atrás: las cuatro, como estaban, y sin la nueva. OK';
end $$;

rollback;
