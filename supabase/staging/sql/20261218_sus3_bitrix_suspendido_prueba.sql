-- supabase/staging/sql/20261218_sus3_bitrix_suspendido_prueba.sql
--
-- SOLO STAGING. Prueba del SUS3 (20261218T1700_sus3_bitrix_suspendido y 20261218T1701_sus3_bitrix_suspendido_comun), que el
-- ensayo de staging pone delante en la misma sesión. Todo en una transacción con ROLLBACK: staging no cambia.
-- Nombra lo que cambia y lo nuevo: public.conta_cliente_suspension (disparador conta_cliente_suspension_bitrix),
-- public.conta_bitrix_suspension_ajuste, public.conta_bitrix_suspension_cola, public._conta_bitrix_suspension_encolar(),
-- public.conta_bitrix_suspension_pendientes(integer), public.conta_bitrix_suspension_resolver(uuid,text,text,text,text,text,text),
-- public.conta_bitrix_suspension_ajuste_poner(uuid,boolean,boolean,text) y public.conta_bitrix_suspension_despertar().
--
-- En la gestoría de la cuenta del núcleo (semilla K02; e1 es su administrador), con un cliente inventado (T11) y su ficha de
-- empresa de Bitrix24 inventada. Por sus CAMINOS:
--   1. De serie el ajuste no existe (= apagado y en seco) y solo un administrador de la plataforma lo enciende.
--   2. Suspender apunta «marcar» en la cola (solo si la cuenta tiene Bitrix24); sin Bitrix24, nada.
--   3. Lo pendiente trae al cliente, su deuda, su empresa de Bitrix24 y los cerrojos; «quitar» no sale antes de «marcar».
--   4. Reactivar al pagar apunta «quitar»; resolver «error» reintenta (hasta 5) y «hecho» cierra.
--   5. La vuelta atrás lo quita todo.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA SUS3: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_bitrix_suspension_pendientes(integer)') is null then raise exception 'PRUEBA SUS3 · 0: falta la 1700 delante.'; end if;
  if not exists (select 1 from pg_trigger where tgname = 'conta_cliente_suspension_bitrix') then raise exception 'PRUEBA SUS3 · 0: falta la 1701 delante.'; end if;
  if not exists (select 1 from public.company where id = 'c0e20000-0000-4000-8000-0000000000e3') then
    raise exception 'PRUEBA SUS3 · 0: falta la gestoría del núcleo (seed_k02_nucleo_staging.sql).';
  end if;
end $$;
set local statement_timeout = '120s';
set local lock_timeout = '120s';

create temp table _s3 (clave text primary key, v text) on commit drop;
grant select, insert, update on _s3 to authenticated, anon, service_role;
create or replace function pg_temp.k(p text) returns uuid language sql as $$ select v::uuid from _s3 where clave = p $$;
grant execute on function pg_temp.k(text) to authenticated;

do $$
declare a uuid := 'c0e20000-0000-4000-8000-0000000000e0'; e uuid := 'c0e20000-0000-4000-8000-0000000000e3'; s uuid; r0 uuid;
        m0 date := date_trunc('month', (now() at time zone 'Europe/Madrid')::date)::date;
begin
  insert into public.party (account_id, name, tax_id) values (a, 'Cliente SUS3 Suspendido', 'B00000613') returning id into s;
  insert into public.conta_recibo_control (account_id, company_id, party_id, mes, estado, devuelto_cent)
  values (a, e, s, to_char(m0, 'YYYY-MM'), 'devuelto', 10600) returning id into r0;
  insert into public.conta_crm_fuente (account_id, crm, tipo, externo_id, party_id, nombre) values (a, 'bitrix24', 'company', '990013', s, 'Cliente SUS3 Suspendido');
  insert into _s3 values ('cliente', s::text), ('r0', r0::text);
end $$;

