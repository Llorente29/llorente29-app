-- supabase/staging/sql/20261214_crm19_horarios_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba del CRM19 (20261214T1235_crm19_horarios y
-- 20261214T1236_crm19_ausencias_reparto), que el ensayo pone delante en la misma sesión. Todo en una transacción con
-- ROLLBACK. Nombra lo que cambia o añade: public._conta_crm_cola_gente, public._conta_crm_cola_repartir,
-- public._conta_crm_avisar, public._conta_crm_mi_gente y lo nuevo: public.conta_crm_horario_cuenta,
-- public.conta_crm_horario, public.conta_crm_ausencia, public._conta_crm_fuera(uuid,uuid,timestamptz),
-- public._conta_crm_suplente_de(uuid,uuid), public._conta_crm_cubro(), public.conta_crm_horarios(uuid),
-- public.conta_crm_horario_guardar(uuid,uuid,jsonb,text), public.conta_crm_ausencia_guardar(uuid,uuid,jsonb),
-- public.conta_crm_ausencia_quitar(uuid,uuid) y public.conta_crm_ausencia_volver(uuid,uuid).
--
-- Cuenta A de la semilla C01 (a1 administrador; a6, a7 y a8 en la cola «Altas CRM19», encargado a1) y la B (b1).
--   1 · Ausencia con suplente: a6 de vacaciones hoy, le cubre a7. La pausa se pone sola: a6 sale «De vacaciones hoy» y
--       no recibe; las fichas van a a7 y a8. El texto de guardar dice qué pasa.
--   2 · Avisos: lo que le llega a a6 le llega también a a7 («Cubres a …»). Lo que ve a7 (Técnico): la conversación de a6
--       mientras le cubre; al quitar la ausencia, ya no. Deshacer el quitar.
--   3 · Horario: el despacho solo abre un día que no es hoy → todos «Fuera de horario»; el reparto sigue por turnos
--       (lo verán al empezar), no se lo carga todo al encargado. a8 con horario propio de todo el día: solo a8 recibe.
--   4 · Despacho cerrado hoy: nadie recibe, va al encargado; con el encargado ausente y suplente, al suplente.
--   5 · Permisos: un Técnico apunta su ausencia, no la de otro ni el cierre del despacho; ni el horario del despacho.
--       Dos ausencias que se pisan, no. La otra cuenta no lee nada.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CRM19: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_ausencia_guardar(uuid,uuid,jsonb)') is null then raise exception 'PRUEBA CRM19 · 0: falta la 1235 delante.'; end if;
end $$;

create temporary table crm19 (k text primary key, ref uuid) on commit drop;
grant all on crm19 to authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_obj uuid;
begin
  delete from public.conta_crm_rol where account_id = a;
  delete from public.conta_crm_rol_def where account_id = a;
  delete from public.conta_crm_canal_wa_regla where account_id = a;
  delete from public.conta_crm_canal_cola where account_id = a;
  delete from public.conta_crm_horario where account_id = a;
  delete from public.conta_crm_horario_cuenta where account_id = a;
  delete from public.conta_crm_ausencia where account_id = a;
  update public.user_profiles set active = true where account_id = a and user_id in
    ('c01a0000-0000-4000-8000-0000000000a6', 'c01a0000-0000-4000-8000-0000000000a7', 'c01a0000-0000-4000-8000-0000000000a8');
  insert into public.conta_crm_objeto (account_id, clave, nombre, nombre_plural) values (a, 'crm19_prueba', 'Prueba', 'Pruebas') returning id into v_obj;
  insert into crm19 values ('obj', v_obj);
end $$;

-- Una ficha nueva sin dueño; devuelve a quién ha ido: 'a6', 'a1'… o '-' si a nadie.
create or replace function pg_temp.ficha(p_k text) returns text language plpgsql as $$
declare v uuid; v_resp uuid;
begin
  insert into public.conta_crm_registro (account_id, objeto_id, titulo) values ('c01a0000-0000-4000-8000-00000000000a', (select ref from crm19 where k = 'obj'), 'Ficha ' || p_k)
  returning id into v;
  insert into crm19 values (p_k, v);
  select responsable_id into v_resp from public.conta_crm_registro where id = v;
  return coalesce(right(v_resp::text, 2), '-');
end $$;
grant execute on function pg_temp.ficha(text) to authenticated;
create or replace function pg_temp.por_que(p_user text) returns text language sql as $$
  select g ->> 'por_que_no' from jsonb_array_elements(public.conta_crm_colas('c01a0000-0000-4000-8000-00000000000a') -> 'colas' -> 0 -> 'personas') g
   where g ->> 'user_id' like '%' || p_user
