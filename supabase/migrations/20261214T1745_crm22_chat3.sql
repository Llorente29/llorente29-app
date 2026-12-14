-- supabase/migrations/20261214T1745_crm22_chat3.sql
--
-- CRM22 · Chat interno, fase 3 (la parte que SOLO AÑADE; la 1746 pone el disparador de los avisos al móvil).
--   1 · Resumen con IA: conta_crm_chat_resumen (lo que pidió cada persona y lo que contestó la IA, solo lo ve quien lo
--       pidió). La función conta-crm-chat-resumen lee el material con la sesión de quien pide
--       (conta_crm_chat_resumen_material: solo de los chats donde está), llama a Claude y guarda
--       (conta_crm_chat_resumen_guardar). Tope por cuenta: 200 resúmenes al día (el coste lo avisó Julio, 14/12).
--   2 · Avisos en el móvil (notificaciones push web, sin servicio de pago): las claves VAPID las crea la propia función
--       conta-crm-push la primera vez (la privada, en el Vault; la pública, en conta_crm_push_ajuste), las
--       suscripciones de cada dispositivo (conta_crm_push_suscripcion) y la cola (conta_crm_push_cola) que reparte la
--       función. Un reloj de cada minuto la despierta si algo se quedó sin salir.
-- Las notas de voz no tocan la base: son un archivo más del mensaje (conta_crm_archivo, bucket conta-crm).
-- Nada en el camino del pedido. No cambia ninguna fila. El real lo lanza Julio.
--
-- Vuelta atrás: supabase/vuelta-atras/20261214T1745_crm22_chat3.down.sql.

-- ── 1 · Resúmenes con IA ─────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.conta_crm_chat_resumen (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  chat_id uuid references public.conta_crm_chat(id) on delete cascade,
  raiz_id uuid references public.conta_crm_comentario(id) on delete cascade,
  modo text not null check (modo in ('reciente', 'semana', 'hilo', 'pendiente')),
  pedido_por uuid not null,
  resultado jsonb not null,
  mensajes integer not null default 0,
  modelo text,
  tokens_entrada integer,
  tokens_salida integer,
  creado_at timestamptz not null default now()
);
comment on table public.conta_crm_chat_resumen is
  'CRM22 · Resúmenes con IA del chat interno (lo reciente, la semana, un hilo o lo pendiente de todos mis chats). Solo los ve quien los pidió.';
create index if not exists conta_crm_chat_resumen_mio_idx on public.conta_crm_chat_resumen (pedido_por, account_id, modo, creado_at desc);
create index if not exists conta_crm_chat_resumen_dia_idx on public.conta_crm_chat_resumen (account_id, creado_at);

alter table public.conta_crm_chat_resumen enable row level security;
drop policy if exists conta_crm_chat_resumen_mio on public.conta_crm_chat_resumen;
create policy conta_crm_chat_resumen_mio on public.conta_crm_chat_resumen for select to authenticated
  using (pedido_por = (select auth.uid()));
revoke all on public.conta_crm_chat_resumen from anon;
revoke insert, update, delete on public.conta_crm_chat_resumen from authenticated;
grant select on public.conta_crm_chat_resumen to authenticated;

-- El tope de resúmenes de una cuenta en un día (hora de Madrid).
create or replace function public._conta_crm_chat_resumen_tope() returns integer
language sql immutable as $$ select 200 $$;

