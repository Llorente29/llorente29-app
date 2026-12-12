-- cambia: public.conta_crm_canal_buzon · prueba: supabase/staging/sql/20261211_cw5_crm_correo_clasificar_prueba.sql
-- cambia: public.conta_crm_canal_correo_apuntar · prueba: supabase/staging/sql/20261211_cw5_crm_correo_clasificar_prueba.sql
-- cambia: public.conta_crm_canal_buzon_ajustar · prueba: supabase/staging/sql/20261211_cw5_crm_correo_clasificar_prueba.sql
--
-- CW5 · CRM · Correo «Por clasificar». El 11/12 el buzón común de un despacho, con «un desconocido crea prospecto»,
-- creó 50 prospectos en una hora: 32 eran clientes que ya existían y el resto, organismos y servicios (Hacienda,
-- Seguridad Social, la pasarela de pago, boletines, avisos de Google). Julio: «es un cubo de basura». Desde ahora:
--
--   · POR CLASIFICAR (nuevo modo del buzón, y el de los compartidos): quien escribe sin ficha NO crea nada; su
--     conversación entra en la bandeja sin ficha, y una persona decide: crear prospecto, «es de esta ficha» o ignorar
--     siempre a ese remitente o a todo su dominio.
--   · CLIENTES QUE YA EXISTEN: si el correo es de un cliente del despacho (conta_gc_cliente / conta_cegid_cliente de
--     la misma cuenta), la conversación lleva su nombre y sale como «Cliente», nunca como prospecto.
--   · FUERA SIEMPRE (también en el modo «prospecto»): lo masivo (ya lo marcaba la función de Gmail), los bloqueados del
--     despacho (conta_crm_canal_correo_bloqueo, remitente o @dominio), los de serie (organismos, bancos y plataformas,
--     _conta_crm_canal_correo_de_serie) y los compañeros del propio despacho (mismo dominio que el buzón, si no es un
--     proveedor público como gmail.com).
--   · LIMPIEZA (pide «autorizo»): los prospectos que creó el correo solo, sin que nadie los tocara, se ARCHIVAN (se
--     recuperan 30 días) y sus conversaciones pasan a «Por clasificar» o a «Cliente»; las de organismos y servicios se
--     cierran (salen de la bandeja). Todo queda apuntado para que la vuelta atrás lo deje como estaba. Sus avisos «Contestar a …» abiertos se dan por hechos. El buzón que estaba en «prospecto»
--     pasa a «Por clasificar».
--
-- Añade: columnas que admiten nulos en la conversación, la tabla de bloqueados y funciones nuevas. Cambia en caliente
-- (misma firma, con su respaldo): conta_crm_canal_correo_apuntar y conta_crm_canal_buzon_ajustar; y el CHECK de
-- desconocidos, que solo amplía. Destruye/mueve: la limpieza (update y delete sobre filas que existen).

-- 1 · El modo nuevo del buzón. El CHECK solo amplía (admite lo de antes y «clasificar»).
alter table public.conta_crm_canal_buzon drop constraint if exists conta_crm_canal_buzon_desconocidos_check;
alter table public.conta_crm_canal_buzon add constraint conta_crm_canal_buzon_desconocidos_check
  check (desconocidos is null or desconocidos in ('ignorar', 'prospecto', 'clasificar'));

-- 2 · La conversación sin ficha: de quién es si es un cliente que ya existe.
alter table public.conta_crm_canal_conversacion add column if not exists cliente_nombre text;
alter table public.conta_crm_canal_conversacion add column if not exists cliente_party_id uuid;
create index if not exists conta_crm_canal_conversacion_sin_ficha on public.conta_crm_canal_conversacion (account_id, ultima_entrada_at desc)
  where registro_id is null;

-- 3 · Los bloqueados de cada despacho: un remitente (ana@x.es) o un dominio entero (@x.es, también sus subdominios).
create table if not exists public.conta_crm_canal_correo_bloqueo (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  patron text not null check (patron = lower(patron) and (patron ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or patron ~ '^@[^@\s]+\.[^@\s]+$')),
  creado_por uuid references auth.users(id) on delete set null,
  creado_at timestamptz not null default now(),
  unique (account_id, patron)
);
comment on table public.conta_crm_canal_correo_bloqueo is
  'CW5 · Remitentes (ana@x.es) o dominios (@x.es) cuyo correo nunca entra en la bandeja del CRM de esa cuenta.';
