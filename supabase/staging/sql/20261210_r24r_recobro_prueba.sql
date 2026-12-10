-- supabase/staging/sql/20261210_r24r_recobro_prueba.sql
--
-- SOLO STAGING. Prueba del R24r (20261210T0010_r24r_recobro), que el ensayo de staging pone delante en la misma sesión
-- (detrás de la 0733 del R24 · paso 1 y la 0500 de la A19). Todo en una transacción con ROLLBACK: staging no cambia. Aquí
-- no se manda nada: la tanda no tiene nada que mande.
--
-- En la gestoría de ejemplo del núcleo (semillas K02, K04 y K05), con un mes copiado de lo que pasa de verdad (inventado,
-- T11): las cuotas del 04/11 y del 04/12. Por sus caminos:
--   1. Igualar noviembre y diciembre (como la lectura de GoCardless). Cliente 1: la de noviembre devuelta y la de diciembre
--      cobrada (la misma suscripción): la A19 la arrastra como «pagado», y aquí sigue siendo impagado. Cliente 2: devuelta
--      y apuntada «pagado por otra vía». Cliente 3: diciembre sin cargo (cancelado). Cliente 4: devuelta, y un pago con
--      tarjeta asignado a su ficha después (cobro sin cuota). Una cuota devuelta sin ficha: aparte, y cuadra con GoCardless.
--   2. Lo que lee el motor (conta_impagados): las cuotas, una vez cada una, con su pago atado; los cobros sin cuota; lo sin
--      ficha; los ajustes de serie (3 y 3, «Reclamar solo» y «Actualizar Bitrix24» apagados); sin TPV; la cuenta para la
--      transferencia. Otra cuenta, nada.
--   3. Ajustes: fuera de rango, no; bien, sí. «Reclamar solo»: otra cuenta no lo cambia. «Actualizar Bitrix24» no se
--      puede encender. Nadie escribe a mano en las tablas.
--   4. Parar y seguir; incobrable (con su evento). La lista lo ve.
--   5. La vuelta atrás (el fichero de verdad).

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA R24r: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_recibos_control_igualar(uuid,text)') is null or to_regprocedure('public.conta_lista_del_mes(uuid,text)') is null then
    raise exception 'PRUEBA R24r · 0: faltan la 20261129T0733 y la 20261203T0500 delante.';
  end if;
  if to_regprocedure('public.conta_impagados(uuid,date)') is null then raise exception 'PRUEBA R24r · 0: falta la 20261210T0010 delante.'; end if;
end $$;
set local statement_timeout = '120s';

