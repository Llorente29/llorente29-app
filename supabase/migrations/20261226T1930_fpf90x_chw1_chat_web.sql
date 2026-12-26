-- supabase/migrations/20261226T1930_fpf90x_chw1_chat_web.sql
-- cambia: conta_crm_canal_conversacion (admite el canal «web») · prueba: supabase/staging/sql/20261226_chw1_chat_web_prueba.sql
--
-- CHW1 · EL CHAT DE LA WEB DEL DESPACHO (Julio, 26/12: «si lo quiero, quiero todo lo que sirva a un despacho»): quien visita la web escribe desde
-- un globo, entra como ficha en el embudo y como conversación en la Bandeja, y se le contesta desde allí. Lo ve sin salir de la web.
--   · AÑADE dos tablas (el chat y sus visitas) y sus funciones. Nadie las lee directamente: solo por sus funciones.
--   · CAMBIA la lista de canales de una conversación: además de WhatsApp y correo, «web». No toca ninguna fila.
-- Aplicar esto no abre ningún chat ni manda nada: lo crea y lo enciende un administrador. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261226T1930_fpf90x_chw1_chat_web.down.sql

alter table public.conta_crm_canal_conversacion drop constraint if exists conta_crm_canal_conversacion_canal_check;
alter table public.conta_crm_canal_conversacion add constraint conta_crm_canal_conversacion_canal_check check (canal in ('whatsapp', 'correo', 'web'));

-- ── 1 · Las tablas ──
create table if not exists public.conta_crm_chat_web (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  embudo_id uuid not null references public.conta_crm_embudo(id) on delete cascade,
  paso_id uuid not null references public.conta_crm_paso(id) on delete cascade,
  titulo text not null check (length(btrim(titulo)) between 1 and 60),
  -- Lo que lee al abrirlo, y lo que lee si lo abre fuera de horas.
  saludo text not null check (length(btrim(saludo)) between 1 and 300),
  fuera text not null check (length(btrim(fuera)) between 1 and 300),
  -- [{"dia": 1..7, "desde": "09:00", "hasta": "14:00"}], como las agendas.
  horario jsonb not null check (jsonb_typeof(horario) = 'array'),
  -- La política de privacidad de su web.
  privacidad text check (privacidad ~ '^https?://[^[:space:]]+$' and length(privacidad) <= 300),
  responsable_id uuid,
  token text not null unique default replace(gen_random_uuid()::text, '-', '') check (token ~ '^[0-9a-f]{32}$'),
  activo boolean not null default false,
  creado_por uuid,
  creado_at timestamptz not null default now(),
  archivado_at timestamptz
);
create unique index if not exists conta_crm_chat_web_empresa on public.conta_crm_chat_web (company_id) where archivado_at is null;
create index if not exists conta_crm_chat_web_cuenta on public.conta_crm_chat_web (account_id) where archivado_at is null;
comment on table public.conta_crm_chat_web is 'CHW1 · El chat que una empresa del despacho pone en su web: qué saluda, a qué horas hay alguien y a qué paso va la ficha.';

create table if not exists public.conta_crm_chat_visita (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  chat_id uuid not null references public.conta_crm_chat_web(id) on delete cascade,
  conversacion_id uuid not null unique references public.conta_crm_canal_conversacion(id) on delete cascade,
  -- La llave la tiene solo el navegador de quien escribe; aquí, su huella.
  llave text not null unique,
  correo text,
  telefono text,
  pagina text check (length(pagina) <= 500),
  acepto_at timestamptz not null default now(),
  ip text,
  navegador text,
  creado_at timestamptz not null default now(),
  -- La última vez que su navegador ha preguntado: así se sabe si sigue en la web.
  visto_at timestamptz not null default now()
);
create index if not exists conta_crm_chat_visita_hora on public.conta_crm_chat_visita (chat_id, creado_at desc);
comment on table public.conta_crm_chat_visita is 'CHW1 · Quien ha escrito por el chat de la web: su conversación, desde qué página y cuándo se le vio por última vez.';

alter table public.conta_crm_chat_web enable row level security;
alter table public.conta_crm_chat_visita enable row level security;
revoke all on public.conta_crm_chat_web, public.conta_crm_chat_visita from public, anon, authenticated;
grant all on public.conta_crm_chat_web, public.conta_crm_chat_visita to service_role;