alter table public.conta_crm_canal_correo_bloqueo enable row level security;
revoke all on public.conta_crm_canal_correo_bloqueo from anon, authenticated;
grant select on public.conta_crm_canal_correo_bloqueo to authenticated;
grant all on public.conta_crm_canal_correo_bloqueo to service_role;
drop policy if exists conta_crm_canal_correo_bloqueo_leer on public.conta_crm_canal_correo_bloqueo;
create policy conta_crm_canal_correo_bloqueo_leer on public.conta_crm_canal_correo_bloqueo for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));

-- 4 · ¿Encaja un correo en un patrón? (remitente exacto, o @dominio y sus subdominios).
create or replace function public._conta_crm_canal_correo_encaja(p_correo text, p_patron text)
returns boolean language sql immutable set search_path = public as $$
  select case when left(p_patron, 1) = '@'
              then split_part(p_correo, '@', 2) = substr(p_patron, 2) or split_part(p_correo, '@', 2) like '%.' || substr(p_patron, 2)
              else p_correo = p_patron end
$$;

-- 5 · Los de serie: lo que en ningún despacho es un cliente que escribe (organismos, bancos, plataformas y lo que
-- sale de un subdominio de envíos masivos). Devuelve el motivo, o null.
create or replace function public._conta_crm_canal_correo_de_serie(p_correo text)
returns text language plpgsql immutable set search_path = public as $$
declare
  d text := lower(split_part(coalesce(p_correo, ''), '@', 2));
  l text := lower(split_part(coalesce(p_correo, ''), '@', 1));
  x text;
begin
  if d = '' then return null; end if;
  if d ~ '(^|\.)gob\.es$' or d ~ '(^|\.)gov(\.[a-z]{2})?$' or d ~ '(^|\.)europa\.eu$' then return 'organismo'; end if;
  foreach x in array array[
    'aeat.es', 'agenciatributaria.es', 'seg-social.es', 'seg-social.gob.es', 'redsara.es', 'dgt.es', 'sepe.es',
    'madrid.org', 'comunidad.madrid', 'madrid.es', 'registradores.org', 'notariado.org', 'deh.es', 'fnmt.es',
    'redsys.es', 'paypal.com', 'paypal.es', 'stripe.com', 'gocardless.com', 'sumup.com', 'bizum.es',
    'bbva.com', 'bbva.es', 'bancosantander.es', 'santander.com', 'caixabank.com', 'caixabank.es', 'bancsabadell.com',
    'bankinter.com', 'ing.es', 'unicajabanco.es', 'abanca.com', 'kutxabank.es', 'ibercaja.es', 'openbank.es',
    'google.com', 'accounts.google.com', 'youtube.com', 'facebookmail.com', 'facebook.com', 'meta.com', 'instagram.com',
    'linkedin.com', 'microsoft.com', 'office.com', 'apple.com', 'amazon.com', 'amazon.es',
    'mailchimp.com', 'mailchimpapp.com', 'sendgrid.net', 'hubspot.com', 'bitrix24.com', 'bitrix24.es',
    'whatsapp.com', 'docusign.net', 'dropbox.com', 'zoom.us', 'canva.com', 'holded.com', 'a3software.com',
    'wolterskluwer.com', 'lefebvre.es', 'aranzadi.es', 'thomsonreuters.com', 'cegid.com'
  ] loop
    if d = x or d like '%.' || x then return 'servicio'; end if;
  end loop;
  -- Subdominios de envío masivo (email.empresa.es, news.empresa.com…).
  if d ~ '^(email|e|em|news|newsletter|newsletters|mkt|marketing|mailing|envios|comunicaciones|info|promo|campaign|campaigns|bounce|bounces)\.[^.]+\.[a-z.]+$'  then
    return 'envio_masivo';
  end if;
  if l ~ '(no-?reply|do-?not-?reply|mailer-daemon|postmaster)' then return 'automatico'; end if;
  return null;
