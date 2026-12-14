-- supabase/migrations/20261214T1415_crm20_chat.sql
--
-- CRM20 · Módulo 2 del mapa del CRM (Organización), PR 6 (el último): Chat interno y espacio por departamento. Esta
-- es la parte que SOLO AÑADE (va de verdad a staging desde la rama); la 1416 cambia en caliente lo común (el chat de
-- tareas y bandeja aprende a colgar de un chat) y va detrás.
--
-- Qué es (mapa, apartado 14 y PR 6 del módulo 2):
--   · Chats uno a uno («directo»: uno por pareja, se crea al escribir la primera vez), de grupo (con nombre, quien lo
--     crea lo administra, se puede enlazar a una ficha o a una tarea) y de departamento (uno por departamento, nace
--     solo, sus miembros son la gente del departamento y de los que cuelgan de él, y su responsable).
--   · Los mensajes, menciones, respuestas, reacciones, archivos y la raya «Nuevos» NO se duplican: son los de
--     conta_crm_comentario / conta_crm_lectura / conta_crm_archivo (CRM05) con objeto = 'chat' (la 1416).
--   · El espacio de un departamento: sus miembros, las tareas abiertas de su gente (las que quien mira puede ver) y los
--     archivos de su chat.
--   · Privado de verdad: un chat lo ven SOLO sus miembros. Ni el administrador del CRM lee los directos de otros.
--   · Fijar y silenciar es de cada persona (conta_crm_chat_pref); silenciado = sin avisos, salvo que te mencionen.
-- Las tablas solo se escriben con las funciones de abajo (security definer, con sus comprobaciones): la RLS es de
-- solo lectura. Nada en el camino del pedido. El real lo lanza Julio.
--
-- Vuelta atrás: supabase/vuelta-atras/20261214T1415_crm20_chat.down.sql (después de la de la 1416).

-- ── 1 · Las tablas ───────────────────────────────────────────────────────────────────────────────────────────────

create table if not exists public.conta_crm_chat (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  tipo text not null check (tipo in ('directo', 'grupo', 'departamento')),
  nombre text check (nombre is null or length(btrim(nombre)) between 1 and 80),
  descripcion text check (descripcion is null or length(descripcion) <= 500),
  departamento_id uuid references public.conta_crm_departamento(id) on delete cascade,
  -- El par de un directo: los dos usuarios en orden ('<menor>:<mayor>'), para que haya uno solo por pareja.
  pareja text,
  registro_id uuid references public.conta_crm_registro(id) on delete set null,
  tarea_id uuid references public.conta_crm_tarea(id) on delete set null,
  creado_por uuid default auth.uid(),
  creado_at timestamptz not null default now(),
  ultimo_at timestamptz not null default now(),
  archivado_at timestamptz,
  check (tipo <> 'departamento' or departamento_id is not null),
  check (tipo <> 'directo' or pareja is not null),
  check (tipo <> 'grupo' or nombre is not null)
);
create unique index if not exists conta_crm_chat_pareja_key on public.conta_crm_chat (account_id, pareja) where pareja is not null;
create unique index if not exists conta_crm_chat_departamento_key on public.conta_crm_chat (account_id, departamento_id) where tipo = 'departamento';
create index if not exists conta_crm_chat_ultimo_idx on public.conta_crm_chat (account_id, ultimo_at desc);
comment on table public.conta_crm_chat is
  'CRM20 · Chats internos del equipo: directo (uno por pareja), grupo (con nombre; enlazable a ficha o tarea) y departamento (uno por departamento, nace solo). Los mensajes son conta_crm_comentario con objeto = chat. Solo se escribe con las funciones conta_crm_chat_*.';

create table if not exists public.conta_crm_chat_miembro (
  chat_id uuid not null references public.conta_crm_chat(id) on delete cascade,
  user_id uuid not null,
  account_id uuid not null references public.accounts(id) on delete cascade,
  admin boolean not null default false,
  puesto_por uuid default auth.uid(),
  unido_at timestamptz not null default now(),
  primary key (chat_id, user_id)
);
create index if not exists conta_crm_chat_miembro_user_idx on public.conta_crm_chat_miembro (user_id, account_id);
comment on table public.conta_crm_chat_miembro is
  'CRM20 · Quién está en un chat directo o de grupo (en uno de departamento, los de aquí son invitados: la gente del departamento entra sola).';

