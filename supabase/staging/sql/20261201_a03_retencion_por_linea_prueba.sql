-- supabase/staging/sql/20261201_a03_retencion_por_linea_prueba.sql
--
-- SOLO STAGING. Prueba del A03 (20261201T2210_a03_retencion_por_linea): la retención del IRPF por línea, emitir las facturas
-- de la autónoma con ella y su Contasimple. Todo en una transacción con ROLLBACK: staging no cambia y no se emite nada de
-- verdad. Nombra los objetos que cambian: public._conta_venta_cifras, public.conta_venta_guardar, public.conta_qbo_emitir,
-- public._conta_qbo_contasimple_cobros y public.conta_qbo_contasimple_del_mes.
--
-- En la cuenta A de las semillas (K02), con su administrador a1, todo INVENTADO (T11):
--   · la «autónoma» (la empresa con el id de EMPRESA_AUTONOMA, creada aquí: en staging no existe) y otra empresa, «Prueba
--     A03 QBO», que no retiene.
-- Los caminos:
--   1. Una factura de QBO sin retención: las mismas cifras que antes (base 60,00, IVA 12,60, total 72,60). Una con la
--      retención de la factura: la de siempre (15 % de toda la base). Una línea con retención en una factura que ya la
--      lleva: no se guarda.
--   2. La autónoma, con la retención en una línea: 50,00 con retención + 10,00 sin ella → base 60,00, IVA 12,60, retención
--      7,50 (no 9,00), total 65,10.
--   3. Emitir (el trabajo del mes, como lo llama el cron): la factura de 50,00 de asesoría con retención y 10,00 de
--      vigilancia, cobrada 65,10 (53,00 + 12,10): 2026/1/574 por 65,10 €, retención 7,50, con la nota «Servicios de …» como QBO; su asiento con la 473 al
--      debe por 7,50, la 430 por 65,10, la 705 por 60,00 y la 477 por 12,60.
--   4. Lo que no se emite: una línea con una retención que no es el 15 % de su base; una línea con retención en la empresa
--      que no retiene.
--   5. Contasimple: en la autónoma, «Contasimple · <mes>» como QBO (su concepto, el 0012), también con el 0012 elegido a mano;
--      en QBO, como antes
--      («Contasimple · <mes>»).
--   6. La vuelta atrás.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA A03: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'customer_invoice_line' and column_name = 'withholding_rate_id')
     or to_regprocedure('public._conta_qbo_contasimple_de(uuid)') is null then
    raise exception 'PRUEBA A03 · 0: falta la 20261201T2210 delante.';
  end if;
  if exists (select 1 from public.company where id = 'dc43e21d-2992-4eb3-a378-c867f86d6644') then
    raise exception 'PRUEBA A03 · 0: en esta base ya existe la empresa de la autónoma: la prueba no la pisa.';
  end if;
  if not exists (select 1 from public.withholding_rate where is_system and code = 'profesional' and rate = 15) then
    raise exception 'PRUEBA A03 · 0: falta la retención del 15 %% de profesionales.';
  end if;
end $$;
set local statement_timeout = '300s';
create temp table _a03 (k text primary key, v text) on commit drop;
grant all on _a03 to authenticated;

-- Preparar (como postgres) ---------------------------------------------------------------------------------------------------
do $$
declare
  v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_a constant uuid := 'dc43e21d-2992-4eb3-a378-c867f86d6644'; v_q uuid; v_e uuid; v_plan text; v_p uuid;
  v_mes text := to_char(now() at time zone 'Europe/Madrid', 'YYYY-MM'); v_anio int := extract(year from (now() at time zone 'Europe/Madrid'))::int; n int;
