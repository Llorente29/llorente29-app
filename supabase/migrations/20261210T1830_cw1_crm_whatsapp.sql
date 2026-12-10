-- 20261210T1830_cw1_crm_whatsapp.sql
--
-- CW1 · CRM · El canal de WhatsApp (Cloud API de Meta) y la bandeja compartida mínima. Encargo 2 del proyecto
-- «CRM y Renta» (/mnt/project-files/crm_motor/encargo_2_whatsapp_correo.md), primer paso.
--
-- SOLO AÑADE: cuatro tablas nuevas (conta_crm_canal_*), sus funciones y el repaso de cada minuto. No toca nada de lo
-- que existe; nada en el camino del pedido.
--
--   · conta_crm_canal_wa: el número de WhatsApp de cada cuenta (el de prueba de Meta o el suyo). Su permiso de Meta
--     (el token) irá en el Vault (crm_wa:<canal>:token), nunca aquí; el número de prueba usa CRM_WA_TOKEN.
--   · conta_crm_canal_entrada: la cola de lo que manda Meta, tal cual, con la firma ya comprobada. Se guarda y se
--     contesta 200 enseguida; se trabaja después. Lo que falla se repite: cero mensajes perdidos.
--   · conta_crm_canal_conversacion: la bandeja. Una por cuenta, canal y contacto, con responsable y estado
--     (sin_contestar, contestada, cerrada). Preparada también para el correo (canal 'correo').
--   · conta_crm_canal_mensaje: cada mensaje que entra o sale, con su estado (enviado, entregado, leído, fallido) y,
--     los que salen, sus intentos.
--
-- El contrato con el núcleo del CRM (lo crea el hilo «núcleo, permisos y automatizaciones»):
--   conta_crm_buscar_registro_por_contacto(uuid, text, text) → uuid y
--   conta_crm_registrar_actividad(uuid, uuid, text, jsonb, text) → uuid.
-- Se llaman SOLO si existen (to_regprocedure): hasta que el núcleo esté en main, la conversación queda sin ficha y
-- sin actividad, pero el mensaje no se pierde; al llegar, las nuevas se enlazan solas.
--
-- conta_crm_mandar_mensaje(p_registro, p_canal, p_plantilla, p_texto) es lo que usará la acción «mandar mensaje» de
-- las automatizaciones (y la ficha): deja el mensaje en la cola y despierta a conta-crm-wa-enviar.

-- 1 · El número de WhatsApp de cada cuenta.
create table if not exists public.conta_crm_canal_wa (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  phone_number_id text not null unique,
  waba_id text,
  numero_visible text,
  estado text not null default 'prueba' check (estado in ('prueba', 'conectado', 'apagado')),
  creado_at timestamptz not null default now(),
  cambiado_at timestamptz not null default now()
);
comment on table public.conta_crm_canal_wa is
  'CW1 · El número de WhatsApp (Cloud API de Meta) de cada cuenta del CRM. El token de Meta está en el Vault (crm_wa:<id>:token), nunca aquí. «prueba» = el número de prueba de Meta.';
create index if not exists conta_crm_canal_wa_cuenta on public.conta_crm_canal_wa (account_id);
alter table public.conta_crm_canal_wa enable row level security;
revoke all on public.conta_crm_canal_wa from anon, authenticated;
grant select on public.conta_crm_canal_wa to authenticated;
grant all on public.conta_crm_canal_wa to service_role;
drop policy if exists conta_crm_canal_wa_leer on public.conta_crm_canal_wa;
create policy conta_crm_canal_wa_leer on public.conta_crm_canal_wa for select to authenticated using (public.belongs_to_account(account_id));

