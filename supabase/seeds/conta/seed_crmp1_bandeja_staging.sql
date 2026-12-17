-- supabase/seeds/conta/seed_crmp1_bandeja_staging.sql
--
-- CRM P1 · Tres conversaciones de correo en la bandeja de la cuenta A, para la e2e de la bandeja
-- (tests/e2e/conta/crm/bandeja.spec.ts) y sus capturas. SOLO STAGING. Todo inventado (T11): personas y direcciones
-- @ejemplo.invalid. Se puede volver a lanzar (on conflict do nothing). Sin ficha ni cliente: salen en «Todas abiertas»
-- y en «Por clasificar». Lo leído es de cada persona y lo apunta la propia e2e; aquí no se toca.
-- Mensajes con fecha fija de hace más de un día y sin origen: los disparadores de reparto (CRM18, CW8) no hacen nada.
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'SEMILLA CRM P1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if not exists (select 1 from public.accounts where id = a) then raise exception 'SEMILLA CRM P1: falta la cuenta A (semilla C01).'; end if;

  insert into public.conta_crm_canal_conversacion (id, account_id, canal, contacto, nombre, estado, ultima_entrada_at, creado_at)
  values ('cb1d0000-0000-4000-8000-000000000001', a, 'correo', 'lectura.uno@ejemplo.invalid', 'Lectura Inventada Uno', 'sin_contestar',
          timestamptz '2026-12-15 09:30:00+01', timestamptz '2026-12-15 09:30:00+01'),
         ('cb1d0000-0000-4000-8000-000000000002', a, 'correo', 'lectura.dos@ejemplo.invalid', 'Lectura Inventada Dos', 'sin_contestar',
          timestamptz '2026-12-14 17:05:00+01', timestamptz '2026-12-14 17:05:00+01'),
         ('cb1d0000-0000-4000-8000-000000000003', a, 'correo', 'lectura.tres@ejemplo.invalid', 'Lectura Inventada Tres', 'sin_contestar',
          timestamptz '2026-12-12 11:20:00+01', timestamptz '2026-12-12 11:20:00+01')
  on conflict do nothing;

  insert into public.conta_crm_canal_mensaje (id, account_id, conversacion_id, direccion, estado, asunto, texto, momento_at)
  values ('cb1d0000-0000-4000-8000-000000000011', a, 'cb1d0000-0000-4000-8000-000000000001', 'entrada', 'recibido',
          'Consulta sobre el modelo 303', 'Hola, os escribo para preguntar por el plazo del modelo 303 de este trimestre. Gracias.',
          timestamptz '2026-12-15 09:30:00+01'),
         ('cb1d0000-0000-4000-8000-000000000012', a, 'cb1d0000-0000-4000-8000-000000000002', 'entrada', 'recibido',
          'Alta de autónomo', 'Buenas tardes, quiero darme de alta como autónomo en enero. ¿Qué necesitáis?',
          timestamptz '2026-12-14 17:05:00+01'),
         ('cb1d0000-0000-4000-8000-000000000013', a, 'cb1d0000-0000-4000-8000-000000000003', 'entrada', 'recibido',
          'Factura de noviembre', 'Os adjunto la duda sobre la factura de noviembre: no me cuadra el IVA.',
          timestamptz '2026-12-12 11:20:00+01')
  on conflict do nothing;
end $$;
