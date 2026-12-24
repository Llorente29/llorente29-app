-- supabase/migrations/20261224T1210_fpf90x_emb11_citas.sql
--
-- EMB11 · CITAS: EL CLIENTE ELIGE HUECO DESDE UN ENLACE, Y EL CALENDARIO DE CADA UNO (Julio, 23/12: «organiza tú»; las reservas de su Bitrix24).
--   · AÑADE conta_crm_agenda (qué se reserva, con quién y qué horario), conta_crm_cita (las citas), conta_crm_calendario (el enlace del calendario de cada
--     persona, y el de su Google u Outlook) y conta_crm_ocupado (a qué horas está ocupada, sin decir en qué).
--   · Un hueco se ofrece si está en el horario de la agenda y alguna de sus personas está libre: sin otra cita, sin nada en su Google u Outlook, sin
--     vacaciones, dentro de su horario (_conta_crm_fuera) y no en festivo. Al reservar se mira otra vez, de uno en uno: no hay dos citas a la vez.
--   · Reservar crea la ficha o va a la suya, deja la cita, su tarea y el aviso. El cliente la anula o la cambia desde su enlace.
--   · La confirmación y el recordatorio salen por correo solo si la agenda lo pide.
--   · La página pública no enseña nada de ninguna ficha, ni quién está ocupado ni por qué.
-- Aplicar esto no manda nada ni abre ninguna agenda: la crea un administrador del CRM. No cambia ninguna función de hoy ni ninguna fila.
-- Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261224T1210_fpf90x_emb11_citas.down.sql

-- ── 1 · Las tablas ──
create table if not exists public.conta_crm_agenda (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  embudo_id uuid not null references public.conta_crm_embudo(id) on delete cascade,
  paso_id uuid not null references public.conta_crm_paso(id) on delete cascade,
  nombre text not null check (length(btrim(nombre)) between 1 and 80),
  titulo text not null check (length(btrim(titulo)) between 1 and 120),
  texto text check (length(texto) <= 1000),
  minutos int not null check (minutos between 10 and 240),
  margen int not null default 0 check (margen between 0 and 120),
  antelacion_horas int not null default 12 check (antelacion_horas between 0 and 720),
  dias_vista int not null default 30 check (dias_vista between 1 and 90),
  sitio text not null default 'llamada' check (sitio in ('llamada', 'oficina', 'video')),
  -- La dirección de la oficina o el enlace de la videollamada.
  donde text check (length(donde) <= 300),
  personas uuid[] not null check (cardinality(personas) between 1 and 30),
  -- [{"dia": 1..7, "desde": "09:00", "hasta": "14:00"}]
  horario jsonb not null check (jsonb_typeof(horario) = 'array'),
  confirmar boolean not null default true,
  recordar boolean not null default true,
  base text not null check (base ~ '^https?://[^/[:space:]]+$'),
  token text not null unique default replace(gen_random_uuid()::text, '-', '') check (token ~ '^[0-9a-f]{32}$'),
  activa boolean not null default true,
  creado_por uuid,
  creado_at timestamptz not null default now(),
  archivado_at timestamptz
);
create index if not exists conta_crm_agenda_cuenta on public.conta_crm_agenda (account_id) where archivado_at is null;
comment on table public.conta_crm_agenda is 'EMB11 · Lo que un cliente puede reservar desde un enlace: cuánto dura, con quién y a qué horas.';

create table if not exists public.conta_crm_cita (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  agenda_id uuid references public.conta_crm_agenda(id) on delete set null,
  registro_id uuid references public.conta_crm_registro(id) on delete set null,
  tarea_id uuid references public.conta_crm_tarea(id) on delete set null,
  user_id uuid not null,
  desde timestamptz not null,
  hasta timestamptz not null,
  titulo text not null check (length(btrim(titulo)) between 1 and 200),
  sitio text not null check (sitio in ('llamada', 'oficina', 'video')),
  donde text check (length(donde) <= 300),
  nombre text,
  telefono text,
  correo text,
  nota text check (length(nota) <= 1000),
  origen text not null check (origen in ('cliente', 'despacho')),
  recordar boolean not null default false,
  recordada_at timestamptz,
  token text not null unique default replace(gen_random_uuid()::text, '-', '') check (token ~ '^[0-9a-f]{32}$'),
  ip text,
  anulada_at timestamptz,
  anulada_por text check (anulada_por in ('cliente', 'despacho')),
  creado_por uuid,
  creado_at timestamptz not null default now(),
  cambiado_at timestamptz not null default now(),
  check (hasta > desde)
);
create index if not exists conta_crm_cita_persona on public.conta_crm_cita (account_id, user_id, desde) where anulada_at is null;
create index if not exists conta_crm_cita_cuenta on public.conta_crm_cita (account_id, desde);
create index if not exists conta_crm_cita_registro on public.conta_crm_cita (registro_id);
create index if not exists conta_crm_cita_agenda on public.conta_crm_cita (agenda_id, creado_at desc);
create index if not exists conta_crm_cita_tarea on public.conta_crm_cita (tarea_id);
create index if not exists conta_crm_cita_recordar on public.conta_crm_cita (desde) where recordar and recordada_at is null and anulada_at is null;
comment on table public.conta_crm_cita is 'EMB11 · Las citas con clientes: cuándo, con quién, dónde y de qué ficha.';

create table if not exists public.conta_crm_calendario (
  account_id uuid not null references public.accounts(id) on delete cascade,
  user_id uuid not null,
  -- El enlace con el que su Google, Outlook o iPhone ve sus citas de Sumied.
  token text not null unique default replace(gen_random_uuid()::text, '-', '') check (token ~ '^[0-9a-f]{32}$'),
  -- El enlace secreto de su calendario de fuera: no lo devuelve ninguna función a ninguna pantalla.
  url text check (length(url) <= 1000),
  leido_at timestamptz,
  proximo_at timestamptz not null default now(),
  error text,
  primary key (account_id, user_id)
);
comment on table public.conta_crm_calendario is 'EMB11 · El calendario de cada persona: su enlace para verlo fuera, y el de su Google u Outlook para saber cuándo está ocupada.';

