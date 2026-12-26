-- supabase/staging/sql/20261226_recl1_papeles_que_se_reclaman_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de RECL1 (20261226T2200 y 20261226T2205), con las dos delante. Todo en una transacción con ROLLBACK.
-- Nombra lo que añade: conta_crm_papeles_ajuste, conta_crm_papel_suelto, conta_crm_papeles_reclamo, conta_crm_papeles_recordatorio, y lo que cambia:
-- _conta_crm_doc_cerrar_peticiones, conta_crm_documentos_repasar y conta_crm_documento_peticion. Cuenta A de la C01 (administradora a1, empleada a6) y B
-- (b1). Datos inventados.
--   1 · Pedir: un requerido y dos cosas sueltas (la repetida, una vez); el correo lleva el enlace. Apagado de serie: el reloj no manda nada.
--   2 · Encender: solo la administradora, y viendo a cuántos les tocaría. Antes de tiempo, nada; a los días, un correo con lo que falta; no dos el mismo día.
--   3 · Ni en fin de semana, ni en festivo, ni fuera de hora.
--   4 · La tarea a mano espera mientras se le recuerda.
--   5 · Un correo suyo de otra cosa no lo para; uno en el mismo hilo, sí, y entonces nace la tarea. «Seguir» empieza de nuevo.
--   6 · Se acaban las veces: agotado. Un correo que falla: fallido.
--   7 · El enlace: dice qué falta; una ruta de otro cliente no entra; al subirlo se guarda en la ficha, deja de reclamarse y se cierra.
--   8 · Recibido a mano, parar y dejar de pedirlo.
--   9 · Seguridad: B y anon no ven ni tocan nada de A, y una persona no llama a lo del servidor.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then raise exception 'PRUEBA RECL1: esta base tiene cuentas de producción. No se toca nada.'; end if;
end $$;
create temporary table r1 (k text primary key, ref uuid, t text) on commit drop;
grant all on r1 to authenticated, anon;
create function pg_temp.soy(p text) returns void language sql as $$
  select set_config('request.jwt.claims', case p when '' then '' else json_build_object('sub', p, 'role', 'authenticated')::text end, true) $$;
-- Que tiene que decir que no.
create function pg_temp.no(p_que text, p_sql text, p_codigo text default null) returns void language plpgsql as $$
begin
  begin execute p_sql; exception when others then
    if p_codigo is not null and sqlstate <> p_codigo then raise exception 'PRUEBA RECL1 · %: tenía que decir % y dice % (%)', p_que, p_codigo, sqlstate, sqlerrm; end if;
    return;
  end;
  raise exception 'PRUEBA RECL1 · %: tenía que decir que no', p_que;
end $$;
create function pg_temp.igual(p_que text, a text, b text) returns void language plpgsql as $$
begin if a is distinct from b then raise exception 'PRUEBA RECL1 · %: sale «%» y tenía que salir «%»', p_que, a, b; end if; end $$;
create function pg_temp.estado(p uuid) returns text language sql as $$ select estado from public._conta_crm_papeles_lista('c01a0000-0000-4000-8000-00000000000a') where peticion_id = p $$;
-- Un martes laborable a las 11 de Madrid, al menos p_dias después de hoy.
create function pg_temp.laborable(p_dias integer) returns timestamptz language sql as $$ select (public._conta_crm_habiles(public._conta_crm_hoy() + p_dias - 1, 1) + time '11:00') at time zone 'Europe/Madrid' $$;

