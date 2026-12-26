-- supabase/migrations/20261226T0900_in0ax3_avi1_menos_correos.sql
-- cambia: public.system_alert_queue_drain · prueba: supabase/staging/sql/20261226_in0ax3_avi1_menos_correos_prueba.sql
-- cambia: public._aviso_poner_en_cola · prueba: supabase/staging/sql/20261226_in0ax3_avi1_menos_correos_prueba.sql
-- cambia: public.conta_alta_bloque_revisar_cuadre · prueba: supabase/staging/sql/20261226_in0ax3_avi1_menos_correos_prueba.sql
--
-- AVI1 · Menos correos de avisos (Julio, 26/12: «hay un bombardeo de correos a mi cuenta»). Medido del 19 al 26/12: 115 avisos, 225 correos.
--   1 · system_alert_queue_drain: espera 10 minutos (antes 2) antes de reintentar, y «canal degradado» no cuenta lo que acabó saliendo.
--       (La edge system-alert manda además Idempotency-Key: un reintento no repite el correo.)
--   2 · conta_alta_bloque_revisar_cuadre: un correo por despacho y solo si hay algo nuevo que hacer (columna avisado_en).
--   3 · aviso_pausado: tipos que no salen por correo (quedan en aviso_callado). Julio, 21/12: Folvy sin actividad, pausar sus alertas.
--       Hoy solo «coste_medio_descartes» de la cuenta Foodint. Vuelta: delete from public.aviso_pausado;
--
-- Vuelta atrás: supabase/vuelta-atras/20261226T0900_in0ax3_avi1_menos_correos.down.sql

select public._respaldar_funcion('public.system_alert_queue_drain()', '20261226T0900_in0ax3_avi1_menos_correos');
select public._respaldar_funcion('public._aviso_poner_en_cola(text,text,text,text,uuid,uuid,uuid,text,integer)', '20261226T0900_in0ax3_avi1_menos_correos');
select public._respaldar_funcion('public.conta_alta_bloque_revisar_cuadre(timestamptz)', '20261226T0900_in0ax3_avi1_menos_correos');

alter table public.conta_alta_bloque_item add column if not exists avisado_en timestamptz;
comment on column public.conta_alta_bloque_item.avisado_en is 'AVI1 · Cuándo se contó por correo que había algo que hacer con este ítem. Vacío: aún no.';

create table if not exists public.aviso_pausado (
  kind text not null,
  account_id uuid not null references public.accounts(id) on delete cascade,
  motivo text not null check (btrim(motivo) <> ''),
  desde timestamptz not null default now(),
  primary key (kind, account_id)
);
alter table public.aviso_pausado enable row level security;
revoke all on public.aviso_pausado from anon, authenticated;
comment on table public.aviso_pausado is 'AVI1 · Tipos de aviso que no salen por correo para una cuenta (quedan en aviso_callado). Solo el servidor.';

insert into public.aviso_pausado (kind, account_id, motivo)
select 'coste_medio_descartes', a.id, 'Folvy sin actividad (Julio, 21/12)' from public.accounts a where a.id = '51ad1792-6629-4ef7-833a-b57b09a86710'
on conflict do nothing;

CREATE OR REPLACE FUNCTION public.system_alert_queue_drain()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_row         record;
  v_status_code int;
  v_error_msg   text;
  v_secret      text;
  v_new_request bigint;
  v_to_fire     int;
  v_degraded_n  int;