begin
  insert into public.company (id, account_id, legal_name, trade_name, tax_id) values (v_a, v_acc, 'Autónoma de Prueba A03', 'Autónoma A03', '00000000T');
  insert into public.company (account_id, legal_name, trade_name, tax_id) values (v_acc, 'Prueba A03 QBO, S.L.', 'Prueba A03 QBO', 'B00000303') returning id into v_q;
  select plan into v_plan from public.pgc_account where plan = 'pymes' limit 1;
  foreach v_e in array array[v_a, v_q] loop
    insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source, created_by_name)
    values (v_acc, v_e, v_plan, '57200000', '572', 'Bancos (prueba A03)', 'own', 'manual', 'Prueba A03');
    insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on) values (v_acc, v_e, v_anio::text, make_date(v_anio, 1, 1), make_date(v_anio, 12, 31));
    insert into public.conta_gestoria_ajustes (company_id, account_id, factura_sumied_desde) values (v_e, v_acc, make_date(v_anio, 1, 1));
    -- Su 705, la que usa conta_qbo_emitir.
    insert into _a03 values ('705_' || case when v_e = v_a then 'a' else 'q' end,
      public._conta_cobro_cuenta(v_e, public._conta_cobro_ajustes(v_e)->>'cuenta_ingresos', 'Prestaciones de servicios', 'Prueba A03')::text);
  end loop;
  -- Su 473, como en su plan (Hacienda Pública, retenciones y pagos a cuenta).
  insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source, created_by_name)
  values (v_acc, v_a, v_plan, '47300000', '473', 'Hacienda Pública, retenciones y pagos a cuenta', 'own', 'manual', 'Prueba A03');
  -- La serie 1 de la autónoma va por la 573 en Cegid.
  insert into public.invoice_series (account_id, company_id, code, name, doc_type, digits, reset_yearly, starts_at, is_active, formato)
  values (v_acc, v_a, '1', 'Serie 1', 'invoice', 6, true, 574, true, '{año}/{serie}/{número}');
  insert into public.customer_invoice_counter (company_id, account_id, series_code, fiscal_year, last_number) values (v_a, v_acc, '1', v_anio, 573);
  insert into public.conta_cegid_factura (company_id, account_id, ejercicio, serie, codigo, cliente, total, leido_at) values (v_a, v_acc, v_anio, '1', 573, 901, 63.60, now() - interval '3 days');
  insert into public.conta_cegid_serie_leida (company_id, account_id, ejercicio, serie, ultimo, leido_at) values (v_a, v_acc, v_anio, '1', 573, now());
  -- Los clientes 901 (asesoría con retención y vigilancia) y 902 (para lo que no se emite).
  for n in 901..902 loop
    insert into public.party (account_id, name, tax_id) values (v_acc, 'Cliente A03 ' || n, '0000000' || (n - 900) || 'R') returning id into v_p;
    insert into public.customer_fiscal (party_id, account_id, legal_name, fiscal_street, fiscal_postal_code, fiscal_city) values (v_p, v_acc, 'Cliente A03 ' || n, 'Calle Inventada ' || n, '28000', 'Madrid');
    insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente, gc_cliente_id) values (v_a, v_p, v_acc, n, 'CLA03-' || n);
    insert into _a03 values ('party_' || n, v_p::text);
  end loop;
  insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, incidencia, concepto, serie, texto, base, total, estado, mandada_por, retirada_at, retirada_incidencia)
  values (v_a, v_acc, 'PMA03-1', v_mes, 901, 9011, '00026', '1', 'GESTORIA MENSUAL', 50, 53.00, 'mandada', 'Prueba A03', now(), 9011),
         (v_a, v_acc, 'PMA03-2', v_mes, 901, 9012, '0023', '1', 'Vigilancia de Notificaciones', 10, 12.10, 'mandada', 'Prueba A03', now(), 9012),
         (v_a, v_acc, 'PMA03-3', v_mes, 902, 9021, '00026', '1', 'GESTORIA MENSUAL', 50, 53.00, 'mandada', 'Prueba A03', now(), 9021);
  insert into public.conta_factura_visto_bueno (account_id, company_id, mes, serie, total, facturas, quien)
  values (v_acc, v_a, (v_mes || '-01')::date, '1', 118.10, 2, 'Prueba A03'), (v_acc, v_q, (v_mes || '-01')::date, '1', 53.00, 1, 'Prueba A03');
  -- La serie 1 de la empresa de QBO, para que lo de antes de mirar las líneas pase.
  insert into public.invoice_series (account_id, company_id, code, name, doc_type, digits, reset_yearly, starts_at, is_active, formato)
  values (v_acc, v_q, '1', 'Serie 1', 'invoice', 6, true, 1, true, '{año}/{serie}/{número}');
  insert into public.customer_invoice_counter (company_id, account_id, series_code, fiscal_year, last_number) values (v_q, v_acc, '1', v_anio, 0);
  insert into public.conta_factura_sumied_mes (company_id, account_id, mes, retirada_at, retirada_por, retiradas, retirado_cent, quedan_en_cegid) values (v_a, v_acc, v_mes, now(), 'Prueba A03', 3, 11810, 0);
  -- Contasimple: en la autónoma, una cuota de GoCardless y otra con el 0012 elegido a mano; en QBO, una.
  for n in 1..3 loop
    v_e := case when n = 3 then v_q else v_a end;
    insert into public.conta_gc_cliente (company_id, gc_id, account_id, nombre) values (v_e, 'CLA03-CS' || n, v_acc, 'Cliente GoCardless A03 ' || n);
    insert into public.conta_gc_mandato (company_id, gc_id, account_id, gc_cliente_id, estado, cuenta_final, cuenta_pais) values (v_e, 'MDA03-CS' || n, v_acc, 'CLA03-CS' || n, 'active', '000' || n, 'ES');
    insert into public.conta_gc_suscripcion (company_id, gc_id, account_id, gc_cliente_id, mandato_gc_id, nombre, importe, estado)
    values (v_e, 'SBA03-CS' || n, v_acc, 'CLA03-CS' || n, 'MDA03-CS' || n, case when n = 2 then 'CUOTA PROGRAMA' else 'GESTION SOFTWARE CONTASIMPLE' end, 36.30, 'active');
    insert into public.conta_gc_cobro (company_id, gc_id, account_id, mandato_gc_id, suscripcion_gc_id, estado, fecha, importe)
    values (v_e, 'PMA03-CS' || n, v_acc, 'MDA03-CS' || n, 'SBA03-CS' || n, 'paid_out', (v_mes || '-04')::date, 36.30);
    insert into public.party (account_id, name, tax_id) values (v_acc, 'Cliente Contasimple A03 ' || n, '0000001' || n || 'R') returning id into v_p;
    insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente, gc_cliente_id) values (v_e, v_p, v_acc, 950 + n, 'CLA03-CS' || n);
  end loop;
  insert into public.conta_cegid_concepto_elegido (company_id, account_id, que, gc_id, concepto, quien) values (v_a, v_acc, 'cobro', 'PMA03-CS2', '0012', 'Prueba A03');
  insert into _a03 values ('a', v_a::text), ('q', v_q::text), ('mes', v_mes), ('anio', v_anio::text),
    ('ret15', (select id::text from public.withholding_rate where is_system and code = 'profesional' and rate = 15 limit 1)),
    ('iva21', (select id::text from public.tax_rate where is_system and code = 'iva_general' and rate = 21 limit 1));
