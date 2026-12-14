-- supabase/migrations/20261214T1150_crm18_colas.sql
--
-- CRM18 · Módulo 2 del mapa del CRM (Organización), PR 4: Colas y reparto. Las colas del WhatsApp (CW8) pasan a valer
-- para todo: WhatsApp, correo y fichas nuevas (y, más adelante, llamadas). Todo por despacho; un despacho sin colas
-- sigue exactamente como hoy (en producción, el 14/12, 0 colas en toda la base).
--
--   conta_crm_canal_cola: qué le llega (canales; sin nada = solo WhatsApp, como hasta hoy), de qué departamento es,
--     cuántas abiertas puede llevar cada persona como mucho (límite) y una línea de para qué es. El reparto suma
--     «a quien la coja primero» (la 1151, que amplía su comprobación).
--   conta_crm_canal_cola_persona.pausa_at: la persona está en la cola pero no recibe nada (ausente, de vacaciones,
--     tapada). Lo pone ella misma o un administrador; el PR 5 (Horarios y ausencias) lo pondrá solo.
--   conta_crm_registro.cola_id y asignado_motivo: la ficha nueva que llegó por una cola, y por qué la lleva quien la
--     lleva («Cola Altas → por turnos»).
--   El reparto (_conta_crm_cola_repartir): entre las personas de la cola que pueden escribir, activas, sin pausa y por
--     debajo del límite; por turnos, a quien tenga menos carga, o a nadie («la coge quien llegue primero»). Si nadie
--     puede recibir, va al encargado de la cola («lo que nadie atiende»). La carga de una persona = sus conversaciones
--     abiertas de todos los canales y las fichas que le han llegado por una cola en los últimos 7 días sin archivar.
--   Qué conversaciones ve cada uno según su rol (_conta_crm_conv_veo y _conta_crm_conv_visibles): todo; o lo suyo, lo
--     que no tiene dueño y lo de las colas en que está; o eso y lo de su departamento. Las políticas que lo usan van en
--     la 1151.
--   La pantalla «Equipo › Colas»: conta_crm_colas (leer, con la carga de cada persona y a quién le toca la siguiente),
--     conta_crm_cola_guardar, conta_crm_cola_borrar (con deshacer) y conta_crm_cola_pausa.
--
-- En dos ficheros: esta 1150 SOLO AÑADE (columnas que admiten nulos y funciones nuevas; así en staging va de verdad y la
-- pantalla se puede probar) y la 1151 cambia en caliente lo que existe (la comprobación del reparto, las políticas de
-- lectura de conversaciones y mensajes, los disparadores nuevos y seis funciones que ya existen).
--
-- Vuelta atrás: supabase/vuelta-atras/20261214T1150_crm18_colas.down.sql (quita lo nuevo; antes, la de la 1151).

-- ── 1 · Lo que sabe una cola, y quién está en pausa ──────────────────────────────────────────────────────────────
alter table public.conta_crm_canal_cola add column if not exists canales text[]
  check (canales is null or canales <@ array['whatsapp', 'correo', 'fichas', 'llamadas']::text[]);
alter table public.conta_crm_canal_cola add column if not exists departamento_id uuid references public.conta_crm_departamento(id) on delete set null;
alter table public.conta_crm_canal_cola add column if not exists limite int check (limite is null or limite between 1 and 500);
alter table public.conta_crm_canal_cola add column if not exists descripcion text check (descripcion is null or length(descripcion) <= 200);
comment on column public.conta_crm_canal_cola.canales is
  'CRM18 · Qué le llega: whatsapp, correo, fichas (fichas nuevas sin dueño) y llamadas. Sin nada, solo WhatsApp (como en la CW8).';
comment on column public.conta_crm_canal_cola.limite is
  'CRM18 · Cuántas abiertas puede llevar cada persona como mucho (conversaciones abiertas y fichas nuevas de la semana). Sin nada, sin límite.';