-- El material de un resumen, leído con la sesión de quien lo pide (la función de la IA llama con su JWT).
--   reciente: un chat desde p_desde (la raya «Nuevos» al abrirlo) o, sin ella, sus últimos 80 mensajes.
--   semana:   un chat, los últimos 7 días (hasta 400 mensajes).
--   hilo:     un mensaje y sus respuestas en hilo.
--   pendiente: todos mis chats de la cuenta, últimos 7 días: los directos, donde me mencionan, los hilos donde estoy
--              y lo que escribí yo (para saber si ya contesté). Hasta 300 mensajes.
create or replace function public.conta_crm_chat_resumen_material(p_cuenta uuid, p_modo text, p_chat uuid default null,
                                                                  p_raiz uuid default null, p_desde timestamptz default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_yo uuid := auth.uid(); v_hoy integer; v_msgs jsonb; v_chat text; v_raiz record;
begin
  perform public._conta_crm_chat_cuenta_mia(p_cuenta);
  if p_modo not in ('reciente', 'semana', 'hilo', 'pendiente') then
    raise exception 'CRM: no sé resumir «%».', coalesce(p_modo, '') using errcode = '22023';
  end if;
  select count(*) into v_hoy from public.conta_crm_chat_resumen r
   where r.account_id = p_cuenta and r.creado_at >= (date_trunc('day', now() at time zone 'Europe/Madrid') at time zone 'Europe/Madrid');
  if v_hoy >= public._conta_crm_chat_resumen_tope() then
    raise exception 'Hoy ya se han hecho % resúmenes en esta cuenta, el tope del día. Mañana vuelve a funcionar.', v_hoy using errcode = '54000';
  end if;

  if p_modo = 'hilo' then
    select c.* into v_raiz from public.conta_crm_comentario c where c.id = p_raiz and c.objeto = 'chat' and c.account_id = p_cuenta;
    if v_raiz.id is null or not public._conta_crm_chat_veo(v_raiz.objeto_id) then
      raise exception 'CRM: ese hilo no es de un chat tuyo.' using errcode = '42501';
    end if;
    p_chat := v_raiz.objeto_id;
  elsif p_modo in ('reciente', 'semana') then
    if p_chat is null or not public._conta_crm_chat_veo(p_chat) then
      raise exception 'CRM: ese chat no es tuyo.' using errcode = '42501';
    end if;
  end if;
  v_chat := case when p_chat is null then null else public._conta_crm_chat_nombre(p_chat) end;

  with base as (
    select c.id, c.objeto_id, c.autor_id, c.texto, c.creado_at, c.respuesta_a, c.menciones, c.datos
      from public.conta_crm_comentario c
     where c.objeto = 'chat' and c.account_id = p_cuenta and c.tipo = 'mensaje' and c.borrado_at is null
       and case p_modo
             when 'hilo' then c.id = p_raiz or (c.respuesta_a = p_raiz and coalesce((c.datos ->> 'en_hilo')::boolean, false))
             when 'reciente' then c.objeto_id = p_chat and (p_desde is null or c.creado_at >= p_desde - interval '2 minutes')
             when 'semana' then c.objeto_id = p_chat and c.creado_at >= now() - interval '7 days'
             else c.objeto_id in (select public._conta_crm_mis_chats()) and c.creado_at >= now() - interval '7 days'
                  and (v_yo = any (c.menciones) or c.autor_id = v_yo
                       or exists (select 1 from public.conta_crm_chat d where d.id = c.objeto_id and d.tipo = 'directo')
                       or (c.respuesta_a is not null and exists (select 1 from public.conta_crm_comentario r
                             where (r.id = c.respuesta_a and r.autor_id = v_yo)
                                or (r.respuesta_a = c.respuesta_a and r.autor_id = v_yo))))
           end
     order by c.creado_at desc
     limit case p_modo when 'reciente' then 80 when 'semana' then 400 when 'hilo' then 400 else 300 end
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', b.id, 'chat', public._conta_crm_chat_nombre(b.objeto_id), 'chat_id', b.objeto_id,
           'autor', coalesce(public._conta_crm_persona_nombre(p_cuenta, b.autor_id), 'Alguien'),
           'soy_yo', b.autor_id is not distinct from v_yo, 'me_mencionan', v_yo = any (b.menciones),
           'en_hilo', coalesce((b.datos ->> 'en_hilo')::boolean, false), 'responde_a', b.respuesta_a,
           'texto', left(b.texto, 2000), 'at', b.creado_at,
           'voz', b.datos ? 'voz') order by b.creado_at), '[]'::jsonb)
    into v_msgs from base b;

  return jsonb_build_object('yo', coalesce(public._conta_crm_persona_nombre(p_cuenta, v_yo), 'Tú'), 'chat', v_chat, 'chat_id', p_chat,
                            'modo', p_modo, 'mensajes', v_msgs, 'hoy', v_hoy, 'tope', public._conta_crm_chat_resumen_tope());
