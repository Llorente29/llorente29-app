-- supabase/staging/sql/20261202_a09_partir_cobro_prueba.sql
--
-- SOLO STAGING. Prueba del A09 (20261202T1700_a09_partir_cobro): partir un cobro en líneas como Cegid y emitir su factura.
-- Todo en una transacción con ROLLBACK: staging no cambia y no se emite nada de verdad. Nombra lo que cambia:
-- public.conta_qbo_emitir.
--
-- En la cuenta A de las semillas (K02), con su administrador a1, todo INVENTADO (T11): la «autónoma» (la empresa con el id de
-- EMPRESA_AUTONOMA, creada aquí: en staging no existe), su cliente 901 y un pago con tarjeta de 69,10 €.
-- Los caminos:
--   1. _conta_cifras_como_cegid con las líneas de las facturas de Cegid: 50,00 con retención + 10,00 + 2 × 1,6529 → base 63,31,
--      IVA 13,29, retención 7,50, total 69,10; con 1 × 1,6529 → 61,65 + 12,95 − 7,50 = 67,10; y lo de siempre (3 × 10,02), el IVA
--      línea a línea (6,30, no 6,31).
--   2. conta_banco_partir: con 2 decimales (3,31) no cuadra y no guarda nada; con 2 × 1,6529, guarda la decisión y sus 3 líneas
--      (cent 53,00 + 12,10 + 4,00); una retención en la vigilancia de una empresa que no retiene, no.
--   3. Emitir la factura del 901 con esas líneas: 2026/1/574 por 69,10 €, base 63,31, IVA 13,29, retención 7,50; la línea del
--      recargo con cantidad 2 y precio 1,6529; con un IVA de línea a línea (13,30), no se emite.
--   4. La vuelta atrás.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA A09: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_banco_partir(uuid,text,integer,jsonb)') is null
     or not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_cegid_incidencia' and column_name = 'precio') then
    raise exception 'PRUEBA A09 · 0: falta la 20261202T1700 delante.';
  end if;
  if exists (select 1 from public.company where id = 'dc43e21d-2992-4eb3-a378-c867f86d6644') then
    raise exception 'PRUEBA A09 · 0: en esta base ya existe la empresa de la autónoma: la prueba no la pisa.';
  end if;
end $$;
set local statement_timeout = '300s';
create temp table _a09 (k text primary key, v text) on commit drop;
grant all on _a09 to authenticated;

-- Preparar (como postgres) ---------------------------------------------------------------------------------------------------
do $$
declare
  v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_a constant uuid := 'dc43e21d-2992-4eb3-a378-c867f86d6644'; v_q uuid; v_e uuid; v_plan text; v_p uuid;
  v_mes text := to_char(now() at time zone 'Europe/Madrid', 'YYYY-MM'); v_anio int := extract(year from (now() at time zone 'Europe/Madrid'))::int;
