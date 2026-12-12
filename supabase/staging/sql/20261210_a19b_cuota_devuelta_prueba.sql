-- supabase/staging/sql/20261210_a19b_cuota_devuelta_prueba.sql
--
-- SOLO STAGING. Prueba del A19b (20261210T0533_a19b_cuota_devuelta), que el ensayo de staging pone delante en la misma
-- sesión. Todo en una transacción con ROLLBACK: staging no cambia. Lo que cambia: public.conta_recibo_control y su historial
-- (public.conta_recibo_control_evento), public.conta_recibos_control_igualar y public.conta_impagados; lo que añade:
-- public._conta_cuota_devuelta_pagada y public._conta_recibo_lo_que_tenia.
--
-- En la gestoría de ejemplo del núcleo (semillas K02, K04 y K05). Todo inventado (T11). Por sus caminos:
--   1. Devuelta en noviembre + cobro normal de diciembre de la misma suscripción → noviembre SIGUE DEBIÉNDOSE: diciembre
--      la arrastra con su recargo, y enero también.
--   2. Devuelta + un cobro del banco casado a ella → pagada, con su día y su vía.
--   3. Devuelta + un cargo nuevo de GoCardless por ella (suelto, mismo mandato, importe y concepto) → pagada.
--   4. Dos devueltas iguales + un solo cargo nuevo que encaja con las dos → hay duda: las dos siguen debiéndose.
--   5. Devuelta y reintentada por GoCardless (la MISMA cuota, cobrada) → no se arrastra.
--   6. Anulado = cero: un recibo que pasa a anulado y uno anulado de antes con cifras se quedan sin cifras ni líneas, y su
--      historial dice lo que tenían. Igualar otra vez no cambia nada ni apunta nada.
--   7. conta_impagados: el pago de cada cuota sale del mismo sitio (la 1 y la 4 sin pagar; la 2 por el banco; la 3 por
--      GoCardless); la 5 no está. Como usuario de la cuenta: lee sus impagados, pero ni llama a la función que decide los
--      pagos ni iguala a mano.
--   8. La vuelta atrás (el fichero de verdad): las dos funciones de antes, byte a byte, y sin las nuevas ni los respaldos.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA A19b: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public._conta_cuota_devuelta_pagada(uuid,text)') is null or to_regclass('public.conta_recibo_control_a19b_respaldo') is null then
    raise exception 'PRUEBA A19b · 0: falta la 20261210T0533 delante.';
  end if;
end $$;
set local statement_timeout = '120s';

-- 0 · Preparar (inventado): seis fichas con su cliente de GoCardless, sus cuotas y un movimiento del banco.
do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
  p constant text := 'c0f2a19b-0000-4000-8000-0000000000a'; v_mov uuid;
