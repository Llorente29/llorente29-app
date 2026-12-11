-- supabase/migrations/20261211T1440_crm04_informes.sql
--
-- CRM04 · Los informes v1 del CRM de Sumied (proyecto «CRM y Renta», encargo 3, Julio 11/12/2026; diseño: «Motor del
-- CRM de Sumied: diseño técnico», secciones «Informes» y «Rapidez y fiabilidad»). SOLO AÑADE: tablas y funciones
-- nuevas, todas conta_crm_inf_*, y dos trabajos de pg_cron. No cambia nada del núcleo (1830, 1832, 1955).
--
--   1. Dos tablas resumen, con la RLS del núcleo (cada uno ve lo de las fichas que ve):
--        conta_crm_inf_ficha      una fila por ficha viva: estado (abierta, ganada, perdida), pasos por los que ha
--                                 pasado, dónde se perdió, origen, servicio, importe, cuándo tuvo precio y cuándo se
--                                 cobró. De aquí salen el embudo, el origen y los ingresos.
--        conta_crm_inf_respuesta  una fila por cada vez que un cliente escribe y espera respuesta (WhatsApp o correo
--                                 de entrada tras una salida, o el primero): cuándo, a qué hora de Madrid, quién
--                                 contestó y en cuántos minutos. Una respuesta automática NO cuenta como respuesta.
--      Las rellena conta_crm_inf_refrescar(): cada 2 minutos solo las fichas con historial nuevo (por el índice
--      conta_crm_actividad_cuenta_idx), y de noche todas (por si cambió el orden o el cierre de un paso).
--   2. conta_crm_inf_ajuste: qué campo de cada tipo de ficha es el «servicio» y cuál el «canal» (por defecto, los
--      campos con clave servicio y canal, si los hay). Así cada despacho, de cualquier sector, elige los suyos.
--   3. Los 5 informes de serie, con los permisos de quien llama (security invoker: la RLS hace el resto):
--        conta_crm_inf_embudo, conta_crm_inf_origen, conta_crm_inf_respuesta, conta_crm_inf_ingresos y
--        conta_crm_inf_carga (la carga de trabajo se lee en vivo: tareas y fichas atascadas).
--      Y conta_crm_inf_fichas(cuenta, filtro): las fichas (o tareas) que forman cada número, leídas de
--      conta_crm_registro / conta_crm_tarea con su RLS de ahora.
--   4. Cada informe dice cuándo se calculó (calculado_at): la pantalla lo enseña.
--
-- Encaja con los permisos de ERP10 como la 1955: si están, reclasifica y pone acc_limite en sus tres tablas, por nombre.
-- No lee ni escribe nada que exista salvo leer el CRM. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261211T1440_crm04_informes.down.sql

-- ── 1 · Lo que eligen los informes de cada tipo de ficha ──────────────────────────────────────────────────────────

create table if not exists public.conta_crm_inf_ajuste (
  objeto_id uuid primary key references public.conta_crm_objeto(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  -- La clave del campo (tipo lista o texto) que agrupa los ingresos («servicio» en una asesoría, «destino» en viajes).
  atributo_servicio text check (atributo_servicio is null or atributo_servicio ~ '^[a-z][a-z0-9_]{0,39}$'),
  -- La clave del campo que dice por dónde llegó la ficha. Sin él (o vacío), el origen de la ficha.
  atributo_canal text check (atributo_canal is null or atributo_canal ~ '^[a-z][a-z0-9_]{0,39}$'),
  cambiado_at timestamptz not null default now()
);
comment on table public.conta_crm_inf_ajuste is
  'CRM04 · Qué campo de cada tipo de ficha es el servicio y cuál el canal en los informes. Sin fila: los campos servicio y canal, si existen.';
alter table public.conta_crm_inf_ajuste enable row level security;
drop policy if exists conta_crm_inf_ajuste_leer on public.conta_crm_inf_ajuste;
create policy conta_crm_inf_ajuste_leer on public.conta_crm_inf_ajuste for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));
drop policy if exists conta_crm_inf_ajuste_admin on public.conta_crm_inf_ajuste;
create policy conta_crm_inf_ajuste_admin on public.conta_crm_inf_ajuste for all to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]) and (select public._conta_crm_mi_rol()) = 'administrador')
  with check (account_id = any ((select public.current_user_account_ids())::uuid[]) and (select public._conta_crm_mi_rol()) = 'administrador');

-- ── 2 · Las tablas resumen ─────────────────────────────────────────────────────────────────────────────────────────

