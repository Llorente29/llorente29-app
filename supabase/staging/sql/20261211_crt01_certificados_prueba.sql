-- supabase/staging/sql/20261211_crt01_certificados_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba del CRT01 (20261211T2125_crt01_certificados), que el ensayo pone
-- delante en la misma sesión. Todo en una transacción con ROLLBACK. Nombra lo nuevo: public.conta_cert_ajuste,
-- public.conta_cert_certificado, public.conta_cert_apoderamiento, public.conta_cert_notificacion,
-- public.conta_cert_aviso, public.conta_cert_ficha(uuid,uuid), public.conta_cert_caducidades(uuid,integer),
-- public.conta_cert_apoderamientos_pendientes(uuid), public.conta_cert_bandeja(uuid,timestamptz),
-- public.conta_cert_notificacion_alta(uuid,jsonb), public.conta_cert_plazo_propuesto(uuid),
-- public.conta_cert_abrir(uuid,date,text,uuid), public.conta_cert_contestar(uuid),
-- public.conta_cert_pedir_apoderamiento(uuid,uuid,text) y public.conta_cert_pasada().
--
-- En la cuenta A de la semilla C01, con a1 (administrador). Por sus CAMINOS:
--   1. El despacho marca qué servicio es «vigilancia»; un cliente inventado lo tiene en una línea (solo se lee).
--   2. Sin apoderamiento sale en «pendientes»; pedido, sale como pedido; vigente, desaparece.
--   3. Un certificado a 20 días: la pasada crea UNA tarea de renovación y no la repite; sale en caducidades. El
--      caducado hace meses también sale (no se esconde). Un texto con un bloque PEM se rechaza.
--   4. Una notificación entra a mano; el agente no la duplica con su referencia. Sin persona NO se abre (nada se
--      abre solo). a1 la abre con el plazo propuesto: queda quién, el plazo y la tarea. Contestada: tarea cerrada.
--   5. Una sin abrir con la fecha pasada se ve como «caducada» en la bandeja, sin escribir nada.
--   6. x6, de otra cuenta, no ve nada.
--   7. La vuelta atrás quita lo nuevo y deja las tareas del CRM.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CRT01: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_cert_abrir(uuid,date,text,uuid)') is null then raise exception 'PRUEBA CRT01 · 0: falta la 2125 delante.'; end if;
end $$;

create temp table _p (clave text primary key, id uuid) on commit drop;
grant all on _p to authenticated;

-- 0 · La preparación, como el servidor: un cliente inventado, un servicio y su línea.
insert into _p values ('cli', gen_random_uuid()), ('cli2', gen_random_uuid()), ('serv', gen_random_uuid());
insert into public.party (id, account_id, name) values
  ((select id from _p where clave = 'cli'), 'c01a0000-0000-4000-8000-00000000000a', 'Cliente Inventado CRT01, S.L.'),
  ((select id from _p where clave = 'cli2'), 'c01a0000-0000-4000-8000-00000000000a', 'Otro Cliente Inventado CRT01');
insert into public.conta_servicio (id, account_id, company_id, clave, nombre, forma)
select (select id from _p where clave = 'serv'), c.account_id, c.id, 'crt01-vigilancia', 'Vigilancia de notificaciones (prueba)', 'fijo_mes'
  from public.company c where c.account_id = 'c01a0000-0000-4000-8000-00000000000a' order by c.created_at limit 1;
insert into public.conta_linea (account_id, company_id, party_id, servicio_id, origen, desde)
select s.account_id, s.company_id, (select id from _p where clave = 'cli'), s.id, 'manual', date_trunc('month', now())::date - interval '1 month'
  from public.conta_servicio s where s.id = (select id from _p where clave = 'serv');

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);

-- 1 · El despacho dice qué servicio es la vigilancia.
insert into public.conta_cert_ajuste (account_id, servicios_vigilancia, responsable_id)
values ('c01a0000-0000-4000-8000-00000000000a', array[(select id from _p where clave = 'serv')], 'c01a0000-0000-4000-8000-0000000000a1');
do $$ begin
  if not (select vigilancia from public._conta_cert_contratado('c01a0000-0000-4000-8000-00000000000a') where party_id = (select id from _p where clave = 'cli')) then
    raise exception 'PRUEBA CRT01 · 1: la línea de vigilancia no se lee como contratada.';
  end if;
end $$;