begin
  insert into public.party (id, account_id, name, tax_id) values
    ((p || '1')::uuid, a, 'CLIENTE UNO A19B', null), ((p || '2')::uuid, a, 'CLIENTE DOS A19B', null), ((p || '3')::uuid, a, 'CLIENTE TRES A19B', null),
    ((p || '4')::uuid, a, 'CLIENTE CUATRO A19B', null), ((p || '5')::uuid, a, 'CLIENTE CINCO A19B', null), ((p || '6')::uuid, a, 'CLIENTE SEIS A19B', null);
  insert into public.conta_gc_mandato (company_id, gc_id, account_id, gc_cliente_id) values
    (emp, 'MD19B1', a, 'CU19B1'), (emp, 'MD19B2', a, 'CU19B2'), (emp, 'MD19B3', a, 'CU19B3'), (emp, 'MD19B4', a, 'CU19B4'), (emp, 'MD19B5', a, 'CU19B5');
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, gc_cliente_id, codigo_cliente) values
    (emp, (p || '1')::uuid, a, 'CU19B1', 91901), (emp, (p || '2')::uuid, a, 'CU19B2', 91902), (emp, (p || '3')::uuid, a, 'CU19B3', 91903),
    (emp, (p || '4')::uuid, a, 'CU19B4', 91904), (emp, (p || '5')::uuid, a, 'CU19B5', 91905);
  insert into public.conta_gc_suscripcion (company_id, gc_id, account_id, gc_cliente_id, mandato_gc_id, nombre, estado) values
    (emp, 'SB19B1', a, 'CU19B1', 'MD19B1', 'GESTORIA MENSUAL', 'active'), (emp, 'SB19B2', a, 'CU19B2', 'MD19B2', 'GESTORIA MENSUAL', 'active'),
    (emp, 'SB19B3', a, 'CU19B3', 'MD19B3', 'GESTORIA MENSUAL', 'active'),
    (emp, 'SB19B41', a, 'CU19B4', 'MD19B4', 'GESTION LABORAL', 'active'), (emp, 'SB19B42', a, 'CU19B4', 'MD19B4', 'GESTION LABORAL', 'active'),
    (emp, 'SB19B5', a, 'CU19B5', 'MD19B5', 'GESTORIA MENSUAL', 'active');
  insert into public.conta_gc_cobro (company_id, gc_id, account_id, mandato_gc_id, suscripcion_gc_id, estado, fecha, importe, motivo_es, causa, descripcion) values
    -- 1: devuelta en noviembre; la de diciembre, cobrada (es la de diciembre, no paga la de noviembre)
    (emp, 'PM19B11', a, 'MD19B1', 'SB19B1', 'failed', '2026-11-04', 60.50, 'Sin saldo en la cuenta', 'insufficient_funds', null),
    (emp, 'PM19B12', a, 'MD19B1', 'SB19B1', 'paid_out', '2026-12-04', 60.50, null, null, null),
    -- 2: devuelta, pagada por el banco (abajo); la de diciembre, cobrada
    (emp, 'PM19B21', a, 'MD19B2', 'SB19B2', 'failed', '2026-11-04', 36.30, 'Sin saldo en la cuenta', 'insufficient_funds', null),
    (emp, 'PM19B22', a, 'MD19B2', 'SB19B2', 'paid_out', '2026-12-04', 36.30, null, null, null),
    -- 3: devuelta; un cargo nuevo por ella (suelto, mismo mandato, importe y concepto, en otra caja), cobrado el 15/12
    (emp, 'PM19B31', a, 'MD19B3', 'SB19B3', 'failed', '2026-11-04', 48.40, 'Sin saldo en la cuenta', 'insufficient_funds', null),
    (emp, 'PM19B32', a, 'MD19B3', 'SB19B3', 'paid_out', '2026-12-04', 48.40, null, null, null),
    (emp, 'PM19B33', a, 'MD19B3', null, 'paid_out', '2026-12-15', 48.40, null, null, ' Gestoria Mensual '),
    -- 4: dos devueltas iguales y un solo cargo nuevo que encaja con las dos: duda
    (emp, 'PM19B41', a, 'MD19B4', 'SB19B41', 'failed', '2026-11-04', 24.20, 'Sin saldo en la cuenta', 'insufficient_funds', null),
    (emp, 'PM19B42', a, 'MD19B4', 'SB19B42', 'charged_back', '2026-11-04', 24.20, 'La cuenta está bloqueada', 'account_blocked_for_any_financial_transaction', null),
    (emp, 'PM19B43', a, 'MD19B4', null, 'paid_out', '2026-12-15', 24.20, null, null, 'GESTION LABORAL'),
    -- 5: devuelta y reintentada por GoCardless: la MISMA cuota, ya cobrada
    (emp, 'PM19B51', a, 'MD19B5', 'SB19B5', 'paid_out', '2026-11-04', 72.60, null, null, null);
  -- 2: el cobro del banco casado a su cuota (un movimiento de la semilla, que aún no es cobro de nadie)
  select m.id into v_mov from public.bank_movement m
   where m.account_id = a and not exists (select 1 from public.conta_banco_cobro c where c.movement_id = m.id) order by m.id limit 1;
  if v_mov is null then raise exception 'PRUEBA A19b · 0: la semilla no tiene un movimiento del banco libre.'; end if;
  insert into public.conta_banco_cobro (movement_id, account_id, company_id, fecha, importe, via, estado, party_id, porque, mes, motor)
    values (v_mov, a, emp, '2026-12-10', 36.30, 'transferencia', 'casado', (p || '2')::uuid, 'Prueba A19b', '2026-12-01', 'prueba');
  insert into public.conta_banco_cobro_recibo (company_id, gc_id, account_id, movement_id, importe) values (emp, 'PM19B21', a, v_mov, 36.30);
  -- 2 y 6: recibos de enero de antes, con cifras (el 6 ya anulado): se quedarán sin ellas.
  insert into public.conta_recibo_control (account_id, company_id, party_id, mes, estado, previsto_cent, arrastrado_cent, recargo_cent, lineas) values
    (a, emp, (p || '2')::uuid, '2027-01', 'devuelto', 0, 3630, 200, '[{"via":"gocardless","id":"PM19B21","clase":"devuelto","cent":3630,"arrastrado":true}]'::jsonb),
    (a, emp, (p || '6')::uuid, '2027-01', 'anulado', 1210, 6050, 200, '[{"via":"gocardless","id":"PM19BVIEJO","clase":"devuelto","cent":6050,"arrastrado":true}]'::jsonb);
