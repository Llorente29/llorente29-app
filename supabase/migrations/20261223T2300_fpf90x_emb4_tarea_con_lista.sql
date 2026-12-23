-- supabase/migrations/20261223T2300_fpf90x_emb4_tarea_con_lista.sql
--
-- cambia: public._conta_crm_regla_antes() · prueba: supabase/staging/sql/20261223_emb4_tarea_con_lista_prueba.sql
-- cambia: public._conta_crm_hacer(public.conta_crm_ejecucion,public.conta_crm_regla,jsonb) · prueba: supabase/staging/sql/20261223_emb4_tarea_con_lista_prueba.sql
-- cambia: public.conta_crm_probar_regla(uuid,jsonb) · prueba: supabase/staging/sql/20261223_emb4_tarea_con_lista_prueba.sql
--
-- EMB4 · LA TAREA DE UNA AUTOMATIZACIÓN, CON SU LISTA DE PUNTOS (Julio, 23/12; en Bitrix24, las tareas de «Pagado» llevan entre 9 y 17).
-- «Crear una tarea» admite tres cosas más, todas opcionales:
--   · plantilla_id: una plantilla de tarea del despacho (CRM05). La tarea nace con sus listas, subtareas, visto bueno, prioridad y etiquetas;
--     el título y a quién le toca los pone la automatización, y el plazo también, si lo dice (si no, el de la plantilla);
--   · colaboradores y observadores: quién más participa y quién la sigue.
-- Una automatización sin nada de esto hace lo mismo que hoy. No cambia ninguna fila ni ningún permiso. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261223T2300_fpf90x_emb4_tarea_con_lista.down.sql

-- ── 0 · Copia de lo que se cambia, para la vuelta atrás ──
select public._respaldar_funcion('public._conta_crm_regla_antes()', '20261223T2300_fpf90x_emb4_tarea_con_lista');
select public._respaldar_funcion('public._conta_crm_hacer(public.conta_crm_ejecucion,public.conta_crm_regla,jsonb)', '20261223T2300_fpf90x_emb4_tarea_con_lista');
select public._respaldar_funcion('public.conta_crm_probar_regla(uuid,jsonb)', '20261223T2300_fpf90x_emb4_tarea_con_lista');

create or replace function public._conta_crm_regla_antes() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  a jsonb;
  c jsonb;
  d jsonb := new.disparador;
