-- supabase/migrations/20261224T1200_fpf90x_emb10_envios.sql
--
-- EMB10 · ENVÍOS: EL MISMO CORREO A MUCHOS CLIENTES, UNO A UNO Y CON SU NOMBRE (Julio, 23/12: «organiza tú»; el Marketing de su Bitrix24).
--   · AÑADE conta_crm_envio (qué se manda), _destino (a quién y cómo ha ido) y conta_crm_no_escribir (quien no quiere más envíos).
--   · Se elige a quién por embudo y pasos, o marcando fichas. Antes de mandar se ve quién lo recibe y quién no y por qué: sin correo, repetido,
--     dado de baja. Una dirección recibe un envío una sola vez.
--   · Sale por el correo que ya está conectado al CRM (conta_crm_mandar_mensaje), a su ritmo y en horario de oficina si se pide. Se puede parar,
--     seguir y cancelar. Si no hay correo por el que mandar, el envío se para solo y dice por qué.
--   · Todo correo lleva su enlace para no recibir más. La baja vale para los envíos, no para lo que se le escribe por su trámite.
--   · Un envío no da por contestado a un cliente que está esperando respuesta: su conversación sigue «sin contestar».
-- Aplicar esto no manda nada: un envío lo pone en marcha un administrador del CRM. Solo correo: WhatsApp pide una plantilla aprobada por Meta.
-- No cambia ninguna función de hoy ni ninguna fila. Añade un disparador en las conversaciones del CRM. Nada en el camino del pedido.
-- cambia: public.conta_crm_canal_conversacion · prueba: supabase/staging/sql/20261224_emb10_envios_prueba.sql
-- Vuelta atrás: supabase/vuelta-atras/20261224T1200_fpf90x_emb10_envios.down.sql

-- ── 1 · Las tablas ──
create table if not exists public.conta_crm_envio (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  -- La empresa que escribe: su nombre va al pie, con la baja.
  company_id uuid not null references public.company(id) on delete cascade,
  nombre text not null check (length(btrim(nombre)) between 1 and 80),
  asunto text not null check (length(btrim(asunto)) between 1 and 200),
  texto text not null check (length(btrim(texto)) between 1 and 8000),
  base text not null check (base ~ '^https?://[^/[:space:]]+$'),
  estado text not null default 'en_marcha' check (estado in ('en_marcha', 'parado', 'terminado', 'cancelado')),
  porque text,
  empieza_at timestamptz not null default now(),
  por_hora int not null default 60 check (por_hora between 1 and 300),
  en_horario boolean not null default true,
  creado_por uuid,
  creado_at timestamptz not null default now(),
  terminado_at timestamptz
);
create index if not exists conta_crm_envio_cuenta on public.conta_crm_envio (account_id, creado_at desc);
create index if not exists conta_crm_envio_marcha on public.conta_crm_envio (empieza_at) where estado = 'en_marcha';
comment on table public.conta_crm_envio is 'EMB10 · Un correo para muchos clientes: qué dice, desde cuándo, a qué ritmo y cómo va.';