create table if not exists public.conta_crm_chat_pref (
  chat_id uuid not null references public.conta_crm_chat(id) on delete cascade,
  user_id uuid not null default auth.uid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  fijado boolean not null default false,
  silenciado boolean not null default false,
  primary key (chat_id, user_id)
);
comment on table public.conta_crm_chat_pref is 'CRM20 · Lo de cada persona en cada chat: fijado arriba y silenciado (sin avisos salvo menciones).';

-- ── 2 · Quién está en un chat y cuáles son los míos ──────────────────────────────────────────────────────────────

-- Los departamentos que cuelgan de uno (él incluido), sin los borrados.
create or replace function public._conta_crm_dep_rama(p_dep uuid) returns setof uuid
language sql stable security definer set search_path = public as $$
  with recursive r(id) as (
    select d.id from public.conta_crm_departamento d where d.id = p_dep and d.borrado_at is null
    union
    select d.id from public.conta_crm_departamento d join r on d.padre_id = r.id where d.borrado_at is null)
  select id from r
$$;

-- Los usuarios de un chat. Directo y grupo: los apuntados. Departamento: la gente (con usuario y sin baja) de su
-- rama, su responsable y los invitados.
create or replace function public._conta_crm_chat_gente(p_chat uuid) returns setof uuid
language sql stable security definer set search_path = public as $$
  select m.user_id from public.conta_crm_chat_miembro m where m.chat_id = p_chat
  union
  select p.user_id from public.conta_crm_chat c
    join public.conta_crm_persona p on p.account_id = c.account_id and p.user_id is not null and p.baja_at is null
   where c.id = p_chat and c.tipo = 'departamento' and p.departamento_id in (select public._conta_crm_dep_rama(c.departamento_id))
  union
  select p.user_id from public.conta_crm_chat c
    join public.conta_crm_departamento d on d.id = c.departamento_id
    join public.conta_crm_persona p on p.id = d.responsable_id and p.user_id is not null and p.baja_at is null
   where c.id = p_chat and c.tipo = 'departamento'
$$;

-- Mis chats en mis cuentas (una vez por consulta en la política: «id in (select …)»).
create or replace function public._conta_crm_mis_chats() returns setof uuid
language sql stable security definer set search_path = public rows 50 as $$
  select m.chat_id from public.conta_crm_chat_miembro m
   where m.user_id = auth.uid() and m.account_id = any (public.current_user_account_ids()::uuid[])
  union
  -- Los departamentos de los que soy (el mío y los que están por encima) o de los que soy responsable.
  select c.id from public.conta_crm_persona p
    join lateral (with recursive arriba(id) as (
        select p.departamento_id
        union
        select d.padre_id from public.conta_crm_departamento d join arriba a on d.id = a.id where d.padre_id is not null)
      select id from arriba) a on true
    join public.conta_crm_chat c on c.account_id = p.account_id and c.tipo = 'departamento' and c.departamento_id = a.id
   where p.user_id = auth.uid() and p.baja_at is null and p.departamento_id is not null
     and p.account_id = any (public.current_user_account_ids()::uuid[])
  union
  select c.id from public.conta_crm_persona p
    join public.conta_crm_departamento d on d.responsable_id = p.id and d.borrado_at is null
    join public.conta_crm_chat c on c.account_id = d.account_id and c.tipo = 'departamento' and c.departamento_id = d.id
   where p.user_id = auth.uid() and p.baja_at is null and p.account_id = any (public.current_user_account_ids()::uuid[])
$$;

