-- supabase/staging/sql/20261214_sus1_cliente_suspendido_prueba.sql
--
-- SOLO STAGING. Prueba del SUS1 (20261214T1912_sus1_cliente_suspendido y 20261214T1913_sus1_cliente_suspendido_comun),
-- que el ensayo de staging pone delante en la misma sesión. Todo en una transacción con ROLLBACK: staging no cambia.
-- Nombra lo que cambia y lo nuevo: public.conta_recobro_suspension (disparador conta_recobro_suspension_marca_cliente),
-- public.conta_recibo_control (disparador conta_recibo_control_reactiva_cliente), public.conta_cliente_suspension,
-- public.conta_cliente_suspension_evento, public.conta_recobro_suspension_ajuste, public._conta_cliente_debe(uuid,uuid),
-- public._conta_cliente_nombre(uuid), public._conta_euros(integer), public._conta_cliente_registros(uuid,uuid),
-- public._conta_cliente_destinatarios(uuid,uuid), public._conta_cliente_chat_cobros(uuid,uuid[]),
-- public._conta_cliente_suspension_avisar(uuid,text), public._conta_cliente_suspender_al_enviar(),
-- public._conta_cliente_levantar(uuid,text,uuid,text,text), public._conta_cliente_reactivar_al_pagar(),
-- public._conta_cliente_puedo_levantar(uuid), public.conta_cliente_suspension_levantar(uuid,text),
-- public.conta_clientes_suspendidos(uuid), public.conta_cliente_suspension_historial(uuid,uuid),
-- public.conta_recobro_suspension_ajuste_leer(uuid) y public.conta_recobro_suspension_ajuste_guardar(uuid,jsonb).
--
-- En la gestoría de la cuenta del núcleo (semilla K02; e1 es su administrador), con un cliente inventado (T11) y tres
-- recibos devueltos (este mes, el anterior y el de antes). Por sus CAMINOS:
--   1. La suspensión confirmada SALE (enviando → enviado): el cliente queda suspendido con lo que debe, su línea de
--      tiempo, el aviso en la campana de e1 y una línea en el chat «Cobros», que nace solo.
--   2. Otra suspensión del mismo cliente (otro recibo): sigue UNA viva y se apunta. Una que falla no suspende.
--   3. La pantalla: la lista de suspendidos (deuda, puedo levantar) y el historial; otra cuenta no ve nada.
--   4. Al PAGAR (el recibo del mes pasa a pagado): se reactiva solo, con «Reactivado» y su aviso.
--   5. A MANO: sin motivo no; con motivo, sí, con su aviso; dos veces no. Sin permiso no.
--   6. El ajuste: guardar y leer; una persona de otra cuenta no; sin «Cobros», el aviso va solo a la campana.
--   7. Nadie escribe a mano en las tablas.
--   8. La vuelta atrás quita los disparadores, las funciones y las tablas.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA SUS1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_clientes_suspendidos(uuid)') is null then raise exception 'PRUEBA SUS1 · 0: falta la 1912 delante.'; end if;
  if not exists (select 1 from pg_trigger where tgname = 'conta_recibo_control_reactiva_cliente') then raise exception 'PRUEBA SUS1 · 0: falta la 1913 delante.'; end if;
  if not exists (select 1 from public.company where id = 'c0e20000-0000-4000-8000-0000000000e3') then
    raise exception 'PRUEBA SUS1 · 0: falta la gestoría del núcleo (seed_k02_nucleo_staging.sql).';
  end if;
end $$;
set local statement_timeout = '120s';
set local lock_timeout = '120s';

create temp table _sus (clave text primary key, v text) on commit drop;
grant select, insert, update on _sus to authenticated, anon, service_role;

do $$
declare a uuid := 'c0e20000-0000-4000-8000-0000000000e0'; e uuid := 'c0e20000-0000-4000-8000-0000000000e3'; s uuid; r0 uuid; r1 uuid; r2 uuid;
        m0 date := date_trunc('month', (now() at time zone 'Europe/Madrid')::date)::date;