do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; p uuid; p2 uuid; o uuid; g uuid; bz uuid;
begin
  -- Lo que ya hubiera en A no cuenta en esta prueba.
  update public.conta_crm_documento_peticion set cerrada_at = now(), cerrada_motivo = 'prueba' where account_id = a and cerrada_at is null;
  delete from public.conta_crm_papeles_ajuste where account_id = a;
  insert into public.party (account_id, name, source) values (a, 'Papeles Inventados SL', 'manual') returning id into p;
  insert into public.party (account_id, name, source) values (a, 'Otro Cliente Inventado SL', 'manual') returning id into p2;
  select id into o from public.conta_crm_objeto where account_id = a order by (clave = 'cliente') desc, creado_at limit 1;
  if o is null then insert into public.conta_crm_objeto (account_id, clave, nombre, nombre_plural) values (a, 'cliente', 'Cliente', 'Clientes') returning id into o; end if;
  insert into public.conta_crm_registro (account_id, objeto_id, titulo, party_id, correo) values (a, o, 'Papeles Inventados SL', p, 'papeles.recl1@ejemplo.test') returning id into g;
  insert into public.conta_crm_registro (account_id, objeto_id, titulo, party_id, correo) values (a, o, 'Otro Cliente Inventado SL', p2, 'otro.recl1@ejemplo.test');
  select id into bz from public.conta_crm_canal_buzon where account_id = a and compartido is true limit 1;
  if bz is null then insert into public.conta_crm_canal_buzon (account_id, user_id, compartido, correo, estado, conectado_at) values (a, 'c01a0000-0000-4000-8000-0000000000a1', true, 'despacho.recl1@despacho.example.com', 'conectada', now());
  else update public.conta_crm_canal_buzon set estado = 'conectada' where id = bz; end if;
  perform public._conta_crm_documentos_de_serie(a);
  insert into r1 values ('p', p, null), ('p2', p2, null), ('g', g, null), ('dni', (select id from public.conta_crm_documento_requerido where account_id = a and activo and tipo_cliente is null order by orden limit 1), null);
end $$;

-- 1
select pg_temp.soy('c01a0000-0000-4000-8000-0000000000a1'); set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; r jsonb;
begin
  perform pg_temp.no('1a · sin nada que pedir', format('select public.conta_crm_papeles_pedir(%L, %L, null, null, ''x'', ''x'', current_date + 3, true, ''https://app.ejemplo.test'')', a, (select ref from r1 where k = 'p')), '22023');
  r := public.conta_crm_papeles_pedir(a, (select ref from r1 where k = 'p'), array[(select ref from r1 where k = 'dni')], array['La factura de la luz de marzo', 'la factura de la luz de marzo ', 'El extracto del banco'], 'Nos faltan', E'Hola:\n\n{enlace}\n', current_date, true, 'https://app.ejemplo.test');
  perform pg_temp.igual('1b · tres cosas, sin la repetida', r ->> 'pedidos', '3');
  perform pg_temp.igual('1c · va a su correo', r ->> 'para', 'papeles.recl1@ejemplo.test');
  insert into r1 values ('pet', (r ->> 'id')::uuid, null);
end $$;
reset role; select pg_temp.soy('');
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_pet uuid := (select ref from r1 where k = 'pet'); v_token text; n integer;
begin
  select token into v_token from public.conta_crm_papeles_reclamo where peticion_id = v_pet; insert into r1 values ('token', null, v_token);
  if not exists (select 1 from public.conta_crm_canal_mensaje m join public.conta_crm_documento_peticion p on p.mensaje_id = m.id where p.id = v_pet and m.texto like '%https://app.ejemplo.test/mis-documentos.html#' || v_token || '%') then raise exception 'PRUEBA RECL1 · 1d: el correo lleva su enlace'; end if;
  perform pg_temp.igual('1e · apagado, el reloj no manda nada', public.conta_crm_papeles_pasada(pg_temp.laborable(30))::text, '0');
  select count(*) into n from public.conta_crm_papeles_recordatorio where peticion_id = v_pet; perform pg_temp.igual('1f', n::text, '0');
  -- Apagado, la tarea sale el día que se dijo, como siempre, con lo suelto dentro.
  begin
    perform public.conta_crm_documentos_repasar(200);
    if not exists (select 1 from public.conta_crm_tarea where auto_clave = 'peticion:' || v_pet and detalle like '%extracto del banco%') then raise exception 'PRUEBA RECL1 · 1g: apagado, la tarea sale ese día y dice lo suelto'; end if;
    raise exception 'deshacer' using errcode = 'ZZ001';
  exception when sqlstate 'ZZ001' then null; end;
