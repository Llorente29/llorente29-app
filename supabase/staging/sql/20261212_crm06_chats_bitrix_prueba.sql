-- supabase/staging/sql/20261212_crm06_chats_bitrix_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba del CRM06 (20261212T1705_crm06_chats_bitrix), que el ensayo pone
-- delante en la misma sesión. Todo en una transacción con ROLLBACK. Nombra lo nuevo:
-- public.conta_crm_bitrix_chat_guardar(uuid,jsonb,jsonb).
--
-- En la cuenta A de la semilla C01, con una ficha copiada de Bitrix inventada (T11, contact:9001, teléfono
-- +34 600 000 001). Por sus CAMINOS: una conversación nueva pegada a su ficha, con el teléfono de la ficha cuando la
-- sesión no lo trae; los mensajes no se duplican al leer otra vez el mismo historial; entrada sin contestar queda
-- «sin_contestar» pero SIN aviso (avisada_at sellado); un chat sin teléfono ni ficha no entra.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CRM06: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_bitrix_chat_guardar(uuid,jsonb,jsonb)') is null then raise exception 'PRUEBA CRM06 · 0: falta la 1705 delante.'; end if;
end $$;

create temp table _r (clave text primary key, j jsonb) on commit drop;

-- 0 · Una ficha copiada de Bitrix (como la dejaría la copia).
do $$
declare v_obj uuid;
begin
  perform set_config('conta_crm.origen', 'copia_bitrix', true);
  insert into public.conta_crm_objeto (account_id, clave, nombre, nombre_plural, externo_crm, externo_id)
  values ('c01a0000-0000-4000-8000-00000000000a', 'bx_p06', 'Contacto de Bitrix', 'Contactos de Bitrix', 'bitrix24', 'contact_p06') returning id into v_obj;
  insert into public.conta_crm_registro (account_id, objeto_id, titulo, telefono, externo_crm, externo_id)
  values ('c01a0000-0000-4000-8000-00000000000a', v_obj, 'Cliente Inventado CRM06', '+34600000001', 'bitrix24', 'contact:9001');
  perform set_config('conta_crm.origen', '', true);
end $$;

-- 1 · La sesión no trae teléfono: toma el de la ficha. Entrada, salida y otra entrada sin contestar.
insert into _r select 'g1', public.conta_crm_bitrix_chat_guardar('c01a0000-0000-4000-8000-00000000000a',
  '{"contacto": "", "nombre": "Cliente Inventado", "ficha": "contact:9001"}',
  '[{"id": "p06-1", "direccion": "entrada", "texto": "Hola", "momento": "2026-12-12T10:00:00+01:00"},
    {"id": "p06-2", "direccion": "salida", "texto": "Buenos días", "momento": "2026-12-12T10:01:00+01:00"},
    {"id": "p06-3", "direccion": "entrada", "texto": "¿Y mi renta?", "momento": "2026-12-12T10:05:00+01:00"}]');
-- 2 · El mismo historial otra vez, con un mensaje más: solo entra el nuevo.
insert into _r select 'g2', public.conta_crm_bitrix_chat_guardar('c01a0000-0000-4000-8000-00000000000a',
  '{"contacto": "+34 600 000 001", "nombre": "Otro nombre", "ficha": "contact:9001"}',
  '[{"id": "p06-1", "direccion": "entrada", "texto": "Hola", "momento": "2026-12-12T10:00:00+01:00"},
    {"id": "p06-4", "direccion": "salida", "texto": "Te la mando hoy", "momento": "2026-12-12T10:06:00+01:00"}]');
-- 3 · Sin teléfono ni ficha: no entra.
insert into _r select 'g3', public.conta_crm_bitrix_chat_guardar('c01a0000-0000-4000-8000-00000000000a',
  '{"contacto": "", "nombre": "Chat web", "ficha": null}', '[{"id": "p06-9", "direccion": "entrada", "texto": "x", "momento": "2026-12-12T10:00:00+01:00"}]');

do $$
declare c record; v_n int;
begin
  if (select j ->> 'guardados' from _r where clave = 'g1') <> '3' or (select j ->> 'guardados' from _r where clave = 'g2') <> '1' then
    raise exception 'PRUEBA CRM06 · 1: guardados % y %', (select j from _r where clave = 'g1'), (select j from _r where clave = 'g2');
  end if;
  if (select j ->> 'guardados' from _r where clave = 'g3') <> '0' or exists (select 1 from public.conta_crm_canal_mensaje where proveedor_id = 'bitrix:p06-9') then
    raise exception 'PRUEBA CRM06 · 3: un chat sin teléfono ha entrado';
  end if;
  select * into c from public.conta_crm_canal_conversacion where id = ((select j ->> 'conversacion' from _r where clave = 'g1')::uuid);
  if c.contacto <> '34600000001' or c.canal <> 'whatsapp' or c.nombre <> 'Cliente Inventado'
     or c.registro_id is distinct from (select id from public.conta_crm_registro where externo_id = 'contact:9001' and account_id = 'c01a0000-0000-4000-8000-00000000000a') then
    raise exception 'PRUEBA CRM06 · 2a: conversación %', to_jsonb(c);
  end if;
  if c.estado <> 'contestada' or c.avisada_at is null or c.ultima_salida_at <> '2026-12-12T10:06:00+01:00'::timestamptz then
    raise exception 'PRUEBA CRM06 · 2b: estado % avisada % salida %', c.estado, c.avisada_at, c.ultima_salida_at;
  end if;
  select count(*) into v_n from public.conta_crm_canal_mensaje where conversacion_id = c.id and origen = 'copia_bitrix';
  if v_n <> 4 then raise exception 'PRUEBA CRM06 · 2c: 4 mensajes, hay %', v_n; end if;
  if (select estado from public.conta_crm_canal_mensaje where proveedor_id = 'bitrix:p06-1') <> 'recibido'
     or (select estado from public.conta_crm_canal_mensaje where proveedor_id = 'bitrix:p06-2') <> 'enviado' then
    raise exception 'PRUEBA CRM06 · 2d: estados de los mensajes';
  end if;
end $$;

-- 4 · Una entrada nueva sin contestar: «sin_contestar», pero el aviso sigue sellado (nadie recibe nada).
select public.conta_crm_bitrix_chat_guardar('c01a0000-0000-4000-8000-00000000000a', '{"contacto": "34600000001", "ficha": "contact:9001"}',
  '[{"id": "p06-5", "direccion": "entrada", "texto": "Gracias", "momento": "2026-12-12T10:10:00+01:00"}]');
do $$ begin
  if not exists (select 1 from public.conta_crm_canal_conversacion where account_id = 'c01a0000-0000-4000-8000-00000000000a' and contacto = '34600000001'
                  and estado = 'sin_contestar' and avisada_at is not null) then
    raise exception 'PRUEBA CRM06 · 4: sin contestar y sin aviso';
  end if;
end $$;

do $$ begin raise notice 'PRUEBA CRM06: todo en verde.'; end $$;
rollback;
