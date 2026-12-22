-- supabase/migrations/20261218T2330_crmt2_plantillas_versiones.sql
--
-- T2 · Plantillas del CRM: versiones, área, ancla y suplente. Diseño aprobado por Julio:
-- docs/conta/crm/plantillas_diseno.md (§4.1, §4.2, §5, §2.5-6 y §7 fila 2). SOLO AÑADE: una tabla nueva, columnas que
-- admiten nulo (o con valor por defecto) y funciones nuevas. No cambia ninguna función que exista ni mueve datos.
--
--   · conta_crm_plantilla_version: una foto INMUTABLE por versión publicada (sin política de update ni de delete).
--   · conta_crm_tarea_plantilla: area, departamento_id, ancla, repetir, variables, version_actual, actualizado_*.
--     La fila sigue siendo lo que se edita (el borrador): la T1 y la cobranza la leen como hoy.
--   · conta_crm_tarea: plantilla_version_id, vence_regla (el ancla con la que se calculó la fecha, con la fecha que
--     salió: si alguien la mueve a mano, vence_at deja de coincidir y la tarea cuenta como «fijada a mano», sin
--     disparador nuevo) y responsable_motivo (por qué le llegó a quien le llegó, §2.5-6).
--   · conta_crm_plantilla_publicar(cuenta, tipo, id, cambios): publica la versión siguiente y dice qué pasa con lo
--     que está en curso (J5: sigue con su versión). Publican administradores y encargados (J8). Sin cambios desde la
--     última, no publica otra (se puede pulsar dos veces).
--   · conta_crm_plantilla_estado(cuenta, tipo, id): lo que enseña el diálogo antes de publicar.
--   · conta_crm_plantilla_pasar(cuenta, version, confirmar): el botón opcional de J5, con vista previa.
--   · conta_crm_tarea_lanzar(cuenta, version, datos): nueva, AL LADO de conta_crm_tarea_desde_plantilla, que NO se toca
--     (la llama la cobranza; añadirle un parámetro sería DROP + CREATE, regla 2). Lee la versión, resuelve el
--     responsable (el del área en la ficha, con conta_crm_responsable_de; si está de ausencia ese día, su suplente; si
--     no tiene, el responsable de su departamento), el ancla (J4: hábiles = sin sábados, domingos, festivos nacionales
--     ni de la comunidad) y las variables que trae el que lanza, y crea con conta_crm_tarea_crear.
--
-- Regla 9: todas filtran por account_id y comprueban que la cuenta es de quien llama (42501).

-- ── 1 · Versiones ────────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.conta_crm_plantilla_version (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  tipo text not null check (tipo in ('tarea', 'proceso', 'respuesta', 'documento')),
  plantilla_id uuid not null,
  numero integer not null check (numero >= 1),
  contenido jsonb not null check (jsonb_typeof(contenido) = 'object'),
  cambios text check (cambios is null or length(cambios) <= 500),
  origen text not null default 'propia' check (origen in ('propia', 'serie', 'ia')),
  serie_clave text,
  serie_version integer,
  publicada_at timestamptz not null default now(),
  publicada_por uuid default auth.uid(),
  unique (account_id, tipo, plantilla_id, numero)
);
create index if not exists conta_crm_plantilla_version_plantilla
  on public.conta_crm_plantilla_version (account_id, tipo, plantilla_id, numero desc);
alter table public.conta_crm_plantilla_version enable row level security;
revoke all on public.conta_crm_plantilla_version from public, anon;
revoke update, delete, truncate on public.conta_crm_plantilla_version from authenticated;
grant select on public.conta_crm_plantilla_version to authenticated;
do $$ begin
  if not exists (select 1 from pg_policy where polrelid = 'public.conta_crm_plantilla_version'::regclass and polname = 'conta_crm_plantilla_version_leer') then
    -- Sin «public.» delante a propósito: aquí no se llama a la función, es la expresión de la política (queda resuelta a
    -- public.current_user_account_ids()). Con el prefijo, staging-tanda.mjs la contaría como llamada al aplicar.
    create policy conta_crm_plantilla_version_leer on public.conta_crm_plantilla_version for select to authenticated
      using (account_id = any ((select current_user_account_ids())::uuid[]));
  end if;
end $$;
-- Sin política de insert, update ni delete: solo la escribe conta_crm_plantilla_publicar.