alter table public.conta_crm_canal_cola_persona add column if not exists pausa_at timestamptz;
alter table public.conta_crm_canal_cola_persona add column if not exists pausa_por uuid;
comment on column public.conta_crm_canal_cola_persona.pausa_at is
  'CRM18 · Desde cuándo no recibe nada de esta cola (ausente, de vacaciones). Sigue viendo lo de la cola.';

alter table public.conta_crm_registro add column if not exists cola_id uuid references public.conta_crm_canal_cola(id) on delete set null;
alter table public.conta_crm_registro add column if not exists asignado_motivo text;
comment on column public.conta_crm_registro.cola_id is 'CRM18 · La cola por la que llegó esta ficha nueva (si llegó por una).';

-- ── 2 · El reparto ───────────────────────────────────────────────────────────────────────────────────────────────
-- Lo que lleva abierto una persona en una cuenta.
create or replace function public._conta_crm_cola_carga(p_cuenta uuid, p_user uuid) returns int
language sql stable security definer set search_path = public as $$
  select (select count(*) from public.conta_crm_canal_conversacion cv
           where cv.account_id = p_cuenta and cv.responsable = p_user and cv.estado <> 'cerrada')::int
       + (select count(*) from public.conta_crm_registro r
           where r.account_id = p_cuenta and r.responsable_id = p_user and r.cola_id is not null
             and r.archivado_at is null and r.creado_at > now() - interval '7 days')::int
$$;

-- Las personas de una cola con lo que hace falta para repartir: si puede recibir y por qué no.
create or replace function public._conta_crm_cola_gente(p_cola uuid)
returns table (user_id uuid, puede text, activo boolean, pausa_at timestamptz, carga int, recibe boolean, por_que_no text)
language sql stable security definer set search_path = public as $$
  select cp.user_id, cp.puede, coalesce(up.active, false), cp.pausa_at, public._conta_crm_cola_carga(c.account_id, cp.user_id),
         cp.puede = 'escribir' and coalesce(up.active, false) and cp.pausa_at is null
           and (c.limite is null or public._conta_crm_cola_carga(c.account_id, cp.user_id) < c.limite),
         case when cp.puede <> 'escribir' then 'Solo mira'
              when not coalesce(up.active, false) then 'Sin acceso a Sumied'
              when cp.pausa_at is not null then 'En pausa'
              when c.limite is not null and public._conta_crm_cola_carga(c.account_id, cp.user_id) >= c.limite then 'Al límite' end
    from public.conta_crm_canal_cola c
    join public.conta_crm_canal_cola_persona cp on cp.cola_id = c.id
    left join public.user_profiles up on up.account_id = c.account_id and up.user_id = cp.user_id
   where c.id = p_cola
$$;

-- A quién le toca lo siguiente de una cola, sin tocar nada (p_mover = false: para enseñarlo en pantalla) o moviendo
-- el turno (p_mover = true: el reparto de verdad, con la cola bloqueada para que dos entradas a la vez no cojan al
-- mismo). Devuelve la persona (o nadie) y el porqué en palabras.
create or replace function public._conta_crm_cola_repartir(p_cola uuid, p_mover boolean default true)
returns table (persona uuid, motivo text)
language plpgsql security definer set search_path = public as $$
declare c record; v uuid; v_motivo text;
begin
  if p_mover then select * into c from public.conta_crm_canal_cola where id = p_cola for update;
  else select * into c from public.conta_crm_canal_cola where id = p_cola; end if;
  if c.id is null then return query select null::uuid, 'La cola ya no existe'::text; return; end if;
  if c.reparto = 'libre' then
    return query select null::uuid, ('Cola ' || c.nombre || ': la coge quien llegue primero')::text; return;
  end if;
  if c.reparto = 'menos_carga' then
    select g.user_id into v from public._conta_crm_cola_gente(c.id) g where g.recibe order by g.carga, g.user_id limit 1;
    v_motivo := 'Cola ' || c.nombre || ' → a quien menos lleva';
  else
    select g.user_id into v from public._conta_crm_cola_gente(c.id) g where g.recibe
     order by (c.ultimo_asignado is not null and g.user_id > c.ultimo_asignado) desc, g.user_id limit 1;
    v_motivo := 'Cola ' || c.nombre || ' → por turnos';
  end if;
  if v is not null then
    if p_mover then update public.conta_crm_canal_cola set ultimo_asignado = v where id = c.id; end if;
  elsif c.encargado is not null and exists (select 1 from public.user_profiles up where up.account_id = c.account_id and up.user_id = c.encargado and up.active) then
    v := c.encargado;
    v_motivo := 'Cola ' || c.nombre || ': nadie puede recibir (en pausa o al límite) → a quien la encarga';
  else
    v_motivo := 'Cola ' || c.nombre || ': nadie puede recibir y no tiene encargado → queda en la cola sin dueño';
  end if;
  return query select v, v_motivo;
