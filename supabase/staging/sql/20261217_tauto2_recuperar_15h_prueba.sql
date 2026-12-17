-- supabase/staging/sql/20261217_tauto2_recuperar_15h_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de TAUTO2 (20261217T2105_tauto2_recuperar_15h), que el ensayo pone
-- delante (con la 1945) en la misma sesión. Todo en una transacción con ROLLBACK. Nombra lo que añade:
-- la columna public.conta_crm_mensaje_analisis.origen y sus filas, y lee public.conta_crm_canal_mensaje,
-- public.conta_crm_canal_conversacion y public.conta_crm_responsable_de.
--
-- Cuenta A y cuenta B de la semilla C01. Datos inventados. Como la migración es un fichero, la prueba la vuelve a pasar con
-- \ir las veces que hace falta (es idempotente).
--   1 · Contestado (saliente posterior en su hilo): no entra. Saliente de OTRO hilo: sí entra.
--   2 · Anterior a las 15:00 de Madrid (13:59 UTC): no entra.
--   3 · Sin cliente: no entra. WhatsApp: no entra.
--   4 · Dos entrantes en el mismo hilo: entra solo el último.
--   5 · Otra cuenta aislada: cada fila con su account_id y su cliente.
--   6 · Pasarla dos veces no duplica.
--   7 · Vuelta atrás: borra solo las marcadas y pendientes (una 'hecho' y una de disparador, no).

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA TAUTO2: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_tarea_automatica(uuid,uuid,jsonb)') is null then raise exception 'PRUEBA TAUTO2 · 0: falta la 1945 delante.'; end if;
  if not exists (select 1 from information_schema.columns where table_name = 'conta_crm_mensaje_analisis' and column_name = 'origen') then
    raise exception 'PRUEBA TAUTO2 · 0: falta la migración 2105 delante.';
  end if;
end $$;

create temporary table tauto2 (k text primary key, ref uuid) on commit drop;
grant all on tauto2 to authenticated, anon;
-- Apagada: los disparadores no encolan nada; solo lo que mete la migración.
update public.conta_crm_analisis_ajuste set activo = false;

do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; b constant uuid := 'c01b0000-0000-4000-8000-00000000000b';
  pa uuid; pb uuid; c uuid; m uuid;
  -- un correo (o lo que sea) en una conversación nueva
  ts_ok constant timestamptz := timestamptz '2026-12-17 14:30:00+00';
begin
  insert into public.party (account_id, name, tax_id, source) values (a, 'Cliente Prueba Dos SL', public.party_nif('B00000030'), 'manual') returning id into pa;
  insert into public.party (account_id, name, tax_id, source) values (b, 'Cliente Prueba Tres SL', public.party_nif('B00000031'), 'manual') returning id into pb;

  -- 1 · contestado: entrada 15:30 UTC, salida 16:00 UTC, mismo hilo
  insert into public.conta_crm_canal_conversacion (account_id, canal, contacto, estado, cliente_party_id) values (a, 'correo', 'contestado.t2@ejemplo.test', 'contestada', pa) returning id into c;
  insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, texto, hilo, estado, momento_at) values (a, c, 'entrada', 'Necesito el modelo 111.', 'h-cont', 'recibido', ts_ok) returning id into m;
  insert into tauto2 values ('contestado', m);
  insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, texto, hilo, estado, momento_at) values (a, c, 'salida', 'Hecho.', 'h-cont', 'enviado', ts_ok + interval '30 minutes');
  -- 1b · saliente de OTRO hilo de la misma conversación: no contesta a este
  insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, texto, hilo, estado, momento_at) values (a, c, 'entrada', 'Otra cosa: el modelo 303.', 'h-otro', 'recibido', ts_ok + interval '1 hour') returning id into m;
  insert into tauto2 values ('otro_hilo', m);
  insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, texto, hilo, estado, momento_at) values (a, c, 'salida', 'Re: otra', 'h-cont', 'enviado', ts_ok + interval '2 hours');

  -- 2 · anterior a las 15 h de Madrid (13:59:59 UTC)
  insert into public.conta_crm_canal_conversacion (account_id, canal, contacto, estado, cliente_party_id) values (a, 'correo', 'antes.t2@ejemplo.test', 'sin_contestar', pa) returning id into c;
  insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, texto, hilo, estado, momento_at) values (a, c, 'entrada', 'Muy temprano.', 'h-antes', 'recibido', timestamptz '2026-12-17 13:59:59+00') returning id into m;
  insert into tauto2 values ('antes', m);

  -- 3 · sin cliente; y WhatsApp con cliente
  insert into public.conta_crm_canal_conversacion (account_id, canal, contacto, estado) values (a, 'correo', 'sincliente.t2@ejemplo.test', 'sin_contestar') returning id into c;
  insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, texto, hilo, estado, momento_at) values (a, c, 'entrada', 'Soy nuevo.', 'h-sin', 'recibido', ts_ok) returning id into m;
  insert into tauto2 values ('sin_cliente', m);
  insert into public.conta_crm_canal_conversacion (account_id, canal, contacto, estado, cliente_party_id) values (a, 'whatsapp', '+34600000099', 'sin_contestar', pa) returning id into c;
  insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, texto, estado, momento_at) values (a, c, 'entrada', 'Por WhatsApp.', 'recibido', ts_ok) returning id into m;
  insert into tauto2 values ('whatsapp', m);

  -- 4 · dos entrantes en el mismo hilo, sin salida: entra el último
  insert into public.conta_crm_canal_conversacion (account_id, canal, contacto, estado, cliente_party_id) values (a, 'correo', 'dos.t2@ejemplo.test', 'sin_contestar', pa) returning id into c;
  insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, texto, hilo, estado, momento_at) values (a, c, 'entrada', 'Primero.', 'h-dos', 'recibido', ts_ok) returning id into m;
  insert into tauto2 values ('dos_1', m);
  insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, texto, hilo, estado, momento_at) values (a, c, 'entrada', 'Segundo, el último.', 'h-dos', 'recibido', ts_ok + interval '3 hours') returning id into m;
  insert into tauto2 values ('dos_2', m);

  -- 5 · otra cuenta, un correo sin contestar
  insert into public.conta_crm_canal_conversacion (account_id, canal, contacto, estado, cliente_party_id) values (b, 'correo', 'b.t2@ejemplo.test', 'sin_contestar', pb) returning id into c;
  insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, texto, hilo, estado, momento_at) values (b, c, 'entrada', 'Soy de la otra cuenta.', 'h-b', 'recibido', ts_ok) returning id into m;
  insert into tauto2 values ('cuenta_b', m);
  insert into tauto2 values ('pa', pa), ('pb', pb);
