-- supabase/staging/sql/20261231_7methj_vex4_partes_sin_iva_4t_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261231T0740 (lo que quedaba de las ventas sin I.V.A. del 4T, en tres sociedades) y de su vuelta atrás, con \i dentro de la transacción y ROLLBACK:
-- staging no cambia. Son datos de producción: aquí se crean esas tres sociedades, INVENTADAS (T11), con sus asientos de venta como los dejó el alta. Lo que toca:
-- public.journal_entry, public.journal_line, public.vat_book_entry, public.customer_invoice y public.verifactu_operacion.
-- Los caminos:
--   1. Sin esas sociedades no hace nada.
--   2. Con ellas: la de la 955 en la [122], las tres partes en el libro como las haría la función de siempre, los saldos iguales y la cadena entera. Dos veces, lo mismo.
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
    raise exception 'PRUEBA VEX4: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';
\i supabase/migrations/20261229T1000_7methj_vex3_operacion_de_la_emitida.sql


-- 1 · Sin ellas. ---------------------------------------------------------------------------------------------------------------
\i supabase/migrations/20261231T0740_7methj_vex4_partes_sin_iva_4t.sql
do $$ begin
  if exists (select 1 from public.conta_respaldo_7methj_partes) then raise exception 'PRUEBA VEX4 · 1: ha tocado algo sin esas sociedades.'; end if;
  raise notice 'PRUEBA VEX4 · 1: sin esas sociedades no hace nada. OK';
end $$;

-- Las tres sociedades, como las dejó el alta. ---------------------------------------------------------------------------------------
create function pg_temp.ap(p_cuenta text, p_debe int, p_haber int, p_iva text default null) returns jsonb language sql as $f$
  select jsonb_build_object('concepto', 'x', 'cuenta', p_cuenta, 'nombre', 'INVENTADA', 'debe', p_debe, 'haber', p_haber) || case when p_iva is null then '{}'::jsonb else jsonb_build_object('iva', p_iva::jsonb) end $f$;
create function pg_temp.asiento(p_serie text, p_doc text, p_fecha text, p_apuntes jsonb) returns jsonb language sql as $f$
  select jsonb_build_object('clave', p_serie || '.' || p_doc, 'serie', p_serie, 'documento', p_doc, 'fecha', p_fecha, 'concepto', 'Inventado VEX4 ' || p_doc, 'apuntesLeidos', jsonb_array_length(p_apuntes), 'apuntes', p_apuntes) $f$;
create function pg_temp.venta(p_doc text, p_fecha text, p_cuenta text, p_base int, p_libro boolean default false, p_cli text default '43000001') returns jsonb language sql as $f$
  select pg_temp.asiento('1', p_doc, p_fecha, jsonb_build_array(pg_temp.ap(p_cuenta, 0, p_base, case when p_libro then jsonb_build_object('tipo', 0, 'base', p_base, 'libro', 'issued', 'exento', true)::text end), pg_temp.ap(p_cli, p_base, 0))) $f$;