-- ── 2 · Columnas nuevas (todas admiten nulo o llevan valor por defecto) ─────────────────────────────────────────
alter table public.conta_crm_tarea_plantilla
  add column if not exists area text check (area is null or area in ('general', 'fiscal', 'contable', 'laboral', 'renta')),
  add column if not exists departamento_id uuid references public.conta_crm_departamento(id) on delete set null,
  add column if not exists ancla jsonb check (ancla is null or jsonb_typeof(ancla) = 'object'),
  add column if not exists repetir jsonb check (repetir is null or jsonb_typeof(repetir) = 'object'),
  add column if not exists variables boolean not null default false,
  add column if not exists version_actual integer,
  add column if not exists actualizado_at timestamptz,
  add column if not exists actualizado_por uuid;

alter table public.conta_crm_tarea
  add column if not exists plantilla_version_id uuid references public.conta_crm_plantilla_version(id) on delete set null,
  add column if not exists vence_regla jsonb check (vence_regla is null or jsonb_typeof(vence_regla) = 'object'),
  add column if not exists responsable_motivo text check (responsable_motivo is null or length(responsable_motivo) <= 300);

create index if not exists conta_crm_tarea_plantilla_abierta on public.conta_crm_tarea (account_id, plantilla_id)
  where plantilla_id is not null and hecha_at is null and archivado_at is null;

-- ── 3 · Piezas internas ──────────────────────────────────────────────────────────────────────────────────────────

-- Lo que se fotografía al publicar una plantilla de tareas: la fila entera que se edita, sin sus marcas.
create or replace function public._conta_crm_tarea_plantilla_contenido(p_cuenta uuid, p_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'nombre', p.nombre, 'sector', p.sector, 'titulo', p.titulo, 'detalle', p.detalle, 'prioridad', p.prioridad,
    'dias_vence', p.dias_vence, 'estimado_min', p.estimado_min, 'pide_aprobacion', p.pide_aprobacion,
    'etiquetas', to_jsonb(p.etiquetas), 'listas', p.listas, 'subtareas', p.subtareas, 'area', p.area,
    'departamento_id', p.departamento_id, 'ancla', p.ancla, 'repetir', p.repetir, 'variables', p.variables)
  from public.conta_crm_tarea_plantilla p where p.id = p_id and p.account_id = p_cuenta
$$;

-- El ancla, validada. {"desde":"lanzar|anterior|plazo|fin_periodo|campo","campo":"fecha_alta","dias":-5,
-- "habiles":true,"hora":"18:00","ambito":"ES-MD"}. Error con lo que falla, nunca un valor por defecto en silencio.
create or replace function public._conta_crm_ancla_valida(p_ancla jsonb)
returns void language plpgsql immutable set search_path = public as $$
declare v_desde text := p_ancla ->> 'desde';
begin
  if p_ancla is null or p_ancla = 'null'::jsonb then return; end if;
  if jsonb_typeof(p_ancla) <> 'object' then raise exception 'El ancla tiene que ser un objeto.' using errcode = '22023'; end if;
  if v_desde is null or v_desde not in ('lanzar', 'anterior', 'plazo', 'fin_periodo', 'campo') then
    raise exception 'Ancla: «desde» es lanzar, anterior, plazo, fin_periodo o campo (sale %).', coalesce(v_desde, 'vacío') using errcode = '22023';
  end if;
  if v_desde = 'campo' and nullif(btrim(p_ancla ->> 'campo'), '') is null then
    raise exception 'Ancla: con «desde: campo» hay que decir qué campo de la ficha.' using errcode = '22023';
  end if;
  if p_ancla ? 'dias' and (jsonb_typeof(p_ancla -> 'dias') <> 'number' or (p_ancla ->> 'dias')::numeric <> trunc((p_ancla ->> 'dias')::numeric)
                          or abs((p_ancla ->> 'dias')::numeric) > 366) then
    raise exception 'Ancla: «dias» es un número entero entre -366 y 366.' using errcode = '22023';
  end if;
  if p_ancla ? 'habiles' and jsonb_typeof(p_ancla -> 'habiles') <> 'boolean' then
    raise exception 'Ancla: «habiles» es verdadero o falso.' using errcode = '22023';
  end if;
  if p_ancla ? 'hora' and (p_ancla ->> 'hora') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
    raise exception 'Ancla: «hora» va como 18:00.' using errcode = '22023';
  end if;
  if p_ancla ? 'ambito' and (p_ancla ->> 'ambito') !~ '^ES-[A-Z]{2}$' then
    raise exception 'Ancla: «ambito» es la comunidad, como ES-MD.' using errcode = '22023';
  end if;
end $$;

