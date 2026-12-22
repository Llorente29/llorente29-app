-- supabase/migrations/20261222T0045_lzr0vh_btar_traer_tarea.sql
-- cambia: public._conta_crm_avisar · prueba: supabase/staging/sql/20261222_btar_traer_tarea_prueba.sql
-- cambia: public._conta_crm_comentario_antes · prueba: supabase/staging/sql/20261222_btar_traer_tarea_prueba.sql
--
-- BTAR · Traer una tarea de Bitrix24 como tarea propia de Sumied (Julio, 21/12: «como si se hubiera procesado en Sumied»),
-- con sus pasos, su gente y su conversación con el autor y la fecha de cada mensaje. Si la tarea es un trámite, también crea
-- su cliente y su ficha en el embudo, en el paso que toque.
--
--   · conta_crm_tarea.externo_crm, externo_id y externo_url: de dónde vino. Una tarea de fuera entra una sola vez.
--   · conta_crm_tarea_traer(cuenta, tarea): solo service_role (la llama conta-bitrix-leer, que la lee de Bitrix24).
--   · conta_crm_tarea_traida_quitar(cuenta, id de Bitrix24): solo service_role. ARCHIVA lo que creó y no borra nada; la
--     tarea se puede volver a traer.
--   · CAMBIAN dos funciones, y solo mientras se trae (sin usuario y con conta_crm.trayendo = 'si' en la transacción):
--     _conta_crm_avisar no avisa, y _conta_crm_comentario_antes respeta la fecha del mensaje. Para todo lo demás, igual.
-- Nada en el camino del pedido. Se puede pasar dos veces.
-- Vuelta atrás: supabase/vuelta-atras/20261222T0045_lzr0vh_btar_traer_tarea.down.sql

-- Las dos de antes, a su respaldo: la vuelta atrás las restaura de ahí.
select public._respaldar_funcion('public._conta_crm_avisar(uuid,uuid,text,text,uuid,uuid)', '20261222T0045_lzr0vh_btar_traer_tarea');
select public._respaldar_funcion('public._conta_crm_comentario_antes()', '20261222T0045_lzr0vh_btar_traer_tarea');

alter table public.conta_crm_tarea add column if not exists externo_crm text;
alter table public.conta_crm_tarea add column if not exists externo_id text;
alter table public.conta_crm_tarea add column if not exists externo_url text;
create unique index if not exists conta_crm_tarea_externo_uk on public.conta_crm_tarea (account_id, externo_crm, externo_id) where externo_id is not null;
comment on column public.conta_crm_tarea.externo_id is 'BTAR · El número de la tarea en el CRM de donde se trajo. La tarea es de Sumied: no se vuelve a leer.';

