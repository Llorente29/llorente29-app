-- supabase/migrations/20261226T1230_lzr0vh_btar_quien_lleva.sql
--
-- BTAR · QUIÉN LLEVA EN SUMIED LAS TAREAS DE ALGUIEN DE BITRIX24 SIN USUARIO (Julio, 26/12/2026). Hay tareas abiertas a nombre de una cuenta
-- general o de quien ya no está, y en Sumied salían sin responsable. Se dice una vez por persona de Bitrix24 y vale para lo que ya está en
-- espejo y para lo que llegue. SOLO EN SUMIED: en Bitrix24 el responsable sigue siendo el que era, y ponerlo no avisa a nadie.
--   · conta_crm_bitrix_usuario.tareas_las_lleva; si esa persona llega a tener usuario en Sumied, o quien las lleva se da de baja, deja de valer;
--   · conta_crm_tareas_de_otro / conta_crm_tareas_lleva_poner: la lista y el botón, para un administrador;
--   · conta_crm_tarea_espejo_leer y conta_crm_tarea_traer lo tienen en cuenta.
-- AÑADE una columna y cuatro funciones; CAMBIA dos funciones, con su respaldo. No toca ninguna tarea al aplicarla. Nada en el camino del pedido.
-- Se puede pasar dos veces.
-- cambia: public.conta_crm_bitrix_usuario · prueba: supabase/staging/sql/20261226_btar_quien_lleva_prueba.sql
-- cambia: public.conta_crm_tarea_espejo_leer · prueba: supabase/staging/sql/20261226_btar_quien_lleva_prueba.sql
-- cambia: public.conta_crm_tarea_traer · prueba: supabase/staging/sql/20261226_btar_quien_lleva_prueba.sql
-- Vuelta atrás: supabase/vuelta-atras/20261226T1230_lzr0vh_btar_quien_lleva.down.sql

select public._respaldar_funcion('public.conta_crm_tarea_espejo_leer(uuid)', '20261226T1230_lzr0vh_btar_quien_lleva');
select public._respaldar_funcion('public.conta_crm_tarea_traer(uuid,jsonb)', '20261226T1230_lzr0vh_btar_quien_lleva');

alter table public.conta_crm_bitrix_usuario add column if not exists tareas_las_lleva uuid;
comment on column public.conta_crm_bitrix_usuario.tareas_las_lleva is 'BTAR · Quién lleva en Sumied sus tareas de Bitrix24, si no tiene usuario. Solo en Sumied: allí no cambia.';

create or replace function public._conta_crm_tareas_las_lleva(p_cuenta uuid, p_bitrix text) returns uuid
language sql stable security definer set search_path = public as $$
  select b.tareas_las_lleva from public.conta_crm_bitrix_usuario b
   where b.account_id = p_cuenta and b.bitrix_id = p_bitrix and public._conta_crm_usuario_activo(p_cuenta, b.tareas_las_lleva)
     and public._conta_crm_usuario_de_bitrix(p_cuenta, p_bitrix) is null