begin
  insert into public.company (id, account_id, legal_name, trade_name, tax_id) values (v_a, v_acc, 'Autónoma de Prueba A09', 'Autónoma A09', '00000000T');
  insert into public.company (account_id, legal_name, trade_name, tax_id) values (v_acc, 'Prueba A09 QBO, S.L.', 'Prueba A09 QBO', 'B00000909') returning id into v_q;
  select plan into v_plan from public.pgc_account where plan = 'pymes' limit 1;
  foreach v_e in array array[v_a, v_q] loop
    insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source, created_by_name)
    values (v_acc, v_e, v_plan, '57200000', '572', 'Bancos (prueba A09)', 'own', 'manual', 'Prueba A09');
    insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on) values (v_acc, v_e, v_anio::text, make_date(v_anio, 1, 1), make_date(v_anio, 12, 31));
    insert into public.conta_gestoria_ajustes (company_id, account_id, factura_sumied_desde) values (v_e, v_acc, make_date(v_anio, 1, 1));
    -- Un pago con tarjeta de 69,10 € de cada empresa (sin negociación: sin cliente en el TPV).
    insert into public.conta_banco_cobro_tarjeta (company_id, account_id, pagado_en, importe, estado, porque)
    values (v_e, v_acc, timestamptz '2026-11-17 10:00:00Z', 69.10, 'sin_negociacion', 'Prueba A09: sin negociación');
  end loop;
  insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source, created_by_name)
  values (v_acc, v_a, v_plan, '47300000', '473', 'Hacienda Pública, retenciones y pagos a cuenta', 'own', 'manual', 'Prueba A09');
  perform public._conta_cobro_cuenta(v_a, public._conta_cobro_ajustes(v_a)->>'cuenta_ingresos', 'Prestaciones de servicios', 'Prueba A09');
  insert into public.invoice_series (account_id, company_id, code, name, doc_type, digits, reset_yearly, starts_at, is_active, formato)
  values (v_acc, v_a, '1', 'Serie 1', 'invoice', 6, true, 574, true, '{año}/{serie}/{número}');
  insert into public.customer_invoice_counter (company_id, account_id, series_code, fiscal_year, last_number) values (v_a, v_acc, '1', v_anio, 573);
  insert into public.conta_cegid_factura (company_id, account_id, ejercicio, serie, codigo, cliente, total, leido_at) values (v_a, v_acc, v_anio, '1', 573, 901, 69.10, now() - interval '3 days');
  insert into public.conta_cegid_serie_leida (company_id, account_id, ejercicio, serie, ultimo, leido_at) values (v_a, v_acc, v_anio, '1', 573, now());
  insert into public.party (account_id, name, tax_id) values (v_acc, 'Cliente A09 901', '00000001R') returning id into v_p;
  insert into public.customer_fiscal (party_id, account_id, legal_name, fiscal_street, fiscal_postal_code, fiscal_city) values (v_p, v_acc, 'Cliente A09 901', 'Calle Inventada 901', '28000', 'Madrid');
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente, gc_cliente_id) values (v_a, v_p, v_acc, 901, 'CLA09-901');
  -- Lo que deja «mandar_banco» con el cobro partido, ya retirado de Cegid (Facturar con Sumied).
  insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, incidencia, concepto, serie, texto, base, total, estado, mandada_por, retirada_at, retirada_incidencia,
                                             origen_clave, parte, cantidad, precio, retencion_cent)
  values (v_a, v_acc, 'tpv:2026-11-17T10:00:00Z|69.10:p', v_mes, 901, 9011, '00026', '1', 'Asesoria Emprendimiento', 50, 53.00, 'mandada', 'Prueba A09', now(), 9011, 'tpv:x', 'decision', 1, 50, 750),
         (v_a, v_acc, 'tpv:2026-11-17T10:00:00Z|69.10:p:l2', v_mes, 901, 9012, '0023', '1', 'Vigilancia de notificaciones', 10, 12.10, 'mandada', 'Prueba A09', now(), 9012, 'tpv:x', 'decision', 1, 10, 0),
         (v_a, v_acc, 'tpv:2026-11-17T10:00:00Z|69.10:p:l3', v_mes, 901, 9013, '0013', '1', 'Recargo por cobro devuelto', 3.31, 4.00, 'mandada', 'Prueba A09', now(), 9013, 'tpv:x', 'decision', 2, 1.6529, 0);
  insert into public.conta_factura_visto_bueno (account_id, company_id, mes, serie, total, facturas, quien) values (v_acc, v_a, (v_mes || '-01')::date, '1', 69.10, 1, 'Prueba A09');
  insert into public.conta_factura_sumied_mes (company_id, account_id, mes, retirada_at, retirada_por, retiradas, retirado_cent, quedan_en_cegid) values (v_a, v_acc, v_mes, now(), 'Prueba A09', 3, 6910, 0);
  insert into _a09 values ('a', v_a::text), ('q', v_q::text), ('mes', v_mes), ('anio', v_anio::text);
end $$;

