-- supabase/migrations/20261214T1235_crm19_horarios.sql
--
-- CRM19 · Módulo 2 del mapa del CRM (Organización), PR 5: Horarios y ausencias. Todo por despacho; un despacho sin
-- horario ni ausencias sigue exactamente como hoy (en producción, el 14/12, no existe nada de esto).
--
--   conta_crm_horario_cuenta: la zona horaria del despacho (Europe/Madrid si no dice nada; Canarias, Atlantic/Canary).
--   conta_crm_horario: los tramos de la semana (lunes = 1 … domingo = 7, de una hora a otra; dos tramos el mismo día
--     para la jornada partida). Sin persona, el horario del despacho; con persona, el suyo propio, que manda sobre el
--     del despacho. Sin ningún tramo, siempre «en horario» (como hoy).
--   conta_crm_ausencia: vacaciones, baja, permiso, formación u otra, de un día a otro (los dos incluidos), con su
--     suplente. Sin persona, el despacho cerrado (festivo, cierre de agosto). Quitar una no la borra: se puede deshacer.
--   _conta_crm_fuera(cuenta, persona, momento): si está fuera y por qué («De vacaciones hasta el 20/12», «Despacho
--     cerrado: Navidad», «Fuera de horario»), con su suplente. Lo usan el reparto de las colas (la 1236: la pausa se
--     pone sola), los avisos (lo suyo va también al suplente) y lo que ve el suplente (lo de quien cubre).
--   _conta_crm_suplente_de y _conta_crm_cubro: quién cubre a quién, ahora.
--   La pantalla «Equipo › Horarios»: conta_crm_horarios (leer, con quién está fuera ahora), conta_crm_horario_guardar,
--     conta_crm_ausencia_guardar, conta_crm_ausencia_quitar y conta_crm_ausencia_volver (deshacer).
--
-- En dos ficheros: esta 1235 SOLO AÑADE (tablas y funciones nuevas; en staging va de verdad y la pantalla se puede
-- probar) y la 1236 cambia en caliente cuatro funciones que existen.
--
-- Vuelta atrás: supabase/vuelta-atras/20261214T1235_crm19_horarios.down.sql (antes, la de la 1236).

-- ── 1 · Las tablas ───────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.conta_crm_horario_cuenta (
  account_id uuid primary key references public.accounts(id) on delete cascade,
  zona text not null default 'Europe/Madrid',
  cambiado_at timestamptz not null default now(),
  cambiado_por uuid
);
comment on table public.conta_crm_horario_cuenta is
  'CRM19 · La zona horaria del despacho para su horario y sus ausencias. Sin fila, Europe/Madrid. Solo se escribe con conta_crm_horario_guardar.';

create table if not exists public.conta_crm_horario (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  user_id uuid,
  dia smallint not null check (dia between 1 and 7),
  desde time not null,
  hasta time not null,
  check (desde < hasta),
  creado_at timestamptz not null default now(),
  creado_por uuid
);
create index if not exists conta_crm_horario_cuenta_idx on public.conta_crm_horario (account_id, user_id, dia);
comment on table public.conta_crm_horario is
  'CRM19 · Tramos de horario (dia: lunes = 1 … domingo = 7). Sin user_id, el del despacho; con user_id, el propio de esa persona, que manda. Solo se escribe con conta_crm_horario_guardar.';

create table if not exists public.conta_crm_ausencia (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  user_id uuid,
  tipo text not null check (tipo in ('vacaciones', 'baja', 'permiso', 'formacion', 'festivo', 'otra')),
  desde date not null,
  hasta date not null,
  check (desde <= hasta),
  suplente uuid,
  nota text check (nota is null or length(nota) <= 200),
  creado_at timestamptz not null default now(),
  creado_por uuid,
  quitada_at timestamptz,
  quitada_por uuid
);
create index if not exists conta_crm_ausencia_cuenta_idx on public.conta_crm_ausencia (account_id, hasta) where quitada_at is null;
comment on table public.conta_crm_ausencia is
  'CRM19 · Ausencias del equipo (de un día a otro, los dos incluidos) con su suplente. Sin user_id, el despacho cerrado (festivo). Quitar no borra (quitada_at). Solo se escribe con conta_crm_ausencia_guardar / _quitar / _volver.';

