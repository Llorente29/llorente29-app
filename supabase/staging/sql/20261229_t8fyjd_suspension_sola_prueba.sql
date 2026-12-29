-- supabase/staging/sql/20261229_t8fyjd_suspension_sola_prueba.sql
--
-- SOLO STAGING. Prueba de SUS5 (20261229T1430_t8fyjd_suspension_sola), cuenta A de pruebas, clientes inventados (T11), ROLLBACK.
--   1. La 1430, dos veces. Apagado: ninguna suspensión en la lista y apuntarla a mano da el porqué.
--   2. Encendida: el día que toca sale; antes no; una que tocaba antes de encender, tampoco; se apunta una vez y marca al cliente.
--   3. Los frenos: cada cosa del semáforo la para, también con el semáforo APAGADO, y también para los avisos.
--   4. Los tres fallos: la pausa de un recibo ya pagado no para el siguiente; la cuota de otro mes que cobra Sumied no es un cargo de
--      la deuda; lo cobrado en la misma remesa no es su pago.
--   5. Más de 10 el mismo día: ninguna, tampoco una a una. Un envío que no se sabe si salió no se repite.
--   6. La previsión y el parte (víspera incluida; lo mismo no se repite).
--      Y el botón, con la sesión de un administrador, de un encargado y sin sesión.
--   7. El reparto de los avisos hasta la suspensión (Julio, 29/12), con las fechas que se le dieron.
--   8. La vuelta atrás y otra vez la 1430.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA SUS5: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';
set local lock_timeout = '120s';
\i supabase/migrations/20261229T1430_t8fyjd_suspension_sola.sql
\i supabase/migrations/20261229T1430_t8fyjd_suspension_sola.sql
create temp table _g (clave text primary key, v text) on commit drop;

-- Un devuelto con sus tres avisos: la suspensión toca el día `el` (el de hoy o, del 29 al 31, el 28).
create or replace function pg_temp.devuelto(p_emp uuid, p_n int, p_el date, p_avisos int) returns uuid language plpgsql as $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_p uuid := gen_random_uuid(); v_c uuid; i int; v_gc text := 'PM0000SUS' || lpad(p_n::text, 3, '0');
begin
  insert into public.party (id, account_id, name) values (v_p, v_acc, 'Cliente Inventado Suspensión ' || p_n);
  insert into public.customer_fiscal (party_id, account_id, legal_name, email) values (v_p, v_acc, 'Cliente Inventado Suspensión ' || p_n, 'cliente-inventado-' || p_n || '@ejemplo.invalid');
  insert into public.conta_gc_cobro (company_id, gc_id, account_id, mandato_gc_id, suscripcion_gc_id, estado, fecha, importe, moneda, devuelto_el, causa)
  values (p_emp, v_gc, v_acc, 'MD0000SUS' || p_n, null, 'failed', p_el - 12, 53, 'EUR', p_el - 9, 'insufficient_funds');
  insert into public.conta_recibo_control (account_id, company_id, party_id, mes, estado, devuelto_cent, devuelto_el, lineas)
  values (v_acc, p_emp, v_p, to_char(p_el - 12, 'YYYY-MM'), 'devuelto', 5300, p_el - 12,
    jsonb_build_array(jsonb_build_object('via', 'gocardless', 'id', v_gc, 'clase', 'devuelto', 'cent', 5300, 'fecha', p_el - 12, 'causa', 'insufficient_funds')))
  returning id into v_c;
  for i in 1..p_avisos loop
    insert into public.conta_recobro_aviso (account_id, company_id, recibo_id, n, de, para, a_mano, quien_nombre, estado, cuerpo, creado_at)
    values (v_acc, p_emp, v_c, i, 4, 'x@ejemplo.invalid', false, 'Sumied · aviso automático', 'enviado', case when i = 3 then 'Si no pagas, suspenderemos el servicio.' else 'Te recordamos el recibo.' end, ((p_el - 8 + 2 * (i - 1))::timestamp + interval '9 hours') at time zone 'Europe/Madrid');
  end loop;
  return v_c;
end $$;

do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_e uuid; v_hoy date := (now() at time zone 'Europe/Madrid')::date; v_el date;
  v_c uuid; v_p uuid; m text; s jsonb;
