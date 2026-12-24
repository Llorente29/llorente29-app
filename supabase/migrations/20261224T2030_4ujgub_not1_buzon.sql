-- supabase/migrations/20261224T2030_4ujgub_not1_buzon.sql
--
-- cambia: public.conta_cyn_notificacion · prueba: supabase/staging/sql/20261224_not1_buzon_prueba.sql
-- cambia: public.conta_cyn_ajuste · prueba: supabase/staging/sql/20261224_not1_buzon_prueba.sql
-- cambia: public.conta_crm_archivo · prueba: supabase/staging/sql/20261224_not1_buzon_prueba.sql
-- cambia: public._conta_crm_veo(text,uuid) · prueba: supabase/staging/sql/20261224_not1_buzon_prueba.sql
-- cambia: public._conta_crm_cuenta_de(text,uuid) · prueba: supabase/staging/sql/20261224_not1_buzon_prueba.sql
-- cambia: public.conta_cyn_ficha(uuid,uuid) · prueba: supabase/staging/sql/20261224_not1_buzon_prueba.sql
-- cambia: public._conta_crm_alta_apuntar() · prueba: supabase/staging/sql/20261224_not1_buzon_prueba.sql
--
-- NOT1 · EL BUZÓN DE NOTIFICACIONES (Julio, 24/12): cada notificación de Hacienda, Seguridad Social y demás, en Sumied, en la ficha de su
-- cliente, con su plazo, su responsable y un aviso antes de vencer. Sirve a mano, aunque no haya nada conectado. Sobre CRT01 (2125).
--
--   1. conta_cyn_notificacion admite la que todavía no tiene cliente (llega de fuera y no se sabe de quién es), el origen «msnotifica», y
--      guarda lo que dijo quien la mandó: a quién iba y en qué estado estaba.
--   2. Los documentos cuelgan de la notificación (conta_crm_archivo, objeto «notificacion», bucket conta-crm).
--   3. Las acciones: apuntar (también una que ya está abierta), poner o cambiar el plazo, decir de quién es y quién la lleva, archivar y
--      recuperar. NADA SE ABRE SOLO: abrir y poner el plazo solo lo hace una persona. No se avisa ni se escribe a ningún cliente.
--   4. Los avisos: cada mañana, a quien la lleva (y si no hay nadie, a quien recibe lo que no tiene responsable; si tampoco, a los
--      administradores), los días que diga el despacho antes de que venza (5, 2 y 1 de serie), el mismo día y una vez al pasarse.
--      El último día, también por correo interno, si el despacho lo tiene puesto.
--
-- No cambia ninguna fila. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261224T2030_4ujgub_not1_buzon.down.sql

select public._respaldar_funcion('public._conta_crm_veo(text,uuid)', '20261224T2030_4ujgub_not1_buzon');
select public._respaldar_funcion('public._conta_crm_cuenta_de(text,uuid)', '20261224T2030_4ujgub_not1_buzon');
select public._respaldar_funcion('public.conta_cyn_ficha(uuid,uuid)', '20261224T2030_4ujgub_not1_buzon');
select public._respaldar_funcion('public._conta_crm_alta_apuntar()', '20261224T2030_4ujgub_not1_buzon');

-- ── 1 · La notificación ──────────────────────────────────────────────────────────────────────────────────────────────

alter table public.conta_cyn_notificacion alter column party_id drop not null;
alter table public.conta_cyn_notificacion drop constraint if exists conta_cyn_notificacion_origen_check;
alter table public.conta_cyn_notificacion add constraint conta_cyn_notificacion_origen_check check (origen in ('manual', 'agente', 'msnotifica'));
alter table public.conta_cyn_notificacion add column if not exists notificado text check (notificado is null or length(notificado) <= 200);
alter table public.conta_cyn_notificacion add column if not exists estado_origen text check (estado_origen is null or length(estado_origen) <= 60);
comment on column public.conta_cyn_notificacion.party_id is 'CRT01 · El cliente. NOT1 · Nulo: ha llegado de fuera y falta decir de quién es.';
comment on column public.conta_cyn_notificacion.notificado is 'NOT1 · A quién va, tal como lo dice quien la manda.';
comment on column public.conta_cyn_notificacion.estado_origen is 'NOT1 · El estado que traía («ACEPTADA» en MsNotifica): solo informa, no abre nada en Sumied.';

alter table public.conta_cyn_ajuste add column if not exists plazo_aviso_dias integer[] not null default array[5, 2, 1];
comment on column public.conta_cyn_ajuste.plazo_aviso_dias is 'NOT1 · Cuántos días antes de que venza una notificación se avisa a quien la lleva. El mismo día y al pasarse se avisa siempre.';

create table if not exists public.conta_cyn_notificacion_aviso (
  notificacion_id  uuid not null references public.conta_cyn_notificacion(id) on delete cascade,
  clave            text not null check (length(clave) <= 60),
  account_id       uuid not null references public.accounts(id) on delete cascade,
  creado_at        timestamptz not null default now(),
  primary key (notificacion_id, clave)
);
comment on table public.conta_cyn_notificacion_aviso is 'NOT1 · Los avisos de plazo ya dados: uno por notificación, fecha y días que quedaban.';
alter table public.conta_cyn_notificacion_aviso enable row level security;
revoke all on public.conta_cyn_notificacion_aviso from anon, authenticated;
grant all on public.conta_cyn_notificacion_aviso to service_role;