create table if not exists public.conta_crm_ocupado (
  account_id uuid not null,
  user_id uuid not null,
  desde timestamptz not null,
  hasta timestamptz not null,
  foreign key (account_id, user_id) references public.conta_crm_calendario(account_id, user_id) on delete cascade,
  check (hasta > desde)
);
create index if not exists conta_crm_ocupado_persona on public.conta_crm_ocupado (account_id, user_id, desde);
comment on table public.conta_crm_ocupado is 'EMB11 · A qué horas está ocupada una persona en su Google u Outlook. Solo las horas: ni el título ni con quién.';

alter table public.conta_crm_agenda enable row level security;
alter table public.conta_crm_cita enable row level security;
alter table public.conta_crm_calendario enable row level security;
alter table public.conta_crm_ocupado enable row level security;
revoke all on public.conta_crm_agenda, public.conta_crm_cita, public.conta_crm_calendario, public.conta_crm_ocupado from public, anon, authenticated;
grant all on public.conta_crm_agenda, public.conta_crm_cita, public.conta_crm_calendario, public.conta_crm_ocupado to service_role;

-- ── 2 · Los huecos ──
create or replace function public._emb11_libre(p_cuenta uuid, p_user uuid, p_desde timestamptz, p_hasta timestamptz, p_margen int, p_menos uuid default null) returns boolean
language sql stable security definer set search_path = public as $$
  select not exists (select 1 from public.conta_crm_cita c where c.account_id = p_cuenta and c.user_id = p_user and c.anulada_at is null and c.id is distinct from p_menos
                        and c.desde < p_hasta + make_interval(mins => p_margen) and c.hasta > p_desde - make_interval(mins => p_margen))
     and not exists (select 1 from public.conta_crm_ocupado o where o.account_id = p_cuenta and o.user_id = p_user and o.desde < p_hasta and o.hasta > p_desde)
     and public._conta_crm_fuera(p_cuenta, p_user, p_desde) is null and public._conta_crm_fuera(p_cuenta, p_user, p_hasta - interval '1 minute') is null
$$;
revoke all on function public._emb11_libre(uuid, uuid, timestamptz, timestamptz, int, uuid) from public, anon, authenticated;

create or replace function public._emb11_huecos(p_agenda uuid, p_menos uuid default null, p_solo timestamptz default null) returns table (user_id uuid, desde timestamptz)
language sql stable security definer set search_path = public as $$
  with a as (select g.*, coalesce((select h.zona from public.conta_crm_horario_cuenta h where h.account_id = g.account_id), 'Europe/Madrid') as zona,
                    array['ES', coalesce((select f.comunidad from public.conta_despacho_festivos f where f.account_id = g.account_id), 'ES-MD')] as fiestas
               from public.conta_crm_agenda g where g.id = p_agenda),
  d as (select a.*, x.dia::date as dia from a cross join lateral generate_series((now() at time zone a.zona)::date, (now() at time zone a.zona)::date + a.dias_vista, interval '1 day') x(dia)
         where not exists (select 1 from public.tax_holiday t where t.day = x.dia::date and t.scope = any (a.fiestas))),
  s as (select d.*, (x.t at time zone d.zona) as empieza from d
          cross join lateral jsonb_array_elements(d.horario) h
          cross join lateral generate_series(d.dia + (h ->> 'desde')::time, d.dia + (h ->> 'hasta')::time - make_interval(mins => d.minutos), make_interval(mins => d.minutos + d.margen)) x(t)
         where (h ->> 'dia')::int = extract(isodow from d.dia))
  select u, s.empieza from s cross join lateral unnest(s.personas) u
   where s.empieza >= now() + make_interval(hours => s.antelacion_horas) and (p_solo is null or s.empieza = p_solo)
     and exists (select 1 from public.user_profiles p where p.user_id = u and p.account_id = s.account_id and p.active is true and p.suspended_at is null)
     and public._emb11_libre(s.account_id, u, s.empieza, s.empieza + make_interval(mins => s.minutos), s.margen, p_menos)
$$;
revoke all on function public._emb11_huecos(uuid, uuid, timestamptz) from public, anon, authenticated;

-- ── 3 · Para el despacho: las agendas ──
create or replace function public.conta_crm_agendas(p_cuenta uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.belongs_to_account(p_cuenta) then raise exception 'Esa cuenta no es la tuya.' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'nombre', g.nombre, 'titulo', g.titulo, 'texto', g.texto, 'empresa_id', g.company_id, 'embudo_id', g.embudo_id, 'paso_id', g.paso_id,
           'minutos', g.minutos, 'margen', g.margen, 'antelacion_horas', g.antelacion_horas, 'dias_vista', g.dias_vista, 'sitio', g.sitio, 'donde', g.donde, 'personas', to_jsonb(g.personas), 'horario', g.horario,
           'confirmar', g.confirmar, 'recordar', g.recordar, 'token', g.token, 'activa', g.activa,
           'citas', (select count(*) from public.conta_crm_cita c where c.agenda_id = g.id and c.anulada_at is null)) order by g.creado_at)
      from public.conta_crm_agenda g where g.account_id = p_cuenta and g.archivado_at is null), '[]'::jsonb);
end $$;
revoke all on function public.conta_crm_agendas(uuid) from public, anon;
grant execute on function public.conta_crm_agendas(uuid) to authenticated;

