-- supabase/staging/sql/20261227_duc8e9_ped1_pedir_facturas_prueba.sql
--
-- SOLO STAGING. Prueba del PED1 (20261227T0700_duc8e9_ped1_pedir_facturas_sale), que el ensayo pone delante en la misma sesión. Todo en una transacción con
-- ROLLBACK. En la gestoría de ejemplo del núcleo (K02), con datos inventados (T11), en 2031. Nada sale: en la cola solo hay mensajes de esta transacción.
--   1. Apagado: enviar se niega y no deja nada; guardar sin enviar guarda y lo dice.
--   2. Encender lo hace un administrador, con el correo del despacho conectado, y no manda lo guardado.
--   3. Enviar: un mensaje en la cola, para esa dirección. Volver a pedir quita el cargo del correo de antes. Deshacer lo deja sin pedir.
--   4. Un envío que falla se ve como fallido, con su porqué.
--   5. El recordatorio: ni antes de los 7 días, ni en fin de semana, ni con lo que ya ha llegado, ni si ha contestado, ni dos veces, ni apagado.
--   6. La respuesta: solo la del mismo hilo con adjuntos, una vez, y el fichero repetido no entra dos veces. Lo del servidor no lo llama una persona.
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then raise exception 'PRUEBA PED1: esta base tiene cuentas de producción. No se toca nada.'; end if;
  if to_regprocedure('public.conta_banco_pedir_como(uuid)') is null then raise exception 'PRUEBA PED1 · 0: falta la 20261227T0700 delante.'; end if;
end $$;
set local statement_timeout = '60s';

do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; ext constant uuid := 'ed100000-0000-4000-8000-0000000000e1'; tes constant uuid := 'c0e20000-0000-4000-8000-0000000000b0';
begin
  delete from public.conta_banco_pedir_ajuste where account_id = a;
  update public.conta_crm_canal_buzon set estado = 'sin_conectar' where account_id = a;
  insert into public.bank_statement (id, account_id, company_id, treasury_account_id, source, format, period_from, period_to, movements_count, new_count, repeated_count, continuity, unchecked_reason)
  values (ext, a, emp, tes, 'fichero', 'excel', '2031-10-01', '2031-10-31', 4, 4, 0, 'sin_saldo', 'PRUEBA PED1');
  insert into public.bank_movement (id, account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, bank_concept, clean_concept, fingerprint, soft_fingerprint)
  select ('ed100000-0000-4000-8000-00000000010' || n)::uuid, a, emp, tes, ext, '2031-10-05', '2031-10-05', imp, c, c, 'ped1-' || n, 'ped1s-' || n
    from (values (1, -78.51, 'ADEUDO TELEFONIA DE MUESTRA SA'), (2, -14.81, 'PAGO GASOLINERA DE MUESTRA SL'), (3, -40.03, 'ADEUDO FIBRA DE MUESTRA SA'), (4, -6.91, 'ADEUDO MOVIL DE MUESTRA SA')) v(n, imp, c);
end $$;

create function pg_temp.pedir(p_n int[], p_enviar boolean) returns jsonb language sql as $$
  select public.conta_banco_est_procesar('c0e20000-0000-4000-8000-0000000000e3',
    (select jsonb_agg(jsonb_build_object('movimiento', 'ed100000-0000-4000-8000-00000000010' || n, 'accion', 'pedir')) from unnest(p_n) n),
    jsonb_build_object('para', 'Titular@Ejemplo.test', 'asunto', 'Nos faltan facturas', 'cuerpo', 'Hola: faltan.', 'recordatorio', true, 'enviar', p_enviar, 'saludo', 'Hola, Marta:', 'firma', 'Asesoría de Ejemplo', 'cuenta', 'cuenta ··0000',
      'lineas', (select jsonb_object_agg('ed100000-0000-4000-8000-00000000010' || n, 'LINEA ' || n) from unnest(p_n) n)))
$$;
create function pg_temp.falla(p_sql text, p_como text) returns void language plpgsql as $$
begin
  execute p_sql; raise exception 'PRUEBA PED1: tenía que negarse: %', p_sql using errcode = 'XX999';
exception when sqlstate 'XX999' then raise; when others then if sqlerrm not like p_como then raise exception 'PRUEBA PED1: se niega con otra frase: %', sqlerrm; end if; end $$;
create function pg_temp.persona() returns void language sql as $$ select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true) $$;
create function pg_temp.reloj() returns void language sql as $$ select set_config('request.jwt.claims', '{"role":"service_role"}', true) $$;
create function pg_temp.pet(p_n int) returns public.conta_banco_peticion language sql as $$
  select q from public.conta_banco_peticion q join public.conta_banco_revision v on v.peticion_id = q.id where v.movement_id = ('ed100000-0000-4000-8000-00000000010' || p_n)::uuid $$;

