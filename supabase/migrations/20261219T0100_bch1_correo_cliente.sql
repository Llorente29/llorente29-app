-- cambia: public.conta_crm_canal_conversacion · prueba: supabase/staging/sql/20261219_bch_bandeja_correos_huerfanos_prueba.sql
-- cambia: public.conta_crm_cliente_responsable · prueba: supabase/staging/sql/20261219_bch_bandeja_correos_huerfanos_prueba.sql
-- cambia: public.conta_crm_tarea · prueba: supabase/staging/sql/20261219_bch_bandeja_correos_huerfanos_prueba.sql
--
-- supabase/migrations/20261219T0100_bch1_correo_cliente.sql
--
-- BCH · Bandeja: correos huérfanos (19/12/2026). Un cliente escribió al buzón compartido antes del arranque del
-- análisis y el CRM no hizo nada: la conversación no estaba enlazada a su ficha (CW5 solo mira conta_crm_registro.correo,
-- y su respaldo, _conta_crm_canal_cliente, devuelve de Cegid el nombre sin party_id y no mira ni los datos del cliente
-- ni sus personas de contacto), así que TAUTO no la encola (sin cliente, return 0); y la tarea que sí nació después salió
-- sin responsable (el cliente no tiene vigente y en el buzón compartido nadie lleva la conversación).
--
-- Esta 0100 AÑADE lo nuevo (funciones al lado: no cambia ninguna que exista ni sus parámetros, regla 2) y pone DOS
-- DISPARADORES NUEVOS (eso es lo que «cambia» en caliente, declarado arriba):
--   · conversación: columnas nulas cliente_revisar_at y cliente_candidatos (coincide con varios clientes: no se elige).
--   · _conta_crm_correo_cliente(cuenta, correo): el cliente de un correo, SIEMPRE dentro de la cuenta (regla 9), en
--     minúsculas y sin espacios. Mira la ficha del CRM (conta_crm_registro), las fichas de empresa y contacto copiadas
--     del CRM (conta_crm_fuente), los datos del cliente (conta_crm_cliente_dato.datos->>'correo'), GoCardless
--     (conta_gc_cliente) y las personas de contacto (conta_gestoria_ficha, ficha->'correos'). Devuelve el party_id solo
--     si hay UNO; con varios, null y cuántos. Un correo del propio despacho (_conta_crm_correo_del_despacho: persona del
--     equipo o dominio de sus buzones y reglas, salvo proveedores públicos) no es de ningún cliente.
--   · disparador BEFORE insert/update en conta_crm_canal_conversacion (correo, sin cliente): pone cliente_party_id (y el
--     nombre si no lo tenía) o, con varios, la marca para revisar. Un fallo no para el correo (raise log).
--   · conta_crm_tarea.cola: 'bandeja' = la tarea automática que no tiene a nadie (ni responsable del cliente, ni la
--     persona de la conversación, ni el responsable de la regla del buzón por el que entró). Se ve en Tareas, en la
--     vista «Cola de la bandeja» (regla 7: nunca escondida). Al ponerle responsable, sale de la cola.
--   · _conta_crm_bch_responsable(cuenta, cliente, conversación, mensaje): el respaldo completo (CRMREP y, detrás, la
--     regla del buzón). disparador BEFORE en conta_crm_tarea, detrás de conta_crm_tarea_a_reparto (orden por nombre).
--   · conta_crm_tareas_cola_bandeja(cuenta) y conta_crm_canal_por_revisar(cuenta): lo que lee la pantalla.
--   · conta_crm_bch_cambio: lo que cambian la 0105 y la 0115, fila a fila, para la vuelta atrás.
--   · La cola se vacía sola: disparador AFTER en conta_crm_cliente_responsable (al poner o cambiar el responsable
--     vigente de un cliente, sus tareas de la cola pasan a esa persona) y el botón «Repartir la cola»
--     (conta_crm_tareas_repartir_cola, que dice cuántas ha repartido y cuántas quedan; regla 8).
-- Nada se envía a clientes ni sale fuera. Nada en el camino del pedido. Bitrix24 solo se lee (su copia).
-- Vuelta atrás: supabase/vuelta-atras/20261219T0100_bch1_correo_cliente.down.sql

