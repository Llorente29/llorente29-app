-- supabase/staging/sql/20261214_sus2_pedir_motivo_prueba.sql
--
-- SOLO STAGING. Prueba del SUS2 (20261214T2141_sus2_pedir_motivo y 20261214T2142_sus2_pedir_motivo_comun), que el ensayo
-- de staging pone delante en la misma sesión. Todo en una transacción con ROLLBACK: staging no cambia.
-- Nombra lo que cambia y lo nuevo: public.conta_cliente_suspension_evento (CHECK de tipo ampliado),
-- public.conta_cliente_suspension (disparador conta_cliente_suspension_tareas), public.conta_recobro_suspension_ajuste
-- (motivo_tareas, motivo_etapas, motivo_presentar, pausar_tareas), public.conta_crm_tarea (pausa_suspension_id,
-- pausa_antes), public._conta_suspension_ajuste_si(uuid,text), public._conta_cliente_tareas_pausar(uuid),
-- public._conta_cliente_tareas_reanudar(uuid), public._conta_cliente_suspension_tareas(),
-- public.conta_cliente_suspension_pedir(uuid,text,uuid), public._conta_nif_casar(text),
-- public.conta_cliente_suspension_pedir_presentar(uuid[]), public.conta_cliente_suspension_motivo(uuid[],text,text,text),
-- public.conta_cliente_suspension_bloqueos_leer(uuid) y public.conta_cliente_suspension_bloqueos_guardar(uuid,jsonb).
--
-- En la gestoría de la cuenta del núcleo (semilla K02; e1 es su administrador), con un cliente inventado (T11), su ficha
-- del CRM con tres tareas (en curso, esperando con su motivo, hecha) y su empresa (mismo NIF). Por sus CAMINOS:
--   1. De serie no se pide nada ni se pausa nada. Solo un administrador cambia el ajuste.
--   2. La suspensión SALE con la pausa encendida: las dos abiertas pasan a «En pausa por impago»; la hecha, no.
--   3. Qué se pregunta: tarea y etapa por ficha, presentar por la empresa casada por NIF; otra ficha, nada.
--   4. El motivo: sin motivo no; con motivo queda en la línea de tiempo; otra suspensión, no.
--   5. Apagar la pausa devuelve las tareas como estaban (también la espera con su motivo); encenderla las vuelve a pausar.
--   6. Al PAGAR se reactiva y vuelven solas; la que alguien movió a mano se queda como la dejó.
--   7. Nadie llama a las de dentro.
--   8. La vuelta atrás lo quita todo y deja las tareas como estaban.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA SUS2: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_cliente_suspension_pedir(uuid,text,uuid)') is null then raise exception 'PRUEBA SUS2 · 0: falta la 2141 delante.'; end if;
  if not exists (select 1 from pg_trigger where tgname = 'conta_cliente_suspension_tareas') then raise exception 'PRUEBA SUS2 · 0: falta la 2142 delante.'; end if;
  if not exists (select 1 from public.company where id = 'c0e20000-0000-4000-8000-0000000000e3') then
    raise exception 'PRUEBA SUS2 · 0: falta la gestoría del núcleo (seed_k02_nucleo_staging.sql).';
  end if;
end $$;
set local statement_timeout = '120s';
set local lock_timeout = '120s';

create temp table _s2 (clave text primary key, v text) on commit drop;
grant select, insert, update on _s2 to authenticated, anon, service_role;
create or replace function pg_temp.k(p text) returns uuid language sql as $$ select v::uuid from _s2 where clave = p $$;
grant execute on function pg_temp.k(text) to authenticated;

do $$
declare a uuid := 'c0e20000-0000-4000-8000-0000000000e0'; e uuid := 'c0e20000-0000-4000-8000-0000000000e3'; s uuid; r0 uuid; o uuid; f uuid; f2 uuid;
        t1 uuid; t2 uuid; t3 uuid; ec uuid; m0 date := date_trunc('month', (now() at time zone 'Europe/Madrid')::date)::date;