-- El estado que se enseña. «por_revisar»: la ha traído MsNotifica, que ya la ha recogido; falta que una persona diga el plazo.
create or replace function public._conta_cyn_estado_ver(p_estado text, p_abrir_hasta timestamptz, p_origen text) returns text
language sql stable set search_path = public as $$
  select case when p_estado = 'sin_abrir' and p_origen = 'msnotifica' then 'por_revisar' else public._conta_cyn_estado(p_estado, p_abrir_hasta) end
$$;

-- ── 2 · Sus documentos ───────────────────────────────────────────────────────────────────────────────────────────────

alter table public.conta_crm_archivo drop constraint if exists conta_crm_archivo_objeto_check;
alter table public.conta_crm_archivo add constraint conta_crm_archivo_objeto_check
  check (objeto in ('tarea', 'conversacion', 'registro', 'chat', 'cliente', 'notificacion'));

create or replace function public._conta_crm_veo(p_objeto text, p_id uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare r record;
begin
  if p_objeto = 'tarea' then return public._conta_crm_tarea_permiso(p_id, false); end if;
  if p_objeto = 'conversacion' then return public._conta_crm_conv_veo(p_id); end if;
  if p_objeto = 'registro' then
    select account_id, responsable_id, equipo into r from public.conta_crm_registro where id = p_id;
    return r.account_id is not null and public._conta_crm_puede(r.account_id, r.responsable_id, r.equipo, false);
  end if;
  if p_objeto = 'chat' then return public._conta_crm_chat_veo(p_id); end if;
  -- FD14 · Los documentos de un cliente: quien es de la cuenta del cliente.
  if p_objeto = 'cliente' then
    select account_id into r from public.party where id = p_id;
    return r.account_id is not null and (auth.uid() is null or public.belongs_to_account(r.account_id));
  end if;
  -- NOT1 · Los de una notificación: quien ve la notificación (la misma regla que su política).
  if p_objeto = 'notificacion' then
    select account_id into r from public.conta_cyn_notificacion where id = p_id;
    return r.account_id is not null and (auth.uid() is null or public.belongs_to_account(r.account_id));
  end if;
  return false;
end $$;

create or replace function public._conta_crm_cuenta_de(p_objeto text, p_id uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select case p_objeto
    when 'tarea' then (select account_id from public.conta_crm_tarea where id = p_id)
    when 'conversacion' then (select account_id from public.conta_crm_canal_conversacion where id = p_id)
    when 'registro' then (select account_id from public.conta_crm_registro where id = p_id)
    when 'chat' then (select account_id from public.conta_crm_chat where id = p_id)
    when 'cliente' then (select account_id from public.party where id = p_id)
    when 'notificacion' then (select account_id from public.conta_cyn_notificacion where id = p_id)
  end
$$;

-- ── 3 · Lo que leen las pantallas ────────────────────────────────────────────────────────────────────────────────────

-- La ficha del cliente: igual que en CRT01, con el estado que se enseña también para lo de MsNotifica.
create or replace function public.conta_cyn_ficha(p_cuenta uuid, p_party uuid) returns jsonb
language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    'certificados', coalesce((select jsonb_agg(to_jsonb(c) || jsonb_build_object('quedan', c.caduca_el - (now() at time zone 'Europe/Madrid')::date)
                                               order by c.baja nulls first, c.caduca_el)
                                from public.conta_cyn_certificado c where c.account_id = p_cuenta and c.party_id = p_party), '[]'),
    'apoderamientos', coalesce((select jsonb_agg(to_jsonb(a) order by a.organismo, a.para)
                                  from public.conta_cyn_apoderamiento a where a.account_id = p_cuenta and a.party_id = p_party), '[]'),
    'servicio', coalesce((select to_jsonb(s) from public._conta_cyn_contratado(p_cuenta) s where s.party_id = p_party),
                         jsonb_build_object('vigilancia', false, 'emision', false)),
    'notificaciones', coalesce((select jsonb_agg(to_jsonb(n) || jsonb_build_object('estado_ver', public._conta_cyn_estado_ver(n.estado, n.abrir_hasta, n.origen))
                                                 order by n.puesta_at desc)
                                  from (select * from public.conta_cyn_notificacion
                                         where account_id = p_cuenta and party_id = p_party order by puesta_at desc limit 20) n), '[]'));
$$;

-- El buzón: todo lo que está pendiente, tenga la fecha que tenga, y lo cerrado de los últimos 90 días. «anteriores» dice cuánto cerrado más
-- hay; con p_todo sale también (regla 7: nada se esconde sin decirlo).
create or replace function public.conta_cyn_buzon(p_cuenta uuid, p_todo boolean default false) returns jsonb
language sql stable security invoker set search_path = public as $$
  with n as (
    select x.*, public._conta_cyn_estado_ver(x.estado, x.abrir_hasta, x.origen) ver,
           (x.estado in ('sin_abrir', 'abierta') or p_todo or x.puesta_at >= now() - interval '90 days') sale
      from public.conta_cyn_notificacion x where x.account_id = p_cuenta)
  select jsonb_build_object(
    'anteriores', (select count(*) from n where not sale),
    'filas', coalesce((select jsonb_agg(jsonb_build_object(
        'id', n.id, 'party_id', n.party_id, 'cliente', p.name, 'nif', p.tax_id, 'notificado', n.notificado, 'organismo', n.organismo, 'via', n.via,
        'tipo', n.tipo, 'asunto', n.asunto, 'detalle', n.detalle, 'referencia', n.referencia, 'puesta_at', n.puesta_at, 'abrir_hasta', n.abrir_hasta,
        'estado', n.ver, 'estado_origen', n.estado_origen, 'abierta_at', n.abierta_at,
        'abierta_por', case when n.abierta_por is not null then public._conta_crm_persona_nombre(n.account_id, n.abierta_por) end,
        'plazo_hasta', n.plazo_hasta, 'contestada_at', n.contestada_at, 'responsable_id', n.responsable_id,
        'responsable', case when n.responsable_id is not null then public._conta_crm_persona_nombre(n.account_id, n.responsable_id) end,
        'tarea_id', n.tarea_id, 'origen', n.origen, 'creado_at', n.creado_at,
        'documentos', (select count(*) from public.conta_crm_archivo a where a.objeto = 'notificacion' and a.objeto_id = n.id and a.borrado_at is null))
        order by n.puesta_at desc, n.id)
      from n left join public.party p on p.id = n.party_id and p.account_id = p_cuenta where n.sale), '[]'))
$$;

-- El plazo que propone la tabla del despacho, contado desde el día en que se abrió. Los hábiles, sin festivos nacionales. Con 0 días la tabla
-- no propone nada (apremio, embargo): el plazo es el que diga el documento.
create or replace function public.conta_cyn_plazo_desde(p_cuenta uuid, p_tipo text, p_desde date) returns jsonb
language sql stable security invoker set search_path = public as $$
  select jsonb_build_object('dias', d.dias, 'habiles', d.habiles,
           'hasta', case when d.dias > 0 then case when d.habiles then public._conta_crm_habiles(p_desde, d.dias) else p_desde + d.dias end end)
    from (select coalesce((x.v ->> 'dias')::int, 0) dias, coalesce((x.v ->> 'habiles')::boolean, true) habiles
            from (select coalesce(a.plazos -> p_tipo, a.plazos -> 'otra', '{"dias": 10, "habiles": true}'::jsonb) v
                    from (select 1) u left join public.conta_cyn_ajuste a on a.account_id = p_cuenta) x) d
$$;

-- ── 4 · Las acciones ─────────────────────────────────────────────────────────────────────────────────────────────────

-- Quién la lleva si nadie lo dice: el de laboral o el fiscal del cliente (FD10) y, si no hay, quien recibe lo que no tiene responsable.
create or replace function public._conta_cyn_responsable(p_cuenta uuid, p_party uuid, p_via text) returns uuid
language plpgsql stable security definer set search_path = public as $$
declare v uuid;
begin
  if auth.uid() is not null and not coalesce(p_cuenta = any (public.current_user_account_ids()::uuid[]), false) then
    raise exception 'Esta cuenta no es tuya.' using errcode = '42501';
  end if;
  if p_party is not null and exists (select 1 from public.party p where p.id = p_party and p.account_id = p_cuenta) then
    select r.user_id into v from public.conta_crm_responsable_de(p_cuenta, p_party, case when p_via = 'seg_social' then 'laboral' else 'fiscal' end) r;
  end if;
  if v is null then
    select a.responsable_id into v from public.conta_cyn_ajuste a where a.account_id = p_cuenta and public._conta_crm_usuario_activo(p_cuenta, a.responsable_id);
  end if;
  return v;
end $$;

create or replace function public._conta_cyn_es_mia(p_notificacion uuid) returns public.conta_cyn_notificacion
language plpgsql security invoker set search_path = public as $$
declare n public.conta_cyn_notificacion;
begin
  if auth.uid() is null then raise exception 'Esto solo lo hace una persona: nada se abre ni se cambia solo.' using errcode = '42501'; end if;
  select * into n from public.conta_cyn_notificacion where id = p_notificacion for update;
  if n.id is null then raise exception 'No existe esa notificación o no es de tu despacho.' using errcode = 'P0002'; end if;
  return n;
end $$;

-- PONER EL PLAZO. Si no estaba abierta, queda abierta por quien lo pone, el día que diga; si ya lo estaba, cambia el plazo y mueve su tarea.
-- Sin plazo: abierta y sin tarea.
create or replace function public.conta_cyn_poner_plazo(p_notificacion uuid, p_plazo_hasta date, p_plazo_origen text, p_abierta_el date default null) returns text
language plpgsql security invoker set search_path = public as $$
declare
  n public.conta_cyn_notificacion := public._conta_cyn_es_mia(p_notificacion);
  v_hoy date := (now() at time zone 'Europe/Madrid')::date; v_abierta date := coalesce(p_abierta_el, (n.abierta_at at time zone 'Europe/Madrid')::date, v_hoy);
  v_margen int := coalesce((select margen_dias from public.conta_cyn_ajuste where account_id = n.account_id), 3);
  v_resp uuid := coalesce(n.responsable_id, auth.uid()); v_tarea uuid := n.tarea_id; v_vence timestamptz; v_cliente text;
begin
  if n.estado not in ('sin_abrir', 'abierta') then raise exception 'Esta notificación está %: recupérala antes de ponerle plazo.', n.estado using errcode = '22023'; end if;
  if n.party_id is null then raise exception 'Di primero de qué cliente es.' using errcode = '22023'; end if;
  if p_plazo_origen not in ('leido', 'tabla', 'persona') then raise exception 'Origen del plazo desconocido: %', p_plazo_origen using errcode = '22023'; end if;
  if v_abierta > v_hoy then raise exception 'El día en que se abrió no puede ser posterior a hoy.' using errcode = '22023'; end if;
  if p_plazo_hasta < v_abierta then raise exception 'El plazo no puede acabar antes del día en que se abrió.' using errcode = '22023'; end if;

  update public.conta_cyn_notificacion
     set estado = 'abierta', plazo_hasta = p_plazo_hasta, plazo_origen = case when p_plazo_hasta is not null then p_plazo_origen end, responsable_id = v_resp,
         abierta_at = case when v_abierta = (abierta_at at time zone 'Europe/Madrid')::date then abierta_at
                           when v_abierta = v_hoy then now() else (v_abierta + time '12:00') at time zone 'Europe/Madrid' end,
         abierta_por = coalesce(abierta_por, auth.uid())
   where id = n.id;

  if p_plazo_hasta is null then
    if v_tarea is not null then update public.conta_crm_tarea set estado = 'cancelada' where id = v_tarea and hecha_at is null and archivado_at is null; end if;
    update public.conta_cyn_notificacion set tarea_id = null where id = n.id;
    return 'Abierta y sin plazo para contestar: no lleva tarea.';
  end if;
  v_vence := ((greatest(p_plazo_hasta - v_margen, v_hoy))::timestamp + time '18:00') at time zone 'Europe/Madrid';
  update public.conta_crm_tarea set vence_at = v_vence, vencida_avisada_at = null where id = v_tarea and hecha_at is null and archivado_at is null;
  if not found then
    select name into v_cliente from public.party where id = n.party_id;
    v_tarea := public.conta_crm_tarea_crear(n.account_id, jsonb_build_object(
      'titulo', left('Contestar · ' || n.asunto || coalesce(' · ' || v_cliente, ''), 200),
      'detalle', 'Notificación de ' || n.organismo || '. El documento y el plazo están en Notificaciones: hay que contestar antes del '
                 || to_char(p_plazo_hasta, 'DD/MM/YYYY') || '.',
      'vence_at', v_vence, 'responsable_id', v_resp, 'prioridad', 3, 'etiquetas', jsonb_build_array('notificación')));
    update public.conta_crm_tarea set party_id = n.party_id where id = v_tarea;
    update public.conta_cyn_notificacion set tarea_id = v_tarea where id = n.id;
  end if;
  return 'Plazo para contestar: hasta el ' || to_char(p_plazo_hasta, 'DD/MM/YYYY') || '. La tarea es de '
         || coalesce(public._conta_crm_persona_nombre(n.account_id, v_resp), 'quien la lleva') || ' y vence el ' || to_char(v_vence at time zone 'Europe/Madrid', 'DD/MM/YYYY') || '.';
end $$;

-- APUNTAR una a mano. p_datos: party_id, organismo, via, tipo, asunto, detalle, referencia, puesta_el, responsable_id; y si ya está abierta,
-- abierta_el y plazo_hasta (puede ir vacío: no hay que contestar). Devuelve {id, texto}.
create or replace function public.conta_cyn_apuntar(p_cuenta uuid, p_datos jsonb) returns jsonb
language plpgsql security invoker set search_path = public as $$
declare
  v_id uuid; v_party uuid := nullif(p_datos ->> 'party_id', '')::uuid; v_via text := coalesce(nullif(p_datos ->> 'via', ''), 'dehu');
  v_puesta date := coalesce(nullif(p_datos ->> 'puesta_el', '')::date, (now() at time zone 'Europe/Madrid')::date);
  v_abierta date := nullif(p_datos ->> 'abierta_el', '')::date; v_resp uuid := nullif(p_datos ->> 'responsable_id', '')::uuid; v_texto text; v_cliente text;
begin
  if auth.uid() is null then raise exception 'Una notificación a mano la apunta una persona.' using errcode = '42501'; end if;
  select name into v_cliente from public.party where id = v_party and account_id = p_cuenta;
  if v_cliente is null then raise exception 'Elige un cliente de tu despacho.' using errcode = '22023'; end if;
  if v_puesta > (now() at time zone 'Europe/Madrid')::date then raise exception 'La fecha de puesta a disposición no puede ser posterior a hoy.' using errcode = '22023'; end if;
  if v_abierta < v_puesta then raise exception 'No se pudo abrir antes de estar a disposición.' using errcode = '22023'; end if;
  if v_resp is not null and not public._conta_crm_usuario_activo(p_cuenta, v_resp) then raise exception 'Esa persona no está activa en la cuenta.' using errcode = '22023'; end if;
  v_resp := coalesce(v_resp, public._conta_cyn_responsable(p_cuenta, v_party, v_via), auth.uid());
  insert into public.conta_cyn_notificacion (account_id, party_id, organismo, via, tipo, asunto, detalle, referencia, puesta_at, abrir_hasta, responsable_id, creado_por)
  values (p_cuenta, v_party, btrim(p_datos ->> 'organismo'), v_via, coalesce(nullif(p_datos ->> 'tipo', ''), 'otra'), btrim(p_datos ->> 'asunto'),
          nullif(btrim(p_datos ->> 'detalle'), ''), nullif(btrim(p_datos ->> 'referencia'), ''), v_puesta::timestamp at time zone 'Europe/Madrid',
          -- Diez días naturales desde el siguiente a la puesta a disposición: vale hasta el final del décimo (art. 43 de la Ley 39/2015).
          (v_puesta + 10 + time '23:59') at time zone 'Europe/Madrid', v_resp, auth.uid())
  returning id into v_id;
  if v_abierta is not null then
    v_texto := public.conta_cyn_poner_plazo(v_id, nullif(p_datos ->> 'plazo_hasta', '')::date, 'persona', v_abierta);
  else
    v_texto := 'Sin abrir: se puede abrir hasta el ' || to_char(v_puesta + 10, 'DD/MM/YYYY') || '. La lleva ' || public._conta_crm_persona_nombre(p_cuenta, v_resp) || ', que recibirá el aviso antes.';
  end if;
  return jsonb_build_object('id', v_id, 'texto', 'Apuntada en ' || v_cliente || '. ' || v_texto);
end $$;

-- DE QUIÉN ES y QUIÉN LA LLEVA. Lo que venga nulo no cambia. Al decir el cliente de una que no lo tenía, pasa a quien lleva a ese cliente.
create or replace function public.conta_cyn_asignar(p_notificacion uuid, p_party uuid default null, p_responsable uuid default null) returns text
language plpgsql security invoker set search_path = public as $$
declare n public.conta_cyn_notificacion := public._conta_cyn_es_mia(p_notificacion); v_cliente text; v_resp uuid := coalesce(p_responsable, n.responsable_id);
begin
  if p_party is not null then
    select name into v_cliente from public.party where id = p_party and account_id = n.account_id;
    if v_cliente is null then raise exception 'Ese cliente no es de tu despacho.' using errcode = '22023'; end if;
    if p_responsable is null and p_party is distinct from n.party_id then
      v_resp := coalesce(public._conta_cyn_responsable(n.account_id, p_party, n.via), v_resp);
    end if;
  end if;
  if p_responsable is not null and not public._conta_crm_usuario_activo(n.account_id, p_responsable) then
    raise exception 'Esa persona no está activa en la cuenta.' using errcode = '22023';
  end if;
  update public.conta_cyn_notificacion set party_id = coalesce(p_party, party_id), responsable_id = v_resp where id = n.id;
  if n.tarea_id is not null then
    update public.conta_crm_tarea set party_id = coalesce(p_party, party_id), responsable_id = v_resp where id = n.tarea_id and hecha_at is null and archivado_at is null;
  end if;
  return concat_ws(' ', case when v_cliente is not null then 'Es de ' || v_cliente || '.' end,
                   'La lleva ' || case when v_resp is null then 'nadie todavía' else public._conta_crm_persona_nombre(n.account_id, v_resp) end || '.');
end $$;

-- ARCHIVAR (no hay que contestarla, o se apuntó por error) y RECUPERAR (también una marcada contestada por error).
create or replace function public.conta_cyn_archivar(p_notificacion uuid, p_archivar boolean default true) returns text
language plpgsql security invoker set search_path = public as $$
declare n public.conta_cyn_notificacion := public._conta_cyn_es_mia(p_notificacion);
begin
  if p_archivar then
    if n.estado = 'archivada' then return 'Ya estaba archivada.'; end if;
    update public.conta_cyn_notificacion set estado = 'archivada' where id = n.id;
    if n.tarea_id is not null then update public.conta_crm_tarea set estado = 'cancelada' where id = n.tarea_id and hecha_at is null and archivado_at is null; end if;
    return 'Archivada: ya no avisa. Se puede recuperar.';
  end if;
  if n.estado not in ('archivada', 'contestada') then return 'No hacía falta: está pendiente.'; end if;
  update public.conta_cyn_notificacion set estado = case when abierta_at is null then 'sin_abrir' else 'abierta' end, contestada_at = null, contestada_por = null, tarea_id = null
   where id = n.id;
  if n.abierta_at is not null and n.plazo_hasta is not null then
    return 'Recuperada. ' || public.conta_cyn_poner_plazo(n.id, n.plazo_hasta, coalesce(n.plazo_origen, 'persona'));
  end if;
  return 'Recuperada: vuelve a estar pendiente.';
end $$;

-- ── 5 · Los avisos antes de vencer ───────────────────────────────────────────────────────────────────────────────────

-- Una persona ausente la cubre su suplente, como en los demás avisos del CRM.
create or replace function public._conta_cyn_avisar_a(p_cuenta uuid, p_user uuid, p_notificacion uuid, p_texto text, p_correo text) returns void
language plpgsql security definer set search_path = public as $$
declare u uuid; v_sup uuid := public._conta_crm_suplente_de(p_cuenta, p_user); v_url text := '/conta/despacho/notificaciones?n=' || p_notificacion;
begin
  foreach u in array array_remove(array[p_user, v_sup], null) loop
    insert into public.conta_crm_aviso (account_id, user_id, texto, url)
    values (p_cuenta, u, left(case when u = p_user then '' else 'Cubres a ' || public._conta_crm_persona_nombre(p_cuenta, p_user) || ': ' end || p_texto, 1000), v_url);
    -- El correo es interno y no nombra al cliente.
    if p_correo is not null then
      perform public._conta_crm_correo_poner(p_cuenta, u, 'vencida', 'Sumied · Una notificación oficial está a punto de vencer',
        p_correo || E'\n\nÁbrela en Sumied: https://app.sumied.com' || v_url || E'\n\nEste correo es interno.',
        'cyn-' || p_notificacion || '-' || u || '-' || (now() at time zone 'Europe/Madrid')::date);
    end if;
  end loop;
end $$;

create or replace function public.conta_cyn_avisar_plazos() returns integer
language plpgsql security definer set search_path = public as $$
declare n record; u uuid; v_a uuid[]; v_hoy date := (now() at time zone 'Europe/Madrid')::date; v_quedan int; v_umbral int; v_clave text; v_que text; v_cuando text; v_n int := 0;
begin
  if auth.uid() is not null then raise exception 'Los avisos de plazo los da el servidor.' using errcode = '42501'; end if;
  for n in
    select x.*, p.name cliente, coalesce(a.plazo_aviso_dias, '{5,2,1}') dias, coalesce(a.correo_un_dia, true) correo, a.responsable_id reserva,
           public._conta_cyn_estado_ver(x.estado, 'infinity', x.origen) ver,
           case when x.estado = 'abierta' then x.plazo_hasta else (x.abrir_hasta at time zone 'Europe/Madrid')::date end fecha
      from public.conta_cyn_notificacion x
      left join public.conta_cyn_ajuste a on a.account_id = x.account_id
      left join public.party p on p.id = x.party_id
     where x.estado in ('sin_abrir', 'abierta')
  loop
    begin
      v_que := n.organismo || ' · ' || n.asunto || ' · ' || coalesce(n.cliente, n.notificado, 'cliente por identificar');
      if n.ver = 'por_revisar' then
        -- Ya recogida y sin plazo puesto: puede estar corriendo. Cada día hábil, hasta que alguien lo ponga.
        continue when extract(isodow from v_hoy) > 5;
        v_quedan := null; v_clave := 'revisar:' || v_hoy; v_cuando := 'Pon el plazo: ya está recogida y puede estar corriendo. ';
      else
        continue when n.fecha is null;
        v_quedan := n.fecha - v_hoy;
        select min(d) into v_umbral from unnest(n.dias || 0) d where v_quedan >= 0 and v_quedan <= d;
        continue when v_quedan >= 0 and v_umbral is null;
        v_clave := n.ver || ':' || n.fecha || ':' || coalesce(v_umbral::text, 'pasado');
        v_cuando := case when v_quedan < 0 and n.ver = 'abierta' then 'Venció el plazo para contestar (' || to_char(n.fecha, 'DD/MM') || '). '
                         when v_quedan < 0 then 'Pasó el plazo para abrirla (' || to_char(n.fecha, 'DD/MM') || '): se da por notificada. '
                         else case when v_quedan = 0 then 'Hoy acaba' when v_quedan = 1 then 'Mañana acaba' else 'Quedan ' || v_quedan || ' días de' end
                              || case when v_quedan > 1 then 'l plazo para ' else ' el plazo para ' end
                              || case when n.ver = 'abierta' then 'contestar' else 'abrirla' end || '. ' end;
      end if;
      insert into public.conta_cyn_notificacion_aviso (notificacion_id, clave, account_id) values (n.id, v_clave, n.account_id) on conflict do nothing;
      continue when not found;
      v_a := case when public._conta_crm_usuario_activo(n.account_id, n.responsable_id) then array[n.responsable_id]
                  when public._conta_crm_usuario_activo(n.account_id, n.reserva) then array[n.reserva]
                  else (select array_agg(p.user_id) from public.user_profiles p where p.account_id = n.account_id and p.role = 'admin' and p.active and p.suspended_at is null) end;
      foreach u in array coalesce(v_a, '{}') loop
        perform public._conta_cyn_avisar_a(n.account_id, u, n.id, v_cuando || v_que,
          case when n.correo and v_quedan between 0 and 1 then case v_quedan when 0 then 'Hoy' else 'Mañana' end || ' acaba el plazo de una notificación de ' || n.organismo || '.' end);
        v_n := v_n + 1;
      end loop;
    exception when others then
      -- Una que falle no deja sin aviso a las demás.
      raise warning 'NOT1 · aviso de plazo de %: %', n.id, sqlerrm;
    end;
  end loop;
  return v_n;
end $$;

do $$ begin
  if to_regclass('cron.job') is not null and exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-cyn-plazos') then perform cron.unschedule('conta-cyn-plazos'); end if;
    -- 06:30 UTC: 07:30 en Madrid en invierno y 08:30 en verano.
    perform cron.schedule('conta-cyn-plazos', '30 6 * * *', $cron$select public.conta_cyn_avisar_plazos()$cron$);
  end if;
end $$;

-- ── 6 · «Te ha puesto de responsable de la notificación…» abre el buzón (AVI1, una línea) ────────────────────────────

create or replace function public._conta_crm_alta_apuntar() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_yo uuid := auth.uid(); v_user uuid; v_clase text; v_orden smallint := 1; v_objeto text; v_id uuid; v_reg uuid; v_url text; v_txt text; v_mail text; r record;
begin
  if coalesce(current_setting('conta_crm.sin_avisos', true), '') = '1' or coalesce(current_setting('conta_crm.origen', true), '') = 'copia_bitrix' then return null; end if;
  begin
    case tg_table_name
    when 'conta_crm_tarea' then
      if new.responsable_id is null or new.hecha_at is not null or new.archivado_at is not null then return null; end if;
      if tg_op = 'UPDATE' and new.responsable_id is not distinct from old.responsable_id then return null; end if;
      v_user := new.responsable_id; v_clase := 'tarea'; v_objeto := 'tarea'; v_id := new.id; v_reg := new.registro_id;
      v_txt := 'de responsable de la tarea «' || new.titulo || '»'; v_mail := v_txt;
    when 'conta_crm_tarea_persona' then
      if tg_op = 'UPDATE' and new.papel is not distinct from old.papel and new.user_id is not distinct from old.user_id then return null; end if;
      select t.titulo, t.registro_id into r from public.conta_crm_tarea t where t.id = new.tarea_id and t.hecha_at is null and t.archivado_at is null;
      if not found then return null; end if;
      v_user := new.user_id; v_clase := 'tarea'; v_objeto := 'tarea'; v_id := new.tarea_id; v_reg := r.registro_id;
      v_orden := case new.papel when 'colaborador' then 3 else 4 end;
      v_txt := 'de ' || new.papel || ' en la tarea «' || r.titulo || '»'; v_mail := v_txt;
    when 'conta_crm_tarea_punto' then
      if new.responsable_id is null or new.hecho_at is not null then return null; end if;
      if tg_op = 'UPDATE' and new.responsable_id is not distinct from old.responsable_id then return null; end if;
      select t.titulo, t.registro_id into r from public.conta_crm_tarea t where t.id = new.tarea_id and t.hecha_at is null and t.archivado_at is null;
      if not found then return null; end if;
      v_user := new.responsable_id; v_clase := 'tarea'; v_objeto := 'tarea'; v_id := new.tarea_id; v_reg := r.registro_id; v_orden := 2;
      v_txt := 'en el paso «' || left(new.texto, 200) || '» de la tarea «' || r.titulo || '»'; v_mail := v_txt;
    when 'conta_crm_registro' then
      if new.responsable_id is null or new.archivado_at is not null then return null; end if;
      if tg_op = 'UPDATE' and new.responsable_id is not distinct from old.responsable_id then return null; end if;
      if tg_op = 'INSERT' and (new.externo_crm is not null or coalesce(new.origen, '') in ('importacion', 'copia_bitrix', 'bitrix', 'cobros')) then return null; end if;
      select e.nombre into r from public.conta_crm_embudo e where e.id = new.embudo_id;
      v_user := new.responsable_id; v_clase := 'ficha'; v_objeto := 'registro'; v_id := new.id; v_reg := new.id; v_url := '/conta/crm?ficha=' || new.id;
      v_txt := 'de responsable de «' || new.titulo || '»' || coalesce(' (' || r.nombre || ')', '');
      v_mail := 'de responsable de una ficha' || coalesce(' de «' || r.nombre || '»', '');
    when 'conta_crm_cliente_responsable' then
      if new.estado <> 'vigente' or new.user_id is null then return null; end if;
      if tg_op = 'UPDATE' and old.estado = 'vigente' and new.user_id is not distinct from old.user_id then return null; end if;
      select p.name into r from public.party p where p.id = new.party_id and p.account_id = new.account_id;
      v_user := new.user_id; v_clase := 'cliente'; v_id := new.party_id; v_url := '/conta/crm/clientes/' || new.party_id;
      v_mail := 'de responsable de un cliente' || case when new.area = 'general' then '' else ' (' || new.area || ')' end;
      v_txt := 'de responsable del cliente «' || coalesce(r.name, 'sin nombre') || '»' || case when new.area = 'general' then '' else ' (' || new.area || ')' end;
    when 'conta_crm_canal_conversacion' then
      -- Solo cuando la pasa una persona: lo que reparte la cola ya lo avisa la cola.
      if v_yo is null or new.responsable is null or new.estado = 'cerrada' then return null; end if;
      if tg_op = 'UPDATE' and new.responsable is not distinct from old.responsable then return null; end if;
      v_user := new.responsable; v_clase := 'conversacion'; v_objeto := 'conversacion'; v_id := new.id; v_reg := new.registro_id;
      v_url := '/conta/crm?conversacion=' || new.id;
      v_txt := 'de responsable de la conversación con ' || coalesce(nullif(btrim(new.nombre), ''), new.contacto); v_mail := 'de responsable de una conversación de la bandeja';
    when 'conta_crm_chat_miembro' then
      select c.tipo, public._conta_crm_chat_nombre(c.id) nombre into r from public.conta_crm_chat c where c.id = new.chat_id and c.archivado_at is null;
      if not found or r.tipo = 'directo' then return null; end if;
      v_user := new.user_id; v_clase := 'chat'; v_objeto := 'chat'; v_id := new.chat_id; v_url := '/conta/crm/chat?chat=' || new.chat_id;
      v_txt := 'en el chat «' || coalesce(r.nombre, 'de grupo') || '»'; v_mail := v_txt;
    when 'conta_crm_canal_cola_persona' then
      select c.nombre into r from public.conta_crm_canal_cola c where c.id = new.cola_id;
      v_user := new.user_id; v_clase := 'cola'; v_id := new.cola_id; v_url := '/conta/crm'; v_orden := 2;
      v_txt := 'en la cola «' || coalesce(r.nombre, 'de la bandeja') || '»'; v_mail := v_txt;
    when 'conta_crm_canal_cola' then
      if new.encargado is null or (tg_op = 'UPDATE' and new.encargado is not distinct from old.encargado) then return null; end if;
      v_user := new.encargado; v_clase := 'cola'; v_id := new.id; v_url := '/conta/crm';
      v_txt := 'de encargado de la cola «' || new.nombre || '»'; v_mail := v_txt;
    when 'conta_despacho_empresa' then
      if new.responsable_id is null or (tg_op = 'UPDATE' and new.responsable_id is not distinct from old.responsable_id) then return null; end if;
      select coalesce(nullif(c.trade_name, ''), c.legal_name) nombre into r from public.company c where c.id = new.company_id;
      if r.nombre is null then select p.name nombre into r from public.party p where p.id = new.party_id and p.account_id = new.account_id; end if;
      v_user := new.responsable_id; v_clase := 'empresa'; v_id := new.id; v_url := '/conta';
      v_txt := 'de responsable de la empresa «' || coalesce(r.nombre, new.codigo, 'sin nombre') || '»'; v_mail := 'de responsable de una empresa del despacho';
    when 'conta_cyn_notificacion' then
      if new.responsable_id is null or new.contestada_at is not null or (tg_op = 'UPDATE' and new.responsable_id is not distinct from old.responsable_id) then return null; end if;
      v_user := new.responsable_id; v_clase := 'notificacion'; v_id := new.id; v_url := '/conta/despacho/notificaciones?n=' || new.id;
      v_txt := 'de responsable de la notificación de ' || new.organismo || ' «' || new.asunto || '»'; v_mail := 'de responsable de una notificación de ' || new.organismo;
    when 'conta_cobro_aprobador' then
      select coalesce(nullif(c.trade_name, ''), c.legal_name) nombre into r from public.company c where c.id = new.company_id;
      v_user := new.user_id; v_clase := 'aprobacion'; v_id := new.company_id; v_url := '/conta/ventas/clientes-y-cuotas/cuotas-del-mes';
      v_txt := 'para aprobar las cuotas de «' || coalesce(r.nombre, 'la empresa') || '»'; v_mail := v_txt;
    else return null;
    end case;
    if v_user is not distinct from v_yo or not public._conta_crm_usuario_activo(new.account_id, v_user) then return null; end if;
    insert into public.conta_crm_alta_pendiente (account_id, user_id, por, clase, orden, objeto, objeto_id, registro_id, url, texto, texto_correo)
    values (new.account_id, v_user, v_yo, v_clase, v_orden, v_objeto, v_id, v_reg, coalesce(v_url, '/conta/crm/tareas?tarea=' || v_id), v_txt, v_mail);
  exception when others then
    raise log 'AVI1 · no se ha podido apuntar el alta en %: %', tg_table_name, sqlerrm;
  end;
  return null;
end $$;

-- ── 7 · Permisos ─────────────────────────────────────────────────────────────────────────────────────────────────────

revoke all on function public._conta_cyn_estado_ver(text, timestamptz, text), public.conta_cyn_buzon(uuid, boolean), public.conta_cyn_plazo_desde(uuid, text, date),
  public._conta_cyn_responsable(uuid, uuid, text), public._conta_cyn_es_mia(uuid), public.conta_cyn_poner_plazo(uuid, date, text, date), public.conta_cyn_apuntar(uuid, jsonb),
  public.conta_cyn_asignar(uuid, uuid, uuid), public.conta_cyn_archivar(uuid, boolean) from public, anon;
grant execute on function public._conta_cyn_estado_ver(text, timestamptz, text), public.conta_cyn_buzon(uuid, boolean), public.conta_cyn_plazo_desde(uuid, text, date),
  public._conta_cyn_responsable(uuid, uuid, text), public._conta_cyn_es_mia(uuid), public.conta_cyn_poner_plazo(uuid, date, text, date), public.conta_cyn_apuntar(uuid, jsonb),
  public.conta_cyn_asignar(uuid, uuid, uuid), public.conta_cyn_archivar(uuid, boolean) to authenticated, service_role;
revoke all on function public._conta_cyn_avisar_a(uuid, uuid, uuid, text, text), public.conta_cyn_avisar_plazos() from public, anon, authenticated;
grant execute on function public._conta_cyn_avisar_a(uuid, uuid, uuid, text, text), public.conta_cyn_avisar_plazos() to service_role;

do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