$$;
grant execute on function pg_temp.por_que(text) to authenticated;
create or replace function pg_temp.hoy() returns date language sql as $$ select (now() at time zone 'Europe/Madrid')::date $$;
grant execute on function pg_temp.hoy() to authenticated;

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);

-- 1 · Ausencia con suplente: la pausa se pone sola.
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v jsonb; v_seq text;
begin
  v := public.conta_crm_cola_guardar(a, null, jsonb_build_object('nombre', 'Altas CRM19', 'canales', '["fichas"]'::jsonb, 'reparto', 'turnos',
         'encargado', 'c01a0000-0000-4000-8000-0000000000a1',
         'personas', '[{"user_id":"c01a0000-0000-4000-8000-0000000000a6"},{"user_id":"c01a0000-0000-4000-8000-0000000000a7"},{"user_id":"c01a0000-0000-4000-8000-0000000000a8"}]'::jsonb));
  insert into crm19 values ('cola', (v ->> 'id')::uuid);
  if pg_temp.por_que('a6') is not null then raise exception 'PRUEBA CRM19 · 1a: sin ausencias a6 sale «%».', pg_temp.por_que('a6'); end if;
  v := public.conta_crm_ausencia_guardar(a, null, jsonb_build_object('user_id', 'c01a0000-0000-4000-8000-0000000000a6', 'tipo', 'vacaciones',
         'desde', pg_temp.hoy(), 'hasta', pg_temp.hoy(), 'suplente', 'c01a0000-0000-4000-8000-0000000000a7'));
  insert into crm19 values ('aus6', (v ->> 'id')::uuid);
  if v ->> 'texto' not like '%, de vacaciones el __/__. No recibe nada de su cola esos días. Le cubre %: le llegan sus avisos y ve lo suyo. Empieza hoy.' then
    raise exception 'PRUEBA CRM19 · 1b: el texto de guardar (%).', v ->> 'texto';
  end if;
  if pg_temp.por_que('a6') <> 'De vacaciones hoy' then raise exception 'PRUEBA CRM19 · 1c: a6 sale «%».', pg_temp.por_que('a6'); end if;
  v_seq := pg_temp.ficha('f1') || pg_temp.ficha('f2') || pg_temp.ficha('f3');
  if v_seq not in ('a7a8a7', 'a8a7a8') then raise exception 'PRUEBA CRM19 · 1d: con a6 de vacaciones el reparto da %', v_seq; end if;
  v := public.conta_crm_horarios(a);
  if (select f ->> 'cubre' from jsonb_array_elements(v -> 'fuera') f where f ->> 'user_id' like '%a6') not like '%a7' then
    raise exception 'PRUEBA CRM19 · 1e: conta_crm_horarios no dice que a7 cubre a a6 (%).', v -> 'fuera';
  end if;
end $$;

-- 2 · Avisos al suplente y lo que ve. c6 es de a6; c8 de a8.
reset role;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v uuid;
begin
  insert into public.conta_crm_canal_conversacion (account_id, canal, contacto, responsable) values (a, 'whatsapp', '+34000000006', 'c01a0000-0000-4000-8000-0000000000a6') returning id into v;
  insert into crm19 values ('c6', v);
  insert into public.conta_crm_canal_conversacion (account_id, canal, contacto, responsable) values (a, 'whatsapp', '+34000000008', 'c01a0000-0000-4000-8000-0000000000a8') returning id into v;
  insert into crm19 values ('c8', v);
  perform public._conta_crm_avisar(a, 'c01a0000-0000-4000-8000-0000000000a6', 'Cliente CRM19 espera', 'conversacion', (select ref from crm19 where k = 'c6'));
  if not exists (select 1 from public.conta_crm_aviso where account_id = a and user_id = 'c01a0000-0000-4000-8000-0000000000a6' and texto = 'Cliente CRM19 espera') then
    raise exception 'PRUEBA CRM19 · 2a: a6 se ha quedado sin su aviso.';
  end if;
  if not exists (select 1 from public.conta_crm_aviso where account_id = a and user_id = 'c01a0000-0000-4000-8000-0000000000a7' and texto like 'Cubres a %: Cliente CRM19 espera') then
    raise exception 'PRUEBA CRM19 · 2b: el suplente no se ha enterado.';
  end if;
  perform public._conta_crm_avisar(a, 'c01a0000-0000-4000-8000-0000000000a8', 'Otro CRM19', 'conversacion', (select ref from crm19 where k = 'c8'));
  if (select count(*) from public.conta_crm_aviso where account_id = a and texto like '%Otro CRM19') <> 1 then
    raise exception 'PRUEBA CRM19 · 2c: el aviso de quien está ha ido a más gente.';
  end if;