begin
  if not exists (select 1 from public.conta_crm_objeto o where o.id = new.objeto_id and o.account_id = new.account_id) then
    raise exception 'CRM: ese tipo de ficha no es de esta cuenta.' using errcode = '23503';
  end if;
  if d ->> 'tipo' = 'entra_paso' and not exists (
       select 1 from public.conta_crm_paso p join public.conta_crm_embudo e on e.id = p.embudo_id
        where p.id::text = d ->> 'paso_id' and e.objeto_id = new.objeto_id) then
    raise exception 'CRM: «entra en el paso» necesita un paso de este tipo de ficha.' using errcode = '22023';
  end if;
  if d ->> 'tipo' = 'cambia_campo' and coalesce(d ->> 'campo', '') = '' then
    raise exception 'CRM: «cambia un campo» necesita el campo.' using errcode = '22023';
  end if;
  if d ->> 'tipo' = 'dias_sin_actividad' and coalesce((d ->> 'dias')::int, 0) not between 1 and 365 then
    raise exception 'CRM: «días sin actividad» va de 1 a 365.' using errcode = '22023';
  end if;
  if d ->> 'tipo' = 'llega_fecha' and coalesce(d ->> 'campo', '') = '' then
    raise exception 'CRM: «llega una fecha» necesita el campo de la fecha.' using errcode = '22023';
  end if;
  for c in select x from jsonb_array_elements(new.condiciones) x loop
    if coalesce(c ->> 'campo', '') = '' or coalesce(c ->> 'op', '') not in ('igual', 'distinto', 'vacio', 'no_vacio', 'mayor', 'menor', 'contiene') then
      raise exception 'CRM: una condición necesita su campo y una de estas: igual, distinto, vacio, no_vacio, mayor, menor, contiene.' using errcode = '22023';
    end if;
  end loop;
  for a in select x from jsonb_array_elements(new.acciones) x loop
    case a ->> 'tipo'
      when 'crear_tarea' then
        if coalesce(trim(a ->> 'titulo'), '') = '' then raise exception 'CRM: «crear tarea» necesita el título.' using errcode = '22023'; end if;
        if a ->> 'plantilla_id' is not null and not exists (
             select 1 from public.conta_crm_tarea_plantilla t where t.id::text = a ->> 'plantilla_id' and t.account_id = new.account_id) then
          raise exception 'CRM: esa lista de puntos no es de esta cuenta.' using errcode = '22023';
        end if;
        if exists (select 1 from jsonb_array_elements_text(coalesce(a -> 'colaboradores', '[]') || coalesce(a -> 'observadores', '[]')) u
                    where not exists (select 1 from public.user_profiles p where p.user_id::text = u and p.account_id = new.account_id)) then
          raise exception 'CRM: quien participa o la sigue tiene que ser de esta cuenta.' using errcode = '22023';
        end if;
      when 'mover' then
        if not exists (select 1 from public.conta_crm_paso p join public.conta_crm_embudo e on e.id = p.embudo_id
                        where p.id::text = a ->> 'paso_id' and e.objeto_id = new.objeto_id) then
          raise exception 'CRM: «mover de paso» necesita un paso de este tipo de ficha.' using errcode = '22023';
        end if;
      when 'asignar' then
        if not exists (select 1 from public.user_profiles u where u.user_id::text = a ->> 'user_id' and u.account_id = new.account_id) then
          raise exception 'CRM: «asignar» necesita una persona de esta cuenta.' using errcode = '22023';
        end if;
      when 'esperar' then
        if coalesce((a ->> 'dias')::numeric, 0) <= 0 or (a ->> 'dias')::numeric > 365 then
          raise exception 'CRM: «esperar» va de más de 0 a 365 días.' using errcode = '22023';
        end if;
      when 'avisar' then
        if coalesce(trim(a ->> 'texto'), '') = '' then raise exception 'CRM: «avisar» necesita el texto.' using errcode = '22023'; end if;
        if a ? 'user_id' and not exists (select 1 from public.user_profiles u where u.user_id::text = a ->> 'user_id' and u.account_id = new.account_id) then
          raise exception 'CRM: «avisar» necesita una persona de esta cuenta.' using errcode = '22023';
        end if;
      when 'mandar_mensaje' then
        if coalesce(a ->> 'canal', '') not in ('whatsapp', 'correo') or (coalesce(trim(a ->> 'texto'), '') = '' and a -> 'plantilla' is null) then
          raise exception 'CRM: «mandar mensaje» necesita el canal (whatsapp o correo) y el texto o la plantilla.' using errcode = '22023';
        end if;
      when 'cambiar_dato' then
        if coalesce(a ->> 'valor', '') = '' or not (a ->> 'campo' = 'importe' or exists (
             select 1 from public.conta_crm_atributo t where t.objeto_id = new.objeto_id and t.archivado_at is null and 'datos.' || t.clave = a ->> 'campo')) then
          raise exception 'CRM: «cambiar un dato» necesita un dato de este tipo de ficha y lo que hay que poner.' using errcode = '22023';
        end if;
        if a ->> 'campo' = 'importe' and a ->> 'valor' !~ '^[0-9]{1,10}(\.[0-9]{1,2})?$' then
          raise exception 'CRM: el importe tiene que ser un número.' using errcode = '22023';
        end if;
      else
        raise exception 'CRM: acción desconocida: %.', coalesce(a ->> 'tipo', '(vacía)') using errcode = '22023';
    end case;
  end loop;
  if tg_op = 'INSERT' then new.creada_por := coalesce(new.creada_por, auth.uid()); end if;
  if new.activa and (tg_op = 'INSERT' or not old.activa) then
    new.desde_evento := (select coalesce(max(x.id), 0) from public.conta_crm_evento x);
  end if;
  if tg_op = 'UPDATE' and new.account_id is distinct from old.account_id then
    raise exception 'CRM: una regla no cambia de cuenta.' using errcode = '42501';
  end if;
  new.actualizado_at := now();
  return new;
end $$;

create or replace function public._conta_crm_hacer(p_e public.conta_crm_ejecucion, p_regla public.conta_crm_regla, p_a jsonb)
returns text language plpgsql volatile security definer set search_path = public as $$
declare
  r public.conta_crm_registro;
  v_paso public.conta_crm_paso;
  v_user uuid;
  v_ajuste public.conta_crm_ajuste;
  v_enviados int;
  v_plantilla uuid;
  v_tarea uuid;
  v_vence timestamptz;
  v_puntos int;