alter table public.conta_crm_horario_cuenta enable row level security;
alter table public.conta_crm_horario enable row level security;
alter table public.conta_crm_ausencia enable row level security;
-- Leer: quien es de la cuenta. Escribir: solo con las funciones de abajo (sin políticas de escritura).
drop policy if exists conta_crm_horario_cuenta_leer on public.conta_crm_horario_cuenta;
create policy conta_crm_horario_cuenta_leer on public.conta_crm_horario_cuenta for select to authenticated
  using ((select public.current_user_is_admin()) or account_id = any ((select public.current_user_account_ids())::uuid[]));
drop policy if exists conta_crm_horario_leer on public.conta_crm_horario;
create policy conta_crm_horario_leer on public.conta_crm_horario for select to authenticated
  using ((select public.current_user_is_admin()) or account_id = any ((select public.current_user_account_ids())::uuid[]));
drop policy if exists conta_crm_ausencia_leer on public.conta_crm_ausencia;
create policy conta_crm_ausencia_leer on public.conta_crm_ausencia for select to authenticated
  using ((select public.current_user_is_admin()) or account_id = any ((select public.current_user_account_ids())::uuid[]));
revoke all on public.conta_crm_horario_cuenta, public.conta_crm_horario, public.conta_crm_ausencia from anon;
revoke insert, update, delete on public.conta_crm_horario_cuenta, public.conta_crm_horario, public.conta_crm_ausencia from authenticated;
grant select on public.conta_crm_horario_cuenta, public.conta_crm_horario, public.conta_crm_ausencia to authenticated;

-- ── 2 · ¿Está fuera? ─────────────────────────────────────────────────────────────────────────────────────────────
-- El nombre de un tipo de ausencia, para las frases.
create or replace function public._conta_crm_ausencia_nombre(p_tipo text) returns text
language sql immutable set search_path = public as $$
  select case p_tipo when 'vacaciones' then 'De vacaciones' when 'baja' then 'De baja' when 'permiso' then 'De permiso'
                     when 'formacion' then 'En formación' when 'festivo' then 'Festivo' else 'Ausente' end
$$;

-- Si una persona está fuera en un momento (ahora, si no se dice), y por qué. Null = está (o el despacho no tiene
-- horario ni ausencias). Devuelve {motivo: ausencia | cerrado | horario, texto, hasta, suplente, ausencia_id}.
--   1 · Una ausencia suya que cubre ese día (la que antes acaba, si hay dos).
--   2 · El despacho cerrado ese día (ausencia sin persona).
--   3 · Fuera de su horario: el suyo propio si tiene algún tramo; si no, el del despacho; si no hay ninguno, siempre
--       en horario.
create or replace function public._conta_crm_fuera(p_cuenta uuid, p_user uuid, p_at timestamptz default now()) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_zona text; v_local timestamp; v_dia date; a record; v_propio boolean; v_hay boolean;
begin
  if p_cuenta is null or p_user is null then return null; end if;
  select coalesce((select h.zona from public.conta_crm_horario_cuenta h where h.account_id = p_cuenta), 'Europe/Madrid') into v_zona;
  v_local := p_at at time zone v_zona;
  v_dia := v_local::date;
  select x.id, x.tipo, x.hasta, x.suplente, x.nota into a from public.conta_crm_ausencia x
   where x.account_id = p_cuenta and x.user_id = p_user and x.quitada_at is null and v_dia between x.desde and x.hasta
   order by x.hasta, x.creado_at limit 1;
  if a.id is not null then
    return jsonb_build_object('motivo', 'ausencia', 'tipo', a.tipo, 'hasta', a.hasta, 'suplente', a.suplente, 'ausencia_id', a.id,
      'texto', public._conta_crm_ausencia_nombre(a.tipo)
        || case when a.hasta = v_dia then ' hoy' else ' hasta el ' || to_char(a.hasta, 'DD/MM') end);
  end if;
  select x.id, x.tipo, x.hasta, x.nota into a from public.conta_crm_ausencia x
   where x.account_id = p_cuenta and x.user_id is null and x.quitada_at is null and v_dia between x.desde and x.hasta
   order by x.hasta limit 1;
  if a.id is not null then
    return jsonb_build_object('motivo', 'cerrado', 'tipo', a.tipo, 'hasta', a.hasta, 'suplente', null, 'ausencia_id', a.id,
      'texto', 'Despacho cerrado' || coalesce(': ' || nullif(btrim(a.nota), ''), ''));
  end if;
  v_propio := exists (select 1 from public.conta_crm_horario h where h.account_id = p_cuenta and h.user_id = p_user);
  v_hay := v_propio or exists (select 1 from public.conta_crm_horario h where h.account_id = p_cuenta and h.user_id is null);
  if not v_hay then return null; end if;
  if exists (select 1 from public.conta_crm_horario h
              where h.account_id = p_cuenta and h.user_id is not distinct from case when v_propio then p_user end
                and h.dia = extract(isodow from v_local)::int and v_local::time >= h.desde and v_local::time < h.hasta) then
    return null;
  end if;
  return jsonb_build_object('motivo', 'horario', 'texto', 'Fuera de horario', 'hasta', null, 'suplente', null, 'ausencia_id', null);
