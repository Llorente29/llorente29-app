-- LABORAL · LAB3f · «Actualizar con Cegid»: un botón que lee todas las empresas y trae a sus trabajadores, en el servidor.
-- cambia: _lab_listado_cuenta · prueba: supabase/staging/sql/20261228_kw505m_actualizar_prueba.sql
--
--   · El botón solo pide la vuelta. La hace conta-laboral-actualizar, empresa a empresa, con las mismas lab_listado_* de siempre: mismas reglas, mismos lotes y el
--     mismo «Deshacer». No depende de que la pantalla siga abierta.
--   · Lo dudoso no frena: la persona se queda fuera, sale en una lista y se dice sí o no una sola vez (traer / no_traer, por su código de Cegid).
--   · Cada mañana a las 7:00 se repite sola, si está encendido. Nace al pedir la primera vuelta. Una empresa deshecha no se vuelve a traer sola.
--   · Un solo turno por despacho y nunca a la vez que la lectura de nóminas: con varias a la vez, Cegid falla. De 23:55 a 7:00 no se lee.
--   · Dos tablas nuevas, sin permiso directo para nadie. En ellas, solo cuentas, códigos y motivos: ningún nombre. No toca ninguna fila que ya exista.
-- Vuelta atrás: supabase/vuelta-atras/20261228T1530_kw505m_actualizar_desde_cegid.down.sql
set local lock_timeout = '10s';
do $$ begin
  if to_regclass('public.lab_nomina_cegid_empresa') is null then raise exception 'Actualizar con Cegid necesita antes LAB3g.'; end if;
end $$;
select public._respaldar_funcion('public._lab_listado_cuenta()', '20261228T1530');

-- ── 1 · Las tablas ──
create table if not exists public.lab_cegid_vuelta (
  account_id uuid primary key references public.accounts (id) on delete cascade,
  pedida_en timestamptz not null default now(),
  pedida_por uuid,
  automatica boolean not null default false,
  acabada_en timestamptz,
  cada_dia boolean not null default true,
  turno uuid,
  turno_en timestamptz,
  espera_hasta timestamptz
);
comment on table public.lab_cegid_vuelta is 'LAB3f · La última actualización con el laboral de Cegid de cada despacho: cuándo se pidió, si ha acabado, quién tiene el turno y si se repite cada mañana.';

create table if not exists public.lab_cegid_empresa (
  empresa_id uuid primary key references public.conta_despacho_empresa (id) on delete cascade,
  account_id uuid not null references public.accounts (id) on delete cascade,
  codigo bigint not null,
  estado text not null default 'pendiente' check (estado in ('pendiente', 'hecha', 'sin_nadie', 'fallo', 'deshecha')),
  intentos int not null default 0,
  hecha_en timestamptz,
  motivo text,
  lote_id uuid references public.lab_import_lote (id) on delete set null,
  cuenta jsonb,
  revisar jsonb not null default '[]'::jsonb,
  traer bigint[] not null default '{}',
  no_traer bigint[] not null default '{}'
);
create index if not exists lab_cegid_empresa_cuenta on public.lab_cegid_empresa (account_id, estado);
create index if not exists lab_cegid_empresa_lote on public.lab_cegid_empresa (lote_id);
comment on table public.lab_cegid_empresa is 'LAB3f · Cada empresa en la actualización con Cegid: cómo quedó, sus cuentas, quién queda por revisar o fuera (fila, código y motivo, sin nombres) y a quién se ha dicho que sí o que no.';

