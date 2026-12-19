-- supabase/migrations/20261219T2310_8zygqw_tav1_avisos_tareas_correo.sql
--
-- TAV1 · LOS AVISOS DE TAREAS POR CORREO, ACTIVOS (Julio 19/12: «debería ser un sistema activo»). SOLO AÑADE: tres tablas, ocho funciones y un cron.
-- No cambia ninguna función ni fila que exista; no toca conta_crm_tareas_repasar ni el camino del pedido; no escribe en tareas, cobro ni facturas.
--
--   · Resumen de cada mañana (hora del despacho, hora de Madrid): a cada responsable y colaborador, lo vencido (en rojo), lo de hoy y lo de los
--     próximos días, con los pasos de la lista de verificación que tocan. Sin nada pendiente, no sale nada.
--   · Aviso al vencer un paso (punto de la lista) o una tarea: correo + aviso dentro del CRM (y el push que ya hay).
--   · Configurable: por despacho (conta_crm_correo_ajuste: hora, solo laborables, días de adelanto, apagar) y por persona (conta_crm_correo_pref).
--   · SOLO a personas con perfil activo de esa cuenta (el correo se lee en el servidor desde auth.users); nunca a clientes ni a Bitrix.
--     Cuenta de demo: no sale (cuenta_puede_salir). Sin importes ni datos de clientes en el texto: título de la tarea y del paso.
--   · Reparto: cola conta_crm_correo_cola (una fila por correo, clave única = un solo correo por hecho) que reparte la edge conta-crm-correo.
-- Regla 9: todo por account_id. Solo el servicio escribe la cola. Se puede pasar dos veces.

create table if not exists public.conta_crm_correo_ajuste (
  account_id uuid primary key references public.accounts(id) on delete cascade,
  resumen_activo boolean not null default true,
  hora smallint not null default 8 check (hora between 0 and 23),
  solo_laborables boolean not null default true,
  dias_adelante smallint not null default 2 check (dias_adelante between 0 and 14),
  vencida_inmediata boolean not null default true,
  cambiado_at timestamptz not null default now(),
  cambiado_por uuid
);
comment on table public.conta_crm_correo_ajuste is 'TAV1 · Avisos de tareas por correo, por despacho. Sin fila = valores de serie (encendido, 8:00 Madrid, laborables, 2 días).';

create table if not exists public.conta_crm_correo_pref (
  user_id uuid not null,
  account_id uuid not null references public.accounts(id) on delete cascade,
  resumen boolean not null default true,
  vencida boolean not null default true,
  primary key (user_id, account_id)
);
comment on table public.conta_crm_correo_pref is 'TAV1 · Lo que cada persona quiere recibir por correo de sus tareas. Sin fila = todo encendido.';

create table if not exists public.conta_crm_correo_cola (
  id bigserial primary key,
  account_id uuid not null references public.accounts(id) on delete cascade,
  user_id uuid not null,
  tipo text not null check (tipo in ('resumen', 'vencida')),
  asunto text not null,
  texto text not null,
  clave text not null unique,
  creado_at timestamptz not null default now(),
  reclamado_at timestamptz,
  intentos smallint not null default 0,
  enviado_at timestamptz,
  error text
);
comment on table public.conta_crm_correo_cola is 'TAV1 · Correos internos de tareas a personas de Sumied. Solo el servicio. Los reparte conta-crm-correo.';
create index if not exists conta_crm_correo_cola_pendiente_idx on public.conta_crm_correo_cola (id) where enviado_at is null;

alter table public.conta_crm_correo_ajuste enable row level security;
alter table public.conta_crm_correo_pref enable row level security;
alter table public.conta_crm_correo_cola enable row level security;
revoke all on public.conta_crm_correo_ajuste, public.conta_crm_correo_pref, public.conta_crm_correo_cola from public, anon, authenticated;
grant all on public.conta_crm_correo_ajuste, public.conta_crm_correo_pref, public.conta_crm_correo_cola to service_role;
grant usage, select on sequence public.conta_crm_correo_cola_id_seq to service_role;

