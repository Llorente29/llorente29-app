-- supabase/migrations/20261214T1605_crm21_chat2.sql
--
-- CRM21 · Chat interno, fase 2 (mapa del CRM, apartado 14; la fase 1 es la CRM20, #1178). Esta es la parte que SOLO
-- AÑADE (va de verdad a staging desde la rama); la 1606 cambia en caliente lo común (los avisos de un hilo y el reloj
-- de cada minuto) y va detrás.
--
-- Qué trae (lo pidió Julio el 14/12: «el chat más práctico y con más herramientas de trabajo, mejor que Slack o Teams
-- y unido al CRM»):
--   1. GUARDADOS CON RECORDATORIO. Cualquiera guarda un mensaje de un chat suyo para luego, con nota y, si quiere, con
--      hora de recordatorio. A esa hora le llega un aviso del CRM que abre el chat. Se marca «Hecho» (y se deshace).
--      Lo guardado es de cada persona: nadie ve lo que guardan los demás.
--   2. PROGRAMAR ENVÍOS. Escribir ahora y que salga a una hora (mañana a las 9, el lunes…). Hasta que sale, solo lo ve
--      quien lo escribió: lo cambia, lo cancela o lo envía ya. Al salir es un mensaje normal suyo (con sus menciones y
--      avisos). Si a esa hora ya no está en el chat o el grupo está archivado, no sale y se le avisa (regla 8).
--   3. HILOS DE RESPUESTA. Responder «en hilo» a un mensaje: la respuesta cuelga de él (respuesta_a + datos.en_hilo) y
--      no llena el chat; debajo del mensaje sale «3 respuestas · última 10:42». Avisa a quien escribió el mensaje y a
--      quien ya respondió en el hilo (la 1606). Sin columna nueva: son los comentarios comunes de CRM05.
--   4. ENCUESTAS RÁPIDAS. Un mensaje con datos.encuesta = {pregunta, opciones[2..10], multiple}. Se vota y se cambia el
--      voto; se ve quién ha votado qué y QUIÉN FALTA por votar (lo que Slack y Teams no dan de serie). Quien la creó la
--      cierra o la reabre.
-- Las tablas solo se escriben con las funciones de abajo (security definer, con sus comprobaciones): la RLS es de
-- solo lectura. Nada en el camino del pedido. El real lo lanza Julio.
--
-- Vuelta atrás: supabase/vuelta-atras/20261214T1605_crm21_chat2.down.sql (después de la de la 1606).

-- ── 1 · Las tablas ───────────────────────────────────────────────────────────────────────────────────────────────

create table if not exists public.conta_crm_chat_guardado (
  user_id uuid not null default auth.uid(),
  comentario_id uuid not null references public.conta_crm_comentario(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  chat_id uuid not null references public.conta_crm_chat(id) on delete cascade,
  nota text check (nota is null or length(nota) <= 500),
  recordar_at timestamptz,
  avisado_at timestamptz,
  hecho_at timestamptz,
  creado_at timestamptz not null default now(),
  primary key (user_id, comentario_id)
);
create index if not exists conta_crm_chat_guardado_recordar_idx on public.conta_crm_chat_guardado (recordar_at)
  where recordar_at is not null and avisado_at is null and hecho_at is null;
comment on table public.conta_crm_chat_guardado is
  'CRM21 · Mensajes de chat que cada persona guarda para luego, con nota y recordatorio (aviso a su hora). Solo los ve quien los guarda. Se escribe con conta_crm_chat_guardar/_guardado_*.';

create table if not exists public.conta_crm_chat_programado (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  chat_id uuid not null references public.conta_crm_chat(id) on delete cascade,
  autor_id uuid not null default auth.uid(),
  texto text not null check (length(texto) between 1 and 20000),
  menciones uuid[] not null default '{}'::uuid[],
  respuesta_a uuid references public.conta_crm_comentario(id) on delete set null,
  datos jsonb not null default '{}'::jsonb check (jsonb_typeof(datos) = 'object'),
  enviar_at timestamptz not null,
  enviado_at timestamptz,
  comentario_id uuid references public.conta_crm_comentario(id) on delete set null,
  cancelado_at timestamptz,
  fallo text,
  creado_at timestamptz not null default now()
);
create index if not exists conta_crm_chat_programado_cola_idx on public.conta_crm_chat_programado (enviar_at)
  where enviado_at is null and cancelado_at is null and fallo is null;
create index if not exists conta_crm_chat_programado_autor_idx on public.conta_crm_chat_programado (autor_id, account_id);
comment on table public.conta_crm_chat_programado is
  'CRM21 · Mensajes de chat escritos para salir a una hora. Hasta que salen solo los ve su autor. Los envía conta_crm_chat_minuto (pg_cron, cada minuto).';

create table if not exists public.conta_crm_chat_voto (
  comentario_id uuid not null references public.conta_crm_comentario(id) on delete cascade,
  user_id uuid not null default auth.uid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  opciones smallint[] not null check (cardinality(opciones) between 1 and 10),
  votado_at timestamptz not null default now(),
  primary key (comentario_id, user_id)
);
comment on table public.conta_crm_chat_voto is
  'CRM21 · Votos de las encuestas rápidas del chat (el mensaje lleva datos.encuesta). Se escribe con conta_crm_chat_votar.';

alter table public.conta_crm_chat_guardado enable row level security;
drop policy if exists conta_crm_chat_guardado_mio on public.conta_crm_chat_guardado;
create policy conta_crm_chat_guardado_mio on public.conta_crm_chat_guardado for select to authenticated
  using (user_id = (select auth.uid()));

alter table public.conta_crm_chat_programado enable row level security;
drop policy if exists conta_crm_chat_programado_mio on public.conta_crm_chat_programado;
create policy conta_crm_chat_programado_mio on public.conta_crm_chat_programado for select to authenticated
  using (autor_id = (select auth.uid()));

alter table public.conta_crm_chat_voto enable row level security;
drop policy if exists conta_crm_chat_voto_ver on public.conta_crm_chat_voto;
create policy conta_crm_chat_voto_ver on public.conta_crm_chat_voto for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[])
         and exists (select 1 from public.conta_crm_comentario c where c.id = comentario_id and c.objeto_id in (select public._conta_crm_mis_chats())));

