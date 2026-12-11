-- cambia: public.conta_crm_canal_buzon_conectado · prueba: supabase/staging/sql/20261211_cw4_crm_correo_compartido_prueba.sql
-- cambia: public.conta_crm_canal_correo_apuntar · prueba: supabase/staging/sql/20261211_cw4_crm_correo_compartido_prueba.sql
-- cambia: public._conta_crm_mandar_correo · prueba: supabase/staging/sql/20261211_cw4_crm_correo_compartido_prueba.sql
-- cambia: public.conta_crm_canal_correo_por_enviar · prueba: supabase/staging/sql/20261211_cw4_crm_correo_compartido_prueba.sql
--
-- CW4 · CRM · El correo, configurable por despacho. Cada despacho trabaja a su manera (Julio, 11/12: «QBO es un
-- cliente; mañana viene otro con correos individuales»), y el mismo código sirve a todos:
--
--   · Buzones PERSONALES (los de la CW2): cada persona conecta el suyo. No cambian.
--   · Buzones COMPARTIDOS (nuevo): un administrador del CRM conecta uno común de la cuenta (p. ej. el buzón único al
--     que llegan todas las direcciones del despacho con sus etiquetas). Puede haber varios.
--   · REGLAS por dirección (nuevo, conta_crm_canal_correo_regla): «lo que llega a altas@ es de Ana». La dirección a
--     la que escribió el contacto decide el responsable de la conversación (y de la ficha nueva), y la respuesta sale
--     desde esa misma dirección (Gmail la respeta si está en «Enviar como» de ese buzón; si no, sale con la principal).
--   · DESCONOCIDOS (nuevo, por buzón): lo que escribe alguien sin ficha se ignora (como hasta ahora) o crea un
--     prospecto. Lo masivo (boletines, avisos automáticos, promociones) nunca crea nada: lo marca la función de Gmail.
--
-- Destruye/mueve (pide «autorizo»): quita el «uno por persona» de conta_crm_canal_buzon (unique (account_id, user_id))
-- y lo cambia por un índice único solo para los personales, para que un administrador pueda tener el suyo y además
-- conectar uno compartido. Lo demás añade (columnas que admiten nulos, una tabla, funciones) o cambia en caliente con
-- la misma firma (las cuatro de la cabecera, con su respaldo).

-- 1 · Buzón personal o compartido, y qué hacer con los desconocidos.
alter table public.conta_crm_canal_buzon add column if not exists compartido boolean default false;
alter table public.conta_crm_canal_buzon add column if not exists desconocidos text default 'ignorar';
alter table public.conta_crm_canal_buzon drop constraint if exists conta_crm_canal_buzon_desconocidos_check;
alter table public.conta_crm_canal_buzon add constraint conta_crm_canal_buzon_desconocidos_check
  check (desconocidos is null or desconocidos in ('ignorar', 'prospecto'));
alter table public.conta_crm_canal_buzon drop constraint if exists conta_crm_canal_buzon_account_id_user_id_key;
create unique index if not exists conta_crm_canal_buzon_personal on public.conta_crm_canal_buzon (account_id, user_id)
  where compartido is not true;
create unique index if not exists conta_crm_canal_buzon_compartido on public.conta_crm_canal_buzon (account_id, correo)
  where compartido is true and correo is not null;
grant select (compartido, desconocidos) on public.conta_crm_canal_buzon to authenticated;
comment on table public.conta_crm_canal_buzon is
  'CW2/CW4 · Los Gmail conectados al CRM (leer y enviar): uno personal por persona y los compartidos de la cuenta. El permiso, en el Vault (crm_correo:<id>:renovacion).';

-- La dirección del despacho por la que pasó cada correo (a la que escribió el contacto, o desde la que se le escribe).
alter table public.conta_crm_canal_mensaje add column if not exists nuestra text;

-- 2 · Las reglas por dirección de un buzón.
create table if not exists public.conta_crm_canal_correo_regla (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  buzon_id uuid not null references public.conta_crm_canal_buzon(id) on delete cascade,
  direccion text not null check (direccion ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and direccion = lower(direccion)),
  responsable_id uuid references auth.users(id) on delete set null,
  creado_at timestamptz not null default now(),
  unique (buzon_id, direccion)
);
comment on table public.conta_crm_canal_correo_regla is
  'CW4 · Reglas de un buzón del CRM: lo que llega a esta dirección es de esta persona, y se le contesta desde ella.';