do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; m constant text := 'ed100000-0000-4000-8000-00000000010';
  r jsonb; j jsonb; q public.conta_banco_peticion; vieja uuid; b uuid := gen_random_uuid(); n int; msg record; e1 uuid; e2 uuid; t text;
begin
  -- 1
  perform pg_temp.persona();
  perform pg_temp.falla('select pg_temp.pedir(array[1], true)', '%apagado%');
  if exists (select 1 from public.conta_banco_revision where movement_id = (m || 1)::uuid) then raise exception 'PRUEBA PED1 · 1: se ha quedado algo a medias.'; end if;
  r := pg_temp.pedir(array[1, 2], false);
  if r ->> 'texto' not like '%NO se ha enviado%' or (r ->> 'enviando')::boolean then raise exception 'PRUEBA PED1 · 1: no dice que no ha salido: %', r; end if;
  q := pg_temp.pet(1); vieja := q.id;
  if q.estado <> 'preparada' or q.mensaje_id is not null then raise exception 'PRUEBA PED1 · 1: guardado mal.'; end if;
  j := public.conta_banco_pedir_como(emp);
  if (j ->> 'encendido')::boolean or j -> 'desde' <> 'null'::jsonb or (j ->> 'guardados')::int < 1 or j #>> '{peticiones,0,estado}' <> 'sin_enviar' then raise exception 'PRUEBA PED1 · 1: como: %', j; end if;

  -- 2
  if not public._conta_crm_es_admin(a) then insert into public.conta_crm_rol (account_id, user_id, rol) values (a, 'c0e20000-0000-4000-8000-0000000000e1', 'administrador') on conflict do nothing; end if;
  perform pg_temp.falla(format('select public.conta_banco_pedir_encender(%L, true)', emp), '%Conecta antes%');
  delete from public.conta_crm_canal_buzon where account_id = a;
  insert into public.conta_crm_canal_buzon (id, account_id, user_id, correo, estado, compartido, conectado_at) values (b, a, 'c0e20000-0000-4000-8000-0000000000e1', 'despacho@ejemplo.test', 'conectada', true, now());
  t := public.conta_banco_pedir_encender(emp, true);
  if exists (select 1 from public.conta_crm_canal_mensaje where account_id = a and buzon_id = b) then raise exception 'PRUEBA PED1 · 2: encender ha mandado algo.'; end if;
  if public.conta_banco_pedir_como(emp) ->> 'desde' <> 'despacho@ejemplo.test' or not public.conta_banco_pedir_como(emp) -> 'del_despacho' ? 'despacho@ejemplo.test' then raise exception 'PRUEBA PED1 · 2: desde.'; end if;

  -- 3
  r := pg_temp.pedir(array[1, 3, 4], true); q := pg_temp.pet(1);
  if not (r ->> 'enviando')::boolean or q.estado <> 'enviada' then raise exception 'PRUEBA PED1 · 3: no ha salido: %', r; end if;
  select x.*, c.contacto into msg from public.conta_crm_canal_mensaje x join public.conta_crm_canal_conversacion c on c.id = x.conversacion_id where x.id = q.mensaje_id;
  if msg.contacto <> 'titular@ejemplo.test' or msg.estado <> 'pendiente' or msg.texto <> 'Hola: faltan.' then raise exception 'PRUEBA PED1 · 3: mensaje.'; end if;
  if (select movimientos from public.conta_banco_peticion where id = vieja) <> array[(m || 2)::uuid] then raise exception 'PRUEBA PED1 · 3: el cargo sigue en el correo de antes.'; end if;
  perform public.conta_banco_est_deshacer(emp, null, array[(m || 4)::uuid]);
  if exists (select 1 from public.conta_banco_revision where movement_id = (m || 4)::uuid) then raise exception 'PRUEBA PED1 · 3: deshacer.'; end if;

  -- 4
  perform pg_temp.reloj();
  perform public.conta_crm_canal_correo_resultado(q.mensaje_id, null, null, 'Gmail: no se ha podido.', null);
  perform pg_temp.persona();
  select x into j from jsonb_array_elements(public.conta_banco_pedir_como(emp) -> 'peticiones') x where x ->> 'id' = q.id::text;
  if j ->> 'estado' <> 'fallida' or j ->> 'fallo' <> 'Gmail: no se ha podido.' then raise exception 'PRUEBA PED1 · 4: %', j; end if;
  perform pg_temp.pedir(array[1, 3], true); q := pg_temp.pet(1);
  perform pg_temp.reloj();
  perform public.conta_crm_canal_correo_resultado(q.mensaje_id, 'ped1-1@ejemplo.test', 'hilo-ped1', null, null);
  update public.conta_crm_canal_mensaje set enviado_at = '2031-11-03 10:00+01', momento_at = '2031-11-03 10:00+01' where id = q.mensaje_id;

  -- 5 · El 03/11/2031 es lunes: toca el lunes 10.
  if public.conta_banco_pedir_pasada('2031-11-07 11:00+01') <> 0 or public.conta_banco_pedir_pasada('2031-11-15 11:00+01') <> 0 or public.conta_banco_pedir_pasada('2031-11-10 18:00+01') <> 0 then raise exception 'PRUEBA PED1 · 5: sale antes, en sábado o de noche.'; end if;
  update public.conta_banco_pedir_ajuste set encendido = false where account_id = a;
  if public.conta_banco_pedir_pasada('2031-11-10 11:00+01') <> 0 then raise exception 'PRUEBA PED1 · 5: sale apagado.'; end if;
  update public.conta_banco_pedir_ajuste set encendido = true where account_id = a;
  insert into public.supplier_invoice (account_id, company_id, status, invoice_number, invoice_date, issuer_name, tax_base_total, tax_total, grand_total, created_at) values (a, emp, 'en_revision', 'FIB-1', '2031-10-05', 'FIBRA DE MUESTRA, S.A.', 33.08, 6.95, 40.03, now() + interval '1 minute');
  -- Con una respuesta del cliente, no sale; sin ella, sí.
  insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, proveedor_id, tipo, texto, asunto, buzon_id, hilo, estado, momento_at, gmail_id, adjuntos)
  select a, conversacion_id, 'entrada', 'ped1-r1@ejemplo.test', 'correo', 'Te lo mando', 'Re: Nos faltan facturas', b, 'hilo-ped1', 'recibido', '2031-11-04 10:00+01', 'g1', true from public.conta_crm_canal_mensaje where id = q.mensaje_id returning id into e1;
  if public.conta_banco_pedir_pasada('2031-11-10 11:00+01') <> 0 then raise exception 'PRUEBA PED1 · 5: sale habiendo contestado.'; end if;
  update public.conta_crm_canal_mensaje set momento_at = '2031-11-01 10:00+01' where id = e1;
  if public.conta_banco_pedir_pasada('2031-11-10 11:00+01') <> 1 or public.conta_banco_pedir_pasada('2031-11-11 11:00+01') <> 0 then raise exception 'PRUEBA PED1 · 5: tiene que salir uno y solo uno.'; end if;
  select x.* into msg from public.conta_banco_peticion y join public.conta_crm_canal_mensaje x on x.id = y.recordatorio_mensaje_id where y.id = q.id;
  if msg.texto not like '%LINEA 1%' or msg.texto like '%LINEA 3%' or msg.asunto not like '%1 factura %' or msg.hilo <> 'hilo-ped1' then raise exception 'PRUEBA PED1 · 5: el recordatorio: %', msg.texto; end if;

  -- 6
  if (select count(*) from public.conta_banco_respuestas_tomar(5)) <> 0 then raise exception 'PRUEBA PED1 · 6: coge lo de antes de enviarse.'; end if;
  update public.conta_crm_canal_mensaje set momento_at = '2031-11-04 10:00+01' where id = e1;
  insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, proveedor_id, tipo, asunto, buzon_id, hilo, estado, momento_at, gmail_id, adjuntos)
  select a, conversacion_id, 'entrada', 'ped1-r2@ejemplo.test', 'correo', 'Otra cosa', b, 'otro-hilo', 'recibido', '2031-11-04 11:00+01', 'g2', true from public.conta_crm_canal_mensaje where id = q.mensaje_id returning id into e2;
  select count(*), min(x ->> 'mensaje_id') into n, t from public.conta_banco_respuestas_tomar(5) x;
  if n <> 1 or t <> e1::text then raise exception 'PRUEBA PED1 · 6: coge % (%).', n, t; end if;
  if (select count(*) from public.conta_banco_respuestas_tomar(5)) <> 0 then raise exception 'PRUEBA PED1 · 6: la coge dos veces.'; end if;
  r := public.conta_banco_respuesta_llegada(e1, jsonb_build_object('ruta', a::text || '/pedidas/x.pdf', 'nombre', 'x.pdf', 'tipo', 'application/pdf', 'bytes', 10, 'sha256', repeat('ed', 32)));
  if (r ->> 'ya_estaba')::boolean or not (public.conta_banco_respuesta_llegada(e1, jsonb_build_object('ruta', a::text || '/pedidas/x.pdf', 'nombre', 'x.pdf', 'sha256', repeat('ed', 32))) ->> 'ya_estaba')::boolean then raise exception 'PRUEBA PED1 · 6: llegada.'; end if;
  if not exists (select 1 from public.document_inbox where id = (r ->> 'id')::uuid and company_id = emp and status = 'recibido') then raise exception 'PRUEBA PED1 · 6: no está en la puerta.'; end if;
  perform public.conta_banco_respuesta_apuntar(e1, 'hecho', '[]'::jsonb, '1 factura leída.');
  if has_function_privilege('authenticated', 'public.conta_banco_respuestas_tomar(integer)', 'execute') or has_function_privilege('authenticated', 'public.conta_banco_pedir_pasada(timestamptz)', 'execute')
     or has_function_privilege('anon', 'public.conta_banco_pedir_como(uuid)', 'execute') or has_table_privilege('authenticated', 'public.conta_banco_respuesta', 'select') then raise exception 'PRUEBA PED1 · 6: permisos.'; end if;

  -- 7 · Mandada al propio despacho (la dirección del buzón): sale igual, su hilo se mira y lo que contesten sigue el mismo camino.
  perform pg_temp.persona();
  r := public.conta_banco_est_procesar(emp, jsonb_build_array(jsonb_build_object('movimiento', m || 4, 'accion', 'pedir')),
    jsonb_build_object('para', 'despacho@ejemplo.test', 'asunto', 'Nos falta 1 factura', 'cuerpo', 'Hola', 'recordatorio', true, 'enviar', true, 'lineas', jsonb_build_object(m || 4, 'LINEA 4')));
  q := pg_temp.pet(4); perform pg_temp.reloj();
  if (select count(*) from public.conta_banco_hilos_tomar()) <> 0 then raise exception 'PRUEBA PED1 · 7: mira un hilo que aún no existe.'; end if;
  perform public.conta_crm_canal_correo_resultado(q.mensaje_id, 'ped1-p@ejemplo.test', 'hilo-propio', null, null);
  select count(*), min(x ->> 'hilo') into n, t from public.conta_banco_hilos_tomar() x;
  if n <> 1 or t <> 'hilo-propio' or (select count(*) from public.conta_banco_hilos_tomar()) <> 0 then raise exception 'PRUEBA PED1 · 7: hilos % %.', n, t; end if;
  j := jsonb_build_object('id', 'ped1-pr@ejemplo.test', 'gmail_id', 'g3', 'ts', now() + interval '1 hour', 'adjuntos', true);
  if not public.conta_banco_hilo_apuntar(q.id, j) or public.conta_banco_hilo_apuntar(q.id, j) then raise exception 'PRUEBA PED1 · 7: se apunta una vez.'; end if;
  if public._conta_banco_pedir_contesto(q.id) is null or (select count(*) from public.conta_banco_respuestas_tomar(5) x where x ->> 'gmail_id' = 'g3') <> 1 then raise exception 'PRUEBA PED1 · 7: la respuesta no sigue el camino.'; end if;