end $$;

-- 6 · ¿Es de un cliente que ya existe en el despacho? (facturación y, si no, la contabilidad). Solo lee.
create or replace function public._conta_crm_canal_cliente(p_cuenta uuid, p_correo text, out nombre text, out party_id uuid)
language plpgsql stable security definer set search_path = public as $$
begin
  if p_correo is null or p_correo = '' then return; end if;
  if to_regclass('public.conta_gc_cliente') is not null then
    execute $q$select g.nombre, g.party_id from public.conta_gc_cliente g
                where g.account_id = $1 and g.correo is not null and g.correo ilike '%' || $2 || '%'
                  and $2 = any (regexp_split_to_array(lower(g.correo), '[\s;,]+'))
                order by g.party_id is null limit 1$q$
      into nombre, party_id using p_cuenta, p_correo;
    if nombre is not null then return; end if;
  end if;
  if to_regclass('public.conta_cegid_cliente') is not null then
    execute $q$select coalesce(nullif(btrim(c.nombre_comercial), ''), c.nombre_fiscal) from public.conta_cegid_cliente c
                where c.account_id = $1 and c.email is not null and c.email ilike '%' || $2 || '%'
                  and $2 = any (regexp_split_to_array(lower(c.email), '[\s;,]+'))
                limit 1$q$
      into nombre using p_cuenta, p_correo;
  end if;
end $$;

-- 7 · ¿Se queda fuera de la bandeja? Devuelve el motivo (bloqueado, de serie, compañero del despacho) o null.
--   p_nuestras: las direcciones del despacho por las que pasó (y el propio buzón).
create or replace function public._conta_crm_canal_correo_fuera(p_cuenta uuid, p_correo text, p_nuestras text[])
returns text language plpgsql stable security definer set search_path = public as $$
declare
  d text := split_part(p_correo, '@', 2);
  v text;
begin
  if exists (select 1 from public.conta_crm_canal_correo_bloqueo k
              where k.account_id = p_cuenta and public._conta_crm_canal_correo_encaja(p_correo, k.patron)) then
    return 'bloqueado';
  end if;
  v := public._conta_crm_canal_correo_de_serie(p_correo);
  if v is not null then return v; end if;
  -- Un compañero: el mismo dominio que una dirección del despacho, si ese dominio no es un proveedor público.
  if d !~ '^(gmail|googlemail|hotmail|outlook|live|msn|yahoo|ymail|icloud|me|aol|gmx|protonmail|proton|telefonica|movistar)\.'
     and exists (select 1 from unnest(coalesce(p_nuestras, '{}')) n where split_part(lower(n), '@', 2) = d) then
    return 'despacho';
  end if;
  return null;
end $$;

-- La de antes, al respaldo.
select public._respaldar_funcion('public.conta_crm_canal_buzon_ajustar(uuid,text)', '20261211T1705_cw5_crm_correo_clasificar');

