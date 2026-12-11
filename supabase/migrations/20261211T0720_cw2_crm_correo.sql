-- cambia: public.conta_crm_mandar_mensaje · prueba: supabase/staging/sql/20261211_cw2_crm_correo_prueba.sql
-- cambia: public.conta_crm_canal_wa_por_enviar · prueba: supabase/staging/sql/20261211_cw2_crm_correo_prueba.sql
-- cambia: public.conta_crm_canal_repasar · prueba: supabase/staging/sql/20261211_cw2_crm_correo_prueba.sql
--
-- CW2 · CRM · El correo de cada persona (Gmail) y el aviso de conversación sin contestar. Encargo 2 del proyecto
-- «CRM y Renta» (/mnt/project-files/crm_motor/encargo_2_whatsapp_correo.md), segundo paso. Sigue a la CW1
-- (20261210T1830_cw1_crm_whatsapp): misma bandeja, mismos mensajes, canal 'correo'.
--
--   · conta_crm_canal_buzon: el Gmail de cada persona de la cuenta (uno por persona), conectado con su permiso de leer
--     y enviar. El permiso que dura, en el Vault (crm_correo:<buzón>:renovacion); solo lo lee el servidor.
--   · Lo que entra y sale de ese Gmail con un contacto que YA tiene ficha se guarda en la bandeja (una conversación
--     por correo de contacto) y en el historial de la ficha (correo_entrada / correo_salida). El resto del buzón no
--     entra en Sumied. El mismo correo en dos buzones del despacho se guarda una vez (su Message-ID).
--   · conta_crm_mandar_mensaje(ficha, 'correo', {"asunto": …}, texto): sale desde el Gmail de quien lo escribe (o, si
--     lo manda una automatización, del responsable), en el hilo de lo último que se habló.
--   · El aviso: una conversación sin contestar más de 2 horas crea la tarea «Contestar a …» para su responsable (una
--     vez por racha); al contestarse, la tarea se da por hecha sola.
--
-- Cambia en caliente, sin tocar su firma:
--   · conta_crm_mandar_mensaje: el canal 'correo' (WhatsApp, igual que antes).
--   · conta_crm_canal_wa_por_enviar: solo coge mensajes de conversaciones de WhatsApp (antes cogía cualquier salida:
--     con el correo, un correo pendiente habría ido por WhatsApp).
--   · conta_crm_canal_repasar: despierta también al correo y lanza el aviso.

-- 1 · El Gmail de cada persona.
create table if not exists public.conta_crm_canal_buzon (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  correo text,
  estado text not null default 'sin_conectar' check (estado in ('sin_conectar', 'conectada', 'reconectar')),
  motivo text,
  -- La huella del «state» de la autorización en marcha (vale 20 minutos) y a qué pantalla se vuelve.
  estado_oauth_huella text,
  estado_oauth_at timestamptz,
  vuelta text,
  -- Por dónde va la lectura (el historyId de Gmail). Null: la primera vez (se traen los últimos 30 días).
  history_id text,
  sincro_at timestamptz,
  sincro_error text,
  conectado_at timestamptz,
  creado_at timestamptz not null default now(),
  unique (account_id, user_id)
);
comment on table public.conta_crm_canal_buzon is
  'CW2 · El Gmail de cada persona conectado al CRM (leer y enviar). El permiso, en el Vault (crm_correo:<id>:renovacion).';
create unique index if not exists conta_crm_canal_buzon_huella on public.conta_crm_canal_buzon (estado_oauth_huella) where estado_oauth_huella is not null;
alter table public.conta_crm_canal_buzon enable row level security;
revoke all on public.conta_crm_canal_buzon from anon, authenticated;
grant select (id, account_id, user_id, correo, estado, motivo, sincro_at, sincro_error, conectado_at) on public.conta_crm_canal_buzon to authenticated;
grant all on public.conta_crm_canal_buzon to service_role;
drop policy if exists conta_crm_canal_buzon_leer on public.conta_crm_canal_buzon;
create policy conta_crm_canal_buzon_leer on public.conta_crm_canal_buzon for select to authenticated using (public.belongs_to_account(account_id));