create table if not exists public.conta_crm_inf_ficha (
  registro_id uuid primary key references public.conta_crm_registro(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  objeto_id uuid not null,
  embudo_id uuid,
  paso_id uuid,
  -- Copiados de la ficha al calcular: la RLS de aquí es la de la ficha (como mucho, 2 minutos de retraso).
  responsable_id uuid,
  equipo text,
  estado text not null check (estado in ('abierta', 'ganada', 'perdida')),
  -- Los pasos por los que ha pasado (el primero, cada uno al que se movió y el de ahora).
  pasos_alcanzados uuid[] not null default '{}',
  -- El paso desde el que se movió a uno de cierre «perdido» (la última vez).
  perdido_en uuid,
  origen text not null,
  servicio text,
  importe numeric(14, 2),
  creado_at timestamptz not null,
  paso_desde timestamptz not null,
  ganado_at timestamptz,
  perdido_at timestamptz,
  -- Cuando tuvo precio por primera vez (la propuesta) y cuando llegó a un paso ganado o se apuntó un pago.
  propuesta_at timestamptz,
  cobrado_at timestamptz,
  calculado_at timestamptz not null default now()
);
create index if not exists conta_crm_inf_ficha_embudo_idx on public.conta_crm_inf_ficha (account_id, embudo_id, creado_at);
create index if not exists conta_crm_inf_ficha_creado_idx on public.conta_crm_inf_ficha (account_id, creado_at);
create index if not exists conta_crm_inf_ficha_propuesta_idx on public.conta_crm_inf_ficha (account_id, propuesta_at) where propuesta_at is not null;
create index if not exists conta_crm_inf_ficha_cobrado_idx on public.conta_crm_inf_ficha (account_id, cobrado_at) where cobrado_at is not null;
comment on table public.conta_crm_inf_ficha is
  'CRM04 · Resumen por ficha viva para los informes (embudo, origen, ingresos). Lo recalcula conta_crm_inf_refrescar cada 2 minutos.';

create table if not exists public.conta_crm_inf_respuesta (
  actividad_id uuid primary key,
  account_id uuid not null references public.accounts(id) on delete cascade,
  registro_id uuid not null references public.conta_crm_registro(id) on delete cascade,
  responsable_id uuid,
  equipo text,
  canal text not null check (canal in ('whatsapp', 'correo')),
  entrada_at timestamptz not null,
  -- La hora y el día de la semana (1 lunes … 7 domingo) en Madrid.
  hora smallint not null check (hora between 0 and 23),
  dia smallint not null check (dia between 1 and 7),
  respuesta_at timestamptz,
  respondido_por uuid,
  minutos int,
  calculado_at timestamptz not null default now()
);
create index if not exists conta_crm_inf_respuesta_cuenta_idx on public.conta_crm_inf_respuesta (account_id, entrada_at);
create index if not exists conta_crm_inf_respuesta_registro_idx on public.conta_crm_inf_respuesta (registro_id);
comment on table public.conta_crm_inf_respuesta is
  'CRM04 · Cada mensaje de un cliente que espera respuesta y cuánto tardó (las automáticas no cuentan). Lo recalcula conta_crm_inf_refrescar.';

-- Hasta dónde se ha calculado cada cuenta.
create table if not exists public.conta_crm_inf_estado (
  account_id uuid primary key references public.accounts(id) on delete cascade,
  hasta timestamptz not null,
  todo_at timestamptz,
  fichas int not null default 0,
  ms int not null default 0
);
comment on table public.conta_crm_inf_estado is 'CRM04 · Hasta qué momento están calculados los informes de cada cuenta.';

-- La RLS: la misma de conta_crm_registro (ver), sobre el responsable y el equipo copiados.
alter table public.conta_crm_inf_ficha enable row level security;
drop policy if exists conta_crm_inf_ficha_ver on public.conta_crm_inf_ficha;
create policy conta_crm_inf_ficha_ver on public.conta_crm_inf_ficha for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]) and (
    (select public._conta_crm_mi_rol()) in ('administrador', 'lectura')
    or responsable_id is null or responsable_id = (select auth.uid())
    or ((select public._conta_crm_mi_rol()) = 'encargado' and equipo = (select public._conta_crm_mi_equipo()))));
alter table public.conta_crm_inf_respuesta enable row level security;
drop policy if exists conta_crm_inf_respuesta_ver on public.conta_crm_inf_respuesta;
create policy conta_crm_inf_respuesta_ver on public.conta_crm_inf_respuesta for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]) and (
    (select public._conta_crm_mi_rol()) in ('administrador', 'lectura')
    or responsable_id is null or responsable_id = (select auth.uid())
    or ((select public._conta_crm_mi_rol()) = 'encargado' and equipo = (select public._conta_crm_mi_equipo()))));
alter table public.conta_crm_inf_estado enable row level security;
drop policy if exists conta_crm_inf_estado_ver on public.conta_crm_inf_estado;
create policy conta_crm_inf_estado_ver on public.conta_crm_inf_estado for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));
-- Solo las escribe el cálculo (security definer).
revoke insert, update, delete on public.conta_crm_inf_ficha, public.conta_crm_inf_respuesta, public.conta_crm_inf_estado
  from anon, authenticated;

-- ── 3 · El cálculo ─────────────────────────────────────────────────────────────────────────────────────────────────

-- Recalcula las fichas de una cuenta: todas (p_desde null) o las que tienen historial desde p_desde. Devuelve cuántas.
create or replace function public._conta_crm_inf_calcular(p_cuenta uuid, p_desde timestamptz)
returns int language plpgsql volatile security definer set search_path = public as $$
declare
  n int;
