-- cambia: public.conta_crm_canal_cola · prueba: supabase/staging/sql/20261214_crm18_colas_prueba.sql
-- cambia: public.conta_crm_canal_conversacion · prueba: supabase/staging/sql/20261214_crm18_colas_prueba.sql
-- cambia: public.conta_crm_canal_mensaje · prueba: supabase/staging/sql/20261214_crm18_colas_prueba.sql
-- cambia: public.conta_crm_registro · prueba: supabase/staging/sql/20261214_crm18_colas_prueba.sql
-- cambia: public._conta_crm_canal_cola_elegir · prueba: supabase/staging/sql/20261214_crm18_colas_prueba.sql
-- cambia: public._conta_crm_canal_wa_repartir · prueba: supabase/staging/sql/20261214_crm18_colas_prueba.sql
-- cambia: public.conta_crm_canal_wa_inteligente_guardar · prueba: supabase/staging/sql/20261214_crm18_colas_prueba.sql
-- cambia: public.conta_crm_conversacion_pasar · prueba: supabase/staging/sql/20261214_crm18_colas_prueba.sql
-- cambia: public.conta_crm_conversacion_cambiar · prueba: supabase/staging/sql/20261214_crm18_colas_prueba.sql
-- cambia: public._conta_crm_veo · prueba: supabase/staging/sql/20261214_crm18_colas_prueba.sql
--
-- supabase/migrations/20261214T1151_crm18_reparto.sql
--
-- CRM18 · Módulo 2 del mapa del CRM (Organización), PR 4: Colas y reparto, la parte que CAMBIA EN CALIENTE. La 1150
-- (que solo añade) va antes y lo explica entero. Aquí:
--   · conta_crm_canal_cola.reparto admite «libre» (la coge quien llegue primero): solo amplía, pero quitar la
--     comprobación vieja cuenta como destruir → el real va con «autorizo» = 20261214T1151_crm18_reparto.sql.
--   · Las políticas de LECTURA de conta_crm_canal_conversacion y conta_crm_canal_mensaje miran el rol: quien ve «todo»
--     de conversaciones (Administrador, Solo lectura) ve lo mismo que hoy; quien ve «lo suyo», lo suyo, lo sin dueño y
--     lo de las colas en que está; «su departamento», además lo de su gente. En producción, el 14/12: 0 conversaciones
--     con dueño y 0 roles puestos en toda la base → hoy nadie deja de ver nada; se nota al empezar a repartir.
--   · Tres disparadores nuevos: el correo que entra va a la cola de correo; la ficha nueva sin dueño, a la cola de
--     fichas (los dos, solo si el despacho tiene esa cola: hoy ninguno); y quien no ve una conversación no escribe en
--     ella (antes de guardar lo que sale escrito por una persona).
--   · Seis funciones que existen, con la misma firma: _conta_crm_canal_cola_elegir (el reparto del WhatsApp usa el
--     nuevo: pausa, límite, «libre» y encargado), _conta_crm_canal_wa_repartir (dice «la coge quien llegue primero» en
--     vez de «nadie puede escribir» cuando es a propósito), conta_crm_canal_wa_inteligente_guardar (las colas ya se
--     montan en Equipo › Colas: si no vienen, no las toca; si vienen, de la pantalla de antes, no quita las que reciben
--     algo más que WhatsApp ni la pausa de nadie), conta_crm_conversacion_pasar y conta_crm_conversacion_cambiar (solo
--     quien ve la conversación; «libre» la deja en la cola sin dueño) y _conta_crm_veo (las notas de una conversación,
--     con el mismo criterio). Se guardan antes con _respaldar_funcion.
-- Nada en el camino del pedido. El real lo lanza Julio.
--
-- Vuelta atrás: supabase/vuelta-atras/20261214T1151_crm18_reparto.down.sql.

select public._respaldar_funcion('public._conta_crm_canal_cola_elegir(uuid)', '20261214T1151_crm18_reparto');
select public._respaldar_funcion('public._conta_crm_canal_wa_repartir(uuid,text)', '20261214T1151_crm18_reparto');
select public._respaldar_funcion('public.conta_crm_canal_wa_inteligente_guardar(uuid,jsonb)', '20261214T1151_crm18_reparto');
select public._respaldar_funcion('public.conta_crm_conversacion_pasar(uuid,uuid,uuid,text)', '20261214T1151_crm18_reparto');
select public._respaldar_funcion('public.conta_crm_conversacion_cambiar(uuid,uuid,text)', '20261214T1151_crm18_reparto');
select public._respaldar_funcion('public._conta_crm_veo(text,uuid)', '20261214T1151_crm18_reparto');