end $$;
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a7', 'role', 'authenticated')::text, true);
do $$ begin
  if not exists (select 1 from public.conta_crm_canal_conversacion where id = (select ref from crm19 where k = 'c6')) then
    raise exception 'PRUEBA CRM19 · 2d: el suplente (Técnico) no ve la conversación de quien cubre.';
  end if;
  if exists (select 1 from public.conta_crm_canal_conversacion where id = (select ref from crm19 where k = 'c8')) then
    raise exception 'PRUEBA CRM19 · 2e: el suplente ve también la de otro.';
  end if;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$
declare v jsonb;
begin
  v := public.conta_crm_ausencia_quitar('c01a0000-0000-4000-8000-00000000000a', (select ref from crm19 where k = 'aus6'));
  if v ->> 'texto' not like 'Ausencia quitada: % vuelve a contar como presente el __/__.' then raise exception 'PRUEBA CRM19 · 2f: %', v ->> 'texto'; end if;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a7', 'role', 'authenticated')::text, true);
do $$ begin
  if exists (select 1 from public.conta_crm_canal_conversacion where id = (select ref from crm19 where k = 'c6')) then
    raise exception 'PRUEBA CRM19 · 2g: quitada la ausencia, a7 sigue viendo lo de a6.';
  end if;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$ begin
  perform public.conta_crm_ausencia_volver('c01a0000-0000-4000-8000-00000000000a', (select ref from crm19 where k = 'aus6'));
  if pg_temp.por_que('a6') <> 'De vacaciones hoy' then raise exception 'PRUEBA CRM19 · 2h: deshacer no ha vuelto a poner la ausencia.'; end if;
  perform public.conta_crm_ausencia_quitar('c01a0000-0000-4000-8000-00000000000a', (select ref from crm19 where k = 'aus6'));
end $$;

-- 3 · Horario: nadie en horario → por turnos igual; a8 con horario propio de todo el día → solo a8.
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v jsonb; v_otro int; v_seq text;
begin
  v_otro := (extract(isodow from now() at time zone 'Europe/Madrid')::int % 7) + 1;
  v := public.conta_crm_horario_guardar(a, null, jsonb_build_array(jsonb_build_object('dia', v_otro, 'desde', '9:00', 'hasta', '14:00'),
         jsonb_build_object('dia', v_otro, 'desde', '15:00', 'hasta', '18:00')), 'Europe/Madrid');
  if v ->> 'texto' <> 'Horario del despacho guardado: 1 día a la semana. Fuera de él no se le reparte nada de las colas.' then raise exception 'PRUEBA CRM19 · 3a: %', v ->> 'texto'; end if;
  if pg_temp.por_que('a6') <> 'Fuera de horario' or pg_temp.por_que('a7') <> 'Fuera de horario' then raise exception 'PRUEBA CRM19 · 3b: a6 «%», a7 «%».', pg_temp.por_que('a6'), pg_temp.por_que('a7'); end if;
  v_seq := pg_temp.ficha('f4');
  if v_seq = 'a1' or v_seq = '-' then raise exception 'PRUEBA CRM19 · 3c: de noche se lo ha llevado % (tenía que seguir por turnos).', v_seq; end if;
  if (select asignado_motivo from public.conta_crm_registro where id = (select ref from crm19 where k = 'f4')) not like '%(nadie en horario: lo verá al empezar)' then
    raise exception 'PRUEBA CRM19 · 3d: el motivo no lo dice.';
  end if;
  begin
    perform public.conta_crm_horario_guardar(a, null, '[{"dia":1,"desde":"9:00","hasta":"14:00"},{"dia":1,"desde":"13:00","hasta":"18:00"}]'::jsonb);
    raise exception 'PRUEBA CRM19 · 3e: dos tramos que se pisan.';
  exception when invalid_parameter_value then null;
  end;
  perform public.conta_crm_horario_guardar(a, 'c01a0000-0000-4000-8000-0000000000a8',
    (select jsonb_agg(jsonb_build_object('dia', d, 'desde', '0:00', 'hasta', '23:59')) from generate_series(1, 7) d));
  v_seq := pg_temp.ficha('f5') || pg_temp.ficha('f6');
  if v_seq <> 'a8a8' then raise exception 'PRUEBA CRM19 · 3f: con solo a8 en horario va a %', v_seq; end if;
  perform public.conta_crm_horario_guardar(a, 'c01a0000-0000-4000-8000-0000000000a8', '[]'::jsonb);
  perform public.conta_crm_horario_guardar(a, null, '[]'::jsonb);