end $$;

-- Quién cubre ahora a una persona: el suplente de su ausencia de hoy, si tiene acceso y no está él también ausente.
create or replace function public._conta_crm_suplente_de(p_cuenta uuid, p_user uuid) returns uuid
language plpgsql stable security definer set search_path = public as $$
declare f jsonb := public._conta_crm_fuera(p_cuenta, p_user); v uuid;
begin
  if f is null or f ->> 'motivo' <> 'ausencia' or f ->> 'suplente' is null then return null; end if;
  v := (f ->> 'suplente')::uuid;
  if v = p_user or not exists (select 1 from public.user_profiles up where up.account_id = p_cuenta and up.user_id = v and up.active) then return null; end if;
  if coalesce(public._conta_crm_fuera(p_cuenta, v) ->> 'motivo', '') = 'ausencia' then return null; end if;
  return v;
end $$;

-- A quién cubro yo ahora en mi cuenta abierta (para ver lo suyo): una vez por consulta.
create or replace function public._conta_crm_cubro() returns uuid[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct x.user_id), '{}'::uuid[]) from public.conta_crm_ausencia x
   where auth.uid() is not null and x.account_id = public._cuenta_activa() and x.suplente = auth.uid()
     and x.quitada_at is null and x.user_id is not null
     and (now() at time zone coalesce((select h.zona from public.conta_crm_horario_cuenta h where h.account_id = x.account_id), 'Europe/Madrid'))::date
         between x.desde and x.hasta
$$;

-- ── 3 · La pantalla «Equipo › Horarios» ──────────────────────────────────────────────────────────────────────────
-- El horario del despacho, el propio de quien lo tiene, las ausencias (de hace 30 días en adelante) y quién está fuera
-- ahora (con su suplente). La ve toda la cuenta; puede_cambiar = administrador del CRM (cada uno, además, lo suyo).
create or replace function public.conta_crm_horarios(p_cuenta uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_zona text;
begin
  if not (p_cuenta = any (public.current_user_account_ids()::uuid[])) and not public.current_user_is_admin() then
    raise exception 'Esa cuenta no es tuya.' using errcode = '42501';
  end if;
  select coalesce((select h.zona from public.conta_crm_horario_cuenta h where h.account_id = p_cuenta), 'Europe/Madrid') into v_zona;
  return jsonb_build_object(
    'puede_cambiar', public._conta_crm_admin_de(p_cuenta),
    'yo', auth.uid(),
    'zona', v_zona,
    'hoy', (now() at time zone v_zona)::date,
    'despacho', coalesce((select jsonb_agg(jsonb_build_object('dia', h.dia, 'desde', to_char(h.desde, 'HH24:MI'), 'hasta', to_char(h.hasta, 'HH24:MI'))
        order by h.dia, h.desde) from public.conta_crm_horario h where h.account_id = p_cuenta and h.user_id is null), '[]'::jsonb),
    'propios', coalesce((select jsonb_object_agg(t.user_id, t.tramos) from (
        select h.user_id, jsonb_agg(jsonb_build_object('dia', h.dia, 'desde', to_char(h.desde, 'HH24:MI'), 'hasta', to_char(h.hasta, 'HH24:MI'))
          order by h.dia, h.desde) tramos
          from public.conta_crm_horario h where h.account_id = p_cuenta and h.user_id is not null group by h.user_id) t), '{}'::jsonb),
    'ausencias', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'user_id', x.user_id, 'tipo', x.tipo, 'desde', x.desde, 'hasta', x.hasta,
        'suplente', x.suplente, 'nota', x.nota, 'creado_por', x.creado_por) order by x.desde, x.hasta)
        from public.conta_crm_ausencia x
       where x.account_id = p_cuenta and x.quitada_at is null and x.hasta >= (now() at time zone v_zona)::date - 30), '[]'::jsonb),
    'fuera', coalesce((select jsonb_agg(jsonb_build_object('user_id', up.user_id) || f.f || jsonb_build_object('cubre', public._conta_crm_suplente_de(p_cuenta, up.user_id)))
        from public.user_profiles up
        cross join lateral (select public._conta_crm_fuera(p_cuenta, up.user_id) f) f
       where up.account_id = p_cuenta and up.active and up.suspended_at is null and f.f is not null), '[]'::jsonb));