end $$;

create function pg_temp.v(k text) returns text language sql as $$ select v from _a03 where _a03.k = $1 $$;
create function pg_temp.para(sql text, como text) returns boolean language plpgsql as $$
begin
  begin execute sql; exception when others then
    if sqlerrm not like como then raise notice 'PRUEBA A03 · dijo: %', sqlerrm; end if;
    return sqlerrm like como;
  end;
  return false;
end $$;
-- La factura del 901, como la arma la pantalla (r23/emitir.ts · loteAEmitir, con la retención de cada línea).
create function pg_temp.factura(cliente int, ret_cent int) returns jsonb language sql as $$
  select jsonb_build_object('cliente', cliente, 'nombre', 'Cliente A03 ' || cliente, 'total_cent', case when cliente = 901 then 6510 else 5300 end,
    'cobros', case when cliente = 901 then '["PMA03-1","PMA03-2"]'::jsonb else '["PMA03-3"]'::jsonb end,
    'lineas', case when cliente = 901 then jsonb_build_array(jsonb_build_object('concepto', 'Asesoria Emprendimiento', 'base_cent', 5000, 'iva_cent', 1050, 'retencion_cent', ret_cent),
                                                             jsonb_build_object('concepto', 'VIGILANCIA DE NOTIFICACIONES', 'base_cent', 1000, 'iva_cent', 210))
              else jsonb_build_array(jsonb_build_object('concepto', 'Asesoria Emprendimiento', 'base_cent', 5000, 'iva_cent', 1050, 'retencion_cent', ret_cent)) end,
    'suplidos', '[]'::jsonb,
    'pdf', jsonb_build_object('filas', case when cliente = 901 then jsonb_build_array(
        jsonb_build_object('tipo', 'linea', 'nombre', 'Asesoria Emprendimiento', 'mes', null, 'explicacion', null, 'cantidad', 1, 'precioCent', 5000, 'importeCent', 5000),
        jsonb_build_object('tipo', 'linea', 'nombre', 'VIGILANCIA DE NOTIFICACIONES', 'mes', null, 'explicacion', null, 'cantidad', 1, 'precioCent', 1000, 'importeCent', 1000))
      else jsonb_build_array(jsonb_build_object('tipo', 'linea', 'nombre', 'Asesoria Emprendimiento', 'mes', null, 'explicacion', null, 'cantidad', 1, 'precioCent', 5000, 'importeCent', 5000)) end,
      'pago', jsonb_build_object('forma', 'Domiciliación bancaria SEPA', 'detalle', null), 'pagado', null)) $$;
