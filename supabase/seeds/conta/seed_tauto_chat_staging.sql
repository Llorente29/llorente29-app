-- supabase/seeds/conta/seed_tauto_chat_staging.sql
--
-- TAUTO · El mensaje en el chat de la tarea (rama crm/tarea-mensaje-en-chat): una tarea «Creada sola» de la cuenta A
-- que nace de un correo REENVIADO, con su ficha y su conversación, para que la e2e
-- (tests/e2e/conta/crm/tareaMensajeEnChat.spec.ts) abra el panel y vea el correo como primera burbuja del chat.
-- SOLO STAGING. Todo inventado (T11), @ejemplo.invalid. Solo añade y se puede volver a lanzar (on conflict do nothing).
--   · La ficha va SIN cliente (party_id nulo): el análisis de mensajes (TAUTO, _conta_crm_analisis_encolar) no encola
--     nada y no se crea ninguna tarea más. El mensaje, con fecha fija de hace días: los repartos (CRM18, CW8) no actúan.
--   · El mensaje lleva el buzón personal de a1 (el que tenga, o uno nuevo «sin_conectar»): así la pantalla pide el
--     correo entero a Gmail, como en la Bandeja. La e2e contesta esa llamada con un correo inventado; en staging, sin
--     Gmail, se ve lo guardado y el motivo.
--   · Nada sale a nadie: en la e2e, el envío se contesta en el navegador (no llega a la base).
do $$
declare
  a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; a1 constant uuid := 'c01a0000-0000-4000-8000-0000000000a1';
  v_buzon uuid;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'SEMILLA TAUTO CHAT: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if not exists (select 1 from public.accounts where id = a) then raise exception 'SEMILLA TAUTO CHAT: falta la cuenta A (semilla C01).'; end if;

  -- El buzón personal de a1 (único por cuenta y persona, conta_crm_canal_buzon_personal): el que tenga o uno nuevo.
  insert into public.conta_crm_canal_buzon (id, account_id, user_id, correo)
  select 'c7a50000-0000-4000-8000-0000000000b0', a, a1, 'buzon.a1@ejemplo.invalid'
   where not exists (select 1 from public.conta_crm_canal_buzon b where b.account_id = a and b.user_id = a1 and b.compartido is not true)
  on conflict do nothing;
  select b.id into v_buzon from public.conta_crm_canal_buzon b where b.account_id = a and b.user_id = a1 and b.compartido is not true;

  insert into public.conta_crm_objeto (id, account_id, clave, nombre, nombre_plural)
  values ('c7a50000-0000-4000-8000-0000000000a0', a, 'tauto_chat_prueba', 'Prueba del chat de tareas', 'Pruebas del chat de tareas')
  on conflict do nothing;
  insert into public.conta_crm_registro (id, account_id, objeto_id, titulo, responsable_id, correo)
  values ('c7a50000-0000-4000-8000-0000000000a1', a, 'c7a50000-0000-4000-8000-0000000000a0', 'Reenvío Inventado Cinco', a1, 'reenvio.cinco@ejemplo.invalid')
  on conflict do nothing;
  insert into public.conta_crm_canal_conversacion (id, account_id, canal, contacto, nombre, registro_id, responsable, estado, ultima_entrada_at, creado_at)
  values ('c7a50000-0000-4000-8000-000000000005', a, 'correo', 'reenvio.cinco@ejemplo.invalid', 'Reenvío Inventado Cinco',
          'c7a50000-0000-4000-8000-0000000000a1', a1, 'sin_contestar', timestamptz '2026-12-16 09:40:00+01', timestamptz '2026-12-16 09:40:00+01')
  on conflict do nothing;
  -- Lo guardado va recortado a propósito (como el de verdad, que se corta a 2.000): el entero lo trae «Gmail».
  insert into public.conta_crm_canal_mensaje (id, account_id, conversacion_id, direccion, estado, asunto, texto, momento_at, buzon_id,
                                             proveedor_id, adjuntos)
  values ('c7a50000-0000-4000-8000-000000000015', a, 'c7a50000-0000-4000-8000-000000000005', 'entrada', 'recibido',
          'Fwd: Documentación del IVA del cuarto trimestre',
          'Hola, os reenvío lo que me ha mandado la gestoría anterior. ¿Me preparáis el 303? ---------- Forwarded message --------- De: Gestoría Inventada',
          timestamptz '2026-12-16 09:40:00+01', v_buzon, 'e2e-tauto-chat-0001', true)
  on conflict do nothing;
  insert into public.conta_crm_tarea (id, account_id, titulo, detalle, responsable_id, registro_id, conversacion_id, estado, prioridad,
                                      origen, origen_mensaje_id, auto_mensajes, auto_motivo, auto_cita)
  values ('c7a50000-0000-4000-8000-000000000025', a, 'Preparar el modelo 303 del cuarto trimestre (Reenvío Inventado Cinco)',
          'Creada sola a partir de un correo', a1, 'c7a50000-0000-4000-8000-0000000000a1', 'c7a50000-0000-4000-8000-000000000005',
          'pendiente', 1, 'automatica', 'c7a50000-0000-4000-8000-000000000015', array['c7a50000-0000-4000-8000-000000000015']::uuid[],
          'peticion', '¿Me preparáis el 303?')
  on conflict do nothing;
end $$;
