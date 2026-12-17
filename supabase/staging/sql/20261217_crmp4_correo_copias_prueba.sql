-- supabase/staging/sql/20261217_crmp4_correo_copias_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba del CRM P4 (20261217T1900_crmp4_correo_copias), que el ensayo pone
-- delante en la misma sesión. Todo en una transacción con ROLLBACK. Nombra lo nuevo: las columnas
-- public.conta_crm_canal_mensaje.cc y .cco, public._conta_crm_correos_limpios(text[],text) y
-- public.conta_crm_mandar_correo_copias(uuid,text,text[],text[]).
--
-- En la cuenta A de la semilla C01 (a1, con un buzón conectado inventado) y la B (b1). Todo inventado (T11). Por sus
-- CAMINOS: sin copias, el correo sale igual que antes (cc y cco nulos); con copias, quedan limpias (minúsculas, sin
-- repetir, sin el destinatario y sin repetir en CCO lo que va en CC) en el mismo mensaje de la cola; una dirección mala
-- o más de 20 paran sin dejar nada en la cola; la otra cuenta no escribe a una ficha de la A; el anónimo no llega.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CRM P4: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_mandar_correo_copias(uuid,text,text[],text[])') is null then raise exception 'PRUEBA CRM P4 · 0: falta la 1900 delante.'; end if;
end $$;

-- 0 · Lo de partida (como postgres): un buzón conectado de a1 y una ficha con correo.
create temporary table crmp4 (k text primary key, ref uuid) on commit drop;
grant all on crmp4 to authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; a1 constant uuid := 'c01a0000-0000-4000-8000-0000000000a1'; v uuid; o uuid;
begin
  delete from public.conta_crm_canal_buzon where account_id = a and user_id = a1 and compartido is not true;
  insert into public.conta_crm_canal_buzon (account_id, user_id, correo, estado) values (a, a1, 'despacho.p4@ejemplo.invalid', 'conectada');
  insert into public.conta_crm_objeto (account_id, clave, nombre, nombre_plural) values (a, 'crmp4_prueba', 'Prueba', 'Pruebas') returning id into o;
  insert into public.conta_crm_registro (account_id, objeto_id, titulo, responsable_id, correo)
  values (a, o, 'Copias Inventada', a1, 'Cliente.P4@ejemplo.invalid') returning id into v;
  insert into crmp4 values ('ficha', v);
end $$;

set local role authenticated;

-- 1 · a1: sin copias, como antes; con copias, limpias y en el mismo mensaje.
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$
declare v_ficha uuid; v_id uuid; r record; v_n int;
begin
  select ref into v_ficha from crmp4 where k = 'ficha';
  v_id := public.conta_crm_mandar_correo_copias(v_ficha, 'Sin copias.', null, '{}');
  select * into r from public.conta_crm_canal_mensaje where id = v_id;
  if r.estado <> 'pendiente' or r.direccion <> 'salida' or r.cc is not null or r.cco is not null then
    raise exception 'PRUEBA CRM P4 · 1a: sin copias no queda como antes: % % % %', r.estado, r.direccion, r.cc, r.cco;
  end if;

  v_id := public.conta_crm_mandar_correo_copias(v_ficha, 'Con copias.',
    array[' Copia.Uno@Ejemplo.invalid ', 'copia.uno@ejemplo.invalid', 'cliente.p4@ejemplo.invalid', 'copia.dos@ejemplo.invalid', ''],
    array['copia.dos@ejemplo.invalid', 'Oculta@ejemplo.invalid', 'CLIENTE.P4@ejemplo.invalid']);
  select * into r from public.conta_crm_canal_mensaje where id = v_id;
  if r.cc is distinct from array['copia.uno@ejemplo.invalid', 'copia.dos@ejemplo.invalid'] or r.cco is distinct from array['oculta@ejemplo.invalid'] then
    raise exception 'PRUEBA CRM P4 · 1b: copias sin limpiar: cc % · cco %', r.cc, r.cco;
  end if;
  if r.texto <> 'Con copias.' or r.estado <> 'pendiente' then raise exception 'PRUEBA CRM P4 · 1c: el mensaje no es el de la cola: %', row_to_json(r); end if;

  -- Una dirección mala o más de 20: para y no deja nada en la cola.
  select count(*) into v_n from public.conta_crm_canal_mensaje m join public.conta_crm_canal_conversacion c on c.id = m.conversacion_id where c.registro_id = v_ficha;
  begin
    perform public.conta_crm_mandar_correo_copias(v_ficha, 'Mala.', array['no es un correo'], null);
    raise exception 'PRUEBA CRM P4 · 1d: ha aceptado «no es un correo».';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.conta_crm_mandar_correo_copias(v_ficha, 'Muchas.', null, array(select 'x' || g || '@ejemplo.invalid' from generate_series(1, 21) g));
    raise exception 'PRUEBA CRM P4 · 1e: ha aceptado 21 en CCO.';
  exception when invalid_parameter_value then null;
  end;
  if (select count(*) from public.conta_crm_canal_mensaje m join public.conta_crm_canal_conversacion c on c.id = m.conversacion_id where c.registro_id = v_ficha) <> v_n then
    raise exception 'PRUEBA CRM P4 · 1f: un envío parado ha dejado algo en la cola.';
  end if;
end $$;

-- 2 · La otra cuenta (b1) no escribe a una ficha de la A; el anónimo no llega.
select set_config('request.jwt.claims', json_build_object('sub', 'c01b0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
do $$
declare v_ficha uuid;
begin
  select ref into v_ficha from crmp4 where k = 'ficha';
  begin
    perform public.conta_crm_mandar_correo_copias(v_ficha, 'Intrusa.', array['copia@ejemplo.invalid'], null);
    raise exception 'PRUEBA CRM P4 · 2a: la otra cuenta ha escrito a una ficha de la A.';
  exception when insufficient_privilege then null;
  end;
  if has_function_privilege('anon', 'public.conta_crm_mandar_correo_copias(uuid,text,text[],text[])', 'execute') then raise exception 'PRUEBA CRM P4 · 2b: el anónimo puede mandar.'; end if;
end $$;
select set_config('request.jwt.claims', '', true);
reset role;

rollback;
