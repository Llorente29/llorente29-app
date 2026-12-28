-- CHB1 · El histórico de los chats de grupo de Bitrix24, en el chat de Sumied, y lo nuevo según llega. Rama claude/project-thread-pfqogm.
-- Julio, 28/12: «traer todos los de bitrix y así tener el historico de todos los chat», «por supuesto espejo» y «no lleves lo que
-- hay en sumied a bitrix ahora». Por eso va EN UN SOLO SENTIDO: de Bitrix24 a Sumied. Nada de aquí escribe en Bitrix24.
--
-- SOLO AÑADE: cuatro tablas y sus funciones, todas del servidor. NACE APAGADO (conta_bitrix_chats_ajuste.encendido = false): hasta
-- que se encienda no se copia nada. Lo que lee es la función conta-bitrix-chats. Nada en el camino del pedido.
--   · Solo grupos. Un mensaje directo no entra: la función no los pide y aquí un check no los deja.
--   · Cada mensaje guarda su autor, su fecha y a qué responde. De quien no tiene usuario en Sumied, su nombre de allí.
--   · Quién lo ve: los que están en ese grupo en Bitrix24 y tienen usuario en Sumied. Quien sale allí, sale aquí.
--   · Lo antiguo entra como leído y sin avisar a nadie.
--   · conta_bitrix_chat_par une cada mensaje con el suyo: nada entra dos veces, y servirá si un día se enciende el otro sentido.
--   · «Resumen diario», «General» y «Cobros» van a los grupos que ya hay (CHG1). A quien CHG1 metió en ellos sin estar en el de
--     Bitrix24 se le saca antes de que entre el primer mensaje.
-- Prueba: supabase/staging/sql/20261228_chb1_chats_de_bitrix_prueba.sql
-- Vuelta atrás: supabase/vuelta-atras/20261228T2045_pfqogm_chb1_chats_de_bitrix.down.sql

create table if not exists public.conta_bitrix_chats_ajuste (
  account_id uuid primary key references public.accounts(id) on delete cascade,
  encendido boolean not null default false,
  tomado_hasta timestamptz,
  repasado_at timestamptz,
  ultimo_ok_at timestamptz,
  error text,
  error_at timestamptz,
  cambiado_at timestamptz not null default now()
);
comment on table public.conta_bitrix_chats_ajuste is 'CHB1 · Por cuenta: si los chats de grupo de Bitrix24 se copian al chat de Sumied (solo en ese sentido). Apagado de serie.';

create table if not exists public.conta_bitrix_chat (
  account_id uuid not null references public.accounts(id) on delete cascade,
  bitrix_id bigint not null check (bitrix_id > 0),
  titulo text,
  clase text not null default '' check (clase not in ('P', 'private', 'user')),
  excluido boolean not null default false,
  chat_id uuid references public.conta_crm_chat(id) on delete set null,
  gente text[] not null default '{}',
  gente_at timestamptz,
  mensajes integer,
  ultimo_id bigint not null default 0,
  leido_hasta bigint not null default 0,
  ultimo_at timestamptz,
  completo_at timestamptz,
  error text,
  visto_at timestamptz not null default now(),
  primary key (account_id, bitrix_id)
);
create unique index if not exists conta_bitrix_chat_destino_key on public.conta_bitrix_chat (chat_id) where chat_id is not null;
comment on table public.conta_bitrix_chat is 'CHB1 · Los chats de grupo de Bitrix24 a los que llega la conexión, con su grupo de Sumied y hasta qué mensaje se ha copiado. Nunca un directo.';

create table if not exists public.conta_bitrix_chat_par (
  account_id uuid not null references public.accounts(id) on delete cascade,
  bitrix_id bigint not null,
  mensaje_id bigint not null,
  comentario_id uuid not null references public.conta_crm_comentario(id) on delete cascade,
  primary key (account_id, bitrix_id, mensaje_id)
);
create unique index if not exists conta_bitrix_chat_par_comentario_key on public.conta_bitrix_chat_par (comentario_id);
comment on table public.conta_bitrix_chat_par is 'CHB1 · Cada mensaje de un chat de Bitrix24 con el suyo en Sumied.';