-- Mueve n días hábiles (J4): ni sábados, ni domingos, ni festivos nacionales (ES) ni de la comunidad. Con n = 0, si el
-- día no es hábil, el siguiente que lo sea. conta_impuesto_habil falla si no están cargados los festivos de ese año.
create or replace function public._conta_crm_habiles_en(p_dia date, p_n integer, p_scopes text[])
returns date language plpgsql stable set search_path = public as $$
declare d date := p_dia; k integer := abs(p_n); paso integer := case when p_n < 0 then -1 else 1 end;
begin
  if p_n = 0 then
    while not public.conta_impuesto_habil(d, p_scopes) loop d := d + 1; end loop;
    return d;
  end if;
  while k > 0 loop
    d := d + paso;
    if public.conta_impuesto_habil(d, p_scopes) then k := k - 1; end if;
  end loop;
  return d;
end $$;

-- El vencimiento de una tarea que nace de una plantilla, y la regla con la que se calculó (va a vence_regla).
create or replace function public._conta_crm_plantilla_vence(p_ancla jsonb, p_dias_vence integer, p_datos jsonb)
returns jsonb language plpgsql stable set search_path = public as $$
declare
  v_hoy date := (now() at time zone 'Europe/Madrid')::date;
  v_ancla jsonb := coalesce(nullif(p_ancla, 'null'::jsonb), case when p_dias_vence is not null then jsonb_build_object('desde', 'lanzar', 'dias', p_dias_vence) end);
  v_base date; v_dia date; v_ambito text; v_hora time; v_vence timestamptz;
begin
  if v_ancla is null then return jsonb_build_object('vence_at', null, 'regla', null); end if;
  perform public._conta_crm_ancla_valida(v_ancla);
  if v_ancla ->> 'desde' = 'lanzar' then
    v_base := v_hoy;
  else
    -- La fecha de la que cuelga (el plazo, el fin del periodo, la tarea anterior o el campo de la ficha) la trae quien
    -- lanza: el proceso (P1) o el calendario (P2). Sin ella, no se inventa.
    v_base := nullif(p_datos ->> 'fecha_base', '')::date;
    if v_base is null then
      raise exception 'Para calcular el vencimiento falta la fecha de %.',
        case v_ancla ->> 'desde' when 'campo' then '«' || (v_ancla ->> 'campo') || '» de la ficha' when 'plazo' then 'su plazo'
             when 'fin_periodo' then 'fin del periodo' else 'la tarea anterior' end using errcode = '22023';
    end if;
  end if;
  v_ambito := coalesce(v_ancla ->> 'ambito', 'ES-MD');
  if coalesce((v_ancla ->> 'habiles')::boolean, false) then
    v_dia := public._conta_crm_habiles_en(v_base, coalesce((v_ancla ->> 'dias')::int, 0), array['ES', v_ambito]);
  else
    v_dia := v_base + coalesce((v_ancla ->> 'dias')::int, 0);
  end if;
  v_hora := coalesce((v_ancla ->> 'hora')::time, time '18:00');
  v_vence := (v_dia + v_hora) at time zone 'Europe/Madrid';
  return jsonb_build_object('vence_at', v_vence,
    'regla', v_ancla || jsonb_build_object('base', v_base, 'ambito', v_ambito, 'vence_at', v_vence));
end $$;

