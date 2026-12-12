-- supabase/migrations/20261210T1955_crm03_automatizaciones.sql
--
-- CRM03 · Las automatizaciones v1 del CRM (proyecto «CRM y Renta», encargo 1, paso 2; Julio 10/12/2026). SOLO AÑADE:
-- tablas y funciones nuevas conta_crm_*, y dos trabajos de pg_cron nuevos (si hay pg_cron).
--
-- Cada automatización es una frase «Cuando… si… entonces…» (conta_crm_regla):
--   · Cuando: entra en un paso · cambia un campo · lleva N días sin actividad · llega una fecha · se crea una ficha.
--   · Si: condiciones sobre los campos de la ficha (fijos o de la plantilla).
--   · Entonces: crear tarea · mover de paso · asignar · esperar N días · avisar a una persona · mandar mensaje.
-- Cómo corre (diseño, «Automatizaciones · cómo funciona por dentro»):
--   1. Los cambios ya escriben su evento en conta_crm_evento en la misma transacción (1830).
--   2. conta_crm_trabajar() (pg_cron, cada 20 s, o cada minuto si pg_cron no sabe de segundos) recoge los eventos y
--      abre UNA ejecución por regla, ficha y disparo: la clave única (regla, ficha, clave) hace que repetir no duplique.
--      conta_crm_barrer() (cada 10 minutos) abre las de tiempo: «N días sin actividad» y «llega una fecha».
--   3. Cada acción va en su propia subtransacción. Si falla, se reintenta con espera creciente (2, 4, 8, 16 min) y, al
--      quinto fallo, la ejecución queda en «Pendiente de revisar» con su error, visible en la ficha.
--   4. «Esperar N días» guarda la hora de despertar, no deja nada dormido.
--   5. Lo que hace una regla sale en el historial de la ficha con su nombre (origen «automatizacion» y regla_id).
-- Freno: cada cuenta puede pausar todas sus automatizaciones a la vez, y tiene un tope de mensajes por hora.
-- «Mandar mensaje» llama a conta_crm_mandar_mensaje (del hilo de WhatsApp y correo) solo con el interruptor de la
-- cuenta encendido (apagado de serie) y si esa función existe; si no, lo apunta como no enviado y sigue.
-- «Probar con esta ficha»: conta_crm_probar_regla dice qué haría una regla (guardada o no) sin escribir nada.
-- No lee ni escribe nada que exista fuera del CRM. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261210T1955_crm03_automatizaciones.down.sql

-- ── 1 · Los ajustes de cada cuenta ─────────────────────────────────────────────────────────────────────────────────

create table if not exists public.conta_crm_ajuste (
  account_id uuid primary key references public.accounts(id) on delete cascade,
  -- El freno: todas las automatizaciones de la cuenta en pausa (los eventos se guardan; al quitarla, siguen).
  pausadas boolean not null default false,
  -- «Mandar mensaje» de verdad. Apagado de serie: hasta encenderlo, la acción se apunta como no enviada.
  mensajes_encendido boolean not null default false,
  tope_mensajes_hora int not null default 60 check (tope_mensajes_hora between 0 and 10000),
  cambiado_por uuid,
  cambiado_at timestamptz not null default now()
);
comment on table public.conta_crm_ajuste is 'CRM03 · Por cuenta: la pausa de todas las automatizaciones, el interruptor de los mensajes y su tope por hora.';

-- ── 2 · Las reglas ─────────────────────────────────────────────────────────────────────────────────────────────────

create table if not exists public.conta_crm_regla (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  objeto_id uuid not null references public.conta_crm_objeto(id) on delete cascade,
  nombre text not null check (length(trim(nombre)) between 1 and 120),
  -- Se crea apagada: primero se prueba con una ficha.
  activa boolean not null default false,
  -- Al encenderse, el último evento que había: solo la disparan los posteriores (lo de antes no se pone a correr).
  desde_evento bigint not null default 0,
  -- {"tipo": "entra_paso", "paso_id": …} · {"tipo": "cambia_campo", "campo": "importe" | "datos.servicio" | …}
  -- · {"tipo": "dias_sin_actividad", "dias": 3} · {"tipo": "llega_fecha", "campo": "datos.x", "dias_antes": 0}
  -- · {"tipo": "se_crea"}
  disparador jsonb not null,
  -- [{"campo": "datos.servicio", "op": "igual" | "distinto" | "vacio" | "no_vacio" | "mayor" | "menor" | "contiene", "valor": …}]
  condiciones jsonb not null default '[]'::jsonb,
  -- [{"tipo": "crear_tarea", "titulo", "dias_vence"?, "responsable"?: "responsable" | <user_id>}
  --  {"tipo": "mover", "paso_id"} · {"tipo": "asignar", "user_id"} · {"tipo": "esperar", "dias"}
  --  {"tipo": "avisar", "user_id"? (sin él, al responsable), "texto"} · {"tipo": "mandar_mensaje", "canal", "texto"?, "plantilla"?}]
  acciones jsonb not null,
  creada_por uuid,
  creado_at timestamptz not null default now(),
  actualizado_at timestamptz not null default now(),
  archivado_at timestamptz,
  constraint conta_crm_regla_disparador_ok check (
    jsonb_typeof(disparador) = 'object'
    and disparador ->> 'tipo' in ('entra_paso', 'cambia_campo', 'dias_sin_actividad', 'llega_fecha', 'se_crea')),
  constraint conta_crm_regla_condiciones_ok check (jsonb_typeof(condiciones) = 'array'),
  constraint conta_crm_regla_acciones_ok check (jsonb_typeof(acciones) = 'array' and jsonb_array_length(acciones) between 1 and 20)
);
create index if not exists conta_crm_regla_cuenta_idx on public.conta_crm_regla (account_id, objeto_id) where archivado_at is null;
comment on table public.conta_crm_regla is 'CRM03 · Las automatizaciones: cuando (disparador), si (condiciones), entonces (acciones). Se crean apagadas.';