set local lock_timeout = '5s';

-- ── 1 · Columnas nuevas (nulas) ──────────────────────────────────────────────────────────────────────────────────
alter table public.conta_crm_canal_conversacion add column if not exists cliente_revisar_at timestamptz;
alter table public.conta_crm_canal_conversacion add column if not exists cliente_candidatos integer;
comment on column public.conta_crm_canal_conversacion.cliente_revisar_at is
  'BCH · Su correo coincide con varios clientes de la cuenta: no se elige solo. Se ve en la Bandeja para revisar; se limpia al ponerle ficha o cliente.';
comment on column public.conta_crm_canal_conversacion.cliente_candidatos is
  'BCH · Con cuántos clientes distintos coincide su correo (solo cuando hay que revisar).';

alter table public.conta_crm_tarea add column if not exists cola text check (cola is null or cola in ('bandeja'));
comment on column public.conta_crm_tarea.cola is
  'BCH · bandeja = tarea automática sin nadie que la lleve (ni el responsable del cliente, ni la persona de la conversación, ni el de la regla del buzón). Vista «Cola de la bandeja» en Tareas. Nulo al tener responsable.';

create table if not exists public.conta_crm_bch_cambio (
  que text not null check (que in ('conversacion', 'tarea')),
  id uuid not null,
  account_id uuid not null,
  cliente_party_id uuid,
  cliente_nombre text,
  responsable_id uuid,
  detalle text,
  hecho_at timestamptz not null default now(),
  primary key (que, id)
);
comment on table public.conta_crm_bch_cambio is
  'BCH · Lo que cambiaron las tandas 0105 (conversaciones enlazadas por correo) y 0115 (tareas sin responsable), como estaba antes, para la vuelta atrás.';
alter table public.conta_crm_bch_cambio enable row level security;
revoke all on public.conta_crm_bch_cambio from anon, authenticated;
grant all on public.conta_crm_bch_cambio to service_role;

-- ── 2 · El cliente de un correo ──────────────────────────────────────────────────────────────────────────────────
create or replace function public._conta_crm_correo_normal(p text) returns text
language sql immutable set search_path = public as $$
  select nullif(regexp_replace(lower(coalesce(p, '')), '\s', '', 'g'), '')
$$;
revoke all on function public._conta_crm_correo_normal(text) from public, anon, authenticated;

-- ¿Está p_correo (ya normalizado) en una lista «a@x.es; b@y.es»?
create or replace function public._conta_crm_correo_en_lista(p_lista text, p_correo text) returns boolean
language sql immutable set search_path = public as $$
  select p_lista is not null and p_correo is not null and position(p_correo in lower(p_lista)) > 0
     and p_correo = any (regexp_split_to_array(lower(btrim(p_lista)), '[\s;,]+'))
$$;
revoke all on function public._conta_crm_correo_en_lista(text, text) from public, anon, authenticated;

