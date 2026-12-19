-- cambia: public._conta_crm_plantilla_vence · prueba: supabase/staging/sql/20261219_crmt2_comunidad_despacho_prueba.sql
-- cambia: public.conta_crm_tarea_lanzar · prueba: supabase/staging/sql/20261219_crmt2_comunidad_despacho_prueba.sql
--   (las dos nacen en la 2330 de esta misma tanda: en producción todavía no existen; se declaran por staging, donde la
--    2330 ya se aplicó de verdad. Misma firma, mismas columnas de salida.)
--
-- supabase/migrations/20261219T0020_crmt2_habiles_comunidad.sql
--
-- T2 · J4: el cálculo de días hábiles lee la comunidad del despacho (conta_despacho_festivos, 0015). Dos cambios, y nada
-- más, sobre lo de la 2330:
--   · _conta_crm_plantilla_vence: si el ancla no dice «ambito», usa el que llega en p_datos; si tampoco, ES-MD.
--   · conta_crm_tarea_lanzar: le pasa la comunidad del despacho (_conta_crm_comunidad_de) y no la deja llegar a
--     conta_crm_tarea_crear.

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
  -- J4: la del ancla si la trae; si no, la del despacho (la pone conta_crm_tarea_lanzar en p_datos); si no, ES-MD.
  v_ambito := coalesce(v_ancla ->> 'ambito', nullif(p_datos ->> 'ambito', ''), 'ES-MD');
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
    -- J4: los festivos de la comunidad del despacho (conta_despacho_festivos, 0015).
    v_vence := public._conta_crm_plantilla_vence(c -> 'ancla', (c ->> 'dias_vence')::int,
                                                 d || jsonb_build_object('ambito', public._conta_crm_comunidad_de(p_cuenta)));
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
    || (d - 'puntos' - 'vence_at' - 'responsable_id' - 'variables' - 'fecha_base' - 'party_id' - 'titulo' - 'detalle' - 'ambito'));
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
