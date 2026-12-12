-- cambia: public.conta_crm_canal_mensaje · prueba: supabase/staging/sql/20261212_cw8_crm_wa_inteligente_prueba.sql
-- cambia: public.conta_crm_canal_conversacion · prueba: supabase/staging/sql/20261212_cw8_crm_wa_inteligente_prueba.sql
--
-- CW8 · CRM · El «número inteligente» de WhatsApp de cada despacho. Sigue a la CW1 y la CW7: mismo canal, mismos
-- mensajes. Todo configurable por despacho (QBO es un cliente más); un despacho sin ajustes sigue como hasta hoy.
--
--   · Un número por despacho. Escribe cualquiera con permiso, y el cliente ve quién le contesta: «*Ana*: Hola…»
--     (la firma se puede apagar). Quien solo tiene permiso de leer en las colas no puede escribir.
--   · Colas con sus personas (Rentas, Laboral…), y reparto dentro de la cola: por turnos o a quien tenga menos
--     conversaciones abiertas.
--   · Reglas de entrada, en el orden que pone el despacho, para la conversación que aún no tiene responsable:
--     cliente conocido → su responsable; palabras del mensaje → una cola; fuera de horario → respuesta automática
--     (y, si se dice, una cola); siempre → una cola. Menú inicial opcional («1 Renta, 2 Laboral…»), que se contesta
--     con el número y lo recoge la regla de palabras con ese número.
--   · En cada conversación queda por qué se asignó («Regla 2: dice "renta"»), y se puede pasar a otra cola o persona
--     con una nota interna.
--   · Aviso a la persona si nadie contesta en X minutos (en horario) y al encargado de la cola a los Y minutos.
--
-- Qué cambia en lo que ya existe: dos disparadores nuevos en conta_crm_canal_mensaje (la firma y el permiso antes de
-- guardar lo que sale; el reparto después de guardar lo que entra) y uno en conta_crm_canal_conversacion (una
-- respuesta automática no da la conversación por contestada). Los tres no hacen nada si el despacho no tiene ajustes
-- del número inteligente. Nada en el camino del pedido.

-- 1 · Los ajustes del número inteligente de cada despacho.
create table if not exists public.conta_crm_canal_wa_ajuste (
  account_id uuid primary key references public.accounts(id) on delete cascade,
  encendido boolean not null default false,
  firma boolean not null default true,
  horario jsonb not null default '{"dias": [1, 2, 3, 4, 5], "desde": "09:00", "hasta": "19:00", "zona": "Europe/Madrid"}'::jsonb
    check (jsonb_typeof(horario) = 'object'),
  fuera_horario_texto text check (fuera_horario_texto is null or length(fuera_horario_texto) between 1 and 1000),
  menu_texto text check (menu_texto is null or length(menu_texto) between 1 and 1000),
  aviso_persona_min int check (aviso_persona_min is null or aviso_persona_min between 5 and 1440),
  aviso_encargado_min int check (aviso_encargado_min is null or aviso_encargado_min between 5 and 2880),
  cambiado_por uuid,
  cambiado_at timestamptz not null default now()
);
comment on table public.conta_crm_canal_wa_ajuste is
  'CW8 · El número inteligente de WhatsApp de cada despacho: encendido (reglas y reparto), firma con el nombre, horario, respuesta fuera de horario, menú inicial y avisos sin respuesta.';

-- 2 · Las colas y sus personas.
create table if not exists public.conta_crm_canal_cola (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  nombre text not null check (length(btrim(nombre)) between 1 and 60),
  reparto text not null default 'turnos' check (reparto in ('turnos', 'menos_carga')),
  encargado uuid,
  ultimo_asignado uuid,
  orden int not null default 0,
  creado_at timestamptz not null default now(),
  unique (account_id, nombre)
);
comment on table public.conta_crm_canal_cola is
  'CW8 · Las colas del WhatsApp de cada despacho (Rentas, Laboral…): reparto por turnos o a quien tenga menos conversaciones abiertas, y su encargado (recibe el aviso de lo que nadie contesta).';

create table if not exists public.conta_crm_canal_cola_persona (
  cola_id uuid not null references public.conta_crm_canal_cola(id) on delete cascade,
  user_id uuid not null,
  account_id uuid not null references public.accounts(id) on delete cascade,
  puede text not null default 'escribir' check (puede in ('escribir', 'leer')),
  primary key (cola_id, user_id)
);
comment on table public.conta_crm_canal_cola_persona is
  'CW8 · Quién está en cada cola: «escribir» (recibe conversaciones y contesta) o «leer» (solo mira).';

