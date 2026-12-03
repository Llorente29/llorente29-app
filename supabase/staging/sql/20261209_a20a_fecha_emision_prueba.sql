-- supabase/staging/sql/20261209_a20a_fecha_emision_prueba.sql
--
-- SOLO STAGING. Prueba del A20a (20261209T0100_a20a_fecha_emision): la fecha de las facturas que emite «Facturar el mes».
-- Todo en una transacción con ROLLBACK: staging no cambia y no se emite nada de verdad. Nombra lo que cambia:
-- public.conta_qbo_emitir, public.conta_qbo_comprobar, public.conta_qbo_emision_pedir y public.conta_qbo_simplificadas_emitir.
--
-- La fecha depende de HOY (Madrid), así que la prueba la calcula igual: M es el mes de antes si hoy es del 1 al 15 (y del mismo
-- año), y el mes en curso si no. En la cuenta A de las semillas (K02), con su administrador a1, todo INVENTADO (T11): una
-- empresa nueva, su cliente 901 y un pago con tarjeta de 60,50 €.
-- Los caminos:
--   1. _conta_qbo_fecha_emision: el mes de antes, el último día del mes (o, desde el 16, para con «Desde el 16/…»); el mes en
--      curso, hoy; el que viene, para («aún no ha empezado»); una serie con una factura de Cegid de fecha posterior, para
--      («ya hay una factura con fecha …»).
--   2. conta_qbo_comprobar y conta_qbo_emision_pedir con el mes que viene: una sola frase para el lote; no se pide nada.
--   3. Emitir la factura del 901 de M (en el trabajo del mes): su fecha es la de _conta_qbo_fecha_emision (el 30/11/2026 si la
--      prueba corre del 1 al 15/12/2026), y la misma en su asiento (fecha y fecha del documento) y en su libro de IVA. Las
--      simplificadas toman la fecha de la misma función.
--   4. La vuelta atrás: las cuatro funciones como estaban y sin _conta_qbo_fecha_emision.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA A20a: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public._conta_qbo_fecha_emision(uuid,text,text)') is null then
    raise exception 'PRUEBA A20a · 0: falta la 20261209T0100 delante.';
  end if;
end $$;
set local statement_timeout = '300s';
create temp table _a20a (k text primary key, v text) on commit drop;
grant all on _a20a to authenticated;

-- Preparar (como postgres) ---------------------------------------------------------------------------------------------------
do $$
declare
  v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_q uuid; v_plan text; v_p uuid;
  v_hoy date := (now() at time zone 'Europe/Madrid')::date;
  v_mes text; v_anio int; v_ini date; v_pago timestamptz;