-- ── 3 · Las ejecuciones ────────────────────────────────────────────────────────────────────────────────────────────

create table if not exists public.conta_crm_ejecucion (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  regla_id uuid not null references public.conta_crm_regla(id) on delete cascade,
  registro_id uuid not null references public.conta_crm_registro(id) on delete cascade,
  -- Qué la disparó: 'evento:<id>', 'sin_actividad:<fecha>', 'fecha:<valor>'. Con regla y ficha, no se repite.
  clave text not null,
  estado text not null default 'pendiente' check (estado in ('pendiente', 'esperando', 'hecha', 'revisar', 'cancelada')),
  -- La acción por la que va (0 = la primera).
  paso int not null default 0,
  despertar_at timestamptz not null default now(),
  intentos int not null default 0,
  error text,
  -- Lo que ha hecho, acción a acción: [{"paso", "tipo", "ok", "nota", "at"}].
  rastro jsonb not null default '[]'::jsonb,
  creado_at timestamptz not null default now(),
  actualizado_at timestamptz not null default now(),
  constraint conta_crm_ejecucion_clave_key unique (regla_id, registro_id, clave)
);
create index if not exists conta_crm_ejecucion_lista_idx on public.conta_crm_ejecucion (despertar_at) where estado in ('pendiente', 'esperando');
create index if not exists conta_crm_ejecucion_registro_idx on public.conta_crm_ejecucion (registro_id, creado_at desc);
create index if not exists conta_crm_ejecucion_revisar_idx on public.conta_crm_ejecucion (account_id) where estado = 'revisar';
comment on table public.conta_crm_ejecucion is
  'CRM03 · Cada vez que una automatización actúa sobre una ficha: por dónde va, cuándo despierta, sus intentos y su rastro. «revisar» = Pendiente de revisar.';

-- ── 4 · La bandeja de avisos de cada persona ───────────────────────────────────────────────────────────────────────

create table if not exists public.conta_crm_aviso (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  user_id uuid not null,
  registro_id uuid references public.conta_crm_registro(id) on delete cascade,
  regla_id uuid references public.conta_crm_regla(id) on delete set null,
  texto text not null check (length(texto) between 1 and 1000),
  creado_at timestamptz not null default now(),
  leido_at timestamptz
);
create index if not exists conta_crm_aviso_persona_idx on public.conta_crm_aviso (user_id, creado_at desc) where leido_at is null;
comment on table public.conta_crm_aviso is 'CRM03 · «Avisar a una persona»: su bandeja en el CRM (las notificaciones del móvil llegan con la app).';

-- ── 5 · Permisos ───────────────────────────────────────────────────────────────────────────────────────────────────

alter table public.conta_crm_ajuste enable row level security;
drop policy if exists conta_crm_ajuste_leer on public.conta_crm_ajuste;
create policy conta_crm_ajuste_leer on public.conta_crm_ajuste for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));
drop policy if exists conta_crm_ajuste_admin on public.conta_crm_ajuste;
create policy conta_crm_ajuste_admin on public.conta_crm_ajuste for all to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]) and (select public._conta_crm_mi_rol()) = 'administrador')
  with check (account_id = any ((select public.current_user_account_ids())::uuid[]) and (select public._conta_crm_mi_rol()) = 'administrador');

-- Las reglas las ve toda la cuenta; las cambian el administrador y el encargado (diseño, «Permisos»).
alter table public.conta_crm_regla enable row level security;
drop policy if exists conta_crm_regla_leer on public.conta_crm_regla;
create policy conta_crm_regla_leer on public.conta_crm_regla for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));
drop policy if exists conta_crm_regla_cambiar on public.conta_crm_regla;
create policy conta_crm_regla_cambiar on public.conta_crm_regla for all to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]) and (select public._conta_crm_mi_rol()) in ('administrador', 'encargado'))
  with check (account_id = any ((select public.current_user_account_ids())::uuid[]) and (select public._conta_crm_mi_rol()) in ('administrador', 'encargado'));

-- Las ejecuciones se ven si se ve su ficha; solo las escribe el trabajador (y «reintentar»).
alter table public.conta_crm_ejecucion enable row level security;
drop policy if exists conta_crm_ejecucion_ver on public.conta_crm_ejecucion;
create policy conta_crm_ejecucion_ver on public.conta_crm_ejecucion for select to authenticated
  using (exists (select 1 from public.conta_crm_registro r where r.id = registro_id));