alter table public.conta_crm_canal_correo_regla enable row level security;
revoke all on public.conta_crm_canal_correo_regla from anon, authenticated;
grant select on public.conta_crm_canal_correo_regla to authenticated;
grant all on public.conta_crm_canal_correo_regla to service_role;
drop policy if exists conta_crm_canal_correo_regla_leer on public.conta_crm_canal_correo_regla;
create policy conta_crm_canal_correo_regla_leer on public.conta_crm_canal_correo_regla for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));

-- 3 · ¿Es administrador del CRM de esa cuenta? (su papel en conta_crm_rol; sin papel, admin de la cuenta). Para el
-- servidor, con la persona explícita (la función de Gmail); las de abajo la llaman con auth.uid().
create or replace function public.conta_crm_canal_es_admin(p_cuenta uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select p_user is not null and (
    exists (select 1 from public.platform_admins pa where pa.user_id = p_user and pa.active)
    or exists (select 1 from public.conta_crm_rol r where r.account_id = p_cuenta and r.user_id = p_user and r.rol = 'administrador')
    or (not exists (select 1 from public.conta_crm_rol r where r.account_id = p_cuenta and r.user_id = p_user)
        and exists (select 1 from public.user_profiles up where up.account_id = p_cuenta and up.user_id = p_user
                     and up.role = 'admin' and up.active)))
$$;
revoke all on function public.conta_crm_canal_es_admin(uuid, uuid) from public, anon, authenticated;
grant execute on function public.conta_crm_canal_es_admin(uuid, uuid) to service_role;

-- ¿Puede quien llama tocar este buzón? El personal, su dueño; el compartido, un administrador del CRM.
create or replace function public._conta_crm_canal_puede_buzon(b public.conta_crm_canal_buzon)
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and public.belongs_to_account(b.account_id)
     and case when b.compartido is true then public.conta_crm_canal_es_admin(b.account_id, auth.uid()) else b.user_id = auth.uid() end
$$;
revoke all on function public._conta_crm_canal_puede_buzon(public.conta_crm_canal_buzon) from public, anon, authenticated;

-- 4 · Ajustar un buzón: qué hacer con los desconocidos.
create or replace function public.conta_crm_canal_buzon_ajustar(p_buzon uuid, p_desconocidos text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare b public.conta_crm_canal_buzon;
begin
  select * into b from public.conta_crm_canal_buzon where id = p_buzon;
  if b.id is null or not public._conta_crm_canal_puede_buzon(b) then
    raise exception 'Ese buzón no es tuyo (los compartidos los ajusta un administrador del CRM).' using errcode = '42501';
  end if;
  if p_desconocidos not in ('ignorar', 'prospecto') then
    raise exception 'Con los desconocidos: «ignorar» o «prospecto».' using errcode = '22023';
  end if;
  update public.conta_crm_canal_buzon set desconocidos = p_desconocidos where id = p_buzon;
  return jsonb_build_object('ok', true, 'texto', case when p_desconocidos = 'prospecto'
    then 'Hecho: lo que escriba a ' || coalesce(b.correo, 'este buzón') || ' alguien sin ficha creará un prospecto (lo masivo, no).'
    else 'Hecho: lo que escriba a ' || coalesce(b.correo, 'este buzón') || ' alguien sin ficha se ignora.' end);
end $$;

-- 5 · Guardar y quitar reglas. La persona se nombra por su correo de Sumied (tiene que ser de la cuenta).
create or replace function public.conta_crm_canal_regla_guardar(p_buzon uuid, p_direccion text, p_persona text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare b public.conta_crm_canal_buzon; v_dir text := lower(btrim(coalesce(p_direccion, ''))); v_user uuid;
begin
  select * into b from public.conta_crm_canal_buzon where id = p_buzon;
  if b.id is null or not public._conta_crm_canal_puede_buzon(b) then
    raise exception 'Ese buzón no es tuyo (las reglas de los compartidos las pone un administrador del CRM).' using errcode = '42501';
  end if;
  if v_dir !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Esa dirección no es un correo: %.', p_direccion using errcode = '22023'; end if;
  if nullif(btrim(coalesce(p_persona, '')), '') is not null then
    select u.id into v_user from auth.users u
      join public.user_profiles up on up.user_id = u.id and up.account_id = b.account_id and up.active
     where lower(u.email) = lower(btrim(p_persona)) limit 1;
    if v_user is null then
      raise exception 'No hay nadie en Sumied con el correo % en esta cuenta.', btrim(p_persona) using errcode = 'P0002';
    end if;
  end if;
  insert into public.conta_crm_canal_correo_regla (account_id, buzon_id, direccion, responsable_id)
  values (b.account_id, b.id, v_dir, v_user)
  on conflict (buzon_id, direccion) do update set responsable_id = excluded.responsable_id;
  return jsonb_build_object('ok', true, 'texto', 'Hecho: lo que llegue a ' || v_dir ||
    case when v_user is null then ' entra sin responsable' else ' es de ' || btrim(p_persona) end || ', y se contesta desde ' || v_dir || '.');
end $$;

create or replace function public.conta_crm_canal_regla_borrar(p_regla uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare b public.conta_crm_canal_buzon; v_dir text; v_bz uuid;
begin
  select r.buzon_id, r.direccion into v_bz, v_dir from public.conta_crm_canal_correo_regla r where r.id = p_regla;
  select * into b from public.conta_crm_canal_buzon where id = v_bz;
  if b.id is null or not public._conta_crm_canal_puede_buzon(b) then raise exception 'Esa regla no es tuya.' using errcode = '42501'; end if;
  delete from public.conta_crm_canal_correo_regla where id = p_regla;
  return jsonb_build_object('ok', true, 'texto', 'Quitada la regla de ' || v_dir || '.');
end $$;
-- Las reglas de la cuenta con el correo de Sumied de cada responsable (para la pantalla).
create or replace function public.conta_crm_canal_reglas(p_cuenta uuid)
returns table (id uuid, buzon_id uuid, direccion text, responsable_id uuid, persona text)
language sql stable security definer set search_path = public as $$
  select r.id, r.buzon_id, r.direccion, r.responsable_id, u.email::text
    from public.conta_crm_canal_correo_regla r left join auth.users u on u.id = r.responsable_id
   where r.account_id = p_cuenta and (auth.uid() is null or public.belongs_to_account(p_cuenta))
   order by r.direccion
$$;
revoke all on function public.conta_crm_canal_reglas(uuid) from public, anon;
grant execute on function public.conta_crm_canal_reglas(uuid) to authenticated, service_role;

revoke all on function public.conta_crm_canal_buzon_ajustar(uuid, text), public.conta_crm_canal_regla_guardar(uuid, text, text),
  public.conta_crm_canal_regla_borrar(uuid) from public, anon;
grant execute on function public.conta_crm_canal_buzon_ajustar(uuid, text), public.conta_crm_canal_regla_guardar(uuid, text, text),
  public.conta_crm_canal_regla_borrar(uuid) to authenticated, service_role;

-- La de antes, al respaldo (la vuelta atrás la restaura de ahí).
select public._respaldar_funcion('public.conta_crm_canal_buzon_conectado(uuid,text,text)', '20261211T1015_cw4_crm_correo_compartido');

-- 6 · Al conectar: si es un compartido y la cuenta ya tenía ese mismo buzón, se queda el de antes (con sus reglas y
-- sus correos) y el recién creado se quita. Devuelve igual (void): la función de Gmail no cambia por esto.
create or replace function public.conta_crm_canal_buzon_conectado(p_buzon uuid, p_correo text, p_renovacion text)
returns void language plpgsql security definer set search_path = public, vault as $$
declare
  v_correo text := lower(btrim(coalesce(p_correo, ''))); v_buzon uuid := p_buzon; v_otro uuid; v_nombre text; v_id uuid;
  b public.conta_crm_canal_buzon;
begin
  if nullif(btrim(coalesce(p_renovacion, '')), '') is null then raise exception 'Falta el permiso de Google.' using errcode = '22023'; end if;
  select * into b from public.conta_crm_canal_buzon where id = p_buzon;
  if b.compartido is true then
    select id into v_otro from public.conta_crm_canal_buzon
     where account_id = b.account_id and compartido is true and correo = v_correo and id <> p_buzon;
    if v_otro is not null then
      delete from vault.secrets where name = 'crm_correo:' || p_buzon::text || ':renovacion';
      delete from public.conta_crm_canal_buzon where id = p_buzon;
      v_buzon := v_otro;
    end if;
  end if;
  v_nombre := 'crm_correo:' || v_buzon::text || ':renovacion';
  select id into v_id from vault.secrets where name = v_nombre;
  if v_id is null then perform vault.create_secret(p_renovacion, v_nombre, 'CW2 · Gmail conectado al CRM');
  else perform vault.update_secret(v_id, p_renovacion, v_nombre, 'CW2 · Gmail conectado al CRM'); end if;
  update public.conta_crm_canal_buzon
     set estado = 'conectada', correo = v_correo, motivo = null, estado_oauth_huella = null, estado_oauth_at = null,
         history_id = case when v_correo is distinct from correo then null else history_id end,
         sincro_error = null, conectado_at = now()
   where id = v_buzon;
end $$;

-- La de antes, al respaldo.
select public._respaldar_funcion('public.conta_crm_canal_correo_apuntar(uuid,jsonb)', '20261211T1015_cw4_crm_correo_compartido');

-- 7 · Apuntar lo leído de un buzón (lo llama conta-crm-correo-gmail).
--   p_mensajes: [{id, gmail_id, hilo, direccion, de, nombre, para[], nuestras[], masivo, asunto, texto, ts, contactos[], referencias}]
--   · nuestras: las direcciones del despacho por las que pasó (a las que escribió el contacto, o desde la que salió).
--     La primera con regla en este buzón decide el responsable y desde dónde se contesta.
--   · Sin ficha: si el buzón dice «prospecto» y no es masivo ni salida, se crea el prospecto; si no, se ignora.
-- Devuelve { apuntados, repetidos, sin_ficha, prospectos }.
create or replace function public.conta_crm_canal_correo_apuntar(p_buzon uuid, p_mensajes jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  b record; m jsonb; c text; v_registro uuid; v_contacto text; v_conv record; v_id uuid; v_ts timestamptz; v_salida boolean;
  v_nuestra text; v_resp uuid; v_regla boolean;
  v_ap int := 0; v_rep int := 0; v_sin int := 0; v_pros int := 0;
begin
  select * into b from public.conta_crm_canal_buzon where id = p_buzon;
  if b.id is null or b.estado <> 'conectada' then return jsonb_build_object('apuntados', 0, 'repetidos', 0, 'sin_ficha', 0, 'prospectos', 0); end if;
  for m in select * from jsonb_array_elements(coalesce(p_mensajes, '[]'::jsonb)) loop
    v_registro := null; v_contacto := null; v_nuestra := null; v_resp := null; v_regla := false;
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
    -- Alguien sin ficha: un prospecto nuevo, si el buzón lo pide y no es masivo.
    if v_registro is null and not v_salida and b.desconocidos = 'prospecto' and not coalesce((m->>'masivo')::boolean, false) then
      v_contacto := lower(btrim(coalesce(m->'contactos'->>0, '')));
      if v_contacto ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
        begin
          v_registro := public.conta_crm_crear_registro(b.account_id, 'prospecto',
            jsonb_strip_nulls(jsonb_build_object('titulo', left(coalesce(nullif(btrim(m->>'nombre'), ''), v_contacto), 200),
                                                 'correo', v_contacto, 'origen', 'correo', 'responsable_id', v_resp)), 'correo');
          v_pros := v_pros + 1;
        exception when others then
          raise log 'CW4 · no se ha podido crear el prospecto de un correo (cuenta %): %', b.account_id, sqlerrm;
          v_registro := null;
        end;
      end if;
    end if;
    if v_registro is null then v_sin := v_sin + 1; continue; end if;
    v_ts := coalesce((m->>'ts')::timestamptz, now());
    insert into public.conta_crm_canal_conversacion as cv (account_id, canal, contacto, nombre, registro_id, responsable, estado)
    values (b.account_id, 'correo', v_contacto, case when not v_salida then left(nullif(btrim(m->>'nombre'), ''), 200) end, v_registro, v_resp,
            case when v_salida then 'contestada' else 'sin_contestar' end)
    on conflict (account_id, canal, contacto) do update
      set registro_id = coalesce(cv.registro_id, excluded.registro_id), responsable = coalesce(cv.responsable, excluded.responsable),
          nombre = coalesce(cv.nombre, excluded.nombre)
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
    perform public._conta_crm_canal_actividad(b.account_id, v_registro, case when v_salida then 'correo_salida' else 'correo_entrada' end,
      jsonb_build_object('conversacion', v_conv.id, 'mensaje', v_id, 'asunto', left(m->>'asunto', 500), 'texto', left(m->>'texto', 500),
                         'de', m->>'de', 'buzon', b.correo, 'direccion', v_nuestra), 'correo');
  end loop;
  return jsonb_build_object('apuntados', v_ap, 'repetidos', v_rep, 'sin_ficha', v_sin, 'prospectos', v_pros);
end $$;

-- La de antes, al respaldo.
select public._respaldar_funcion('public._conta_crm_mandar_correo(uuid,text,text)', '20261211T1015_cw4_crm_correo_compartido');

-- 8 · Mandar un correo a una ficha. Desde qué buzón y qué dirección:
--   1. Si lo último de la conversación pasó por un buzón compartido conectado, por él y desde la misma dirección.
--   2. Si no, el personal de quien escribe (o, si lo manda una automatización, el del responsable).
--   3. Si no, un compartido de la cuenta, desde la dirección de la regla del responsable (o la del buzón).
create or replace function public._conta_crm_mandar_correo(p_registro uuid, p_asunto text, p_texto text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_servidor boolean := coalesce(auth.role(), '') = 'service_role';
  r record; v_correo text; v_conv record; v_buzon public.conta_crm_canal_buzon; v_ultimo record; v_id uuid; v_quien uuid; v_desde text;
begin
  if nullif(btrim(coalesce(p_texto, '')), '') is null then raise exception 'Falta el texto del correo.' using errcode = '22023'; end if;
  select g.id, g.account_id, g.responsable_id, g.correo into r from public.conta_crm_registro g where g.id = p_registro;
  if r.id is null then raise exception 'Esa ficha no existe.' using errcode = 'P0002'; end if;
  if not (v_servidor or public.belongs_to_account(r.account_id)) then raise exception 'Esa ficha no es de tu cuenta.' using errcode = '42501'; end if;
  select * into v_conv from public.conta_crm_canal_conversacion
   where registro_id = p_registro and canal = 'correo'
   order by greatest(coalesce(ultima_entrada_at, '-infinity'), coalesce(ultima_salida_at, '-infinity')) desc limit 1;
  v_correo := coalesce(v_conv.contacto, lower(btrim(r.correo)));
  if v_correo is null or v_correo !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Esa ficha no tiene correo: no sabemos a quién escribir.' using errcode = 'P0002';
  end if;
  -- Lo último que se habló, para seguir en su hilo y por el mismo sitio.
  select m.proveedor_id, m.asunto, m.referencias, m.hilo, m.buzon_id, m.nuestra into v_ultimo from public.conta_crm_canal_mensaje m
   where m.conversacion_id = v_conv.id and m.buzon_id is not null order by m.momento_at desc limit 1;
  v_quien := case when v_servidor then coalesce(v_conv.responsable, r.responsable_id) else auth.uid() end;
  -- 1 · El compartido por el que vino.
  select * into v_buzon from public.conta_crm_canal_buzon bz
   where bz.id = v_ultimo.buzon_id and bz.estado = 'conectada' and bz.compartido is true;
  if v_buzon.id is not null then
    v_desde := coalesce(v_ultimo.nuestra, v_buzon.correo);
  else
    -- 2 · El personal.
    select * into v_buzon from public.conta_crm_canal_buzon bz
     where bz.account_id = r.account_id and bz.estado = 'conectada' and bz.compartido is not true and bz.user_id = v_quien;
    if v_buzon.id is null then
      -- 3 · Un compartido de la cuenta: el que tenga regla para esa persona, si no el primero que se conectó.
      select bz.* into v_buzon from public.conta_crm_canal_buzon bz
       where bz.account_id = r.account_id and bz.estado = 'conectada' and bz.compartido is true
       order by exists (select 1 from public.conta_crm_canal_correo_regla rg where rg.buzon_id = bz.id and rg.responsable_id = v_quien) desc,
                bz.conectado_at
       limit 1;
      if v_buzon.id is not null then
        select rg.direccion into v_desde from public.conta_crm_canal_correo_regla rg
         where rg.buzon_id = v_buzon.id and rg.responsable_id = v_quien order by rg.creado_at limit 1;
      end if;
    end if;
    v_desde := coalesce(v_desde, v_buzon.correo);
  end if;
  if v_buzon.id is null then
    raise exception '%', case when v_servidor then 'Ni el responsable de esta ficha ni la cuenta tienen un correo conectado al CRM.'
                              else 'Conecta primero tu correo al CRM (o que un administrador conecte el buzón del despacho).' end
      using errcode = 'P0002';
  end if;
  if v_conv.id is null then
    insert into public.conta_crm_canal_conversacion as cv (account_id, canal, contacto, registro_id, responsable, estado)
    values (r.account_id, 'correo', v_correo, p_registro, coalesce(v_quien, case when v_buzon.compartido is not true then v_buzon.user_id end), 'contestada')
    on conflict (account_id, canal, contacto) do update set registro_id = coalesce(cv.registro_id, excluded.registro_id)
    returning * into v_conv;
  end if;
  insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, tipo, texto, asunto, buzon_id, hilo, en_respuesta_a,
                                             referencias, nuestra, estado, proximo_intento_at, creado_por, origen)
  values (r.account_id, v_conv.id, 'salida', 'correo', btrim(p_texto),
          left(coalesce(nullif(btrim(coalesce(p_asunto, '')), ''),
                        case when v_ultimo.asunto is null then null
                             when v_ultimo.asunto ~* '^(re|rv|fw|fwd):' then v_ultimo.asunto else 'Re: ' || v_ultimo.asunto end,
                        '(sin asunto)'), 500),
          v_buzon.id, case when v_ultimo.buzon_id = v_buzon.id then v_ultimo.hilo end,
          case when nullif(btrim(coalesce(p_asunto, '')), '') is null then v_ultimo.proveedor_id end,
          case when nullif(btrim(coalesce(p_asunto, '')), '') is null then v_ultimo.referencias end,
          v_desde, 'pendiente', now(), auth.uid(), case when v_servidor then 'automatizacion' else 'persona' end)
  returning id into v_id;
  perform public._conta_crm_canal_despertar('conta-crm-correo-gmail');
  return v_id;
end $$;
revoke all on function public._conta_crm_mandar_correo(uuid, text, text) from public, anon, authenticated;

-- La de antes, al respaldo.
select public._respaldar_funcion('public.conta_crm_canal_correo_por_enviar(int)', '20261211T1015_cw4_crm_correo_compartido');

-- 9 · La cola del correo: «desde» es la dirección del mensaje (la de la regla), o la del buzón.
create or replace function public.conta_crm_canal_correo_por_enviar(p_limite int default 20)
returns table (mensaje_id uuid, cuenta uuid, buzon_id uuid, desde text, para text, asunto text, texto text, hilo text,
               en_respuesta_a text, referencias text, intentos int)
language plpgsql security definer set search_path = public as $$
begin
  return query
  with cogidos as (
    select m.id from public.conta_crm_canal_mensaje m
      join public.conta_crm_canal_conversacion c0 on c0.id = m.conversacion_id and c0.canal = 'correo'
     where m.direccion = 'salida' and m.estado in ('pendiente', 'enviando') and coalesce(m.proximo_intento_at, m.momento_at) <= now()
     order by m.momento_at
     for update of m skip locked
     limit greatest(1, least(p_limite, 100))
  ), marcados as (
    update public.conta_crm_canal_mensaje m set estado = 'enviando', proximo_intento_at = now() + interval '5 minutes'
      from cogidos where m.id = cogidos.id
    returning m.id, m.account_id, m.conversacion_id, m.buzon_id, m.asunto, m.texto, m.hilo, m.en_respuesta_a, m.referencias, m.intentos, m.nuestra
  )
  select mk.id, mk.account_id, mk.buzon_id, case when bz.id is not null then coalesce(mk.nuestra, bz.correo) end, c.contacto, mk.asunto, mk.texto,
         mk.hilo, mk.en_respuesta_a, mk.referencias, mk.intentos
    from marcados mk
    join public.conta_crm_canal_conversacion c on c.id = mk.conversacion_id
    left join public.conta_crm_canal_buzon bz on bz.id = mk.buzon_id and bz.estado = 'conectada';
end $$;