create function pg_temp.sociedad(p_c uuid, p_nif text, p_asientos jsonb, p_sin_factura text default null) returns uuid language plpgsql as $f$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; r jsonb;
begin
  insert into public.company (id, account_id, legal_name, tax_id, tax_id_type, entity_kind, setup_step, setup_completed_at) values (p_c, a, 'Prueba VEX4 inventada ' || left(p_c::text, 4), p_nif, 'nif_es', 'company', 'hecho', now());
  insert into public.company_tax_profile (account_id, company_id, tax_territory, chart_kind, account_digits, tax_forms) values (a, p_c, 'peninsula_baleares', 'pymes', 8, array['303']);
  insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on) values (a, p_c, '2026', '2026-01-01', '2026-12-31');
  perform set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
  r := public.conta_traer_cargar(p_c, '2026', jsonb_build_object('version', 1, 'programa', 'erp10', 'ficheros', '[]'::jsonb, 'largos', '[8]'::jsonb, 'asientos', p_asientos,
    'facturas', (select jsonb_agg(jsonb_build_object('libro', 'expedidas', 'numero', 'VX-' || (x->>'documento'), 'serie', 'VX', 'numeroSolo', x->>'documento', 'fecha', x->>'fecha', 'nif', 'A00000000', 'nombre', 'INVENTADO',
      'tramos', '[]'::jsonb, 'base', x->'apuntes'->0->'haber', 'cuota', coalesce((x->'apuntes'->1->>'haber')::int, 0), 'total', (x->'apuntes'->0->>'haber')::int + coalesce((x->'apuntes'->1->>'haber')::int, 0), 'retencion', null, 'asiento', (x->>'clave') || '|' || (x->>'fecha'), 'pendiente', 0))
      from jsonb_array_elements(p_asientos) x where x->>'serie' = '1' and x->>'documento' is distinct from p_sin_factura),
    'cuentas', (select jsonb_agg(distinct jsonb_build_object('codigo', y->>'cuenta', 'nombre', 'INVENTADA')) from jsonb_array_elements(p_asientos) x, jsonb_array_elements(x->'apuntes') y),
    'terceros', jsonb_build_array(jsonb_build_object('clase', 'cliente', 'codigo', '43000001', 'nombre', 'CLIENTE INVENTADO VX', 'nombreComercial', '', 'nif', 'A00000000'),
                                  jsonb_build_object('clase', 'cliente', 'codigo', '43000010', 'nombre', 'OTRO INVENTADO VX', 'nombreComercial', '', 'nif', 'B00000000')),
    'aprendido', '[]'::jsonb, 'pendientesNoExactos', '[]'::jsonb, 'raros', '[]'::jsonb,
    'sumas', (select jsonb_agg(z) from (select y->>'cuenta' as cuenta, 'INVENTADA' as nombre, sum((y->>'debe')::int) as debe, sum((y->>'haber')::int) as haber from jsonb_array_elements(p_asientos) x, jsonb_array_elements(x->'apuntes') y group by 1) z), 'inmovilizado', null, 'frases', '[]'::jsonb), 'Prueba VEX4');
  while coalesce((r->>'acabado')::boolean, true) is false loop r := public.conta_traer_seguir((r->>'carga')::uuid); end loop;
  update public.import_run set detail = detail || '{"sumas_de": "lectura_completa"}' where id = (r->>'carga')::uuid;   -- como el alta (conta_alta_sociedad_traer)
  perform public.conta_traer_dar_por_bueno((r->>'carga')::uuid, 'Prueba VEX4');
  return (r->>'carga')::uuid;
end $f$;
-- Una venta con una parte sin I.V.A., como la dejó el alta: la línea de venta entera, la cuota con su base, una línea a cero en la 477 y el cliente.
create function pg_temp.mixta(p_doc text, p_fecha text, p_cuenta text, p_con int, p_sin int, p_cuota int) returns jsonb language sql as $f$
  select pg_temp.asiento('1', p_doc, p_fecha, jsonb_build_array(pg_temp.ap(p_cuenta, 0, p_con + p_sin),
    pg_temp.ap('47700021', 0, p_cuota, jsonb_build_object('tipo', 21, 'base', p_con, 'libro', 'issued')::text), pg_temp.ap('47700021', 0, 0), pg_temp.ap('43000001', p_con + p_sin + p_cuota, 0))) $f$;
do $$ begin
  perform pg_temp.sociedad('a84e17f9-8d06-4ef8-a54e-f8e73bc71c24', 'B11111119', jsonb_build_array(pg_temp.venta('166', '2026-10-05', '70000000', 68035, true), pg_temp.venta('167', '2026-10-06', '70000000', 9900, true)));
  perform pg_temp.sociedad('838663cb-56a1-4373-a377-100eda2084bb', 'A11111119', jsonb_build_array(pg_temp.venta('222', '2026-10-19', '70000000', 5000, true), pg_temp.mixta('223', '2026-10-20', '70000000', 135207, 41400, 28393)));
  perform pg_temp.sociedad('65a9ee53-cfea-4df8-84dc-8d92ebcb2b08', 'A00000000', jsonb_build_array(pg_temp.mixta('62', '2026-10-31', '70500000', 1245277, -81570, 261508), pg_temp.venta('63', '2026-11-02', '70500000', 7000, true),
    pg_temp.mixta('73', '2026-11-30', '70500000', 1452044, -31734, 304929)));
end $$;

create function pg_temp.foto() returns text language sql as $f$
  with c(id) as (values ('a84e17f9-8d06-4ef8-a54e-f8e73bc71c24'::uuid), ('838663cb-56a1-4373-a377-100eda2084bb'), ('65a9ee53-cfea-4df8-84dc-8d92ebcb2b08'))
  select md5(concat_ws('#',
    (select string_agg(md5(to_jsonb(l)::text), '' order by l.id) from public.journal_line l where l.company_id in (select id from c)),
    (select string_agg(md5((to_jsonb(j) - 'updated_at')::text), '' order by j.id) from public.journal_entry j where j.company_id in (select id from c)),
    (select string_agg(md5(to_jsonb(v)::text), '' order by v.id) from public.vat_book_entry v where v.company_id in (select id from c)),
    (select string_agg(md5(to_jsonb(i)::text), '' order by i.id) from public.customer_invoice i where i.company_id in (select id from c)),
    (select string_agg(md5((to_jsonb(o) - 'updated_at')::text), '' order by o.invoice_id) from public.verifactu_operacion o where o.company_id in (select id from c)))) $f$;