end $$;
revoke all on function public.conta_crm_chat_resumen_material(uuid, text, uuid, uuid, timestamptz) from public, anon;
grant execute on function public.conta_crm_chat_resumen_material(uuid, text, uuid, uuid, timestamptz) to authenticated, service_role;

-- Guardar lo que contestó la IA (lo llama la función con la sesión de quien lo pidió). Devuelve el id.
create or replace function public.conta_crm_chat_resumen_guardar(p_cuenta uuid, p_modo text, p_chat uuid, p_raiz uuid, p_resultado jsonb,
                                                                 p_mensajes integer, p_modelo text, p_tokens_entrada integer, p_tokens_salida integer)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  perform public._conta_crm_chat_cuenta_mia(p_cuenta);
  if p_chat is not null and not public._conta_crm_chat_veo(p_chat) then raise exception 'CRM: ese chat no es tuyo.' using errcode = '42501'; end if;
  if p_resultado is null or jsonb_typeof(p_resultado) <> 'object' then raise exception 'CRM: el resumen llega vacío.' using errcode = '22023'; end if;
  insert into public.conta_crm_chat_resumen (account_id, chat_id, raiz_id, modo, pedido_por, resultado, mensajes, modelo, tokens_entrada, tokens_salida)
  values (p_cuenta, p_chat, p_raiz, p_modo, auth.uid(), p_resultado, coalesce(p_mensajes, 0), left(p_modelo, 80), p_tokens_entrada, p_tokens_salida)
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.conta_crm_chat_resumen_guardar(uuid, text, uuid, uuid, jsonb, integer, text, integer, integer) from public, anon;
grant execute on function public.conta_crm_chat_resumen_guardar(uuid, text, uuid, uuid, jsonb, integer, text, integer, integer) to authenticated, service_role;

-- El último resumen que pedí de eso (para enseñarlo al volver, con su hora).
create or replace function public.conta_crm_chat_resumen_ultimo(p_cuenta uuid, p_modo text, p_chat uuid default null, p_raiz uuid default null)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', r.id, 'modo', r.modo, 'resultado', r.resultado, 'mensajes', r.mensajes, 'creado_at', r.creado_at)
    from public.conta_crm_chat_resumen r
   where r.pedido_por = auth.uid() and r.account_id = p_cuenta and r.modo = p_modo
     and r.chat_id is not distinct from p_chat and r.raiz_id is not distinct from p_raiz
     and p_cuenta = any (public.current_user_account_ids()::uuid[])
   order by r.creado_at desc limit 1
$$;
revoke all on function public.conta_crm_chat_resumen_ultimo(uuid, text, uuid, uuid) from public, anon;
grant execute on function public.conta_crm_chat_resumen_ultimo(uuid, text, uuid, uuid) to authenticated;

-- ── 2 · Avisos en el móvil ───────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.conta_crm_push_ajuste (
  id boolean primary key default true check (id),
  clave_publica text not null,
  creada_at timestamptz not null default now()
);
comment on table public.conta_crm_push_ajuste is
  'CRM22 · La clave pública VAPID de los avisos al móvil (una para toda la base; la privada vive en el Vault: crm_push_vapid_privada).';
alter table public.conta_crm_push_ajuste enable row level security;
revoke all on public.conta_crm_push_ajuste from anon, authenticated;

create table if not exists public.conta_crm_push_suscripcion (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  account_id uuid not null references public.accounts(id) on delete cascade,
  endpoint text not null unique check (endpoint ~ '^https://'),
  p256dh text not null,
  auth text not null,
  agente text,
  creado_at timestamptz not null default now(),
  ultimo_ok_at timestamptz,
  ultimo_error text,
  fallos integer not null default 0
);
comment on table public.conta_crm_push_suscripcion is 'CRM22 · Cada dispositivo (navegador o app instalada) donde una persona ha encendido los avisos del CRM.';
create index if not exists conta_crm_push_suscripcion_user_idx on public.conta_crm_push_suscripcion (user_id, account_id);
alter table public.conta_crm_push_suscripcion enable row level security;
drop policy if exists conta_crm_push_suscripcion_mia on public.conta_crm_push_suscripcion;
create policy conta_crm_push_suscripcion_mia on public.conta_crm_push_suscripcion for select to authenticated
  using (user_id = (select auth.uid()));
