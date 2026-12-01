-- supabase/staging/sql/20261130_r24c_recobro_prueba.sql
--
-- SOLO STAGING. Prueba del R24 · paso 3 (20261130T2200_r24c_recobro), que el ensayo de staging pone delante en la misma
-- sesión (detrás de la 0733 del paso 1). Todo en una transacción con ROLLBACK: staging no cambia. NUNCA se manda nada ni se
-- genera un enlace de verdad: la base solo apunta; el envío lo hace el servidor y aquí no se llama.
--
-- En la gestoría de ejemplo del núcleo (semillas K02, K04 y K05). Todo inventado (T11); el comercio del TPV es el de
-- PRUEBAS que publica Redsys. Por sus caminos:
--   1. Recién aplicado: «Reclamar solo» apagado y sin TPV. La puerta dice que no (y por qué) y no apunta nada.
--   2. Ajustes: un encargado/administrador guarda días y avisos; fuera de rango o con una marca que no existe, no.
--      «Reclamar solo» solo lo cambia un administrador; otra cuenta, nada.
--   3. Encendido y con TPV, pero sin el Gmail de la empresa conectado y comprobado (el de las facturas, #889): no sale
--      nada y lo dice. Con él: sin correo en la ficha, no; con correo, el aviso 1 queda «enviando» con su enlace (lo devuelto
--      + 2,00 €). El resultado (solo el servidor) lo deja enviado y el recibo pasa a «reclamado», con su evento. Dos el
--      mismo día, no. Parado («Dice que ha pagado»), no; al seguir, sí (otro día).
--   4. El enlace: la página lo ve sin cuenta; el pedido no se repite y va por el total; el aviso del banco deja el enlace en
--      «el banco dice que ha pagado» y el recibo NO pasa a pagado; casar sin el dinero en el banco, nada; con el abono
--      «WEB<comercio> <ddmm>» de ese día y ese importe, pagado.
--   5. La referencia «WEB…» se lee del concepto del movimiento, sin copiarla: la tanda no toca conta_banco_cobro_tarjeta.
--   3b. La deuda real: un recibo devuelto ya pagado por transferencia (casada en el recibo) no se reclama, y la lista lo
--      dice; los otros cargos de GoCardless del mes no pagan lo devuelto.
--   6. Apagado otra vez: no sale nada. Incobrable: no salen más avisos.
--   7. La vuelta atrás (el fichero de verdad).

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA R24c: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regclass('public.conta_recibo_control') is null then raise exception 'PRUEBA R24c · 0: falta la 20261129T0733 delante.'; end if;
  if to_regprocedure('public.conta_recobro_aviso_empezar(uuid,boolean,text)') is null then raise exception 'PRUEBA R24c · 0: falta la 20261130T2200 delante.'; end if;
end $$;
set local statement_timeout = '120s';

-- 0 · Preparar (inventado): dos clientes con un recibo devuelto cada uno; uno con correo en su ficha y otro sin él.
do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
begin
  insert into public.party (id, account_id, name) values
    ('c0f24c00-0000-4000-8000-0000000000c1', a, 'CLIENTE UNO R24C'), ('c0f24c00-0000-4000-8000-0000000000c2', a, 'CLIENTE DOS R24C'),
    ('c0f24c00-0000-4000-8000-0000000000c3', a, 'CLIENTE TRES R24C');
  insert into public.customer_fiscal (party_id, account_id, email) values ('c0f24c00-0000-4000-8000-0000000000c1', a, 'uno@ejemplo.test'),
    ('c0f24c00-0000-4000-8000-0000000000c3', a, 'tres@ejemplo.test')
  on conflict (party_id) do update set email = excluded.email;
  insert into public.conta_recibo_control (id, account_id, company_id, party_id, mes, estado, devuelto_cent, devuelto_el, motivo_devuelto) values
    ('c0f24c00-0000-4000-8000-0000000000d1', a, emp, 'c0f24c00-0000-4000-8000-0000000000c1', '2026-11', 'devuelto', 4840, '2026-11-04', 'Fondos insuficientes'),
    ('c0f24c00-0000-4000-8000-0000000000d2', a, emp, 'c0f24c00-0000-4000-8000-0000000000c2', '2026-11', 'devuelto', 6050, '2026-11-04', 'Cuenta cerrada');
  -- El tercero: devuelto 72,60 € y pagado después por transferencia (74,60 €); además, otra cuota del mes por GoCardless.
  insert into public.conta_recibo_control (id, account_id, company_id, party_id, mes, estado, devuelto_cent, cobrado_cent, devuelto_el, motivo_devuelto, lineas) values
    ('c0f24c00-0000-4000-8000-0000000000d3', a, emp, 'c0f24c00-0000-4000-8000-0000000000c3', '2026-11', 'devuelto', 7260, 9880, '2026-11-04', 'Fondos insuficientes',
     '[{"id":"PMPRUEBA1","via":"gocardless","cent":7260,"clase":"devuelto","fecha":"2026-11-04"},
       {"id":"PMPRUEBA2","via":"gocardless","cent":2420,"clase":"cobrado","fecha":"2026-11-04"},
       {"id":"MOVPRUEBA","via":"transferencia","cent":7460,"clase":"cobrado","fecha":"2026-11-19"}]'::jsonb);
end $$;

-- 1 · Recién aplicado: apagado y sin TPV. La puerta dice que no y no apunta nada.
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$ declare d jsonb; begin
  d := public.conta_recobro_leer('c0e20000-0000-4000-8000-0000000000e3');
  if (d->'ajustes'->>'reclamar_solo')::boolean or (d->'ajustes'->>'cada_dias')::int <> 3 or (d->'ajustes'->>'avisos')::int <> 3 then raise exception 'PRUEBA R24c · 1: los ajustes de serie: %', d->'ajustes'; end if;
  if coalesce(d->>'falta_tpv', '') not like 'Falta el TPV de % en Ajustes › Cobros%' then raise exception 'PRUEBA R24c · 1: sin TPV no lo dice: %', d->>'falta_tpv'; end if;
  if (select count(*) from jsonb_array_elements(d->'recibos') x where x->>'cliente' like '%R24C') <> 3 then raise exception 'PRUEBA R24c · 1: los tres recibos devueltos'; end if;
  if coalesce(d->>'falta_gmail', '') not like 'Los avisos salen desde el Gmail de la empresa%' or d->>'gmail_desde' is not null then raise exception 'PRUEBA R24c · 1: sin Gmail no lo dice: %', d->>'falta_gmail'; end if;
  -- 3b · La deuda real en la lista: el tercero, pagado por otra vía (la cuota de GoCardless no cuenta); los otros dos, nada.
  if (select (x->>'otra_via_cent')::int from jsonb_array_elements(d->'recibos') x where x->>'id' = 'c0f24c00-0000-4000-8000-0000000000d3') <> 7260
     or (select x->>'otra_via' from jsonb_array_elements(d->'recibos') x where x->>'id' = 'c0f24c00-0000-4000-8000-0000000000d3') <> 'transferencia'
     or (select (x->>'otra_via_cent')::int from jsonb_array_elements(d->'recibos') x where x->>'id' = 'c0f24c00-0000-4000-8000-0000000000d1') <> 0 then
    raise exception 'PRUEBA R24c · 3b: lo pagado por otra vía: %', d->'recibos'; end if;
  begin
    perform public.conta_recobro_aviso_empezar('c0f24c00-0000-4000-8000-0000000000d1', false, 'Prueba');
    raise exception 'PRUEBA R24c · 1: apagado, sale';
  exception when invalid_parameter_value then
    if sqlerrm not like '«Reclamar solo» está apagado%' then raise exception 'PRUEBA R24c · 1: otro porqué: %', sqlerrm; end if;
  end;
end $$;
reset role;
do $$ begin
  if exists (select 1 from public.conta_recobro_aviso) or exists (select 1 from public.conta_recobro_enlace) then raise exception 'PRUEBA R24c · 1: apagado, apunta algo'; end if;
end $$;

-- 2 · Ajustes y el interruptor
set local role authenticated;
do $$ declare r jsonb; begin
  begin perform public.conta_recobro_ajustes_guardar('c0e20000-0000-4000-8000-0000000000e3', 0, 3, null, null, 'Prueba'); raise exception 'PRUEBA R24c · 2: 0 días';
  exception when invalid_parameter_value then null; end;
  begin perform public.conta_recobro_ajustes_guardar('c0e20000-0000-4000-8000-0000000000e3', 3, 3, null, 'Hola {nombre}: {enlace}', 'Prueba'); raise exception 'PRUEBA R24c · 2: marca mala';
  exception when invalid_parameter_value then null; end;
  begin perform public.conta_recobro_ajustes_guardar('c0e20000-0000-4000-8000-0000000000e3', 3, 3, null, 'Hola {cliente}', 'Prueba'); raise exception 'PRUEBA R24c · 2: sin enlace';
  exception when invalid_parameter_value then null; end;
  r := public.conta_recobro_ajustes_guardar('c0e20000-0000-4000-8000-0000000000e3', 3, 3, 'Recibo de {mes}', 'Hola, {cliente}. Paga aquí: {enlace}. {empresa}', 'Prueba');
  if r->>'frase' <> 'Guardado: 3 avisos, cada 3 días.' then raise exception 'PRUEBA R24c · 2: %', r; end if;
  r := public.conta_recobro_reclamar_solo('c0e20000-0000-4000-8000-0000000000e3', true, 'Prueba');
  if not (r->>'reclamar_solo')::boolean then raise exception 'PRUEBA R24c · 2: encender: %', r; end if;
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000dead","role":"authenticated"}', true);
do $$ begin
  begin perform public.conta_recobro_reclamar_solo('c0e20000-0000-4000-8000-0000000000e3', false, 'Otra'); raise exception 'PRUEBA R24c · 2: otra cuenta apaga';
  exception when no_data_found then null; end;
  begin perform public.conta_recobro_leer('c0e20000-0000-4000-8000-0000000000e3'); raise exception 'PRUEBA R24c · 2: otra cuenta lee';
  exception when no_data_found then null; end;
  if exists (select 1 from public.conta_recobro_ajuste) then raise exception 'PRUEBA R24c · 2: otra cuenta ve los ajustes'; end if;
end $$;
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
do $$ begin
  begin insert into public.conta_recobro_aviso (account_id, company_id, recibo_id, n, de, para) values ('c0e20000-0000-4000-8000-0000000000e0', 'c0e20000-0000-4000-8000-0000000000e3', 'c0f24c00-0000-4000-8000-0000000000d1', 1, 3, 'x@ejemplo.test');
    raise exception 'PRUEBA R24c · 2: un usuario escribe un aviso a mano';
  exception when insufficient_privilege then null; end;
  begin perform public.conta_recobro_aviso_resultado(gen_random_uuid(), true, null, null, null, null); raise exception 'PRUEBA R24c · 2: un usuario apunta un resultado';
  exception when insufficient_privilege then null; end;
end $$;
-- Encendido pero sin TPV: tampoco sale.
do $$ begin
  begin perform public.conta_recobro_aviso_empezar('c0f24c00-0000-4000-8000-0000000000d1', false, 'Prueba'); raise exception 'PRUEBA R24c · 2: sin TPV, sale';
  exception when invalid_parameter_value then
    if sqlerrm not like 'Falta el TPV de % en Ajustes › Cobros%' then raise exception 'PRUEBA R24c · 2: otro porqué: %', sqlerrm; end if;
  end;
end $$;
reset role;

-- 3 · Con TPV (el comercio de PRUEBAS de Redsys; la clave no hace falta para la puerta): el aviso 1
insert into public.conta_cobro_redsys (company_id, account_id, comercio, terminal, clave_ref, en_enlace, modo, cobra)
values ('c0e20000-0000-4000-8000-0000000000e3', 'c0e20000-0000-4000-8000-0000000000e0', '999008881', '1', gen_random_uuid(), true, 'prueba', true)
on conflict (company_id) do update set comercio = excluded.comercio, clave_ref = excluded.clave_ref, en_enlace = true, cobra = true;
-- Con TPV pero sin el Gmail de la empresa: no sale; conectado sin la dirección comprobada, tampoco.
set local role authenticated;
do $$ begin
  begin perform public.conta_recobro_aviso_empezar('c0f24c00-0000-4000-8000-0000000000d1', false, 'Prueba'); raise exception 'PRUEBA R24c · 3: sin Gmail, sale';
  exception when invalid_parameter_value then
    if sqlerrm not like 'Los avisos salen desde el Gmail de la empresa%' then raise exception 'PRUEBA R24c · 3: otro porqué: %', sqlerrm; end if;
  end;
end $$;
reset role;
insert into public.conta_envio_gmail (company_id, account_id, estado, desde) values ('c0e20000-0000-4000-8000-0000000000e3', 'c0e20000-0000-4000-8000-0000000000e0', 'conectada', 'cobros@ejemplo.test')
on conflict (company_id) do update set estado = 'conectada', desde = excluded.desde, desde_comprobado_at = null;
set local role authenticated;
do $$ begin
  begin perform public.conta_recobro_aviso_empezar('c0f24c00-0000-4000-8000-0000000000d1', false, 'Prueba'); raise exception 'PRUEBA R24c · 3: sin comprobar, sale';
  exception when invalid_parameter_value then
    if sqlerrm not like 'Falta comprobar desde qué dirección%' then raise exception 'PRUEBA R24c · 3: otro porqué: %', sqlerrm; end if;
  end;
end $$;
reset role;
update public.conta_envio_gmail set desde_comprobado_at = now(), desde_comprobado_por = 'Prueba' where company_id = 'c0e20000-0000-4000-8000-0000000000e3';
set local role authenticated;
do $$ declare e jsonb; begin
  -- 3b · Pagado por otra vía: no se le reclama, ni con todo encendido.
  begin perform public.conta_recobro_aviso_empezar('c0f24c00-0000-4000-8000-0000000000d3', false, 'Prueba'); raise exception 'PRUEBA R24c · 3b: pagado por transferencia, sale';
  exception when invalid_parameter_value then
    if sqlerrm not like 'CLIENTE TRES R24C ya lo ha pagado por otra vía%' then raise exception 'PRUEBA R24c · 3b: otro porqué: %', sqlerrm; end if;
  end;
  begin perform public.conta_recobro_aviso_empezar('c0f24c00-0000-4000-8000-0000000000d2', false, 'Prueba'); raise exception 'PRUEBA R24c · 3: sin correo, sale';
  exception when invalid_parameter_value then
    if sqlerrm not like 'Falta el correo de CLIENTE DOS R24C%' then raise exception 'PRUEBA R24c · 3: otro porqué: %', sqlerrm; end if;
  end;
  e := public.conta_recobro_aviso_empezar('c0f24c00-0000-4000-8000-0000000000d1', false, 'Prueba');
  if e->>'para' <> 'uno@ejemplo.test' or (e->>'n')::int <> 1 or (e->>'de')::int <> 3 or (e->>'total_cent')::int <> 5040 or (e->>'recargo_cent')::int <> 200
     or e->>'token' !~ '^[0-9a-f]{64}$' or e->>'cuerpo' not like '%{enlace}%' or e->>'gmail_desde' <> 'cobros@ejemplo.test' then raise exception 'PRUEBA R24c · 3: lo empezado: %', e; end if;
  begin perform public.conta_recobro_aviso_empezar('c0f24c00-0000-4000-8000-0000000000d1', false, 'Prueba'); raise exception 'PRUEBA R24c · 3: dos a la vez';
  exception when invalid_parameter_value then null; end;
  perform set_config('r24c.aviso', e->>'aviso', true);
  perform set_config('r24c.token', e->>'token', true);
end $$;
reset role;
do $$ declare v public.conta_recibo_control; begin
  perform public.conta_recobro_aviso_resultado(current_setting('r24c.aviso')::uuid, true, 'prueba-1', null, 'Prueba <x@ejemplo.test>', 'Recibo de noviembre');
  select * into v from public.conta_recibo_control where id = 'c0f24c00-0000-4000-8000-0000000000d1';
  if v.estado <> 'reclamado' then raise exception 'PRUEBA R24c · 3: no pasa a reclamado: %', v.estado; end if;
  if not exists (select 1 from public.conta_recibo_control_evento where recibo_id = v.id and de = 'devuelto' and a = 'reclamado' and texto like 'Aviso 1 de 3 enviado a uno@ejemplo.test%Prueba%') then
    raise exception 'PRUEBA R24c · 3: sin su evento'; end if;
  if (public.conta_recobro_aviso_resultado(current_setting('r24c.aviso')::uuid, false, null, 'otra vez', null, null)->>'hecho')::boolean then raise exception 'PRUEBA R24c · 3: se resuelve dos veces'; end if;
end $$;
set local role authenticated;
do $$ begin
  begin perform public.conta_recobro_aviso_empezar('c0f24c00-0000-4000-8000-0000000000d1', true, 'Prueba'); raise exception 'PRUEBA R24c · 3: dos el mismo día';
  exception when invalid_parameter_value then
    if sqlerrm not like '%nunca dos el mismo día%' then raise exception 'PRUEBA R24c · 3: otro porqué: %', sqlerrm; end if;
  end;
end $$;
reset role;
-- Otro día (se mueve el primero dos días atrás): parado, no; al seguir, sí, y es el aviso 2 con el MISMO enlace.
update public.conta_recobro_aviso set creado_at = creado_at - interval '3 days' where id = current_setting('r24c.aviso')::uuid;
set local role authenticated;
do $$ declare e jsonb; begin
  perform public.conta_recobro_parar('c0f24c00-0000-4000-8000-0000000000d1', 'dice_que_ha_pagado', 'Prueba');
  begin perform public.conta_recobro_aviso_empezar('c0f24c00-0000-4000-8000-0000000000d1', true, 'Prueba'); raise exception 'PRUEBA R24c · 3: parado, sale';
  exception when invalid_parameter_value then null; end;
  perform public.conta_recobro_parar('c0f24c00-0000-4000-8000-0000000000d1', null, 'Prueba');
  e := public.conta_recobro_aviso_empezar('c0f24c00-0000-4000-8000-0000000000d1', true, 'Prueba');
  if (e->>'n')::int <> 2 or e->>'token' <> current_setting('r24c.token') then raise exception 'PRUEBA R24c · 3: el aviso 2: %', e; end if;
  perform set_config('r24c.aviso2', e->>'aviso', true);
end $$;
reset role;
select public.conta_recobro_aviso_resultado(current_setting('r24c.aviso2')::uuid, false, null, 'el servicio de correo lo ha rechazado (prueba)', null, null);

-- 4 · El enlace: la página, el pedido, el aviso del banco y casar con el dinero
set local role anon;
do $$ declare v jsonb; begin
  v := public.conta_recobro_enlace_ver(current_setting('r24c.token'));
  if v->>'estado' <> 'abierto' or (v->>'total')::numeric <> 50.40 or (v->>'recargo')::numeric <> 2.00 or v->>'mes' <> '2026-11' then raise exception 'PRUEBA R24c · 4: la página: %', v; end if;
  if public.conta_recobro_enlace_ver(repeat('0', 64))->>'estado' <> 'no_existe' then raise exception 'PRUEBA R24c · 4: un token que no existe'; end if;
  begin perform public.conta_recobro_enlace_pedido(current_setting('r24c.token'), 5040); raise exception 'PRUEBA R24c · 4: anon pide pedido';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ declare p1 text; p2 text; r jsonb; v public.conta_recibo_control; t jsonb; mv uuid; ta public.treasury_account; st uuid; begin
  begin perform public.conta_recobro_enlace_pedido(current_setting('r24c.token'), 4840); raise exception 'PRUEBA R24c · 4: pedido por otro importe';
  exception when invalid_parameter_value then null; end;
  p1 := public.conta_recobro_enlace_pedido(current_setting('r24c.token'), 5040);
  p2 := public.conta_recobro_enlace_pedido(current_setting('r24c.token'), 5040);
  if p1 = p2 or p1 !~ '^[0-9]{12}$' then raise exception 'PRUEBA R24c · 4: los pedidos: % %', p1, p2; end if;
  t := public.conta_recobro_redsys_aviso_datos(p2);
  if t->>'comercio' <> '999008881' then raise exception 'PRUEBA R24c · 4: los datos del aviso: %', t; end if;
  if (public.conta_recobro_banco_dice(p2, '111111111', 50.40)->>'hecho')::boolean then raise exception 'PRUEBA R24c · 4: otro comercio cobra'; end if;
  r := public.conta_recobro_banco_dice(p2, '999008881', 50.40);
  if not (r->>'hecho')::boolean then raise exception 'PRUEBA R24c · 4: el banco dice: %', r; end if;
  select * into v from public.conta_recibo_control where id = 'c0f24c00-0000-4000-8000-0000000000d1';
  if v.estado <> 'reclamado' then raise exception 'PRUEBA R24c · 4: pasa a % sin ver el dinero', v.estado; end if;
  if public.conta_recobro_enlace_ver(current_setting('r24c.token'))->>'estado' <> 'pagado' then raise exception 'PRUEBA R24c · 4: la página no dice pagado'; end if;
  -- Casar sin abono en el banco: nada.
  if (public.conta_recobro_casar('c0e20000-0000-4000-8000-0000000000e3')->>'casados')::int <> 0 then raise exception 'PRUEBA R24c · 4: casa sin dinero'; end if;
  -- El abono del TPV de ese día en el banco, con su referencia, y el pago con tarjeta.
  select * into ta from public.treasury_account where company_id = 'c0e20000-0000-4000-8000-0000000000e3' and kind = 'bank' order by created_at limit 1;
  if ta.id is null then raise exception 'PRUEBA R24c · 4: la gestoría de ejemplo no tiene banco'; end if;
  insert into public.bank_statement (account_id, company_id, treasury_account_id, source, format, file_name, period_from, period_to, movements_count, new_count, repeated_count, continuity, balanced, unchecked_reason)
  values (ta.account_id, ta.company_id, ta.id, 'fichero', 'csv:prueba', 'prueba-r24c.csv', current_date, current_date, 1, 1, 0, 'sin_saldo', null, 'Prueba R24c: sin saldos') returning id into st;
  insert into public.bank_movement (account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, bank_concept, clean_concept, fingerprint, soft_fingerprint)
  values (ta.account_id, ta.company_id, ta.id, st, current_date + 1, current_date + 1, 50.40, 'WEB999008881 ' || to_char(now() at time zone 'Europe/Madrid', 'DDMM'), 'WEB999008881', 'prueba-r24c-web', 'prueba-r24c-web')
  returning id into mv;
  insert into public.conta_banco_cobro (movement_id, account_id, company_id, fecha, importe, via, estado, porque, mes, motor)
  values (mv, ta.account_id, ta.company_id, current_date + 1, 50.40, 'tarjeta', 'tarjeta', 'Prueba R24c', date_trunc('month', current_date)::date, 'prueba');
  insert into public.conta_banco_cobro_tarjeta (company_id, pagado_en, importe, account_id, movement_id, estado, porque)
  values (ta.company_id, now(), 50.40, ta.account_id, mv, 'sin_negociacion', 'Prueba R24c');
  -- 5 · La referencia, con la misma frase que la migración.
  -- (Se lee del concepto del movimiento, sin copiarla: la tanda no toca conta_banco_cobro_tarjeta.)
  if public._conta_recobro_referencia((select bank_concept from public.bank_movement where id = mv)) <> 'WEB999008881 ' || to_char(now() at time zone 'Europe/Madrid', 'DDMM')
     or public._conta_recobro_referencia('TRANSFERENCIA DE CLIENTE') is not null then
    raise exception 'PRUEBA R24c · 5: la referencia: %', public._conta_recobro_referencia((select bank_concept from public.bank_movement where id = mv)); end if;
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_banco_cobro_tarjeta' and column_name = 'referencia') then
    raise exception 'PRUEBA R24c · 5: la tanda ha tocado conta_banco_cobro_tarjeta'; end if;
  r := public.conta_recobro_casar('c0e20000-0000-4000-8000-0000000000e3');
  select * into v from public.conta_recibo_control where id = 'c0f24c00-0000-4000-8000-0000000000d1';
  if (r->>'casados')::int <> 1 or v.estado <> 'pagado' then raise exception 'PRUEBA R24c · 4: con el dinero: % %', r, v.estado; end if;
  if (public.conta_recobro_casar('c0e20000-0000-4000-8000-0000000000e3')->>'casados')::int <> 0 then raise exception 'PRUEBA R24c · 4: casa dos veces'; end if;
end $$;

-- 6 · Apagado otra vez: no sale nada. Incobrable: no salen más avisos.
set local role authenticated;
do $$ begin
  perform public.conta_recobro_reclamar_solo('c0e20000-0000-4000-8000-0000000000e3', false, 'Prueba');
  begin perform public.conta_recobro_aviso_empezar('c0f24c00-0000-4000-8000-0000000000d2', false, 'Prueba'); raise exception 'PRUEBA R24c · 6: apagado, sale';
  exception when invalid_parameter_value then null; end;
  perform public.conta_recobro_incobrable('c0f24c00-0000-4000-8000-0000000000d2', 'Prueba');
  perform public.conta_recobro_reclamar_solo('c0e20000-0000-4000-8000-0000000000e3', true, 'Prueba');
  begin perform public.conta_recobro_aviso_empezar('c0f24c00-0000-4000-8000-0000000000d2', false, 'Prueba'); raise exception 'PRUEBA R24c · 6: incobrable, sale';
  exception when invalid_parameter_value then null; end;
end $$;
reset role;

-- 7 · La vuelta atrás
\i supabase/vuelta-atras/20261130T2200_r24c_recobro.down.sql
do $$ begin
  if to_regclass('public.conta_recobro_aviso') is not null or to_regclass('public.conta_recobro_enlace') is not null or to_regclass('public.conta_recobro_ajuste') is not null
     or to_regprocedure('public.conta_recobro_aviso_empezar(uuid,boolean,text)') is not null
     or to_regprocedure('public._conta_recobro_referencia(text)') is not null then
    raise exception 'PRUEBA R24c · 7: la vuelta atrás deja algo';
  end if;
  if to_regclass('public.conta_recibo_control') is null then raise exception 'PRUEBA R24c · 7: la vuelta atrás se lleva lo del paso 1'; end if;
end $$;

select 'PRUEBA R24c: todo en verde' as resultado;
rollback;
