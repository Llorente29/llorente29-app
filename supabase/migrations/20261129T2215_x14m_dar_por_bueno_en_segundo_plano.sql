-- supabase/migrations/20261129T2215_x14m_dar_por_bueno_en_segundo_plano.sql
--
-- X14m · «Darlo por bueno» de un ejercicio entero, en segundo plano (Julio, 29/11). SOLO AÑADE: una tabla, cinco funciones
-- nuevas y, donde está pg_cron, un cron.
--
-- Lo que pasó: el 29/11 a las 21:34:55 y 21:36:29 UTC, «Darlo por bueno» la carga del 2025 de QBO Integrity (8.260 asientos)
-- dio 500 las dos veces: «canceling statement due to statement timeout» a los 8,0 s (el statement_timeout de 8 s de los roles
-- authenticated y authenticator; PostgREST corta cada llamada ahí). Darlo por bueno valida cada asiento con su número y su
-- huella encadenada, y cada validación pasa por los ~20 disparadores de journal_entry: el tiempo crece con los asientos. El
-- 2024 (4.425) se dio por bueno desde «Aplicar SQL en producción» (X14h) porque tampoco cabía; este es el «por tandas» que
-- aquella prometía.
--
-- Por qué así y no de otra forma:
--   · Un «set statement_timeout» propio de la función NO sirve: Postgres arma el reloj de una sentencia al empezarla, y un SET
--     dentro de la función (o en su cabecera) no lo cambia. Medido en local: con 1 s de sesión, una función con «set
--     statement_timeout = '10s'» que tarda 3 s se corta igual al segundo.
--   · Por trozos, en transacciones separadas, tampoco: un asiento validado ya no se deshace (journal_entry_inalterable y la
--     huella encadenada), así que un fallo en el trozo 5 dejaría los 4 primeros validados. Dejaría de ser todo o nada.
--   · Así: la pantalla PIDE darlo por bueno (conta_traer_dar_por_bueno_pedir, en milisegundos) y un trabajo de la base
--     (conta_traer_dar_trabajar, cada 10 segundos con pg_cron, fuera de PostgREST y con su propio límite de 30 minutos) llama a
--     la MISMA conta_traer_dar_por_bueno, entera, en UNA transacción, como la persona que lo pidió. Todo o nada, como siempre.
--     Mientras va, dice por dónde va (application_name de su sesión, que se ve al momento desde fuera aunque su transacción no
--     haya acabado); al acabar, deja escrito en conta_traer_dar si se hizo o por qué no, en palabras. La pantalla lo sigue con
--     conta_traer_dar_avance.
--
--   conta_traer_dar                          Un pedido por carga: quién y cuándo lo pidió, de cuántos asientos, y cómo acabó.
--   conta_traer_dar_por_bueno_pedir(c, q)    Para la pantalla (un administrador): mira lo de antes (conta_traer_antes_de_dar_
--                                            por_bueno) y deja el pedido. Pedirlo dos veces no hace nada dos veces.
--   conta_traer_dar_avance(c)                Para la pantalla (los de la cuenta): nada, en_cola, en_marcha (con cuántos lleva),
--                                            hecho (con su frase) o fallo (con su frase).
--   conta_traer_dar_trabajar(c)              Solo el cron (sin carga: el pedido más antiguo) y las pruebas (la suya): entero, en
--                                            una transacción.
--   _conta_traer_dar_va(c, n)                Lo que llama conta_traer_dar_por_bueno cada 100 asientos (la 2216): «por aquí voy».
--                                            Fuera del trabajo no hace nada.
--
-- Nada en el camino del pedido. No cambia ninguna fila al aplicarse. El real lo lanza Julio.

-- 1 · El pedido ---------------------------------------------------------------------------------------------------------------
create table if not exists public.conta_traer_dar (
  import_run_id uuid primary key references public.import_run(id) on delete cascade,
  account_id    uuid not null references public.accounts(id),
  company_id    uuid not null references public.company(id),
  pedido_por    uuid not null,
  quien_nombre  text,
  pedido_en     timestamptz not null default now(),
  asientos      integer not null default 0,
  estado        text not null default 'pedido' check (estado in ('pedido', 'hecho', 'fallo')),
  empezado_en   timestamptz,
  terminado_en  timestamptz,
  segundos      numeric,
  mensaje       text,
  motivo        text,
  tecnico       text,
  resultado     jsonb
);
comment on table public.conta_traer_dar is
  'X14m · «Darlo por bueno» en segundo plano: el pedido de cada carga (quién y cuándo), y cómo acabó: hecho (resultado, la respuesta de conta_traer_dar_por_bueno) o fallo (mensaje, en palabras para la pantalla; motivo, el hint de la función; tecnico, el texto de Postgres). Lo escriben solo las funciones conta_traer_dar_*.';