begin
  -- 3.1) Resolver peticiones en vuelo. FOR UPDATE SKIP LOCKED: si dos
  -- ejecuciones se solapan, la segunda salta las filas en curso.
  for v_row in
    select * from public.system_alert_queue
    where status = 'pending' and request_id is not null
    order by id
    for update skip locked
  loop
    select status_code, error_msg into v_status_code, v_error_msg
    from net._http_response where id = v_row.request_id;

    if found then
      if v_status_code = 200 then
        update public.system_alert_queue
          set status = 'sent', sent_at = now(), request_id = null
          where id = v_row.id;
        -- El antiruido se consume AQUI, con la entrega confirmada.
        if v_row.debounce_kind is not null then
          insert into public.db_health_alert_log (kind, detail)
            values (v_row.debounce_kind, 'entregado por la cola, intento ' || v_row.attempts);
        end if;
      else
        update public.system_alert_queue set
          status     = case when v_row.attempts >= 3 then 'failed' else 'pending' end,
          request_id = null,
          last_error = coalesce('http ' || v_status_code, v_error_msg, 'fallo desconocido')
        where id = v_row.id;
      end if;
    elsif v_row.last_attempt_at < now() - interval '10 minutes' then
      -- pg_net no ha respondido tras 2min. Mismo case: si era el 3er intento,
      -- 'failed' — sin esto se quedaria en limbo permanente.
      update public.system_alert_queue set
        status     = case when v_row.attempts >= 3 then 'failed' else 'pending' end,
        request_id = null,
        last_error = 'sin respuesta de pg_net tras 10min'
      where id = v_row.id;
    end if;
  end loop;

  -- 3.2) Disparar
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'cron_secret';
  select count(*) into v_to_fire
  from public.system_alert_queue
  where status = 'pending' and request_id is null and attempts < 3;

  if v_secret is null then
    if v_to_fire > 0 then
      raise warning 'system_alert_queue_drain: secret cron_secret ausente en Vault, % aviso(s) sin poder dispararse', v_to_fire;
    end if;
  else
    for v_row in
      select * from public.system_alert_queue
      where status = 'pending' and request_id is null and attempts < 3
      order by id
      for update skip locked
    loop
      select net.http_post(
        url     := public._project_url() || '/functions/v1/system-alert',
        headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secret),
        body    := jsonb_build_object(
        'subject', v_row.subject, 'message', v_row.message, 'kind', v_row.kind,
        'severity', v_row.severity, 'alerta_id', v_row.id, 'creado_at', v_row.created_at,
        'negocio', (select a.name from public.accounts a where a.id = v_row.account_id),
        -- «Foodint Alcalá» dentro de la cuenta «Foodint» se manda como «Alcalá»,
        -- para que el asunto no diga «[Foodint · Foodint Alcalá]».
        'local', (select case when l.name like a2.name || ' %'
                              then substr(l.name, length(a2.name) + 2)
                              else l.name end
                    from public.locations l
                    left join public.accounts a2 on a2.id = l.account_id
                   where l.id = v_row.location_id),
        'marca', (select b.name from public.brand b where b.id = v_row.brand_id)),
        timeout_milliseconds := 10000
      ) into v_new_request;
      update public.system_alert_queue
        set request_id = v_new_request, attempts = attempts + 1, last_attempt_at = now()
        where id = v_row.id;
    end loop;
  end if;

  delete from public.system_alert_queue
    where status in ('sent', 'failed') and created_at < now() - interval '7 days';

  -- 3.3) Meta-aviso. "Degradado" = al menos un FALLO CONFIRMADO en la ultima
  -- hora (last_error solo se rellena al confirmar un fallo, nunca al disparar).
  select count(*) into v_degraded_n
  from public.system_alert_queue
  where last_error is not null and status <> 'sent' and created_at >= now() - interval '60 minutes';

  if v_degraded_n > 0 then
    raise warning 'system_alert_queue_drain: % aviso(s) sin poder entregarse en la ultima hora — el canal de alertas puede estar caido', v_degraded_n;
    if not exists (
      select 1 from public.system_alert_queue
      where debounce_kind = 'db-health-alert-queue-degraded' and created_at >= now() - interval '60 minutes'
    ) then
      perform public._queue_system_alert(
        'db-health',
        'Canal de alertas degradado — ' || v_degraded_n || ' aviso(s) sin entregar en 1h',
        v_degraded_n || ' aviso(s) llevan en cola sin poder entregarse en la ultima hora (fallo de red/DNS o Resend). '
          || 'Revisa system_alert_queue y los logs de Postgres.',
        'db-health-alert-queue-degraded'
      );
    end if;
  end if;