-- 0 · Preparar (inventado)
do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
begin
  insert into public.party (id, account_id, name) values
    ('c0f24e00-0000-4000-8000-0000000000a1', a, 'CLIENTE UNO R24R'), ('c0f24e00-0000-4000-8000-0000000000a2', a, 'CLIENTE DOS R24R'),
    ('c0f24e00-0000-4000-8000-0000000000a3', a, 'CLIENTE TRES R24R'), ('c0f24e00-0000-4000-8000-0000000000a4', a, 'CLIENTE CUATRO R24R');
  insert into public.customer_fiscal (party_id, account_id, email) values ('c0f24e00-0000-4000-8000-0000000000a1', a, 'uno@ejemplo.test')
  on conflict (party_id) do update set email = excluded.email;
  insert into public.conta_gc_mandato (company_id, gc_id, account_id, gc_cliente_id) values
    (emp, 'MD0R24R1', a, 'CU0R24R1'), (emp, 'MD0R24R2', a, 'CU0R24R2'), (emp, 'MD0R24R3', a, 'CU0R24R3'), (emp, 'MD0R24R4', a, 'CU0R24R4'), (emp, 'MD0R24R9', a, 'CU0R24R9');
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, gc_cliente_id) values
    (emp, 'c0f24e00-0000-4000-8000-0000000000a1', a, 'CU0R24R1'), (emp, 'c0f24e00-0000-4000-8000-0000000000a2', a, 'CU0R24R2'),
    (emp, 'c0f24e00-0000-4000-8000-0000000000a3', a, 'CU0R24R3'), (emp, 'c0f24e00-0000-4000-8000-0000000000a4', a, 'CU0R24R4');
  insert into public.conta_gc_cobro (company_id, gc_id, account_id, mandato_gc_id, suscripcion_gc_id, estado, fecha, importe, motivo_es) values
    (emp, 'PM0R24R11', a, 'MD0R24R1', 'SB0R24R1', 'failed', '2026-11-04', 60.50, 'Fondos insuficientes'),
    (emp, 'PM0R24R12', a, 'MD0R24R1', 'SB0R24R1', 'paid_out', '2026-12-04', 60.50, null),
    (emp, 'PM0R24R21', a, 'MD0R24R2', 'SB0R24R2', 'failed', '2026-11-04', 36.30, 'Fondos insuficientes'),
    (emp, 'PM0R24R31', a, 'MD0R24R3', 'SB0R24R3', 'paid_out', '2026-11-04', 48.40, null),
    (emp, 'PM0R24R32', a, 'MD0R24R3', 'SB0R24R3', 'cancelled', '2026-12-04', 48.40, 'El mandato se canceló'),
    (emp, 'PM0R24R41', a, 'MD0R24R4', 'SB0R24R4', 'failed', '2026-11-04', 24.20, 'Cuenta cerrada'),
    (emp, 'PM0R24R91', a, 'MD0R24R9', 'SB0R24R9', 'failed', '2026-12-04', 99.00, 'Fondos insuficientes');
  insert into public.conta_gc_cobro_otra_via (company_id, gc_id, account_id, via, fecha, nota, quien_name) values
    (emp, 'PM0R24R21', a, 'transferencia', '2026-11-19', 'Prueba R24r', 'Prueba');
  insert into public.conta_banco_cobro_tarjeta (company_id, pagado_en, importe, account_id, crm_id, etapa, party_id, estado, porque) values
    (emp, '2026-11-20 10:00:00+01', 24.20, a, 'CRM0R24R4', 'enlace_pago', 'c0f24e00-0000-4000-8000-0000000000a4', 'casado', 'Prueba R24r');
end $$;

-- 1 · Igualar (como el servicio)
do $$ declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; l jsonb; begin
  perform public.conta_recibos_control_igualar(emp, '2026-11');
  perform public.conta_recibos_control_igualar(emp, '2026-12');
  -- A19b (20261210T0533): la cuota de diciembre de la misma suscripción ya no paga la de noviembre del cliente 1: la lista del
  -- mes la arrastra a diciembre como devuelta (antes, como «pagado»: lo que corrigió el A19b).
  select x into l from public.conta_recibo_control r, jsonb_array_elements(r.lineas) x
   where r.company_id = emp and r.party_id = 'c0f24e00-0000-4000-8000-0000000000a1' and r.mes = '2026-12' and x->>'id' = 'PM0R24R11';
  if l->>'clase' <> 'devuelto' then raise exception 'PRUEBA R24r · 1: la lista del mes debía arrastrarla como devuelta (A19b): %', l; end if;
end $$;