-- Poner un correo en la cola si esa persona lo quiere, es de la cuenta y tiene correo. Devuelve true si es nuevo.
create or replace function public._conta_crm_correo_poner(p_cuenta uuid, p_user uuid, p_tipo text, p_asunto text, p_texto text, p_clave text)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_a record; v_p record; v_n int;
begin
  if p_user is null then return false; end if;
  select coalesce(a.resumen_activo, true) resumen_activo, coalesce(a.vencida_inmediata, true) vencida_inmediata
    into v_a from (select 1) x left join public.conta_crm_correo_ajuste a on a.account_id = p_cuenta;
  select coalesce(bool_and(coalesce(r.resumen, true)), true) resumen, coalesce(bool_and(coalesce(r.vencida, true)), true) vencida
    into v_p from (select 1) x left join public.conta_crm_correo_pref r on r.user_id = p_user and r.account_id = p_cuenta;
  if p_tipo = 'resumen' and not (v_a.resumen_activo and v_p.resumen) then return false; end if;
  if p_tipo = 'vencida' and not (v_a.vencida_inmediata and v_p.vencida) then return false; end if;
  if not public.cuenta_puede_salir(p_cuenta) then return false; end if;
  if not exists (select 1 from public.user_profiles up join auth.users u on u.id = up.user_id
                  where up.user_id = p_user and up.account_id = p_cuenta and up.active and up.suspended_at is null and nullif(btrim(u.email::text), '') is not null) then
    return false;
  end if;
  insert into public.conta_crm_correo_cola (account_id, user_id, tipo, asunto, texto, clave)
  values (p_cuenta, p_user, p_tipo, left(p_asunto, 200), p_texto, p_clave) on conflict (clave) do nothing;
  get diagnostics v_n = row_count;
  return v_n > 0;
end $$;

-- El resumen de una persona: texto o null si no tiene nada que decir.
create or replace function public._conta_crm_correo_resumen_de(p_cuenta uuid, p_user uuid, p_hoy date, p_dias int, out o_asunto text, out o_texto text)
language plpgsql security definer set search_path = public as $$
declare v_rojo text; v_hoy text; v_pronto text; v_n_rojo int; v_n_hoy int; v_n_pronto int; v_nombre text;
begin
  with mis as (
    select t.id, t.titulo, t.vence_at, t.prioridad, t.responsable_id from public.conta_crm_tarea t
     where t.account_id = p_cuenta and t.hecha_at is null and t.archivado_at is null
       and coalesce(t.estado, 'pendiente') not in ('hecha', 'cancelada', 'esperando')
       and (t.responsable_id = p_user or exists (select 1 from public.conta_crm_tarea_persona x where x.tarea_id = t.id and x.user_id = p_user and x.papel = 'colaborador'))
  ), it as (
    select (m.vence_at at time zone 'Europe/Madrid')::date dia, m.vence_at, '«' || m.titulo || '»' txt from mis m where m.vence_at is not null
    union all
    select (p.vence_at at time zone 'Europe/Madrid')::date, p.vence_at, 'Paso: ' || p.texto || ' (en «' || t.titulo || '»)'
      from public.conta_crm_tarea_punto p join public.conta_crm_tarea t on t.id = p.tarea_id
     where p.account_id = p_cuenta and p.hecho_at is null and p.vence_at is not null and t.hecha_at is null and t.archivado_at is null
       and coalesce(t.estado, 'pendiente') not in ('hecha', 'cancelada', 'esperando')
       and (p.responsable_id = p_user or (p.responsable_id is null and t.id in (select id from mis)))
  )
  select count(*) filter (where dia < p_hoy), string_agg('• ' || txt || ' — venció el ' || to_char(dia, 'DD/MM') || ' (hace ' || (p_hoy - dia) || ' d)', E'\n' order by vence_at) filter (where dia < p_hoy),
         count(*) filter (where dia = p_hoy), string_agg('• ' || txt || ' — hoy ' || to_char(vence_at at time zone 'Europe/Madrid', 'HH24:MI'), E'\n' order by vence_at) filter (where dia = p_hoy),
         count(*) filter (where dia > p_hoy and dia <= p_hoy + p_dias), string_agg('• ' || txt || ' — ' || to_char(dia, 'DD/MM'), E'\n' order by vence_at) filter (where dia > p_hoy and dia <= p_hoy + p_dias)
    into v_n_rojo, v_rojo, v_n_hoy, v_hoy, v_n_pronto, v_pronto from it;
  if coalesce(v_n_rojo, 0) + coalesce(v_n_hoy, 0) + coalesce(v_n_pronto, 0) = 0 then return; end if;
  select coalesce(nullif(btrim(display_name), ''), '') into v_nombre from public.user_profiles where user_id = p_user and account_id = p_cuenta limit 1;
  o_asunto := 'Sumied · Tus tareas de hoy: ' || concat_ws(', ',
              case when v_n_rojo > 0 then v_n_rojo || ' en rojo' end, case when v_n_hoy > 0 then v_n_hoy || ' para hoy' end,
              case when v_n_pronto > 0 then v_n_pronto || ' próximas' end);
  o_texto := 'Buenos días' || case when v_nombre <> '' then ', ' || v_nombre else '' end || E'.\n'
    || case when v_n_rojo > 0 then E'\nEN ROJO (vencido):\n' || v_rojo || E'\n' else '' end
    || case when v_n_hoy > 0 then E'\nPARA HOY:\n' || v_hoy || E'\n' else '' end
    || case when v_n_pronto > 0 then format(E'\nPRÓXIMOS %s DÍAS:\n', p_dias) || v_pronto || E'\n' else '' end
    || E'\nÁbrelas en Sumied › CRM › Tareas. Este correo es interno; puedes apagarlo en «Avisos por correo» de esa pantalla.';
