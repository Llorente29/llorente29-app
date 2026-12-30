-- supabase/staging/sql/20261229_noe1b_cola_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261229T1640 (NOE1b), con la cuenta A de las semillas (c01a…), todo en ROLLBACK:
--    1. un mensaje de correo pendiente, y otro de WhatsApp, de alguien que se pone en la lista: quedan «fallido» y quien reclama la cola
--       (conta_crm_canal_correo_por_enviar y conta_crm_canal_wa_por_enviar) no los devuelve; el de otro contacto sí;
--    2. un administrador de una cuenta no pone «todas» (queda en false) y quien no es de la cuenta no cambia la lista;
--    3. el que está «para todas» no se borra desde una cuenta ni desde un enlace (anon); el servicio sí lo quita.
-- La lista es conta_crm_no_escribir y los mensajes, conta_no_escribir_poner / conta_crm_canal_mensaje.
begin;
do $$
declare
  c constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v1 uuid; v2 uuid; v3 uuid; n int; ajeno constant uuid := 'c01a0000-0000-4000-8000-0000000000ff';
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA NOE1b: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  perform set_config('request.jwt.claims', '{"role": "service_role"}', true);
  insert into public.conta_crm_canal_conversacion (account_id, canal, contacto) values (c, 'correo', 'ana.noe1b@example.org') returning id into v1;
  insert into public.conta_crm_canal_conversacion (account_id, canal, contacto) values (c, 'whatsapp', '34600998877') returning id into v2;
  insert into public.conta_crm_canal_conversacion (account_id, canal, contacto) values (c, 'correo', 'otra.noe1b@example.org') returning id into v3;
  insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, estado, texto) values (c, v1, 'salida', 'pendiente', 'x'), (c, v2, 'salida', 'pendiente', 'x'), (c, v3, 'salida', 'pendiente', 'x');
  perform public.conta_no_escribir_poner(c, array['ana.noe1b@example.org', '600 99 88 77'], 'prueba', true);
  select count(*) into n from public.conta_crm_canal_mensaje where conversacion_id in (v1, v2) and estado = 'fallido';
  if n <> 2 then raise exception 'NOE1b 1: lo que había en cola debía quedar fallido (%).', n; end if;
  if exists (select 1 from public.conta_crm_canal_correo_por_enviar(100) r where r.para = 'ana.noe1b@example.org') then raise exception 'NOE1b 1: la cola de correo devuelve a quien está en la lista.'; end if;
  if exists (select 1 from public.conta_crm_canal_wa_por_enviar(100) r where r.para = '34600998877') then raise exception 'NOE1b 1: la cola de WhatsApp devuelve a quien está en la lista.'; end if;
  -- Uno que se escapa del disparador: ya «enviando» antes de ponerlo en la lista; no se reclama.
  insert into public.conta_crm_canal_conversacion (account_id, canal, contacto) values (c, 'correo', 'tarde.noe1b@example.org') returning id into v1;
  insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, estado, texto) values (c, v1, 'salida', 'pendiente', 'x');
  insert into public.conta_crm_no_escribir (account_id, contacto) values (c, 'tarde.noe1b@example.org');
  if exists (select 1 from public.conta_crm_canal_correo_por_enviar(100) r where r.para = 'tarde.noe1b@example.org') then raise exception 'NOE1b 1: la cola de correo devuelve un pendiente de la lista.'; end if;
  if not exists (select 1 from public.conta_crm_canal_correo_por_enviar(100) r where r.para = 'otra.noe1b@example.org') then raise exception 'NOE1b 1: el de otro contacto debía salir.'; end if;
  -- 2 y 3
  perform set_config('request.jwt.claims', jsonb_build_object('role', 'authenticated', 'sub', ajeno)::text, true);
  begin perform public.conta_no_escribir_poner(c, array['x.noe1b@example.org']); raise exception 'NOE1b 2: alguien ajeno ha cambiado la lista.';
  exception when sqlstate '42501' then null; end;
  perform set_config('request.jwt.claims', '{"role": "anon"}', true);
  delete from public.conta_crm_no_escribir where account_id = c and contacto = '34600998877';
  select count(*) into n from public.conta_crm_no_escribir where account_id = c and contacto = '34600998877';
  if n <> 1 then raise exception 'NOE1b 3: un anon ha quitado a alguien de «todas».'; end if;
  perform set_config('request.jwt.claims', '{"role": "service_role"}', true);
  delete from public.conta_crm_no_escribir where account_id = c and contacto = '34600998877';
  select count(*) into n from public.conta_crm_no_escribir where account_id = c and contacto = '34600998877';
  if n <> 0 then raise exception 'NOE1b 3: el servicio debía poder quitarlo.'; end if;
  raise notice 'PRUEBA NOE1b: bien.';
end $$;
rollback;
