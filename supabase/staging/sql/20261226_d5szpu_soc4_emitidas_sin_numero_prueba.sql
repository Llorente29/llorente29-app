-- supabase/staging/sql/20261226_d5szpu_soc4_emitidas_sin_numero_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261226T1530 (las cinco emitidas de la 1476 sin ninguna cifra en su número) y de su vuelta atrás, con \i dentro de la transacción y
-- ROLLBACK: staging no cambia. Son datos de producción: aquí se crea esa sociedad, INVENTADA (T11), como la dejó el alta. Lo que toca: public.customer_invoice.
--   1. Sin esa sociedad no hace nada.
--   2. Con ella: el alta deja fuera las cinco si llegan sin número (el fallo) y las admite como las manda ya el programa; la corrección las pone, atadas a su asiento y
--      cobradas, sin mover un asiento ni el libro. Pasarla dos veces no cambia nada.
--   3. La vuelta atrás quita las cinco y nada más.
--
-- sin usuario: es una corrección de datos; no cambia ninguna función ni permiso.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA d5szpu: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';

-- 1 · Sin ella. ----------------------------------------------------------------------------------------------------------------
create temp table _d5 on commit drop as select count(*) n from public.customer_invoice;
\i supabase/migrations/20261226T1530_d5szpu_soc4_emitidas_sin_numero_1476.sql
do $$ begin
  if (select count(*) from public.customer_invoice) <> (select n from _d5) then raise exception 'PRUEBA d5szpu · 1: ha tocado algo sin esa sociedad.'; end if;
  raise notice 'PRUEBA d5szpu · 1: sin esa sociedad no hace nada. OK';
end $$;

-- La sociedad, como la deja el alta: los asientos de sus ventas y de sus cobros, y sus facturas. ----------------------------------
create function pg_temp.ap(p_cuenta text, p_debe int, p_haber int, p_concepto text, p_iva text default null) returns jsonb language sql as $f$
  select jsonb_build_object('concepto', p_concepto, 'cuenta', p_cuenta, 'nombre', 'INVENTADA', 'debe', p_debe, 'haber', p_haber) || case when p_iva is null then '{}'::jsonb else jsonb_build_object('iva', p_iva::jsonb) end $f$;
create function pg_temp.asiento(p_serie text, p_doc text, p_fecha text, p_concepto text, p_apuntes jsonb) returns jsonb language sql as $f$
  select jsonb_build_object('clave', p_serie || '.' || p_doc, 'serie', p_serie, 'documento', p_doc, 'fecha', p_fecha, 'concepto', p_concepto, 'apuntesLeidos', jsonb_array_length(p_apuntes), 'apuntes', p_apuntes) $f$;
create temp table _ventas (doc text, numero text, fecha text, base int, cuota int) on commit drop;
insert into _ventas values ('1', 'MAYO', '2026-05-31', 363955, 36395), ('3', 'JUNIO', '2026-06-24', 323504, 32350), ('4', 'JULIO', '2026-07-31', 267976, 26798), ('5', 'AGOSTO', '2026-08-31', 194509, 19451),
  ('6', 'SEPTIEMBRE', '2026-09-30', 708025, 70802), ('7', '3006', '2026-07-01', 22102, 2210);
create function pg_temp.sociedad(p_c uuid, p_nif text, p_con_serie boolean) returns void language plpgsql as $f$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; r jsonb; v_as jsonb; v_fa jsonb;
begin
  select jsonb_agg(x order by o) into v_as from (
    select 1 o, pg_temp.asiento('1', doc, fecha, numero || '-CLIENTES', jsonb_build_array(pg_temp.ap('43000001', base + cuota, 0, numero || '-CLIENTES'), pg_temp.ap('70500000', 0, base, numero || '-CLIENTES'),
      pg_temp.ap('47700010', 0, cuota, numero || '-CLIENTES', jsonb_build_object('tipo', 10, 'base', base, 'libro', 'issued')::text))) x from _ventas
    union all select 2, pg_temp.asiento('3', doc, fecha, numero || '-CLIENTES', jsonb_build_array(pg_temp.ap('57200000', base + cuota, 0, numero), pg_temp.ap('43000001', 0, base + cuota, numero))) from _ventas) t;
  select jsonb_agg(jsonb_build_object('libro', 'expedidas', 'numero', numero, 'serie', case when p_con_serie and numero <> '3006' then 'ERP10-1' end, 'numeroSolo', case when numero = '3006' then numero when p_con_serie then doc end,
    'fecha', fecha, 'nif', 'A00000000', 'nombre', 'CLIENTES', 'tramos', '[]'::jsonb, 'base', base, 'cuota', cuota, 'total', base + cuota, 'retencion', null, 'asiento', '1.' || doc || '|' || fecha, 'pendiente', 0)) into v_fa from _ventas;
  insert into public.company (id, account_id, legal_name, tax_id, tax_id_type, entity_kind, setup_step, setup_completed_at) values (p_c, a, 'Prueba d5szpu inventada ' || p_nif, p_nif, 'nif_es', 'company', 'hecho', now());
  insert into public.company_tax_profile (account_id, company_id, tax_territory, chart_kind, account_digits, tax_forms) values (a, p_c, 'peninsula_baleares', 'pymes', 8, array['303']);
  insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on) values (a, p_c, '2026', '2026-01-01', '2026-12-31');
  perform set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
  r := public.conta_traer_cargar(p_c, '2026', jsonb_build_object('version', 1, 'programa', 'erp10', 'ficheros', '[]'::jsonb, 'largos', '[8]'::jsonb, 'asientos', v_as, 'facturas', v_fa,
    'cuentas', (select jsonb_agg(distinct jsonb_build_object('codigo', y->>'cuenta', 'nombre', 'INVENTADA')) from jsonb_array_elements(v_as) x, jsonb_array_elements(x->'apuntes') y),
    'terceros', jsonb_build_array(jsonb_build_object('clase', 'cliente', 'codigo', '43000001', 'nombre', 'CLIENTES', 'nombreComercial', '', 'nif', 'A00000000')),
    'aprendido', '[]'::jsonb, 'pendientesNoExactos', '[]'::jsonb, 'raros', '[]'::jsonb,
    'sumas', (select jsonb_agg(z) from (select y->>'cuenta' as cuenta, 'INVENTADA' as nombre, sum((y->>'debe')::int) as debe, sum((y->>'haber')::int) as haber from jsonb_array_elements(v_as) x, jsonb_array_elements(x->'apuntes') y group by 1) z), 'inmovilizado', null, 'frases', '[]'::jsonb), 'Prueba d5szpu');
  while coalesce((r->>'acabado')::boolean, true) is false loop r := public.conta_traer_seguir((r->>'carga')::uuid); end loop;
  update public.import_run set detail = detail || '{"sumas_de": "lectura_completa"}' where id = (r->>'carga')::uuid;   -- como el alta (conta_alta_sociedad_traer)
  perform public.conta_traer_dar_por_bueno((r->>'carga')::uuid, 'Prueba d5szpu');
