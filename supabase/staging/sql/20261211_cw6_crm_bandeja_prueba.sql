-- supabase/staging/sql/20261211_cw6_crm_bandeja_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba del CW6 (20261211T1850_cw6_crm_bandeja): la bandeja buena del
-- canal. Todo en una transacción con ROLLBACK: staging no cambia.
-- Nombra lo nuevo: public.conta_crm_canal_mensaje (gmail_id, etiquetas, adjuntos),
-- public.conta_crm_canal_correo_detalles(uuid,jsonb), public.conta_crm_canal_personas(uuid) y
-- public.conta_crm_canal_bandeja(uuid).
--
-- Una cuenta con dos personas inventadas (c1 y c2) y una tercera de OTRA cuenta (c3). Por sus CAMINOS:
--   1. Entra correo (apuntar, como la función de Gmail) y se apuntan sus detalles: id de Gmail, etiquetas, adjuntos.
--      Solo en el buzón por el que entró; un id de otro buzón no pisa nada.
--   2. La bandeja de c1: cada conversación con su último mensaje, adjuntos, etiquetas, cuántos, ficha y paso.
--   3. c3 (otra cuenta) no ve nada de esta: ni bandeja ni personas. Las personas, para c1: las dos de su cuenta.
--   4. Quien tiene sesión no puede llamar a detalles (solo la función de Gmail).

begin;
set local statement_timeout = '60s';
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CW6: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_canal_bandeja(uuid)') is null then raise exception 'PRUEBA CW6 · 0: falta la 1850 delante.'; end if;
end $$;

insert into public.accounts (id, name, slug) values ('cf000000-0000-4000-8000-0000000006b1', 'Cuenta de prueba CW6', 'prueba-cw6'),
                                                    ('cf000000-0000-4000-8000-0000000006b2', 'Otra cuenta CW6', 'prueba-cw6-otra');
insert into auth.users (id, email) values ('cf000000-0000-4000-8000-0000000006c1', 'asesora.cw6@despacho.example.com'),
                                         ('cf000000-0000-4000-8000-0000000006c2', 'Altas.CW6@despacho.example.com'),
                                         ('cf000000-0000-4000-8000-0000000006c3', 'ajena.cw6@otro.example.com');
insert into public.user_profiles (user_id, account_id, role, active, display_name) values
  ('cf000000-0000-4000-8000-0000000006c1', 'cf000000-0000-4000-8000-0000000006b1', 'admin', true, 'Asesora Inventada'),
  ('cf000000-0000-4000-8000-0000000006c2', 'cf000000-0000-4000-8000-0000000006b1', 'worker', true, null),
  ('cf000000-0000-4000-8000-0000000006c3', 'cf000000-0000-4000-8000-0000000006b2', 'admin', true, 'Ajena');
create temp table _p (clave text primary key, id uuid) on commit drop;
grant all on _p to authenticated;

select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select public.conta_crm_crear_objeto('cf000000-0000-4000-8000-0000000006b1', 'prospecto', 'Prospecto', 'Prospectos');
insert into _p values
  ('uno', public.conta_crm_crear_registro('cf000000-0000-4000-8000-0000000006b1', 'prospecto',
     '{"titulo": "Cliente Uno CW6", "correo": "uno.cw6@example.org"}', 'prueba'));
do $$
declare b uuid; b2 uuid;
begin
  insert into public.conta_crm_canal_buzon (account_id, user_id, compartido, desconocidos)
  values ('cf000000-0000-4000-8000-0000000006b1', 'cf000000-0000-4000-8000-0000000006c1', true, 'clasificar') returning id into b;
  perform public.conta_crm_canal_buzon_conectado(b, 'contacto.cw6@despacho.example.com', 'permiso-inventado');
  insert into public.conta_crm_canal_buzon (account_id, user_id, compartido)
  values ('cf000000-0000-4000-8000-0000000006b1', 'cf000000-0000-4000-8000-0000000006c2', false) returning id into b2;
  perform public.conta_crm_canal_buzon_conectado(b2, 'altas.cw6@despacho.example.com', 'permiso-inventado-2');
  insert into _p values ('buzon', b), ('buzon2', b2);
end $$;

