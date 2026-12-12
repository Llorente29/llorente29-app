-- supabase/staging/sql/20261212_cw7_crm_wa_alta_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba del CW7 (20261212T0955_cw7_crm_wa_alta): el alta guiada de WhatsApp.
-- Todo en una transacción con ROLLBACK: staging no cambia.
-- Nombra lo nuevo: public.conta_crm_canal_wa (business_id, coexistencia, conectado_por, conectado_at,
-- historial_pedido_at, aviso, permiso_caduca_at), public.conta_crm_canal_wa_conectar(uuid,text,text,text,text,boolean,text,uuid,text),
-- public.conta_crm_canal_wa_historial_pedido(uuid,text), public.conta_crm_canal_wa_apagar(uuid,uuid) y
-- public.conta_crm_canal_wa_apuntar_app(uuid,jsonb,jsonb).
--
-- Una cuenta con un administrador (c1) y un trabajador (c2), y otra cuenta (c3). Por sus CAMINOS:
--   1. El servidor conecta un número con coexistencia: queda «conectado», con su clave en el Vault (la lee
--      conta_crm_canal_wa_token, que es lo que usa el envío) y caducidad a 60 días. Volver a conectarlo renueva, no
--      duplica. El mismo número en otra cuenta, no.
--   2. Lo escrito desde el móvil (eco) a un cliente con ficha: salida pegada a su ficha y la conversación contestada.
--      El historial de un desconocido: conversación cerrada, sin ficha nueva. Repetido, no duplica.
--   3. Quien tiene sesión no puede llamar a conectar ni a apuntar_app; el trabajador no puede apagar; el administrador sí,
--      y la clave sale del Vault.
--   4. Desconectado desde el móvil (PARTNER_REMOVED por la cuenta de WhatsApp): apagado, con aviso, y sin clave.

begin;
set local statement_timeout = '60s';
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CW7: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_canal_wa_apuntar_app(uuid,jsonb,jsonb)') is null then raise exception 'PRUEBA CW7 · 0: falta la 0955 delante.'; end if;
end $$;

insert into public.accounts (id, name, slug) values ('cf000000-0000-4000-8000-0000000007b1', 'Cuenta de prueba CW7', 'prueba-cw7'),
                                                    ('cf000000-0000-4000-8000-0000000007b2', 'Otra cuenta CW7', 'prueba-cw7-otra');
insert into auth.users (id, email) values ('cf000000-0000-4000-8000-0000000007c1', 'admin.cw7@despacho.example.com'),
                                         ('cf000000-0000-4000-8000-0000000007c2', 'trabajo.cw7@despacho.example.com'),
                                         ('cf000000-0000-4000-8000-0000000007c3', 'ajena.cw7@otro.example.com');
insert into public.user_profiles (user_id, account_id, role, active, display_name) values
  ('cf000000-0000-4000-8000-0000000007c1', 'cf000000-0000-4000-8000-0000000007b1', 'admin', true, 'Admin Inventada'),
  ('cf000000-0000-4000-8000-0000000007c2', 'cf000000-0000-4000-8000-0000000007b1', 'worker', true, 'Trabajo Inventado'),
  ('cf000000-0000-4000-8000-0000000007c3', 'cf000000-0000-4000-8000-0000000007b2', 'admin', true, 'Ajena');
create temp table _p (clave text primary key, id uuid) on commit drop;
grant all on _p to authenticated;

select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select public.conta_crm_crear_objeto('cf000000-0000-4000-8000-0000000007b1', 'prospecto', 'Prospecto', 'Prospectos');
insert into _p values
  ('ficha', public.conta_crm_crear_registro('cf000000-0000-4000-8000-0000000007b1', 'prospecto',
     '{"titulo": "Cliente WhatsApp CW7", "telefono": "+34600000072"}', 'prueba'));