exception when others then
  raise warning 'system_alert_queue_drain: excepcion no controlada: %', sqlerrm;
  raise;
end;
$function$;

CREATE OR REPLACE FUNCTION public._aviso_poner_en_cola(p_kind text, p_subject text, p_message text, p_debounce_kind text, p_account_id uuid, p_location_id uuid, p_brand_id uuid, p_severity text, p_rango integer)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  k_techo constant integer := 10;
  v_hoy timestamptz := (date_trunc('day', now() at time zone 'Europe/Madrid')) at time zone 'Europe/Madrid';
  v_id bigint;
begin
  -- AVI1: un tipo en pausa no sale por correo; queda apuntado en aviso_callado. Se quita la pausa borrando su fila.
  if exists (select 1 from public.aviso_pausado a where a.kind = p_kind and a.account_id = p_account_id) then
    insert into public.aviso_callado (kind, subject, message, debounce_kind, account_id, location_id, brand_id, severity, motivo)
    values (p_kind, p_subject, p_message, p_debounce_kind, p_account_id, p_location_id, p_brand_id, p_severity, 'en pausa');
    return null;
  end if;
  if p_rango < 3 and (select count(*) from public.system_alert_queue
                       where created_at >= v_hoy and public._aviso_rango(severity, debounce_kind) < 3
                         and debounce_kind is distinct from 'aviso-techo-diario') >= k_techo then
    insert into public.aviso_callado (kind, subject, message, debounce_kind, account_id, location_id, brand_id, severity, motivo)
    values (p_kind, p_subject, p_message, p_debounce_kind, p_account_id, p_location_id, p_brand_id, p_severity, 'techo diario');
    -- A01 (03/11): dos vigías a la vez mandaban dos avisos de techo. Con el
    -- candado, el segundo espera al primero y ya ve el suyo.
    perform pg_advisory_xact_lock(4101, 1);
    if not exists (select 1 from public.system_alert_queue
                    where debounce_kind = 'aviso-techo-diario' and created_at >= v_hoy) then
      insert into public.system_alert_queue (kind, subject, message, debounce_kind, severity)
      values ('aviso-techo', 'Techo de avisos alcanzado: hoy ya van ' || k_techo,
              'Hoy ya han salido ' || k_techo || ' avisos. Hasta mañana solo salen los críticos; los demás se guardan '
              || 'sin mandar en aviso_callado (empezando por: ' || coalesce(p_subject, p_kind) || ').',
              'aviso-techo-diario', 'aviso');
    end if;
    return null;
  end if;
  insert into public.system_alert_queue (kind, subject, message, debounce_kind, account_id, location_id, brand_id, severity)
  values (p_kind, p_subject, p_message, p_debounce_kind, p_account_id, p_location_id, p_brand_id, p_severity)
  returning id into v_id;
  return v_id;
end $function$;