begin
  insert into public.party (account_id, name, tax_id) values (a, 'Cliente SUS1 Suspendido', 'B00000596') returning id into s;
  insert into public.conta_recibo_control (account_id, company_id, party_id, mes, estado, devuelto_cent, arrastrado_cent, recargo_cent)
  values (a, e, s, to_char(m0, 'YYYY-MM'), 'devuelto', 10600, 21200, 400) returning id into r0;
  insert into public.conta_recibo_control (account_id, company_id, party_id, mes, estado, devuelto_cent, arrastrado_cent, recargo_cent)
  values (a, e, s, to_char(m0 - interval '1 month', 'YYYY-MM'), 'devuelto', 10600, 10600, 200) returning id into r1;
  insert into public.conta_recibo_control (account_id, company_id, party_id, mes, estado, devuelto_cent)
  values (a, e, s, to_char(m0 - interval '2 month', 'YYYY-MM'), 'devuelto', 10600) returning id into r2;
  insert into _sus values ('cliente', s::text), ('r0', r0::text), ('r1', r1::text), ('r2', r2::text);
  if public._conta_cliente_debe(e, s) <> 32200 then raise exception 'PRUEBA SUS1 · 0: debe % y eran 32200.', public._conta_cliente_debe(e, s); end if;
end $$;

create or replace function pg_temp.k(p text) returns uuid language sql as $$ select v::uuid from _sus where clave = p $$;
grant execute on function pg_temp.k(text) to authenticated;

-- ── 1 · La suspensión sale ───────────────────────────────────────────────────
do $$
declare a uuid := 'c0e20000-0000-4000-8000-0000000000e0'; e uuid := 'c0e20000-0000-4000-8000-0000000000e3'; v uuid; n int; c uuid;
begin
  insert into public.conta_recobro_suspension (account_id, company_id, recibo_id, para, quien_nombre, importe_cent)
  values (a, e, pg_temp.k('r2'), 'cliente@example.invalid', 'Persona SUS1', 10600) returning id into v;
  insert into _sus values ('envio1', v::text);
  if exists (select 1 from public.conta_cliente_suspension where party_id = pg_temp.k('cliente')) then raise exception 'PRUEBA SUS1 · 1a: suspende antes de salir.'; end if;
  update public.conta_recobro_suspension set estado = 'enviado', resuelto_at = now() where id = v;
  select count(*) into n from public.conta_cliente_suspension where party_id = pg_temp.k('cliente') and levantada_at is null and deuda_cent = 32200 and envio_id = v;
  if n <> 1 then raise exception 'PRUEBA SUS1 · 1b: el cliente no queda suspendido con 322,00 € (%).', n; end if;
  if not exists (select 1 from public.conta_cliente_suspension_evento where party_id = pg_temp.k('cliente') and tipo = 'suspendido' and texto like '%322,00 €%Persona SUS1%') then
    raise exception 'PRUEBA SUS1 · 1c: falta «suspendido» en la línea de tiempo.';
  end if;
  if not exists (select 1 from public.conta_crm_aviso where user_id = 'c0e20000-0000-4000-8000-0000000000e1' and texto like '%Cliente SUS1 Suspendido%SUSPENDIDO%') then
    raise exception 'PRUEBA SUS1 · 1d: el administrador no tiene el aviso en la campana.';
  end if;
  select chat_id into c from public.conta_recobro_suspension_ajuste where company_id = e;
  if c is null or not exists (select 1 from public.conta_crm_chat where id = c and nombre = 'Cobros' and tipo = 'grupo') then raise exception 'PRUEBA SUS1 · 1e: no nace el chat «Cobros».'; end if;
  if not exists (select 1 from public.conta_crm_comentario where objeto = 'chat' and objeto_id = c and tipo = 'sistema' and texto like '%SUSPENDIDO%') then
    raise exception 'PRUEBA SUS1 · 1f: no hay línea en «Cobros».';
  end if;
  if not exists (select 1 from public.conta_crm_chat_miembro where chat_id = c and user_id = 'c0e20000-0000-4000-8000-0000000000e1') then
    raise exception 'PRUEBA SUS1 · 1g: el administrador no está en «Cobros».';
  end if;
  if not exists (select 1 from public.conta_cliente_suspension_evento where party_id = pg_temp.k('cliente') and tipo = 'avisado' and texto like 'Avisada%') then
    raise exception 'PRUEBA SUS1 · 1h: la línea de tiempo no dice a cuántos se avisó.';
  end if;
  update public.conta_recobro_suspension set resuelto_at = now() where id = v;
  if (select count(*) from public.conta_cliente_suspension_evento where party_id = pg_temp.k('cliente') and tipo = 'suspendido') <> 1 then
    raise exception 'PRUEBA SUS1 · 1i: otra escritura del mismo envío vuelve a suspender.';
  end if;
  raise notice 'PRUEBA SUS1 · 1: la suspensión enviada marca al cliente (322,00 €), avisa en la campana y en «Cobros».';
