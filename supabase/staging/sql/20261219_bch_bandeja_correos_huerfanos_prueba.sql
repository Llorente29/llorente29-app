-- supabase/staging/sql/20261219_bch_bandeja_correos_huerfanos_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de BCH (20261219T0100…0115), que la tanda pone delante en la misma
-- sesión. Todo en una transacción con ROLLBACK. Nombra lo que cambia: public.conta_crm_canal_conversacion (disparador
-- conta_crm_canal_conversacion_bch_cliente) y public.conta_crm_tarea (disparador conta_crm_tarea_b_cola_bandeja), y lo
-- que añade: public._conta_crm_correo_cliente, public._conta_crm_bch_responsable, public.conta_crm_bch_cambio,
-- public.conta_crm_tareas_cola_bandeja y public.conta_crm_canal_por_revisar.
--
-- Cuenta A y cuenta B de la semilla C01. Datos inventados (dominio ejemplo.test). Las migraciones de datos se vuelven a
-- pasar con \ir (son idempotentes) y sus vueltas atrás también.
--   1 · El cliente de un correo: mayúsculas y espacios no importan; ficha de empresa del CRM, persona de contacto y datos
--       del cliente; el mismo correo en otra cuenta no cuenta (regla 9); dos clientes → no se elige; un correo del propio
--       despacho (dominio de sus buzones) no es de ningún cliente.
--   2 · Disparador: la conversación nueva se enlaza sola; la de dos clientes queda para revisar.
--   3 · 0105: la que ya existía sin cliente se enlaza; su vuelta atrás la deja como estaba.
--   4 · 0110: entra el último entrante sin contestar desde el 01/12 y antes del arranque; no lo contestado, ni lo de
--       noviembre, ni lo de después del arranque, ni lo sin cliente; dos pasadas no duplican; su vuelta atrás borra solo
--       lo suyo pendiente.
--   5 · Tareas: sin nadie → cola de la bandeja; con regla del buzón → su responsable; al asignar, sale de la cola; al poner
--       responsable al cliente, sus tareas de la cola pasan a esa persona.
--   6 · 0115: la automática vieja sin responsable va a la cola; la manual no se toca; su vuelta atrás la deja como estaba.
--   7 · Como usuario: quien es de la A ve su cola y lo que hay que revisar, y el botón «Repartir la cola» reparte y lo
--       dice con cifras; la de la B no entra en la A; nadie llama a las piezas internas.
--   8 · La vuelta atrás entera (0115, 0110, 0105 y 0100) quita lo nuevo.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA BCH: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public._conta_crm_correo_cliente(uuid,text)') is null or to_regclass('public.conta_crm_bch_cambio') is null then
    raise exception 'PRUEBA BCH · 0: falta la 0100 delante.';
  end if;
end $$;

create temporary table bch (k text primary key, ref uuid) on commit drop;
grant all on bch to authenticated, anon;
-- Apagada: los disparadores de TAUTO no encolan; el arranque, fijo el 17/12 a las 18:45 UTC.
insert into public.conta_crm_analisis_ajuste (id, activo, desde_at) values (true, false, timestamptz '2026-12-17 18:45:00+00')
on conflict (id) do update set activo = false, desde_at = excluded.desde_at;

do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; b constant uuid := 'c01b0000-0000-4000-8000-00000000000b';
  pa uuid; pa2 uuid; pa3 uuid; pb uuid; k record; c uuid;