end $$;

-- Una hora «HH:MI» de la pantalla, o un error que se entiende.
create or replace function public._conta_crm_hora(p text) returns time
language plpgsql immutable set search_path = public as $$
begin
  if p is null or p !~ '^([01]?[0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'La hora «%» no se entiende: escríbela como 9:00 o 18:30.', coalesce(p, '') using errcode = '22023'; end if;
  return p::time;
end $$;

-- Poner el horario del despacho (p_user null) o el propio de una persona. p_tramos: [{dia, desde, hasta}] (vacío =
-- la persona vuelve al del despacho; el despacho, sin horario). p_zona solo para el del despacho. Lo cambia el
-- administrador del CRM; el suyo, cada uno. Contesta en palabras y con lo de antes, para deshacer.
create or replace function public.conta_crm_horario_guardar(p_cuenta uuid, p_user uuid, p_tramos jsonb, p_zona text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare t jsonb; v_antes jsonb; v_n int := 0; v_dias int; v_zona_antes text; v_quien text;
begin
  if not (p_cuenta = any (public.current_user_account_ids()::uuid[])) then raise exception 'Esa cuenta no es tuya.' using errcode = '42501'; end if;
  if not public._conta_crm_admin_de(p_cuenta) and (p_user is null or p_user is distinct from auth.uid()) then
    raise exception 'Solo el administrador del CRM cambia el horario del despacho y el de otros; el tuyo, tú.' using errcode = '42501';
  end if;
  if p_user is not null and not exists (select 1 from public.user_profiles up where up.account_id = p_cuenta and up.user_id = p_user) then
    raise exception 'Esa persona no es de tu despacho.' using errcode = '22023';
  end if;
  if jsonb_typeof(coalesce(p_tramos, '[]'::jsonb)) <> 'array' then raise exception 'El horario llega mal.' using errcode = '22023'; end if;
  if p_zona is not null and not exists (select 1 from pg_timezone_names z where z.name = p_zona) then
    raise exception 'La zona horaria «%» no existe.', p_zona using errcode = '22023';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('dia', h.dia, 'desde', to_char(h.desde, 'HH24:MI'), 'hasta', to_char(h.hasta, 'HH24:MI')) order by h.dia, h.desde), '[]'::jsonb)
    into v_antes from public.conta_crm_horario h where h.account_id = p_cuenta and h.user_id is not distinct from p_user;
  select h.zona into v_zona_antes from public.conta_crm_horario_cuenta h where h.account_id = p_cuenta;

  delete from public.conta_crm_horario h where h.account_id = p_cuenta and h.user_id is not distinct from p_user;
  for t in select * from jsonb_array_elements(coalesce(p_tramos, '[]'::jsonb)) loop
    if coalesce((t ->> 'dia')::int, 0) not between 1 and 7 then raise exception 'Un día que no existe.' using errcode = '22023'; end if;
    if public._conta_crm_hora(t ->> 'desde') >= public._conta_crm_hora(t ->> 'hasta') then
      raise exception 'Un tramo acaba antes de empezar (% a %).', t ->> 'desde', t ->> 'hasta' using errcode = '22023';
    end if;
    if exists (select 1 from public.conta_crm_horario h where h.account_id = p_cuenta and h.user_id is not distinct from p_user and h.dia = (t ->> 'dia')::int
                 and h.desde < public._conta_crm_hora(t ->> 'hasta') and public._conta_crm_hora(t ->> 'desde') < h.hasta) then
      raise exception 'Dos tramos del mismo día se pisan.' using errcode = '22023';
    end if;
    insert into public.conta_crm_horario (account_id, user_id, dia, desde, hasta, creado_por)
    values (p_cuenta, p_user, (t ->> 'dia')::int, public._conta_crm_hora(t ->> 'desde'), public._conta_crm_hora(t ->> 'hasta'), auth.uid());
    v_n := v_n + 1;
  end loop;
  if p_user is null and p_zona is not null then
    insert into public.conta_crm_horario_cuenta (account_id, zona, cambiado_por) values (p_cuenta, p_zona, auth.uid())
    on conflict (account_id) do update set zona = excluded.zona, cambiado_at = now(), cambiado_por = excluded.cambiado_por;
  end if;
  select count(distinct dia) into v_dias from public.conta_crm_horario h where h.account_id = p_cuenta and h.user_id is not distinct from p_user;
  v_quien := case when p_user is null then 'del despacho' when p_user = auth.uid() then 'tuyo' else 'de ' || public._conta_crm_canal_firma_de(p_cuenta, p_user) end;
  return jsonb_build_object('antes', v_antes, 'zona_antes', v_zona_antes, 'texto',
    case when v_n = 0 and p_user is null then 'El despacho ya no tiene horario: todos cuentan siempre como en horario.'
         when v_n = 0 then 'Horario ' || v_quien || ' quitado: sigue el del despacho.'
         else 'Horario ' || v_quien || ' guardado: ' || v_dias || case when v_dias = 1 then ' día' else ' días' end || ' a la semana. Fuera de él no se le reparte nada de las colas.' end);