create table if not exists public.conta_bitrix_chat_archivo (
  account_id uuid not null references public.accounts(id) on delete cascade,
  bitrix_id bigint not null,
  mensaje_id bigint not null,
  archivo_id bigint not null,
  chat_id uuid not null references public.conta_crm_chat(id) on delete cascade,
  comentario_id uuid not null references public.conta_crm_comentario(id) on delete cascade,
  nombre text,
  autor text,
  estado text not null default 'pendiente' check (estado in ('pendiente', 'hecho', 'no_se_puede')),
  intentos integer not null default 0,
  primary key (account_id, bitrix_id, mensaje_id, archivo_id)
);
create index if not exists conta_bitrix_chat_archivo_pendiente_idx on public.conta_bitrix_chat_archivo (account_id, mensaje_id desc) where estado = 'pendiente';
comment on table public.conta_bitrix_chat_archivo is 'CHB1 · Los archivos de los mensajes copiados que faltan por bajar de Bitrix24.';

alter table public.conta_bitrix_chats_ajuste enable row level security;
alter table public.conta_bitrix_chat enable row level security;
alter table public.conta_bitrix_chat_par enable row level security;
alter table public.conta_bitrix_chat_archivo enable row level security;
revoke all on public.conta_bitrix_chats_ajuste, public.conta_bitrix_chat, public.conta_bitrix_chat_par, public.conta_bitrix_chat_archivo from public, anon, authenticated;
grant select, insert, update, delete on public.conta_bitrix_chats_ajuste, public.conta_bitrix_chat, public.conta_bitrix_chat_par, public.conta_bitrix_chat_archivo to service_role;

-- Coge la cuenta para una pasada (dos a la vez, no). Devuelve si toca además el repaso de la lista entera.
create or replace function public.conta_bitrix_chats_tomar()
returns table(account_id uuid, portal text, repasar boolean) language plpgsql security definer set search_path = public as $$
begin
  return query
  update public.conta_bitrix_chats_ajuste a set tomado_hasta = now() + interval '4 minutes'
    from public.conta_crm c
   where a.encendido and (a.tomado_hasta is null or a.tomado_hasta < now())
     and c.account_id = a.account_id and c.crm = 'bitrix24' and c.tareas_ref is not null
  returning a.account_id, c.portal, a.repasado_at is null or a.repasado_at < now() - interval '1 day';
end $$;

-- El grupo de Sumied de un chat de Bitrix24: el que ya tiene, el de los tres de siempre si está libre, o uno nuevo.
create or replace function public._conta_bitrix_chat_destino(p_cuenta uuid, p_bitrix bigint)
returns uuid language plpgsql security definer set search_path = public as $$
declare b public.conta_bitrix_chat; v_chat uuid; v_nombre text;
begin
  select * into b from public.conta_bitrix_chat x where x.account_id = p_cuenta and x.bitrix_id = p_bitrix for update;
  if b.bitrix_id is null then raise exception 'CHB1: ese chat no está en la lista.' using errcode = 'P0002'; end if;
  if b.chat_id is not null then return b.chat_id; end if;
  if exists (select 1 from public.conta_bitrix_suspension_ajuste s where s.account_id = p_cuenta and s.chat_comun = p_bitrix::text) then
    v_nombre := 'cobros';
    select c.id into v_chat from public.conta_recobro_suspension_ajuste a join public.conta_crm_chat c on c.id = a.chat_id and c.account_id = p_cuenta and c.archivado_at is null
     where a.account_id = p_cuenta order by c.creado_at limit 1;
  elsif b.titulo ~* '^\s*resumen\s+diari?o\M' then v_nombre := 'resumen diario';
  elsif b.titulo ~* '^\s*qbo\s+\d{4}\s+general\M' then v_nombre := 'general';
  end if;
  if v_chat is null and v_nombre is not null then
    select c.id into v_chat from public.conta_crm_chat c
     where c.account_id = p_cuenta and c.tipo = 'grupo' and lower(btrim(c.nombre)) = v_nombre and c.archivado_at is null order by c.creado_at limit 1;
  end if;
  if v_chat is not null and exists (select 1 from public.conta_bitrix_chat x where x.chat_id = v_chat) then v_chat := null; end if;
  if v_chat is null then
    insert into public.conta_crm_chat (account_id, tipo, nombre, descripcion, creado_por, ultimo_at)
    values (p_cuenta, 'grupo', coalesce(nullif(btrim(left(btrim(b.titulo), 80)), ''), 'Chat de Bitrix24'), 'Copiado de Bitrix24.', null, coalesce(b.ultimo_at, now()))
    returning id into v_chat;
  end if;
  update public.conta_bitrix_chat x set chat_id = v_chat where x.account_id = p_cuenta and x.bitrix_id = p_bitrix;
  return v_chat;