alter table public.conta_crm_aviso enable row level security;
drop policy if exists conta_crm_aviso_mio on public.conta_crm_aviso;
create policy conta_crm_aviso_mio on public.conta_crm_aviso for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]) and user_id = (select auth.uid()));
drop policy if exists conta_crm_aviso_leido on public.conta_crm_aviso;
create policy conta_crm_aviso_leido on public.conta_crm_aviso for update to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]) and user_id = (select auth.uid()))
  with check (account_id = any ((select public.current_user_account_ids())::uuid[]) and user_id = (select auth.uid()));

revoke all on public.conta_crm_ajuste from anon, authenticated;
revoke all on public.conta_crm_regla from anon, authenticated;
revoke all on public.conta_crm_ejecucion from anon, authenticated;
revoke all on public.conta_crm_aviso from anon, authenticated;
grant all on public.conta_crm_ajuste, public.conta_crm_regla, public.conta_crm_ejecucion, public.conta_crm_aviso to service_role;
grant select, insert, update on public.conta_crm_ajuste, public.conta_crm_regla to authenticated;
grant select on public.conta_crm_ejecucion to authenticated;
grant select on public.conta_crm_aviso to authenticated;
grant update (leido_at) on public.conta_crm_aviso to authenticated;

-- ── 6 · Las reglas se guardan bien formadas ────────────────────────────────────────────────────────────────────────

create or replace function public._conta_crm_regla_antes() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  a jsonb;
  c jsonb;
  d jsonb := new.disparador;
begin
  if not exists (select 1 from public.conta_crm_objeto o where o.id = new.objeto_id and o.account_id = new.account_id) then
    raise exception 'CRM: ese tipo de ficha no es de esta cuenta.' using errcode = '23503';
  end if;
  if d ->> 'tipo' = 'entra_paso' and not exists (
       select 1 from public.conta_crm_paso p join public.conta_crm_embudo e on e.id = p.embudo_id
        where p.id::text = d ->> 'paso_id' and e.objeto_id = new.objeto_id) then
    raise exception 'CRM: «entra en el paso» necesita un paso de este tipo de ficha.' using errcode = '22023';
  end if;
  if d ->> 'tipo' = 'cambia_campo' and coalesce(d ->> 'campo', '') = '' then
    raise exception 'CRM: «cambia un campo» necesita el campo.' using errcode = '22023';
  end if;
  if d ->> 'tipo' = 'dias_sin_actividad' and coalesce((d ->> 'dias')::int, 0) not between 1 and 365 then
    raise exception 'CRM: «días sin actividad» va de 1 a 365.' using errcode = '22023';
  end if;
  if d ->> 'tipo' = 'llega_fecha' and coalesce(d ->> 'campo', '') = '' then
    raise exception 'CRM: «llega una fecha» necesita el campo de la fecha.' using errcode = '22023';
  end if;
  for c in select x from jsonb_array_elements(new.condiciones) x loop
    if coalesce(c ->> 'campo', '') = '' or coalesce(c ->> 'op', '') not in ('igual', 'distinto', 'vacio', 'no_vacio', 'mayor', 'menor', 'contiene') then
      raise exception 'CRM: una condición necesita su campo y una de estas: igual, distinto, vacio, no_vacio, mayor, menor, contiene.' using errcode = '22023';
    end if;
  end loop;
  for a in select x from jsonb_array_elements(new.acciones) x loop
    case a ->> 'tipo'
      when 'crear_tarea' then
        if coalesce(trim(a ->> 'titulo'), '') = '' then raise exception 'CRM: «crear tarea» necesita el título.' using errcode = '22023'; end if;
      when 'mover' then
        if not exists (select 1 from public.conta_crm_paso p join public.conta_crm_embudo e on e.id = p.embudo_id
                        where p.id::text = a ->> 'paso_id' and e.objeto_id = new.objeto_id) then
          raise exception 'CRM: «mover de paso» necesita un paso de este tipo de ficha.' using errcode = '22023';
        end if;
      when 'asignar' then
        if not exists (select 1 from public.user_profiles u where u.user_id::text = a ->> 'user_id' and u.account_id = new.account_id) then
          raise exception 'CRM: «asignar» necesita una persona de esta cuenta.' using errcode = '22023';
        end if;
      when 'esperar' then
        if coalesce((a ->> 'dias')::numeric, 0) <= 0 or (a ->> 'dias')::numeric > 365 then
          raise exception 'CRM: «esperar» va de más de 0 a 365 días.' using errcode = '22023';
        end if;
      when 'avisar' then
        if coalesce(trim(a ->> 'texto'), '') = '' then raise exception 'CRM: «avisar» necesita el texto.' using errcode = '22023'; end if;
        if a ? 'user_id' and not exists (select 1 from public.user_profiles u where u.user_id::text = a ->> 'user_id' and u.account_id = new.account_id) then
          raise exception 'CRM: «avisar» necesita una persona de esta cuenta.' using errcode = '22023';
        end if;
      when 'mandar_mensaje' then
        if coalesce(a ->> 'canal', '') not in ('whatsapp', 'correo') or (coalesce(trim(a ->> 'texto'), '') = '' and a -> 'plantilla' is null) then
          raise exception 'CRM: «mandar mensaje» necesita el canal (whatsapp o correo) y el texto o la plantilla.' using errcode = '22023';
        end if;
      else
        raise exception 'CRM: acción desconocida: %.', coalesce(a ->> 'tipo', '(vacía)') using errcode = '22023';
    end case;
  end loop;
  if tg_op = 'INSERT' then new.creada_por := coalesce(new.creada_por, auth.uid()); end if;
  if new.activa and (tg_op = 'INSERT' or not old.activa) then
    new.desde_evento := (select coalesce(max(x.id), 0) from public.conta_crm_evento x);
  end if;
  if tg_op = 'UPDATE' and new.account_id is distinct from old.account_id then
    raise exception 'CRM: una regla no cambia de cuenta.' using errcode = '42501';
  end if;
  new.actualizado_at := now();
  return new;
