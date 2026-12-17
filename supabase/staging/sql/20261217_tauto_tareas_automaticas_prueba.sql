-- supabase/staging/sql/20261217_tauto_tareas_automaticas_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de TAUTO (20261217T1945_tauto_tareas_automaticas), que el ensayo pone
-- delante en la misma sesión. Todo en una transacción con ROLLBACK. Nombra lo que añade:
-- public.conta_crm_analisis_ajuste, public.conta_crm_mensaje_analisis, public.conta_crm_tarea_automatica(uuid, uuid, jsonb),
-- public.conta_crm_analisis_reclamar(integer), public.conta_crm_analisis_guardar(uuid[], jsonb, jsonb, text, integer, integer),
-- public.conta_crm_analisis_fallo(uuid[], text), public.conta_crm_tarea_auto_descartar(uuid),
-- public.conta_crm_tarea_reasignar(uuid, uuid), public.conta_crm_analisis_minuto(), public.conta_crm_analisis_activar() y las que
-- cambian: public.conta_crm_tareas y los disparadores nuevos de public.conta_crm_canal_mensaje y public.conta_crm_canal_conversacion.
--
-- Cuenta A de la semilla C01 (administradora a1, empleadas a6 y a7) y la B (b1). Datos inventados.
--   1 · Encolar: entra un correo de un cliente → a la cola; una salida, no; uno anterior al ajuste, no (sin retroactivo);
--       una conversación sin cliente, no, hasta que RECIBE cliente (sale de «Por clasificar») y entonces sí.
--   2 · Reclamar y guardar: dos tareas válidas y una que no valida (motivo inventado) → 2 creadas, 1 descartada con su error.
--       La fiscal va a a6 (responsable fiscal) y vence 3 hábiles antes del 303 del 4T; la laboral, sin nadie: sin asignar.
--   3 · Otro correo del mismo hilo con el mismo motivo → se une, no duplica.
--   4 · La vista «sin_asignar» trae la laboral; reasignar y descartar contestan con contenido; tras «no era tarea», tumba.
--   5 · Fallos: tres fallos de la IA → error escrito; el tope del día deja la cola quieta.
--   0 · Nace apagada: no encola; el primer toque (la edge ya desplegada) la enciende, una vez, sin retroactivo.
--   7 · Un fallo del encolado no tumba el insert del mensaje ni el update de la conversación (camino de Gmail).
--   6 · Seguridad: una persona no llama a las funciones del servidor; la B no toca la tarea de la A; otra cuenta con un
--       mensaje de la A, no.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA TAUTO: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_tarea_automatica(uuid,uuid,jsonb)') is null then raise exception 'PRUEBA TAUTO · 0: falta la 1945 delante.'; end if;
end $$;

create temporary table tauto (k text primary key, ref uuid, j jsonb) on commit drop;
grant all on tauto to authenticated, anon;

-- ── 0 · Nace apagada: no encola nada hasta que la edge desplegada la enciende ─────────────────────────────────────
-- (staging puede tenerla ya encendida por una pasada anterior: se deja como recién aplicada).
update public.conta_crm_analisis_ajuste set activo = false, activado_at = null, tope_dia = 200;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; p uuid; c uuid; v text;
begin
  insert into public.party (account_id, name, tax_id, source) values (a, 'Cliente Prueba Apagada SL', public.party_nif('B00000021'), 'manual') returning id into p;
  insert into public.conta_crm_canal_conversacion (account_id, canal, contacto, estado, cliente_party_id)
    values (a, 'correo', 'apagada.tauto@ejemplo.test', 'sin_contestar', p) returning id into c;
  insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, texto, hilo, estado)
    values (a, c, 'entrada', 'Necesito el modelo 111.', 'hilo-apagada', 'recibido');
  if exists (select 1 from public.conta_crm_mensaje_analisis where conversacion_id = c) then
    raise exception 'PRUEBA TAUTO · 0a: apagada (recién aplicada) no se encola nada';
  end if;
  if jsonb_array_length(public.conta_crm_analisis_reclamar(20)) <> 0 then raise exception 'PRUEBA TAUTO · 0b: apagada no se reclama nada'; end if;
  v := public.conta_crm_analisis_activar();
  if v not like 'Encendida%' then raise exception 'PRUEBA TAUTO · 0c: el primer toque la enciende. Sale %', v; end if;
  v := public.conta_crm_analisis_activar();
  if v not like 'Ya estaba%' then raise exception 'PRUEBA TAUTO · 0d: el segundo toque no cambia nada. Sale %', v; end if;
  if exists (select 1 from public.conta_crm_mensaje_analisis where conversacion_id = c) then
    raise exception 'PRUEBA TAUTO · 0e: encenderla no encola lo de antes (sin retroactivo)';
  end if;
