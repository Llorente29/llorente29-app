-- supabase/migrations/20261226T1720_lp07cd_wapl_plantillas_whatsapp.sql
--
-- WAPL · ESCRIBIR PRIMERO AL CLIENTE POR WHATSAPP (Julio, 26/12/2026). Pasadas 24 horas desde el último mensaje del cliente, o si nunca ha
-- escrito, WhatsApp solo deja mandar una plantilla que Meta haya aprobado.
--   1. conta_crm_canal_wa_plantilla: las plantillas del despacho y en qué está cada una (borrador, en revisión, aprobada…). Solo la tocan
--      estas funciones y el servidor.
--   2. Con sesión: conta_crm_wa_plantillas (verlas), _guardar y _archivar (un administrador del CRM) y conta_crm_wa_escribir (mandar una
--      aprobada, o texto libre dentro de las 24 horas, a una conversación, a una ficha de los embudos o a un cliente del despacho).
--      NADA SALE SOLO: ni una plantilla a Meta ni un mensaje a un cliente sin que una persona pulse el botón.
--   3. Del servidor: apuntar lo que dice Meta de las plantillas (conta-crm-wa-plantillas y el aviso del webhook).
--   4. Un cliente del despacho que contesta ya no abre una ficha nueva de prospecto: su conversación es suya, y lo hablado sale en su
--      historial. Es el cambio de _conta_crm_canal_ficha, con su respaldo.
-- AÑADE una tabla, nueve funciones y dos disparadores; CAMBIA una función. No cambia ninguna fila al aplicarla. Nada en el camino del pedido.
-- Se puede pasar dos veces.
-- cambia: public._conta_crm_canal_ficha · prueba: supabase/staging/sql/20261226_wapl_plantillas_whatsapp_prueba.sql
-- Vuelta atrás: supabase/vuelta-atras/20261226T1720_lp07cd_wapl_plantillas_whatsapp.down.sql

select public._respaldar_funcion('public._conta_crm_canal_ficha(uuid,text,text,text)', '20261226T1720_lp07cd_wapl_plantillas_whatsapp');

-- ── 1 · Las plantillas ──
create table if not exists public.conta_crm_canal_wa_plantilla (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  waba_id text,
  meta_id text,
  nombre text not null check (nombre ~ '^[a-z0-9_]+$' and length(nombre) <= 512),
  idioma text not null default 'es' check (length(idioma) between 2 and 15),
  titulo text not null check (length(btrim(titulo)) between 1 and 80),
  categoria text not null default 'utilidad' check (categoria in ('utilidad', 'marketing', 'autenticacion')),
  texto text not null check (length(btrim(texto)) between 1 and 1024),
  -- Los huecos, en su orden: [{"clave": "nombre", "ejemplo": "Ana"}]. Con posicional, la clave es el número.
  huecos jsonb not null default '[]' check (jsonb_typeof(huecos) = 'array'),
  posicional boolean not null default false,
  estado text not null default 'borrador' check (estado in ('borrador', 'en_revision', 'aprobada', 'rechazada', 'pausada', 'desactivada', 'borrada')),
  motivo text,
  -- Por qué no se puede mandar desde aquí aunque esté aprobada (lleva una foto, un botón con enlace variable…).
  no_sirve text,
  creado_por uuid,
  creado_at timestamptz not null default now(),
  enviada_at timestamptz,
  estado_at timestamptz not null default now(),
  archivada_at timestamptz,
  unique (account_id, nombre, idioma)
);
create index if not exists conta_crm_canal_wa_plantilla_meta on public.conta_crm_canal_wa_plantilla (waba_id, meta_id);
comment on table public.conta_crm_canal_wa_plantilla is
  'WAPL · Las plantillas de WhatsApp del despacho, con lo que ha dicho Meta de cada una. Solo por sus funciones.';
alter table public.conta_crm_canal_wa_plantilla enable row level security;
revoke all on public.conta_crm_canal_wa_plantilla from public, anon, authenticated;
grant all on public.conta_crm_canal_wa_plantilla to service_role;

