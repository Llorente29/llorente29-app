-- supabase/staging/sql/20261229_7methj_vex3_emitidas_de_fuera_4t_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261229T1010 (las ventas sin I.V.A. del 4T que faltan en el libro de cuatro sociedades) y de su vuelta atrás, con \i dentro de la transacción y ROLLBACK:
-- staging no cambia. Son datos de producción: aquí se crean esas cuatro sociedades, INVENTADAS (T11), con sus asientos de venta como los dejó el alta. Lo que toca:
-- public.journal_entry, public.journal_line, public.vat_book_entry, public.customer_invoice, public.verifactu_operacion, public.import_run y public.conta_alta_sociedad.
-- Los caminos:
--   1. Sin esas sociedades no hace nada.
--   2. Con ellas: las trece en el libro con su casilla, la factura que faltaba, los saldos iguales y la cadena entera. Pasarla dos veces no cambia nada.
--   3. La vuelta atrás lo deja todo como estaba.
--
-- sin usuario: es una corrección de datos; no cambia ninguna función ni permiso.

\set ON_ERROR_STOP 1
begin;
-- Producción tiene la autoliquidada (1400) y la emitida sin I.V.A. (SOC4); staging, no: sin ellas la venta sin I.V.A. no va al libro. Donde ya están no hacen nada, y se van con el ROLLBACK.
-- El taller de staging pasa antes la 1000: se quita, para ponerla encima de esas dos, como en producción.
select to_regprocedure('public._conta_traer_operacion(uuid,text)') is not null as ya_esta \gset
\if :ya_esta
\i supabase/vuelta-atras/20261229T1000_7methj_vex3_operacion_de_la_emitida.down.sql
\endif
\i supabase/migrations/20261223T1400_xnb8jd_traer_autoliquidadas.sql
\i supabase/migrations/20261226T1300_d5szpu_soc4_emitida_sin_iva_al_libro.sql
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA VEX3: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';
\i supabase/migrations/20261229T1000_7methj_vex3_operacion_de_la_emitida.sql

-- 1 · Sin ellas. ---------------------------------------------------------------------------------------------------------------
\i supabase/migrations/20261229T1010_7methj_vex3_emitidas_de_fuera_4t.sql
do $$ begin
  if exists (select 1 from public.conta_respaldo_7methj_emitidas) then raise exception 'PRUEBA VEX3 · 1: ha tocado algo sin esas sociedades.'; end if;
  raise notice 'PRUEBA VEX3 · 1: sin esas sociedades no hace nada. OK';
end $$;

-- Las cuatro sociedades, como las dejó el alta. ---------------------------------------------------------------------------------------
create function pg_temp.ap(p_cuenta text, p_debe int, p_haber int, p_iva text default null) returns jsonb language sql as $f$
  select jsonb_build_object('concepto', 'x', 'cuenta', p_cuenta, 'nombre', 'INVENTADA', 'debe', p_debe, 'haber', p_haber) || case when p_iva is null then '{}'::jsonb else jsonb_build_object('iva', p_iva::jsonb) end $f$;
create function pg_temp.asiento(p_serie text, p_doc text, p_fecha text, p_apuntes jsonb) returns jsonb language sql as $f$
  select jsonb_build_object('clave', p_serie || '.' || p_doc, 'serie', p_serie, 'documento', p_doc, 'fecha', p_fecha, 'concepto', 'Inventado VEX3 ' || p_doc, 'apuntesLeidos', jsonb_array_length(p_apuntes), 'apuntes', p_apuntes) $f$;
create function pg_temp.venta(p_doc text, p_fecha text, p_cuenta text, p_base int, p_libro boolean default false, p_cli text default '43000001') returns jsonb language sql as $f$
  select pg_temp.asiento('1', p_doc, p_fecha, jsonb_build_array(pg_temp.ap(p_cuenta, 0, p_base, case when p_libro then jsonb_build_object('tipo', 0, 'base', p_base, 'libro', 'issued', 'exento', true)::text end), pg_temp.ap(p_cli, p_base, 0))) $f$;
