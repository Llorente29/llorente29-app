-- supabase/migrations/20261225T1230_ohtu1m_espj_tarea_espejo.sql
--
-- ESPJ · Una tarea del CRM, igual en Sumied y en Bitrix24 (Julio, 25/12/2026: «lo que ocurra en uno se envía al otro», «que se
-- pueda escribir en los dos»; participan solo las personas que se dicen al ponerla). Esto es la parte de la base; quien habla
-- con Bitrix24 es la función conta-crm-tarea-espejo, que se despierta cada minuto SOLO si hay alguna tarea con la copia puesta.
--   · conta_crm_tarea_espejo: qué tareas van en los dos sitios, con quién, y cómo quedó cada lado la última vez (base). Con eso
--     se sabe en qué lado ha cambiado algo, y lo que copia la propia función no vuelve de rebote.
--   · conta_crm_tarea_espejo_par: la pareja de cada paso, mensaje y archivo. Una por elemento y por lado: no se repite.
--   · conta_crm_tarea_espejo_aplicar: lo que llega de Bitrix24 y su pareja, en la misma transacción. Firma quien lo hizo allí.
--     Si en Sumied ha cambiado entre medias, no lo pisa: lo ve la vuelta siguiente.
-- Solo AÑADE. No cambia ninguna función ni fila que exista, y ninguna tarea nace con la copia puesta: la pone
-- conta_crm_tarea_espejo_crear, solo el servidor. Nada en el camino del pedido. Se puede pasar dos veces.
-- Vuelta atrás: supabase/vuelta-atras/20261225T1230_ohtu1m_espj_tarea_espejo.down.sql

create table if not exists public.conta_crm_tarea_espejo (
  tarea_id      uuid primary key references public.conta_crm_tarea(id) on delete cascade,
  account_id    uuid not null references public.accounts(id) on delete cascade,
  encendido     boolean not null default true,
  gente         text[] not null check (cardinality(gente) between 1 and 20),
  bitrix_id     text check (bitrix_id ~ '^[0-9]+$'),
  chat_id       text check (chat_id ~ '^[0-9]+$'),
  creando_at    timestamptz,
  base          jsonb not null default '{}'::jsonb check (jsonb_typeof(base) = 'object'),
  leido_hasta   bigint not null default 0,
  tomada_hasta  timestamptz,
  ultimo_ok_at  timestamptz,
  error         text,
  error_at      timestamptz,
  fallos        integer not null default 0,
  cambiado_por  uuid,
  creado_at     timestamptz not null default now(),
  unique (account_id, bitrix_id)
);
comment on table public.conta_crm_tarea_espejo is
  'ESPJ · Las tareas que van iguales en Sumied y en Bitrix24. gente: los usuarios de Bitrix24 que pueden estar en ella; a nadie más se le pone. base: cómo quedó cada lado la última vez que se copió. error: por qué no se copia, en palabras.';
alter table public.conta_crm_tarea_espejo enable row level security;
revoke all on public.conta_crm_tarea_espejo from public, anon, authenticated;
grant all on public.conta_crm_tarea_espejo to service_role;

create table if not exists public.conta_crm_tarea_espejo_par (
  id          uuid primary key default gen_random_uuid(),
  tarea_id    uuid not null references public.conta_crm_tarea_espejo(tarea_id) on delete cascade,
  tipo        text not null check (tipo in ('lista', 'punto', 'comentario', 'archivo')),
  sumied_id   text not null,
  bitrix_id   text,
  base        jsonb not null default '{}'::jsonb check (jsonb_typeof(base) = 'object'),
  estado      text not null default 'copiado' check (estado in ('enviando', 'copiado', 'borrado')),
  enviado_at  timestamptz,
  creado_at   timestamptz not null default now(),
  unique (tarea_id, tipo, sumied_id),
  unique (tarea_id, tipo, bitrix_id),
  check (estado = 'enviando' or bitrix_id is not null)
);
comment on table public.conta_crm_tarea_espejo_par is
  'ESPJ · Cada paso, mensaje y archivo de una tarea copiada, con su pareja en Bitrix24. «enviando»: ha salido y falta saber su número; antes de repetirlo se busca allí.';
alter table public.conta_crm_tarea_espejo_par enable row level security;
revoke all on public.conta_crm_tarea_espejo_par from public, anon, authenticated;
grant all on public.conta_crm_tarea_espejo_par to service_role;