-- ¿Es un correo del propio despacho? Una persona del equipo (conta_crm_persona) o el dominio de un buzón o de una regla
-- del buzón de la cuenta, si ese dominio no es de un proveedor público (gmail, hotmail…). No es de ningún cliente.
create or replace function public._conta_crm_correo_del_despacho(p_cuenta uuid, p_correo text) returns boolean
language sql stable security definer set search_path = public as $$
  with v as (select public._conta_crm_correo_normal(p_correo) c),
  d as (select split_part(v.c, '@', 2) dom from v)
  select exists (select 1 from public.conta_crm_persona pe, v where pe.account_id = p_cuenta and public._conta_crm_correo_normal(pe.correo) = v.c)
      or exists (select 1 from d where d.dom <> ''
                   and d.dom !~ '^(gmail|googlemail|hotmail|outlook|live|msn|yahoo|ymail|icloud|me|aol|gmx|protonmail|proton|telefonica|movistar)\.'
                   and (exists (select 1 from public.conta_crm_canal_buzon b where b.account_id = p_cuenta and split_part(public._conta_crm_correo_normal(b.correo), '@', 2) = d.dom)
                        or exists (select 1 from public.conta_crm_canal_correo_regla r where r.account_id = p_cuenta and split_part(public._conta_crm_correo_normal(r.direccion), '@', 2) = d.dom)))
$$;
revoke all on function public._conta_crm_correo_del_despacho(uuid, text) from public, anon, authenticated;

create or replace function public._conta_crm_correo_cliente(p_cuenta uuid, p_correo text, out party_id uuid, out candidatos integer)
language plpgsql stable security definer set search_path = public as $$
declare v text := public._conta_crm_correo_normal(p_correo); v_ids uuid[];
begin
  candidatos := 0;
  if p_cuenta is null or v is null or v !~ '^[^@]+@[^@]+\.[^@]+$' then return; end if;
  -- Lo del propio despacho (contacto@, un compañero) no es de ningún cliente: ni se enlaza ni se marca para revisar.
  if public._conta_crm_correo_del_despacho(p_cuenta, v) then return; end if;
  with p as (
    select r.party_id from public.conta_crm_registro r
     where r.account_id = p_cuenta and r.party_id is not null and r.archivado_at is null and public._conta_crm_correo_normal(r.correo) = v
    union
    select f.party_id from public.conta_crm_fuente f
     where f.account_id = p_cuenta and f.party_id is not null and f.borrado_externo_at is null and public._conta_crm_correo_en_lista(f.correo, v)
    union
    select d.party_id from public.conta_crm_cliente_dato d
     where d.account_id = p_cuenta and public._conta_crm_correo_en_lista(d.datos ->> 'correo', v)
    union
    select g.party_id from public.conta_gc_cliente g
     where g.account_id = p_cuenta and g.party_id is not null and public._conta_crm_correo_en_lista(g.correo, v)
    union
    select gf.party_id from public.conta_gestoria_ficha gf
     where gf.account_id = p_cuenta and gf.party_id is not null and jsonb_typeof(gf.ficha -> 'correos') = 'array'
       and exists (select 1 from jsonb_array_elements_text(gf.ficha -> 'correos') e where public._conta_crm_correo_normal(e) = v)
  )
  select array_agg(distinct p.party_id) into v_ids
    from p join public.party pa on pa.id = p.party_id and pa.account_id = p_cuenta;
  candidatos := coalesce(cardinality(v_ids), 0);
  if candidatos = 1 then party_id := v_ids[1]; end if;
end $$;
revoke all on function public._conta_crm_correo_cliente(uuid, text) from public, anon, authenticated;
comment on function public._conta_crm_correo_cliente(uuid, text) is
  'BCH · El cliente (party) de un correo dentro de la cuenta: ficha del CRM, fichas de empresa y contacto del CRM, datos del cliente, GoCardless y personas de contacto. Minúsculas y sin espacios. party_id solo si hay uno; candidatos = cuántos distintos.';