begin
  insert into public.party (account_id, name, tax_id, source) values (a, 'Cliente Prueba Bch Uno SL', public.party_nif('B00000041'), 'manual') returning id into pa;
  insert into public.party (account_id, name, tax_id, source) values (a, 'Cliente Prueba Bch Dos SL', public.party_nif('B00000042'), 'manual') returning id into pa2;
  insert into public.party (account_id, name, tax_id, source) values (a, 'Cliente Prueba Bch Tres SL', public.party_nif('B00000043'), 'manual') returning id into pa3;
  insert into public.party (account_id, name, tax_id, source) values (b, 'Cliente Prueba Bch Cuatro SL', public.party_nif('B00000044'), 'manual') returning id into pb;
  insert into bch values ('pa', pa), ('pa2', pa2), ('pa3', pa3), ('pb', pb);

  -- La ficha de empresa del CRM (con espacios y mayúsculas), una persona de contacto y los datos del cliente.
  insert into public.conta_crm_fuente (account_id, crm, tipo, externo_id, party_id, nif_estado, correo)
  values (a, 'bitrix24', 'company', 'bch-e1', pa, 'valido', ' Empresa.Uno@Ejemplo.TEST ');
  insert into public.conta_gestoria_ficha (account_id, crm, tipo_ficha, id_externo, de_empresa, party_id, ficha, huella, leido_at)
  values (a, 'bitrix24', 'contacto', 'bch-c1', 'bch-e1', pa, jsonb_build_object('idExterno', 'bch-c1', 'nombre', 'Contacto Inventado', 'correos', jsonb_build_array('persona.uno@ejemplo.test')), 'x', now());
  insert into public.conta_crm_cliente_dato (party_id, account_id, datos) values (pa3, a, jsonb_build_object('correo', 'tres@ejemplo.test'));
  -- El mismo correo en DOS clientes de A; y el de pa también en la cuenta B (no debe contar en A).
  insert into public.conta_crm_fuente (account_id, crm, tipo, externo_id, party_id, nif_estado, correo) values (a, 'bitrix24', 'company', 'bch-e2', pa2, 'valido', 'compartido@ejemplo.test');
  insert into public.conta_crm_fuente (account_id, crm, tipo, externo_id, party_id, nif_estado, correo) values (a, 'bitrix24', 'company', 'bch-e3', pa3, 'valido', 'compartido@ejemplo.test');
  insert into public.conta_crm_fuente (account_id, crm, tipo, externo_id, party_id, nif_estado, correo) values (b, 'bitrix24', 'company', 'bch-e4', pb, 'valido', 'empresa.uno@ejemplo.test');

  -- 1 · la función
  select * into k from public._conta_crm_correo_cliente(a, 'EMPRESA.uno@ejemplo.test  ');
  if k.party_id is distinct from pa or k.candidatos <> 1 then raise exception 'PRUEBA BCH · 1a: la ficha de empresa no casa (% · %).', k.party_id, k.candidatos; end if;
  select * into k from public._conta_crm_correo_cliente(a, 'persona.uno@ejemplo.test');
  if k.party_id is distinct from pa then raise exception 'PRUEBA BCH · 1b: la persona de contacto no casa.'; end if;
  select * into k from public._conta_crm_correo_cliente(a, 'Tres@Ejemplo.test');
  if k.party_id is distinct from pa3 then raise exception 'PRUEBA BCH · 1c: los datos del cliente no casan.'; end if;
  select * into k from public._conta_crm_correo_cliente(b, 'empresa.uno@ejemplo.test');
  if k.party_id is distinct from pb or k.candidatos <> 1 then raise exception 'PRUEBA BCH · 1d: la cuenta B ve un cliente de A (regla 9).'; end if;
  select * into k from public._conta_crm_correo_cliente(a, 'compartido@ejemplo.test');
  if k.party_id is not null or k.candidatos <> 2 then raise exception 'PRUEBA BCH · 1e: con dos clientes eligió uno (% · %).', k.party_id, k.candidatos; end if;
  -- 1g · un correo del propio despacho (dominio de un buzón de la cuenta) no es de ningún cliente, aunque esté en dos fichas
  insert into public.conta_crm_canal_buzon (account_id, user_id, compartido, estado, correo) values (a, 'c01a0000-0000-4000-8000-0000000000a1', true, 'sin_conectar', 'buzon@gestoria-bch.test');
  insert into public.conta_crm_fuente (account_id, crm, tipo, externo_id, party_id, nif_estado, correo) values (a, 'bitrix24', 'contact', 'bch-c5', pa2, 'valido', 'Socia@Gestoria-bch.test');
  insert into public.conta_crm_fuente (account_id, crm, tipo, externo_id, party_id, nif_estado, correo) values (a, 'bitrix24', 'contact', 'bch-c6', pa3, 'valido', 'socia@gestoria-bch.test');
  select * into k from public._conta_crm_correo_cliente(a, 'socia@gestoria-bch.test');
  if k.party_id is not null or k.candidatos <> 0 then raise exception 'PRUEBA BCH · 1g: un correo del despacho casa con clientes (% · %).', k.party_id, k.candidatos; end if;
  -- … y en la cuenta B (sin ese buzón) sí sería un correo cualquiera: no casa porque no hay fichas, no por el despacho.
  if not public._conta_crm_correo_del_despacho(a, ' SOCIA@gestoria-bch.test') or public._conta_crm_correo_del_despacho(b, 'socia@gestoria-bch.test') then
    raise exception 'PRUEBA BCH · 1h: el despacho de una cuenta se mira en la otra.'; end if;
  select * into k from public._conta_crm_correo_cliente(a, 'nadie@ejemplo.test');
  if k.party_id is not null or k.candidatos <> 0 then raise exception 'PRUEBA BCH · 1f: un desconocido casa.'; end if;

  -- 2 · el disparador
  insert into public.conta_crm_canal_conversacion (account_id, canal, contacto, estado) values (a, 'correo', 'persona.uno@ejemplo.test', 'sin_contestar') returning id into c;
  if (select cliente_party_id from public.conta_crm_canal_conversacion where id = c) is distinct from pa then raise exception 'PRUEBA BCH · 2a: la conversación nueva no se enlaza.'; end if;
  if (select cliente_nombre from public.conta_crm_canal_conversacion where id = c) is distinct from 'Cliente Prueba Bch Uno SL' then raise exception 'PRUEBA BCH · 2b: sin nombre del cliente.'; end if;
  insert into bch values ('conv_nueva', c);
  insert into public.conta_crm_canal_conversacion (account_id, canal, contacto, estado) values (a, 'correo', 'compartido@ejemplo.test', 'sin_contestar') returning id into c;
  if (select cliente_party_id is null and cliente_revisar_at is not null and cliente_candidatos = 2 from public.conta_crm_canal_conversacion where id = c) is not true then
    raise exception 'PRUEBA BCH · 2c: la de dos clientes no queda para revisar.'; end if;
  insert into bch values ('conv_revisar', c);
  -- WhatsApp: no se toca.
  insert into public.conta_crm_canal_conversacion (account_id, canal, contacto, estado) values (a, 'whatsapp', '+34600000041', 'sin_contestar') returning id into c;
  if (select cliente_party_id from public.conta_crm_canal_conversacion where id = c) is not null then raise exception 'PRUEBA BCH · 2d: tocó un WhatsApp.'; end if;
  -- la de un compañero del despacho: ni cliente ni «revisar»
  insert into public.conta_crm_canal_conversacion (account_id, canal, contacto, estado) values (a, 'correo', 'socia@gestoria-bch.test', 'sin_contestar') returning id into c;
  if (select cliente_party_id is null and cliente_revisar_at is null from public.conta_crm_canal_conversacion where id = c) is not true then
    raise exception 'PRUEBA BCH · 2e: la del despacho se enlaza o queda para revisar.'; end if;

  -- 3 · una que ya existía sin cliente (como antes de la 0100: el disparador, apagado en esta transacción)
  perform set_config('conta_crm.bch_sin_enlace', 'si', true);
  insert into public.conta_crm_canal_conversacion (account_id, canal, contacto, estado, creado_at) values (a, 'correo', 'empresa.uno@ejemplo.test', 'sin_contestar', timestamptz '2026-12-10 10:00:00+00') returning id into c;
  insert into bch values ('conv_vieja', c);
  insert into public.conta_crm_canal_conversacion (account_id, canal, contacto, estado, creado_at) values (a, 'correo', 'sinficha.bch@ejemplo.test', 'sin_contestar', timestamptz '2026-12-10 10:00:00+00') returning id into c;
  insert into bch values ('conv_sin', c);
  perform set_config('conta_crm.bch_sin_enlace', '', true);