revoke all on public.conta_crm_chat_guardado, public.conta_crm_chat_programado, public.conta_crm_chat_voto from anon;
revoke insert, update, delete on public.conta_crm_chat_guardado, public.conta_crm_chat_programado, public.conta_crm_chat_voto from authenticated;
grant select on public.conta_crm_chat_guardado, public.conta_crm_chat_programado, public.conta_crm_chat_voto to authenticated;

-- ── 2 · Comprobaciones comunes ───────────────────────────────────────────────────────────────────────────────────

-- Un mensaje de un chat en el que estoy (devuelve su chat; si no, para con un error claro).
create or replace function public._conta_crm_chat_mensaje_mio(p_comentario uuid) returns uuid
language plpgsql stable security definer set search_path = public as $$
declare v_chat uuid;
begin
  select c.objeto_id into v_chat from public.conta_crm_comentario c
   where c.id = p_comentario and c.objeto = 'chat' and c.tipo = 'mensaje' and c.borrado_at is null;
  if v_chat is null or not public._conta_crm_chat_veo(v_chat) then
    raise exception 'CRM: ese mensaje no existe o no estás en su chat.' using errcode = 'P0002';
  end if;
  return v_chat;
end $$;

-- «a las 09:00 del lunes 15/12» en hora de Madrid (los textos de lo hecho, regla 8).
create or replace function public._conta_crm_chat_cuando(p_at timestamptz) returns text
language sql stable set search_path = public as $$
  select case
    when (p_at at time zone 'Europe/Madrid')::date = (now() at time zone 'Europe/Madrid')::date
      then 'hoy a las ' || to_char(p_at at time zone 'Europe/Madrid', 'HH24:MI')
    when (p_at at time zone 'Europe/Madrid')::date = (now() at time zone 'Europe/Madrid')::date + 1
      then 'mañana a las ' || to_char(p_at at time zone 'Europe/Madrid', 'HH24:MI')
    else 'el ' || to_char(p_at at time zone 'Europe/Madrid', 'DD/MM') || ' a las ' || to_char(p_at at time zone 'Europe/Madrid', 'HH24:MI') end
$$;

-- ── 3 · Guardados con recordatorio ───────────────────────────────────────────────────────────────────────────────

