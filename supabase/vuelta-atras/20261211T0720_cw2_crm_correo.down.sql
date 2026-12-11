-- supabase/vuelta-atras/20261211T0720_cw2_crm_correo.down.sql
--
-- CW2 · La vuelta atrás del correo del CRM: deja el canal como lo dejó la CW1. Quita los buzones (y sus permisos del
-- Vault), las conversaciones de correo con sus mensajes, las columnas nuevas y las funciones nuevas, y devuelve
-- conta_crm_mandar_mensaje, conta_crm_canal_wa_por_enviar y conta_crm_canal_repasar a su texto de la CW1.
-- PARA si hay un buzón conectado con correos ya guardados: eso es trabajo de alguien; primero se desconecta.

do $$ begin
  if to_regclass('public.conta_crm_canal_buzon') is not null then
    if exists (select 1 from public.conta_crm_canal_buzon b where b.estado = 'conectada'
                and exists (select 1 from public.conta_crm_canal_mensaje m where m.buzon_id = b.id)) then
      raise exception 'VUELTA ATRÁS CW2: hay buzones conectados con correos guardados. Desconéctalos antes.';
    end if;
  end if;
end $$;

-- Las tareas de aviso abiertas se quedan (son de la ficha); solo se suelta el enlace.
delete from public.conta_crm_canal_conversacion where canal = 'correo';
delete from vault.secrets where name like 'crm\_correo:%';

drop function if exists public.conta_crm_canal_avisar(interval);
drop function if exists public.conta_crm_canal_correo_resultado(uuid, text, text, text, timestamptz);
drop function if exists public.conta_crm_canal_correo_por_enviar(int);
drop function if exists public._conta_crm_mandar_correo(uuid, text, text);
drop function if exists public.conta_crm_canal_correo_apuntar(uuid, jsonb);
drop function if exists public.conta_crm_canal_buzon_quitar(uuid, text, text);
drop function if exists public.conta_crm_canal_buzon_conectado(uuid, text, text);
drop function if exists public.conta_crm_canal_buzon_secreto(uuid);

alter table public.conta_crm_canal_conversacion drop column if exists aviso_tarea_id;
alter table public.conta_crm_canal_mensaje drop column if exists referencias;
alter table public.conta_crm_canal_mensaje drop column if exists en_respuesta_a;
alter table public.conta_crm_canal_mensaje drop column if exists hilo;
alter table public.conta_crm_canal_mensaje drop column if exists buzon_id;
alter table public.conta_crm_canal_mensaje drop column if exists asunto;
drop table if exists public.conta_crm_canal_buzon;

