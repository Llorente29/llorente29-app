-- supabase/staging/sql/20261210_cw1_crm_whatsapp_prueba.sql
--
-- SOLO STAGING. Prueba del CW1 (20261210T1830_cw1_crm_whatsapp): el canal de WhatsApp del CRM y su bandeja. Todo en
-- una transacción con ROLLBACK: staging no cambia. Nombra lo nuevo: public.conta_crm_canal_wa_apuntar(uuid,jsonb,jsonb),
-- public.conta_crm_mandar_mensaje(uuid,text,jsonb,text), public.conta_crm_canal_wa_por_enviar(integer),
-- public.conta_crm_canal_wa_resultado(uuid,text,text,timestamp with time zone) y las tablas conta_crm_canal_*.
--
-- Una cuenta inventada (T11: teléfonos 346000000xx, ids de ejemplo). Si el núcleo del CRM aún no está, su contrato
-- (conta_crm_buscar_registro_por_contacto y conta_crm_registrar_actividad) se simula aquí con la misma firma.
-- Por sus caminos:
--   1. Entra un WhatsApp: conversación «sin contestar» con su ficha, el mensaje y su actividad «wa_entrada».
--   2. El mismo aviso otra vez (Meta repite): no duplica nada.
--   3. Mandar texto a la ficha: a la cola; el envío lo coge una sola vez (dos vueltas no mandan lo mismo); enviado con
--      su wamid → conversación «contestada» y actividad «wa_salida».
--   4. Los estados de Meta: entregado y leído suben; uno de «enviado» que llega tarde no baja nada.
--   5. Un estado de un mensaje que aún no conocemos: el aviso queda en «fallo» para repetir, no «hecho».
--   6. Lo que no se puede: texto libre pasadas 24 h (su frase), un canal que aún no sabe enviar, una ficha sin
--      conversación; un fallo que se repite vuelve a la cola y uno que no, queda «fallido» con su porqué.
--   6b. Un número sin ficha crea su Prospecto (conta_crm_crear_registro del núcleo); una ficha con teléfono y sin
--      conversación recibe una plantilla.
--   7. La vuelta atrás, con datos dentro (de un número de prueba): no queda nada del CW1.
--
-- sin usuario: todo lo que se prueba aquí lo llaman Meta (el webhook) y el servidor (el envío y las automatizaciones),
-- con service_role; lo que una persona lee (la bandeja) es SELECT con belongs_to_account y llega con sus pantallas.

begin;
set local statement_timeout = '60s';
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CW1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_canal_wa_apuntar(uuid,jsonb,jsonb)') is null then raise exception 'PRUEBA CW1 · 0: falta la 1830 delante.'; end if;
end $$;

create temp table _cw1_act (cuenta uuid, registro uuid, tipo text, datos jsonb, origen text) on commit drop;

-- El contrato del núcleo, simulado SOLO si no existe todavía (misma firma).
do $do$ begin
  if to_regprocedure('public.conta_crm_buscar_registro_por_contacto(uuid,text,text)') is null then
    execute $f$create function public.conta_crm_buscar_registro_por_contacto(p_cuenta uuid, p_telefono text, p_email text) returns uuid
      language sql as $b$ select 'cf000000-0000-4000-8000-00000000f001'::uuid where p_telefono = '34600000001' $b$$f$;
  end if;
  if to_regprocedure('public.conta_crm_registrar_actividad(uuid,uuid,text,jsonb,text)') is null then
    execute $f$create function public.conta_crm_registrar_actividad(p_cuenta uuid, p_registro uuid, p_tipo text, p_datos jsonb, p_origen text) returns uuid
      language plpgsql as $b$ begin insert into _cw1_act values (p_cuenta, p_registro, p_tipo, p_datos, p_origen); return gen_random_uuid(); end $b$$f$;
  end if;
  if to_regprocedure('public.conta_crm_crear_registro(uuid,text,jsonb,text)') is null and to_regclass('public.conta_crm_registro') is null then
    execute $f$create table public.conta_crm_registro (id uuid primary key default gen_random_uuid(), account_id uuid, objeto text, titulo text, telefono text, correo text)$f$;
    execute $f$create function public.conta_crm_crear_registro(p_cuenta uuid, p_objeto text, p_ficha jsonb, p_origen text) returns uuid
      language sql as $b$ insert into public.conta_crm_registro (account_id, objeto, titulo, telefono, correo)
        values (p_cuenta, p_objeto, p_ficha->>'titulo', '+' || ltrim(p_ficha->>'telefono', '+'), p_ficha->>'correo') returning id $b$$f$;
  end if;