-- 2 · Lo que el correo necesita en mensajes y conversaciones (columnas nuevas que admiten nulos).
alter table public.conta_crm_canal_mensaje add column if not exists asunto text;
alter table public.conta_crm_canal_mensaje add column if not exists buzon_id uuid references public.conta_crm_canal_buzon(id) on delete set null;
-- El hilo de Gmail (de ese buzón) y lo que hace falta para contestar en él.
alter table public.conta_crm_canal_mensaje add column if not exists hilo text;
alter table public.conta_crm_canal_mensaje add column if not exists en_respuesta_a text;
alter table public.conta_crm_canal_mensaje add column if not exists referencias text;
alter table public.conta_crm_canal_conversacion add column if not exists aviso_tarea_id uuid;

-- 3 · El permiso de Google en el Vault (solo el servidor).
create or replace function public.conta_crm_canal_buzon_secreto(p_buzon uuid)
returns text language plpgsql stable security definer set search_path = public, vault as $$
declare v text;
begin
  select decrypted_secret into v from vault.decrypted_secrets where name = 'crm_correo:' || p_buzon::text || ':renovacion';
  return v;
end $$;

create or replace function public.conta_crm_canal_buzon_conectado(p_buzon uuid, p_correo text, p_renovacion text)
returns void language plpgsql security definer set search_path = public, vault as $$
declare v_nombre text := 'crm_correo:' || p_buzon::text || ':renovacion'; v_id uuid;
begin
  if nullif(btrim(coalesce(p_renovacion, '')), '') is null then raise exception 'Falta el permiso de Google.' using errcode = '22023'; end if;
  select id into v_id from vault.secrets where name = v_nombre;
  if v_id is null then perform vault.create_secret(p_renovacion, v_nombre, 'CW2 · Gmail de una persona en el CRM');
  else perform vault.update_secret(v_id, p_renovacion, v_nombre, 'CW2 · Gmail de una persona en el CRM'); end if;
  update public.conta_crm_canal_buzon
     set estado = 'conectada', correo = lower(btrim(p_correo)), motivo = null, estado_oauth_huella = null, estado_oauth_at = null,
         history_id = case when lower(btrim(p_correo)) is distinct from correo then null else history_id end,
         sincro_error = null, conectado_at = now()
   where id = p_buzon;
end $$;

create or replace function public.conta_crm_canal_buzon_quitar(p_buzon uuid, p_estado text, p_motivo text default null)
returns void language plpgsql security definer set search_path = public, vault as $$
begin
  if p_estado not in ('sin_conectar', 'reconectar') then raise exception 'Estado que no vale: %.', p_estado using errcode = '22023'; end if;
  delete from vault.secrets where name = 'crm_correo:' || p_buzon::text || ':renovacion';
  update public.conta_crm_canal_buzon set estado = p_estado, motivo = left(p_motivo, 500), estado_oauth_huella = null, estado_oauth_at = null
   where id = p_buzon;
end $$;
revoke all on function public.conta_crm_canal_buzon_secreto(uuid), public.conta_crm_canal_buzon_conectado(uuid, text, text),
  public.conta_crm_canal_buzon_quitar(uuid, text, text) from public, anon, authenticated;
grant execute on function public.conta_crm_canal_buzon_secreto(uuid), public.conta_crm_canal_buzon_conectado(uuid, text, text),
  public.conta_crm_canal_buzon_quitar(uuid, text, text) to service_role;