end $$;

-- 1 a 6 · Igualar noviembre, diciembre y enero (como el servicio)
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; v public.conta_recibo_control; l jsonb;
  p constant text := 'c0f2a19b-0000-4000-8000-0000000000a';
begin
  perform public.conta_recibos_control_igualar(emp, '2026-11');
  perform public.conta_recibos_control_igualar(emp, '2026-12');
  perform public.conta_recibos_control_igualar(emp, '2027-01');
  -- 1: el cobro de diciembre no paga la de noviembre: diciembre la arrastra, con su recargo, y enero también.
  select * into v from public.conta_recibo_control where company_id = emp and party_id = (p || '1')::uuid and mes = '2026-12';
  select x into l from jsonb_array_elements(v.lineas) x where x->>'id' = 'PM19B11';
  if v.estado <> 'devuelto' or v.cobrado_cent <> 6050 or v.arrastrado_cent <> 6050 or v.recargo_cent <> 200 or l->>'clase' <> 'devuelto' or l ? 'pagado_el' then
    raise exception 'PRUEBA A19b · 1: el cobro de diciembre ha pagado la de noviembre: %', to_jsonb(v); end if;
  select * into v from public.conta_recibo_control where company_id = emp and party_id = (p || '1')::uuid and mes = '2027-01';
  if v.estado <> 'devuelto' or v.arrastrado_cent <> 6050 or v.recargo_cent <> 200 then raise exception 'PRUEBA A19b · 1: en enero ha desaparecido: %', to_jsonb(v); end if;
  -- 2: pagada por el banco el 10/12, en diciembre; en enero ya no se arrastra y su recibo de antes queda anulado y sin cifras.
  select * into v from public.conta_recibo_control where company_id = emp and party_id = (p || '2')::uuid and mes = '2026-12';
  select x into l from jsonb_array_elements(v.lineas) x where x->>'id' = 'PM19B21';
  if v.arrastrado_cent <> 0 or l->>'clase' <> 'pagado' or l->>'pagado_el' <> '2026-12-10' or l->>'pagado_via' <> 'transferencia' then
    raise exception 'PRUEBA A19b · 2: la pagada por el banco: %', to_jsonb(v); end if;
  select * into v from public.conta_recibo_control where company_id = emp and party_id = (p || '2')::uuid and mes = '2027-01';
  if v.estado <> 'anulado' or v.arrastrado_cent <> 0 or v.recargo_cent <> 0 or jsonb_array_length(v.lineas) <> 0
     or not exists (select 1 from public.conta_recibo_control_evento e where e.recibo_id = v.id and e.de = 'devuelto' and e.a = 'anulado'
                     and e.texto = 'Pasa de Devuelto a Anulado: ya no tiene ninguna cuota este mes. Tenía 36,30 € arrastrados, 2,00 € de recargo, 1 línea.') then
    raise exception 'PRUEBA A19b · 2/6: el que pasa a anulado no se queda en cero: %', to_jsonb(v); end if;
  -- 3: pagada por un cargo nuevo de GoCardless el 15/12.
  select * into v from public.conta_recibo_control where company_id = emp and party_id = (p || '3')::uuid and mes = '2026-12';
  select x into l from jsonb_array_elements(v.lineas) x where x->>'id' = 'PM19B31';
  if v.arrastrado_cent <> 0 or l->>'clase' <> 'pagado' or l->>'pagado_el' <> '2026-12-15' or l->>'pagado_via' <> 'gocardless' then
    raise exception 'PRUEBA A19b · 3: la pagada por un cargo nuevo: %', to_jsonb(v); end if;
  -- 4: duda → las dos se siguen debiendo.
  select * into v from public.conta_recibo_control where company_id = emp and party_id = (p || '4')::uuid and mes = '2026-12';
  if v.estado <> 'devuelto' or v.arrastrado_cent <> 4840 or v.recargo_cent <> 400 then raise exception 'PRUEBA A19b · 4: la duda ha pagado algo: %', to_jsonb(v); end if;
  -- 5: reintentada y cobrada: noviembre cobrado y nada arrastrado.
  select * into v from public.conta_recibo_control where company_id = emp and party_id = (p || '5')::uuid and mes = '2026-11';
  if v.estado <> 'cobrado' then raise exception 'PRUEBA A19b · 5: el reintento cobrado: %', to_jsonb(v); end if;
  if exists (select 1 from public.conta_recibo_control where company_id = emp and party_id = (p || '5')::uuid and mes >= '2026-12') then
    raise exception 'PRUEBA A19b · 5: el reintento cobrado se arrastra'; end if;
  -- 6: el anulado de antes con cifras, en cero, con su motivo y su historial.
  select * into v from public.conta_recibo_control where company_id = emp and party_id = (p || '6')::uuid and mes = '2027-01';
  if v.estado <> 'anulado' or v.previsto_cent + v.mandado_cent + v.cobrado_cent + v.devuelto_cent + v.arrastrado_cent + v.recargo_cent <> 0
     or jsonb_array_length(v.lineas) <> 0 or v.anulado_motivo is null
     or not exists (select 1 from public.conta_recibo_control_evento e where e.recibo_id = v.id and e.de = 'anulado' and e.a = 'anulado'
                     and e.texto = 'Anulado: sus cifras dejan de contar. Tenía 12,10 € del mes, 60,50 € arrastrados, 2,00 € de recargo, 1 línea.') then
    raise exception 'PRUEBA A19b · 6: el anulado de antes: %', to_jsonb(v); end if;
  -- Ningún anulado con cifras en la empresa.
  if exists (select 1 from public.conta_recibo_control where company_id = emp and estado = 'anulado'
             and (previsto_cent + mandado_cent + cobrado_cent + devuelto_cent + coalesce(arrastrado_cent, 0) + coalesce(recargo_cent, 0) > 0 or jsonb_array_length(lineas) > 0)) then
    raise exception 'PRUEBA A19b · 6: queda un anulado con cifras'; end if;