create or replace function public.conta_crm_agenda_guardar(p_cuenta uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid := (p ->> 'id')::uuid; h jsonb; v_h jsonb := '[]'; v_personas uuid[]; v_min int := coalesce((p ->> 'minutos')::int, 0); v_sitio text := coalesce(p ->> 'sitio', 'llamada'); v_donde text := nullif(btrim(coalesce(p ->> 'donde', '')), '');
begin
  if not public._conta_crm_es_admin(p_cuenta) then raise exception 'Solo un administrador del CRM cambia las agendas.' using errcode = '42501'; end if;
  if v_id is not null then
    perform 1 from public.conta_crm_agenda g where g.id = v_id and g.account_id = p_cuenta and g.archivado_at is null for update;
    if not found then raise exception 'Esa agenda ya no está.' using errcode = 'P0002'; end if;
  end if;
  if (p ->> 'quitar')::boolean then update public.conta_crm_agenda set archivado_at = now(), activa = false where id = v_id; return v_id; end if;
  if length(btrim(coalesce(p ->> 'nombre', ''))) not between 1 and 80 then raise exception 'Ponle un nombre a la agenda, de hasta 80 letras.' using errcode = '22023'; end if;
  if length(btrim(coalesce(p ->> 'titulo', ''))) not between 1 and 120 then raise exception 'Escribe el título que verá el cliente, de hasta 120 letras.' using errcode = '22023'; end if;
  if v_min not between 10 and 240 then raise exception 'Una cita dura entre 10 minutos y 4 horas.' using errcode = '22023'; end if;
  if v_sitio not in ('llamada', 'oficina', 'video') then raise exception 'Elige si es una llamada, en la oficina o por vídeo.' using errcode = '22023'; end if;
  if v_sitio <> 'llamada' and v_donde is null then raise exception '%', case v_sitio when 'video' then 'Escribe el enlace de la videollamada.' else 'Escribe la dirección de la oficina.' end using errcode = '22023'; end if;
  if coalesce(p ->> 'base', '') !~ '^https?://[^/[:space:]]+$' then raise exception 'Falta la dirección de Sumied para los enlaces.' using errcode = '22023'; end if;
  if not exists (select 1 from public.company co where co.id = (p ->> 'empresa_id')::uuid and co.account_id = p_cuenta) then raise exception 'Elige qué empresa recibe.' using errcode = '22023'; end if;
  if not exists (select 1 from public.conta_crm_embudo e join public.conta_crm_paso s on s.embudo_id = e.id where e.id = (p ->> 'embudo_id')::uuid and e.account_id = p_cuenta and e.archivado_at is null
       and s.id = (p ->> 'paso_id')::uuid and s.archivado_at is null and s.cierre is null) then raise exception 'Elige a qué paso va la ficha al reservar.' using errcode = '22023'; end if;
  select array_agg(distinct x::uuid) into v_personas from jsonb_array_elements_text(coalesce(p -> 'personas', '[]')) x;
  if coalesce(cardinality(v_personas), 0) = 0 then raise exception 'Elige con quién es la cita.' using errcode = '22023'; end if;
  if exists (select 1 from unnest(v_personas) u where not exists (select 1 from public.user_profiles q where q.user_id = u and q.account_id = p_cuenta)) then raise exception 'Todas las personas tienen que ser de esta cuenta.' using errcode = '22023'; end if;
  for h in select x from jsonb_array_elements(coalesce(p -> 'horario', '[]')) x loop
    if coalesce((h ->> 'dia')::int, 0) not between 1 and 7 or coalesce(h ->> 'desde', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or coalesce(h ->> 'hasta', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'Revisa las horas de la agenda.' using errcode = '22023'; end if;
    if (h ->> 'hasta')::time - (h ->> 'desde')::time < make_interval(mins => v_min) then raise exception 'De % a % no cabe una cita de % minutos.', h ->> 'desde', h ->> 'hasta', v_min using errcode = '22023'; end if;
    if exists (select 1 from jsonb_array_elements(v_h) y where y ->> 'dia' = h ->> 'dia' and y ->> 'desde' < h ->> 'hasta' and y ->> 'hasta' > h ->> 'desde') then raise exception 'Hay dos tramos del mismo día que se pisan.' using errcode = '22023'; end if;
    v_h := v_h || jsonb_build_array(jsonb_build_object('dia', (h ->> 'dia')::int, 'desde', h ->> 'desde', 'hasta', h ->> 'hasta'));
  end loop;
  if v_h = '[]' then raise exception 'Pon al menos un día con sus horas.' using errcode = '22023'; end if;
  if v_id is null then
    insert into public.conta_crm_agenda (account_id, company_id, embudo_id, paso_id, nombre, titulo, texto, minutos, margen, antelacion_horas, dias_vista, sitio, donde, personas, horario, confirmar, recordar, base, activa, creado_por)
    values (p_cuenta, (p ->> 'empresa_id')::uuid, (p ->> 'embudo_id')::uuid, (p ->> 'paso_id')::uuid, btrim(p ->> 'nombre'), btrim(p ->> 'titulo'), nullif(btrim(p ->> 'texto'), ''), v_min, coalesce((p ->> 'margen')::int, 0),
            coalesce((p ->> 'antelacion_horas')::int, 12), coalesce((p ->> 'dias_vista')::int, 30), v_sitio, v_donde, v_personas, v_h, coalesce((p ->> 'confirmar')::boolean, true), coalesce((p ->> 'recordar')::boolean, true),
            p ->> 'base', coalesce((p ->> 'activa')::boolean, true), auth.uid()) returning id into v_id;
  else
    update public.conta_crm_agenda set company_id = (p ->> 'empresa_id')::uuid, embudo_id = (p ->> 'embudo_id')::uuid, paso_id = (p ->> 'paso_id')::uuid, nombre = btrim(p ->> 'nombre'), titulo = btrim(p ->> 'titulo'),
           texto = nullif(btrim(p ->> 'texto'), ''), minutos = v_min, margen = coalesce((p ->> 'margen')::int, 0), antelacion_horas = coalesce((p ->> 'antelacion_horas')::int, 12), dias_vista = coalesce((p ->> 'dias_vista')::int, 30),
           sitio = v_sitio, donde = v_donde, personas = v_personas, horario = v_h, confirmar = coalesce((p ->> 'confirmar')::boolean, true), recordar = coalesce((p ->> 'recordar')::boolean, true), base = p ->> 'base',
           activa = coalesce((p ->> 'activa')::boolean, activa) where id = v_id;
  end if;
  return v_id;
end $$;
revoke all on function public.conta_crm_agenda_guardar(uuid, jsonb) from public, anon;
grant execute on function public.conta_crm_agenda_guardar(uuid, jsonb) to authenticated;

-- ── 4 · Las citas ──
create or replace function public._emb11_dia(p_cuenta uuid, p_at timestamptz) returns text
language sql stable security definer set search_path = public as $$
  select (array['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'])[extract(isodow from l.t)::int] || ' ' || extract(day from l.t)::int || ' de '
      || (array['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'])[extract(month from l.t)::int] || ' a las ' || to_char(l.t, 'HH24:MI')
    from (select p_at at time zone coalesce((select h.zona from public.conta_crm_horario_cuenta h where h.account_id = p_cuenta), 'Europe/Madrid') as t) l
$$;
revoke all on function public._emb11_dia(uuid, timestamptz) from public, anon, authenticated;

create or replace function public._emb11_donde(p_sitio text, p_donde text, p_telefono text) returns text
language sql immutable set search_path = public as $$
  select case p_sitio when 'llamada' then 'Te llamamos' || coalesce(' al ' || nullif(p_telefono, ''), '') || '.' when 'video' then 'Por videollamada: ' || coalesce(p_donde, 'te mandaremos el enlace') else 'En la oficina' || coalesce(': ' || p_donde, '') || '.' end
$$;
revoke all on function public._emb11_donde(text, text, text) from public, anon, authenticated;

-- El correo de una cita al cliente. Si no se puede mandar, la cita vale igual y se apunta en la ficha.
create or replace function public._emb11_escribir(p_cita uuid, p_que text) returns boolean
language plpgsql security definer set search_path = public as $$
declare c public.conta_crm_cita; g public.conta_crm_agenda; v_claims text := current_setting('request.jwt.claims', true); v_dia text; v_err text; v_msg uuid;
begin
  select * into c from public.conta_crm_cita where id = p_cita;
  select * into g from public.conta_crm_agenda where id = c.agenda_id;
  if c.registro_id is null or c.correo is null or g.id is null then return false; end if;
  v_dia := public._emb11_dia(c.account_id, c.desde);
  begin
    perform set_config('request.jwt.claims', '{"role": "service_role"}', true);
    v_msg := public.conta_crm_mandar_mensaje(c.registro_id, 'correo',
      jsonb_build_object('asunto', left(case p_que when 'recordar' then 'Recordatorio: ' when 'anular' then 'Cita anulada: ' else 'Tu cita: ' end || v_dia, 200)),
      'Hola, ' || c.nombre || E'.\n\n' || case p_que when 'recordar' then 'Te recordamos tu cita: ' when 'anular' then 'Hemos anulado tu cita: ' else 'Tu cita queda apuntada: ' end || v_dia || E'.\n' || g.titulo || E'\n'
        || case when p_que = 'anular' then E'\nPuedes elegir otro momento aquí: ' || g.base || '/cita.html?t=' || g.token
                else public._emb11_donde(c.sitio, c.donde, c.telefono) || E'\n\nPara cambiarla o anularla: ' || g.base || '/cita.html?c=' || c.token end);
    -- La ficha puede tener otro correo que el de quien ha reservado: el enlace de la cita solo va a quien la ha pedido.
    if (select v.contacto from public.conta_crm_canal_mensaje m join public.conta_crm_canal_conversacion v on v.id = m.conversacion_id where m.id = v_msg) is distinct from lower(btrim(c.correo)) then
      raise exception 'ha reservado con un correo distinto del de su ficha.' using errcode = '22023';
    end if;
  exception when others then get stacked diagnostics v_err = message_text; end;
  perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);
  if v_err is not null then
    insert into public.conta_crm_actividad (account_id, registro_id, tipo, datos, origen) values (c.account_id, c.registro_id, 'sistema', jsonb_build_object('cita', c.id, 'texto', 'No se le ha podido mandar el correo de su cita: ' || v_err), 'cita');
  end if;
  return v_err is null;
end $$;
revoke all on function public._emb11_escribir(uuid, text) from public, anon, authenticated;

-- La cita, su tarea y su rastro.
create or replace function public._emb11_poner(c public.conta_crm_cita) returns public.conta_crm_cita
language plpgsql security definer set search_path = public as $$
declare v_tarea uuid; v_quien text := public._conta_crm_canal_firma_de(c.account_id, c.user_id);
begin
  insert into public.conta_crm_tarea (account_id, registro_id, titulo, vence_at, responsable_id, creada_por)
  values (c.account_id, c.registro_id, left('Cita: ' || c.titulo, 200), c.desde, c.user_id, auth.uid()) returning id into v_tarea;
  c.tarea_id := v_tarea;
  insert into public.conta_crm_cita select c.* returning * into c;
  insert into public.conta_crm_actividad (account_id, registro_id, tipo, datos, origen)
  select c.account_id, c.registro_id, 'sistema', jsonb_build_object('cita', c.id, 'texto', format('Cita el %s%s%s.', public._emb11_dia(c.account_id, c.desde), coalesce(' con ' || v_quien, ''), case when c.origen = 'cliente' then ', reservada por el cliente' else '' end)), 'cita'
   where c.registro_id is not null;
  return c;
end $$;
revoke all on function public._emb11_poner(public.conta_crm_cita) from public, anon, authenticated;

create or replace function public._emb11_anular(p_cita uuid, p_quien text) returns void
language plpgsql security definer set search_path = public as $$
declare c public.conta_crm_cita;
begin
  update public.conta_crm_cita set anulada_at = now(), anulada_por = p_quien, cambiado_at = now() where id = p_cita and anulada_at is null returning * into c;
  if c.id is null then return; end if;
  update public.conta_crm_tarea set archivado_at = now() where id = c.tarea_id and hecha_at is null and archivado_at is null;
  if c.registro_id is not null then
    insert into public.conta_crm_actividad (account_id, registro_id, tipo, datos, origen)
    values (c.account_id, c.registro_id, 'sistema', jsonb_build_object('cita', c.id, 'texto', format('%s la cita del %s.', case p_quien when 'cliente' then 'El cliente ha anulado' else 'Anulada' end, public._emb11_dia(c.account_id, c.desde))), 'cita');
  end if;
  perform public._conta_crm_avisar(c.account_id, c.user_id, format('%s: %s la cita del %s.', c.titulo, case p_quien when 'cliente' then 'ha anulado' else 'se ha anulado' end, public._emb11_dia(c.account_id, c.desde)), 'registro', c.registro_id, c.registro_id);
end $$;
revoke all on function public._emb11_anular(uuid, text) from public, anon, authenticated;

-- Las citas entre dos momentos, las que puede ver quien mira.
create or replace function public.conta_crm_citas(p_cuenta uuid, p_desde timestamptz, p_hasta timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.belongs_to_account(p_cuenta) then raise exception 'Esa cuenta no es la tuya.' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'registro_id', c.registro_id, 'user_id', c.user_id, 'desde', c.desde, 'hasta', c.hasta, 'titulo', c.titulo, 'sitio', c.sitio, 'donde', c.donde, 'telefono', c.telefono,
           'correo', c.correo, 'nota', c.nota, 'origen', c.origen, 'agenda', g.nombre, 'anulada_at', c.anulada_at, 'anulada_por', c.anulada_por) order by c.desde, c.id)
      from public.conta_crm_cita c left join public.conta_crm_agenda g on g.id = c.agenda_id
     where c.account_id = p_cuenta and c.desde < p_hasta and c.hasta > p_desde and public._conta_crm_puede(p_cuenta, c.user_id, null, false)), '[]'::jsonb);