begin
  v_el := date_trunc('month', v_hoy)::date + least(extract(day from v_hoy)::int, 28) - 1;
  select c.id into v_e from public.company c where c.account_id = v_acc order by c.created_at limit 1;
  delete from public.conta_recobro_aviso where company_id = v_e;
  insert into public.conta_recobro_ajuste (company_id, account_id, avisos, cada_dias, suspension_dia, semaforo_suspension, avisos_solos, reclamar_solo, primer_aviso_desde)
  values (v_e, v_acc, 4, 2, extract(day from v_el)::int, false, true, true, v_hoy - 60)
  on conflict (company_id) do update set avisos = 4, cada_dias = 2, suspension_dia = extract(day from v_el)::int, semaforo_suspension = false, avisos_solos = true, reclamar_solo = true,
    primer_aviso_desde = v_hoy - 60, suspension_sola_desde = null;
  -- GoCardless y sus bancos, leídos ahora mismo.
  insert into public.conta_cobro_gocardless (company_id, account_id, entorno) values (v_e, v_acc, 'pruebas') on conflict (company_id) do nothing;
  update public.conta_cobro_gocardless set ultima_lectura_at = now(), banco_cruzado_at = now() where company_id = v_e;
  if not exists (select 1 from public.treasury_account where company_id = v_e and kind = 'bank' and is_active) then raise exception 'SUS5 · 0: la empresa de prueba no tiene banco.'; end if;
  delete from public.bank_aggregator_link where company_id = v_e;
  insert into public.bank_aggregator_link (account_id, company_id, treasury_account_id, provider, external_account_id, consent_id, consent_valid_until, last_sync_at)
  select v_acc, v_e, t.id, 'simulado', 'sus5-' || t.id, 'sus5', now() + interval '90 days', now() from public.treasury_account t where t.company_id = v_e and t.kind = 'bank' and t.is_active;
  insert into public.conta_envio_gmail (company_id, account_id, estado, desde, desde_comprobado_at) values (v_e, v_acc, 'conectada', 'empresa-inventada@ejemplo.invalid', now())
  on conflict (company_id) do update set estado = 'conectada', desde = 'empresa-inventada@ejemplo.invalid', desde_comprobado_at = now();
  v_c := pg_temp.devuelto(v_e, 1, v_el, 3);
  select party_id into v_p from public.conta_recibo_control where id = v_c;
  insert into _g values ('e', v_e::text), ('c', v_c::text), ('p', v_p::text), ('el', v_el::text);

  -- 1 · Apagada.
  if public._conta_recobro_suspension_el(v_c) is distinct from v_el then raise exception 'SUS5 · 1: toca el % y dice %.', v_el, public._conta_recobro_suspension_el(v_c); end if;
  if exists (select 1 from public._conta_recobro_auto_suspensiones()) then raise exception 'SUS5 · 1: apagada y sale en la lista.'; end if;
  begin perform public._conta_recobro_auto_suspension_empezar(v_c); raise exception 'SUS5 · 1: apagada y se apunta.';
  exception when sqlstate '23514' then if sqlerrm <> 'La suspensión la confirma una persona.' then raise exception 'SUS5 · 1: dice %', sqlerrm; end if; end;

  -- 2 · Encendida después de su día: no se suelta lo atrasado.
  update public.conta_recobro_ajuste set suspension_sola_desde = v_el + 1 where company_id = v_e;
  m := public._conta_recobro_auto_suspension_motivo(v_c, v_el + 1, false);
  if m not like 'La suspensión tocaba el %' or exists (select 1 from public._conta_recobro_auto_suspensiones(v_el + 1)) then raise exception 'SUS5 · 2: atrasada: %', m; end if;
  update public.conta_recobro_ajuste set suspension_sola_desde = v_el - 5 where company_id = v_e;
  m := public._conta_recobro_auto_suspension_motivo(v_c, v_el - 1, false);
  if m not like 'Aún no toca%' then raise exception 'SUS5 · 2: la víspera dice %', m; end if;
  if (select count(*) from public._conta_recobro_auto_suspensiones() x where x.recibo_id = v_c and x.motivo is null) <> 1 then
    raise exception 'SUS5 · 2: le toca y no sale: %', public._conta_recobro_auto_suspension_motivo(v_c, null, false); end if;
  -- Con un aviso menos, no.
  update public.conta_recobro_aviso set estado = 'fallo', motivo = 'prueba' where recibo_id = v_c and n = 3;
  if exists (select 1 from public._conta_recobro_auto_suspensiones()) then raise exception 'SUS5 · 2: con dos avisos sale.'; end if;
  update public.conta_recobro_aviso set estado = 'enviado', motivo = null where recibo_id = v_c and n = 3;
  raise notice 'SUS5 · 1 y 2: apagada, atrasada, víspera y su día. OK';
end $$;

-- 3 · Los frenos, con el semáforo apagado.
do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_e uuid := (select v::uuid from _g where clave = 'e'); v_c uuid := (select v::uuid from _g where clave = 'c');
  v_p uuid := (select v::uuid from _g where clave = 'p'); v_el date := (select v::date from _g where clave = 'el'); v_hoy date := (now() at time zone 'Europe/Madrid')::date; m text; v_l uuid; v_o uuid;