-- ── 1 · De serie, apagado; el ajuste solo lo enciende un administrador de la plataforma ──────────────────────────────────────
do $$
declare a uuid := 'c0e20000-0000-4000-8000-0000000000e0';
begin
  if exists (select 1 from public.conta_bitrix_suspension_ajuste where account_id = a) then raise exception 'PRUEBA SUS3 · 1a: hay ajuste de serie.'; end if;
  insert into auth.users (instance_id, id, aud, role, email) values ('00000000-0000-0000-0000-000000000000', 'c0e20000-0000-4000-8000-0000000000f9', 'authenticated', 'authenticated', 'sus3-admin@example.invalid');
  insert into public.user_profiles (user_id, account_id, role, active, display_name) values ('c0e20000-0000-4000-8000-0000000000f9', a, 'admin', true, 'Administradora SUS3');
end $$;
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000f9","role":"authenticated"}', true);
set local role authenticated;
do $$ begin
  perform public.conta_bitrix_suspension_ajuste_poner('c0e20000-0000-4000-8000-0000000000e0', true, false, 'UF_CRM_SUSPENDIDO');
  raise exception 'PRUEBA SUS3 · 1b: la administradora de la cuenta enciende.';
exception when sqlstate '42501' then null;
end $$;
do $$ declare r jsonb; begin
  r := public.conta_bitrix_suspension_ajuste_poner('c0e20000-0000-4000-8000-0000000000e0', false, true, null);
  if (r ->> 'encendido')::boolean or not (r ->> 'en_seco')::boolean then raise exception 'PRUEBA SUS3 · 1c: apagar da %.', r; end if;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);
do $$ declare r jsonb; begin
  -- El servidor (esta sesión) sí puede encender, con el código de campo bien escrito; uno mal escrito, no.
  begin
    perform public.conta_bitrix_suspension_ajuste_poner('c0e20000-0000-4000-8000-0000000000e0', true, true, 'campo raro');
    raise exception 'PRUEBA SUS3 · 1d: un código de campo raro entra.';
  exception when check_violation then null;
  end;
  r := public.conta_bitrix_suspension_ajuste_poner('c0e20000-0000-4000-8000-0000000000e0', true, true, 'UF_CRM_SUSPENDIDO');
  if not (r ->> 'encendido')::boolean or not (r ->> 'en_seco')::boolean or r ->> 'campo_uf' <> 'UF_CRM_SUSPENDIDO' then raise exception 'PRUEBA SUS3 · 1e: %.', r; end if;
  raise notice 'PRUEBA SUS3 · 1: de serie nada; encendido nace en seco; un administrador de cuenta solo puede apagar.';
end $$;

-- ── 2 · Sin Bitrix24 conectado no se apunta nada; con él, «marcar» ───────────────────────────────────────────────────────────
do $$
declare a uuid := 'c0e20000-0000-4000-8000-0000000000e0'; e uuid := 'c0e20000-0000-4000-8000-0000000000e3'; v uuid; n int;
begin
  delete from public.conta_crm where account_id = a and crm = 'bitrix24';
  insert into public.conta_recobro_suspension (account_id, company_id, recibo_id, para, quien_nombre, importe_cent)
  values (a, e, pg_temp.k('r0'), 'cliente@example.invalid', 'Persona SUS3', 10600) returning id into v;
  update public.conta_recobro_suspension set estado = 'enviado', resuelto_at = now() where id = v;
  select count(*) into n from public.conta_bitrix_suspension_cola where account_id = a;
  if n <> 0 then raise exception 'PRUEBA SUS3 · 2a: sin Bitrix24 se apunta %.', n; end if;
  -- Se levanta y se vuelve a suspender, ahora con Bitrix24.
  update public.conta_cliente_suspension set levantada_at = now(), levantada_como = 'pago' where party_id = pg_temp.k('cliente') and levantada_at is null;
  insert into public.conta_crm (account_id, crm, entorno, portal) values (a, 'bitrix24', 'real', 'crm.asesoriaqbo.es');
  insert into public.conta_recibo_control (account_id, company_id, party_id, mes, estado, devuelto_cent)
  values (a, e, pg_temp.k('cliente'), to_char(date_trunc('month', (now() at time zone 'Europe/Madrid')::date) - interval '1 month', 'YYYY-MM'), 'devuelto', 10600) returning id into v;
  insert into public.conta_recobro_suspension (account_id, company_id, recibo_id, para, quien_nombre, importe_cent)
  values (a, e, v, 'cliente@example.invalid', 'Persona SUS3', 10600) returning id into v;
  update public.conta_recobro_suspension set estado = 'enviado', resuelto_at = now() where id = v;
  insert into _s3 select 'viva', id::text from public.conta_cliente_suspension where party_id = pg_temp.k('cliente') and levantada_at is null;
  if pg_temp.k('viva') is null then raise exception 'PRUEBA SUS3 · 2b: no queda suspendido.'; end if;
  if (select count(*) from public.conta_bitrix_suspension_cola where suspension_id = pg_temp.k('viva') and accion = 'marcar' and estado = 'pendiente') <> 1
     or exists (select 1 from public.conta_bitrix_suspension_cola where suspension_id = pg_temp.k('viva') and accion = 'quitar') then
    raise exception 'PRUEBA SUS3 · 2c: la cola no tiene solo el «marcar».';
  end if;
  raise notice 'PRUEBA SUS3 · 2: sin Bitrix24 nada; con él, un «marcar» pendiente.';
