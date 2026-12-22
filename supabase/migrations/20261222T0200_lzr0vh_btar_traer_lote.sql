-- supabase/migrations/20261222T0200_lzr0vh_btar_traer_lote.sql
-- cambia: public.conta_crm_tarea_traer · prueba: supabase/staging/sql/20261222_btar_traer_lote_prueba.sql
--
-- BTAR · Para traer muchas tareas de Bitrix24 (Julio, 22/12). conta_crm_tarea_traer, misma firma y solo service_role:
--   · Una subtarea entra colgada de su madre, si la madre ya está en Sumied.
--   · Una tarea que ya estaba se completa con el responsable, el creador y la gente que entonces no tenían usuario. Lo que
--     alguien haya puesto en Sumied no se toca. Sigue sin avisar a nadie.
-- Nada en el camino del pedido. Se puede pasar dos veces. Vuelta atrás: supabase/vuelta-atras/20261222T0200_lzr0vh_btar_traer_lote.down.sql

select public._respaldar_funcion('public.conta_crm_tarea_traer(uuid,jsonb)', '20261222T0200_lzr0vh_btar_traer_lote');

create or replace function public.conta_crm_tarea_traer(p_cuenta uuid, p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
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

  v_resp := public._conta_crm_usuario_de_bitrix(p_cuenta, p ->> 'responsable');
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
    || case when v_resp is null and nullif(p ->> 'responsable_nombre', '') is not null then '. Allí la llevaba ' || (p ->> 'responsable_nombre') || ', sin usuario en Sumied' else '' end
    || case when nullif(btrim(p ->> 'nota'), '') is not null then '. ' || btrim(p ->> 'nota') else '' end;
  insert into public.conta_crm_comentario (account_id, objeto, objeto_id, tipo, autor_id, texto, creado_at, datos)
  values (p_cuenta, 'tarea', v_tarea, 'sistema', null, left(v_nota, 20000), now(),
          jsonb_build_object('accion', 'traida', 'registro', case when v_emb is not null then v_registro end, 'party', case when v_party_nuevo then v_party end));

  perform set_config('conta_crm.trayendo', '', true);
  perform set_config('conta_crm.origen', '', true);
  return jsonb_build_object('tarea', v_tarea, 'nueva', true, 'puntos', v_puntos, 'mensajes', v_mensajes, 'gente', v_gente, 'gente_sin_usuario', v_sin,
    'con_responsable', v_resp is not null, 'cliente_nuevo', v_party_nuevo, 'con_ficha', v_registro is not null, 'con_madre', v_padre is not null);
end $$;