end $$;
revoke all on function public.conta_crm_citas(uuid, timestamptz, timestamptz) from public, anon;
grant execute on function public.conta_crm_citas(uuid, timestamptz, timestamptz) to authenticated;

-- El despacho pone, cambia o anula una. p: {"id", "registro_id", "user_id", "desde", "minutos", "titulo", "sitio", "donde", "nota", "encima": true si se pone aunque esté ocupada, "anular": true, "avisar": true}
create or replace function public.conta_crm_cita_guardar(p_cuenta uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c public.conta_crm_cita; r public.conta_crm_registro; v_desde timestamptz := (p ->> 'desde')::timestamptz; v_hasta timestamptz; v_user uuid; v_correo boolean := false; v_fuera jsonb;
begin
  if not public.belongs_to_account(p_cuenta) then raise exception 'Esa cuenta no es la tuya.' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('emb11:' || p_cuenta::text, 0));
  if p ->> 'id' is not null then
    select * into c from public.conta_crm_cita where id = (p ->> 'id')::uuid and account_id = p_cuenta for update;
    if c.id is null or not public._conta_crm_puede(p_cuenta, c.user_id, null, true) then raise exception 'Esa cita no está, o no puedes cambiarla.' using errcode = '42501'; end if;
    if c.anulada_at is not null then raise exception 'Esa cita ya está anulada.' using errcode = '22023'; end if;
    if (p ->> 'anular')::boolean then
      perform public._emb11_anular(c.id, 'despacho');
      if (p ->> 'avisar')::boolean then v_correo := public._emb11_escribir(c.id, 'anular'); end if;
      return jsonb_build_object('id', c.id, 'correo', v_correo);
    end if;
  end if;
  v_user := coalesce((p ->> 'user_id')::uuid, c.user_id, auth.uid());
  if not exists (select 1 from public.user_profiles u where u.user_id = v_user and u.account_id = p_cuenta) then raise exception 'La persona tiene que ser de esta cuenta.' using errcode = '22023'; end if;
  if v_desde is null or v_desde < now() - interval '1 day' then raise exception 'Elige el día y la hora.' using errcode = '22023'; end if;
  if coalesce((p ->> 'minutos')::int, 30) not between 5 and 720 then raise exception 'Una cita dura entre 5 minutos y 12 horas.' using errcode = '22023'; end if;
  v_hasta := v_desde + make_interval(mins => coalesce((p ->> 'minutos')::int, 30));
  if not coalesce((p ->> 'encima')::boolean, false) and not public._emb11_libre(p_cuenta, v_user, v_desde, v_hasta, 0, c.id) then
    v_fuera := public._conta_crm_fuera(p_cuenta, v_user, v_desde);
    return jsonb_build_object('ocupada', coalesce(v_fuera ->> 'texto', 'Tiene otra cosa a esa hora'));
  end if;
  if c.id is not null then
    update public.conta_crm_cita set user_id = v_user, desde = v_desde, hasta = v_hasta, titulo = coalesce(nullif(btrim(p ->> 'titulo'), ''), titulo), sitio = coalesce(p ->> 'sitio', sitio), donde = case when p ? 'donde' then nullif(btrim(p ->> 'donde'), '') else donde end,
           nota = case when p ? 'nota' then nullif(btrim(p ->> 'nota'), '') else nota end, recordada_at = null, cambiado_at = now() where id = c.id returning * into c;
    update public.conta_crm_tarea set vence_at = v_desde, responsable_id = v_user where id = c.tarea_id and hecha_at is null and archivado_at is null;
    if (p ->> 'avisar')::boolean then v_correo := public._emb11_escribir(c.id, 'poner'); end if;
  else
    if p ->> 'registro_id' is not null then
      select * into r from public.conta_crm_registro where id = (p ->> 'registro_id')::uuid and account_id = p_cuenta and archivado_at is null;
      if r.id is null or not public._conta_crm_puede(p_cuenta, r.responsable_id, r.equipo, true) then raise exception 'Esa ficha no está, o no puedes cambiarla.' using errcode = '42501'; end if;
    end if;
    if coalesce(nullif(btrim(p ->> 'titulo'), ''), r.titulo) is null then raise exception 'Escribe con quién es la cita.' using errcode = '22023'; end if;
    c.id := gen_random_uuid(); c.account_id := p_cuenta; c.registro_id := r.id; c.user_id := v_user; c.desde := v_desde; c.hasta := v_hasta; c.titulo := left(coalesce(nullif(btrim(p ->> 'titulo'), ''), r.titulo), 200);
    c.sitio := coalesce(p ->> 'sitio', 'llamada'); c.donde := nullif(btrim(p ->> 'donde'), ''); c.nombre := r.titulo; c.telefono := r.telefono; c.correo := r.correo; c.nota := nullif(btrim(p ->> 'nota'), ''); c.origen := 'despacho';
    c.recordar := false; c.token := replace(gen_random_uuid()::text, '-', ''); c.creado_por := auth.uid(); c.creado_at := now(); c.cambiado_at := now();
    c := public._emb11_poner(c);
    if v_user is distinct from auth.uid() then perform public._conta_crm_avisar(p_cuenta, v_user, format('%s: tienes cita el %s.', c.titulo, public._emb11_dia(p_cuenta, c.desde)), 'registro', c.registro_id, c.registro_id); end if;
  end if;
  return jsonb_build_object('id', c.id, 'correo', v_correo);