-- 2 · Apoderamientos pendientes.
do $$ declare v text; begin
  select que_pasa into v from public.conta_cert_apoderamientos_pendientes('c01a0000-0000-4000-8000-00000000000a') where party_id = (select id from _p where clave = 'cli');
  if v is distinct from 'nunca' then raise exception 'PRUEBA CRT01 · 2: sin apoderamiento debía salir «nunca», sale %.', v; end if;
  perform public.conta_cert_pedir_apoderamiento('c01a0000-0000-4000-8000-00000000000a', (select id from _p where clave = 'cli'));
  perform public.conta_cert_pedir_apoderamiento('c01a0000-0000-4000-8000-00000000000a', (select id from _p where clave = 'cli'));
  if (select count(*) from public.conta_cert_apoderamiento where party_id = (select id from _p where clave = 'cli')) <> 1 then
    raise exception 'PRUEBA CRT01 · 2: pedirlo dos veces no puede dejar dos filas.';
  end if;
  select que_pasa into v from public.conta_cert_apoderamientos_pendientes('c01a0000-0000-4000-8000-00000000000a') where party_id = (select id from _p where clave = 'cli');
  if v is distinct from 'pedido' then raise exception 'PRUEBA CRT01 · 2: pedido debía salir «pedido», sale %.', v; end if;
  update public.conta_cert_apoderamiento set estado = 'vigente', desde = current_date, hasta = current_date + 365
   where party_id = (select id from _p where clave = 'cli');
  if exists (select 1 from public.conta_cert_apoderamientos_pendientes('c01a0000-0000-4000-8000-00000000000a') where party_id = (select id from _p where clave = 'cli')) then
    raise exception 'PRUEBA CRT01 · 2: con el apoderamiento vigente no puede salir en pendientes.';
  end if;
end $$;

-- 3 · Certificados y caducidades.
insert into _p values ('cert', gen_random_uuid()), ('viejo', gen_random_uuid());
insert into public.conta_cert_certificado (id, account_id, party_id, tipo, titular_nombre, caduca_el, donde) values
  ((select id from _p where clave = 'cert'), 'c01a0000-0000-4000-8000-00000000000a', (select id from _p where clave = 'cli'), 'representante_pj', 'Representante Inventado', current_date + 20, 'cliente'),
  ((select id from _p where clave = 'viejo'), 'c01a0000-0000-4000-8000-00000000000a', (select id from _p where clave = 'cli2'), 'persona_fisica', 'Titular Inventado', current_date - 200, 'no_se');
do $$ begin
  begin
    insert into public.conta_cert_certificado (account_id, party_id, tipo, titular_nombre, caduca_el, nota)
    values ('c01a0000-0000-4000-8000-00000000000a', (select id from _p where clave = 'cli'), 'otro', 'X', current_date, '-----BEGIN PRIVATE KEY----- abc');
    raise exception 'PRUEBA CRT01 · 3: se ha guardado una clave privada en una nota.';
  exception when check_violation then null;
  end;
end $$;
reset role;
select public.conta_cert_pasada();
select public.conta_cert_pasada();
set local role authenticated;
do $$ declare v int; begin
  select count(*) into v from public.conta_crm_tarea where account_id = 'c01a0000-0000-4000-8000-00000000000a' and titulo like 'Renovar certificado · Representante Inventado%';
  if v <> 1 then raise exception 'PRUEBA CRT01 · 3: la pasada debía crear UNA tarea de renovación, hay %.', v; end if;
  if (select umbral from public.conta_cert_aviso where certificado_id = (select id from _p where clave = 'cert')) <> 30 then
    raise exception 'PRUEBA CRT01 · 3: a 20 días el aviso es el de 30.';
  end if;
  if (select count(*) from public.conta_cert_caducidades('c01a0000-0000-4000-8000-00000000000a') c where c.id in (select id from _p where clave in ('cert', 'viejo'))) <> 2 then
    raise exception 'PRUEBA CRT01 · 3: caducidades tiene que enseñar el de 20 días y el caducado hace 200.';
  end if;
  if (select renovacion_tarea from public.conta_cert_caducidades('c01a0000-0000-4000-8000-00000000000a') c where c.id = (select id from _p where clave = 'cert')) is null then
    raise exception 'PRUEBA CRT01 · 3: caducidades no enlaza la tarea de renovación.';
  end if;
end $$;

-- 4 · Notificaciones: alta, sin duplicar, nada se abre solo, abrir y contestar.
insert into _p select 'n1', public.conta_cert_notificacion_alta('c01a0000-0000-4000-8000-00000000000a', jsonb_build_object(
  'party_id', (select id from _p where clave = 'cli'), 'organismo', 'Agencia Tributaria', 'tipo', 'requerimiento',
  'asunto', 'Requerimiento de información (prueba)', 'origen', 'agente', 'origen_ref', 'DEHU-PRUEBA-1', 'puesta_at', now() - interval '2 days'));