end $$;

-- ── 2 · Otra suspensión; una que falla ───────────────────────────────────────
do $$
declare a uuid := 'c0e20000-0000-4000-8000-0000000000e0'; e uuid := 'c0e20000-0000-4000-8000-0000000000e3'; v uuid;
begin
  insert into public.conta_recobro_suspension (account_id, company_id, recibo_id, para, quien_nombre, importe_cent)
  values (a, e, pg_temp.k('r1'), 'cliente@example.invalid', 'Persona SUS1', 21400) returning id into v;
  update public.conta_recobro_suspension set estado = 'enviado' where id = v;
  if (select count(*) from public.conta_cliente_suspension where party_id = pg_temp.k('cliente') and levantada_at is null) <> 1 then raise exception 'PRUEBA SUS1 · 2a: dos vivas.'; end if;
  if not exists (select 1 from public.conta_cliente_suspension_evento where party_id = pg_temp.k('cliente') and tipo = 'otra_suspension') then raise exception 'PRUEBA SUS1 · 2b: no se apunta la otra.'; end if;
  insert into public.conta_recobro_suspension (account_id, company_id, recibo_id, para, quien_nombre, importe_cent)
  values (a, e, pg_temp.k('r0'), 'cliente@example.invalid', 'Persona SUS1', 32200) returning id into v;
  update public.conta_recobro_suspension set estado = 'fallo', motivo = 'prueba' where id = v;
  if exists (select 1 from public.conta_cliente_suspension_evento where party_id = pg_temp.k('cliente') and texto like '%recibo de ' || to_char((now() at time zone 'Europe/Madrid')::date, 'YYYY-MM') || '%') then
    raise exception 'PRUEBA SUS1 · 2c: un envío que falla cuenta.';
  end if;
  raise notice 'PRUEBA SUS1 · 2: una viva por cliente y empresa; lo que falla no suspende.';
end $$;

-- ── 3 · Lo que ve la pantalla ────────────────────────────────────────────────
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare l jsonb; h jsonb;
begin
  l := public.conta_clientes_suspendidos('c0e20000-0000-4000-8000-0000000000e0');
  if jsonb_array_length(l) <> 1 or (l -> 0 ->> 'deuda_cent')::int <> 32200 or not (l -> 0 ->> 'puedo_levantar')::boolean
     or l -> 0 ->> 'cliente' <> 'Cliente SUS1 Suspendido' then raise exception 'PRUEBA SUS1 · 3a: la lista da %.', l; end if;
  h := public.conta_cliente_suspension_historial('c0e20000-0000-4000-8000-0000000000e0', pg_temp.k('cliente'));
  if jsonb_array_length(h) < 3 then raise exception 'PRUEBA SUS1 · 3b: el historial da %.', h; end if;
  begin
    perform public.conta_clientes_suspendidos(gen_random_uuid());
    raise exception 'PRUEBA SUS1 · 3c: se lee otra cuenta.';
  exception when sqlstate 'P0002' then null;
  end;
  raise notice 'PRUEBA SUS1 · 3: la lista trae al cliente con 322,00 € y el historial; otra cuenta, no.';