begin
  insert into public.party (account_id, name, tax_id) values (a, 'Cliente SUS2 Suspendido', 'B00000612') returning id into s;
  insert into public.company (account_id, legal_name, tax_id) values (a, 'Cliente SUS2 Suspendido, S.L.', 'ES-B00000612') returning id into ec;
  insert into public.conta_recibo_control (account_id, company_id, party_id, mes, estado, devuelto_cent)
  values (a, e, s, to_char(m0, 'YYYY-MM'), 'devuelto', 10600) returning id into r0;
  insert into public.conta_crm_objeto (account_id, clave, nombre, nombre_plural) values (a, 'sus2_empresa', 'Empresa', 'Empresas') returning id into o;
  insert into public.conta_crm_registro (account_id, objeto_id, titulo, party_id) values (a, o, 'Cliente SUS2 Suspendido', s) returning id into f;
  insert into public.conta_crm_registro (account_id, objeto_id, titulo) values (a, o, 'Otra ficha SUS2') returning id into f2;
  insert into public.conta_crm_tarea (account_id, registro_id, titulo, estado) values (a, f, 'Preparar el 303', 'en_curso') returning id into t1;
  insert into public.conta_crm_tarea (account_id, registro_id, titulo, estado, esperando_motivo, esperando_hasta)
  values (a, f, 'Pedir facturas', 'esperando', 'Falta el DNI', now() + interval '10 day') returning id into t2;
  insert into public.conta_crm_tarea (account_id, registro_id, titulo, estado) values (a, f, 'Alta en Hacienda', 'hecha') returning id into t3;
  insert into _s2 values ('cliente', s::text), ('r0', r0::text), ('ficha', f::text), ('otra', f2::text), ('t1', t1::text), ('t2', t2::text),
                         ('t3', t3::text), ('empresa_cliente', ec::text);
end $$;

-- ── 1 · De serie, nada; el ajuste solo lo cambia un administrador ────────────
do $$ begin
  if public._conta_suspension_ajuste_si('c0e20000-0000-4000-8000-0000000000e3', 'pausar')
     or public._conta_suspension_ajuste_si('c0e20000-0000-4000-8000-0000000000e3', 'tarea') then
    raise exception 'PRUEBA SUS2 · 1a: de serie pide motivo o pausa.';
  end if;
end $$;
do $$
declare u uuid := 'c0e20000-0000-4000-8000-0000000000f8';
begin
  insert into auth.users (instance_id, id, aud, role, email) values ('00000000-0000-0000-0000-000000000000', u, 'authenticated', 'authenticated', 'sus2-empleado@example.invalid');
  insert into public.user_profiles (user_id, account_id, role, active, display_name) values (u, 'c0e20000-0000-4000-8000-0000000000e0', 'worker', true, 'Empleado SUS2');
end $$;
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000f8","role":"authenticated"}', true);
set local role authenticated;
do $$ begin
  perform public.conta_cliente_suspension_bloqueos_guardar('c0e20000-0000-4000-8000-0000000000e3', '{"pausar_tareas": true}');
  raise exception 'PRUEBA SUS2 · 1b: un empleado cambia el ajuste.';
exception when sqlstate '42501' then null;
end $$;
reset role;
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$ declare r jsonb; begin
  r := public.conta_cliente_suspension_bloqueos_guardar('c0e20000-0000-4000-8000-0000000000e3',
         '{"motivo_tareas": true, "motivo_etapas": true, "motivo_presentar": true, "pausar_tareas": true}');
  if not (r ->> 'pausar_tareas')::boolean or not (r ->> 'motivo_presentar')::boolean or (r ->> 'tareas_movidas')::int <> 0
     or not (r ->> 'puedo_cambiar')::boolean then raise exception 'PRUEBA SUS2 · 1c: el ajuste da %.', r; end if;
  raise notice 'PRUEBA SUS2 · 1: de serie nada; el administrador lo enciende todo; un empleado, no.';
end $$;
reset role;
select set_config('request.jwt.claims', '', true);