end $$;

-- 6 · Igualar otra vez no cambia nada ni apunta nada
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; r jsonb; n0 int; n1 int;
begin
  select count(*) into n0 from public.conta_recibo_control_evento where company_id = emp;
  r := public.conta_recibos_control_igualar(emp, '2026-12');
  if (r->>'nuevos')::int <> 0 or (r->>'cambiados')::int <> 0 or (r->>'anulados')::int <> 0 then raise exception 'PRUEBA A19b · 6: igualar dos veces cambia diciembre: %', r; end if;
  r := public.conta_recibos_control_igualar(emp, '2027-01');
  if (r->>'nuevos')::int <> 0 or (r->>'cambiados')::int <> 0 or (r->>'anulados')::int <> 0 then raise exception 'PRUEBA A19b · 6: igualar dos veces cambia enero: %', r; end if;
  select count(*) into n1 from public.conta_recibo_control_evento where company_id = emp;
  if n1 <> n0 then raise exception 'PRUEBA A19b · 6: igualar dos veces apunta % en el historial', n1 - n0; end if;
end $$;

-- 7 · Impagados: el pago de cada cuota, del mismo sitio
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
do $$
declare j jsonb := public.conta_impagados('c0e20000-0000-4000-8000-0000000000e3', date '2026-12-31'); c jsonb;
begin
  select x into c from jsonb_array_elements(j->'cuotas') x where x->>'gc_id' = 'PM19B11';
  if c is null or c->>'pagado_por' is not null then raise exception 'PRUEBA A19b · 7: la 1 no sale sin pagar: %', c; end if;
  select x into c from jsonb_array_elements(j->'cuotas') x where x->>'gc_id' = 'PM19B21';
  if c is null or c->>'pagado_por' <> 'banco' or c->>'pagado_el' <> '2026-12-10' then raise exception 'PRUEBA A19b · 7: la 2 (banco): %', c; end if;
  select x into c from jsonb_array_elements(j->'cuotas') x where x->>'gc_id' = 'PM19B31';
  if c is null or c->>'pagado_por' <> 'gocardless' or c->>'pagado_el' <> '2026-12-15' then raise exception 'PRUEBA A19b · 7: la 3 (cargo nuevo): %', c; end if;
  if (select count(*) from jsonb_array_elements(j->'cuotas') x where x->>'gc_id' in ('PM19B41', 'PM19B42') and x->>'pagado_por' is null) <> 2 then
    raise exception 'PRUEBA A19b · 7: la duda no sale sin pagar: %', j->'cuotas'; end if;
  if exists (select 1 from jsonb_array_elements(j->'cuotas') x where x->>'gc_id' = 'PM19B51') then raise exception 'PRUEBA A19b · 7: el reintento cobrado sale'; end if;
