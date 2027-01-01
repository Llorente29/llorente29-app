-- supabase/migrations/20270101T2130_1aspf2_mensajes_grupo.sql
--
-- MSJ1 · QUÉ MENSAJES ESPERAN RESPUESTA · Maqueta de «Mensajes» aprobada por Julio (01/01/2027): de lo que está sin contestar, qué espera
-- respuesta y qué no (documentos, gracias y confirmaciones, organismos, avisos y publicidad). SOLO AÑADE y NINGUNA PANTALLA lo usa todavía.
--
--   conta_crm_grupo_ajuste          una fila: el interruptor y el tope de lecturas por cuenta y día.
--   conta_crm_mensaje_grupo         un mensaje, una fila: su grupo, si lo dijo una regla o la IA y un motivo corto. Solo el servidor.
--   conta_crm_canal_grupo           una conversación, una fila, SOLO si no espera respuesta, y hasta qué mensaje vale. Así la lectura de las
--                                   pantallas, que se repite cada 30 segundos, no mira ni un mensaje.
--   conta_crm_mensajes_grupos(cuenta)            lo que leen las pantallas: las que no esperan. LA QUE NO SALE, ESPERA RESPUESTA.
--   conta_crm_grupo_reclamar / _guardar / _fallo solo el servidor (la edge conta-crm-mensaje-grupo).
--   pg_cron «conta-crm-grupos», cada 5 minutos: si no hay nada pendiente, no llama a nadie.
--
-- ANTE LA DUDA, ESPERA: sin leer, con fallo o con un mensaje nuevo, la conversación vuelve a «espera respuesta» sola.
-- No contesta, cierra, asigna ni marca como leída ninguna conversación; no crea tareas. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20270101T2130_1aspf2_mensajes_grupo.down.sql

create table if not exists public.conta_crm_grupo_ajuste (
  id boolean primary key default true check (id),
  activo boolean not null default true,
  tope_dia integer not null default 1500 check (tope_dia between 0 and 10000),
  cambiado_at timestamptz not null default now()
);
comment on table public.conta_crm_grupo_ajuste is 'MSJ1 · Una fila. activo = false: no se lee ningún mensaje más y todo lo nuevo cuenta como «espera respuesta».';
insert into public.conta_crm_grupo_ajuste (id) values (true) on conflict (id) do nothing;
alter table public.conta_crm_grupo_ajuste enable row level security;
revoke all on public.conta_crm_grupo_ajuste from anon, authenticated;
grant all on public.conta_crm_grupo_ajuste to service_role;

