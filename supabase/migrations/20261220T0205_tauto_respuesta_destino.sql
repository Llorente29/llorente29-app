-- supabase/migrations/20261220T0205_tauto_respuesta_destino.sql
--
-- TAUTO · A quién sale una respuesta por correo a una ficha: una sola vara (regla 30). 1 de 2: SOLO AÑADE. La
-- confirmación de «Responder al cliente» del chat de una tarea leía la conversación con la RLS de quien mira (con
-- crm18_reparto no ve la de otro responsable) y filtraba distinto que el envío (proveedor_id frente a buzon_id, sin
-- desempate). Ahora lo decide la base:
--
--   · public._conta_crm_correo_respuesta(p_registro): la conversación de correo de actividad más reciente de la ficha
--     (desempate por id), su último correo con buzón, el contacto (o el correo de la ficha si no hay conversación;
--     null si no es una dirección), el asunto con «Re:» y si irá en el hilo (el último correo tiene proveedor_id).
--     Solo lee. Sin permiso para nadie más que service_role. La 0206 hace que _conta_crm_mandar_correo la use.
--   · public.conta_crm_respuesta_destino(p_registro): lo que pinta la confirmación. Comprueba que quien llama ve esa
--     ficha (_conta_crm_veo) y contesta con la misma función interna, y con «puedes»: si esa conversación la lleva
--     otra persona y el rol de quien llama no le deja verla, el envío lo pararía (_conta_crm_cola_t_escribir), y la
--     confirmación lo dice antes.
--   · public.conta_crm_mensaje_salida(p_mensaje): a quién y con qué asunto salió un correo que acabo de mandar (solo el
--     mío: creado_por = auth.uid()), para el «Enviado a …» de después.
--   · public.conta_crm_contestar_correo(p_registro, p_texto, p_conversacion_esperada): el envío de «Responder al
--     cliente» de la tarea. Cierra la carrera entre confirmar y enviar: si la conversación por la que saldría ya no es
--     la que se confirmó (llegó un correo de otro contacto en medio), no envía y lo dice; si es la misma, delega en
--     _conta_crm_mandar_correo como siempre (lo mismo que conta_crm_mandar_mensaje por correo, sin asunto).
--
-- Funciones nuevas con create or replace (se puede pasar dos veces). No crea tablas ni columnas ni escribe en
-- ninguna tabla. Nada en el camino del pedido. Prueba: supabase/staging/sql/20261220_tauto_respuesta_destino_prueba.sql.

create or replace function public._conta_crm_correo_respuesta(p_registro uuid)
returns table (conversacion_id uuid, mensaje_id uuid, contacto text, asunto text, en_hilo boolean)
language sql stable security definer set search_path = public as $$
  with conv as (
    select c.id, c.contacto from public.conta_crm_canal_conversacion c
     where c.registro_id = p_registro and c.canal = 'correo'
     order by greatest(coalesce(c.ultima_entrada_at, '-infinity'), coalesce(c.ultima_salida_at, '-infinity')) desc, c.id desc
     limit 1
  ), ult as (
    select m.id, m.asunto, m.proveedor_id from public.conta_crm_canal_mensaje m join conv on m.conversacion_id = conv.id
     where m.buzon_id is not null order by m.momento_at desc, m.id desc limit 1
  ), dir as (
    select coalesce((select conv.contacto from conv),
                    (select lower(btrim(g.correo)) from public.conta_crm_registro g where g.id = p_registro)) as correo
  )
  select (select conv.id from conv), ult.id,
         case when dir.correo ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then dir.correo end,
         case when ult.asunto is null then null
              when ult.asunto ~* '^(re|rv|fw|fwd):' then ult.asunto else 'Re: ' || ult.asunto end,
         coalesce(ult.proveedor_id is not null, false)
    from dir left join ult on true