create table if not exists public.conta_crm_envio_destino (
  id uuid primary key default gen_random_uuid(),
  envio_id uuid not null references public.conta_crm_envio(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  registro_id uuid references public.conta_crm_registro(id) on delete set null,
  nombre text not null,
  contacto text not null,
  estado text not null default 'pendiente' check (estado in ('pendiente', 'mandado', 'saltado', 'fallo')),
  motivo text,
  mensaje_id uuid references public.conta_crm_canal_mensaje(id) on delete set null,
  token text not null unique default replace(gen_random_uuid()::text, '-', '') check (token ~ '^[0-9a-f]{32}$'),
  at timestamptz,
  unique (envio_id, contacto)
);
create index if not exists conta_crm_envio_destino_pendiente on public.conta_crm_envio_destino (envio_id) where estado = 'pendiente';
create index if not exists conta_crm_envio_destino_registro on public.conta_crm_envio_destino (registro_id);
create index if not exists conta_crm_envio_destino_mensaje on public.conta_crm_envio_destino (mensaje_id);
comment on table public.conta_crm_envio_destino is 'EMB10 · A quién va un envío: cada dirección una vez, con cómo ha ido y su enlace de baja.';

create table if not exists public.conta_crm_no_escribir (
  account_id uuid not null references public.accounts(id) on delete cascade,
  contacto text not null,
  envio_id uuid references public.conta_crm_envio(id) on delete set null,
  at timestamptz not null default now(),
  primary key (account_id, contacto)
);
comment on table public.conta_crm_no_escribir is 'EMB10 · Los correos que han pedido no recibir más envíos.';

alter table public.conta_crm_envio enable row level security;
alter table public.conta_crm_envio_destino enable row level security;
alter table public.conta_crm_no_escribir enable row level security;
revoke all on public.conta_crm_envio, public.conta_crm_envio_destino, public.conta_crm_no_escribir from public, anon, authenticated;
grant all on public.conta_crm_envio, public.conta_crm_envio_destino, public.conta_crm_no_escribir to service_role;

-- ── 2 · A quién ──
-- p: {"registros": [ids]} o {"embudo_id", "pasos": [ids] (sin ellos, todos los que no son de cierre), "responsable_id"}.
-- Una fila por ficha, con el motivo si no lo recibe. De dos fichas con el mismo correo, lo recibe la que se ha movido la última.
create or replace function public._emb10_a_quien(p_cuenta uuid, p jsonb)
returns table (registro_id uuid, nombre text, contacto text, motivo text)
language sql stable security definer set search_path = public as $$
  with f as (
    select r.id, r.titulo, nullif(lower(btrim(coalesce(r.correo, ''))), '') as correo, r.ultima_actividad_at
      from public.conta_crm_registro r left join public.conta_crm_paso s on s.id = r.paso_id
     where r.account_id = p_cuenta and r.archivado_at is null
       and case when jsonb_typeof(p -> 'registros') = 'array' then r.id::text in (select jsonb_array_elements_text(p -> 'registros'))
                else r.embudo_id::text = p ->> 'embudo_id'
                 and case when jsonb_typeof(p -> 'pasos') = 'array' then r.paso_id::text in (select jsonb_array_elements_text(p -> 'pasos')) else s.cierre is null end
                 and (p ->> 'responsable_id' is null or r.responsable_id::text = p ->> 'responsable_id') end
  ), n as (select f.*, row_number() over (partition by f.correo order by f.ultima_actividad_at desc, f.id) as orden from f)
  select n.id, n.titulo, n.correo,
         case when n.correo is null then 'sin_correo'
              when n.correo !~ '^[^@[:space:],;<>]+@[^@[:space:],;<>]+\.[^@[:space:],;<>]+$' then 'mal_correo'
              when exists (select 1 from public.conta_crm_no_escribir x where x.account_id = p_cuenta and x.contacto = n.correo) then 'baja'
              when n.orden > 1 then 'repetido' end
    from n order by lower(n.titulo), n.id
$$;
revoke all on function public._emb10_a_quien(uuid, jsonb) from public, anon, authenticated;

create or replace function public.conta_crm_envio_a_quien(p_cuenta uuid, p jsonb) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public._conta_crm_es_admin(p_cuenta) then raise exception 'Solo un administrador del CRM manda envíos.' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('registro_id', a.registro_id, 'nombre', a.nombre, 'contacto', a.contacto, 'motivo', a.motivo) order by a.motivo is not null, lower(a.nombre), a.registro_id)
                     from public._emb10_a_quien(p_cuenta, p) a), '[]'::jsonb);
end $$;
revoke all on function public.conta_crm_envio_a_quien(uuid, jsonb) from public, anon;
grant execute on function public.conta_crm_envio_a_quien(uuid, jsonb) to authenticated;