begin
  create temp table if not exists _crm_inf_ids (id uuid primary key) on commit drop;
  truncate _crm_inf_ids;
  if p_desde is null then
    insert into _crm_inf_ids select r.id from public.conta_crm_registro r where r.account_id = p_cuenta;
    -- Las que ya no existen se van solas (on delete cascade); las archivadas, abajo.
  else
    insert into _crm_inf_ids
    select distinct a.registro_id from public.conta_crm_actividad a where a.account_id = p_cuenta and a.at >= p_desde;
  end if;
  get diagnostics n = row_count;
  if n = 0 then return 0; end if;
  analyze _crm_inf_ids;

  delete from public.conta_crm_inf_ficha f using _crm_inf_ids i where f.registro_id = i.id;
  delete from public.conta_crm_inf_respuesta x using _crm_inf_ids i where x.registro_id = i.id;

  insert into public.conta_crm_inf_ficha (registro_id, account_id, objeto_id, embudo_id, paso_id, responsable_id, equipo,
    estado, pasos_alcanzados, perdido_en, origen, servicio, importe, creado_at, paso_desde, ganado_at, perdido_at,
    propuesta_at, cobrado_at)
  select r.id, r.account_id, r.objeto_id, r.embudo_id, r.paso_id, r.responsable_id, r.equipo,
         case p.cierre when 'ganado' then 'ganada' when 'perdido' then 'perdida' else 'abierta' end,
         array(select distinct x from unnest(array[coalesce(h.paso_inicial, r.paso_id), r.paso_id] || coalesce(h.destinos, '{}')) x
                where x is not null),
         case when p.cierre = 'perdido' then h.perdido_en end,
         coalesce(nullif(lower(trim(r.datos ->> coalesce(aj.atributo_canal, 'canal'))), ''), nullif(lower(trim(r.origen)), ''), 'sin_origen'),
         nullif(trim(r.datos ->> coalesce(aj.atributo_servicio, 'servicio')), ''),
         r.importe, r.creado_at, r.paso_desde,
         case when p.cierre = 'ganado' then coalesce(h.ganado_at, r.creado_at) end,
         case when p.cierre = 'perdido' then coalesce(h.perdido_at, r.creado_at) end,
         case when coalesce(r.importe, 0) <= 0 then null
              when i.n is null or jsonb_typeof(i.primer_antes) <> 'null' then r.creado_at
              else coalesce(i.primer_con, r.creado_at) end,
         nullif(least(coalesce(case when p.cierre = 'ganado' then coalesce(h.ganado_at, r.creado_at) end, 'infinity'),
                      coalesce(g.pago_at, 'infinity')), 'infinity')
    from _crm_inf_ids ids
    join public.conta_crm_registro r on r.id = ids.id and r.archivado_at is null
    left join public.conta_crm_paso p on p.id = r.paso_id
    left join public.conta_crm_inf_ajuste aj on aj.objeto_id = r.objeto_id
    left join lateral (
      select (array_agg(nullif(a.datos -> 'cambios' -> 'paso_id' ->> 'antes', '')::uuid order by a.at))[1] as paso_inicial,
             array_agg(distinct nullif(a.datos -> 'cambios' -> 'paso_id' ->> 'despues', '')::uuid) as destinos,
             min(a.at) filter (where pd.cierre = 'ganado') as ganado_at,
             max(a.at) filter (where pd.cierre = 'perdido') as perdido_at,
             (array_agg(nullif(a.datos -> 'cambios' -> 'paso_id' ->> 'antes', '')::uuid order by a.at desc)
                filter (where pd.cierre = 'perdido'))[1] as perdido_en
        from public.conta_crm_actividad a
        left join public.conta_crm_paso pd on pd.id = nullif(a.datos -> 'cambios' -> 'paso_id' ->> 'despues', '')::uuid
       where a.registro_id = r.id and a.tipo = 'cambio' and a.datos -> 'cambios' ? 'paso_id') h on true
    left join lateral (
      select count(*) as n,
             (array_agg(a.datos -> 'cambios' -> 'importe' -> 'antes' order by a.at))[1] as primer_antes,
             min(a.at) filter (where jsonb_typeof(a.datos -> 'cambios' -> 'importe' -> 'despues') = 'number') as primer_con
        from public.conta_crm_actividad a
       where a.registro_id = r.id and a.tipo = 'cambio' and a.datos -> 'cambios' ? 'importe'
      having count(*) > 0) i on true
    left join lateral (
      select min(a.at) as pago_at from public.conta_crm_actividad a where a.registro_id = r.id and a.tipo = 'pago') g on true;

  -- Cada mensaje del cliente que abre una espera (el primero, o el primero después de una salida) y la primera salida
  -- de una persona después de él. Las automáticas (con regla u origen «automatizacion») no son respuesta.
  insert into public.conta_crm_inf_respuesta (actividad_id, account_id, registro_id, responsable_id, equipo, canal,
    entrada_at, hora, dia, respuesta_at, respondido_por, minutos)
  select e.id, r.account_id, r.id, r.responsable_id, r.equipo,
         case when e.tipo = 'wa_entrada' then 'whatsapp' else 'correo' end,
         e.at, extract(hour from e.at at time zone 'Europe/Madrid')::smallint,
         extract(isodow from e.at at time zone 'Europe/Madrid')::smallint,
         s.at, s.autor_id, case when s.at is not null then ceil(extract(epoch from s.at - e.at) / 60)::int end
    from (select a.id, a.registro_id, a.tipo, a.at,
                 lag(a.tipo) over (partition by a.registro_id order by a.at, a.id) as tipo_antes
            from _crm_inf_ids ids
            join public.conta_crm_actividad a on a.registro_id = ids.id
           where a.tipo in ('wa_entrada', 'correo_entrada')
              or (a.tipo in ('wa_salida', 'correo_salida', 'llamada') and a.regla_id is null and a.origen <> 'automatizacion')) e
    join public.conta_crm_registro r on r.id = e.registro_id and r.archivado_at is null
    left join lateral (
      select s.at, s.autor_id from public.conta_crm_actividad s
       where s.registro_id = e.registro_id and s.tipo in ('wa_salida', 'correo_salida', 'llamada')
         and s.regla_id is null and s.origen <> 'automatizacion' and s.at > e.at
       order by s.at limit 1) s on true
   where e.tipo in ('wa_entrada', 'correo_entrada')
     and (e.tipo_antes is null or e.tipo_antes not in ('wa_entrada', 'correo_entrada'));
  return n;