-- 1 · Conectar (el servidor), renovar y el mismo número en otra cuenta.
do $$
declare v uuid; v2 uuid; r record; n integer; t text;
begin
  v := public.conta_crm_canal_wa_conectar('cf000000-0000-4000-8000-0000000007b1', '900000000000071', '900000000000070', '900000000000079',
    '+34 600 00 00 71', true, 'permiso-inventado-1', 'cf000000-0000-4000-8000-0000000007c1', null);
  select * into r from public.conta_crm_canal_wa where id = v;
  if r.estado <> 'conectado' or r.coexistencia is not true or r.waba_id <> '900000000000070' or r.conectado_por <> 'cf000000-0000-4000-8000-0000000007c1'
     or r.permiso_caduca_at < now() + interval '59 days' or r.permiso_caduca_at > now() + interval '61 days' then
    raise exception 'PRUEBA CW7 · 1 conectar: %', row_to_json(r);
  end if;
  if public.conta_crm_canal_wa_token(v) is distinct from 'permiso-inventado-1' then raise exception 'PRUEBA CW7 · 1: el envío no lee la clave del Vault.'; end if;
  if exists (select 1 from vault.secrets where name = 'crm_wa:' || v || ':pin') then raise exception 'PRUEBA CW7 · 1: con coexistencia no hay PIN nuestro.'; end if;
  v2 := public.conta_crm_canal_wa_conectar('cf000000-0000-4000-8000-0000000007b1', '900000000000071', null, null, null, false, 'permiso-inventado-2',
    'cf000000-0000-4000-8000-0000000007c1', '123456');
  select count(*) into n from public.conta_crm_canal_wa where account_id = 'cf000000-0000-4000-8000-0000000007b1';
  if v2 <> v or n <> 1 then raise exception 'PRUEBA CW7 · 1 renovar duplicó (% filas)', n; end if;
  if public.conta_crm_canal_wa_token(v) is distinct from 'permiso-inventado-2' then raise exception 'PRUEBA CW7 · 1: renovar no cambió la clave.'; end if;
  select decrypted_secret into t from vault.decrypted_secrets where name = 'crm_wa:' || v || ':pin';
  if t is distinct from '123456' then raise exception 'PRUEBA CW7 · 1: el PIN no está en el Vault.'; end if;
  if (select waba_id from public.conta_crm_canal_wa where id = v) <> '900000000000070' then raise exception 'PRUEBA CW7 · 1: renovar sin cuenta borró la cuenta.'; end if;
  begin
    perform public.conta_crm_canal_wa_conectar('cf000000-0000-4000-8000-0000000007b2', '900000000000071', null, null, null, false, 'x', null, null);
    raise exception 'PRUEBA CW7 · 1: el mismo número entró en otra cuenta.';
  exception when unique_violation then null;
  end;
  perform public.conta_crm_canal_wa_historial_pedido(v, null);
  if (select historial_pedido_at from public.conta_crm_canal_wa where id = v) is null then raise exception 'PRUEBA CW7 · 1: historial sin apuntar.'; end if;
  insert into _p values ('canal', v);
end $$;

-- 2 · Lo escrito desde el móvil y el historial.
do $$
declare r jsonb; c record; n integer;
begin
  r := public.conta_crm_canal_wa_apuntar_app(null, jsonb_build_array(
    jsonb_build_object('phoneNumberId', '900000000000071', 'contacto', '34600000072', 'wamid', 'wamid.cw7.eco', 'ts', '2026-12-12T09:00:00Z',
      'tipo', 'text', 'texto', 'Te lo mando ahora', 'direccion', 'salida', 'historial', false),
    jsonb_build_object('phoneNumberId', '900000000000071', 'contacto', '34600000073', 'nombre', 'Desconocido', 'wamid', 'wamid.cw7.h1',
      'ts', '2026-10-01T09:00:00Z', 'tipo', 'text', 'texto', '¿Precio de la renta?', 'direccion', 'entrada', 'historial', true),
    jsonb_build_object('phoneNumberId', '900000000000071', 'contacto', '34600000073', 'wamid', 'wamid.cw7.h2',
      'ts', '2026-10-01T09:05:00Z', 'tipo', 'text', 'texto', '65 €', 'direccion', 'salida', 'historial', true)), '[]'::jsonb);
  if (r->>'mensajes')::int <> 3 then raise exception 'PRUEBA CW7 · 2 apuntó % mensajes', r; end if;
  select * into c from public.conta_crm_canal_conversacion where account_id = 'cf000000-0000-4000-8000-0000000007b1' and contacto = '34600000072';
  if c.registro_id is distinct from (select id from _p where clave = 'ficha') or c.estado <> 'contestada' or c.ultima_salida_at is null then
    raise exception 'PRUEBA CW7 · 2 eco: %', row_to_json(c);
  end if;
  if not exists (select 1 from public.conta_crm_canal_mensaje where proveedor_id = 'wamid.cw7.eco' and direccion = 'salida' and estado = 'enviado' and origen = 'whatsapp_movil') then
    raise exception 'PRUEBA CW7 · 2: el eco no quedó como salida enviada desde el móvil.';
  end if;
  select * into c from public.conta_crm_canal_conversacion where account_id = 'cf000000-0000-4000-8000-0000000007b1' and contacto = '34600000073';
  if c.registro_id is not null or c.estado <> 'cerrada' or c.ultima_entrada_at is null or c.ultima_salida_at is null then
    raise exception 'PRUEBA CW7 · 2 historial: %', row_to_json(c);
  end if;
  select count(*) into n from public.conta_crm_registro where account_id = 'cf000000-0000-4000-8000-0000000007b1';
  if n <> 1 then raise exception 'PRUEBA CW7 · 2: el historial creó fichas (% fichas)', n; end if;
  r := public.conta_crm_canal_wa_apuntar_app(null, jsonb_build_array(
    jsonb_build_object('phoneNumberId', '900000000000071', 'contacto', '34600000073', 'wamid', 'wamid.cw7.h1', 'direccion', 'entrada', 'historial', true)), '[]'::jsonb);
  if (r->>'mensajes')::int <> 0 then raise exception 'PRUEBA CW7 · 2: repetido duplicó.'; end if;
