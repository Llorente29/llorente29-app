-- supabase/staging/sql/20261214_fp2h_avisos_solos_prueba.sql
--
-- SOLO STAGING O LOCAL. Prueba del FP2h (20261214T2010_fp2h_avisos_solos). Todo en una transacción con ROLLBACK. Con una
-- cuenta, una empresa y un cliente inventados (T11), y el reloj de Madrid de hoy. Nombra lo nuevo:
-- public._conta_recobro_auto_motivo(uuid), public._conta_recobro_auto_pendientes(), public._conta_recobro_auto_empezar(uuid),
-- public._conta_recobro_referencia(uuid) y public._conta_recobro_auto_pasada_apuntar(uuid,integer,integer,jsonb).
-- Por sus CAMINOS:
--   1. Apagado (de serie): no sale, con su frase.
--   2. Encendido, aviso 1 de una persona ayer y 1 día entre avisos: toca el 2; empezar lo apunta «enviando» a nombre de
--      «Sumied · aviso automático», con lo que debe y la referencia «REC AAAA-MM/0001».
--   3. Apuntado como enviado hoy: ya no sale otro hoy.
--   4. «Dice que ha pagado» en el recibo: no sale. Pausa: no sale.
--   5. Un pago del cliente por el banco desde la víspera del primer aviso: no sale.
--   6. Sin el aviso 1, o con el 1 automático: no sale. Todos los avisos ya salidos: no sale (la suspensión, una persona).
--   7. Recibo pagado: no está en la lista.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA FP2h: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public._conta_recobro_auto_motivo(uuid)') is null then raise exception 'PRUEBA FP2h · 0: falta la 2010 delante.'; end if;
end $$;
set local statement_timeout = '120s';

do $$
declare
  a uuid := 'f2a00000-0000-4000-8000-000000000001'; e uuid := 'f2a00000-0000-4000-8000-000000000002'; s uuid; rec uuid;
  v_hoy date := (now() at time zone 'Europe/Madrid')::date; v_mes text := to_char((now() at time zone 'Europe/Madrid')::date, 'YYYY-MM');
  u uuid := gen_random_uuid(); m text; j jsonb; k int;
