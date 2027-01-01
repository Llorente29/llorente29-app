-- supabase/staging/sql/20270101_mensajes_grupo_prueba.sql
--
-- SOLO STAGING (y la base local). Prueba de 20270101T2130_1aspf2_mensajes_grupo, que el ensayo pone delante en la misma
-- sesión. Todo en una transacción con ROLLBACK. Con la semilla C01 (a1 en la cuenta A, b1 en la cuenta B):
--   1. Solo se reclama lo recibido después de lo último contestado, del último año y sin contestar, y una sola vez.
--   2. Una conversación deja de esperar SOLO cuando todos sus mensajes pendientes tienen grupo y ninguno espera.
--   3. Un mensaje nuevo la devuelve a «espera» sola. Con uno que espera, los demás no se leen.
--   4. Un fallo no la esconde; el que no gasta devuelve el intento; a los tres, no se insiste.
--   5. Apagado o con el tope gastado, no se reclama nada.
--   6. b1 no ve nada de A, un usuario no puede leer ni escribir por las puertas del servidor.
--   8. Un mensaje que llega tarde, un envío en bloque y el chat de la web.
--   7. Ninguna conversación ni mensaje cambia. Y la vuelta atrás.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA GRUPO: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
-- Lo que hubiera en staging no cuenta: que no compita por el lote.
update public.conta_crm_canal_conversacion set estado = 'contestada' where estado = 'sin_contestar';
delete from public.conta_crm_mensaje_grupo;

insert into public.conta_crm_canal_conversacion (id, account_id, canal, contacto, nombre, estado, ultima_entrada_at, ultima_salida_at, externo_hasta)
select ('9b0a0000-0000-4000-8000-00000000000' || v.k)::uuid, 'c01a0000-0000-4000-8000-00000000000a', 'correo',
       'prueba-grupo-' || v.k || '@example.com', 'Cliente Inventado ' || v.k, v.estado, now() - v.entrada, now() - v.salida, now() - v.fuera
  from (values (1, 'sin_contestar', interval '1 hour', interval '5 hours', null::interval),   -- dos pendientes y uno viejo
               (2, 'sin_contestar', interval '2 hours', null, null),                          -- uno
               (3, 'contestada', interval '3 hours', interval '1 hour', null),                -- contestada
               (4, 'sin_contestar', interval '400 days', null, null),                         -- más de un año
               (5, 'sin_contestar', interval '6 hours', null, interval '5 hours')             -- contestada en el otro CRM
       ) v(k, estado, entrada, salida, fuera);
insert into public.conta_crm_canal_mensaje (id, account_id, conversacion_id, direccion, texto, estado, momento_at)
select ('9b0b0000-0000-4000-8000-0000000000' || v.m)::uuid, 'c01a0000-0000-4000-8000-00000000000a',
       ('9b0a0000-0000-4000-8000-00000000000' || v.k)::uuid, v.dir, 'Hola, prueba de los grupos', v.est, now() - v.hace
  from (values ('11', 1, 'entrada', 'recibido', interval '6 hours'), ('12', 1, 'salida', 'enviado', interval '5 hours'),
               ('13', 1, 'entrada', 'recibido', interval '2 hours'), ('14', 1, 'entrada', 'recibido', interval '1 hour'),
               ('21', 2, 'entrada', 'recibido', interval '2 hours'), ('31', 3, 'entrada', 'recibido', interval '3 hours'),
               ('41', 4, 'entrada', 'recibido', interval '400 days'), ('51', 5, 'entrada', 'recibido', interval '6 hours')
       ) v(m, k, dir, est, hace);
create temp table antes on commit drop as
  select c.id, md5(c::text) h from public.conta_crm_canal_conversacion c where c.contacto like 'prueba-grupo-%'
  union all select m.id, md5(m::text) from public.conta_crm_canal_mensaje m where m.id::text like '9b0b0000-%';

create function pg_temp.m(k text) returns uuid language sql as $$ select ('9b0b0000-0000-4000-8000-0000000000' || k)::uuid $$;
create function pg_temp.pon(k text, g text) returns text language sql as $$
  select public.conta_crm_grupo_guardar(pg_temp.m(k), jsonb_build_object('grupo', g, 'por', 'ia', 'motivo', 'prueba')) $$;
-- Lo que no espera, tal como lo ve a1.
create function pg_temp.fuera() returns text language sql as $$
  select coalesce(string_agg(right(id::text, 1) || ':' || grupo, ',' order by id), '') from public.conta_crm_mensajes_grupos('c01a0000-0000-4000-8000-00000000000a') $$;