-- ── 3 · Ponerlo en marcha, pararlo, seguir y cancelar ──
-- p: {"id" (lo pone la pantalla: pulsar dos veces no lo manda dos veces), "empresa_id", "nombre", "asunto", "texto", "base", "empieza_at", "por_hora", "en_horario", "a": {…}, "quitados": [registros]}
create or replace function public.conta_crm_envio_mandar(p_cuenta uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid := coalesce((p ->> 'id')::uuid, gen_random_uuid()); v_n int; v_empieza timestamptz := greatest(coalesce((p ->> 'empieza_at')::timestamptz, now()), now());
begin
  if not public._conta_crm_es_admin(p_cuenta) then raise exception 'Solo un administrador del CRM manda envíos.' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('emb10:' || v_id::text, 0));
  if exists (select 1 from public.conta_crm_envio e where e.id = v_id) then
    if not exists (select 1 from public.conta_crm_envio e where e.id = v_id and e.account_id = p_cuenta) then raise exception 'Ese envío no es de tu cuenta.' using errcode = '42501'; end if;
    return jsonb_build_object('id', v_id, 'van', (select count(*) from public.conta_crm_envio_destino d where d.envio_id = v_id), 'repetido', true);
  end if;
  if length(btrim(coalesce(p ->> 'nombre', ''))) not between 1 and 80 then raise exception 'Ponle un nombre al envío, de hasta 80 letras.' using errcode = '22023'; end if;
  if length(btrim(coalesce(p ->> 'asunto', ''))) not between 1 and 200 then raise exception 'Escribe el asunto, de hasta 200 letras.' using errcode = '22023'; end if;
  if length(btrim(coalesce(p ->> 'texto', ''))) not between 1 and 8000 then raise exception 'Escribe el correo, de hasta 8.000 letras.' using errcode = '22023'; end if;
  if coalesce(p ->> 'base', '') !~ '^https?://[^/[:space:]]+$' then raise exception 'Falta la dirección de Sumied para el enlace de baja.' using errcode = '22023'; end if;
  if coalesce((p ->> 'por_hora')::int, 60) not between 1 and 300 then raise exception 'El ritmo va de 1 a 300 correos por hora.' using errcode = '22023'; end if;
  if v_empieza > now() + interval '180 days' then raise exception 'Elige un día de los próximos seis meses.' using errcode = '22023'; end if;
  if not exists (select 1 from public.company co where co.id = (p ->> 'empresa_id')::uuid and co.account_id = p_cuenta) then raise exception 'Elige qué empresa escribe.' using errcode = '22023'; end if;
  if not exists (select 1 from public.conta_crm_canal_buzon b where b.account_id = p_cuenta and b.estado = 'conectada') then
    raise exception 'No hay ningún correo conectado al CRM por el que mandarlo.' using errcode = 'P0002';
  end if;
  insert into public.conta_crm_envio (id, account_id, company_id, nombre, asunto, texto, base, empieza_at, por_hora, en_horario, creado_por)
  values (v_id, p_cuenta, (p ->> 'empresa_id')::uuid, btrim(p ->> 'nombre'), btrim(p ->> 'asunto'), btrim(p ->> 'texto'), p ->> 'base', v_empieza,
          coalesce((p ->> 'por_hora')::int, 60), coalesce((p ->> 'en_horario')::boolean, true), auth.uid());
  insert into public.conta_crm_envio_destino (envio_id, account_id, registro_id, nombre, contacto)
  select v_id, p_cuenta, a.registro_id, a.nombre, a.contacto from public._emb10_a_quien(p_cuenta, coalesce(p -> 'a', '{}')) a
   where a.motivo is null and not coalesce(p -> 'quitados', '[]') ? a.registro_id::text;
  get diagnostics v_n = row_count;
  if v_n = 0 then raise exception 'No queda nadie a quien mandarlo.' using errcode = '22023'; end if;
  if p ? 'cuantos' and (p ->> 'cuantos')::int <> v_n then
    raise exception 'La lista ha cambiado mientras escribías: ahora lo recibirían %. Revísala y vuelve a mandarlo.', v_n using errcode = '40001';
  end if;
  return jsonb_build_object('id', v_id, 'van', v_n, 'repetido', false);
end $$;
revoke all on function public.conta_crm_envio_mandar(uuid, jsonb) from public, anon;
grant execute on function public.conta_crm_envio_mandar(uuid, jsonb) to authenticated;