-- Las tres de la CW1, como eran.
create or replace function public.conta_crm_mandar_mensaje(p_registro uuid, p_canal text, p_plantilla jsonb default null, p_texto text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_conv record; v_wa record; v_id uuid; v_cuenta uuid; v_tel text; v_servidor boolean := coalesce(auth.role(), '') = 'service_role';
begin
  if p_canal is distinct from 'whatsapp' then
    raise exception 'El canal «%» aún no sabe mandar mensajes desde el CRM (de momento, solo WhatsApp).', coalesce(p_canal, '') using errcode = '22023';
  end if;
  if p_plantilla is null and nullif(btrim(coalesce(p_texto, '')), '') is null then
    raise exception 'Falta el mensaje: un texto o una plantilla.' using errcode = '22023';
  end if;
  if p_plantilla is not null and nullif(btrim(coalesce(p_plantilla->>'nombre', '')), '') is null then
    raise exception 'La plantilla no dice su nombre.' using errcode = '22023';
  end if;
  select * into v_conv from public.conta_crm_canal_conversacion
   where registro_id = p_registro and canal = p_canal
   order by greatest(coalesce(ultima_entrada_at, '-infinity'), coalesce(ultima_salida_at, '-infinity')) desc limit 1;
  -- Sin conversación todavía: el teléfono de la ficha (conta_crm_registro.telefono del núcleo, en E.164), si lo tiene.
  if v_conv.id is null and to_regclass('public.conta_crm_registro') is not null then
    execute 'select account_id, regexp_replace(coalesce(telefono, ''''), ''\D'', '''', ''g'') from public.conta_crm_registro where id = $1'
      into v_cuenta, v_tel using p_registro;
    if v_cuenta is not null and length(coalesce(v_tel, '')) between 8 and 15 then
      if not (v_servidor or public.belongs_to_account(v_cuenta)) then raise exception 'Esa ficha no es de tu cuenta.' using errcode = '42501'; end if;
      insert into public.conta_crm_canal_conversacion as c (account_id, canal, contacto, registro_id, estado)
      values (v_cuenta, 'whatsapp', v_tel, p_registro, 'contestada')
      on conflict (account_id, canal, contacto) do update set registro_id = coalesce(c.registro_id, excluded.registro_id)
      returning * into v_conv;
    end if;
  end if;
  if v_conv.id is null then
    raise exception 'Esa ficha no tiene teléfono ni conversación de WhatsApp: no sabemos a qué número escribir.' using errcode = 'P0002';
  end if;
  if not (v_servidor or public.belongs_to_account(v_conv.account_id)) then
    raise exception 'Esa ficha no es de tu cuenta.' using errcode = '42501';
  end if;
  select * into v_wa from public.conta_crm_canal_wa where account_id = v_conv.account_id and estado <> 'apagado' order by estado = 'conectado' desc, creado_at limit 1;
  if v_wa.id is null then raise exception 'Tu cuenta no tiene WhatsApp conectado.' using errcode = 'P0002'; end if;
  if p_plantilla is null and (v_conv.ultima_entrada_at is null or v_conv.ultima_entrada_at < now() - interval '24 hours') then
    raise exception 'Han pasado más de 24 horas desde el último mensaje del cliente: WhatsApp solo deja mandar una plantilla aprobada.' using errcode = '22023';
  end if;
  insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, tipo, texto, plantilla, estado, proximo_intento_at, creado_por, origen)
  values (v_conv.account_id, v_conv.id, 'salida', case when p_plantilla is null then 'texto' else 'plantilla' end,
          nullif(btrim(coalesce(p_texto, '')), ''), p_plantilla, 'pendiente', now(), auth.uid(), case when v_servidor then 'automatizacion' else 'persona' end)
  returning id into v_id;
  perform public._conta_crm_canal_despertar('conta-crm-wa-enviar');
  return v_id;
end $$;
comment on function public.conta_crm_mandar_mensaje(uuid, text, jsonb, text) is
  'CW1 · Mandar un mensaje a una ficha del CRM por su conversación de ese canal (de momento, WhatsApp). Lo deja en la cola y despierta al envío; contesta con el id del mensaje o con un error en palabras.';

create or replace function public.conta_crm_canal_wa_por_enviar(p_limite int default 20)
returns table (mensaje_id uuid, cuenta uuid, canal_id uuid, phone_number_id text, para text, texto text, plantilla jsonb, ultima_entrada_at timestamptz, intentos int)
language plpgsql security definer set search_path = public as $$
begin
  return query
  with cogidos as (
    select m.id from public.conta_crm_canal_mensaje m
     where m.direccion = 'salida' and m.estado in ('pendiente', 'enviando') and coalesce(m.proximo_intento_at, m.momento_at) <= now()
     order by m.momento_at
     for update skip locked
     limit greatest(1, least(p_limite, 100))
  ), marcados as (
    update public.conta_crm_canal_mensaje m set estado = 'enviando', proximo_intento_at = now() + interval '5 minutes'
      from cogidos where m.id = cogidos.id
    returning m.id, m.account_id, m.conversacion_id, m.texto, m.plantilla, m.intentos
  )
  select mk.id, mk.account_id, w.id, w.phone_number_id, c.contacto, mk.texto, mk.plantilla, c.ultima_entrada_at, mk.intentos
    from marcados mk
    join public.conta_crm_canal_conversacion c on c.id = mk.conversacion_id
    left join lateral (select * from public.conta_crm_canal_wa w where w.account_id = mk.account_id and w.estado <> 'apagado'
                        order by w.estado = 'conectado' desc, w.creado_at limit 1) w on true;
end $$;

create or replace function public.conta_crm_canal_repasar()
returns void language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.conta_crm_canal_entrada
              where (estado = 'pendiente' and recibido_at < now() - interval '30 seconds')
                 or (estado = 'fallo' and proximo_intento_at <= now())
                 or (estado = 'trabajando' and coalesce(proximo_intento_at, recibido_at) < now() - interval '10 minutes')) then
    perform public._conta_crm_canal_despertar('conta-crm-wa-webhook');
  end if;
  if exists (select 1 from public.conta_crm_canal_mensaje
              where direccion = 'salida' and estado in ('pendiente', 'enviando') and coalesce(proximo_intento_at, momento_at) <= now()) then
    perform public._conta_crm_canal_despertar('conta-crm-wa-enviar');
  end if;
end $$;
