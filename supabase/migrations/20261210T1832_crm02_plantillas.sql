-- supabase/migrations/20261210T1832_crm02_plantillas.sql
--
-- CRM02 · Las plantillas de sector, como DATOS (proyecto «CRM y Renta», encargo 1, Julio 10/12/2026). SOLO AÑADE.
--
--   1. conta_crm_plantilla: catálogo GLOBAL (sin account_id, como vat_category): una fila por sector con lo que crea
--      de golpe —objetos, sus campos, sus embudos y pasos— y los mensajes de ejemplo (los usará «WhatsApp y correo»).
--   2. Tres de serie, como en la maqueta aprobada: asesoría y gestoría (Prospecto, Nuevos › En conversación ›
--      Propuesta enviada › Pagado, con los servicios y precios de QBO), agencia de viajes e inmobiliaria.
--   3. conta_crm_aplicar_plantilla(cuenta, plantilla): la pone en la cuenta. Se puede pasar dos veces: lo que ya existe
--      (por su clave) no se pisa, así que la cuenta puede cambiarla después sin que volver a aplicarla rompa nada.
-- Los precios son con IVA, en euros, los de QBO del 10/12/2026 (Bitrix24 y la maqueta); se editan en la cuenta.
-- No lee ni escribe nada que exista. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261210T1832_crm02_plantillas.down.sql

create table if not exists public.conta_crm_plantilla (
  clave text primary key check (clave ~ '^[a-z][a-z0-9_]{0,39}$'),
  nombre text not null,
  descripcion text,
  -- {"objetos": [{"clave","nombre","nombre_plural","icono","atributos": [...], "embudos": [{"clave","nombre","pasos": [...]}]}],
  --  "mensajes": [{"nombre","texto"}]}
  contenido jsonb not null check (jsonb_typeof(contenido) = 'object' and jsonb_typeof(contenido -> 'objetos') = 'array'),
  orden int not null default 0,
  actualizado_at timestamptz not null default now()
);
comment on table public.conta_crm_plantilla is
  'CRM02 · Plantillas de sector del CRM (catálogo global, sin cuenta): objetos, campos, embudos y mensajes que se crean de golpe.';
alter table public.conta_crm_plantilla enable row level security;
drop policy if exists conta_crm_plantilla_leer on public.conta_crm_plantilla;
create policy conta_crm_plantilla_leer on public.conta_crm_plantilla for select to authenticated using (true);
revoke all on public.conta_crm_plantilla from anon, authenticated;
grant select on public.conta_crm_plantilla to authenticated;
grant all on public.conta_crm_plantilla to service_role;