end $$;
-- Y como usuario de la cuenta: lee sus impagados (con el pago de la 3), pero ni decide pagos ni iguala a mano.
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare j jsonb := public.conta_impagados('c0e20000-0000-4000-8000-0000000000e3', date '2026-12-31');
begin
  if not exists (select 1 from jsonb_array_elements(j->'cuotas') x where x->>'gc_id' = 'PM19B31' and x->>'pagado_por' = 'gocardless') then
    raise exception 'PRUEBA A19b · 7: el usuario no ve el pago de la 3: %', j->'cuotas'; end if;
  begin
    perform public._conta_cuota_devuelta_pagada('c0e20000-0000-4000-8000-0000000000e3', 'PM19B31');
    raise exception 'PRUEBA A19b · 7: un usuario llama a _conta_cuota_devuelta_pagada';
  exception when insufficient_privilege then null; end;
  begin
    perform public.conta_recibos_control_igualar('c0e20000-0000-4000-8000-0000000000e3', '2026-12');
    raise exception 'PRUEBA A19b · 7: un usuario iguala a mano';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);

-- 8 · La vuelta atrás (el fichero de verdad)
\i supabase/vuelta-atras/20261210T0533_a19b_cuota_devuelta.down.sql
do $$ begin
  if to_regprocedure('public._conta_cuota_devuelta_pagada(uuid,text)') is not null or to_regclass('public.conta_recibo_control_a19b_respaldo') is not null
     or to_regclass('public.conta_recibo_control_evento_a19b_respaldo') is not null
     or exists (select 1 from pg_proc where proname = '_conta_recibo_lo_que_tenia')
     or (select prosrc from pg_proc where oid = 'public.conta_recibos_control_igualar(uuid,text)'::regprocedure) not like '%p2.suscripcion_gc_id = b.suscripcion_gc_id%'
     or (select prosrc from pg_proc where oid = 'public.conta_impagados(uuid,date)'::regprocedure) not like '%ov_fecha%' then
    raise exception 'PRUEBA A19b · 8: la vuelta atrás deja algo';
  end if;
  if exists (select 1 from public.conta_recibo_control where party_id::text like 'c0f2a19b%' and mes >= '2026-12') then
    raise exception 'PRUEBA A19b · 8: la vuelta atrás deja recibos de diciembre en adelante que no estaban';
  end if;
end $$;

select 'PRUEBA A19b: todo en verde' as resultado;
rollback;