end $$;

\ir ../../migrations/20261219T0105_bch2_enlazar_existentes.sql
do $$ begin
  if (select cliente_party_id from public.conta_crm_canal_conversacion where id = (select ref from bch where k = 'conv_vieja')) is distinct from (select ref from bch where k = 'pa') then
    raise exception 'PRUEBA BCH · 3a: la 0105 no enlaza la conversación que ya existía.'; end if;
  if (select cliente_party_id from public.conta_crm_canal_conversacion where id = (select ref from bch where k = 'conv_sin')) is not null then
    raise exception 'PRUEBA BCH · 3b: la 0105 enlazó una sin cliente.'; end if;
  if not exists (select 1 from public.conta_crm_bch_cambio where que = 'conversacion' and id = (select ref from bch where k = 'conv_vieja')) then
    raise exception 'PRUEBA BCH · 3c: no apunta lo de antes.'; end if;
end $$;
\ir ../../vuelta-atras/20261219T0105_bch2_enlazar_existentes.down.sql
do $$ begin
  if (select cliente_party_id from public.conta_crm_canal_conversacion where id = (select ref from bch where k = 'conv_vieja')) is not null then
    raise exception 'PRUEBA BCH · 3d: la vuelta atrás de la 0105 no la deja sin cliente.'; end if;