begin
  -- Pago empezado en el enlace.
  insert into public.conta_enlace_pago (account_id, company_id, token, recibo_id, importe_cent, sesion, abierto_at) values (v_acc, v_e, repeat('b', 64), v_c, 5300, 'cs_inventada', now()) returning id into v_l;
  m := public._conta_recobro_auto_suspension_motivo(v_c, null, false);
  if coalesce(m, '') not like '%enlace%' then raise exception 'SUS5 · 3 enlace: %', m; end if;
  delete from public.conta_enlace_pago where id = v_l;
  -- Lectura vieja o que no hay: no se sabe si ha pagado. El banco cuenta por su lectura, no por el cruce.
  update public.conta_cobro_gocardless set ultima_lectura_at = now() - interval '3 days' where company_id = v_e;
  m := public._conta_recobro_auto_suspension_motivo(v_c, null, false);
  if coalesce(m, '') not like 'GoCardless no se lee desde%' then raise exception 'SUS5 · 3 lectura: %', m; end if;
  update public.conta_cobro_gocardless set ultima_lectura_at = null where company_id = v_e;
  m := public._conta_recobro_auto_suspension_motivo(v_c, null, false);
  if coalesce(m, '') not like 'GoCardless no se ha leído nunca%' then raise exception 'SUS5 · 3 sin lectura: %', m; end if;
  update public.conta_cobro_gocardless set ultima_lectura_at = now() where company_id = v_e;
  update public.bank_aggregator_link set last_sync_at = now() - interval '10 days' where company_id = v_e;
  m := public._conta_recobro_auto_suspension_motivo(v_c, null, false);
  if coalesce(m, '') not like 'El banco (%no se lee desde%' then raise exception 'SUS5 · 3 banco: %', m; end if;
  -- Leído ayer: vale para un aviso, no para suspender (quien pagó ayer está en plazo).
  update public.bank_aggregator_link set last_sync_at = now() - interval '25 hours' where company_id = v_e;
  if public._conta_recobro_lectura_freno(v_e, false) is not null or coalesce(public._conta_recobro_auto_suspension_motivo(v_c, null, false), '') not like 'El banco (%' then
    raise exception 'SUS5 · 3 banco de ayer: % / %', public._conta_recobro_lectura_freno(v_e, false), public._conta_recobro_auto_suspension_motivo(v_c, null, false); end if;
  update public.bank_aggregator_link set last_sync_at = now() where company_id = v_e;
  -- Frenada y pasada de fecha: no sale por sorpresa.
  m := public._conta_recobro_auto_suspension_motivo(v_c, v_el + 4, false);
  if coalesce(m, '') not like '%estuvo frenada%' then raise exception 'SUS5 · 3 tarde: %', m; end if;
  -- Bajan los avisos de 4 a 3 con el 2 enviado: nunca se le dijo que se suspendía.
  update public.conta_recobro_aviso set estado = 'fallo' where recibo_id = v_c and n = 3;
  update public.conta_recobro_ajuste set avisos = 3 where company_id = v_e;
  if public._conta_recobro_suspension_el(v_c) is not null and public._conta_recobro_suspension_el(v_c) <= v_hoy then
    m := public._conta_recobro_auto_suspension_motivo(v_c, null, false);
    if coalesce(m, '') not like 'Su último aviso no le decía%' then raise exception 'SUS5 · 3 sin urgente: %', m; end if;
  else raise exception 'SUS5 · 3 sin urgente: toca el %', public._conta_recobro_suspension_el(v_c); end if;
  update public.conta_recobro_ajuste set avisos = 4 where company_id = v_e;
  update public.conta_recobro_aviso set estado = 'enviado' where recibo_id = v_c and n = 3;
  -- Por otro recibo suyo quedó una suspensión que no se sabe si salió, o hoy ya le salió un aviso: tampoco.
  insert into public.conta_recibo_control (account_id, company_id, party_id, mes, estado) values (v_acc, v_e, v_p, '2026-09', 'devuelto') returning id into v_o;
  insert into public.conta_recobro_suspension (account_id, company_id, recibo_id, para, estado, motivo) values (v_acc, v_e, v_o, 'x@ejemplo.invalid', 'fallo', 'No se sabe si ha salido el aviso de suspensión: corte.');
  m := public._conta_recobro_auto_suspension_motivo(v_c, null, false);
  if coalesce(m, '') not like 'No se sabe si salió la suspensión%' then raise exception 'SUS5 · 3 dudosa por otro recibo: %', m; end if;
  delete from public.conta_recobro_suspension where recibo_id = v_o;
  insert into public.conta_recobro_aviso (account_id, company_id, recibo_id, n, de, para, estado, creado_at) values (v_acc, v_e, v_o, 1, 4, 'x@ejemplo.invalid', 'enviado', now());
  m := public._conta_recobro_auto_suspension_motivo(v_c, null, false);
  if coalesce(m, '') not like 'Hoy ya le ha salido un aviso%' then raise exception 'SUS5 · 3 aviso de hoy: %', m; end if;
  delete from public.conta_recobro_aviso where recibo_id = v_o; delete from public.conta_recibo_control where id = v_o;
  if public._conta_recobro_auto_suspension_motivo(v_c, null, false) is not null then raise exception 'SUS5 · 3: sin frenos no sale: %', public._conta_recobro_auto_suspension_motivo(v_c, null, false); end if;
  -- Pausa.
  insert into public.conta_recobro_parada (recibo_id, account_id, company_id, parada) values (v_c, v_acc, v_e, 'pausado');
  m := public._conta_recobro_auto_suspension_motivo(v_c, null, false);
  if coalesce(m, '') not like '%pausa%' then raise exception 'SUS5 · 3 pausa: %', m; end if;
  delete from public.conta_recobro_parada where recibo_id = v_c;
  -- Reclamado a su banco: la suspensión la mira una persona.
  update public.conta_recibo_control set lineas = jsonb_set(lineas, '{0,causa}', '"refund_requested"') where id = v_c;
  m := public._conta_recobro_auto_suspension_motivo(v_c, null, false);
  if coalesce(m, '') not like '%reclamó%' then raise exception 'SUS5 · 3 reclamado: %', m; end if;
  update public.conta_recibo_control set lineas = jsonb_set(lineas, '{0,causa}', '"insufficient_funds"') where id = v_c;
  -- Vuelto a pasar.
  update public.conta_gc_cobro set estado = 'pending_submission' where company_id = v_e and gc_id = 'PM0000SUS001';
  m := public._conta_recobro_auto_suspension_motivo(v_c, null, false);
  if coalesce(m, '') not like '%cargo de su deuda%' then raise exception 'SUS5 · 3 cargo: %', m; end if;
  update public.conta_gc_cobro set estado = 'failed' where company_id = v_e and gc_id = 'PM0000SUS001';
  -- Pagado: ya no debe.
  update public.conta_recibo_control set lineas = jsonb_set(lineas, '{0,pagado_el}', to_jsonb(v_hoy::text)) where id = v_c;
  m := public._conta_recobro_auto_suspension_motivo(v_c, null, false);
  if m is distinct from 'Ya no debe nada.' then raise exception 'SUS5 · 3 pagado: %', m; end if;
  if public._conta_recobro_auto_motivo(v_c) is distinct from 'Ya no debe nada.' then raise exception 'SUS5 · 3 pagado, aviso: %', public._conta_recobro_auto_motivo(v_c); end if;
  update public.conta_recibo_control set lineas = lineas #- '{0,pagado_el}' where id = v_c;

  -- 4b · La cuota del mes siguiente que cobra Sumied (suelta, mismo importe, su nota) no frena; un cargo suelto sin nota, sí.
  insert into public.conta_gc_cobro (company_id, gc_id, account_id, mandato_gc_id, suscripcion_gc_id, estado, fecha, importe, moneda)
  values (v_e, 'PM0000SUS901', v_acc, 'MD0000SUS1', null, 'pending_submission', v_hoy + 3, 53, 'EUR');
  if public._conta_recobro_auto_suspension_motivo(v_c, null, false) is null then raise exception 'SUS5 · 4b: un cargo suelto por la deuda no frena.'; end if;
  insert into public.conta_recibo (account_id, company_id, party_id, mes, clave, lineas, total_cent, factura, cobrar_cent, decision, estado, entorno, mandato_gc_id, cargo_el, numero, emitida_at, emitida_por_name, gc_cobro_id, gc_estado)
  values (v_acc, v_e, v_p, to_char(v_hoy + interval '1 month', 'YYYY-MM'), 'recibo:' || v_e || ':' || v_p || ':' || to_char(v_hoy + interval '1 month', 'YYYY-MM'), '[]'::jsonb, 5300, '{}'::jsonb, 5300, 'aprobado', 'enviado', 'real', 'MD0000SUS1', v_hoy + 3, 'NC-' || to_char(v_hoy + interval '1 month', 'YYYY') || '-90981', now(), 'Persona Prueba A', 'PM0000SUS901', 'pending_submission');
  m := public._conta_recobro_auto_suspension_motivo(v_c, null, false);
  if m is not null then raise exception 'SUS5 · 4b: la cuota de otro mes frena: %', m; end if;

  -- 4a · Los avisos: una pausa en un recibo viejo ya pagado no para el recobro nuevo; con deuda, sí.
  delete from public.conta_recobro_aviso where recibo_id = v_c;
  insert into public.conta_recibo_control (account_id, company_id, party_id, mes, estado, devuelto_cent, devuelto_el, lineas)
  values (v_acc, v_e, v_p, '2026-10', 'devuelto', 1000, date '2026-10-04', jsonb_build_array(jsonb_build_object('via', 'gocardless', 'id', 'PM0000SUS902', 'clase', 'devuelto', 'cent', 1000, 'fecha', '2026-10-04', 'pagado_el', '2026-10-20'))) returning id into v_o;
  insert into public.conta_recobro_parada (recibo_id, account_id, company_id, parada) values (v_o, v_acc, v_e, 'pausado');
  m := public._conta_recobro_auto_motivo(v_c);
  if m is not null then raise exception 'SUS5 · 4a: la pausa de un recibo pagado para el siguiente: %', m; end if;
  -- Y por el recibo ya pagado no se le escribe, aunque deba el otro (saldría dos veces).
  if public._conta_recobro_auto_motivo(v_o) is distinct from 'Lo de este recibo ya está pagado.' then raise exception 'SUS5 · 4a: el recibo pagado dice %', public._conta_recobro_auto_motivo(v_o); end if;
  update public.conta_recibo_control set lineas = lineas #- '{0,pagado_el}' where id = v_o;
  m := public._conta_recobro_auto_motivo(v_c);
  if m is distinct from 'Los avisos de este cliente están en pausa.' then raise exception 'SUS5 · 4a: con deuda en pausa dice %', m; end if;
  delete from public.conta_recobro_parada where recibo_id = v_o; delete from public.conta_recibo_control where id = v_o;
  -- 4c · Otra cuota cobrada en la misma remesa no es el pago de la devuelta; un cobro de después, sí se mira.
  update public.conta_recibo_control set cobrado_cent = 2000, cobrado_el = devuelto_el where id = v_c;
  m := public._conta_recobro_auto_motivo(v_c);
  if m is not null then raise exception 'SUS5 · 4c: la misma remesa frena: %', m; end if;
  update public.conta_recibo_control set cobrado_el = devuelto_el + 1 where id = v_c;
  m := public._conta_recobro_auto_motivo(v_c);
  if coalesce(m, '') not like 'GoCardless le ha cobrado algo%' then raise exception 'SUS5 · 4c: un cobro posterior no frena: %', m; end if;
  update public.conta_recibo_control set cobrado_cent = 0, cobrado_el = null where id = v_c;
  -- Los avisos también miran el semáforo, apagado y todo.
  insert into public.conta_enlace_pago (account_id, company_id, token, recibo_id, importe_cent, sesion, abierto_at) values (v_acc, v_e, repeat('c', 64), v_c, 5300, 'cs_inventada', now()) returning id into v_l;
  m := public._conta_recobro_auto_motivo(v_c);
  if coalesce(m, '') not like '%enlace%' then raise exception 'SUS5 · 3: el aviso no mira el enlace: %', m; end if;
  delete from public.conta_enlace_pago where id = v_l;
  -- No se sabe si salió: no se repite solo.
  insert into public.conta_recobro_aviso (account_id, company_id, recibo_id, n, de, para, estado, motivo) values (v_acc, v_e, v_c, 1, 4, 'x@ejemplo.invalid', 'fallo', 'No se sabe si ha salido el aviso 1 de 4: corte.');
  m := public._conta_recobro_auto_motivo(v_c);
  if coalesce(m, '') not like 'No se sabe si salió%' then raise exception 'SUS5 · 5: un envío dudoso se repite: %', m; end if;
  delete from public.conta_recobro_aviso where recibo_id = v_c;
  for i in 1..3 loop
    insert into public.conta_recobro_aviso (account_id, company_id, recibo_id, n, de, para, a_mano, quien_nombre, estado, cuerpo, creado_at)
    values (v_acc, v_e, v_c, i, 4, 'x@ejemplo.invalid', false, 'Sumied · aviso automático', 'enviado', case when i = 3 then 'Si no pagas, suspenderemos el servicio.' else 'Te recordamos el recibo.' end, ((v_el - 8 + 2 * (i - 1))::timestamp + interval '9 hours') at time zone 'Europe/Madrid');
  end loop;
  raise notice 'SUS5 · 3 y 4: frenos y fallos. OK';