alter table public.conta_traer_dar enable row level security;
revoke all on public.conta_traer_dar from public, anon, authenticated;
create index if not exists conta_traer_dar_pedidos on public.conta_traer_dar (pedido_en) where estado = 'pedido';

-- 2 · «Por aquí voy» -----------------------------------------------------------------------------------------------------------
-- El trabajo pone en su sesión application_name = «sumied-dar:<carga>:<asientos hechos>». Se ve en pg_stat_activity al momento,
-- desde cualquier otra sesión, aunque la transacción no haya acabado (Postgres lo publica al cambiarlo). Fuera del trabajo (la
-- llamada de siempre, un ensayo) no hace nada.
create or replace function public._conta_traer_dar_va(p_carga uuid, p_hechos integer)
returns void language plpgsql security definer set search_path = public as $$
begin
  if current_setting('application_name', true) like 'sumied-dar:' || p_carga::text || ':%' then
    perform set_config('application_name', 'sumied-dar:' || p_carga::text || ':' || p_hechos, true);
  end if;
end $$;
comment on function public._conta_traer_dar_va(uuid, integer) is
  'X14m · Lo que lleva «Darlo por bueno» en segundo plano (application_name de la sesión del trabajo). Fuera del trabajo, nada.';
revoke all on function public._conta_traer_dar_va(uuid, integer) from public, anon, authenticated;

-- 3 · Pedirlo -----------------------------------------------------------------------------------------------------------------
create or replace function public.conta_traer_dar_por_bueno_pedir(p_carga uuid, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_r public.import_run; v_a jsonb; v_p public.conta_traer_dar; n int;
begin
  select * into v_r from public.import_run where id = p_carga;
  if v_r.id is null or v_r.kind <> 'carga' or not public.belongs_to_account(v_r.account_id) then
    raise exception 'Esa carga no existe.' using errcode = 'P0002';
  end if;
  if not public.current_user_is_admin_of(v_r.account_id) then
    raise exception 'Solo un administrador de la cuenta da por bueno lo traído.' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('conta_traer_dar:' || p_carga::text, 0));
  select * into v_p from public.conta_traer_dar where import_run_id = p_carga for update;
  -- Ya pedido y sin acabar: no se pide dos veces.
  if v_p.estado = 'pedido' then return public.conta_traer_dar_avance(p_carga); end if;
  -- Lo mismo que dice la pantalla antes de darlo por bueno (sin comparar, no cuadra, ya dada…): si no puede, para aquí.
  v_a := public.conta_traer_antes_de_dar_por_bueno(p_carga);
  if not coalesce((v_a->>'puede')::boolean, false) then
    raise exception '%', v_a->>'texto' using errcode = '23514', hint = 'no_puede';
  end if;
  select count(*) into n from public.journal_entry where import_run_id = p_carga and source_type = 'migrated' and status = 'borrador';
  insert into public.conta_traer_dar (import_run_id, account_id, company_id, pedido_por, quien_nombre, asientos)
  values (p_carga, v_r.account_id, v_r.company_id, auth.uid(), coalesce(nullif(trim(p_quien_nombre), ''), public.conta_nombre_actor()), n)
  on conflict (import_run_id) do update set pedido_por = excluded.pedido_por, quien_nombre = excluded.quien_nombre, pedido_en = now(),
    asientos = excluded.asientos, estado = 'pedido', empezado_en = null, terminado_en = null, segundos = null, mensaje = null, motivo = null,
    tecnico = null, resultado = null;
  return public.conta_traer_dar_avance(p_carga);
end $$;
comment on function public.conta_traer_dar_por_bueno_pedir(uuid, text) is
  'X14m · «Darlo por bueno», pedido: un administrador lo pide y la base lo hace en segundo plano (conta_traer_dar_trabajar), entero y en una transacción. Devuelve lo mismo que conta_traer_dar_avance. Si no se puede (sin comparar, no cuadra…), para con la frase de conta_traer_antes_de_dar_por_bueno.';