end $$;
reset role;
select set_config('request.jwt.claims', '', true);

-- ── 4 · Al pagar, se reactiva solo ───────────────────────────────────────────
update public.conta_recibo_control set estado = 'cobrado' where id = pg_temp.k('r2');
do $$ begin
  if not exists (select 1 from public.conta_cliente_suspension where party_id = pg_temp.k('cliente') and levantada_at is null) then
    raise exception 'PRUEBA SUS1 · 4a: un recibo viejo pagado reactiva con lo de este mes sin pagar.';
  end if;
end $$;
update public.conta_recibo_control set estado = 'pagado' where id = pg_temp.k('r0');
do $$ begin
  if not exists (select 1 from public.conta_cliente_suspension where party_id = pg_temp.k('cliente') and levantada_como = 'pago' and levantada_quien_nombre = 'Sumied') then
    raise exception 'PRUEBA SUS1 · 4b: pagado todo, sigue suspendido.';
  end if;
  if not exists (select 1 from public.conta_cliente_suspension_evento where party_id = pg_temp.k('cliente') and tipo = 'reactivado') then raise exception 'PRUEBA SUS1 · 4c: falta «Reactivado».'; end if;
  if not exists (select 1 from public.conta_crm_aviso where user_id = 'c0e20000-0000-4000-8000-0000000000e1' and texto like '%REACTIVADO%') then raise exception 'PRUEBA SUS1 · 4d: falta el aviso de reactivado.'; end if;
  raise notice 'PRUEBA SUS1 · 4: al pagar lo del mes (con lo arrastrado) se reactiva solo y avisa.';
end $$;

-- ── 5 · A mano ───────────────────────────────────────────────────────────────
update public.conta_recibo_control set estado = 'devuelto' where id = pg_temp.k('r0');
do $$
declare a uuid := 'c0e20000-0000-4000-8000-0000000000e0'; e uuid := 'c0e20000-0000-4000-8000-0000000000e3'; v uuid; r3 uuid;
begin
  if exists (select 1 from public.conta_cliente_suspension where party_id = pg_temp.k('cliente') and levantada_at is null) then
    raise exception 'PRUEBA SUS1 · 5a: volver a deber suspende sin que nadie lo confirme.';
  end if;
  insert into public.conta_recibo_control (account_id, company_id, party_id, mes, estado, devuelto_cent)
  values (a, e, pg_temp.k('cliente'), to_char(date_trunc('month', (now() at time zone 'Europe/Madrid')::date) - interval '3 month', 'YYYY-MM'), 'devuelto', 10600) returning id into r3;
  insert into public.conta_recobro_suspension (account_id, company_id, recibo_id, para, quien_nombre, importe_cent)
  values (a, e, r3, 'cliente@example.invalid', 'Persona SUS1', 10600) returning id into v;
  update public.conta_recobro_suspension set estado = 'enviado' where id = v;
  insert into _sus select 'viva', id::text from public.conta_cliente_suspension where party_id = pg_temp.k('cliente') and levantada_at is null;
end $$;
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare r jsonb;
begin
  begin
    perform public.conta_cliente_suspension_levantar(pg_temp.k('viva'), '  ');
    raise exception 'PRUEBA SUS1 · 5b: se levanta sin motivo.';
  exception when sqlstate '22023' then null;
  end;
  r := public.conta_cliente_suspension_levantar(pg_temp.k('viva'), 'Ha pagado en efectivo en el despacho');
  if r ->> 'cliente' <> 'Cliente SUS1 Suspendido' then raise exception 'PRUEBA SUS1 · 5c: levantar devuelve %.', r; end if;
  begin
    perform public.conta_cliente_suspension_levantar(pg_temp.k('viva'), 'Otra vez');
    raise exception 'PRUEBA SUS1 · 5d: se levanta dos veces.';
  exception when sqlstate '23505' then null;
  end;
  if jsonb_array_length(public.conta_clientes_suspendidos('c0e20000-0000-4000-8000-0000000000e0')) <> 0 then raise exception 'PRUEBA SUS1 · 5e: sigue en la lista.'; end if;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);