-- 8 · Ajustar un buzón: qué hacer con los desconocidos (ahora también «clasificar»).
create or replace function public.conta_crm_canal_buzon_ajustar(p_buzon uuid, p_desconocidos text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare b public.conta_crm_canal_buzon;
begin
  select * into b from public.conta_crm_canal_buzon where id = p_buzon;
  if b.id is null or not public._conta_crm_canal_puede_buzon(b) then
    raise exception 'Ese buzón no lo puedes tocar.' using errcode = '42501';
  end if;
  if p_desconocidos is null or p_desconocidos not in ('ignorar', 'prospecto', 'clasificar') then
    raise exception 'Con los desconocidos: «ignorar», «clasificar» o «prospecto».' using errcode = '22023';
  end if;
  update public.conta_crm_canal_buzon set desconocidos = p_desconocidos where id = p_buzon;
  return jsonb_build_object('ok', true, 'texto', case p_desconocidos
    when 'prospecto' then 'Hecho: lo que escriba a ' || coalesce(b.correo, 'este buzón') || ' alguien sin ficha creará un prospecto (salvo clientes, organismos, bloqueados y lo masivo).'
    when 'clasificar' then 'Hecho: lo que escriba a ' || coalesce(b.correo, 'este buzón') || ' alguien sin ficha irá a «Por clasificar», y decides tú.'
    else 'Hecho: lo que escriba a ' || coalesce(b.correo, 'este buzón') || ' alguien sin ficha no entra en el CRM.' end);
end $$;

-- La de antes, al respaldo.
select public._respaldar_funcion('public.conta_crm_canal_correo_apuntar(uuid,jsonb)', '20261211T1705_cw5_crm_correo_clasificar');

-- 9 · Apuntar lo leído de un buzón (lo llama conta-crm-correo-gmail).
--   p_mensajes: [{id, gmail_id, hilo, direccion, de, nombre, para[], nuestras[], masivo, asunto, texto, ts, contactos[], referencias}]
--   · Con ficha: como siempre.
--   · Sin ficha y ya en la bandeja (por clasificar o cliente, sin cerrar): se sigue apuntando ahí, también lo que sale.
--   · Sin ficha y nuevo: fuera si sale, si es masivo, si el buzón ignora, si está bloqueado, si es de serie o si es un
--     compañero. Si no: un cliente que ya existe → conversación «Cliente»; si el buzón dice «prospecto» → prospecto;
--     si dice «clasificar» → conversación «Por clasificar».
-- Devuelve { apuntados, repetidos, sin_ficha, prospectos, por_clasificar }.
create or replace function public.conta_crm_canal_correo_apuntar(p_buzon uuid, p_mensajes jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  b record; m jsonb; c text; v_registro uuid; v_contacto text; v_conv record; v_id uuid; v_ts timestamptz; v_salida boolean;
  v_nuestra text; v_resp uuid; v_regla boolean; v_previa uuid; v_cli_nombre text; v_cli_party uuid; v_nuestras text[]; v_nueva_sin boolean;
  v_ap int := 0; v_rep int := 0; v_sin int := 0; v_pros int := 0; v_cla int := 0;
begin
  select * into b from public.conta_crm_canal_buzon where id = p_buzon;
  if b.id is null or b.estado <> 'conectada' then
    return jsonb_build_object('apuntados', 0, 'repetidos', 0, 'sin_ficha', 0, 'prospectos', 0, 'por_clasificar', 0);
  end if;
  for m in select * from jsonb_array_elements(coalesce(p_mensajes, '[]'::jsonb)) loop
    v_registro := null; v_contacto := null; v_nuestra := null; v_resp := null; v_regla := false; v_previa := null;
    v_cli_nombre := null; v_cli_party := null; v_nueva_sin := false;
    v_salida := m->>'direccion' = 'salida';
    -- Por qué dirección del despacho pasó y de quién es.
    select r.direccion, r.responsable_id, true into v_nuestra, v_resp, v_regla
      from public.conta_crm_canal_correo_regla r
      join lateral (select lower(btrim(x)) d, o from jsonb_array_elements_text(coalesce(m->'nuestras', '[]'::jsonb)) with ordinality t(x, o)) n
        on n.d = r.direccion
     where r.buzon_id = b.id order by n.o limit 1;
    if not coalesce(v_regla, false) then
      v_nuestra := coalesce(nullif(lower(btrim(m->'nuestras'->>0)), ''), b.correo);
    end if;
    if b.compartido is not true then v_resp := coalesce(v_resp, b.user_id); end if;
    for c in select lower(btrim(x)) from jsonb_array_elements_text(coalesce(m->'contactos', '[]'::jsonb)) x loop
      v_registro := public.conta_crm_buscar_registro_por_contacto(b.account_id, null, c);
      if v_registro is not null then v_contacto := c; exit; end if;
    end loop;
    if v_registro is null then
      v_contacto := lower(btrim(coalesce(m->'contactos'->>0, '')));
      if v_contacto !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then v_sin := v_sin + 1; continue; end if;
      -- Ya en la bandeja sin ficha: se sigue apuntando ahí.
      select cv.id into v_previa from public.conta_crm_canal_conversacion cv
       where cv.account_id = b.account_id and cv.canal = 'correo' and cv.contacto = v_contacto and cv.registro_id is null
         and cv.estado <> 'cerrada';
      if v_previa is null then
        select array_agg(lower(btrim(x))) into v_nuestras from jsonb_array_elements_text(coalesce(m->'nuestras', '[]'::jsonb)) x;
        v_nuestras := coalesce(v_nuestras, '{}') || coalesce(b.correo, '');
        if v_salida or coalesce((m->>'masivo')::boolean, false) or coalesce(b.desconocidos, 'ignorar') = 'ignorar'
           or public._conta_crm_canal_correo_fuera(b.account_id, v_contacto, v_nuestras) is not null then
          v_sin := v_sin + 1; continue;
        end if;
        select k.nombre, k.party_id into v_cli_nombre, v_cli_party from public._conta_crm_canal_cliente(b.account_id, v_contacto) k;
        if b.desconocidos = 'prospecto' and v_cli_nombre is null then
          begin
            v_registro := public.conta_crm_crear_registro(b.account_id, 'prospecto',
              jsonb_strip_nulls(jsonb_build_object('titulo', left(coalesce(nullif(btrim(m->>'nombre'), ''), v_contacto), 200),
                                                   'correo', v_contacto, 'origen', 'correo', 'responsable_id', v_resp)), 'correo');
            v_pros := v_pros + 1;
          exception when others then
            raise log 'CW5 · no se ha podido crear el prospecto de un correo (cuenta %): %', b.account_id, sqlerrm;
            v_registro := null;
          end;
        end if;
        if v_registro is null then v_nueva_sin := true; end if;
      end if;
    end if;
    v_ts := coalesce((m->>'ts')::timestamptz, now());
    insert into public.conta_crm_canal_conversacion as cv (account_id, canal, contacto, nombre, registro_id, responsable, estado,
                                                         cliente_nombre, cliente_party_id)
    values (b.account_id, 'correo', v_contacto, case when not v_salida then left(nullif(btrim(m->>'nombre'), ''), 200) end, v_registro, v_resp,
            case when v_salida then 'contestada' else 'sin_contestar' end, left(v_cli_nombre, 200), v_cli_party)
    on conflict (account_id, canal, contacto) do update
      set registro_id = coalesce(cv.registro_id, excluded.registro_id), responsable = coalesce(cv.responsable, excluded.responsable),
          nombre = coalesce(cv.nombre, excluded.nombre), cliente_nombre = coalesce(cv.cliente_nombre, excluded.cliente_nombre),
          cliente_party_id = coalesce(cv.cliente_party_id, excluded.cliente_party_id)
    returning * into v_conv;
    insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, proveedor_id, tipo, texto, asunto, buzon_id, hilo,
                                               referencias, nuestra, estado, momento_at, enviado_at, origen)
    values (b.account_id, v_conv.id, case when v_salida then 'salida' else 'entrada' end, m->>'id', 'correo',
            left(m->>'texto', 2000), left(m->>'asunto', 500), b.id, m->>'hilo', left(m->>'referencias', 2000), v_nuestra,
            case when v_salida then 'enviado' else 'recibido' end, v_ts, case when v_salida then v_ts end, 'correo')
    on conflict (proveedor_id) where proveedor_id is not null do nothing
    returning id into v_id;
    if v_id is null then v_rep := v_rep + 1; continue; end if;
    v_ap := v_ap + 1;
    if v_nueva_sin then v_cla := v_cla + 1; end if;
    if v_salida then
      update public.conta_crm_canal_conversacion
         set ultima_salida_at = greatest(coalesce(ultima_salida_at, v_ts), v_ts),
             estado = case when estado = 'cerrada' then estado
                           when ultima_entrada_at is null or v_ts >= ultima_entrada_at then 'contestada' else estado end
       where id = v_conv.id;
    else
      update public.conta_crm_canal_conversacion
         set ultima_entrada_at = greatest(coalesce(ultima_entrada_at, v_ts), v_ts),
             estado = case when ultima_salida_at is null or v_ts > ultima_salida_at then 'sin_contestar' else estado end,
             avisada_at = case when ultima_salida_at is null or v_ts > ultima_salida_at then
                                 case when estado = 'sin_contestar' then avisada_at end
                               else avisada_at end
       where id = v_conv.id;
    end if;
    if v_conv.registro_id is not null then
      perform public._conta_crm_canal_actividad(b.account_id, v_conv.registro_id, case when v_salida then 'correo_salida' else 'correo_entrada' end,
        jsonb_build_object('conversacion', v_conv.id, 'mensaje', v_id, 'asunto', left(m->>'asunto', 500), 'texto', left(m->>'texto', 500),
                           'de', m->>'de', 'buzon', b.correo, 'direccion', v_nuestra), 'correo');
    end if;
  end loop;
  return jsonb_build_object('apuntados', v_ap, 'repetidos', v_rep, 'sin_ficha', v_sin, 'prospectos', v_pros, 'por_clasificar', v_cla);
end $$;

-- 10 · Clasificar una conversación sin ficha (cualquiera de la cuenta que pueda crear o cambiar fichas).
--   p_accion: 'prospecto' (crea la ficha con su correo y nombre), 'ficha' (es de p_registro), 'ignorar' (este
--   remitente, siempre) o 'ignorar_dominio' (todo su dominio, siempre). Al pasar a una ficha, lo hablado se apunta en
--   su historial. Al ignorar, la conversación (y las demás sin ficha que encajen) sale de la bandeja.
create or replace function public.conta_crm_canal_clasificar(p_conversacion uuid, p_accion text, p_registro uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v record; g record; v_patron text; v_n int; mm record;
begin
  select * into v from public.conta_crm_canal_conversacion where id = p_conversacion;
  if v.id is null or not public.belongs_to_account(v.account_id) then
    raise exception 'Esa conversación no es de tu cuenta.' using errcode = '42501';
  end if;
  if v.registro_id is not null then raise exception 'Esa conversación ya tiene ficha.' using errcode = '22023'; end if;
  if p_accion in ('ignorar', 'ignorar_dominio') then
    v_patron := case when p_accion = 'ignorar' then v.contacto else '@' || split_part(v.contacto, '@', 2) end;
    if p_accion = 'ignorar_dominio' and split_part(v.contacto, '@', 2) ~ '^(gmail|googlemail|hotmail|outlook|live|msn|yahoo|ymail|icloud|me|aol|gmx|protonmail|proton)\.' then
      raise exception '«%» es un correo público: ignorarlo entero dejaría fuera a cualquiera. Ignora solo a esta persona.', v_patron using errcode = '22023';
    end if;
    insert into public.conta_crm_canal_correo_bloqueo (account_id, patron, creado_por) values (v.account_id, v_patron, auth.uid())
    on conflict (account_id, patron) do nothing;
    delete from public.conta_crm_canal_conversacion cv
     where cv.account_id = v.account_id and cv.canal = 'correo' and cv.registro_id is null
       and public._conta_crm_canal_correo_encaja(cv.contacto, v_patron);
    get diagnostics v_n = row_count;
    return jsonb_build_object('ok', true, 'texto', 'Hecho: lo de ' || v_patron || ' ya no entrará en el CRM'
      || case when v_n > 1 then ' (quitadas ' || v_n || ' conversaciones).' else '.' end);
  end if;
  if p_accion = 'prospecto' then
    if not public._conta_crm_puede(v.account_id, auth.uid(), null, true) then
      raise exception 'No puedes crear fichas.' using errcode = '42501';
    end if;
    perform set_config('conta_crm.origen', 'correo', true);
    p_registro := public.conta_crm_crear_registro(v.account_id, 'prospecto',
      jsonb_strip_nulls(jsonb_build_object('titulo', left(coalesce(nullif(btrim(v.nombre), ''), v.contacto), 200), 'correo', v.contacto,
        'origen', 'correo', 'responsable_id', coalesce(v.responsable, auth.uid()), 'party_id', v.cliente_party_id)), 'correo');
  elsif p_accion = 'ficha' then
    select r.id, r.account_id, r.responsable_id, r.equipo, r.archivado_at into g from public.conta_crm_registro r where r.id = p_registro;
    if g.id is null or g.account_id <> v.account_id or g.archivado_at is not null then
      raise exception 'Esa ficha no existe en tu cuenta.' using errcode = 'P0002';
    end if;
    if not public._conta_crm_puede(g.account_id, g.responsable_id, g.equipo, true) then
      raise exception 'Esa ficha no la puedes cambiar.' using errcode = '42501';
    end if;
  else
    raise exception 'Acción que no vale: %.', p_accion using errcode = '22023';
  end if;
  update public.conta_crm_canal_conversacion set registro_id = p_registro where id = v.id;
  -- Lo ya hablado, al historial de la ficha.
  for mm in select * from public.conta_crm_canal_mensaje where conversacion_id = v.id order by momento_at loop
    perform public._conta_crm_canal_actividad(v.account_id, p_registro, case when mm.direccion = 'salida' then 'correo_salida' else 'correo_entrada' end,
      jsonb_build_object('conversacion', v.id, 'mensaje', mm.id, 'asunto', mm.asunto, 'texto', left(mm.texto, 500), 'direccion', mm.nuestra), 'correo');
  end loop;
  return jsonb_build_object('ok', true, 'registro', p_registro, 'texto', case when p_accion = 'prospecto'
    then 'Prospecto creado: ' || coalesce(nullif(btrim(v.nombre), ''), v.contacto) || '.'
    else 'Hecho: la conversación con ' || v.contacto || ' ya está en su ficha.' end);
end $$;

-- 11 · Los bloqueados del despacho: quitar uno (vuelve a entrar lo nuevo que llegue).
create or replace function public.conta_crm_canal_bloqueo_borrar(p_bloqueo uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare k record;
begin
  select * into k from public.conta_crm_canal_correo_bloqueo where id = p_bloqueo;
  if k.id is null or not public.belongs_to_account(k.account_id) then
    raise exception 'Ese bloqueado no es de tu cuenta.' using errcode = '42501';
  end if;
  delete from public.conta_crm_canal_correo_bloqueo where id = p_bloqueo;
  return jsonb_build_object('ok', true, 'texto', 'Hecho: lo nuevo de ' || k.patron || ' volverá a entrar.');
end $$;

revoke all on function public._conta_crm_canal_correo_encaja(text, text) from public, anon, authenticated;
revoke all on function public._conta_crm_canal_correo_de_serie(text) from public, anon, authenticated;
revoke all on function public._conta_crm_canal_cliente(uuid, text) from public, anon, authenticated;
revoke all on function public._conta_crm_canal_correo_fuera(uuid, text, text[]) from public, anon, authenticated;
revoke all on function public.conta_crm_canal_clasificar(uuid, text, uuid) from public, anon;
grant execute on function public.conta_crm_canal_clasificar(uuid, text, uuid) to authenticated, service_role;
revoke all on function public.conta_crm_canal_bloqueo_borrar(uuid) from public, anon;
grant execute on function public.conta_crm_canal_bloqueo_borrar(uuid) to authenticated, service_role;

-- 12 · LIMPIEZA de lo que el correo creó solo antes de esta tanda (pide «autorizo»).
--   Prospectos con origen «correo», creados por el servidor (sin autor), sin archivar, de antes de p_hasta (al aplicar: todo lo de antes) y que nadie
--   ha tocado (en su historial solo hay correos, el alta y el aviso de contestar). Se archivan (30 días para
--   recuperarlos) y su conversación queda sin ficha: «Cliente» si lo es, «Por clasificar» si no, o cerrada (fuera de
--   la bandeja) si es de serie. Todo queda apuntado en conta_crm_canal_cw5_limpieza para la vuelta atrás. Sus avisos abiertos se dan por hechos. Se queda como función (solo el servidor) para poder probarla con
--   datos. Y, fuera de la función (para que el analizador lo vea y pida «autorizo»), el buzón en «prospecto» pasa a
--   «clasificar».
-- Lo que cambia la limpieza, fila a fila, para que la vuelta atrás lo deje como estaba (solo el servidor).
create table if not exists public.conta_crm_canal_cw5_limpieza (
  que text not null check (que in ('ficha', 'conversacion', 'tarea', 'buzon')),
  id uuid not null,
  registro_id uuid,
  estado text,
  avisada_at timestamptz,
  aviso_tarea_id uuid,
  hecho_at timestamptz not null default now(),
  primary key (que, id)
);
comment on table public.conta_crm_canal_cw5_limpieza is
  'CW5 · Lo que cambió la limpieza del correo (fichas archivadas, conversaciones, avisos y buzones), para la vuelta atrás.';
alter table public.conta_crm_canal_cw5_limpieza enable row level security;
revoke all on public.conta_crm_canal_cw5_limpieza from anon, authenticated;
grant all on public.conta_crm_canal_cw5_limpieza to service_role;

create or replace function public._conta_crm_canal_cw5_limpiar(p_hasta timestamptz)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r record; v_cli_nombre text; v_cli_party uuid; v_serie boolean; n_arch int := 0; n_cli int := 0; n_cla int := 0; n_fuera int := 0;
begin
  perform set_config('conta_crm.origen', 'correo', true);
  for r in
    select g.id, g.account_id, g.correo from public.conta_crm_registro g
     where g.origen = 'correo' and g.creado_por is null and g.archivado_at is null and g.creado_at < p_hasta
       and not exists (select 1 from public.conta_crm_actividad a
                        where a.registro_id = g.id and a.tipo not in ('correo_entrada', 'correo_salida', 'sistema', 'tarea'))
     for update of g
  loop
    insert into public.conta_crm_canal_cw5_limpieza (que, id) values ('ficha', r.id) on conflict do nothing;
    insert into public.conta_crm_canal_cw5_limpieza (que, id)
    select 'tarea', t.id from public.conta_crm_tarea t where t.registro_id = r.id and t.hecha_at is null on conflict do nothing;
    update public.conta_crm_tarea set hecha_at = now() where registro_id = r.id and hecha_at is null;
    insert into public.conta_crm_canal_cw5_limpieza (que, id, registro_id, estado, avisada_at, aviso_tarea_id)
    select 'conversacion', c.id, c.registro_id, c.estado, c.avisada_at, c.aviso_tarea_id
      from public.conta_crm_canal_conversacion c where c.registro_id = r.id and c.canal = 'correo' on conflict do nothing;
    v_serie := public._conta_crm_canal_correo_de_serie(r.correo) is not null;
    v_cli_nombre := null; v_cli_party := null;
    if not v_serie then
      select k.nombre, k.party_id into v_cli_nombre, v_cli_party from public._conta_crm_canal_cliente(r.account_id, r.correo) k;
    end if;
    -- Sin ficha; las de organismos y servicios, además cerradas (fuera de la bandeja; lo nuevo suyo no entra).
    update public.conta_crm_canal_conversacion
       set registro_id = null, avisada_at = null, aviso_tarea_id = null,
           estado = case when v_serie then 'cerrada' else estado end,
           cliente_nombre = left(v_cli_nombre, 200), cliente_party_id = v_cli_party
     where registro_id = r.id and canal = 'correo';
    if v_serie then n_fuera := n_fuera + 1; elsif v_cli_nombre is not null then n_cli := n_cli + 1; else n_cla := n_cla + 1; end if;
    update public.conta_crm_registro set archivado_at = now() where id = r.id;
    n_arch := n_arch + 1;
  end loop;
  return jsonb_build_object('archivados', n_arch, 'clientes', n_cli, 'por_clasificar', n_cla, 'fuera', n_fuera);
end $$;
revoke all on function public._conta_crm_canal_cw5_limpiar(timestamptz) from public, anon, authenticated;

do $$
declare r jsonb := public._conta_crm_canal_cw5_limpiar(now());
begin
  raise notice 'CW5 · limpieza: %', r;
end $$;

insert into public.conta_crm_canal_cw5_limpieza (que, id)
select 'buzon', id from public.conta_crm_canal_buzon where desconocidos = 'prospecto' on conflict do nothing;
update public.conta_crm_canal_buzon set desconocidos = 'clasificar' where desconocidos = 'prospecto';