-- ── 1 · Poner la copia. Solo el servidor, y solo si toda la gente de la tarea está entre la permitida ──
create or replace function public.conta_crm_tarea_espejo_crear(p_tarea uuid, p_gente text[]) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare t public.conta_crm_tarea; v_users uuid[]; v_fuera int;
begin
  select * into t from public.conta_crm_tarea where id = p_tarea for update;
  if t.id is null then raise exception 'Esa tarea no existe.' using errcode = 'P0002'; end if;
  if t.externo_id is not null then raise exception 'Esa tarea ya se trajo de Bitrix24.' using errcode = '22023'; end if;
  if exists (select 1 from public.conta_crm_tarea_espejo where tarea_id = p_tarea) then return jsonb_build_object('puesta', false, 'porque', 'ya la tenía'); end if;
  select array_agg(public._conta_crm_usuario_de_bitrix(t.account_id, g)) into v_users from unnest(p_gente) g;
  if v_users is null or array_position(v_users, null) is not null then raise exception 'Alguna de esas personas de Bitrix24 no tiene usuario en Sumied.' using errcode = '22023'; end if;
  if t.responsable_id is null then raise exception 'La tarea tiene que tener responsable.' using errcode = '22023'; end if;
  select count(*) into v_fuera from (
    select t.responsable_id u union select t.creada_por where t.creada_por is not null
    union select p.user_id from public.conta_crm_tarea_persona p where p.tarea_id = p_tarea) x where not (x.u = any (v_users));
  if v_fuera > 0 then raise exception 'Hay % personas en la tarea que no están entre las permitidas.', v_fuera using errcode = '22023'; end if;
  insert into public.conta_crm_tarea_espejo (tarea_id, account_id, gente) values (p_tarea, t.account_id, p_gente);
  return jsonb_build_object('puesta', true);
end $$;
revoke all on function public.conta_crm_tarea_espejo_crear(uuid, text[]) from public, anon, authenticated;
grant execute on function public.conta_crm_tarea_espejo_crear(uuid, text[]) to service_role;

-- ── 2 · El turno: una tarea no la copian dos a la vez. Tras un fallo se espera un poco más cada vez (hasta media hora) ──
create or replace function public._conta_crm_tarea_espejo_toca(e public.conta_crm_tarea_espejo) returns boolean
language sql stable security definer set search_path = public as $$
  select e.encendido and coalesce(e.tomada_hasta, '-infinity') < now()
     and (e.fallos = 0 or e.error_at < now() - make_interval(mins => least(e.fallos, 30)))
     and exists (select 1 from public.conta_crm c where c.account_id = e.account_id and c.crm = 'bitrix24' and coalesce(c.actualizar, false) and c.tareas_ref is not null)
$$;
revoke all on function public._conta_crm_tarea_espejo_toca(public.conta_crm_tarea_espejo) from public, anon, authenticated;

create or replace function public.conta_crm_tarea_espejo_tomar(p_limite integer default 5) returns table (tarea_id uuid, account_id uuid, portal text)
language plpgsql volatile security definer set search_path = public as $$
begin
  return query
  with x as (select e.tarea_id from public.conta_crm_tarea_espejo e where public._conta_crm_tarea_espejo_toca(e)
              order by e.ultimo_ok_at nulls first limit greatest(1, least(p_limite, 20)) for update skip locked)
  update public.conta_crm_tarea_espejo e set tomada_hasta = now() + interval '3 minutes' from x, public.conta_crm c
   where e.tarea_id = x.tarea_id and c.account_id = e.account_id and c.crm = 'bitrix24'
  returning e.tarea_id, e.account_id, c.portal;
end $$;
revoke all on function public.conta_crm_tarea_espejo_tomar(integer) from public, anon, authenticated;
grant execute on function public.conta_crm_tarea_espejo_tomar(integer) to service_role;