revoke all on public.conta_crm_push_suscripcion from anon;
revoke insert, update, delete on public.conta_crm_push_suscripcion from authenticated;
grant select on public.conta_crm_push_suscripcion to authenticated;

create table if not exists public.conta_crm_push_cola (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  account_id uuid not null references public.accounts(id) on delete cascade,
  aviso_id uuid,
  titulo text not null,
  cuerpo text not null,
  url text not null,
  creado_at timestamptz not null default now(),
  reclamado_at timestamptz,
  enviado_at timestamptz,
  enviados integer,
  error text
);
comment on table public.conta_crm_push_cola is 'CRM22 · Lo que sale al móvil (un aviso del CRM por persona). La reparte conta-crm-push.';
create index if not exists conta_crm_push_cola_pendiente_idx on public.conta_crm_push_cola (creado_at) where enviado_at is null;
alter table public.conta_crm_push_cola enable row level security;
revoke all on public.conta_crm_push_cola from anon, authenticated;

-- La clave pública, para que el navegador se suscriba (null si aún no se ha creado: la crea conta-crm-push).
create or replace function public.conta_crm_push_clave() returns text
language sql stable security definer set search_path = public as $$
  select case when auth.uid() is null then null else (select a.clave_publica from public.conta_crm_push_ajuste a where a.id) end
$$;
revoke all on function public.conta_crm_push_clave() from public, anon;
grant execute on function public.conta_crm_push_clave() to authenticated, service_role;

-- Guardar las claves la primera vez (solo la función, con la clave de servicio). Si ya había, devuelve la que había.
create or replace function public._conta_crm_push_guardar_claves(p_publica text, p_privada text) returns text
language plpgsql security definer set search_path = public as $$
declare v text;
begin
  select a.clave_publica into v from public.conta_crm_push_ajuste a where a.id;
  if v is not null then return v; end if;
  if coalesce(p_publica, '') = '' or coalesce(p_privada, '') = '' then raise exception 'CRM: faltan las claves.' using errcode = '22023'; end if;
  if not exists (select 1 from vault.secrets where name = 'crm_push_vapid_privada') then
    perform vault.create_secret(p_privada, 'crm_push_vapid_privada', 'CRM22 · clave privada VAPID de los avisos al móvil');
  end if;
  insert into public.conta_crm_push_ajuste (id, clave_publica) values (true, p_publica) on conflict (id) do nothing;
  select a.clave_publica into v from public.conta_crm_push_ajuste a where a.id;
  return v;
end $$;
revoke all on function public._conta_crm_push_guardar_claves(text, text) from public, anon, authenticated;
grant execute on function public._conta_crm_push_guardar_claves(text, text) to service_role;

create or replace function public._conta_crm_push_claves() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  return jsonb_build_object('publica', (select a.clave_publica from public.conta_crm_push_ajuste a where a.id),
                            'privada', (select s.decrypted_secret from vault.decrypted_secrets s where s.name = 'crm_push_vapid_privada' limit 1));
end $$;
revoke all on function public._conta_crm_push_claves() from public, anon, authenticated;
grant execute on function public._conta_crm_push_claves() to service_role;

-- Encender los avisos en este dispositivo (o pasarlo a mi nombre si antes era de otra persona en ese navegador).
create or replace function public.conta_crm_push_suscribir(p_cuenta uuid, p_endpoint text, p_p256dh text, p_auth text, p_agente text default null)
returns text language plpgsql security definer set search_path = public as $$
declare v_n integer;
begin
  perform public._conta_crm_chat_cuenta_mia(p_cuenta);
  if coalesce(p_endpoint, '') !~ '^https://' or coalesce(p_p256dh, '') = '' or coalesce(p_auth, '') = '' then
    raise exception 'El navegador no ha dado una suscripción válida.' using errcode = '22023';
  end if;
  insert into public.conta_crm_push_suscripcion (user_id, account_id, endpoint, p256dh, auth, agente)
  values (auth.uid(), p_cuenta, p_endpoint, p_p256dh, p_auth, left(p_agente, 200))
  on conflict (endpoint) do update set user_id = excluded.user_id, account_id = excluded.account_id, p256dh = excluded.p256dh,
    auth = excluded.auth, agente = excluded.agente, fallos = 0, ultimo_error = null;
  select count(*) into v_n from public.conta_crm_push_suscripcion where user_id = auth.uid() and account_id = p_cuenta;
  return case when v_n = 1 then 'Avisos encendidos en este dispositivo. Te llegarán las menciones, los mensajes directos, las respuestas en tus hilos y los avisos de tareas.'
              else 'Avisos encendidos en este dispositivo. Los tienes en ' || v_n || ' dispositivos.' end;