-- ── 1 · El reparto admite «la coge quien llegue primero» ─────────────────────────────────────────────────────────
alter table public.conta_crm_canal_cola drop constraint if exists conta_crm_canal_cola_reparto_check;
alter table public.conta_crm_canal_cola add constraint conta_crm_canal_cola_reparto_check check (reparto in ('turnos', 'menos_carga', 'libre'));

-- ── 2 · Las políticas de lectura miran el rol ────────────────────────────────────────────────────────────────────
drop policy if exists conta_crm_canal_conversacion_leer on public.conta_crm_canal_conversacion;
create policy conta_crm_canal_conversacion_leer on public.conta_crm_canal_conversacion for select to authenticated
  using ((select public.current_user_is_admin())
    or (account_id = any ((select public.current_user_account_ids())::uuid[]) and (
      (select public._conta_crm_alcance('conversaciones')) = 'todo'
      or responsable is null or responsable = (select auth.uid())
      or cola_id = any ((select public._conta_crm_mis_colas())::uuid[])
      or responsable = any ((select public._conta_crm_mi_gente('conversaciones'))::uuid[]))));

drop policy if exists conta_crm_canal_mensaje_leer on public.conta_crm_canal_mensaje;
create policy conta_crm_canal_mensaje_leer on public.conta_crm_canal_mensaje for select to authenticated
  using ((select public.current_user_is_admin())
    or (account_id = any ((select public.current_user_account_ids())::uuid[]) and (
      (select public._conta_crm_conv_visibles()) is null
      or conversacion_id = any ((select public._conta_crm_conv_visibles())::uuid[]))));

-- ── 3 · Los disparadores ─────────────────────────────────────────────────────────────────────────────────────────
-- Quien no ve una conversación no escribe en ella (lo escrito por una persona con sesión; el servidor, sí).
create or replace function public._conta_crm_cola_t_escribir() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.direccion = 'salida' and auth.uid() is not null and new.creado_por = auth.uid()
     and not public._conta_crm_conv_veo(new.conversacion_id) then
    raise exception 'Esta conversación la lleva otra persona y tu rol no te deja verla. Pide que te la pasen.' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function public._conta_crm_cola_t_escribir() from public, anon, authenticated;

drop trigger if exists conta_crm_canal_mensaje_crm18_escribir on public.conta_crm_canal_mensaje;
create trigger conta_crm_canal_mensaje_crm18_escribir before insert on public.conta_crm_canal_mensaje
  for each row execute function public._conta_crm_cola_t_escribir();
drop trigger if exists conta_crm_canal_mensaje_crm18_correo on public.conta_crm_canal_mensaje;
create trigger conta_crm_canal_mensaje_crm18_correo after insert on public.conta_crm_canal_mensaje
  for each row execute function public._conta_crm_cola_t_correo();
drop trigger if exists conta_crm_registro_crm18_cola on public.conta_crm_registro;
create trigger conta_crm_registro_crm18_cola after insert on public.conta_crm_registro
  for each row execute function public._conta_crm_cola_t_ficha();

-- ── 4 · Las funciones que ya existían ────────────────────────────────────────────────────────────────────────────
-- El reparto del WhatsApp usa el de todas las colas (pausa, límite, «libre» y encargado).
create or replace function public._conta_crm_canal_cola_elegir(p_cola uuid)
returns uuid language sql security definer set search_path = public as $$
  select persona from public._conta_crm_cola_repartir(p_cola, true)
$$;

-- Como en la CW8; solo cambia quién da la cola (el reparto nuevo) y lo que dice cuando no da persona.
create or replace function public._conta_crm_canal_wa_repartir(p_conversacion uuid, p_texto text)
returns text language plpgsql security definer set search_path = public as $$
declare
  cv record; aj record; r record; v_persona uuid; v_cola uuid; v_motivo text; v_plano text := public._conta_crm_canal_plano(p_texto);
  v_en_horario boolean; v_ficha uuid; v_resp uuid; v_p text; v_n int := 0; v_menu_pendiente boolean; v_rep record;