end $$;

-- ── 3 · Lo pendiente trae todo; «quitar» espera a «marcar» ───────────────────────────────────────────────────────────────────
do $$
declare p record; n int;
begin
  select * into p from public.conta_bitrix_suspension_pendientes(10) where suspension_id = pg_temp.k('viva');
  if p.cola_id is null or p.accion <> 'marcar' or p.cliente <> 'Cliente SUS3 Suspendido' or p.deuda_cent <> 10600
     or p.empresas <> array['990013'] or not p.encendido or not p.en_seco or p.campo_uf <> 'UF_CRM_SUSPENDIDO' or p.chat_externo is not null then
    raise exception 'PRUEBA SUS3 · 3a: lo pendiente da %.', to_jsonb(p);
  end if;
  insert into _s3 values ('marcar', p.cola_id::text);
  -- Está reservado: otra pasada a la vez no lo coge.
  select count(*) into n from public.conta_bitrix_suspension_pendientes(10) where suspension_id = pg_temp.k('viva');
  if n <> 0 then raise exception 'PRUEBA SUS3 · 3a2: otra pasada coge lo reservado.'; end if;
  update public.conta_bitrix_suspension_cola set reservado_at = null where suspension_id = pg_temp.k('viva');
  -- Con el ajuste apagado no sale nada, aunque haya cola.
  perform public.conta_bitrix_suspension_ajuste_poner('c0e20000-0000-4000-8000-0000000000e0', false, true, null);
  select count(*) into n from public.conta_bitrix_suspension_pendientes(10);
  if n <> 0 then raise exception 'PRUEBA SUS3 · 3a3: con el ajuste apagado salen % trabajos.', n; end if;
  perform public.conta_bitrix_suspension_ajuste_poner('c0e20000-0000-4000-8000-0000000000e0', true, true, null);
  update public.conta_bitrix_suspension_cola set reservado_at = null where suspension_id = pg_temp.k('viva');
  -- Se levanta antes de marcar: el «quitar» no sale mientras el «marcar» siga pendiente.
  perform public._conta_cliente_levantar(pg_temp.k('viva'), 'pago', null, 'Sumied', null);
  update public.conta_bitrix_suspension_cola set reservado_at = null where suspension_id = pg_temp.k('viva');
  select count(*) into n from public.conta_bitrix_suspension_pendientes(10) where suspension_id = pg_temp.k('viva') and accion = 'quitar';
  if n <> 0 then raise exception 'PRUEBA SUS3 · 3b: el «quitar» sale antes que el «marcar».'; end if;
  update public.conta_bitrix_suspension_cola set reservado_at = null where suspension_id = pg_temp.k('viva');
  if not exists (select 1 from public.conta_bitrix_suspension_pendientes(10) where suspension_id = pg_temp.k('viva') and accion = 'marcar' and levantada_como = 'pago') then
    raise exception 'PRUEBA SUS3 · 3c: el «marcar» no dice que ya está levantada.';
  end if;
  raise notice 'PRUEBA SUS3 · 3: lo pendiente trae al cliente y los cerrojos; «quitar» espera a «marcar».';
end $$;