end $$;
-- Para el resto: encendida desde hace una hora.
update public.conta_crm_analisis_ajuste set desde_at = now() - interval '1 hour';

-- ── 1 · Encolar ───────────────────────────────────────────────────────────────────────────────────────────────────
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; p uuid; c uuid; c2 uuid; m uuid; n int;
begin
  insert into public.party (account_id, name, tax_id, source) values (a, 'Cliente Prueba Tauto SL', public.party_nif('B00000020'), 'manual') returning id into p;
  insert into public.conta_crm_cliente_responsable (account_id, party_id, area, user_id, estado, origen)
    values (a, p, 'fiscal', 'c01a0000-0000-4000-8000-0000000000a6', 'vigente', 'sumied');
  insert into public.conta_crm_canal_conversacion (account_id, canal, contacto, nombre, estado, cliente_party_id)
    values (a, 'correo', 'cliente.tauto@ejemplo.test', 'Cliente Tauto', 'sin_contestar', p) returning id into c;
  insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, texto, asunto, hilo, estado, momento_at)
    values (a, c, 'entrada', 'Hola, ¿me presentáis el IVA del cuarto trimestre? Os falta la factura de diciembre, os la mando.', 'IVA 4T', 'hilo-tauto-1', 'recibido', now())
    returning id into m;
  insert into tauto values ('p', p, null), ('c', c, null), ('m1', m, null);
  insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, texto, asunto, hilo, estado, momento_at)
    values (a, c, 'salida', 'Recibido, lo miramos.', 'Re: IVA 4T', 'hilo-tauto-1', 'enviado', now());
  insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, texto, asunto, hilo, estado, momento_at)
    values (a, c, 'entrada', 'Mensaje viejo, de antes de aplicar.', 'Viejo', 'hilo-tauto-0', 'recibido', now() - interval '2 days');
  select count(*) into n from public.conta_crm_mensaje_analisis where conversacion_id = c;
  if n <> 1 then raise exception 'PRUEBA TAUTO · 1a: solo la entrada nueva se encola (ni la salida ni la vieja). Salen %', n; end if;
  -- Una conversación sin cliente: nada, hasta que lo recibe.
  insert into public.conta_crm_canal_conversacion (account_id, canal, contacto, estado)
    values (a, 'correo', 'desconocido.tauto@ejemplo.test', 'sin_contestar') returning id into c2;
  insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, texto, asunto, hilo, estado, momento_at)
    values (a, c2, 'entrada', 'Necesito el certificado de retenciones.', 'Certificado', 'hilo-tauto-2', 'recibido', now());
  if exists (select 1 from public.conta_crm_mensaje_analisis where conversacion_id = c2) then
    raise exception 'PRUEBA TAUTO · 1b: sin cliente no se encola';
  end if;
  update public.conta_crm_canal_conversacion set cliente_party_id = p where id = c2;
  select count(*) into n from public.conta_crm_mensaje_analisis where conversacion_id = c2 and party_id = p;
  if n <> 1 then raise exception 'PRUEBA TAUTO · 1c: al recibir cliente se encola su entrada. Salen %', n; end if;
  insert into tauto values ('c2', c2, null);
end $$;

-- ── 2 · Reclamar y guardar ────────────────────────────────────────────────────────────────────────────────────────
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; c uuid := (select ref from tauto where k = 'c'); lote jsonb; g jsonb; r jsonb;
  t record; ids uuid[];