begin
  select * into r from public.conta_crm_registro where id = p_e.registro_id;
  -- «{nombre}» en el título, el aviso o el mensaje es el nombre de la ficha.
  if p_a ? 'titulo' then p_a := p_a || jsonb_build_object('titulo', left(replace(p_a ->> 'titulo', '{nombre}', r.titulo), 200)); end if;
  if p_a ->> 'texto' is not null then p_a := p_a || jsonb_build_object('texto', replace(p_a ->> 'texto', '{nombre}', r.titulo)); end if;
  case p_a ->> 'tipo'
    when 'crear_tarea' then
      v_user := case when coalesce(p_a ->> 'responsable', 'responsable') = 'responsable' then r.responsable_id else (p_a ->> 'responsable')::uuid end;
      v_vence := case when p_a ->> 'dias_vence' = '0' then ((now() at time zone 'Europe/Madrid')::date + time '23:59') at time zone 'Europe/Madrid'
                      when p_a ->> 'dias_vence' is not null then now() + make_interval(days => (p_a ->> 'dias_vence')::int) end;
      -- La lista sale de su plantilla, como está hoy. Si la han archivado, la tarea se crea igual, sin lista, y el rastro lo dice.
      select t.id into v_plantilla from public.conta_crm_tarea_plantilla t
       where t.id = (p_a ->> 'plantilla_id')::uuid and t.account_id = r.account_id and t.archivado_at is null;
      if v_plantilla is not null then
        v_tarea := public.conta_crm_tarea_desde_plantilla(v_plantilla, jsonb_strip_nulls(jsonb_build_object(
          'titulo', p_a ->> 'titulo', 'registro_id', r.id, 'responsable_id', v_user, 'vence_at', v_vence)));
      else
        insert into public.conta_crm_tarea (account_id, registro_id, titulo, vence_at, responsable_id, regla_id)
        values (r.account_id, r.id, p_a ->> 'titulo', v_vence, v_user, p_regla.id) returning id into v_tarea;
      end if;
      -- Las subtareas de la plantilla también las ha puesto esta automatización.
      update public.conta_crm_tarea set regla_id = p_regla.id where account_id = r.account_id and (id = v_tarea or padre_id = v_tarea) and regla_id is null;
      -- Quien participa y quien la sigue, si siguen en la cuenta. Quien la lleva ya está dentro.
      insert into public.conta_crm_tarea_persona (tarea_id, user_id, account_id, papel)
      select v_tarea, x.u, r.account_id, min(x.papel)
        from (select t::uuid as u, 'colaborador' as papel from jsonb_array_elements_text(coalesce(p_a -> 'colaboradores', '[]')) t
              union all select t::uuid, 'observador' from jsonb_array_elements_text(coalesce(p_a -> 'observadores', '[]')) t) x
       where x.u is distinct from v_user and exists (select 1 from public.user_profiles p where p.user_id = x.u and p.account_id = r.account_id)
       group by x.u
      on conflict (tarea_id, user_id) do nothing;
      if p_a ->> 'plantilla_id' is not null then
        select count(*) into v_puntos from public.conta_crm_tarea_punto where tarea_id = v_tarea;
        return 'tarea «' || (p_a ->> 'titulo') || '», ' || case when v_plantilla is null then 'sin su lista de puntos, que ya no existe'
                                                                when v_puntos = 1 then 'con 1 punto' else 'con ' || v_puntos || ' puntos' end;
      end if;
      return 'tarea «' || (p_a ->> 'titulo') || '»';
    when 'mover' then
      select * into v_paso from public.conta_crm_paso where id = (p_a ->> 'paso_id')::uuid and archivado_at is null;
      if v_paso.id is null then raise exception 'El paso de destino ya no existe.'; end if;
      if r.paso_id is not distinct from v_paso.id then return 'ya estaba en «' || v_paso.nombre || '»'; end if;
      update public.conta_crm_registro set embudo_id = v_paso.embudo_id, paso_id = v_paso.id where id = r.id;
      return 'movida a «' || v_paso.nombre || '»';
    when 'asignar' then
      update public.conta_crm_registro set responsable_id = (p_a ->> 'user_id')::uuid where id = r.id;
      return 'asignada';
    when 'cambiar_dato' then
      if p_a ->> 'campo' = 'importe' then
        update public.conta_crm_registro set importe = (p_a ->> 'valor')::numeric where id = r.id;
      else
        update public.conta_crm_registro set datos = datos || jsonb_build_object(substr(p_a ->> 'campo', 7), p_a -> 'valor') where id = r.id;
      end if;
      return 'dato cambiado';
    when 'esperar' then
      return 'esperar:' || round((p_a ->> 'dias')::numeric * 86400)::text;
    when 'avisar' then
      v_user := coalesce((p_a ->> 'user_id')::uuid, r.responsable_id);
      if v_user is null then return 'sin nadie a quien avisar (la ficha no tiene responsable)'; end if;
      insert into public.conta_crm_aviso (account_id, user_id, registro_id, regla_id, texto)
      values (r.account_id, v_user, r.id, p_regla.id, p_a ->> 'texto');
      return 'aviso a una persona';
    when 'mandar_mensaje' then
      select * into v_ajuste from public.conta_crm_ajuste where account_id = r.account_id;
      if not coalesce(v_ajuste.mensajes_encendido, false) then
        return 'no enviado: los mensajes automáticos están apagados en esta cuenta';
      end if;
      if to_regprocedure('public.conta_crm_mandar_mensaje(uuid,text,jsonb,text)') is null then
        return 'no enviado: el envío de WhatsApp y correo aún no está instalado';
      end if;
      select count(*) into v_enviados from public.conta_crm_actividad a
       where a.account_id = r.account_id and a.tipo in ('wa_salida', 'correo_salida') and a.regla_id is not null
         and a.at > now() - interval '1 hour';
      if v_enviados >= coalesce(v_ajuste.tope_mensajes_hora, 60) then
        raise exception 'Tope de % mensajes automáticos por hora alcanzado: se reintenta más tarde.', coalesce(v_ajuste.tope_mensajes_hora, 60);
      end if;
      perform public.conta_crm_mandar_mensaje(r.id, p_a ->> 'canal', p_a -> 'plantilla', p_a ->> 'texto');
      return 'mensaje por ' || (p_a ->> 'canal');
    else
      raise exception 'Acción desconocida: %.', p_a ->> 'tipo';
  end case;