end $$;

-- El ciclo (cada 5 min): avisos al vencer, y el resumen de la mañana en la hora de cada despacho.
create or replace function public.conta_crm_correo_ciclo(p_ahora timestamptz default now())
returns jsonb language plpgsql security definer set search_path = public as $$
declare r record; v_hora_local int := extract(hour from (p_ahora at time zone 'Europe/Madrid'))::int;
        v_hoy date := (p_ahora at time zone 'Europe/Madrid')::date; v_dow int := extract(isodow from (p_ahora at time zone 'Europe/Madrid'))::int;
        v_venc int := 0; v_res int := 0; v_u uuid; v_asunto text; v_texto text;
begin
  perform pg_advisory_xact_lock(hashtext('conta_crm_correo_ciclo'));
  -- 1 · Pasos (puntos de lista) vencidos en las últimas 48 h
  for r in
    select p.id, p.account_id, p.texto, p.vence_at, t.titulo, coalesce(p.responsable_id, t.responsable_id) quien,
           (p.responsable_id is null) sin_resp, t.id tarea_id, t.registro_id
      from public.conta_crm_tarea_punto p join public.conta_crm_tarea t on t.id = p.tarea_id
     where p.hecho_at is null and p.vence_at < p_ahora and p.vence_at > p_ahora - interval '48 hours'
       and t.hecha_at is null and t.archivado_at is null and coalesce(t.estado, 'pendiente') not in ('hecha', 'cancelada')
  loop
    for v_u in select r.quien where r.quien is not null
               union select x.user_id from public.conta_crm_tarea_persona x where r.sin_resp and x.tarea_id = r.tarea_id and x.papel = 'colaborador'
    loop
      if public._conta_crm_correo_poner(r.account_id, v_u, 'vencida', 'Sumied · Ha vencido un paso: ' || r.texto,
           format(E'Ha vencido el paso «%s» de la tarea «%s» (plazo: %s).\n\nÁbrelo en Sumied › CRM › Tareas.', r.texto, r.titulo, to_char(r.vence_at at time zone 'Europe/Madrid', 'DD/MM HH24:MI')),
           'paso-' || r.id || '-' || extract(epoch from r.vence_at)::bigint || '-' || v_u) then
        perform public._conta_crm_avisar(r.account_id, v_u, 'Vencido el paso: «' || left(r.texto, 120) || '» (' || left(r.titulo, 80) || ')', 'tarea', r.tarea_id, r.registro_id);
        v_venc := v_venc + 1;
      end if;
    end loop;
  end loop;
  -- 2 · Tareas vencidas en las últimas 48 h (el aviso dentro del CRM ya lo da conta_crm_tareas_repasar; aquí, el correo)
  for r in
    select t.id, t.account_id, t.titulo, t.vence_at, t.responsable_id from public.conta_crm_tarea t
     where t.hecha_at is null and t.archivado_at is null and coalesce(t.estado, 'pendiente') not in ('hecha', 'cancelada')
       and t.vence_at < p_ahora and t.vence_at > p_ahora - interval '48 hours'
  loop
    for v_u in select r.responsable_id where r.responsable_id is not null
               union select x.user_id from public.conta_crm_tarea_persona x where x.tarea_id = r.id and x.papel = 'colaborador'
    loop
      if public._conta_crm_correo_poner(r.account_id, v_u, 'vencida', 'Sumied · Ha vencido la tarea: ' || r.titulo,
           format(E'Ha vencido la tarea «%s» (plazo: %s).\n\nÁbrela en Sumied › CRM › Tareas.', r.titulo, to_char(r.vence_at at time zone 'Europe/Madrid', 'DD/MM HH24:MI')),
           'tarea-' || r.id || '-' || extract(epoch from r.vence_at)::bigint || '-' || v_u) then
        v_venc := v_venc + 1;
      end if;
    end loop;
  end loop;
  -- 3 · El resumen de la mañana, en la hora de cada despacho (una vez al día por persona)
  for r in
    select a.account_id, coalesce(c.dias_adelante, 2) dias from (select distinct t.account_id from public.conta_crm_tarea t where t.hecha_at is null and t.archivado_at is null) a
      left join public.conta_crm_correo_ajuste c on c.account_id = a.account_id
     where coalesce(c.hora, 8) = v_hora_local and coalesce(c.resumen_activo, true) and (not coalesce(c.solo_laborables, true) or v_dow <= 5)
  loop
    for v_u in select up.user_id from public.user_profiles up where up.account_id = r.account_id and up.active and up.suspended_at is null
    loop
      select s.o_asunto, s.o_texto into v_asunto, v_texto from public._conta_crm_correo_resumen_de(r.account_id, v_u, v_hoy, r.dias) s;
      if v_texto is not null and public._conta_crm_correo_poner(r.account_id, v_u, 'resumen', v_asunto, v_texto, 'resumen-' || v_u || '-' || r.account_id || '-' || v_hoy) then
        v_res := v_res + 1;
      end if;
    end loop;
  end loop;
  if v_venc + v_res > 0 then perform public._conta_crm_correo_despertar(); end if;
  return jsonb_build_object('vencidas', v_venc, 'resumenes', v_res);