do $$ begin
  if not exists (select 1 from public.conta_cliente_suspension where id = pg_temp.k('viva') and levantada_como = 'a_mano' and levantada_motivo = 'Ha pagado en efectivo en el despacho') then
    raise exception 'PRUEBA SUS1 · 5f: no queda levantada a mano con su motivo.';
  end if;
  if not exists (select 1 from public.conta_cliente_suspension_evento where suspension_id = pg_temp.k('viva') and tipo = 'levantada' and texto like '%Motivo: Ha pagado en efectivo%') then
    raise exception 'PRUEBA SUS1 · 5g: la línea de tiempo no dice el motivo.';
  end if;
  raise notice 'PRUEBA SUS1 · 5: a mano, solo con motivo y una vez; queda escrito.';
end $$;
-- Sin permiso: un usuario de la cuenta que no es administrador ni está en «levantan».
do $$
declare u uuid := 'c0e20000-0000-4000-8000-0000000000f9'; a uuid := 'c0e20000-0000-4000-8000-0000000000e0'; e uuid := 'c0e20000-0000-4000-8000-0000000000e3'; v uuid; r4 uuid;
begin
  insert into auth.users (instance_id, id, aud, role, email) values ('00000000-0000-0000-0000-000000000000', u, 'authenticated', 'authenticated', 'sus1-empleado@example.invalid');
  insert into public.user_profiles (user_id, account_id, role, active, display_name) values (u, a, 'worker', true, 'Empleado SUS1');
  insert into public.conta_recibo_control (account_id, company_id, party_id, mes, estado, devuelto_cent)
  values (a, e, pg_temp.k('cliente'), to_char(date_trunc('month', (now() at time zone 'Europe/Madrid')::date) - interval '4 month', 'YYYY-MM'), 'devuelto', 10600) returning id into r4;
  insert into public.conta_recobro_suspension (account_id, company_id, recibo_id, para, quien_nombre, importe_cent)
  values (a, e, r4, 'cliente@example.invalid', 'Persona SUS1', 10600) returning id into v;
  update public.conta_recobro_suspension set estado = 'enviado' where id = v;
  insert into _sus select 'viva2', id::text from public.conta_cliente_suspension where party_id = pg_temp.k('cliente') and levantada_at is null;
end $$;
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000f9","role":"authenticated"}', true);
set local role authenticated;
do $$ begin
  perform public.conta_cliente_suspension_levantar(pg_temp.k('viva2'), 'No debería poder');
  raise exception 'PRUEBA SUS1 · 5h: levanta quien no tiene el permiso.';
exception when sqlstate '42501' then
  raise notice 'PRUEBA SUS1 · 5: sin el permiso, no.';
end $$;
reset role;
select set_config('request.jwt.claims', '', true);

-- ── 6 · El ajuste ────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare e uuid := 'c0e20000-0000-4000-8000-0000000000e3'; r jsonb;
begin
  r := public.conta_recobro_suspension_ajuste_guardar(e, jsonb_build_object('avisar_responsables', true, 'avisar_administradores', true,
         'canal_cobros', false, 'personas', jsonb_build_array('c0e20000-0000-4000-8000-0000000000f9'), 'levantan', jsonb_build_array('c0e20000-0000-4000-8000-0000000000f9')));
  if (r ->> 'canal_cobros')::boolean or jsonb_array_length(r -> 'levantan') <> 1 or not (r ->> 'puedo_cambiar')::boolean then raise exception 'PRUEBA SUS1 · 6a: el ajuste da %.', r; end if;
  begin
    perform public.conta_recobro_suspension_ajuste_guardar(e, jsonb_build_object('personas', jsonb_build_array(gen_random_uuid())));
    raise exception 'PRUEBA SUS1 · 6b: se guarda una persona de fuera.';
  exception when sqlstate '22023' then null;
  end;