-- ¿Hay alguien ahora? Sus horas, menos los festivos del despacho.
create or replace function public._chw1_abierto(p_chat uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.conta_crm_chat_web c
      cross join lateral (select now() at time zone coalesce((select h.zona from public.conta_crm_horario_cuenta h where h.account_id = c.account_id), 'Europe/Madrid') as aqui) z
      cross join lateral jsonb_array_elements(c.horario) h
     where c.id = p_chat and (h ->> 'dia')::int = extract(isodow from z.aqui)
       and z.aqui::time >= (h ->> 'desde')::time and z.aqui::time < (h ->> 'hasta')::time
       and not exists (select 1 from public.tax_holiday t where t.day = z.aqui::date
             and t.scope = any (array['ES', coalesce((select f.comunidad from public.conta_despacho_festivos f where f.account_id = c.account_id), 'ES-MD')])))
$$;
revoke all on function public._chw1_abierto(uuid) from public, anon, authenticated;

-- ── 2 · Para el despacho ──
create or replace function public.conta_crm_chats_web(p_cuenta uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.belongs_to_account(p_cuenta) then raise exception 'Esa cuenta no es la tuya.' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'empresa_id', c.company_id, 'embudo_id', c.embudo_id, 'paso_id', c.paso_id, 'titulo', c.titulo, 'saludo', c.saludo, 'fuera', c.fuera,
           'horario', c.horario, 'privacidad', c.privacidad, 'responsable_id', c.responsable_id, 'token', c.token, 'activo', c.activo, 'abierto', public._chw1_abierto(c.id),
           'visitas', (select count(*) from public.conta_crm_chat_visita v where v.chat_id = c.id),
           'ultima_at', (select max(v.creado_at) from public.conta_crm_chat_visita v where v.chat_id = c.id)) order by c.creado_at)
      from public.conta_crm_chat_web c where c.account_id = p_cuenta and c.archivado_at is null), '[]'::jsonb);
end $$;
revoke all on function public.conta_crm_chats_web(uuid) from public, anon;
grant execute on function public.conta_crm_chats_web(uuid) to authenticated;