-- ── 3 · Cómo está la tarea en Sumied, entera ──
create or replace function public.conta_crm_tarea_espejo_leer(p_tarea uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'espejo', jsonb_build_object('bitrix_id', e.bitrix_id, 'chat_id', e.chat_id, 'creando_at', e.creando_at, 'gente', to_jsonb(e.gente), 'base', e.base, 'leido_hasta', e.leido_hasta),
    'tarea', jsonb_build_object('titulo', t.titulo, 'detalle', coalesce(t.detalle, ''), 'estado', public._conta_crm_tarea_estado(t.estado, t.hecha_at, t.archivado_at), 'prioridad', t.prioridad,
      'vence_at', t.vence_at, 'responsable_id', t.responsable_id, 'cambiado_at', t.cambiado_at),
    'personas', (select coalesce(jsonb_agg(jsonb_build_object('bitrix_id', g, 'user_id', u, 'nombre', public._conta_crm_persona_nombre(t.account_id, u))), '[]'::jsonb)
                   from unnest(e.gente) g cross join lateral (select public._conta_crm_usuario_de_bitrix(t.account_id, g) u) z),
    'puntos', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'lista', p.lista, 'texto', p.texto, 'hecho', p.hecho_at is not null, 'orden', p.orden)
                 order by (select min(x.orden) from public.conta_crm_tarea_punto x where x.tarea_id = p.tarea_id and x.lista = p.lista), p.lista, p.orden, p.id), '[]'::jsonb)
                 from public.conta_crm_tarea_punto p where p.tarea_id = t.id),
    'comentarios', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'autor_id', c.autor_id, 'autor', public._conta_crm_persona_nombre(t.account_id, c.autor_id), 'texto', c.texto,
                 'respuesta_a', c.respuesta_a, 'borrado', c.borrado_at is not null) order by c.creado_at, c.id), '[]'::jsonb)
                 from public.conta_crm_comentario c where c.objeto = 'tarea' and c.objeto_id = t.id and c.tipo = 'mensaje'),
    'archivos', (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'ruta', a.ruta, 'nombre', a.nombre, 'bytes', a.bytes, 'comentario_id', a.comentario_id, 'subido_por', a.subido_por,
                 'autor', public._conta_crm_persona_nombre(t.account_id, a.subido_por), 'borrado', a.borrado_at is not null) order by a.creado_at, a.id), '[]'::jsonb)
                 from public.conta_crm_archivo a where a.objeto = 'tarea' and a.objeto_id = t.id),
    'pares', (select coalesce(jsonb_agg(jsonb_build_object('tipo', r.tipo, 'sumied_id', r.sumied_id, 'bitrix_id', r.bitrix_id, 'base', r.base, 'estado', r.estado, 'enviado_at', r.enviado_at)), '[]'::jsonb)
                 from public.conta_crm_tarea_espejo_par r where r.tarea_id = t.id))
    from public.conta_crm_tarea_espejo e join public.conta_crm_tarea t on t.id = e.tarea_id where e.tarea_id = p_tarea
$$;
revoke all on function public.conta_crm_tarea_espejo_leer(uuid) from public, anon, authenticated;
grant execute on function public.conta_crm_tarea_espejo_leer(uuid) to service_role;