end $$;

-- El trabajo de pg_cron: cada cuenta con CRM, desde su último cálculo (con 5 minutos de solape por las transacciones
-- largas que escriben con una hora de antes), o entera si p_todo o si es la primera vez. Uno a la vez.
create or replace function public.conta_crm_inf_refrescar(p_todo boolean default false, p_cuenta uuid default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  c record;
  v_ahora timestamptz;
  t0 timestamptz;
  n int;
  v_hecho jsonb := '[]'::jsonb;
begin
  if auth.uid() is not null and (p_cuenta is null or not public._conta_crm_es_admin(p_cuenta)) then
    raise exception 'CRM: recalcular los informes lo hace el servidor o un administrador de la cuenta.' using errcode = '42501';
  end if;
  if not pg_try_advisory_xact_lock(hashtext('conta_crm_inf_refrescar')) then
    return jsonb_build_object('ocupado', true);
  end if;
  for c in select distinct o.account_id, s.hasta from public.conta_crm_objeto o
             left join public.conta_crm_inf_estado s on s.account_id = o.account_id
            where p_cuenta is null or o.account_id = p_cuenta loop
    t0 := clock_timestamp();
    v_ahora := clock_timestamp();
    n := public._conta_crm_inf_calcular(c.account_id,
           case when p_todo or c.hasta is null then null else c.hasta - interval '5 minutes' end);
    insert into public.conta_crm_inf_estado as s (account_id, hasta, todo_at, fichas, ms)
    values (c.account_id, v_ahora, case when p_todo or c.hasta is null then v_ahora end, n,
            (extract(epoch from clock_timestamp() - t0) * 1000)::int)
    on conflict (account_id) do update set hasta = excluded.hasta, todo_at = coalesce(excluded.todo_at, s.todo_at),
      fichas = excluded.fichas, ms = excluded.ms;
    if n > 0 then v_hecho := v_hecho || jsonb_build_object('cuenta', c.account_id, 'fichas', n); end if;
  end loop;
  return jsonb_build_object('ocupado', false, 'cuentas', v_hecho);
end $$;

-- ── 4 · Los informes (con los permisos de quien llama) ──────────────────────────────────────────────────────────────

-- Un día de Madrid (inclusive) como instante: desde las 00:00 del primero hasta las 00:00 del siguiente al último.
create or replace function public._conta_crm_inf_desde(p date) returns timestamptz language sql immutable as $$
  select case when p is null then '-infinity'::timestamptz else (p::timestamp at time zone 'Europe/Madrid') end
$$;
create or replace function public._conta_crm_inf_hasta(p date) returns timestamptz language sql immutable as $$
  select case when p is null then 'infinity'::timestamptz else ((p + 1)::timestamp at time zone 'Europe/Madrid') end
$$;

-- El nombre de una persona del despacho (para las filas «por persona»). Solo de una cuenta de quien llama.
create or replace function public._conta_crm_inf_personas(p_cuenta uuid, p_ids uuid[]) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(x::text, coalesce(
           (select nullif(trim(concat_ws(' ', u.nombre, u.apellidos)), '') from public.conta_usuario u
             where u.account_id = p_cuenta and u.user_id = x limit 1),
           (select nullif(trim(p.display_name), '') from public.user_profiles p where p.user_id = x limit 1),
           'Persona sin nombre')), '{}'::jsonb)
    from unnest(p_ids) x
   where x is not null and (auth.uid() is null or public.belongs_to_account(p_cuenta))
$$;

-- Cuándo se calcularon los informes de la cuenta.
create or replace function public._conta_crm_inf_calculado(p_cuenta uuid) returns timestamptz
language sql stable security invoker set search_path = public as $$
  select s.hasta from public.conta_crm_inf_estado s where s.account_id = p_cuenta
$$;

