-- supabase/migrations/20261217T2230_crmrep_reparto_responsables.sql
--
-- CRMREP · PR A · Por qué todas las tareas salen «Sin responsable» y cómo se arregla (17/12, Julio en Tareas: «Sin
-- asignar 87»). El diagnóstico: el equipo de Bitrix24 casi no existe como usuarios de Sumied y el emparejamiento es solo
-- por correo, así que conta_crm_bitrix_usuario.user_id queda nulo; con él, conta_crm_registro.responsable_id, las
-- propuestas de FD10 (sin usuario) y, al final, la tarea. Bitrix24 es SOLO LECTURA: aquí solo se lee su copia.
--
-- SOLO AÑADE (funciones nuevas; se puede pasar dos veces). Lo que cambia en caliente va aparte, en la 2235
-- (20261217T2235_crmrep_reparto_en_caliente.sql), para que staging reciba de verdad esta desde la rama y la e2e la vea.
-- AÑADE:
--   · _conta_crm_responsable_tarea(cuenta, cliente, área, conversación): EL respaldo del reparto de una tarea. Vigente del
--     área → vigente general → fichas del CRM si todas dicen el mismo (las tres, conta_crm_responsable_de de FD10) →
--     la persona asignada a la conversación en la Bandeja → nadie.
--   · Las funciones de dos disparadores de conta_crm_tarea (los pone la 2235), solo para las automáticas (origen = 'automatica', TAUTO):
--       antes de crearla: sin responsable, toma el de la conversación (el último paso del respaldo); y si su plazo AEAT ya
--         pasó, lo dice en el detalle («El plazo del 390 de 2025 venció el 30/01/2026»), en vez de callarlo;
--       después: una tarea por hilo. Si su conversación tiene abierta una «Contestar a…» (conversación.aviso_tarea_id), la
--         automática la absorbe: hereda su responsable si no tenía, la «Contestar a…» queda CANCELADA (no hecha: no es
--         trabajo hecho) con la nota «Unida a «…»», y la conversación suelta su aviso (sigue avisada: no se repite).
--   · conta_crm_reparto_diagnostico(cuenta): SOLO LEE. Por tipo de ficha de Bitrix24: vivas, con responsable,
--     responsables distintos y cuántos casan con un usuario de Sumied; los usuarios de Bitrix24 que no casan (nombre,
--     fichas por tipo); las propuestas de FD10 pendientes; las tareas abiertas sin responsable por origen; las tareas
--     dobles del mismo hilo; y la copia (encendida, última pasada). Para quien cambia los ajustes del CRM.
--   · conta_crm_reparto_recalcular(cuenta): rehace el emparejamiento (la unión a mano de Equipo primero, luego el correo),
--     el responsable de las fichas copiadas y las propuestas de FD10. Lo copiado no se rehacía solo al crear un usuario.
--   · conta_crm_reparto_aceptar_todas(cuenta): acepta las propuestas con usuario activo (nunca pisa una vigente) y
--     reasigna las tareas abiertas sin responsable con el respaldo. Devuelve los recuentos para la pantalla (regla 8).
--   · conta_crm_reparto_unir_hilos(cuenta): el barrido de las tareas dobles que ya hay, con el mismo criterio.
-- Todo con account_id (regla 9); las funciones security definer comprueban cuenta y permiso. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261217T2230_crmrep_reparto_responsables.down.sql (después de la de la 2235)


-- ── 1 · El respaldo del reparto ──────────────────────────────────────────────────────────────────────────────────
create or replace function public._conta_crm_responsable_tarea(p_cuenta uuid, p_party uuid, p_area text, p_conversacion uuid)
returns table (user_id uuid, fuente text)
language plpgsql stable security definer set search_path = public as $$
declare v_u uuid; v_f text;
begin
  if p_party is not null and exists (select 1 from public.party pa where pa.id = p_party and pa.account_id = p_cuenta) then
    select d.user_id, d.fuente into v_u, v_f from public.conta_crm_responsable_de(p_cuenta, p_party, coalesce(p_area, 'general')) d;
    if v_u is not null then user_id := v_u; fuente := v_f; return next; return; end if;
  end if;
  if p_conversacion is not null then
    select c.responsable into v_u from public.conta_crm_canal_conversacion c where c.id = p_conversacion and c.account_id = p_cuenta;
    if v_u is not null and public._conta_crm_usuario_activo(p_cuenta, v_u) then
      user_id := v_u; fuente := 'conversacion'; return next; return;
    end if;
  end if;
  user_id := null; fuente := 'nadie'; return next;