end $do$;

insert into public.accounts (id, name, slug) values ('cf000000-0000-4000-8000-0000000000a1', 'Cuenta de prueba CW1', 'prueba-cw1');
set local request.jwt.claims = '{"role":"service_role"}';
-- Con el núcleo de verdad (staging, después del #1098): la cuenta de prueba necesita su tipo de ficha «prospecto».
do $do$ begin
  if to_regprocedure('public.conta_crm_crear_objeto(uuid,text,text,text,text,jsonb,text)') is not null then
    perform public.conta_crm_crear_objeto('cf000000-0000-4000-8000-0000000000a1', 'prospecto', 'Prospecto', 'Prospectos');
  end if;
end $do$;
select public.conta_crm_canal_wa_guardar('cf000000-0000-4000-8000-0000000000a1', '900000000000001', '900000000000002', '+1 555 000 0000', 'prueba');

-- 1 y 2 · Entra un WhatsApp, dos veces.
do $$
declare e1 uuid; e2 uuid; r jsonb; c record; n int;
  m constant jsonb := '[{"phoneNumberId":"900000000000001","de":"34600000001","nombre":"Cliente Prueba","wamid":"wamid.CW1ENTRA","ts":"2026-12-10T10:00:00Z","tipo":"text","texto":"Hola, quiero la renta"}]';
begin
  insert into public.conta_crm_canal_entrada (cuerpo, estado) values ('{}', 'trabajando') returning id into e1;
  r := public.conta_crm_canal_wa_apuntar(e1, m, '[]');
  if (r->>'mensajes')::int <> 1 then raise exception 'PRUEBA CW1 · 1: esperaba 1 mensaje apuntado, % ', r; end if;
  select * into c from public.conta_crm_canal_conversacion where account_id = 'cf000000-0000-4000-8000-0000000000a1';
  if c.estado <> 'sin_contestar' or c.contacto <> '34600000001' or c.nombre <> 'Cliente Prueba' then raise exception 'PRUEBA CW1 · 1: conversación mal: %', row_to_json(c); end if;
  if c.registro_id is null then raise exception 'PRUEBA CW1 · 1: sin su ficha.'; end if;
  if (select estado from public.conta_crm_canal_entrada where id = e1) <> 'hecho' then raise exception 'PRUEBA CW1 · 1: el aviso no quedó hecho.'; end if;
  if to_regclass('pg_temp._cw1_act') is not null and exists (select 1 from pg_proc where proname = 'conta_crm_registrar_actividad' and prosrc like '%_cw1_act%') then
    if (select count(*) from _cw1_act where tipo = 'wa_entrada' and registro = c.registro_id) <> 1 then raise exception 'PRUEBA CW1 · 1: sin la actividad wa_entrada.'; end if;
  end if;
  insert into public.conta_crm_canal_entrada (cuerpo, estado) values ('{}', 'trabajando') returning id into e2;
  r := public.conta_crm_canal_wa_apuntar(e2, m, '[]');
  select count(*) into n from public.conta_crm_canal_mensaje where proveedor_id = 'wamid.CW1ENTRA';
  if n <> 1 or (r->>'mensajes')::int <> 0 then raise exception 'PRUEBA CW1 · 2: el aviso repetido duplicó (%, %).', n, r; end if;
  raise notice 'PRUEBA CW1 · 1 y 2: bien.';
end $$;

-- 3 y 4 · Mandar, coger una sola vez, enviado y sus estados.
do $$
declare v uuid; n int; n2 int; c record; m record;
begin
  update public.conta_crm_canal_conversacion set ultima_entrada_at = now() - interval '1 hour' where account_id = 'cf000000-0000-4000-8000-0000000000a1';
  v := public.conta_crm_mandar_mensaje((select registro_id from public.conta_crm_canal_conversacion where contacto = '34600000001'), 'whatsapp', null, 'Te mandamos el presupuesto');
  select count(*) into n from public.conta_crm_canal_wa_por_enviar(20) where mensaje_id = v;
  select count(*) into n2 from public.conta_crm_canal_wa_por_enviar(20) where mensaje_id = v;
  if n <> 1 or n2 <> 0 then raise exception 'PRUEBA CW1 · 3: el envío lo cogió % y % veces.', n, n2; end if;
  perform public.conta_crm_canal_wa_resultado(v, 'wamid.CW1SALE', null, null);
  select * into c from public.conta_crm_canal_conversacion where account_id = 'cf000000-0000-4000-8000-0000000000a1';
  if c.estado <> 'contestada' or c.ultima_salida_at is null then raise exception 'PRUEBA CW1 · 3: la conversación no quedó contestada.'; end if;
  perform public.conta_crm_canal_wa_apuntar(null, '[]', '[{"wamid":"wamid.CW1SALE","estado":"leido","ts":"2026-12-10T10:05:00Z"},{"wamid":"wamid.CW1SALE","estado":"enviado","ts":"2026-12-10T10:04:00Z"}]');
  select * into m from public.conta_crm_canal_mensaje where id = v;
  if m.estado <> 'leido' or m.leido_at is null or m.entregado_at is null or m.proveedor_id <> 'wamid.CW1SALE' then raise exception 'PRUEBA CW1 · 4: estado mal: %', row_to_json(m); end if;
  raise notice 'PRUEBA CW1 · 3 y 4: bien.';
end $$;

-- 5 · Un estado de un mensaje que aún no conocemos.
do $$
declare e uuid; r jsonb;
begin
  insert into public.conta_crm_canal_entrada (cuerpo, estado) values ('{}', 'trabajando') returning id into e;
  r := public.conta_crm_canal_wa_apuntar(e, '[]', '[{"wamid":"wamid.CW1NADIE","estado":"entregado","ts":"2026-12-10T10:06:00Z"}]');
  if (r->>'sin_casar')::int <> 1 or (select estado from public.conta_crm_canal_entrada where id = e) <> 'fallo' then raise exception 'PRUEBA CW1 · 5: %', r; end if;
  raise notice 'PRUEBA CW1 · 5: bien.';
end $$;

-- 6 · Lo que no se puede, y los fallos.
do $$
declare v uuid; ok boolean;
begin
  update public.conta_crm_canal_conversacion set ultima_entrada_at = now() - interval '25 hours' where account_id = 'cf000000-0000-4000-8000-0000000000a1';
  begin perform public.conta_crm_mandar_mensaje((select registro_id from public.conta_crm_canal_conversacion where contacto = '34600000001'), 'whatsapp', null, 'Hola'); ok := true;
  exception when others then ok := false; if sqlerrm not like '%24 horas%' then raise exception 'PRUEBA CW1 · 6: frase mala: %', sqlerrm; end if; end;
  if ok then raise exception 'PRUEBA CW1 · 6: dejó texto libre pasadas 24 h.'; end if;
  begin perform public.conta_crm_mandar_mensaje('cf000000-0000-4000-8000-00000000f001', 'correo', null, 'Hola'); ok := true; exception when others then ok := false; end;
  if ok then raise exception 'PRUEBA CW1 · 6: dejó un canal que aún no envía.'; end if;
  begin perform public.conta_crm_mandar_mensaje('cf000000-0000-4000-8000-00000000f0ff', 'whatsapp', '{"nombre":"x"}', null); ok := true; exception when others then ok := false; end;
  if ok then raise exception 'PRUEBA CW1 · 6: dejó una ficha sin conversación.'; end if;
  -- Con plantilla, sí.
  v := public.conta_crm_mandar_mensaje((select registro_id from public.conta_crm_canal_conversacion where contacto = '34600000001'), 'whatsapp', '{"nombre":"recordatorio_renta","idioma":"es"}', null);
  perform public.conta_crm_canal_wa_resultado(v, null, 'Meta no ha contestado.', now() + interval '1 minute');
  if (select estado from public.conta_crm_canal_mensaje where id = v) <> 'pendiente' then raise exception 'PRUEBA CW1 · 6: el que se repite no volvió a la cola.'; end if;
  perform public.conta_crm_canal_wa_resultado(v, null, 'Meta: 131026 · número sin WhatsApp', null);
  if (select estado || '|' || error from public.conta_crm_canal_mensaje where id = v) <> 'fallido|Meta: 131026 · número sin WhatsApp' then raise exception 'PRUEBA CW1 · 6: el fallido no dice por qué.'; end if;
  raise notice 'PRUEBA CW1 · 6: bien.';
end $$;

-- 6b · Un número sin ficha crea su Prospecto; y se puede escribir (con plantilla) a una ficha con teléfono sin conversación.
do $$
declare r jsonb; c record; v uuid; f uuid; t text;
begin
  r := public.conta_crm_canal_wa_apuntar(null, '[{"phoneNumberId":"900000000000001","de":"34600000002","nombre":"Otra Prueba","wamid":"wamid.CW1NUEVO","ts":"2026-12-10T11:00:00Z","tipo":"text","texto":"Hola"}]', '[]');
  select * into c from public.conta_crm_canal_conversacion where contacto = '34600000002';
  if c.registro_id is null then raise exception 'PRUEBA CW1 · 6b: el número nuevo no creó su Prospecto.'; end if;
  execute 'select regexp_replace(telefono, ''\D'', '''', ''g'') from public.conta_crm_registro where id = $1' into t using c.registro_id;
  if t is distinct from '34600000002' then raise exception 'PRUEBA CW1 · 6b: el Prospecto sin su teléfono (%).', t; end if;
  execute 'select public.conta_crm_crear_registro($1, $2, $3, $4)' into f
    using 'cf000000-0000-4000-8000-0000000000a1'::uuid, 'prospecto', '{"titulo":"Ficha sin conversación","telefono":"+34600000003"}'::jsonb, 'prueba';
  v := public.conta_crm_mandar_mensaje(f, 'whatsapp', '{"nombre":"bienvenida"}', null);
  if (select cv.contacto from public.conta_crm_canal_conversacion cv join public.conta_crm_canal_mensaje mm on mm.conversacion_id = cv.id where mm.id = v) <> '34600000003' then
    raise exception 'PRUEBA CW1 · 6b: no escribió al teléfono de la ficha.';
  end if;
  raise notice 'PRUEBA CW1 · 6b: bien.';
end $$;

-- 7 · La vuelta atrás, con datos dentro.
reset request.jwt.claims;
\i supabase/vuelta-atras/20261210T1830_cw1_crm_whatsapp.down.sql
do $$ begin
  if to_regclass('public.conta_crm_canal_mensaje') is not null or to_regclass('public.conta_crm_canal_wa') is not null
     or to_regprocedure('public.conta_crm_mandar_mensaje(uuid,text,jsonb,text)') is not null then
    raise exception 'PRUEBA CW1 · 7: queda algo del CW1.';
  end if;
  raise notice 'PRUEBA CW1 · 7: bien.';
end $$;

rollback;