create function pg_temp.sociedad(p_c uuid, p_nif text, p_asientos jsonb, p_sin_factura text default null) returns uuid language plpgsql as $f$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; r jsonb;
begin
  insert into public.company (id, account_id, legal_name, tax_id, tax_id_type, entity_kind, setup_step, setup_completed_at) values (p_c, a, 'Prueba VEX3 inventada ' || left(p_c::text, 4), p_nif, 'nif_es', 'company', 'hecho', now());
  insert into public.company_tax_profile (account_id, company_id, tax_territory, chart_kind, account_digits, tax_forms) values (a, p_c, 'peninsula_baleares', 'pymes', 8, array['303']);
  insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on) values (a, p_c, '2026', '2026-01-01', '2026-12-31');
  perform set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
  r := public.conta_traer_cargar(p_c, '2026', jsonb_build_object('version', 1, 'programa', 'erp10', 'ficheros', '[]'::jsonb, 'largos', '[8]'::jsonb, 'asientos', p_asientos,
    'facturas', (select jsonb_agg(jsonb_build_object('libro', 'expedidas', 'numero', 'VX-' || (x->>'documento'), 'serie', 'VX', 'numeroSolo', x->>'documento', 'fecha', x->>'fecha', 'nif', 'A00000000', 'nombre', 'INVENTADO',
      'tramos', '[]'::jsonb, 'base', x->'apuntes'->0->'haber', 'cuota', 0, 'total', x->'apuntes'->0->'haber', 'retencion', null, 'asiento', (x->>'clave') || '|' || (x->>'fecha'), 'pendiente', 0))
      from jsonb_array_elements(p_asientos) x where x->>'serie' = '1' and x->>'documento' is distinct from p_sin_factura),
    'cuentas', (select jsonb_agg(distinct jsonb_build_object('codigo', y->>'cuenta', 'nombre', 'INVENTADA')) from jsonb_array_elements(p_asientos) x, jsonb_array_elements(x->'apuntes') y),
    'terceros', jsonb_build_array(jsonb_build_object('clase', 'cliente', 'codigo', '43000001', 'nombre', 'CLIENTE INVENTADO VX', 'nombreComercial', '', 'nif', 'A00000000'),
                                  jsonb_build_object('clase', 'cliente', 'codigo', '43000010', 'nombre', 'OTRO INVENTADO VX', 'nombreComercial', '', 'nif', 'B00000000')),
    'aprendido', '[]'::jsonb, 'pendientesNoExactos', '[]'::jsonb, 'raros', '[]'::jsonb,
    'sumas', (select jsonb_agg(z) from (select y->>'cuenta' as cuenta, 'INVENTADA' as nombre, sum((y->>'debe')::int) as debe, sum((y->>'haber')::int) as haber from jsonb_array_elements(p_asientos) x, jsonb_array_elements(x->'apuntes') y group by 1) z), 'inmovilizado', null, 'frases', '[]'::jsonb), 'Prueba VEX3');
  while coalesce((r->>'acabado')::boolean, true) is false loop r := public.conta_traer_seguir((r->>'carga')::uuid); end loop;
  update public.import_run set detail = detail || '{"sumas_de": "lectura_completa"}' where id = (r->>'carga')::uuid;   -- como el alta (conta_alta_sociedad_traer)
  perform public.conta_traer_dar_por_bueno((r->>'carga')::uuid, 'Prueba VEX3');
  return (r->>'carga')::uuid;