end $$;
drop trigger if exists conta_crm_regla_antes on public.conta_crm_regla;
create trigger conta_crm_regla_antes before insert or update on public.conta_crm_regla
  for each row execute function public._conta_crm_regla_antes();

-- ── 7 · Qué casa: el valor de un campo, las condiciones y el disparador ─────────────────────────────────────────────

-- El valor de un campo de la ficha: «datos.<clave>» para los de la plantilla, el nombre de la columna para los fijos.
create or replace function public._conta_crm_valor(p_ficha jsonb, p_campo text) returns jsonb
language sql immutable set search_path = public as $$
  select case when p_campo like 'datos.%' then p_ficha -> 'datos' -> substr(p_campo, 7) else p_ficha -> p_campo end
$$;

create or replace function public._conta_crm_cumple_una(p_ficha jsonb, p_cond jsonb) returns boolean
language plpgsql immutable set search_path = public as $$
declare
  v jsonb := public._conta_crm_valor(p_ficha, p_cond ->> 'campo');
  t text := case when v is null or v = 'null'::jsonb then null when jsonb_typeof(v) = 'string' then v #>> '{}' else v::text end;
  w text := case when p_cond -> 'valor' is null or p_cond -> 'valor' = 'null'::jsonb then null
                 when jsonb_typeof(p_cond -> 'valor') = 'string' then p_cond ->> 'valor' else (p_cond -> 'valor')::text end;
begin
  case p_cond ->> 'op'
    when 'vacio' then return t is null or t = '';
    when 'no_vacio' then return t is not null and t <> '';
    when 'igual' then return t is not distinct from w;
    when 'distinto' then return t is distinct from w;
    when 'contiene' then return t is not null and w is not null and lower(t) like '%' || lower(w) || '%';
    when 'mayor', 'menor' then
      if t is null or w is null then return false; end if;
      if t ~ '^-?[0-9]+(\.[0-9]+)?$' and w ~ '^-?[0-9]+(\.[0-9]+)?$' then
        return case when p_cond ->> 'op' = 'mayor' then t::numeric > w::numeric else t::numeric < w::numeric end;
      end if;
      return case when p_cond ->> 'op' = 'mayor' then t > w else t < w end;
    else return false;
  end case;
end $$;

create or replace function public._conta_crm_cumple(p_ficha jsonb, p_condiciones jsonb) returns boolean
language sql immutable set search_path = public as $$
  select coalesce(bool_and(public._conta_crm_cumple_una(p_ficha, c)), true) from jsonb_array_elements(coalesce(p_condiciones, '[]'::jsonb)) c
$$;

-- ¿Este evento dispara esta regla? Lo que hizo la propia regla no la vuelve a disparar (sin bucles).
create or replace function public._conta_crm_casa(p_disparador jsonb, p_regla uuid, p_tipo text, p_datos jsonb) returns boolean
language sql immutable set search_path = public as $$
  select coalesce(p_datos ->> 'regla_id', '') is distinct from p_regla::text and case p_disparador ->> 'tipo'
    when 'se_crea' then p_tipo = 'registro_creado'
    when 'entra_paso' then (p_tipo = 'paso_cambiado' and p_datos ->> 'a' = p_disparador ->> 'paso_id')
                        or (p_tipo = 'registro_creado' and p_datos ->> 'paso_id' = p_disparador ->> 'paso_id')
    when 'cambia_campo' then p_tipo = 'campo_cambiado' and coalesce(p_datos -> 'campos', '[]'::jsonb) ? (p_disparador ->> 'campo')
    else false end
$$;

-- ── 8 · Hacer una acción (la usan el trabajador y, en modo prueba, la descripción) ──────────────────────────────────

-- Hace la acción p_i de la ejecución sobre la ficha. Devuelve la nota para el rastro; si es «esperar», devuelve
-- 'esperar:<segundos>'. Lanza excepción si no puede (la captura el trabajador y reintenta).
create or replace function public._conta_crm_hacer(p_e public.conta_crm_ejecucion, p_regla public.conta_crm_regla, p_a jsonb)
returns text language plpgsql volatile security definer set search_path = public as $$
declare
  r public.conta_crm_registro;
  v_paso public.conta_crm_paso;
  v_user uuid;
  v_ajuste public.conta_crm_ajuste;
  v_enviados int;