-- 1 · Embudo: cuántas fichas llegaron a cada paso abierto (o más allá, o se ganaron), cuántas están, cuántas se
-- perdieron desde él; y las ganadas y perdidas. Fichas creadas en el periodo.
create or replace function public.conta_crm_inf_embudo(p_cuenta uuid, p_embudo uuid, p_desde date default null, p_hasta date default null)
returns jsonb language sql stable security invoker set search_path = public as $$
  with pasos as (
    select s.id, s.nombre, s.orden, s.cierre, s.color, s.dias_max from public.conta_crm_paso s
     where s.account_id = p_cuenta and s.embudo_id = p_embudo and s.archivado_at is null),
  f as (
    select f.registro_id, f.estado, f.paso_id, f.perdido_en, f.paso_desde,
           (select max(p.orden) from unnest(f.pasos_alcanzados) x join pasos p on p.id = x and p.cierre is null) as llego
      from public.conta_crm_inf_ficha f
     where f.account_id = p_cuenta and f.embudo_id = p_embudo
       and f.creado_at >= public._conta_crm_inf_desde(p_desde) and f.creado_at < public._conta_crm_inf_hasta(p_hasta))
  select jsonb_build_object(
    'calculado_at', public._conta_crm_inf_calculado(p_cuenta),
    'total', (select count(*) from f),
    'abiertas', (select count(*) from f where estado = 'abierta'),
    'ganadas', (select count(*) from f where estado = 'ganada'),
    'perdidas', (select count(*) from f where estado = 'perdida'),
    'pasos', coalesce((select jsonb_agg(jsonb_build_object(
        'paso_id', p.id, 'nombre', p.nombre, 'orden', p.orden, 'cierre', p.cierre, 'color', p.color,
        'llegaron', case when p.cierre is null then (select count(*) from f where f.estado = 'ganada' or f.llego >= p.orden)
                         else (select count(*) from f where f.paso_id = p.id) end,
        'estan', (select count(*) from f where f.paso_id = p.id),
        'perdidas_desde', (select count(*) from f where f.perdido_en = p.id),
        'atascadas', case when p.dias_max is null or p.cierre is not null then 0
                          else (select count(*) from f where f.paso_id = p.id and f.paso_desde < now() - make_interval(days => p.dias_max)) end)
        order by p.cierre nulls first, p.orden) from pasos p), '[]'::jsonb))
$$;

-- 2 · Origen: por canal, cuántas fichas entraron, cuántas se ganaron, se perdieron y cuánto se cobró.
create or replace function public.conta_crm_inf_origen(p_cuenta uuid, p_objeto uuid default null, p_desde date default null, p_hasta date default null)
returns jsonb language sql stable security invoker set search_path = public as $$
  with f as (
    select * from public.conta_crm_inf_ficha f
     where f.account_id = p_cuenta and (p_objeto is null or f.objeto_id = p_objeto)
       and f.creado_at >= public._conta_crm_inf_desde(p_desde) and f.creado_at < public._conta_crm_inf_hasta(p_hasta))
  select jsonb_build_object(
    'calculado_at', public._conta_crm_inf_calculado(p_cuenta),
    'filas', coalesce((select jsonb_agg(x order by x.fichas desc, x.origen) from (
       select origen, count(*) as fichas,
              count(*) filter (where estado = 'ganada' or cobrado_at is not null) as ganadas,
              count(*) filter (where estado = 'perdida') as perdidas,
              count(*) filter (where estado = 'abierta' and cobrado_at is null) as abiertas,
              coalesce(sum(importe) filter (where cobrado_at is not null), 0) as cobrado
         from f group by origen) x), '[]'::jsonb))
$$;

-- 3 · Tiempo de respuesta: por persona (quien contestó; si nadie, el responsable de la ficha) y por hora de Madrid.
create or replace function public.conta_crm_inf_respuesta(p_cuenta uuid, p_desde date default null, p_hasta date default null)
returns jsonb language sql stable security invoker set search_path = public as $$
  with x as (
    select coalesce(x.respondido_por, x.responsable_id) as persona, x.hora, x.minutos
      from public.conta_crm_inf_respuesta x
     where x.account_id = p_cuenta
       and x.entrada_at >= public._conta_crm_inf_desde(p_desde) and x.entrada_at < public._conta_crm_inf_hasta(p_hasta))
  select jsonb_build_object(
    'calculado_at', public._conta_crm_inf_calculado(p_cuenta),
    'total', (select count(*) from x),
    'sin_responder', (select count(*) from x where minutos is null),
    'mediana_min', (select percentile_disc(0.5) within group (order by minutos) from x where minutos is not null),
    'personas', coalesce((select jsonb_agg(y order by y.esperas desc) from (
       select persona, count(*) as esperas, count(minutos) as respondidas, count(*) - count(minutos) as sin_responder,
              percentile_disc(0.5) within group (order by minutos) as mediana_min,
              percentile_disc(0.9) within group (order by minutos) as p90_min,
              count(*) filter (where minutos <= 60) as en_una_hora
         from x group by persona) y), '[]'::jsonb),
    'horas', coalesce((select jsonb_agg(y order by y.hora) from (
       select hora, count(*) as esperas, count(*) - count(minutos) as sin_responder,
              percentile_disc(0.5) within group (order by minutos) as mediana_min
         from x group by hora) y), '[]'::jsonb),
    'nombres', public._conta_crm_inf_personas(p_cuenta, (select array_agg(distinct persona) from x)))