$$;
revoke all on function public._conta_crm_tareas_las_lleva(uuid, text) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.conta_crm_tarea_espejo_leer(p_tarea uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select jsonb_build_object(
    'espejo', jsonb_build_object('bitrix_id', e.bitrix_id, 'chat_id', e.chat_id, 'creando_at', e.creando_at, 'gente', to_jsonb(e.gente), 'base', e.base, 'leido_hasta', e.leido_hasta, 'abierta', e.abierta or t.externo_id is not null,
      'madre', (select m.bitrix_id from public.conta_crm_tarea_espejo m where m.tarea_id = t.padre_id and m.encendido)),
    'tarea', jsonb_build_object('titulo', t.titulo, 'detalle', coalesce(t.detalle, ''), 'estado', public._conta_crm_tarea_estado(t.estado, t.hecha_at, t.archivado_at), 'prioridad', t.prioridad,
      'vence_at', t.vence_at, 'responsable_id', t.responsable_id, 'cambiado_at', t.cambiado_at),
    'personas', (select coalesce(jsonb_agg(jsonb_build_object('bitrix_id', g, 'user_id', u, 'lleva', public._conta_crm_tareas_las_lleva(t.account_id, g), 'nombre', case when u is null then coalesce(public._conta_crm_bitrix_nombre(t.account_id, g), 'otra persona') else public._conta_crm_persona_nombre(t.account_id, u) end)), '[]'::jsonb)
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
$function$;

CREATE OR REPLACE FUNCTION public.conta_crm_tarea_traer(p_cuenta uuid, p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_ext text := nullif(btrim(p ->> 'externo_id'), '');
  v_emb jsonb := nullif(p -> 'embudo', 'null'::jsonb);
  v_estado text := coalesce(p ->> 'estado', 'pendiente');
  v_tarea uuid; v_registro uuid; v_party uuid; v_party_nuevo boolean := false; v_objeto uuid;
  v_cliente text; v_enlazada text; v_resp uuid; v_creador uuid; v_cierra uuid; v_nota text; v_gente int := 0; v_sin int := 0; v_puntos int := 0; v_mensajes int := 0;
  v_padre uuid; v_puesto boolean := false; m jsonb; v_autor uuid; v_id uuid; v_ids jsonb := '{}'; n int;
begin
  if p_cuenta is null or v_ext is null then raise exception 'BTAR: falta la cuenta o el número de la tarea.' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('btar:' || p_cuenta || ':' || v_ext, 0));
  select id into v_tarea from public.conta_crm_tarea where account_id = p_cuenta and externo_crm = 'bitrix24' and externo_id = v_ext;
  perform set_config('conta_crm.trayendo', 'si', true);
  perform set_config('conta_crm.origen', 'copia_bitrix', true);

  -- Si quien la lleva allí no tiene usuario, la lleva quien se haya dicho en «Quién lleva sus tareas en Sumied».
  v_resp := coalesce(public._conta_crm_usuario_de_bitrix(p_cuenta, p ->> 'responsable'), public._conta_crm_tareas_las_lleva(p_cuenta, p ->> 'responsable'));
  v_creador := public._conta_crm_usuario_de_bitrix(p_cuenta, p ->> 'creador');
  v_cierra := public._conta_crm_usuario_de_bitrix(p_cuenta, p ->> 'cierra');
  select id into v_padre from public.conta_crm_tarea
   where account_id = p_cuenta and externo_crm = 'bitrix24' and externo_id = nullif(p ->> 'padre', '0') and id is distinct from v_tarea;

  -- Ya estaba: solo se completa lo que faltaba porque la persona no tenía usuario (o la madre no había llegado). Lo que
  -- alguien haya puesto en Sumied no se toca, ni una tarea ya hecha o archivada.
  if v_tarea is not null then
    update public.conta_crm_tarea set responsable_id = v_resp where id = v_tarea and responsable_id is null and v_resp is not null and hecha_at is null and archivado_at is null;
    v_puesto := found;
    update public.conta_crm_registro r set responsable_id = v_resp from public.conta_crm_tarea t
     where v_puesto and t.id = v_tarea and r.id = t.registro_id and r.responsable_id is null and r.externo_id is null;
    update public.conta_crm_tarea set creada_por = v_creador where id = v_tarea and creada_por is null and v_creador is not null;
    update public.conta_crm_tarea set padre_id = v_padre where id = v_tarea and padre_id is null and v_padre is not null;
    for m in select x from jsonb_array_elements(coalesce(p -> 'gente', '[]')) x loop
      v_id := public._conta_crm_usuario_de_bitrix(p_cuenta, m ->> 'id');
      if v_id is null then v_sin := v_sin + 1; continue; end if;
      if exists (select 1 from public.conta_crm_tarea t where t.id = v_tarea and v_id in (t.responsable_id, t.creada_por)) then continue; end if;
      insert into public.conta_crm_tarea_persona (tarea_id, user_id, account_id, papel, puesto_por)
      values (v_tarea, v_id, p_cuenta, case when m ->> 'papel' = 'observador' then 'observador' else 'colaborador' end, v_creador)
      on conflict (tarea_id, user_id) do nothing;
      get diagnostics n = row_count; v_gente := v_gente + n;
    end loop;
    perform set_config('conta_crm.trayendo', '', true);
    perform set_config('conta_crm.origen', '', true);
    return jsonb_build_object('tarea', v_tarea, 'nueva', false, 'responsable_puesto', v_puesto, 'gente', v_gente, 'gente_sin_usuario', v_sin,
      'con_responsable', exists (select 1 from public.conta_crm_tarea where id = v_tarea and responsable_id is not null));
  end if;

  -- La ficha que tenía enlazada en Bitrix24, si está en la copia: primero la empresa.
  select r.id, r.titulo, coalesce(r.party_id, f.party_id) into v_registro, v_enlazada, v_party
    from jsonb_array_elements_text(coalesce(p -> 'fichas', '[]')) with ordinality e(x, o)
    join public.conta_crm_registro r on r.account_id = p_cuenta and r.externo_crm = 'bitrix24' and r.externo_id = e.x
    left join public.conta_crm_fuente f on f.account_id = p_cuenta and f.crm = 'bitrix24' and f.tipo = split_part(e.x, ':', 1) and f.externo_id = split_part(e.x, ':', 2)
   order by (e.x like 'company:%') desc, e.o limit 1;

  if v_emb is not null then
    v_cliente := nullif(btrim(v_emb ->> 'cliente'), '');
    if v_cliente is null then raise exception 'BTAR: falta el nombre del cliente del trámite.' using errcode = '22023'; end if;
    v_party := null;
    select id into v_party from public.party where account_id = p_cuenta and archived_at is null
       and lower(public.unaccent(btrim(name))) = lower(public.unaccent(v_cliente)) order by created_at limit 1;
    if v_party is null then
      insert into public.party (account_id, name, source) values (p_cuenta, v_cliente, 'crm') returning id into v_party;
      v_party_nuevo := true;
      insert into public.conta_crm_cliente_estado (party_id, account_id, estado, estimado, revisar, porque, solo_renta, fuentes, calculado_at)
      values (v_party, p_cuenta, 'inactivo', true, false, 'Recién dado de alta con su trámite: sin cobro activo en GoCardless', false, 0, now())
      on conflict (party_id) do nothing;
      insert into public.conta_crm_cliente_nota (account_id, party_id, tipo, texto, autor_id)
      values (p_cuenta, v_party, 'sistema', 'Dado de alta en Sumied con su trámite, desde la tarea ' || v_ext || ' de Bitrix24.', null);
    end if;
    insert into public.conta_crm_objeto (account_id, clave, nombre, nombre_plural, icono, orden)
    values (p_cuenta, 'tramite', 'Trámite', 'Trámites', 'briefcase', 900) on conflict (account_id, clave) do nothing;
    perform public.conta_crm_crear_embudo(p_cuenta, 'tramite', v_emb ->> 'clave', v_emb ->> 'nombre', v_emb -> 'pasos');
    v_registro := public.conta_crm_crear_registro(p_cuenta, 'tramite', jsonb_build_object('titulo', left(v_emb ->> 'titulo', 200),
      'embudo', v_emb ->> 'clave', 'paso', v_emb ->> 'paso', 'responsable_id', v_resp, 'party_id', v_party, 'origen', 'copia_bitrix',
      'datos', jsonb_build_object('tarea_bitrix', v_ext)));
    -- La fecha de entrada en el paso y la de alta son las de verdad (el disparador pone las de hoy al crearla).
    update public.conta_crm_registro set paso_desde = coalesce((v_emb ->> 'paso_desde')::timestamptz, paso_desde),
           creado_at = coalesce((p ->> 'creado_at')::timestamptz, creado_at) where id = v_registro;
  end if;

  insert into public.conta_crm_tarea (account_id, registro_id, party_id, titulo, detalle, estado, prioridad, creado_at, vence_at, empieza_at,
      hecha_at, hecha_por, responsable_id, creada_por, padre_id, vencida_avisada_at, externo_crm, externo_id, externo_url)
  values (p_cuenta, v_registro, v_party, left(btrim(p ->> 'titulo'), 200), nullif(p ->> 'detalle', ''), v_estado, coalesce((p ->> 'prioridad')::smallint, 0),
      coalesce((p ->> 'creado_at')::timestamptz, now()), (p ->> 'vence_at')::timestamptz, (p ->> 'empieza_at')::timestamptz,
      case when v_estado = 'hecha' then (p ->> 'hecha_at')::timestamptz end, case when v_estado = 'hecha' then v_cierra end, v_resp, v_creador, v_padre,
      now(), 'bitrix24', v_ext, p ->> 'url')
  returning id into v_tarea;
  -- «Sumied creó la tarea», con la fecha de hoy, no es verdad: abajo se dice de dónde vino.
  delete from public.conta_crm_comentario where objeto = 'tarea' and objeto_id = v_tarea;

  for m in select x from jsonb_array_elements(coalesce(p -> 'gente', '[]')) x loop
    v_id := public._conta_crm_usuario_de_bitrix(p_cuenta, m ->> 'id');
    if v_id is null then v_sin := v_sin + 1; continue; end if;
    if v_id is not distinct from v_resp or v_id is not distinct from v_creador then continue; end if;
    insert into public.conta_crm_tarea_persona (tarea_id, user_id, account_id, papel, puesto_por)
    values (v_tarea, v_id, p_cuenta, case when m ->> 'papel' = 'observador' then 'observador' else 'colaborador' end, v_creador)
    on conflict (tarea_id, user_id) do nothing;
    get diagnostics n = row_count; v_gente := v_gente + n;
  end loop;

  insert into public.conta_crm_tarea_punto (account_id, tarea_id, lista, orden, texto, hecho_at, hecho_por)
  select p_cuenta, v_tarea, left(coalesce(nullif(btrim(x ->> 'lista'), ''), 'Pasos'), 80), o * 1000, left(btrim(x ->> 'texto'), 500),
         case when (x ->> 'hecho')::boolean then coalesce((x ->> 'hecho_at')::timestamptz, (p ->> 'creado_at')::timestamptz, now()) end,
         case when (x ->> 'hecho')::boolean then public._conta_crm_usuario_de_bitrix(p_cuenta, x ->> 'hecho_por') end
    from jsonb_array_elements(coalesce(p -> 'puntos', '[]')) with ordinality t(x, o) where btrim(coalesce(x ->> 'texto', '')) <> '';
  get diagnostics v_puntos = row_count;

  for m in select x from jsonb_array_elements(coalesce(p -> 'mensajes', '[]')) with ordinality t(x, o) order by o loop
    v_autor := public._conta_crm_usuario_de_bitrix(p_cuenta, m ->> 'autor');
    insert into public.conta_crm_comentario (account_id, objeto, objeto_id, tipo, autor_id, texto, respuesta_a, creado_at, datos)
    values (p_cuenta, 'tarea', v_tarea, case when (m ->> 'sistema')::boolean then 'sistema' else 'mensaje' end, v_autor,
            left(m ->> 'texto', 20000), (v_ids ->> (m ->> 'respuesta_a'))::uuid, (m ->> 'at')::timestamptz,
            jsonb_build_object('bitrix_id', m ->> 'id', 'bitrix_autor', m ->> 'nombre'))
    returning id into v_id;
    v_ids := v_ids || jsonb_build_object(m ->> 'id', v_id);
    v_mensajes := v_mensajes + 1;
  end loop;

  v_nota := 'Traída de Bitrix24 (tarea ' || v_ext || ')'
    || case when v_emb is not null and v_enlazada is not null then '. Allí estaba en la ficha «' || v_enlazada || '»' else '' end
    || case when public._conta_crm_usuario_de_bitrix(p_cuenta, p ->> 'responsable') is null and nullif(p ->> 'responsable_nombre', '') is not null then '. Allí la llevaba ' || (p ->> 'responsable_nombre') || ', sin usuario en Sumied' else '' end
    || case when nullif(btrim(p ->> 'nota'), '') is not null then '. ' || btrim(p ->> 'nota') else '' end;
  insert into public.conta_crm_comentario (account_id, objeto, objeto_id, tipo, autor_id, texto, creado_at, datos)
  values (p_cuenta, 'tarea', v_tarea, 'sistema', null, left(v_nota, 20000), now(),
          jsonb_build_object('accion', 'traida', 'registro', case when v_emb is not null then v_registro end, 'party', case when v_party_nuevo then v_party end));

  perform set_config('conta_crm.trayendo', '', true);
  perform set_config('conta_crm.origen', '', true);
  return jsonb_build_object('tarea', v_tarea, 'nueva', true, 'puntos', v_puntos, 'mensajes', v_mensajes, 'gente', v_gente, 'gente_sin_usuario', v_sin,
    'con_responsable', v_resp is not null, 'cliente_nuevo', v_party_nuevo, 'con_ficha', v_registro is not null, 'con_madre', v_padre is not null);
end $function$;

-- Las que pasan de mano: abiertas, que allí lleva esa persona, y que aquí no lleva nadie o las llevaba quien se había dicho antes. Lo que
-- alguien haya puesto a mano en Sumied no se toca.
create or replace function public._conta_crm_tareas_lleva_poner(p_account uuid, p_bitrix text, p_user uuid) returns integer
language plpgsql volatile security definer set search_path = public as $$
declare v_antes uuid; v_nombre text; v_claims text := current_setting('request.jwt.claims', true); v_n int := 0; r record;
begin
  select b.tareas_las_lleva, coalesce(nullif(btrim(b.nombre), ''), 'el usuario ' || b.bitrix_id) into v_antes, v_nombre
    from public.conta_crm_bitrix_usuario b where b.account_id = p_account and b.bitrix_id = p_bitrix for update;
  if not found then raise exception 'Esa persona no está en la copia de Bitrix24.' using errcode = 'P0002'; end if;
  if public._conta_crm_usuario_de_bitrix(p_account, p_bitrix) is not null then raise exception '% ya tiene usuario en Sumied: sus tareas son suyas.', v_nombre using errcode = '22023'; end if;
  if p_user is not null and not public._conta_crm_usuario_activo(p_account, p_user) then raise exception 'Esa persona no está activa en la cuenta.' using errcode = '22023'; end if;
  update public.conta_crm_bitrix_usuario set tareas_las_lleva = p_user where account_id = p_account and bitrix_id = p_bitrix;
  if p_user is null then return 0; end if;
  -- Sin sesión y «trayendo», el cambio no avisa a nadie (_conta_crm_avisar).
  perform set_config('request.jwt.claims', '', true);
  perform set_config('conta_crm.trayendo', 'si', true);
  for r in select t.id, e.base from public.conta_crm_tarea t join public.conta_crm_tarea_espejo e on e.tarea_id = t.id
            where t.account_id = p_account and t.externo_id is not null and t.hecha_at is null and t.archivado_at is null
              and e.base -> 'responsable_id' ->> 'b' = p_bitrix and t.responsable_id is distinct from p_user
              and (t.responsable_id is null or t.responsable_id = v_antes)
            order by t.id for update of t, e loop
    update public.conta_crm_tarea set responsable_id = p_user where id = r.id;
    update public.conta_crm_tarea_espejo set base = jsonb_set(r.base, '{responsable_id,s}', to_jsonb(p_user)) where tarea_id = r.id;
    insert into public.conta_crm_comentario (account_id, objeto, objeto_id, tipo, autor_id, texto, datos)
    values (p_account, 'tarea', r.id, 'sistema', null, left('En Bitrix24 la sigue llevando ' || v_nombre || ', que no tiene usuario en Sumied.', 20000), jsonb_build_object('accion', 'espejo'));
    v_n := v_n + 1;
  end loop;
  perform set_config('conta_crm.trayendo', '', true);
  perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);
  return v_n;
end $$;
revoke all on function public._conta_crm_tareas_lleva_poner(uuid, text, uuid) from public, anon, authenticated;

create or replace function public.conta_crm_tareas_lleva_poner(p_account uuid, p_bitrix text, p_user uuid) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare v_n int; v_nombre text;
begin
  if not public.current_user_is_admin_or_manager_of(p_account) then raise exception 'Solo un administrador o un encargado de la cuenta.' using errcode = '42501'; end if;
  v_n := public._conta_crm_tareas_lleva_poner(p_account, p_bitrix, p_user);
  select coalesce(nullif(btrim(nombre), ''), 'el usuario ' || bitrix_id) into v_nombre from public.conta_crm_bitrix_usuario where account_id = p_account and bitrix_id = p_bitrix;
  return jsonb_build_object('tareas', v_n, 'frase', case
    when p_user is null then 'Las tareas nuevas de ' || v_nombre || ' llegarán sin responsable. Las que ya había siguen como están.'
    else public._conta_crm_persona_nombre(p_account, p_user) || ' lleva en Sumied las tareas de ' || v_nombre || ': '
      || case v_n when 0 then 'ninguna de las de ahora cambia' when 1 then 'una puesta a su nombre' else v_n || ' puestas a su nombre' end || '. En Bitrix24 no cambia nada y no se ha avisado a nadie.' end);
end $$;
revoke all on function public.conta_crm_tareas_lleva_poner(uuid, text, uuid) from public, anon;
grant execute on function public.conta_crm_tareas_lleva_poner(uuid, text, uuid) to authenticated;

-- Quien lleva tareas abiertas en Bitrix24 y no tiene usuario aquí, o ya tiene a alguien puesto.
create or replace function public.conta_crm_tareas_de_otro(p_account uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.current_user_is_admin_or_manager_of(p_account) then raise exception 'Solo un administrador o un encargado de la cuenta.' using errcode = '42501'; end if;
  return jsonb_build_object(
    'sin_usuario', (select coalesce(jsonb_agg(jsonb_build_object('bitrix_id', x.bitrix_id, 'nombre', x.nombre, 'activo', x.activo, 'lleva', x.lleva, 'abiertas', x.abiertas, 'sin_nadie', x.sin_nadie)
                      order by x.abiertas desc, x.bitrix_id), '[]') from (
        select b.bitrix_id, b.nombre, b.activo, public._conta_crm_tareas_las_lleva(p_account, b.bitrix_id) lleva, count(t.id) abiertas, count(t.id) filter (where t.responsable_id is null) sin_nadie
          from public.conta_crm_bitrix_usuario b
          left join public.conta_crm_tarea_espejo e on e.account_id = p_account and e.base -> 'responsable_id' ->> 'b' = b.bitrix_id
          left join public.conta_crm_tarea t on t.id = e.tarea_id and t.externo_id is not null and t.hecha_at is null and t.archivado_at is null
         where b.account_id = p_account and public._conta_crm_usuario_de_bitrix(p_account, b.bitrix_id) is null
         group by b.bitrix_id, b.nombre, b.activo, b.tareas_las_lleva
        having count(t.id) > 0 or b.tareas_las_lleva is not null) x),
    'equipo', (select coalesce(jsonb_agg(jsonb_build_object('id', p.user_id, 'nombre', public._conta_crm_persona_nombre(p_account, p.user_id)) order by public._conta_crm_persona_nombre(p_account, p.user_id)), '[]')
                 from public.user_profiles p where p.account_id = p_account and public._conta_crm_usuario_activo(p_account, p.user_id)));
end $$;
revoke all on function public.conta_crm_tareas_de_otro(uuid) from public, anon;
grant execute on function public.conta_crm_tareas_de_otro(uuid) to authenticated;

do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