create or replace function public.conta_crm_envio_accion(p_envio uuid, p_que text) returns text
language plpgsql security definer set search_path = public as $$
declare e public.conta_crm_envio;
begin
  select * into e from public.conta_crm_envio where id = p_envio for update;
  if e.id is null or not public._conta_crm_es_admin(e.account_id) then raise exception 'Ese envío no está, o no eres administrador del CRM.' using errcode = '42501'; end if;
  if e.estado in ('terminado', 'cancelado') then raise exception 'Ese envío ya ha acabado.' using errcode = '22023'; end if;
  if p_que = 'parar' then update public.conta_crm_envio set estado = 'parado', porque = null where id = e.id;
  elsif p_que = 'seguir' then update public.conta_crm_envio set estado = 'en_marcha', porque = null where id = e.id;
  elsif p_que = 'cancelar' then
    update public.conta_crm_envio_destino set estado = 'saltado', motivo = 'cancelado', at = now() where envio_id = e.id and estado = 'pendiente';
    update public.conta_crm_envio set estado = 'cancelado', porque = null, terminado_at = now() where id = e.id;
  else raise exception 'Un envío se para, sigue o se cancela.' using errcode = '22023'; end if;
  return (select x.estado from public.conta_crm_envio x where x.id = e.id);
end $$;
revoke all on function public.conta_crm_envio_accion(uuid, text) from public, anon;
grant execute on function public.conta_crm_envio_accion(uuid, text) to authenticated;

-- ── 4 · Cómo va ──
-- Un destino «mandado» está en la cola del correo: si de verdad ha salido lo dice su mensaje.
create or replace function public._emb10_como(p_estado text, p_mensaje text) returns text
language sql immutable set search_path = public as $$
  select case when p_estado <> 'mandado' then p_estado when p_mensaje = 'fallido' then 'fallo' when p_mensaje in ('pendiente', 'enviando') then 'saliendo' else 'enviado' end
$$;
revoke all on function public._emb10_como(text, text) from public, anon, authenticated;

create or replace function public.conta_crm_envios(p_cuenta uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public._conta_crm_es_admin(p_cuenta) then raise exception 'Solo un administrador del CRM ve los envíos.' using errcode = '42501'; end if;
  return jsonb_build_object(
    'bajas', (select count(*) from public.conta_crm_no_escribir x where x.account_id = p_cuenta),
    'envios', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'nombre', e.nombre, 'asunto', e.asunto, 'estado', e.estado, 'porque', e.porque, 'empieza_at', e.empieza_at,
        'por_hora', e.por_hora, 'en_horario', e.en_horario, 'creado_at', e.creado_at, 'terminado_at', e.terminado_at, 'cuantos', d.cuantos, 'enviados', d.enviados, 'faltan', d.faltan,
        'fallos', d.fallos, 'contestados', d.contestados, 'bajas', (select count(*) from public.conta_crm_no_escribir x where x.envio_id = e.id)) order by e.creado_at desc)
      from public.conta_crm_envio e cross join lateral (
        select count(*) as cuantos, count(*) filter (where k.como = 'enviado') as enviados, count(*) filter (where k.como in ('pendiente', 'saliendo')) as faltan,
               count(*) filter (where k.como = 'fallo') as fallos, count(*) filter (where k.contesto) as contestados
          from (select public._emb10_como(t.estado, m.estado) as como,
                       exists (select 1 from public.conta_crm_canal_mensaje w where w.conversacion_id = m.conversacion_id and w.direccion = 'entrada' and w.momento_at > m.momento_at) as contesto
                  from public.conta_crm_envio_destino t left join public.conta_crm_canal_mensaje m on m.id = t.mensaje_id where t.envio_id = e.id) k) d
     where e.account_id = p_cuenta), '[]'::jsonb));
end $$;
revoke all on function public.conta_crm_envios(uuid) from public, anon;
grant execute on function public.conta_crm_envios(uuid) to authenticated;

