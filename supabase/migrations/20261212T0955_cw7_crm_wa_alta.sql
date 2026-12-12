-- CW7 · CRM · El alta guiada de WhatsApp de cada despacho (registro integrado de Meta, con coexistencia). Sigue a la
-- CW1 (20261210T1830_cw1_crm_whatsapp): mismo canal, mismos mensajes. Solo añade.
--
--   · Un administrador o encargado del despacho pulsa «Conectar WhatsApp» en Sumied, entra con su Facebook y elige SU
--     negocio, SU cuenta de WhatsApp y SU número (el de la app WhatsApp Business del móvil, que sigue funcionando en
--     el móvil: coexistencia; o uno nuevo). La función conta-crm-wa-alta cambia el código de Meta por la clave del
--     número y la guarda en el Vault (crm_wa:<canal>:token), que solo lee el servidor. Nadie la ve ni la copia.
--   · Con coexistencia, lo que el despacho escribe desde el móvil (smb_message_echoes) y los chats de los 180 días de
--     antes (history) también llegan a la bandeja. El historial NO crea fichas: solo se pega a la ficha que ya
--     exista con ese teléfono (la lección del «cubo de basura» del correo, CW5) y la conversación queda cerrada.
--   · Si el despacho desconecta Sumied desde su móvil (account_update PARTNER_REMOVED), el número queda apagado.

-- 1 · Más datos del número de cada despacho.
alter table public.conta_crm_canal_wa add column if not exists business_id text;
alter table public.conta_crm_canal_wa add column if not exists coexistencia boolean;
alter table public.conta_crm_canal_wa add column if not exists conectado_por uuid;
alter table public.conta_crm_canal_wa add column if not exists conectado_at timestamptz;
alter table public.conta_crm_canal_wa add column if not exists historial_pedido_at timestamptz;
alter table public.conta_crm_canal_wa add column if not exists aviso text;
alter table public.conta_crm_canal_wa add column if not exists permiso_caduca_at timestamptz;
comment on column public.conta_crm_canal_wa.coexistencia is
  'CW7 · true: el número sigue en la app WhatsApp Business del móvil y además entra en Sumied (coexistencia de Meta).';
comment on column public.conta_crm_canal_wa.permiso_caduca_at is
  'CW7 · Cuándo caduca el permiso de Meta del número (60 días desde el alta). Antes, el despacho lo renueva con «Conectar WhatsApp».';
comment on column public.conta_crm_canal_wa.aviso is
  'CW7 · Lo que el despacho tiene que saber del número, en palabras (p. ej., que se desconectó desde el móvil).';

-- 2 · Guardar el número conectado y su clave (solo el servidor, desde conta-crm-wa-alta).
create or replace function public.conta_crm_canal_wa_conectar(p_cuenta uuid, p_phone_number_id text, p_waba_id text,
  p_business_id text, p_numero_visible text, p_coexistencia boolean, p_token text, p_usuario uuid, p_pin text default null)
returns uuid language plpgsql security definer set search_path = public, vault as $$
declare v_id uuid; v_nombre text; v_secreto uuid;
begin
  if nullif(btrim(coalesce(p_phone_number_id, '')), '') is null then raise exception 'Falta el identificador del número de Meta.' using errcode = '22023'; end if;
  if nullif(btrim(coalesce(p_token, '')), '') is null then raise exception 'Falta el permiso de Meta.' using errcode = '22023'; end if;
  if exists (select 1 from public.conta_crm_canal_wa where phone_number_id = btrim(p_phone_number_id) and account_id <> p_cuenta) then
    raise exception 'Ese número de WhatsApp ya está conectado a otro despacho.' using errcode = '23505';
  end if;
  insert into public.conta_crm_canal_wa as w (account_id, phone_number_id, waba_id, business_id, numero_visible, estado, coexistencia,
    conectado_por, conectado_at, aviso, permiso_caduca_at)
  values (p_cuenta, btrim(p_phone_number_id), p_waba_id, p_business_id, p_numero_visible, 'conectado', coalesce(p_coexistencia, false),
    p_usuario, now(), null, now() + interval '60 days')
  on conflict (phone_number_id) do update set waba_id = coalesce(excluded.waba_id, w.waba_id), business_id = coalesce(excluded.business_id, w.business_id),
    numero_visible = coalesce(excluded.numero_visible, w.numero_visible), estado = 'conectado', coexistencia = excluded.coexistencia,
    conectado_por = excluded.conectado_por, conectado_at = now(), aviso = null, permiso_caduca_at = excluded.permiso_caduca_at,
    cambiado_at = now()
  returning id into v_id;
  v_nombre := 'crm_wa:' || v_id::text || ':token';
  select id into v_secreto from vault.secrets where name = v_nombre;
  if v_secreto is null then perform vault.create_secret(p_token, v_nombre, 'CW7 · WhatsApp de un despacho en el CRM');
  else perform vault.update_secret(v_secreto, p_token, v_nombre, 'CW7 · WhatsApp de un despacho en el CRM'); end if;
  -- El PIN de verificación en dos pasos que Sumied puso al registrar un número nuevo (sin coexistencia): hace falta si
  -- algún día hay que volver a registrarlo. Con coexistencia no hay PIN nuestro.
  if nullif(btrim(coalesce(p_pin, '')), '') is not null then
    v_nombre := 'crm_wa:' || v_id::text || ':pin';
    select id into v_secreto from vault.secrets where name = v_nombre;
    if v_secreto is null then perform vault.create_secret(p_pin, v_nombre, 'CW7 · PIN de WhatsApp de un despacho');
    else perform vault.update_secret(v_secreto, p_pin, v_nombre, 'CW7 · PIN de WhatsApp de un despacho'); end if;
  end if;
  return v_id;