-- 2 · La cola de lo que entra.
create table if not exists public.conta_crm_canal_entrada (
  id uuid primary key default gen_random_uuid(),
  canal text not null default 'whatsapp' check (canal in ('whatsapp', 'correo')),
  cuerpo jsonb not null,
  recibido_at timestamptz not null default now(),
  estado text not null default 'pendiente' check (estado in ('pendiente', 'trabajando', 'hecho', 'fallo', 'ignorado')),
  intentos int not null default 0,
  proximo_intento_at timestamptz,
  hecho_at timestamptz,
  error text
);
comment on table public.conta_crm_canal_entrada is
  'CW1 · La cola de avisos de Meta (y luego de Gmail), tal cual llegaron y con la firma ya comprobada. Solo la escribe el servidor.';
create index if not exists conta_crm_canal_entrada_por_hacer on public.conta_crm_canal_entrada (estado, proximo_intento_at) where estado in ('pendiente', 'trabajando', 'fallo');
alter table public.conta_crm_canal_entrada enable row level security;
revoke all on public.conta_crm_canal_entrada from anon, authenticated;
grant all on public.conta_crm_canal_entrada to service_role;

-- 3 · La bandeja: una conversación por cuenta, canal y contacto.
create table if not exists public.conta_crm_canal_conversacion (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  canal text not null check (canal in ('whatsapp', 'correo')),
  contacto text not null,
  nombre text,
  registro_id uuid,
  responsable uuid references auth.users(id) on delete set null,
  estado text not null default 'sin_contestar' check (estado in ('sin_contestar', 'contestada', 'cerrada')),
  ultima_entrada_at timestamptz,
  ultima_salida_at timestamptz,
  avisada_at timestamptz,
  creado_at timestamptz not null default now(),
  unique (account_id, canal, contacto)
);
comment on table public.conta_crm_canal_conversacion is
  'CW1 · La bandeja compartida: una conversación por cuenta, canal y contacto (teléfono como lo escribe Meta, o correo en minúsculas), con su ficha del CRM, responsable y estado.';
create index if not exists conta_crm_canal_conversacion_bandeja on public.conta_crm_canal_conversacion (account_id, estado, ultima_entrada_at desc);
create index if not exists conta_crm_canal_conversacion_registro on public.conta_crm_canal_conversacion (registro_id) where registro_id is not null;
alter table public.conta_crm_canal_conversacion enable row level security;
revoke all on public.conta_crm_canal_conversacion from anon, authenticated;
grant select on public.conta_crm_canal_conversacion to authenticated;
grant all on public.conta_crm_canal_conversacion to service_role;
drop policy if exists conta_crm_canal_conversacion_leer on public.conta_crm_canal_conversacion;
create policy conta_crm_canal_conversacion_leer on public.conta_crm_canal_conversacion for select to authenticated using (public.belongs_to_account(account_id));

-- 4 · Los mensajes.
create table if not exists public.conta_crm_canal_mensaje (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  conversacion_id uuid not null references public.conta_crm_canal_conversacion(id) on delete cascade,
  direccion text not null check (direccion in ('entrada', 'salida')),
  proveedor_id text,
  tipo text not null default 'texto',
  texto text,
  plantilla jsonb,
  estado text not null check (estado in ('recibido', 'pendiente', 'enviando', 'enviado', 'entregado', 'leido', 'fallido')),
  intentos int not null default 0,
  proximo_intento_at timestamptz,
  error text,
  creado_por uuid,
  origen text,
  momento_at timestamptz not null default now(),
  enviado_at timestamptz,
  entregado_at timestamptz,
  leido_at timestamptz
);
comment on table public.conta_crm_canal_mensaje is
  'CW1 · Cada mensaje del CRM que entra o sale por un canal. proveedor_id = el wamid de Meta (o el id de Gmail): único, para que un aviso repetido no duplique nada.';