create temp table _vf on commit drop as select pg_temp.foto() antes, null::text despues;
set constraints all immediate;
set constraints all deferred;

-- 2 · Dos veces. ------------------------------------------------------------------------------------------------------------------
\i supabase/migrations/20261231T0740_7methj_vex4_partes_sin_iva_4t.sql
update _vf set despues = pg_temp.foto();
\i supabase/migrations/20261231T0740_7methj_vex4_partes_sin_iva_4t.sql
do $$ declare v text; v_libro text; v_funcion text; begin
  if (select despues = antes or despues <> pg_temp.foto() from _vf) then raise exception 'PRUEBA VEX4 · 2: no cambia nada, o la segunda vez vuelve a cambiar.'; end if;
  select string_agg(x.t, ' ' order by x.t) into v from (select left(v.company_id::text, 4) || ':' || coalesce(v.qualification, v.exempt_cause) || '=' || count(*) || '/' || sum(v.tax_base) || '/' || sum(v.tax_amount) t
    from public.vat_book_entry v where v.company_id in ('a84e17f9-8d06-4ef8-a54e-f8e73bc71c24', '838663cb-56a1-4373-a377-100eda2084bb', '65a9ee53-cfea-4df8-84dc-8d92ebcb2b08')
   group by v.company_id, coalesce(v.qualification, v.exempt_cause)) x;
  -- Las que no son de la tanda (99,00 en la a84e, 50,00 en la 8386 y 70,00 en la 65a9) siguen igual.
  if v is distinct from '65a9:E1=3/-1063.04/0.00 65a9:S1=2/26973.21/5664.37 8386:E1=2/464.00/0.00 8386:S1=1/1352.07/283.93 a84e:E1=1/99.00/0.00 a84e:S2=1/680.35/0.00' then raise exception 'PRUEBA VEX4 · 2: el libro no queda bien: %', v; end if;
  if exists (select 1 from pg_trigger where tgname in ('trg_journal_line_inalterable', 'trg_journal_entry_inalterable') and tgenabled <> 'O') then raise exception 'PRUEBA VEX4 · 2: un candado se ha quedado abierto.'; end if;
  -- El libro, como lo haría la función de siempre desde los mismos apuntes (en un paso que se deshace).
  select string_agg((to_jsonb(b) - 'id' - 'created_at' - 'updated_at')::text, ',' order by b.line_id) into v_libro from public.vat_book_entry b where b.company_id in ('838663cb-56a1-4373-a377-100eda2084bb', '65a9ee53-cfea-4df8-84dc-8d92ebcb2b08');
  begin
    delete from public.vat_book_entry b where b.company_id in ('838663cb-56a1-4373-a377-100eda2084bb', '65a9ee53-cfea-4df8-84dc-8d92ebcb2b08');
    perform public.conta_vat_book_desde_asiento(j.id) from public.journal_entry j where j.company_id in ('838663cb-56a1-4373-a377-100eda2084bb', '65a9ee53-cfea-4df8-84dc-8d92ebcb2b08');
    select string_agg((to_jsonb(b) - 'id' - 'created_at' - 'updated_at')::text, ',' order by b.line_id) into v_funcion from public.vat_book_entry b where b.company_id in ('838663cb-56a1-4373-a377-100eda2084bb', '65a9ee53-cfea-4df8-84dc-8d92ebcb2b08');
    raise exception 'deshacer' using errcode = 'P0777';
  exception when sqlstate 'P0777' then null; end;
  if v_libro is null or v_libro is distinct from v_funcion then raise exception 'PRUEBA VEX4 · 2: el libro no es el que hace la función de siempre. % // %', v_libro, v_funcion; end if;
  raise notice 'PRUEBA VEX4 · 2: %. OK', v;
end $$;

-- 3 · La vuelta atrás, con los candados puestos otra vez al final. -----------------------------------------------------------------------
\i supabase/vuelta-atras/20261231T0740_7methj_vex4_partes_sin_iva_4t.down.sql
do $$ begin
  if (select antes from _vf) <> pg_temp.foto() or to_regclass('public.conta_respaldo_7methj_partes') is not null then raise exception 'PRUEBA VEX4 · 3: la vuelta atrás no lo deja como estaba.'; end if;
  if exists (select 1 from pg_trigger where tgname in ('trg_journal_line_inalterable', 'trg_journal_entry_inalterable') and tgenabled <> 'O') then raise exception 'PRUEBA VEX4 · 3: un candado se ha quedado abierto.'; end if;
  raise notice 'PRUEBA VEX4 · 3: la vuelta atrás lo deja todo como estaba. OK';
end $$;

rollback;