-- ── 3 · Enlazar al entrar (y en cada correo mientras no tenga cliente) ───────────────────────────────────────────
create or replace function public._conta_crm_bch_t_conversacion() returns trigger
language plpgsql security definer set search_path = public as $$
declare k record; v_nombre text;
begin
  if new.canal is distinct from 'correo' or current_setting('conta_crm.bch_sin_enlace', true) = 'si' then return new; end if;
  begin
    if new.cliente_party_id is not null
       or (new.registro_id is not null and exists (select 1 from public.conta_crm_registro r
                                                   where r.id = new.registro_id and r.account_id = new.account_id and r.party_id is not null)) then
      new.cliente_revisar_at := null; new.cliente_candidatos := null;
      return new;
    end if;
    if new.cliente_revisar_at is not null then return new; end if;  -- ya marcada: decide una persona
    select * into k from public._conta_crm_correo_cliente(new.account_id, new.contacto);
    if k.party_id is not null then
      new.cliente_party_id := k.party_id;
      if new.cliente_nombre is null then
        select left(pa.name, 200) into v_nombre from public.party pa where pa.id = k.party_id and pa.account_id = new.account_id;
        new.cliente_nombre := v_nombre;
      end if;
    elsif k.candidatos > 1 then
      new.cliente_revisar_at := now(); new.cliente_candidatos := k.candidatos;
    end if;
  exception when others then
    raise log 'BCH · no se ha podido buscar el cliente de la conversación %: %', new.id, sqlerrm;  -- el correo entra igual
  end;
  return new;
end $$;
revoke all on function public._conta_crm_bch_t_conversacion() from public, anon, authenticated;
drop trigger if exists conta_crm_canal_conversacion_bch_cliente on public.conta_crm_canal_conversacion;
create trigger conta_crm_canal_conversacion_bch_cliente before insert or update on public.conta_crm_canal_conversacion
  for each row when (new.canal = 'correo' and new.cliente_party_id is null)
  execute function public._conta_crm_bch_t_conversacion();

-- Las marcadas para revisar, para la Bandeja (quien es de la cuenta).
create or replace function public.conta_crm_canal_por_revisar(p_cuenta uuid)
returns table (conversacion_id uuid, candidatos integer)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.belongs_to_account(p_cuenta) then raise exception 'Esa cuenta no es la tuya.' using errcode = '42501'; end if;
  return query select c.id, c.cliente_candidatos from public.conta_crm_canal_conversacion c
    where c.account_id = p_cuenta and c.cliente_revisar_at is not null and c.cliente_party_id is null and c.estado <> 'cerrada';
end $$;
revoke all on function public.conta_crm_canal_por_revisar(uuid) from public, anon;
grant execute on function public.conta_crm_canal_por_revisar(uuid) to authenticated, service_role;

-- ── 4 · A quién va una tarea automática: el respaldo entero ─────────────────────────────────────────────────────
create or replace function public._conta_crm_bch_responsable(p_cuenta uuid, p_party uuid, p_conversacion uuid, p_mensaje uuid)
returns table (user_id uuid, fuente text, buzon text)
language plpgsql stable security definer set search_path = public as $$
declare v_u uuid; v_f text; v_d text;
begin
  -- 1 · el del cliente (área general → fichas) y, si no, la persona de la conversación (CRMREP)
  select r.user_id, r.fuente into v_u, v_f from public._conta_crm_responsable_tarea(p_cuenta, p_party, 'general', p_conversacion) r;
  if v_u is not null then user_id := v_u; fuente := v_f; return next; return; end if;
  -- 2 · el de la regla del buzón por el que entró el mensaje
  if p_mensaje is not null then
    select rg.responsable_id, rg.direccion into v_u, v_d
      from public.conta_crm_canal_mensaje m
      join public.conta_crm_canal_buzon b on b.id = m.buzon_id and b.account_id = p_cuenta
      join public.conta_crm_canal_correo_regla rg on rg.buzon_id = b.id and rg.direccion = lower(btrim(m.nuestra))
     where m.id = p_mensaje and m.account_id = p_cuenta and rg.responsable_id is not null
     limit 1;
    if v_u is not null and public._conta_crm_usuario_activo(p_cuenta, v_u) then
      user_id := v_u; fuente := 'regla_buzon'; buzon := v_d; return next; return;
    end if;
  end if;
  -- 3 · nadie: la cola de la bandeja
  user_id := null; fuente := 'cola_bandeja'; buzon := null; return next;