create table if not exists public.conta_crm_mensaje_grupo (
  mensaje_id uuid primary key references public.conta_crm_canal_mensaje(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  conversacion_id uuid not null references public.conta_crm_canal_conversacion(id) on delete cascade,
  grupo text check (grupo in ('espera', 'documentos', 'gracias', 'organismo', 'aviso')),
  por text check (por in ('regla', 'ia')),
  motivo text check (length(motivo) <= 200),
  modelo text, tokens_entrada integer, tokens_salida integer,
  intentos integer not null default 0,
  proximo_at timestamptz not null default now(),
  error text,
  leido_at timestamptz,
  creado_at timestamptz not null default now()
);
comment on table public.conta_crm_mensaje_grupo is 'MSJ1 · A qué grupo va cada mensaje recibido. Se lee una vez. grupo nulo: reclamado o con fallo (como mucho 3 intentos).';
create index if not exists conta_crm_mensaje_grupo_conversacion on public.conta_crm_mensaje_grupo (conversacion_id);
create index if not exists conta_crm_mensaje_grupo_dia on public.conta_crm_mensaje_grupo (account_id, creado_at);
alter table public.conta_crm_mensaje_grupo enable row level security;
revoke all on public.conta_crm_mensaje_grupo from anon, authenticated;
grant all on public.conta_crm_mensaje_grupo to service_role;

create table if not exists public.conta_crm_canal_grupo (
  conversacion_id uuid primary key references public.conta_crm_canal_conversacion(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  grupo text not null check (grupo in ('documentos', 'gracias', 'organismo', 'aviso')),
  hasta_at timestamptz not null,
  actualizado_at timestamptz not null default now()
);
comment on table public.conta_crm_canal_grupo is 'MSJ1 · Las conversaciones sin contestar que NO esperan respuesta, y hasta qué mensaje vale. Sin fila, o con un mensaje posterior, espera.';
create index if not exists conta_crm_canal_grupo_cuenta on public.conta_crm_canal_grupo (account_id);
alter table public.conta_crm_canal_grupo enable row level security;
revoke all on public.conta_crm_canal_grupo from anon, authenticated;
grant select on public.conta_crm_canal_grupo to authenticated;
grant all on public.conta_crm_canal_grupo to service_role;
drop policy if exists conta_crm_canal_grupo_leer on public.conta_crm_canal_grupo;
create policy conta_crm_canal_grupo_leer on public.conta_crm_canal_grupo for select to authenticated
  -- Solo las conversaciones que puede ver quien mira: pasa por la RLS de la conversación (su perfil, su cola, su gente).
  using (exists (select 1 from public.conta_crm_canal_conversacion c where c.id = conversacion_id));
-- El límite por perfil, el mismo que la bandeja (despacho · clientes).
insert into public.conta_acceso_recurso (tipo, recurso, modulo, apartado, nivel, propia, origen) values
  ('tabla', 'conta_crm_canal_grupo', 'despacho', 'clientes', 1, true, 'mano'),
  ('rpc', 'conta_crm_mensajes_grupos', 'despacho', 'clientes', 1, false, 'mano')
on conflict (tipo, recurso) do nothing;
drop policy if exists acc_limite on public.conta_crm_canal_grupo;
create policy acc_limite on public.conta_crm_canal_grupo as restrictive for all to authenticated
  using ((select public._acc_libre()) or (select public._acc_lee_tabla('conta_crm_canal_grupo')))
  with check ((select public._acc_libre()) or (select public._acc_lee_tabla('conta_crm_canal_grupo')));


-- ── Lo que leen las pantallas ───────────────────────────────────────────────────────────────────────────────────────

-- SECURITY INVOKER: la conversación pasa por su RLS, así que cada persona ve solo las suyas.
create or replace function public.conta_crm_mensajes_grupos(p_cuenta uuid)
returns table (id uuid, grupo text)
language sql stable security invoker set search_path = public as $$
  select g.conversacion_id, g.grupo
    from public.conta_crm_canal_grupo g
    join public.conta_crm_canal_conversacion c on c.id = g.conversacion_id and c.account_id = g.account_id
   where g.account_id = p_cuenta and c.estado = 'sin_contestar' and c.ultima_entrada_at <= g.hasta_at
$$;
comment on function public.conta_crm_mensajes_grupos(uuid) is
  'MSJ1 · Las conversaciones sin contestar que no esperan respuesta, con su grupo. LA QUE NO SALE, ESPERA. Solo lee; con la RLS de quien llama.';
revoke all on function public.conta_crm_mensajes_grupos(uuid) from public, anon;
grant execute on function public.conta_crm_mensajes_grupos(uuid) to authenticated, service_role;


-- ── Leer cada mensaje una vez (solo el servidor) ────────────────────────────────────────────────────────────────────

-- Lo recibido después de lo último que se contestó DE VERDAD (aquí o en el otro CRM), de las conversaciones sin contestar del último año.
-- Un envío en bloque o una respuesta automática no contestan a nadie: mueven ultima_salida_at, pero la pregunta sigue ahí.
create or replace function public._conta_crm_grupo_sin_contestar(p_conversacion uuid default null)
returns table (mensaje_id uuid, conversacion_id uuid, account_id uuid, momento_at timestamptz)
language sql stable security definer set search_path = public as $$
  select m.id, c.id, c.account_id, m.momento_at
    from public.conta_crm_canal_conversacion c
    join public.conta_crm_canal_mensaje m on m.conversacion_id = c.id and m.direccion = 'entrada'
     and m.momento_at > coalesce(c.externo_hasta, '-infinity')
     and m.momento_at > coalesce((select max(s.momento_at) from public.conta_crm_canal_mensaje s
                                   where s.conversacion_id = c.id and s.direccion = 'salida' and s.estado in ('enviado', 'entregado', 'leido')
                                     and coalesce(s.origen, '') not in ('envio', 'automatica', 'automatizacion')), '-infinity')
   where c.estado = 'sin_contestar' and c.ultima_entrada_at > now() - interval '1 year'
     and (p_conversacion is null or c.id = p_conversacion)
$$;
revoke all on function public._conta_crm_grupo_sin_contestar(uuid) from public, anon, authenticated;

-- Los que toca leer. Si en una conversación ya hay uno que espera respuesta, los demás no hacen falta.
create or replace function public._conta_crm_grupo_por_leer()
returns table (mensaje_id uuid, conversacion_id uuid, account_id uuid, momento_at timestamptz)
language sql stable security definer set search_path = public as $$
  select s.mensaje_id, s.conversacion_id, s.account_id, s.momento_at
    from (select x.*, g.grupo, g.intentos, g.proximo_at, bool_or(g.grupo is not distinct from 'espera') over (partition by x.conversacion_id) as espera
            from public._conta_crm_grupo_sin_contestar() x
            left join public.conta_crm_mensaje_grupo g on g.mensaje_id = x.mensaje_id) s
   where not s.espera and s.grupo is null and coalesce(s.intentos, 0) < 3 and coalesce(s.proximo_at, '-infinity') <= now()
$$;
revoke all on function public._conta_crm_grupo_por_leer() from public, anon, authenticated;

create or replace function public.conta_crm_grupo_reclamar(p_lote integer default 24)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_aj public.conta_crm_grupo_ajuste; v_ids uuid[];
begin
  if auth.uid() is not null then raise exception 'Solo el servidor.' using errcode = '42501'; end if;
  select * into v_aj from public.conta_crm_grupo_ajuste where id;
  if v_aj.id is null or not v_aj.activo then return '[]'::jsonb; end if;
  perform pg_advisory_xact_lock(hashtext('conta_crm_grupo_reclamar'));
  -- El más reciente de cada conversación primero. El tope, por cuenta y día: una cuenta no gasta lo de otra.
  with usados as (
    select g.account_id, count(*) n from public.conta_crm_mensaje_grupo g where g.creado_at > now() - interval '1 day' group by 1
  ), cola as (
    select p.*, row_number() over (partition by p.account_id order by p.momento_at desc) + coalesce(u.n, 0) as van
      from public._conta_crm_grupo_por_leer() p left join usados u on u.account_id = p.account_id
  ), elegidos as (
    select * from cola where van <= v_aj.tope_dia order by momento_at desc limit greatest(1, least(p_lote, 100))
  ), puestos as (
    -- Cada reclamo gasta un intento y aparta el mensaje 10 minutos: si la función se corta, vuelve solo.
    insert into public.conta_crm_mensaje_grupo as g (mensaje_id, account_id, conversacion_id, intentos, proximo_at)
    select e.mensaje_id, e.account_id, e.conversacion_id, 1, now() + interval '10 minutes' from elegidos e
    on conflict (mensaje_id) do update set intentos = g.intentos + 1, proximo_at = excluded.proximo_at where g.grupo is null
    returning g.mensaje_id)
  select array_agg(mensaje_id) into v_ids from puestos;
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'mensaje_id', m.id, 'canal', c.canal, 'cliente', c.registro_id is not null or c.cliente_party_id is not null,
      'de', concat_ws(' ', c.nombre, '<' || c.contacto || '>'), 'asunto', m.asunto, 'texto', m.texto, 'adjuntos', m.adjuntos, 'tipo', m.tipo,
      'buzon_id', m.buzon_id, 'gmail_id', m.gmail_id,
      'nuestro', (select left(concat_ws(': ', s.asunto, s.texto), 500) from public.conta_crm_canal_mensaje s
                   where s.conversacion_id = c.id and s.direccion = 'salida' and s.momento_at < m.momento_at order by s.momento_at desc limit 1))
      order by m.momento_at desc), '[]'::jsonb)
    from public.conta_crm_canal_mensaje m join public.conta_crm_canal_conversacion c on c.id = m.conversacion_id where m.id = any (v_ids));
