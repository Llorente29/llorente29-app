-- supabase/staging/sql/20261222_rs3_semaforo_suspension_prueba.sql
--
-- SOLO STAGING. Prueba de RS3 (20261222T1910_rs3_semaforo_suspension), cuenta A de pruebas, clientes inventados (T11), ROLLBACK.
--   1. La 1910, dos veces. Apagado: la suspensión se apunta como siempre aunque haya cosas en rojo, y «sin recorrido» va vacío.
--   2. Encendido y todo limpio: cero rojos, se apunta. Sin recorrido: el devuelto sin aviso ni gestión sale.
--   3. Cada cosa en camino se pone en rojo (banco, enlace, cargo, promesa/duda, avisos) y la suspensión se frena; con motivo, pasa.
--   4. La vuelta atrás y otra vez la 1910.
-- sin usuario: prueba las funciones internas (de servicio) y la negativa de encender sin sesión; las de pantalla no cambian de dueño.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA RS3: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';
set local lock_timeout = '120s';

\i supabase/migrations/20261222T1910_rs3_semaforo_suspension.sql
\i supabase/migrations/20261222T1910_rs3_semaforo_suspension.sql

create temp table _g (clave text primary key, v text) on commit drop;

-- Un cliente con un devuelto y sus dos avisos enviados (con suspensión el día 18 quedan 2 antes).
do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_e uuid; v_p uuid := gen_random_uuid(); v_c uuid; v_t uuid;
  v_hoy date := (now() at time zone 'Europe/Madrid')::date; s jsonb;
begin
  select c.id into v_e from public.company c where c.account_id = v_acc order by c.created_at limit 1;
  if v_e is null then raise exception 'PRUEBA RS3: la cuenta A no tiene empresa.'; end if;
  insert into public.party (id, account_id, name) values (v_p, v_acc, 'Cliente Inventado Semáforo');
  insert into public.conta_recobro_ajuste (company_id, account_id, avisos, cada_dias, suspension_dia, semaforo_suspension)
  values (v_e, v_acc, 3, 3, 18, false)
  on conflict (company_id) do update set avisos = 3, cada_dias = 3, suspension_dia = 18, semaforo_suspension = false;
  insert into public.conta_recibo_control (account_id, company_id, party_id, mes, estado, devuelto_cent, devuelto_el, lineas)
  values (v_acc, v_e, v_p, '2027-01', 'devuelto', 5300, v_hoy - 10,
    jsonb_build_array(jsonb_build_object('via', 'gocardless', 'id', 'PM0000RS31', 'clase', 'devuelto', 'cent', 5300, 'causa', 'insufficient_funds')))
  returning id into v_c;
  insert into _g values ('empresa', v_e::text), ('recibo', v_c::text), ('cliente', v_p::text);

  -- 1 · Apagado: se apunta aunque falten avisos (el semáforo no mira), y «sin recorrido» vacío.
  insert into public.conta_recobro_suspension (account_id, company_id, recibo_id, para) values (v_acc, v_e, v_c, 'x@ejemplo.invalid');
  delete from public.conta_recobro_suspension where recibo_id = v_c;

  -- 2 · Encendido: sin los dos avisos está en rojo.
  update public.conta_recobro_ajuste set semaforo_suspension = true where company_id = v_e;
  update public.conta_cobro_gocardless set ultima_lectura_at = now(), banco_cruzado_at = now() where company_id = v_e;
  s := public._conta_recobro_semaforo(v_c);
  if (s->>'rojos')::int <> 1 or (select k->>'ok' from jsonb_array_elements(s->'revisado') k where k->>'clave' = 'avisos') <> 'false' then
    raise exception 'RS3 · 2: sin avisos debe salir solo «avisos» en rojo: %', s;
  end if;
  insert into public.conta_recobro_aviso (account_id, company_id, recibo_id, n, de, para, estado)
  values (v_acc, v_e, v_c, 1, 3, 'x@ejemplo.invalid', 'enviado'), (v_acc, v_e, v_c, 2, 3, 'x@ejemplo.invalid', 'enviado');
  s := public._conta_recobro_semaforo(v_c);
  if (s->>'rojos')::int <> 0 then raise exception 'RS3 · 2: con los avisos salidos debe quedar en verde: %', s; end if;
  insert into public.conta_recobro_suspension (account_id, company_id, recibo_id, para) values (v_acc, v_e, v_c, 'x@ejemplo.invalid');
  delete from public.conta_recobro_suspension where recibo_id = v_c;
end $$;

-- 3 · Cada cosa en camino.
do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_e uuid := (select v::uuid from _g where clave = 'empresa');
  v_c uuid := (select v::uuid from _g where clave = 'recibo'); v_p uuid := (select v::uuid from _g where clave = 'cliente');
  v_hoy date := (now() at time zone 'Europe/Madrid')::date; s jsonb; v_link uuid;