end $$;

-- La gente del grupo, como en Bitrix24. Entra quien está allí y tiene usuario activo; sale quien estaba y ya no. A quien se añadió
-- a mano en Sumied no se le toca, salvo a los que metió CHG1 de golpe la primera vez.
create or replace function public.conta_bitrix_chat_gente(p_cuenta uuid, p_bitrix bigint, p_gente text[])
returns integer language plpgsql security definer set search_path = public as $$
declare v_chat uuid; v_antes text[]; v_primera boolean; v_n integer;
begin
  -- Una lista vacía es un fallo de Bitrix24, no un grupo sin nadie: no se saca a nadie.
  if coalesce(cardinality(p_gente), 0) = 0 then raise exception 'CHB1: Bitrix24 no ha dicho quién está en el chat.' using errcode = '22023'; end if;
  v_chat := public._conta_bitrix_chat_destino(p_cuenta, p_bitrix);
  select x.gente, x.gente_at is null into v_antes, v_primera from public.conta_bitrix_chat x where x.account_id = p_cuenta and x.bitrix_id = p_bitrix;
  delete from public.conta_crm_chat_miembro m
   where m.chat_id = v_chat
     and not exists (select 1 from unnest(p_gente) g where public._conta_crm_usuario_de_bitrix(p_cuenta, g) = m.user_id)
     and ((v_primera and m.unido_at = timestamptz '2026-12-28 19:50:00.433+00')
          or exists (select 1 from unnest(v_antes) g where public._conta_crm_usuario_de_bitrix(p_cuenta, g) = m.user_id));
  with n as (
    insert into public.conta_crm_chat_miembro (chat_id, user_id, account_id, admin, puesto_por)
    select distinct v_chat, up.user_id, p_cuenta, up.role = 'admin', null::uuid
      from unnest(p_gente) g join public.user_profiles up on up.user_id = public._conta_crm_usuario_de_bitrix(p_cuenta, g) and up.account_id = p_cuenta and up.active
     where not exists (select 1 from public.conta_crm_persona b where b.account_id = p_cuenta and b.user_id = up.user_id and b.baja_at is not null)
    on conflict (chat_id, user_id) do nothing returning user_id)
  -- Quien entra no se encuentra años de mensajes sin leer.
  insert into public.conta_crm_lectura (user_id, objeto, objeto_id, account_id, leido_at)
  select n.user_id, 'chat', v_chat, p_cuenta, now() from n
  on conflict (user_id, objeto, objeto_id) do update set leido_at = greatest(public.conta_crm_lectura.leido_at, excluded.leido_at);
  if v_primera then
    insert into public.conta_crm_lectura (user_id, objeto, objeto_id, account_id, leido_at)
    select m.user_id, 'chat', v_chat, p_cuenta, now() from public.conta_crm_chat_miembro m where m.chat_id = v_chat
    on conflict (user_id, objeto, objeto_id) do update set leido_at = greatest(public.conta_crm_lectura.leido_at, excluded.leido_at);
  end if;
  update public.conta_bitrix_chat x set gente = p_gente, gente_at = now() where x.account_id = p_cuenta and x.bitrix_id = p_bitrix;
  select count(*) into v_n from public.conta_crm_chat_miembro m where m.chat_id = v_chat;
  return v_n;