end $$;
revoke all on function public.conta_crm_push_suscribir(uuid, text, text, text, text) from public, anon;
grant execute on function public.conta_crm_push_suscribir(uuid, text, text, text, text) to authenticated;

create or replace function public.conta_crm_push_quitar(p_endpoint text) returns text
language plpgsql security definer set search_path = public as $$
declare v_n integer;
begin
  if auth.uid() is null then raise exception 'CRM: sin sesión.' using errcode = '42501'; end if;
  delete from public.conta_crm_push_suscripcion where endpoint = p_endpoint and user_id = auth.uid();
  get diagnostics v_n = row_count;
  return case when v_n > 0 then 'Avisos apagados en este dispositivo.' else 'Este dispositivo ya no tenía los avisos encendidos.' end;
end $$;
revoke all on function public.conta_crm_push_quitar(text) from public, anon;
grant execute on function public.conta_crm_push_quitar(text) to authenticated;

-- Despertar a conta-crm-push (con el cron_secret del Vault). Si no se puede, lo recoge el reloj de cada minuto.
create or replace function public._conta_crm_push_despertar() returns void
language plpgsql security definer set search_path = public as $$
declare v_secreto text;
begin
  select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'cron_secret';
  if v_secreto is null or to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') is null then return; end if;
  perform net.http_post(url := public._project_url() || '/functions/v1/conta-crm-push',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secreto),
    body := jsonb_build_object('accion', 'repasar'), timeout_milliseconds := 60000);
exception when others then
  raise log 'CRM22 · no se ha podido despertar conta-crm-push: %', sqlerrm;
end $$;
revoke all on function public._conta_crm_push_despertar() from public, anon, authenticated;

-- Poner un aviso en la cola del móvil, solo si esa persona tiene algún dispositivo con los avisos encendidos.
create or replace function public._conta_crm_push_encolar(p_cuenta uuid, p_user uuid, p_titulo text, p_cuerpo text, p_url text, p_aviso uuid default null)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if p_user is null or not exists (select 1 from public.conta_crm_push_suscripcion s where s.user_id = p_user and s.account_id = p_cuenta) then
    return false;
  end if;
  insert into public.conta_crm_push_cola (user_id, account_id, aviso_id, titulo, cuerpo, url)
  values (p_user, p_cuenta, p_aviso, left(coalesce(nullif(btrim(p_titulo), ''), 'Sumied'), 120), left(coalesce(p_cuerpo, ''), 400),
          coalesce(nullif(p_url, ''), '/conta/crm'));
  perform public._conta_crm_push_despertar();
  return true;
end $$;
revoke all on function public._conta_crm_push_encolar(uuid, uuid, text, text, text, uuid) from public, anon, authenticated;

-- «Probar»: me mando un aviso a todos mis dispositivos.
create or replace function public.conta_crm_push_probar(p_cuenta uuid) returns text
language plpgsql security definer set search_path = public as $$
declare v_n integer;
begin
  perform public._conta_crm_chat_cuenta_mia(p_cuenta);
  select count(*) into v_n from public.conta_crm_push_suscripcion where user_id = auth.uid() and account_id = p_cuenta;
  if v_n = 0 then raise exception 'Aún no tienes los avisos encendidos en ningún dispositivo.' using errcode = '22023'; end if;
  perform public._conta_crm_push_encolar(p_cuenta, auth.uid(), 'Sumied · prueba', 'Así te llegarán los avisos del CRM.', '/conta/crm/chat', null);
  return 'Prueba enviada a ' || v_n || case when v_n = 1 then ' dispositivo.' else ' dispositivos.' end || ' Debería llegarte en unos segundos.';