end $$;

-- 5 · Más de 10 a la vez: ninguna.
do $$
declare v_e uuid := (select v::uuid from _g where clave = 'e'); v_c uuid := (select v::uuid from _g where clave = 'c'); v_el date := (select v::date from _g where clave = 'el'); v_n int; j jsonb; v_x uuid; m text;
begin
  for i in 2..11 loop perform pg_temp.devuelto(v_e, i, v_el, 3); end loop;
  select count(*) into v_n from public._conta_recobro_auto_suspensiones() x where x.motivo like 'Hoy tocan 11 suspensiones%';
  if v_n <> 11 then raise exception 'SUS5 · 5: con 11, frenadas %.', v_n; end if;
  begin perform public._conta_recobro_auto_suspension_empezar(v_c); raise exception 'SUS5 · 5: con 11 se apunta una.';
  exception when sqlstate '23514' then if sqlerrm not like 'Hoy tocan 11%' then raise exception 'SUS5 · 5: dice %', sqlerrm; end if; end;
  update public.conta_recibo_control set estado = 'pagado' where company_id = v_e and party_id in (select id from public.party where name in ('Cliente Inventado Suspensión 10', 'Cliente Inventado Suspensión 11'));
  if (select count(*) from public._conta_recobro_auto_suspensiones() x where x.motivo is null) <> 9 then raise exception 'SUS5 · 5: con 9 no salen las 9.'; end if;

  -- Frenadas por el tope, siguen frenadas aunque al día siguiente queden menos.
  insert into public.conta_recobro_auto_pasada (account_id, company_id, at, enviados, sin_enviar, detalle)
  select r.account_id, v_e, now(), 0, 1, jsonb_build_array(jsonb_build_object('recibo', r.id, 'cliente', 'x', 'tipo', 'suspension', 'n', 4, 'enviado', false, 'texto', 'No ha salido: Hoy tocan 11 suspensiones, más de 10: no sale ninguna sola. Las confirma una persona.'))
    from public.conta_recibo_control r where r.id = v_c;
  m := public._conta_recobro_auto_suspension_motivo(v_c, null, false);
  if coalesce(m, '') not like '%más de 10 suspensiones%' then raise exception 'SUS5 · 5: al día siguiente dice %', m; end if;
  delete from public.conta_recobro_auto_pasada where company_id = v_e;

  -- 2 · Se apunta, sale y marca al cliente; una segunda vez, no.
  j := public._conta_recobro_auto_suspension_empezar(v_c);
  if j->>'tabla' <> 'suspension' or (j->>'importe_cent')::int <> 5300 or j->>'para' <> 'cliente-inventado-1@ejemplo.invalid' then raise exception 'SUS5 · 2: empezar da %', j; end if;
  if public._conta_recobro_auto_suspension_motivo(v_c, null, false) is null then raise exception 'SUS5 · 2: enviándose y volvería a salir.'; end if;
  perform public.conta_recobro_envio_resultado('suspension', (j->>'envio')::uuid, true, 'gmail-inventado', null, 'x@ejemplo.invalid', 'Asunto', 'Cuerpo', null);
  if not exists (select 1 from public.conta_cliente_suspension s where s.recibo_id = v_c and s.levantada_at is null and s.quien_nombre = 'Sumied · suspensión automática') then raise exception 'SUS5 · 2: el cliente no queda suspendido.'; end if;
  m := public._conta_recobro_auto_suspension_motivo(v_c, null, false);
  if m is distinct from 'El cliente ya tiene el servicio suspendido.' then raise exception 'SUS5 · 2: suspendido y dice %', m; end if;
  if exists (select 1 from public._conta_recobro_auto_suspensiones() x where x.recibo_id = v_c) then raise exception 'SUS5 · 2: suspendido y sigue en la lista.'; end if;
  -- Al pagar, se levanta sola.
  update public.conta_recibo_control set estado = 'pagado' where id = v_c;
  if exists (select 1 from public.conta_cliente_suspension s where s.recibo_id = v_c and s.levantada_at is null) then raise exception 'SUS5 · 2: ha pagado y sigue suspendido.'; end if;
  raise notice 'SUS5 · 5 y 2: tope, envío, marca y levantar al pagar. OK';