end $$;

-- Un tramo de mensajes, del más viejo al más nuevo. p_hasta: el último leído, entre o no. Repetir un tramo no repite nada.
create or replace function public.conta_bitrix_chat_traer(p_cuenta uuid, p_bitrix bigint, p_mensajes jsonb, p_hasta bigint)
returns integer language plpgsql security definer set search_path = public as $$
declare b public.conta_bitrix_chat; m jsonb; v_id uuid; v_n integer := 0;
begin
  select * into b from public.conta_bitrix_chat x where x.account_id = p_cuenta and x.bitrix_id = p_bitrix for update;
  -- Sin saber quién está dentro no entra ningún mensaje.
  if b.chat_id is null or b.gente_at is null then raise exception 'CHB1: primero, la gente de ese chat.' using errcode = '55000'; end if;
  if b.excluido then raise exception 'CHB1: ese chat no se copia.' using errcode = '55000'; end if;
  perform set_config('conta_crm.trayendo', 'si', true);
  for m in select x from jsonb_array_elements(coalesce(p_mensajes, '[]')) x order by (x ->> 'id')::bigint loop
    continue when exists (select 1 from public.conta_bitrix_chat_par p where p.account_id = p_cuenta and p.bitrix_id = p_bitrix and p.mensaje_id = (m ->> 'id')::bigint);
    insert into public.conta_crm_comentario (account_id, objeto, objeto_id, tipo, autor_id, texto, respuesta_a, creado_at, datos)
    values (p_cuenta, 'chat', b.chat_id, case when (m ->> 'sistema')::boolean then 'sistema' else 'mensaje' end,
            public._conta_crm_usuario_de_bitrix(p_cuenta, m ->> 'autor'), left(m ->> 'texto', 20000),
            (select p.comentario_id from public.conta_bitrix_chat_par p join public.conta_crm_comentario c on c.id = p.comentario_id and c.objeto_id = b.chat_id
              where p.account_id = p_cuenta and p.bitrix_id = p_bitrix and p.mensaje_id = nullif(m ->> 'respuesta_a', '')::bigint),
            (m ->> 'at')::timestamptz, jsonb_build_object('bitrix_id', m ->> 'id', 'bitrix_autor', m ->> 'nombre'))
    returning id into v_id;
    insert into public.conta_bitrix_chat_par (account_id, bitrix_id, mensaje_id, comentario_id) values (p_cuenta, p_bitrix, (m ->> 'id')::bigint, v_id);
    insert into public.conta_bitrix_chat_archivo (account_id, bitrix_id, mensaje_id, archivo_id, chat_id, comentario_id, nombre, autor)
    select p_cuenta, p_bitrix, (m ->> 'id')::bigint, (a ->> 'id')::bigint, b.chat_id, v_id, left(a ->> 'nombre', 255), m ->> 'autor'
      from jsonb_array_elements(coalesce(m -> 'archivos', '[]')) a on conflict do nothing;
    v_n := v_n + 1;
  end loop;
  perform set_config('conta_crm.trayendo', '', true);
  update public.conta_bitrix_chat x set leido_hasta = greatest(x.leido_hasta, p_hasta), ultimo_id = greatest(x.ultimo_id, p_hasta), error = null
   where x.account_id = p_cuenta and x.bitrix_id = p_bitrix;
  return v_n;
end $$;