end $f$;
create function pg_temp.emitidas(p_c uuid) returns text language sql as $f$
  select count(*) || ' · ' || coalesce(string_agg(concat_ws(' ', series_code, number, number_text, issue_date, base, tax, total, round(import_pending, 2), entry_id is not null), ', ' order by issue_date, number), '') from public.customer_invoice where company_id = p_c $f$;
create function pg_temp.lo_demas(p_c uuid) returns text language sql as $f$
  select concat_ws(' · ', (select md5(string_agg(j.id || coalesce(j.hash, ''), ',' order by j.id)) from public.journal_entry j where j.company_id = p_c),
    (select count(*) || ' ' || sum(tax_base) || ' ' || sum(tax_amount) from public.vat_book_entry where company_id = p_c)) $f$;

-- 2 · -----------------------------------------------------------------------------------------------------------------------------
select pg_temp.sociedad('e32eebba-66dd-436d-b4d5-7f7f7b33f914', 'B00000000', false);
select pg_temp.sociedad('d5240000-0000-4000-8000-0000000000d2', 'D00000000', true);
create temp table _antes on commit drop as select pg_temp.emitidas('e32eebba-66dd-436d-b4d5-7f7f7b33f914') e, pg_temp.lo_demas('e32eebba-66dd-436d-b4d5-7f7f7b33f914') d;
\i supabase/migrations/20261226T1530_d5szpu_soc4_emitidas_sin_numero_1476.sql
\i supabase/migrations/20261226T1530_d5szpu_soc4_emitidas_sin_numero_1476.sql
do $$ declare v text := pg_temp.emitidas('e32eebba-66dd-436d-b4d5-7f7f7b33f914'); begin
  if (select e from _antes) not like '1 · %' then raise exception 'PRUEBA d5szpu · 2: el punto de partida no es el fallo: %', (select e from _antes); end if;
  if v is distinct from pg_temp.emitidas('d5240000-0000-4000-8000-0000000000d2') then
    raise exception E'PRUEBA d5szpu · 2: la corrección no deja lo que hace el programa.\ncorrección: %\nprograma:   %', v, pg_temp.emitidas('d5240000-0000-4000-8000-0000000000d2'); end if;
  if pg_temp.lo_demas('e32eebba-66dd-436d-b4d5-7f7f7b33f914') is distinct from (select d from _antes) then raise exception 'PRUEBA d5szpu · 2: ha movido un asiento o el libro.'; end if;
  raise notice 'PRUEBA d5szpu · 2: la corrección y el programa dejan lo mismo: %. OK', v;
end $$;

-- 3 · La vuelta atrás. ------------------------------------------------------------------------------------------------------------
\i supabase/vuelta-atras/20261226T1530_d5szpu_soc4_emitidas_sin_numero_1476.down.sql
do $$ begin
  if (pg_temp.emitidas('e32eebba-66dd-436d-b4d5-7f7f7b33f914'), pg_temp.lo_demas('e32eebba-66dd-436d-b4d5-7f7f7b33f914')) is distinct from (select (e, d) from _antes) then raise exception 'PRUEBA d5szpu · 3: no queda como estaba.'; end if;
  raise notice 'PRUEBA d5szpu · 3: la vuelta atrás quita las cinco y nada más. OK';
end $$;
rollback;