-- Guardar (o cambiar lo guardado): nota y hora de recordatorio (null = sin recordatorio). Cambiar la hora vuelve a
-- armar el aviso y lo saca de «Hecho».
create or replace function public.conta_crm_chat_guardar(p_comentario uuid, p_recordar_at timestamptz default null, p_nota text default null)
returns text language plpgsql security definer set search_path = public as $$
declare v_chat uuid; v_cuenta uuid;
begin
  v_chat := public._conta_crm_chat_mensaje_mio(p_comentario);
  select account_id into v_cuenta from public.conta_crm_chat where id = v_chat;
  if p_recordar_at is not null and p_recordar_at < now() - interval '1 minute' then
    raise exception 'CRM: esa hora ya ha pasado; elige una que esté por venir.' using errcode = '22023';
  end if;
  insert into public.conta_crm_chat_guardado (user_id, comentario_id, account_id, chat_id, nota, recordar_at)
  values (auth.uid(), p_comentario, v_cuenta, v_chat, nullif(btrim(p_nota), ''), p_recordar_at)
  on conflict (user_id, comentario_id) do update
    set nota = coalesce(nullif(btrim(p_nota), ''), public.conta_crm_chat_guardado.nota),
        recordar_at = excluded.recordar_at, avisado_at = null, hecho_at = null;
  return case when p_recordar_at is null then 'Guardado para luego. Lo tienes en «Guardados».'
              else 'Guardado. Te lo recuerdo ' || public._conta_crm_chat_cuando(p_recordar_at) || '.' end;
end $$;

-- Quitar de guardados.
create or replace function public.conta_crm_chat_guardado_quitar(p_comentario uuid) returns text
language plpgsql security definer set search_path = public as $$
declare v_n int;
begin
  delete from public.conta_crm_chat_guardado where user_id = auth.uid() and comentario_id = p_comentario;
  get diagnostics v_n = row_count;
  return case when v_n > 0 then 'Quitado de «Guardados».' else 'Ese mensaje no estaba guardado.' end;
end $$;

-- Marcar hecho (o volver a pendiente).
create or replace function public.conta_crm_chat_guardado_hecho(p_comentario uuid, p_hecho boolean default true) returns text
language plpgsql security definer set search_path = public as $$
declare v_n int;
begin
  update public.conta_crm_chat_guardado set hecho_at = case when p_hecho then now() end
   where user_id = auth.uid() and comentario_id = p_comentario;
  get diagnostics v_n = row_count;
  if v_n = 0 then raise exception 'CRM: ese mensaje no está en tus guardados.' using errcode = 'P0002'; end if;
  return case when p_hecho then 'Marcado como hecho.' else 'Vuelve a estar pendiente.' end;
end $$;

-- Mis guardados de una cuenta: primero lo pendiente (el recordatorio más cercano arriba), luego lo hecho. Si ya no
-- estoy en el chat o el mensaje se borró, sale igual con su motivo (regla 7: no se esconde).
create or replace function public.conta_crm_chat_guardados(p_cuenta uuid)
returns table (comentario_id uuid, chat_id uuid, chat text, autor_id uuid, autor text, texto text, mensaje_at timestamptz,
               nota text, recordar_at timestamptz, avisado_at timestamptz, hecho_at timestamptz, creado_at timestamptz, motivo text)
language sql stable security definer set search_path = public as $$
  select g.comentario_id, g.chat_id, public._conta_crm_chat_nombre(g.chat_id), c.autor_id,
         public._conta_crm_persona_nombre(c.account_id, c.autor_id),
         case when c.borrado_at is null and public._conta_crm_chat_veo(g.chat_id) then c.texto end,
         c.creado_at, g.nota, g.recordar_at, g.avisado_at, g.hecho_at, g.creado_at,
         case when c.borrado_at is not null then 'Quien lo escribió lo ha borrado.'
              when not public._conta_crm_chat_veo(g.chat_id) then 'Ya no estás en ese chat.' end
    from public.conta_crm_chat_guardado g
    join public.conta_crm_comentario c on c.id = g.comentario_id
   where g.user_id = auth.uid() and g.account_id = p_cuenta and p_cuenta = any (public.current_user_account_ids()::uuid[])
   order by (g.hecho_at is not null), g.recordar_at nulls last, g.creado_at desc
$$;

-- ── 4 · Programar envíos ─────────────────────────────────────────────────────────────────────────────────────────

