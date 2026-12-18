-- supabase/staging/sql/20261218_prom1_promesa_pausa_recobro_prueba.sql
--
-- SOLO STAGING. Prueba de PROM1 (20261218T1100_prom1_promesa_pausa_recobro), en la cuenta A de pruebas, con un cliente inventado (T11), y ROLLBACK.
--   1. La 1100, dos veces.
--   2. Con una promesa de hoy en adelante: _conta_recobro_promesa da su fecha, los avisos solos no salen («Promete pagar…») y el envío
--      lo para; con la promesa vencida, vuelven; sin promesa, igual que antes.
--   3. conta_recobro_promesas lee la promesa y la última gestión.
--   4. La vuelta atrás y otra vez la 1100.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA PROM1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';
set local lock_timeout = '120s';
create temp table _g (clave text primary key, v text) on commit drop;

\i supabase/migrations/20261218T1100_prom1_promesa_pausa_recobro.sql
\i supabase/migrations/20261218T1100_prom1_promesa_pausa_recobro.sql

do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_e uuid; v_p uuid := gen_random_uuid(); v_c uuid; v_t uuid; v_u uuid;
  v_hoy date := (now() at time zone 'Europe/Madrid')::date; m text; j jsonb; v_f date;
begin
  select c.id into v_e from public.company c where c.account_id = v_acc order by c.created_at limit 1;
  insert into public.party (id, account_id, name) values (v_p, v_acc, 'Cliente Inventado Promesa Uno');
  insert into public.customer_fiscal (party_id, account_id, legal_name, email) values (v_p, v_acc, 'Cliente Inventado Promesa Uno', 'cliente-inventado@ejemplo.invalid');
  insert into public.conta_recobro_ajuste (company_id, account_id, avisos_solos, reclamar_solo, primer_aviso_desde) values (v_e, v_acc, true, true, v_hoy - 10)
  on conflict (company_id) do update set avisos_solos = true, reclamar_solo = true, primer_aviso_desde = v_hoy - 10;
  insert into public.conta_recibo_control (account_id, company_id, party_id, mes, estado, devuelto_cent, devuelto_el)
  values (v_acc, v_e, v_p, '2027-01', 'devuelto', 5300, v_hoy - 5) returning id into v_c;
  insert into public.conta_crm_tarea (account_id, titulo) values (v_acc, 'Tarea inventada de cobranza') returning id into v_t;

  -- 2a · Sin promesa: nada cambia.
  if public._conta_recobro_promesa(v_acc, v_p) is not null then raise exception 'PROM1 · 2a: sin promesa y da fecha.'; end if;
  m := public._conta_recobro_auto_motivo(v_c);
  if m like 'Promete pagar%' then raise exception 'PROM1 · 2a: sin promesa y dice: %.', m; end if;

  -- 2b · Promesa dentro de 3 días: pausa.
  insert into public.conta_crm_cobranza_gestion (account_id, tarea_id, party_id, tipo, fecha_promesa, nota) values (v_acc, v_t, v_p, 'promesa', v_hoy + 3, 'Paga el lunes');
  if public._conta_recobro_promesa(v_acc, v_p) is distinct from v_hoy + 3 then raise exception 'PROM1 · 2b: la fecha no es la prometida.'; end if;
  m := public._conta_recobro_auto_motivo(v_c);
  if m is null or m not like 'Promete pagar el %(CRM)%' then raise exception 'PROM1 · 2b: con promesa y dice: %.', m; end if;
  if exists (select 1 from public._conta_recobro_auto_pendientes() p where p.recibo_id = v_c and p.motivo is null) then
    raise exception 'PROM1 · 2b: con promesa y sale como aviso a mandar.';
  end if;

  -- 3 · La lectura para Recibos (con sesión de una persona de la cuenta A).
  select user_id into v_u from public.user_profiles where account_id = v_acc and active order by created_at limit 1;
  if v_u is null then raise exception 'PROM1 · 3: la cuenta A de pruebas no tiene ninguna persona activa.'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', v_u, 'role', 'authenticated')::text, true);
  j := (select x from jsonb_array_elements(public.conta_recobro_promesas(v_e)) x where x->>'party_id' = v_p::text);
  if j is null or (j->>'promesa')::date <> v_hoy + 3 or j->>'gestion_tipo' <> 'promesa' or j->>'gestion_nota' <> 'Paga el lunes' then
    raise exception 'PROM1 · 3: la lectura no trae la promesa: %.', j;
  end if;

  -- 2c · Vencida (ayer): se reanuda sola.
  update public.conta_crm_cobranza_gestion set fecha_promesa = v_hoy - 1 where party_id = v_p;
  if public._conta_recobro_promesa(v_acc, v_p) is not null then raise exception 'PROM1 · 2c: vencida y sigue dando fecha.'; end if;
  m := public._conta_recobro_auto_motivo(v_c);
  if m like 'Promete pagar%' then raise exception 'PROM1 · 2c: vencida y sigue parando: %.', m; end if;

  -- 2c2 · La última promesa manda: una antigua a más largo plazo no revive la pausa si la última ya venció.
  insert into public.conta_crm_cobranza_gestion (account_id, tarea_id, party_id, tipo, fecha_promesa, creado_at) values (v_acc, v_t, v_p, 'promesa', v_hoy + 20, now() - interval '3 days');
  if public._conta_recobro_promesa(v_acc, v_p) is not null then raise exception 'PROM1 · 2c2: una promesa antigua revive la pausa.'; end if;

  -- 2c3 · El envío (conta_recobro_envio_empezar) también para con promesa: la función vigente lleva la comprobación y conserva las de siempre.
  if pg_get_functiondef('public.conta_recobro_envio_empezar(uuid,text,boolean,boolean,integer,text,text)'::regprocedure) not like '%_conta_recobro_promesa%'
     or pg_get_functiondef('public.conta_recobro_envio_empezar(uuid,text,boolean,boolean,integer,text,text)'::regprocedure) not like '%dice_que_ha_pagado%' then
    raise exception 'PROM1 · 2c3: conta_recobro_envio_empezar no lleva la comprobación de la promesa.';
  end if;

  -- 2d · Una promesa nueva, de hoy: vale hasta el final del día.
  insert into public.conta_crm_cobranza_gestion (account_id, tarea_id, party_id, tipo, fecha_promesa) values (v_acc, v_t, v_p, 'promesa', v_hoy);
  update public.conta_crm_cobranza_gestion set creado_at = now() + interval '1 second' where party_id = v_p and fecha_promesa = v_hoy;
  select public._conta_recobro_promesa(v_acc, v_p) into v_f;
  if v_f is distinct from v_hoy then raise exception 'PROM1 · 2d: la promesa de hoy no vale: %.', v_f; end if;
end $$;

-- 4 · La vuelta atrás y otra vez la 1100.
\i supabase/vuelta-atras/20261218T1100_prom1_promesa_pausa_recobro.down.sql
do $$ begin
  if to_regprocedure('public.conta_recobro_promesas(uuid)') is not null or to_regprocedure('public._conta_recobro_promesa(uuid,uuid)') is not null then
    raise exception 'PROM1 · 4: la vuelta atrás deja las funciones nuevas.';
  end if;
  if pg_get_functiondef('public._conta_recobro_auto_motivo(uuid)'::regprocedure) like '%_conta_recobro_promesa%' then
    raise exception 'PROM1 · 4: la vuelta atrás no restauró _conta_recobro_auto_motivo.';
  end if;
end $$;
\i supabase/migrations/20261218T1100_prom1_promesa_pausa_recobro.sql
rollback;
select 'PROM1 · prueba en verde (ROLLBACK)' as resultado;