end $$;
\ir ../../migrations/20261219T0105_bch2_enlazar_existentes.sql

-- 4 · el repaso
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; c uuid := (select ref from bch where k = 'conv_vieja'); m uuid;
begin
  insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, texto, hilo, estado, momento_at)
  values (a, c, 'entrada', 'Primero: quiero el modelo 111.', 'h-bch', 'recibido', timestamptz '2026-12-05 09:00:00+00');
  insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, texto, hilo, estado, momento_at)
  values (a, c, 'entrada', 'Os pido el trámite, por favor.', 'h-bch', 'recibido', timestamptz '2026-12-15 09:00:00+00') returning id into m;
  insert into bch values ('ultimo', m);
  -- contestado (otro hilo)
  insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, texto, hilo, estado, momento_at)
  values (a, c, 'entrada', 'Otra cosa.', 'h-cont', 'recibido', timestamptz '2026-12-06 09:00:00+00') returning id into m;
  insert into bch values ('contestado', m);
  insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, texto, hilo, estado, momento_at)
  values (a, c, 'salida', 'Hecho.', 'h-cont', 'enviado', timestamptz '2026-12-06 10:00:00+00');
  -- noviembre y después del arranque
  insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, texto, hilo, estado, momento_at)
  values (a, c, 'entrada', 'Muy antiguo.', 'h-nov', 'recibido', timestamptz '2026-11-30 22:59:00+00') returning id into m;
  insert into bch values ('noviembre', m);
  insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, texto, hilo, estado, momento_at)
  values (a, c, 'entrada', 'Ya con el análisis en marcha.', 'h-despues', 'recibido', timestamptz '2026-12-18 09:00:00+00') returning id into m;
  insert into bch values ('despues', m);
  -- sin cliente
  insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, texto, hilo, estado, momento_at)
  values (a, (select ref from bch where k = 'conv_sin'), 'entrada', 'Soy nuevo.', 'h-sin', 'recibido', timestamptz '2026-12-05 09:00:00+00') returning id into m;
  insert into bch values ('sin_cliente', m);
end $$;