begin
  select * into cv from public.conta_crm_canal_conversacion where id = p_conversacion for update;
  if cv.id is null or cv.canal <> 'whatsapp' or cv.responsable is not null then return null; end if;
  select * into aj from public.conta_crm_canal_wa_ajuste where account_id = cv.account_id and encendido;
  if aj.account_id is null then return null; end if;
  v_en_horario := public._conta_crm_canal_wa_en_horario(aj.horario);
  v_menu_pendiente := aj.menu_texto is not null and cv.menu_at is null;

  for r in select * from public.conta_crm_canal_wa_regla where account_id = cv.account_id order by orden, creado_at loop
    v_n := v_n + 1;
    if r.tipo = 'cliente_conocido' then
      v_ficha := cv.registro_id;
      if v_ficha is null and to_regprocedure('public.conta_crm_buscar_registro_por_contacto(uuid,text,text)') is not null then
        execute 'select public.conta_crm_buscar_registro_por_contacto($1, $2, null)' into v_ficha using cv.account_id, cv.contacto;
      end if;
      if v_ficha is not null then
        execute 'select responsable_id from public.conta_crm_registro where id = $1' into v_resp using v_ficha;
        if v_resp is not null and exists (select 1 from public.user_profiles up where up.account_id = cv.account_id and up.user_id = v_resp and up.active) then
          v_persona := v_resp;
          v_motivo := 'Regla ' || v_n || ': es cliente y lleva su ficha ' || public._conta_crm_canal_firma_de(cv.account_id, v_resp);
          exit;
        end if;
      end if;
    elsif r.tipo = 'palabras' then
      foreach v_p in array r.palabras loop
        v_p := btrim(public._conta_crm_canal_plano(v_p));
        continue when v_p = '';
        if (v_p ~ '^\d+$' and btrim(v_plano) ~ ('^' || v_p || '[.)]?$'))
           or (v_p !~ '^\d+$' and v_plano ~ ('\m' || regexp_replace(v_p, '([.^$*+?()\[\]{}|\\])', '\\\1', 'g') || '\M')) then
          v_cola := r.cola_id; v_motivo := 'Regla ' || v_n || ': dice «' || v_p || '»';
          exit;
        end if;
      end loop;
      exit when v_cola is not null;
    elsif r.tipo = 'fuera_horario' then
      if not v_en_horario then
        if cv.fuera_horario_at is null or cv.fuera_horario_at < now() - interval '12 hours' then
          perform public._conta_crm_canal_wa_auto(cv.account_id, cv.id, aj.fuera_horario_texto);
          update public.conta_crm_canal_conversacion set fuera_horario_at = now() where id = cv.id;
        end if;
        if r.cola_id is not null then v_cola := r.cola_id; v_motivo := 'Regla ' || v_n || ': fuera de horario'; exit; end if;
      end if;
    elsif r.tipo = 'siempre' then
      if v_menu_pendiente then
        perform public._conta_crm_canal_wa_auto(cv.account_id, cv.id, aj.menu_texto);
        update public.conta_crm_canal_conversacion set menu_at = now(), asignado_motivo = 'Esperando la respuesta al menú' where id = cv.id;
        return 'Esperando la respuesta al menú';
      end if;
      v_cola := r.cola_id; v_motivo := 'Regla ' || v_n || ': el resto';
      exit;
    end if;
  end loop;

  if v_persona is null and v_cola is null and v_menu_pendiente then
    perform public._conta_crm_canal_wa_auto(cv.account_id, cv.id, aj.menu_texto);
    update public.conta_crm_canal_conversacion set menu_at = now(), asignado_motivo = 'Esperando la respuesta al menú' where id = cv.id;
    return 'Esperando la respuesta al menú';
  end if;
  if v_persona is null and v_cola is not null then
    select * into v_rep from public._conta_crm_cola_repartir(v_cola, true);
    v_persona := v_rep.persona;
    v_motivo := v_motivo || ' → ' || (select nombre from public.conta_crm_canal_cola where id = v_cola)
             || case when v_rep.motivo like '%llegue primero%' then ' (la coge quien llegue primero)'
                     when v_rep.motivo like '%a quien la encarga%' then ' (nadie puede recibir: a quien la encarga)'
                     when v_persona is null then ' (nadie puede recibir: queda sin responsable)' else '' end;
  end if;
  if v_motivo is null then v_motivo := 'Ninguna regla encaja: queda sin responsable'; end if;
  update public.conta_crm_canal_conversacion
     set responsable = v_persona, cola_id = coalesce(v_cola, cola_id), asignado_motivo = left(v_motivo, 300), asignado_at = now(),
         aviso_persona_at = null, escalada_at = null
   where id = cv.id;
  if v_persona is not null then
    perform public._conta_crm_avisar(cv.account_id, v_persona,
      'Nueva conversación de WhatsApp para ti: ' || coalesce(nullif(btrim(cv.nombre), ''), cv.contacto), 'conversacion', cv.id, cv.registro_id);
  end if;
  return v_motivo;