end $$;
revoke all on function public.conta_crm_grupo_reclamar(integer) from public, anon, authenticated;
grant execute on function public.conta_crm_grupo_reclamar(integer) to service_role;

create or replace function public.conta_crm_grupo_guardar(p_mensaje uuid, p_datos jsonb)
returns text
language plpgsql security definer set search_path = public as $$
declare v_conv uuid; v_grupo text; v_falta boolean; v_hasta timestamptz; v_cuenta uuid;
begin
  if auth.uid() is not null then raise exception 'Solo el servidor.' using errcode = '42501'; end if;
  update public.conta_crm_mensaje_grupo g
     set grupo = p_datos ->> 'grupo', por = p_datos ->> 'por', motivo = left(p_datos ->> 'motivo', 200), modelo = p_datos ->> 'modelo',
         tokens_entrada = (p_datos ->> 'tokens_entrada')::integer, tokens_salida = (p_datos ->> 'tokens_salida')::integer, error = null, leido_at = now()
   where g.mensaje_id = p_mensaje returning g.conversacion_id into v_conv;
  if v_conv is null then raise exception 'Ese mensaje no estaba reclamado.' using errcode = 'P0002'; end if;
  -- Una conversación, de una en una: dos mensajes suyos leídos a la vez no se pisan.
  perform pg_advisory_xact_lock(hashtextextended('conta_crm_canal_grupo:' || v_conv, 0));
  select bool_or(g.grupo is null or g.grupo = 'espera'), max(s.momento_at), min(s.account_id::text)::uuid,
         (array_agg(g.grupo order by array_position(array['organismo', 'documentos', 'gracias', 'aviso'], g.grupo)))[1]
    into v_falta, v_hasta, v_cuenta, v_grupo
    from public._conta_crm_grupo_sin_contestar(v_conv) s left join public.conta_crm_mensaje_grupo g on g.mensaje_id = s.mensaje_id;
  if v_hasta is null or v_falta then
    delete from public.conta_crm_canal_grupo where conversacion_id = v_conv;
    return 'espera';
  end if;
  -- Leídos todos, vale hasta la última entrada que dice la conversación (el chat de la web la apunta un instante después del mensaje).
  select greatest(v_hasta, ultima_entrada_at) into v_hasta from public.conta_crm_canal_conversacion where id = v_conv;
  insert into public.conta_crm_canal_grupo as k (conversacion_id, account_id, grupo, hasta_at) values (v_conv, v_cuenta, v_grupo, v_hasta)
  on conflict (conversacion_id) do update set grupo = excluded.grupo, hasta_at = excluded.hasta_at, actualizado_at = now();
  return v_grupo;