end $$;

-- 2
select pg_temp.soy('c01a0000-0000-4000-8000-0000000000a6'); set local role authenticated;
select pg_temp.no('2a · la empleada no los enciende', $q$select public.conta_crm_papeles_poner('c01a0000-0000-4000-8000-00000000000a', true, 5, 7, 2, 'https://app.ejemplo.test', 0)$q$, '42501');
reset role; select pg_temp.soy('c01a0000-0000-4000-8000-0000000000a1'); set local role authenticated;
select pg_temp.no('2b · con otra cuenta de clientes, se enseña otra vez', $q$select public.conta_crm_papeles_poner('c01a0000-0000-4000-8000-00000000000a', true, 5, 7, 2, 'https://app.ejemplo.test', 9)$q$, '40001');
select public.conta_crm_papeles_poner('c01a0000-0000-4000-8000-00000000000a', true, 5, 7, 2, 'https://app.ejemplo.test', 0);
reset role; select pg_temp.soy('');
do $$
declare v_pet uuid := (select ref from r1 where k = 'pet'); v_ahora timestamptz := pg_temp.laborable(6); v_texto text; v_sabado date := current_date + 30;
begin
  while extract(isodow from v_sabado) <> 6 loop v_sabado := v_sabado + 1; end loop;
  -- 3
  perform pg_temp.igual('3a · en sábado no', public.conta_crm_papeles_pasada((v_sabado + time '11:00') at time zone 'Europe/Madrid')::text, '0');
  perform pg_temp.igual('3b · a las cuatro de la tarde no', public.conta_crm_papeles_pasada(v_ahora + interval '5 hours')::text, '0');
  insert into public.tax_holiday (day, scope, name, source_key) select (v_ahora at time zone 'Europe/Madrid')::date, 'ES', 'Fiesta inventada', (select h.source_key from public.tax_holiday h limit 1) where not exists (select 1 from public.tax_holiday h where h.day = (v_ahora at time zone 'Europe/Madrid')::date and h.scope = 'ES');
  perform pg_temp.igual('3c · en festivo no', public.conta_crm_papeles_pasada(v_ahora)::text, '0');
  delete from public.tax_holiday where name = 'Fiesta inventada';
  perform pg_temp.igual('2c · antes de los cinco días, nada', public.conta_crm_papeles_pasada(pg_temp.laborable(0))::text, '0');
  perform pg_temp.igual('2d · a los días, uno', public.conta_crm_papeles_pasada(v_ahora)::text, '1');
  perform pg_temp.igual('2e · y ninguno más ese día', public.conta_crm_papeles_pasada(v_ahora + interval '5 minutes')::text, '0');
  select m.texto into v_texto from public.conta_crm_papeles_recordatorio r join public.conta_crm_canal_mensaje m on m.id = r.mensaje_id where r.peticion_id = v_pet;
  if v_texto not like '%factura de la luz%' or v_texto not like '%extracto%' or v_texto not like '%mis-documentos.html#' || (select t from r1 where k = 'token') || '%' then raise exception 'PRUEBA RECL1 · 2f: el correo dice lo que falta y lleva su enlace. Dice %', v_texto; end if;
  -- 4
  perform public.conta_crm_documentos_repasar(200);
  if exists (select 1 from public.conta_crm_tarea where auto_clave = 'peticion:' || v_pet) then raise exception 'PRUEBA RECL1 · 4: la tarea espera mientras se le recuerda'; end if;
end $$;