-- ── 2 · La suspensión sale: las abiertas, en pausa ───────────────────────────
do $$
declare a uuid := 'c0e20000-0000-4000-8000-0000000000e0'; e uuid := 'c0e20000-0000-4000-8000-0000000000e3'; v uuid;
begin
  insert into public.conta_recobro_suspension (account_id, company_id, recibo_id, para, quien_nombre, importe_cent)
  values (a, e, pg_temp.k('r0'), 'cliente@example.invalid', 'Persona SUS2', 10600) returning id into v;
  update public.conta_recobro_suspension set estado = 'enviado', resuelto_at = now() where id = v;
  insert into _s2 select 'viva', id::text from public.conta_cliente_suspension where party_id = pg_temp.k('cliente') and levantada_at is null;
  if pg_temp.k('viva') is null then raise exception 'PRUEBA SUS2 · 2a: el cliente no queda suspendido.'; end if;
  if (select count(*) from public.conta_crm_tarea where id in (pg_temp.k('t1'), pg_temp.k('t2')) and estado = 'esperando'
        and esperando_motivo = 'En pausa por impago' and pausa_suspension_id = pg_temp.k('viva')) <> 2 then
    raise exception 'PRUEBA SUS2 · 2b: las dos abiertas no quedan en pausa.';
  end if;
  if (select estado from public.conta_crm_tarea where id = pg_temp.k('t3')) <> 'hecha' or exists (select 1 from public.conta_crm_tarea where id = pg_temp.k('t3') and pausa_suspension_id is not null) then
    raise exception 'PRUEBA SUS2 · 2c: se toca la hecha.';
  end if;
  if (select pausa_antes ->> 'motivo' from public.conta_crm_tarea where id = pg_temp.k('t2')) <> 'Falta el DNI' then raise exception 'PRUEBA SUS2 · 2d: no guarda cómo estaba.'; end if;
  if not exists (select 1 from public.conta_cliente_suspension_evento where suspension_id = pg_temp.k('viva') and tipo = 'tareas_pausa' and texto like '2 tareas abiertas quedan%') then
    raise exception 'PRUEBA SUS2 · 2e: la línea de tiempo no dice las tareas en pausa.';
  end if;
  if not exists (select 1 from public.conta_crm_comentario where objeto = 'tarea' and objeto_id = pg_temp.k('t1') and tipo = 'sistema' and texto like '%En pausa por impago%') then
    raise exception 'PRUEBA SUS2 · 2f: el chat de la tarea no lo dice.';
  end if;
  raise notice 'PRUEBA SUS2 · 2: al suspender, las 2 abiertas pasan a «En pausa por impago»; la hecha no se toca.';
end $$;

-- ── 3 · Qué se pregunta ──────────────────────────────────────────────────────
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$ declare a uuid := 'c0e20000-0000-4000-8000-0000000000e0'; l jsonb; begin
  l := public.conta_cliente_suspension_pedir(a, 'tarea', pg_temp.k('ficha'));
  if jsonb_array_length(l) <> 1 or l -> 0 ->> 'cliente' <> 'Cliente SUS2 Suspendido' or (l -> 0 ->> 'deuda_cent')::int <> 10600 then raise exception 'PRUEBA SUS2 · 3a: tarea da %.', l; end if;
  if jsonb_array_length(public.conta_cliente_suspension_pedir(a, 'etapa', pg_temp.k('ficha'))) <> 1 then raise exception 'PRUEBA SUS2 · 3b: etapa no pregunta.'; end if;
  if jsonb_array_length(public.conta_cliente_suspension_pedir(a, 'tarea', pg_temp.k('otra'))) <> 0 then raise exception 'PRUEBA SUS2 · 3c: otra ficha pregunta.'; end if;
  l := public.conta_cliente_suspension_pedir_presentar(array[pg_temp.k('empresa_cliente'), 'c0e20000-0000-4000-8000-0000000000e3']::uuid[]);
  if jsonb_array_length(l) <> 1 or (l -> 0 ->> 'empresa_cliente')::uuid <> pg_temp.k('empresa_cliente') then raise exception 'PRUEBA SUS2 · 3d: presentar da %.', l; end if;
  begin
    perform public.conta_cliente_suspension_pedir(gen_random_uuid(), 'tarea', pg_temp.k('ficha'));
    raise exception 'PRUEBA SUS2 · 3e: se pregunta en otra cuenta.';
  exception when sqlstate 'P0002' then null;
  end;
  raise notice 'PRUEBA SUS2 · 3: pregunta en la ficha del cliente (tarea y etapa) y al presentar su empresa (NIF casado); en otra, no.';
end $$;