-- 2 · Lo que lee el motor, con la sesión de la cuenta
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$ declare d jsonb; c jsonb; begin
  d := public.conta_impagados('c0e20000-0000-4000-8000-0000000000e3', '2026-12-10');
  if (select count(*) from jsonb_array_elements(d->'cuotas') x where x->>'gc_id' like 'PM0R24R%') <> 4 then raise exception 'PRUEBA R24r · 2: cuatro cuotas, una vez cada una: %', d->'cuotas'; end if;
  select x into c from jsonb_array_elements(d->'cuotas') x where x->>'gc_id' = 'PM0R24R11';
  if c->>'pagado_por' is not null or c->>'estado_gc' <> 'failed' or (c->>'cent')::int <> 6050 or c->>'correo' <> 'uno@ejemplo.test' or c->>'mes' <> '2026-11'
     or c->>'recibo_id' is distinct from (select id::text from public.conta_recibo_control where party_id = 'c0f24e00-0000-4000-8000-0000000000a1' and mes = '2026-11') then
    raise exception 'PRUEBA R24r · 2: la cuota siguiente de la suscripción no paga la devuelta: %', c; end if;
  select x into c from jsonb_array_elements(d->'cuotas') x where x->>'gc_id' = 'PM0R24R21';
  if c->>'pagado_por' <> 'otra_via' or c->>'pagado_el' <> '2026-11-19' then raise exception 'PRUEBA R24r · 2: pagado por otra vía: %', c; end if;
  select x into c from jsonb_array_elements(d->'cuotas') x where x->>'gc_id' = 'PM0R24R32';
  if c->>'estado_gc' <> 'cancelled' or c->>'correo' is not null then raise exception 'PRUEBA R24r · 2: sin cargo: %', c; end if;
  if (select count(*) from jsonb_array_elements(d->'cobros_sin_cuota') x where x->>'party_id' = 'c0f24e00-0000-4000-8000-0000000000a4' and x->>'via' = 'tarjeta' and (x->>'cent')::int = 2420) <> 1 then
    raise exception 'PRUEBA R24r · 2: la tarjeta asignada a su ficha: %', d->'cobros_sin_cuota'; end if;
  if (d->'sin_ficha'->>'cuotas')::int < 1 or (d->'sin_ficha'->>'cent')::int < 9900 then raise exception 'PRUEBA R24r · 2: la devuelta sin ficha: %', d->'sin_ficha'; end if;
  if (d->'ajustes'->>'reclamar_solo')::boolean or (d->'ajustes'->>'actualizar_bitrix24')::boolean or (d->'ajustes'->>'cada_dias')::int <> 3 or (d->'ajustes'->>'avisos')::int <> 3 then
    raise exception 'PRUEBA R24r · 2: los ajustes de serie: %', d->'ajustes'; end if;
  if (d->>'tpv')::boolean then raise exception 'PRUEBA R24r · 2: sin TPV, dice que hay'; end if;
  if d->>'iban' is null then raise exception 'PRUEBA R24r · 2: la cuenta de banco de la empresa para la transferencia'; end if;
  if jsonb_array_length(d->'avisos') <> 0 then raise exception 'PRUEBA R24r · 2: hay avisos sin que nadie los mande'; end if;
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000dead","role":"authenticated"}', true);
do $$ begin
  begin perform public.conta_impagados('c0e20000-0000-4000-8000-0000000000e3', null); raise exception 'PRUEBA R24r · 2: otra cuenta lee';
  exception when no_data_found then null; end;
  begin perform public.conta_recobro_reclamar_solo('c0e20000-0000-4000-8000-0000000000e3', true, 'Otra'); raise exception 'PRUEBA R24r · 3: otra cuenta enciende';
  exception when no_data_found then null; end;
end $$;