end $$;

-- La primera cola (por su orden) a la que le llega un canal.
create or replace function public._conta_crm_cola_de(p_cuenta uuid, p_canal text) returns uuid
language sql stable security definer set search_path = public as $$
  select c.id from public.conta_crm_canal_cola c
   where c.account_id = p_cuenta and p_canal = any (coalesce(c.canales, array['whatsapp']::text[]))
   order by c.orden, c.nombre limit 1
$$;

-- Repartir una conversación de correo sin dueño ni cola. Devuelve el motivo (o nada si no había cola de correo).
create or replace function public._conta_crm_cola_repartir_conversacion(p_conversacion uuid) returns text
language plpgsql security definer set search_path = public as $$
declare cv record; v_cola uuid; r record;
begin
  select * into cv from public.conta_crm_canal_conversacion where id = p_conversacion for update;
  if cv.id is null or cv.responsable is not null or cv.cola_id is not null then return null; end if;
  v_cola := public._conta_crm_cola_de(cv.account_id, cv.canal);
  if v_cola is null then return null; end if;
  select * into r from public._conta_crm_cola_repartir(v_cola, true);
  update public.conta_crm_canal_conversacion
     set responsable = r.persona, cola_id = v_cola, asignado_motivo = left(r.motivo, 300), asignado_at = now(), aviso_persona_at = null, escalada_at = null
   where id = cv.id;
  if r.persona is not null then
    perform public._conta_crm_avisar(cv.account_id, r.persona,
      'Nueva conversación de ' || case cv.canal when 'correo' then 'correo' else cv.canal end || ' para ti: '
      || coalesce(nullif(btrim(cv.nombre), ''), cv.contacto), 'conversacion', cv.id, cv.registro_id);
  end if;
  return r.motivo;
end $$;

-- Disparador (lo engancha la 1151): un correo que entra (no la historia de más de un día) en una conversación sin
-- dueño ni cola va a la cola de correo. Si falla, el correo se queda guardado y la conversación dice por qué.
create or replace function public._conta_crm_cola_t_correo() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.direccion <> 'entrada' or coalesce(new.origen, '') <> 'correo' or new.momento_at < now() - interval '1 day' then return null; end if;
  begin
    perform public._conta_crm_cola_repartir_conversacion(new.conversacion_id);
  exception when others then
    update public.conta_crm_canal_conversacion set asignado_motivo = left('No se ha podido repartir: ' || sqlerrm, 300), asignado_at = now()
     where id = new.conversacion_id;
  end;
  return null;
end $$;

-- Disparador (lo engancha la 1151): una ficha nueva sin dueño (ni copiada de Bitrix24 ni importada) va a la cola de
-- fichas, si el despacho tiene una. Si falla, la ficha se queda creada sin dueño (nunca se pierde por esto).
create or replace function public._conta_crm_cola_t_ficha() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_cola uuid; r record;
begin
  if new.responsable_id is not null or new.externo_crm is not null or new.archivado_at is not null
     or coalesce(new.origen, '') in ('importacion', 'copia_bitrix', 'bitrix') then return null; end if;
  begin
    v_cola := public._conta_crm_cola_de(new.account_id, 'fichas');
    if v_cola is null then return null; end if;
    select * into r from public._conta_crm_cola_repartir(v_cola, true);
    update public.conta_crm_registro set responsable_id = r.persona, cola_id = v_cola, asignado_motivo = left(r.motivo, 300)
     where id = new.id and responsable_id is null;
    if r.persona is not null then
      perform public._conta_crm_avisar(new.account_id, r.persona, 'Ficha nueva para ti: ' || new.titulo, 'registro', new.id, new.id);
    end if;
  exception when others then
    update public.conta_crm_registro set asignado_motivo = left('No se ha podido repartir: ' || sqlerrm, 300) where id = new.id;
  end;
  return null;
