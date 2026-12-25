-- supabase/migrations/20261225T2000_ohtu1m_espj3_sin_usuario.sql
--
-- ESPJ3 · En la copia de una tarea con Bitrix24 puede estar alguien del equipo que no tiene usuario en Sumied (Julio, 25/12/2026,
-- para la tarea del cobro de enero). Trabaja solo desde Bitrix24: en Sumied no ve nada nuevo ni se le crea usuario.
--   · poner la copia: deja entrar a quien sigue en activo en el equipo de Bitrix24. El responsable, quien la creó y los
--     colaboradores siguen teniendo que estar entre la gente, con su usuario;
--   · lo que hace allí se firma con su nombre. Hasta ahora saldría «Sumied marcó hecho el paso…»;
--   · _conta_crm_persona_nombre solo cambia mientras la copia aplica algo de esa persona: sin eso, dice lo mismo que hoy.
-- No cambia ninguna fila. Nada en el camino del pedido. Se puede pasar dos veces.
-- cambia: public.conta_crm_tarea_espejo_crear · prueba: supabase/staging/sql/20261225_espj3_sin_usuario_prueba.sql
-- cambia: public.conta_crm_tarea_espejo_leer · prueba: supabase/staging/sql/20261225_espj3_sin_usuario_prueba.sql
-- cambia: public.conta_crm_tarea_espejo_aplicar · prueba: supabase/staging/sql/20261225_espj3_sin_usuario_prueba.sql
-- cambia: public._conta_crm_persona_nombre · prueba: supabase/staging/sql/20261225_espj3_sin_usuario_prueba.sql
-- Vuelta atrás: supabase/vuelta-atras/20261225T2000_ohtu1m_espj3_sin_usuario.down.sql

select public._respaldar_funcion('public.conta_crm_tarea_espejo_crear(uuid,text[])', '20261225T2000_ohtu1m');
select public._respaldar_funcion('public.conta_crm_tarea_espejo_leer(uuid)', '20261225T2000_ohtu1m');
select public._respaldar_funcion('public.conta_crm_tarea_espejo_aplicar(uuid,jsonb)', '20261225T2000_ohtu1m');
select public._respaldar_funcion('public._conta_crm_persona_nombre(uuid,uuid)', '20261225T2000_ohtu1m');

create or replace function public._conta_crm_bitrix_nombre(p_cuenta uuid, p_bitrix text) returns text
language sql stable security definer set search_path = public as $$
  select nullif(btrim(b.nombre), '') from public.conta_crm_bitrix_usuario b where b.account_id = p_cuenta and b.bitrix_id = p_bitrix
$$;
revoke all on function public._conta_crm_bitrix_nombre(uuid, text) from public, anon, authenticated;
grant execute on function public._conta_crm_bitrix_nombre(uuid, text) to service_role;

create or replace function public._conta_crm_persona_nombre(p_cuenta uuid, p_user uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select coalesce(nullif(btrim(p.display_name), ''), u.email::text)
                     from public.user_profiles p join auth.users u on u.id = p.user_id
                    where p.account_id = p_cuenta and p.user_id = p_user
                      and (auth.uid() is null or p_cuenta = any (public.current_user_account_ids()::uuid[])) limit 1),
                  case when p_user is null then coalesce(nullif(current_setting('conta_crm.firma', true), ''), 'Sumied') else 'Alguien' end)
$$;

create or replace function public.conta_crm_tarea_espejo_crear(p_tarea uuid, p_gente text[]) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare t public.conta_crm_tarea; v_users uuid[]; v_fuera int; v_sin text;
begin
  select * into t from public.conta_crm_tarea where id = p_tarea for update;
  if t.id is null then raise exception 'Esa tarea no existe.' using errcode = 'P0002'; end if;
  if t.externo_id is not null then raise exception 'Esa tarea ya se trajo de Bitrix24.' using errcode = '22023'; end if;
  if exists (select 1 from public.conta_crm_tarea_espejo where tarea_id = p_tarea) then return jsonb_build_object('puesta', false, 'porque', 'ya la tenía'); end if;
  select array_agg(public._conta_crm_usuario_de_bitrix(t.account_id, g)) into v_users from unnest(p_gente) g;
  if v_users is null then raise exception 'Hay que decir quién participa.' using errcode = '22023'; end if;
  -- Sin usuario en Sumied puede estar, solo desde Bitrix24, si es alguien del equipo de allí que sigue en activo.
  select string_agg(coalesce(g, 'sin número'), ', ') into v_sin from unnest(p_gente) g
   where public._conta_crm_usuario_de_bitrix(t.account_id, g) is null
     and not exists (select 1 from public.conta_crm_bitrix_usuario b where b.account_id = t.account_id and b.bitrix_id = g and b.activo and b.tipo = 'employee');
  if v_sin is not null then raise exception 'Alguna de esas personas no tiene usuario en Sumied ni está en activo en el equipo de Bitrix24: %.', v_sin using errcode = '22023'; end if;
  if t.responsable_id is null then raise exception 'La tarea tiene que tener responsable.' using errcode = '22023'; end if;
  select count(*) into v_fuera from (
    select t.responsable_id u union select t.creada_por where t.creada_por is not null
    union select p.user_id from public.conta_crm_tarea_persona p where p.tarea_id = p_tarea) x where not (x.u = any (array_remove(v_users, null)));
  if v_fuera > 0 then raise exception 'Hay % personas en la tarea que no están entre las permitidas.', v_fuera using errcode = '22023'; end if;
  insert into public.conta_crm_tarea_espejo (tarea_id, account_id, gente) values (p_tarea, t.account_id, p_gente);
  return jsonb_build_object('puesta', true);
end $$;
revoke all on function public.conta_crm_tarea_espejo_crear(uuid, text[]) from public, anon, authenticated;
grant execute on function public.conta_crm_tarea_espejo_crear(uuid, text[]) to service_role;

create or replace function public.conta_crm_tarea_espejo_leer(p_tarea uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'espejo', jsonb_build_object('bitrix_id', e.bitrix_id, 'chat_id', e.chat_id, 'creando_at', e.creando_at, 'gente', to_jsonb(e.gente), 'base', e.base, 'leido_hasta', e.leido_hasta),
    'tarea', jsonb_build_object('titulo', t.titulo, 'detalle', coalesce(t.detalle, ''), 'estado', public._conta_crm_tarea_estado(t.estado, t.hecha_at, t.archivado_at), 'prioridad', t.prioridad,
      'vence_at', t.vence_at, 'responsable_id', t.responsable_id, 'cambiado_at', t.cambiado_at),
    'personas', (select coalesce(jsonb_agg(jsonb_build_object('bitrix_id', g, 'user_id', u, 'nombre', case when u is null then coalesce(public._conta_crm_bitrix_nombre(t.account_id, g), 'otra persona') else public._conta_crm_persona_nombre(t.account_id, u) end)), '[]'::jsonb)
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
  -- Quien no tiene usuario en Sumied firma con su nombre de Bitrix24, y no «Sumied».
  if v_actor is null and v_que in ('tarea', 'punto_nuevo', 'punto', 'punto_borrar') then
    perform set_config('conta_crm.firma', coalesce(public._conta_crm_bitrix_nombre(e.account_id, p ->> 'autor'), ''), true);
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
  perform set_config('conta_crm.firma', '', true);
  return jsonb_build_object('hecho', v_hecho, 'id', v_id, 'saltados', to_jsonb(v_saltado));
end $$;
revoke all on function public.conta_crm_tarea_espejo_aplicar(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.conta_crm_tarea_espejo_aplicar(uuid, jsonb) to service_role;

do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