end $$;
revoke all on function public._conta_crm_bch_responsable(uuid, uuid, uuid, uuid) from public, anon, authenticated;
comment on function public._conta_crm_bch_responsable(uuid, uuid, uuid, uuid) is
  'BCH · A quién va una tarea automática: el del cliente (CRMREP: área, general, fichas), la persona de la conversación, el responsable de la regla del buzón por el que entró, o nadie (cola de la bandeja).';

create or replace function public._conta_crm_bch_t_tarea() returns trigger
language plpgsql security definer set search_path = public as $$
declare k record;
begin
  if new.responsable_id is not null then new.cola := null; return new; end if;
  if tg_op = 'UPDATE' or new.origen is distinct from 'automatica' then return new; end if;
  begin
    select * into k from public._conta_crm_bch_responsable(new.account_id, null, new.conversacion_id, new.origen_mensaje_id);
    -- (el cliente y la conversación ya los miraron TAUTO y conta_crm_tarea_a_reparto; aquí queda la regla del buzón)
    if k.user_id is not null then
      new.responsable_id := k.user_id;
      new.detalle := concat_ws(E'\n\n', nullif(btrim(regexp_replace(coalesce(new.detalle, ''), E'\n*Sin responsable: [^\n]*', '', 'g')), ''),
                               'Asignada al responsable del buzón ' || coalesce(k.buzon, '') || ': nadie lleva todavía a este cliente.');
    else
      new.cola := 'bandeja';
      new.detalle := concat_ws(E'\n\n', new.detalle, 'En la cola de la bandeja: nadie lleva a este cliente ni el buzón tiene responsable.');
    end if;
  exception when others then
    raise log 'BCH · no se ha podido repartir la tarea automática: %', sqlerrm;
    new.cola := 'bandeja';
  end;
  return new;
end $$;
revoke all on function public._conta_crm_bch_t_tarea() from public, anon, authenticated;
drop trigger if exists conta_crm_tarea_b_cola_bandeja on public.conta_crm_tarea;
create trigger conta_crm_tarea_b_cola_bandeja before insert or update of responsable_id on public.conta_crm_tarea
  for each row execute function public._conta_crm_bch_t_tarea();

-- Las tareas abiertas de la cola de la bandeja (quien es de la cuenta). La pantalla las pinta con conta_crm_tareas.
create or replace function public.conta_crm_tareas_cola_bandeja(p_cuenta uuid)
returns setof uuid
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.belongs_to_account(p_cuenta) then raise exception 'Esa cuenta no es la tuya.' using errcode = '42501'; end if;
  return query select t.id from public.conta_crm_tarea t
    where t.account_id = p_cuenta and t.cola = 'bandeja' and t.responsable_id is null and t.hecha_at is null and t.archivado_at is null;
end $$;
revoke all on function public.conta_crm_tareas_cola_bandeja(uuid) from public, anon;
grant execute on function public.conta_crm_tareas_cola_bandeja(uuid) to authenticated, service_role;
-- Sin índice nuevo: conta_crm_tarea_sin_asignar (TAUTO) ya cubre las abiertas sin responsable de una cuenta.