create or replace function public.conta_alta_bloque_revisar_cuadre(p_ahora timestamptz default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_ahora timestamptz := coalesce(p_ahora, now());
  v_madrid timestamp := coalesce(p_ahora, now()) at time zone 'Europe/Madrid';
  v_noche date := (coalesce(p_ahora, now()) at time zone 'Europe/Madrid')::date;
  v_it public.conta_alta_bloque_item;
  v_c public.conta_erp10_cuadre;
  v_libro text; v_causa text; v_texto text; v_n integer; v_b public.conta_alta_bloque;
  v_cuadran_hoy integer := 0; v_con_dif integer := 0; v_esperan integer := 0;
  v_msg text; v_acc uuid; v_listos uuid[]; v_listos_t text; v_listos_nuevos integer; v_faltan text[]; v_faltan_t text; v_faltan_nuevos integer;
  v_suben integer; v_sin_cuadrar integer;
  v_correos integer := 0; v_nuevos uuid[] := '{}'; v_tocados uuid[] := '{}';
begin
  -- Sin comprobar auth.role(): el cron (pg_cron) no lleva sesión; la protege el revoke de abajo (solo service_role y el cron la ejecutan).
  -- Solo a las 07:xx de Madrid (pg_cron va en UTC: se programa a las 05 y las 06 UTC y aquí se afina). Dos llamadas seguidas no repiten nada.
  if extract(hour from v_madrid)::int <> 7 then return jsonb_build_object('hecho', false, 'motivo', 'no es la hora'); end if;

  for v_it in
    select i.* from public.conta_alta_bloque_item i
     where i.estado = 'en_prueba' and i.company_id is not null and i.noche_cuadre is not null and i.cuadre_id is null
     order by i.lote_id, i.orden for update of i skip locked
  loop
    -- Encendida a mano en Ajustes (esa función no borra la marca de prueba): el ítem pasa a en_salida tal cual, sin tocar quién la encendió.
    if exists (select 1 from public.conta_erp10_salida_empresa s where s.company_id = v_it.company_id and s.encendida) then
      update public.conta_erp10_salida_empresa set en_prueba_item = null where company_id = v_it.company_id and en_prueba_item = v_it.id;
      update public.conta_alta_bloque_item set estado = 'en_salida', en_salida_en = v_ahora, en_salida_por = null, causa = null,
             causa_texto = 'Encendida a mano en Ajustes › Salida a ERP10.', actualizado_en = now() where id = v_it.id;
      v_tocados := v_tocados || v_it.lote_id;
      continue;
    end if;
    -- Si la salida ya no está en prueba por este ítem (y no está encendida), no hay nada que revisar.
    if not exists (select 1 from public.conta_erp10_salida_empresa s where s.company_id = v_it.company_id and s.en_prueba_item = v_it.id) then continue; end if;
    -- La primera noche VÁLIDA: la primera pasada de noche desde noche_cuadre que cuadra o no cuadra (no_se_pudo no cuenta).
    select * into v_c from public.conta_erp10_cuadre c
     where c.company_id = v_it.company_id and c.origen = 'noche' and c.noche >= v_it.noche_cuadre and c.estado in ('cuadra', 'no_cuadra')
     order by c.noche limit 1;
    if not found then
      select count(distinct c.noche)::integer into v_n from public.conta_erp10_cuadre c
       where c.company_id = v_it.company_id and c.origen = 'noche' and c.noche >= v_it.noche_cuadre and c.estado = 'no_se_pudo';
      if not exists (select 1 from public.conta_estimacion_erp10 k where k.company_id = v_it.company_id) then
        v_texto := 'No hay nada que cuadrar: ERP10 no tiene documentos de esta empresa. Pásala a salida real tú cuando quieras.';
      elsif v_n >= 3 then
        v_texto := 'Sigue en prueba: no se ha podido cuadrar en 3 noches.';
      else v_texto := null; end if;
      if v_texto is not null then
        update public.conta_alta_bloque_item set causa_texto = v_texto, actualizado_en = now() where id = v_it.id and causa_texto is distinct from v_texto;
      end if;
      v_esperan := v_esperan + 1;
      continue;
    end if;

    if v_c.estado = 'cuadra' and v_c.diferencias = 0 and v_c.libros @> array['emitida', 'recibida', 'otro_ingreso', 'otro_gasto'] and 1 = any (v_c.niveles) then
      -- ALT7e (Julio, 20/12): la salida a ERP10 NO se enciende sola. Cuadra al céntimo en la primera noche válida: se apunta el cuadre y se
      -- queda en prueba, lista para que un administrador pulse «Pasar a salida real» (conta_alta_bloque_encender, que vuelve a mirar el último cuadre).
      update public.conta_alta_bloque_item set cuadre_id = v_c.id, cuadre_estado = v_c.estado, cuadre_diferencias = v_c.diferencias, causa = null,
             causa_texto = 'Cuadró al céntimo la primera noche. Sigue en prueba hasta que un administrador pulse «Pasar a salida real».', actualizado_en = now()
       where id = v_it.id;
      v_cuadran_hoy := v_cuadran_hoy + 1; v_tocados := v_tocados || v_it.lote_id;
    else
      -- No cuadra (o cuadra a medias): se queda en prueba PARA SIEMPRE hasta que una persona lo cierre con «Pasar a salida real». La causa: el libro con más diferencias abiertas.
      select case when d.libro in ('emitida', 'recibida', 'otro_ingreso', 'otro_gasto') then d.libro else 'casillas' end into v_libro
        from public.conta_erp10_cuadre_diferencia d where d.company_id = v_it.company_id and d.resuelta_en is null
       group by case when d.libro in ('emitida', 'recibida', 'otro_ingreso', 'otro_gasto') then d.libro else 'casillas' end
       order by count(*) desc, 1 limit 1;
      v_causa := 'cuadre_' || coalesce(v_libro, 'otro');
      update public.conta_alta_bloque_item set cuadre_id = v_c.id, cuadre_estado = v_c.estado, cuadre_diferencias = v_c.diferencias, causa = v_causa,
             causa_texto = format('No cuadró la primera noche (%s diferencias): se queda en prueba hasta que una persona lo cierre.', v_c.diferencias), actualizado_en = now() where id = v_it.id;
      v_con_dif := v_con_dif + 1; v_nuevos := v_nuevos || v_it.id; v_tocados := v_tocados || v_it.lote_id;
    end if;
  end loop;

  -- El freno por las causas cuadre_* (§6): n(causa) > 3 o n(causa) > 10 % del lote. Frena lo que quede para las noches siguientes.
  for v_b in select * from public.conta_alta_bloque b where b.id = any (v_tocados) loop
    select i.causa, count(*)::integer into v_causa, v_n from public.conta_alta_bloque_item i
     where i.lote_id = v_b.id and i.id = any (v_nuevos) and i.causa like 'cuadre\_%'
     group by i.causa having count(*) > 3 or count(*) > 0.10 * v_b.n_items order by count(*) desc, i.causa limit 1;
    if v_causa is not null then
      -- Solo cuentan los que no cuadraron ESTA noche (así un «Seguir» no vuelve a frenar por lo de antes). Si el lote ya acabó, no queda nada que frenar: solo el aviso.
      update public.conta_alta_bloque set estado = 'frenado', frenado_causa = v_causa, frenado_n = v_n, frenado_en = now() where id = v_b.id and estado in ('esperando', 'en_marcha');
      begin
        perform public.encolar_alerta('alta_bloque', 'Alta en bloque parada: ' || v_n || ' no cuadran (' || v_causa || ')',
          'El lote de alta nocturna de autónomos (' || v_b.n_items || E' códigos) se ha parado: ' || v_n || ' empresas no cuadraron la primera noche por la misma causa. '
          || E'No se da de alta nada más hasta que un administrador pulse «Seguir» (con un OK nuevo) o anule lo que falta.',
          'alta_bloque-freno-' || v_b.id::text || '-' || v_causa || '-' || v_n, interval '20 hours', null, null, null, 'critico');
      exception when others then null;
      end;
    end if;
  end loop;

  -- El correo (AVI1, 26/12): UNO por despacho, SOLO si hay algo nuevo que hacer, y cuenta la situación de hoy, no la de un lote.
  -- «Que hacer» son dos cosas: pasar a salida real (cuadra, la empresa está activa y sigue en prueba) y dar de alta lo que no entró.
  for v_acc in select distinct account_id from public.conta_alta_bloque_item loop
    select coalesce(array_agg(i.id), '{}'), string_agg(i.codigo, ', ' order by i.codigo::bigint),
           count(*) filter (where i.avisado_en is null)
      into v_listos, v_listos_t, v_listos_nuevos
      from public.conta_alta_bloque_item i
      join public.company c on c.id = i.company_id and c.is_active
      join public.conta_erp10_salida_empresa s on s.company_id = i.company_id and s.en_prueba_item = i.id and not s.encendida
     where i.account_id = v_acc and i.estado = 'en_prueba' and i.cuadre_estado = 'cuadra' and coalesce(i.cuadre_diferencias, 0) = 0;

    with faltan as (
      select distinct on (i.codigo) i.codigo, i.causa
        from public.conta_alta_bloque_item i join public.conta_alta_bloque b on b.id = i.lote_id and b.estado <> 'anulado'
       where i.account_id = v_acc and i.estado in ('fallo', 'saltado')
         and not exists (select 1 from public.conta_alta_bloque_item j where j.account_id = v_acc and j.codigo = i.codigo
                            and (j.company_id is not null or j.estado in ('pendiente', 'en_curso')))
         and not exists (select 1 from public.conta_despacho_empresa d where d.account_id = v_acc and d.codigo = i.codigo and d.company_id is not null)
       order by i.codigo, i.actualizado_en desc)
    select coalesce(array_agg(f.codigo), '{}'),
           string_agg(f.codigo || ' (' || case f.causa when 'territorio' then 'falta el territorio' when 'propuesta_iae' then 'revisar el epígrafe del IAE'
                                                      else 'falló al darlo de alta' end || ')', ', ' order by f.codigo::bigint),
           count(*) filter (where not exists (select 1 from public.conta_alta_bloque_item k where k.account_id = v_acc and k.codigo = f.codigo and k.avisado_en is not null))
      into v_faltan, v_faltan_t, v_faltan_nuevos
      from faltan f;

    if v_listos_nuevos + v_faltan_nuevos = 0 then continue; end if;

    select count(distinct i.company_id) filter (where s.encendida),
           count(distinct i.company_id) filter (where i.estado = 'en_prueba' and i.cuadre_estado = 'no_cuadra' and c.is_active and not s.encendida)
      into v_suben, v_sin_cuadrar
      from public.conta_alta_bloque_item i
      join public.company c on c.id = i.company_id
      join public.conta_erp10_salida_empresa s on s.company_id = i.company_id
     where i.account_id = v_acc;

    v_msg := 'Hoy, ' || to_char(v_noche, 'DD/MM') || E', en el alta de autónomos.\n\nPor hacer:'
      || case when cardinality(v_listos) > 0 then E'\n· Pasar a salida real (cuadran al céntimo): ' || cardinality(v_listos) || E'. Códigos: ' || v_listos_t || '.' else '' end
      || case when cardinality(v_faltan) > 0 then E'\n· Dar de alta, no han entrado: ' || cardinality(v_faltan) || '. ' || v_faltan_t || '.' else '' end
      || E'\n\nSin nada que hacer: ' || v_suben || ' ya suben solos a Cegid y ' || v_sin_cuadrar
      || E' activos siguen en prueba sin cuadrar.\nTodo se ve en Sumied, en Semáforo › Alta en bloque.';
    begin
      if public.encolar_alerta('alta_bloque_noche',
           'Alta de autónomos: ' || concat_ws(' y ',
             case when cardinality(v_listos) > 0 then cardinality(v_listos) || ' para pasar a salida real' end,
             case when cardinality(v_faltan) > 0 then cardinality(v_faltan) || ' sin dar de alta' end),
           v_msg, 'alta_bloque_noche-' || v_acc::text || '-' || to_char(v_noche, 'YYYY-MM-DD'), interval '20 hours', null, null, null, 'alto') is not null then
        v_correos := v_correos + 1;
        update public.conta_alta_bloque_item set avisado_en = v_ahora
         where account_id = v_acc and avisado_en is null and (id = any (v_listos) or (codigo = any (v_faltan) and estado in ('fallo', 'saltado')));
      end if;
    exception when others then null;
    end;
  end loop;

  return jsonb_build_object('hecho', true, 'encendidas', 0, 'cuadran', v_cuadran_hoy, 'con_diferencias', v_con_dif, 'esperando_cuadre', v_esperan, 'correos', v_correos);
end $$;