create unique index if not exists conta_crm_canal_mensaje_proveedor on public.conta_crm_canal_mensaje (proveedor_id) where proveedor_id is not null;
create index if not exists conta_crm_canal_mensaje_conversacion on public.conta_crm_canal_mensaje (conversacion_id, momento_at);
create index if not exists conta_crm_canal_mensaje_por_enviar on public.conta_crm_canal_mensaje (proximo_intento_at) where estado in ('pendiente', 'enviando');
alter table public.conta_crm_canal_mensaje enable row level security;
revoke all on public.conta_crm_canal_mensaje from anon, authenticated;
grant select on public.conta_crm_canal_mensaje to authenticated;
grant all on public.conta_crm_canal_mensaje to service_role;
drop policy if exists conta_crm_canal_mensaje_leer on public.conta_crm_canal_mensaje;
create policy conta_crm_canal_mensaje_leer on public.conta_crm_canal_mensaje for select to authenticated using (public.belongs_to_account(account_id));

-- 5 · El token de Meta de un número, en el Vault (solo el servidor).
create or replace function public.conta_crm_canal_wa_token(p_canal uuid)
returns text language plpgsql stable security definer set search_path = public, vault as $$
declare v text;
begin
  select decrypted_secret into v from vault.decrypted_secrets where name = 'crm_wa:' || p_canal::text || ':token';
  return v;
end $$;
revoke all on function public.conta_crm_canal_wa_token(uuid) from public, anon, authenticated;
grant execute on function public.conta_crm_canal_wa_token(uuid) to service_role;

-- Dar de alta o cambiar el número de una cuenta (un administrador o encargado de la cuenta, o el servidor). Devuelve
-- el id del canal. El token NO pasa por aquí: escribir en el Vault es otra tanda (la del alta guiada de Meta, con su
-- «autorizo»). Mientras tanto, el número de prueba usa el secreto CRM_WA_TOKEN de las funciones.
create or replace function public.conta_crm_canal_wa_guardar(p_cuenta uuid, p_phone_number_id text, p_waba_id text default null,
  p_numero_visible text default null, p_estado text default 'prueba')
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not (coalesce(auth.role(), '') = 'service_role' or public.current_user_is_admin_or_manager_of(p_cuenta)) then
    raise exception 'Solo un administrador o un encargado de la cuenta conecta su WhatsApp.' using errcode = '42501';
  end if;
  if nullif(btrim(coalesce(p_phone_number_id, '')), '') is null then raise exception 'Falta el identificador del número de Meta.' using errcode = '22023'; end if;
  if exists (select 1 from public.conta_crm_canal_wa where phone_number_id = btrim(p_phone_number_id) and account_id <> p_cuenta) then
    raise exception 'Ese número de WhatsApp ya está conectado a otra cuenta.' using errcode = '23505';
  end if;
  insert into public.conta_crm_canal_wa (account_id, phone_number_id, waba_id, numero_visible, estado)
  values (p_cuenta, btrim(p_phone_number_id), p_waba_id, p_numero_visible, coalesce(p_estado, 'prueba'))
  on conflict (phone_number_id) do update set waba_id = coalesce(excluded.waba_id, conta_crm_canal_wa.waba_id),
    numero_visible = coalesce(excluded.numero_visible, conta_crm_canal_wa.numero_visible), estado = excluded.estado, cambiado_at = now()
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.conta_crm_canal_wa_guardar(uuid, text, text, text, text) from public, anon;
grant execute on function public.conta_crm_canal_wa_guardar(uuid, text, text, text, text) to authenticated, service_role;