create table if not exists public.conta_crm_canal_wa_regla (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  orden int not null,
  tipo text not null check (tipo in ('cliente_conocido', 'palabras', 'fuera_horario', 'siempre')),
  palabras text[] not null default '{}'::text[],
  cola_id uuid references public.conta_crm_canal_cola(id) on delete cascade,
  creado_at timestamptz not null default now()
);
create index if not exists conta_crm_canal_wa_regla_cuenta on public.conta_crm_canal_wa_regla (account_id, orden);
comment on table public.conta_crm_canal_wa_regla is
  'CW8 · Las reglas de entrada del WhatsApp de cada despacho, en orden: cliente conocido, palabras, fuera de horario y siempre.';

do $$
declare t text;
begin
  foreach t in array array['conta_crm_canal_wa_ajuste', 'conta_crm_canal_cola', 'conta_crm_canal_cola_persona', 'conta_crm_canal_wa_regla'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('drop policy if exists %I on public.%I', t || '_leer', t);
    execute format('create policy %I on public.%I for select to authenticated using (account_id = any ((select public.current_user_account_ids())::uuid[]))', t || '_leer', t);
  end loop;
end $$;

-- 3 · Lo que la conversación sabe de su reparto.
alter table public.conta_crm_canal_conversacion add column if not exists cola_id uuid references public.conta_crm_canal_cola(id) on delete set null;
alter table public.conta_crm_canal_conversacion add column if not exists asignado_motivo text;
alter table public.conta_crm_canal_conversacion add column if not exists asignado_at timestamptz;
alter table public.conta_crm_canal_conversacion add column if not exists menu_at timestamptz;
alter table public.conta_crm_canal_conversacion add column if not exists fuera_horario_at timestamptz;
alter table public.conta_crm_canal_conversacion add column if not exists aviso_persona_at timestamptz;
alter table public.conta_crm_canal_conversacion add column if not exists escalada_at timestamptz;
comment on column public.conta_crm_canal_conversacion.asignado_motivo is
  'CW8 · Por qué tiene este responsable, en palabras («Regla 2: dice "renta"», «Pasada por Ana»).';

-- 4 · Piezas.
-- ¿Está este momento dentro del horario del despacho? {"dias": [1..7 lunes=1], "desde": "09:00", "hasta": "19:00", "zona": "Europe/Madrid"}
create or replace function public._conta_crm_canal_wa_en_horario(p_horario jsonb, p_ts timestamptz default now())
returns boolean language plpgsql stable set search_path = public as $$
declare v_local timestamp; v_dias int[];
begin
  if p_horario is null then return true; end if;
  v_local := p_ts at time zone coalesce(nullif(p_horario->>'zona', ''), 'Europe/Madrid');
  select coalesce(array_agg(x::int), '{1,2,3,4,5}') into v_dias from jsonb_array_elements_text(coalesce(p_horario->'dias', '[1,2,3,4,5]'::jsonb)) x;
  return extract(isodow from v_local)::int = any (v_dias)
     and v_local::time >= coalesce(nullif(p_horario->>'desde', ''), '09:00')::time
     and v_local::time < coalesce(nullif(p_horario->>'hasta', ''), '19:00')::time;
exception when others then return true;
end $$;

-- El nombre corto con el que firma una persona (su nombre en Sumied; sin nombre, lo de antes de la @).
create or replace function public._conta_crm_canal_firma_de(p_cuenta uuid, p_user uuid)
returns text language sql stable security definer set search_path = public as $$
  select coalesce((select coalesce(nullif(btrim(p.display_name), ''), split_part(u.email::text, '@', 1))
                     from public.user_profiles p join auth.users u on u.id = p.user_id
                    where p.account_id = p_cuenta and p.user_id = p_user limit 1), 'Despacho')
$$;

-- ¿Normaliza un texto para buscar palabras? minúsculas y sin tildes.
create or replace function public._conta_crm_canal_plano(p text)
returns text language sql immutable as $$
  select translate(lower(coalesce(p, '')), 'áàäâéèëêíìïîóòöôúùüûñç', 'aaaaeeeeiiiioooouuuunc')
$$;

-- Elegir persona en una cola (con la cola bloqueada para que dos mensajes a la vez no cojan al mismo por turnos).
create or replace function public._conta_crm_canal_cola_elegir(p_cola uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare c record; v uuid;
begin
  select * into c from public.conta_crm_canal_cola where id = p_cola for update;
  if c.id is null then return null; end if;
  if c.reparto = 'menos_carga' then
    select cp.user_id into v
      from public.conta_crm_canal_cola_persona cp
      join public.user_profiles up on up.account_id = c.account_id and up.user_id = cp.user_id and up.active
     where cp.cola_id = c.id and cp.puede = 'escribir'
     order by (select count(*) from public.conta_crm_canal_conversacion cv
                where cv.account_id = c.account_id and cv.canal = 'whatsapp' and cv.responsable = cp.user_id and cv.estado <> 'cerrada'),
              cp.user_id
     limit 1;
  else
    select cp.user_id into v
      from public.conta_crm_canal_cola_persona cp
      join public.user_profiles up on up.account_id = c.account_id and up.user_id = cp.user_id and up.active
     where cp.cola_id = c.id and cp.puede = 'escribir'
     order by (c.ultimo_asignado is not null and cp.user_id > c.ultimo_asignado) desc, cp.user_id
     limit 1;
  end if;
  if v is not null then update public.conta_crm_canal_cola set ultimo_asignado = v where id = c.id; end if;
  return v;
end $$;

-- Mandar una respuesta automática (dentro de las 24 h que abre el cliente al escribir).
create or replace function public._conta_crm_canal_wa_auto(p_cuenta uuid, p_conversacion uuid, p_texto text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if nullif(btrim(coalesce(p_texto, '')), '') is null then return; end if;
  insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, tipo, texto, estado, proximo_intento_at, origen)
  values (p_cuenta, p_conversacion, 'salida', 'texto', btrim(p_texto), 'pendiente', now(), 'automatica');
  perform public._conta_crm_canal_despertar('conta-crm-wa-enviar');
end $$;

-- 5 · El reparto de una conversación sin responsable, con el texto del mensaje que acaba de entrar.
-- Devuelve el motivo en palabras (también lo deja en la conversación).
create or replace function public._conta_crm_canal_wa_repartir(p_conversacion uuid, p_texto text)
returns text language plpgsql security definer set search_path = public as $$
declare
  cv record; aj record; r record; v_persona uuid; v_cola uuid; v_motivo text; v_plano text := public._conta_crm_canal_plano(p_texto);
  v_en_horario boolean; v_ficha uuid; v_resp uuid; v_p text; v_n int := 0; v_menu_pendiente boolean;
begin
  select * into cv from public.conta_crm_canal_conversacion where id = p_conversacion for update;
  if cv.id is null or cv.canal <> 'whatsapp' or cv.responsable is not null then return null; end if;
  select * into aj from public.conta_crm_canal_wa_ajuste where account_id = cv.account_id and encendido;
  if aj.account_id is null then return null; end if;
  v_en_horario := public._conta_crm_canal_wa_en_horario(aj.horario);
  v_menu_pendiente := aj.menu_texto is not null and cv.menu_at is null;

  for r in select * from public.conta_crm_canal_wa_regla where account_id = cv.account_id order by orden, creado_at loop
    v_n := v_n + 1;
    if r.tipo = 'cliente_conocido' then
      v_ficha := cv.registro_id;
      if v_ficha is null and to_regprocedure('public.conta_crm_buscar_registro_por_contacto(uuid,text,text)') is not null then
        execute 'select public.conta_crm_buscar_registro_por_contacto($1, $2, null)' into v_ficha using cv.account_id, cv.contacto;
      end if;
      if v_ficha is not null then
        execute 'select responsable_id from public.conta_crm_registro where id = $1' into v_resp using v_ficha;
        if v_resp is not null and exists (select 1 from public.user_profiles up where up.account_id = cv.account_id and up.user_id = v_resp and up.active) then
          v_persona := v_resp;
          v_motivo := 'Regla ' || v_n || ': es cliente y lleva su ficha ' || public._conta_crm_canal_firma_de(cv.account_id, v_resp);
          exit;
        end if;
      end if;
    elsif r.tipo = 'palabras' then
      foreach v_p in array r.palabras loop
        v_p := btrim(public._conta_crm_canal_plano(v_p));
        continue when v_p = '';
        -- Un número suelto (la opción del menú) solo vale si el mensaje es ese número; una palabra, si aparece entera.
        if (v_p ~ '^\d+$' and btrim(v_plano) ~ ('^' || v_p || '[.)]?$'))
           or (v_p !~ '^\d+$' and v_plano ~ ('\m' || regexp_replace(v_p, '([.^$*+?()\[\]{}|\\])', '\\\1', 'g') || '\M')) then
          v_cola := r.cola_id; v_motivo := 'Regla ' || v_n || ': dice «' || v_p || '»';
          exit;
        end if;
      end loop;
      exit when v_cola is not null;
    elsif r.tipo = 'fuera_horario' then
      if not v_en_horario then
        if cv.fuera_horario_at is null or cv.fuera_horario_at < now() - interval '12 hours' then
          perform public._conta_crm_canal_wa_auto(cv.account_id, cv.id, aj.fuera_horario_texto);
          update public.conta_crm_canal_conversacion set fuera_horario_at = now() where id = cv.id;
        end if;
        if r.cola_id is not null then v_cola := r.cola_id; v_motivo := 'Regla ' || v_n || ': fuera de horario'; exit; end if;
      end if;
    elsif r.tipo = 'siempre' then
      -- Antes de la cola de siempre, el menú inicial si el despacho lo usa y aún no se ha mandado.
      if v_menu_pendiente then
        perform public._conta_crm_canal_wa_auto(cv.account_id, cv.id, aj.menu_texto);
        update public.conta_crm_canal_conversacion set menu_at = now(), asignado_motivo = 'Esperando la respuesta al menú' where id = cv.id;
        return 'Esperando la respuesta al menú';
      end if;
      v_cola := r.cola_id; v_motivo := 'Regla ' || v_n || ': el resto';
      exit;
    end if;
  end loop;

  if v_persona is null and v_cola is null and v_menu_pendiente then
    perform public._conta_crm_canal_wa_auto(cv.account_id, cv.id, aj.menu_texto);
    update public.conta_crm_canal_conversacion set menu_at = now(), asignado_motivo = 'Esperando la respuesta al menú' where id = cv.id;
    return 'Esperando la respuesta al menú';
  end if;
  if v_persona is null and v_cola is not null then
    v_persona := public._conta_crm_canal_cola_elegir(v_cola);
    v_motivo := v_motivo || ' → ' || (select nombre from public.conta_crm_canal_cola where id = v_cola)
             || case when v_persona is null then ' (nadie en la cola puede escribir: queda sin responsable)' else '' end;
  end if;
  if v_motivo is null then v_motivo := 'Ninguna regla encaja: queda sin responsable'; end if;
  update public.conta_crm_canal_conversacion
     set responsable = v_persona, cola_id = coalesce(v_cola, cola_id), asignado_motivo = left(v_motivo, 300), asignado_at = now(),
         aviso_persona_at = null, escalada_at = null
   where id = cv.id;
  if v_persona is not null then
    perform public._conta_crm_avisar(cv.account_id, v_persona,
      'Nueva conversación de WhatsApp para ti: ' || coalesce(nullif(btrim(cv.nombre), ''), cv.contacto), 'conversacion', cv.id, cv.registro_id);
  end if;
  return v_motivo;
end $$;

-- 6 · Los disparadores.
-- a) Antes de guardar lo que sale escrito por una persona: el permiso (quien solo lee en las colas no escribe) y la firma.
create or replace function public._conta_crm_canal_wa_t_salida()
returns trigger language plpgsql security definer set search_path = public as $$
declare aj record; v_canal text;
begin
  if new.direccion <> 'salida' or new.creado_por is null or coalesce(new.origen, '') <> 'persona' then return new; end if;
  select canal into v_canal from public.conta_crm_canal_conversacion where id = new.conversacion_id;
  if v_canal is distinct from 'whatsapp' then return new; end if;
  select * into aj from public.conta_crm_canal_wa_ajuste where account_id = new.account_id;
  if aj.account_id is null then return new; end if;
  if exists (select 1 from public.conta_crm_canal_cola_persona cp where cp.account_id = new.account_id and cp.user_id = new.creado_por)
     and not exists (select 1 from public.conta_crm_canal_cola_persona cp where cp.account_id = new.account_id and cp.user_id = new.creado_por and cp.puede = 'escribir')
     and not public.conta_crm_canal_es_admin(new.account_id, new.creado_por) then
    raise exception 'En el WhatsApp del despacho solo tienes permiso para leer. Pide a un administrador que te deje escribir.' using errcode = '42501';
  end if;
  if aj.firma and new.tipo = 'texto' and nullif(btrim(coalesce(new.texto, '')), '') is not null then
    new.texto := '*' || public._conta_crm_canal_firma_de(new.account_id, new.creado_por) || '*:' || E'\n' || new.texto;
  end if;
  return new;
end $$;

-- b) Después de guardar lo que entra por WhatsApp (no el historial ni lo del móvil): el reparto. Si falla, el
-- mensaje se queda guardado y la conversación dice por qué no se repartió (nunca se pierde un mensaje por esto).
create or replace function public._conta_crm_canal_wa_t_entrada()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.direccion <> 'entrada' or coalesce(new.origen, '') <> 'whatsapp' or new.momento_at < now() - interval '1 day' then return null; end if;
  begin
    perform public._conta_crm_canal_wa_repartir(new.conversacion_id, new.texto);
  exception when others then
    update public.conta_crm_canal_conversacion set asignado_motivo = left('No se ha podido repartir: ' || sqlerrm, 300), asignado_at = now()
     where id = new.conversacion_id;
  end;
  return null;