begin
  -- M: el mes de antes del 1 al 15 (si es del mismo año); si no, el mes en curso.
  v_ini := case when extract(day from v_hoy) <= 15 and extract(month from v_hoy) > 1 then (date_trunc('month', v_hoy) - interval '1 month')::date
                else date_trunc('month', v_hoy)::date end;
  v_mes := to_char(v_ini, 'YYYY-MM'); v_anio := extract(year from v_hoy)::int;
  v_pago := (v_ini + interval '9 days 10 hours') at time zone 'Europe/Madrid';
  insert into public.company (account_id, legal_name, trade_name, tax_id) values (v_acc, 'Prueba A20a, S.L.', 'Prueba A20a', 'B00000920') returning id into v_q;
  select plan into v_plan from public.pgc_account where plan = 'pymes' limit 1;
  insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source, created_by_name)
  values (v_acc, v_q, v_plan, '57200000', '572', 'Bancos (prueba A20a)', 'own', 'manual', 'Prueba A20a');
  insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on) values (v_acc, v_q, v_anio::text, make_date(v_anio, 1, 1), make_date(v_anio, 12, 31));
  insert into public.conta_gestoria_ajustes (company_id, account_id, factura_sumied_desde) values (v_q, v_acc, make_date(v_anio, 1, 1));
  insert into public.conta_banco_cobro_tarjeta (company_id, account_id, pagado_en, importe, estado, porque)
  values (v_q, v_acc, v_pago, 60.50, 'sin_negociacion', 'Prueba A20a: sin negociación');
  perform public._conta_cobro_cuenta(v_q, public._conta_cobro_ajustes(v_q)->>'cuenta_ingresos', 'Prestaciones de servicios', 'Prueba A20a');
  insert into public.invoice_series (account_id, company_id, code, name, doc_type, digits, reset_yearly, starts_at, is_active, formato)
  values (v_acc, v_q, '1', 'Serie 1', 'invoice', 6, true, 2750, true, '{año}/{serie}/{número}');
  insert into public.customer_invoice_counter (company_id, account_id, series_code, fiscal_year, last_number) values (v_q, v_acc, '1', v_anio, 2749);
  insert into public.conta_cegid_factura (company_id, account_id, ejercicio, serie, codigo, cliente, total, fecha_cegid, leido_at)
  values (v_q, v_acc, v_anio, '1', 2749, 901, 60.50, to_char(v_ini - 1, 'YYYYMMDD')::bigint, now() - interval '3 days');
  insert into public.conta_cegid_serie_leida (company_id, account_id, ejercicio, serie, ultimo, leido_at) values (v_q, v_acc, v_anio, '1', 2749, now());
  -- La serie 7, solo para el camino 1: una factura de Cegid con fecha de hoy (posterior al último día de M si M ya acabó).
  insert into public.conta_cegid_factura (company_id, account_id, ejercicio, serie, codigo, cliente, total, fecha_cegid, leido_at)
  values (v_q, v_acc, v_anio, '7', 12, 901, 10, to_char(v_hoy + 1, 'YYYYMMDD')::bigint, now());
  insert into public.party (account_id, name, tax_id) values (v_acc, 'Cliente A20a 901', '00000001R') returning id into v_p;
  insert into public.customer_fiscal (party_id, account_id, legal_name, fiscal_street, fiscal_postal_code, fiscal_city) values (v_p, v_acc, 'Cliente A20a 901', 'Calle Inventada 901', '28000', 'Madrid');
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente, gc_cliente_id) values (v_q, v_p, v_acc, 901, 'CLA20A-901');
  insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, incidencia, concepto, serie, texto, base, total, estado, mandada_por, retirada_at, retirada_incidencia)
  values (v_q, v_acc, 'tpv:a20a-1', v_mes, 901, 9201, '0039', '1', 'Asesoria', 50, 60.50, 'mandada', 'Prueba A20a', now(), 9201);
  insert into public.conta_factura_visto_bueno (account_id, company_id, mes, serie, total, facturas, quien) values (v_acc, v_q, v_ini, '1', 60.50, 1, 'Prueba A20a');
  insert into public.conta_factura_sumied_mes (company_id, account_id, mes, retirada_at, retirada_por, retiradas, retirado_cent, quedan_en_cegid) values (v_q, v_acc, v_mes, now(), 'Prueba A20a', 1, 6050, 0);
  -- El mes que viene, retirado y con su visto bueno: para ver que pedir para en la fecha.
  insert into public.conta_factura_visto_bueno (account_id, company_id, mes, serie, total, facturas, quien)
  values (v_acc, v_q, (date_trunc('month', v_hoy) + interval '1 month')::date, '1', 60.50, 1, 'Prueba A20a');
  insert into public.conta_factura_sumied_mes (company_id, account_id, mes, retirada_at, retirada_por, retiradas, retirado_cent, quedan_en_cegid)
  values (v_q, v_acc, to_char(date_trunc('month', v_hoy) + interval '1 month', 'YYYY-MM'), now(), 'Prueba A20a', 0, 0, 0);
  insert into _a20a values ('q', v_q::text), ('mes', v_mes), ('anio', v_anio::text), ('ini', v_ini::text),
    ('actual', to_char(v_hoy, 'YYYY-MM')), ('siguiente', to_char(date_trunc('month', v_hoy) + interval '1 month', 'YYYY-MM')),
    ('antes', to_char(date_trunc('month', v_hoy) - interval '1 month', 'YYYY-MM'));
end $$;

create function pg_temp.v(k text) returns text language sql as $$ select v from _a20a where _a20a.k = $1 $$;
create function pg_temp.para(sql text, como text) returns boolean language plpgsql as $$
begin
  begin execute sql; exception when others then
    if sqlerrm not like como then raise notice 'PRUEBA A20a · dijo: %', sqlerrm; end if;
    return sqlerrm like como;
  end;
  return false;
end $$;
create function pg_temp.factura() returns jsonb language sql as $$
  select jsonb_build_object('cliente', 901, 'nombre', 'Cliente A20a 901', 'total_cent', 6050, 'cobros', '["tpv:a20a-1"]'::jsonb,
    'lineas', jsonb_build_array(jsonb_build_object('concepto', 'Asesoría', 'base_cent', 5000, 'iva_cent', 1050)), 'suplidos', '[]'::jsonb,
    'pdf', jsonb_build_object('filas', jsonb_build_array(jsonb_build_object('tipo', 'linea', 'nombre', 'Asesoría', 'mes', null, 'explicacion', null, 'cantidad', 1, 'precioCent', 5000, 'importeCent', 5000)),
      'pago', jsonb_build_object('forma', 'Tarjeta', 'detalle', null), 'pagado', null)) $$;
grant execute on function pg_temp.v(text), pg_temp.para(text, text), pg_temp.factura() to authenticated;

