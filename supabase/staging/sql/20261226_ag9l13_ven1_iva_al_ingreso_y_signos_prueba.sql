-- supabase/staging/sql/20261226_ag9l13_ven1_iva_al_ingreso_y_signos_prueba.sql
--
-- SOLO STAGING. Prueba del VEN1 (20261226T1200 de ag9l13, que el ensayo pone delante en la misma sesión). En una transacción con ROLLBACK: staging no
-- cambia. Con la asesoría de la semilla P01 (…a0; su administradora …a1) y datos INVENTADOS (T11). Por su camino, «Traer de ERP10», y el 303.
-- Nombra lo cambiado: public.conta_estimacion_traer_erp10_ingresos, public.conta_estimacion_traer_erp10, public._conta_alt8_corregir_recibida.
--   a. la venta cuyo I.V.A. cuenta como ingreso entra con él aparte, y su abono; la corriente, sin él; la que no cuadra sigue sin entrar;
--   b. la compra con tramos de signo contrario queda con la cuota en su signo (también en la línea de su grupo, repartida o no, y si es un abono);
--      una corriente, un abono y una con recargo quedan como siempre, en positivo;
--   c. el 303: las ventas se declaran igual y la compra con descuento resta;
--   d. la segunda vez no cambia nada; la vuelta atrás deja las tres funciones y el catálogo como estaban.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA VEN1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if not exists (select 1 from public.accounts where id = 'd5ac0000-0000-4000-8000-0000000000a0' and tax_advisor_since is not null) then
    raise exception 'PRUEBA VEN1: falta la asesoría de la semilla P01 (despacho). Pasa la semilla antes.';
  end if;
  if strpos(pg_get_functiondef('public.conta_estimacion_traer_erp10(uuid,jsonb,jsonb,jsonb,boolean,text)'::regprocedure), 'VEN1') = 0
     or strpos(pg_get_functiondef('public.conta_estimacion_traer_erp10_ingresos(uuid,jsonb,jsonb,jsonb,boolean,text)'::regprocedure), 'VEN1') = 0
     or strpos(pg_get_functiondef('public._conta_alt8_corregir_recibida(uuid,uuid,jsonb)'::regprocedure), 'VEN1') = 0 then
    raise exception 'PRUEBA VEN1: falta la 20261226T1200 delante.';
  end if;
  if (select casilla_130 || no_computa::text from public.conta_grupo_estimacion where tipo = 'ingresos' and codigo = '06') is distinct from '01false' then
    raise exception 'PRUEBA VEN1: el grupo 06 de ingresos no computa en la 01.';
  end if;
end $$;
set local statement_timeout = '60s';

create function pg_temp.emitida(p_n int, p_base numeric, p_cuota numeric, p_mas jsonb) returns jsonb language sql as $f$
  select jsonb_build_object('ejercicio', 2026, 'actividad', 1, 'numero', p_n, 'fecha', '2026-11-28', 'cliente', 'CLIENTE INVENTADO', 'nif', 'B00000432', 'factura', 'V-' || p_n, 'grupo', '01',
    'concepto', 'Prueba', 'tramos', jsonb_build_array(jsonb_build_object('base', p_base, 'pct', 21, 'cuota', p_cuota)), 'recargo', 0, 'retencion', null, 'total', p_base + p_cuota, 'suplido', 0,
    'cobrada', null, 'importe_cobrado', null) || p_mas $f$;
create function pg_temp.recibida(p_n int, p_total numeric, p_tramos jsonb, p_mas jsonb default '{}') returns jsonb language sql as $f$
  select jsonb_build_object('ejercicio', 2026, 'actividad', 1, 'numero', p_n, 'fecha', '2026-10-15', 'proveedor', 'PROVEEDOR INVENTADO', 'nif', 'B00000441', 'factura', 'R-' || p_n, 'grupo', '18',
    'tramos', p_tramos, 'recargo', 0, 'retencion', null, 'total', p_total, 'pagada', null, 'importe_pagado', null, 'tipo_factura', 1, 'recargo_eq', false, 'gasto', null) || p_mas $f$;