-- Cómo va, solo en números (los registros de GitHub son públicos).
create or replace function public.conta_bitrix_chats_estado(p_cuenta uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'encendido', coalesce((select a.encendido::int from public.conta_bitrix_chats_ajuste a where a.account_id = p_cuenta), 0),
    'chats', count(*) filter (where not c.excluido), 'chats_excluidos', count(*) filter (where c.excluido),
    'mensajes_en_bitrix', coalesce(sum(c.mensajes) filter (where not c.excluido), 0),
    'chats_al_dia', count(*) filter (where not c.excluido and c.completo_at is not null),
    'chats_con_fallo', count(*) filter (where c.error is not null),
    'chats_sin_nadie_en_sumied', count(*) filter (where c.gente_at is not null and not exists (select 1 from public.conta_crm_chat_miembro m where m.chat_id = c.chat_id)),
    'mensajes_copiados', (select count(*) from public.conta_bitrix_chat_par p where p.account_id = p_cuenta),
    'mensajes_de_quien_no_tiene_usuario', (select count(*) from public.conta_bitrix_chat_par p join public.conta_crm_comentario x on x.id = p.comentario_id
                                            where p.account_id = p_cuenta and x.tipo = 'mensaje' and x.autor_id is null),
    'archivos_hechos', (select count(*) from public.conta_bitrix_chat_archivo f where f.account_id = p_cuenta and f.estado = 'hecho'),
    'archivos_pendientes', (select count(*) from public.conta_bitrix_chat_archivo f where f.account_id = p_cuenta and f.estado = 'pendiente'),
    'archivos_que_no_se_pueden', (select count(*) from public.conta_bitrix_chat_archivo f where f.account_id = p_cuenta and f.estado = 'no_se_puede'))
    from public.conta_bitrix_chat c where c.account_id = p_cuenta
$$;

create or replace function public.conta_bitrix_chats_despertar()
returns void language plpgsql security definer set search_path = public as $$
declare v_secreto text;
begin
  if not exists (select 1 from public.conta_bitrix_chats_ajuste a where a.encendido and (a.tomado_hasta is null or a.tomado_hasta < now())) then return; end if;
  select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'cron_secret';
  if v_secreto is null then raise exception 'Falta cron_secret en el Vault: no se puede despertar a conta-bitrix-chats.' using errcode = '55000'; end if;
  perform net.http_post(url := public._project_url() || '/functions/v1/conta-bitrix-chats',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secreto), body := '{}'::jsonb, timeout_milliseconds := 150000);
end $$;

revoke all on function public.conta_bitrix_chats_tomar() from public, anon, authenticated;
revoke all on function public._conta_bitrix_chat_destino(uuid, bigint) from public, anon, authenticated;
revoke all on function public.conta_bitrix_chat_gente(uuid, bigint, text[]) from public, anon, authenticated;
revoke all on function public.conta_bitrix_chat_traer(uuid, bigint, jsonb, bigint) from public, anon, authenticated;
revoke all on function public.conta_bitrix_chats_estado(uuid) from public, anon, authenticated;
revoke all on function public.conta_bitrix_chats_despertar() from public, anon, authenticated;
grant execute on function public.conta_bitrix_chats_tomar() to service_role;
grant execute on function public.conta_bitrix_chat_gente(uuid, bigint, text[]) to service_role;
grant execute on function public.conta_bitrix_chat_traer(uuid, bigint, jsonb, bigint) to service_role;
grant execute on function public.conta_bitrix_chats_estado(uuid) to service_role;

do $$
begin
  -- Sin pg_cron o sin Vault (una base local), no se programa nada.
  if to_regclass('cron.job') is not null and to_regclass('vault.secrets') is not null then
    if exists (select 1 from vault.secrets where name = 'cron_secret') then
      if exists (select 1 from cron.job where jobname = 'conta-bitrix-chats') then perform cron.unschedule('conta-bitrix-chats'); end if;
      perform cron.schedule('conta-bitrix-chats', '* * * * *', $cron$select public.conta_bitrix_chats_despertar()$cron$);
    end if;
  end if;
end $$;

do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
