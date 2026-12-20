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
--   · (Revisión, 20/12) Dos tareas más: una que nace de un WhatsApp (desde la tarea no se contesta: sin «Responder al
--     cliente»), y otra cuya ficha tiene DOS conversaciones de correo con contactos distintos: la del mensaje de origen
--     (oficina.seis@) y otra más reciente (administracion.seis@), que es por donde sale la respuesta.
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

  -- Una tarea que nace de un WhatsApp.
  insert into public.conta_crm_registro (id, account_id, objeto_id, titulo, responsable_id)
  values ('c7a50000-0000-4000-8000-0000000000a2', a, 'c7a50000-0000-4000-8000-0000000000a0', 'Wasap Inventado Siete', a1)
  on conflict do nothing;
  insert into public.conta_crm_canal_conversacion (id, account_id, canal, contacto, nombre, registro_id, responsable, estado, ultima_entrada_at, creado_at)
  values ('c7a50000-0000-4000-8000-000000000007', a, 'whatsapp', '34000000007', 'Wasap Inventado Siete',
          'c7a50000-0000-4000-8000-0000000000a2', a1, 'sin_contestar', timestamptz '2026-12-16 10:10:00+01', timestamptz '2026-12-16 10:10:00+01')
  on conflict do nothing;
  insert into public.conta_crm_canal_mensaje (id, account_id, conversacion_id, direccion, estado, texto, momento_at)
  values ('c7a50000-0000-4000-8000-000000000017', a, 'c7a50000-0000-4000-8000-000000000007', 'entrada', 'recibido',
          '¿Me mandáis el borrador de la renta? Gracias (inventado).', timestamptz '2026-12-16 10:10:00+01')
  on conflict do nothing;
  insert into public.conta_crm_tarea (id, account_id, titulo, detalle, responsable_id, registro_id, conversacion_id, estado, prioridad,
                                      origen, origen_mensaje_id, auto_mensajes, auto_motivo, auto_cita)
  values ('c7a50000-0000-4000-8000-000000000027', a, 'Mandar el borrador de la renta (Wasap Inventado Siete)',
          'Creada sola a partir de un WhatsApp', a1, 'c7a50000-0000-4000-8000-0000000000a2', 'c7a50000-0000-4000-8000-000000000007',
          'pendiente', 1, 'automatica', 'c7a50000-0000-4000-8000-000000000017', array['c7a50000-0000-4000-8000-000000000017']::uuid[],
          'peticion', '¿Me mandáis el borrador de la renta?')
  on conflict do nothing;

  -- Una ficha con dos conversaciones de correo: la del origen (oficina.seis@, el 15/12) y otra más reciente
  -- (administracion.seis@, el 17/12), con su correo de Gmail (buzón e id de proveedor): la respuesta sale por esa.
  insert into public.conta_crm_registro (id, account_id, objeto_id, titulo, responsable_id, correo)
  values ('c7a50000-0000-4000-8000-0000000000a3', a, 'c7a50000-0000-4000-8000-0000000000a0', 'Dos Direcciones Inventadas Seis', a1, 'oficina.seis@ejemplo.invalid')
  on conflict do nothing;
  insert into public.conta_crm_canal_conversacion (id, account_id, canal, contacto, nombre, registro_id, responsable, estado, ultima_entrada_at, creado_at)
  values ('c7a50000-0000-4000-8000-000000000006', a, 'correo', 'oficina.seis@ejemplo.invalid', 'Dos Direcciones Inventadas Seis',
          'c7a50000-0000-4000-8000-0000000000a3', a1, 'sin_contestar', timestamptz '2026-12-15 11:00:00+01', timestamptz '2026-12-15 11:00:00+01'),
         ('c7a50000-0000-4000-8000-000000000008', a, 'correo', 'administracion.seis@ejemplo.invalid', 'Administración Inventada Seis',
          'c7a50000-0000-4000-8000-0000000000a3', a1, 'sin_contestar', timestamptz '2026-12-17 12:00:00+01', timestamptz '2026-12-17 12:00:00+01')
  on conflict do nothing;
  insert into public.conta_crm_canal_mensaje (id, account_id, conversacion_id, direccion, estado, asunto, texto, momento_at, buzon_id, proveedor_id)
  values ('c7a50000-0000-4000-8000-000000000016', a, 'c7a50000-0000-4000-8000-000000000006', 'entrada', 'recibido',
          'Certificado de retenciones', 'Buenos días, ¿nos podéis pedir el certificado de retenciones? (inventado)',
          timestamptz '2026-12-15 11:00:00+01', v_buzon, 'e2e-tauto-chat-0006'),
         ('c7a50000-0000-4000-8000-000000000018', a, 'c7a50000-0000-4000-8000-000000000008', 'entrada', 'recibido',
          'Cuota de enero', 'Hola, os escribo desde administración por la cuota de enero (inventado).',
          timestamptz '2026-12-17 12:00:00+01', v_buzon, 'e2e-tauto-chat-0008')
  on conflict do nothing;
  insert into public.conta_crm_tarea (id, account_id, titulo, detalle, responsable_id, registro_id, conversacion_id, estado, prioridad,
                                      origen, origen_mensaje_id, auto_mensajes, auto_motivo, auto_cita)
  values ('c7a50000-0000-4000-8000-000000000026', a, 'Pedir el certificado de retenciones (Dos Direcciones Inventadas Seis)',
          'Creada sola a partir de un correo', a1, 'c7a50000-0000-4000-8000-0000000000a3', 'c7a50000-0000-4000-8000-000000000006',
          'pendiente', 1, 'automatica', 'c7a50000-0000-4000-8000-000000000016', array['c7a50000-0000-4000-8000-000000000016']::uuid[],
          'peticion', '¿nos podéis pedir el certificado de retenciones?')
  on conflict do nothing;
end $$;