end $$;
revoke all on function public.conta_crm_canal_wa_conectar(uuid, text, text, text, text, boolean, text, uuid, text) from public, anon, authenticated;
grant execute on function public.conta_crm_canal_wa_conectar(uuid, text, text, text, text, boolean, text, uuid, text) to service_role;

-- Apuntar que ya se pidió el historial a Meta (solo se puede una vez por alta y en 24 h).
create or replace function public.conta_crm_canal_wa_historial_pedido(p_canal uuid, p_aviso text default null)
returns void language sql security definer set search_path = public as $$
  update public.conta_crm_canal_wa set historial_pedido_at = now(), aviso = coalesce(p_aviso, aviso), cambiado_at = now() where id = p_canal;
$$;
revoke all on function public.conta_crm_canal_wa_historial_pedido(uuid, text) from public, anon, authenticated;
grant execute on function public.conta_crm_canal_wa_historial_pedido(uuid, text) to service_role;

-- 3 · Apagar un número (un administrador del CRM del despacho). La clave se borra del Vault; los mensajes se quedan.
create or replace function public.conta_crm_canal_wa_apagar(p_cuenta uuid, p_canal uuid)
returns void language plpgsql security definer set search_path = public, vault as $$
begin
  if not (coalesce(auth.role(), '') = 'service_role' or public.conta_crm_canal_es_admin(p_cuenta, auth.uid())) then
    raise exception 'El WhatsApp del despacho lo desconecta un administrador del CRM.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.conta_crm_canal_wa where id = p_canal and account_id = p_cuenta) then
    raise exception 'Ese número no es de este despacho.' using errcode = 'P0002';
  end if;
  delete from vault.secrets where name = 'crm_wa:' || p_canal::text || ':token';
  update public.conta_crm_canal_wa set estado = 'apagado', aviso = 'Desconectado desde Sumied.', cambiado_at = now() where id = p_canal;
end $$;
revoke all on function public.conta_crm_canal_wa_apagar(uuid, uuid) from public, anon;
grant execute on function public.conta_crm_canal_wa_apagar(uuid, uuid) to authenticated, service_role;

-- 4 · Lo que llega de la app del móvil (coexistencia): lo que el despacho escribe desde el móvil, el historial y la
-- desconexión. p_mensajes: [{phoneNumberId, contacto, nombre, wamid, ts, tipo, texto, direccion, historial}] ·
-- p_quitados: [id de la cuenta de WhatsApp (waba) o del número]. Devuelve { mensajes, apagados }.
create or replace function public.conta_crm_canal_wa_apuntar_app(p_entrada uuid, p_mensajes jsonb, p_quitados jsonb)
returns jsonb language plpgsql security definer set search_path = public, vault as $$
declare
  m jsonb; v_canal record; v_conv record; v_ficha uuid; v_msg uuid; v_ts timestamptz; v_dir text; v_hist boolean;
  v_n int := 0; v_apagados int := 0; n int;