$$;
revoke all on function public._conta_crm_correo_respuesta(uuid) from public, anon, authenticated;
grant execute on function public._conta_crm_correo_respuesta(uuid) to service_role;
comment on function public._conta_crm_correo_respuesta(uuid) is
  'TAUTO · A quién sale una respuesta por correo a una ficha (la conversación más reciente, su último correo, el contacto, el asunto con Re: y si va en el hilo). La usan _conta_crm_mandar_correo y conta_crm_respuesta_destino: una sola vara.';

create or replace function public.conta_crm_respuesta_destino(p_registro uuid)
returns table (conversacion_id uuid, contacto text, asunto text, en_hilo boolean, puedes boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if p_registro is null or not coalesce(public._conta_crm_veo('registro', p_registro), false) then
    raise exception 'Esa ficha no existe o no la puedes ver.' using errcode = '42501';
  end if;
  return query
    select d.conversacion_id, d.contacto, coalesce(d.asunto, '(sin asunto)'), d.en_hilo,
           -- Lo que mira el disparador de la cola al guardar la salida (_conta_crm_cola_t_escribir).
           d.conversacion_id is null or coalesce(public._conta_crm_conv_veo(d.conversacion_id), false)
      from public._conta_crm_correo_respuesta(p_registro) d;
end $$;
revoke all on function public.conta_crm_respuesta_destino(uuid) from public, anon;
grant execute on function public.conta_crm_respuesta_destino(uuid) to authenticated, service_role;
comment on function public.conta_crm_respuesta_destino(uuid) is
  'TAUTO · A quién saldría ahora una respuesta por correo a esta ficha (conversación, contacto, asunto, si va en el hilo y si quien llama puede escribir en ella), con la misma vara que el envío (_conta_crm_correo_respuesta). Solo si quien llama ve la ficha.';

create or replace function public.conta_crm_mensaje_salida(p_mensaje uuid)
returns table (contacto text, asunto text, en_hilo boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  return query
    select c.contacto, m.asunto, m.en_respuesta_a is not null
      from public.conta_crm_canal_mensaje m join public.conta_crm_canal_conversacion c on c.id = m.conversacion_id
     where m.id = p_mensaje and m.direccion = 'salida' and m.creado_por = auth.uid();
  if not found then raise exception 'Ese mensaje no existe o no lo has mandado tú.' using errcode = '42501'; end if;
end $$;
revoke all on function public.conta_crm_mensaje_salida(uuid) from public, anon;
grant execute on function public.conta_crm_mensaje_salida(uuid) to authenticated, service_role;
comment on function public.conta_crm_mensaje_salida(uuid) is
  'TAUTO · A quién y con qué asunto ha salido un mensaje que acabo de mandar (solo los míos), y si va en el hilo: el «Enviado a …» de después.';

create or replace function public.conta_crm_contestar_correo(p_registro uuid, p_texto text, p_conversacion_esperada uuid)
returns uuid
language plpgsql security definer set search_path = public as $$
declare v_dest record;
begin
  if p_registro is null or not coalesce(public._conta_crm_veo('registro', p_registro), false) then
    raise exception 'Esa ficha no existe o no la puedes ver.' using errcode = '42501';
  end if;
  select * into v_dest from public._conta_crm_correo_respuesta(p_registro);
  if v_dest.conversacion_id is distinct from p_conversacion_esperada then
    raise exception 'No se ha enviado: mientras confirmabas, la conversación por la que sale ha cambiado (ahora sería a %). Vuelve a revisar el envío.',
      coalesce(v_dest.contacto, 'nadie') using errcode = 'P0001';
  end if;
  return public._conta_crm_mandar_correo(p_registro, null, p_texto);
end $$;
revoke all on function public.conta_crm_contestar_correo(uuid, text, uuid) from public, anon;
grant execute on function public.conta_crm_contestar_correo(uuid, text, uuid) to authenticated, service_role;
comment on function public.conta_crm_contestar_correo(uuid, text, uuid) is
  'TAUTO · Contestar por correo a una ficha solo si sale por la conversación que se confirmó (la de conta_crm_respuesta_destino); si ha cambiado, no envía y lo dice. Si no, como conta_crm_mandar_mensaje por correo.';