insert into public.conta_crm_plantilla (clave, nombre, descripcion, orden, contenido) values
('asesoria', 'Asesoría y gestoría', 'Prospectos que entran por WhatsApp, web o llamada y pasan a cliente al pagar.', 10, $j$
{"objetos": [{
  "clave": "prospecto", "nombre": "Prospecto", "nombre_plural": "Prospectos", "icono": "user-plus",
  "atributos": [
    {"clave": "servicio", "nombre": "Servicio", "tipo": "lista", "obligatorio": true, "opciones": {"opciones": [
      {"clave": "alta_autonomo", "nombre": "Alta autónomo", "precio": 48.40},
      {"clave": "asesoria_online", "nombre": "Asesoría online", "precio": 60.50},
      {"clave": "renta", "nombre": "Renta", "precio": 78.65},
      {"clave": "certificado", "nombre": "Certificado electrónico", "precio": 24.20},
      {"clave": "sociedad", "nombre": "Creación de sociedad", "precio": 1000.00},
      {"clave": "cambio_asesoria", "nombre": "Cambio de asesoría", "precio": 96.80},
      {"clave": "traspaso_vehiculo", "nombre": "Traspaso de vehículo"},
      {"clave": "disolucion", "nombre": "Disolución"},
      {"clave": "otros", "nombre": "Otros trámites"}]}},
    {"clave": "actividad", "nombre": "Actividad", "tipo": "texto"},
    {"clave": "regimen", "nombre": "Régimen", "tipo": "lista", "opciones": {"opciones": [
      {"clave": "autonomo", "nombre": "Autónomo"}, {"clave": "sociedad", "nombre": "Sociedad"},
      {"clave": "particular", "nombre": "Particular"}]}},
    {"clave": "canal", "nombre": "Canal", "tipo": "lista", "opciones": {"opciones": [
      {"clave": "whatsapp", "nombre": "WhatsApp"}, {"clave": "web", "nombre": "Web"}, {"clave": "llamada", "nombre": "Llamada"},
      {"clave": "instagram", "nombre": "Instagram"}, {"clave": "recomendacion", "nombre": "Recomendación"}]}},
    {"clave": "proximo_paso", "nombre": "Próximo paso", "tipo": "texto"},
    {"clave": "proximo_paso_at", "nombre": "Fecha del próximo paso", "tipo": "fecha"}
  ],
  "embudos": [{"clave": "ventas", "nombre": "Ventas", "pasos": [
    {"clave": "nuevos", "nombre": "Nuevos", "color": "#64748B", "dias_max": 1},
    {"clave": "en_conversacion", "nombre": "En conversación", "color": "#1E63C9", "dias_max": 7},
    {"clave": "propuesta_enviada", "nombre": "Propuesta enviada", "color": "#D97706", "dias_max": 5},
    {"clave": "pagado", "nombre": "Pagado", "color": "#15803D", "cierre": "ganado"},
    {"clave": "descartado", "nombre": "Descartado", "color": "#B91C1C", "cierre": "perdido"}]}]
}],
"mensajes": [
  {"nombre": "Pedir DNI y actividad", "texto": "Mándame una foto del DNI por las dos caras y dime a qué te vas a dedicar."},
  {"nombre": "Enviar precio", "texto": "El alta son 48,40 € con IVA. Te paso el enlace de pago."},
  {"nombre": "Enviar vídeo", "texto": "Te dejo un vídeo de 2 minutos con cómo trabajamos."},
  {"nombre": "Recordar pago", "texto": "¡Hola! Te recuerdo el enlace de pago para empezar."}]
}$j$::jsonb),
('viajes', 'Agencia de viajes', 'Solicitudes de viaje desde la consulta hasta los billetes.', 20, $j$
{"objetos": [{
  "clave": "solicitud", "nombre": "Solicitud de viaje", "nombre_plural": "Solicitudes de viaje", "icono": "plane",
  "atributos": [
    {"clave": "viaje", "nombre": "Viaje", "tipo": "texto", "obligatorio": true},
    {"clave": "destino", "nombre": "Destino", "tipo": "texto"},
    {"clave": "fechas", "nombre": "Fechas", "tipo": "texto"},
    {"clave": "viajeros", "nombre": "Viajeros", "tipo": "numero"},
    {"clave": "canal", "nombre": "Canal", "tipo": "lista", "opciones": {"opciones": [
      {"clave": "whatsapp", "nombre": "WhatsApp"}, {"clave": "web", "nombre": "Web"}, {"clave": "llamada", "nombre": "Llamada"},
      {"clave": "instagram", "nombre": "Instagram"}]}},
    {"clave": "proximo_paso", "nombre": "Próximo paso", "tipo": "texto"}
  ],
  "embudos": [{"clave": "reservas", "nombre": "Reservas", "pasos": [
    {"clave": "consulta", "nombre": "Consulta", "color": "#64748B", "dias_max": 2},
    {"clave": "presupuesto_enviado", "nombre": "Presupuesto enviado", "color": "#1E63C9", "dias_max": 7},
    {"clave": "senal_pagada", "nombre": "Señal pagada", "color": "#D97706"},
    {"clave": "viaje_cerrado", "nombre": "Viaje cerrado", "color": "#15803D", "cierre": "ganado"},
    {"clave": "descartado", "nombre": "Descartado", "color": "#B91C1C", "cierre": "perdido"}]}]
}],
"mensajes": [
  {"nombre": "Pedir fechas y viajeros", "texto": "¿Qué fechas tenéis en mente y cuántos viajáis?"},
  {"nombre": "Enviar presupuesto", "texto": "Te paso el presupuesto detallado con vuelos y hoteles."},
  {"nombre": "Enviar catálogo", "texto": "Te dejo nuestras propuestas para esas fechas."},
  {"nombre": "Recordar señal", "texto": "Para bloquear la reserva necesitamos la señal del 30 %."}]
}$j$::jsonb),
('inmobiliaria', 'Inmobiliaria', 'Compradores desde la primera pregunta hasta las arras.', 30, $j$
{"objetos": [{
  "clave": "comprador", "nombre": "Comprador", "nombre_plural": "Compradores", "icono": "house",
  "atributos": [
    {"clave": "inmueble", "nombre": "Inmueble", "tipo": "texto"},
    {"clave": "zona", "nombre": "Zona", "tipo": "texto"},
    {"clave": "presupuesto", "nombre": "Presupuesto", "tipo": "importe"},
    {"clave": "hipoteca", "nombre": "Hipoteca", "tipo": "lista", "opciones": {"opciones": [
      {"clave": "no_necesita", "nombre": "No la necesita"}, {"clave": "en_tramite", "nombre": "En trámite"},
      {"clave": "preaprobada", "nombre": "Preaprobada"}]}},
    {"clave": "canal", "nombre": "Canal", "tipo": "lista", "opciones": {"opciones": [
      {"clave": "whatsapp", "nombre": "WhatsApp"}, {"clave": "web", "nombre": "Web"}, {"clave": "portal", "nombre": "Portal inmobiliario"},
      {"clave": "llamada", "nombre": "Llamada"}]}},
    {"clave": "proximo_paso", "nombre": "Próximo paso", "tipo": "texto"}
  ],
  "embudos": [{"clave": "compra", "nombre": "Compra", "pasos": [
    {"clave": "nuevos", "nombre": "Nuevos", "color": "#64748B", "dias_max": 2},
    {"clave": "visita_agendada", "nombre": "Visita agendada", "color": "#1E63C9", "dias_max": 7},
    {"clave": "oferta", "nombre": "Oferta", "color": "#D97706", "dias_max": 10},
    {"clave": "arras_firmadas", "nombre": "Arras firmadas", "color": "#15803D", "cierre": "ganado"},
    {"clave": "descartado", "nombre": "Descartado", "color": "#B91C1C", "cierre": "perdido"}]}]
}],
"mensajes": [
  {"nombre": "Proponer visita", "texto": "¿Te viene bien verlo el jueves a las 18:00?"},
  {"nombre": "Enviar ficha", "texto": "Te paso la ficha con planos y fotos."},
  {"nombre": "Pedir preaprobación", "texto": "¿Tienes ya la preaprobación del banco?"},
  {"nombre": "Confirmar visita", "texto": "Te confirmo la visita de mañana."}]
}$j$::jsonb)
on conflict (clave) do update set nombre = excluded.nombre, descripcion = excluded.descripcion, orden = excluded.orden,
  contenido = excluded.contenido, actualizado_at = now();