$$;

-- 4 · Ingresos: por mes (de Madrid) y servicio, las propuestas enviadas (tuvo precio), las cobradas y las pendientes
-- (con precio, sin cobrar y sin perder).
create or replace function public.conta_crm_inf_ingresos(p_cuenta uuid, p_objeto uuid default null, p_desde date default null, p_hasta date default null)
returns jsonb language sql stable security invoker set search_path = public as $$
  with f as (
    select * from public.conta_crm_inf_ficha f
     where f.account_id = p_cuenta and (p_objeto is null or f.objeto_id = p_objeto) and f.propuesta_at is not null),
  m as (
    select to_char(f.propuesta_at at time zone 'Europe/Madrid', 'YYYY-MM') as mes, coalesce(f.servicio, '') as servicio,
           1 as enviadas, f.importe as enviado,
           case when f.cobrado_at is null and f.estado <> 'perdida' then 1 else 0 end as pendientes,
           case when f.cobrado_at is null and f.estado <> 'perdida' then f.importe else 0 end as pendiente,
           0 as cobradas, 0::numeric as cobrado
      from f where f.propuesta_at >= public._conta_crm_inf_desde(p_desde) and f.propuesta_at < public._conta_crm_inf_hasta(p_hasta)
    union all
    select to_char(f.cobrado_at at time zone 'Europe/Madrid', 'YYYY-MM'), coalesce(f.servicio, ''), 0, 0, 0, 0, 1, f.importe
      from f where f.cobrado_at >= public._conta_crm_inf_desde(p_desde) and f.cobrado_at < public._conta_crm_inf_hasta(p_hasta))
  select jsonb_build_object(
    'calculado_at', public._conta_crm_inf_calculado(p_cuenta),
    'filas', coalesce((select jsonb_agg(y order by y.mes desc, y.enviado desc) from (
       select mes, nullif(servicio, '') as servicio, sum(enviadas) as enviadas, sum(enviado) as enviado,
              sum(cobradas) as cobradas, sum(cobrado) as cobrado, sum(pendientes) as pendientes, sum(pendiente) as pendiente
         from m group by mes, servicio) y), '[]'::jsonb))
$$;

-- 5 · Carga de trabajo, en vivo: por persona, tareas abiertas, vencidas y para hoy; fichas abiertas y atascadas
-- (más días en su paso de los que dice el paso).
create or replace function public.conta_crm_inf_carga(p_cuenta uuid)
returns jsonb language sql stable security invoker set search_path = public as $$
  with t as (
    select t.responsable_id as persona,
           count(*) as tareas,
           count(*) filter (where t.vence_at < now()) as vencidas,
           count(*) filter (where t.vence_at >= now() and t.vence_at < public._conta_crm_inf_hasta((now() at time zone 'Europe/Madrid')::date)) as hoy
      from public.conta_crm_tarea t
     where t.account_id = p_cuenta and t.hecha_at is null and t.archivado_at is null
     group by t.responsable_id),
  f as (
    select f.responsable_id as persona, count(*) as fichas,
           count(*) filter (where p.dias_max is not null and f.paso_desde < now() - make_interval(days => p.dias_max)) as atascadas
      from public.conta_crm_inf_ficha f
      left join public.conta_crm_paso p on p.id = f.paso_id
     where f.account_id = p_cuenta and f.estado = 'abierta'
     group by f.responsable_id),
  y as (
    select coalesce(t.persona, f.persona) as persona, coalesce(t.tareas, 0) as tareas, coalesce(t.vencidas, 0) as vencidas,
           coalesce(t.hoy, 0) as hoy, coalesce(f.fichas, 0) as fichas, coalesce(f.atascadas, 0) as atascadas
      from t full join f on coalesce(t.persona, '00000000-0000-0000-0000-000000000000') = coalesce(f.persona, '00000000-0000-0000-0000-000000000000'))
  select jsonb_build_object(
    'calculado_at', now(),
    'filas', coalesce((select jsonb_agg(y order by y.vencidas desc, y.tareas desc) from y), '[]'::jsonb),
    'nombres', public._conta_crm_inf_personas(p_cuenta, (select array_agg(persona) from y)))
$$;