do $$
declare
  d constant uuid := 'd5ac0000-0000-4000-8000-0000000000a0';
  con_dto constant jsonb := '[{"base":30.17,"pct":4,"cuota":1.21},{"base":140.04,"pct":10,"cuota":14.00},{"base":-85.36,"pct":21,"cuota":-17.93}]';
  abono constant jsonb := '[{"base":-30.17,"pct":4,"cuota":-1.21},{"base":-140.04,"pct":10,"cuota":-14.00},{"base":85.36,"pct":21,"cuota":17.93}]';
  x jsonb; emp uuid; act uuid; acts jsonb; ventas jsonb; compras jsonb; t text; v_antes text; v_vez int;
begin
  insert into public.company (account_id, legal_name, tax_id, tax_id_type, entity_kind, is_active) values (d, 'PRUEBA VEN1', '00000000T', 'nif_es', 'self_employed', true) returning id into emp;
  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (emp, d, 'directa_simplificada')
    on conflict (company_id) do update set tax_regime = 'directa_simplificada';
  insert into public.company_activity (account_id, company_id, description, kind, is_main, erp10_number) values (d, emp, 'Actividad de prueba', 'business', true, 1) returning id into act;
  acts := jsonb_build_array(jsonb_build_object('numero', 1, 'actividad_id', act));
  ventas := jsonb_build_array(
    pg_temp.emitida(1, 20.91, 4.39, '{"iva_ingreso": 4.39}'),
    pg_temp.emitida(2, 100, 21, '{}'),
    pg_temp.emitida(3, -10, -2.10, '{"iva_ingreso": -2.10}'),
    pg_temp.emitida(4, 20, 4.20, '{"grupos": [{"grupo":"01","importe":20},{"grupo":"06","importe":5}]}'));
  compras := jsonb_build_array(
    pg_temp.recibida(1, 82.13, con_dto),
    pg_temp.recibida(2, 121, '[{"base":100,"pct":21,"cuota":21}]'),
    pg_temp.recibida(3, -60.5, '[{"base":-50,"pct":21,"cuota":-10.5}]'),
    pg_temp.recibida(4, -82.13, abono, '{"fecha": "2026-08-20"}'),   -- en el 3T: el 303 lee todo abono en negativo (-abs) y este, con la cuota al revés, no lo leería bien. No hay ninguno del 4T
    pg_temp.recibida(5, 82.13, con_dto, '{"grupos": [{"grupo":"18","importe":60},{"grupo":"27","importe":24.85}]}'),
    pg_temp.recibida(6, 126.2, '[{"base":100,"pct":21,"cuota":21}]', '{"recargo": 5.2, "recargo_eq": true, "gasto": 126.2, "iva_gasto": 26.2}'));
  perform set_config('request.jwt.claims', '{"sub":"d5ac0000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);

  for v_vez in 1 .. 2 loop
    set local role authenticated;   -- como el botón, con su sesión
    x := public.conta_estimacion_traer_erp10_ingresos(emp, ventas, '[]'::jsonb, acts, false, 'Prueba VEN1');
    if (x->'emitidas'->>'nuevas')::int <> (case v_vez when 1 then 3 else 0 end) or (x->'emitidas'->>'no_entran')::int <> 1 then raise exception 'PRUEBA VEN1 · a (vez %): %', v_vez, x; end if;
    x := public.conta_estimacion_traer_erp10(emp, compras, '[]'::jsonb, acts, false, 'Prueba VEN1');
    if (x->'recibidas'->>'nuevas')::int <> (case v_vez when 1 then 6 else 0 end) then raise exception 'PRUEBA VEN1 · b (vez %): %', v_vez, x; end if;
    reset role;
    select string_agg(format('%s:%s:%s:%s:%s', numero, grupo, base, iva, coalesce(iva_ingreso::text, '-')), ' ' order by numero) into t from public.conta_estimacion_emitida where company_id = emp;
    if t is distinct from '1:01:20.91:4.39:4.39 2:01:100.00:21.00:- 3:01:-10.00:-2.10:-2.10' then raise exception 'PRUEBA VEN1 · a (vez %): ha quedado «%»', v_vez, t; end if;
    select string_agg(format('%s:%s:%s:%s:%s:%s', s.invoice_number, s.doc_kind, s.tax_base_total::numeric(14,2), s.tax_total::numeric(14,2), coalesce(s.surcharge_total, 0)::numeric(14,2), s.grand_total::numeric(14,2)), ' ' order by s.invoice_number)
      into t from public.supplier_invoice s where s.company_id = emp;
    if t is distinct from 'R-1:invoice:84.85:-2.72:0.00:82.13 R-2:invoice:100.00:21.00:0.00:121.00 R-3:credit_note:50.00:10.50:0.00:60.50 '
                       || 'R-4:credit_note:84.85:-2.72:0.00:82.13 R-5:invoice:84.85:-2.72:0.00:82.13 R-6:invoice:100.00:21.00:5.20:126.20' then
      raise exception 'PRUEBA VEN1 · b (vez %): ha quedado «%»', v_vez, t; end if;
    select string_agg(format('%s:%s:%s:%s', s.invoice_number, l.grupo, l.base, l.iva), ' ' order by s.invoice_number, l.posicion) into t
      from public.conta_estimacion_linea l join public.conta_estimacion_grupo g on g.id = l.grupo_id join public.supplier_invoice s on s.id = g.documento_id
     where s.company_id = emp and s.invoice_number in ('R-1', 'R-5');
    raise notice 'VEN1 · líneas: %', t;
    if (select sum(l.iva) from public.conta_estimacion_linea l join public.conta_estimacion_grupo g on g.id = l.grupo_id join public.supplier_invoice s on s.id = g.documento_id
         where s.company_id = emp and s.invoice_number = 'R-5') is distinct from -2.72 then raise exception 'PRUEBA VEN1 · b: las líneas de la repartida: %', t; end if;
    set local role authenticated;
    x := public.conta_impuesto_303_desde_libro(emp, 2026, '4T') -> 'casillas';
    reset role;
    raise notice 'VEN1 · 303: %', x;
    if v_vez = 1 then v_antes := x::text; elsif v_antes is distinct from x::text then raise exception 'PRUEBA VEN1 · d: el 303 cambia al volver a traer: % · %', v_antes, x; end if;
    -- c · Ventas: 20,91 + 100 − 10 y 4,39 + 21 − 2,10. Compras: R-1 y R-5 restan 2,72 cada una; la del recargo no se deduce y la R-4 es del 3T.
    if (x->>'07')::numeric + coalesce((x->>'14')::numeric, 0) is distinct from 110.91 or (x->>'09')::numeric + coalesce((x->>'15')::numeric, 0) is distinct from 23.29 then raise exception 'PRUEBA VEN1 · c: las ventas en el 303: %', x; end if;
    -- 84,85 + 100 − 50 + 84,85 y −2,72 + 21 − 10,50 − 2,72.
    if (x->>'28')::numeric is distinct from 219.70 or (x->>'29')::numeric is distinct from 5.06 then raise exception 'PRUEBA VEN1 · c: las compras en el 303: %', x; end if;
  end loop;
end $$;

\i supabase/vuelta-atras/20261226T1200_ag9l13_ven1_iva_al_ingreso_y_signos.down.sql
do $$ begin
  if exists (select 1 from unnest(array['public.conta_estimacion_traer_erp10_ingresos(uuid,jsonb,jsonb,jsonb,boolean,text)', 'public.conta_estimacion_traer_erp10(uuid,jsonb,jsonb,jsonb,boolean,text)',
                                        'public._conta_alt8_corregir_recibida(uuid,uuid,jsonb)']) f where strpos(pg_get_functiondef(f::regprocedure), 'VEN1') > 0)
     or (select no_computa and casilla_130 is null from public.conta_grupo_estimacion where tipo = 'ingresos' and codigo = '06') is distinct from true then
    raise exception 'PRUEBA VEN1 · d: la vuelta atrás no lo deja como estaba.'; end if;
  raise notice 'PRUEBA VEN1: bien.';
end $$;
rollback;