-- 3 · Ajustes y los interruptores
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
do $$ declare r jsonb; begin
  begin perform public.conta_recobro_ajustes_guardar('c0e20000-0000-4000-8000-0000000000e3', 0, 3, 'Prueba'); raise exception 'PRUEBA R24r · 3: 0 días';
  exception when invalid_parameter_value then null; end;
  begin perform public.conta_recobro_ajustes_guardar('c0e20000-0000-4000-8000-0000000000e3', 3, 6, 'Prueba'); raise exception 'PRUEBA R24r · 3: 6 avisos';
  exception when invalid_parameter_value then null; end;
  r := public.conta_recobro_ajustes_guardar('c0e20000-0000-4000-8000-0000000000e3', 4, 2, 'Prueba');
  if r->>'frase' <> 'Guardado: 2 avisos, cada 4 días.' then raise exception 'PRUEBA R24r · 3: %', r; end if;
  r := public.conta_recobro_reclamar_solo('c0e20000-0000-4000-8000-0000000000e3', false, 'Prueba');
  if (r->>'reclamar_solo')::boolean then raise exception 'PRUEBA R24r · 3: apagar: %', r; end if;
  if (public.conta_impagados('c0e20000-0000-4000-8000-0000000000e3', '2026-12-10')->'ajustes'->>'cada_dias')::int <> 4 then raise exception 'PRUEBA R24r · 3: no lee los ajustes guardados'; end if;
  begin update public.conta_recobro_ajuste set reclamar_solo = true where company_id = 'c0e20000-0000-4000-8000-0000000000e3'; raise exception 'PRUEBA R24r · 3: un usuario cambia a mano';
  exception when insufficient_privilege then null; end;
  begin insert into public.conta_recobro_aviso (account_id, company_id, recibo_id, n, de, para, forma_pago, falta_tpv, devuelto_cent, recargo_cent)
    select 'c0e20000-0000-4000-8000-0000000000e0', 'c0e20000-0000-4000-8000-0000000000e3', id, 1, 3, 'x@ejemplo.test', 'transferencia', true, 6050, 200 from public.conta_recibo_control where company_id = 'c0e20000-0000-4000-8000-0000000000e3' limit 1;
    raise exception 'PRUEBA R24r · 3: un usuario escribe un aviso a mano';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
  begin update public.conta_recobro_ajuste set actualizar_bitrix24 = true where company_id = 'c0e20000-0000-4000-8000-0000000000e3'; raise exception 'PRUEBA R24r · 3: «Actualizar Bitrix24» se enciende';
  exception when check_violation then null; end;
end $$;

-- 4 · Parar, seguir e incobrable
set local role authenticated;
do $$ declare rec uuid; d jsonb; begin
  select id into rec from public.conta_recibo_control where party_id = 'c0f24e00-0000-4000-8000-0000000000a1' and mes = '2026-11';
  if public.conta_recobro_parar(rec, 'dice_que_ha_pagado', 'Prueba')->>'frase' not like 'Parado: el cliente dice que ha pagado%' then raise exception 'PRUEBA R24r · 4: parar'; end if;
  d := public.conta_impagados('c0e20000-0000-4000-8000-0000000000e3', '2026-12-10');
  if (select count(*) from jsonb_array_elements(d->'paradas') x where x->>'recibo_id' = rec::text and x->>'parada' = 'dice_que_ha_pagado') <> 1 then raise exception 'PRUEBA R24r · 4: la parada no se lee'; end if;
  perform public.conta_recobro_parar(rec, null, 'Prueba');
  if exists (select 1 from public.conta_recobro_parada where recibo_id = rec) then raise exception 'PRUEBA R24r · 4: seguir'; end if;
  perform public.conta_recobro_incobrable(rec, 'Prueba');
  d := public.conta_impagados('c0e20000-0000-4000-8000-0000000000e3', '2026-12-10');
  if (select count(*) from jsonb_array_elements(d->'recibos_cerrados') x where x->>'recibo_id' = rec::text and x->>'estado' = 'incobrable') <> 1 then raise exception 'PRUEBA R24r · 4: incobrable no se lee'; end if;
  if (select count(*) from public.conta_recibo_control_evento where recibo_id = rec and a = 'incobrable') <> 1 then raise exception 'PRUEBA R24r · 4: el evento del incobrable'; end if;
  begin perform public.conta_recobro_incobrable(rec, 'Prueba'); raise exception 'PRUEBA R24r · 4: dos veces incobrable';
  exception when invalid_parameter_value then null; end;
end $$;
reset role;

-- 5 · La vuelta atrás (el fichero de verdad)
\i supabase/vuelta-atras/20261210T0010_r24r_recobro.down.sql
do $$ begin
  if to_regprocedure('public.conta_impagados(uuid,date)') is not null or to_regclass('public.conta_recobro_ajuste') is not null
     or to_regclass('public.conta_recobro_aviso') is not null or to_regclass('public.conta_recobro_parada') is not null then
    raise exception 'PRUEBA R24r · 5: la vuelta atrás deja algo'; end if;
  if to_regprocedure('public.conta_recibos_control_igualar(uuid,text)') is null then raise exception 'PRUEBA R24r · 5: la vuelta atrás se lleva lo de antes'; end if;
end $$;

rollback;