end $f$;
do $$
declare v_carga uuid;
begin
  perform pg_temp.sociedad('7bdb5c53-ed23-4a54-9a8c-717705042a55', 'B00000000', jsonb_build_array(pg_temp.venta('11', '2026-10-02', '70000000', 5000, true), pg_temp.venta('12', '2026-10-14', '70000000', 3696390),
    pg_temp.venta('13', '2026-10-14', '70000000', 3460740), pg_temp.venta('14', '2026-10-18', '70000000', 1935140, true), pg_temp.venta('15', '2026-11-10', '70000000', 627367)));
  perform pg_temp.sociedad('981eeb5f-6bd4-4546-b69d-5b94267128c0', 'A00000000', jsonb_build_array(pg_temp.venta('4', '2026-11-09', '70500000', 435000), pg_temp.venta('5', '2026-12-11', '70500000', 493101)));
  perform pg_temp.sociedad('838663cb-56a1-4373-a377-100eda2084bb', 'A11111119', jsonb_build_array(pg_temp.venta('255', '2026-11-16', '70000000', 188000), pg_temp.venta('256', '2026-11-17', '70000000', 9900, true)));
  v_carga := pg_temp.sociedad('a84e17f9-8d06-4ef8-a54e-f8e73bc71c24', 'B11111119', jsonb_build_array(pg_temp.venta('148', '2026-10-06', '76900000', 17519), pg_temp.venta('149', '2026-10-13', '70500000', 24938),
    pg_temp.venta('155', '2026-10-31', '70500000', 663935), pg_temp.venta('156', '2026-10-31', '70500000', 14600, false, '43000010'),
    pg_temp.asiento('3', '1', '2026-11-16', jsonb_build_array(pg_temp.ap('57200000', 14600, 0), pg_temp.ap('43000010', 0, 14600))),
    pg_temp.venta('168', '2026-11-30', '70500000', 643495), pg_temp.venta('169', '2026-11-30', '70500000', 47160, false, '43000010')), '169');
  update public.import_run set detail = detail || '{"mirar": [{"que": "factura", "frase": "Inventada: la 2482 no se ha traído otra vez."}]}', counts = counts || '{"facturas_emitidas": 5, "mirar": 1}' where id = v_carga;
  insert into public.conta_alta_sociedad (account_id, codigo, orden, estado, inicio, ejercicios, company_id, ok_por, ok_por_nombre, ok_texto, comprobacion)
  values ('c0e20000-0000-4000-8000-0000000000e0', '955', 1, 'dentro', '2026-10-01', array['2026'], 'a84e17f9-8d06-4ef8-a54e-f8e73bc71c24', 'c0e20000-0000-4000-8000-0000000000e1', 'Prueba', 'Prueba',
    '{"dentro": {"facturas": 5, "facturas_erp10": 6, "facturas_fuera": [{"n": 1, "motivo": "Es emitida y su número está repetido en ERP10."}]}}');
end $$;

create function pg_temp.foto() returns text language sql as $f$
  with c(id) as (values ('7bdb5c53-ed23-4a54-9a8c-717705042a55'::uuid), ('981eeb5f-6bd4-4546-b69d-5b94267128c0'), ('a84e17f9-8d06-4ef8-a54e-f8e73bc71c24'), ('838663cb-56a1-4373-a377-100eda2084bb'))
  select md5(concat_ws('#',
    (select string_agg(md5(to_jsonb(l)::text), '' order by l.id) from public.journal_line l where l.company_id in (select id from c)),
    (select string_agg(md5((to_jsonb(j) - 'updated_at')::text), '' order by j.id) from public.journal_entry j where j.company_id in (select id from c)),
    (select string_agg(md5(to_jsonb(v)::text), '' order by v.id) from public.vat_book_entry v where v.company_id in (select id from c)),
    (select string_agg(md5((to_jsonb(i) - 'updated_at')::text), '' order by i.id) from public.customer_invoice i where i.company_id in (select id from c)),
    (select string_agg(md5((to_jsonb(o) - 'updated_at')::text), '' order by o.invoice_id) from public.verifactu_operacion o where o.company_id in (select id from c)),
    (select string_agg(r.counts::text || (r.detail->'mirar')::text, '' order by r.id) from public.import_run r where r.company_id in (select id from c)),
    (select comprobacion::text from public.conta_alta_sociedad where company_id = 'a84e17f9-8d06-4ef8-a54e-f8e73bc71c24'))) $f$;