do $$
declare j jsonb; v text; n integer;
begin
  -- 1
  j := public.conta_crm_grupo_reclamar(50);
  select string_agg(right(e ->> 'mensaje_id', 2), ',' order by i) into v from jsonb_array_elements(j) with ordinality x(e, i);
  if v <> '14,13,21' then raise exception 'PRUEBA GRUPO · 1: reclama %', v; end if;
  if j -> 0 ->> 'nuestro' <> 'Hola, prueba de los grupos' or j -> 2 ->> 'nuestro' is not null or (j -> 0 ->> 'cliente')::boolean then
    raise exception 'PRUEBA GRUPO · 1: llega mal: %', j; end if;
  if public.conta_crm_grupo_reclamar(50) <> '[]'::jsonb then raise exception 'PRUEBA GRUPO · 1: reclama dos veces.'; end if;
  -- 2
  if pg_temp.pon('14', 'gracias') <> 'espera' or pg_temp.fuera() <> '' then raise exception 'PRUEBA GRUPO · 2: con uno sin leer ya no espera: %', pg_temp.fuera(); end if;
  if pg_temp.pon('13', 'documentos') <> 'documentos' or pg_temp.pon('21', 'espera') <> 'espera' or pg_temp.fuera() <> '1:documentos' then
    raise exception 'PRUEBA GRUPO · 2: %', pg_temp.fuera(); end if;
  if pg_temp.pon('13', 'espera') <> 'espera' or pg_temp.fuera() <> '' then raise exception 'PRUEBA GRUPO · 2: corregido a espera, sigue fuera.'; end if;
  if pg_temp.pon('13', 'organismo') <> 'organismo' then raise exception 'PRUEBA GRUPO · 2: el organismo no manda.'; end if;
  -- 7 · antes de tocar nada a mano
  select count(*) into n from antes a left join (
    select c.id, md5(c::text) h from public.conta_crm_canal_conversacion c union all select m.id, md5(m::text) from public.conta_crm_canal_mensaje m) d
    on d.id = a.id where d.h is distinct from a.h;
  if n <> 0 then raise exception 'PRUEBA GRUPO · 7: han cambiado % conversaciones o mensajes.', n; end if;
  -- 3
  insert into public.conta_crm_canal_mensaje (id, account_id, conversacion_id, direccion, texto, estado, momento_at) values
    (pg_temp.m('15'), 'c01a0000-0000-4000-8000-00000000000a', '9b0a0000-0000-4000-8000-000000000001', 'entrada', '¿Me contestas?', 'recibido', now()),
    (pg_temp.m('22'), 'c01a0000-0000-4000-8000-00000000000a', '9b0a0000-0000-4000-8000-000000000002', 'entrada', 'Gracias', 'recibido', now());
  update public.conta_crm_canal_conversacion set ultima_entrada_at = now() where id::text like '9b0a0000-%' and right(id::text, 1) in ('1', '2');
  if pg_temp.fuera() <> '' then raise exception 'PRUEBA GRUPO · 3: con un mensaje nuevo sigue fuera: %', pg_temp.fuera(); end if;
  -- 5
  update public.conta_crm_grupo_ajuste set activo = false;
  if public.conta_crm_grupo_reclamar(50) <> '[]'::jsonb or public.conta_crm_grupo_minuto() <> 0 then raise exception 'PRUEBA GRUPO · 5: apagado, reclama.'; end if;
  update public.conta_crm_grupo_ajuste set activo = true, tope_dia = 3;
  if public.conta_crm_grupo_reclamar(50) <> '[]'::jsonb then raise exception 'PRUEBA GRUPO · 5: pasa del tope.'; end if;
  update public.conta_crm_grupo_ajuste set tope_dia = 1500;
  -- 3 y 4: solo el 15 (en la 2 ya hay uno que espera)
  for i in 1..3 loop
    j := public.conta_crm_grupo_reclamar(50);
    if jsonb_array_length(j) <> 1 or j -> 0 ->> 'mensaje_id' <> pg_temp.m('15')::text then raise exception 'PRUEBA GRUPO · 4: vuelta %: %', i, j; end if;
    if i = 1 then
      perform public.conta_crm_grupo_fallo(pg_temp.m('15'), 'sin saldo', false);
      if (select intentos from public.conta_crm_mensaje_grupo where mensaje_id = pg_temp.m('15')) <> 0 then raise exception 'PRUEBA GRUPO · 4: gasta el intento.'; end if;
    else perform public.conta_crm_grupo_fallo(pg_temp.m('15'), 'no se entiende'); end if;
    update public.conta_crm_mensaje_grupo set proximo_at = now() where mensaje_id = pg_temp.m('15');
  end loop;
  perform public.conta_crm_grupo_reclamar(50);
  update public.conta_crm_mensaje_grupo set proximo_at = now() where mensaje_id = pg_temp.m('15');
  if public.conta_crm_grupo_reclamar(50) <> '[]'::jsonb or pg_temp.fuera() <> '' then raise exception 'PRUEBA GRUPO · 4: insiste o lo esconde.'; end if;
  if pg_temp.pon('15', 'aviso') <> 'organismo' or pg_temp.fuera() <> '1:organismo' then raise exception 'PRUEBA GRUPO · 2: al final %', pg_temp.fuera(); end if;
end $$;