-- 1 · La fecha del mes ---------------------------------------------------------------------------------------------------------
do $$
declare v_hoy date := (now() at time zone 'Europe/Madrid')::date; v_q uuid := pg_temp.v('q')::uuid; v_fin date; d date;
begin
  -- El mes de antes: el último día del mes hasta el 15; desde el 16, para.
  v_fin := (date_trunc('month', v_hoy) - interval '1 day')::date;
  if extract(day from v_hoy) <= 15 then
    d := public._conta_qbo_fecha_emision(v_q, pg_temp.v('antes'), '1');
    if d <> v_fin then raise exception 'PRUEBA A20a · 1: el mes de antes sale con %, no con el último día del mes (%).', d, v_fin; end if;
  elsif not pg_temp.para(format($q$select public._conta_qbo_fecha_emision(%L, %L, '1')$q$, v_q, pg_temp.v('antes')), 'Desde el %ya no se factura con fecha de%') then
    raise exception 'PRUEBA A20a · 1: desde el 16 se emite el mes de antes.';
  end if;
  -- El mes en curso: hoy (nunca una fecha que aún no ha llegado).
  d := public._conta_qbo_fecha_emision(v_q, pg_temp.v('actual'), '1');
  if d <> v_hoy then raise exception 'PRUEBA A20a · 1: el mes en curso sale con %, no con hoy.', d; end if;
  -- El que viene: para.
  if not pg_temp.para(format($q$select public._conta_qbo_fecha_emision(%L, %L, '1')$q$, v_q, pg_temp.v('siguiente')), '%aún no ha empezado%') then
    raise exception 'PRUEBA A20a · 1: el mes que viene se emite.';
  end if;
  -- La serie 7 tiene una factura de Cegid de mañana: ni el mes en curso se emite.
  if not pg_temp.para(format($q$select public._conta_qbo_fecha_emision(%L, %L, '7')$q$, v_q, pg_temp.v('actual')), 'En la serie 7 ya hay una factura con fecha % (la %/7/12)%') then
    raise exception 'PRUEBA A20a · 1: con una factura de fecha posterior en la serie, se emite.';
  end if;
  raise notice 'PRUEBA A20a · 1: el mes de antes, el % (hoy %); el mes en curso, hoy; el que viene y una serie con fecha posterior, paran.', v_fin, v_hoy;
end $$;

-- 2 · Comprobar y pedir, con el mes que viene (como a1) -----------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$
declare c jsonb;
begin
  c := public.conta_qbo_comprobar(pg_temp.v('q')::uuid, pg_temp.v('siguiente'), '1', jsonb_build_array(pg_temp.factura()), '[]', 'Prueba A20a');
  if (c->>'ok')::boolean or jsonb_array_length(c->'fallos') <> 0 or c->>'lote' not like '%aún no ha empezado%' then
    raise exception 'PRUEBA A20a · 2: comprobar el mes que viene no da una sola frase para el lote (%).', c;
  end if;
  if not pg_temp.para(format($q$select public.conta_qbo_emision_pedir(%L, %L, %L::jsonb, false, 'Prueba A20a')$q$, pg_temp.v('q'), pg_temp.v('siguiente'),
       jsonb_build_object('facturas', jsonb_build_array(pg_temp.factura()), 'fuera', '[]'::jsonb)), '%aún no ha empezado%') then
    raise exception 'PRUEBA A20a · 2: pedir el mes que viene no para en la fecha.';
  end if;
  raise notice 'PRUEBA A20a · 2: comprobar dice «%»; pedir para en la fecha.', c->>'lote';
end $$;
reset role;
do $$ begin
  if exists (select 1 from public.conta_qbo_emision where company_id = pg_temp.v('q')::uuid) then raise exception 'PRUEBA A20a · 2: se ha pedido algo.'; end if;
end $$;

-- 3 · Emitir la factura del 901 de M (en el trabajo del mes) -------------------------------------------------------------------
insert into public.conta_qbo_emision (account_id, company_id, mes, pedido_por, quien_nombre, estado, plan, n, cent, comprobado, comprobado_at)
select 'c01a0000-0000-4000-8000-00000000000a', pg_temp.v('q')::uuid, pg_temp.v('mes'), 'c01a0000-0000-4000-8000-0000000000a1', 'Prueba A20a', 'pedido',
       jsonb_build_object('series', jsonb_build_array(jsonb_build_object('serie', '1',
         'vb_id', (select id from public.conta_factura_visto_bueno where company_id = pg_temp.v('q')::uuid and serie = '1' and mes = pg_temp.v('ini')::date),
         'facturas', jsonb_build_array(pg_temp.factura()), 'fuera', '[]'::jsonb))), 1, 6050, '{"ok": true}'::jsonb, now();