begin
  for m in select * from jsonb_array_elements(coalesce(p_mensajes, '[]'::jsonb)) loop
    select * into v_canal from public.conta_crm_canal_wa where phone_number_id = m->>'phoneNumberId';
    if v_canal.id is null or v_canal.estado = 'apagado' then continue; end if;
    if nullif(m->>'contacto', '') is null or nullif(m->>'wamid', '') is null then continue; end if;
    v_ts := coalesce((m->>'ts')::timestamptz, now());
    v_dir := case when m->>'direccion' = 'entrada' then 'entrada' else 'salida' end;
    v_hist := coalesce((m->>'historial')::boolean, false);

    select * into v_conv from public.conta_crm_canal_conversacion
     where account_id = v_canal.account_id and canal = 'whatsapp' and contacto = m->>'contacto';
    if v_conv.id is null then
      -- Conversación nueva. Del historial o escrita desde el móvil: solo se pega a una ficha que ya exista.
      v_ficha := null;
      if to_regprocedure('public.conta_crm_buscar_registro_por_contacto(uuid,text,text)') is not null then
        execute 'select public.conta_crm_buscar_registro_por_contacto($1, $2, null)' into v_ficha using v_canal.account_id, m->>'contacto';
      end if;
      insert into public.conta_crm_canal_conversacion as c (account_id, canal, contacto, nombre, registro_id, estado)
      values (v_canal.account_id, 'whatsapp', m->>'contacto', nullif(m->>'nombre', ''), v_ficha,
              case when v_hist then 'cerrada' when v_dir = 'salida' then 'contestada' else 'sin_contestar' end)
      on conflict (account_id, canal, contacto) do update set nombre = coalesce(c.nombre, excluded.nombre)
      returning * into v_conv;
    end if;

    insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, proveedor_id, tipo, texto, estado, momento_at, enviado_at, origen)
    values (v_canal.account_id, v_conv.id, v_dir, m->>'wamid', coalesce(m->>'tipo', 'texto'), m->>'texto',
            case when v_dir = 'entrada' then 'recibido' else 'enviado' end, v_ts, case when v_dir = 'salida' then v_ts end,
            case when v_hist then 'whatsapp_historial' else 'whatsapp_movil' end)
    on conflict (proveedor_id) where proveedor_id is not null do nothing
    returning id into v_msg;
    if v_msg is null then continue; end if;
    v_n := v_n + 1;

    -- Las fechas de la conversación. Lo escrito desde el móvil cuenta como contestado; el historial no cambia el estado.
    if v_dir = 'salida' then
      update public.conta_crm_canal_conversacion
         set ultima_salida_at = greatest(coalesce(ultima_salida_at, v_ts), v_ts),
             estado = case when v_hist then estado when estado = 'sin_contestar' and v_ts >= coalesce(ultima_entrada_at, v_ts) then 'contestada' else estado end
       where id = v_conv.id;
    else
      update public.conta_crm_canal_conversacion
         set ultima_entrada_at = greatest(coalesce(ultima_entrada_at, v_ts), v_ts)
       where id = v_conv.id;
    end if;

    if not v_hist and v_dir = 'salida' then
      perform public._conta_crm_canal_actividad(v_canal.account_id, v_conv.registro_id, 'wa_salida',
        jsonb_build_object('conversacion', v_conv.id, 'mensaje', v_msg, 'texto', m->>'texto', 'tipo', m->>'tipo', 'desde', 'movil'), 'whatsapp');
    end if;
  end loop;

  for m in select * from jsonb_array_elements(coalesce(p_quitados, '[]'::jsonb)) loop
    update public.conta_crm_canal_wa set estado = 'apagado', cambiado_at = now(),
           aviso = 'Se desconectó Sumied desde la app WhatsApp Business del móvil. Vuelve a conectarlo para seguir.'
     where (waba_id = m #>> '{}' or phone_number_id = m #>> '{}') and estado <> 'apagado';
    get diagnostics n = row_count;
    v_apagados := v_apagados + n;
    delete from vault.secrets where name in (select 'crm_wa:' || id::text || ':token' from public.conta_crm_canal_wa
                                               where waba_id = m #>> '{}' or phone_number_id = m #>> '{}');
  end loop;

  if p_entrada is not null then
    update public.conta_crm_canal_entrada set estado = 'hecho', intentos = intentos + 1, hecho_at = now(), error = null where id = p_entrada;
  end if;
  return jsonb_build_object('mensajes', v_n, 'apagados', v_apagados);
end $$;
revoke all on function public.conta_crm_canal_wa_apuntar_app(uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.conta_crm_canal_wa_apuntar_app(uuid, jsonb, jsonb) to service_role;