create temp table _vf on commit drop as select pg_temp.foto() antes, null::text despues;
set constraints all immediate;
set constraints all deferred;

-- 2 · Dos veces. ------------------------------------------------------------------------------------------------------------------
\i supabase/migrations/20261229T1010_7methj_vex3_emitidas_de_fuera_4t.sql
update _vf set despues = pg_temp.foto();
\i supabase/migrations/20261229T1010_7methj_vex3_emitidas_de_fuera_4t.sql
do $$ declare v text; begin
  if (select despues = antes or despues <> pg_temp.foto() from _vf) then raise exception 'PRUEBA VEX3 · 2: no cambia nada, o la segunda vez vuelve a cambiar.'; end if;
  select string_agg(x.t, ' ' order by x.t) into v from (select left(v.company_id::text, 4) || ':' || coalesce(v.qualification, v.exempt_cause) || '=' || count(*) || '/' || sum(v.tax_base) t
    from public.vat_book_entry v where v.company_id in ('7bdb5c53-ed23-4a54-9a8c-717705042a55', '981eeb5f-6bd4-4546-b69d-5b94267128c0', 'a84e17f9-8d06-4ef8-a54e-f8e73bc71c24', '838663cb-56a1-4373-a377-100eda2084bb')
   group by v.company_id, coalesce(v.qualification, v.exempt_cause)) x;
  -- Las que ya estaban como exentas y ERP10 no marca (50,00 en la 7bdb y 99,00 en la 8386) siguen igual.
  if v is distinct from '7bdb:E1=1/50.00 7bdb:S2=4/97196.37 8386:E1=2/1979.00 981e:S2=2/9281.01 a84e:E5=3/13249.49 a84e:S2=3/866.98' then raise exception 'PRUEBA VEX3 · 2: el libro no queda bien: %', v; end if;
  if (select number_text || ' ' || series_code || ' ' || total || ' ' || import_pending from public.customer_invoice where id = '7e7a0000-0000-4000-8000-000000000001') is distinct from '2482 ERP10-2 471.60 471.60'
     or (select comprobacion->'dentro' from public.conta_alta_sociedad where codigo = '955' and company_id = 'a84e17f9-8d06-4ef8-a54e-f8e73bc71c24') is distinct from '{"facturas": 6, "facturas_erp10": 6, "facturas_fuera": []}' then
    raise exception 'PRUEBA VEX3 · 2: la factura que faltaba no queda bien.'; end if;
  if exists (select 1 from pg_trigger where tgname in ('trg_journal_line_inalterable', 'trg_journal_entry_inalterable', 'trg_customer_invoice_inalterable') and tgenabled <> 'O') then raise exception 'PRUEBA VEX3 · 2: un candado se ha quedado abierto.'; end if;
  raise notice 'PRUEBA VEX3 · 2: %. OK', v;
end $$;

-- 3 · La vuelta atrás, con los candados puestos otra vez al final. -----------------------------------------------------------------------
\i supabase/vuelta-atras/20261229T1010_7methj_vex3_emitidas_de_fuera_4t.down.sql
do $$ begin
  if (select antes from _vf) <> pg_temp.foto() or to_regclass('public.conta_respaldo_7methj_emitidas') is not null then raise exception 'PRUEBA VEX3 · 3: la vuelta atrás no lo deja como estaba.'; end if;
  if exists (select 1 from pg_trigger where tgname in ('trg_journal_line_inalterable', 'trg_journal_entry_inalterable', 'trg_customer_invoice_inalterable') and tgenabled <> 'O') then raise exception 'PRUEBA VEX3 · 3: un candado se ha quedado abierto.'; end if;
  raise notice 'PRUEBA VEX3 · 3: la vuelta atrás lo deja todo como estaba. OK';
end $$;

rollback;