grant execute on function pg_temp.v(text), pg_temp.para(text, text), pg_temp.factura(int, int) to authenticated;

-- 1 y 2 · Las cifras de una factura -------------------------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$
declare v_705q uuid := pg_temp.v('705_q')::uuid; v_705a uuid := pg_temp.v('705_a')::uuid; r jsonb; c jsonb; v_cli uuid := pg_temp.v('party_901')::uuid;
begin
  -- 1 · QBO, sin retención: lo de siempre.
  r := public.conta_venta_guardar(pg_temp.v('q')::uuid, null, jsonb_build_object('fecha', current_date), jsonb_build_array(
         jsonb_build_object('concepto', 'Gestoría mensual', 'cantidad', 1, 'precio', 50, 'tipo_id', pg_temp.v('iva21'), 'cuenta_id', v_705q),
         jsonb_build_object('concepto', 'Vigilancia', 'cantidad', 1, 'precio', 10, 'tipo_id', pg_temp.v('iva21'), 'cuenta_id', v_705q)), 'Prueba A03');
  select to_jsonb(i) into c from public.customer_invoice i where id = (r->>'id')::uuid;
  if (c->>'base')::numeric <> 60 or (c->>'tax')::numeric <> 12.60 or (c->>'withholding_amount')::numeric <> 0 or (c->>'total')::numeric <> 72.60 then
    raise exception 'PRUEBA A03 · 1: una factura sin retención no da 60,00 + 12,60 = 72,60 (%).', c;
  end if;
  -- Con la retención de la factura: el 15 % de toda la base, como siempre.
  r := public.conta_venta_guardar(pg_temp.v('q')::uuid, (r->>'id')::uuid, jsonb_build_object('fecha', current_date, 'retencion_id', pg_temp.v('ret15')), jsonb_build_array(
         jsonb_build_object('concepto', 'Gestoría mensual', 'cantidad', 1, 'precio', 50, 'tipo_id', pg_temp.v('iva21'), 'cuenta_id', v_705q),
         jsonb_build_object('concepto', 'Vigilancia', 'cantidad', 1, 'precio', 10, 'tipo_id', pg_temp.v('iva21'), 'cuenta_id', v_705q)), 'Prueba A03');
  if (r->>'total')::numeric <> 63.60 then raise exception 'PRUEBA A03 · 1: con la retención de la factura no da 60 + 12,60 − 9,00 = 63,60 (%).', r; end if;
  if not pg_temp.para(format($q$select public.conta_venta_guardar(%L, null, %L::jsonb, %L::jsonb, 'Prueba A03')$q$, pg_temp.v('q'),
       jsonb_build_object('retencion_id', pg_temp.v('ret15')), jsonb_build_array(jsonb_build_object('concepto', 'X', 'precio', 10, 'tipo_id', pg_temp.v('iva21'), 'cuenta_id', v_705q, 'retencion_id', pg_temp.v('ret15')))),
       '%la factura ya lleva su retención%') then
    raise exception 'PRUEBA A03 · 1: una línea con retención en una factura que ya la lleva se guarda.';
  end if;
  raise notice 'PRUEBA A03 · 1: sin retención, 72,60 como antes; con la de la factura, 63,60 (el 15 %% de toda la base); las dos a la vez, no.';
  -- 2 · La autónoma: la retención solo en la línea que la lleva.
  r := public.conta_venta_guardar(pg_temp.v('a')::uuid, null, jsonb_build_object('fecha', current_date, 'cliente_id', v_cli), jsonb_build_array(
         jsonb_build_object('concepto', 'Asesoria Emprendimiento', 'cantidad', 1, 'precio', 50, 'tipo_id', pg_temp.v('iva21'), 'cuenta_id', v_705a, 'retencion_id', pg_temp.v('ret15')),
         jsonb_build_object('concepto', 'VIGILANCIA DE NOTIFICACIONES', 'cantidad', 1, 'precio', 10, 'tipo_id', pg_temp.v('iva21'), 'cuenta_id', v_705a)), 'Prueba A03');
  -- Lo que guarda conta_venta_guardar, de _conta_venta_cifras.
  select to_jsonb(i) into c from public.customer_invoice i where id = (r->>'id')::uuid;
  if (c->>'base')::numeric <> 60 or (c->>'tax')::numeric <> 12.60 or (c->>'withholding_amount')::numeric <> 7.50 or (c->>'total')::numeric <> 65.10 then
    raise exception 'PRUEBA A03 · 2: 50 con retención + 10 sin ella no da 60,00 + 12,60 − 7,50 = 65,10 (%).', c;
  end if;
  raise notice 'PRUEBA A03 · 2: la autónoma, 50 con retención + 10 sin ella: base 60,00, IVA 12,60, retención 7,50 (no 9,00), total 65,10.';