end $$;

-- ── 3 · Qué conversaciones ve cada uno ───────────────────────────────────────────────────────────────────────────
-- Las colas en que estoy (en mi cuenta abierta), una vez por consulta.
create or replace function public._conta_crm_mis_colas() returns uuid[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(cp.cola_id), '{}'::uuid[]) from public.conta_crm_canal_cola_persona cp
   where auth.uid() is not null and cp.user_id = auth.uid() and cp.account_id = public._cuenta_activa()
$$;

-- ¿Veo esta conversación? Mismo criterio que las fichas: todo; o lo mío, lo sin dueño y lo de mis colas; o además lo
-- de mi departamento. Sin sesión (el servidor), sí. El administrador de Sumied, todo.
create or replace function public._conta_crm_conv_veo(p_conversacion uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare cv record;
begin
  select account_id, responsable, cola_id into cv from public.conta_crm_canal_conversacion where id = p_conversacion;
  if cv.account_id is null then return false; end if;
  if auth.uid() is null or public.current_user_is_admin() then return true; end if;
  if not (cv.account_id = any (public.current_user_account_ids()::uuid[])) then return false; end if;
  return coalesce(public._conta_crm_alcance('conversaciones') = 'todo'
      or cv.responsable is null or cv.responsable = auth.uid()
      or cv.cola_id = any (public._conta_crm_mis_colas())
      or cv.responsable = any (public._conta_crm_mi_gente('conversaciones')), false);
end $$;

-- Las conversaciones que veo, para la política de los mensajes (una vez por consulta). Null = todas las de mis
-- cuentas (quien ve todo no necesita la lista).
create or replace function public._conta_crm_conv_visibles() returns uuid[]
language sql stable security definer set search_path = public as $$
  select case
    when auth.uid() is null or public.current_user_is_admin() or public._conta_crm_alcance('conversaciones') = 'todo' then null
    else (select coalesce(array_agg(cv.id), '{}'::uuid[]) from public.conta_crm_canal_conversacion cv
           where cv.account_id = any (public.current_user_account_ids()::uuid[])
             and (cv.responsable is null or cv.responsable = auth.uid()
                  or cv.cola_id = any (public._conta_crm_mis_colas())
                  or cv.responsable = any (public._conta_crm_mi_gente('conversaciones')))) end
$$;

-- ── 4 · La pantalla «Equipo › Colas» ─────────────────────────────────────────────────────────────────────────────
-- Las colas del despacho, con su gente (carga, pausa, si recibe y por qué no), a quién le toca la siguiente y lo que
-- tiene abierto. La ve toda la cuenta; la cambia el administrador del CRM (puede_cambiar).
create or replace function public.conta_crm_colas(p_cuenta uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not (p_cuenta = any (public.current_user_account_ids()::uuid[])) and not public.current_user_is_admin() then
    raise exception 'Esa cuenta no es tuya.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'puede_cambiar', public._conta_crm_admin_de(p_cuenta),
    'yo', auth.uid(),
    'reparto_whatsapp', coalesce((select a.encendido from public.conta_crm_canal_wa_ajuste a where a.account_id = p_cuenta), false),
    'colas', coalesce((select jsonb_agg(jsonb_build_object(
        'id', c.id, 'nombre', c.nombre, 'descripcion', c.descripcion, 'canales', to_jsonb(coalesce(c.canales, array['whatsapp']::text[])),
        'reparto', c.reparto, 'limite', c.limite, 'encargado', c.encargado, 'departamento_id', c.departamento_id, 'orden', c.orden,
        'reglas_whatsapp', (select count(*) from public.conta_crm_canal_wa_regla r where r.cola_id = c.id),
        'abiertas', (select count(*) from public.conta_crm_canal_conversacion cv where cv.cola_id = c.id and cv.estado <> 'cerrada'),
        'sin_dueno', (select count(*) from public.conta_crm_canal_conversacion cv where cv.cola_id = c.id and cv.estado <> 'cerrada' and cv.responsable is null),
        'fichas_semana', (select count(*) from public.conta_crm_registro r where r.cola_id = c.id and r.creado_at > now() - interval '7 days'),
        'siguiente', (select to_jsonb(x) from public._conta_crm_cola_repartir(c.id, false) x),
        'personas', coalesce((select jsonb_agg(to_jsonb(g) order by g.user_id) from public._conta_crm_cola_gente(c.id) g), '[]'::jsonb))
      order by c.orden, c.nombre) from public.conta_crm_canal_cola c where c.account_id = p_cuenta), '[]'::jsonb));
end $$;

-- Crear (p_cola null) o cambiar una cola. p_datos: {nombre, descripcion, canales[], reparto, limite, encargado,
-- departamento_id, personas: [{user_id, puede}], conversaciones: [ids] (solo al deshacer un borrado: vuelven a la
-- cola las que siguen sin cola)}. Contesta en palabras lo guardado.
create or replace function public.conta_crm_cola_guardar(p_cuenta uuid, p_cola uuid, p_datos jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid := p_cola; v_nombre text := btrim(coalesce(p_datos ->> 'nombre', '')); v_canales text[]; p jsonb; v_n int := 0;
  v_orden int; v_vuelven int := 0;
begin
  if not public._conta_crm_admin_de(p_cuenta) then raise exception 'Solo el administrador del CRM monta las colas.' using errcode = '42501'; end if;
  if v_nombre = '' or length(v_nombre) > 60 then raise exception 'La cola necesita un nombre (hasta 60 letras).' using errcode = '22023'; end if;
  select coalesce(array_agg(distinct x), '{}') into v_canales from jsonb_array_elements_text(coalesce(p_datos -> 'canales', '["whatsapp"]'::jsonb)) x;
  if cardinality(v_canales) = 0 then raise exception 'Di qué le llega a la cola: WhatsApp, correo o fichas nuevas.' using errcode = '22023'; end if;
  if not (v_canales <@ array['whatsapp', 'correo', 'fichas', 'llamadas']::text[]) then raise exception 'Un canal que no existe.' using errcode = '22023'; end if;
  if coalesce(p_datos ->> 'reparto', 'turnos') not in ('turnos', 'menos_carga', 'libre') then raise exception 'Un reparto que no existe.' using errcode = '22023'; end if;
  if p_datos ->> 'encargado' is not null and not exists (select 1 from public.user_profiles up where up.account_id = p_cuenta and up.user_id = (p_datos ->> 'encargado')::uuid and up.active) then
    raise exception 'Quien la encarga no es de tu despacho.' using errcode = '22023';
  end if;
  if p_datos ->> 'departamento_id' is not null and not exists (select 1 from public.conta_crm_departamento d where d.id = (p_datos ->> 'departamento_id')::uuid and d.account_id = p_cuenta and d.borrado_at is null) then
    raise exception 'Ese departamento no es de tu despacho.' using errcode = '22023';
  end if;
  if exists (select 1 from public.conta_crm_canal_cola c where c.account_id = p_cuenta and lower(c.nombre) = lower(v_nombre) and c.id is distinct from p_cola) then
    raise exception 'Ya hay una cola que se llama «%».', v_nombre using errcode = '23505';
  end if;

  if v_id is null then
    select coalesce(max(orden), 0) + 1 into v_orden from public.conta_crm_canal_cola where account_id = p_cuenta;
    insert into public.conta_crm_canal_cola (account_id, nombre, descripcion, canales, reparto, limite, encargado, departamento_id, orden)
    values (p_cuenta, v_nombre, nullif(btrim(coalesce(p_datos ->> 'descripcion', '')), ''), v_canales, coalesce(p_datos ->> 'reparto', 'turnos'),
            nullif(p_datos ->> 'limite', '')::int, (p_datos ->> 'encargado')::uuid, (p_datos ->> 'departamento_id')::uuid, v_orden)
    returning id into v_id;
  else
    update public.conta_crm_canal_cola set nombre = v_nombre, descripcion = nullif(btrim(coalesce(p_datos ->> 'descripcion', '')), ''),
           canales = v_canales, reparto = coalesce(p_datos ->> 'reparto', 'turnos'), limite = nullif(p_datos ->> 'limite', '')::int,
           encargado = (p_datos ->> 'encargado')::uuid, departamento_id = (p_datos ->> 'departamento_id')::uuid
     where id = v_id and account_id = p_cuenta;
    if not found then raise exception 'Esa cola no es de tu despacho.' using errcode = '22023'; end if;
  end if;

  if p_datos ? 'personas' then
    delete from public.conta_crm_canal_cola_persona cp where cp.cola_id = v_id
       and not exists (select 1 from jsonb_array_elements(p_datos -> 'personas') x where (x ->> 'user_id')::uuid = cp.user_id);
    for p in select * from jsonb_array_elements(p_datos -> 'personas') loop
      if not exists (select 1 from public.user_profiles up where up.account_id = p_cuenta and up.user_id = (p ->> 'user_id')::uuid) then
        raise exception 'Alguien de la cola no es de tu despacho.' using errcode = '22023';
      end if;
      insert into public.conta_crm_canal_cola_persona (cola_id, user_id, account_id, puede)
      values (v_id, (p ->> 'user_id')::uuid, p_cuenta, coalesce(p ->> 'puede', 'escribir'))
      on conflict (cola_id, user_id) do update set puede = excluded.puede;
    end loop;
  end if;
  select count(*) into v_n from public.conta_crm_canal_cola_persona where cola_id = v_id;

  if p_datos ? 'conversaciones' then
    update public.conta_crm_canal_conversacion set cola_id = v_id
     where account_id = p_cuenta and cola_id is null and id in (select (x)::uuid from jsonb_array_elements_text(p_datos -> 'conversaciones') x);
    get diagnostics v_vuelven = row_count;
  end if;

  return jsonb_build_object('id', v_id, 'nueva', p_cola is null, 'texto',
    '«' || v_nombre || '» ' || case when p_cola is null then 'creada' else 'guardada' end || ': ' || v_n
    || case when v_n = 1 then ' persona, ' else ' personas, ' end
    || case coalesce(p_datos ->> 'reparto', 'turnos') when 'turnos' then 'por turnos' when 'menos_carga' then 'a quien menos lleva' else 'la coge quien llegue primero' end
    || '.' || case when v_vuelven > 0 then ' Vuelven a ella ' || v_vuelven || ' conversaciones.' else '' end);
end $$;

-- Quitar una cola. Sus conversaciones se quedan con su dueño y sin cola. Si una regla del WhatsApp manda a ella, antes
-- hay que quitar la regla. Devuelve lo que hace falta para deshacerlo (la cola entera y sus conversaciones).
create or replace function public.conta_crm_cola_borrar(p_cuenta uuid, p_cola uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c record; v_copia jsonb; v_convs jsonb; v_reglas int;
begin
  if not public._conta_crm_admin_de(p_cuenta) then raise exception 'Solo el administrador del CRM monta las colas.' using errcode = '42501'; end if;
  select * into c from public.conta_crm_canal_cola where id = p_cola and account_id = p_cuenta;
  if c.id is null then raise exception 'Esa cola no es de tu despacho.' using errcode = '22023'; end if;
  select count(*) into v_reglas from public.conta_crm_canal_wa_regla where cola_id = c.id;
  if v_reglas > 0 then
    raise exception 'Hay % del número de WhatsApp que manda a «%». Quítala antes en Ajustes del WhatsApp.',
      case when v_reglas = 1 then 'una regla' else v_reglas || ' reglas' end, c.nombre using errcode = '22023';
  end if;
  select coalesce(jsonb_agg(cv.id), '[]'::jsonb) into v_convs from public.conta_crm_canal_conversacion cv where cv.cola_id = c.id;
  v_copia := jsonb_build_object('nombre', c.nombre, 'descripcion', c.descripcion, 'canales', to_jsonb(coalesce(c.canales, array['whatsapp']::text[])),
    'reparto', c.reparto, 'limite', c.limite, 'encargado', c.encargado, 'departamento_id', c.departamento_id, 'conversaciones', v_convs,
    'personas', coalesce((select jsonb_agg(jsonb_build_object('user_id', cp.user_id, 'puede', cp.puede)) from public.conta_crm_canal_cola_persona cp where cp.cola_id = c.id), '[]'::jsonb));
  delete from public.conta_crm_canal_cola where id = c.id;
  return jsonb_build_object('copia', v_copia, 'texto', '«' || c.nombre || '» quitada. '
    || case when jsonb_array_length(v_convs) > 0 then jsonb_array_length(v_convs) || ' conversaciones se quedan con su dueño y sin cola.' else 'No tenía conversaciones.' end);
end $$;

-- Poner o quitar la pausa de una persona en una cola: ella misma o el administrador del CRM.
create or replace function public.conta_crm_cola_pausa(p_cola uuid, p_user uuid, p_pausa boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c record;
begin
  select * into c from public.conta_crm_canal_cola where id = p_cola;
  if c.id is null or not (c.account_id = any (public.current_user_account_ids()::uuid[])) then raise exception 'Esa cola no es de tu despacho.' using errcode = '42501'; end if;
  if p_user is distinct from auth.uid() and not public._conta_crm_admin_de(c.account_id) then
    raise exception 'Solo puedes pausarte a ti; a otros, el administrador del CRM.' using errcode = '42501';
  end if;
  update public.conta_crm_canal_cola_persona set pausa_at = case when p_pausa then coalesce(pausa_at, now()) end,
         pausa_por = case when p_pausa then auth.uid() end
   where cola_id = c.id and user_id = p_user;
  if not found then raise exception 'Esa persona no está en «%».', c.nombre using errcode = '22023'; end if;
  return jsonb_build_object('texto', public._conta_crm_canal_firma_de(c.account_id, p_user)
    || case when p_pausa then ' ya no recibe nada de «' || c.nombre || '» (sigue viendo lo de la cola).' else ' vuelve a recibir de «' || c.nombre || '».' end);
end $$;

-- ── 5 · Permisos de las funciones ────────────────────────────────────────────────────────────────────────────────
revoke all on function public._conta_crm_cola_carga(uuid, uuid), public._conta_crm_cola_gente(uuid), public._conta_crm_cola_repartir(uuid, boolean),
  public._conta_crm_cola_de(uuid, text), public._conta_crm_cola_repartir_conversacion(uuid), public._conta_crm_cola_t_correo(),
  public._conta_crm_cola_t_ficha() from public, anon, authenticated;
grant execute on function public._conta_crm_cola_carga(uuid, uuid), public._conta_crm_cola_gente(uuid), public._conta_crm_cola_repartir(uuid, boolean),
  public._conta_crm_cola_de(uuid, text), public._conta_crm_cola_repartir_conversacion(uuid) to service_role;
revoke all on function public._conta_crm_mis_colas(), public._conta_crm_conv_veo(uuid), public._conta_crm_conv_visibles() from public, anon;
grant execute on function public._conta_crm_mis_colas(), public._conta_crm_conv_veo(uuid), public._conta_crm_conv_visibles() to authenticated, service_role;
revoke all on function public.conta_crm_colas(uuid), public.conta_crm_cola_guardar(uuid, uuid, jsonb), public.conta_crm_cola_borrar(uuid, uuid),
  public.conta_crm_cola_pausa(uuid, uuid, boolean) from public, anon;
grant execute on function public.conta_crm_colas(uuid), public.conta_crm_cola_guardar(uuid, uuid, jsonb), public.conta_crm_cola_borrar(uuid, uuid),
  public.conta_crm_cola_pausa(uuid, uuid, boolean) to authenticated, service_role;