-- ── 4 · Lo que llega de Bitrix24, de uno en uno: el cambio y su pareja a la vez ──
create or replace function public.conta_crm_tarea_espejo_aplicar(p_tarea uuid, p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  e public.conta_crm_tarea_espejo; t public.conta_crm_tarea; v_que text := p ->> 'que'; v_actor uuid; v_claims text := current_setting('request.jwt.claims', true);
  c jsonb := coalesce(p -> 'cambios', '{}'::jsonb); a jsonb := coalesce(p -> 'antes', '{}'::jsonb); v_id uuid; v_bitrix text := p ->> 'bitrix_id'; v_texto text; u uuid;
  pt public.conta_crm_tarea_punto; co public.conta_crm_comentario; v_hecho boolean := false; v_saltado text[] := '{}';
begin
  if auth.uid() is not null then raise exception 'Esto lo hace el servidor.' using errcode = '42501'; end if;
  select * into e from public.conta_crm_tarea_espejo where tarea_id = p_tarea and encendido for update;
  if e.tarea_id is null then return jsonb_build_object('hecho', false, 'porque', 'la copia está parada'); end if;
  select * into t from public.conta_crm_tarea where id = p_tarea for update;
  v_actor := public._conta_crm_usuario_de_bitrix(e.account_id, p ->> 'autor');
  -- Si ya tiene pareja, ya se copió: no se repite.
  if v_que in ('punto_nuevo', 'comentario_nuevo', 'archivo_nuevo')
     and exists (select 1 from public.conta_crm_tarea_espejo_par r where r.tarea_id = p_tarea and r.tipo = split_part(v_que, '_', 1) and r.bitrix_id = v_bitrix) then
    return jsonb_build_object('hecho', false, 'porque', 'ya estaba');
  end if;
  -- La firma de los cambios: quien los hizo en Bitrix24. Los mensajes llevan su autor y su fecha aparte.
  if v_actor is not null and v_que in ('tarea', 'punto_nuevo', 'punto', 'punto_borrar') then
    perform set_config('request.jwt.claims', jsonb_build_object('sub', v_actor, 'role', 'service_role')::text, true);
  end if;

  if v_que = 'tarea' then
    if c ? 'titulo' and t.titulo is distinct from a ->> 'titulo' then c := c - 'titulo'; v_saltado := v_saltado || 'titulo'::text; end if;
    if c ? 'detalle' and coalesce(t.detalle, '') is distinct from coalesce(a ->> 'detalle', '') then c := c - 'detalle'; v_saltado := v_saltado || 'detalle'::text; end if;
    if c ? 'estado' and public._conta_crm_tarea_estado(t.estado, t.hecha_at, t.archivado_at) is distinct from a ->> 'estado' then c := c - 'estado'; v_saltado := v_saltado || 'estado'::text; end if;
    if c ? 'prioridad' and t.prioridad is distinct from (a ->> 'prioridad')::int then c := c - 'prioridad'; v_saltado := v_saltado || 'prioridad'::text; end if;
    if c ? 'vence_at' and t.vence_at is distinct from (a ->> 'vence_at')::timestamptz then c := c - 'vence_at'; v_saltado := v_saltado || 'vence_at'::text; end if;
    if c ? 'responsable_id' and t.responsable_id is distinct from (a ->> 'responsable_id')::uuid then c := c - 'responsable_id'; v_saltado := v_saltado || 'responsable_id'::text; end if;
    if c <> '{}'::jsonb then
      update public.conta_crm_tarea set
        titulo = case when c ? 'titulo' then left(c ->> 'titulo', 200) else titulo end,
        detalle = case when c ? 'detalle' then nullif(c ->> 'detalle', '') else detalle end,
        estado = case when c ? 'estado' then c ->> 'estado' else estado end,
        prioridad = case when c ? 'prioridad' then (c ->> 'prioridad')::int else prioridad end,
        vence_at = case when c ? 'vence_at' then (c ->> 'vence_at')::timestamptz else vence_at end,
        responsable_id = case when c ? 'responsable_id' then (c ->> 'responsable_id')::uuid else responsable_id end
       where id = p_tarea;
      v_hecho := true;
    end if;

  elsif v_que = 'punto_nuevo' then
    insert into public.conta_crm_tarea_punto (account_id, tarea_id, lista, texto, orden, hecho_at, hecho_por)
    values (e.account_id, p_tarea, left(p ->> 'lista', 80), left(p ->> 'texto', 500),
            coalesce((select max(x.orden) from public.conta_crm_tarea_punto x where x.tarea_id = p_tarea), 0) + 1,
            case when (p ->> 'hecho')::boolean then now() end, case when (p ->> 'hecho')::boolean then v_actor end)
    returning id into v_id;
    insert into public.conta_crm_tarea_espejo_par (tarea_id, tipo, sumied_id, bitrix_id, base) values (p_tarea, 'punto', v_id::text, v_bitrix, p -> 'base');
    v_hecho := true;

  elsif v_que in ('punto', 'punto_borrar') then
    select * into pt from public.conta_crm_tarea_punto where id = (p ->> 'sumied_id')::uuid and tarea_id = p_tarea for update;
    if pt.id is not null and pt.texto is not distinct from a ->> 'texto' and pt.lista is not distinct from a ->> 'lista' and (pt.hecho_at is not null) is not distinct from (a ->> 'hecho')::boolean then
      if v_que = 'punto' then
        update public.conta_crm_tarea_punto set texto = left(coalesce(c ->> 'texto', texto), 500), lista = left(coalesce(c ->> 'lista', lista), 80),
          hecho_at = case when not (c ? 'hecho') then hecho_at when (c ->> 'hecho')::boolean then coalesce(hecho_at, now()) end,
          hecho_por = case when not (c ? 'hecho') then hecho_por when (c ->> 'hecho')::boolean then coalesce(hecho_por, v_actor) end
         where id = pt.id;
        update public.conta_crm_tarea_espejo_par set base = p -> 'base' where tarea_id = p_tarea and tipo = 'punto' and sumied_id = pt.id::text;
      else
        delete from public.conta_crm_tarea_punto where id = pt.id;
        delete from public.conta_crm_tarea_espejo_par where tarea_id = p_tarea and tipo = 'punto' and sumied_id = pt.id::text;
        insert into public.conta_crm_comentario (account_id, objeto, objeto_id, tipo, autor_id, texto, datos)
        values (e.account_id, 'tarea', p_tarea, 'sistema', v_actor, left(public._conta_crm_persona_nombre(e.account_id, v_actor) || ' quitó en Bitrix24 el paso: ' || pt.texto, 20000), jsonb_build_object('accion', 'espejo'));
      end if;
      v_hecho := true;
    end if;

  elsif v_que = 'comentario_nuevo' then
    v_texto := left(p ->> 'texto', 20000);
    -- Con su fecha de Bitrix24 (BTAR). Así el alta no avisa; el aviso va detrás, aquí mismo.
    perform set_config('conta_crm.trayendo', 'si', true);
    insert into public.conta_crm_comentario (account_id, objeto, objeto_id, tipo, autor_id, texto, creado_at, respuesta_a, datos)
    values (e.account_id, 'tarea', p_tarea, 'mensaje', v_actor, v_texto, coalesce((p ->> 'at')::timestamptz, now()),
            (select x.id from public.conta_crm_comentario x where x.id = (p ->> 'respuesta_a')::uuid and x.objeto = 'tarea' and x.objeto_id = p_tarea),
            jsonb_strip_nulls(jsonb_build_object('bitrix_id', v_bitrix, 'bitrix_autor', case when v_actor is null then p ->> 'nombre' end)))
    returning id into v_id;
    perform set_config('conta_crm.trayendo', '', true);
    insert into public.conta_crm_tarea_espejo_par (tarea_id, tipo, sumied_id, bitrix_id, base) values (p_tarea, 'comentario', v_id::text, v_bitrix, p -> 'base');
    for u in select x from (select t.responsable_id x union select t.creada_por union select q.user_id from public.conta_crm_tarea_persona q where q.tarea_id = p_tarea) s
              where x is not null and x is distinct from v_actor loop
      perform public._conta_crm_avisar(e.account_id, u, coalesce(case when v_actor is null then p ->> 'nombre' end, public._conta_crm_persona_nombre(e.account_id, v_actor)) || ' comentó en «' || t.titulo || '»: ' || left(v_texto, 200),
                                       'tarea', p_tarea, t.registro_id);
    end loop;
    v_hecho := true;

  elsif v_que in ('comentario', 'comentario_borrar') then
    select * into co from public.conta_crm_comentario where id = (p ->> 'sumied_id')::uuid and objeto = 'tarea' and objeto_id = p_tarea and tipo = 'mensaje' for update;
    if co.id is not null and co.borrado_at is null and co.texto is not distinct from a ->> 'texto' then
      if v_que = 'comentario' then
        update public.conta_crm_comentario set texto = left(c ->> 'texto', 20000) where id = co.id;
        update public.conta_crm_tarea_espejo_par set base = p -> 'base' where tarea_id = p_tarea and tipo = 'comentario' and sumied_id = co.id::text;
      else
        update public.conta_crm_comentario set borrado_at = now() where id = co.id;
        update public.conta_crm_tarea_espejo_par set estado = 'borrado' where tarea_id = p_tarea and tipo = 'comentario' and sumied_id = co.id::text;
      end if;
      v_hecho := true;
    end if;

  elsif v_que = 'archivo_nuevo' then
    insert into public.conta_crm_archivo (account_id, objeto, objeto_id, comentario_id, ruta, nombre, tipo_mime, bytes, subido_por)
    values (e.account_id, 'tarea', p_tarea, (select x.id from public.conta_crm_comentario x where x.id = (p ->> 'comentario_id')::uuid and x.objeto = 'tarea' and x.objeto_id = p_tarea),
            p ->> 'ruta', left(p ->> 'nombre', 255), p ->> 'tipo_mime', (p ->> 'bytes')::bigint, v_actor)
    returning id into v_id;
    insert into public.conta_crm_tarea_espejo_par (tarea_id, tipo, sumied_id, bitrix_id, base) values (p_tarea, 'archivo', v_id::text, v_bitrix, '{}'::jsonb);
    v_hecho := true;

  elsif v_que = 'archivo_borrar' then
    update public.conta_crm_archivo set borrado_at = now() where id = (p ->> 'sumied_id')::uuid and objeto = 'tarea' and objeto_id = p_tarea and borrado_at is null;
    v_hecho := found;
    update public.conta_crm_tarea_espejo_par set estado = 'borrado' where tarea_id = p_tarea and tipo = 'archivo' and sumied_id = p ->> 'sumied_id';

  elsif v_que = 'nota' then
    insert into public.conta_crm_comentario (account_id, objeto, objeto_id, tipo, autor_id, texto, datos)
    values (e.account_id, 'tarea', p_tarea, 'sistema', null, left(p ->> 'texto', 20000), jsonb_build_object('accion', 'espejo'));
    v_hecho := true;
  else
    raise exception 'No se sabe aplicar «%».', v_que using errcode = '22023';
  end if;

  perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);
  return jsonb_build_object('hecho', v_hecho, 'id', v_id, 'saltados', to_jsonb(v_saltado));