do $$
declare t text;
begin
  foreach t in array array['lab_cegid_vuelta', 'lab_cegid_empresa'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;

-- ── 2 · Quién puede usar lab_listado_*: el administrador, como hasta ahora, o el servidor dentro de su turno ──
create or replace function public._lab_listado_cuenta() returns uuid
language plpgsql stable security definer set search_path = public as $$
declare
  -- Solo lo pone _lab_cegid_listado, que antes comprueba el turno. Con una sesión de persona no vale de nada.
  v_turno uuid := case when auth.role() = 'service_role' then nullif(current_setting('lab.cegid_cuenta', true), '')::uuid end;
  v_acc uuid := coalesce(v_turno, public._cuenta_activa());
begin
  if v_turno is null and (v_acc is null or not public.current_user_is_admin_of(v_acc) or not public._acc_libre()) then
    raise exception 'NO_AUTORIZADO' using errcode = '42501', hint = 'El listado trae a los trabajadores de todas las empresas: solo lo hace un administrador.';
  end if;
  if not exists (select 1 from public.accounts a where a.id = v_acc and a.product_brand is not null) then
    raise exception 'SOLO_DESPACHOS' using errcode = '22023', hint = 'Los listados de varias empresas son para los despachos.';
  end if;
  return v_acc;
end $$;

-- ── 3 · Pedir una vuelta ──
create or replace function public._lab_cegid_hora() returns boolean language sql stable set search_path = public as $$
  select (now() at time zone 'Europe/Madrid')::time between '07:00' and '23:55'
$$;

/* Por qué no se puede leer ahora: la hora, o que ya hay otra lectura (un turno sin señales en 4 minutos se da por muerto). null: se puede. */
create or replace function public._lab_cegid_ocupado() returns text language sql stable security definer set search_path = public as $$
  select case when not public._lab_cegid_hora() then 'De 23:55 a 7:00 no se lee Cegid.'
              when exists (select 1 from public.lab_cegid_vuelta where turno_en > now() - interval '4 minutes') then 'Se están actualizando todas las empresas con Cegid. Prueba dentro de unos minutos.'
              when exists (select 1 from public.lab_nomina_cegid_empresa where reservada_en > now() - interval '4 minutes') then 'Se están leyendo nóminas de Cegid. Prueba dentro de unos minutos.' end
$$;

/* Si queda algo traído de Cegid de esa empresa, sin deshacer. */
create or replace function public._lab_cegid_traido(e public.lab_cegid_empresa) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.lab_import_lote l where l.account_id = e.account_id and l.formato = 'listado' and l.via = 'conexion' and l.estado = 'aplicado' and l.fichero_nombre like '%(' || e.codigo || ')')
$$;

/* Todas las empresas abiertas en Sumied y con código. Si ya hay una vuelta en marcha, no la reinicia: solo deja de esperar. */
create or replace function public._lab_cegid_pedir(p_cuenta uuid, p_quien uuid, p_automatica boolean) returns boolean
language plpgsql security definer set search_path = public as $$
declare v public.lab_cegid_vuelta;
begin
  perform pg_advisory_xact_lock(hashtext('lab_cegid:' || p_cuenta::text));
  select * into v from public.lab_cegid_vuelta where account_id = p_cuenta;
  if v.account_id is not null and v.acabada_en is null and v.pedida_en > now() - interval '6 hours' then
    update public.lab_cegid_vuelta set espera_hasta = null where account_id = p_cuenta;
    return false;
  end if;
  insert into public.lab_cegid_vuelta as x (account_id, pedida_por, automatica) values (p_cuenta, p_quien, p_automatica)
  on conflict (account_id) do update set pedida_en = now(), pedida_por = excluded.pedida_por, automatica = excluded.automatica, acabada_en = null, espera_hasta = null;
  delete from public.lab_cegid_empresa e where e.account_id = p_cuenta
     and not exists (select 1 from public.conta_despacho_empresa d where d.id = e.empresa_id and d.account_id = p_cuenta and d.company_id is not null and btrim(d.codigo) ~ '^0*[1-9][0-9]{0,8}$');
  insert into public.lab_cegid_empresa as x (empresa_id, account_id, codigo)
  select d.id, d.account_id, btrim(d.codigo)::bigint from public.conta_despacho_empresa d
   where d.account_id = p_cuenta and d.company_id is not null and btrim(d.codigo) ~ '^0*[1-9][0-9]{0,8}$'
  on conflict (empresa_id) do update set account_id = excluded.account_id, codigo = excluded.codigo, estado = 'pendiente', intentos = 0, motivo = null;
  if p_automatica then
    -- Lo último que se hizo con lo traído de esa empresa fue deshacerlo: sola no vuelve.
    update public.lab_cegid_empresa e set estado = case when public._lab_cegid_traido(e) then 'hecha' else 'deshecha' end
     where e.account_id = p_cuenta and (select l.estado from public.lab_import_lote l
       where l.account_id = p_cuenta and l.formato = 'listado' and l.via = 'conexion' and l.aplicado_at is not null and l.fichero_nombre like '%(' || e.codigo || ')'
       order by l.aplicado_at desc limit 1) = 'deshecho';
  end if;
  return true;