revoke all on function public.conta_traer_dar_por_bueno_pedir(uuid, text) from public, anon;
grant execute on function public.conta_traer_dar_por_bueno_pedir(uuid, text) to authenticated, service_role;

-- 4 · Por dónde va -------------------------------------------------------------------------------------------------------------
create or replace function public.conta_traer_dar_avance(p_carga uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_r public.import_run; v_p public.conta_traer_dar; v_app text; v_hechos int;
begin
  select * into v_r from public.import_run where id = p_carga;
  if v_r.id is null or v_r.kind <> 'carga' or not public.belongs_to_account(v_r.account_id) then
    raise exception 'Esa carga no existe.' using errcode = 'P0002';
  end if;
  select * into v_p from public.conta_traer_dar where import_run_id = p_carga;
  if v_p.import_run_id is null then return jsonb_build_object('estado', 'nada'); end if;
  if v_p.estado = 'hecho' then
    return jsonb_build_object('estado', 'hecho', 'de', v_p.asientos, 'hechos', v_p.asientos, 'texto', v_p.resultado->>'texto',
                              'pedido_en', v_p.pedido_en, 'terminado_en', v_p.terminado_en, 'por', v_p.quien_nombre);
  end if;
  if v_p.estado = 'fallo' then
    return jsonb_build_object('estado', 'fallo', 'de', v_p.asientos, 'texto', v_p.mensaje, 'motivo', v_p.motivo,
                              'pedido_en', v_p.pedido_en, 'terminado_en', v_p.terminado_en, 'por', v_p.quien_nombre);
  end if;
  -- Pedido: en marcha si hay una sesión trabajando en él (se ve aunque su transacción no haya acabado).
  select a.application_name into v_app from pg_stat_activity a
   where a.application_name like 'sumied-dar:' || p_carga::text || ':%' and a.state <> 'idle' limit 1;
  if v_app is not null then
    v_hechos := coalesce(nullif(split_part(v_app, ':', 3), '')::int, 0);
    return jsonb_build_object('estado', 'en_marcha', 'de', v_p.asientos, 'hechos', least(v_hechos, v_p.asientos),
                              'pedido_en', v_p.pedido_en, 'por', v_p.quien_nombre);
  end if;
  return jsonb_build_object('estado', 'en_cola', 'de', v_p.asientos, 'hechos', 0, 'pedido_en', v_p.pedido_en, 'por', v_p.quien_nombre);
end $$;
comment on function public.conta_traer_dar_avance(uuid) is
  'X14m · Cómo va «Darlo por bueno» de una carga: nada (no se ha pedido), en_cola, en_marcha (hechos de «de» asientos), hecho (texto: la frase de la base) o fallo (texto: por qué, en palabras). Solo lee.';
revoke all on function public.conta_traer_dar_avance(uuid) from public, anon;
grant execute on function public.conta_traer_dar_avance(uuid) to authenticated, service_role;

-- 5 · El trabajo ---------------------------------------------------------------------------------------------------------------
-- Uno cada vez en toda la base (el cerrojo de abajo): una carga de un año entero bloquea la numeración de su empresa mientras
-- dura, y dos a la vez solo se esperarían. Lo llama el cron con «set statement_timeout = '30min'» delante: cada sentencia de la
-- orden arma su reloj al empezar, así que la llamada tiene sus 30 minutos (los 8 s de la API no cuentan aquí).
create or replace function public.conta_traer_dar_trabajar(p_carga uuid default null)
returns text language plpgsql security definer set search_path = public as $$
declare
  p public.conta_traer_dar; v_res jsonb; v_msg text; v_hint text; v_estado text; v_t0 timestamptz;
  v_claims text; v_activa text; v_app text; v_corte text; v_mensaje text;
begin
  if not pg_try_advisory_xact_lock(hashtextextended('conta_traer_dar:trabajo', 0)) then return 'Ya hay otro trabajando.'; end if;
  select * into p from public.conta_traer_dar where estado = 'pedido' and (p_carga is null or import_run_id = p_carga)
   order by pedido_en limit 1 for update skip locked;
  if p.import_run_id is null then return 'Nada pedido.'; end if;

  -- Si una vuelta anterior de este mismo pedido se cortó en el servidor (la sesión se cayó: lo apunta pg_cron, no esta función,
  -- que se deshizo entera), no se repite a ciegas: se dice que se cortó, y se puede volver a pedir.
  if to_regclass('cron.job_run_details') is not null then
    execute $q$select d.return_message from cron.job_run_details d join cron.job j on j.jobid = d.jobid
                where j.jobname = 'conta-traer-dar' and d.status = 'failed' and d.start_time >= $1
                order by d.start_time desc limit 1$q$ into v_corte using p.pedido_en;
  end if;
  if v_corte is not null then
    update public.conta_traer_dar set estado = 'fallo', terminado_en = now(), motivo = 'cortado', tecnico = left(v_corte, 2000),
      mensaje = 'No se ha dado por bueno nada: se ha cortado en el servidor antes de acabar. Todo sigue en prueba, como estaba: vuelve a pulsar «Darlo por bueno».'
     where import_run_id = p.import_run_id;
    return 'Cortado antes.';
  end if;

  v_t0 := clock_timestamp();
  v_app := current_setting('application_name', true);
  perform set_config('application_name', 'sumied-dar:' || p.import_run_id::text || ':0', true);
  update public.conta_traer_dar set empezado_en = now() where import_run_id = p.import_run_id;
  -- Como la persona que lo pidió, si sigue siendo administradora activa de su cuenta: su usuario y su cuenta activa, solo dentro
  -- de esta transacción (como la X14h). Así lo validado lleva su nombre y sus guardas son las mismas que desde la pantalla.
  v_claims := current_setting('request.jwt.claims', true); v_activa := current_setting('folvy.cuenta_activa', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p.pedido_por, 'role', 'authenticated')::text, true);
  perform set_config('folvy.cuenta_activa', p.pedido_por::text || ':' || p.account_id::text, true);
  begin
    v_res := public.conta_traer_dar_por_bueno(p.import_run_id, p.quien_nombre);
  exception
    when query_canceled then
      get stacked diagnostics v_msg = message_text, v_estado = returned_sqlstate;
      v_mensaje := 'No se ha dado por bueno nada: ha tardado más de 30 minutos y se ha cortado. Todo sigue en prueba, como estaba.';
    when others then
      get stacked diagnostics v_msg = message_text, v_hint = pg_exception_hint, v_estado = returned_sqlstate;
      -- Las frases de las funciones de Sumied (23514, 42501, P0002) se enseñan tal cual; lo técnico, en palabras.
      v_mensaje := case when v_estado in ('23514', '42501', 'P0002', '23505') then v_msg
                        else 'No se ha dado por bueno nada: ha fallado en el servidor. Todo sigue en prueba, como estaba.' end;
  end;
  perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);
  perform set_config('folvy.cuenta_activa', coalesce(v_activa, ''), true);
  if v_mensaje is null then
    update public.conta_traer_dar set estado = 'hecho', terminado_en = now(), resultado = v_res,
      segundos = round(extract(epoch from clock_timestamp() - v_t0)::numeric, 1) where import_run_id = p.import_run_id;
  else
    update public.conta_traer_dar set estado = 'fallo', terminado_en = now(), mensaje = v_mensaje, motivo = coalesce(v_hint, v_estado),
      tecnico = left(v_estado || ' ' || coalesce(v_msg, ''), 2000), segundos = round(extract(epoch from clock_timestamp() - v_t0)::numeric, 1)
     where import_run_id = p.import_run_id;
  end if;
  perform set_config('application_name', coalesce(v_app, ''), true);
  return coalesce(v_mensaje, v_res->>'texto');
end $$;
comment on function public.conta_traer_dar_trabajar(uuid) is
  'X14m · El trabajo de «Darlo por bueno» en segundo plano: el pedido más antiguo (o el de esa carga, para las pruebas), con conta_traer_dar_por_bueno entera en una transacción (todo o nada), como quien lo pidió, y deja escrito cómo acabó. Solo el cron conta-traer-dar.';
revoke all on function public.conta_traer_dar_trabajar(uuid) from public, anon, authenticated;

-- 6 · El cron, donde está pg_cron (staging y producción; una base local no lo tiene) -------------------------------------------
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-traer-dar') then perform cron.unschedule('conta-traer-dar'); end if;
    perform cron.schedule('conta-traer-dar', '10 seconds',
      $cron$set statement_timeout = '30min'; set lock_timeout = '2min'; select public.conta_traer_dar_trabajar()$cron$);
  end if;
end $$;