/* El número con el que escribe el despacho: el mismo que elige el envío (conta_crm_canal_wa_por_enviar). */
create or replace function public._conta_crm_wa_numero(p_cuenta uuid) returns public.conta_crm_canal_wa
language sql stable security definer set search_path = public as $$
  select w from public.conta_crm_canal_wa w where w.account_id = p_cuenta and w.estado <> 'apagado' order by w.estado = 'conectado' desc, w.creado_at limit 1
$$;
revoke all on function public._conta_crm_wa_numero(uuid) from public, anon, authenticated;

-- ── 2 · Verlas, prepararlas y archivarlas ──
create or replace function public.conta_crm_wa_plantillas(p_cuenta uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare w public.conta_crm_canal_wa;
begin
  if not public.belongs_to_account(p_cuenta) then raise exception 'Esa cuenta no es la tuya.' using errcode = '42501'; end if;
  w := public._conta_crm_wa_numero(p_cuenta);
  return jsonb_build_object(
    'puede', public.conta_crm_canal_es_admin(p_cuenta, auth.uid()),
    'conectado', w.id is not null, 'numero', w.numero_visible, 'de_prueba', coalesce(w.estado = 'prueba', false),
    'yo', (select nullif(btrim(up.display_name), '') from public.user_profiles up where up.account_id = p_cuenta and up.user_id = auth.uid() limit 1),
    'plantillas', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'nombre', p.nombre, 'idioma', p.idioma, 'titulo', p.titulo, 'categoria', p.categoria,
        'texto', p.texto, 'huecos', p.huecos, 'estado', p.estado, 'motivo', p.motivo, 'no_sirve', p.no_sirve, 'estado_at', p.estado_at,
        'archivada', p.archivada_at is not null,
        'lista', p.estado = 'aprobada' and p.no_sirve is null and p.archivada_at is null and w.id is not null and p.waba_id is not distinct from w.waba_id)
        order by lower(p.titulo), p.id)
      from public.conta_crm_canal_wa_plantilla p where p.account_id = p_cuenta and p.estado <> 'borrada'), '[]'));
end $$;
revoke all on function public.conta_crm_wa_plantillas(uuid) from public, anon;
grant execute on function public.conta_crm_wa_plantillas(uuid) to authenticated;