-- Las fichas (o tareas) detrás de un número. p_filtro:
--   {"informe": "embudo", "embudo_id", "paso_id"?, "que": "llegaron" | "estan" | "perdidas_desde" | "atascadas" | "ganadas" | "perdidas" | "abiertas" | "todas", "desde"?, "hasta"?}
--   {"informe": "origen", "origen", "objeto_id"?, "que": "fichas" | "ganadas" | "perdidas" | "abiertas", "desde"?, "hasta"?}
--   {"informe": "ingresos", "mes", "servicio"?, "objeto_id"?, "que": "enviadas" | "cobradas" | "pendientes"}
--   {"informe": "respuesta", "persona"?, "hora"?, "que": "esperas" | "sin_responder", "desde"?, "hasta"?}
--   {"informe": "carga", "persona"?, "que": "tareas" | "vencidas" | "hoy" | "fichas" | "atascadas"}
-- «persona» vacía o «ninguna» = sin responsable. Las fichas se leen de conta_crm_registro con la RLS de ahora.
create or replace function public.conta_crm_inf_fichas(p_cuenta uuid, p_filtro jsonb, p_limite int default 200)
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare
  v_inf text := p_filtro ->> 'informe';
  v_que text := coalesce(p_filtro ->> 'que', 'todas');
  v_desde timestamptz := public._conta_crm_inf_desde(nullif(p_filtro ->> 'desde', '')::date);
  v_hasta timestamptz := public._conta_crm_inf_hasta(nullif(p_filtro ->> 'hasta', '')::date);
  v_persona text := p_filtro ->> 'persona';
  v_sin_persona boolean := p_filtro ? 'persona' and coalesce(p_filtro ->> 'persona', '') in ('', 'ninguna');
  v_ids uuid[];
  v_lim int := least(greatest(coalesce(p_limite, 200), 1), 1000);
begin
  if v_inf = 'embudo' then
    select array_agg(f.registro_id) into v_ids
      from public.conta_crm_inf_ficha f
      left join public.conta_crm_paso pp on pp.id = (p_filtro ->> 'paso_id')::uuid
      left join public.conta_crm_paso pa on pa.id = f.paso_id
     where f.account_id = p_cuenta and f.embudo_id = (p_filtro ->> 'embudo_id')::uuid
       and f.creado_at >= v_desde and f.creado_at < v_hasta
       and case v_que
             when 'llegaron' then case when pp.cierre is not null then f.paso_id = pp.id
                                      else f.estado = 'ganada' or exists (
                                        select 1 from unnest(f.pasos_alcanzados) x join public.conta_crm_paso q on q.id = x
                                         where q.embudo_id = f.embudo_id and q.cierre is null and q.orden >= pp.orden) end
             when 'estan' then f.paso_id = pp.id
             when 'perdidas_desde' then f.perdido_en = pp.id
             when 'atascadas' then f.paso_id = pp.id and pp.dias_max is not null and f.paso_desde < now() - make_interval(days => pp.dias_max)
             when 'ganadas' then f.estado = 'ganada'
             when 'perdidas' then f.estado = 'perdida'
             when 'abiertas' then f.estado = 'abierta'
             else true end;
  elsif v_inf = 'origen' then
    select array_agg(f.registro_id) into v_ids from public.conta_crm_inf_ficha f
     where f.account_id = p_cuenta and f.origen = p_filtro ->> 'origen'
       and (p_filtro ->> 'objeto_id' is null or f.objeto_id = (p_filtro ->> 'objeto_id')::uuid)
       and f.creado_at >= v_desde and f.creado_at < v_hasta
       and case v_que when 'ganadas' then f.estado = 'ganada' or f.cobrado_at is not null
                      when 'perdidas' then f.estado = 'perdida'
                      when 'abiertas' then f.estado = 'abierta' and f.cobrado_at is null
                      else true end;
  elsif v_inf = 'ingresos' then
    select array_agg(f.registro_id) into v_ids from public.conta_crm_inf_ficha f
     where f.account_id = p_cuenta and f.propuesta_at is not null
       and (p_filtro ->> 'objeto_id' is null or f.objeto_id = (p_filtro ->> 'objeto_id')::uuid)
       and coalesce(f.servicio, '') = coalesce(p_filtro ->> 'servicio', '')
       and case v_que
             when 'cobradas' then to_char(f.cobrado_at at time zone 'Europe/Madrid', 'YYYY-MM') = p_filtro ->> 'mes'
             when 'pendientes' then to_char(f.propuesta_at at time zone 'Europe/Madrid', 'YYYY-MM') = p_filtro ->> 'mes'
                                    and f.cobrado_at is null and f.estado <> 'perdida'
             else to_char(f.propuesta_at at time zone 'Europe/Madrid', 'YYYY-MM') = p_filtro ->> 'mes' end;
  elsif v_inf = 'respuesta' then
    select array_agg(distinct x.registro_id) into v_ids from public.conta_crm_inf_respuesta x
     where x.account_id = p_cuenta and x.entrada_at >= v_desde and x.entrada_at < v_hasta
       and (not p_filtro ? 'persona' or (v_sin_persona and coalesce(x.respondido_por, x.responsable_id) is null)
            or coalesce(x.respondido_por, x.responsable_id)::text = v_persona)
       and (p_filtro ->> 'hora' is null or x.hora = (p_filtro ->> 'hora')::int)
       and (v_que <> 'sin_responder' or x.minutos is null);
  elsif v_inf = 'carga' and v_que in ('tareas', 'vencidas', 'hoy') then
    -- Las tareas, no las fichas: es lo que forma el número.
    return jsonb_build_object('tipo', 'tareas', 'filas', coalesce((select jsonb_agg(t order by t.vence_at nulls last) from (
      select t.id, t.titulo, t.vence_at, t.responsable_id, t.registro_id, r.titulo as ficha
        from public.conta_crm_tarea t left join public.conta_crm_registro r on r.id = t.registro_id
       where t.account_id = p_cuenta and t.hecha_at is null and t.archivado_at is null
         and (not p_filtro ? 'persona' or (v_sin_persona and t.responsable_id is null) or t.responsable_id::text = v_persona)
         and case v_que when 'vencidas' then t.vence_at < now()
                        when 'hoy' then t.vence_at >= now() and t.vence_at < public._conta_crm_inf_hasta((now() at time zone 'Europe/Madrid')::date)
                        else true end
       order by t.vence_at nulls last limit v_lim) t), '[]'::jsonb));
  elsif v_inf = 'carga' then
    select array_agg(f.registro_id) into v_ids from public.conta_crm_inf_ficha f
      left join public.conta_crm_paso p on p.id = f.paso_id
     where f.account_id = p_cuenta and f.estado = 'abierta'
       and (not p_filtro ? 'persona' or (v_sin_persona and f.responsable_id is null) or f.responsable_id::text = v_persona)
       and (v_que <> 'atascadas' or (p.dias_max is not null and f.paso_desde < now() - make_interval(days => p.dias_max)));
  else
    raise exception 'CRM: no conozco ese informe («%»).', coalesce(v_inf, '') using errcode = '22023';
  end if;
  return jsonb_build_object('tipo', 'fichas', 'total', coalesce(cardinality(v_ids), 0),
    'filas', coalesce((select jsonb_agg(r order by r.ultima_actividad_at desc) from (
      select g.id, g.titulo, g.paso_id, s.nombre as paso, g.responsable_id, g.importe, g.telefono, g.correo,
             g.creado_at, g.ultima_actividad_at
        from public.conta_crm_registro g left join public.conta_crm_paso s on s.id = g.paso_id
       where g.id = any(v_ids) and g.account_id = p_cuenta and g.archivado_at is null
       order by g.ultima_actividad_at desc limit v_lim) r), '[]'::jsonb));