-- ── 4 · El motivo ────────────────────────────────────────────────────────────
do $$ declare n int; begin
  begin
    perform public.conta_cliente_suspension_motivo(array[pg_temp.k('viva')], 'tarea', ' x ', 'Preparar el 111');
    raise exception 'PRUEBA SUS2 · 4a: vale sin motivo.';
  exception when sqlstate '22023' then null;
  end;
  begin
    perform public.conta_cliente_suspension_motivo(array[gen_random_uuid()], 'tarea', 'Motivo cualquiera', null);
    raise exception 'PRUEBA SUS2 · 4b: se apunta en una suspensión que no está.';
  exception when sqlstate 'P0002' then null;
  end;
  n := public.conta_cliente_suspension_motivo(array[pg_temp.k('viva')], 'presentar', 'Vence hoy y hay recargo si no', '303 · 4T 2026');
  if n <> 1 then raise exception 'PRUEBA SUS2 · 4c: apunta %.', n; end if;
  if not exists (select 1 from jsonb_array_elements(public.conta_cliente_suspension_historial('c0e20000-0000-4000-8000-0000000000e0', pg_temp.k('cliente'))) x
                  where x ->> 'tipo' = 'motivo') then raise exception 'PRUEBA SUS2 · 4e: el historial no lo trae.'; end if;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);
do $$ begin
  if not exists (select 1 from public.conta_cliente_suspension_evento where suspension_id = pg_temp.k('viva') and tipo = 'motivo'
                    and texto like 'Presentación a Hacienda con el cliente suspendido (303 · 4T 2026), por %. Motivo: Vence hoy y hay recargo si no') then
    raise exception 'PRUEBA SUS2 · 4d: la línea de tiempo no dice el motivo.';
  end if;
  raise notice 'PRUEBA SUS2 · 4: sin motivo no; con motivo queda en la línea de tiempo.';
end $$;

-- ── 5 · Apagar y encender ────────────────────────────────────────────────────
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$ declare r jsonb; begin
  r := public.conta_cliente_suspension_bloqueos_guardar('c0e20000-0000-4000-8000-0000000000e3', '{"motivo_presentar": true}');
  if (r ->> 'tareas_movidas')::int <> 2 then raise exception 'PRUEBA SUS2 · 5a: apagar la pausa da %.', r; end if;
  if jsonb_array_length(public.conta_cliente_suspension_pedir('c0e20000-0000-4000-8000-0000000000e0', 'tarea', pg_temp.k('ficha'))) <> 0 then
    raise exception 'PRUEBA SUS2 · 5b: apagado, sigue preguntando.';
  end if;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);
do $$ begin
  if (select estado from public.conta_crm_tarea where id = pg_temp.k('t1')) <> 'en_curso' then raise exception 'PRUEBA SUS2 · 5c: la de en curso no vuelve.'; end if;
  if not exists (select 1 from public.conta_crm_tarea where id = pg_temp.k('t2') and estado = 'esperando' and esperando_motivo = 'Falta el DNI'
                    and esperando_hasta > now() and pausa_suspension_id is null and pausa_antes is null) then
    raise exception 'PRUEBA SUS2 · 5d: la que esperaba no vuelve con su motivo.';
  end if;
end $$;
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$ declare r jsonb; begin
  r := public.conta_cliente_suspension_bloqueos_guardar('c0e20000-0000-4000-8000-0000000000e3', '{"motivo_presentar": true, "pausar_tareas": true}');
  if (r ->> 'tareas_movidas')::int <> 2 or (r ->> 'en_pausa')::int <> 2 then raise exception 'PRUEBA SUS2 · 5e: encenderla da %.', r; end if;
  raise notice 'PRUEBA SUS2 · 5: apagar devuelve las tareas como estaban; encender las vuelve a pausar.';
end $$;
reset role;
select set_config('request.jwt.claims', '', true);