end $$;
reset role;

-- 3 · Emitir, en el trabajo del mes -----------------------------------------------------------------------------------------
-- El trabajo pedido y comprobado (lo que dejan conta_qbo_emision_pedir y su comprobación en seco), con la factura del 901.
insert into public.conta_qbo_emision (account_id, company_id, mes, pedido_por, quien_nombre, estado, plan, n, cent, comprobado, comprobado_at)
select 'c01a0000-0000-4000-8000-00000000000a', pg_temp.v('a')::uuid, pg_temp.v('mes'), 'c01a0000-0000-4000-8000-0000000000a1', 'Prueba A03', 'pedido',
       jsonb_build_object('series', jsonb_build_array(jsonb_build_object('serie', '1', 'vb_id', (select id from public.conta_factura_visto_bueno where company_id = pg_temp.v('a')::uuid and serie = '1'),
         'facturas', jsonb_build_array(pg_temp.factura(901, 750), pg_temp.factura(902, 750)), 'fuera', '[]'::jsonb))), 2, 11810, '{"ok": true}'::jsonb, now();
insert into _a03 select 'trabajo', id::text from public.conta_qbo_emision where company_id = pg_temp.v('a')::uuid;
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
select set_config('conta.qbo_trabajo', pg_temp.v('trabajo'), true);
do $$
declare r jsonb; i public.customer_invoice; v_ap text;
begin
  -- 4 · Lo que no se emite: una retención que no es el 15 % de su base.
  if not pg_temp.para(format($q$select public.conta_qbo_emitir(%L, %L, '1', %L::jsonb, '[]', false)$q$, pg_temp.v('a'), pg_temp.v('mes'), jsonb_build_array(pg_temp.factura(901, 900))),
       '%no está en el lote que se pidió%') then
    raise exception 'PRUEBA A03 · 4: una factura que no es la pedida se emite.';
  end if;
  r := public.conta_qbo_emitir(pg_temp.v('a')::uuid, pg_temp.v('mes'), '1', jsonb_build_array(pg_temp.factura(901, 750)), '[]', false, 'Prueba A03');
  select * into i from public.customer_invoice where id = (r->'emitidas'->0->>'factura')::uuid;
  if r->'emitidas'->0->>'numero' <> pg_temp.v('anio') || '/1/574' or i.total <> 65.10 or i.withholding_amount <> 7.50 or i.base <> 60 or i.tax <> 12.60 or i.notes not like 'Servicios de %' then
    raise exception 'PRUEBA A03 · 3: la factura del 901 no sale %/1/574 por 65,10 € con 7,50 de retención y la nota «Servicios de …» (% · %).', pg_temp.v('anio'), r, to_jsonb(i);
  end if;
  select string_agg(a.code || ':' || l.debit || ':' || l.credit, ' ' order by a.code) into v_ap
    from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id = i.entry_id;
  if v_ap not like '430%:65.10:0%' or v_ap not like '%47300000:7.50:0%' or v_ap not like '%477%:0%:12.60%' or v_ap not like '%705%:0%:60.00%' then
    raise exception 'PRUEBA A03 · 3: el asiento no lleva la 430 por 65,10, la 473 por 7,50, la 477 por 12,60 y la 705 por 60,00 (%).', v_ap;
  end if;
  raise notice 'PRUEBA A03 · 3: % por % € (base 60,00, IVA 12,60, retención 7,50), con su nota; asiento: %.', r->'emitidas'->0->>'numero', i.total, v_ap;
end $$;
reset role;