end $$;

\ir ../../migrations/20261217T2105_tauto2_recuperar_15h.sql

do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; b constant uuid := 'c01b0000-0000-4000-8000-00000000000b'; v_k text;
begin
  for v_k in select unnest(array['contestado', 'antes', 'sin_cliente', 'whatsapp', 'dos_1']) loop
    if exists (select 1 from public.conta_crm_mensaje_analisis where mensaje_id = (select ref from tauto2 where tauto2.k = v_k)) then
      raise exception 'PRUEBA TAUTO2 · 1-4: «%» no tenía que entrar', v_k;
    end if;
  end loop;
  for v_k in select unnest(array['otro_hilo', 'dos_2', 'cuenta_b']) loop
    if not exists (select 1 from public.conta_crm_mensaje_analisis where mensaje_id = (select ref from tauto2 where tauto2.k = v_k)
                      and estado = 'pendiente' and origen = 'recuperar_15h_20261217') then
      raise exception 'PRUEBA TAUTO2 · 1-5: «%» tenía que entrar, pendiente y marcado', v_k;
    end if;
  end loop;
  -- 5 · cada fila, con su cuenta y su cliente
  if (select count(*) from public.conta_crm_mensaje_analisis where origen = 'recuperar_15h_20261217' and account_id = b and party_id = (select ref from tauto2 where k = 'pb')) <> 1
     or exists (select 1 from public.conta_crm_mensaje_analisis where account_id = a and party_id = (select ref from tauto2 where k = 'pb')) then
    raise exception 'PRUEBA TAUTO2 · 5: la cuenta B se queda con lo suyo';
  end if;
end $$;

-- 6 · Pasarla dos veces no duplica
create temporary table tauto2_n on commit drop as select count(*)::int n from public.conta_crm_mensaje_analisis where origen = 'recuperar_15h_20261217';
\ir ../../migrations/20261217T2105_tauto2_recuperar_15h.sql
do $$
begin
  if (select count(*) from public.conta_crm_mensaje_analisis where origen = 'recuperar_15h_20261217') <> (select n from tauto2_n) or (select n from tauto2_n) < 3 then
    raise exception 'PRUEBA TAUTO2 · 6: la segunda pasada no duplica (antes %, ahora %)', (select n from tauto2_n), (select count(*) from public.conta_crm_mensaje_analisis where origen = 'recuperar_15h_20261217');
  end if;
  if (select count(*) from public.conta_crm_mensaje_analisis where mensaje_id in (select ref from tauto2 where k in ('otro_hilo', 'dos_2', 'cuenta_b'))) <> 3 then
    raise exception 'PRUEBA TAUTO2 · 6: una fila por mensaje';
  end if;
  -- 7 · para la vuelta atrás: una marcada ya procesada y una de disparador (sin marca)
  update public.conta_crm_mensaje_analisis set estado = 'hecho', analizado_at = now() where mensaje_id = (select ref from tauto2 where k = 'cuenta_b');
  insert into public.conta_crm_mensaje_analisis (account_id, mensaje_id, conversacion_id, canal, hilo, party_id)
    select account_id, id, conversacion_id, 'correo', hilo, (select ref from tauto2 where k = 'pa')
      from public.conta_crm_canal_mensaje where id = (select ref from tauto2 where k = 'dos_1');
end $$;
\ir ../../vuelta-atras/20261217T2105_tauto2_recuperar_15h.down.sql
do $$
begin
  if exists (select 1 from public.conta_crm_mensaje_analisis where mensaje_id in (select ref from tauto2 where k in ('otro_hilo', 'dos_2'))) then
    raise exception 'PRUEBA TAUTO2 · 7: la vuelta atrás borra las marcadas y pendientes';
  end if;
  if not exists (select 1 from public.conta_crm_mensaje_analisis where mensaje_id = (select ref from tauto2 where k = 'cuenta_b') and estado = 'hecho')
     or not exists (select 1 from public.conta_crm_mensaje_analisis where mensaje_id = (select ref from tauto2 where k = 'dos_1') and origen is null) then
    raise exception 'PRUEBA TAUTO2 · 7: la procesada y la de disparador se quedan';
  end if;
  raise notice 'PRUEBA TAUTO2 · todo en verde';
end $$;
rollback;
