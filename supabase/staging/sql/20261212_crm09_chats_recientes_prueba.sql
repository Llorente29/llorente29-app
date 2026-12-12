-- supabase/staging/sql/20261212_crm09_chats_recientes_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba del CRM09 (20261212T1920_crm09_chats_recientes), que el ensayo pone
-- delante en la misma sesión. Todo en una transacción con ROLLBACK. Nombra lo que cambia:
-- public.conta_crm_bitrix_chat_guardar(uuid,jsonb,jsonb), y las columnas nuevas de public.conta_crm_canal_conversacion
-- (externo_crm, externo_responsable, externo_hasta).
--
-- En la cuenta A de la semilla C01, con datos inventados (T11): dos trabajadores de Bitrix24, uno emparejado con un
-- usuario de Sumied y otro sin emparejar. Por sus CAMINOS: una conversación nueva queda marcada como de Bitrix24, con
-- el nombre de quien la lleva y su usuario de Sumied como responsable; otra conversación que ya tenía responsable en
-- Sumied no se pisa; volver a pasar el historial (lo que hace la vuelta atrás) marca lo ya copiado sin duplicar; sin
-- responsable_id sigue entrando como antes (CRM06); externo_hasta es el último mensaje copiado.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CRM09: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_bitrix_chat_guardar(uuid,jsonb,jsonb)') is null
     or not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_crm_canal_conversacion' and column_name = 'externo_hasta') then
    raise exception 'PRUEBA CRM09 · 0: falta la 1920 delante.';
  end if;
  if not exists (select 1 from auth.users) then raise exception 'PRUEBA CRM09 · 0: la semilla no tiene usuarios.'; end if;
end $$;

create temp table _r (clave text primary key, j jsonb) on commit drop;

-- 0 · Dos trabajadores de Bitrix24 (uno emparejado) y una conversación de Sumied que ya tiene responsable.
insert into public.conta_crm_bitrix_usuario (account_id, bitrix_id, nombre, correo, activo, user_id) values
  ('c01a0000-0000-4000-8000-00000000000a', 'p09-1', 'Trabajadora Inventada', null, true, (select id from auth.users order by created_at, id limit 1)),
  ('c01a0000-0000-4000-8000-00000000000a', 'p09-2', 'Trabajador Sin Emparejar', null, true, null);
insert into public.conta_crm_canal_conversacion (account_id, canal, contacto, estado, responsable)
values ('c01a0000-0000-4000-8000-00000000000a', 'whatsapp', '34600000903', 'contestada', (select id from auth.users order by created_at desc, id desc limit 1));

-- 1 · Nueva, de la emparejada: marcada, con nombre y responsable de Sumied.
insert into _r select 'g1', public.conta_crm_bitrix_chat_guardar('c01a0000-0000-4000-8000-00000000000a',
  '{"contacto": "34600000901", "nombre": "Cliente Inventado Uno", "responsable_id": "p09-1"}',
  '[{"id": "p09-a", "direccion": "entrada", "texto": "Hola", "momento": "2024-11-25T10:00:00+01:00"}]');
-- 2 · Nueva, del no emparejado: marcada y con nombre, sin responsable de Sumied.
insert into _r select 'g2', public.conta_crm_bitrix_chat_guardar('c01a0000-0000-4000-8000-00000000000a',
  '{"contacto": "34600000902", "nombre": "Cliente Inventado Dos", "responsable_id": "p09-2"}',
  '[{"id": "p09-b", "direccion": "entrada", "texto": "Buenas", "momento": "2026-12-01T10:00:00+01:00"},
    {"id": "p09-c", "direccion": "salida", "texto": "Dime", "momento": "2026-12-01T10:05:00+01:00"}]');