-- 4 · Lo que no se emite (en seco: todo comprobado y nada escrito) -------------------------------------------------------------
select set_config('conta.qbo_trabajo', '', true);
select set_config('conta.qbo_en_seco', 'si', true);
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$ begin
  if not pg_temp.para(format($q$select public.conta_qbo_emitir(%L, %L, '1', %L::jsonb, '[]', false)$q$, pg_temp.v('a'), pg_temp.v('mes'), jsonb_build_array(pg_temp.factura(902, 760))),
       '%no lleva su retención del 15 % redondeada en la línea%') then
    raise exception 'PRUEBA A03 · 4: una retención que no es el 15 %% de su base se emite.';
  end if;
  if not pg_temp.para(format($q$select public.conta_qbo_emitir(%L, %L, '1', %L::jsonb, '[]', false)$q$, pg_temp.v('q'), pg_temp.v('mes'), jsonb_build_array(pg_temp.factura(902, 750))),
       '%esta empresa no factura con retención%') then
    raise exception 'PRUEBA A03 · 4: una línea con retención en la empresa que no retiene se emite.';
  end if;
  raise notice 'PRUEBA A03 · 4: una retención que no es el 15 %% de la base, no; una retención en la empresa que no retiene, tampoco.';
end $$;

-- 5 · Contasimple, por empresa ---------------------------------------------------------------------------------------------------
do $$
declare a jsonb := public.conta_qbo_contasimple_del_mes(pg_temp.v('a')::uuid, pg_temp.v('mes')); q jsonb := public.conta_qbo_contasimple_del_mes(pg_temp.v('q')::uuid, pg_temp.v('mes'));
begin
  if (a->>'n')::int <> 2 or (a->>'cent')::bigint <> 7260 or a->'facturas'->0->'lineas'->0->>'concepto' not like 'Contasimple · %'
     or a->'facturas'->0->'pdf'->'filas'->0->>'nombre' <> 'Contasimple' or a->'facturas'->0->'pdf'->'filas'->0->>'mes' is null then
    raise exception 'PRUEBA A03 · 5: la autónoma no da 2 facturas de «Contasimple · <mes>», como QBO (también la del 0012 elegido) (%).', a;
  end if;
  if (q->>'n')::int <> 1 or q->'facturas'->0->'lineas'->0->>'concepto' not like 'Contasimple · %' or q->'facturas'->0->'pdf'->'filas'->0->>'mes' is null then
    raise exception 'PRUEBA A03 · 5: QBO no sale como antes, «Contasimple · <mes>» (%).', q;
  end if;
  raise notice 'PRUEBA A03 · 5: la autónoma, % facturas de «%» (una con el 0012 elegido); QBO, «%».', a->>'n', a->'facturas'->0->'lineas'->0->>'concepto', q->'facturas'->0->'lineas'->0->>'concepto';
end $$;
reset role;

-- 6 · La vuelta atrás (sin facturas con retención por línea, como en producción hoy) ---------------------------------------------
delete from public.conta_gc_cobro_factura where company_id = pg_temp.v('a')::uuid;
delete from public.conta_factura_sumied_emitida where company_id = pg_temp.v('a')::uuid;
-- (Solo en la prueba, sin disparadores: una factura emitida no se cambia; aquí se quita su retención para probar la vuelta atrás
-- como estaría en producción hoy, sin ninguna. Antes, que la vuelta atrás para si hay alguna.)
do $$ begin
  begin
    perform 1 from public.customer_invoice_line where withholding_rate_id is not null limit 1;
    if not found then raise exception 'PRUEBA A03 · 6: no hay ninguna línea con retención antes de la vuelta atrás.'; end if;
  end;
end $$;
set local session_replication_role = replica;
update public.customer_invoice_line set withholding_rate_id = null where company_id = pg_temp.v('a')::uuid;
set local session_replication_role = origin;
\i supabase/vuelta-atras/20261201T2210_a03_retencion_por_linea.down.sql
do $$ begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'customer_invoice_line' and column_name = 'withholding_rate_id')
     or to_regprocedure('public._conta_qbo_contasimple_de(uuid)') is not null
     or strpos(pg_get_functiondef('public.conta_qbo_emitir(uuid,text,text,jsonb,jsonb,boolean,text)'::regprocedure), 'retencion_cent') > 0
     or strpos(pg_get_functiondef('public._conta_venta_cifras(uuid)'::regprocedure), 'A03') > 0 then
    raise exception 'PRUEBA A03 · 6: la vuelta atrás tiene que dejar las funciones de antes, sin la columna ni las de ayuda.';
  end if;
  raise notice 'PRUEBA A03 · 6: vuelta atrás: las cinco funciones de antes, sin la columna y sin las dos de ayuda.';
end $$;

rollback;