-- Programar un mensaje. p_extra: {menciones: [], respuesta_a, datos: {enlaces, en_hilo, encuesta}}. Devuelve su id.
create or replace function public.conta_crm_chat_programar(p_chat uuid, p_texto text, p_enviar_at timestamptz, p_extra jsonb default '{}'::jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid; v_id uuid; v_resp uuid; v_datos jsonb;
begin
  if not public._conta_crm_chat_veo(p_chat) then raise exception 'CRM: ese chat no existe o no estás en él.' using errcode = 'P0002'; end if;
  select account_id into v_cuenta from public.conta_crm_chat where id = p_chat and archivado_at is null;
  if v_cuenta is null then raise exception 'CRM: este grupo está archivado.' using errcode = '22023'; end if;
  if nullif(btrim(p_texto), '') is null then raise exception 'CRM: escribe el mensaje.' using errcode = '22023'; end if;
  if p_enviar_at is null or p_enviar_at < now() + interval '1 minute' then
    raise exception 'CRM: elige una hora a partir del minuto que viene.' using errcode = '22023';
  end if;
  if p_enviar_at > now() + interval '365 days' then raise exception 'CRM: como mucho, a un año vista.' using errcode = '22023'; end if;
  v_resp := nullif(p_extra ->> 'respuesta_a', '')::uuid;
  if v_resp is not null and not exists (select 1 from public.conta_crm_comentario c where c.id = v_resp and c.objeto = 'chat' and c.objeto_id = p_chat) then
    raise exception 'CRM: esa respuesta no es de este chat.' using errcode = '22023';
  end if;
  v_datos := case when jsonb_typeof(p_extra -> 'datos') = 'object' then p_extra -> 'datos' else '{}'::jsonb end;
  insert into public.conta_crm_chat_programado (account_id, chat_id, texto, menciones, respuesta_a, datos, enviar_at)
  values (v_cuenta, p_chat, left(btrim(p_texto), 20000),
          coalesce((select array_agg(distinct e::uuid) from jsonb_array_elements_text(coalesce(p_extra -> 'menciones', '[]')) e), '{}'),
          v_resp, v_datos, p_enviar_at)
  returning id into v_id;
  return v_id;
end $$;

-- Cambiar el texto o la hora de uno mío que aún no ha salido.
create or replace function public.conta_crm_chat_programado_cambiar(p_id uuid, p_texto text default null, p_enviar_at timestamptz default null)
returns text language plpgsql security definer set search_path = public as $$
declare r record;
begin
  select * into r from public.conta_crm_chat_programado where id = p_id and autor_id = auth.uid() for update;
  if r.id is null then raise exception 'CRM: ese mensaje programado no es tuyo o no existe.' using errcode = 'P0002'; end if;
  if r.enviado_at is not null then raise exception 'CRM: ese mensaje ya ha salido.' using errcode = '22023'; end if;
  if r.cancelado_at is not null then raise exception 'CRM: ese mensaje está cancelado.' using errcode = '22023'; end if;
  if p_enviar_at is not null and p_enviar_at < now() + interval '1 minute' then
    raise exception 'CRM: elige una hora a partir del minuto que viene.' using errcode = '22023';
  end if;
  if p_texto is not null and nullif(btrim(p_texto), '') is null then raise exception 'CRM: el mensaje no puede quedar vacío.' using errcode = '22023'; end if;
  update public.conta_crm_chat_programado
     set texto = coalesce(left(btrim(p_texto), 20000), texto), enviar_at = coalesce(p_enviar_at, enviar_at), fallo = null
   where id = p_id;
  return 'Cambiado. Saldrá ' || public._conta_crm_chat_cuando(coalesce(p_enviar_at, r.enviar_at)) || '.';
end $$;

-- Cancelar (o deshacer la cancelación de) uno mío que aún no ha salido.
create or replace function public.conta_crm_chat_programado_cancelar(p_id uuid, p_cancelar boolean default true)
returns text language plpgsql security definer set search_path = public as $$
declare r record;
begin
  select * into r from public.conta_crm_chat_programado where id = p_id and autor_id = auth.uid() for update;
  if r.id is null then raise exception 'CRM: ese mensaje programado no es tuyo o no existe.' using errcode = 'P0002'; end if;
  if r.enviado_at is not null then raise exception 'CRM: ese mensaje ya ha salido; si hace falta, bórralo en el chat.' using errcode = '22023'; end if;
  if p_cancelar then
    update public.conta_crm_chat_programado set cancelado_at = coalesce(cancelado_at, now()) where id = p_id;
    return 'Cancelado: no saldrá.';
  end if;
  if r.enviar_at < now() + interval '1 minute' then
    update public.conta_crm_chat_programado set cancelado_at = null, enviar_at = now() + interval '1 minute' where id = p_id;
  else
    update public.conta_crm_chat_programado set cancelado_at = null where id = p_id;
  end if;
  return 'Vuelve a estar programado.';
end $$;

-- Lo que hace de verdad el envío (lo llaman «Enviar ya» y el reloj). Escribe el mensaje a nombre de su autor; si ya no
-- puede (no está en el chat, grupo archivado), lo deja con su fallo y le avisa. Devuelve el comentario o null.
create or replace function public._conta_crm_chat_programado_salir(p_id uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare r record; v_com uuid; v_fallo text;
begin
  select * into r from public.conta_crm_chat_programado where id = p_id for update skip locked;
  if r.id is null or r.enviado_at is not null or r.cancelado_at is not null then return null; end if;
  if exists (select 1 from public.conta_crm_chat c where c.id = r.chat_id and c.archivado_at is not null) then
    v_fallo := 'El grupo está archivado.';
  elsif not (r.autor_id in (select public._conta_crm_chat_gente(r.chat_id))) then
    v_fallo := 'Ya no estás en ese chat.';
  end if;
  if v_fallo is null then
    begin
      insert into public.conta_crm_comentario (account_id, objeto, objeto_id, tipo, autor_id, texto, menciones, respuesta_a, datos)
      values (r.account_id, 'chat', r.chat_id, 'mensaje', r.autor_id, r.texto, r.menciones,
              case when exists (select 1 from public.conta_crm_comentario c where c.id = r.respuesta_a) then r.respuesta_a end,
              r.datos || jsonb_build_object('programado', true))
      returning id into v_com;
    exception when others then
      v_fallo := 'No se pudo enviar: ' || sqlerrm;
    end;
  end if;
  if v_fallo is not null then
    update public.conta_crm_chat_programado set fallo = left(v_fallo, 500) where id = p_id;
    insert into public.conta_crm_aviso (account_id, user_id, texto, objeto, objeto_id)
    values (r.account_id, r.autor_id, left('Tu mensaje programado no ha salido. ' || v_fallo || ' «' || left(r.texto, 120) || '»', 1000), 'chat', r.chat_id);
    return null;
  end if;
  update public.conta_crm_chat_programado set enviado_at = now(), comentario_id = v_com, fallo = null where id = p_id;
  return v_com;
end $$;

-- «Enviar ya» uno mío.
create or replace function public.conta_crm_chat_programado_enviar_ya(p_id uuid) returns text
language plpgsql security definer set search_path = public as $$
declare r record; v_com uuid;
begin
  select * into r from public.conta_crm_chat_programado where id = p_id and autor_id = auth.uid();
  if r.id is null then raise exception 'CRM: ese mensaje programado no es tuyo o no existe.' using errcode = 'P0002'; end if;
  if r.enviado_at is not null then return 'Ese mensaje ya había salido.'; end if;
  update public.conta_crm_chat_programado set cancelado_at = null, fallo = null where id = p_id;
  v_com := public._conta_crm_chat_programado_salir(p_id);
  if v_com is null then
    raise exception 'CRM: no ha salido. %', coalesce((select fallo from public.conta_crm_chat_programado where id = p_id), 'Inténtalo otra vez.') using errcode = '22023';
  end if;
  return 'Enviado ahora.';
end $$;

-- Mis programados de una cuenta (o de un chat): lo pendiente por hora, después lo que falló y lo cancelado, y lo que
-- salió en los últimos 7 días.
create or replace function public.conta_crm_chat_programados(p_cuenta uuid, p_chat uuid default null)
returns table (id uuid, chat_id uuid, chat text, texto text, menciones uuid[], respuesta_a uuid, datos jsonb, enviar_at timestamptz,
               enviado_at timestamptz, comentario_id uuid, cancelado_at timestamptz, fallo text, creado_at timestamptz, estado text)
language sql stable security definer set search_path = public as $$
  select p.id, p.chat_id, public._conta_crm_chat_nombre(p.chat_id), p.texto, p.menciones, p.respuesta_a, p.datos, p.enviar_at,
         p.enviado_at, p.comentario_id, p.cancelado_at, p.fallo, p.creado_at,
         case when p.enviado_at is not null then 'enviado' when p.cancelado_at is not null then 'cancelado'
              when p.fallo is not null then 'fallo' else 'pendiente' end
    from public.conta_crm_chat_programado p
   where p.autor_id = auth.uid() and p.account_id = p_cuenta and p_cuenta = any (public.current_user_account_ids()::uuid[])
     and (p_chat is null or p.chat_id = p_chat)
     and (p.enviado_at is null or p.enviado_at > now() - interval '7 days')
     and (p.cancelado_at is null or p.cancelado_at > now() - interval '7 days')
   order by case when p.enviado_at is null and p.cancelado_at is null and p.fallo is null then 0 when p.fallo is not null then 1 else 2 end,
            p.enviar_at
$$;

-- ── 5 · El reloj de cada minuto: salen los programados y llegan los recordatorios ───────────────────────────────

create or replace function public.conta_crm_chat_minuto(p_limite integer default 200) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_env int := 0; v_fal int := 0; v_rec int := 0; g record;
begin
  for v_id in select p.id from public.conta_crm_chat_programado p
               where p.enviado_at is null and p.cancelado_at is null and p.fallo is null and p.enviar_at <= now()
               order by p.enviar_at limit p_limite loop
    if public._conta_crm_chat_programado_salir(v_id) is not null then v_env := v_env + 1; else v_fal := v_fal + 1; end if;
  end loop;
  for g in select x.user_id, x.comentario_id, x.account_id, x.chat_id, x.nota, c.texto, c.borrado_at,
                  public._conta_crm_persona_nombre(c.account_id, c.autor_id) autor
             from public.conta_crm_chat_guardado x join public.conta_crm_comentario c on c.id = x.comentario_id
            where x.recordar_at <= now() and x.avisado_at is null and x.hecho_at is null
            order by x.recordar_at limit p_limite for update of x skip locked loop
    insert into public.conta_crm_aviso (account_id, user_id, texto, objeto, objeto_id)
    values (g.account_id, g.user_id,
            left('Recordatorio: ' || coalesce(g.nota || ' · ', '')
                 || case when g.borrado_at is null then coalesce(g.autor, 'Alguien') || ': «' || left(g.texto, 160) || '»' else 'un mensaje que ya se borró' end, 1000),
            'chat', g.chat_id);
    update public.conta_crm_chat_guardado set avisado_at = now() where user_id = g.user_id and comentario_id = g.comentario_id;
    v_rec := v_rec + 1;
  end loop;
  return jsonb_build_object('enviados', v_env, 'fallidos', v_fal, 'recordatorios', v_rec);
end $$;

-- ── 6 · Hilos de respuesta ───────────────────────────────────────────────────────────────────────────────────────

-- Los hilos de un chat: por cada mensaje con respuestas en hilo, cuántas, quién y la última; y cuántas sin leer por mí
-- (de otro y posteriores a lo que leí del chat: la lectura es la del chat, la común de CRM05).
create or replace function public.conta_crm_chat_hilos(p_chat uuid)
returns table (raiz_id uuid, respuestas integer, gente uuid[], ultimo_at timestamptz, sin_leer integer)
language sql stable security definer set search_path = public as $$
  select r.respuesta_a, count(*)::int, array_agg(distinct r.autor_id) filter (where r.autor_id is not null), max(r.creado_at),
         count(*) filter (where r.autor_id is distinct from auth.uid()
                            and r.creado_at > coalesce((select l.leido_at from public.conta_crm_lectura l
                                                         where l.user_id = auth.uid() and l.objeto = 'chat' and l.objeto_id = p_chat), '-infinity'))::int
    from public.conta_crm_comentario r
   where public._conta_crm_chat_veo(p_chat) and r.objeto = 'chat' and r.objeto_id = p_chat and r.respuesta_a is not null
     and r.tipo = 'mensaje' and r.borrado_at is null and coalesce((r.datos ->> 'en_hilo')::boolean, false)
   group by r.respuesta_a
$$;

-- Un hilo entero: el mensaje y sus respuestas, en orden (con la misma forma que conta_crm_comentarios).
create or replace function public.conta_crm_chat_hilo(p_raiz uuid)
returns table (id uuid, tipo text, autor_id uuid, autor text, texto text, menciones uuid[], menciona_equipos text[], respuesta_a uuid,
               reacciones jsonb, datos jsonb, editado_at timestamptz, borrado_at timestamptz, creado_at timestamptz, archivos jsonb,
               objeto text, objeto_id uuid, leido_hasta timestamptz)
language sql stable security definer set search_path = public as $$
  with raiz as (select c.* from public.conta_crm_comentario c
                 where c.id = p_raiz and c.objeto = 'chat' and public._conta_crm_chat_veo(c.objeto_id))
  select c.id, c.tipo, c.autor_id, public._conta_crm_persona_nombre(c.account_id, c.autor_id), c.texto, c.menciones, c.menciona_equipos,
         c.respuesta_a, c.reacciones, c.datos, c.editado_at, c.borrado_at, c.creado_at,
         coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'nombre', a.nombre, 'ruta', a.ruta, 'tipo_mime', a.tipo_mime, 'bytes', a.bytes) order by a.creado_at)
                     from public.conta_crm_archivo a where a.comentario_id = c.id and a.borrado_at is null), '[]'),
         c.objeto, c.objeto_id,
         (select l.leido_at from public.conta_crm_lectura l where l.user_id = auth.uid() and l.objeto = 'chat' and l.objeto_id = c.objeto_id)
    from public.conta_crm_comentario c join raiz on c.objeto_id = raiz.objeto_id and c.objeto = 'chat'
   where c.id = raiz.id or (c.respuesta_a = raiz.id and coalesce((c.datos ->> 'en_hilo')::boolean, false))
   order by c.creado_at
   limit 1000