end $$;
revoke all on function public.conta_crm_push_probar(uuid) from public, anon;
grant execute on function public.conta_crm_push_probar(uuid) to authenticated;

-- La función reclama lo que tiene que salir (con los dispositivos de cada persona) …
create or replace function public.conta_crm_push_reclamar(p_limite integer default 100)
returns table (id bigint, titulo text, cuerpo text, url text, dispositivos jsonb)
language plpgsql security definer set search_path = public as $$
begin
  return query
  with tomadas as (
    update public.conta_crm_push_cola q set reclamado_at = now()
     where q.id in (select c.id from public.conta_crm_push_cola c
                     where c.enviado_at is null and c.creado_at > now() - interval '1 day'
                       and (c.reclamado_at is null or c.reclamado_at < now() - interval '2 minutes')
                     order by c.creado_at limit greatest(1, least(coalesce(p_limite, 100), 500))
                     for update skip locked)
    returning q.id, q.user_id, q.account_id, q.titulo, q.cuerpo, q.url)
  select t.id, t.titulo, t.cuerpo, t.url,
         coalesce((select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
                     from public.conta_crm_push_suscripcion s where s.user_id = t.user_id and s.account_id = t.account_id), '[]'::jsonb)
    from tomadas t;
end $$;
revoke all on function public.conta_crm_push_reclamar(integer) from public, anon, authenticated;
grant execute on function public.conta_crm_push_reclamar(integer) to service_role;

-- … y apunta cómo fue: los dispositivos que ya no existen (404/410) se quitan solos.
create or replace function public.conta_crm_push_resultado(p_id bigint, p_enviados integer, p_error text, p_caducados text[] default '{}', p_ok text[] default '{}')
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.conta_crm_push_cola set enviado_at = now(), enviados = coalesce(p_enviados, 0), error = left(p_error, 500) where id = p_id;
  delete from public.conta_crm_push_suscripcion where endpoint = any (coalesce(p_caducados, '{}'));
  update public.conta_crm_push_suscripcion set ultimo_ok_at = now(), fallos = 0, ultimo_error = null where endpoint = any (coalesce(p_ok, '{}'));
  if p_error is not null then
    update public.conta_crm_push_suscripcion s set fallos = s.fallos + 1, ultimo_error = left(p_error, 300)
     where s.endpoint not in (select unnest(coalesce(p_ok, '{}'))) and s.endpoint not in (select unnest(coalesce(p_caducados, '{}')))
       and (s.user_id, s.account_id) = (select q.user_id, q.account_id from public.conta_crm_push_cola q where q.id = p_id);
  end if;
end $$;
revoke all on function public.conta_crm_push_resultado(bigint, integer, text, text[], text[]) from public, anon, authenticated;
grant execute on function public.conta_crm_push_resultado(bigint, integer, text, text[], text[]) to service_role;

-- El reloj: si queda algo sin salir, despierta a la función. La cola de más de 30 días se limpia.
create or replace function public.conta_crm_push_minuto() returns integer
language plpgsql security definer set search_path = public as $$
declare v_n integer;
begin
  delete from public.conta_crm_push_cola where creado_at < now() - interval '30 days';
  select count(*) into v_n from public.conta_crm_push_cola c
   where c.enviado_at is null and c.creado_at > now() - interval '1 day'
     and (c.reclamado_at is null or c.reclamado_at < now() - interval '2 minutes');
  if v_n > 0 then perform public._conta_crm_push_despertar(); end if;
  return v_n;
end $$;
revoke all on function public.conta_crm_push_minuto() from public, anon, authenticated;
grant execute on function public.conta_crm_push_minuto() to service_role;

do $$
begin
  if to_regclass('cron.job') is not null and exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-crm-push') then perform cron.unschedule('conta-crm-push'); end if;
    perform cron.schedule('conta-crm-push', '* * * * *', $cron$select public.conta_crm_push_minuto()$cron$);
  end if;
end $$;