-- 5 y 6 · lo ya mandado, con su hilo, como lo deja Gmail al salir.
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_pet uuid := (select ref from r1 where k = 'pet'); v_conv uuid; v_id uuid;
begin
  -- Los recordatorios de la prueba se han mandado «en el futuro»: se traen a ahora para que cuadre con lo que entra.
  update public.conta_crm_documento_peticion set creada_at = now() - interval '10 days' where id = v_pet;
  update public.conta_crm_papeles_recordatorio set creado_at = now() - interval '4 days' where peticion_id = v_pet;
  update public.conta_crm_canal_mensaje m set hilo = 'hilo-recl1', estado = 'enviado' where m.id in (select mensaje_id from public.conta_crm_documento_peticion where id = v_pet union select mensaje_id from public.conta_crm_papeles_recordatorio where peticion_id = v_pet);
  select conversacion_id into v_conv from public.conta_crm_canal_mensaje m join public.conta_crm_documento_peticion p on p.mensaje_id = m.id where p.id = v_pet;
  perform pg_temp.igual('5a', pg_temp.estado(v_pet), 'esperando');
  insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, tipo, texto, hilo, estado, momento_at) values (a, v_conv, 'entrada', 'correo', '¿A qué hora abrís?', 'otro-hilo', 'recibido', now() - interval '1 day');
  perform pg_temp.igual('5b · otro tema no lo para', pg_temp.estado(v_pet), 'esperando');
  insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, tipo, texto, hilo, estado, momento_at) values (a, v_conv, 'entrada', 'correo', 'Eso no lo tengo', 'hilo-recl1', 'recibido', now() - interval '1 hour') returning id into v_id;
  perform pg_temp.igual('5c · contestar en el hilo sí', pg_temp.estado(v_pet), 'contestado');
  update public.conta_crm_canal_mensaje set hilo = 'otro-hilo', adjuntos = true where id = v_id;
  perform pg_temp.igual('5d · y mandar un adjunto por otro lado, también', pg_temp.estado(v_pet), 'contestado');
  perform pg_temp.igual('5e · quien ha contestado no recibe otro', public.conta_crm_papeles_pasada(pg_temp.laborable(20))::text, '0');
  perform public.conta_crm_documentos_repasar(200);
  if not exists (select 1 from public.conta_crm_tarea where auto_clave = 'peticion:' || v_pet) then raise exception 'PRUEBA RECL1 · 5f: ha contestado, y la tarea nace'; end if;
  perform public.conta_crm_papeles_reclamar(v_pet, true);
  perform pg_temp.igual('5g · seguir', (select estado || ' ' || van || ' ' || total from public._conta_crm_papeles_lista(a) where peticion_id = v_pet), 'esperando 0 1');
  -- 6
  perform pg_temp.igual('6a', public.conta_crm_papeles_pasada(pg_temp.laborable(6))::text, '1');
  perform pg_temp.igual('6b', public.conta_crm_papeles_pasada(pg_temp.laborable(20))::text, '1');
  perform pg_temp.igual('6c · dos veces y se acabó', public.conta_crm_papeles_pasada(pg_temp.laborable(40))::text, '0');
  perform pg_temp.igual('6d', (select estado from public._conta_crm_papeles_lista(a, pg_temp.laborable(40)) where peticion_id = v_pet), 'agotado');
  update public.conta_crm_canal_mensaje set estado = 'fallido' where id = (select mensaje_id from public.conta_crm_papeles_recordatorio where peticion_id = v_pet order by numero desc limit 1);
  perform pg_temp.igual('6e', pg_temp.estado(v_pet), 'fallido');
end $$;