end $$;

-- 7b · Como la persona de verdad, con el papel de la app: lee cómo va y no llega a lo de dentro.
select pg_temp.persona(), set_config('ped1.emp', (select company_id::text from public.conta_banco_peticion where para = 'despacho@ejemplo.test' limit 1), true);
set local role authenticated;
do $$ begin
  if jsonb_array_length(public.conta_banco_pedir_como(current_setting('ped1.emp')::uuid) -> 'peticiones') = 0 then raise exception 'PRUEBA PED1 · 7b: no ve sus peticiones.'; end if;
  begin perform public._conta_banco_pedir_mandar(gen_random_uuid()); raise exception 'PRUEBA PED1 · 7b: llega a mandar por dentro.'; exception when insufficient_privilege then null; end;
end $$;
reset role;

-- 8 · La vuelta atrás, con peticiones dentro: se quita la marca de salida (con ella se niega), la función vuelve a la de antes y las peticiones siguen.
create temp table t_ped1 on commit drop as select count(*) n from public.conta_banco_peticion;
update public.conta_banco_peticion set mensaje_id = null where mensaje_id is not null;
\i supabase/vuelta-atras/20261227T0700_duc8e9_ped1_pedir_facturas_sale.down.sql
do $$ begin
  if pg_get_functiondef('public.conta_banco_est_procesar(uuid,jsonb,jsonb,text)'::regprocedure) like '%_conta_banco_pedir_mandar%' or to_regprocedure('public.conta_banco_pedir_como(uuid)') is not null
     or to_regclass('public.conta_banco_respuesta') is not null then raise exception 'PRUEBA PED1 · 8: la vuelta atrás no lo deja como estaba.'; end if;
  if (select count(*) from public.conta_banco_peticion) <> (select n from t_ped1) or (select n from t_ped1) = 0 then raise exception 'PRUEBA PED1 · 8: se pierden peticiones.'; end if;
  raise notice 'PRUEBA PED1 · verde.';
end $$;
rollback;