create function pg_temp.v(k text) returns text language sql as $$ select v from _a09 where _a09.k = $1 $$;
create function pg_temp.para(sql text, como text) returns boolean language plpgsql as $$
begin
  begin execute sql; exception when others then
    if sqlerrm not like como then raise notice 'PRUEBA A09 · dijo: %', sqlerrm; end if;
    return sqlerrm like como;
  end;
  return false;
end $$;
-- La factura del 901, como la arma la pantalla (r23/emitir.ts · loteAEmitir): el recargo con cantidad 2 y precio 1,6529.
create function pg_temp.factura(iva_recargo int) returns jsonb language sql as $$
  select jsonb_build_object('cliente', 901, 'nombre', 'Cliente A09 901', 'total_cent', 6910,
    'cobros', '["tpv:2026-11-17T10:00:00Z|69.10:p","tpv:2026-11-17T10:00:00Z|69.10:p:l2","tpv:2026-11-17T10:00:00Z|69.10:p:l3"]'::jsonb,
    'lineas', jsonb_build_array(jsonb_build_object('concepto', 'Asesoría', 'base_cent', 5000, 'iva_cent', 1050, 'retencion_cent', 750),
                                jsonb_build_object('concepto', 'Vigilancia de notificaciones', 'base_cent', 1000, 'iva_cent', 210),
                                jsonb_build_object('concepto', 'Recargo por cobro devuelto', 'base_cent', 331, 'iva_cent', iva_recargo, 'cantidad', 2, 'precio', 1.6529)),
    'suplidos', '[]'::jsonb,
    'pdf', jsonb_build_object('filas', jsonb_build_array(
        jsonb_build_object('tipo', 'linea', 'nombre', 'Asesoría', 'mes', null, 'explicacion', null, 'cantidad', 1, 'precioCent', 5000, 'importeCent', 5000),
        jsonb_build_object('tipo', 'linea', 'nombre', 'Vigilancia de notificaciones', 'mes', null, 'explicacion', null, 'cantidad', 1, 'precioCent', 1000, 'importeCent', 1000),
        jsonb_build_object('tipo', 'linea', 'nombre', 'Recargo por cobro devuelto', 'mes', null, 'explicacion', null, 'cantidad', 2, 'precioCent', 165.29, 'importeCent', 331)),
      'pago', jsonb_build_object('forma', 'Tarjeta', 'detalle', null), 'pagado', null)) $$;
grant execute on function pg_temp.v(text), pg_temp.para(text, text), pg_temp.factura(int) to authenticated;

-- 1 · Las cifras como Cegid ------------------------------------------------------------------------------------------------------
do $$
declare c jsonb;
begin
  c := public._conta_cifras_como_cegid('[{"cantidad":1,"precio":50,"retencion":true},{"cantidad":1,"precio":10},{"cantidad":2,"precio":1.6529}]');
  if (c->>'base_cent')::int <> 6331 or (c->>'iva_cent')::int <> 1329 or (c->>'ret_cent')::int <> 750 or (c->>'total_cent')::int <> 6910 or c->'lineas'->2->>'total_cent' <> '400' then
    raise exception 'PRUEBA A09 · 1: 50 + 10 + 2 × 1,6529 no da 63,31 + 13,29 − 7,50 = 69,10 (%).', c;
  end if;
  c := public._conta_cifras_como_cegid('[{"cantidad":1,"precio":50,"retencion":true},{"cantidad":1,"precio":10},{"cantidad":1,"precio":1.6529}]');
  if (c->>'total_cent')::int <> 6710 or (c->>'iva_cent')::int <> 1295 then raise exception 'PRUEBA A09 · 1: con 1 × 1,6529 no da 67,10 (%).', c; end if;
  c := public._conta_cifras_como_cegid('[{"cantidad":1,"precio":10.02},{"cantidad":1,"precio":10.02},{"cantidad":1,"precio":10.02}]');
  if (c->>'iva_cent')::int <> 630 or (c->>'como_cegid')::boolean then raise exception 'PRUEBA A09 · 1: lo de siempre no va línea a línea (%).', c; end if;
  raise notice 'PRUEBA A09 · 1: 63,31 + 13,29 − 7,50 = 69,10 y 61,65 + 12,95 − 7,50 = 67,10, como Cegid; 3 × 10,02 con el IVA línea a línea (6,30).';