-- ── 5 · La cola se vacía sola cuando aparece quien lleva al cliente ─────────────────────────────────────────────
-- Reparte las tareas abiertas de la cola de la bandeja (de un cliente, o de toda la cuenta) con el respaldo entero.
-- Devuelve cuántas han ido a una persona. Solo el servidor (lo llaman el disparador y conta_crm_tareas_repartir_cola).
create or replace function public._conta_crm_bch_repartir_cola(p_cuenta uuid, p_party uuid default null) returns integer
language plpgsql security definer set search_path = public as $$
declare r record; k record; v_n integer := 0;
begin
  for r in select t.id, t.party_id, t.conversacion_id, t.origen_mensaje_id from public.conta_crm_tarea t
            where t.account_id = p_cuenta and t.cola = 'bandeja' and t.responsable_id is null and t.hecha_at is null and t.archivado_at is null
              and (p_party is null or t.party_id = p_party)
            for update of t skip locked
  loop
    select * into k from public._conta_crm_bch_responsable(p_cuenta, r.party_id, r.conversacion_id, r.origen_mensaje_id);
    if k.user_id is null then continue; end if;
    update public.conta_crm_tarea t
       set responsable_id = k.user_id,
           detalle = concat_ws(E'\n\n', nullif(btrim(regexp_replace(coalesce(t.detalle, ''), E'\n*En la cola de la bandeja: [^\n]*', '', 'g')), ''),
                     case k.fuente when 'regla_buzon' then 'Repartida desde la cola de la bandeja al responsable del buzón ' || coalesce(k.buzon, '') || '.'
                                   when 'conversacion' then 'Repartida desde la cola de la bandeja a quien lleva la conversación.'
                                   else 'Repartida desde la cola de la bandeja a quien lleva al cliente.' end)
     where t.id = r.id and t.account_id = p_cuenta;
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;
revoke all on function public._conta_crm_bch_repartir_cola(uuid, uuid) from public, anon, authenticated;

-- Opción a · al poner o cambiar el responsable de un cliente, sus tareas de la cola pasan a esa persona (si el
-- respaldo la encuentra). Un fallo no para el cambio de responsable (raise log).
create or replace function public._conta_crm_bch_t_cliente_responsable() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  begin
    perform public._conta_crm_bch_repartir_cola(new.account_id, new.party_id);
  exception when others then
    raise log 'BCH · no se ha podido repartir la cola del cliente %: %', new.party_id, sqlerrm;
  end;
  return null;
end $$;
revoke all on function public._conta_crm_bch_t_cliente_responsable() from public, anon, authenticated;
drop trigger if exists conta_crm_cliente_responsable_bch_cola on public.conta_crm_cliente_responsable;
create trigger conta_crm_cliente_responsable_bch_cola after insert or update of user_id, estado on public.conta_crm_cliente_responsable
  for each row when (new.estado = 'vigente' and new.user_id is not null)
  execute function public._conta_crm_bch_t_cliente_responsable();

-- Opción b · el botón «Repartir la cola» (quien es de la cuenta). Regla 8: dice cuántas y cuántas quedan.
create or replace function public.conta_crm_tareas_repartir_cola(p_cuenta uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_n integer; v_quedan integer;
begin
  if not public.belongs_to_account(p_cuenta) then raise exception 'Esa cuenta no es la tuya.' using errcode = '42501'; end if;
  v_n := public._conta_crm_bch_repartir_cola(p_cuenta, null);
  select count(*) into v_quedan from public.conta_crm_tarea t
   where t.account_id = p_cuenta and t.cola = 'bandeja' and t.responsable_id is null and t.hecha_at is null and t.archivado_at is null;
  return jsonb_build_object('repartidas', v_n, 'quedan', v_quedan, 'texto',
    case when v_n = 0 and v_quedan = 0 then 'La cola de la bandeja está vacía: no había nada que repartir.'
         when v_n = 0 then 'Ninguna repartida: las ' || v_quedan || ' siguen sin nadie que lleve a su cliente.'
         else 'Repartida' || case when v_n = 1 then ' 1 tarea' else 's ' || v_n || ' tareas' end || '; '
              || case when v_quedan = 0 then 'no queda ninguna sin responsable.' when v_quedan = 1 then 'queda 1 sin responsable.' else 'quedan ' || v_quedan || ' sin responsable.' end
    end);
end $$;
revoke all on function public.conta_crm_tareas_repartir_cola(uuid) from public, anon;
grant execute on function public.conta_crm_tareas_repartir_cola(uuid) to authenticated, service_role;