CREATE OR REPLACE FUNCTION public._conta_crm_avisar(p_cuenta uuid, p_user uuid, p_texto text, p_objeto text, p_objeto_id uuid, p_registro uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_sup uuid;
begin
  if p_user is null or p_user is not distinct from auth.uid() then return; end if;
  -- BTAR · Lo que se trae ya hecho de Bitrix24 (conta_crm_tarea_traer) no avisa a nadie: no es nuevo para el equipo.
  if auth.uid() is null and current_setting('conta_crm.trayendo', true) = 'si' then return; end if;
  insert into public.conta_crm_aviso (account_id, user_id, registro_id, texto, objeto, objeto_id)
  values (p_cuenta, p_user, p_registro, left(p_texto, 1000), p_objeto, p_objeto_id);
  -- CRM19 · Si está ausente y tiene suplente, el suplente también se entera (si falla, el aviso de la persona queda).
  begin
    v_sup := public._conta_crm_suplente_de(p_cuenta, p_user);
    if v_sup is not null and v_sup is distinct from auth.uid() then
      insert into public.conta_crm_aviso (account_id, user_id, registro_id, texto, objeto, objeto_id)
      values (p_cuenta, v_sup, p_registro, left('Cubres a ' || public._conta_crm_canal_firma_de(p_cuenta, p_user) || ': ' || p_texto, 1000), p_objeto, p_objeto_id);
    end if;
  exception when others then null;
  end;
end $function$;

CREATE OR REPLACE FUNCTION public._conta_crm_comentario_antes()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_yo uuid := auth.uid(); v_cuenta uuid; k text;
begin
  if tg_op = 'INSERT' then
    v_cuenta := public._conta_crm_cuenta_de(new.objeto, new.objeto_id);
    if v_cuenta is null or v_cuenta <> new.account_id then raise exception 'CRM: eso no es de esta cuenta.' using errcode = '23503'; end if;
    if new.respuesta_a is not null and not exists (select 1 from public.conta_crm_comentario c where c.id = new.respuesta_a
                                                      and c.objeto = new.objeto and c.objeto_id = new.objeto_id) then
      raise exception 'CRM: esa respuesta no es de este hilo.' using errcode = '23503';
    end if;
    new.menciones := coalesce((select array_agg(distinct m) from unnest(new.menciones) m where m is not null), '{}');
    new.editado_at := null; new.borrado_at := null; new.reacciones := '{}';
    -- BTAR · Un mensaje traído de Bitrix24 guarda su fecha; los demás, la de ahora.
    if auth.uid() is null and current_setting('conta_crm.trayendo', true) = 'si' then new.creado_at := coalesce(new.creado_at, now());
    else new.creado_at := now(); end if;
    return new;
  end if;
  -- UPDATE: lo fijo no se mueve.
  new.id := old.id; new.account_id := old.account_id; new.objeto := old.objeto; new.objeto_id := old.objeto_id;
  new.tipo := old.tipo; new.autor_id := old.autor_id; new.creado_at := old.creado_at; new.respuesta_a := old.respuesta_a;
  if v_yo is not null and v_yo is distinct from old.autor_id then
    -- De otro: solo cambia mi nombre dentro de las reacciones.
    if new.texto is distinct from old.texto or new.borrado_at is distinct from old.borrado_at or new.menciones is distinct from old.menciones
       or new.menciona_equipos is distinct from old.menciona_equipos or new.datos is distinct from old.datos then
      raise exception 'CRM: solo quien lo escribió puede cambiar un comentario.' using errcode = '42501';
    end if;
    for k in select distinct key from (select jsonb_object_keys(old.reacciones) key union select jsonb_object_keys(new.reacciones)) x loop
      if (select coalesce(array_agg(e) filter (where e <> v_yo::text), '{}') from jsonb_array_elements_text(coalesce(old.reacciones -> k, '[]')) e)
         is distinct from
         (select coalesce(array_agg(e) filter (where e <> v_yo::text), '{}') from jsonb_array_elements_text(coalesce(new.reacciones -> k, '[]')) e) then
        raise exception 'CRM: solo puedes cambiar tu reacción.' using errcode = '42501';
      end if;
    end loop;
  end if;
  if new.borrado_at is not null and old.borrado_at is null then new.texto := '(borrado)'; new.menciones := '{}'; end if;
  if new.texto is distinct from old.texto and new.borrado_at is null then new.editado_at := now(); end if;
  return new;
end $function$;

create or replace function public.conta_crm_tarea_traer(p_cuenta uuid, p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_ext text := nullif(btrim(p ->> 'externo_id'), '');
  v_emb jsonb := nullif(p -> 'embudo', 'null'::jsonb);
  v_estado text := coalesce(p ->> 'estado', 'pendiente');
  v_tarea uuid; v_registro uuid; v_party uuid; v_party_nuevo boolean := false; v_objeto uuid;
  v_cliente text; v_enlazada text; v_resp uuid; v_creador uuid; v_cierra uuid; v_nota text; v_gente int := 0; v_sin int := 0; v_puntos int := 0; v_mensajes int := 0;
  m jsonb; v_autor uuid; v_id uuid; v_ids jsonb := '{}'; n int;
begin
  if p_cuenta is null or v_ext is null then raise exception 'BTAR: falta la cuenta o el número de la tarea.' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('btar:' || p_cuenta || ':' || v_ext, 0));
  select id into v_tarea from public.conta_crm_tarea where account_id = p_cuenta and externo_crm = 'bitrix24' and externo_id = v_ext;
  if v_tarea is not null then return jsonb_build_object('tarea', v_tarea, 'nueva', false); end if;
  perform set_config('conta_crm.trayendo', 'si', true);
  perform set_config('conta_crm.origen', 'copia_bitrix', true);

  v_resp := public._conta_crm_usuario_de_bitrix(p_cuenta, p ->> 'responsable');
  v_creador := public._conta_crm_usuario_de_bitrix(p_cuenta, p ->> 'creador');
  v_cierra := public._conta_crm_usuario_de_bitrix(p_cuenta, p ->> 'cierra');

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
      hecha_at, hecha_por, responsable_id, creada_por, vencida_avisada_at, externo_crm, externo_id, externo_url)
  values (p_cuenta, v_registro, v_party, left(btrim(p ->> 'titulo'), 200), nullif(p ->> 'detalle', ''), v_estado, coalesce((p ->> 'prioridad')::smallint, 0),
      coalesce((p ->> 'creado_at')::timestamptz, now()), (p ->> 'vence_at')::timestamptz, (p ->> 'empieza_at')::timestamptz,
      case when v_estado = 'hecha' then (p ->> 'hecha_at')::timestamptz end, case when v_estado = 'hecha' then v_cierra end, v_resp, v_creador,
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
    'con_responsable', v_resp is not null, 'cliente_nuevo', v_party_nuevo, 'con_ficha', v_registro is not null);