end $$;
-- Ahora el empleado sí puede (está en «levantan»), y sin «Cobros» el aviso va solo a la campana.
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000f9","role":"authenticated"}', true);
do $$ declare n0 int; n1 int; begin
  select count(*) into n0 from public.conta_crm_comentario where objeto = 'chat' and tipo = 'sistema';
  perform public.conta_cliente_suspension_levantar(pg_temp.k('viva2'), 'Acuerdo de pago firmado');
  raise notice 'PRUEBA SUS1 · 6: con el ajuste, el empleado levanta.';
end $$;
reset role;
select set_config('request.jwt.claims', '', true);
do $$ begin
  if not exists (select 1 from public.conta_crm_aviso where user_id = 'c0e20000-0000-4000-8000-0000000000e1' and texto like '%Acuerdo de pago firmado%' and objeto is null) then
    raise exception 'PRUEBA SUS1 · 6c: sin «Cobros», el aviso no va solo a la campana.';
  end if;
  if exists (select 1 from public.conta_crm_comentario where objeto = 'chat' and tipo = 'sistema' and texto like '%Acuerdo de pago firmado%') then
    raise exception 'PRUEBA SUS1 · 6d: con «Cobros» apagado, escribe en el chat.';
  end if;
  raise notice 'PRUEBA SUS1 · 6: el ajuste manda (personas, quién levanta y «Cobros» apagado).';
end $$;

-- ── 7 · A mano en las tablas, no ─────────────────────────────────────────────
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$ begin
  begin
    insert into public.conta_cliente_suspension (account_id, company_id, party_id) values ('c0e20000-0000-4000-8000-0000000000e0', 'c0e20000-0000-4000-8000-0000000000e3', pg_temp.k('cliente'));
    raise exception 'PRUEBA SUS1 · 7a: se suspende a mano en la tabla.';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.conta_cliente_suspension set levantada_at = null, levantada_como = null;
    raise exception 'PRUEBA SUS1 · 7b: se cambia a mano en la tabla.';
  exception when insufficient_privilege then null;
  end;
  if has_function_privilege('authenticated', 'public._conta_cliente_levantar(uuid,text,uuid,text,text)', 'execute') then raise exception 'PRUEBA SUS1 · 7c: cualquiera llama a la de dentro.'; end if;
  if has_function_privilege('authenticated', 'public._conta_cliente_suspension_avisar(uuid,text)', 'execute') then raise exception 'PRUEBA SUS1 · 7d: cualquiera manda avisos.'; end if;
  raise notice 'PRUEBA SUS1 · 7: solo escriben las funciones.';
end $$;
reset role;
select set_config('request.jwt.claims', '', true);

-- ── 8 · La vuelta atrás ──────────────────────────────────────────────────────
\i supabase/vuelta-atras/20261214T1913_sus1_cliente_suspendido_comun.down.sql
\i supabase/vuelta-atras/20261214T1912_sus1_cliente_suspendido.down.sql
do $$ begin
  if exists (select 1 from pg_trigger where tgname in ('conta_recobro_suspension_marca_cliente', 'conta_recibo_control_reactiva_cliente')) then raise exception 'PRUEBA SUS1 · 8a: siguen los disparadores.'; end if;
  if to_regclass('public.conta_cliente_suspension') is not null or to_regprocedure('public.conta_clientes_suspendidos(uuid)') is not null then raise exception 'PRUEBA SUS1 · 8b: siguen tablas o funciones.'; end if;
  raise notice 'PRUEBA SUS1 · 8: la vuelta atrás lo quita todo.';
end $$;

rollback;