-- ¿Estoy en este chat? (lo usan _conta_crm_veo y las funciones de abajo).
create or replace function public._conta_crm_chat_veo(p_chat uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and exists (
    select 1 from public.conta_crm_chat c where c.id = p_chat and c.account_id = any (public.current_user_account_ids()::uuid[])
       and auth.uid() in (select public._conta_crm_chat_gente(c.id)))
$$;

-- El nombre que se ve: el del grupo, el del departamento o, en un directo, el de la otra persona.
create or replace function public._conta_crm_chat_nombre(p_chat uuid) returns text
language sql stable security definer set search_path = public as $$
  select case c.tipo
    when 'grupo' then c.nombre
    when 'departamento' then coalesce(c.nombre, d.nombre, 'Departamento')
    else coalesce(public._conta_crm_persona_nombre(c.account_id,
           (select m.user_id from public.conta_crm_chat_miembro m where m.chat_id = c.id and m.user_id is distinct from auth.uid() limit 1)),
           'Chat') end
    from public.conta_crm_chat c left join public.conta_crm_departamento d on d.id = c.departamento_id
   where c.id = p_chat
$$;

-- ── 3 · Las políticas (solo leer: se escribe con las funciones) ───────────────────────────────────────────────────
alter table public.conta_crm_chat enable row level security;
drop policy if exists conta_crm_chat_ver on public.conta_crm_chat;
create policy conta_crm_chat_ver on public.conta_crm_chat for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]) and id in (select public._conta_crm_mis_chats()));

alter table public.conta_crm_chat_miembro enable row level security;
drop policy if exists conta_crm_chat_miembro_ver on public.conta_crm_chat_miembro;
create policy conta_crm_chat_miembro_ver on public.conta_crm_chat_miembro for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]) and chat_id in (select public._conta_crm_mis_chats()));

alter table public.conta_crm_chat_pref enable row level security;
drop policy if exists conta_crm_chat_pref_mia on public.conta_crm_chat_pref;
create policy conta_crm_chat_pref_mia on public.conta_crm_chat_pref for select to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.conta_crm_chat, public.conta_crm_chat_miembro, public.conta_crm_chat_pref from anon;
revoke insert, update, delete on public.conta_crm_chat, public.conta_crm_chat_miembro, public.conta_crm_chat_pref from authenticated;
grant select on public.conta_crm_chat, public.conta_crm_chat_miembro, public.conta_crm_chat_pref to authenticated;

-- ── 4 · Las funciones de la pantalla ─────────────────────────────────────────────────────────────────────────────

-- Comprobación común: hay sesión y la cuenta es mía.
create or replace function public._conta_crm_chat_cuenta_mia(p_cuenta uuid) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or p_cuenta is null or not (p_cuenta = any (public.current_user_account_ids()::uuid[])) then
    raise exception 'CRM: esa cuenta no es tuya.' using errcode = '42501';
  end if;
end $$;

-- ¿Este usuario es de la cuenta (tiene entrada en Sumied)?
create or replace function public._conta_crm_chat_es_de(p_cuenta uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_profiles up where up.account_id = p_cuenta and up.user_id = p_user and coalesce(up.active, false))
$$;

-- Una línea de sistema en el chat («Ana creó el grupo…»). Hasta que la 1416 deja colgar comentarios de un chat (en
-- staging, desde la rama, solo va de verdad esta), la línea no se escribe y lo demás sigue: sin la 1416 salta el
-- disparador de la cuenta (23503) antes que la comprobación del objeto (23514).
create or replace function public._conta_crm_chat_linea(p_cuenta uuid, p_chat uuid, p_texto text) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into public.conta_crm_comentario (account_id, objeto, objeto_id, tipo, autor_id, texto)
  values (p_cuenta, 'chat', p_chat, 'sistema', auth.uid(), left(p_texto, 2000));
exception when check_violation or foreign_key_violation then null;
end $$;

