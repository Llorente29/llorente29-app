-- supabase/staging/sql/20261229_noe1_no_escribir_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261229T1500 (NOE1), con la cuenta A de las semillas (c01a…), todo en ROLLBACK:
--    1. un correo y un teléfono se escriben siempre igual (conta_clave_contacto);
--    2. a quien está en la lista no se le crea ningún mensaje que salga, por correo ni por WhatsApp, aunque se intente a mano;
--    3. lo ya enviado y lo que entra de él no se toca; un mensaje que ya existía y pasa a pendiente queda «fallido» con el porqué;
--    (la lista es conta_crm_no_escribir y los mensajes, conta_crm_canal_mensaje)
--    4. otro contacto sale; una lista «no todas» de otra cuenta no vale; solo un administrador cambia la lista.
begin;
do $$
declare
  c constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v1 uuid; v2 uuid; v3 uuid; n int; e text;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA NOE1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  perform set_config('request.jwt.claims', '{"role": "service_role"}', true);
  if public.conta_clave_contacto('+34 600 11 22 33') is distinct from '34600112233' or public.conta_clave_contacto(' Ana.NOE1@Example.org ') is distinct from 'ana.noe1@example.org' then raise exception 'NOE1 1: la clave del contacto no es la esperada.'; end if;
  insert into public.conta_crm_canal_conversacion (account_id, canal, contacto) values (c, 'correo', 'ana.noe1@example.org') returning id into v1;
  insert into public.conta_crm_canal_conversacion (account_id, canal, contacto) values (c, 'whatsapp', '34600112233') returning id into v2;
  insert into public.conta_crm_canal_conversacion (account_id, canal, contacto) values (c, 'correo', 'otra.noe1@example.org') returning id into v3;
  if public.conta_no_escribir_poner(c, array['Ana.NOE1@example.org', '600 11 22 33'], 'prueba', true) <> 2 then raise exception 'NOE1 2: no se han puesto los dos contactos.'; end if;
  if public.conta_puede_escribir(c, 'ana.noe1@example.org') or public.conta_puede_escribir(c, '+34600112233') or not public.conta_puede_escribir(c, 'otra.noe1@example.org') then raise exception 'NOE1 2: conta_puede_escribir no responde bien.'; end if;
  begin insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, estado) values (c, v1, 'salida', 'pendiente'); raise exception 'NOE1 2: el correo ha entrado en la cola.';
  exception when sqlstate '22023' then null; end;
  begin insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, estado) values (c, v2, 'salida', 'pendiente'); raise exception 'NOE1 2: el WhatsApp ha entrado en la cola.';
  exception when sqlstate '22023' then null; end;
  insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, estado) values (c, v1, 'salida', 'enviado'), (c, v1, 'entrada', 'recibido'), (c, v3, 'salida', 'pendiente');
  update public.conta_crm_canal_mensaje set estado = 'pendiente' where conversacion_id = v1 and direccion = 'salida';
  select estado, error into e, e from public.conta_crm_canal_mensaje where conversacion_id = v1 and direccion = 'salida';
  select count(*) into n from public.conta_crm_canal_mensaje where conversacion_id = v1 and direccion = 'salida' and estado = 'fallido' and error like 'No se le escribe%';
  if n <> 1 then raise exception 'NOE1 3: lo que pasa a pendiente debía quedar fallido.'; end if;
  select count(*) into n from public.conta_crm_canal_mensaje where conversacion_id = v3 and estado = 'pendiente';
  if n <> 1 then raise exception 'NOE1 4: otro contacto debía poder salir.'; end if;
  perform public.conta_no_escribir_poner(c, array['solo.noe1@example.org'], null, false);
  if not public.conta_puede_escribir('00000000-0000-4000-8000-00000000f00d', 'solo.noe1@example.org') then raise exception 'NOE1 4: una lista de una cuenta, sin «todas», no vale para otra.'; end if;
  perform set_config('request.jwt.claims', jsonb_build_object('role', 'authenticated', 'sub', 'c01a0000-0000-4000-8000-0000000000ff')::text, true);
  begin perform public.conta_no_escribir_poner(c, array['x.noe1@example.org']); raise exception 'NOE1 4: alguien sin permiso ha cambiado la lista.';
  exception when sqlstate '42501' then null; end;
  raise notice 'PRUEBA NOE1: bien.';
end $$;
rollback;