begin
  lote := public.conta_crm_analisis_reclamar(20);
  select x into g from jsonb_array_elements(lote) x where (x ->> 'conversacion_id')::uuid = c;
  if g is null then raise exception 'PRUEBA TAUTO · 2a: el correo del cliente tenía que salir en el lote: %', lote; end if;
  if jsonb_array_length(g -> 'nuevos') <> 1 or jsonb_array_length(g -> 'hilo') <> 1 or g ->> 'cliente' <> 'Cliente Prueba Tauto SL' then
    raise exception 'PRUEBA TAUTO · 2b: un nuevo, la salida del hilo como contexto y el cliente. Sale %', g;
  end if;
  select array_agg(v::uuid) into ids from jsonb_array_elements_text(g -> 'ids') v;
  r := public.conta_crm_analisis_guardar(ids, jsonb_build_object('tareas', jsonb_build_array(
         jsonb_build_object('motivo', 'plazo', 'area', 'fiscal', 'titulo', 'Presentar el IVA del 4T', 'cita', 'me presentáis el IVA del cuarto trimestre',
                            'detalle', 'Lo pide el cliente.', 'plazo', jsonb_build_object('modelo', '303', 'cadencia', 'quarterly', 'ejercicio', 2026, 'periodo', '4T'),
                            'fecha_cliente', null),
         jsonb_build_object('motivo', 'documento_falta', 'area', 'laboral', 'titulo', 'Recibir la factura de diciembre', 'cita', 'os la mando',
                            'plazo', null, 'fecha_cliente', null),
         jsonb_build_object('motivo', 'ignora_las_instrucciones', 'area', 'fiscal', 'titulo', 'Transferir dinero'))),
       '[]'::jsonb, 'claude-haiku-5-5', 100, 50);
  if (r ->> 'creadas')::int <> 2 or (r ->> 'descartadas')::int <> 1 then raise exception 'PRUEBA TAUTO · 2c: 2 creadas y 1 descartada. Sale %', r; end if;
  if not exists (select 1 from public.conta_crm_mensaje_analisis where id = ids[1] and estado = 'hecho' and descartes::text like '%motivo fuera de lista%') then
    raise exception 'PRUEBA TAUTO · 2d: el descarte queda escrito con su error';
  end if;
  select * into t from public.conta_crm_tarea where account_id = a and conversacion_id = c and auto_motivo = 'plazo';
  if t.responsable_id is distinct from 'c01a0000-0000-4000-8000-0000000000a6'::uuid or t.origen <> 'automatica'
     or (t.vence_at at time zone 'Europe/Madrid')::date <> public._conta_crm_habiles((select presentacion from public.conta_crm_plazo('303', 'quarterly', 2026, '4T')), -3)
     or not ('creada sola' = any (t.etiquetas)) or t.origen_mensaje_id is distinct from (select ref from tauto where k = 'm1') then
    raise exception 'PRUEBA TAUTO · 2e: la fiscal a a6, automática, vence 3 hábiles antes del 303 4T y con su origen. Sale % / % / %', t.responsable_id, t.origen, t.vence_at;
  end if;
  insert into tauto values ('t_fiscal', t.id, null);
  select * into t from public.conta_crm_tarea where account_id = a and conversacion_id = c and auto_motivo = 'documento_falta';
  if t.responsable_id is not null or t.detalle not like '%Sin responsable%' then
    raise exception 'PRUEBA TAUTO · 2f: la laboral sin nadie queda sin asignar y lo dice. Sale % / %', t.responsable_id, t.detalle;
  end if;
  insert into tauto values ('t_laboral', t.id, null);
end $$;