end $$;

-- 6 · La previsión (apagado) y el parte.
do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_e uuid := (select v::uuid from _g where clave = 'e'); v_el date := (select v::date from _g where clave = 'el'); v_hoy date := (now() at time zone 'Europe/Madrid')::date;
  j jsonb; n int; v_t text; v_av int;
begin
  update public.conta_recobro_ajuste set avisos_solos = false, suspension_sola_desde = v_el where company_id = v_e;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  j := public.conta_recobro_auto_prevision(v_e, v_el);
  if (select count(*) from jsonb_array_elements(j->'clientes') c where c->>'tipo' = 'suspension' and c->>'motivo' is null) <> 8 then raise exception 'SUS5 · 6: previsión %', j; end if;
  if exists (select 1 from public._conta_recobro_auto_suspensiones(v_el)) then raise exception 'SUS5 · 6: la previsión no enciende nada.'; end if;
  update public.conta_recobro_ajuste set suspension_sola_desde = null where company_id = v_e;

  -- La lista que se enseña antes de encender es la que sale: mismo motivo, cliente a cliente, encendiendo hoy como el botón.
  j := public.conta_recobro_auto_prevision(v_e);
  update public.conta_recobro_ajuste set avisos_solos = true, primer_aviso_desde = coalesce(primer_aviso_desde, v_hoy), suspension_sola_desde = v_hoy where company_id = v_e;
  select string_agg(format('%s: enseña «%s», sale «%s»', c->>'cliente', c->>'motivo', x.m), '; ') into v_t from jsonb_array_elements(j->'clientes') c
    cross join lateral (select case when c->>'tipo' = 'suspension' then public._conta_recobro_auto_suspension_motivo((c->>'recibo')::uuid, v_hoy + 1, false)
                                    else public._conta_recobro_auto_motivo_de((c->>'recibo')::uuid, v_hoy + 1, false) end m) x
   where c->>'motivo' is distinct from x.m;
  if v_t is not null then raise exception 'SUS5 · 6: la lista y lo que sale no coinciden: %', v_t; end if;
  update public.conta_recobro_ajuste set avisos_solos = false, suspension_sola_desde = null where company_id = v_e;

  if not exists (select 1 from public.user_profiles up where up.account_id = v_acc and up.active and up.role = 'admin') then raise exception 'SUS5 · 6: la cuenta A no tiene administrador.'; end if;
  update public.conta_recobro_ajuste set avisos_solos = false where company_id <> v_e;
  update public.conta_recobro_ajuste set avisos_solos = true where company_id = v_e;
  perform public._conta_recobro_auto_pasada_apuntar(v_e, 1, 1, '[{"recibo":"r1","cliente":"Cliente Inventado Uno","tipo":"suspension","n":4,"enviado":true,"texto":"Enviado."},{"recibo":"r2","cliente":"Cliente Inventado Dos","tipo":"aviso","n":2,"enviado":false,"texto":"No ha salido: Ha entrado un pago."}]');
  select count(*) into v_av from public.conta_crm_aviso;
  n := public._conta_recobro_auto_partes();
  if n < 1 then raise exception 'SUS5 · 6: el parte no llega a nadie.'; end if;
  select texto into v_t from public.conta_crm_aviso where account_id = v_acc order by creado_at desc, texto like 'Recobro de%' desc limit 1;
  if v_t not like '%0 avisos enviados y 1 cliente suspendido.%Cliente Inventado Dos: Ha entrado un pago.%' then raise exception 'SUS5 · 6: el parte dice %', v_t; end if;
  -- Otra pasada con lo mismo frenado y nada enviado: no se repite.
  perform pg_sleep(0.01);
  insert into public.conta_recobro_auto_pasada (account_id, company_id, at, enviados, sin_enviar, detalle)
  values (v_acc, v_e, clock_timestamp(), 0, 1, '[{"recibo":"r2","cliente":"Cliente Inventado Dos","tipo":"aviso","n":2,"enviado":false,"texto":"No ha salido: Ha entrado un pago."}]');
  if public._conta_recobro_auto_partes() <> 0 then raise exception 'SUS5 · 6: el parte se repite.'; end if;
  raise notice 'SUS5 · 6: previsión y parte. OK';
