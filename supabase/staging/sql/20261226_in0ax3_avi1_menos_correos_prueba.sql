-- supabase/staging/sql/20261226_in0ax3_avi1_menos_correos_prueba.sql
--
-- SOLO STAGING (y una base local). Prueba de AVI1 (20261226T0900_in0ax3_avi1_menos_correos). Todo con ROLLBACK. Datos INVENTADOS (T11).
-- Nombra lo que cambia: public.system_alert_queue_drain, public._aviso_poner_en_cola y public.conta_alta_bloque_revisar_cuadre.
--
--   a · un tipo en pausa no entra en la cola y queda en aviso_callado; el mismo tipo de otra cuenta sí entra
--   b · la cola no reintenta antes de 10 minutos; después sí da la respuesta por perdida
--   c · alta en bloque: un correo con lo que hay que hacer (1 para pasar a salida, 1 sin dar de alta); la de baja no cuenta
--   d · al día siguiente sin nada nuevo no sale correo
--   e · vuelta atrás

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA AVI1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if not exists (select 1 from public.accounts where id = 'd5ac0000-0000-4000-8000-0000000000a0') then
    raise exception 'PRUEBA AVI1: falta la asesoría de la semilla P01. Pasa la semilla antes.';
  end if;
end $$;

\i supabase/migrations/20261226T0900_in0ax3_avi1_menos_correos.sql

-- a ─────
insert into public.aviso_pausado (kind, account_id, motivo) values ('prueba_avi1', 'd5ac0000-0000-4000-8000-0000000000a0', 'prueba');
do $$ declare v bigint; begin
  v := public._aviso_poner_en_cola('prueba_avi1', 'PRUEBA AVI1 en pausa', 'm', null, 'd5ac0000-0000-4000-8000-0000000000a0', null, null, 'critico', 3);
  if v is not null then raise exception 'PRUEBA AVI1 · a: un tipo en pausa no debía entrar en la cola.'; end if;
  if not exists (select 1 from public.aviso_callado where kind = 'prueba_avi1' and motivo = 'en pausa') then raise exception 'PRUEBA AVI1 · a: no quedó apuntado.'; end if;
  v := public._aviso_poner_en_cola('prueba_avi1', 'PRUEBA AVI1 sin cuenta', 'm', null, null, null, null, 'critico', 3);
  if v is null then raise exception 'PRUEBA AVI1 · a: sin pausa debía entrar.'; end if;
end $$;

-- b ─────
delete from public.system_alert_queue;
insert into public.system_alert_queue (kind, subject, message, status, attempts, request_id, last_attempt_at)
values ('prueba_avi1', 'reciente', 'm', 'pending', 1, 999999901, now() - interval '5 minutes'),
       ('prueba_avi1', 'vieja', 'm', 'pending', 3, 999999902, now() - interval '11 minutes');
-- En una base local no hay pg_net: si no existe la tabla de respuestas, b se salta.
do $$ begin
  if to_regclass('net._http_response') is null then raise notice 'PRUEBA AVI1 · b: sin pg_net, se salta.'; return; end if;
  perform public.system_alert_queue_drain();
  if (select status || ':' || coalesce(request_id::text, '-') from public.system_alert_queue where subject = 'reciente') <> 'pending:999999901' then
    raise exception 'PRUEBA AVI1 · b: a los 5 minutos no debía reintentar.'; end if;
  if (select status from public.system_alert_queue where subject = 'vieja') <> 'failed' then
    raise exception 'PRUEBA AVI1 · b: a los 11 minutos y 3 intentos debía quedar fallida.'; end if;
end $$;
delete from public.system_alert_queue;