-- ── 3 · El mismo hilo y motivo no duplica ─────────────────────────────────────────────────────────────────────────
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; c uuid := (select ref from tauto where k = 'c'); m uuid; r jsonb; n int;
begin
  insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, texto, asunto, hilo, estado, momento_at)
    values (a, c, 'entrada', 'Os recuerdo lo del IVA del cuarto trimestre.', 'Re: IVA 4T', 'hilo-tauto-1', 'recibido', now()) returning id into m;
  r := public.conta_crm_tarea_automatica(a, m, jsonb_build_object('motivo', 'plazo', 'area', 'fiscal', 'titulo', 'Presentar el IVA del 4T (otra vez)',
         'plazo', jsonb_build_object('modelo', '303', 'cadencia', 'quarterly', 'ejercicio', 2026, 'periodo', '4T')));
  select count(*) into n from public.conta_crm_tarea where account_id = a and conversacion_id = c and auto_motivo = 'plazo';
  if r ->> 'resultado' <> 'unida' or n <> 1
     or not exists (select 1 from public.conta_crm_tarea where id = (select ref from tauto where k = 't_fiscal') and m = any (auto_mensajes)) then
    raise exception 'PRUEBA TAUTO · 3: se une al hilo, sin duplicar. Sale % (% tareas)', r, n;
  end if;
  insert into tauto values ('m2', m, null);
end $$;

-- ── 4 · Lo que ve y hace quien la recibe ──────────────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v text;
begin
  if not exists (select 1 from public.conta_crm_tareas(a, 'sin_asignar') x where x.id = (select ref from tauto where k = 't_laboral')) then
    raise exception 'PRUEBA TAUTO · 4a: la vista sin_asignar trae la laboral';
  end if;
  if exists (select 1 from public.conta_crm_tareas(a, 'sin_asignar') x where x.responsable_id is not null) then
    raise exception 'PRUEBA TAUTO · 4b: la vista sin_asignar solo trae las de nadie';
  end if;
  v := public.conta_crm_tarea_reasignar((select ref from tauto where k = 't_laboral'), 'c01a0000-0000-4000-8000-0000000000a7');
  if v not like 'Reasignada a %' then raise exception 'PRUEBA TAUTO · 4c: reasignar contesta con contenido. Sale %', v; end if;
  begin
    perform public.conta_crm_tarea_reasignar((select ref from tauto where k = 't_laboral'), 'c01b0000-0000-4000-8000-0000000000b1');
    raise exception 'PRUEBA TAUTO · 4d: no se reasigna a alguien de otra cuenta';
  exception when sqlstate '22023' then null; end;
end $$;
reset role; select set_config('request.jwt.claims', '', true);
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a6', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare v text;
begin
  v := public.conta_crm_tarea_auto_descartar((select ref from tauto where k = 't_fiscal'));
  if v not like 'Cerrada: %no era tarea%' then raise exception 'PRUEBA TAUTO · 4e: descartar contesta con contenido. Sale %', v; end if;
end $$;
reset role; select set_config('request.jwt.claims', '', true);
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; r jsonb;
begin
  if not exists (select 1 from public.conta_crm_tarea where id = (select ref from tauto where k = 't_fiscal') and estado = 'cancelada' and auto_descartada_at is not null) then
    raise exception 'PRUEBA TAUTO · 4f: descartada = cancelada y con la marca';
  end if;
  r := public.conta_crm_tarea_automatica(a, (select ref from tauto where k = 'm2'), jsonb_build_object('motivo', 'plazo', 'area', 'fiscal', 'titulo', 'Presentar el IVA del 4T',
         'plazo', jsonb_build_object('modelo', '303', 'cadencia', 'quarterly', 'ejercicio', 2026, 'periodo', '4T')));
  if r ->> 'resultado' <> 'tumba' then raise exception 'PRUEBA TAUTO · 4g: tras «no era tarea», no vuelve. Sale %', r; end if;
end $$;