\ir ../../migrations/20261219T0110_bch3_repaso_previo.sql
\ir ../../migrations/20261219T0110_bch3_repaso_previo.sql
do $$ begin
  if (select count(*) from public.conta_crm_mensaje_analisis where mensaje_id = (select ref from bch where k = 'ultimo') and origen = 'repaso_previo_20261219' and estado = 'pendiente') <> 1 then
    raise exception 'PRUEBA BCH · 4a: el último sin contestar no entra (o entra dos veces).'; end if;
  if exists (select 1 from public.conta_crm_mensaje_analisis a join bch on bch.ref = a.mensaje_id where bch.k in ('contestado', 'noviembre', 'despues', 'sin_cliente')) then
    raise exception 'PRUEBA BCH · 4b: entra lo contestado, lo de noviembre, lo de después del arranque o lo sin cliente.'; end if;
  if (select count(*) from public.conta_crm_mensaje_analisis where origen = 'repaso_previo_20261219'
        and conversacion_id = (select ref from bch where k = 'conv_vieja') and coalesce(hilo, '') = 'h-bch') <> 1 then
    raise exception 'PRUEBA BCH · 4c: más de una fila por hilo.'; end if;
end $$;
\ir ../../vuelta-atras/20261219T0110_bch3_repaso_previo.down.sql
do $$ begin
  if exists (select 1 from public.conta_crm_mensaje_analisis where origen = 'repaso_previo_20261219') then raise exception 'PRUEBA BCH · 4d: la vuelta atrás deja filas del repaso.'; end if;
end $$;

-- 5 · tareas nuevas
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; u constant uuid := 'c01a0000-0000-4000-8000-0000000000a1';
  bz uuid; c uuid := (select ref from bch where k = 'conv_sin'); m uuid; m2 uuid; t uuid; t2 uuid; v_cola text; v_resp uuid;
begin
  insert into public.conta_crm_canal_buzon (account_id, user_id, compartido, estado, correo) values (a, u, true, 'conectada', 'contacto@gestoria-bch.test') returning id into bz;
  insert into public.conta_crm_canal_correo_regla (account_id, buzon_id, direccion, responsable_id) values (a, bz, 'altas@gestoria-bch.test', u);
  insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, texto, hilo, estado, momento_at, buzon_id, nuestra)
  values (a, c, 'entrada', 'Para altas.', 'h-altas', 'recibido', now(), bz, 'Altas@Gestoria-bch.test') returning id into m;
  insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, texto, hilo, estado, momento_at, buzon_id, nuestra)
  values (a, c, 'entrada', 'Para el general.', 'h-gen', 'recibido', now(), bz, 'contacto@gestoria-bch.test') returning id into m2;
  -- con regla del buzón → su responsable
  insert into public.conta_crm_tarea (account_id, titulo, origen, conversacion_id, origen_mensaje_id, auto_mensajes, detalle)
  values (a, 'Tarea bch con regla', 'automatica', c, m, array[m], 'Sin responsable: nadie lleva a este cliente.') returning id, responsable_id, cola into t, v_resp, v_cola;
  if v_resp is distinct from u or v_cola is not null then raise exception 'PRUEBA BCH · 5a: con regla del buzón no va a su responsable (% · %).', v_resp, v_cola; end if;
  if (select detalle from public.conta_crm_tarea where id = t) like '%Sin responsable:%' then raise exception 'PRUEBA BCH · 5b: el detalle sigue diciendo «Sin responsable».'; end if;
  -- sin nadie → cola de la bandeja
  insert into public.conta_crm_tarea (account_id, titulo, origen, conversacion_id, origen_mensaje_id, auto_mensajes)
  values (a, 'Tarea bch sin nadie', 'automatica', c, m2, array[m2]) returning id, responsable_id, cola into t2, v_resp, v_cola;
  if v_resp is not null or v_cola is distinct from 'bandeja' then raise exception 'PRUEBA BCH · 5c: sin nadie no va a la cola de la bandeja.'; end if;
  -- una manual sin responsable: no va a la cola
  insert into public.conta_crm_tarea (account_id, titulo) values (a, 'Tarea bch manual') returning cola into v_cola;
  if v_cola is not null then raise exception 'PRUEBA BCH · 5d: una manual fue a la cola.'; end if;
  -- al asignarla, sale de la cola
  update public.conta_crm_tarea set responsable_id = u where id = t2;
  if (select cola from public.conta_crm_tarea where id = t2) is not null then raise exception 'PRUEBA BCH · 5e: asignada y sigue en la cola.'; end if;
  -- opción a · una del cliente pa en la cola; al ponerle responsable vigente al cliente, pasa a esa persona
  insert into public.conta_crm_tarea (account_id, titulo, origen, party_id, conversacion_id, origen_mensaje_id, auto_mensajes)
  values (a, 'Tarea bch de pa', 'automatica', (select ref from bch where k = 'pa'), c, m2, array[m2]) returning id, cola into t, v_cola;
  if v_cola is distinct from 'bandeja' then raise exception 'PRUEBA BCH · 5f: la de pa no va a la cola.'; end if;
  insert into public.conta_crm_cliente_responsable (account_id, party_id, area, user_id, estado, origen)
  values (a, (select ref from bch where k = 'pa'), 'general', u, 'vigente', 'sumied');
  select responsable_id, cola into v_resp, v_cola from public.conta_crm_tarea where id = t;
  if v_resp is distinct from u or v_cola is not null then raise exception 'PRUEBA BCH · 5g: al poner responsable al cliente, su tarea no sale de la cola (% · %).', v_resp, v_cola; end if;
  if (select detalle from public.conta_crm_tarea where id = t) not like '%Repartida desde la cola de la bandeja%' then raise exception 'PRUEBA BCH · 5h: el detalle no dice que se repartió.'; end if;
  -- opción b · una del cliente pa3 en la cola, y su responsable puesto sin el disparador (como si viniera de antes)
  insert into public.conta_crm_tarea (account_id, titulo, origen, party_id, conversacion_id, origen_mensaje_id, auto_mensajes)
  values (a, 'Tarea bch de pa3', 'automatica', (select ref from bch where k = 'pa3'), c, m2, array[m2]) returning id into t;
  insert into bch values ('de_pa3', t);
  alter table public.conta_crm_cliente_responsable disable trigger conta_crm_cliente_responsable_bch_cola;
  insert into public.conta_crm_cliente_responsable (account_id, party_id, area, user_id, estado, origen)
  values (a, (select ref from bch where k = 'pa3'), 'general', u, 'vigente', 'sumied');
  alter table public.conta_crm_cliente_responsable enable trigger conta_crm_cliente_responsable_bch_cola;
  if (select cola from public.conta_crm_tarea where id = t) is distinct from 'bandeja' then raise exception 'PRUEBA BCH · 5i: preparación.'; end if;