end $$;
comment on function public._conta_crm_responsable_tarea(uuid, uuid, text, uuid) is
  'CRMREP · A quién va una tarea: vigente del área → general → fichas del CRM (conta_crm_responsable_de) → la persona de la conversación en la Bandeja → nadie.';


-- ── 2 · Las automáticas: respaldo, plazo pasado y una tarea por hilo ───────────────────────────────────────────────
create or replace function public._conta_crm_tarea_auto_antes() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_m text[]; v_pl record; v_hoy date := (now() at time zone 'Europe/Madrid')::date; v_u uuid;
begin
  if new.origen is distinct from 'automatica' then return new; end if;
  -- El último paso del respaldo: la persona de la conversación (TAUTO ya miró el área, el general y las fichas).
  if new.responsable_id is null and new.conversacion_id is not null then
    select r.user_id into v_u from public._conta_crm_responsable_tarea(new.account_id, null, null, new.conversacion_id) r;
    if v_u is not null then
      new.responsable_id := v_u;
      -- TAUTO escribió «Sin responsable: …»: ya no es verdad.
      new.detalle := concat_ws(E'\n\n', nullif(btrim(regexp_replace(coalesce(new.detalle, ''), E'\n*Sin responsable: [^\n]*', '', 'g')), ''),
                               'Asignada a quien lleva la conversación en la Bandeja.');
    end if;
  end if;
  -- El plazo AEAT ya pasado se dice (TAUTO la deja vencer hoy sin decirlo). La clave termina en modelo-ejercicio-periodo.
  v_m := regexp_match(coalesce(new.auto_clave, ''), ':([0-9]{3})-(20[0-9]{2})-([0-9]{2}|[1-4]T|0A)$');
  if v_m is not null then
    begin
      select * into v_pl from public.conta_crm_plazo(v_m[1],
        case when v_m[3] = '0A' then 'annual' when v_m[3] ~ 'T$' then 'quarterly' else 'monthly' end, v_m[2]::int, v_m[3]);
      if v_pl.presentacion is not null and v_pl.presentacion < v_hoy then
        new.detalle := concat_ws(E'\n\n', new.detalle,
          'El plazo del ' || v_m[1] || ' de ' || v_m[2] || ' venció el ' || to_char(v_pl.presentacion, 'DD/MM/YYYY') || '.');
      end if;
    exception when others then null;  -- sin regla de plazo: lo que ya dijo TAUTO basta.
    end;
  end if;
  return new;
end $$;