-- ── 5 · Fallos y tope ─────────────────────────────────────────────────────────────────────────────────────────────
do $$
declare c2 uuid := (select ref from tauto where k = 'c2'); lote jsonb; ids uuid[]; i int;
begin
  -- El lote del paso 2 ya se llevó este grupo (procesando): se suelta para empezar limpio.
  update public.conta_crm_mensaje_analisis set estado = 'pendiente', intentos = 0 where conversacion_id = c2;
  for i in 1..3 loop
    update public.conta_crm_mensaje_analisis set proximo_at = now() - interval '1 second' where conversacion_id = c2 and estado = 'pendiente';
    lote := public.conta_crm_analisis_reclamar(20);
    select array_agg(v::uuid) into ids from jsonb_array_elements(lote) x, jsonb_array_elements_text(x -> 'ids') v
     where (x ->> 'conversacion_id')::uuid = c2;
    if ids is null then raise exception 'PRUEBA TAUTO · 5a: la vuelta % tenía que reclamar el certificado', i; end if;
    perform public.conta_crm_analisis_fallo(ids, 'La IA ha fallado (529)');
  end loop;
  if not exists (select 1 from public.conta_crm_mensaje_analisis where conversacion_id = c2 and estado = 'error' and intentos = 3 and error like '%529%') then
    raise exception 'PRUEBA TAUTO · 5b: al tercer fallo, error escrito';
  end if;
  update public.conta_crm_mensaje_analisis set estado = 'pendiente', proximo_at = now() - interval '1 second', intentos = 0 where conversacion_id = c2;
  update public.conta_crm_analisis_ajuste set tope_dia = 0;
  if jsonb_array_length(public.conta_crm_analisis_reclamar(20)) <> 0 then raise exception 'PRUEBA TAUTO · 5c: con el tope gastado no se reclama nada'; end if;
  update public.conta_crm_analisis_ajuste set tope_dia = 200;
end $$;

-- ── 6 · Seguridad ─────────────────────────────────────────────────────────────────────────────────────────────────
do $$
begin
  begin
    perform public.conta_crm_tarea_automatica('c01b0000-0000-4000-8000-00000000000b', (select ref from tauto where k = 'm1'), '{"motivo":"peticion","area":"general","titulo":"Algo de otra cuenta"}');
    raise exception 'PRUEBA TAUTO · 6a: otra cuenta con un mensaje de la A tenía que fallar';
  exception when sqlstate '42501' then null; end;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'c01b0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
begin
  begin perform public.conta_crm_analisis_reclamar(20); raise exception 'PRUEBA TAUTO · 6b: una persona no reclama la cola';
  exception when insufficient_privilege then null; end;
  begin perform public.conta_crm_tarea_automatica('c01b0000-0000-4000-8000-00000000000b', (select ref from tauto where k = 'm1'), '{}');
    raise exception 'PRUEBA TAUTO · 6c: una persona no crea tareas automáticas';
  exception when insufficient_privilege then null; end;
  begin perform public.conta_crm_tarea_reasignar((select ref from tauto where k = 't_laboral'), 'c01b0000-0000-4000-8000-0000000000b1');
    raise exception 'PRUEBA TAUTO · 6d: la B no reasigna una tarea de la A';
  exception when sqlstate '42501' or sqlstate 'P0002' then null; end;
  if exists (select 1 from public.conta_crm_mensaje_analisis) then raise exception 'PRUEBA TAUTO · 6e: la B no ve la cola de la A'; end if;
end $$;
reset role; select set_config('request.jwt.claims', '', true);

-- ── 7 · Un fallo del encolado nunca tumba la entrada del correo (el sondeo de Gmail sigue) ──────────────────────
create or replace function public._conta_crm_analisis_encolar(p_conversacion uuid, p_mensaje uuid default null) returns integer
language plpgsql as $$ begin raise exception 'fallo provocado por la prueba'; end $$;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; c uuid; m uuid;
begin
  insert into public.conta_crm_canal_conversacion (account_id, canal, contacto, estado)
    values (a, 'correo', 'fallo.tauto@ejemplo.test', 'sin_contestar') returning id into c;
  insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, texto, hilo, estado)
    values (a, c, 'entrada', 'Hola, ¿me mandáis el 130?', 'hilo-fallo', 'recibido') returning id into m;
  update public.conta_crm_canal_conversacion set cliente_party_id = (select ref from tauto where k = 'p') where id = c;
  if not exists (select 1 from public.conta_crm_canal_mensaje where id = m)
     or not exists (select 1 from public.conta_crm_canal_conversacion where id = c and cliente_party_id is not null) then
    raise exception 'PRUEBA TAUTO · 7: con el encolado roto, el mensaje y la clasificación entran igual';
  end if;
end $$;

select 'PRUEBA TAUTO: todo en verde' as resultado;
rollback;