begin
  -- Cargo vuelto a pasar en camino.
  insert into public.conta_gc_cobro (company_id, gc_id, account_id, mandato_gc_id, suscripcion_gc_id, estado, fecha, importe, moneda, devuelto_el) values (v_e, 'PM0000RS31', v_acc, 'MD0000RS31', 'SB0000RS31', 'pending_submission', v_hoy + 2, 53, 'EUR', v_hoy - 8);
  s := public._conta_recobro_semaforo(v_c);
  if (s->>'rojos')::int <> 1 or s->'revisado' @> '[{"clave":"cargo","ok":false}]'::jsonb is not true then raise exception 'RS3 · 3 cargo: %', s; end if;
  begin
    insert into public.conta_recobro_suspension (account_id, company_id, recibo_id, para) values (v_acc, v_e, v_c, 'x@ejemplo.invalid');
    raise exception 'RS3 · 3: con rojo se apuntó la suspensión sin motivo.';
  exception when sqlstate '23514' then
    if sqlerrm not like 'No ha salido la suspensión%GoCardless%' then raise exception 'RS3 · 3: mensaje: %', sqlerrm; end if;
  end;
  -- Un motivo viejo, o escrito cuando el rojo era otro, no deja pasar; el de ahora pasa UNA vez.
  insert into public.conta_recobro_semaforo_motivo (account_id, company_id, recibo_id, motivo, rojos, creado_at)
  values (v_acc, v_e, v_c, 'Motivo inventado viejo', '[{"clave":"cargo"}]', now() - interval '2 hours'),
         (v_acc, v_e, v_c, 'Motivo inventado de otro rojo', '[{"clave":"queja"}]', now());
  begin
    insert into public.conta_recobro_suspension (account_id, company_id, recibo_id, para) values (v_acc, v_e, v_c, 'x@ejemplo.invalid');
    raise exception 'RS3 · 3: un motivo viejo o de otro rojo dejó pasar.';
  exception when sqlstate '23514' then null; end;
  insert into public.conta_recobro_semaforo_motivo (account_id, company_id, recibo_id, motivo, rojos) values (v_acc, v_e, v_c, 'Motivo inventado de ahora', '[{"clave":"cargo"}]');
  insert into public.conta_recobro_suspension (account_id, company_id, recibo_id, para) values (v_acc, v_e, v_c, 'x@ejemplo.invalid');
  delete from public.conta_recobro_suspension where recibo_id = v_c;
  begin
    insert into public.conta_recobro_suspension (account_id, company_id, recibo_id, para) values (v_acc, v_e, v_c, 'x@ejemplo.invalid');
    raise exception 'RS3 · 3: un motivo ya usado dejó pasar otra vez.';
  exception when sqlstate '23514' then null; end;
  delete from public.conta_recobro_suspension where recibo_id = v_c;
  delete from public.conta_recobro_semaforo_motivo where recibo_id = v_c;
  delete from public.conta_gc_cobro where company_id = v_e and gc_id = 'PM0000RS31';

  -- Pago empezado en el enlace.
  insert into public.conta_enlace_pago (account_id, company_id, token, recibo_id, importe_cent, sesion, abierto_at)
  values (v_acc, v_e, repeat('a', 64), v_c, 5300, 'cs_inventada', now()) returning id into v_link;
  s := public._conta_recobro_semaforo(v_c);
  if s->'revisado' @> '[{"clave":"enlace","ok":false}]'::jsonb is not true then raise exception 'RS3 · 3 enlace: %', s; end if;
  delete from public.conta_enlace_pago where id = v_link;

  -- «Dice que ha pagado» y pausa.
  insert into public.conta_recobro_parada (recibo_id, account_id, company_id, parada) values (v_c, v_acc, v_e, 'dice_que_ha_pagado');
  s := public._conta_recobro_semaforo(v_c);
  if s->'revisado' @> '[{"clave":"pagado","ok":false}]'::jsonb is not true then raise exception 'RS3 · 3 parada: %', s; end if;
  delete from public.conta_recobro_parada where recibo_id = v_c;

  -- Reclamado al banco.
  update public.conta_recibo_control set lineas = jsonb_build_array(jsonb_build_object('via', 'gocardless', 'id', 'PM0000RS31', 'clase', 'devuelto', 'cent', 5300, 'causa', 'authorisation_disputed')) where id = v_c;
  s := public._conta_recobro_semaforo(v_c);
  if s->'revisado' @> '[{"clave":"queja","ok":false}]'::jsonb is not true then raise exception 'RS3 · 3 reclamado: %', s; end if;
  update public.conta_recibo_control set lineas = '[]'::jsonb where id = v_c;

  -- Cargo suelto nuevo por lo que debe (cae en otro mes): en camino y cobrado. La cuota de la suscripción no cuenta.
  update public.conta_recibo_control set lineas = jsonb_build_array(jsonb_build_object('via', 'gocardless', 'id', 'PM0000RS31', 'clase', 'devuelto', 'cent', 5300, 'fecha', v_hoy - 10)) where id = v_c;
  insert into public.conta_gc_cobro (company_id, gc_id, account_id, mandato_gc_id, suscripcion_gc_id, estado, fecha, importe, moneda)
  values (v_e, 'PM0000RS31', v_acc, 'MD0000RS31', 'SB0000RS31', 'failed', v_hoy - 10, 53, 'EUR'),
         (v_e, 'PM0000RS32', v_acc, 'MD0000RS31', 'SB0000RS31', 'pending_submission', v_hoy + 20, 53, 'EUR');
  if (public._conta_recobro_semaforo(v_c)->>'rojos')::int <> 0 then raise exception 'RS3 · 3: la cuota normal en camino sale en rojo: %', public._conta_recobro_semaforo(v_c); end if;
  update public.conta_gc_cobro set suscripcion_gc_id = null where company_id = v_e and gc_id = 'PM0000RS32';
  s := public._conta_recobro_semaforo(v_c);
  if s->'revisado' @> '[{"clave":"cargo","ok":false}]'::jsonb is not true then raise exception 'RS3 · 3 suelto en camino: %', s; end if;
  update public.conta_gc_cobro set estado = 'paid_out' where company_id = v_e and gc_id = 'PM0000RS32';
  s := public._conta_recobro_semaforo(v_c);
  if s->'revisado' @> '[{"clave":"cargo","ok":false}]'::jsonb is not true then raise exception 'RS3 · 3 suelto cobrado: %', s; end if;
  delete from public.conta_gc_cobro where company_id = v_e and gc_id in ('PM0000RS31', 'PM0000RS32');

  -- Tarjeta suya (TPV) desde la devolución.
  insert into public.conta_banco_cobro_tarjeta (company_id, pagado_en, importe, account_id, crm_id, etapa, party_id, estado, porque)
  values (v_e, now() - interval '1 day', 55, v_acc, 'RS3-INV', 'enlace_pago', v_p, 'por_confirmar', 'inventado');
  s := public._conta_recobro_semaforo(v_c);
  if s->'revisado' @> '[{"clave":"banco","ok":false}]'::jsonb is not true then raise exception 'RS3 · 3 tarjeta: %', s; end if;
  delete from public.conta_banco_cobro_tarjeta where company_id = v_e and crm_id = 'RS3-INV';

  -- Parada vieja de un recibo ya pagado: no cuenta. GoCardless sin leer: sí.
  insert into public.conta_recibo_control (account_id, company_id, party_id, mes, estado) values (v_acc, v_e, v_p, '2026-11', 'pagado') returning id into v_link;
  insert into public.conta_recobro_parada (recibo_id, account_id, company_id, parada) values (v_link, v_acc, v_e, 'dice_que_ha_pagado');
  if (public._conta_recobro_semaforo(v_c)->>'rojos')::int <> 0 then raise exception 'RS3 · 3: la parada de un recibo pagado sale en rojo: %', public._conta_recobro_semaforo(v_c); end if;
  delete from public.conta_recibo_control where id = v_link;
  insert into public.conta_cobro_gocardless (company_id, account_id, entorno, ultima_lectura_at) values (v_e, v_acc, 'pruebas', now() - interval '5 days')
  on conflict (company_id) do update set ultima_lectura_at = now() - interval '5 days', banco_cruzado_at = null;
  s := public._conta_recobro_semaforo(v_c);
  if s->'revisado' @> '[{"clave":"lectura","ok":false}]'::jsonb is not true then raise exception 'RS3 · 3 lectura: %', s; end if;
  update public.conta_cobro_gocardless set ultima_lectura_at = now(), banco_cruzado_at = now() where company_id = v_e;
  if (public._conta_recobro_semaforo(v_c)->>'rojos')::int <> 0 then raise exception 'RS3 · 3: al limpiar no vuelve a verde: %', public._conta_recobro_semaforo(v_c); end if;