create or replace function public.conta_crm_envio_detalle(p_envio uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare e public.conta_crm_envio;
begin
  select * into e from public.conta_crm_envio where id = p_envio;
  if e.id is null or not public._conta_crm_es_admin(e.account_id) then raise exception 'Ese envío no está, o no eres administrador del CRM.' using errcode = '42501'; end if;
  return jsonb_build_object('id', e.id, 'nombre', e.nombre, 'asunto', e.asunto, 'texto', e.texto, 'empresa_id', e.company_id, 'destinos', (
    select coalesce(jsonb_agg(jsonb_build_object('registro_id', t.registro_id, 'nombre', t.nombre, 'contacto', t.contacto, 'como', public._emb10_como(t.estado, m.estado),
             'motivo', case when m.estado = 'fallido' then m.error else t.motivo end, 'at', coalesce(m.enviado_at, t.at),
             'contesto', exists (select 1 from public.conta_crm_canal_mensaje w where w.conversacion_id = m.conversacion_id and w.direccion = 'entrada' and w.momento_at > m.momento_at),
             'baja', exists (select 1 from public.conta_crm_no_escribir x where x.account_id = e.account_id and x.contacto = t.contacto)) order by lower(t.nombre), t.id), '[]')
      from public.conta_crm_envio_destino t left join public.conta_crm_canal_mensaje m on m.id = t.mensaje_id where t.envio_id = e.id));
end $$;
revoke all on function public.conta_crm_envio_detalle(uuid) from public, anon;
grant execute on function public.conta_crm_envio_detalle(uuid) to authenticated;

-- ── 5 · El reloj ──
-- De lunes a viernes de 9 a 20, hora de Madrid.
create or replace function public._emb10_en_horario(p_at timestamptz) returns boolean
language sql stable set search_path = public as $$
  select extract(isodow from p_at at time zone 'Europe/Madrid') < 6 and extract(hour from p_at at time zone 'Europe/Madrid') between 9 and 19
$$;
revoke all on function public._emb10_en_horario(timestamptz) from public, anon, authenticated;

create or replace function public.conta_crm_envio_minuto() returns int
language plpgsql security definer set search_path = public as $$
declare e public.conta_crm_envio; d public.conta_crm_envio_destino; v_cupo int; v_total int := 0; v_msg uuid; v_err text; v_claims text; v_pie text; r public.conta_crm_registro;
begin
  if auth.uid() is not null then raise exception 'Esto lo hace el reloj.' using errcode = '42501'; end if;
  for e in select * from public.conta_crm_envio where estado = 'en_marcha' and empieza_at <= now() order by empieza_at, id for update skip locked loop
    continue when e.en_horario and not public._emb10_en_horario(now());
    -- El ritmo, repartido: por minuto, lo que toca por hora entre 60, y nunca más de lo que cabe en la hora.
    select least(ceil(e.por_hora / 60.0)::int, e.por_hora - count(*)::int) into v_cupo from public.conta_crm_envio_destino t where t.envio_id = e.id and t.estado = 'mandado' and t.at > now() - interval '1 hour';
    select format(E'\n\n--\n%s\nSi no quieres recibir más correos como este: ', coalesce(nullif(btrim(co.trade_name), ''), co.legal_name)) into v_pie from public.company co where co.id = e.company_id;
    for d in select * from public.conta_crm_envio_destino t where t.envio_id = e.id and t.estado = 'pendiente' order by lower(t.nombre), t.id limit greatest(v_cupo, 0) for update loop
      select * into r from public.conta_crm_registro where id = d.registro_id and archivado_at is null;
      if r.id is null then
        update public.conta_crm_envio_destino set estado = 'saltado', motivo = 'La ficha ya no está.', at = now() where id = d.id; continue;
      elsif exists (select 1 from public.conta_crm_no_escribir x where x.account_id = e.account_id and x.contacto = d.contacto) then
        update public.conta_crm_envio_destino set estado = 'saltado', motivo = 'Ha pedido no recibir más envíos.', at = now() where id = d.id; continue;
      elsif lower(btrim(coalesce(r.correo, ''))) <> d.contacto then
        update public.conta_crm_envio_destino set estado = 'saltado', motivo = 'Su correo ha cambiado.', at = now() where id = d.id; continue;
      end if;
      v_claims := current_setting('request.jwt.claims', true); v_err := null;
      begin
        perform set_config('request.jwt.claims', '{"role": "service_role"}', true);
        v_msg := public.conta_crm_mandar_mensaje(r.id, 'correo', jsonb_build_object('asunto', left(replace(e.asunto, '{nombre}', d.nombre), 200)),
                   replace(e.texto, '{nombre}', d.nombre) || v_pie || e.base || '/baja.html?t=' || d.token);
        -- El correo sale a la conversación de la ficha: si no es la dirección que se enseñó al ponerlo en marcha, no sale.
        if (select c.contacto from public.conta_crm_canal_mensaje m join public.conta_crm_canal_conversacion c on c.id = m.conversacion_id where m.id = v_msg) is distinct from d.contacto then
          raise exception 'Su conversación es con otra dirección de correo.' using errcode = '22023';
        end if;
        update public.conta_crm_canal_mensaje set origen = 'envio' where id = v_msg;
      exception when others then get stacked diagnostics v_err = message_text; end;
      perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);
      if v_err like '%correo conectado%' then
        update public.conta_crm_envio set estado = 'parado', porque = v_err where id = e.id; exit;
      elsif v_err is not null then
        update public.conta_crm_envio_destino set estado = 'fallo', motivo = left(v_err, 300), at = now() where id = d.id;
      else
        update public.conta_crm_envio_destino set estado = 'mandado', mensaje_id = v_msg, at = now() where id = d.id; v_total := v_total + 1;
      end if;
    end loop;
    if not exists (select 1 from public.conta_crm_envio_destino t where t.envio_id = e.id and t.estado = 'pendiente') then
      update public.conta_crm_envio set estado = 'terminado', terminado_at = now() where id = e.id;
    end if;
  end loop;
  return v_total;