end $$;

-- 2 · Repartir el cobro (como a1) ------------------------------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$
declare r jsonb; k constant text := 'tpv:2026-11-17T10:00:00Z|69.10'; v_n int; v text;
begin
  if not pg_temp.para(format($q$select public.conta_banco_partir(%L, %L, 901, %L::jsonb)$q$, pg_temp.v('a'), k,
       '[{"concepto":"00026","cantidad":1,"precio":50,"retencion":true},{"concepto":"0023","cantidad":1,"precio":10},{"concepto":"0013","cantidad":1,"precio":3.31}]'),
       '%69,11 €%se cobraron 69,10 €%') then
    raise exception 'PRUEBA A09 · 2: con 3,31 (69,11 €) se guarda.';
  end if;
  if exists (select 1 from public.conta_banco_decision where company_id = pg_temp.v('a')::uuid) then raise exception 'PRUEBA A09 · 2: lo que no cuadra deja una decisión.'; end if;
  r := public.conta_banco_partir(pg_temp.v('a')::uuid, k, 901,
       '[{"concepto":"00026","texto":"Asesoria Emprendimiento","cantidad":1,"precio":50,"retencion":true},{"concepto":"0023","cantidad":1,"precio":10},{"concepto":"0013","cantidad":2,"precio":1.6529}]');
  select count(*), string_agg(concat_ws(':', l.n, l.concepto, l.cent, l.cantidad, l.precio, l.retencion), ' ' order by l.n) into v_n, v from public.conta_banco_decision_linea l where l.company_id = pg_temp.v('a')::uuid and l.clave = k;
  if v_n <> 3 or v <> '1:00026:5300:1.000:50.0000:t 2:0023:1210:1.000:10.0000:f 3:0013:400:2.000:1.6529:f'
     or not exists (select 1 from public.conta_banco_decision where company_id = pg_temp.v('a')::uuid and clave = k and decision = 'facturar' and cliente = 901 and concepto = '00026') then
    raise exception 'PRUEBA A09 · 2: la decisión y sus 3 líneas no son las esperadas (% · %).', v, r;
  end if;
  if not pg_temp.para(format($q$select public.conta_banco_partir(%L, %L, 901, %L::jsonb)$q$, pg_temp.v('q'), k,
       '[{"concepto":"0039","cantidad":1,"precio":57.11,"retencion":true}]'), '%no factura con retención%') then
    raise exception 'PRUEBA A09 · 2: una retención en la empresa que no retiene se guarda.';
  end if;
  raise notice 'PRUEBA A09 · 2: con 3,31 no cuadra (nada guardado); con 2 × 1,6529, «%»; sin retención en la que no retiene.', r->>'frase';
end $$;
reset role;

-- 3 · Emitir la factura del 901 (en el trabajo del mes) -----------------------------------------------------------------------
insert into public.conta_qbo_emision (account_id, company_id, mes, pedido_por, quien_nombre, estado, plan, n, cent, comprobado, comprobado_at)
select 'c01a0000-0000-4000-8000-00000000000a', pg_temp.v('a')::uuid, pg_temp.v('mes'), 'c01a0000-0000-4000-8000-0000000000a1', 'Prueba A09', 'pedido',
       jsonb_build_object('series', jsonb_build_array(jsonb_build_object('serie', '1', 'vb_id', (select id from public.conta_factura_visto_bueno where company_id = pg_temp.v('a')::uuid and serie = '1'),
         'facturas', jsonb_build_array(pg_temp.factura(69)), 'fuera', '[]'::jsonb))), 1, 6910, '{"ok": true}'::jsonb, now();