end $$;

revoke all on function public._conta_crm_inf_calcular(uuid, timestamptz) from public, anon, authenticated;
revoke all on function public._conta_crm_inf_personas(uuid, uuid[]) from public, anon;
grant execute on function public._conta_crm_inf_personas(uuid, uuid[]) to authenticated, service_role;
revoke all on function public.conta_crm_inf_refrescar(boolean, uuid) from public, anon;
grant execute on function public.conta_crm_inf_refrescar(boolean, uuid) to authenticated, service_role;
revoke all on function public.conta_crm_inf_embudo(uuid, uuid, date, date) from public, anon;
grant execute on function public.conta_crm_inf_embudo(uuid, uuid, date, date) to authenticated, service_role;
revoke all on function public.conta_crm_inf_origen(uuid, uuid, date, date) from public, anon;
grant execute on function public.conta_crm_inf_origen(uuid, uuid, date, date) to authenticated, service_role;
revoke all on function public.conta_crm_inf_respuesta(uuid, date, date) from public, anon;
grant execute on function public.conta_crm_inf_respuesta(uuid, date, date) to authenticated, service_role;
revoke all on function public.conta_crm_inf_ingresos(uuid, uuid, date, date) from public, anon;
grant execute on function public.conta_crm_inf_ingresos(uuid, uuid, date, date) to authenticated, service_role;
revoke all on function public.conta_crm_inf_carga(uuid) from public, anon;
grant execute on function public.conta_crm_inf_carga(uuid) to authenticated, service_role;
revoke all on function public.conta_crm_inf_fichas(uuid, jsonb, int) from public, anon;
grant execute on function public.conta_crm_inf_fichas(uuid, jsonb, int) to authenticated, service_role;
grant select on public.conta_crm_inf_ficha, public.conta_crm_inf_respuesta, public.conta_crm_inf_estado,
  public.conta_crm_inf_ajuste to authenticated;
grant insert, update, delete on public.conta_crm_inf_ajuste to authenticated;
grant all on public.conta_crm_inf_ficha, public.conta_crm_inf_respuesta, public.conta_crm_inf_estado,
  public.conta_crm_inf_ajuste to service_role;

-- ── 5 · pg_cron (si lo hay): cada 2 minutos lo nuevo; cada noche (03:40 de Madrid en invierno) todo ────────────────
do $$
begin
  if to_regclass('cron.job') is not null and exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-crm-informes') then perform cron.unschedule('conta-crm-informes'); end if;
    perform cron.schedule('conta-crm-informes', '*/2 * * * *', $cron$select public.conta_crm_inf_refrescar()$cron$);
    if exists (select 1 from cron.job where jobname = 'conta-crm-informes-noche') then perform cron.unschedule('conta-crm-informes-noche'); end if;
    perform cron.schedule('conta-crm-informes-noche', '40 2 * * *', $cron$select public.conta_crm_inf_refrescar(true)$cron$);
  end if;
end $$;

-- ── 6 · Encaje con los permisos de ERP10 (si están), solo en las tablas de este fichero ────────────────────────────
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
                and r.recurso in ('conta_crm_inf_ajuste', 'conta_crm_inf_ficha', 'conta_crm_inf_respuesta', 'conta_crm_inf_estado') loop
      perform public._acc_politica_poner(t);
    end loop;
  end if;
end $$;