-- Crear, cambiar, encender o apagar ({"activo"}) o quitar ({"id", "quitar": true}). Solo un administrador del CRM, como los formularios.
create or replace function public.conta_crm_chat_web_guardar(p_cuenta uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid := (p ->> 'id')::uuid; h jsonb; v_h jsonb := '[]'; v_priv text := nullif(btrim(coalesce(p ->> 'privacidad', '')), '');
begin
  if not public._conta_crm_es_admin(p_cuenta) then raise exception 'Solo un administrador del CRM cambia el chat de la web.' using errcode = '42501'; end if;
  if v_id is not null then
    perform 1 from public.conta_crm_chat_web c where c.id = v_id and c.account_id = p_cuenta and c.archivado_at is null for update;
    if not found then raise exception 'Ese chat ya no está.' using errcode = 'P0002'; end if;
  end if;
  if (p ->> 'quitar')::boolean then update public.conta_crm_chat_web set archivado_at = now(), activo = false where id = v_id; return v_id; end if;
  if length(btrim(coalesce(p ->> 'titulo', ''))) not between 1 and 60 then raise exception 'Escribe el título del chat, de hasta 60 letras.' using errcode = '22023'; end if;
  if length(btrim(coalesce(p ->> 'saludo', ''))) not between 1 and 300 then raise exception 'Escribe el saludo, de hasta 300 letras.' using errcode = '22023'; end if;
  if length(btrim(coalesce(p ->> 'fuera', ''))) not between 1 and 300 then raise exception 'Escribe qué le dice fuera de horas, de hasta 300 letras.' using errcode = '22023'; end if;
  if v_priv is not null and (v_priv !~ '^https?://[^[:space:]]+$' or length(v_priv) > 300) then raise exception 'La dirección de la política de privacidad empieza por https://.' using errcode = '22023'; end if;
  if not exists (select 1 from public.company co where co.id = (p ->> 'empresa_id')::uuid and co.account_id = p_cuenta) then raise exception 'Elige de qué empresa es la web.' using errcode = '22023'; end if;
  if exists (select 1 from public.conta_crm_chat_web c where c.company_id = (p ->> 'empresa_id')::uuid and c.archivado_at is null and c.id is distinct from v_id) then raise exception 'Esa empresa ya tiene su chat. Cámbialo en vez de crear otro.' using errcode = '22023'; end if;
  if not exists (select 1 from public.conta_crm_embudo e join public.conta_crm_paso s on s.embudo_id = e.id where e.id = (p ->> 'embudo_id')::uuid and e.account_id = p_cuenta and e.archivado_at is null
       and s.id = (p ->> 'paso_id')::uuid and s.archivado_at is null and s.cierre is null) then raise exception 'Elige a qué paso va la ficha de quien escribe.' using errcode = '22023'; end if;
  if p ->> 'responsable_id' is not null and not exists (select 1 from public.user_profiles u where u.user_id = (p ->> 'responsable_id')::uuid and u.account_id = p_cuenta) then
    raise exception 'Quien lo atiende tiene que ser de esta cuenta.' using errcode = '22023';
  end if;
  for h in select x from jsonb_array_elements(coalesce(p -> 'horario', '[]')) x loop
    if coalesce((h ->> 'dia')::int, 0) not between 1 and 7 or coalesce(h ->> 'desde', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or coalesce(h ->> 'hasta', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
       or h ->> 'desde' >= h ->> 'hasta' then raise exception 'Revisa las horas del chat.' using errcode = '22023'; end if;
    if exists (select 1 from jsonb_array_elements(v_h) y where y ->> 'dia' = h ->> 'dia' and y ->> 'desde' < h ->> 'hasta' and y ->> 'hasta' > h ->> 'desde') then raise exception 'Hay dos tramos del mismo día que se pisan.' using errcode = '22023'; end if;
    v_h := v_h || jsonb_build_array(jsonb_build_object('dia', (h ->> 'dia')::int, 'desde', h ->> 'desde', 'hasta', h ->> 'hasta'));
  end loop;
  if v_id is null then
    insert into public.conta_crm_chat_web (account_id, company_id, embudo_id, paso_id, titulo, saludo, fuera, horario, privacidad, responsable_id, activo, creado_por)
    values (p_cuenta, (p ->> 'empresa_id')::uuid, (p ->> 'embudo_id')::uuid, (p ->> 'paso_id')::uuid, btrim(p ->> 'titulo'), btrim(p ->> 'saludo'), btrim(p ->> 'fuera'), v_h, v_priv, (p ->> 'responsable_id')::uuid,
            coalesce((p ->> 'activo')::boolean, false), auth.uid()) returning id into v_id;
  else
    update public.conta_crm_chat_web set company_id = (p ->> 'empresa_id')::uuid, embudo_id = (p ->> 'embudo_id')::uuid, paso_id = (p ->> 'paso_id')::uuid, titulo = btrim(p ->> 'titulo'), saludo = btrim(p ->> 'saludo'),
           fuera = btrim(p ->> 'fuera'), horario = v_h, privacidad = v_priv, responsable_id = (p ->> 'responsable_id')::uuid, activo = coalesce((p ->> 'activo')::boolean, activo) where id = v_id;
  end if;
  return v_id;
end $$;
revoke all on function public.conta_crm_chat_web_guardar(uuid, jsonb) from public, anon;
grant execute on function public.conta_crm_chat_web_guardar(uuid, jsonb) to authenticated;

-- Lo que ve quien contesta: si sigue en la web, desde qué página escribe y si se le puede seguir por correo.
create or replace function public.conta_crm_chat_web_estado(p_conversacion uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('en_linea', v.visto_at > now() - interval '45 seconds', 'visto_at', v.visto_at, 'pagina', v.pagina, 'correo', v.correo, 'telefono', v.telefono,
           -- Por correo solo si es el de su ficha: es a ese al que sale.
           'por_correo', v.correo is not null and v.correo = r.correo)
    from public.conta_crm_chat_visita v join public.conta_crm_canal_conversacion c on c.id = v.conversacion_id left join public.conta_crm_registro r on r.id = c.registro_id
   where v.conversacion_id = p_conversacion and public.belongs_to_account(v.account_id) and public._conta_crm_conv_veo(p_conversacion)
$$;
revoke all on function public.conta_crm_chat_web_estado(uuid) from public, anon;
grant execute on function public.conta_crm_chat_web_estado(uuid) to authenticated;

create or replace function public.conta_crm_chat_web_responder(p_conversacion uuid, p_texto text) returns uuid
language plpgsql security definer set search_path = public as $$
declare c record; v_id uuid; v_texto text := btrim(coalesce(p_texto, ''));
begin
  select cv.* into c from public.conta_crm_canal_conversacion cv join public.conta_crm_chat_visita v on v.conversacion_id = cv.id where cv.id = p_conversacion for update of cv;
  if c.id is null or auth.uid() is null or not public.belongs_to_account(c.account_id) or not public._conta_crm_conv_veo(c.id) then raise exception 'Esa conversación no es de tu cuenta.' using errcode = '42501'; end if;
  if length(v_texto) not between 1 and 4000 then raise exception 'Escribe la respuesta, de hasta 4.000 letras.' using errcode = '22023'; end if;
  insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, tipo, texto, estado, creado_por, origen, enviado_at, momento_at)
  values (c.account_id, c.id, 'salida', 'texto', v_texto, 'enviado', auth.uid(), 'persona', clock_timestamp(), clock_timestamp()) returning id into v_id;
  update public.conta_crm_canal_conversacion set estado = 'contestada', ultima_salida_at = clock_timestamp(), responsable = coalesce(responsable, auth.uid()) where id = c.id;
  return v_id;
end $$;
revoke all on function public.conta_crm_chat_web_responder(uuid, text) from public, anon;
grant execute on function public.conta_crm_chat_web_responder(uuid, text) to authenticated;

-- ── 3 · Para quien visita la web, sin cuenta ──
create or replace function public.conta_crm_chat_web_ver(p_chat text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c public.conta_crm_chat_web; co public.company;
begin
  select * into c from public.conta_crm_chat_web where token = p_chat and archivado_at is null and activo;
  if c.id is null then return jsonb_build_object('estado', 'cerrado'); end if;
  select * into co from public.company where id = c.company_id;
  return jsonb_build_object('estado', 'abierto', 'empresa', coalesce(nullif(trim(co.trade_name), ''), co.legal_name), 'color', co.color, 'titulo', c.titulo, 'privacidad', c.privacidad,
    'hay_alguien', public._chw1_abierto(c.id), 'saludo', case when public._chw1_abierto(c.id) then c.saludo else c.fuera end);
end $$;
revoke all on function public.conta_crm_chat_web_ver(text) from public;
grant execute on function public.conta_crm_chat_web_ver(text) to anon, authenticated, service_role;

-- Los avisos de un mensaje que entra: al primero de una espera, y otra vez si pasan cinco minutos.
create or replace function public._chw1_entra(p_conversacion uuid, p_texto text, p_quien uuid) returns void
language plpgsql security definer set search_path = public as $$
declare c record; v_quien uuid; v_antes timestamptz;
begin
  select * into c from public.conta_crm_canal_conversacion where id = p_conversacion for update;
  v_antes := case when c.estado = 'sin_contestar' then c.ultima_entrada_at end;
  insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, tipo, texto, estado, origen, momento_at)
  values (c.account_id, c.id, 'entrada', 'texto', p_texto, 'recibido', 'web', clock_timestamp());
  update public.conta_crm_canal_conversacion set estado = 'sin_contestar', ultima_entrada_at = clock_timestamp(), avisada_at = null where id = c.id;
  if v_antes is not null and v_antes > now() - interval '5 minutes' then return; end if;
  v_quien := coalesce(c.responsable, (select r.responsable_id from public.conta_crm_registro r where r.id = c.registro_id), p_quien);
  if v_quien is not null then
    perform public._conta_crm_avisar(c.account_id, v_quien, format('%s escribe por el chat de la web: %s', coalesce(c.nombre, c.contacto), left(regexp_replace(p_texto, '\s+', ' ', 'g'), 200)), 'conversacion', c.id, c.registro_id);
  end if;
end $$;
revoke all on function public._chw1_entra(uuid, text, uuid) from public, anon, authenticated;

create or replace function public.conta_crm_chat_web_empezar(p_chat text, p_nombre text, p_contacto text, p_texto text, p_acepto boolean, p_pagina text default null, p_trampa text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  c public.conta_crm_chat_web; g public.conta_crm_registro; e public.conta_crm_embudo; v_h json; v_ip text; v_llave text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  v_nombre text := btrim(regexp_replace(coalesce(p_nombre, ''), '\s+', ' ', 'g')); v_texto text := btrim(coalesce(p_texto, '')); v_correo text; v_tel text; v_conv uuid; v_antes text := current_setting('conta_crm.origen', true);
begin
  select * into c from public.conta_crm_chat_web where token = p_chat and archivado_at is null and activo;
  if c.id is null then raise exception 'Este chat ya no está abierto.' using errcode = '22023'; end if;
  if coalesce(p_trampa, '') <> '' then return jsonb_build_object('llave', v_llave); end if;
  if length(v_nombre) not between 2 and 100 then raise exception 'Escribe tu nombre.' using errcode = '22023'; end if;
  if length(v_texto) not between 1 and 2000 then raise exception 'Escribe tu mensaje, de hasta 2.000 letras.' using errcode = '22023'; end if;
  if p_contacto like '%@%' then
    v_correo := public._conta_crm_correo(p_contacto);
    if v_correo !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]{2,}$' or length(v_correo) > 200 then raise exception 'Revisa el correo.' using errcode = '22023'; end if;
  else
    v_tel := public._conta_crm_tel(p_contacto);
    if v_tel is null or v_tel !~ '^\+[0-9]{8,15}$' then raise exception 'Escribe tu correo o tu teléfono, para poder contestarte si te vas.' using errcode = '22023'; end if;
  end if;
  if p_acepto is not true then raise exception 'Marca que aceptas que tratemos tus datos para atenderte.' using errcode = '22023'; end if;
  begin v_h := nullif(current_setting('request.headers', true), '')::json; exception when others then v_h := null; end;
  v_ip := nullif(left(btrim(split_part(coalesce(v_h->>'x-forwarded-for', v_h->>'x-real-ip', ''), ',', 1)), 64), '');
  if (select count(*) from public.conta_crm_chat_visita v where v.chat_id = c.id and v.creado_at > now() - interval '1 hour') >= 120
     or (v_ip is not null and (select count(*) from public.conta_crm_chat_visita v where v.chat_id = c.id and v.ip = v_ip and v.creado_at > now() - interval '1 hour') >= 6) then
    raise exception 'Ahora mismo no podemos recibir más. Prueba dentro de una hora.' using errcode = '53400';
  end if;

  -- Su ficha: la abierta de este embudo con su correo o su teléfono; si no, una nueva. Lo que ya estaba escrito en ella no lo cambia quien pase.
  select * into e from public.conta_crm_embudo where id = c.embudo_id;
  perform pg_advisory_xact_lock(hashtextextended('chw1:' || c.id || coalesce(v_tel, v_correo), 0));
  select r.* into g from public.conta_crm_registro r join public.conta_crm_paso s on s.id = r.paso_id
   where r.account_id = c.account_id and r.embudo_id = c.embudo_id and r.archivado_at is null and s.cierre is null and (r.telefono = v_tel or r.correo = v_correo)
   order by r.ultima_actividad_at desc limit 1;
  perform set_config('conta_crm.origen', 'automatizacion', true);
  if g.id is null then
    insert into public.conta_crm_registro (account_id, objeto_id, embudo_id, paso_id, titulo, telefono, correo, origen, responsable_id)
    values (c.account_id, e.objeto_id, c.embudo_id, c.paso_id, v_nombre, v_tel, v_correo, 'chat web', c.responsable_id) returning * into g;
  end if;
  -- Una conversación por visita: quien escriba con el correo de otro no ve lo que se habló con él.
  insert into public.conta_crm_canal_conversacion (account_id, canal, contacto, nombre, registro_id, estado)
  values (c.account_id, 'web', coalesce(v_correo, v_tel) || ' #' || left(v_llave, 8), v_nombre, g.id, 'contestada') returning id into v_conv;
  insert into public.conta_crm_chat_visita (account_id, chat_id, conversacion_id, llave, correo, telefono, pagina, ip, navegador)
  values (c.account_id, c.id, v_conv, encode(sha256(convert_to(v_llave, 'UTF8')), 'hex'), v_correo, v_tel, case when p_pagina ~ '^https?://' then left(p_pagina, 500) end, v_ip, left(v_h->>'user-agent', 300));
  insert into public.conta_crm_actividad (account_id, registro_id, tipo, datos, origen)
  values (c.account_id, g.id, 'sistema', jsonb_build_object('chat_web', v_conv, 'texto', left(format('%s ha escrito por el chat de la web: %s', v_nombre, v_texto), 1000)), 'chat web');
  perform public._chw1_entra(v_conv, v_texto, coalesce(c.responsable_id, c.creado_por));
  perform set_config('conta_crm.origen', coalesce(v_antes, ''), true);
  return jsonb_build_object('llave', v_llave);
end $$;
revoke all on function public.conta_crm_chat_web_empezar(text, text, text, text, boolean, text, text) from public;
grant execute on function public.conta_crm_chat_web_empezar(text, text, text, text, boolean, text, text) to anon, authenticated, service_role;

-- Seguir: con texto, escribe; sin él, solo pregunta. p_mira: tiene el chat a la vista, y lo contestado queda leído. Devuelve los mensajes de su visita y de ninguna otra.
create or replace function public.conta_crm_chat_web_seguir(p_llave text, p_texto text default null, p_mira boolean default true) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v public.conta_crm_chat_visita; c public.conta_crm_chat_web; v_texto text := btrim(coalesce(p_texto, ''));
begin
  select * into v from public.conta_crm_chat_visita where llave = encode(sha256(convert_to(coalesce(p_llave, ''), 'UTF8')), 'hex');
  select * into c from public.conta_crm_chat_web where id = v.chat_id and archivado_at is null and activo;
  -- Pasados 30 días sin entrar, se empieza otra: el despacho conserva la suya.
  if c.id is null or v.visto_at < now() - interval '30 days' then return jsonb_build_object('estado', 'cerrado'); end if;
  if p_texto is not null then
    if length(v_texto) not between 1 and 2000 then raise exception 'Escribe tu mensaje, de hasta 2.000 letras.' using errcode = '22023'; end if;
    if (select count(*) from public.conta_crm_canal_mensaje m where m.conversacion_id = v.conversacion_id and m.direccion = 'entrada' and m.momento_at > now() - interval '5 minutes') >= 20
       or (select count(*) from public.conta_crm_canal_mensaje m where m.conversacion_id = v.conversacion_id and m.direccion = 'entrada') >= 500 then
      raise exception 'Vas muy deprisa. Espera unos minutos y sigue.' using errcode = '53400';
    end if;
    perform public._chw1_entra(v.conversacion_id, v_texto, coalesce(c.responsable_id, c.creado_por));
  end if;
  if v.visto_at < now() - interval '15 seconds' then update public.conta_crm_chat_visita set visto_at = now() where id = v.id; end if;
  if p_mira then update public.conta_crm_canal_mensaje set estado = 'leido', leido_at = now() where conversacion_id = v.conversacion_id and direccion = 'salida' and estado = 'enviado'; end if;
  return jsonb_build_object('estado', 'abierto', 'hay_alguien', public._chw1_abierto(c.id), 'mensajes', coalesce((
    select jsonb_agg(jsonb_build_object('id', m.id, 'mio', m.direccion = 'entrada', 'texto', m.texto, 'at', m.momento_at,
             -- De quien contesta, solo el nombre de pila.
             'quien', case when m.direccion = 'salida' then split_part(public._conta_crm_canal_firma_de(m.account_id, m.creado_por), ' ', 1) end) order by m.momento_at)
      from (select * from public.conta_crm_canal_mensaje x where x.conversacion_id = v.conversacion_id order by x.momento_at desc limit 200) m), '[]'::jsonb));
end $$;
revoke all on function public.conta_crm_chat_web_seguir(text, text, boolean) from public;
grant execute on function public.conta_crm_chat_web_seguir(text, text, boolean) to anon, authenticated, service_role;