-- 3 · La que ya tenía responsable en Sumied: no se pisa.
insert into _r select 'g3', public.conta_crm_bitrix_chat_guardar('c01a0000-0000-4000-8000-00000000000a',
  '{"contacto": "34600000903", "nombre": "Cliente Inventado Tres", "responsable_id": "p09-1"}',
  '[{"id": "p09-d", "direccion": "entrada", "texto": "Otra", "momento": "2026-12-02T10:00:00+01:00"}]');
-- 4 · Sin responsable_id (como el CRM06): entra igual y marcada.
insert into _r select 'g4', public.conta_crm_bitrix_chat_guardar('c01a0000-0000-4000-8000-00000000000a',
  '{"contacto": "34600000904", "nombre": "Cliente Inventado Cuatro"}',
  '[{"id": "p09-e", "direccion": "entrada", "texto": "Sin dueño", "momento": "2026-12-03T10:00:00+01:00"}]');
-- 5 · La vuelta atrás vuelve a pasar la 1 con responsable: no duplica y conserva lo marcado.
insert into _r select 'g5', public.conta_crm_bitrix_chat_guardar('c01a0000-0000-4000-8000-00000000000a',
  '{"contacto": "34600000901", "nombre": "Otro nombre", "responsable_id": "p09-1"}',
  '[{"id": "p09-a", "direccion": "entrada", "texto": "Hola", "momento": "2024-11-25T10:00:00+01:00"}]');

do $$
declare c record; v_u1 uuid := (select id from auth.users order by created_at, id limit 1);
begin
  select * into c from public.conta_crm_canal_conversacion where account_id = 'c01a0000-0000-4000-8000-00000000000a' and contacto = '34600000901';
  if c.externo_crm is distinct from 'bitrix24' or c.externo_responsable is distinct from 'Trabajadora Inventada'
     or c.responsable is distinct from v_u1 or c.externo_hasta <> '2024-11-25T10:00:00+01:00'::timestamptz or c.nombre <> 'Cliente Inventado Uno' then
    raise exception 'PRUEBA CRM09 · 1: %', to_jsonb(c);
  end if;
  if (select j ->> 'guardados' from _r where clave = 'g5') <> '0'
     or (select count(*) from public.conta_crm_canal_mensaje where conversacion_id = c.id) <> 1 then
    raise exception 'PRUEBA CRM09 · 5: ha duplicado mensajes';
  end if;
  select * into c from public.conta_crm_canal_conversacion where account_id = 'c01a0000-0000-4000-8000-00000000000a' and contacto = '34600000902';
  if c.externo_crm is distinct from 'bitrix24' or c.externo_responsable is distinct from 'Trabajador Sin Emparejar' or c.responsable is not null
     or c.estado <> 'contestada' or c.externo_hasta <> '2026-12-01T10:05:00+01:00'::timestamptz then
    raise exception 'PRUEBA CRM09 · 2: %', to_jsonb(c);
  end if;
  select * into c from public.conta_crm_canal_conversacion where account_id = 'c01a0000-0000-4000-8000-00000000000a' and contacto = '34600000903';
  if c.responsable is distinct from (select id from auth.users order by created_at desc, id desc limit 1) then
    raise exception 'PRUEBA CRM09 · 3: ha pisado el responsable de Sumied';
  end if;
  if c.externo_crm is distinct from 'bitrix24' or c.externo_responsable is distinct from 'Trabajadora Inventada' then
    raise exception 'PRUEBA CRM09 · 3b: %', to_jsonb(c);
  end if;
  select * into c from public.conta_crm_canal_conversacion where account_id = 'c01a0000-0000-4000-8000-00000000000a' and contacto = '34600000904';
  if c.externo_crm is distinct from 'bitrix24' or c.externo_responsable is not null or c.responsable is not null
     or c.estado <> 'sin_contestar' or c.avisada_at is null then
    raise exception 'PRUEBA CRM09 · 4: %', to_jsonb(c);
  end if;
end $$;

do $$ begin raise notice 'PRUEBA CRM09: todo en verde.'; end $$;
rollback;