end $$;

-- La víspera: con el día de suspensión mañana (si mañana es del 1 al 28).
do $$
declare v_e uuid := (select v::uuid from _g where clave = 'e'); v_man date := (now() at time zone 'Europe/Madrid')::date + 1; v_c uuid; v_t text;
begin
  if extract(day from v_man) > 28 then raise notice 'SUS5 · 6: mañana no puede ser día de suspensión; la víspera, por su lista.'; return; end if;
  update public.conta_recibo_control set estado = 'pagado' where company_id = v_e;
  update public.conta_recobro_ajuste set suspension_dia = extract(day from v_man)::int, suspension_sola_desde = v_man - 3 where company_id = v_e;
  v_c := pg_temp.devuelto(v_e, 50, v_man, 3);
  if public._conta_recobro_auto_partes() < 1 then raise exception 'SUS5 · 6: la víspera no avisa: %', public._conta_recobro_auto_suspension_motivo(v_c, v_man, false); end if;
  select texto into v_t from public.conta_crm_aviso where texto like '%Mañana se suspende solo%' limit 1;
  if coalesce(v_t, '') not like '%Cliente Inventado Suspensión 50%Pausar%' then raise exception 'SUS5 · 6: la víspera dice %', v_t; end if;
  raise notice 'SUS5 · 6: la víspera. OK';
end $$;

-- 6b · El botón, con la sesión de cada uno: el administrador enciende y apaga (y ve la lista); el encargado reparte, pero no enciende.
select set_config('request.jwt.claims', '{"role":"authenticated"}', true);
set local role authenticated;
do $$ begin
  begin perform public.conta_recobro_solo((select id from public.company limit 1), true); raise exception 'SUS5 · 6b: enciende sin sesión.';
  exception when sqlstate 'P0002' or sqlstate '42501' then null; end;
end $$;
reset role;
grant select on _g to authenticated;
update public.conta_recobro_ajuste set avisos = 4, suspension_dia = 19, avisos_solos = false, suspension_sola_desde = null, repartir = null, reclamar_solo = false
 where company_id = (select v::uuid from _g where clave = 'e');