end $$;

-- Crear (p_id null) o cambiar una ausencia. p_datos: {user_id (null = despacho cerrado), tipo, desde, hasta, suplente,
-- nota}. La de otro y el cierre del despacho, el administrador del CRM; la suya, cada uno. Contesta qué pasa con ella.
create or replace function public.conta_crm_ausencia_guardar(p_cuenta uuid, p_id uuid, p_datos jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := nullif(p_datos ->> 'user_id', '')::uuid; v_sup uuid := nullif(p_datos ->> 'suplente', '')::uuid;
  v_tipo text := coalesce(nullif(p_datos ->> 'tipo', ''), case when nullif(p_datos ->> 'user_id', '') is null then 'festivo' else 'vacaciones' end);
  v_desde date; v_hasta date; v_id uuid := p_id; v_colas int; v_antes jsonb; v_texto text; v_hoy date;
begin
  if not (p_cuenta = any (public.current_user_account_ids()::uuid[])) then raise exception 'Esa cuenta no es tuya.' using errcode = '42501'; end if;
  if p_id is not null then
    select jsonb_build_object('user_id', x.user_id, 'tipo', x.tipo, 'desde', x.desde, 'hasta', x.hasta, 'suplente', x.suplente, 'nota', x.nota)
      into v_antes from public.conta_crm_ausencia x where x.id = p_id and x.account_id = p_cuenta;
    if v_antes is null then raise exception 'Esa ausencia no es de tu despacho.' using errcode = '22023'; end if;
    if not public._conta_crm_admin_de(p_cuenta) and (v_antes ->> 'user_id')::uuid is distinct from auth.uid() then
      raise exception 'Solo el administrador del CRM cambia las ausencias de otros.' using errcode = '42501';
    end if;
  end if;
  if not public._conta_crm_admin_de(p_cuenta) and (v_user is null or v_user is distinct from auth.uid()) then
    raise exception 'Solo el administrador del CRM apunta las ausencias de otros y los cierres del despacho; las tuyas, tú.' using errcode = '42501';
  end if;
  if v_tipo not in ('vacaciones', 'baja', 'permiso', 'formacion', 'festivo', 'otra') then raise exception 'Un tipo de ausencia que no existe.' using errcode = '22023'; end if;
  begin
    v_desde := (p_datos ->> 'desde')::date; v_hasta := coalesce(nullif(p_datos ->> 'hasta', '')::date, v_desde);
  exception when others then raise exception 'Las fechas no se entienden.' using errcode = '22023';
  end;
  if v_desde is null then raise exception 'Di desde qué día.' using errcode = '22023'; end if;
  if v_hasta < v_desde then raise exception 'La ausencia acaba antes de empezar.' using errcode = '22023'; end if;
  if v_hasta - v_desde > 366 then raise exception 'Una ausencia de más de un año: pártela.' using errcode = '22023'; end if;
  if v_user is not null and not exists (select 1 from public.user_profiles up where up.account_id = p_cuenta and up.user_id = v_user) then
    raise exception 'Esa persona no es de tu despacho.' using errcode = '22023';
  end if;
  if v_sup is not null then
    if v_user is null then raise exception 'El despacho cerrado no tiene suplente.' using errcode = '22023'; end if;
    if v_sup = v_user then raise exception 'Nadie se cubre a sí mismo: elige a otra persona.' using errcode = '22023'; end if;
    if not exists (select 1 from public.user_profiles up where up.account_id = p_cuenta and up.user_id = v_sup and up.active) then
      raise exception 'El suplente tiene que entrar en Sumied y ser de tu despacho.' using errcode = '22023';
    end if;
  end if;
  if exists (select 1 from public.conta_crm_ausencia x where x.account_id = p_cuenta and x.user_id is not distinct from v_user and x.quitada_at is null
               and x.id is distinct from p_id and x.desde <= v_hasta and v_desde <= x.hasta) then
    raise exception 'Ya hay una ausencia apuntada en esos días: cámbiala en vez de poner otra.' using errcode = '23505';
  end if;

  if v_id is null then
    insert into public.conta_crm_ausencia (account_id, user_id, tipo, desde, hasta, suplente, nota, creado_por)
    values (p_cuenta, v_user, v_tipo, v_desde, v_hasta, v_sup, nullif(btrim(coalesce(p_datos ->> 'nota', '')), ''), auth.uid())
    returning id into v_id;
  else
    update public.conta_crm_ausencia set user_id = v_user, tipo = v_tipo, desde = v_desde, hasta = v_hasta, suplente = v_sup,
           nota = nullif(btrim(coalesce(p_datos ->> 'nota', '')), ''), quitada_at = null, quitada_por = null
     where id = v_id;
  end if;

  select count(*) into v_colas from public.conta_crm_canal_cola_persona cp where cp.account_id = p_cuenta and cp.user_id = v_user;
  v_hoy := (now() at time zone coalesce((select h.zona from public.conta_crm_horario_cuenta h where h.account_id = p_cuenta), 'Europe/Madrid'))::date;
  v_texto := case when v_user is null then 'Despacho cerrado'
                  else public._conta_crm_canal_firma_de(p_cuenta, v_user) || ', ' || lower(public._conta_crm_ausencia_nombre(v_tipo)) end
    || case when v_desde = v_hasta then ' el ' || to_char(v_desde, 'DD/MM') else ' del ' || to_char(v_desde, 'DD/MM') || ' al ' || to_char(v_hasta, 'DD/MM') end || '.'
    || case when v_user is null then ' Nadie recibe nada de las colas esos días.'
            else case when v_colas > 0 then ' No recibe nada de ' || case when v_colas = 1 then 'su cola' else 'sus ' || v_colas || ' colas' end || ' esos días.' else '' end
              || case when v_sup is not null then ' Le cubre ' || public._conta_crm_canal_firma_de(p_cuenta, v_sup) || ': le llegan sus avisos y ve lo suyo.' else ' Sin suplente: sus avisos le esperan a la vuelta.' end end
    || case when v_hoy between v_desde and v_hasta then ' Empieza hoy.' else '' end;
  return jsonb_build_object('id', v_id, 'nueva', p_id is null, 'texto', v_texto, 'antes', v_antes);
end $$;

-- Quitar una ausencia (no se borra: se puede deshacer con conta_crm_ausencia_volver).
create or replace function public.conta_crm_ausencia_quitar(p_cuenta uuid, p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare x record;
begin
  select * into x from public.conta_crm_ausencia where id = p_id and account_id = p_cuenta and p_cuenta = any (public.current_user_account_ids()::uuid[]);
  if x.id is null then raise exception 'Esa ausencia no es de tu despacho.' using errcode = '22023'; end if;
  if not public._conta_crm_admin_de(p_cuenta) and x.user_id is distinct from auth.uid() then
    raise exception 'Solo el administrador del CRM quita las ausencias de otros.' using errcode = '42501';
  end if;
  update public.conta_crm_ausencia set quitada_at = now(), quitada_por = auth.uid() where id = x.id;
  return jsonb_build_object('id', x.id, 'texto', 'Ausencia quitada: '
    || case when x.user_id is null then 'el despacho abre' else public._conta_crm_canal_firma_de(p_cuenta, x.user_id) || ' vuelve a contar como presente' end
    || case when x.desde = x.hasta then ' el ' || to_char(x.desde, 'DD/MM') else ' del ' || to_char(x.desde, 'DD/MM') || ' al ' || to_char(x.hasta, 'DD/MM') end || '.');
end $$;

-- Deshacer el quitar.
create or replace function public.conta_crm_ausencia_volver(p_cuenta uuid, p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare x record;
begin
  select * into x from public.conta_crm_ausencia where id = p_id and account_id = p_cuenta and p_cuenta = any (public.current_user_account_ids()::uuid[]);
  if x.id is null then raise exception 'Esa ausencia no es de tu despacho.' using errcode = '22023'; end if;
  if not public._conta_crm_admin_de(p_cuenta) and x.user_id is distinct from auth.uid() then
    raise exception 'Solo el administrador del CRM cambia las ausencias de otros.' using errcode = '42501';
  end if;
  if exists (select 1 from public.conta_crm_ausencia y where y.account_id = p_cuenta and y.user_id is not distinct from x.user_id and y.quitada_at is null
               and y.id <> x.id and y.desde <= x.hasta and x.desde <= y.hasta) then
    raise exception 'Ya hay otra ausencia en esos días: no se puede volver a poner.' using errcode = '23505';
  end if;
  update public.conta_crm_ausencia set quitada_at = null, quitada_por = null where id = x.id;
  return jsonb_build_object('id', x.id, 'texto', 'Deshecho: la ausencia vuelve a estar apuntada.');
end $$;

-- ── 4 · Permisos de las funciones ────────────────────────────────────────────────────────────────────────────────
revoke all on function public._conta_crm_ausencia_nombre(text), public._conta_crm_fuera(uuid, uuid, timestamptz), public._conta_crm_suplente_de(uuid, uuid),
  public._conta_crm_hora(text) from public, anon, authenticated;
grant execute on function public._conta_crm_ausencia_nombre(text), public._conta_crm_fuera(uuid, uuid, timestamptz), public._conta_crm_suplente_de(uuid, uuid),
  public._conta_crm_hora(text) to service_role;
revoke all on function public._conta_crm_cubro() from public, anon;
grant execute on function public._conta_crm_cubro() to authenticated, service_role;
revoke all on function public.conta_crm_horarios(uuid), public.conta_crm_horario_guardar(uuid, uuid, jsonb, text),
  public.conta_crm_ausencia_guardar(uuid, uuid, jsonb), public.conta_crm_ausencia_quitar(uuid, uuid), public.conta_crm_ausencia_volver(uuid, uuid) from public, anon;
grant execute on function public.conta_crm_horarios(uuid), public.conta_crm_horario_guardar(uuid, uuid, jsonb, text),
  public.conta_crm_ausencia_guardar(uuid, uuid, jsonb), public.conta_crm_ausencia_quitar(uuid, uuid), public.conta_crm_ausencia_volver(uuid, uuid) to authenticated, service_role;