-- A quién va si el titular falta ese día (§2.5-6): su suplente (si no falta también); si no, el responsable de su
-- departamento; si tampoco, se queda con él y se dice. Devuelve el usuario y el motivo.
create or replace function public._conta_crm_tarea_suplente(p_cuenta uuid, p_user uuid, p_dia date, out user_id uuid, out motivo text)
language plpgsql stable security definer set search_path = public as $$
declare au record; v_nombre text; v_otro text; v_dep record;
begin
  if auth.uid() is not null and not coalesce(p_cuenta = any (public.current_user_account_ids()::uuid[]), false) then
    raise exception 'Esa cuenta no es tuya.' using errcode = '42501';
  end if;
  user_id := p_user;
  if p_user is null then return; end if;
  select a.* into au from public.conta_crm_ausencia a
   where a.account_id = p_cuenta and a.user_id = p_user and a.quitada_at is null and p_dia between a.desde and a.hasta
   order by a.hasta desc limit 1;
  if au.id is null then return; end if;
  select coalesce(pe.nombre, 'El responsable') into v_nombre from public.conta_crm_persona pe
   where pe.account_id = p_cuenta and pe.user_id = p_user and pe.baja_at is null limit 1;
  v_nombre := coalesce(v_nombre, 'El responsable');
  v_nombre := v_nombre || ' está ' || lower(public._conta_crm_ausencia_nombre(au.tipo)) || ' hasta el ' || to_char(au.hasta, 'DD/MM');
  if au.suplente is not null and au.suplente <> p_user and not exists (
       select 1 from public.conta_crm_ausencia b where b.account_id = p_cuenta and b.user_id = au.suplente
          and b.quitada_at is null and p_dia between b.desde and b.hasta) then
    select pe.nombre into v_otro from public.conta_crm_persona pe where pe.account_id = p_cuenta and pe.user_id = au.suplente limit 1;
    user_id := au.suplente;
    motivo := v_nombre || ': va a su suplente' || coalesce(', ' || v_otro, '') || '.';
    return;
  end if;
  -- conta_crm_departamento.responsable_id es una persona del CRM (conta_crm_persona.id): se pasa a su usuario.
  select d.id, d.nombre, rp.user_id responsable_id into v_dep from public.conta_crm_persona pe
    join public.conta_crm_departamento d on d.id = pe.departamento_id and d.account_id = p_cuenta and d.borrado_at is null
    left join public.conta_crm_persona rp on rp.id = d.responsable_id and rp.account_id = p_cuenta and rp.baja_at is null
   where pe.account_id = p_cuenta and pe.user_id = p_user limit 1;
  if v_dep.responsable_id is not null and v_dep.responsable_id <> p_user and not exists (
       select 1 from public.conta_crm_ausencia b where b.account_id = p_cuenta and b.user_id = v_dep.responsable_id
          and b.quitada_at is null and p_dia between b.desde and b.hasta) then
    user_id := v_dep.responsable_id;
    motivo := v_nombre || ' y no tiene suplente: va al responsable de ' || v_dep.nombre || '.';
    return;
  end if;
  motivo := v_nombre || ', sin suplente ni responsable de departamento que esté: se queda con la tarea.';
end $$;

-- Quién puede publicar (J8: administradores y encargados, como hoy editan las plantillas).
create or replace function public._conta_crm_plantilla_puedo(p_cuenta uuid)
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if p_cuenta is null or not coalesce(p_cuenta = any (public.current_user_account_ids()::uuid[]), false) then
    raise exception 'Esa cuenta no es tuya.' using errcode = '42501';
  end if;
  if public._conta_crm_rol_de(p_cuenta, auth.uid()) not in ('administrador', 'encargado') then
    raise exception 'Publican las plantillas los administradores y los encargados del CRM.' using errcode = '42501';
  end if;
end $$;