end $$;

-- 4 · Despacho cerrado: al encargado; el encargado ausente con suplente, al suplente.
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v jsonb; v_seq text;
begin
  v := public.conta_crm_ausencia_guardar(a, null, jsonb_build_object('tipo', 'festivo', 'desde', pg_temp.hoy(), 'nota', 'Navidad'));
  if v ->> 'texto' not like 'Despacho cerrado el __/__. Nadie recibe nada de las colas esos días. Empieza hoy.' then raise exception 'PRUEBA CRM19 · 4a: %', v ->> 'texto'; end if;
  if pg_temp.por_que('a7') <> 'Despacho cerrado: Navidad' then raise exception 'PRUEBA CRM19 · 4b: a7 sale «%».', pg_temp.por_que('a7'); end if;
  v_seq := pg_temp.ficha('f7');
  if v_seq <> 'a1' then raise exception 'PRUEBA CRM19 · 4c: con el despacho cerrado va a % (al encargado).', v_seq; end if;
  perform public.conta_crm_ausencia_guardar(a, null, jsonb_build_object('user_id', 'c01a0000-0000-4000-8000-0000000000a1', 'tipo', 'permiso',
         'desde', pg_temp.hoy(), 'suplente', 'c01a0000-0000-4000-8000-0000000000a8'));
  v_seq := pg_temp.ficha('f8');
  if v_seq <> 'a8' then raise exception 'PRUEBA CRM19 · 4d: con el encargado de permiso va a % (a su suplente).', v_seq; end if;
  perform public.conta_crm_ausencia_quitar(a, x.id) from public.conta_crm_ausencia x where x.account_id = a and x.quitada_at is null;
end $$;

-- 5 · Permisos y la otra cuenta.
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a7', 'role', 'authenticated')::text, true);
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
begin
  perform public.conta_crm_ausencia_guardar(a, null, jsonb_build_object('user_id', 'c01a0000-0000-4000-8000-0000000000a7', 'tipo', 'formacion',
         'desde', pg_temp.hoy() + 10, 'hasta', pg_temp.hoy() + 11));
  begin
    perform public.conta_crm_ausencia_guardar(a, null, jsonb_build_object('user_id', 'c01a0000-0000-4000-8000-0000000000a7', 'desde', pg_temp.hoy() + 11));
    raise exception 'PRUEBA CRM19 · 5a: dos ausencias que se pisan.';
  exception when unique_violation then null;
  end;
  begin
    perform public.conta_crm_ausencia_guardar(a, null, jsonb_build_object('user_id', 'c01a0000-0000-4000-8000-0000000000a6', 'desde', pg_temp.hoy()));
    raise exception 'PRUEBA CRM19 · 5b: un Técnico apunta la ausencia de otro.';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.conta_crm_ausencia_guardar(a, null, jsonb_build_object('tipo', 'festivo', 'desde', pg_temp.hoy()));
    raise exception 'PRUEBA CRM19 · 5c: un Técnico cierra el despacho.';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.conta_crm_horario_guardar(a, null, '[]'::jsonb);
    raise exception 'PRUEBA CRM19 · 5d: un Técnico cambia el horario del despacho.';
  exception when insufficient_privilege then null;
  end;
  perform public.conta_crm_horario_guardar(a, 'c01a0000-0000-4000-8000-0000000000a7', '[{"dia":1,"desde":"8:00","hasta":"15:00"}]'::jsonb);
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'c01b0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
do $$ begin
  begin
    perform public.conta_crm_horarios('c01a0000-0000-4000-8000-00000000000a');
    raise exception 'PRUEBA CRM19 · 5e: la otra cuenta lee los horarios.';
  exception when insufficient_privilege then null;
  end;
  if exists (select 1 from public.conta_crm_ausencia where account_id = 'c01a0000-0000-4000-8000-00000000000a') then
    raise exception 'PRUEBA CRM19 · 5f: la otra cuenta ve ausencias.';
  end if;
  if has_table_privilege('anon', 'public.conta_crm_ausencia', 'select') then raise exception 'PRUEBA CRM19 · 5g: el anónimo lee las ausencias.'; end if;
end $$;
select set_config('request.jwt.claims', '', true);
reset role;

rollback;