begin
  select * into r from public.conta_crm_registro where id = p_e.registro_id;
  case p_a ->> 'tipo'
    when 'crear_tarea' then
      v_user := case when coalesce(p_a ->> 'responsable', 'responsable') = 'responsable' then r.responsable_id else (p_a ->> 'responsable')::uuid end;
      insert into public.conta_crm_tarea (account_id, registro_id, titulo, vence_at, responsable_id, regla_id)
      values (r.account_id, r.id, p_a ->> 'titulo',
              case when p_a ? 'dias_vence' then now() + make_interval(days => (p_a ->> 'dias_vence')::int) end, v_user, p_regla.id);
      return 'tarea «' || (p_a ->> 'titulo') || '»';
    when 'mover' then
      select * into v_paso from public.conta_crm_paso where id = (p_a ->> 'paso_id')::uuid and archivado_at is null;
      if v_paso.id is null then raise exception 'El paso de destino ya no existe.'; end if;
      if r.paso_id is not distinct from v_paso.id then return 'ya estaba en «' || v_paso.nombre || '»'; end if;
      update public.conta_crm_registro set embudo_id = v_paso.embudo_id, paso_id = v_paso.id where id = r.id;
      return 'movida a «' || v_paso.nombre || '»';
    when 'asignar' then
      update public.conta_crm_registro set responsable_id = (p_a ->> 'user_id')::uuid where id = r.id;
      return 'asignada';
    when 'esperar' then
      return 'esperar:' || round((p_a ->> 'dias')::numeric * 86400)::text;
    when 'avisar' then
      v_user := coalesce((p_a ->> 'user_id')::uuid, r.responsable_id);
      if v_user is null then return 'sin nadie a quien avisar (la ficha no tiene responsable)'; end if;
      insert into public.conta_crm_aviso (account_id, user_id, registro_id, regla_id, texto)
      values (r.account_id, v_user, r.id, p_regla.id, p_a ->> 'texto');
      return 'aviso a una persona';
    when 'mandar_mensaje' then
      select * into v_ajuste from public.conta_crm_ajuste where account_id = r.account_id;
      if not coalesce(v_ajuste.mensajes_encendido, false) then
        return 'no enviado: los mensajes automáticos están apagados en esta cuenta';
      end if;
      if to_regprocedure('public.conta_crm_mandar_mensaje(uuid,text,jsonb,text)') is null then
        return 'no enviado: el envío de WhatsApp y correo aún no está instalado';
      end if;
      select count(*) into v_enviados from public.conta_crm_actividad a
       where a.account_id = r.account_id and a.tipo in ('wa_salida', 'correo_salida') and a.regla_id is not null
         and a.at > now() - interval '1 hour';
      if v_enviados >= coalesce(v_ajuste.tope_mensajes_hora, 60) then
        raise exception 'Tope de % mensajes automáticos por hora alcanzado: se reintenta más tarde.', coalesce(v_ajuste.tope_mensajes_hora, 60);
      end if;
      perform public.conta_crm_mandar_mensaje(r.id, p_a ->> 'canal', p_a -> 'plantilla', p_a ->> 'texto');
      return 'mensaje por ' || (p_a ->> 'canal');
    else
      raise exception 'Acción desconocida: %.', p_a ->> 'tipo';
  end case;
end $$;

-- ── 9 · El trabajador ──────────────────────────────────────────────────────────────────────────────────────────────

-- Lleva una ejecución tan lejos como pueda ahora mismo. Cada acción, en su subtransacción.
create or replace function public._conta_crm_ejecutar(p_id uuid) returns text
language plpgsql volatile security definer set search_path = public as $$
declare
  e public.conta_crm_ejecucion;
  g public.conta_crm_regla;
  r public.conta_crm_registro;
  v_nota text;
  v_i int;
  v_n int;
  v_err text;
begin
  select * into e from public.conta_crm_ejecucion where id = p_id and estado in ('pendiente', 'esperando') for update skip locked;
  if e.id is null then return 'ocupada'; end if;
  select * into g from public.conta_crm_regla where id = e.regla_id;
  select * into r from public.conta_crm_registro where id = e.registro_id;
  if r.archivado_at is not null or g.archivado_at is not null or not g.activa then
    update public.conta_crm_ejecucion set estado = 'cancelada', actualizado_at = now(),
      error = case when r.archivado_at is not null then 'La ficha está archivada.' else 'La regla está apagada o archivada.' end
     where id = e.id;
    return 'cancelada';
  end if;
  if exists (select 1 from public.conta_crm_ajuste a where a.account_id = e.account_id and a.pausadas) then return 'pausada'; end if;
  perform set_config('conta_crm.origen', 'automatizacion', true);
  perform set_config('conta_crm.regla', g.id::text, true);
  v_n := jsonb_array_length(g.acciones);
  v_i := e.paso;
  while v_i < v_n loop
    begin
      v_nota := public._conta_crm_hacer(e, g, g.acciones -> v_i);
    exception when others then
      get stacked diagnostics v_err = message_text;
      update public.conta_crm_ejecucion
         set intentos = intentos + 1, error = v_err, actualizado_at = now(),
             estado = case when intentos + 1 >= 5 then 'revisar' else 'pendiente' end,
             despertar_at = now() + make_interval(mins => (2 ^ (intentos + 1))::int),
             paso = v_i,
             rastro = rastro || jsonb_build_array(jsonb_build_object('paso', v_i, 'tipo', g.acciones -> v_i ->> 'tipo', 'ok', false,
                                                                     'nota', v_err, 'at', now()))
       where id = e.id;
      perform set_config('conta_crm.origen', '', true);
      perform set_config('conta_crm.regla', '', true);
      return 'fallo';
    end;
    if v_nota like 'esperar:%' then
      update public.conta_crm_ejecucion
         set estado = 'esperando', paso = v_i + 1, intentos = 0, error = null, actualizado_at = now(),
             despertar_at = now() + make_interval(secs => substr(v_nota, 9)::int),
             rastro = rastro || jsonb_build_array(jsonb_build_object('paso', v_i, 'tipo', 'esperar', 'ok', true,
                                                                     'nota', 'hasta ' || to_char((now() + make_interval(secs => substr(v_nota, 9)::int)) at time zone 'Europe/Madrid', 'DD/MM HH24:MI'), 'at', now()))
       where id = e.id;
      perform set_config('conta_crm.origen', '', true);
      perform set_config('conta_crm.regla', '', true);
      return 'esperando';
    end if;
    update public.conta_crm_ejecucion
       set paso = v_i + 1, intentos = 0, error = null, actualizado_at = now(),
           rastro = rastro || jsonb_build_array(jsonb_build_object('paso', v_i, 'tipo', g.acciones -> v_i ->> 'tipo', 'ok', true, 'nota', v_nota, 'at', now()))
     where id = e.id;
    v_i := v_i + 1;
  end loop;
  update public.conta_crm_ejecucion set estado = 'hecha', actualizado_at = now() where id = e.id;
  perform set_config('conta_crm.origen', '', true);
  perform set_config('conta_crm.regla', '', true);
  return 'hecha';