end $$;

create or replace function public.conta_crm_probar_regla(p_registro uuid, p_regla jsonb)
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare
  r public.conta_crm_registro;
  v_regla jsonb := p_regla;
  v_ficha jsonb;
  c jsonb;
  a jsonb;
  v_conds jsonb := '[]'::jsonb;
  v_acc jsonb := '[]'::jsonb;
  v_nota text;
  v_nombre text;
begin
  select * into r from public.conta_crm_registro where id = p_registro;
  if r.id is null then raise exception 'CRM: esa ficha no existe o no la puedes ver.' using errcode = 'P0002'; end if;
  if p_regla ? 'id' then
    select to_jsonb(g) into v_regla from public.conta_crm_regla g where g.id = (p_regla ->> 'id')::uuid and g.account_id = r.account_id;
    if v_regla is null then raise exception 'CRM: esa regla no existe en esta cuenta.' using errcode = 'P0002'; end if;
  end if;
  v_ficha := to_jsonb(r);
  for c in select x from jsonb_array_elements(coalesce(v_regla -> 'condiciones', '[]'::jsonb)) x loop
    v_conds := v_conds || jsonb_build_array(c || jsonb_build_object('tiene', public._conta_crm_valor(v_ficha, c ->> 'campo'),
                                                                    'cumple', public._conta_crm_cumple_una(v_ficha, c)));
  end loop;
  for a in select x from jsonb_array_elements(coalesce(v_regla -> 'acciones', '[]'::jsonb)) x loop
    v_nota := case a ->> 'tipo'
      when 'crear_tarea' then 'Crearía la tarea «' || (a ->> 'titulo') || '»'
                              || case when a ? 'dias_vence' then ' para dentro de ' || (a ->> 'dias_vence') || ' días' else '' end
                              || coalesce((select ', con la lista «' || t.nombre || '»' from public.conta_crm_tarea_plantilla t where t.id::text = a ->> 'plantilla_id' and t.archivado_at is null), '')
      when 'mover' then 'Movería la ficha a «' || coalesce((select p.nombre from public.conta_crm_paso p where p.id::text = a ->> 'paso_id'), '?') || '»'
      when 'asignar' then 'La asignaría a otra persona'
      when 'cambiar_dato' then 'Cambiaría un dato de la ficha'
      when 'esperar' then 'Esperaría ' || (a ->> 'dias') || ' días'
      when 'avisar' then case when coalesce(a ->> 'user_id', r.responsable_id::text) is null then 'No avisaría a nadie: la ficha no tiene responsable'
                              else 'Avisaría: «' || (a ->> 'texto') || '»' end
      when 'mandar_mensaje' then
        case when not coalesce((select j.mensajes_encendido from public.conta_crm_ajuste j where j.account_id = r.account_id), false)
             then 'No mandaría nada: los mensajes automáticos están apagados'
             when r.telefono is null and a ->> 'canal' = 'whatsapp' then 'No podría mandar el WhatsApp: la ficha no tiene teléfono'
             when r.correo is null and a ->> 'canal' = 'correo' then 'No podría mandar el correo: la ficha no tiene correo'
             else 'Mandaría por ' || (a ->> 'canal') || ': «' || coalesce(a ->> 'texto', 'plantilla') || '»' end
      else 'Acción desconocida' end;
    v_acc := v_acc || jsonb_build_array(jsonb_build_object('tipo', a ->> 'tipo', 'haria', v_nota));
  end loop;
  select p.nombre into v_nombre from public.conta_crm_paso p where p.id = r.paso_id;
  return jsonb_build_object(
    'ficha', jsonb_build_object('id', r.id, 'titulo', r.titulo, 'paso', v_nombre),
    'cumple', coalesce((select bool_and((x ->> 'cumple')::boolean) from jsonb_array_elements(v_conds) x), true),
    'condiciones', v_conds,
    'acciones', v_acc,
    'sin_efectos', true);
end $$;

do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
