-- supabase/staging/sql/20270101_releer_confirmaciones_prueba.sql
--
-- SOLO STAGING (y la base local). Prueba de 20270101T2215_1aspf2_releer_confirmaciones sobre public.conta_crm_mensaje_grupo: un «gracias» de la IA
-- vuelve a leerse, y uno de regla o de otro grupo se queda. Con ROLLBACK.
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA RELEER: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
insert into public.conta_crm_canal_conversacion (id, account_id, canal, contacto, estado, ultima_entrada_at) values
  ('9b0c0000-0000-4000-8000-000000000001', 'c01a0000-0000-4000-8000-00000000000a', 'correo', 'prueba-releer@example.com', 'sin_contestar', now());
insert into public.conta_crm_canal_mensaje (id, account_id, conversacion_id, direccion, texto, estado, momento_at)
select ('9b0d0000-0000-4000-8000-00000000000' || i)::uuid, 'c01a0000-0000-4000-8000-00000000000a', '9b0c0000-0000-4000-8000-000000000001', 'entrada', 'Prueba', 'recibido', now()
  from generate_series(1, 3) i;
insert into public.conta_crm_mensaje_grupo (mensaje_id, account_id, conversacion_id, grupo, por, intentos, leido_at)
select ('9b0d0000-0000-4000-8000-00000000000' || v.i)::uuid, 'c01a0000-0000-4000-8000-00000000000a', '9b0c0000-0000-4000-8000-000000000001', v.g, v.p, 1, timestamptz '2027-01-01 21:00+01'
  from (values (1, 'gracias', 'ia'), (2, 'gracias', 'regla'), (3, 'documentos', 'ia')) v(i, g, p);
\i supabase/migrations/20270101T2215_1aspf2_releer_confirmaciones.sql
do $$ declare v text; begin
  select string_agg(coalesce(grupo, '-') || intentos, ',' order by mensaje_id) into v from public.conta_crm_mensaje_grupo where conversacion_id = '9b0c0000-0000-4000-8000-000000000001';
  if exists (select 1 from public._conta_crm_grupo_por_leer() where conversacion_id = '9b0c0000-0000-4000-8000-000000000001' and mensaje_id::text like '%1') then raise exception 'PRUEBA RELEER: se lee antes de publicar.'; end if;
  if v <> '-0,gracias1,documentos1' then raise exception 'PRUEBA RELEER: %', v; end if;
end $$;
-- La vuelta atrás no toca lo que ya está.
\i supabase/vuelta-atras/20270101T2215_1aspf2_releer_confirmaciones.down.sql
do $$ begin
  if (select count(*) from public.conta_crm_mensaje_grupo where conversacion_id = '9b0c0000-0000-4000-8000-000000000001') <> 3 then raise exception 'PRUEBA RELEER: la vuelta atrás borra algo.'; end if;
end $$;
-- Una persona sigue sin poder leer la tabla.
do $$ begin
  perform set_config('request.jwt.claims', '{"sub":"c01a0000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
  set local role authenticated;
  begin perform 1 from public.conta_crm_mensaje_grupo; raise exception 'PRUEBA RELEER: a1 lee la tabla.'; exception when insufficient_privilege then null; end;
  reset role;
  raise notice 'PRUEBA RELEER: en verde.';
end $$;
rollback;