$$;

-- ── 7 · Encuestas rápidas ────────────────────────────────────────────────────────────────────────────────────────

-- La encuesta de un mensaje, comprobada: {pregunta, opciones[2..10], multiple, cerrada_at}.
create or replace function public._conta_crm_chat_encuesta(p_datos jsonb) returns jsonb
language sql immutable set search_path = public as $$
  select case when jsonb_typeof(p_datos -> 'encuesta') = 'object'
               and jsonb_typeof(p_datos -> 'encuesta' -> 'opciones') = 'array'
               and jsonb_array_length(p_datos -> 'encuesta' -> 'opciones') between 2 and 10
              then p_datos -> 'encuesta' end
$$;

-- Votar (o cambiar el voto). p_opciones: los números de las opciones, desde 0. Vacío = quitar mi voto.
create or replace function public.conta_crm_chat_votar(p_comentario uuid, p_opciones integer[]) returns text
language plpgsql security definer set search_path = public as $$
declare v_chat uuid; c record; v_enc jsonb; v_n int; v_ops smallint[];
begin
  v_chat := public._conta_crm_chat_mensaje_mio(p_comentario);
  select * into c from public.conta_crm_comentario where id = p_comentario;
  v_enc := public._conta_crm_chat_encuesta(c.datos);
  if v_enc is null then raise exception 'CRM: ese mensaje no es una encuesta.' using errcode = '22023'; end if;
  if nullif(v_enc ->> 'cerrada_at', '') is not null then raise exception 'CRM: la encuesta está cerrada.' using errcode = '22023'; end if;
  v_n := jsonb_array_length(v_enc -> 'opciones');
  select coalesce(array_agg(distinct o::smallint order by o::smallint), '{}') into v_ops from unnest(coalesce(p_opciones, '{}')) o;
  if exists (select 1 from unnest(v_ops) o where o < 0 or o >= v_n) then raise exception 'CRM: esa opción no existe.' using errcode = '22023'; end if;
  if cardinality(v_ops) > 1 and not coalesce((v_enc ->> 'multiple')::boolean, false) then
    raise exception 'CRM: en esta encuesta se elige una sola opción.' using errcode = '22023';
  end if;
  if cardinality(v_ops) = 0 then
    delete from public.conta_crm_chat_voto where comentario_id = p_comentario and user_id = auth.uid();
    return 'Has quitado tu voto.';
  end if;
  insert into public.conta_crm_chat_voto (comentario_id, user_id, account_id, opciones)
  values (p_comentario, auth.uid(), c.account_id, v_ops)
  on conflict (comentario_id, user_id) do update set opciones = excluded.opciones, votado_at = now();
  return 'Votado: ' || (select string_agg(v_enc -> 'opciones' ->> o, ', ' order by o) from unnest(v_ops) o) || '.';