end $$;

-- c) Una respuesta automática (menú, fuera de horario) no da por contestada la conversación: el envío la marca
-- «contestada» al mandar cualquier cosa; si desde el último mensaje del cliente solo han salido automáticas, se queda
-- «sin contestar».
create or replace function public._conta_crm_canal_wa_t_contestada()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.canal = 'whatsapp' and old.estado = 'sin_contestar' and new.estado = 'contestada'
     and new.ultima_salida_at is distinct from old.ultima_salida_at
     and exists (select 1 from public.conta_crm_canal_wa_ajuste a where a.account_id = new.account_id)
     and not exists (select 1 from public.conta_crm_canal_mensaje m
                      where m.conversacion_id = new.id and m.direccion = 'salida' and coalesce(m.origen, '') <> 'automatica'
                        and m.estado in ('enviado', 'entregado', 'leido') and m.momento_at >= coalesce(old.ultima_entrada_at, '-infinity')) then
    new.estado := 'sin_contestar';
  end if;
  return new;
end $$;

drop trigger if exists conta_crm_canal_mensaje_cw8_salida on public.conta_crm_canal_mensaje;
create trigger conta_crm_canal_mensaje_cw8_salida before insert on public.conta_crm_canal_mensaje
  for each row execute function public._conta_crm_canal_wa_t_salida();