-- 4 · Apuntar lo leído de un buzón (lo llama conta-crm-correo-gmail).
--   p_mensajes: [{id, gmail_id, hilo, direccion, de, para[], asunto, texto, ts, contactos[], referencias}]
-- Solo entra lo que es de un contacto con ficha viva en la cuenta. Devuelve { apuntados, repetidos, sin_ficha }.
create or replace function public.conta_crm_canal_correo_apuntar(p_buzon uuid, p_mensajes jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  b record; m jsonb; c text; v_registro uuid; v_contacto text; v_conv record; v_id uuid; v_ts timestamptz; v_salida boolean;
  v_ap int := 0; v_rep int := 0; v_sin int := 0;
begin
  select * into b from public.conta_crm_canal_buzon where id = p_buzon;
  if b.id is null or b.estado <> 'conectada' then return jsonb_build_object('apuntados', 0, 'repetidos', 0, 'sin_ficha', 0); end if;
  for m in select * from jsonb_array_elements(coalesce(p_mensajes, '[]'::jsonb)) loop
    v_registro := null; v_contacto := null;
    for c in select lower(btrim(x)) from jsonb_array_elements_text(coalesce(m->'contactos', '[]'::jsonb)) x loop
      v_registro := public.conta_crm_buscar_registro_por_contacto(b.account_id, null, c);
      if v_registro is not null then v_contacto := c; exit; end if;
    end loop;
    if v_registro is null then v_sin := v_sin + 1; continue; end if;
    v_ts := coalesce((m->>'ts')::timestamptz, now());
    v_salida := m->>'direccion' = 'salida';
    insert into public.conta_crm_canal_conversacion as cv (account_id, canal, contacto, registro_id, responsable, estado)
    values (b.account_id, 'correo', v_contacto, v_registro, b.user_id, case when v_salida then 'contestada' else 'sin_contestar' end)
    on conflict (account_id, canal, contacto) do update
      set registro_id = coalesce(cv.registro_id, excluded.registro_id), responsable = coalesce(cv.responsable, excluded.responsable)
    returning * into v_conv;
    insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, proveedor_id, tipo, texto, asunto, buzon_id, hilo,
                                               referencias, estado, momento_at, enviado_at, origen)
    values (b.account_id, v_conv.id, case when v_salida then 'salida' else 'entrada' end, m->>'id', 'correo',
            left(m->>'texto', 2000), left(m->>'asunto', 500), b.id, m->>'hilo', left(m->>'referencias', 2000),
            case when v_salida then 'enviado' else 'recibido' end, v_ts, case when v_salida then v_ts end, 'correo')
    on conflict (proveedor_id) where proveedor_id is not null do nothing
    returning id into v_id;
    if v_id is null then v_rep := v_rep + 1; continue; end if;
    v_ap := v_ap + 1;
    if v_salida then
      update public.conta_crm_canal_conversacion
         set ultima_salida_at = greatest(coalesce(ultima_salida_at, v_ts), v_ts),
             estado = case when estado = 'cerrada' then estado
                           when ultima_entrada_at is null or v_ts >= ultima_entrada_at then 'contestada' else estado end
       where id = v_conv.id;
    else
      update public.conta_crm_canal_conversacion
         set ultima_entrada_at = greatest(coalesce(ultima_entrada_at, v_ts), v_ts),
             estado = case when ultima_salida_at is null or v_ts > ultima_salida_at then 'sin_contestar' else estado end,
             avisada_at = case when ultima_salida_at is null or v_ts > ultima_salida_at then
                                 case when estado = 'sin_contestar' then avisada_at end
                               else avisada_at end
       where id = v_conv.id;
    end if;
    perform public._conta_crm_canal_actividad(b.account_id, v_registro, case when v_salida then 'correo_salida' else 'correo_entrada' end,
      jsonb_build_object('conversacion', v_conv.id, 'mensaje', v_id, 'asunto', left(m->>'asunto', 500), 'texto', left(m->>'texto', 500),
                         'de', m->>'de', 'buzon', b.correo), 'correo');
  end loop;
  return jsonb_build_object('apuntados', v_ap, 'repetidos', v_rep, 'sin_ficha', v_sin);