end $$;

-- Despertar a la edge (como conta-crm-push); si no se puede, la recoge el siguiente ciclo.
create or replace function public._conta_crm_correo_despertar() returns void
language plpgsql security definer set search_path = public as $$
declare v_secreto text;
begin
  select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'cron_secret';
  if v_secreto is null or to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') is null then return; end if;
  perform net.http_post(url := public._project_url() || '/functions/v1/conta-crm-correo',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secreto),
    body := jsonb_build_object('accion', 'repasar'), timeout_milliseconds := 60000);
exception when others then
  raise log 'TAV1 · no se ha podido despertar conta-crm-correo: %', sqlerrm;
end $$;

-- Reclamar lo pendiente (con el correo de la persona, leído aquí y nunca del cuerpo de una petición).
create or replace function public.conta_crm_correo_reclamar(p_lote int default 40)
returns table (id bigint, account_id uuid, para text, asunto text, texto text)
language plpgsql security definer set search_path = public as $$
begin
  return query
  with x as (
    update public.conta_crm_correo_cola c set reclamado_at = now(), intentos = c.intentos + 1
     where c.id in (select q.id from public.conta_crm_correo_cola q
                     where q.enviado_at is null and q.intentos < 4 and q.creado_at > now() - interval '3 days'
                       and (q.reclamado_at is null or q.reclamado_at < now() - interval '10 minutes')
                     order by q.id limit p_lote for update skip locked)
    returning c.id, c.account_id, c.user_id, c.asunto, c.texto)
  select x.id, x.account_id, u.email::text, x.asunto, x.texto from x join auth.users u on u.id = x.user_id
    join public.user_profiles up on up.user_id = x.user_id and up.account_id = x.account_id and up.active and up.suspended_at is null;
end $$;

create or replace function public.conta_crm_correo_resultado(p_id bigint, p_ok boolean, p_error text default null) returns void
language sql security definer set search_path = public as $$
  update public.conta_crm_correo_cola set enviado_at = case when p_ok then now() end, error = left(p_error, 300) where id = p_id
$$;