end $$;

-- 6 · tareas viejas sin responsable (de antes de la 0100: sin cola)
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; t uuid; t2 uuid;
begin
  alter table public.conta_crm_tarea disable trigger conta_crm_tarea_b_cola_bandeja;
  insert into public.conta_crm_tarea (account_id, titulo, origen, creado_at, detalle) values (a, 'Tarea bch vieja', 'automatica', timestamptz '2026-12-18 10:00:00+00', 'Sin responsable: nadie lleva a este cliente.') returning id into t;
  insert into public.conta_crm_tarea (account_id, titulo, creado_at) values (a, 'Tarea bch vieja manual', timestamptz '2026-12-18 10:00:00+00') returning id into t2;
  alter table public.conta_crm_tarea enable trigger conta_crm_tarea_b_cola_bandeja;
  insert into bch values ('vieja', t), ('vieja_manual', t2);
end $$;
\ir ../../migrations/20261219T0115_bch4_tareas_sin_responsable.sql
do $$ begin
  if (select cola from public.conta_crm_tarea where id = (select ref from bch where k = 'vieja')) is distinct from 'bandeja' then raise exception 'PRUEBA BCH · 6a: la vieja sin nadie no va a la cola.'; end if;
  if (select cola from public.conta_crm_tarea where id = (select ref from bch where k = 'vieja_manual')) is not null then raise exception 'PRUEBA BCH · 6b: tocó una manual.'; end if;
end $$;