end $$;
revoke all on function public.conta_crm_grupo_guardar(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.conta_crm_grupo_guardar(uuid, jsonb) to service_role;

-- p_gasta = false: el fallo no es del mensaje (la IA sin saldo): se le devuelve el intento y se prueba dentro de un rato.
create or replace function public.conta_crm_grupo_fallo(p_mensaje uuid, p_error text, p_gasta boolean default true)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then raise exception 'Solo el servidor.' using errcode = '42501'; end if;
  update public.conta_crm_mensaje_grupo g
     set error = left(coalesce(p_error, 'sin detalle'), 500), intentos = case when p_gasta then g.intentos else greatest(g.intentos - 1, 0) end,
         proximo_at = now() + case when p_gasta then g.intentos * interval '10 minutes' else interval '30 minutes' end
   where g.mensaje_id = p_mensaje and g.grupo is null;
end $$;
revoke all on function public.conta_crm_grupo_fallo(uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.conta_crm_grupo_fallo(uuid, text, boolean) to service_role;

create or replace function public.conta_crm_grupo_minuto()
returns integer
language plpgsql security definer set search_path = public as $$
declare v_n integer;
begin
  -- Un mensaje que llega tarde, con su fecha de antes, no mueve la última entrada: si queda uno sin leer o que espera, la conversación vuelve a esperar.
  delete from public.conta_crm_canal_grupo k where exists (
    select 1 from public._conta_crm_grupo_sin_contestar(k.conversacion_id) s left join public.conta_crm_mensaje_grupo g on g.mensaje_id = s.mensaje_id
     where g.grupo is null or g.grupo = 'espera');
  if not coalesce((select activo from public.conta_crm_grupo_ajuste where id), false) then return 0; end if;
  select count(*) into v_n from public._conta_crm_grupo_por_leer();
  if v_n > 0 then perform public._conta_crm_canal_despertar('conta-crm-mensaje-grupo'); end if;
  return v_n;
end $$;
revoke all on function public.conta_crm_grupo_minuto() from public, anon, authenticated;
grant execute on function public.conta_crm_grupo_minuto() to service_role;

do $$
begin
  if to_regclass('cron.job') is not null and exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-crm-grupos') then perform cron.unschedule('conta-crm-grupos'); end if;
    perform cron.schedule('conta-crm-grupos', '2-59/5 * * * *', $cron$select public.conta_crm_grupo_minuto()$cron$);
  end if;
end $$;
