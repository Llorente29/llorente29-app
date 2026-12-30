-- COR1 · vuelta atrás: fuera la recogida del correo. Lo recogido se queda en el buzón (el origen «correo» se sigue admitiendo).
do $$ begin
  if to_regclass('cron.job') is not null then
    if exists (select 1 from cron.job where jobname = 'conta-cyn-correo') then perform cron.unschedule('conta-cyn-correo'); end if;
  end if;
end $$;
drop trigger if exists conta_cyn_a_callada on public.conta_cyn_notificacion;
drop function if exists public._conta_cyn_correo_callada();
drop function if exists public.conta_cyn_correo_despertar();
drop function if exists public.conta_cyn_correo_encender(uuid, boolean);
drop function if exists public.conta_cyn_correo_estado(uuid);
drop function if exists public.conta_cyn_correo_apuntar(uuid, uuid, text, jsonb, jsonb);
drop function if exists public.conta_cyn_correo_mirado(uuid, text, text, text, timestamptz);
drop function if exists public.conta_cyn_correo_pasada(uuid, text);
drop function if exists public.conta_cyn_correo_mirados(uuid, text[]);
drop function if exists public.conta_cyn_correo_toca();
drop table if exists public.conta_cyn_correo_mirado;
drop table if exists public.conta_cyn_correo;

-- Como estaban: la de los avisos del CRM en la 20261222T0045; las otras cuatro, en la 20261224T2030.
CREATE OR REPLACE FUNCTION public._conta_crm_avisar(p_cuenta uuid, p_user uuid, p_texto text, p_objeto text, p_objeto_id uuid, p_registro uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_sup uuid;
begin
  if p_user is null or p_user is not distinct from auth.uid() then return; end if;
  -- BTAR · Lo que se trae ya hecho de Bitrix24 (conta_crm_tarea_traer) no avisa a nadie: no es nuevo para el equipo.
  if auth.uid() is null and current_setting('conta_crm.trayendo', true) = 'si' then return; end if;
  insert into public.conta_crm_aviso (account_id, user_id, registro_id, texto, objeto, objeto_id)
  values (p_cuenta, p_user, p_registro, left(p_texto, 1000), p_objeto, p_objeto_id);
  -- CRM19 · Si está ausente y tiene suplente, el suplente también se entera (si falla, el aviso de la persona queda).
  begin
    v_sup := public._conta_crm_suplente_de(p_cuenta, p_user);
    if v_sup is not null and v_sup is distinct from auth.uid() then
      insert into public.conta_crm_aviso (account_id, user_id, registro_id, texto, objeto, objeto_id)
      values (p_cuenta, v_sup, p_registro, left('Cubres a ' || public._conta_crm_canal_firma_de(p_cuenta, p_user) || ': ' || p_texto, 1000), p_objeto, p_objeto_id);
    end if;
  exception when others then null;
  end;
end $function$;

create or replace function public._conta_cyn_estado_ver(p_estado text, p_abrir_hasta timestamptz, p_origen text) returns text
language sql stable set search_path = public as $$
  select case when p_estado = 'sin_abrir' and p_origen = 'msnotifica' then 'por_revisar' else public._conta_cyn_estado(p_estado, p_abrir_hasta) end
$$;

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

alter table public.conta_cyn_notificacion drop column if exists propuesta;
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
