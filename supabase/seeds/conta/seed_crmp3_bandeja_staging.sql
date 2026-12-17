-- supabase/seeds/conta/seed_crmp3_bandeja_staging.sql
--
-- CRM P3 · Una conversación de correo CON ficha en la bandeja de la cuenta A, para que la e2e de la bandeja
-- (tests/e2e/conta/crm/bandeja.spec.ts) pueda escribir, guardar el borrador y probar «Deshacer envío» (deshace antes de
-- que salga: no se manda nada). SOLO STAGING. Todo inventado (T11), @ejemplo.invalid. Se puede volver a lanzar (on
-- conflict do nothing). La ficha lleva responsable (a1): el reparto de fichas nuevas (CRM18) no la toca. El mensaje,
-- con fecha fija de hace más de un día y sin origen: los disparadores de reparto (CRM18, CW8) no hacen nada.
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; a1 constant uuid := 'c01a0000-0000-4000-8000-0000000000a1';
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'SEMILLA CRM P3: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if not exists (select 1 from public.accounts where id = a) then raise exception 'SEMILLA CRM P3: falta la cuenta A (semilla C01).'; end if;

  insert into public.conta_crm_objeto (id, account_id, clave, nombre, nombre_plural)
  values ('cb1d0000-0000-4000-8000-0000000000a0', a, 'crmp3_prueba', 'Prueba de la bandeja', 'Pruebas de la bandeja')
  on conflict do nothing;
  insert into public.conta_crm_registro (id, account_id, objeto_id, titulo, responsable_id, correo)
  values ('cb1d0000-0000-4000-8000-0000000000a1', a, 'cb1d0000-0000-4000-8000-0000000000a0', 'Borrador Inventado Cuatro', a1, 'borrador.cuatro@ejemplo.invalid')
  on conflict do nothing;
  insert into public.conta_crm_canal_conversacion (id, account_id, canal, contacto, nombre, registro_id, estado, ultima_entrada_at, creado_at)
  values ('cb1d0000-0000-4000-8000-000000000004', a, 'correo', 'borrador.cuatro@ejemplo.invalid', 'Borrador Inventado Cuatro',
          'cb1d0000-0000-4000-8000-0000000000a1', 'sin_contestar', timestamptz '2026-12-15 10:15:00+01', timestamptz '2026-12-15 10:15:00+01')
  on conflict do nothing;
  insert into public.conta_crm_canal_mensaje (id, account_id, conversacion_id, direccion, estado, asunto, texto, momento_at)
  values ('cb1d0000-0000-4000-8000-000000000014', a, 'cb1d0000-0000-4000-8000-000000000004', 'entrada', 'recibido',
          'Duda sobre la cuota de autónomos', '¿Me podéis decir cuánto pagaré de cuota en enero?', timestamptz '2026-12-15 10:15:00+01')
  on conflict do nothing;
end $$;