select set_config('request.jwt.claims', '{"sub":"c01a0000-0000-4000-8000-0000000000a6","role":"authenticated"}', true);
set local role authenticated;
do $$ declare v_e uuid := (select v::uuid from _g where clave = 'e'); j jsonb; begin
  begin perform public.conta_recobro_solo(v_e, true); raise exception 'SUS5 · 6b: enciende un encargado.'; exception when sqlstate '42501' then null; end;
  j := public.conta_recobro_repartir(v_e, true);
  if j->>'texto' <> 'Los 3 avisos se reparten por igual entre la devolución y la suspensión del día 19; si no caben, salen menos.' then raise exception 'SUS5 · 6b: repartir dice %', j; end if;
end $$;
reset role;
select set_config('request.jwt.claims', '{"sub":"c01a0000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
do $$ declare v_e uuid := (select v::uuid from _g where clave = 'e'); j jsonb; begin
  begin perform public.conta_recobro_solo(v_e, true); raise exception 'SUS5 · 6b: enciende con el envío a clientes apagado.'; exception when sqlstate '23514' then null; end;
end $$;
reset role;
update public.conta_recobro_ajuste set reclamar_solo = true where company_id = (select v::uuid from _g where clave = 'e');
set local role authenticated;
do $$ declare v_e uuid := (select v::uuid from _g where clave = 'e'); j jsonb; begin
  if jsonb_typeof(public.conta_recobro_auto_prevision(v_e)->'clientes') <> 'array' then raise exception 'SUS5 · 6b: sin lista.'; end if;
  j := public.conta_recobro_solo(v_e, true);
  if j->>'frase' not like 'Encendido.%el día 19, la suspensión.' then raise exception 'SUS5 · 6b: encender dice %', j; end if;
  j := public.conta_recobro_auto_estado(v_e);
  if not (j->>'encendido')::boolean or j->>'suspension_sola_desde' is null or (j->>'suspension_dia')::int <> 19 or not (j->>'repartir')::boolean then raise exception 'SUS5 · 6b: estado %', j; end if;
  j := public.conta_recobro_modelo(v_e);
  if not (j->>'repartir')::boolean or not (j->>'avisos_solos')::boolean or not (j->>'suspension_sola')::boolean then raise exception 'SUS5 · 6b: modelo %', j; end if;
  -- Solo los avisos: la suspensión vuelve a una persona.
  perform public.conta_recobro_solo(v_e, true, false);
  j := public.conta_recobro_modelo(v_e);
  if not (j->>'avisos_solos')::boolean or (j->>'suspension_sola')::boolean then raise exception 'SUS5 · 6b: solo avisos %', j; end if;
  perform public.conta_recobro_solo(v_e, false);
  if (public.conta_recobro_auto_estado(v_e)->>'encendido')::boolean then raise exception 'SUS5 · 6b: no se apaga.'; end if;
  if public.conta_recobro_auto_estado(v_e)->>'primer_aviso_desde' is not null then raise exception 'SUS5 · 6b: apagado y guarda desde cuándo.'; end if;
  -- El interruptor de antes no vuelve a encender la suspensión.
  perform public.conta_recobro_solo(v_e, true);
  perform public.conta_recobro_avisos_solos(v_e, false); perform public.conta_recobro_avisos_solos(v_e, true);
  if (public.conta_recobro_modelo(v_e)->>'suspension_sola')::boolean then raise exception 'SUS5 · 6b: el interruptor de antes enciende la suspensión.'; end if;
  perform public.conta_recobro_solo(v_e, false);
end $$;
reset role;
do $$ begin raise notice 'SUS5 · 6b: el botón, con cada sesión. OK'; end $$;

-- 7 · El reparto: el primer aviso el día que se ve la devolución y la suspensión el 19 de ese mes. La misma tabla que
--     tests/unit/modules/conta/sus5/recobroSolo.test.ts: «día:aviso», y S la suspensión.
do $$
declare v_e uuid := (select v::uuid from _g where clave = 'e'); f record; v_l date; v_n int; v text; v_hoy date := (now() at time zone 'Europe/Madrid')::date; v_c uuid; v_t date; m text; j jsonb;
begin
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  for f in select * from (values ('2027-01-05', '05/01:1 09/01:2 14/01:3 19/01:S'), ('2027-01-07', '07/01:1 11/01:2 15/01:3 19/01:S'), ('2027-01-08', '08/01:1 11/01:2 15/01:3 19/01:S'),
      ('2027-01-11', '11/01:1 13/01:2 16/01:3 19/01:S'), ('2027-01-12', '12/01:1 14/01:2 16/01:3 19/01:S'), ('2027-01-13', '13/01:1 15/01:2 17/01:3 19/01:S'),
      ('2027-01-14', '14/01:1 16/01:3 19/01:S'), ('2027-01-15', '15/01:1 17/01:3 19/01:S'), ('2027-01-16', '16/01:3 19/01:S'), ('2027-01-17', '17/01:3 19/01:S'), ('2027-01-18', '18/01:3 19/01:S'),
      ('2027-01-19', '19/01:1 29/01:2 08/02:3 19/02:S'), ('2027-01-25', '25/01:1 02/02:2 10/02:3 19/02:S')) t(d, quiere) loop
    v_l := f.d::date; v_n := 0; v := '';
    while v_n < 3 loop
      v_n := public._conta_recobro_aviso_que_toca(v_l, v_n, 3, 19); v := v || to_char(v_l, 'DD/MM:') || v_n || ' ';
      v_l := public._conta_recobro_reparto(v_l, v_n, 3, 19);
    end loop;
    v := v || to_char(v_l, 'DD/MM') || ':S';
    if v <> f.quiere then raise exception 'SUS5 · 7: devuelto el %: % (tenía que ser %)', f.d, v, f.quiere; end if;
  end loop;
  -- De punta a punta, con el motivo de verdad: lo siguiente toca el día del reparto, ni antes ni cada_dias después.
  update public.conta_recibo_control set estado = 'pagado' where company_id = v_e;
  update public.conta_recobro_ajuste set avisos = 4, cada_dias = 2, suspension_dia = 19, repartir = true, avisos_solos = true, primer_aviso_desde = v_hoy - 60, suspension_sola_desde = v_hoy where company_id = v_e;
  v_c := pg_temp.devuelto(v_e, 60, v_hoy + 8, 1);  -- el aviso 1 salió hoy
  v_t := public._conta_recobro_reparto(v_hoy, 1, 3, 19);
  m := public._conta_recobro_auto_motivo_de(v_c, v_t - 1, false);
  if v_t - 1 > v_hoy and m is distinct from format('Aún no toca: el aviso %s sale el %s.', public._conta_recobro_aviso_n(v_c, v_t), to_char(v_t, 'DD/MM')) then raise exception 'SUS5 · 7: la víspera dice % (toca el %)', m, v_t; end if;
  m := public._conta_recobro_auto_motivo_de(v_c, v_t, false);
  if m is not null then raise exception 'SUS5 · 7: su día no sale: %', m; end if;
  -- Sin ningún aviso, sale el que toca hoy (en los tres días de antes de la suspensión, el último) y queda con su número.
  delete from public.conta_recobro_aviso where recibo_id = v_c;
  if (select x.n from public._conta_recobro_auto_pendientes() x where x.recibo_id = v_c) is distinct from public._conta_recobro_aviso_que_toca(v_hoy, 0, 3, 19) then raise exception 'SUS5 · 7: la lista no dice el aviso que toca.'; end if;
  j := public._conta_recobro_auto_empezar(v_c);
  if (j->>'n')::int <> public._conta_recobro_aviso_que_toca(v_hoy, 0, 3, 19) or (j->>'importe_cent')::int <> 5300 then raise exception 'SUS5 · 7: empezar da %', j; end if;
  -- Saltado el 2: con el 3 enviado ya están todos, no sale otro aviso y la suspensión va el 19.
  update public.conta_recobro_aviso set estado = 'enviado', n = 3, cuerpo = 'Suspenderemos el servicio.', creado_at = now() where recibo_id = v_c;
  if public._conta_recobro_auto_motivo_de(v_c, v_hoy + 40, false) is distinct from 'Ya salieron todos los avisos.' or exists (select 1 from public._conta_recobro_auto_pendientes() x where x.recibo_id = v_c)
     or public._conta_recobro_suspension_el(v_c) is distinct from public._conta_recobro_dia_suspension(v_hoy, 19) then raise exception 'SUS5 · 7: saltado el 2, %', public._conta_recobro_suspension_el(v_c); end if;
  m := public._conta_recobro_auto_suspension_motivo(v_c, public._conta_recobro_dia_suspension(v_hoy, 19), false);
  if m is not null then raise exception 'SUS5 · 7: saltado el 2, la suspensión no sale: %', m; end if;
  raise notice 'SUS5 · 7: el reparto. OK';
end $$;

-- 7b · A mano, con la sesión de un encargado: el mismo número de aviso; y con todos fuera, no deja otro.
select set_config('request.jwt.claims', '{"sub":"c01a0000-0000-4000-8000-0000000000a6","role":"authenticated"}', true);
select set_config('sus5.recibo', (select r.id::text from public.conta_recibo_control r join public.party p on p.id = r.party_id where p.name = 'Cliente Inventado Suspensión 60'), true);
set local role authenticated;
do $$ declare v_c uuid := current_setting('sus5.recibo')::uuid; begin
  begin perform public.conta_recobro_envio_empezar(v_c, 'aviso', false, false, 5300, null, null); raise exception 'SUS5 · 7b: deja otro aviso.';
  exception when sqlstate '23514' then if sqlerrm not like 'Ya salieron los 3 avisos%' then raise exception 'SUS5 · 7b: dice %', sqlerrm; end if; end;
end $$;
reset role;
delete from public.conta_recobro_aviso where recibo_id = current_setting('sus5.recibo')::uuid;
set local role authenticated;
do $$ declare v_c uuid := current_setting('sus5.recibo')::uuid; j jsonb; begin
  j := public.conta_recobro_envio_empezar(v_c, 'aviso', false, false, 5300, null, null);
  if (j->>'n')::int not in (1, 3) or (j->>'de')::int <> 4 then raise exception 'SUS5 · 7b: a mano da %', j; end if;
end $$;
reset role;
do $$ begin raise notice 'SUS5 · 7b: a mano. OK'; end $$;

-- 8 · La vuelta atrás y otra vez.
\i supabase/vuelta-atras/20261229T1430_t8fyjd_suspension_sola.down.sql
do $$ begin
  if to_regprocedure('public.conta_recobro_solo(uuid,boolean,boolean,text)') is not null or pg_get_functiondef('public._conta_recobro_semaforo(uuid)'::regprocedure) like '%SUS5%' then raise exception 'SUS5 · 8: queda algo.'; end if;
end $$;
\i supabase/migrations/20261229T1430_t8fyjd_suspension_sola.sql
do $$ begin raise notice 'SUS5 · 8: vuelta atrás y otra vez. OK'; end $$;
rollback;