-- 7
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_pet uuid := (select ref from r1 where k = 'pet'); p uuid := (select ref from r1 where k = 'p'); t text := (select r1.t from r1 where k = 'token'); v jsonb; v_carpeta text; c1 text; c2 text; c3 text; n integer;
begin
  perform pg_temp.igual('7a', public.conta_crm_papeles_entrar(repeat('0', 32)) ->> 'estado', 'no_existe');
  v := public.conta_crm_papeles_entrar(t); v_carpeta := v ->> 'carpeta';
  perform pg_temp.igual('7b', (v ->> 'estado') || jsonb_array_length(v -> 'faltan'), 'dentro3');
  select f ->> 'clave' into c1 from jsonb_array_elements(v -> 'faltan') f where f ->> 'clave' = (select ref::text from r1 where k = 'dni');
  select f ->> 'clave' into c2 from jsonb_array_elements(v -> 'faltan') f where f ->> 'nombre' like '%luz%';
  select f ->> 'clave' into c3 from jsonb_array_elements(v -> 'faltan') f where f ->> 'nombre' like '%extracto%';
  perform pg_temp.no('7c · una ruta de otro cliente', format('select public.conta_crm_papeles_recibir(%L, %L)', t, jsonb_build_array(jsonb_build_object('clave', c1, 'ficheros', jsonb_build_array(jsonb_build_object('ruta', a || '/cliente/' || gen_random_uuid() || '/x.pdf', 'nombre', 'x.pdf', 'tipo', 'application/pdf', 'bytes', 10))))), '22023');
  v := public.conta_crm_papeles_recibir(t, jsonb_build_array(jsonb_build_object('clave', c1, 'ficheros', jsonb_build_array(
         jsonb_build_object('ruta', v_carpeta || '/1-cara.jpg', 'nombre', 'cara.jpg', 'tipo', 'image/jpeg', 'bytes', 10), jsonb_build_object('ruta', v_carpeta || '/2-cruz.jpg', 'nombre', 'cruz.jpg', 'tipo', 'image/jpeg', 'bytes', 10))),
       jsonb_build_object('clave', c2, 'ficheros', jsonb_build_array(jsonb_build_object('ruta', v_carpeta || '/3-luz.pdf', 'nombre', 'luz.pdf', 'tipo', 'application/pdf', 'bytes', 10)))));
  perform pg_temp.igual('7d · queda uno', (v ->> 'estado') || jsonb_array_length(v -> 'faltan'), 'dentro1');
  if v ? 'carpeta' then raise exception 'PRUEBA RECL1 · 7e: la carpeta no sale'; end if;
  select count(*) into n from public.conta_crm_archivo where account_id = a and objeto = 'cliente' and objeto_id = p and sustituido_por is null and archivado_at is null;
  perform pg_temp.igual('7f · las dos caras y la luz, en su ficha', n::text, '3');
  if not exists (select 1 from public.conta_crm_aviso where account_id = a and user_id = 'c01a0000-0000-4000-8000-0000000000a1' and texto like '%ha subido 3 documentos%Aún falta%') then raise exception 'PRUEBA RECL1 · 7g: se avisa a quien lo pidió'; end if;
  perform pg_temp.no('7h · lo que ya está no se manda otra vez', format('select public.conta_crm_papeles_recibir(%L, %L)', t, jsonb_build_array(jsonb_build_object('clave', c1, 'ficheros', jsonb_build_array(jsonb_build_object('ruta', v_carpeta || '/9.pdf', 'nombre', '9.pdf', 'tipo', 'application/pdf', 'bytes', 10))))), '22023');
  v := public.conta_crm_papeles_recibir(t, jsonb_build_array(jsonb_build_object('clave', c3, 'ficheros', jsonb_build_array(jsonb_build_object('ruta', v_carpeta || '/4-extracto.pdf', 'nombre', 'extracto.pdf', 'tipo', 'application/pdf', 'bytes', 10)))));
  perform pg_temp.igual('7i · ya está todo', v ->> 'estado', 'completo');
  perform pg_temp.igual('7j · cerrada, con las tres', (select cerrada_motivo from public.conta_crm_documento_peticion where id = v_pet), 'Cerrada: ya están los 3 documentos.');
  if exists (select 1 from public.conta_crm_tarea where auto_clave = 'peticion:' || v_pet and hecha_at is null) then raise exception 'PRUEBA RECL1 · 7k: y su tarea también'; end if;
  perform pg_temp.igual('7l · y no sale ninguno más', public.conta_crm_papeles_pasada(pg_temp.laborable(60))::text, '0');
end $$;