end $$;

-- Cerrar (o reabrir) una encuesta: solo quien la creó.
create or replace function public.conta_crm_chat_encuesta_cerrar(p_comentario uuid, p_cerrar boolean default true) returns text
language plpgsql security definer set search_path = public as $$
declare c record;
begin
  perform public._conta_crm_chat_mensaje_mio(p_comentario);
  select * into c from public.conta_crm_comentario where id = p_comentario;
  if public._conta_crm_chat_encuesta(c.datos) is null then raise exception 'CRM: ese mensaje no es una encuesta.' using errcode = '22023'; end if;
  if c.autor_id is distinct from auth.uid() then raise exception 'CRM: la cierra quien la creó.' using errcode = '42501'; end if;
  update public.conta_crm_comentario
     set datos = jsonb_set(datos, '{encuesta,cerrada_at}', case when p_cerrar then to_jsonb(now()) else 'null'::jsonb end)
   where id = p_comentario;
  return case when p_cerrar then 'Encuesta cerrada: ya no se puede votar.' else 'Encuesta abierta otra vez.' end;
end $$;

-- Los votos de las encuestas de un chat: por mensaje, los votantes de cada opción ({"0": [usuarios], …}), mis
-- opciones y quién falta por votar (la gente del chat que no ha votado, sin quien la creó si no ha votado).
create or replace function public.conta_crm_chat_encuestas(p_chat uuid)
returns table (comentario_id uuid, votos jsonb, mias smallint[], votantes integer, faltan uuid[])
language sql stable security definer set search_path = public as $$
  select c.id,
         coalesce((select jsonb_object_agg(o::text, us) from (
             select o, jsonb_agg(v.user_id order by v.votado_at) us
               from public.conta_crm_chat_voto v cross join unnest(v.opciones) o where v.comentario_id = c.id group by o) t), '{}'),
         (select v.opciones from public.conta_crm_chat_voto v where v.comentario_id = c.id and v.user_id = auth.uid()),
         (select count(*)::int from public.conta_crm_chat_voto v where v.comentario_id = c.id),
         coalesce((select array_agg(g) from public._conta_crm_chat_gente(p_chat) g
                    where not exists (select 1 from public.conta_crm_chat_voto v where v.comentario_id = c.id and v.user_id = g)), '{}')
    from public.conta_crm_comentario c
   where public._conta_crm_chat_veo(p_chat) and c.objeto = 'chat' and c.objeto_id = p_chat and c.tipo = 'mensaje'
     and c.borrado_at is null and public._conta_crm_chat_encuesta(c.datos) is not null