end $$;

-- 4 · Solo un administrador enciende (sin sesión, no).
do $$
declare v_e uuid := (select v::uuid from _g where clave = 'empresa');
begin
  begin perform public.conta_recobro_semaforo_ajuste(v_e, true, 'Prueba'); raise exception 'RS3 · 4: sin sesión de administrador encendió.';
  exception when sqlstate '42501' or sqlstate 'P0002' then null; end;
  begin perform public.conta_recobro_semaforo_saltar(gen_random_uuid(), 'motivo inventado'); raise exception 'RS3 · 4: saltó sin recibo.';
  exception when sqlstate '42501' or sqlstate 'P0002' then null; end;
end $$;

-- 5 · La vuelta atrás y otra vez la 1910.
\i supabase/vuelta-atras/20261222T1910_rs3_semaforo_suspension.down.sql
do $$ begin
  if to_regprocedure('public.conta_recobro_semaforo(uuid)') is not null or to_regclass('public.conta_recobro_semaforo_motivo') is not null
     or exists (select 1 from information_schema.columns where table_name = 'conta_recobro_ajuste' and column_name = 'semaforo_suspension') then
    raise exception 'RS3 · 5: la vuelta atrás dejó cosas.';
  end if;
end $$;
\i supabase/migrations/20261222T1910_rs3_semaforo_suspension.sql
rollback;
\echo PRUEBA RS3 EN VERDE