-- ── 4 · Lo que enseña el diálogo antes de publicar ──────────────────────────────────────────────────────────────
create or replace function public.conta_crm_plantilla_estado(p_cuenta uuid, p_tipo text, p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_ult record; v_cont jsonb; v_curso int; v_noemp int; v_por jsonb;
begin
  if p_cuenta is null or not coalesce(p_cuenta = any (public.current_user_account_ids()::uuid[]), false) then
    raise exception 'Esa cuenta no es tuya.' using errcode = '42501';
  end if;
  if p_tipo is distinct from 'tarea' then raise exception 'Por ahora solo se versionan las plantillas de tareas.' using errcode = '22023'; end if;
  v_cont := public._conta_crm_tarea_plantilla_contenido(p_cuenta, p_id);
  if v_cont is null then raise exception 'Esa plantilla no está en tu cuenta.' using errcode = 'P0002'; end if;
  select v.id, v.numero, v.contenido, v.publicada_at into v_ult from public.conta_crm_plantilla_version v
   where v.account_id = p_cuenta and v.tipo = 'tarea' and v.plantilla_id = p_id order by v.numero desc limit 1;
  select count(*), count(*) filter (where coalesce(t.estado, 'pendiente') = 'pendiente'
           and not exists (select 1 from public.conta_crm_tarea_punto pu where pu.tarea_id = t.id and pu.account_id = p_cuenta and pu.hecho_at is not null))
    into v_curso, v_noemp
    from public.conta_crm_tarea t
   where t.account_id = p_cuenta and t.plantilla_id = p_id and t.padre_id is null and t.hecha_at is null
     and t.archivado_at is null and coalesce(t.estado, 'pendiente') not in ('hecha', 'cancelada');
  select coalesce(jsonb_object_agg(k, n), '{}') into v_por from (
    select coalesce('v' || v.numero, 'sin_version') k, count(*) n from public.conta_crm_tarea t
      left join public.conta_crm_plantilla_version v on v.id = t.plantilla_version_id and v.account_id = p_cuenta
     where t.account_id = p_cuenta and t.plantilla_id = p_id and t.padre_id is null and t.hecha_at is null
       and t.archivado_at is null and coalesce(t.estado, 'pendiente') not in ('hecha', 'cancelada')
     group by 1) x;
  return jsonb_build_object('numero', v_ult.numero, 'version_id', v_ult.id, 'publicada_at', v_ult.publicada_at,
    'sin_publicar', v_ult.id is null or v_ult.contenido is distinct from v_cont,
    'en_curso', v_curso, 'no_empezadas', v_noemp, 'por_version', v_por);
end $$;

-- ── 5 · Publicar ─────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.conta_crm_plantilla_publicar(p_cuenta uuid, p_tipo text, p_id uuid, p_cambios text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_cont jsonb; v_ult record; v_id uuid; v_num int; v_est jsonb; v_curso int; v_txt text; v_de text;
begin
  perform public._conta_crm_plantilla_puedo(p_cuenta);
  if p_tipo is distinct from 'tarea' then raise exception 'Por ahora solo se versionan las plantillas de tareas.' using errcode = '22023'; end if;
  perform 1 from public.conta_crm_tarea_plantilla p where p.id = p_id and p.account_id = p_cuenta and p.archivado_at is null for update;
  if not found then raise exception 'Esa plantilla no está en tu cuenta o está archivada.' using errcode = 'P0002'; end if;
  if p_cambios is not null and length(p_cambios) > 500 then raise exception '«Qué cambia» va en 500 caracteres como mucho.' using errcode = '22023'; end if;
  v_cont := public._conta_crm_tarea_plantilla_contenido(p_cuenta, p_id);
  perform public._conta_crm_ancla_valida(v_cont -> 'ancla');
  select v.id, v.numero, v.contenido into v_ult from public.conta_crm_plantilla_version v
   where v.account_id = p_cuenta and v.tipo = 'tarea' and v.plantilla_id = p_id order by v.numero desc limit 1;
  v_est := public.conta_crm_plantilla_estado(p_cuenta, 'tarea', p_id);
  v_curso := (v_est ->> 'en_curso')::int;
  if v_ult.id is not null and v_ult.contenido = v_cont then
    return v_est || jsonb_build_object('publicada', false,
      'mensaje', 'Sin cambios desde v' || v_ult.numero || ': no se publica otra versión.');
  end if;
  v_num := coalesce(v_ult.numero, 0) + 1;
  insert into public.conta_crm_plantilla_version (account_id, tipo, plantilla_id, numero, contenido, cambios)
  values (p_cuenta, 'tarea', p_id, v_num, v_cont, nullif(btrim(p_cambios), ''))
  returning id into v_id;
  update public.conta_crm_tarea_plantilla set version_actual = v_num, actualizado_at = now(), actualizado_por = auth.uid()
   where id = p_id and account_id = p_cuenta;
  -- Regla 8: el aviso con números. J5: lo que está en curso sigue con su versión.
  if v_curso = 0 then
    v_txt := 'Publicada v' || v_num || '. No hay nada en curso con esta plantilla.';
  else
    select case when count(*) = 1 then min(k) end into v_de from jsonb_object_keys(v_est -> 'por_version') k;
    v_txt := 'Publicada v' || v_num || '. Lo que está en curso sigue '
          || case when v_de like 'v%' then 'en ' || v_de when v_de = 'sin_version' then 'como estaba' else 'en su versión' end
          || ': ' || v_curso || case when v_curso = 1 then ' tarea.' else ' tareas.' end;
  end if;
  return v_est || jsonb_build_object('publicada', true, 'numero', v_num, 'version_id', v_id, 'sin_publicar', false, 'mensaje', v_txt);
end $$;

-- ── 6 · Pasar a la versión nueva lo que no ha empezado (J5, botón opcional, con vista previa) ─────────────────────
create or replace function public.conta_crm_plantilla_pasar(p_cuenta uuid, p_version uuid, p_confirmar boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v record; c jsonb; v_ids uuid[]; v_siguen int; v_ej jsonb; n int; v_txt text;
begin
  perform public._conta_crm_plantilla_puedo(p_cuenta);
  select * into v from public.conta_crm_plantilla_version x where x.id = p_version and x.account_id = p_cuenta and x.tipo = 'tarea';
  if v.id is null then raise exception 'Esa versión no está en tu cuenta.' using errcode = 'P0002'; end if;
  c := v.contenido;
  select coalesce(array_agg(t.id order by t.creado_at), '{}') into v_ids from public.conta_crm_tarea t
    left join public.conta_crm_plantilla_version o on o.id = t.plantilla_version_id and o.account_id = p_cuenta
   where t.account_id = p_cuenta and t.plantilla_id = v.plantilla_id and t.padre_id is null and t.hecha_at is null
     and t.archivado_at is null and coalesce(t.estado, 'pendiente') = 'pendiente'
     and (t.plantilla_version_id is null or o.numero < v.numero)
     and not exists (select 1 from public.conta_crm_tarea_punto pu where pu.tarea_id = t.id and pu.account_id = p_cuenta and pu.hecho_at is not null);
  select count(*) into v_siguen from public.conta_crm_tarea t
   where t.account_id = p_cuenta and t.plantilla_id = v.plantilla_id and t.padre_id is null and t.hecha_at is null
     and t.archivado_at is null and coalesce(t.estado, 'pendiente') not in ('hecha', 'cancelada')
     and t.plantilla_version_id is distinct from v.id and not (t.id = any (v_ids));
  select coalesce(jsonb_agg(x.titulo), '[]') into v_ej from (
    select t.titulo from public.conta_crm_tarea t where t.id = any (v_ids) and t.account_id = p_cuenta order by t.creado_at limit 5) x;
  if not coalesce(p_confirmar, false) then
    return jsonb_build_object('confirmado', false, 'pasarian', cardinality(v_ids), 'siguen', v_siguen, 'ejemplos', v_ej, 'numero', v.numero,
      'mensaje', case when cardinality(v_ids) = 0 then 'No hay tareas sin empezar que pasar a v' || v.numero || '.'
                      else 'Pasarían a v' || v.numero || ': ' || cardinality(v_ids) || case when cardinality(v_ids) = 1 then ' tarea' else ' tareas' end
                           || ' sin empezar.' || case when v_siguen > 0 then ' Siguen en su versión: ' || v_siguen || ', porque ya han empezado.' else '' end end);
  end if;
  update public.conta_crm_tarea t set
      plantilla_version_id = v.id,
      titulo = case when coalesce((c ->> 'variables')::boolean, false) then t.titulo else c ->> 'titulo' end,
      detalle = case when coalesce((c ->> 'variables')::boolean, false) then t.detalle else c ->> 'detalle' end,
      prioridad = coalesce((c ->> 'prioridad')::smallint, t.prioridad),
      estimado_min = (c ->> 'estimado_min')::int,
      pide_aprobacion = coalesce((c ->> 'pide_aprobacion')::boolean, t.pide_aprobacion),
      etiquetas = coalesce((select array_agg(e) from jsonb_array_elements_text(c -> 'etiquetas') e), '{}'),
      cambiado_at = now()
   where t.id = any (v_ids) and t.account_id = p_cuenta;
  get diagnostics n = row_count;
  v_txt := case when n = 0 then 'No había tareas sin empezar que pasar a v' || v.numero || '.'
                else 'Pasadas a v' || v.numero || ': ' || n || case when n = 1 then ' tarea' else ' tareas' end
                     || '.' || case when v_siguen > 0 then ' Siguen en su versión: ' || v_siguen || ', porque ya habían empezado.' else '' end end
        || case when n > 0 and coalesce((c ->> 'variables')::boolean, false) then ' El título y el detalle no se tocan: llevan variables.' else '' end;
  return jsonb_build_object('confirmado', true, 'pasadas', n, 'siguen', v_siguen, 'numero', v.numero, 'mensaje', v_txt);
end $$;

-- ── 7 · Lanzar una tarea desde una versión ──────────────────────────────────────────────────────────────────────
-- p_datos: registro_id, party_id, responsable_id (si se elige a mano), vence_at (si se fija a mano), fecha_base (para
-- un ancla que no sea «lanzar»), variables {clave: valor} y lo demás que entienda conta_crm_tarea_crear.
create or replace function public.conta_crm_tarea_lanzar(p_cuenta uuid, p_version uuid, p_datos jsonb default '{}'::jsonb)
returns jsonb language plpgsql set search_path = public as $$
declare
  d jsonb := coalesce(p_datos, '{}'::jsonb); v record; c jsonb; v_party uuid; v_resp uuid; v_motivo text; r record; s record;
  v_vence jsonb; v_vence_at timestamptz; v_regla jsonb; v_titulo text; v_detalle text; v_falta text; v_puntos jsonb := '[]';
  l jsonb; st jsonb; v_id uuid; k text; v_dia date;
begin
  if p_cuenta is null or not coalesce(p_cuenta = any (public.current_user_account_ids()::uuid[]), false) then
    raise exception 'Esa cuenta no es tuya.' using errcode = '42501';
  end if;
  select x.id, x.numero, x.plantilla_id, x.contenido into v from public.conta_crm_plantilla_version x
   where x.id = p_version and x.account_id = p_cuenta and x.tipo = 'tarea';
  if v.id is null then raise exception 'Esa versión de plantilla no está en tu cuenta.' using errcode = 'P0002'; end if;
  c := v.contenido;

  -- El cliente: el que llega, o el del registro (siempre de esta cuenta).
  v_party := nullif(d ->> 'party_id', '')::uuid;
  if v_party is null and nullif(d ->> 'registro_id', '') is not null then
    select g.party_id into v_party from public.conta_crm_registro g where g.id = (d ->> 'registro_id')::uuid and g.account_id = p_cuenta;
  end if;
  if v_party is not null then perform public._conta_crm_ficha_puedo(p_cuenta, v_party); end if;

  -- El vencimiento: el fijado a mano gana (y no lleva regla); si no, el ancla de la versión.
  if nullif(d ->> 'vence_at', '') is not null then
    v_vence_at := (d ->> 'vence_at')::timestamptz;
  else
    v_vence := public._conta_crm_plantilla_vence(c -> 'ancla', (c ->> 'dias_vence')::int, d);
    v_vence_at := (v_vence ->> 'vence_at')::timestamptz;
    v_regla := nullif(v_vence -> 'regla', 'null'::jsonb);
  end if;
  v_dia := coalesce((v_vence_at at time zone 'Europe/Madrid')::date, (now() at time zone 'Europe/Madrid')::date);

  -- El responsable: el elegido; si no, el del área en la ficha; si no, el del departamento de la plantilla.
  v_resp := nullif(d ->> 'responsable_id', '')::uuid;
  if v_resp is not null then
    v_motivo := 'Elegido al lanzar la tarea.';
  else
    if v_party is not null and (c ->> 'area') is not null then
      select * into r from public.conta_crm_responsable_de(p_cuenta, v_party, c ->> 'area');
      if r.user_id is not null then
        v_resp := r.user_id;
        v_motivo := case r.fuente when 'area' then 'Lleva el área ' || (c ->> 'area') || ' de este cliente.'
                                   when 'general' then 'Es el responsable general de este cliente (nadie lleva ' || (c ->> 'area') || ').'
                                   else 'Lleva las fichas de este cliente.' end;
      end if;
    end if;
    if v_resp is null and (c ->> 'departamento_id') is not null then
      select rp.user_id responsable_id, dp.nombre into s from public.conta_crm_departamento dp
        join public.conta_crm_persona rp on rp.id = dp.responsable_id and rp.account_id = p_cuenta and rp.baja_at is null
       where dp.id = (c ->> 'departamento_id')::uuid and dp.account_id = p_cuenta and dp.borrado_at is null;
      if s.responsable_id is not null then
        v_resp := s.responsable_id;
        v_motivo := 'Es del departamento ' || s.nombre || ': va a su responsable.';
      end if;
    end if;
    -- Si falta ese día (el del vencimiento; sin fecha, hoy), su suplente (§2.5-6).
    if v_resp is not null then
      select * into s from public._conta_crm_tarea_suplente(p_cuenta, v_resp, v_dia);
      if s.motivo is not null then v_resp := s.user_id; v_motivo := s.motivo; end if;
    end if;
  end if;

  -- Las variables: las trae quien lanza. Un hueco sin valor no sale vacío: es un error que lo nombra.
  v_titulo := c ->> 'titulo'; v_detalle := c ->> 'detalle';
  if coalesce((c ->> 'variables')::boolean, false) then
    for k in select key from jsonb_each_text(coalesce(d -> 'variables', '{}')) loop
      v_titulo := replace(v_titulo, '{{' || k || '}}', d -> 'variables' ->> k);
      v_detalle := replace(v_detalle, '{{' || k || '}}', d -> 'variables' ->> k);
    end loop;
    v_falta := substring(coalesce(v_titulo, '') || ' ' || coalesce(v_detalle, '') from '\{\{[^}]*\}\}');
    if v_falta is not null then raise exception 'Falta el valor de % para lanzar la tarea.', v_falta using errcode = '22023'; end if;
  end if;

  for l in select * from jsonb_array_elements(coalesce(c -> 'listas', '[]')) loop
    v_puntos := v_puntos || coalesce((select jsonb_agg(jsonb_build_object('lista', coalesce(l ->> 'nombre', 'Lista de verificación'), 'texto', x))
                                        from jsonb_array_elements_text(coalesce(l -> 'puntos', '[]')) x), '[]');
  end loop;

  -- Sin los nulos de la foto (una clave nula en el JSON no es «sin valor» para conta_crm_tarea_crear).
  v_id := public.conta_crm_tarea_crear(p_cuenta,
    jsonb_strip_nulls(jsonb_build_object('titulo', v_titulo, 'detalle', v_detalle, 'prioridad', c -> 'prioridad', 'etiquetas', coalesce(c -> 'etiquetas', '[]'),
                       'estimado_min', c -> 'estimado_min', 'pide_aprobacion', c -> 'pide_aprobacion', 'puntos', v_puntos,
                       'plantilla_id', v.plantilla_id, 'vence_at', v_vence_at, 'responsable_id', v_resp, 'repetir', c -> 'repetir'))
    || (d - 'puntos' - 'vence_at' - 'responsable_id' - 'variables' - 'fecha_base' - 'party_id' - 'titulo' - 'detalle'));
  update public.conta_crm_tarea set plantilla_version_id = v.id, vence_regla = v_regla, responsable_motivo = v_motivo,
         party_id = coalesce(v_party, party_id)
   where id = v_id and account_id = p_cuenta;
  if not found then raise exception 'La tarea se ha creado pero no se ha podido marcar con su versión.'; end if;

  for st in select * from jsonb_array_elements(coalesce(c -> 'subtareas', '[]')) loop
    perform public.conta_crm_tarea_crear(p_cuenta, jsonb_build_object(
      'titulo', st ->> 'titulo', 'padre_id', v_id, 'registro_id', d ->> 'registro_id',
      'responsable_id', coalesce(st ->> 'responsable_id', v_resp::text),
      'vence_at', case when st ? 'dias_vence' then ((now() at time zone 'Europe/Madrid')::date + (st ->> 'dias_vence')::int + time '18:00') at time zone 'Europe/Madrid' end));
  end loop;

  return jsonb_build_object('tarea_id', v_id, 'numero', v.numero, 'responsable_id', v_resp, 'responsable_motivo', v_motivo,
    'vence_at', v_vence_at, 'vence_regla', v_regla,
    'mensaje', 'Creada con la v' || v.numero || coalesce(' · ' || v_motivo, '') ||
               coalesce(' · Vence el ' || to_char(v_vence_at at time zone 'Europe/Madrid', 'DD/MM HH24:MI'), '') || '.');
end $$;

-- ── 8 · Permisos: solo authenticated; las piezas internas, a nadie de fuera ────────────────────────────────────
revoke all on function public._conta_crm_tarea_plantilla_contenido(uuid, uuid) from public, anon, authenticated;
revoke all on function public._conta_crm_ancla_valida(jsonb) from public, anon;
revoke all on function public._conta_crm_habiles_en(date, integer, text[]) from public, anon;
revoke all on function public._conta_crm_plantilla_vence(jsonb, integer, jsonb) from public, anon;
revoke all on function public._conta_crm_tarea_suplente(uuid, uuid, date) from public, anon;
grant execute on function public._conta_crm_tarea_suplente(uuid, uuid, date) to authenticated;
revoke all on function public._conta_crm_plantilla_puedo(uuid) from public, anon, authenticated;
grant execute on function public._conta_crm_ancla_valida(jsonb) to authenticated;
grant execute on function public._conta_crm_habiles_en(date, integer, text[]) to authenticated;
grant execute on function public._conta_crm_plantilla_vence(jsonb, integer, jsonb) to authenticated;
revoke all on function public.conta_crm_plantilla_estado(uuid, text, uuid) from public, anon;
revoke all on function public.conta_crm_plantilla_publicar(uuid, text, uuid, text) from public, anon;
revoke all on function public.conta_crm_plantilla_pasar(uuid, uuid, boolean) from public, anon;
revoke all on function public.conta_crm_tarea_lanzar(uuid, uuid, jsonb) from public, anon;
grant execute on function public.conta_crm_plantilla_estado(uuid, text, uuid) to authenticated;
grant execute on function public.conta_crm_plantilla_publicar(uuid, text, uuid, text) to authenticated;
grant execute on function public.conta_crm_plantilla_pasar(uuid, uuid, boolean) to authenticated;
grant execute on function public.conta_crm_tarea_lanzar(uuid, uuid, jsonb) to authenticated;