end $$;
revoke all on function public.conta_crm_tarea_espejo_aplicar(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.conta_crm_tarea_espejo_aplicar(uuid, jsonb) to service_role;

-- ── 5 · Lo que ve la ficha de la tarea, y pararla o seguir ──
create or replace function public.conta_crm_tarea_espejo_ver(p_tarea uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  if auth.uid() is null or not public._conta_crm_tarea_permiso(p_tarea, false) then return null; end if;
  select jsonb_build_object('encendido', e.encendido, 'ultimo_ok_at', e.ultimo_ok_at, 'error', e.error, 'apagado_general', not coalesce(c.actualizar, false),
           'url', case when e.bitrix_id is not null and c.portal is not null then 'https://' || c.portal || '/company/personal/user/' || e.gente[1] || '/tasks/task/view/' || e.bitrix_id || '/' end,
           'puedo', public._conta_crm_tarea_permiso(p_tarea, true)) into r
    from public.conta_crm_tarea_espejo e left join public.conta_crm c on c.account_id = e.account_id and c.crm = 'bitrix24' where e.tarea_id = p_tarea;
  return r;
end $$;
revoke all on function public.conta_crm_tarea_espejo_ver(uuid) from public, anon;
grant execute on function public.conta_crm_tarea_espejo_ver(uuid) to authenticated;

create or replace function public.conta_crm_tarea_espejo_poner(p_tarea uuid, p_encendido boolean) returns boolean
language plpgsql volatile security definer set search_path = public as $$
declare v_cuenta uuid;
begin
  if auth.uid() is null or not public._conta_crm_tarea_permiso(p_tarea, true) then raise exception 'No puedes cambiar esta tarea.' using errcode = '42501'; end if;
  update public.conta_crm_tarea_espejo set encendido = p_encendido, cambiado_por = auth.uid(), error = null, error_at = null, fallos = 0
   where tarea_id = p_tarea and encendido is distinct from p_encendido returning account_id into v_cuenta;
  if v_cuenta is not null then
    insert into public.conta_crm_comentario (account_id, objeto, objeto_id, tipo, autor_id, texto, datos)
    values (v_cuenta, 'tarea', p_tarea, 'sistema', auth.uid(), public._conta_crm_persona_nombre(v_cuenta, auth.uid()) || case when p_encendido then ' volvió a poner' else ' paró' end || ' la copia con Bitrix24', jsonb_build_object('accion', 'espejo'));
  end if;
  return p_encendido;
end $$;
revoke all on function public.conta_crm_tarea_espejo_poner(uuid, boolean) from public, anon;
grant execute on function public.conta_crm_tarea_espejo_poner(uuid, boolean) to authenticated;

-- ── 6 · El reloj ──
create or replace function public.conta_crm_tarea_espejo_despertar() returns void
language plpgsql security definer set search_path = public as $$
declare v_secreto text;
begin
  if not exists (select 1 from public.conta_crm_tarea_espejo e where public._conta_crm_tarea_espejo_toca(e)) then return; end if;
  select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'cron_secret';
  if v_secreto is null then raise exception 'Falta cron_secret en el Vault: no se puede despertar a conta-crm-tarea-espejo.' using errcode = '55000'; end if;
  perform net.http_post(url := public._project_url() || '/functions/v1/conta-crm-tarea-espejo',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secreto), body := '{}'::jsonb, timeout_milliseconds := 150000);
end $$;
revoke all on function public.conta_crm_tarea_espejo_despertar() from public, anon, authenticated;

do $$
begin
  -- Sin pg_cron o sin Vault (una base local), no se programa nada.
  if to_regclass('cron.job') is not null and to_regclass('vault.secrets') is not null then
    if exists (select 1 from vault.secrets where name = 'cron_secret') then
      if exists (select 1 from cron.job where jobname = 'conta-crm-tarea-espejo') then perform cron.unschedule('conta-crm-tarea-espejo'); end if;
      perform cron.schedule('conta-crm-tarea-espejo', '* * * * *', $cron$select public.conta_crm_tarea_espejo_despertar()$cron$);
    end if;
  end if;
end $$;

do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