end $$;

-- Recoge los eventos nuevos, abre sus ejecuciones y lleva adelante las que tocan. Solo el servidor (pg_cron).
-- Devuelve cuántos eventos, cuántas ejecuciones abiertas y cuántas llevadas.
create or replace function public.conta_crm_trabajar(p_lote int default 500) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  ev record;
  v_eventos int := 0;
  v_abiertas int := 0;
  v_llevadas int := 0;
  v_n int;
  v_id uuid;
begin
  if auth.uid() is not null then raise exception 'CRM: el trabajador lo lanza el servidor.' using errcode = '42501'; end if;
  for ev in
    select x.* from public.conta_crm_evento x
     where x.procesado_at is null
       and not exists (select 1 from public.conta_crm_ajuste a where a.account_id = x.account_id and a.pausadas)
     order by x.id limit p_lote for update skip locked
  loop
    v_eventos := v_eventos + 1;
    if ev.registro_id is not null then
      insert into public.conta_crm_ejecucion (account_id, regla_id, registro_id, clave)
      select ev.account_id, g.id, ev.registro_id, 'evento:' || ev.id
        from public.conta_crm_regla g
        join public.conta_crm_registro r on r.id = ev.registro_id and r.archivado_at is null
       where g.account_id = ev.account_id and g.activa and g.archivado_at is null and g.objeto_id = r.objeto_id
         and ev.id > g.desde_evento
         and public._conta_crm_casa(g.disparador, g.id, ev.tipo, ev.datos)
         and public._conta_crm_cumple(to_jsonb(r), g.condiciones)
      on conflict (regla_id, registro_id, clave) do nothing;
      get diagnostics v_n = row_count;
      v_abiertas := v_abiertas + v_n;
    end if;
    update public.conta_crm_evento set procesado_at = now(), intentos = intentos + 1 where id = ev.id;
  end loop;
  for v_id in
    select e.id from public.conta_crm_ejecucion e
     where e.estado in ('pendiente', 'esperando') and e.despertar_at <= now()
     order by e.despertar_at limit p_lote
  loop
    if public._conta_crm_ejecutar(v_id) <> 'ocupada' then v_llevadas := v_llevadas + 1; end if;
  end loop;
  return jsonb_build_object('eventos', v_eventos, 'abiertas', v_abiertas, 'llevadas', v_llevadas);
end $$;
comment on function public.conta_crm_trabajar(int) is
  'CRM03 · El trabajador de las automatizaciones (pg_cron): eventos → ejecuciones (una por regla, ficha y disparo) → acciones, con reintentos y «Pendiente de revisar».';

-- Los disparadores de tiempo: «N días sin actividad» (una vez por cada racha sin actividad) y «llega una fecha» (una
-- vez por cada valor de la fecha, el día que toca o el siguiente, en hora de Madrid). Solo el servidor (pg_cron).
create or replace function public.conta_crm_barrer() returns int
language plpgsql volatile security definer set search_path = public as $$
declare
  g public.conta_crm_regla;
  v_hoy date := (now() at time zone 'Europe/Madrid')::date;
  v_n int;
  v_total int := 0;