end $$;
revoke all on function public.conta_crm_canal_correo_apuntar(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.conta_crm_canal_correo_apuntar(uuid, jsonb) to service_role;

-- 5 · Mandar un correo a una ficha (lo usa conta_crm_mandar_mensaje con el canal 'correo').
create or replace function public._conta_crm_mandar_correo(p_registro uuid, p_asunto text, p_texto text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_servidor boolean := coalesce(auth.role(), '') = 'service_role';
  r record; v_correo text; v_conv record; v_buzon record; v_ultimo record; v_id uuid;
begin
  if nullif(btrim(coalesce(p_texto, '')), '') is null then raise exception 'Falta el texto del correo.' using errcode = '22023'; end if;
  select g.id, g.account_id, g.responsable_id, g.correo into r from public.conta_crm_registro g where g.id = p_registro;
  if r.id is null then raise exception 'Esa ficha no existe.' using errcode = 'P0002'; end if;
  if not (v_servidor or public.belongs_to_account(r.account_id)) then raise exception 'Esa ficha no es de tu cuenta.' using errcode = '42501'; end if;
  select * into v_conv from public.conta_crm_canal_conversacion
   where registro_id = p_registro and canal = 'correo'
   order by greatest(coalesce(ultima_entrada_at, '-infinity'), coalesce(ultima_salida_at, '-infinity')) desc limit 1;
  v_correo := coalesce(v_conv.contacto, lower(btrim(r.correo)));
  if v_correo is null or v_correo !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Esa ficha no tiene correo: no sabemos a quién escribir.' using errcode = 'P0002';
  end if;
  -- Desde qué Gmail: el de quien escribe; si lo manda el servidor, el del responsable de la conversación o de la ficha.
  select * into v_buzon from public.conta_crm_canal_buzon bz
   where bz.account_id = r.account_id and bz.estado = 'conectada'
     and bz.user_id = case when v_servidor then coalesce(v_conv.responsable, r.responsable_id) else auth.uid() end;
  if v_buzon.id is null then
    raise exception '%', case when v_servidor then 'El responsable de esta ficha no tiene su correo conectado al CRM.'
                              else 'Conecta primero tu correo al CRM (tu Gmail del despacho).' end using errcode = 'P0002';
  end if;
  if v_conv.id is null then
    insert into public.conta_crm_canal_conversacion as cv (account_id, canal, contacto, registro_id, responsable, estado)
    values (r.account_id, 'correo', v_correo, p_registro, v_buzon.user_id, 'contestada')
    on conflict (account_id, canal, contacto) do update set registro_id = coalesce(cv.registro_id, excluded.registro_id)
    returning * into v_conv;
  end if;
  -- Lo último que se habló, para seguir en su hilo.
  select m.proveedor_id, m.asunto, m.referencias, m.hilo, m.buzon_id into v_ultimo from public.conta_crm_canal_mensaje m
   where m.conversacion_id = v_conv.id and m.proveedor_id is not null order by m.momento_at desc limit 1;
  insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, tipo, texto, asunto, buzon_id, hilo, en_respuesta_a,
                                             referencias, estado, proximo_intento_at, creado_por, origen)
  values (r.account_id, v_conv.id, 'salida', 'correo', btrim(p_texto),
          left(coalesce(nullif(btrim(coalesce(p_asunto, '')), ''),
                        case when v_ultimo.asunto is null then null
                             when v_ultimo.asunto ~* '^(re|rv|fw|fwd):' then v_ultimo.asunto else 'Re: ' || v_ultimo.asunto end,
                        '(sin asunto)'), 500),
          v_buzon.id, case when v_ultimo.buzon_id = v_buzon.id then v_ultimo.hilo end,
          case when nullif(btrim(coalesce(p_asunto, '')), '') is null then v_ultimo.proveedor_id end,
          case when nullif(btrim(coalesce(p_asunto, '')), '') is null then v_ultimo.referencias end,
          'pendiente', now(), auth.uid(), case when v_servidor then 'automatizacion' else 'persona' end)
  returning id into v_id;
  perform public._conta_crm_canal_despertar('conta-crm-correo-gmail');
  return v_id;
end $$;
revoke all on function public._conta_crm_mandar_correo(uuid, text, text) from public, anon, authenticated;

-- La de antes, al respaldo (la vuelta atrás la restaura de ahí).
select public._respaldar_funcion('public.conta_crm_mandar_mensaje(uuid,text,jsonb,text)', '20261211T0720_cw2_crm_correo');

-- 6 · conta_crm_mandar_mensaje: el canal 'correo' (lo de WhatsApp no cambia).
create or replace function public.conta_crm_mandar_mensaje(p_registro uuid, p_canal text, p_plantilla jsonb default null, p_texto text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_conv record; v_wa record; v_id uuid; v_cuenta uuid; v_tel text; v_servidor boolean := coalesce(auth.role(), '') = 'service_role';
begin
  if p_canal = 'correo' then
    return public._conta_crm_mandar_correo(p_registro, p_plantilla->>'asunto', p_texto);
  end if;
  if p_canal is distinct from 'whatsapp' then
    raise exception 'El canal «%» no sabe mandar mensajes desde el CRM (whatsapp o correo).', coalesce(p_canal, '') using errcode = '22023';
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
  'CW1/CW2 · Mandar un mensaje a una ficha del CRM por WhatsApp o por correo (p_plantilla {"asunto"} y p_texto; sale del Gmail de quien escribe, en el hilo de lo último). Lo deja en la cola y despierta al envío; contesta con el id del mensaje o con un error en palabras.';

-- La de antes, al respaldo (la vuelta atrás la restaura de ahí).
select public._respaldar_funcion('public.conta_crm_canal_wa_por_enviar(int)', '20261211T0720_cw2_crm_correo');

-- 7 · WhatsApp coge solo lo de WhatsApp.
create or replace function public.conta_crm_canal_wa_por_enviar(p_limite int default 20)
returns table (mensaje_id uuid, cuenta uuid, canal_id uuid, phone_number_id text, para text, texto text, plantilla jsonb, ultima_entrada_at timestamptz, intentos int)
language plpgsql security definer set search_path = public as $$
begin
  return query
  with cogidos as (
    select m.id from public.conta_crm_canal_mensaje m
      join public.conta_crm_canal_conversacion c0 on c0.id = m.conversacion_id and c0.canal = 'whatsapp'
     where m.direccion = 'salida' and m.estado in ('pendiente', 'enviando') and coalesce(m.proximo_intento_at, m.momento_at) <= now()
     order by m.momento_at
     for update of m skip locked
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

-- 8 · La cola del correo.
create or replace function public.conta_crm_canal_correo_por_enviar(p_limite int default 20)
returns table (mensaje_id uuid, cuenta uuid, buzon_id uuid, desde text, para text, asunto text, texto text, hilo text,
               en_respuesta_a text, referencias text, intentos int)
language plpgsql security definer set search_path = public as $$
begin
  return query
  with cogidos as (
    select m.id from public.conta_crm_canal_mensaje m
      join public.conta_crm_canal_conversacion c0 on c0.id = m.conversacion_id and c0.canal = 'correo'
     where m.direccion = 'salida' and m.estado in ('pendiente', 'enviando') and coalesce(m.proximo_intento_at, m.momento_at) <= now()
     order by m.momento_at
     for update of m skip locked
     limit greatest(1, least(p_limite, 100))
  ), marcados as (
    update public.conta_crm_canal_mensaje m set estado = 'enviando', proximo_intento_at = now() + interval '5 minutes'
      from cogidos where m.id = cogidos.id
    returning m.id, m.account_id, m.conversacion_id, m.buzon_id, m.asunto, m.texto, m.hilo, m.en_respuesta_a, m.referencias, m.intentos
  )
  select mk.id, mk.account_id, mk.buzon_id, bz.correo, c.contacto, mk.asunto, mk.texto, mk.hilo, mk.en_respuesta_a, mk.referencias, mk.intentos
    from marcados mk
    join public.conta_crm_canal_conversacion c on c.id = mk.conversacion_id
    left join public.conta_crm_canal_buzon bz on bz.id = mk.buzon_id and bz.estado = 'conectada';
end $$;

create or replace function public.conta_crm_canal_correo_resultado(p_mensaje uuid, p_id text, p_hilo text default null, p_error text default null,
                                                                  p_repetir_at timestamptz default null)
returns void language plpgsql security definer set search_path = public as $$
declare v record;
begin
  if p_id is not null then
    update public.conta_crm_canal_mensaje set estado = case when estado in ('pendiente', 'enviando') then 'enviado' else estado end,
           proveedor_id = p_id, hilo = coalesce(p_hilo, hilo), enviado_at = coalesce(enviado_at, now()), momento_at = now(),
           intentos = intentos + 1, proximo_intento_at = null, error = null
     where id = p_mensaje returning * into v;
    if v.id is null then return; end if;
    update public.conta_crm_canal_conversacion set ultima_salida_at = now(),
           estado = case when estado = 'cerrada' then estado else 'contestada' end
     where id = v.conversacion_id;
    perform public._conta_crm_canal_actividad(v.account_id, (select registro_id from public.conta_crm_canal_conversacion where id = v.conversacion_id),
      'correo_salida', jsonb_build_object('conversacion', v.conversacion_id, 'mensaje', v.id, 'asunto', v.asunto, 'texto', left(v.texto, 500)),
      coalesce(v.origen, 'correo'));
  else
    update public.conta_crm_canal_mensaje set intentos = intentos + 1, error = left(coalesce(p_error, 'No se ha podido enviar.'), 500),
           estado = case when p_repetir_at is null then 'fallido' else 'pendiente' end, proximo_intento_at = p_repetir_at
     where id = p_mensaje;
  end if;
end $$;
revoke all on function public.conta_crm_canal_correo_por_enviar(int), public.conta_crm_canal_correo_resultado(uuid, text, text, text, timestamptz)
  from public, anon, authenticated;
grant execute on function public.conta_crm_canal_correo_por_enviar(int), public.conta_crm_canal_correo_resultado(uuid, text, text, text, timestamptz)
  to service_role;

-- 9 · El aviso de conversación sin contestar: la tarea «Contestar a …» para su responsable, una vez por racha; y las
-- de las conversaciones ya contestadas o cerradas, hechas. Devuelve cuántas tareas ha creado.
create or replace function public.conta_crm_canal_avisar(p_plazo interval default interval '2 hours')
returns int language plpgsql security definer set search_path = public as $$
declare c record; v_tarea uuid; n int := 0;
begin
  update public.conta_crm_tarea t set hecha_at = now()
    from public.conta_crm_canal_conversacion cv
   where cv.aviso_tarea_id = t.id and cv.estado <> 'sin_contestar' and t.hecha_at is null;
  update public.conta_crm_canal_conversacion set aviso_tarea_id = null where aviso_tarea_id is not null and estado <> 'sin_contestar';
  for c in
    select cv.id, cv.account_id, cv.canal, cv.contacto, cv.nombre, cv.registro_id, coalesce(cv.responsable, g.responsable_id) responsable
      from public.conta_crm_canal_conversacion cv
      join public.conta_crm_registro g on g.id = cv.registro_id and g.archivado_at is null
     where cv.estado = 'sin_contestar' and cv.avisada_at is null and cv.ultima_entrada_at < now() - p_plazo
       -- Lo de hace más de 3 días (lo que trae la primera lectura de un buzón) está en la bandeja, pero no se avisa.
       and cv.ultima_entrada_at > now() - interval '3 days'
     order by cv.ultima_entrada_at
     limit 500
     for update of cv skip locked
  loop
    insert into public.conta_crm_tarea (account_id, registro_id, titulo, detalle, vence_at, responsable_id)
    values (c.account_id, c.registro_id,
            left('Contestar a ' || coalesce(nullif(btrim(c.nombre), ''), c.contacto) || case when c.canal = 'whatsapp' then ' (WhatsApp)' else ' (correo)' end, 200),
            'Lleva más de ' || extract(epoch from p_plazo)::int / 3600 || ' h sin contestar en la bandeja del CRM.', now(), c.responsable)
    returning id into v_tarea;
    update public.conta_crm_canal_conversacion set avisada_at = now(), aviso_tarea_id = v_tarea where id = c.id;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.conta_crm_canal_avisar(interval) from public, anon, authenticated;
grant execute on function public.conta_crm_canal_avisar(interval) to service_role;

-- La de antes, al respaldo (la vuelta atrás la restaura de ahí).
select public._respaldar_funcion('public.conta_crm_canal_repasar()', '20261211T0720_cw2_crm_correo');

-- 10 · El repaso de cada minuto: WhatsApp (solo lo suyo), el correo (lo que espera y cada buzón cada 3 minutos) y el
-- aviso. Despierta solo si hay algo que toca.
create or replace function public.conta_crm_canal_repasar()
returns void language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.conta_crm_canal_entrada
              where (estado = 'pendiente' and recibido_at < now() - interval '30 seconds')
                 or (estado = 'fallo' and proximo_intento_at <= now())
                 or (estado = 'trabajando' and coalesce(proximo_intento_at, recibido_at) < now() - interval '10 minutes')) then
    perform public._conta_crm_canal_despertar('conta-crm-wa-webhook');
  end if;
  if exists (select 1 from public.conta_crm_canal_mensaje m join public.conta_crm_canal_conversacion c on c.id = m.conversacion_id and c.canal = 'whatsapp'
              where m.direccion = 'salida' and m.estado in ('pendiente', 'enviando') and coalesce(m.proximo_intento_at, m.momento_at) <= now()) then
    perform public._conta_crm_canal_despertar('conta-crm-wa-enviar');
  end if;
  if exists (select 1 from public.conta_crm_canal_buzon where estado = 'conectada' and coalesce(sincro_at, '-infinity') < now() - interval '3 minutes')
     or exists (select 1 from public.conta_crm_canal_mensaje m join public.conta_crm_canal_conversacion c on c.id = m.conversacion_id and c.canal = 'correo'
                 where m.direccion = 'salida' and m.estado in ('pendiente', 'enviando') and coalesce(m.proximo_intento_at, m.momento_at) <= now()) then
    perform public._conta_crm_canal_despertar('conta-crm-correo-gmail');
  end if;
  begin
    perform public.conta_crm_canal_avisar();
  exception when others then
    raise log 'CW2 · el aviso de conversaciones sin contestar ha fallado: %', sqlerrm;
  end;
end $$;