end $$;

-- ── 4 · Lo que usa el servidor ──
/* El turno y la siguiente empresa. Sin turno, coge el de un despacho con trabajo. Un turno sin señales en 4 minutos se da por muerto. null: no hay nada que hacer. */
create or replace function public._lab_cegid_tomar(p_turno uuid default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v public.lab_cegid_vuelta; e public.lab_cegid_empresa; v_nombre text; v_company uuid; v_nif text;
begin
  if not public._lab_cegid_hora() then return null; end if;
  if p_turno is null then
    -- El segundo es el de la lectura de nóminas: así no cogen turno las dos a la vez.
    perform pg_advisory_xact_lock(hashtext('lab_cegid_turno')), pg_advisory_xact_lock(hashtext('lab_nominas_cegid'));
    if public._lab_cegid_ocupado() is not null then return null; end if;
    select * into v from public.lab_cegid_vuelta x where x.acabada_en is null and coalesce(x.espera_hasta, now()) <= now() order by x.pedida_en limit 1 for update;
  else
    select * into v from public.lab_cegid_vuelta x where x.turno = p_turno for update;
    if v.account_id is null then raise exception 'TURNO_PERDIDO' using errcode = '55000'; end if;
  end if;
  if v.account_id is null then return null; end if;
  update public.lab_cegid_empresa set estado = 'fallo', motivo = coalesce(motivo, 'No ha dado tiempo a leerla.') where account_id = v.account_id and estado = 'pendiente' and intentos >= 3;
  select * into e from public.lab_cegid_empresa x where x.account_id = v.account_id and x.estado = 'pendiente' order by x.intentos, x.codigo limit 1 for update;
  if e.empresa_id is null then
    update public.lab_cegid_vuelta set acabada_en = now(), turno = null, turno_en = null where account_id = v.account_id;
    -- Con gente nueva, sus nóminas anteriores: las pide a su propia cola, si está puesta. Que falle no estropea la vuelta.
    if to_regprocedure('public._lab_nominas_cegid_pedir(uuid, uuid)') is not null
       and exists (select 1 from public.lab_cegid_empresa x where x.account_id = v.account_id and x.hecha_en >= v.pedida_en and (x.cuenta #>> '{entran,crear}')::int > 0) then
      begin execute 'select public._lab_nominas_cegid_pedir($1, null)' using v.account_id;
      exception when others then raise warning 'Actualizar con Cegid: no se han podido pedir las nóminas (%)', sqlstate; end;
    end if;
    return null;
  end if;
  update public.lab_cegid_vuelta set turno = coalesce(p_turno, gen_random_uuid()), turno_en = now(), espera_hasta = null where account_id = v.account_id returning * into v;
  update public.lab_cegid_empresa set intentos = intentos + 1 where empresa_id = e.empresa_id;
  select d.company_id, coalesce(nullif(btrim(c.legal_name), ''), nullif(btrim(c.trade_name), ''), 'Empresa ' || e.codigo) into v_company, v_nombre
    from public.conta_despacho_empresa d left join public.company c on c.id = d.company_id where d.id = e.empresa_id;
  return jsonb_build_object('turno', v.turno, 'account_id', v.account_id, 'empresa_id', e.empresa_id, 'codigo', e.codigo::text, 'nombre', v_nombre, 'traer', e.traer, 'no_traer', e.no_traer,
    -- A quien ya se trajo y alguien ha borrado en Sumied, o ha pasado a otra empresa, no se le vuelve a crear sin preguntar.
    'borrados', (select coalesce(jsonb_agg(z.cod), '[]'::jsonb) from (select q.cod from (
       select (f.datos ->> 'Código')::bigint as cod, bool_or(em.id is not null) as esta
         from public.lab_import_lote l join public.lab_import_fila f on f.lote_id = l.id and f.hoja = 'trabajadores' and f.destino_id is not null left join public.employees em on em.id = f.destino_id and em.company_id = v_company
        where l.account_id = v.account_id and l.formato = 'listado' and l.via = 'conexion' and l.estado = 'aplicado' and l.fichero_nombre like '%(' || e.codigo || ')' and f.datos ->> 'Código' ~ '^[0-9]{1,12}$'
        group by 1) q where not q.esta
        -- Salvo que se acabe de decir que sí. Vale para esta vez: si se vuelve a borrar, se vuelve a preguntar.
        except select (r ->> 'codigo')::bigint from jsonb_array_elements(e.revisar) r where (r ->> 'dicho')::boolean) z),
    -- Lo que se leyó de esta empresa y no se trajo: lleva datos personales y, en cuanto se guarde lo nuevo, ya no sirve. Lo de hace poco puede ser de alguien que lo está mirando.
    'restos', (select coalesce(jsonb_agg(l.id), '[]'::jsonb) from public.lab_import_lote l
       where l.account_id = v.account_id and l.formato = 'listado' and l.via = 'conexion' and l.estado in ('abierto', 'ensayado') and l.fichero_nombre like '%(' || e.codigo || ')'
         and (l.id = e.lote_id or l.subido_por is null or l.subido_at < now() - interval '2 hours')));
end $$;

/* El servidor sigue vivo. Va aparte de lo que tarda (ensayar, aplicar): si no, tendría cogida la fila que también tocan los botones de la pantalla. */
create or replace function public._lab_cegid_latido(p_turno uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.lab_cegid_vuelta set turno_en = now() where turno = p_turno;
  if not found then raise exception 'TURNO_PERDIDO' using errcode = '55000'; end if;
end $$;

/* Una lab_listado_* por cuenta del despacho que tiene el turno. */
create or replace function public._lab_cegid_listado(p_turno uuid, p_que text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public set statement_timeout to '55s' as $$
declare v public.lab_cegid_vuelta; r jsonb;
begin
  select * into v from public.lab_cegid_vuelta where turno = p_turno;
  if v.account_id is null or auth.role() is distinct from 'service_role' then raise exception 'TURNO_PERDIDO' using errcode = '55000'; end if;
  perform set_config('lab.cegid_cuenta', v.account_id::text, true);
  r := case p_que
    when 'abrir' then public.lab_listado_abrir(p ->> 'nombre', p ->> 'huella', p -> 'cabeceras', 'conexion')
    when 'cargar' then public.lab_listado_cargar((p ->> 'lote')::uuid, p -> 'filas', coalesce((p ->> 'de_nuevo')::boolean, false))
    when 'mapear' then public.lab_listado_mapear((p ->> 'lote')::uuid, p -> 'mapeo')
    when 'ensayar' then public.lab_listado_ensayar((p ->> 'lote')::uuid, (p ->> 'filas')::int)
    when 'elegir' then public.lab_listado_elegir((p ->> 'lote')::uuid, (p ->> 'fila')::uuid, p ->> 'accion')
    when 'aplicar' then public.lab_listado_aplicar((p ->> 'lote')::uuid, p -> 'resumen')
    when 'deshacer' then public.lab_listado_deshacer((p ->> 'lote')::uuid) end;
  perform set_config('lab.cegid_cuenta', '', true);
  if r is null then raise exception 'QUE_DESCONOCIDO' using errcode = '22023'; end if;
  -- Queda a nombre de quien pulsó el botón; en la vuelta de la mañana, de nadie.
  if p_que = 'aplicar' then update public.lab_import_lote set aplicado_por = v.pedida_por where id = (p ->> 'lote')::uuid; end if;
  return r;
end $$;

/* Cómo ha quedado una empresa. Un fallo se vuelve a intentar hasta tres veces; «otra_vez» (no ha dado tiempo por haber empezado tarde) no cuenta como intento. */
create or replace function public._lab_cegid_guardar(p_turno uuid, p_empresa uuid, p_estado text, p_motivo text default null, p_lote uuid default null, p_cuenta jsonb default null, p_revisar jsonb default '[]') returns void
language plpgsql security definer set search_path = public as $$
declare v public.lab_cegid_vuelta; v_acc uuid; e public.lab_cegid_empresa; v_entran jsonb;
begin
  update public.lab_cegid_vuelta set turno_en = now() where turno = p_turno returning * into v;
  v_acc := v.account_id;
  if v_acc is null then raise exception 'TURNO_PERDIDO' using errcode = '55000'; end if;
  select * into e from public.lab_cegid_empresa where empresa_id = p_empresa and account_id = v_acc for update;
  -- Una lista vacía donde había gente es un fallo de Cegid: allí las bajas siguen estando.
  if p_estado = 'sin_nadie' and ((e.cuenta ->> 'personas')::int > 0 or exists (select 1 from public.conta_despacho_empresa d join public.employees em on em.company_id = d.company_id
       join public.lab_persona lp on lp.employee_id = em.id where d.id = p_empresa and lp.codigo_cegid is not null)) then
    p_estado := 'fallo'; p_motivo := 'Cegid no ha dado ningún trabajador de esta empresa, y antes sí los daba.';
  end if;
  if p_estado = 'otra_vez' then
    update public.lab_cegid_empresa set intentos = greatest(intentos - 1, 0) where empresa_id = p_empresa and account_id = v_acc;
  elsif p_estado = 'fallo' then
    -- Se conserva lo de la última vez que se leyó bien.
    update public.lab_cegid_empresa set estado = case when intentos >= 3 then 'fallo' else 'pendiente' end, motivo = left(p_motivo, 300) where empresa_id = p_empresa and account_id = v_acc;
  else
    -- Lo que ha entrado desde que se pidió, aunque una empresa se lea dos veces (al decir sí o no a alguien).
    if p_cuenta is not null then
      select jsonb_object_agg(k, coalesce((p_cuenta ->> k)::int, 0) + case when e.hecha_en >= v.pedida_en then coalesce((e.cuenta #>> array['entran', k])::int, 0) else 0 end)
        into v_entran from unnest(array['crear', 'completar', 'contratos']) k;
      p_cuenta := p_cuenta || jsonb_build_object('entran', v_entran);
    end if;
    -- Si mientras se leía se ha dicho sí o no a alguien (intentos a cero), se vuelve a leer, sin olvidar lo dicho.
    if e.intentos = 0 then
      select coalesce(jsonb_agg(n.r || coalesce((select jsonb_build_object('dicho', o -> 'dicho') from jsonb_array_elements(e.revisar) o where o -> 'codigo' = n.r -> 'codigo' and o ? 'dicho' limit 1), '{}'::jsonb) order by n.i), '[]'::jsonb)
        into p_revisar from jsonb_array_elements(coalesce(p_revisar, '[]'::jsonb)) with ordinality n(r, i);
    end if;
    update public.lab_cegid_empresa set estado = case when intentos = 0 then 'pendiente' else p_estado end, motivo = null, hecha_en = now(), lote_id = p_lote, cuenta = p_cuenta, revisar = coalesce(p_revisar, '[]'::jsonb)
     where empresa_id = p_empresa and account_id = v_acc;
  end if;
end $$;

create or replace function public._lab_cegid_despertar() returns boolean
language plpgsql security definer set search_path = public as $$
declare v_secreto text; r record; v_ahora timestamp := now() at time zone 'Europe/Madrid';
begin
  if v_ahora::time between '07:00' and '11:59' then
    for r in select v.account_id from public.lab_cegid_vuelta v where v.cada_dia and (v.pedida_en at time zone 'Europe/Madrid')::date < v_ahora::date
                and exists (select 1 from public.account_connector ac join public.connector c on c.id = ac.connector_id where ac.account_id = v.account_id and ac.scope = 'account' and c.code = 'erp10_laboral') loop
      perform public._lab_cegid_pedir(r.account_id, null, true);
    end loop;
  end if;
  if public._lab_cegid_ocupado() is not null or not exists (select 1 from public.lab_cegid_vuelta where acabada_en is null and coalesce(espera_hasta, now()) <= now()) then return false; end if;
  select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'cron_secret';
  if v_secreto is null then raise exception 'Falta cron_secret en el Vault: no se puede despertar a conta-laboral-actualizar.' using errcode = '55000'; end if;
  perform net.http_post(url := public._project_url() || '/functions/v1/conta-laboral-actualizar',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secreto), body := '{}'::jsonb, timeout_milliseconds := 150000);
  return true;
end $$;

/* Se acaba aquí: lo que quedaba por leer sale sin leer, con el motivo. */
create or replace function public._lab_cegid_parar(p_turno uuid, p_motivo text) returns void
language plpgsql security definer set search_path = public as $$
declare v_acc uuid;
begin
  update public.lab_cegid_vuelta set turno = null, turno_en = null, espera_hasta = null, acabada_en = now() where turno = p_turno returning account_id into v_acc;
  update public.lab_cegid_empresa set estado = 'fallo', motivo = left(p_motivo, 300) where account_id = v_acc and estado = 'pendiente';
end $$;

/* Deja el turno. Si queda trabajo, sigue enseguida; si Cegid no contesta, espera esos minutos, y tras dos horas sin leer ninguna se acaba. */
create or replace function public._lab_cegid_soltar(p_turno uuid, p_espera int default 0) returns void
language plpgsql security definer set search_path = public as $$
declare v public.lab_cegid_vuelta;
begin
  select * into v from public.lab_cegid_vuelta where turno = p_turno for update;
  if v.account_id is null then return; end if;
  if p_espera > 0 and v.pedida_en < now() - interval '2 hours' and not exists (select 1 from public.lab_cegid_empresa where account_id = v.account_id and hecha_en > now() - interval '2 hours') then
    perform public._lab_cegid_parar(p_turno, 'Cegid no contesta.');
    return;
  end if;
  update public.lab_cegid_vuelta set turno = null, turno_en = null, espera_hasta = case when p_espera > 0 then now() + make_interval(mins => p_espera) end where turno = p_turno;
  if p_espera = 0 then perform public._lab_cegid_despertar(); end if;
end $$;

-- ── 5 · Lo que usa la pantalla. Solo el administrador (_lab_listado_cuenta) ──
create or replace function public.lab_cegid_actualizar() returns boolean
language plpgsql security definer set search_path = public as $$
declare v_acc uuid := public._lab_listado_cuenta(); v_nueva boolean;
begin
  if not exists (select 1 from public.account_connector ac join public.connector c on c.id = ac.connector_id where ac.account_id = v_acc and ac.scope = 'account' and c.code = 'erp10_laboral') then
    raise exception 'SIN_CONEXION' using errcode = '22023', hint = 'El despacho aún no está conectado con el laboral de Cegid.';
  end if;
  v_nueva := public._lab_cegid_pedir(v_acc, auth.uid(), false);
  perform public._lab_cegid_despertar();
  return v_nueva;
end $$;

create or replace function public.lab_cegid_cada_dia(p_si boolean) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_acc uuid := public._lab_listado_cuenta();
begin
  update public.lab_cegid_vuelta set cada_dia = coalesce(p_si, false) where account_id = v_acc;
  if not found then raise exception 'SIN_VUELTA' using errcode = '22023', hint = 'Primero pulsa «Actualizar con Cegid».'; end if;
  return coalesce(p_si, false);
end $$;

/* Sí o no a una persona de la lista: se recuerda, y su empresa se vuelve a mirar. */
create or replace function public.lab_cegid_decidir(p_empresa uuid, p_codigo bigint, p_traer boolean) returns void
language plpgsql security definer set search_path = public as $$
declare v_acc uuid := public._lab_listado_cuenta();
begin
  if p_codigo is null or p_traer is null then raise exception 'FALTA_POR_DECIR' using errcode = '22023'; end if;
  -- Primero la vuelta y luego la empresa, como el servidor: al revés se esperarían el uno al otro.
  perform 1 from public.lab_cegid_vuelta where account_id = v_acc for update;
  update public.lab_cegid_empresa set estado = 'pendiente', intentos = 0, motivo = null,
         traer = case when p_traer then array_append(array_remove(traer, p_codigo), p_codigo) else array_remove(traer, p_codigo) end,
         no_traer = case when p_traer then array_remove(no_traer, p_codigo) else array_append(array_remove(no_traer, p_codigo), p_codigo) end,
         revisar = (select jsonb_agg(case when (r.v ->> 'codigo')::bigint = p_codigo then r.v || jsonb_build_object('dicho', p_traer) else r.v end order by r.o) from jsonb_array_elements(revisar) with ordinality r(v, o))
   where empresa_id = p_empresa and account_id = v_acc and revisar @> jsonb_build_array(jsonb_build_object('codigo', p_codigo));
  if not found then raise exception 'NO_ESTA_EN_LA_LISTA' using errcode = '22023', hint = 'Esa persona ya no está en la lista.'; end if;
  update public.lab_cegid_vuelta set acabada_en = null, espera_hasta = null, pedida_por = auth.uid() where account_id = v_acc;
  perform public._lab_cegid_despertar();
end $$;

/* Cómo está de verdad: si después de leerla alguien deshizo todo lo traído, sus cuentas ya no son lo que hay. */
create or replace function public._lab_cegid_situacion(e public.lab_cegid_empresa) returns text
language sql stable security definer set search_path = public as $$
  select case when e.estado in ('hecha', 'fallo') and not public._lab_cegid_traido(e) and exists (select 1 from public.lab_import_lote l where l.account_id = e.account_id and l.formato = 'listado' and l.via = 'conexion' and l.estado = 'deshecho'
     and l.fichero_nombre like '%(' || e.codigo || ')' and (l.resumen #>> '{deshecho,at}')::timestamptz > e.hecha_en) then 'deshecha' else e.estado end
$$;

/* Todo lo de la pantalla. Los nombres salen de lo leído, que solo ve el administrador; en estas tablas no los hay. */
create or replace function public.lab_cegid_estado() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_acc uuid := public._lab_listado_cuenta(); v_nominas jsonb;
begin
  if to_regprocedure('public._lab_nominas_cegid_estado(uuid)') is not null then execute 'select public._lab_nominas_cegid_estado($1)' into v_nominas using v_acc; end if;
  return jsonb_build_object('nominas', v_nominas,
    'conexion', exists (select 1 from public.account_connector ac join public.connector c on c.id = ac.connector_id where ac.account_id = v_acc and ac.scope = 'account' and c.code = 'erp10_laboral'),
    'abre', public._lab_cegid_hora(),
    'vuelta', (select jsonb_build_object('pedida_en', v.pedida_en, 'acabada_en', v.acabada_en, 'automatica', v.automatica, 'cada_dia', v.cada_dia, 'espera_hasta', case when v.espera_hasta > now() then v.espera_hasta end)
                 from public.lab_cegid_vuelta v where v.account_id = v_acc),
    'empresas', (select coalesce(jsonb_agg(jsonb_build_object('id', e.empresa_id, 'codigo', e.codigo::text, 'nombre', coalesce(nullif(btrim(c.legal_name), ''), nullif(btrim(c.trade_name), ''), 'Empresa ' || e.codigo),
                     'estado', public._lab_cegid_situacion(e), 'motivo', e.motivo, 'cuenta', e.cuenta, 'hecha_en', e.hecha_en,
                     'traidos', (select coalesce(jsonb_agg(l.id order by l.aplicado_at desc), '[]'::jsonb) from public.lab_import_lote l
                                  where l.account_id = v_acc and l.formato = 'listado' and l.via = 'conexion' and l.estado = 'aplicado' and l.fichero_nombre like '%(' || e.codigo || ')')) order by e.codigo), '[]'::jsonb)
                   from public.lab_cegid_empresa e left join public.conta_despacho_empresa d on d.id = e.empresa_id left join public.company c on c.id = d.company_id where e.account_id = v_acc),
    'revisar', (select coalesce(jsonb_agg(jsonb_build_object('empresa', e.empresa_id, 'codigo', (r.v ->> 'codigo')::bigint, 'que', r.v ->> 'que', 'dicho', r.v ? 'dicho', 'motivo', coalesce(r.v ->> 'motivo', nullif(array_to_string(f.mensajes, ' '), '')),
                     'nombre', nullif(btrim(concat_ws(' ', f.datos ->> 'Nombre', f.datos ->> 'Primer apellido', f.datos ->> 'Segundo apellido')), ''),
                     'alta', f.datos ->> 'Alta', 'baja', f.datos ->> 'Baja') order by e.codigo, r.o), '[]'::jsonb)
                  from public.lab_cegid_empresa e cross join lateral jsonb_array_elements(e.revisar) with ordinality r(v, o)
                  left join public.lab_import_fila f on f.lote_id = e.lote_id and f.hoja = 'trabajadores' and f.fila_n = (r.v ->> 'fila')::int
                 where e.account_id = v_acc and public._lab_cegid_situacion(e) <> 'deshecha'));
end $$;

revoke all on function public._lab_cegid_hora(), public._lab_cegid_ocupado(), public._lab_cegid_latido(uuid), public._lab_cegid_traido(public.lab_cegid_empresa), public._lab_cegid_pedir(uuid, uuid, boolean), public._lab_cegid_tomar(uuid), public._lab_cegid_listado(uuid, text, jsonb),
  public._lab_cegid_guardar(uuid, uuid, text, text, uuid, jsonb, jsonb), public._lab_cegid_soltar(uuid, int), public._lab_cegid_parar(uuid, text), public._lab_cegid_despertar(), public._lab_cegid_situacion(public.lab_cegid_empresa),
  public.lab_cegid_actualizar(), public.lab_cegid_cada_dia(boolean), public.lab_cegid_decidir(uuid, bigint, boolean), public.lab_cegid_estado() from public, anon, authenticated;
grant execute on function public._lab_cegid_hora(), public._lab_cegid_ocupado(), public._lab_cegid_latido(uuid), public._lab_cegid_traido(public.lab_cegid_empresa), public._lab_cegid_pedir(uuid, uuid, boolean), public._lab_cegid_tomar(uuid), public._lab_cegid_listado(uuid, text, jsonb),
  public._lab_cegid_guardar(uuid, uuid, text, text, uuid, jsonb, jsonb), public._lab_cegid_soltar(uuid, int), public._lab_cegid_parar(uuid, text), public._lab_cegid_despertar(), public._lab_cegid_situacion(public.lab_cegid_empresa) to service_role;
grant execute on function public.lab_cegid_actualizar(), public.lab_cegid_cada_dia(boolean), public.lab_cegid_decidir(uuid, bigint, boolean), public.lab_cegid_estado() to authenticated, service_role;

-- Cada minuto: si no hay nada pedido, no hace nada.
do $$
begin
  if to_regclass('cron.job') is not null and to_regclass('vault.secrets') is not null then
    if exists (select 1 from vault.secrets where name = 'cron_secret') then
      if exists (select 1 from cron.job where jobname = 'conta-laboral-actualizar') then perform cron.unschedule('conta-laboral-actualizar'); end if;
      perform cron.schedule('conta-laboral-actualizar', '* * * * *', $cron$select public._lab_cegid_despertar()$cron$);
    end if;
  end if;
end $$;

-- Los permisos: lo nuevo, clasificado.
do $$
declare t text;
begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
  if to_regprocedure('public._acc_politica_poner(text)') is not null then
    for t in select r.recurso from public.conta_acceso_recurso r where r.tipo = 'tabla' and r.propia and r.recurso in ('lab_cegid_vuelta', 'lab_cegid_empresa') loop
      perform public._acc_politica_poner(t);
    end loop;
  end if;
end $$;