-- Pone al día los chats de departamento: uno por cada departamento vivo (nace solo) y archivado el del borrado. Lo
-- llama la pantalla al abrir el chat. Devuelve cuántos ha creado.
create or replace function public.conta_crm_chat_preparar(p_cuenta uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare v_n int;
begin
  perform public._conta_crm_chat_cuenta_mia(p_cuenta);
  with n as (
    insert into public.conta_crm_chat (account_id, tipo, departamento_id, creado_por)
    select d.account_id, 'departamento', d.id, null from public.conta_crm_departamento d
     where d.account_id = p_cuenta and d.borrado_at is null
       and not exists (select 1 from public.conta_crm_chat c where c.account_id = p_cuenta and c.tipo = 'departamento' and c.departamento_id = d.id)
    on conflict do nothing returning 1)
  select count(*) into v_n from n;
  update public.conta_crm_chat c set archivado_at = coalesce(c.archivado_at, now())
    from public.conta_crm_departamento d
   where c.account_id = p_cuenta and c.tipo = 'departamento' and d.id = c.departamento_id and d.borrado_at is not null and c.archivado_at is null;
  update public.conta_crm_chat c set archivado_at = null
    from public.conta_crm_departamento d
   where c.account_id = p_cuenta and c.tipo = 'departamento' and d.id = c.departamento_id and d.borrado_at is null and c.archivado_at is not null;
  return v_n;
end $$;

-- Mis chats, el más reciente arriba (los fijados antes), con el último mensaje y lo que tengo sin leer.
create or replace function public.conta_crm_chats(p_cuenta uuid)
returns table (id uuid, tipo text, nombre text, descripcion text, departamento_id uuid, registro_id uuid, registro_titulo text,
               tarea_id uuid, tarea_titulo text, otro_id uuid, gente uuid[], soy_admin boolean, ultimo_at timestamptz,
               ultimo_texto text, ultimo_autor_id uuid, sin_leer integer, menciones integer, fijado boolean, silenciado boolean,
               archivado_at timestamptz, creado_por uuid)
language sql stable security definer set search_path = public as $$
  with mios as (select x as id from public._conta_crm_mis_chats() x)
  select c.id, c.tipo, public._conta_crm_chat_nombre(c.id), c.descripcion, c.departamento_id, c.registro_id, r.titulo, c.tarea_id, t.titulo,
         case when c.tipo = 'directo' then (select m.user_id from public.conta_crm_chat_miembro m where m.chat_id = c.id and m.user_id <> auth.uid() limit 1) end,
         coalesce((select array_agg(g) from public._conta_crm_chat_gente(c.id) g), '{}'),
         exists (select 1 from public.conta_crm_chat_miembro m where m.chat_id = c.id and m.user_id = auth.uid() and m.admin)
           or (c.tipo = 'departamento' and public._conta_crm_admin_de(c.account_id)),
         c.ultimo_at, u.texto, u.autor_id,
         (select count(*)::int from public.conta_crm_comentario x
           where x.objeto = 'chat' and x.objeto_id = c.id and x.tipo = 'mensaje' and x.borrado_at is null and x.autor_id is distinct from auth.uid()
             and x.creado_at > coalesce(l.leido_at, '-infinity')),
         (select count(*)::int from public.conta_crm_comentario x
           where x.objeto = 'chat' and x.objeto_id = c.id and x.tipo = 'mensaje' and x.borrado_at is null and auth.uid() = any (x.menciones)
             and x.creado_at > coalesce(l.leido_at, '-infinity')),
         coalesce(p.fijado, false), coalesce(p.silenciado, false), c.archivado_at, c.creado_por
    from public.conta_crm_chat c
    join mios on mios.id = c.id
    left join public.conta_crm_registro r on r.id = c.registro_id
    left join public.conta_crm_tarea t on t.id = c.tarea_id
    left join public.conta_crm_chat_pref p on p.chat_id = c.id and p.user_id = auth.uid()
    left join public.conta_crm_lectura l on l.user_id = auth.uid() and l.objeto = 'chat' and l.objeto_id = c.id
    left join lateral (select x.texto, x.autor_id from public.conta_crm_comentario x
                        where x.objeto = 'chat' and x.objeto_id = c.id and x.tipo = 'mensaje'
                        order by x.creado_at desc limit 1) u on true
   where c.account_id = p_cuenta and p_cuenta = any (public.current_user_account_ids()::uuid[])
   order by coalesce(p.fijado, false) desc, c.ultimo_at desc
$$;

-- El chat uno a uno con alguien: el que ya hay o uno nuevo.
create or replace function public.conta_crm_chat_directo(p_cuenta uuid, p_user uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_yo uuid := auth.uid(); v_par text; v_id uuid;
begin
  perform public._conta_crm_chat_cuenta_mia(p_cuenta);
  if p_user is null or p_user = v_yo then raise exception 'CRM: elige a otra persona.' using errcode = '22023'; end if;
  if not public._conta_crm_chat_es_de(p_cuenta, p_user) then
    raise exception 'CRM: esa persona no tiene entrada en Sumied en este despacho.' using errcode = '22023';
  end if;
  v_par := least(v_yo::text, p_user::text) || ':' || greatest(v_yo::text, p_user::text);
  select c.id into v_id from public.conta_crm_chat c where c.account_id = p_cuenta and c.pareja = v_par;
  if v_id is null then
    insert into public.conta_crm_chat (account_id, tipo, pareja) values (p_cuenta, 'directo', v_par)
    on conflict (account_id, pareja) where pareja is not null do nothing returning id into v_id;
    if v_id is null then select c.id into v_id from public.conta_crm_chat c where c.account_id = p_cuenta and c.pareja = v_par; end if;
    insert into public.conta_crm_chat_miembro (chat_id, user_id, account_id) values (v_id, v_yo, p_cuenta), (v_id, p_user, p_cuenta)
    on conflict do nothing;
  end if;
  return v_id;
end $$;

-- Un chat de grupo. p_datos: {nombre, descripcion, gente: [usuarios], registro_id, tarea_id}. Quien lo crea lo
-- administra. Una ficha o tarea enlazada tiene que verla quien lo crea.
create or replace function public.conta_crm_chat_crear(p_cuenta uuid, p_datos jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_yo uuid := auth.uid(); v_id uuid; u uuid; v_reg uuid; v_tar uuid; v_nombre text;
begin
  perform public._conta_crm_chat_cuenta_mia(p_cuenta);
  v_nombre := nullif(btrim(p_datos ->> 'nombre'), '');
  if v_nombre is null then raise exception 'CRM: ponle un nombre al grupo.' using errcode = '22023'; end if;
  v_reg := nullif(p_datos ->> 'registro_id', '')::uuid;
  v_tar := nullif(p_datos ->> 'tarea_id', '')::uuid;
  if v_reg is not null and (public._conta_crm_cuenta_de('registro', v_reg) is distinct from p_cuenta or not public._conta_crm_veo('registro', v_reg)) then
    raise exception 'CRM: esa ficha no existe o no la ves.' using errcode = '22023';
  end if;
  if v_tar is not null and (public._conta_crm_cuenta_de('tarea', v_tar) is distinct from p_cuenta or not public._conta_crm_veo('tarea', v_tar)) then
    raise exception 'CRM: esa tarea no existe o no la ves.' using errcode = '22023';
  end if;
  insert into public.conta_crm_chat (account_id, tipo, nombre, descripcion, registro_id, tarea_id)
  values (p_cuenta, 'grupo', v_nombre, nullif(btrim(p_datos ->> 'descripcion'), ''), v_reg, v_tar) returning id into v_id;
  insert into public.conta_crm_chat_miembro (chat_id, user_id, account_id, admin) values (v_id, v_yo, p_cuenta, true);
  for u in select distinct e::uuid from jsonb_array_elements_text(coalesce(p_datos -> 'gente', '[]')) e loop
    if u <> v_yo then
      if not public._conta_crm_chat_es_de(p_cuenta, u) then raise exception 'CRM: alguien de la lista no es de este despacho.' using errcode = '22023'; end if;
      insert into public.conta_crm_chat_miembro (chat_id, user_id, account_id) values (v_id, u, p_cuenta) on conflict do nothing;
    end if;
  end loop;
  perform public._conta_crm_chat_linea(p_cuenta, v_id, public._conta_crm_persona_nombre(p_cuenta, v_yo) || ' creó el grupo «' || v_nombre || '»');
  return v_id;
end $$;

-- Cambiar un grupo (o invitar a uno de departamento). p_datos: {nombre, descripcion, anadir: [], quitar: [],
-- archivar: bool}. Lo hace quien lo administra (en uno de departamento, el administrador del CRM o su responsable).
-- Devuelve el texto de lo hecho (regla 8).
create or replace function public.conta_crm_chat_cambiar(p_chat uuid, p_datos jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare
  c record; v_yo uuid := auth.uid(); u uuid; v_quien text; v_hecho text[] := '{}'; v_n int;
begin
  select * into c from public.conta_crm_chat where id = p_chat;
  if c.id is null or not public._conta_crm_chat_veo(p_chat) then raise exception 'CRM: ese chat no existe o no estás en él.' using errcode = 'P0002'; end if;
  if c.tipo = 'directo' then raise exception 'CRM: un chat uno a uno no se cambia.' using errcode = '22023'; end if;
  if not (exists (select 1 from public.conta_crm_chat_miembro m where m.chat_id = p_chat and m.user_id = v_yo and m.admin)
          or public._conta_crm_admin_de(c.account_id)
          or (c.tipo = 'departamento' and exists (select 1 from public.conta_crm_departamento d join public.conta_crm_persona p on p.id = d.responsable_id
                                                   where d.id = c.departamento_id and p.user_id = v_yo))) then
    raise exception 'CRM: este chat lo cambia quien lo administra.' using errcode = '42501';
  end if;
  v_quien := public._conta_crm_persona_nombre(c.account_id, v_yo);
  if c.tipo = 'grupo' and nullif(btrim(p_datos ->> 'nombre'), '') is not null and btrim(p_datos ->> 'nombre') is distinct from c.nombre then
    update public.conta_crm_chat set nombre = btrim(p_datos ->> 'nombre') where id = p_chat;
    v_hecho := v_hecho || ('cambió el nombre a «' || btrim(p_datos ->> 'nombre') || '»');
  end if;
  if p_datos ? 'descripcion' then
    update public.conta_crm_chat set descripcion = nullif(btrim(p_datos ->> 'descripcion'), '') where id = p_chat;
  end if;
  for u in select distinct e::uuid from jsonb_array_elements_text(coalesce(p_datos -> 'anadir', '[]')) e loop
    if not public._conta_crm_chat_es_de(c.account_id, u) then raise exception 'CRM: alguien de la lista no es de este despacho.' using errcode = '22023'; end if;
    insert into public.conta_crm_chat_miembro (chat_id, user_id, account_id) values (p_chat, u, c.account_id) on conflict do nothing;
    get diagnostics v_n = row_count;
    if v_n > 0 then v_hecho := v_hecho || ('añadió a ' || public._conta_crm_persona_nombre(c.account_id, u)); end if;
  end loop;
  for u in select distinct e::uuid from jsonb_array_elements_text(coalesce(p_datos -> 'quitar', '[]')) e loop
    delete from public.conta_crm_chat_miembro where chat_id = p_chat and user_id = u;
    get diagnostics v_n = row_count;
    if v_n > 0 then v_hecho := v_hecho || ('quitó a ' || public._conta_crm_persona_nombre(c.account_id, u)); end if;
  end loop;
  if c.tipo = 'grupo' and not exists (select 1 from public.conta_crm_chat_miembro m where m.chat_id = p_chat and m.admin) then
    -- Nunca un grupo sin quien lo administre: pasa a quien lleve más tiempo.
    update public.conta_crm_chat_miembro set admin = true
     where (chat_id, user_id) = (select m.chat_id, m.user_id from public.conta_crm_chat_miembro m where m.chat_id = p_chat order by m.unido_at limit 1);
  end if;
  if c.tipo = 'grupo' and p_datos ? 'archivar' then
    if (p_datos ->> 'archivar')::boolean and c.archivado_at is null then
      update public.conta_crm_chat set archivado_at = now() where id = p_chat; v_hecho := v_hecho || 'archivó el grupo'::text;
    elsif not (p_datos ->> 'archivar')::boolean and c.archivado_at is not null then
      update public.conta_crm_chat set archivado_at = null where id = p_chat; v_hecho := v_hecho || 'sacó el grupo del archivo'::text;
    end if;
  end if;
  if cardinality(v_hecho) = 0 then return 'No había nada que cambiar.'; end if;
  perform public._conta_crm_chat_linea(c.account_id, p_chat, v_quien || ' ' || array_to_string(v_hecho, ', '));
  return initcap(left(array_to_string(v_hecho, ', '), 1)) || substr(array_to_string(v_hecho, ', '), 2) || '.';
end $$;

-- Salir de un grupo (de un directo o de un departamento no se sale: se silencia).
create or replace function public.conta_crm_chat_salir(p_chat uuid) returns text
language plpgsql security definer set search_path = public as $$
declare c record; v_yo uuid := auth.uid();
begin
  select * into c from public.conta_crm_chat where id = p_chat;
  if c.id is null or not public._conta_crm_chat_veo(p_chat) then raise exception 'CRM: ese chat no existe o no estás en él.' using errcode = 'P0002'; end if;
  if c.tipo <> 'grupo' then raise exception 'CRM: de este chat no se sale; puedes silenciarlo.' using errcode = '22023'; end if;
  delete from public.conta_crm_chat_miembro where chat_id = p_chat and user_id = v_yo;
  if not exists (select 1 from public.conta_crm_chat_miembro m where m.chat_id = p_chat and m.admin) then
    update public.conta_crm_chat_miembro set admin = true
     where (chat_id, user_id) = (select m.chat_id, m.user_id from public.conta_crm_chat_miembro m where m.chat_id = p_chat order by m.unido_at limit 1);
  end if;
  perform public._conta_crm_chat_linea(c.account_id, p_chat, public._conta_crm_persona_nombre(c.account_id, v_yo) || ' salió del grupo');
  return 'Has salido de «' || c.nombre || '».';
end $$;

-- Fijar o silenciar un chat (lo mío). Null deja como está.
create or replace function public.conta_crm_chat_pref(p_chat uuid, p_fijado boolean default null, p_silenciado boolean default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid; r record;
begin
  if not public._conta_crm_chat_veo(p_chat) then raise exception 'CRM: ese chat no existe o no estás en él.' using errcode = 'P0002'; end if;
  select account_id into v_cuenta from public.conta_crm_chat where id = p_chat;
  insert into public.conta_crm_chat_pref (chat_id, user_id, account_id, fijado, silenciado)
  values (p_chat, auth.uid(), v_cuenta, coalesce(p_fijado, false), coalesce(p_silenciado, false))
  on conflict (chat_id, user_id) do update
    set fijado = coalesce(p_fijado, public.conta_crm_chat_pref.fijado), silenciado = coalesce(p_silenciado, public.conta_crm_chat_pref.silenciado)
  returning fijado, silenciado into r;
  return jsonb_build_object('fijado', r.fijado, 'silenciado', r.silenciado);
end $$;

-- El espacio de un chat (sobre todo, el de un departamento): su gente, las tareas abiertas de su gente que quien
-- mira puede ver (con su RLS: esto lee como quien llama) y los archivos del chat.
create or replace function public.conta_crm_chat_espacio(p_chat uuid) returns jsonb
language plpgsql stable security invoker set search_path = public as $$
declare c record; v_gente uuid[];
begin
  if not public._conta_crm_chat_veo(p_chat) then raise exception 'CRM: ese chat no existe o no estás en él.' using errcode = 'P0002'; end if;
  select x.id, x.account_id, x.tipo, x.tarea_id into c from public.conta_crm_chat x where x.id = p_chat;
  v_gente := coalesce((select array_agg(g) from public._conta_crm_chat_gente(p_chat) g), '{}');
  return jsonb_build_object(
    'gente', to_jsonb(v_gente),
    'tareas', coalesce((
      select jsonb_agg(jsonb_build_object('id', t.id, 'titulo', t.titulo, 'responsable_id', t.responsable_id, 'vence_at', t.vence_at,
                                          'estado', public._conta_crm_tarea_estado(t.estado, t.hecha_at, t.archivado_at), 'prioridad', t.prioridad)
                       order by t.vence_at nulls last, t.creado_at)
        from (select * from public.conta_crm_tarea t
               where t.account_id = c.account_id and t.hecha_at is null and t.archivado_at is null and t.padre_id is null
                 and (t.id = c.tarea_id or (c.tipo <> 'directo' and t.responsable_id = any (v_gente)))
               order by t.vence_at nulls last limit 50) t), '[]'),
    'archivos', coalesce((
      select jsonb_agg(jsonb_build_object('id', a.id, 'nombre', a.nombre, 'ruta', a.ruta, 'tipo_mime', a.tipo_mime, 'bytes', a.bytes,
                                          'subido_por', a.subido_por, 'creado_at', a.creado_at) order by a.creado_at desc)
        from public.conta_crm_archivo a where a.objeto = 'chat' and a.objeto_id = p_chat and a.borrado_at is null), '[]'));
end $$;

-- Buscar en lo escrito en mis chats (los 50 más recientes que casan).
create or replace function public.conta_crm_chat_buscar(p_cuenta uuid, p_texto text)
returns table (chat_id uuid, chat text, comentario_id uuid, autor_id uuid, texto text, creado_at timestamptz)
language sql stable security definer set search_path = public as $$
  select x.objeto_id, public._conta_crm_chat_nombre(x.objeto_id), x.id, x.autor_id, x.texto, x.creado_at
    from public.conta_crm_comentario x
   where x.account_id = p_cuenta and p_cuenta = any (public.current_user_account_ids()::uuid[])
     and x.objeto = 'chat' and x.tipo = 'mensaje' and x.borrado_at is null
     and length(btrim(coalesce(p_texto, ''))) >= 2 and x.texto ilike '%' || replace(replace(btrim(p_texto), '%', '\%'), '_', '\_') || '%'
     and x.objeto_id in (select public._conta_crm_mis_chats())
   order by x.creado_at desc limit 50
$$;

-- ── 5 · Permisos de las funciones ────────────────────────────────────────────────────────────────────────────────
revoke all on function public._conta_crm_dep_rama(uuid) from public, anon;
grant execute on function public._conta_crm_dep_rama(uuid) to authenticated, service_role;
revoke all on function public._conta_crm_chat_gente(uuid) from public, anon;
grant execute on function public._conta_crm_chat_gente(uuid) to authenticated, service_role;
revoke all on function public._conta_crm_mis_chats() from public, anon;
grant execute on function public._conta_crm_mis_chats() to authenticated, service_role;
revoke all on function public._conta_crm_chat_veo(uuid) from public, anon;
grant execute on function public._conta_crm_chat_veo(uuid) to authenticated, service_role;
revoke all on function public._conta_crm_chat_nombre(uuid) from public, anon;
grant execute on function public._conta_crm_chat_nombre(uuid) to authenticated, service_role;
revoke all on function public._conta_crm_chat_cuenta_mia(uuid) from public, anon;
grant execute on function public._conta_crm_chat_cuenta_mia(uuid) to authenticated, service_role;
revoke all on function public._conta_crm_chat_es_de(uuid, uuid) from public, anon;
grant execute on function public._conta_crm_chat_es_de(uuid, uuid) to authenticated, service_role;
revoke all on function public.conta_crm_chat_preparar(uuid) from public, anon;
grant execute on function public.conta_crm_chat_preparar(uuid) to authenticated, service_role;
revoke all on function public.conta_crm_chats(uuid) from public, anon;
grant execute on function public.conta_crm_chats(uuid) to authenticated, service_role;
revoke all on function public.conta_crm_chat_directo(uuid, uuid) from public, anon;
grant execute on function public.conta_crm_chat_directo(uuid, uuid) to authenticated, service_role;
revoke all on function public.conta_crm_chat_crear(uuid, jsonb) from public, anon;
grant execute on function public.conta_crm_chat_crear(uuid, jsonb) to authenticated, service_role;
revoke all on function public.conta_crm_chat_cambiar(uuid, jsonb) from public, anon;
grant execute on function public.conta_crm_chat_cambiar(uuid, jsonb) to authenticated, service_role;
revoke all on function public.conta_crm_chat_salir(uuid) from public, anon;
grant execute on function public.conta_crm_chat_salir(uuid) to authenticated, service_role;
revoke all on function public.conta_crm_chat_pref(uuid, boolean, boolean) from public, anon;
grant execute on function public.conta_crm_chat_pref(uuid, boolean, boolean) to authenticated, service_role;
revoke all on function public.conta_crm_chat_espacio(uuid) from public, anon;
grant execute on function public.conta_crm_chat_espacio(uuid) to authenticated, service_role;
revoke all on function public.conta_crm_chat_buscar(uuid, text) from public, anon;
grant execute on function public.conta_crm_chat_buscar(uuid, text) to authenticated, service_role;
revoke all on function public._conta_crm_chat_linea(uuid, uuid, text) from public, anon, authenticated;