do $$ begin
  if public.conta_cert_notificacion_alta('c01a0000-0000-4000-8000-00000000000a', jsonb_build_object(
       'party_id', (select id from _p where clave = 'cli'), 'organismo', 'Agencia Tributaria', 'asunto', 'Otra vez', 'origen', 'agente', 'origen_ref', 'DEHU-PRUEBA-1'))
     <> (select id from _p where clave = 'n1') then
    raise exception 'PRUEBA CRT01 · 4: la misma referencia del agente no puede entrar dos veces.';
  end if;
  if (select (x ->> 'dias')::int from public.conta_cert_plazo_propuesto((select id from _p where clave = 'n1')) x) <> 10 then
    raise exception 'PRUEBA CRT01 · 4: el plazo propuesto de un requerimiento es 10 días hábiles.';
  end if;
end $$;
select set_config('request.jwt.claims', '{"role": "authenticated"}', true);
do $$ begin
  begin
    perform public.conta_cert_abrir((select id from _p where clave = 'n1'), current_date + 14, 'tabla');
    raise exception 'PRUEBA CRT01 · 4: se ha abierto sin persona.';
  exception when insufficient_privilege then null;
  end;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$ declare v text; n public.conta_cert_notificacion; begin
  v := public.conta_cert_abrir((select id from _p where clave = 'n1'), ((public.conta_cert_plazo_propuesto((select id from _p where clave = 'n1'))) ->> 'hasta')::date, 'tabla');
  if v not like 'Abierta por %Plazo para contestar hasta el %Tarea creada para %' then raise exception 'PRUEBA CRT01 · 4: el aviso no dice qué ha pasado: %', v; end if;
  select * into n from public.conta_cert_notificacion where id = (select id from _p where clave = 'n1');
  if n.estado <> 'abierta' or n.abierta_por <> 'c01a0000-0000-4000-8000-0000000000a1' or n.tarea_id is null or n.plazo_origen <> 'tabla' then
    raise exception 'PRUEBA CRT01 · 4: abrir no deja quién, plazo y tarea.';
  end if;
  begin
    perform public.conta_cert_abrir(n.id, current_date, 'persona');
    raise exception 'PRUEBA CRT01 · 4: se ha abierto dos veces.';
  exception when raise_exception then if sqlerrm like 'PRUEBA%' then raise; end if;
  end;
  v := public.conta_cert_contestar(n.id);
  if (select hecha_at from public.conta_crm_tarea where id = n.tarea_id) is null then raise exception 'PRUEBA CRT01 · 4: contestar no cierra la tarea.'; end if;
end $$;

-- 5 · La caducada sin abrir se ve, sin escribir nada.
insert into _p select 'n2', public.conta_cert_notificacion_alta('c01a0000-0000-4000-8000-00000000000a', jsonb_build_object(
  'party_id', (select id from _p where clave = 'cli2'), 'organismo', 'Seguridad Social', 'via', 'seg_social', 'asunto', 'Comunicación (prueba)',
  'puesta_at', now() - interval '15 days'));
do $$ begin
  if (select estado from public.conta_cert_bandeja('c01a0000-0000-4000-8000-00000000000a') b where b.id = (select id from _p where clave = 'n2')) <> 'caducada' then
    raise exception 'PRUEBA CRT01 · 5: la sin abrir pasada de fecha tiene que verse como caducada.';
  end if;
  if (select estado from public.conta_cert_notificacion where id = (select id from _p where clave = 'n2')) <> 'sin_abrir' then
    raise exception 'PRUEBA CRT01 · 5: verla caducada no puede escribir nada.';
  end if;
  if jsonb_array_length(public.conta_cert_ficha('c01a0000-0000-4000-8000-00000000000a', (select id from _p where clave = 'cli')) -> 'notificaciones') <> 1 then
    raise exception 'PRUEBA CRT01 · 5: la ficha no enseña la notificación del cliente.';
  end if;
end $$;

-- 6 · Otra cuenta no ve nada.
select set_config('request.jwt.claims', json_build_object('sub', 'c01b0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
do $$ begin
  if exists (select 1 from public.conta_cert_certificado) or exists (select 1 from public.conta_cert_notificacion where account_id = 'c01a0000-0000-4000-8000-00000000000a') then
    raise exception 'PRUEBA CRT01 · 6: otra cuenta ve los certificados o las notificaciones de la A.';
  end if;
end $$;
reset role;

-- 7 · La vuelta atrás.
\i supabase/vuelta-atras/20261211T2125_crt01_certificados.down.sql
do $$ begin
  if to_regclass('public.conta_cert_notificacion') is not null or to_regprocedure('public.conta_cert_abrir(uuid,date,text,uuid)') is not null then
    raise exception 'PRUEBA CRT01 · 7: la vuelta atrás no quita lo nuevo.';
  end if;
  if not exists (select 1 from public.conta_crm_tarea where titulo like 'Renovar certificado · Representante Inventado%') then
    raise exception 'PRUEBA CRT01 · 7: la vuelta atrás se ha llevado las tareas del CRM.';
  end if;
end $$;

select 'PRUEBA CRT01: todo en verde' as resultado;
rollback;