begin
  insert into public.accounts (id, name, slug) values (a, 'Cuenta de prueba FP2h', 'prueba-fp2h');
  insert into public.company (id, account_id, legal_name) values (e, a, 'Gestoría de Prueba FP2h');
  insert into public.party (account_id, name) values (a, 'Cliente de Ejemplo FP2h') returning id into s;
  insert into public.customer_fiscal (party_id, account_id, email) values (s, a, 'cliente@ejemplo.test');
  insert into public.conta_envio_gmail (company_id, account_id, estado, desde, desde_comprobado_at) values (e, a, 'conectada', 'cobros@ejemplo.test', now());
  insert into public.conta_recibo_control (account_id, company_id, party_id, mes, estado, devuelto_cent, recargo_cent, devuelto_el)
  values (a, e, s, v_mes, 'devuelto', 5000, 200, v_hoy - 5) returning id into rec;
  insert into public.conta_recobro_ajuste (company_id, account_id, cada_dias, avisos, reclamar_solo) values (e, a, 1, 3, true);
  insert into public.conta_recobro_aviso (account_id, company_id, recibo_id, n, de, para, estado, quien_id, quien_nombre, creado_at)
  values (a, e, rec, 1, 3, 'cliente@ejemplo.test', 'enviado', u, 'Persona de prueba', now() - interval '1 day');

  -- 1 · Apagado
  m := public._conta_recobro_auto_motivo(rec);
  if m is distinct from 'Los avisos automáticos están apagados en esta empresa.' then raise exception 'FP2h · 1: %', m; end if;
  select count(*) into k from public._conta_recobro_auto_pendientes() p where p.recibo_id = rec;
  if k <> 0 then raise exception 'FP2h · 1: apagado no debería estar en la lista'; end if;

  -- 2 · Encendido: toca el 2
  update public.conta_recobro_ajuste set avisos_solos = true where company_id = e;
  select p.motivo, p.n into m, k from public._conta_recobro_auto_pendientes() p where p.recibo_id = rec;
  if m is not null or k <> 2 then raise exception 'FP2h · 2: motivo % n %', m, k; end if;
  if public._conta_recobro_referencia(rec) is distinct from 'REC ' || v_mes || '/0001' then raise exception 'FP2h · 2: referencia %', public._conta_recobro_referencia(rec); end if;
  j := public._conta_recobro_auto_empezar(rec);
  if (j->>'n')::int <> 2 or (j->>'importe_cent')::int <> 5200 or j->>'para' <> 'cliente@ejemplo.test' or j->>'tabla' <> 'aviso' then raise exception 'FP2h · 2: %', j; end if;
  if not exists (select 1 from public.conta_recobro_aviso where id = (j->>'envio')::uuid and estado = 'enviando' and quien_id is null and quien_nombre = 'Sumied · aviso automático' and n = 2) then
    raise exception 'FP2h · 2: no quedó apuntado «enviando»';
  end if;
  m := public._conta_recobro_auto_motivo(rec);
  if m is distinct from 'Ya se está enviando un aviso de este recibo.' then raise exception 'FP2h · 2b: %', m; end if;

  -- 3 · Enviado hoy: no sale otro
  update public.conta_recobro_aviso set estado = 'enviado' where id = (j->>'envio')::uuid;
  m := public._conta_recobro_auto_motivo(rec);
  if m is distinct from 'Hoy ya salió un aviso de este recibo.' then raise exception 'FP2h · 3: %', m; end if;
  update public.conta_recobro_aviso set creado_at = now() - interval '1 day' where id = (j->>'envio')::uuid;
  m := public._conta_recobro_auto_motivo(rec);
  if m is not null then raise exception 'FP2h · 3b: debería tocar el 3 (%)', m; end if;

  -- 4 · Paradas
  insert into public.conta_recobro_parada (recibo_id, account_id, company_id, parada) values (rec, a, e, 'dice_que_ha_pagado');
  m := public._conta_recobro_auto_motivo(rec);
  if m not like 'El cliente dice que ha pagado%' then raise exception 'FP2h · 4: %', m; end if;
  update public.conta_recobro_parada set parada = 'pausado' where recibo_id = rec;
  m := public._conta_recobro_auto_motivo(rec);
  if m not like '%en pausa%' then raise exception 'FP2h · 4b: %', m; end if;
  delete from public.conta_recobro_parada where recibo_id = rec;
  begin
    perform public._conta_recobro_auto_empezar(rec);
  exception when others then raise exception 'FP2h · 4c: sin parada debería empezar (%)', sqlerrm;
  end;
  delete from public.conta_recobro_aviso where recibo_id = rec and n = 3;

  -- 5 · Pago por el banco
  if to_regclass('public.conta_banco_cobro') is not null then
    begin
      -- Sin el movimiento del banco (su clave ajena): solo donde se puede (superusuario); si no, se dice.
      set local session_replication_role = replica;
      insert into public.conta_banco_cobro (movement_id, account_id, company_id, fecha, importe, via, estado, party_id, porque, mes, motor)
      values (gen_random_uuid(), a, e, v_hoy, 52, 'transferencia', 'casado', s, 'prueba', date_trunc('month', v_hoy)::date, 'prueba');
      set local session_replication_role = origin;
      m := public._conta_recobro_auto_motivo(rec);
      if m not like 'Ha entrado un pago de este cliente por el banco%' then raise exception 'FP2h · 5: %', m; end if;
      delete from public.conta_banco_cobro where company_id = e;
    exception when foreign_key_violation or not_null_violation or check_violation or insufficient_privilege or cant_change_runtime_param then
      raise notice 'FP2h · 5: no se puede ensayar el pago por el banco en esta base (%): se dice y se sigue.', sqlerrm;
    end;
  end if;

  -- 6 · Sin persona en el 1, y todos salidos
  update public.conta_recobro_aviso set quien_id = null where recibo_id = rec and n = 1;
  m := public._conta_recobro_auto_motivo(rec);
  if m is distinct from 'El primer aviso no lo mandó una persona.' then raise exception 'FP2h · 6: %', m; end if;
  update public.conta_recobro_aviso set quien_id = u where recibo_id = rec and n = 1;
  insert into public.conta_recobro_aviso (account_id, company_id, recibo_id, n, de, para, estado, quien_nombre, creado_at)
  values (a, e, rec, 3, 3, 'cliente@ejemplo.test', 'enviado', 'Sumied · aviso automático', now() - interval '1 day');
  m := public._conta_recobro_auto_motivo(rec);
  if m not like 'Ya salieron todos los avisos%' then raise exception 'FP2h · 6b: %', m; end if;
  delete from public.conta_recobro_aviso where recibo_id = rec and n = 3;

  -- 7 · Pagado
  update public.conta_recibo_control set estado = 'pagado' where id = rec;
  select count(*) into k from public._conta_recobro_auto_pendientes() p where p.recibo_id = rec;
  if k <> 0 then raise exception 'FP2h · 7: pagado no debería estar en la lista'; end if;

  perform public._conta_recobro_auto_pasada_apuntar(e, 1, 0, '[]'::jsonb);
  raise notice 'PRUEBA FP2h: todo en verde.';
end $$;
rollback;