-- 8
select pg_temp.soy('c01a0000-0000-4000-8000-0000000000a1'); set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; r jsonb; d jsonb; x uuid;
begin
  r := public.conta_crm_papeles_pedir(a, (select ref from r1 where k = 'p2'), null, array['El contrato del alquiler', 'El recibo del seguro'], 'x', 'x', current_date + 3, false, 'https://app.ejemplo.test');
  insert into r1 values ('pet2', (r ->> 'id')::uuid, null);
  d := public.conta_crm_papeles_pendientes(a) -> 'peticiones' -> 0;
  perform pg_temp.igual('8a · solo sueltos, y sin reclamar', concat_ws(' ', d ->> 'estado', d ->> 'pedidos', jsonb_array_length(d -> 'faltan')), 'parado 2 2');
  perform public.conta_crm_papeles_reclamar((r ->> 'id')::uuid, true);
  perform pg_temp.igual('8b', public.conta_crm_papeles_pendientes(a) -> 'peticiones' -> 0 ->> 'estado', 'esperando');
  perform pg_temp.igual('8c · uno recibido, falta el otro', public.conta_crm_papeles_recibido((d -> 'faltan' -> 0 ->> 'clave')::uuid)::text, 'false');
  perform public.conta_crm_papeles_dejar((r ->> 'id')::uuid);
  -- Volver a pedir lo mismo deja abierta solo la nueva.
  perform public.conta_crm_papeles_pedir(a, (select ref from r1 where k = 'p2'), array[(select ref from r1 where k = 'dni')], null, 'x', 'x', current_date + 3, true, 'https://app.ejemplo.test');
  r := public.conta_crm_papeles_pedir(a, (select ref from r1 where k = 'p2'), array[(select ref from r1 where k = 'dni')], null, 'x', 'x', current_date + 3, true, 'https://app.ejemplo.test');
  d := public.conta_crm_papeles_pendientes(a) -> 'peticiones';
  perform pg_temp.igual('8f · una sola', jsonb_array_length(d) || (d -> 0 ->> 'id'), '1' || (r ->> 'id'));
  perform public.conta_crm_papeles_dejar((r ->> 'id')::uuid);
  perform pg_temp.igual('8d', jsonb_array_length(public.conta_crm_papeles_pendientes(a) -> 'peticiones')::text, '0');
  perform pg_temp.no('8e · cerrada, ya no se toca', format('select public.conta_crm_papeles_reclamar(%L, true)', r ->> 'id'), '22023');
  -- 9
  perform pg_temp.no('9a · el reloj no es de una persona', 'select public.conta_crm_papeles_pasada()', '42501');
  perform pg_temp.no('9b · ni el enlace', format('select public.conta_crm_papeles_entrar(%L)', (select t from r1 where k = 'token')), '42501');
  perform pg_temp.no('9c · ni las tablas', 'select * from public.conta_crm_papeles_reclamo', '42501');
end $$;
reset role; select pg_temp.soy('c01b0000-0000-4000-8000-0000000000b1'); set local role authenticated;
select pg_temp.no('9d · B no ve lo de A', $q$select public.conta_crm_papeles_pendientes('c01a0000-0000-4000-8000-00000000000a')$q$, '42501');
select pg_temp.no('9e · ni lo cuenta', $q$select public.conta_crm_papeles_cuantos('c01a0000-0000-4000-8000-00000000000a', 5, 7, 2)$q$, '42501');
select pg_temp.no('9f · ni lo enciende', $q$select public.conta_crm_papeles_poner('c01a0000-0000-4000-8000-00000000000a', false, 5, 7, 2, 'https://app.ejemplo.test', null)$q$, '42501');
select pg_temp.no('9g · ni lo deja', format('select public.conta_crm_papeles_dejar(%L)', (select ref from r1 where k = 'pet2')), '42501');
select pg_temp.no('9h · ni pide a un cliente de A', format($q$select public.conta_crm_papeles_pedir('c01b0000-0000-4000-8000-00000000000b', %L, null, array['algo'], 'x', 'x', current_date, true, 'https://app.ejemplo.test')$q$, (select ref from r1 where k = 'p')), '42501');
reset role; select pg_temp.soy(''); set local role anon;
select pg_temp.no('9i · anon, nada', $q$select public.conta_crm_papeles_pendientes('c01a0000-0000-4000-8000-00000000000a')$q$, '42501');
reset role;
select 'PRUEBA RECL1: todo en verde' as resultado;
rollback;