-- 7 · como usuario
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$ begin
  if not exists (select 1 from public.conta_crm_tareas_cola_bandeja('c01a0000-0000-4000-8000-00000000000a') x where x = (select ref from bch where k = 'vieja')) then
    raise exception 'PRUEBA BCH · 7a: la A no ve su cola de la bandeja.'; end if;
  if not exists (select 1 from public.conta_crm_canal_por_revisar('c01a0000-0000-4000-8000-00000000000a') r
                  where r.conversacion_id = (select ref from bch where k = 'conv_revisar') and r.candidatos = 2) then
    raise exception 'PRUEBA BCH · 7b: la A no ve lo que hay que revisar.'; end if;
  begin perform public._conta_crm_correo_cliente('c01a0000-0000-4000-8000-00000000000a', 'empresa.uno@ejemplo.test'); raise exception 'PRUEBA BCH · 7c: una persona llama a la pieza interna.';
  exception when insufficient_privilege then null; end;
end $$;
-- el botón «Repartir la cola»: reparte la de pa3 y dice cuántas quedan (la vieja, sin cliente)
do $$ declare r jsonb := public.conta_crm_tareas_repartir_cola('c01a0000-0000-4000-8000-00000000000a'); begin
  if (r ->> 'repartidas')::int <> 1 or (r ->> 'quedan')::int < 1 or r ->> 'texto' not like 'Repartida 1 tarea; qued%' then
    raise exception 'PRUEBA BCH · 7f: el botón no reparte o no lo dice con contenido: %', r; end if;
  if (select responsable_id from public.conta_crm_tarea where id = (select ref from bch where k = 'de_pa3')) is distinct from 'c01a0000-0000-4000-8000-0000000000a1'::uuid then
    raise exception 'PRUEBA BCH · 7g: la de pa3 no fue a su persona.'; end if;
  r := public.conta_crm_tareas_repartir_cola('c01a0000-0000-4000-8000-00000000000a');
  if (r ->> 'repartidas')::int <> 0 or r ->> 'texto' not like 'Ninguna repartida: %' then raise exception 'PRUEBA BCH · 7h: la segunda vez: %', r; end if;
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', 'c01b0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$ begin
  begin perform public.conta_crm_tareas_cola_bandeja('c01a0000-0000-4000-8000-00000000000a'); raise exception 'PRUEBA BCH · 7d: la B lee la cola de la A.';
  exception when insufficient_privilege then null; end;
  begin perform public.conta_crm_canal_por_revisar('c01a0000-0000-4000-8000-00000000000a'); raise exception 'PRUEBA BCH · 7e: la B lee lo de revisar de la A.';
  exception when insufficient_privilege then null; end;
  begin perform public.conta_crm_tareas_repartir_cola('c01a0000-0000-4000-8000-00000000000a'); raise exception 'PRUEBA BCH · 7i: la B reparte la cola de la A.';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);
\ir ../../vuelta-atras/20261219T0115_bch4_tareas_sin_responsable.down.sql
do $$ begin
  if (select cola is null and detalle = 'Sin responsable: nadie lleva a este cliente.' from public.conta_crm_tarea where id = (select ref from bch where k = 'vieja')) is not true then
    raise exception 'PRUEBA BCH · 6c: la vuelta atrás de la 0115 no la deja como estaba.'; end if;
end $$;

-- 8 · la vuelta atrás entera, en su orden (la 0115 ya está deshecha arriba)
\ir ../../vuelta-atras/20261219T0110_bch3_repaso_previo.down.sql
\ir ../../vuelta-atras/20261219T0105_bch2_enlazar_existentes.down.sql
\ir ../../vuelta-atras/20261219T0100_bch1_correo_cliente.down.sql
do $$ begin
  if to_regprocedure('public._conta_crm_correo_cliente(uuid,text)') is not null or to_regclass('public.conta_crm_bch_cambio') is not null
     or exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_crm_tarea' and column_name = 'cola')
     or exists (select 1 from pg_trigger where tgname in ('conta_crm_canal_conversacion_bch_cliente', 'conta_crm_tarea_b_cola_bandeja', 'conta_crm_cliente_responsable_bch_cola')) then
    raise exception 'PRUEBA BCH · 8: la vuelta atrás de la 0100 deja algo.'; end if;
end $$;

do $$ begin raise notice 'PRUEBA BCH · todo en verde (1 a 8).'; end $$;
rollback;