end $$;

-- Los ajustes del número inteligente. Las colas se montan en Equipo › Colas: si p_datos no trae «colas», no se tocan
-- (las reglas apuntan a ellas por su id). Si las trae (la pantalla de antes), se guardan como antes, pero no se quita
-- ninguna cola que reciba algo más que WhatsApp ni la pausa de nadie.
create or replace function public.conta_crm_canal_wa_inteligente_guardar(p_cuenta uuid, p_datos jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  c jsonb; p jsonb; r jsonb; v_id uuid; v_mapa jsonb := '{}'::jsonb; v_guardadas uuid[] := '{}'; v_orden int := 0; v_cola uuid;
  v_n_colas int := 0; v_n_reglas int := 0; v_encendido boolean := coalesce((p_datos->>'encendido')::boolean, false); v_tipo text;
begin
  if not public.belongs_to_account(p_cuenta) or not public.conta_crm_canal_es_admin(p_cuenta, auth.uid()) then
    raise exception 'Solo un administrador del CRM cambia el WhatsApp del despacho.' using errcode = '42501';
  end if;
  insert into public.conta_crm_canal_wa_ajuste as a (account_id, encendido, firma, horario, fuera_horario_texto, menu_texto,
                                                    aviso_persona_min, aviso_encargado_min, cambiado_por, cambiado_at)
  values (p_cuenta, v_encendido, coalesce((p_datos->>'firma')::boolean, true),
          coalesce(p_datos->'horario', '{"dias": [1, 2, 3, 4, 5], "desde": "09:00", "hasta": "19:00", "zona": "Europe/Madrid"}'::jsonb),
          nullif(btrim(coalesce(p_datos->>'fuera_horario_texto', '')), ''), nullif(btrim(coalesce(p_datos->>'menu_texto', '')), ''),
          nullif(p_datos->>'aviso_persona_min', '')::int, nullif(p_datos->>'aviso_encargado_min', '')::int, auth.uid(), now())
  on conflict (account_id) do update set encendido = excluded.encendido, firma = excluded.firma, horario = excluded.horario,
    fuera_horario_texto = excluded.fuera_horario_texto, menu_texto = excluded.menu_texto, aviso_persona_min = excluded.aviso_persona_min,
    aviso_encargado_min = excluded.aviso_encargado_min, cambiado_por = excluded.cambiado_por, cambiado_at = excluded.cambiado_at;

  if p_datos ? 'colas' then
    for c in select * from jsonb_array_elements(coalesce(p_datos->'colas', '[]'::jsonb)) loop
      v_orden := v_orden + 1;
      if nullif(btrim(coalesce(c->>'nombre', '')), '') is null then raise exception 'Una cola no tiene nombre.' using errcode = '22023'; end if;
      if c->>'encargado' is not null and not exists (select 1 from public.user_profiles up where up.account_id = p_cuenta and up.user_id = (c->>'encargado')::uuid and up.active) then
        raise exception 'El encargado de «%» no es de tu despacho.', c->>'nombre' using errcode = '22023';
      end if;
      v_id := null;
      if c->>'id' is not null then select id into v_id from public.conta_crm_canal_cola where id = (c->>'id')::uuid and account_id = p_cuenta; end if;
      if v_id is null then
        insert into public.conta_crm_canal_cola (account_id, nombre, reparto, encargado, orden)
        values (p_cuenta, btrim(c->>'nombre'), coalesce(c->>'reparto', 'turnos'), (c->>'encargado')::uuid, v_orden) returning id into v_id;
      else
        update public.conta_crm_canal_cola set nombre = btrim(c->>'nombre'), reparto = coalesce(c->>'reparto', 'turnos'),
               encargado = (c->>'encargado')::uuid, orden = v_orden where id = v_id;
      end if;
      v_guardadas := v_guardadas || v_id;
      v_mapa := v_mapa || jsonb_build_object(coalesce(c->>'clave', c->>'id', v_id::text), v_id::text, v_id::text, v_id::text);
      delete from public.conta_crm_canal_cola_persona cp where cp.cola_id = v_id
         and not exists (select 1 from jsonb_array_elements(coalesce(c->'personas', '[]'::jsonb)) x where (x->>'user_id')::uuid = cp.user_id);
      for p in select * from jsonb_array_elements(coalesce(c->'personas', '[]'::jsonb)) loop
        if not exists (select 1 from public.user_profiles up where up.account_id = p_cuenta and up.user_id = (p->>'user_id')::uuid and up.active) then
          raise exception 'Alguien de la cola «%» no es de tu despacho.', c->>'nombre' using errcode = '22023';
        end if;
        insert into public.conta_crm_canal_cola_persona (cola_id, user_id, account_id, puede)
        values (v_id, (p->>'user_id')::uuid, p_cuenta, coalesce(p->>'puede', 'escribir')) on conflict (cola_id, user_id) do update set puede = excluded.puede;
      end loop;
      v_n_colas := v_n_colas + 1;
    end loop;
    delete from public.conta_crm_canal_cola where account_id = p_cuenta and not (id = any (v_guardadas))
       and coalesce(canales, array['whatsapp']::text[]) <@ array['whatsapp']::text[];
  end if;
  -- Las colas que ya existen también valen por su id.
  select v_mapa || coalesce(jsonb_object_agg(id::text, id::text), '{}'::jsonb) into v_mapa from public.conta_crm_canal_cola where account_id = p_cuenta;
  select count(*) into v_n_colas from public.conta_crm_canal_cola where account_id = p_cuenta;

  delete from public.conta_crm_canal_wa_regla where account_id = p_cuenta;
  v_orden := 0;
  for r in select * from jsonb_array_elements(coalesce(p_datos->'reglas', '[]'::jsonb)) loop
    v_orden := v_orden + 1;
    v_tipo := r->>'tipo';
    if v_tipo not in ('cliente_conocido', 'palabras', 'fuera_horario', 'siempre') then raise exception 'Regla % de un tipo que no existe.', v_orden using errcode = '22023'; end if;
    v_cola := nullif(v_mapa->>(r->>'cola'), '')::uuid;
    if r->>'cola' is not null and v_cola is null then raise exception 'La regla % apunta a una cola que no existe.', v_orden using errcode = '22023'; end if;
    if v_tipo in ('palabras', 'siempre') and v_cola is null then raise exception 'La regla % necesita una cola.', v_orden using errcode = '22023'; end if;
    if v_tipo = 'palabras' and coalesce(jsonb_array_length(r->'palabras'), 0) = 0 then raise exception 'La regla % no tiene palabras.', v_orden using errcode = '22023'; end if;
    insert into public.conta_crm_canal_wa_regla (account_id, orden, tipo, palabras, cola_id)
    values (p_cuenta, v_orden, v_tipo,
            coalesce((select array_agg(btrim(x)) from jsonb_array_elements_text(coalesce(r->'palabras', '[]'::jsonb)) x where btrim(x) <> ''), '{}'), v_cola);
    v_n_reglas := v_n_reglas + 1;
  end loop;

  return jsonb_build_object('ok', true, 'texto',
    'Guardado: ' || v_n_colas || case when v_n_colas = 1 then ' cola y ' else ' colas y ' end || v_n_reglas
    || case when v_n_reglas = 1 then ' regla. ' else ' reglas. ' end
    || case when v_encendido then 'El reparto está encendido: lo nuevo que entre se reparte con estas reglas.' else 'El reparto está apagado: nada se reparte solo.' end);
end $$;

-- Pasar una conversación a otra cola o persona, con nota interna. Solo quien la ve. A una cola «libre», queda en la
-- cola sin dueño (la coge quien llegue primero).
create or replace function public.conta_crm_conversacion_pasar(p_conversacion uuid, p_cola uuid default null, p_persona uuid default null, p_nota text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare cv record; v_persona uuid := p_persona; v_cola_nombre text; v_quien text; v_a text; v_rep record;
begin
  select * into cv from public.conta_crm_canal_conversacion where id = p_conversacion;
  if cv.id is null or not public.belongs_to_account(cv.account_id) then raise exception 'Esa conversación no es de tu cuenta.' using errcode = '42501'; end if;
  if not public._conta_crm_conv_veo(cv.id) then raise exception 'Esta conversación la lleva otra persona y tu rol no te deja verla.' using errcode = '42501'; end if;
  if p_cola is null and p_persona is null then raise exception 'Di a qué cola o a qué persona la pasas.' using errcode = '22023'; end if;
  if p_cola is not null then
    select nombre into v_cola_nombre from public.conta_crm_canal_cola where id = p_cola and account_id = cv.account_id;
    if v_cola_nombre is null then raise exception 'Esa cola no es de tu despacho.' using errcode = '22023'; end if;
  end if;
  if v_persona is not null and not exists (select 1 from public.user_profiles up where up.account_id = cv.account_id and up.user_id = v_persona and up.active) then
    raise exception 'Esa persona no es de tu despacho.' using errcode = '22023';
  end if;
  if v_persona is null then select * into v_rep from public._conta_crm_cola_repartir(p_cola, true); v_persona := v_rep.persona; end if;
  v_quien := public._conta_crm_canal_firma_de(cv.account_id, auth.uid());
  v_a := coalesce(public._conta_crm_canal_firma_de(cv.account_id, v_persona), 'nadie') || coalesce(' (' || v_cola_nombre || ')', '');
  if v_persona is null then v_a := coalesce(v_cola_nombre, '') || ' (sin dueño: la coge quien llegue primero)'; end if;
  update public.conta_crm_canal_conversacion
     set responsable = v_persona, cola_id = coalesce(p_cola, cola_id), asignado_motivo = left('Pasada por ' || v_quien, 300),
         asignado_at = now(), aviso_persona_at = null, escalada_at = null
   where id = cv.id;
  insert into public.conta_crm_comentario (account_id, objeto, objeto_id, tipo, autor_id, texto)
  values (cv.account_id, 'conversacion', cv.id, 'sistema', auth.uid(), left(v_quien || ' la ha pasado a ' || v_a || '.', 20000));
  if nullif(btrim(coalesce(p_nota, '')), '') is not null then
    insert into public.conta_crm_comentario (account_id, objeto, objeto_id, tipo, autor_id, texto)
    values (cv.account_id, 'conversacion', cv.id, 'mensaje', auth.uid(), left(btrim(p_nota), 20000));
  end if;
  if v_persona is not null then
    perform public._conta_crm_avisar(cv.account_id, v_persona,
      v_quien || ' te ha pasado la conversación con ' || coalesce(nullif(btrim(cv.nombre), ''), cv.contacto)
      || coalesce(': ' || nullif(btrim(coalesce(p_nota, '')), ''), ''), 'conversacion', cv.id, cv.registro_id);
  end if;
  return jsonb_build_object('ok', true, 'texto', 'Pasada a ' || v_a || '.' || case when v_persona is not null then ' Le ha llegado un aviso.' else '' end);
end $$;

-- Cambiar responsable o estado: solo quien ve la conversación (cogerla de una cola es ponerse de responsable).
create or replace function public.conta_crm_conversacion_cambiar(p_conversacion uuid, p_responsable uuid default null, p_estado text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v record;
begin
  select * into v from public.conta_crm_canal_conversacion where id = p_conversacion;
  if v.id is null or not public.belongs_to_account(v.account_id) then raise exception 'Esa conversación no es de tu cuenta.' using errcode = '42501'; end if;
  if not public._conta_crm_conv_veo(v.id) then raise exception 'Esta conversación la lleva otra persona y tu rol no te deja verla.' using errcode = '42501'; end if;
  if p_estado is not null and p_estado not in ('sin_contestar', 'contestada', 'cerrada') then raise exception 'Estado que no vale: %.', p_estado using errcode = '22023'; end if;
  if p_responsable is not null and not exists (select 1 from public.user_profiles up where up.account_id = v.account_id and up.user_id = p_responsable and up.active) then
    raise exception 'Esa persona no es de tu cuenta.' using errcode = '22023';
  end if;
  update public.conta_crm_canal_conversacion set responsable = coalesce(p_responsable, responsable), estado = coalesce(p_estado, estado),
         asignado_motivo = case when p_responsable is not null and v.responsable is null and p_responsable = auth.uid() and v.cola_id is not null
                                then left('La ha cogido ' || public._conta_crm_canal_firma_de(v.account_id, auth.uid()), 300) else asignado_motivo end
   where id = p_conversacion;
  return jsonb_build_object('ok', true, 'texto', case
    when p_estado = 'cerrada' then 'Conversación cerrada.'
    when p_responsable is not null and p_responsable = auth.uid() and v.responsable is null then 'Es tuya: ya no la ve como libre el resto de la cola.'
    when p_responsable is not null then 'Responsable cambiado.'
    else 'Conversación al día.' end);
end $$;

-- Lo que ve quien llama (para comentarios, archivos y lecturas): las conversaciones, con el criterio del rol.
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
  return false;
end $$;