end $$;

-- 3 · Permisos: con sesión no se conecta ni se apunta; el trabajador no apaga; el administrador sí.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'cf000000-0000-4000-8000-0000000007c2', 'role', 'authenticated')::text, true);
do $$
begin
  begin
    perform public.conta_crm_canal_wa_conectar('cf000000-0000-4000-8000-0000000007b1', '900000000000099', null, null, null, false, 'x', null, null);
    raise exception 'PRUEBA CW7 · 3: alguien con sesión conectó un número.';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.conta_crm_canal_wa_apuntar_app(null, '[]'::jsonb, '[]'::jsonb);
    raise exception 'PRUEBA CW7 · 3: alguien con sesión llamó a apuntar_app.';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.conta_crm_canal_wa_apagar('cf000000-0000-4000-8000-0000000007b1', (select id from _p where clave = 'canal'));
    raise exception 'PRUEBA CW7 · 3: el trabajador apagó el número.';
  exception when insufficient_privilege then null;
  end;
  if (select count(*) from public.conta_crm_canal_wa) <> 1 then raise exception 'PRUEBA CW7 · 3: el trabajador no ve el número de su cuenta.'; end if;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'cf000000-0000-4000-8000-0000000007c3', 'role', 'authenticated')::text, true);
do $$ begin
  if (select count(*) from public.conta_crm_canal_wa where account_id = 'cf000000-0000-4000-8000-0000000007b1') <> 0 then raise exception 'PRUEBA CW7 · 3: otra cuenta ve el número.'; end if;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'cf000000-0000-4000-8000-0000000007c1', 'role', 'authenticated')::text, true);
select public.conta_crm_canal_wa_apagar('cf000000-0000-4000-8000-0000000007b1', (select id from _p where clave = 'canal'));
reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
do $$
declare v uuid := (select id from _p where clave = 'canal');
begin
  if (select estado from public.conta_crm_canal_wa where id = v) <> 'apagado' then raise exception 'PRUEBA CW7 · 3: el administrador no apagó.'; end if;
  if public.conta_crm_canal_wa_token(v) is not null then raise exception 'PRUEBA CW7 · 3: apagado con la clave en el Vault.'; end if;
end $$;

-- 4 · Desconectado desde el móvil.
do $$
declare v uuid; r jsonb; w record;
begin
  v := public.conta_crm_canal_wa_conectar('cf000000-0000-4000-8000-0000000007b1', '900000000000071', '900000000000070', null, null, true, 'permiso-3', null, null);
  r := public.conta_crm_canal_wa_apuntar_app(null, '[]'::jsonb, '["900000000000070"]'::jsonb);
  select * into w from public.conta_crm_canal_wa where id = v;
  if (r->>'apagados')::int <> 1 or w.estado <> 'apagado' or w.aviso is null or public.conta_crm_canal_wa_token(v) is not null then
    raise exception 'PRUEBA CW7 · 4: %, %', r, row_to_json(w);
  end if;
end $$;

select 'PRUEBA CW7 · todo en verde' as resultado;
rollback;