-- ── 6 · Al pagar vuelven solas ───────────────────────────────────────────────
update public.conta_crm_tarea set estado = 'pendiente' where id = pg_temp.k('t1');
update public.conta_recibo_control set estado = 'pagado' where id = pg_temp.k('r0');
do $$ begin
  if not exists (select 1 from public.conta_cliente_suspension where id = pg_temp.k('viva') and levantada_como = 'pago') then raise exception 'PRUEBA SUS2 · 6a: no se reactiva.'; end if;
  if not exists (select 1 from public.conta_crm_tarea where id = pg_temp.k('t2') and estado = 'esperando' and esperando_motivo = 'Falta el DNI' and pausa_suspension_id is null) then
    raise exception 'PRUEBA SUS2 · 6b: la que esperaba no vuelve.';
  end if;
  if not exists (select 1 from public.conta_crm_tarea where id = pg_temp.k('t1') and estado = 'pendiente' and pausa_suspension_id is null and pausa_antes is null) then
    raise exception 'PRUEBA SUS2 · 6c: la que se movió a mano no se queda como la dejaron.';
  end if;
  if not exists (select 1 from public.conta_cliente_suspension_evento where suspension_id = pg_temp.k('viva') and tipo = 'tareas_vuelta' and texto like '1 tarea vuelve%') then
    raise exception 'PRUEBA SUS2 · 6d: la línea de tiempo no dice las que vuelven.';
  end if;
  raise notice 'PRUEBA SUS2 · 6: al pagar vuelven solas; la movida a mano se queda como la dejaron.';
end $$;

-- ── 7 · Las de dentro, no ────────────────────────────────────────────────────
do $$ begin
  if has_function_privilege('authenticated', 'public._conta_cliente_tareas_pausar(uuid)', 'execute')
     or has_function_privilege('authenticated', 'public._conta_cliente_tareas_reanudar(uuid)', 'execute')
     or has_function_privilege('authenticated', 'public._conta_suspension_ajuste_si(uuid,text)', 'execute')
     or has_function_privilege('anon', 'public.conta_cliente_suspension_motivo(uuid[],text,text,text)', 'execute') then
    raise exception 'PRUEBA SUS2 · 7: alguien llama a lo de dentro.';
  end if;
  raise notice 'PRUEBA SUS2 · 7: solo las funciones de la pantalla, y con sesión.';
end $$;

-- ── 8 · La vuelta atrás ──────────────────────────────────────────────────────
do $$
declare a uuid := 'c0e20000-0000-4000-8000-0000000000e0'; e uuid := 'c0e20000-0000-4000-8000-0000000000e3'; v uuid; r1 uuid;
begin
  update public.conta_recibo_control set estado = 'devuelto' where id = pg_temp.k('r0');
  insert into public.conta_recibo_control (account_id, company_id, party_id, mes, estado, devuelto_cent)
  values (a, e, pg_temp.k('cliente'), to_char(date_trunc('month', (now() at time zone 'Europe/Madrid')::date) - interval '1 month', 'YYYY-MM'), 'devuelto', 10600) returning id into r1;
  insert into public.conta_recobro_suspension (account_id, company_id, recibo_id, para, quien_nombre, importe_cent)
  values (a, e, r1, 'cliente@example.invalid', 'Persona SUS2', 10600) returning id into v;
  update public.conta_recobro_suspension set estado = 'enviado' where id = v;
  if (select count(*) from public.conta_crm_tarea where pausa_suspension_id is not null and registro_id = pg_temp.k('ficha')) <> 2 then
    raise exception 'PRUEBA SUS2 · 8a: la segunda suspensión no pausa.';
  end if;
end $$;
\i supabase/vuelta-atras/20261214T2142_sus2_pedir_motivo_comun.down.sql
\i supabase/vuelta-atras/20261214T2141_sus2_pedir_motivo.down.sql
do $$ begin
  if exists (select 1 from pg_trigger where tgname = 'conta_cliente_suspension_tareas') then raise exception 'PRUEBA SUS2 · 8b: sigue el disparador.'; end if;
  if to_regprocedure('public.conta_cliente_suspension_pedir(uuid,text,uuid)') is not null
     or exists (select 1 from information_schema.columns where table_name = 'conta_crm_tarea' and column_name = 'pausa_antes') then
    raise exception 'PRUEBA SUS2 · 8c: siguen funciones o columnas.';
  end if;
  if (select estado from public.conta_crm_tarea where id = pg_temp.k('t1')) <> 'pendiente'
     or (select esperando_motivo from public.conta_crm_tarea where id = pg_temp.k('t2')) <> 'Falta el DNI' then
    raise exception 'PRUEBA SUS2 · 8d: las tareas no quedan como estaban.';
  end if;
  raise notice 'PRUEBA SUS2 · 8: la vuelta atrás lo quita todo y devuelve las tareas.';
end $$;

rollback;