insert into _a20a select 'trabajo', id::text from public.conta_qbo_emision where company_id = pg_temp.v('q')::uuid;
insert into _a20a values ('fecha', public._conta_qbo_fecha_emision(pg_temp.v('q')::uuid, pg_temp.v('mes'), '1')::text);
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
select set_config('conta.qbo_trabajo', pg_temp.v('trabajo'), true);
do $$
declare r jsonb; i public.customer_invoice; e public.journal_entry; v_iva text; d date;
begin
  d := pg_temp.v('fecha')::date;
  r := public.conta_qbo_emitir(pg_temp.v('q')::uuid, pg_temp.v('mes'), '1', jsonb_build_array(pg_temp.factura()), '[]', false, 'Prueba A20a');
  select * into i from public.customer_invoice where id = (r->'emitidas'->0->>'factura')::uuid;
  select * into e from public.journal_entry where id = i.entry_id;
  select string_agg(distinct v.issue_date::text, ',') into v_iva from public.vat_book_entry v where v.entry_id = i.entry_id;
  if r->'emitidas'->0->>'numero' <> pg_temp.v('anio') || '/1/2750' or i.total <> 60.50 then
    raise exception 'PRUEBA A20a · 3: la factura no sale %/1/2750 por 60,50 € (%).', pg_temp.v('anio'), r;
  end if;
  if i.issue_date <> d or (r->'emitidas'->0->>'fecha')::date <> d or e.entry_date <> d or e.document_date <> d or coalesce(v_iva, '') <> d::text then
    raise exception 'PRUEBA A20a · 3: la factura (%), lo devuelto (%), el asiento (% y %) y el libro de IVA (%) no llevan todos la fecha %.',
      i.issue_date, r->'emitidas'->0->>'fecha', e.entry_date, e.document_date, v_iva, d;
  end if;
  if pg_temp.v('mes') <> pg_temp.v('actual') and d <> (pg_temp.v('ini')::date + interval '1 month' - interval '1 day')::date then
    raise exception 'PRUEBA A20a · 3: el mes acabado no sale con su último día (%).', d;
  end if;
  raise notice 'PRUEBA A20a · 3: % de % con fecha %: la misma en el asiento (% / %) y en el libro de IVA (%).', r->'emitidas'->0->>'numero', pg_temp.v('mes'), i.issue_date, e.entry_date, e.document_date, v_iva;
end $$;
reset role;
do $$ begin
  if strpos(pg_get_functiondef('public.conta_qbo_simplificadas_emitir(uuid,text,jsonb,text)'::regprocedure), '_conta_qbo_fecha_emision(p_company, p_mes, ''S'')') = 0
     or strpos(pg_get_functiondef('public.conta_qbo_simplificadas_emitir(uuid,text,jsonb,text)'::regprocedure), '''fecha'', v_hoy') > 0
     or strpos(pg_get_functiondef('public.conta_qbo_emitir(uuid,text,text,jsonb,jsonb,boolean,text)'::regprocedure), '''fecha'', v_hoy') > 0 then
    raise exception 'PRUEBA A20a · 3: alguna emisión sigue poniendo la fecha de hoy.';
  end if;
  raise notice 'PRUEBA A20a · 3: las simplificadas (serie S) y las demás toman la fecha de _conta_qbo_fecha_emision.';
end $$;

-- 4 · La vuelta atrás ---------------------------------------------------------------------------------------------------------
\i supabase/vuelta-atras/20261209T0100_a20a_fecha_emision.down.sql
do $$ begin
  if to_regprocedure('public._conta_qbo_fecha_emision(uuid,text,text)') is not null
     or strpos(pg_get_functiondef('public.conta_qbo_emitir(uuid,text,text,jsonb,jsonb,boolean,text)'::regprocedure), 'A20a') > 0
     or strpos(pg_get_functiondef('public.conta_qbo_comprobar(uuid,text,text,jsonb,jsonb,text)'::regprocedure), 'A20a') > 0
     or strpos(pg_get_functiondef('public.conta_qbo_emision_pedir(uuid,text,jsonb,boolean,text)'::regprocedure), 'A20a') > 0
     or strpos(pg_get_functiondef('public.conta_qbo_simplificadas_emitir(uuid,text,jsonb,text)'::regprocedure), 'A20a') > 0 then
    raise exception 'PRUEBA A20a · 4: la vuelta atrás tiene que dejar las cuatro funciones de antes y quitar _conta_qbo_fecha_emision.';
  end if;
  raise notice 'PRUEBA A20a · 4: vuelta atrás: las cuatro funciones de antes, sin _conta_qbo_fecha_emision.';
end $$;

rollback;