-- Pone una plantilla en una cuenta (un administrador del CRM, o el servidor). Devuelve los objetos que quedan de ella.
create or replace function public.conta_crm_aplicar_plantilla(p_cuenta uuid, p_plantilla text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_contenido jsonb;
  o jsonb;
  e jsonb;
  v_objeto uuid;
  v_hechos jsonb := '[]'::jsonb;
begin
  if not public._conta_crm_es_admin(p_cuenta) then
    raise exception 'CRM: solo un administrador pone una plantilla.' using errcode = '42501';
  end if;
  select p.contenido into v_contenido from public.conta_crm_plantilla p where p.clave = p_plantilla;
  if v_contenido is null then raise exception 'CRM: no hay una plantilla «%».', p_plantilla using errcode = 'P0002'; end if;
  perform set_config('conta_crm.origen', 'plantilla', true);
  for o in select x from jsonb_array_elements(v_contenido -> 'objetos') x loop
    v_objeto := public.conta_crm_crear_objeto(p_cuenta, o ->> 'clave', o ->> 'nombre', o ->> 'nombre_plural', null,
                                              coalesce(o -> 'atributos', '[]'::jsonb), o ->> 'icono');
    update public.conta_crm_objeto set plantilla = p_plantilla where id = v_objeto and plantilla is null;
    for e in select y from jsonb_array_elements(coalesce(o -> 'embudos', '[]'::jsonb)) y loop
      perform public.conta_crm_crear_embudo(p_cuenta, o ->> 'clave', e ->> 'clave', e ->> 'nombre', coalesce(e -> 'pasos', '[]'::jsonb));
    end loop;
    v_hechos := v_hechos || jsonb_build_object('objeto', o ->> 'clave', 'id', v_objeto);
  end loop;
  return jsonb_build_object('plantilla', p_plantilla, 'objetos', v_hechos);
end $$;
comment on function public.conta_crm_aplicar_plantilla(uuid, text) is
  'CRM02 · Pone una plantilla de sector en una cuenta. Se puede repetir: lo que ya existe (por su clave) no se pisa.';
revoke all on function public.conta_crm_aplicar_plantilla(uuid, text) from public, anon;
grant execute on function public.conta_crm_aplicar_plantilla(uuid, text) to authenticated, service_role;