end $$;

create or replace function public.conta_crm_tarea_traida_quitar(p_cuenta uuid, p_externo_id text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare v_tarea uuid; d jsonb; v_party uuid; v_archivado boolean := false;
begin
  select id into v_tarea from public.conta_crm_tarea where account_id = p_cuenta and externo_crm = 'bitrix24' and externo_id = p_externo_id for update;
  if v_tarea is null then return jsonb_build_object('quitada', false); end if;
  select datos into d from public.conta_crm_comentario
   where objeto = 'tarea' and objeto_id = v_tarea and tipo = 'sistema' and datos ->> 'accion' = 'traida' order by creado_at limit 1;
  update public.conta_crm_tarea set archivado_at = now(), hecha_at = null, estado = 'cancelada', externo_id = null where id = v_tarea;
  update public.conta_crm_registro set archivado_at = now() where id = (d ->> 'registro')::uuid and account_id = p_cuenta and archivado_at is null;
  -- El cliente, solo si lo creó esta tarea y no tiene nada más vivo.
  v_party := (d ->> 'party')::uuid;
  if v_party is not null and not exists (select 1 from public.conta_crm_registro where party_id = v_party and archivado_at is null)
     and not exists (select 1 from public.conta_crm_tarea where party_id = v_party and archivado_at is null)
     and not exists (select 1 from public.conta_crm_fuente where party_id = v_party) then
    update public.party set archived_at = now(), archived_note = 'Se quitó la tarea ' || p_externo_id || ' traída de Bitrix24'
     where id = v_party and account_id = p_cuenta and archived_at is null and tax_id is null;
    v_archivado := found;
  end if;
  return jsonb_build_object('quitada', true, 'cliente_archivado', v_archivado);
end $$;

revoke all on function public.conta_crm_tarea_traer(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.conta_crm_tarea_traida_quitar(uuid, text) from public, anon, authenticated;
grant execute on function public.conta_crm_tarea_traer(uuid, jsonb) to service_role;
grant execute on function public.conta_crm_tarea_traida_quitar(uuid, text) to service_role;