end $$;
revoke all on function public.conta_crm_cita_guardar(uuid, jsonb) from public, anon;
grant execute on function public.conta_crm_cita_guardar(uuid, jsonb) to authenticated;

-- ── 5 · La página del cliente, sin cuenta ──
-- Por el enlace de la agenda (p_agenda) o por el de una cita ya puesta (p_cita), para cambiarla o anularla.
create or replace function public.conta_crm_cita_ver(p_agenda text default null, p_cita text default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare g public.conta_crm_agenda; c public.conta_crm_cita; co public.company;
begin
  if p_cita is not null then
    select * into c from public.conta_crm_cita where token = p_cita;
    if c.id is null then return jsonb_build_object('estado', 'no_existe'); end if;
    select * into g from public.conta_crm_agenda where id = c.agenda_id;
  else select * into g from public.conta_crm_agenda where token = p_agenda and archivado_at is null; end if;
  if g.id is null then return jsonb_build_object('estado', 'no_existe'); end if;
  select * into co from public.company where id = g.company_id;
  return jsonb_build_object('empresa', coalesce(nullif(btrim(co.trade_name), ''), co.legal_name), 'color', co.color, 'titulo', g.titulo, 'texto', g.texto, 'minutos', g.minutos, 'sitio', g.sitio,
      'zona', coalesce((select h.zona from public.conta_crm_horario_cuenta h where h.account_id = g.account_id), 'Europe/Madrid'),
      'estado', case when c.anulada_at is not null then 'anulada' when c.hasta < now() then 'pasada' when c.id is not null then 'puesta' when g.activa then 'abierta' else 'cerrada' end,
      'huecos', case when g.activa and g.archivado_at is null and (c.id is null or (c.anulada_at is null and c.desde > now())) then (select coalesce(jsonb_agg(h.desde order by h.desde), '[]') from (select distinct x.desde from public._emb11_huecos(g.id, c.id) x) h) else '[]'::jsonb end)
    || case when c.id is null then '{}'::jsonb else jsonb_build_object('cita', jsonb_build_object('desde', c.desde, 'hasta', c.hasta, 'con', public._conta_crm_canal_firma_de(c.account_id, c.user_id), 'donde', public._emb11_donde(c.sitio, c.donde, null))) end;
end $$;
revoke all on function public.conta_crm_cita_ver(text, text) from public;
grant execute on function public.conta_crm_cita_ver(text, text) to anon, authenticated, service_role;

create or replace function public.conta_crm_cita_reservar(p_agenda text, p_desde timestamptz, p_datos jsonb, p_acepto boolean, p_trampa text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare g public.conta_crm_agenda; e public.conta_crm_embudo; r public.conta_crm_registro; c public.conta_crm_cita; v_h json; v_ip text; v_nombre text := left(regexp_replace(btrim(coalesce(p_datos ->> 'nombre', '')), '\s+', ' ', 'g'), 200);
  v_tel text; v_correo text; v_user uuid; v_antes text := current_setting('conta_crm.origen', true); v_nueva boolean := false; v_nota text := nullif(left(btrim(coalesce(p_datos ->> 'nota', '')), 1000), '');
begin
  select * into g from public.conta_crm_agenda where token = p_agenda and archivado_at is null;
  if g.id is null then raise exception 'Este enlace no existe. Ábrelo otra vez desde el mensaje.' using errcode = 'P0002'; end if;
  if not g.activa then raise exception 'Ahora mismo no se puede reservar desde aquí.' using errcode = '22023'; end if;
  if coalesce(p_trampa, '') <> '' then raise exception 'Vuelve a intentarlo.' using errcode = '22023'; end if;
  if p_acepto is not true then raise exception 'Marca que aceptas que tratemos tus datos para atenderte.' using errcode = '22023'; end if;
  if length(v_nombre) < 2 then raise exception 'Escribe tu nombre.' using errcode = '22023'; end if;
  v_correo := public._conta_crm_correo(nullif(btrim(coalesce(p_datos ->> 'correo', '')), ''));
  if v_correo is null or v_correo !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]{2,}$' or length(v_correo) > 200 then raise exception 'Revisa tu correo.' using errcode = '22023'; end if;
  if nullif(btrim(coalesce(p_datos ->> 'telefono', '')), '') is not null then
    v_tel := public._conta_crm_tel(p_datos ->> 'telefono');
    if v_tel is null or v_tel !~ '^\+[0-9]{8,15}$' then raise exception 'Revisa tu teléfono.' using errcode = '22023'; end if;
  elsif g.sitio = 'llamada' then raise exception 'Escribe el teléfono al que te llamamos.' using errcode = '22023'; end if;
  begin v_h := nullif(current_setting('request.headers', true), '')::json; exception when others then v_h := null; end;
  v_ip := nullif(left(btrim(split_part(coalesce(v_h->>'x-forwarded-for', v_h->>'x-real-ip', ''), ',', 1)), 64), '');
  -- De uno en uno: dos personas no se quedan con el mismo hueco.
  perform pg_advisory_xact_lock(hashtextextended('emb11:' || g.account_id::text, 0));
  if (select count(*) from public.conta_crm_cita x where x.agenda_id = g.id and x.origen = 'cliente' and x.creado_at > now() - interval '1 hour') >= 40
     or (v_ip is not null and (select count(*) from public.conta_crm_cita x where x.agenda_id = g.id and x.ip = v_ip and x.creado_at > now() - interval '1 hour') >= 5) then
    raise exception 'Ahora mismo no podemos apuntar más. Prueba dentro de una hora.' using errcode = '53400';
  end if;
  if (select count(*) from public.conta_crm_cita x where x.agenda_id = g.id and x.anulada_at is null and x.desde > now() and x.correo = v_correo) >= 2 then
    raise exception 'Ya tienes cita. Si quieres cambiarla, usa el enlace del correo que te mandamos.' using errcode = '22023';
  end if;
  select * into e from public.conta_crm_embudo where id = g.embudo_id;
  select x.* into r from public.conta_crm_registro x join public.conta_crm_paso p on p.id = x.paso_id
   where x.account_id = g.account_id and x.embudo_id = g.embudo_id and x.archivado_at is null and p.cierre is null and (x.telefono = v_tel or x.correo = v_correo)
   order by x.ultima_actividad_at desc limit 1 for update of x;
  -- Con quien ya lo lleva, si está libre; si no, con quien tiene menos citas esos días.
  select h.user_id into v_user from public._emb11_huecos(g.id, null, p_desde) h
   order by h.user_id is not distinct from r.responsable_id desc,
            (select count(*) from public.conta_crm_cita x where x.account_id = g.account_id and x.user_id = h.user_id and x.anulada_at is null and x.desde between p_desde - interval '4 days' and p_desde + interval '4 days'), h.user_id limit 1;
  if v_user is null then raise exception 'Ese hueco se acaba de ocupar. Elige otro.' using errcode = '40001'; end if;
  perform set_config('conta_crm.origen', 'automatizacion', true);
  if r.id is null then
    insert into public.conta_crm_registro (account_id, objeto_id, embudo_id, paso_id, titulo, telefono, correo, origen, responsable_id)
    values (g.account_id, e.objeto_id, g.embudo_id, g.paso_id, v_nombre, v_tel, v_correo, 'cita', v_user) returning * into r;
    v_nueva := true;
  else
    update public.conta_crm_registro set telefono = coalesce(telefono, v_tel), correo = coalesce(correo, v_correo) where id = r.id;
  end if;
  c.id := gen_random_uuid(); c.account_id := g.account_id; c.agenda_id := g.id; c.registro_id := r.id; c.user_id := v_user; c.desde := p_desde; c.hasta := p_desde + make_interval(mins => g.minutos);
  c.titulo := r.titulo; c.sitio := g.sitio; c.donde := g.donde; c.nombre := v_nombre; c.telefono := v_tel; c.correo := v_correo; c.nota := v_nota; c.origen := 'cliente'; c.recordar := g.recordar;
  c.token := replace(gen_random_uuid()::text, '-', ''); c.ip := v_ip; c.creado_at := now(); c.cambiado_at := now();
  c := public._emb11_poner(c);
  perform public._conta_crm_avisar(g.account_id, v_user, format('%s ha reservado cita para el %s («%s»).%s', v_nombre, public._emb11_dia(g.account_id, c.desde), g.nombre, case when v_nueva then ' Es una ficha nueva.' else '' end), 'registro', r.id, r.id);
  if not v_nueva and exists (select 1 from public.conta_crm_paso d join public.conta_crm_paso h on h.embudo_id = d.embudo_id and h.id = r.paso_id where d.id = g.paso_id and d.archivado_at is null and h.cierre is null and d.orden > h.orden) then
    begin perform public.conta_crm_mover(r.id, g.paso_id);
    exception when others then
      insert into public.conta_crm_actividad (account_id, registro_id, tipo, datos, origen) values (g.account_id, r.id, 'sistema', jsonb_build_object('texto', 'Ha reservado cita, pero no se ha podido pasar de paso: ' || sqlerrm), 'cita');
    end;
  end if;
  perform set_config('conta_crm.origen', coalesce(v_antes, ''), true);
  return jsonb_build_object('cita', c.token, 'correo', g.confirmar and public._emb11_escribir(c.id, 'poner'));
end $$;
revoke all on function public.conta_crm_cita_reservar(text, timestamptz, jsonb, boolean, text) from public;
grant execute on function public.conta_crm_cita_reservar(text, timestamptz, jsonb, boolean, text) to anon, authenticated, service_role;

-- El cliente cambia su cita de hora (p_desde) o la anula (sin p_desde).
create or replace function public.conta_crm_cita_cambiar(p_cita text, p_desde timestamptz default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c public.conta_crm_cita; g public.conta_crm_agenda; v_user uuid; v_antes text;
begin
  select * into c from public.conta_crm_cita where token = p_cita;
  if c.id is null then raise exception 'Esta cita no existe. Abre el enlace otra vez desde el correo.' using errcode = 'P0002'; end if;
  perform pg_advisory_xact_lock(hashtextextended('emb11:' || c.account_id::text, 0));
  select * into c from public.conta_crm_cita where token = p_cita for update;
  if c.anulada_at is not null then raise exception 'Esta cita ya está anulada.' using errcode = '22023'; end if;
  if c.desde <= now() then raise exception 'Esta cita ya ha pasado.' using errcode = '22023'; end if;
  if p_desde is null then perform public._emb11_anular(c.id, 'cliente'); return jsonb_build_object('estado', 'anulada'); end if;
  select * into g from public.conta_crm_agenda where id = c.agenda_id and archivado_at is null and activa;
  if g.id is null then raise exception 'Ahora mismo no se puede cambiar desde aquí.' using errcode = '22023'; end if;
  select h.user_id into v_user from public._emb11_huecos(g.id, c.id, p_desde) h order by h.user_id = c.user_id desc, h.user_id limit 1;
  if v_user is null then raise exception 'Ese hueco se acaba de ocupar. Elige otro.' using errcode = '40001'; end if;
  v_antes := public._emb11_dia(c.account_id, c.desde);
  update public.conta_crm_cita set desde = p_desde, hasta = p_desde + make_interval(mins => g.minutos), user_id = v_user, recordada_at = null, cambiado_at = now() where id = c.id;
  update public.conta_crm_tarea set vence_at = p_desde, responsable_id = v_user where id = c.tarea_id and hecha_at is null and archivado_at is null;
  if c.registro_id is not null then
    insert into public.conta_crm_actividad (account_id, registro_id, tipo, datos, origen) values (c.account_id, c.registro_id, 'sistema',
      jsonb_build_object('cita', c.id, 'texto', format('El cliente ha cambiado su cita del %s al %s.', v_antes, public._emb11_dia(c.account_id, p_desde))), 'cita');
  end if;
  perform public._conta_crm_avisar(c.account_id, v_user, format('%s ha cambiado su cita: ahora es el %s.', c.titulo, public._emb11_dia(c.account_id, p_desde)), 'registro', c.registro_id, c.registro_id);
  return jsonb_build_object('estado', 'puesta', 'correo', g.confirmar and public._emb11_escribir(c.id, 'poner'));
end $$;
revoke all on function public.conta_crm_cita_cambiar(text, timestamptz) from public;
grant execute on function public.conta_crm_cita_cambiar(text, timestamptz) to anon, authenticated, service_role;

-- ── 6 · El calendario de cada uno, en Google, Outlook o el iPhone ──
create or replace function public.conta_crm_calendario_mio(p_cuenta uuid, p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public as $$
declare v public.conta_crm_calendario; v_url text := nullif(btrim(p ->> 'url'), '');
begin
  if auth.uid() is null or not public.belongs_to_account(p_cuenta) then raise exception 'Esa cuenta no es la tuya.' using errcode = '42501'; end if;
  insert into public.conta_crm_calendario (account_id, user_id) values (p_cuenta, auth.uid()) on conflict (account_id, user_id) do nothing;
  if (p ->> 'enlace_nuevo')::boolean then update public.conta_crm_calendario set token = replace(gen_random_uuid()::text, '-', '') where account_id = p_cuenta and user_id = auth.uid(); end if;
  if (p ->> 'quitar')::boolean then
    update public.conta_crm_calendario set url = null, leido_at = null, error = null where account_id = p_cuenta and user_id = auth.uid();
    delete from public.conta_crm_ocupado where account_id = p_cuenta and user_id = auth.uid();
  elsif v_url is not null then
    v_url := regexp_replace(v_url, '^webcal://', 'https://');
    -- Solo los de Google, Outlook e iCloud: el servidor no abre cualquier dirección que le peguen.
    if v_url !~ '^https://(calendar\.google\.com/calendar/ical/|outlook\.(office365|office|live)\.com/owa/calendar/|p[0-9]+-(caldav|calendars|calendarws)\.icloud\.com/)[^[:space:]]+$' then
      raise exception 'Ese enlace no es el de un calendario de Google, Outlook o iCloud. Copia la dirección que acaba en .ics.' using errcode = '22023';
    end if;
    update public.conta_crm_calendario set url = v_url, leido_at = null, error = null, proximo_at = now() where account_id = p_cuenta and user_id = auth.uid();
    delete from public.conta_crm_ocupado where account_id = p_cuenta and user_id = auth.uid();
    perform public._conta_crm_canal_despertar('conta-crm-calendario');
  end if;
  select * into v from public.conta_crm_calendario where account_id = p_cuenta and user_id = auth.uid();
  return jsonb_build_object('token', v.token, 'de', case when v.url like 'https://calendar.google%' then 'Google' when v.url like 'https://outlook%' then 'Outlook' when v.url is not null then 'iCloud' end, 'leido_at', v.leido_at, 'error', v.error,
    'ocupado', (select count(*) from public.conta_crm_ocupado o where o.account_id = p_cuenta and o.user_id = auth.uid() and o.hasta > now()));
end $$;
revoke all on function public.conta_crm_calendario_mio(uuid, jsonb) from public, anon;
grant execute on function public.conta_crm_calendario_mio(uuid, jsonb) to authenticated;

-- Para el servidor (conta-crm-calendario): cuáles toca leer, lo que ha leído, y las citas de un enlace.
create or replace function public.conta_crm_calendario_por_leer(p_limite int default 20) returns table (cuenta uuid, persona uuid, url text)
language sql volatile security definer set search_path = public as $$
  update public.conta_crm_calendario k set proximo_at = now() + interval '15 minutes'
    from (select x.account_id, x.user_id from public.conta_crm_calendario x where x.url is not null and x.proximo_at <= now() order by x.proximo_at limit greatest(1, least(p_limite, 100)) for update skip locked) z
   where k.account_id = z.account_id and k.user_id = z.user_id returning k.account_id, k.user_id, k.url
$$;
create or replace function public.conta_crm_calendario_leido(p_cuenta uuid, p_persona uuid, p_url text, p_ocupado jsonb, p_error text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  -- Si entretanto ha puesto otro calendario o lo ha quitado, lo leído ya no vale.
  perform 1 from public.conta_crm_calendario where account_id = p_cuenta and user_id = p_persona and url = p_url for update;
  if not found then return; end if;
  if p_error is not null then update public.conta_crm_calendario set error = left(p_error, 300) where account_id = p_cuenta and user_id = p_persona; return; end if;
  delete from public.conta_crm_ocupado where account_id = p_cuenta and user_id = p_persona;
  insert into public.conta_crm_ocupado (account_id, user_id, desde, hasta)
  select p_cuenta, p_persona, (x ->> 0)::timestamptz, (x ->> 1)::timestamptz from jsonb_array_elements(coalesce(p_ocupado, '[]')) x where (x ->> 1)::timestamptz > (x ->> 0)::timestamptz;
  update public.conta_crm_calendario set leido_at = now(), error = null where account_id = p_cuenta and user_id = p_persona;
end $$;
create or replace function public.conta_crm_calendario_citas(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('citas', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'desde', c.desde, 'hasta', c.hasta, 'titulo', c.titulo, 'sitio', c.sitio, 'donde', c.donde, 'telefono', c.telefono, 'nota', c.nota,
             'cambiado_at', c.cambiado_at, 'anulada', c.anulada_at is not null) order by c.desde)
      from public.conta_crm_cita c where c.account_id = k.account_id and c.user_id = k.user_id and c.desde > now() - interval '60 days'), '[]'::jsonb))
    from public.conta_crm_calendario k join public.user_profiles u on u.user_id = k.user_id and u.account_id = k.account_id and u.active is true and u.suspended_at is null where k.token = p_token
$$;
revoke all on function public.conta_crm_calendario_por_leer(int), public.conta_crm_calendario_leido(uuid, uuid, text, jsonb, text), public.conta_crm_calendario_citas(text) from public, anon, authenticated;
grant execute on function public.conta_crm_calendario_por_leer(int), public.conta_crm_calendario_leido(uuid, uuid, text, jsonb, text), public.conta_crm_calendario_citas(text) to service_role;

-- ── 7 · El reloj: el recordatorio del día antes, de 9 a 20, y volver a leer los calendarios ──
create or replace function public.conta_crm_citas_minuto() returns int
language plpgsql security definer set search_path = public as $$
declare c record; n int := 0;
begin
  if auth.uid() is not null then raise exception 'Esto lo hace el reloj.' using errcode = '42501'; end if;
  if extract(hour from now() at time zone 'Europe/Madrid') between 9 and 19 then
    for c in select x.id from public.conta_crm_cita x where x.recordar and x.recordada_at is null and x.anulada_at is null and x.desde between now() + interval '2 hours' and now() + interval '24 hours'
                and x.creado_at < now() - interval '3 hours' order by x.desde limit 50 for update skip locked loop
      update public.conta_crm_cita set recordada_at = now() where id = c.id;
      if public._emb11_escribir(c.id, 'recordar') then n := n + 1; end if;
    end loop;
  end if;
  if exists (select 1 from public.conta_crm_calendario k where k.url is not null and k.proximo_at <= now()) then perform public._conta_crm_canal_despertar('conta-crm-calendario'); end if;
  return n;
end $$;
revoke all on function public.conta_crm_citas_minuto() from public, anon, authenticated;
grant execute on function public.conta_crm_citas_minuto() to service_role;

do $$ begin
  if to_regclass('cron.job') is not null and exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-crm-citas') then perform cron.unschedule('conta-crm-citas'); end if;
    perform cron.schedule('conta-crm-citas', '*/5 * * * *', $cron$select public.conta_crm_citas_minuto()$cron$);
  end if;
end $$;

do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