-- Una tarea por hilo: la automática absorbe la «Contestar a…» abierta de su conversación. Devuelve si absorbió.
create or replace function public._conta_crm_tarea_absorber(p_cuenta uuid, p_auto uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare a record; c record;
begin
  select t.id, t.titulo, t.responsable_id, t.conversacion_id into a from public.conta_crm_tarea t
   where t.id = p_auto and t.account_id = p_cuenta and t.origen = 'automatica' and t.hecha_at is null and t.archivado_at is null;
  if a.id is null or a.conversacion_id is null then return false; end if;
  select t.id, t.responsable_id into c
    from public.conta_crm_canal_conversacion cv join public.conta_crm_tarea t on t.id = cv.aviso_tarea_id and t.account_id = cv.account_id
   where cv.id = a.conversacion_id and cv.account_id = p_cuenta and t.id <> a.id
     and t.hecha_at is null and t.archivado_at is null and t.origen is distinct from 'automatica'
   for update of cv;
  if c.id is null then return false; end if;
  if a.responsable_id is null and c.responsable_id is not null then
    update public.conta_crm_tarea set responsable_id = c.responsable_id where id = a.id and account_id = p_cuenta;
  end if;
  update public.conta_crm_tarea
     set archivado_at = now(), detalle = concat_ws(E'\n\n', detalle, 'Unida a «' || a.titulo || '».')
   where id = c.id and account_id = p_cuenta;
  -- Sigue avisada (avisada_at no se toca): no se vuelve a crear la «Contestar a…» de esta racha.
  update public.conta_crm_canal_conversacion set aviso_tarea_id = null where id = a.conversacion_id and account_id = p_cuenta;
  return true;
end $$;

create or replace function public._conta_crm_tarea_auto_despues() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.origen = 'automatica' and new.conversacion_id is not null then
    perform public._conta_crm_tarea_absorber(new.account_id, new.id);
  end if;
  return null;
end $$;



-- ── 3 · El emparejamiento con Bitrix24: la unión a mano manda (la usan recalcular y, en la 2235, la copia) ──────────────────────────────
-- El usuario de Sumied de un usuario de Bitrix24, para una cuenta: la unión a mano de Equipo (si sigue activo) y, si no,
-- el único usuario de la cuenta con ese correo.
create or replace function public._conta_crm_bitrix_usuario_de(p_cuenta uuid, p_bitrix text, p_correo text) returns uuid
language sql stable security definer set search_path = public, auth as $$
  select coalesce(
    (select p.user_id from public.conta_crm_persona p
      where p.account_id = p_cuenta and p.bitrix_id = p_bitrix and p.user_id is not null and p.baja_at is null
        and public._conta_crm_usuario_activo(p_cuenta, p.user_id)
      order by p.creado_at limit 1),
    (select min(pr.user_id::text)::uuid from public.user_profiles pr join auth.users u on u.id = pr.user_id
      where pr.account_id = p_cuenta and lower(u.email) = lower(nullif(btrim(p_correo), ''))
     having count(distinct pr.user_id) = 1))
$$;

-- ── 4 · Recalcular: emparejamiento, fichas copiadas y propuestas ─────────────────────────────────────────────────
create or replace function public.conta_crm_reparto_recalcular(p_cuenta uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_usu integer; v_fichas integer; v_prop jsonb; v_origen text;
begin
  if not public._conta_crm_admin_de(p_cuenta) then
    raise exception 'Solo quien cambia los ajustes del CRM recalcula los responsables.' using errcode = '42501';
  end if;
  with nuevo as (
    select u.bitrix_id, public._conta_crm_bitrix_usuario_de(p_cuenta, u.bitrix_id, u.correo) as user_id
      from public.conta_crm_bitrix_usuario u where u.account_id = p_cuenta
  )
  update public.conta_crm_bitrix_usuario u set user_id = n.user_id
    from nuevo n where u.account_id = p_cuenta and u.bitrix_id = n.bitrix_id and u.user_id is distinct from n.user_id;
  get diagnostics v_usu = row_count;
  -- Las fichas copiadas: solo se pone el que ahora casa (nunca se quita uno puesto a mano en Sumied a una ficha sin casar).
  -- Es lo que haría la copia en su próxima pasada: se escribe con su mismo origen (el candado de lo externo la deja pasar).
  v_origen := current_setting('conta_crm.origen', true);
  perform set_config('conta_crm.origen', 'copia_bitrix', true);
  update public.conta_crm_registro r set responsable_id = u.user_id
    from public.conta_crm_bitrix_crudo c
    join public.conta_crm_bitrix_usuario u on u.account_id = c.account_id and u.bitrix_id = c.n ->> 'responsable'
   where r.account_id = p_cuenta and c.account_id = p_cuenta and r.externo_crm = 'bitrix24'
     and r.externo_id = c.tipo || ':' || c.bitrix_id and c.borrado_bitrix_at is null
     and u.user_id is not null and r.responsable_id is distinct from u.user_id;
  get diagnostics v_fichas = row_count;
  perform set_config('conta_crm.origen', coalesce(v_origen, ''), true);
  v_prop := public.conta_crm_cliente_responsable_proponer(p_cuenta);
  return jsonb_build_object('usuarios', v_usu, 'fichas', v_fichas, 'propuestas', coalesce((v_prop ->> 'propuestas')::int, 0),
    'propuestas_sin_usuario', coalesce((v_prop ->> 'sin_usuario')::int, 0),
    'frase', 'Recalculado. ' || v_usu || case when v_usu = 1 then ' usuario de Bitrix24 emparejado de nuevo, ' else ' usuarios de Bitrix24 emparejados de nuevo, ' end
      || v_fichas || case when v_fichas = 1 then ' ficha con responsable nuevo y ' else ' fichas con responsable nuevo y ' end
      || coalesce((v_prop ->> 'propuestas')::int, 0) || ' propuestas (' || coalesce((v_prop ->> 'sin_usuario')::int, 0) || ' sin usuario en Sumied).');
end $$;


-- ── 5 · Aceptar todas las propuestas y reasignar las tareas abiertas sin responsable ─────────────────────────────────
create or replace function public._conta_crm_reparto_reasignar(p_cuenta uuid) returns table (tareas integer, personas integer, quedan integer)
language plpgsql security definer set search_path = public as $$
declare t record; v_u uuid; v_n integer := 0; v_quien uuid[] := '{}';
begin
  for t in
    select x.id, coalesce(x.party_id, g.party_id) party, x.conversacion_id
      from public.conta_crm_tarea x
      left join public.conta_crm_registro g on g.id = x.registro_id and g.account_id = x.account_id
     where x.account_id = p_cuenta and x.responsable_id is null and x.hecha_at is null and x.archivado_at is null
       and (coalesce(x.party_id, g.party_id) is not null or x.conversacion_id is not null)
     for update of x skip locked
  loop
    select r.user_id into v_u from public._conta_crm_responsable_tarea(p_cuenta, t.party, 'general', t.conversacion_id) r;
    if v_u is not null then
      update public.conta_crm_tarea set responsable_id = v_u where id = t.id and account_id = p_cuenta;
      v_n := v_n + 1;
      if not v_u = any (v_quien) then v_quien := v_quien || v_u; end if;
    end if;
  end loop;
  tareas := v_n; personas := coalesce(array_length(v_quien, 1), 0);
  select count(*)::integer into quedan from public.conta_crm_tarea x
   where x.account_id = p_cuenta and x.responsable_id is null and x.hecha_at is null and x.archivado_at is null;
  return next;
end $$;

create or replace function public.conta_crm_reparto_aceptar_todas(p_cuenta uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p record; v_ok integer := 0; v_clientes uuid[] := '{}'; v_sin integer; r record;
begin
  if not public._conta_crm_admin_de(p_cuenta) then
    raise exception 'Solo quien cambia los ajustes del CRM acepta las propuestas en bloque.' using errcode = '42501';
  end if;
  for p in
    select x.party_id, x.area from public.conta_crm_cliente_responsable x
     where x.account_id = p_cuenta and x.estado = 'propuesta' and x.user_id is not null
       and public._conta_crm_usuario_activo(p_cuenta, x.user_id)
       and not exists (select 1 from public.conta_crm_cliente_responsable v where v.account_id = p_cuenta and v.party_id = x.party_id
                         and v.area = x.area and v.estado = 'vigente')
  loop
    perform public.conta_crm_cliente_responsable_aceptar(p_cuenta, p.party_id, p.area);
    v_ok := v_ok + 1;
    if not p.party_id = any (v_clientes) then v_clientes := v_clientes || p.party_id; end if;
  end loop;
  select count(*)::integer into v_sin from public.conta_crm_cliente_responsable x
   where x.account_id = p_cuenta and x.estado = 'propuesta' and x.user_id is null;
  select * into r from public._conta_crm_reparto_reasignar(p_cuenta);
  return jsonb_build_object('aceptadas', v_ok, 'clientes', coalesce(array_length(v_clientes, 1), 0), 'sin_usuario', v_sin,
    'tareas', r.tareas, 'personas', r.personas, 'quedan', r.quedan,
    'frase', 'Aceptadas ' || v_ok || ' propuestas de ' || coalesce(array_length(v_clientes, 1), 0) || ' clientes. Asignadas '
      || r.tareas || ' tareas a ' || r.personas || case when r.personas = 1 then ' persona' else ' personas' end
      || '. Quedan ' || r.quedan || ' sin asignar' || case when v_sin > 0 then ' y ' || v_sin || ' propuestas sin usuario en Sumied' else '' end || '.');
end $$;


-- ── 6 · El barrido de las tareas dobles que ya hay ────────────────────────────────────────────────────────────────
create or replace function public.conta_crm_reparto_unir_hilos(p_cuenta uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a record; v_n integer := 0;
begin
  if not public._conta_crm_admin_de(p_cuenta) then
    raise exception 'Solo quien cambia los ajustes del CRM une las tareas dobles.' using errcode = '42501';
  end if;
  for a in
    select t.id from public.conta_crm_tarea t
     where t.account_id = p_cuenta and t.origen = 'automatica' and t.conversacion_id is not null and t.hecha_at is null and t.archivado_at is null
     order by t.creado_at
  loop
    if public._conta_crm_tarea_absorber(p_cuenta, a.id) then v_n := v_n + 1; end if;
  end loop;
  return jsonb_build_object('unidas', v_n, 'frase', case when v_n = 0 then 'No había tareas dobles abiertas.'
    else 'Unidas ' || v_n || case when v_n = 1 then ' «Contestar a…» a su tarea automática (queda cancelada' else ' «Contestar a…» a sus tareas automáticas (quedan canceladas' end
         || ', con la nota «Unida a…»).' end);
end $$;


-- ── 7 · El diagnóstico (SOLO LEE) ──────────────────────────────────────────────────────────────────────────────────
create or replace function public.conta_crm_reparto_diagnostico(p_cuenta uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  if not public._conta_crm_admin_de(p_cuenta) then
    raise exception 'El diagnóstico de responsables es para quien cambia los ajustes del CRM.' using errcode = '42501';
  end if;
  with fichas as (
    select c.tipo, c.n ->> 'responsable' as resp, u.user_id
      from public.conta_crm_bitrix_crudo c
      left join public.conta_crm_bitrix_usuario u on u.account_id = c.account_id and u.bitrix_id = c.n ->> 'responsable'
     where c.account_id = p_cuenta and c.borrado_bitrix_at is null and c.tipo not in ('tipo', 'categoria', 'etapa')
  ), sin_casar as (
    select f.resp, count(*) fichas,
           (select jsonb_object_agg(x.tipo, x.n) from (select f2.tipo, count(*) n from fichas f2
              where f2.resp = f.resp and f2.user_id is null group by f2.tipo) x) por_tipo
      from fichas f
     where f.resp is not null and f.user_id is null
     group by f.resp
  ), tareas as (
    select case when t.origen = 'automatica' then 'automatica'
                when exists (select 1 from public.conta_crm_canal_conversacion cv where cv.account_id = t.account_id and cv.aviso_tarea_id = t.id)
                  or t.titulo like 'Contestar a %' then 'contestar'
                else 'otras' end as origen
      from public.conta_crm_tarea t
     where t.account_id = p_cuenta and t.responsable_id is null and t.hecha_at is null and t.archivado_at is null
  )
  select jsonb_build_object(
    'copia', (select jsonb_build_object('encendida', coalesce(b.encendida, false), 'ultima_pasada_at', b.ultima_pasada_at, 'ultimo_error', b.ultimo_error)
                from public.conta_crm_bitrix_copia b where b.account_id = p_cuenta),
    'responsables', (select jsonb_build_object('total', count(distinct f.resp), 'casan', count(distinct f.resp) filter (where f.user_id is not null))
                       from fichas f where f.resp is not null),
    'usuarios_sumied', (select count(*) from public.user_profiles p where p.account_id = p_cuenta and p.active is true and p.suspended_at is null),
    'entidades', coalesce((select jsonb_agg(jsonb_build_object('tipo', e.tipo, 'nombre', coalesce(o.nombre_plural, o.nombre, e.tipo),
                    'fichas', e.fichas, 'con_responsable', e.con_resp, 'responsables', e.distintos, 'casan', e.casan,
                    'fichas_sin_casar', e.sin_casar) order by e.fichas desc)
                from (select f.tipo, count(*) fichas, count(f.resp) con_resp, count(distinct f.resp) distintos,
                             count(distinct f.resp) filter (where f.user_id is not null) casan,
                             count(*) filter (where f.resp is not null and f.user_id is null) sin_casar
                        from fichas f group by f.tipo) e
                left join public.conta_crm_objeto o on o.account_id = p_cuenta and o.externo_crm = 'bitrix24' and o.externo_id = e.tipo), '[]'::jsonb),
    'sin_casar', coalesce((select jsonb_agg(jsonb_build_object('bitrix_id', s.resp, 'nombre', u.nombre, 'correo', u.correo,
                    'activo', u.activo, 'tipo', u.tipo, 'fichas', s.fichas, 'por_tipo', s.por_tipo,
                    'persona', (select pe.id from public.conta_crm_persona pe where pe.account_id = p_cuenta and pe.bitrix_id = s.resp limit 1))
                    order by s.fichas desc, u.nombre)
                from sin_casar s
                left join public.conta_crm_bitrix_usuario u on u.account_id = p_cuenta and u.bitrix_id = s.resp), '[]'::jsonb),
    'propuestas', (select jsonb_build_object('pendientes', count(*), 'con_usuario', count(*) filter (where x.user_id is not null),
                      'sin_usuario', count(*) filter (where x.user_id is null))
                     from public.conta_crm_cliente_responsable x where x.account_id = p_cuenta and x.estado = 'propuesta'),
    'tareas_sin_responsable', (select jsonb_build_object('total', count(*), 'automaticas', count(*) filter (where origen = 'automatica'),
                      'contestar', count(*) filter (where origen = 'contestar'), 'otras', count(*) filter (where origen = 'otras')) from tareas),
    'tareas_dobles', (select count(*) from public.conta_crm_tarea a
                       join public.conta_crm_canal_conversacion cv on cv.id = a.conversacion_id and cv.account_id = a.account_id
                       join public.conta_crm_tarea c on c.id = cv.aviso_tarea_id and c.account_id = a.account_id and c.id <> a.id
                      where a.account_id = p_cuenta and a.origen = 'automatica' and a.hecha_at is null and a.archivado_at is null
                        and c.hecha_at is null and c.archivado_at is null and c.origen is distinct from 'automatica')
  ) into v;
  return v;
end $$;


-- ── 8 · Permisos ───────────────────────────────────────────────────────────────────────────────────────────────────
revoke all on function public._conta_crm_responsable_tarea(uuid, uuid, text, uuid) from public, anon, authenticated;
revoke all on function public._conta_crm_tarea_auto_antes() from public, anon, authenticated;
revoke all on function public._conta_crm_tarea_auto_despues() from public, anon, authenticated;
revoke all on function public._conta_crm_tarea_absorber(uuid, uuid) from public, anon, authenticated;
revoke all on function public._conta_crm_bitrix_usuario_de(uuid, text, text) from public, anon, authenticated;
revoke all on function public._conta_crm_reparto_reasignar(uuid) from public, anon, authenticated;
revoke all on function public.conta_crm_reparto_recalcular(uuid) from public, anon;
revoke all on function public.conta_crm_reparto_aceptar_todas(uuid) from public, anon;
revoke all on function public.conta_crm_reparto_unir_hilos(uuid) from public, anon;
revoke all on function public.conta_crm_reparto_diagnostico(uuid) from public, anon;
grant execute on function public._conta_crm_responsable_tarea(uuid, uuid, text, uuid) to service_role;
grant execute on function public.conta_crm_reparto_recalcular(uuid) to authenticated, service_role;
grant execute on function public.conta_crm_reparto_aceptar_todas(uuid) to authenticated, service_role;
grant execute on function public.conta_crm_reparto_unir_hilos(uuid) to authenticated, service_role;
grant execute on function public.conta_crm_reparto_diagnostico(uuid) to authenticated, service_role;