insert into _a09 select 'trabajo', id::text from public.conta_qbo_emision where company_id = pg_temp.v('a')::uuid;
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
-- Primero en seco, con el IVA línea a línea (0,70 en el recargo: 13,30): no se emite.
select set_config('conta.qbo_en_seco', 'si', true);
do $$ begin
  if not pg_temp.para(format($q$select public.conta_qbo_emitir(%L, %L, '1', %L::jsonb, '[]', false)$q$, pg_temp.v('a'), pg_temp.v('mes'), jsonb_build_array(pg_temp.factura(70))),
       '%no es el 21 % de la suma de sus líneas sin redondear%') then
    raise exception 'PRUEBA A09 · 3: con el IVA línea a línea (13,30) se emite.';
  end if;
end $$;
select set_config('conta.qbo_en_seco', '', true);
select set_config('conta.qbo_trabajo', pg_temp.v('trabajo'), true);
do $$
declare r jsonb; i public.customer_invoice; v_l text;
begin
  r := public.conta_qbo_emitir(pg_temp.v('a')::uuid, pg_temp.v('mes'), '1', jsonb_build_array(pg_temp.factura(69)), '[]', false, 'Prueba A09');
  select * into i from public.customer_invoice where id = (r->'emitidas'->0->>'factura')::uuid;
  if r->'emitidas'->0->>'numero' <> pg_temp.v('anio') || '/1/574' or i.total <> 69.10 or i.base <> 63.31 or i.tax <> 13.29 or i.withholding_amount <> 7.50 then
    raise exception 'PRUEBA A09 · 3: la factura no sale %/1/574 por 69,10 € (base 63,31, IVA 13,29, retención 7,50) (% · %).', pg_temp.v('anio'), r, to_jsonb(i);
  end if;
  select string_agg(concat_ws(':', l.position, l.quantity, l.unit_price, l.amount, l.tax_amount), ' ' order by l.position) into v_l from public.customer_invoice_line l where l.invoice_id = i.id;
  if v_l <> '1:1.000:50.0000:50.00:10.50 2:1.000:10.0000:10.00:2.10 3:2.000:1.6529:3.31:0.69' then
    raise exception 'PRUEBA A09 · 3: las líneas emitidas no son 1 × 50, 1 × 10 y 2 × 1,6529 (%).', v_l;
  end if;
  raise notice 'PRUEBA A09 · 3: % por % € (base 63,31, IVA 13,29, retención 7,50); líneas %.', r->'emitidas'->0->>'numero', i.total, v_l;
end $$;
reset role;

-- 4 · La vuelta atrás (sin cobros repartidos, como en producción hoy) -----------------------------------------------------------
do $$ begin
  if not exists (select 1 from public.conta_banco_decision_linea where precio is not null) then raise exception 'PRUEBA A09 · 4: no hay ninguna línea repartida antes de la vuelta atrás.'; end if;
end $$;
delete from public.conta_banco_decision where company_id = pg_temp.v('a')::uuid;
update public.conta_cegid_incidencia set cantidad = null, precio = null, retencion_cent = null where company_id = pg_temp.v('a')::uuid;
\i supabase/vuelta-atras/20261202T1700_a09_partir_cobro.down.sql
do $$ begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name in ('conta_cegid_incidencia', 'conta_banco_decision_linea') and column_name = 'precio')
     or to_regprocedure('public.conta_banco_partir(uuid,text,integer,jsonb)') is not null or to_regprocedure('public._conta_cifras_como_cegid(jsonb)') is not null
     or strpos(pg_get_functiondef('public.conta_qbo_emitir(uuid,text,text,jsonb,jsonb,boolean,text)'::regprocedure), 'A09') > 0 then
    raise exception 'PRUEBA A09 · 4: la vuelta atrás tiene que dejar conta_qbo_emitir de antes, sin las columnas ni las dos funciones.';
  end if;
  raise notice 'PRUEBA A09 · 4: vuelta atrás: conta_qbo_emitir de antes, sin columnas y sin las dos funciones.';
end $$;

rollback;