-- 8 · Lo que encontró la revisión.
do $$
declare v text;
begin
  -- Un mensaje que llega tarde, con fecha de antes: el reloj devuelve la conversación a «espera».
  insert into public.conta_crm_canal_mensaje (id, account_id, conversacion_id, direccion, texto, estado, momento_at) values
    (pg_temp.m('16'), 'c01a0000-0000-4000-8000-00000000000a', '9b0a0000-0000-4000-8000-000000000001', 'entrada', 'Llego tarde', 'recibido', now() - interval '30 minutes');
  begin perform public.conta_crm_grupo_minuto(); exception when undefined_table then null; end; -- en local no hay vault
  delete from public.conta_crm_canal_grupo k where to_regclass('vault.decrypted_secrets') is null and k.conversacion_id = '9b0a0000-0000-4000-8000-000000000001';
  if pg_temp.fuera() <> '' then raise exception 'PRUEBA GRUPO · 8: un mensaje que llega tarde sigue escondido: %', pg_temp.fuera(); end if;
  perform public.conta_crm_grupo_reclamar(50);
  if pg_temp.pon('16', 'gracias') <> 'organismo' then raise exception 'PRUEBA GRUPO · 8: leído el que llegó tarde, no vuelve.'; end if;
  -- Un envío en bloque no contesta: lo de antes sigue pendiente.
  insert into public.conta_crm_canal_mensaje (id, account_id, conversacion_id, direccion, texto, estado, origen, momento_at) values
    (pg_temp.m('17'), 'c01a0000-0000-4000-8000-00000000000a', '9b0a0000-0000-4000-8000-000000000001', 'salida', 'Circular', 'enviado', 'envio', now() - interval '1 minute');
  select string_agg(right(s.mensaje_id::text, 2), ',' order by s.momento_at) into v from public._conta_crm_grupo_sin_contestar('9b0a0000-0000-4000-8000-000000000001') s;
  if v <> '13,14,16,15' then raise exception 'PRUEBA GRUPO · 8: tras un envío quedan %', v; end if;
  -- La última entrada, un instante después del mensaje (el chat de la web).
  update public.conta_crm_canal_conversacion set ultima_entrada_at = now() + interval '1 millisecond' where id = '9b0a0000-0000-4000-8000-000000000001';
  perform pg_temp.pon('15', 'aviso');
  if pg_temp.fuera() <> '1:organismo' then raise exception 'PRUEBA GRUPO · 8: el chat de la web no sale nunca de «espera».'; end if;
end $$;

-- 6
do $$
declare n integer; f text;
begin
  perform set_config('request.jwt.claims', '{"sub":"c01a0000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
  set local role authenticated;
  if pg_temp.fuera() <> '1:organismo' then raise exception 'PRUEBA GRUPO · 6: a1 no ve lo suyo: %', pg_temp.fuera(); end if;
  perform set_config('request.jwt.claims', '{"sub":"c01b0000-0000-4000-8000-0000000000b1","role":"authenticated"}', true);
  select count(*) into n from public.conta_crm_canal_grupo;
  if pg_temp.fuera() <> '' or n <> 0 then raise exception 'PRUEBA GRUPO · 6: b1 ve la cuenta A.'; end if;
  reset role;
  foreach f in array array['conta_crm_grupo_reclamar(integer)', 'conta_crm_grupo_guardar(uuid, jsonb)', 'conta_crm_grupo_fallo(uuid, text, boolean)',
                           'conta_crm_grupo_minuto()', '_conta_crm_grupo_por_leer()', '_conta_crm_grupo_sin_contestar(uuid)'] loop
    if has_function_privilege('authenticated', 'public.' || f, 'execute') or has_function_privilege('anon', 'public.' || f, 'execute') then
      raise exception 'PRUEBA GRUPO · 6: % abierta.', f; end if;
  end loop;
  if has_function_privilege('anon', 'public.conta_crm_mensajes_grupos(uuid)', 'execute')
     or has_table_privilege('authenticated', 'public.conta_crm_mensaje_grupo', 'select')
     or has_table_privilege('authenticated', 'public.conta_crm_grupo_ajuste', 'select')
     or has_table_privilege('authenticated', 'public.conta_crm_canal_grupo', 'insert, update, delete') then
    raise exception 'PRUEBA GRUPO · 6: una puerta abierta de más.'; end if;
  perform set_config('request.jwt.claims', '', true);
end $$;

\i supabase/vuelta-atras/20270101T2130_1aspf2_mensajes_grupo.down.sql
do $$ begin
  if to_regclass('public.conta_crm_canal_grupo') is not null or to_regprocedure('public.conta_crm_mensajes_grupos(uuid)') is not null
     or exists (select 1 from public.conta_acceso_recurso where recurso like 'conta_crm%grupo%') then
    raise exception 'PRUEBA GRUPO · 7: la vuelta atrás deja algo.'; end if;
  raise notice 'PRUEBA GRUPO: en verde.';
end $$;
rollback;
