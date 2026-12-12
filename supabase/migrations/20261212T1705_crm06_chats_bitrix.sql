-- supabase/migrations/20261212T1705_crm06_chats_bitrix.sql
--
-- CRM06 · Las conversaciones de WhatsApp de los canales abiertos de Bitrix24 (el número propio y ChatApp) en la bandeja
-- del CRM de Sumied, pegadas a la ficha copiada de cada contacto (proyecto «CRM y Renta», copia de Bitrix; Julio
-- 12/12/2026). SOLO SE LEE Bitrix24: la función conta-crm-bitrix-copia lee las sesiones (crm.activity.list) y su
-- historial (imopenlines.session.history.get) y las guarda aquí. Contrato con el hilo «Conectar WhatsApp y correo»:
-- conversación por (cuenta, 'whatsapp', teléfono sin «+» como lo da Meta; si la sesión no lo trae, el de su ficha) y cada mensaje con proveedor_id
-- «bitrix:<id>» (único: nunca se duplica), origen 'copia_bitrix'.
--
--   conta_crm_bitrix_chat_guardar(cuenta, chat, mensajes) (servidor): la conversación (la crea o la completa: ficha y
--   nombre, sin pisar lo que ya tenga), los mensajes que falten y las últimas horas de entrada y salida. Una
--   conversación copiada de Bitrix NUNCA genera el aviso de «sin contestar» de Sumied (se sella avisada_at): esas
--   conversaciones las atienden en Bitrix, y nadie debe recibir avisos de la copia (regla de Julio, 12/12).
--
-- Solo añade una función. No cambia nada que exista. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261212T1705_crm06_chats_bitrix.down.sql

create or replace function public.conta_crm_bitrix_chat_guardar(p_cuenta uuid, p_chat jsonb, p_mensajes jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_contacto text := regexp_replace(coalesce(p_chat ->> 'contacto', ''), '[^0-9]', '', 'g');
  v_reg uuid; v_conv uuid; v_nuevos int := 0; v_entrada timestamptz; v_salida timestamptz;
begin
  if jsonb_typeof(p_mensajes) <> 'array' then raise exception 'p_mensajes: una lista.' using errcode = '22023'; end if;
  if nullif(p_chat ->> 'ficha', '') is not null then
    select id, coalesce(nullif(v_contacto, ''), regexp_replace(coalesce(telefono, ''), '[^0-9]', '', 'g')) into v_reg, v_contacto
      from public.conta_crm_registro where account_id = p_cuenta and externo_crm = 'bitrix24' and externo_id = p_chat ->> 'ficha';
  end if;
  -- Sin teléfono (un chat web, Telegram…) no es una conversación de WhatsApp: no entra.
  if length(coalesce(v_contacto, '')) < 6 then return jsonb_build_object('guardados', 0, 'porque', 'sin teléfono'); end if;

  insert into public.conta_crm_canal_conversacion (account_id, canal, contacto, nombre, registro_id, estado, avisada_at)
  values (p_cuenta, 'whatsapp', v_contacto, nullif(trim(p_chat ->> 'nombre'), ''), v_reg, 'contestada', now())
  on conflict (account_id, canal, contacto) do update
     set registro_id = coalesce(conta_crm_canal_conversacion.registro_id, excluded.registro_id),
         nombre = coalesce(conta_crm_canal_conversacion.nombre, excluded.nombre)
  returning id into v_conv;

  with m as (
    select x ->> 'id' as id, x ->> 'direccion' as direccion, left(x ->> 'texto', 20000) as texto, (x ->> 'momento')::timestamptz as momento
      from jsonb_array_elements(p_mensajes) x
     where nullif(x ->> 'id', '') is not null and x ->> 'direccion' in ('entrada', 'salida') and nullif(x ->> 'momento', '') is not null
  ), ins as (
    insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, proveedor_id, tipo, texto, estado, origen, momento_at, enviado_at)
    select p_cuenta, v_conv, m.direccion, 'bitrix:' || m.id, 'texto', m.texto,
           case when m.direccion = 'entrada' then 'recibido' else 'enviado' end, 'copia_bitrix', m.momento,
           case when m.direccion = 'salida' then m.momento end
      from m
    on conflict (proveedor_id) where proveedor_id is not null do nothing
    returning 1
  )
  select count(*) into v_nuevos from ins;

  select max(momento_at) filter (where direccion = 'entrada'), max(momento_at) filter (where direccion = 'salida')
    into v_entrada, v_salida from public.conta_crm_canal_mensaje where conversacion_id = v_conv;
  update public.conta_crm_canal_conversacion
     set ultima_entrada_at = v_entrada, ultima_salida_at = v_salida,
         estado = case when estado = 'cerrada' then estado
                       when v_entrada is not null and (v_salida is null or v_entrada > v_salida) then 'sin_contestar' else 'contestada' end,
         -- Lo copiado de Bitrix no avisa a nadie: se atiende en Bitrix.
         avisada_at = coalesce(avisada_at, now())
   where id = v_conv;
  return jsonb_build_object('conversacion', v_conv, 'ficha', v_reg, 'guardados', v_nuevos);
end $$;
comment on function public.conta_crm_bitrix_chat_guardar(uuid, jsonb, jsonb) is
  'CRM06 · Guarda una conversación de WhatsApp de un canal abierto de Bitrix24 en la bandeja (solo servidor). Sin avisos.';
revoke all on function public.conta_crm_bitrix_chat_guardar(uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.conta_crm_bitrix_chat_guardar(uuid, jsonb, jsonb) to service_role;