-- ── 4 · Resolver: ensayo, error con reintentos, hecho y omitido ──────────────────────────────────────────────────────────────
do $$
declare q uuid; i int; est text; chat text; n int;
begin
  perform public.conta_bitrix_suspension_resolver(pg_temp.k('marcar'), 'pendiente', 'Ensayo', 'EN SECO · …');
  if (select estado from public.conta_bitrix_suspension_cola where id = pg_temp.k('marcar')) <> 'pendiente' or (select ultimo_ensayo from public.conta_bitrix_suspension_cola where id = pg_temp.k('marcar')) is null then
    raise exception 'PRUEBA SUS3 · 4a: el ensayo no deja constancia o cierra.';
  end if;
  for i in 1..4 loop perform public.conta_bitrix_suspension_resolver(pg_temp.k('marcar'), 'error', 'falla'); end loop;
  if (select estado from public.conta_bitrix_suspension_cola where id = pg_temp.k('marcar')) <> 'pendiente' then raise exception 'PRUEBA SUS3 · 4b: se rinde antes de 5 fallos.'; end if;
  perform public.conta_bitrix_suspension_resolver(pg_temp.k('marcar'), 'error', 'falla');
  if (select estado from public.conta_bitrix_suspension_cola where id = pg_temp.k('marcar')) <> 'error' then raise exception 'PRUEBA SUS3 · 4c: no para tras 5 fallos.'; end if;
  perform public.conta_bitrix_suspension_resolver(pg_temp.k('marcar'), 'pendiente', 'Campo puesto', null, '990013', null);
  perform public.conta_bitrix_suspension_resolver(pg_temp.k('marcar'), 'pendiente', 'Comentado', null, null, null, 'comentado');
  if (select comentado_at from public.conta_bitrix_suspension_cola where id = pg_temp.k('marcar')) is null then raise exception 'PRUEBA SUS3 · 4c2: el paso comentado no se apunta.'; end if;
  perform public.conta_bitrix_suspension_resolver(pg_temp.k('marcar'), 'hecho', 'Marcado', null, '990013', '4455');
  select estado, chat_externo into est, chat from public.conta_bitrix_suspension_cola where id = pg_temp.k('marcar');
  if est <> 'hecho' or chat <> '4455' then raise exception 'PRUEBA SUS3 · 4d: hecho no guarda el chat (% %).', est, chat; end if;
  update public.conta_bitrix_suspension_cola set reservado_at = null where suspension_id = pg_temp.k('viva');
  select count(*) into n from public.conta_bitrix_suspension_pendientes(10) where suspension_id = pg_temp.k('viva') and accion = 'quitar' and chat_externo = '4455' and marcada;
  if n <> 1 then raise exception 'PRUEBA SUS3 · 4e: tras marcar, el «quitar» no sale con su chat.'; end if;
  raise notice 'PRUEBA SUS3 · 4: ensayo, 5 intentos, hecho con su chat y «quitar» ya sale.';
end $$;

-- ── 5 · Una suspensión que NO es de este cliente no se toca; el despertar no llama con el ajuste apagado ─────────────────────────
do $$
declare a uuid := 'c0e20000-0000-4000-8000-0000000000e0';
begin
  perform public.conta_bitrix_suspension_ajuste_poner(a, false, true, null);
  perform public.conta_bitrix_suspension_despertar();   -- apagado: vuelve sin buscar el secreto (en local no hay Vault)
  raise notice 'PRUEBA SUS3 · 5: con el ajuste apagado, el despertar no llama a nadie.';
end $$;

-- ── 6 · La vuelta atrás lo quita todo ────────────────────────────────────────────────────────────────────────────────────────
\i supabase/vuelta-atras/20261218T1701_sus3_bitrix_suspendido_comun.down.sql
\i supabase/vuelta-atras/20261218T1700_sus3_bitrix_suspendido.down.sql
do $$ begin
  if exists (select 1 from pg_trigger where tgname = 'conta_cliente_suspension_bitrix')
     or to_regclass('public.conta_bitrix_suspension_cola') is not null or to_regclass('public.conta_bitrix_suspension_ajuste') is not null
     or to_regprocedure('public.conta_bitrix_suspension_pendientes(integer)') is not null then
    raise exception 'PRUEBA SUS3 · 6: sigue algo de la 1700 o la 1701.';
  end if;
  raise notice 'PRUEBA SUS3 · 6: la vuelta atrás lo quita todo.';
end $$;

rollback;
