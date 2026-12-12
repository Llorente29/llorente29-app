-- cambia: public.conta_crm_bitrix_chat_guardar · prueba: supabase/staging/sql/20261212_crm09_chats_recientes_prueba.sql
--
-- supabase/migrations/20261212T1920_crm09_chats_recientes.sql
--
-- CRM09 · Las conversaciones de WhatsApp copiadas de Bitrix24, bien en la bandeja (proyecto «CRM y Renta», copia de
-- Bitrix; Julio 12/12/2026: «¿por qué son del 2024?»). Tres cosas:
--
--   1 · La conversación sabe que viene de Bitrix24 y quién la lleva allí: columnas nuevas externo_crm ('bitrix24'),
--       externo_responsable (el nombre del trabajador de Bitrix24 que la lleva) y externo_hasta (el último mensaje
--       copiado). Con eso la bandeja no la cuenta como «Sin contestar» ni le pone días de espera (se contesta en
--       Bitrix24), y no la saca en «Sin asignar» si allí ya tiene responsable. Si después entra un mensaje por el
--       WhatsApp propio de Sumied (más nuevo que externo_hasta), vuelve a contar como cualquier otra.
--   2 · Si el trabajador de Bitrix24 está emparejado con un usuario de Sumied (conta_crm_bitrix_usuario.user_id), la
--       conversación sin responsable pasa a ser suya. Nunca se pisa un responsable que ya tenga.
--   3 · conta_crm_bitrix_chat_guardar recibe en p_chat el responsable_id de Bitrix24 y rellena lo de arriba. La misma
--       firma: se cambia en caliente. El orden de la copia (primero lo nuevo, luego hacia atrás) va en la función
--       conta-crm-bitrix-copia, y vuelve a pasar lo ya copiado sin duplicar mensajes, así que las 157 conversaciones
--       que ya hay se marcan solas: este fichero no toca ninguna fila.
--
-- Añade tres columnas que admiten nulos y cambia una función con la misma firma. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261212T1920_crm09_chats_recientes.down.sql

alter table public.conta_crm_canal_conversacion add column if not exists externo_crm text;
alter table public.conta_crm_canal_conversacion add column if not exists externo_responsable text;
alter table public.conta_crm_canal_conversacion add column if not exists externo_hasta timestamptz;
comment on column public.conta_crm_canal_conversacion.externo_crm is
  'CRM09 · De qué CRM se copia la conversación (''bitrix24''): allí se contesta. Null: conversación de Sumied.';
comment on column public.conta_crm_canal_conversacion.externo_responsable is
  'CRM09 · Nombre de quien lleva la conversación en el CRM de origen (Bitrix24). Solo para enseñar.';
comment on column public.conta_crm_canal_conversacion.externo_hasta is
  'CRM09 · Momento del último mensaje copiado del CRM de origen. Lo que entre después por Sumied cuenta como de Sumied.';

-- La de antes (CRM06), guardada para la vuelta atrás.
select public._respaldar_funcion('public.conta_crm_bitrix_chat_guardar(uuid,jsonb,jsonb)', '20261212T1920_crm09_chats_recientes');

create or replace function public.conta_crm_bitrix_chat_guardar(p_cuenta uuid, p_chat jsonb, p_mensajes jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_contacto text := regexp_replace(coalesce(p_chat ->> 'contacto', ''), '[^0-9]', '', 'g');
  v_reg uuid; v_conv uuid; v_nuevos int := 0; v_entrada timestamptz; v_salida timestamptz;
  v_resp_nombre text; v_resp_user uuid; v_hasta timestamptz;
begin
  if jsonb_typeof(p_mensajes) <> 'array' then raise exception 'p_mensajes: una lista.' using errcode = '22023'; end if;
  if nullif(p_chat ->> 'ficha', '') is not null then
    select id, coalesce(nullif(v_contacto, ''), regexp_replace(coalesce(telefono, ''), '[^0-9]', '', 'g')) into v_reg, v_contacto
      from public.conta_crm_registro where account_id = p_cuenta and externo_crm = 'bitrix24' and externo_id = p_chat ->> 'ficha';
  end if;
  -- Sin teléfono (un chat web, Telegram…) no es una conversación de WhatsApp: no entra.
  if length(coalesce(v_contacto, '')) < 6 then return jsonb_build_object('guardados', 0, 'porque', 'sin teléfono'); end if;

  -- CRM09 · Quién la lleva en Bitrix24 (y su usuario de Sumied, si está emparejado).
  if nullif(p_chat ->> 'responsable_id', '') is not null then
    select nullif(trim(u.nombre), ''), (select a.id from auth.users a where a.id = u.user_id) into v_resp_nombre, v_resp_user
      from public.conta_crm_bitrix_usuario u where u.account_id = p_cuenta and u.bitrix_id = p_chat ->> 'responsable_id';
  end if;

  insert into public.conta_crm_canal_conversacion (account_id, canal, contacto, nombre, registro_id, estado, avisada_at,
                                                   externo_crm, externo_responsable, responsable)
  values (p_cuenta, 'whatsapp', v_contacto, nullif(trim(p_chat ->> 'nombre'), ''), v_reg, 'contestada', now(),
          'bitrix24', v_resp_nombre, v_resp_user)
  on conflict (account_id, canal, contacto) do update
     set registro_id = coalesce(conta_crm_canal_conversacion.registro_id, excluded.registro_id),
         nombre = coalesce(conta_crm_canal_conversacion.nombre, excluded.nombre),
         externo_crm = 'bitrix24',
         externo_responsable = coalesce(excluded.externo_responsable, conta_crm_canal_conversacion.externo_responsable),
         responsable = coalesce(conta_crm_canal_conversacion.responsable, excluded.responsable)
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

  select max(momento_at) filter (where direccion = 'entrada'), max(momento_at) filter (where direccion = 'salida'),
         max(momento_at) filter (where origen = 'copia_bitrix')
    into v_entrada, v_salida, v_hasta from public.conta_crm_canal_mensaje where conversacion_id = v_conv;
  update public.conta_crm_canal_conversacion
     set ultima_entrada_at = v_entrada, ultima_salida_at = v_salida, externo_hasta = v_hasta,
         estado = case when estado = 'cerrada' then estado
                       when v_entrada is not null and (v_salida is null or v_entrada > v_salida) then 'sin_contestar' else 'contestada' end,
         avisada_at = coalesce(avisada_at, now())
   where id = v_conv;
  return jsonb_build_object('conversacion', v_conv, 'ficha', v_reg, 'guardados', v_nuevos);
end $$;
comment on function public.conta_crm_bitrix_chat_guardar(uuid, jsonb, jsonb) is
  'CRM06/CRM09 · Guarda una conversación de WhatsApp de un canal abierto de Bitrix24 en la bandeja (solo servidor), con quién la lleva allí. Sin avisos.';
revoke all on function public.conta_crm_bitrix_chat_guardar(uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.conta_crm_bitrix_chat_guardar(uuid, jsonb, jsonb) to service_role;
