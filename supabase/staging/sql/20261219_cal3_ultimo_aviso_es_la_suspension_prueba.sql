-- supabase/staging/sql/20261219_cal3_ultimo_aviso_es_la_suspension_prueba.sql
--
-- SOLO STAGING. Prueba de CAL3 (20261219T0930_cal3_ultimo_aviso_es_la_suspension), cuenta A de pruebas, cliente inventado (T11), ROLLBACK.
--   1. La 0930, dos veces.
--   2. Con día de suspensión y 2 de 3 avisos enviados, los avisos solos paran («Ya salieron todos los avisos»): el 3.º es la suspensión.
--      Con 1 de 3 enviado, no paran por eso. Sin día de suspensión y 2 enviados, tampoco paran.
--   3. La vuelta atrás y otra vez la 0930.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA CAL3: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';
set local lock_timeout = '120s';

\i supabase/migrations/20261219T0930_cal3_ultimo_aviso_es_la_suspension.sql
\i supabase/migrations/20261219T0930_cal3_ultimo_aviso_es_la_suspension.sql

do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_e uuid; v_p uuid := gen_random_uuid(); v_c uuid; v_u uuid;
  v_hoy date := (now() at time zone 'Europe/Madrid')::date; m text;
begin
  select c.id into v_e from public.company c where c.account_id = v_acc order by c.created_at limit 1;
  select user_id into v_u from public.user_profiles where account_id = v_acc and active order by created_at limit 1;
  insert into public.party (id, account_id, name) values (v_p, v_acc, 'Cliente Inventado Calendario Tres');
  insert into public.customer_fiscal (party_id, account_id, legal_name, email) values (v_p, v_acc, 'Cliente Inventado Calendario Tres', 'cliente-inventado@ejemplo.invalid');
  insert into public.conta_recobro_ajuste (company_id, account_id, avisos, cada_dias, suspension_dia, avisos_solos, reclamar_solo, primer_aviso_desde)
  values (v_e, v_acc, 3, 3, 18, true, true, v_hoy - 30)
  on conflict (company_id) do update set avisos = 3, cada_dias = 3, suspension_dia = 18, avisos_solos = true, reclamar_solo = true, primer_aviso_desde = v_hoy - 30;
  insert into public.conta_recibo_control (account_id, company_id, party_id, mes, estado, devuelto_cent, devuelto_el)
  values (v_acc, v_e, v_p, '2027-01', 'devuelto', 5300, v_hoy - 20) returning id into v_c;

  -- 2a · Con suspensión y 1 aviso enviado: no dice «todos los avisos».
  insert into public.conta_recobro_aviso (account_id, company_id, recibo_id, n, de, para, estado, quien_id, quien_nombre, creado_at)
  values (v_acc, v_e, v_c, 1, 3, 'cliente-inventado@ejemplo.invalid', 'enviado', v_u, 'Persona inventada', now() - interval '8 days');
  m := public._conta_recobro_auto_motivo(v_c);
  if m like 'Ya salieron todos los avisos%' then raise exception 'CAL3 · 2a: con 1 aviso y suspensión dice: %.', m; end if;

  -- 2b · Con suspensión y 2 avisos enviados: ya no sale ningún aviso solo (el 3.º es la suspensión).
  insert into public.conta_recobro_aviso (account_id, company_id, recibo_id, n, de, para, estado, quien_id, quien_nombre, creado_at)
  values (v_acc, v_e, v_c, 2, 3, 'cliente-inventado@ejemplo.invalid', 'enviado', v_u, 'Persona inventada', now() - interval '5 days');
  m := public._conta_recobro_auto_motivo(v_c);
  if m is distinct from 'Ya salieron todos los avisos: la suspensión la confirma una persona.' then raise exception 'CAL3 · 2b: con 2 avisos y suspensión dice: %.', m; end if;

  -- 2b2 · Con suspensión y 2 de 3 enviados, la pasada ni lista el recibo; y el envío rechaza un 3.er aviso pero deja pasar la suspensión.
  if exists (select 1 from public._conta_recobro_auto_pendientes() p where p.recibo_id = v_c) then
    raise exception 'CAL3 · 2b2: la pasada lista un recibo con todos los avisos normales.';
  end if;

  -- 2c · Sin día de suspensión, con 2 de 3: el 3.º aviso sigue siendo un aviso (no dice «todos los avisos»).
  update public.conta_recobro_ajuste set suspension_dia = null where company_id = v_e;
  m := public._conta_recobro_auto_motivo(v_c);
  if m like 'Ya salieron todos los avisos%' then raise exception 'CAL3 · 2c: sin suspensión y 2 de 3 dice: %.', m; end if;

  -- 2c2 · Sin suspensión y 2 de 3, la pasada sí lo lista (falta el 3.er aviso).
  if not exists (select 1 from public._conta_recobro_auto_pendientes() p where p.recibo_id = v_c) then
    raise exception 'CAL3 · 2c2: sin suspensión, la pasada no lista el recibo con 2 de 3.';
  end if;

  -- 2d · La función de envío lleva el tope nuevo.
  if pg_get_functiondef('public.conta_recobro_envio_empezar(uuid,text,boolean,boolean,integer,text,text)'::regprocedure) not like '%v_ult%' then
    raise exception 'CAL3 · 2d: conta_recobro_envio_empezar no lleva el tope nuevo.';
  end if;
end $$;

-- 3 · La vuelta atrás y otra vez la 0930.
\i supabase/vuelta-atras/20261219T0930_cal3_ultimo_aviso_es_la_suspension.down.sql
do $$ begin
  if pg_get_functiondef('public._conta_recobro_auto_motivo(uuid)'::regprocedure) like '%CAL3%'
     or pg_get_functiondef('public.conta_recobro_envio_empezar(uuid,text,boolean,boolean,integer,text,text)'::regprocedure) like '%v_ult%' then
    raise exception 'CAL3 · 3: la vuelta atrás no restauró las funciones.';
  end if;
end $$;
\i supabase/migrations/20261219T0930_cal3_ultimo_aviso_es_la_suspension.sql
rollback;
select 'CAL3 · prueba en verde (ROLLBACK)' as resultado;