$$;

-- ── 8 · Permisos de las funciones (uno a uno: un execute dinámico haría que esto no contara como «añade») ─────────
revoke all on function public._conta_crm_chat_mensaje_mio(uuid) from public, anon;
grant execute on function public._conta_crm_chat_mensaje_mio(uuid) to authenticated, service_role;
revoke all on function public._conta_crm_chat_cuando(timestamptz) from public, anon;
grant execute on function public._conta_crm_chat_cuando(timestamptz) to authenticated, service_role;
revoke all on function public.conta_crm_chat_guardar(uuid, timestamptz, text) from public, anon;
grant execute on function public.conta_crm_chat_guardar(uuid, timestamptz, text) to authenticated, service_role;
revoke all on function public.conta_crm_chat_guardado_quitar(uuid) from public, anon;
grant execute on function public.conta_crm_chat_guardado_quitar(uuid) to authenticated, service_role;
revoke all on function public.conta_crm_chat_guardado_hecho(uuid, boolean) from public, anon;
grant execute on function public.conta_crm_chat_guardado_hecho(uuid, boolean) to authenticated, service_role;
revoke all on function public.conta_crm_chat_guardados(uuid) from public, anon;
grant execute on function public.conta_crm_chat_guardados(uuid) to authenticated, service_role;
revoke all on function public.conta_crm_chat_programar(uuid, text, timestamptz, jsonb) from public, anon;
grant execute on function public.conta_crm_chat_programar(uuid, text, timestamptz, jsonb) to authenticated, service_role;
revoke all on function public.conta_crm_chat_programado_cambiar(uuid, text, timestamptz) from public, anon;
grant execute on function public.conta_crm_chat_programado_cambiar(uuid, text, timestamptz) to authenticated, service_role;
revoke all on function public.conta_crm_chat_programado_cancelar(uuid, boolean) from public, anon;
grant execute on function public.conta_crm_chat_programado_cancelar(uuid, boolean) to authenticated, service_role;
revoke all on function public._conta_crm_chat_programado_salir(uuid) from public, anon, authenticated;
grant execute on function public._conta_crm_chat_programado_salir(uuid) to service_role;
revoke all on function public.conta_crm_chat_programado_enviar_ya(uuid) from public, anon;
grant execute on function public.conta_crm_chat_programado_enviar_ya(uuid) to authenticated, service_role;
revoke all on function public.conta_crm_chat_programados(uuid, uuid) from public, anon;
grant execute on function public.conta_crm_chat_programados(uuid, uuid) to authenticated, service_role;
revoke all on function public.conta_crm_chat_minuto(integer) from public, anon, authenticated;
grant execute on function public.conta_crm_chat_minuto(integer) to service_role;
revoke all on function public.conta_crm_chat_hilos(uuid) from public, anon;
grant execute on function public.conta_crm_chat_hilos(uuid) to authenticated, service_role;
revoke all on function public.conta_crm_chat_hilo(uuid) from public, anon;
grant execute on function public.conta_crm_chat_hilo(uuid) to authenticated, service_role;
revoke all on function public._conta_crm_chat_encuesta(jsonb) from public, anon;
grant execute on function public._conta_crm_chat_encuesta(jsonb) to authenticated, service_role;
revoke all on function public.conta_crm_chat_votar(uuid, integer[]) from public, anon;
grant execute on function public.conta_crm_chat_votar(uuid, integer[]) to authenticated, service_role;
revoke all on function public.conta_crm_chat_encuesta_cerrar(uuid, boolean) from public, anon;
grant execute on function public.conta_crm_chat_encuesta_cerrar(uuid, boolean) to authenticated, service_role;
revoke all on function public.conta_crm_chat_encuestas(uuid) from public, anon;
grant execute on function public.conta_crm_chat_encuestas(uuid) to authenticated, service_role;