drop trigger if exists conta_crm_canal_mensaje_cw8_entrada on public.conta_crm_canal_mensaje;
create trigger conta_crm_canal_mensaje_cw8_entrada after insert on public.conta_crm_canal_mensaje
  for each row execute function public._conta_crm_canal_wa_t_entrada();
drop trigger if exists conta_crm_canal_conversacion_cw8_contestada on public.conta_crm_canal_conversacion;
create trigger conta_crm_canal_conversacion_cw8_contestada before update on public.conta_crm_canal_conversacion
  for each row execute function public._conta_crm_canal_wa_t_contestada();

-- 7 · Leer y guardar los ajustes (la pantalla «WhatsApp del despacho»).
create or replace function public.conta_crm_canal_wa_inteligente(p_cuenta uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.belongs_to_account(p_cuenta) then raise exception 'Esa cuenta no es tuya.' using errcode = '42501'; end if;
  return jsonb_build_object(
    'puede_cambiar', public.conta_crm_canal_es_admin(p_cuenta, auth.uid()),
    'ajuste', (select to_jsonb(a) - 'account_id' from public.conta_crm_canal_wa_ajuste a where a.account_id = p_cuenta),
    'colas', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'nombre', c.nombre, 'reparto', c.reparto, 'encargado', c.encargado,
                         'personas', coalesce((select jsonb_agg(jsonb_build_object('user_id', cp.user_id, 'puede', cp.puede) order by cp.user_id)
                                                from public.conta_crm_canal_cola_persona cp where cp.cola_id = c.id), '[]'::jsonb))
                       order by c.orden, c.nombre) from public.conta_crm_canal_cola c where c.account_id = p_cuenta), '[]'::jsonb),
    'reglas', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'tipo', r.tipo, 'palabras', to_jsonb(r.palabras), 'cola_id', r.cola_id) order by r.orden, r.creado_at)
                          from public.conta_crm_canal_wa_regla r where r.account_id = p_cuenta), '[]'::jsonb),
    'personas', coalesce((select jsonb_agg(jsonb_build_object('user_id', up.user_id, 'nombre', public._conta_crm_canal_firma_de(p_cuenta, up.user_id))
                                           order by public._conta_crm_canal_firma_de(p_cuenta, up.user_id))
                            from public.user_profiles up where up.account_id = p_cuenta and up.active), '[]'::jsonb));