end $$;
revoke all on function public.conta_crm_envio_minuto() from public, anon, authenticated;
grant execute on function public.conta_crm_envio_minuto() to service_role;

-- Un envío no contesta a quien está esperando: si desde su último mensaje solo han salido envíos, sigue «sin contestar».
create or replace function public._emb10_t_sigue_esperando() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.conta_crm_canal_mensaje m where m.conversacion_id = new.id and m.direccion = 'salida' and m.origen = 'envio' and m.momento_at >= coalesce(old.ultima_entrada_at, '-infinity'))
     and not exists (select 1 from public.conta_crm_canal_mensaje m where m.conversacion_id = new.id and m.direccion = 'salida' and coalesce(m.origen, '') not in ('envio', 'automatica')
                        and m.estado in ('enviado', 'entregado', 'leido') and m.momento_at >= coalesce(old.ultima_entrada_at, '-infinity')) then
    new.estado := 'sin_contestar';
  end if;
  return new;
end $$;
revoke all on function public._emb10_t_sigue_esperando() from public, anon, authenticated;
drop trigger if exists conta_crm_canal_conversacion_emb10 on public.conta_crm_canal_conversacion;
create trigger conta_crm_canal_conversacion_emb10 before update of estado on public.conta_crm_canal_conversacion
  for each row when (old.estado = 'sin_contestar' and new.estado = 'contestada' and new.ultima_salida_at is distinct from old.ultima_salida_at)
  execute function public._emb10_t_sigue_esperando();

-- ── 6 · La baja, desde el enlace del correo y sin cuenta ──
create or replace function public.conta_crm_envio_baja(p_token text, p_que text default 'ver') returns jsonb
language plpgsql security definer set search_path = public as $$
declare d public.conta_crm_envio_destino; co public.company;
begin
  select * into d from public.conta_crm_envio_destino where token = p_token;
  if d.id is null then return jsonb_build_object('estado', 'no_existe'); end if;
  if p_que = 'baja' then insert into public.conta_crm_no_escribir (account_id, contacto, envio_id) values (d.account_id, d.contacto, d.envio_id) on conflict (account_id, contacto) do nothing;
  elsif p_que = 'volver' then delete from public.conta_crm_no_escribir where account_id = d.account_id and contacto = d.contacto;
  elsif p_que <> 'ver' then raise exception 'Eso no se puede pedir desde aquí.' using errcode = '22023'; end if;
  select c.* into co from public.conta_crm_envio e join public.company c on c.id = e.company_id where e.id = d.envio_id;
  return jsonb_build_object('empresa', coalesce(nullif(btrim(co.trade_name), ''), co.legal_name), 'color', co.color,
    -- El correo, a medias: el enlace se puede reenviar.
    'correo', left(d.contacto, 2) || '···@' || split_part(d.contacto, '@', 2),
    'estado', case when exists (select 1 from public.conta_crm_no_escribir x where x.account_id = d.account_id and x.contacto = d.contacto) then 'baja' else 'alta' end);
end $$;
revoke all on function public.conta_crm_envio_baja(text, text) from public;
grant execute on function public.conta_crm_envio_baja(text, text) to anon, authenticated, service_role;

do $$ begin
  if to_regclass('cron.job') is not null and exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-crm-envios') then perform cron.unschedule('conta-crm-envios'); end if;
    perform cron.schedule('conta-crm-envios', '* * * * *', $cron$select public.conta_crm_envio_minuto()$cron$);
  end if;
end $$;

do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