-- 1 · Entra correo y se apuntan sus detalles.
do $$
declare r jsonb; n integer; b uuid := (select id from _p where clave = 'buzon'); b2 uuid := (select id from _p where clave = 'buzon2');
begin
  r := public.conta_crm_canal_correo_apuntar(b, jsonb_build_array(
    jsonb_build_object('id', 'cw6-1@example.org', 'hilo', 'h1', 'direccion', 'entrada', 'de', 'uno.cw6@example.org', 'nombre', 'Uno',
      'nuestras', jsonb_build_array('contacto.cw6@despacho.example.com'), 'asunto', 'Primero', 'texto', 'Hola',
      'ts', (now() - interval '20 minutes')::text, 'contactos', jsonb_build_array('uno.cw6@example.org')),
    jsonb_build_object('id', 'cw6-2@example.org', 'hilo', 'h1', 'direccion', 'entrada', 'de', 'uno.cw6@example.org', 'nombre', 'Uno',
      'nuestras', jsonb_build_array('contacto.cw6@despacho.example.com'), 'asunto', 'Re: Primero', 'texto', 'Te mando el DNI',
      'ts', (now() - interval '10 minutes')::text, 'contactos', jsonb_build_array('uno.cw6@example.org')),
    jsonb_build_object('id', 'cw6-3@example.org', 'hilo', 'h3', 'direccion', 'entrada', 'de', 'nuevo.cw6@example.org', 'nombre', 'Nuevo',
      'nuestras', jsonb_build_array('contacto.cw6@despacho.example.com'), 'asunto', 'Quiero darme de alta', 'texto', 'Buenas',
      'ts', (now() - interval '5 minutes')::text, 'contactos', jsonb_build_array('nuevo.cw6@example.org'))));
  if (r->>'apuntados')::int + (r->>'sin_ficha')::int <> 3 then raise exception 'PRUEBA CW6 · 1: no entró lo que tenía que entrar: %', r; end if;

  n := public.conta_crm_canal_correo_detalles(b, jsonb_build_array(
    jsonb_build_object('id', 'cw6-1@example.org', 'gmail_id', 'g1', 'etiquetas', jsonb_build_array('altas@'), 'adjuntos', false),
    jsonb_build_object('id', 'cw6-2@example.org', 'gmail_id', 'g2', 'etiquetas', jsonb_build_array('altas@', 'Urgente'), 'adjuntos', true),
    jsonb_build_object('id', 'cw6-3@example.org', 'gmail_id', 'g3', 'etiquetas', jsonb_build_array(), 'adjuntos', false),
    jsonb_build_object('id', 'no-existe@example.org', 'gmail_id', 'gx')));
  if n <> 3 then raise exception 'PRUEBA CW6 · 1: detalles apuntó % (esperaba 3).', n; end if;
  -- Otra vez lo mismo: no cambia nada. Y desde otro buzón: no pisa.
  if public.conta_crm_canal_correo_detalles(b, jsonb_build_array(jsonb_build_object('id', 'cw6-1@example.org', 'gmail_id', 'g1',
       'etiquetas', jsonb_build_array('altas@'), 'adjuntos', false))) <> 0 then raise exception 'PRUEBA CW6 · 1: repetir cambió filas.'; end if;
  if public.conta_crm_canal_correo_detalles(b2, jsonb_build_array(jsonb_build_object('id', 'cw6-1@example.org', 'gmail_id', 'OTRO'))) <> 0
     or (select gmail_id from public.conta_crm_canal_mensaje where proveedor_id = 'cw6-1@example.org') <> 'g1' then
    raise exception 'PRUEBA CW6 · 1: otro buzón pisó el id de Gmail.';
  end if;
  raise notice 'PRUEBA CW6 · 1: bien.';
end $$;

-- 2 y 3 · Lo que ve c1, y lo que ve c3 (otra cuenta).
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'cf000000-0000-4000-8000-0000000006c1', 'role', 'authenticated')::text, true);
select set_config('folvy.cuenta_activa', '', true);
do $$
declare c record;
begin
  if (select count(*) from public.conta_crm_canal_bandeja('cf000000-0000-4000-8000-0000000006b1')) <> 2 then
    raise exception 'PRUEBA CW6 · 2: la bandeja de c1 no tiene 2 conversaciones.';
  end if;
  select * into c from public.conta_crm_canal_bandeja('cf000000-0000-4000-8000-0000000006b1') where contacto = 'uno.cw6@example.org';
  if c.ultimo_asunto <> 'Re: Primero' or c.ultimo_texto <> 'Te mando el DNI' or c.adjuntos is not true or c.mensajes <> 2
     or c.etiquetas <> array['Urgente', 'altas@'] or c.ficha_titulo <> 'Cliente Uno CW6' then
    raise exception 'PRUEBA CW6 · 2: la fila de Uno no quedó bien: %', row_to_json(c);
  end if;
  select * into c from public.conta_crm_canal_bandeja('cf000000-0000-4000-8000-0000000006b1') limit 1;
  if c.contacto <> 'nuevo.cw6@example.org' or c.registro_id is not null or c.adjuntos is not false then
    raise exception 'PRUEBA CW6 · 2: la primera tenía que ser la más nueva, sin ficha: %', row_to_json(c);
  end if;
  if (select string_agg(nombre || '=' || correo, ',' order by nombre) from public.conta_crm_canal_personas('cf000000-0000-4000-8000-0000000006b1'))
     <> 'Altas.CW6@despacho.example.com=altas.cw6@despacho.example.com,Asesora Inventada=asesora.cw6@despacho.example.com' then
    raise exception 'PRUEBA CW6 · 3: las personas de c1 no son las de su cuenta: %',
      (select string_agg(nombre || '=' || correo, ',') from public.conta_crm_canal_personas('cf000000-0000-4000-8000-0000000006b1'));
  end if;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'cf000000-0000-4000-8000-0000000006c3', 'role', 'authenticated')::text, true);
do $$
begin
  if exists (select 1 from public.conta_crm_canal_bandeja('cf000000-0000-4000-8000-0000000006b1')) then raise exception 'PRUEBA CW6 · 3: c3 ve la bandeja de otra cuenta.'; end if;
  if exists (select 1 from public.conta_crm_canal_personas('cf000000-0000-4000-8000-0000000006b1')) then raise exception 'PRUEBA CW6 · 3: c3 ve las personas de otra cuenta.'; end if;
  begin
    perform public.conta_crm_canal_correo_detalles((select id from _p where clave = 'buzon'), '[]'::jsonb);
    raise exception 'PRUEBA CW6 · 4: con sesión se pudo llamar a detalles.';
  exception when insufficient_privilege then null;
  end;
  raise notice 'PRUEBA CW6 · 2, 3 y 4: bien.';
end $$;
reset role;

rollback;