begin
  if auth.uid() is not null then raise exception 'CRM: el barrido lo lanza el servidor.' using errcode = '42501'; end if;
  for g in
    select x.* from public.conta_crm_regla x
     where x.activa and x.archivado_at is null and x.disparador ->> 'tipo' in ('dias_sin_actividad', 'llega_fecha')
       and not exists (select 1 from public.conta_crm_ajuste a where a.account_id = x.account_id and a.pausadas)
  loop
    if g.disparador ->> 'tipo' = 'dias_sin_actividad' then
      insert into public.conta_crm_ejecucion (account_id, regla_id, registro_id, clave)
      select g.account_id, g.id, r.id, 'sin_actividad:' || r.ultima_actividad_at::text
        from public.conta_crm_registro r
        left join public.conta_crm_paso p on p.id = r.paso_id
       where r.account_id = g.account_id and r.objeto_id = g.objeto_id and r.archivado_at is null and p.cierre is null
         and r.ultima_actividad_at <= now() - make_interval(days => (g.disparador ->> 'dias')::int)
         and public._conta_crm_cumple(to_jsonb(r), g.condiciones)
      on conflict (regla_id, registro_id, clave) do nothing;
    else
      insert into public.conta_crm_ejecucion (account_id, regla_id, registro_id, clave)
      select g.account_id, g.id, r.id, 'fecha:' || (public._conta_crm_valor(to_jsonb(r), g.disparador ->> 'campo') #>> '{}')
        from public.conta_crm_registro r
       where r.account_id = g.account_id and r.objeto_id = g.objeto_id and r.archivado_at is null
         and (public._conta_crm_valor(to_jsonb(r), g.disparador ->> 'campo') #>> '{}') ~ '^\d{4}-\d{2}-\d{2}'
         and left(public._conta_crm_valor(to_jsonb(r), g.disparador ->> 'campo') #>> '{}', 10)::date
             - coalesce((g.disparador ->> 'dias_antes')::int, 0) between v_hoy - 1 and v_hoy
         and public._conta_crm_cumple(to_jsonb(r), g.condiciones)
      on conflict (regla_id, registro_id, clave) do nothing;
    end if;
    get diagnostics v_n = row_count;
    v_total := v_total + v_n;
  end loop;
  return v_total;
end $$;

-- ── 10 · Para las pantallas ────────────────────────────────────────────────────────────────────────────────────────

-- «Probar con esta ficha»: qué haría una regla (p_regla: la guardada, {"id": …}, o una sin guardar, {"disparador",
-- "condiciones", "acciones"}) sobre una ficha que quien llama puede ver. NO escribe nada.
create or replace function public.conta_crm_probar_regla(p_registro uuid, p_regla jsonb)
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare
  r public.conta_crm_registro;
  v_regla jsonb := p_regla;
  v_ficha jsonb;
  c jsonb;
  a jsonb;
  v_conds jsonb := '[]'::jsonb;
  v_acc jsonb := '[]'::jsonb;
  v_nota text;
  v_nombre text;
begin
  select * into r from public.conta_crm_registro where id = p_registro;
  if r.id is null then raise exception 'CRM: esa ficha no existe o no la puedes ver.' using errcode = 'P0002'; end if;
  if p_regla ? 'id' then
    select to_jsonb(g) into v_regla from public.conta_crm_regla g where g.id = (p_regla ->> 'id')::uuid and g.account_id = r.account_id;
    if v_regla is null then raise exception 'CRM: esa regla no existe en esta cuenta.' using errcode = 'P0002'; end if;
  end if;
  v_ficha := to_jsonb(r);
  for c in select x from jsonb_array_elements(coalesce(v_regla -> 'condiciones', '[]'::jsonb)) x loop
    v_conds := v_conds || jsonb_build_array(c || jsonb_build_object('tiene', public._conta_crm_valor(v_ficha, c ->> 'campo'),
                                                                    'cumple', public._conta_crm_cumple_una(v_ficha, c)));
  end loop;
  for a in select x from jsonb_array_elements(coalesce(v_regla -> 'acciones', '[]'::jsonb)) x loop
    v_nota := case a ->> 'tipo'
      when 'crear_tarea' then 'Crearía la tarea «' || (a ->> 'titulo') || '»'
                              || case when a ? 'dias_vence' then ' para dentro de ' || (a ->> 'dias_vence') || ' días' else '' end
      when 'mover' then 'Movería la ficha a «' || coalesce((select p.nombre from public.conta_crm_paso p where p.id::text = a ->> 'paso_id'), '?') || '»'
      when 'asignar' then 'La asignaría a otra persona'
      when 'esperar' then 'Esperaría ' || (a ->> 'dias') || ' días'
      when 'avisar' then case when coalesce(a ->> 'user_id', r.responsable_id::text) is null then 'No avisaría a nadie: la ficha no tiene responsable'
                              else 'Avisaría: «' || (a ->> 'texto') || '»' end
      when 'mandar_mensaje' then
        case when not coalesce((select j.mensajes_encendido from public.conta_crm_ajuste j where j.account_id = r.account_id), false)
             then 'No mandaría nada: los mensajes automáticos están apagados'
             when r.telefono is null and a ->> 'canal' = 'whatsapp' then 'No podría mandar el WhatsApp: la ficha no tiene teléfono'
             when r.correo is null and a ->> 'canal' = 'correo' then 'No podría mandar el correo: la ficha no tiene correo'
             else 'Mandaría por ' || (a ->> 'canal') || ': «' || coalesce(a ->> 'texto', 'plantilla') || '»' end
      else 'Acción desconocida' end;
    v_acc := v_acc || jsonb_build_array(jsonb_build_object('tipo', a ->> 'tipo', 'haria', v_nota));
  end loop;
  select p.nombre into v_nombre from public.conta_crm_paso p where p.id = r.paso_id;
  return jsonb_build_object(
    'ficha', jsonb_build_object('id', r.id, 'titulo', r.titulo, 'paso', v_nombre),
    'cumple', coalesce((select bool_and((x ->> 'cumple')::boolean) from jsonb_array_elements(v_conds) x), true),
    'condiciones', v_conds,
    'acciones', v_acc,
    'sin_efectos', true);
end $$;
comment on function public.conta_crm_probar_regla(uuid, jsonb) is 'CRM03 · «Probar con esta ficha»: qué haría una regla sobre una ficha, sin escribir nada.';

-- Volver a intentar una ejecución «Pendiente de revisar» (administrador o encargado).
create or replace function public.conta_crm_reintentar(p_ejecucion uuid) returns void
language plpgsql volatile security definer set search_path = public as $$
declare
  v_cuenta uuid;
begin
  select account_id into v_cuenta from public.conta_crm_ejecucion where id = p_ejecucion and estado = 'revisar';
  if v_cuenta is null then raise exception 'CRM: esa ejecución no está pendiente de revisar.' using errcode = 'P0002'; end if;
  if auth.uid() is not null and not (public.belongs_to_account(v_cuenta) and public._conta_crm_mi_rol() in ('administrador', 'encargado')) then
    raise exception 'CRM: solo un administrador o un encargado reintenta una automatización.' using errcode = '42501';
  end if;
  update public.conta_crm_ejecucion set estado = 'pendiente', intentos = 0, despertar_at = now(), actualizado_at = now()
   where id = p_ejecucion;
end $$;

-- El panel de salud: lo que espera, lo más antiguo y lo que hay que revisar (servidor o administrador).
create or replace function public.conta_crm_salud(p_cuenta uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is not null and (p_cuenta is null or not public._conta_crm_es_admin(p_cuenta)) then
    raise exception 'CRM: la salud de las automatizaciones la ve un administrador.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'eventos_sin_procesar', (select count(*) from public.conta_crm_evento where procesado_at is null and (p_cuenta is null or account_id = p_cuenta)),
    'evento_mas_antiguo_s', (select coalesce(extract(epoch from now() - min(at))::int, 0) from public.conta_crm_evento
                              where procesado_at is null and (p_cuenta is null or account_id = p_cuenta)),
    'ejecuciones_en_marcha', (select count(*) from public.conta_crm_ejecucion where estado in ('pendiente', 'esperando') and (p_cuenta is null or account_id = p_cuenta)),
    'pendientes_de_revisar', (select count(*) from public.conta_crm_ejecucion where estado = 'revisar' and (p_cuenta is null or account_id = p_cuenta)));
end $$;

revoke all on function public._conta_crm_regla_antes() from public, anon, authenticated;
revoke all on function public._conta_crm_hacer(public.conta_crm_ejecucion, public.conta_crm_regla, jsonb) from public, anon, authenticated;
revoke all on function public._conta_crm_ejecutar(uuid) from public, anon, authenticated;
revoke all on function public.conta_crm_trabajar(int) from public, anon, authenticated;
revoke all on function public.conta_crm_barrer() from public, anon, authenticated;
grant execute on function public.conta_crm_trabajar(int) to service_role;
grant execute on function public.conta_crm_barrer() to service_role;
revoke all on function public.conta_crm_probar_regla(uuid, jsonb) from public, anon;
grant execute on function public.conta_crm_probar_regla(uuid, jsonb) to authenticated, service_role;
revoke all on function public.conta_crm_reintentar(uuid) from public, anon;
grant execute on function public.conta_crm_reintentar(uuid) to authenticated, service_role;
revoke all on function public.conta_crm_salud(uuid) from public, anon;
grant execute on function public.conta_crm_salud(uuid) to authenticated, service_role;

-- ── 11 · pg_cron (si lo hay): el trabajador cada 20 s (o cada minuto) y el barrido cada 10 minutos ───────────────────
do $$
begin
  if to_regclass('cron.job') is not null and exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-crm-trabajar') then perform cron.unschedule('conta-crm-trabajar'); end if;
    begin
      perform cron.schedule('conta-crm-trabajar', '20 seconds', $cron$select public.conta_crm_trabajar()$cron$);
    exception when others then
      perform cron.schedule('conta-crm-trabajar', '* * * * *', $cron$select public.conta_crm_trabajar()$cron$);
    end;
    if exists (select 1 from cron.job where jobname = 'conta-crm-barrer') then perform cron.unschedule('conta-crm-barrer'); end if;
    perform cron.schedule('conta-crm-barrer', '*/10 * * * *', $cron$select public.conta_crm_barrer()$cron$);
  end if;
end $$;

-- ── 12 · Encaje con los permisos de ERP10 (si están), solo en las tablas de este fichero ────────────────────────────
do $$
declare
  t text;
begin
  if to_regprocedure('public._acc_clasificar()') is not null then
    perform public._acc_clasificar();
  end if;
  if to_regprocedure('public._acc_politica_poner(text)') is not null then
    for t in select r.recurso from public.conta_acceso_recurso r
              where r.tipo = 'tabla' and r.propia
                and r.recurso in ('conta_crm_ajuste', 'conta_crm_regla', 'conta_crm_ejecucion', 'conta_crm_aviso') loop
      perform public._acc_politica_poner(t);
    end loop;
  end if;
end $$;