end $$;

-- p_datos: {encendido, firma, horario, fuera_horario_texto, menu_texto, aviso_persona_min, aviso_encargado_min,
--           colas: [{id | clave, nombre, reparto, encargado, personas: [{user_id, puede}]}],
--           reglas: [{tipo, palabras, cola (id o clave de la cola)}]}  — las reglas en su orden; lo que no viene, se quita.
create or replace function public.conta_crm_canal_wa_inteligente_guardar(p_cuenta uuid, p_datos jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  c jsonb; p jsonb; r jsonb; v_id uuid; v_mapa jsonb := '{}'::jsonb; v_guardadas uuid[] := '{}'; v_orden int := 0; v_cola uuid;
  v_n_colas int := 0; v_n_reglas int := 0; v_encendido boolean := coalesce((p_datos->>'encendido')::boolean, false); v_tipo text;
begin
  if not public.belongs_to_account(p_cuenta) or not public.conta_crm_canal_es_admin(p_cuenta, auth.uid()) then
    raise exception 'Solo un administrador del CRM cambia el WhatsApp del despacho.' using errcode = '42501';
  end if;
  insert into public.conta_crm_canal_wa_ajuste as a (account_id, encendido, firma, horario, fuera_horario_texto, menu_texto,
                                                    aviso_persona_min, aviso_encargado_min, cambiado_por, cambiado_at)
  values (p_cuenta, v_encendido, coalesce((p_datos->>'firma')::boolean, true),
          coalesce(p_datos->'horario', '{"dias": [1, 2, 3, 4, 5], "desde": "09:00", "hasta": "19:00", "zona": "Europe/Madrid"}'::jsonb),
          nullif(btrim(coalesce(p_datos->>'fuera_horario_texto', '')), ''), nullif(btrim(coalesce(p_datos->>'menu_texto', '')), ''),
          nullif(p_datos->>'aviso_persona_min', '')::int, nullif(p_datos->>'aviso_encargado_min', '')::int, auth.uid(), now())
  on conflict (account_id) do update set encendido = excluded.encendido, firma = excluded.firma, horario = excluded.horario,
    fuera_horario_texto = excluded.fuera_horario_texto, menu_texto = excluded.menu_texto, aviso_persona_min = excluded.aviso_persona_min,
    aviso_encargado_min = excluded.aviso_encargado_min, cambiado_por = excluded.cambiado_por, cambiado_at = excluded.cambiado_at;

  for c in select * from jsonb_array_elements(coalesce(p_datos->'colas', '[]'::jsonb)) loop
    v_orden := v_orden + 1;
    if nullif(btrim(coalesce(c->>'nombre', '')), '') is null then raise exception 'Una cola no tiene nombre.' using errcode = '22023'; end if;
    if c->>'encargado' is not null and not exists (select 1 from public.user_profiles up where up.account_id = p_cuenta and up.user_id = (c->>'encargado')::uuid and up.active) then
      raise exception 'El encargado de «%» no es de tu despacho.', c->>'nombre' using errcode = '22023';
    end if;
    v_id := null;
    if c->>'id' is not null then select id into v_id from public.conta_crm_canal_cola where id = (c->>'id')::uuid and account_id = p_cuenta; end if;
    if v_id is null then
      insert into public.conta_crm_canal_cola (account_id, nombre, reparto, encargado, orden)
      values (p_cuenta, btrim(c->>'nombre'), coalesce(c->>'reparto', 'turnos'), (c->>'encargado')::uuid, v_orden) returning id into v_id;
    else
      update public.conta_crm_canal_cola set nombre = btrim(c->>'nombre'), reparto = coalesce(c->>'reparto', 'turnos'),
             encargado = (c->>'encargado')::uuid, orden = v_orden where id = v_id;
    end if;
    v_guardadas := v_guardadas || v_id;
    v_mapa := v_mapa || jsonb_build_object(coalesce(c->>'clave', c->>'id', v_id::text), v_id::text, v_id::text, v_id::text);
    delete from public.conta_crm_canal_cola_persona where cola_id = v_id;
    for p in select * from jsonb_array_elements(coalesce(c->'personas', '[]'::jsonb)) loop
      if not exists (select 1 from public.user_profiles up where up.account_id = p_cuenta and up.user_id = (p->>'user_id')::uuid and up.active) then
        raise exception 'Alguien de la cola «%» no es de tu despacho.', c->>'nombre' using errcode = '22023';
      end if;
      insert into public.conta_crm_canal_cola_persona (cola_id, user_id, account_id, puede)
      values (v_id, (p->>'user_id')::uuid, p_cuenta, coalesce(p->>'puede', 'escribir')) on conflict (cola_id, user_id) do update set puede = excluded.puede;
    end loop;
    v_n_colas := v_n_colas + 1;
  end loop;
  -- Las colas que ya no vienen se quitan (sus reglas con ellas; las conversaciones se quedan sin cola, con su responsable).
  delete from public.conta_crm_canal_cola where account_id = p_cuenta and not (id = any (v_guardadas));

  delete from public.conta_crm_canal_wa_regla where account_id = p_cuenta;
  v_orden := 0;
  for r in select * from jsonb_array_elements(coalesce(p_datos->'reglas', '[]'::jsonb)) loop
    v_orden := v_orden + 1;
    v_tipo := r->>'tipo';
    if v_tipo not in ('cliente_conocido', 'palabras', 'fuera_horario', 'siempre') then raise exception 'Regla % de un tipo que no existe.', v_orden using errcode = '22023'; end if;
    v_cola := nullif(v_mapa->>(r->>'cola'), '')::uuid;
    if r->>'cola' is not null and v_cola is null then raise exception 'La regla % apunta a una cola que no existe.', v_orden using errcode = '22023'; end if;
    if v_tipo in ('palabras', 'siempre') and v_cola is null then raise exception 'La regla % necesita una cola.', v_orden using errcode = '22023'; end if;
    if v_tipo = 'palabras' and coalesce(jsonb_array_length(r->'palabras'), 0) = 0 then raise exception 'La regla % no tiene palabras.', v_orden using errcode = '22023'; end if;
    insert into public.conta_crm_canal_wa_regla (account_id, orden, tipo, palabras, cola_id)
    values (p_cuenta, v_orden, v_tipo,
            coalesce((select array_agg(btrim(x)) from jsonb_array_elements_text(coalesce(r->'palabras', '[]'::jsonb)) x where btrim(x) <> ''), '{}'), v_cola);
    v_n_reglas := v_n_reglas + 1;
  end loop;

  return jsonb_build_object('ok', true, 'texto',
    'Guardado: ' || v_n_colas || case when v_n_colas = 1 then ' cola y ' else ' colas y ' end || v_n_reglas
    || case when v_n_reglas = 1 then ' regla. ' else ' reglas. ' end
    || case when v_encendido then 'El reparto está encendido: lo nuevo que entre se reparte con estas reglas.' else 'El reparto está apagado: nada se reparte solo.' end);
end $$;

-- 8 · Pasar una conversación a otra cola o persona, con nota interna (el cliente no la ve).
create or replace function public.conta_crm_conversacion_pasar(p_conversacion uuid, p_cola uuid default null, p_persona uuid default null, p_nota text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare cv record; v_persona uuid := p_persona; v_cola_nombre text; v_quien text; v_a text;
begin
  select * into cv from public.conta_crm_canal_conversacion where id = p_conversacion;
  if cv.id is null or not public.belongs_to_account(cv.account_id) then raise exception 'Esa conversación no es de tu cuenta.' using errcode = '42501'; end if;
  if p_cola is null and p_persona is null then raise exception 'Di a qué cola o a qué persona la pasas.' using errcode = '22023'; end if;
  if p_cola is not null then
    select nombre into v_cola_nombre from public.conta_crm_canal_cola where id = p_cola and account_id = cv.account_id;
    if v_cola_nombre is null then raise exception 'Esa cola no es de tu despacho.' using errcode = '22023'; end if;
  end if;
  if v_persona is not null and not exists (select 1 from public.user_profiles up where up.account_id = cv.account_id and up.user_id = v_persona and up.active) then
    raise exception 'Esa persona no es de tu despacho.' using errcode = '22023';
  end if;
  if v_persona is null then v_persona := public._conta_crm_canal_cola_elegir(p_cola); end if;
  v_quien := public._conta_crm_canal_firma_de(cv.account_id, auth.uid());
  v_a := coalesce(public._conta_crm_canal_firma_de(cv.account_id, v_persona), 'nadie') || coalesce(' (' || v_cola_nombre || ')', '');
  if v_persona is null then v_a := coalesce(v_cola_nombre, '') || ' (sin nadie que pueda escribir)'; end if;
  update public.conta_crm_canal_conversacion
     set responsable = v_persona, cola_id = coalesce(p_cola, cola_id), asignado_motivo = left('Pasada por ' || v_quien, 300), asignado_at = now(),
         aviso_persona_at = null, escalada_at = null
   where id = cv.id;
  insert into public.conta_crm_comentario (account_id, objeto, objeto_id, tipo, autor_id, texto)
  values (cv.account_id, 'conversacion', cv.id, 'sistema', auth.uid(), left(v_quien || ' la ha pasado a ' || v_a || '.', 20000));
  if nullif(btrim(coalesce(p_nota, '')), '') is not null then
    insert into public.conta_crm_comentario (account_id, objeto, objeto_id, tipo, autor_id, texto)
    values (cv.account_id, 'conversacion', cv.id, 'mensaje', auth.uid(), left(btrim(p_nota), 20000));
  end if;
  if v_persona is not null then
    perform public._conta_crm_avisar(cv.account_id, v_persona,
      v_quien || ' te ha pasado la conversación de WhatsApp con ' || coalesce(nullif(btrim(cv.nombre), ''), cv.contacto)
      || coalesce(': ' || nullif(btrim(coalesce(p_nota, '')), ''), ''), 'conversacion', cv.id, cv.registro_id);
  end if;
  return jsonb_build_object('ok', true, 'texto', 'Pasada a ' || v_a || '.' || case when v_persona is not null then ' Le ha llegado un aviso.' else '' end);
end $$;

-- 9 · Los avisos de lo que nadie contesta (en horario): a la persona a los X minutos, al encargado de la cola a los Y.
create or replace function public.conta_crm_canal_wa_avisar()
returns int language plpgsql security definer set search_path = public as $$
declare c record; n int := 0; v_min int;
begin
  for c in
    select cv.id, cv.account_id, cv.contacto, cv.nombre, cv.registro_id, cv.responsable, cv.ultima_entrada_at, cv.ultima_salida_at,
           cv.aviso_persona_at, cv.escalada_at, a.aviso_persona_min, a.aviso_encargado_min, a.horario, q.encargado, q.nombre cola
      from public.conta_crm_canal_conversacion cv
      join public.conta_crm_canal_wa_ajuste a on a.account_id = cv.account_id and a.encendido
      left join public.conta_crm_canal_cola q on q.id = cv.cola_id
     where cv.canal = 'whatsapp' and cv.estado = 'sin_contestar' and cv.ultima_entrada_at > now() - interval '3 days'
       and (a.aviso_persona_min is not null or a.aviso_encargado_min is not null)
       -- Lo que trae la copia de Bitrix no avisa a nadie (regla de Julio, 12/12).
       and not exists (select 1 from public.conta_crm_canal_mensaje m where m.conversacion_id = cv.id and m.direccion = 'entrada'
                         and m.origen = 'copia_bitrix' and m.momento_at >= cv.ultima_entrada_at)
     order by cv.ultima_entrada_at
     limit 500
  loop
    continue when not public._conta_crm_canal_wa_en_horario(c.horario);
    v_min := (extract(epoch from now() - c.ultima_entrada_at) / 60)::int;
    if c.aviso_persona_min is not null and c.responsable is not null and v_min >= c.aviso_persona_min
       and (c.aviso_persona_at is null or c.aviso_persona_at < coalesce(c.ultima_salida_at, '-infinity')) then
      perform public._conta_crm_avisar(c.account_id, c.responsable,
        coalesce(nullif(btrim(c.nombre), ''), c.contacto) || ' lleva ' || v_min || ' min sin respuesta en WhatsApp.', 'conversacion', c.id, c.registro_id);
      update public.conta_crm_canal_conversacion set aviso_persona_at = now() where id = c.id;
      n := n + 1;
    end if;
    if c.aviso_encargado_min is not null and c.encargado is not null and v_min >= c.aviso_encargado_min
       and (c.escalada_at is null or c.escalada_at < coalesce(c.ultima_salida_at, '-infinity')) then
      perform public._conta_crm_avisar(c.account_id, c.encargado,
        'En ' || c.cola || ', ' || coalesce(nullif(btrim(c.nombre), ''), c.contacto) || ' lleva ' || v_min || ' min sin respuesta'
        || coalesce(' (la lleva ' || public._conta_crm_canal_firma_de(c.account_id, c.responsable) || ')', ' (sin responsable)') || '.',
        'conversacion', c.id, c.registro_id);
      update public.conta_crm_canal_conversacion set escalada_at = now() where id = c.id;
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'conta-crm-canal-wa-avisos';
    perform cron.schedule('conta-crm-canal-wa-avisos', '* * * * *', $cron$select public.conta_crm_canal_wa_avisar()$cron$);
  end if;
end $$;

-- 10 · Permisos de las funciones.
revoke all on function public._conta_crm_canal_wa_en_horario(jsonb, timestamptz), public._conta_crm_canal_firma_de(uuid, uuid),
  public._conta_crm_canal_plano(text), public._conta_crm_canal_cola_elegir(uuid), public._conta_crm_canal_wa_auto(uuid, uuid, text),
  public._conta_crm_canal_wa_repartir(uuid, text), public._conta_crm_canal_wa_t_salida(), public._conta_crm_canal_wa_t_entrada(),
  public._conta_crm_canal_wa_t_contestada(), public.conta_crm_canal_wa_avisar() from public, anon, authenticated;
grant execute on function public._conta_crm_canal_wa_repartir(uuid, text), public.conta_crm_canal_wa_avisar() to service_role;
revoke all on function public.conta_crm_canal_wa_inteligente(uuid), public.conta_crm_canal_wa_inteligente_guardar(uuid, jsonb),
  public.conta_crm_conversacion_pasar(uuid, uuid, uuid, text) from public, anon;
grant execute on function public.conta_crm_canal_wa_inteligente(uuid), public.conta_crm_canal_wa_inteligente_guardar(uuid, jsonb),
  public.conta_crm_conversacion_pasar(uuid, uuid, uuid, text) to authenticated;