-- Pantalla: lo mío y lo del despacho.
create or replace function public.conta_crm_correo_ajuste_leer(p_cuenta uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare a public.conta_crm_correo_ajuste; p public.conta_crm_correo_pref;
begin
  if not public.belongs_to_account(p_cuenta) then raise exception 'Esa cuenta no es tuya.' using errcode = '42501'; end if;
  select * into a from public.conta_crm_correo_ajuste where account_id = p_cuenta;
  select * into p from public.conta_crm_correo_pref where account_id = p_cuenta and user_id = auth.uid();
  return jsonb_build_object('es_admin', public.current_user_is_admin_of(p_cuenta),
    'resumen_activo', coalesce(a.resumen_activo, true), 'hora', coalesce(a.hora, 8), 'solo_laborables', coalesce(a.solo_laborables, true),
    'dias_adelante', coalesce(a.dias_adelante, 2), 'vencida_inmediata', coalesce(a.vencida_inmediata, true),
    'mi_resumen', coalesce(p.resumen, true), 'mi_vencida', coalesce(p.vencida, true));
end $$;

create or replace function public.conta_crm_correo_ajuste_guardar(p_cuenta uuid, p_datos jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_h int := coalesce((p_datos ->> 'hora')::int, 8); v_d int := coalesce((p_datos ->> 'dias_adelante')::int, 2);
begin
  if not public.belongs_to_account(p_cuenta) then raise exception 'Esa cuenta no es tuya.' using errcode = '42501'; end if;
  if not public.current_user_is_admin_of(p_cuenta) then raise exception 'Solo un administrador cambia los avisos del despacho.' using errcode = '42501'; end if;
  if v_h not between 0 and 23 then raise exception 'La hora va de 0 a 23.' using errcode = '22023'; end if;
  if v_d not between 0 and 14 then raise exception 'Los días de adelanto van de 0 a 14.' using errcode = '22023'; end if;
  insert into public.conta_crm_correo_ajuste as t (account_id, resumen_activo, hora, solo_laborables, dias_adelante, vencida_inmediata, cambiado_at, cambiado_por)
  values (p_cuenta, coalesce((p_datos ->> 'resumen_activo')::boolean, true), v_h, coalesce((p_datos ->> 'solo_laborables')::boolean, true), v_d,
          coalesce((p_datos ->> 'vencida_inmediata')::boolean, true), now(), auth.uid())
  on conflict (account_id) do update set resumen_activo = excluded.resumen_activo, hora = excluded.hora, solo_laborables = excluded.solo_laborables,
    dias_adelante = excluded.dias_adelante, vencida_inmediata = excluded.vencida_inmediata, cambiado_at = now(), cambiado_por = auth.uid();
  return public.conta_crm_correo_ajuste_leer(p_cuenta);
end $$;

create or replace function public.conta_crm_correo_pref_guardar(p_cuenta uuid, p_resumen boolean, p_vencida boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.belongs_to_account(p_cuenta) then raise exception 'Esa cuenta no es tuya.' using errcode = '42501'; end if;
  insert into public.conta_crm_correo_pref (user_id, account_id, resumen, vencida) values (auth.uid(), p_cuenta, coalesce(p_resumen, true), coalesce(p_vencida, true))
  on conflict (user_id, account_id) do update set resumen = excluded.resumen, vencida = excluded.vencida;
  return public.conta_crm_correo_ajuste_leer(p_cuenta);
end $$;

revoke all on function public._conta_crm_correo_poner(uuid, uuid, text, text, text, text) from public, anon, authenticated;
revoke all on function public._conta_crm_correo_resumen_de(uuid, uuid, date, int) from public, anon, authenticated;
revoke all on function public.conta_crm_correo_ciclo(timestamptz) from public, anon, authenticated;
revoke all on function public._conta_crm_correo_despertar() from public, anon, authenticated;
revoke all on function public.conta_crm_correo_reclamar(int) from public, anon, authenticated;
revoke all on function public.conta_crm_correo_resultado(bigint, boolean, text) from public, anon, authenticated;
grant execute on function public.conta_crm_correo_ciclo(timestamptz), public.conta_crm_correo_reclamar(int), public.conta_crm_correo_resultado(bigint, boolean, text) to service_role;
revoke all on function public.conta_crm_correo_ajuste_leer(uuid), public.conta_crm_correo_ajuste_guardar(uuid, jsonb), public.conta_crm_correo_pref_guardar(uuid, boolean, boolean) from public, anon;
grant execute on function public.conta_crm_correo_ajuste_leer(uuid), public.conta_crm_correo_ajuste_guardar(uuid, jsonb), public.conta_crm_correo_pref_guardar(uuid, boolean, boolean) to authenticated;

do $$
begin
  if to_regclass('cron.job') is not null and exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-crm-correo') then perform cron.unschedule('conta-crm-correo'); end if;
    perform cron.schedule('conta-crm-correo', '*/5 * * * *', $cron$select public.conta_crm_correo_ciclo()$cron$);
  end if;
end $$;