-- p: {"id"?, "titulo", "categoria", "texto", "ejemplos": {"nombre": "Ana"}}. Los huecos salen del texto: {{nombre}}. Guardar no manda nada a Meta.
create or replace function public.conta_crm_wa_plantilla_guardar(p_cuenta uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid := nullif(p ->> 'id', '')::uuid; v_titulo text := btrim(coalesce(p ->> 'titulo', '')); v_texto text := btrim(replace(coalesce(p ->> 'texto', ''), E'\r', ''));
  v_cat text := coalesce(p ->> 'categoria', 'utilidad'); v_claves text[]; v_huecos jsonb; v_estado text; k text; v_resto text;
begin
  if not public.belongs_to_account(p_cuenta) or not public.conta_crm_canal_es_admin(p_cuenta, auth.uid()) then
    raise exception 'Las plantillas de WhatsApp las prepara un administrador del CRM.' using errcode = '42501';
  end if;
  if length(v_titulo) not between 1 and 80 then raise exception 'Ponle un nombre a la plantilla, de hasta 80 letras.' using errcode = '22023'; end if;
  if length(v_texto) not between 1 and 1024 then raise exception 'El texto tiene que tener entre 1 y 1.024 letras.' using errcode = '22023'; end if;
  if v_cat not in ('utilidad', 'marketing') then raise exception 'La plantilla es de utilidad o de marketing.' using errcode = '22023'; end if;
  select coalesce(array_agg(c order by o), '{}') into v_claves from (
    select m.x[1] c, min(m.o) o from regexp_matches(v_texto, '\{\{([a-z_]{1,30})\}\}', 'g') with ordinality m(x, o) group by m.x[1]) h;
  v_resto := regexp_replace(v_texto, '\{\{[a-z_]{1,30}\}\}', '', 'g');
  if v_resto ~ '[{}]' then raise exception 'Hay un hueco mal escrito. Van así: {{nombre}}, en minúsculas y sin acentos ni espacios.' using errcode = '22023'; end if;
  if v_texto ~ '^\{\{' or v_texto ~ '\}\}[[:space:][:punct:]]*$' then raise exception 'Meta no admite que el mensaje empiece o acabe con un hueco. Pon alguna palabra antes o después.' using errcode = '22023'; end if;
  if v_texto ~ '\}\}[[:space:]]*\{\{' then raise exception 'Meta no admite dos huecos seguidos. Pon alguna palabra entre ellos.' using errcode = '22023'; end if;
  foreach k in array v_claves loop
    if btrim(coalesce(p -> 'ejemplos' ->> k, '')) = '' then raise exception 'Falta un ejemplo para {{%}}: Meta lo pide para revisar la plantilla.', k using errcode = '22023'; end if;
  end loop;
  select coalesce(jsonb_agg(jsonb_build_object('clave', c, 'ejemplo', left(btrim(p -> 'ejemplos' ->> c), 100)) order by o), '[]') into v_huecos from unnest(v_claves) with ordinality u(c, o);
  if v_id is null then
    v_id := gen_random_uuid();
    insert into public.conta_crm_canal_wa_plantilla (id, account_id, nombre, titulo, categoria, texto, huecos, creado_por)
    values (v_id, p_cuenta, left(coalesce(nullif(btrim(regexp_replace(lower(public.unaccent(v_titulo)), '[^a-z0-9]+', '_', 'g'), '_'), ''), 'plantilla'), 60) || '_' || left(replace(v_id::text, '-', ''), 6),
            v_titulo, v_cat, v_texto, v_huecos, auth.uid());
    return v_id;
  end if;
  select estado into v_estado from public.conta_crm_canal_wa_plantilla where id = v_id and account_id = p_cuenta for update;
  if v_estado is null then raise exception 'Esa plantilla ya no existe.' using errcode = 'P0002'; end if;
  if v_estado not in ('borrador', 'rechazada', 'pausada') then
    raise exception 'Esa plantilla ya está en Meta y no se cambia desde aquí. Haz una nueva con el texto que quieras.' using errcode = '22023';
  end if;
  update public.conta_crm_canal_wa_plantilla set titulo = v_titulo, categoria = v_cat, texto = v_texto, huecos = v_huecos, posicional = false where id = v_id;
  return v_id;
end $$;
revoke all on function public.conta_crm_wa_plantilla_guardar(uuid, jsonb) from public, anon;
grant execute on function public.conta_crm_wa_plantilla_guardar(uuid, jsonb) to authenticated;

-- Archivar la quita de la lista de aquí; en Meta sigue. Un borrador que nunca salió se borra.
create or replace function public.conta_crm_wa_plantilla_archivar(p_cuenta uuid, p_plantilla uuid, p_archivar boolean default true) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.belongs_to_account(p_cuenta) or not public.conta_crm_canal_es_admin(p_cuenta, auth.uid()) then
    raise exception 'Las plantillas de WhatsApp las prepara un administrador del CRM.' using errcode = '42501';
  end if;
  if p_archivar then
    delete from public.conta_crm_canal_wa_plantilla where id = p_plantilla and account_id = p_cuenta and estado = 'borrador' and meta_id is null;
    if found then return; end if;
  end if;
  update public.conta_crm_canal_wa_plantilla set archivada_at = case when p_archivar then now() end where id = p_plantilla and account_id = p_cuenta;
  if not found then raise exception 'Esa plantilla ya no existe.' using errcode = 'P0002'; end if;
end $$;
revoke all on function public.conta_crm_wa_plantilla_archivar(uuid, uuid, boolean) from public, anon;
grant execute on function public.conta_crm_wa_plantilla_archivar(uuid, uuid, boolean) to authenticated;

-- ── 3 · Escribir ──
-- p: a quién, {"conversacion"} o {"registro"} o {"cuenta", "party", "telefono"}; y qué, {"plantilla", "valores": {"nombre": "Ana"}} o {"texto"} (este,
-- solo dentro de las 24 horas). Devuelve {conversacion, mensaje, contacto, texto}. El mensaje queda en la cola de siempre.
create or replace function public.conta_crm_wa_escribir(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  c public.conta_crm_canal_conversacion; w public.conta_crm_canal_wa; pl public.conta_crm_canal_wa_plantilla; r record;
  v_cuenta uuid := nullif(p ->> 'cuenta', '')::uuid; v_party uuid := nullif(p ->> 'party', '')::uuid; v_registro uuid := nullif(p ->> 'registro', '')::uuid;
  v_plantilla uuid := nullif(p ->> 'plantilla', '')::uuid; v_tel text; v_nombre text; v_texto text; v_valor text; v_valores text[] := '{}'; v_claves text[] := '{}';
  h jsonb; v_id uuid;
begin
  if auth.uid() is null then raise exception 'Entra en Sumied para escribir.' using errcode = '42501'; end if;
  if public._conta_crm_cambio() = 'nada' then raise exception 'Tu rol del CRM es de solo lectura: no puedes escribir a los clientes.' using errcode = '42501'; end if;

  -- A quién.
  if nullif(p ->> 'conversacion', '') is not null then
    select * into c from public.conta_crm_canal_conversacion where id = (p ->> 'conversacion')::uuid and canal = 'whatsapp';
    if c.id is null or not public.belongs_to_account(c.account_id) then raise exception 'Esa conversación no es de tu cuenta.' using errcode = '42501'; end if;
    v_cuenta := c.account_id;
  elsif v_registro is not null then
    select g.account_id, g.titulo, g.telefono, g.party_id, g.responsable_id, g.equipo into r from public.conta_crm_registro g where g.id = v_registro and g.archivado_at is null;
    if r.account_id is null or not public.belongs_to_account(r.account_id) or not public._conta_crm_puede(r.account_id, r.responsable_id, r.equipo, true) then
      raise exception 'No puedes escribir en esa ficha.' using errcode = '42501';
    end if;
    v_cuenta := r.account_id; v_party := r.party_id; v_nombre := r.titulo;
    select * into c from public.conta_crm_canal_conversacion where account_id = v_cuenta and registro_id = v_registro and canal = 'whatsapp'
     order by greatest(coalesce(ultima_entrada_at, '-infinity'), coalesce(ultima_salida_at, '-infinity')) desc limit 1;
    v_tel := r.telefono;
  elsif v_party is not null then
    v_nombre := public._conta_crm_ficha_puedo(v_cuenta, v_party);
    v_tel := p ->> 'telefono';
  else
    raise exception 'Falta a quién se escribe.' using errcode = '22023';
  end if;
  if c.id is null then
    v_tel := regexp_replace(coalesce(public._conta_crm_tel(v_tel), ''), '\D', '', 'g');
    if length(v_tel) not between 10 and 15 then raise exception 'Falta su teléfono móvil, con el prefijo si no es de España.' using errcode = '22023'; end if;
  end if;

  -- Desde dónde.
  w := public._conta_crm_wa_numero(v_cuenta);
  if w.id is null then raise exception 'El despacho no tiene WhatsApp conectado. Se conecta en Conversaciones › Ajustes del correo.' using errcode = 'P0002'; end if;

  -- Qué.
  if v_plantilla is not null then
    select * into pl from public.conta_crm_canal_wa_plantilla where id = v_plantilla and account_id = v_cuenta;
    if pl.id is null then raise exception 'Esa plantilla no es de tu cuenta.' using errcode = 'P0002'; end if;
    if pl.estado <> 'aprobada' or pl.archivada_at is not null then raise exception 'La plantilla «%» no está aprobada por Meta: no se puede mandar.', pl.titulo using errcode = '22023'; end if;
    if pl.no_sirve is not null then raise exception 'La plantilla «%» no se puede mandar desde aquí: %', pl.titulo, pl.no_sirve using errcode = '22023'; end if;
    if pl.waba_id is distinct from w.waba_id then raise exception 'La plantilla «%» es de otro número de WhatsApp.', pl.titulo using errcode = '22023'; end if;
    v_texto := pl.texto;
    for h in select * from jsonb_array_elements(pl.huecos) loop
      -- Meta no admite saltos de línea ni espacios seguidos dentro de un hueco.
      v_valor := btrim(regexp_replace(replace(replace(coalesce(p -> 'valores' ->> (h ->> 'clave'), ''), '{', ''), '}', ''), '\s+', ' ', 'g'));
      if v_valor = '' then raise exception 'Falta rellenar «%».', replace(h ->> 'clave', '_', ' ') using errcode = '22023'; end if;
      v_claves := v_claves || (h ->> 'clave'); v_valores := v_valores || v_valor;
      v_texto := replace(v_texto, '{{' || (h ->> 'clave') || '}}', v_valor);
    end loop;
    if length(v_texto) > 1024 then raise exception 'Con lo que has escrito, el mensaje pasa de 1.024 letras, el máximo de una plantilla.' using errcode = '22023'; end if;
  else
    v_texto := btrim(coalesce(p ->> 'texto', ''));
    if v_texto = '' then raise exception 'Falta el mensaje: un texto o una plantilla.' using errcode = '22023'; end if;
    if length(v_texto) > 4096 then raise exception 'El mensaje pasa de 4.096 letras, el máximo de WhatsApp.' using errcode = '22023'; end if;
  end if;

  -- Su conversación: la que ya hay con ese número o una nueva. Se escribe sin mover el estado; lo mueve el envío.
  if c.id is null then
    insert into public.conta_crm_canal_conversacion as x (account_id, canal, contacto, nombre, registro_id, cliente_party_id, cliente_nombre, responsable, estado)
    values (v_cuenta, 'whatsapp', v_tel, v_nombre,
            coalesce(v_registro, public.conta_crm_buscar_registro_por_contacto(v_cuenta, '+' || v_tel, null)), v_party,
            case when v_party is not null then left((select pa.name from public.party pa where pa.id = v_party), 200) end, auth.uid(), 'contestada')
    on conflict (account_id, canal, contacto) do update
      set registro_id = coalesce(x.registro_id, excluded.registro_id),
          cliente_party_id = coalesce(x.cliente_party_id, excluded.cliente_party_id), cliente_nombre = coalesce(x.cliente_nombre, excluded.cliente_nombre)
    returning * into c;
  end if;
  perform 1 from public.conta_crm_canal_conversacion where id = c.id for update;
  if v_plantilla is null and (c.ultima_entrada_at is null or c.ultima_entrada_at < now() - interval '24 hours') then
    raise exception 'Han pasado más de 24 horas desde su último mensaje: WhatsApp solo deja mandar una plantilla aprobada.' using errcode = '22023';
  end if;
  -- Dos pulsaciones no son dos mensajes (y Meta cobra cada uno).
  if v_plantilla is not null and exists (select 1 from public.conta_crm_canal_mensaje m where m.conversacion_id = c.id and m.direccion = 'salida' and m.estado <> 'fallido'
       and m.plantilla ->> 'id' = v_plantilla::text and m.texto = v_texto and m.momento_at > now() - interval '2 minutes') then
    raise exception 'Ese mismo mensaje acaba de salir para este contacto. Espera un momento antes de repetirlo.' using errcode = '22023';
  end if;
  insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, tipo, texto, plantilla, estado, proximo_intento_at, creado_por, origen)
  values (v_cuenta, c.id, 'salida', case when v_plantilla is null then 'texto' else 'plantilla' end, v_texto,
          case when v_plantilla is not null then jsonb_build_object('id', pl.id, 'nombre', pl.nombre, 'idioma', pl.idioma, 'variables', to_jsonb(v_valores))
            || case when pl.posicional then '{}'::jsonb else jsonb_build_object('claves', to_jsonb(v_claves)) end end,
          'pendiente', now(), auth.uid(), 'persona')
  returning id into v_id;
  perform public._conta_crm_canal_despertar('conta-crm-wa-enviar');
  return jsonb_build_object('conversacion', c.id, 'mensaje', v_id, 'contacto', c.contacto, 'texto', v_texto);
end $$;
revoke all on function public.conta_crm_wa_escribir(jsonb) from public, anon;
grant execute on function public.conta_crm_wa_escribir(jsonb) to authenticated;
comment on function public.conta_crm_wa_escribir(jsonb) is
  'WAPL · Escribir por WhatsApp a una conversación, a una ficha o a un cliente: una plantilla aprobada, o texto libre dentro de las 24 horas. Lo pulsa una persona.';

-- ── 4 · Lo que dice Meta de las plantillas (solo el servidor) ──
-- p_filas: [{meta_id, nombre, idioma, categoria, estado, motivo, texto, huecos, posicional, no_sirve}]. p_entera: es la lista completa de esa cuenta
-- de WhatsApp, así que lo que falte ya no está en Meta.
create or replace function public.conta_crm_canal_wa_plantillas_apuntar(p_cuenta uuid, p_waba text, p_filas jsonb, p_entera boolean default false) returns integer
language plpgsql security definer set search_path = public as $$
declare v_n int;
begin
  insert into public.conta_crm_canal_wa_plantilla as t (account_id, waba_id, meta_id, nombre, idioma, titulo, categoria, texto, huecos, posicional, estado, motivo, no_sirve)
  select p_cuenta, p_waba, f ->> 'meta_id', f ->> 'nombre', f ->> 'idioma', left(initcap(left(replace(f ->> 'nombre', '_', ' '), 1)) || substr(replace(f ->> 'nombre', '_', ' '), 2), 80),
         f ->> 'categoria', f ->> 'texto', coalesce(f -> 'huecos', '[]'), coalesce((f ->> 'posicional')::boolean, false), f ->> 'estado', left(f ->> 'motivo', 500), f ->> 'no_sirve'
    from jsonb_array_elements(p_filas) f
  on conflict (account_id, nombre, idioma) do update set
    waba_id = excluded.waba_id, meta_id = excluded.meta_id, categoria = excluded.categoria,
    -- Una rechazada o pausada que se está arreglando aquí no pierde lo escrito.
    texto = case when t.estado in ('rechazada', 'pausada') and excluded.estado = t.estado then t.texto else excluded.texto end,
    huecos = case when t.estado in ('rechazada', 'pausada') and excluded.estado = t.estado then t.huecos else excluded.huecos end,
    posicional = case when t.estado in ('rechazada', 'pausada') and excluded.estado = t.estado then t.posicional else excluded.posicional end,
    motivo = excluded.motivo, no_sirve = excluded.no_sirve,
    estado_at = case when t.estado is distinct from excluded.estado then now() else t.estado_at end, estado = excluded.estado;
  get diagnostics v_n = row_count;
  if p_entera then
    update public.conta_crm_canal_wa_plantilla t set estado = 'borrada', estado_at = now()
     where t.account_id = p_cuenta and t.waba_id = p_waba and t.meta_id is not null and t.estado <> 'borrada'
       and not exists (select 1 from jsonb_array_elements(p_filas) f where f ->> 'meta_id' = t.meta_id);
    -- La que se quedó a medio mandar (se cortó antes de que Meta contestara) y no está en Meta, vuelve a ser un borrador.
    update public.conta_crm_canal_wa_plantilla t set estado = 'borrador', estado_at = now(), motivo = 'No llegó a Meta. Vuelve a mandarla a revisar.'
     where t.account_id = p_cuenta and t.estado = 'en_revision' and t.meta_id is null and t.enviada_at < now() - interval '10 minutes';
  end if;
  return v_n;
end $$;
revoke all on function public.conta_crm_canal_wa_plantillas_apuntar(uuid, text, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.conta_crm_canal_wa_plantillas_apuntar(uuid, text, jsonb, boolean) to service_role;

-- Un aviso suelto de Meta: [{waba, meta_id, estado, motivo}].
create or replace function public.conta_crm_canal_wa_plantillas_estado(p_entrada uuid, p_avisos jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare v_n int;
begin
  update public.conta_crm_canal_wa_plantilla t set estado = a ->> 'estado', motivo = left(a ->> 'motivo', 500), estado_at = now()
    from jsonb_array_elements(coalesce(p_avisos, '[]')) a where t.waba_id = a ->> 'waba' and t.meta_id = a ->> 'meta_id';
  get diagnostics v_n = row_count;
  if p_entrada is not null then
    update public.conta_crm_canal_entrada set estado = 'hecho', intentos = intentos + 1, hecho_at = now(), error = null where id = p_entrada;
  end if;
  return v_n;
end $$;
revoke all on function public.conta_crm_canal_wa_plantillas_estado(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.conta_crm_canal_wa_plantillas_estado(uuid, jsonb) to service_role;

-- ── 5 · Un cliente del despacho que contesta sigue siendo ese cliente ──
create or replace function public._conta_crm_canal_ficha(p_cuenta uuid, p_canal text, p_contacto text, p_nombre text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if to_regprocedure('public.conta_crm_buscar_registro_por_contacto(uuid,text,text)') is null then return null; end if;
  execute 'select public.conta_crm_buscar_registro_por_contacto($1, $2, $3)' into v
    using p_cuenta, case when p_canal = 'whatsapp' then p_contacto end, case when p_canal = 'correo' then p_contacto end;
  -- WAPL · Le escribimos primero desde su ficha de cliente: ya se sabe quién es, no es un prospecto nuevo.
  if v is null and p_canal = 'whatsapp' and exists (select 1 from public.conta_crm_canal_conversacion c
       where c.account_id = p_cuenta and c.canal = 'whatsapp' and c.contacto = p_contacto and c.cliente_party_id is not null) then
    return null;
  end if;
  -- Sin ficha: un Prospecto nuevo en el primer paso del primer embudo (conta_crm_crear_registro del núcleo). Si la
  -- cuenta no tiene el objeto «prospecto» (P0002), la conversación queda sin ficha y el mensaje, guardado.
  if v is null and to_regprocedure('public.conta_crm_crear_registro(uuid,text,jsonb,text)') is not null then
    begin
      execute 'select public.conta_crm_crear_registro($1, $2, $3, $4)' into v
        using p_cuenta, 'prospecto', jsonb_strip_nulls(jsonb_build_object('titulo', coalesce(nullif(btrim(p_nombre), ''), p_contacto),
          'telefono', case when p_canal = 'whatsapp' then p_contacto end, 'correo', case when p_canal = 'correo' then p_contacto end, 'origen', p_canal)), p_canal;
    exception when sqlstate 'P0002' then v := null;
    end;
  end if;
  return v;
end $$;

-- Y lo hablado sale en su historial, aunque no tenga ficha en los embudos (con ella, ya lo apunta la actividad de siempre).
create or replace function public._conta_crm_wa_t_nota_cliente() returns trigger
language plpgsql security definer set search_path = public as $$
declare c record; v_texto text;
begin
  select account_id, cliente_party_id, registro_id, canal, contacto into c from public.conta_crm_canal_conversacion where id = new.conversacion_id;
  if c.canal is distinct from 'whatsapp' or c.cliente_party_id is null or c.registro_id is not null then return null; end if;
  v_texto := coalesce(nullif(btrim(new.texto), ''), '(sin texto)');
  insert into public.conta_crm_cliente_nota (account_id, party_id, tipo, texto, autor_id)
  values (c.account_id, c.cliente_party_id, 'sistema',
          case when new.direccion = 'entrada' then 'WhatsApp recibido del +' else 'WhatsApp enviado al +' end || c.contacto || ': ' || v_texto,
          case when new.direccion = 'salida' then new.creado_por end);
  return null;
end $$;
revoke all on function public._conta_crm_wa_t_nota_cliente() from public, anon, authenticated;
drop trigger if exists conta_crm_canal_mensaje_wapl_enviado on public.conta_crm_canal_mensaje;
create trigger conta_crm_canal_mensaje_wapl_enviado after update of estado on public.conta_crm_canal_mensaje
  for each row when (new.direccion = 'salida' and old.enviado_at is null and new.enviado_at is not null and new.estado = 'enviado')
  execute function public._conta_crm_wa_t_nota_cliente();
drop trigger if exists conta_crm_canal_mensaje_wapl_recibido on public.conta_crm_canal_mensaje;
create trigger conta_crm_canal_mensaje_wapl_recibido after insert on public.conta_crm_canal_mensaje
  for each row when (new.direccion = 'entrada' and new.origen = 'whatsapp')
  execute function public._conta_crm_wa_t_nota_cliente();
