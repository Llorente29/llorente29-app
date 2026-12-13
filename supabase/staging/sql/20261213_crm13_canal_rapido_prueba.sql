-- supabase/staging/sql/20261213_crm13_canal_rapido_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba del CRM13 (20261213T0740_crm13_canal_rapido), que el ensayo pone
-- delante en la misma sesión. Todo en una transacción con ROLLBACK. Nombra lo que cambia: las políticas de lectura
-- de public.conta_crm_canal_conversacion, public.conta_crm_canal_mensaje, public.conta_crm_canal_buzon y
-- public.conta_crm_canal_wa.
--
-- Por sus caminos, con la semilla C01 (a1 en la cuenta A, b1 en la cuenta B):
--   1. Las cuatro políticas ya no llaman a belongs_to_account fila a fila.
--   2. a1 ve la conversación y los mensajes de A, y la bandeja de A los devuelve; no ve los de B.
--   3. b1 no ve nada de A, ni por la tabla ni por la bandeja de A.
--   4. anon no puede leer los canales.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CRM13: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;

-- 1 · Las políticas.
do $$
declare v text;
begin
  for v in select tablename from pg_policies
            where tablename in ('conta_crm_canal_conversacion', 'conta_crm_canal_mensaje', 'conta_crm_canal_buzon', 'conta_crm_canal_wa')
              and policyname = tablename || '_leer' and qual like '%belongs_to_account%'
  loop raise exception 'PRUEBA CRM13 · 1: % sigue con belongs_to_account.', v; end loop;
  if (select count(*) from pg_policies
       where tablename in ('conta_crm_canal_conversacion', 'conta_crm_canal_mensaje', 'conta_crm_canal_buzon', 'conta_crm_canal_wa')
         and policyname = tablename || '_leer' and cmd = 'SELECT' and qual like '%current_user_account_ids%' and qual like '%current_user_is_admin%') <> 4 then
    raise exception 'PRUEBA CRM13 · 1: no están las cuatro políticas nuevas.';
  end if;
end $$;

-- La semilla: una conversación con dos mensajes en A y otra en B.
create temp table _p (clave text primary key, id uuid) on commit drop;
grant all on _p to authenticated;
insert into _p values ('ca', gen_random_uuid()), ('cb', gen_random_uuid());
insert into public.conta_crm_canal_conversacion (id, account_id, canal, contacto, nombre, estado) values
  ((select id from _p where clave = 'ca'), 'c01a0000-0000-4000-8000-00000000000a', 'correo', 'prueba-crm13-a@example.com', 'Cliente Inventado A', 'sin_contestar'),
  ((select id from _p where clave = 'cb'), 'c01b0000-0000-4000-8000-00000000000b', 'correo', 'prueba-crm13-b@example.com', 'Cliente Inventado B', 'sin_contestar');
insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, texto, estado) values
  ('c01a0000-0000-4000-8000-00000000000a', (select id from _p where clave = 'ca'), 'entrada', 'Hola, prueba CRM13', 'recibido'),
  ('c01a0000-0000-4000-8000-00000000000a', (select id from _p where clave = 'ca'), 'salida', 'Respuesta, prueba CRM13', 'enviado'),
  ('c01b0000-0000-4000-8000-00000000000b', (select id from _p where clave = 'cb'), 'entrada', 'Hola desde B, prueba CRM13', 'recibido');

-- 2 · a1 (cuenta A).
set local role authenticated;
set local request.jwt.claims = '{"sub":"c01a0000-0000-4000-8000-0000000000a1","role":"authenticated"}';
do $$ begin
  if not exists (select 1 from public.conta_crm_canal_conversacion where id = (select id from _p where clave = 'ca')) then
    raise exception 'PRUEBA CRM13 · 2: a1 no ve su conversación.'; end if;
  if (select count(*) from public.conta_crm_canal_mensaje where conversacion_id = (select id from _p where clave = 'ca')) <> 2 then
    raise exception 'PRUEBA CRM13 · 2: a1 no ve sus dos mensajes.'; end if;
  if exists (select 1 from public.conta_crm_canal_conversacion where id = (select id from _p where clave = 'cb'))
     or exists (select 1 from public.conta_crm_canal_mensaje where conversacion_id = (select id from _p where clave = 'cb')) then
    raise exception 'PRUEBA CRM13 · 2: a1 ve lo de la cuenta B.'; end if;
  if not exists (select 1 from public.conta_crm_canal_bandeja('c01a0000-0000-4000-8000-00000000000a') b
                  where b.id = (select id from _p where clave = 'ca')) then
    raise exception 'PRUEBA CRM13 · 2: la bandeja de A no trae la conversación a a1.'; end if;
end $$;

-- 3 · b1 (cuenta B).
set local request.jwt.claims = '{"sub":"c01b0000-0000-4000-8000-0000000000b1","role":"authenticated"}';
do $$ begin
  if exists (select 1 from public.conta_crm_canal_conversacion where id = (select id from _p where clave = 'ca'))
     or exists (select 1 from public.conta_crm_canal_mensaje where conversacion_id = (select id from _p where clave = 'ca')) then
    raise exception 'PRUEBA CRM13 · 3: b1 ve lo de la cuenta A.'; end if;
  if exists (select 1 from public.conta_crm_canal_bandeja('c01a0000-0000-4000-8000-00000000000a') b
              where b.id = (select id from _p where clave = 'ca')) then
    raise exception 'PRUEBA CRM13 · 3: la bandeja de A se la enseña a b1.'; end if;
  if not exists (select 1 from public.conta_crm_canal_conversacion where id = (select id from _p where clave = 'cb')) then
    raise exception 'PRUEBA CRM13 · 3: b1 no ve su conversación.'; end if;
end $$;

-- 4 · anon: sin permiso sobre las tablas, o si lo tuviera, sin filas (la política es solo para authenticated).
reset role;
do $$ begin
  if has_table_privilege('anon', 'public.conta_crm_canal_conversacion', 'select')
     or has_table_privilege('anon', 'public.conta_crm_canal_mensaje', 'select') then
    raise exception 'PRUEBA CRM13 · 4: anon puede leer los canales.'; end if;
end $$;

do $$ begin raise notice 'PRUEBA CRM13: en verde.'; end $$;
rollback;