-- 6 · El enlace con el núcleo, solo si existe (ver la cabecera).
create or replace function public._conta_crm_canal_ficha(p_cuenta uuid, p_canal text, p_contacto text, p_nombre text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if to_regprocedure('public.conta_crm_buscar_registro_por_contacto(uuid,text,text)') is null then return null; end if;
  execute 'select public.conta_crm_buscar_registro_por_contacto($1, $2, $3)' into v
    using p_cuenta, case when p_canal = 'whatsapp' then p_contacto end, case when p_canal = 'correo' then p_contacto end;
  -- Sin ficha: un Prospecto nuevo en el primer paso del primer embudo (conta_crm_crear_registro del núcleo). Si la
  -- cuenta no tiene el objeto «prospecto» (P0002), la conversación queda sin ficha y el mensaje, guardado.
  if v is null and to_regprocedure('public.conta_crm_crear_registro(uuid,text,jsonb,text)') is not null then
    begin
      execute 'select public.conta_crm_crear_registro($1, $2, $3, $4)' into v
        using p_cuenta, 'prospecto', jsonb_strip_nulls(jsonb_build_object('titulo', coalesce(nullif(btrim(p_nombre), ''), p_contacto),
          'telefono', case when p_canal = 'whatsapp' then p_contacto end, 'correo', case when p_canal = 'correo' then p_contacto end, 'origen', p_canal)), p_canal;
    exception when sqlstate 'P0002' then v := null;
    end;
  end if;
  return v;
end $$;

create or replace function public._conta_crm_canal_actividad(p_cuenta uuid, p_registro uuid, p_tipo text, p_datos jsonb, p_origen text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if p_registro is null or to_regprocedure('public.conta_crm_registrar_actividad(uuid,uuid,text,jsonb,text)') is null then return null; end if;
  execute 'select public.conta_crm_registrar_actividad($1, $2, $3, $4, $5)' into v using p_cuenta, p_registro, p_tipo, p_datos, p_origen;
  return v;
end $$;
revoke all on function public._conta_crm_canal_ficha(uuid, text, text, text), public._conta_crm_canal_actividad(uuid, uuid, text, jsonb, text) from public, anon, authenticated;

-- 7 · Apuntar un aviso de Meta ya leído (lo llama conta-crm-wa-webhook, en UNA transacción por aviso).
--   p_mensajes: [{phoneNumberId, de, nombre, wamid, ts, tipo, texto}] · p_estados: [{phoneNumberId, wamid, estado, ts, error}]
-- Devuelve { mensajes, estados, sin_casar }: los estados de un mensaje que aún no conocemos (Meta puede avisar antes
-- de que el envío haya guardado su wamid) se cuentan, y el aviso se repite más tarde.
create or replace function public.conta_crm_canal_wa_apuntar(p_entrada uuid, p_mensajes jsonb, p_estados jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  m jsonb; s jsonb; v_canal record; v_conv record; v_ficha uuid; v_msg uuid; v_n_m int := 0; v_n_s int := 0; v_sin int := 0; v_ts timestamptz; n int;
  v_rango constant jsonb := '{"pendiente":0,"enviando":0,"enviado":1,"entregado":2,"leido":3,"fallido":4}';
begin
  for m in select * from jsonb_array_elements(coalesce(p_mensajes, '[]'::jsonb)) loop
    select * into v_canal from public.conta_crm_canal_wa where phone_number_id = m->>'phoneNumberId';
    if v_canal.id is null or v_canal.estado = 'apagado' then continue; end if;
    v_ts := coalesce((m->>'ts')::timestamptz, now());
    insert into public.conta_crm_canal_conversacion as c (account_id, canal, contacto, nombre, ultima_entrada_at, estado)
    values (v_canal.account_id, 'whatsapp', m->>'de', nullif(m->>'nombre', ''), v_ts, 'sin_contestar')
    on conflict (account_id, canal, contacto) do update
      set nombre = coalesce(c.nombre, excluded.nombre),
          ultima_entrada_at = greatest(coalesce(c.ultima_entrada_at, excluded.ultima_entrada_at), excluded.ultima_entrada_at),
          estado = 'sin_contestar', avisada_at = null
    returning * into v_conv;
    insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, proveedor_id, tipo, texto, estado, momento_at, origen)
    values (v_canal.account_id, v_conv.id, 'entrada', m->>'wamid', coalesce(m->>'tipo', 'texto'), m->>'texto', 'recibido', v_ts, 'whatsapp')
    on conflict (proveedor_id) where proveedor_id is not null do nothing
    returning id into v_msg;
    if v_msg is null then continue; end if;  -- ya estaba: aviso repetido
    v_n_m := v_n_m + 1;
    v_ficha := v_conv.registro_id;
    if v_ficha is null then
      v_ficha := public._conta_crm_canal_ficha(v_canal.account_id, 'whatsapp', v_conv.contacto, v_conv.nombre);
      if v_ficha is not null then update public.conta_crm_canal_conversacion set registro_id = v_ficha where id = v_conv.id; end if;
    end if;
    perform public._conta_crm_canal_actividad(v_canal.account_id, v_ficha, 'wa_entrada',
      jsonb_build_object('conversacion', v_conv.id, 'mensaje', v_msg, 'texto', m->>'texto', 'tipo', m->>'tipo', 'de', v_conv.contacto), 'whatsapp');
  end loop;

  for s in select * from jsonb_array_elements(coalesce(p_estados, '[]'::jsonb)) loop
    v_ts := coalesce((s->>'ts')::timestamptz, now());
    update public.conta_crm_canal_mensaje set
        estado = case when (v_rango->>(s->>'estado'))::int > coalesce((v_rango->>estado)::int, 0) then s->>'estado' else estado end,
        enviado_at = coalesce(enviado_at, v_ts),
        entregado_at = case when s->>'estado' in ('entregado', 'leido') then coalesce(entregado_at, v_ts) else entregado_at end,
        leido_at = case when s->>'estado' = 'leido' then coalesce(leido_at, v_ts) else leido_at end,
        error = case when s->>'estado' = 'fallido' then left(coalesce(s->>'error', 'Meta lo dio por fallido.'), 500) else error end
     where proveedor_id = s->>'wamid' and direccion = 'salida';
    get diagnostics n = row_count;
    if n = 0 then v_sin := v_sin + 1; else v_n_s := v_n_s + 1; end if;
  end loop;

  if p_entrada is not null then
    update public.conta_crm_canal_entrada set
        estado = case when v_sin > 0 and intentos < 3 then 'fallo' else 'hecho' end,
        intentos = intentos + 1,
        proximo_intento_at = case when v_sin > 0 and intentos < 3 then now() + interval '2 minutes' end,
        hecho_at = case when v_sin > 0 and intentos < 3 then null else now() end,
        error = case when v_sin > 0 then v_sin || ' estado(s) de un mensaje que aún no conocemos' end
     where id = p_entrada;
  end if;
  return jsonb_build_object('mensajes', v_n_m, 'estados', v_n_s, 'sin_casar', v_sin);
end $$;
revoke all on function public.conta_crm_canal_wa_apuntar(uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.conta_crm_canal_wa_apuntar(uuid, jsonb, jsonb) to service_role;

-- 8 · Despertar a una función del canal (el envío o el repaso). Sin cron_secret no se despierta, pero el mensaje ya
-- está en la cola: lo recoge el repaso de cada minuto.
create or replace function public._conta_crm_canal_despertar(p_funcion text)
returns void language plpgsql security definer set search_path = public as $$
declare v_secreto text;
begin
  select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'cron_secret';
  if v_secreto is null or to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') is null then return; end if;
  perform net.http_post(url := public._project_url() || '/functions/v1/' || p_funcion,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secreto),
    body := jsonb_build_object('accion', 'repasar'), timeout_milliseconds := 120000);
exception when others then
  raise log 'CW1 · no se ha podido despertar %: %', p_funcion, sqlerrm;
end $$;
revoke all on function public._conta_crm_canal_despertar(text) from public, anon, authenticated;

-- 9 · Mandar un mensaje a una ficha (la acción «mandar mensaje» de las automatizaciones, y la ficha).
--   p_plantilla: {"nombre": "...", "idioma": "es", "variables": ["..."]} · p_texto: texto libre (solo dentro de 24 h).
-- Va por la conversación de esa ficha en ese canal (la más reciente). Devuelve el id del mensaje, ya en la cola.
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
revoke all on function public.conta_crm_mandar_mensaje(uuid, text, jsonb, text) from public, anon;
grant execute on function public.conta_crm_mandar_mensaje(uuid, text, jsonb, text) to authenticated, service_role;

-- 10 · El envío: coger lo que toca (con «enviando» como reserva de 5 minutos, para que dos vueltas no manden lo mismo)
-- y apuntar el resultado.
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

create or replace function public.conta_crm_canal_wa_resultado(p_mensaje uuid, p_wamid text, p_error text default null, p_repetir_at timestamptz default null)
returns void language plpgsql security definer set search_path = public as $$
declare v record;
begin
  if p_wamid is not null then
    update public.conta_crm_canal_mensaje set estado = case when estado in ('pendiente', 'enviando') then 'enviado' else estado end,
           proveedor_id = p_wamid, enviado_at = coalesce(enviado_at, now()), intentos = intentos + 1, proximo_intento_at = null, error = null
     where id = p_mensaje returning * into v;
    if v.id is null then return; end if;
    update public.conta_crm_canal_conversacion set ultima_salida_at = now(),
           estado = case when estado = 'cerrada' then estado else 'contestada' end
     where id = v.conversacion_id;
    perform public._conta_crm_canal_actividad(v.account_id, (select registro_id from public.conta_crm_canal_conversacion where id = v.conversacion_id),
      'wa_salida', jsonb_build_object('conversacion', v.conversacion_id, 'mensaje', v.id, 'texto', v.texto, 'plantilla', v.plantilla), coalesce(v.origen, 'whatsapp'));
  else
    update public.conta_crm_canal_mensaje set intentos = intentos + 1, error = left(coalesce(p_error, 'No se ha podido enviar.'), 500),
           estado = case when p_repetir_at is null then 'fallido' else 'pendiente' end, proximo_intento_at = p_repetir_at
     where id = p_mensaje;
  end if;
end $$;
revoke all on function public.conta_crm_canal_wa_por_enviar(int), public.conta_crm_canal_wa_resultado(uuid, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.conta_crm_canal_wa_por_enviar(int), public.conta_crm_canal_wa_resultado(uuid, text, text, timestamptz) to service_role;

-- 11 · La bandeja: cambiar responsable o estado (cualquiera de la cuenta; los permisos finos los pondrá el núcleo).
create or replace function public.conta_crm_conversacion_cambiar(p_conversacion uuid, p_responsable uuid default null, p_estado text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v record;
begin
  select * into v from public.conta_crm_canal_conversacion where id = p_conversacion;
  if v.id is null or not public.belongs_to_account(v.account_id) then raise exception 'Esa conversación no es de tu cuenta.' using errcode = '42501'; end if;
  if p_estado is not null and p_estado not in ('sin_contestar', 'contestada', 'cerrada') then raise exception 'Estado que no vale: %.', p_estado using errcode = '22023'; end if;
  if p_responsable is not null and not exists (select 1 from public.user_profiles up where up.account_id = v.account_id and up.user_id = p_responsable and up.active) then
    raise exception 'Esa persona no es de tu cuenta.' using errcode = '22023';
  end if;
  update public.conta_crm_canal_conversacion set responsable = coalesce(p_responsable, responsable), estado = coalesce(p_estado, estado) where id = p_conversacion;
  return jsonb_build_object('ok', true, 'texto', case
    when p_estado = 'cerrada' then 'Conversación cerrada.'
    when p_responsable is not null then 'Responsable cambiado.'
    else 'Conversación al día.' end);
end $$;
revoke all on function public.conta_crm_conversacion_cambiar(uuid, uuid, text) from public, anon;
grant execute on function public.conta_crm_conversacion_cambiar(uuid, uuid, text) to authenticated;

-- 12 · El repaso de cada minuto: solo despierta si hay algo que toca.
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
revoke all on function public.conta_crm_canal_repasar() from public, anon, authenticated;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'conta-crm-canal-repaso';
    perform cron.schedule('conta-crm-canal-repaso', '* * * * *', $cron$select public.conta_crm_canal_repasar()$cron$);
  end if;
end $$;