-- c ─────
do $$
declare v_d constant uuid := 'd5ac0000-0000-4000-8000-0000000000a0'; v_l uuid; v_c uuid; v_b uuid; v_i uuid; v_j uuid; v_r jsonb; v_s text; v_m text; v_n int;
begin
  delete from public.conta_alta_bloque_item where account_id = v_d;
  update public.conta_alta_bloque set estado = 'acabado' where account_id = v_d and estado <> 'anulado';
  insert into public.conta_alta_bloque (account_id, estado, n_items, ok_por, ok_por_nombre, ok_texto)
    values (v_d, 'acabado', 3, 'd5ac0000-0000-4000-8000-0000000000a1', 'PRUEBA AVI1', 'prueba') returning id into v_l;
  insert into public.company (account_id, legal_name, trade_name, tax_id) values (v_d, 'PRUEBA AVI1 activa', 'PRUEBA AVI1 activa', 'X0098001Z') returning id into v_c;
  insert into public.company (account_id, legal_name, trade_name, tax_id, is_active) values (v_d, 'PRUEBA AVI1 baja', 'PRUEBA AVI1 baja', 'X0098002Z', false) returning id into v_b;
  insert into public.conta_alta_bloque_item (lote_id, account_id, codigo, orden, regimen, leido_en, estado, company_id, cuadre_estado, cuadre_diferencias)
    values (v_l, v_d, '98001', 1, 'normal', now(), 'en_prueba', v_c, 'cuadra', 0) returning id into v_i;
  insert into public.conta_alta_bloque_item (lote_id, account_id, codigo, orden, regimen, leido_en, estado, company_id, cuadre_estado, cuadre_diferencias)
    values (v_l, v_d, '98002', 2, 'normal', now(), 'en_prueba', v_b, 'cuadra', 0) returning id into v_j;
  insert into public.conta_alta_bloque_item (lote_id, account_id, codigo, orden, regimen, leido_en, estado, causa)
    values (v_l, v_d, '98003', 3, 'normal', now(), 'saltado', 'territorio');
  insert into public.conta_erp10_salida_empresa (company_id, account_id, encendida, codigo_erp10, largo_subcuenta, desde, libro_sola, en_prueba_item)
    values (v_c, v_d, false, '98001', 8, '2026-01-01', false, v_i), (v_b, v_d, false, '98002', 8, '2026-01-01', false, v_j);

  v_r := public.conta_alta_bloque_revisar_cuadre('2026-12-27 06:10:00+00');
  select count(*), min(subject), min(message) into v_n, v_s, v_m from public.system_alert_queue where debounce_kind = 'alta_bloque_noche-' || v_d || '-2026-12-27';
  raise notice 'correo: % / %', v_s, v_m;
  if v_n <> 1 or v_s <> 'Alta de autónomos: 1 para pasar a salida real y 1 sin dar de alta' then raise exception 'PRUEBA AVI1 · c: % correos, «%».', v_n, v_s; end if;
  if v_m !~ '98001' or v_m !~ '98003 \(falta el territorio\)' or v_m ~ '98002|PRUEBA' then raise exception 'PRUEBA AVI1 · c: el texto no es el esperado: %', v_m; end if;
  if (select count(*) from public.conta_alta_bloque_item where account_id = v_d and avisado_en is not null) <> 2 then raise exception 'PRUEBA AVI1 · c: debían quedar 2 marcados.'; end if;

  -- d ─────
  delete from public.system_alert_queue;
  perform public.conta_alta_bloque_revisar_cuadre('2026-12-28 06:10:00+00');
  if exists (select 1 from public.system_alert_queue where kind = 'alta_bloque_noche') then raise exception 'PRUEBA AVI1 · d: sin nada nuevo no debía salir correo.'; end if;
end $$;

-- e ─────
\i supabase/vuelta-atras/20261226T0900_in0ax3_avi1_menos_correos.down.sql
do $$ begin
  if to_regclass('public.aviso_pausado') is not null then raise exception 'PRUEBA AVI1 · e: la tabla sigue.'; end if;
end $$;
\echo 'PRUEBA AVI1: todo bien (se deshace).'
rollback;
