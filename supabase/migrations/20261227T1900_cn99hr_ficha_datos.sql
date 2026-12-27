-- supabase/migrations/20261227T1900_cn99hr_ficha_datos.sql
--
-- La ficha del trabajador enseña y deja cambiar todo lo que se guarda en el alta (ALT1a–c), con historial.
--
--   1. lab_ficha_datos(persona): las filas tal cual (persona, contrato, condición vigente, 145, conceptos) y el historial.
--   2. lab_ficha_guardar(persona, cambios): {persona:{…}, contrato:{…}, condicion:{…}, modelo_145:{…}, conceptos:[…]}.
--      Solo las columnas de las listas de abajo. Cada dato cambiado deja su línea en lab_cambio (antes y después).
--      La condición, el salario y el 145 no se pisan: si vienen de antes de hoy, se cierran y se abre otra con fecha de hoy.
--
-- Permisos: los de la ficha de siempre. Permiso de Laboral (current_user_ve_laboral) Y poder ver a la persona
-- (current_user_ve_persona, que respeta las empresas de cada usuario). No da accesos ni toca cuotas.
--
-- SOLO AÑADE: funciones nuevas. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261227T1900_cn99hr_ficha_datos.down.sql

create or replace function public._lab_ficha_puede(p_employee uuid) returns public.employees
language plpgsql stable security definer set search_path = public as $$
declare e public.employees;
begin
  select * into e from public.employees where id = p_employee;
  if e.id is null or not coalesce(public.current_user_ve_persona(e.id, e.account_id), false)
     or not coalesce(public.current_user_ve_laboral(e.account_id), false) then
    raise exception 'NO_AUTORIZADO' using errcode = '42501', hint = 'Estos datos los ve y los cambia quien tiene el permiso de Laboral.';
  end if;
  return e;
end $$;
revoke all on function public._lab_ficha_puede(uuid) from public, anon, authenticated;

-- El contrato que manda, igual que lab_ficha: el vigente más reciente; si no hay, el último.
create or replace function public._lab_contrato_de(p_employee uuid) returns public.lab_contrato
language sql stable security definer set search_path = public as $$
  select * from public.lab_contrato where employee_id = p_employee
   order by (fecha_baja is null) desc, fecha_alta desc nulls last limit 1
$$;
revoke all on function public._lab_contrato_de(uuid) from public, anon, authenticated;

create or replace function public.lab_ficha_datos(p_employee_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  e public.employees; k public.lab_contrato; cc public.lab_contrato_condicion;
begin
  e := public._lab_ficha_puede(p_employee_id);
  k := public._lab_contrato_de(e.id);
  if k.id is not null then
    select * into cc from public.lab_contrato_condicion where contrato_id = k.id order by vigente_desde desc limit 1;
  end if;
  return jsonb_build_object(
    'persona', coalesce((select to_jsonb(p) - 'account_id' - 'lote_id' - 'fila_n' from public.lab_persona p where p.employee_id = e.id), '{}'::jsonb)
               || jsonb_build_object('name', e.name, 'dni', e.dni, 'birth_date', e.birth_date, 'phone', e.phone, 'email', e.email),
    'empresa', e.company_id,
    'contrato', case when k.id is null then null else to_jsonb(k) - 'account_id' - 'lote_id' - 'fila_n' end,
    'condicion', case when cc.id is null then null else to_jsonb(cc) - 'account_id' - 'lote_id' - 'fila_n' end,
    'modelo_145', (select to_jsonb(m) - 'account_id' from public.lab_modelo_145 m where m.employee_id = e.id order by m.efecto_desde desc, m.created_at desc limit 1),
    'conceptos', (select coalesce(jsonb_agg(jsonb_build_object('codigo', p.concepto_codigo, 'nombre', p.concepto_nombre, 'importe', p.importe,
                                                               'periodicidad', p.periodicidad, 'origen', p.origen) order by p.concepto_codigo), '[]')
                    from public.lab_persona_concepto p where p.employee_id = e.id and p.vigente_hasta is null),
    'historial', (select coalesce(jsonb_agg(x.j order by x.cuando desc), '[]') from (
        select c.cuando, jsonb_build_object('id', c.id, 'campo', c.campo, 'tabla', c.tabla, 'antes', c.antes, 'despues', c.despues,
                 'fecha_efecto', c.fecha_efecto, 'motivo', c.motivo, 'cuando', c.cuando,
                 'quien', (select up.display_name from public.user_profiles up where up.user_id = c.quien and up.account_id = c.account_id limit 1)) as j
          from public.lab_cambio c where c.employee_id = e.id and c.account_id = e.account_id
         order by c.cuando desc limit 200) x));
end $$;
revoke all on function public.lab_ficha_datos(uuid) from public, anon;
grant execute on function public.lab_ficha_datos(uuid) to authenticated;

-- De un objeto de cambios se queda con las columnas permitidas; el texto vacío es «sin dato».
create or replace function public._lab_ficha_limpia(p jsonb, p_vale text[]) returns jsonb
language plpgsql immutable as $$
declare r jsonb := '{}'; k text; v jsonb;
begin
  if p is null or jsonb_typeof(p) = 'null' then return r; end if;
  if jsonb_typeof(p) <> 'object' then raise exception 'DATOS_MAL_FORMADOS' using errcode = '22023'; end if;
  for k, v in select * from jsonb_each(p) loop
    if not k = any (p_vale) then raise exception 'CAMPO_NO_PERMITIDO: %', k using errcode = '22023'; end if;
    if jsonb_typeof(v) = 'string' then
      v := case when btrim(v #>> '{}') = '' then 'null'::jsonb else to_jsonb(btrim(v #>> '{}')) end;
    end if;
    r := r || jsonb_build_object(k, v);
  end loop;
  return r;
end $$;
revoke all on function public._lab_ficha_limpia(jsonb, text[]) from public, anon, authenticated;

-- Escribe en una fila las columnas de p_nuevo que cambian y deja cada una en el historial. Devuelve las que han cambiado.
-- p_tabla y las columnas salen SIEMPRE de las listas de lab_ficha_guardar, nunca de quien llama.
create or replace function public._lab_ficha_escribir(p_tabla text, p_clave text, p_id uuid, p_nuevo jsonb, p_account uuid, p_employee uuid, p_efecto date)
returns text[] language plpgsql security definer set search_path = public as $$
declare v_antes jsonb; v_despues jsonb; v_cols text[]; v_set text;
begin
  if p_nuevo = '{}'::jsonb then return '{}'; end if;
  execute format('select to_jsonb(t) from public.%I t where t.%I = $1 for update', p_tabla, p_clave) into v_antes using p_id;
  execute format('select to_jsonb(jsonb_populate_record(t, $2)) from public.%I t where t.%I = $1', p_tabla, p_clave) into v_despues using p_id, p_nuevo;
  select coalesce(array_agg(k order by k), '{}') into v_cols from jsonb_object_keys(p_nuevo) k where (v_antes -> k) is distinct from (v_despues -> k);
  if cardinality(v_cols) = 0 then return v_cols; end if;
  select string_agg(format('%I = n.%I', c, c), ', ') into v_set from unnest(v_cols) c;
  execute format('update public.%I t set %s from (select (jsonb_populate_record(x, $2)).* from public.%I x where x.%I = $1) n where t.%I = $1',
                 p_tabla, v_set, p_tabla, p_clave, p_clave) using p_id, p_nuevo;
  insert into public.lab_cambio (account_id, employee_id, tabla, registro_id, campo, antes, despues, fecha_efecto, motivo, quien)
  select p_account, p_employee, p_tabla, p_id, c,
         case when c like 'iban%' and c <> 'iban_fijo_principal' and v_antes ->> c is not null then to_jsonb('…' || right(v_antes ->> c, 4)) else v_antes -> c end,
         case when c like 'iban%' and c <> 'iban_fijo_principal' and v_despues ->> c is not null then to_jsonb('…' || right(v_despues ->> c, 4)) else v_despues -> c end,
         p_efecto, 'Cambiado en la ficha', auth.uid()
    from unnest(v_cols) c;
  return v_cols;
end $$;
revoke all on function public._lab_ficha_escribir(text, text, uuid, jsonb, uuid, uuid, date) from public, anon, authenticated;

create or replace function public.lab_ficha_guardar(p_employee_id uuid, p_cambios jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  e public.employees; k public.lab_contrato; cc public.lab_contrato_condicion; m public.lab_modelo_145;
  d jsonb := coalesce(p_cambios, '{}'::jsonb);
  v_hoy date := (now() at time zone 'Europe/Madrid')::date;
  j_emp jsonb; j_per jsonb; j_con jsonb; j_cond jsonb; j_145 jsonb; j_extra jsonb; v_faltan jsonb := '[]';
  t text; n int := 0; v_cols text[]; v_todo text[] := '{}'; v_efecto date; v_id uuid; v_alta_antes date; c jsonb; v_antes jsonb; v_nuevos jsonb;
begin
  e := public._lab_ficha_puede(p_employee_id);
  -- Cambiar pide lo mismo que dar de alta: sin límites de acceso, o el perfil Laboral con nivel de cambiar en su empresa.
  if not (coalesce(public._acc_libre(), false) or coalesce(public._lab_puede(e.account_id, e.company_id, 2), false)) then
    raise exception 'NO_AUTORIZADO' using errcode = '42501', hint = 'Puedes verlo, pero no cambiarlo.';
  end if;
  if jsonb_typeof(d) <> 'object' or exists (select 1 from jsonb_object_keys(d) x where x not in ('persona', 'contrato', 'condicion', 'modelo_145', 'conceptos'))
     or (d ? 'conceptos' and jsonb_typeof(d -> 'conceptos') <> 'array') then
    raise exception 'DATOS_MAL_FORMADOS' using errcode = '22023';
  end if;
  perform 1 from public.employees where id = e.id for update;  -- de uno en uno
  k := public._lab_contrato_de(e.id);

  j_per := public._lab_ficha_limpia(d -> 'persona', array['name','dni','birth_date','phone','email','photo',
    'naf','iban','iban2','iban3','iban_fijo_principal','cuenta_contable','nacionalidad','sexo','nivel_formativo','domicilio','cp','poblacion','provincia',
    'discapacidad','tipo_via','via_numero','via_escalera','via_piso','via_puerta','municipio_codigo','nombre_pila','apellido1','apellido2','documento_tipo',
    'no_residente','telefono_fijo','estado_civil','estudios','profesion','autonomo']);
  j_con := public._lab_ficha_limpia(d -> 'contrato', array['clave','descripcion','fecha_alta','fecha_fin_prevista','periodo_prueba_dias','antiguedad_reconocida',
    'oficina_empleo','sepe_emitido_el','sepe_presentado_el','sepe_identificador','funciones','antiguedad_tope','antiguedad_pct','antiguedad_solo_trabajado','motivo_temporal']);
  j_cond := public._lab_ficha_limpia(d -> 'condicion', array['grupo_cotizacion','cno','categoria','puesto','convenio_codigo','cuenta_cotizacion','location_id',
    'jornada','coef_parcial','horas_semana','pagas_anuales','pagas_prorrateadas','bonificaciones','ocupacion_at','tipo_contratacion','colectivo','pluriempleo',
    'guarda_legal','cotizacion_especial','hijo_autonomo','irpf_min_pct','irpf_max_pct','horario']);
  j_145 := public._lab_ficha_limpia(d -> 'modelo_145', array['situacion_familiar','nif_conyuge','discapacidad','movilidad_geografica','hijos','ascendientes',
    'pension_compensatoria','anualidades_alimentos','prestamo_vivienda','tipo_voluntario_pct','ejercicio','ceuta_melilla_palma','rentas_irregulares',
    'otros_gastos','prevision_retribucion']);

  -- ── Comprobaciones (las mismas que el alta) ──
  if j_per ? 'name' and j_per ->> 'name' is null then v_faltan := v_faltan || jsonb_build_object('campo', 'name', 'mensaje', 'El nombre no puede quedar vacío.'); end if;
  if j_per ->> 'dni' is not null then
    j_per := j_per || jsonb_build_object('dni', upper(regexp_replace(j_per ->> 'dni', '[^0-9A-Za-z]', '', 'g')));
    if j_per ->> 'dni' is distinct from upper(regexp_replace(coalesce(e.dni, ''), '[^0-9A-Za-z]', '', 'g')) then
      if coalesce(j_per ->> 'documento_tipo', (select documento_tipo from public.lab_persona where employee_id = e.id), 'nif') <> 'pasaporte'
         and not public._lab_nif_valido(j_per ->> 'dni') then
        v_faltan := v_faltan || jsonb_build_object('campo', 'dni', 'mensaje', 'El NIF no es válido: revisa los números y la letra.');
      elsif exists (select 1 from public.employees x where x.account_id = e.account_id and x.company_id is not distinct from e.company_id and x.id <> e.id
                      and upper(regexp_replace(coalesce(x.dni, ''), '[^0-9A-Za-z]', '', 'g')) = j_per ->> 'dni') then
        v_faltan := v_faltan || jsonb_build_object('campo', 'dni', 'mensaje', 'Ese NIF ya es de otra persona de la empresa.');
      end if;
    end if;
  elsif j_per ? 'dni' then
    v_faltan := v_faltan || jsonb_build_object('campo', 'dni', 'mensaje', 'El NIF no puede quedar vacío.');
  end if;
  foreach t in array array['iban','iban2','iban3'] loop
    if j_per ->> t is not null then
      j_per := j_per || jsonb_build_object(t, upper(regexp_replace(j_per ->> t, '[^A-Za-z0-9]', '', 'g')));
      if not public._lab_iban_valido(j_per ->> t) then v_faltan := v_faltan || jsonb_build_object('campo', t, 'mensaje', 'Ese IBAN no es válido: revisa las cifras.'); end if;
    end if;
  end loop;
  if j_per ->> 'discapacidad' is not null and not coalesce(public._lab_num_finito(j_per ->> 'discapacidad') between 0 and 100, false) then
    v_faltan := v_faltan || jsonb_build_object('campo', 'discapacidad', 'mensaje', 'La discapacidad es un porcentaje entre 0 y 100.');
  end if;
  -- Listas, horario y bonificaciones: la comprobación del alta. Los conceptos, aquí (incluido el salario base).
  v_faltan := v_faltan || public._lab_alta_extra_faltan(jsonb_build_object('condicion', j_cond - 'irpf_min_pct' - 'irpf_max_pct'));
  if d ? 'conceptos' and (jsonb_array_length(d -> 'conceptos') > 60 or exists (select 1 from jsonb_array_elements(d -> 'conceptos') q
       where jsonb_typeof(q) <> 'object' or nullif(btrim(coalesce(q ->> 'nombre', '')), '') is null
          or not coalesce(public._lab_num_finito(q ->> 'importe') >= 0, false)
          or coalesce(q ->> 'periodicidad', 'mes') not in ('mes', 'paga') or coalesce(q ->> 'origen', 'pactado') not in ('pactado', 'convenio'))) then
    v_faltan := v_faltan || jsonb_build_object('campo', 'conceptos', 'mensaje', 'Cada concepto necesita nombre, importe (sin negativos) y si es al mes o por paga.');
  end if;
  -- Números sin negativos, síes y noes.
  for t, c in select x.k, x.v from jsonb_each(j_per || j_con || j_cond || j_145) x(k, v) where x.v <> 'null'::jsonb loop
    if t in ('iban_fijo_principal','periodo_prueba_dias','antiguedad_pct','coef_parcial','horas_semana','pagas_anuales','irpf_min_pct','irpf_max_pct',
             'pension_compensatoria','anualidades_alimentos','tipo_voluntario_pct','rentas_irregulares','otros_gastos','prevision_retribucion','ejercicio','situacion_familiar')
       and not coalesce(public._lab_num_finito(c #>> '{}') >= 0, false) then
      v_faltan := v_faltan || jsonb_build_object('campo', t, 'mensaje', 'Hay un número mal escrito o negativo.');
    elsif t in ('no_residente','autonomo','antiguedad_solo_trabajado','pagas_prorrateadas','pluriempleo','guarda_legal','cotizacion_especial','hijo_autonomo','movilidad_geografica','prestamo_vivienda')
       and (c #>> '{}') not in ('true', 'false') then
      v_faltan := v_faltan || jsonb_build_object('campo', t, 'mensaje', 'Ese dato es sí o no.');
    elsif t = 'horas_semana' and public._lab_num_finito(c #>> '{}') > 60 then
      v_faltan := v_faltan || jsonb_build_object('campo', t, 'mensaje', 'Las horas a la semana no pueden pasar de 60.');
    elsif t in ('tipo_voluntario_pct') and public._lab_num_finito(c #>> '{}') > 100 then
      v_faltan := v_faltan || jsonb_build_object('campo', t, 'mensaje', 'El tipo voluntario está entre 0 y 100.');
    end if;
  end loop;
  if j_con ->> 'clave' is not null and j_con ->> 'clave' is distinct from k.clave
     and not exists (select 1 from public.lab_catalogo x where x.catalogo = 'contrato' and x.codigo = j_con ->> 'clave') then
    v_faltan := v_faltan || jsonb_build_object('campo', 'clave', 'mensaje', 'Esa clave de contrato no está en el catálogo.');
  end if;
  if (j_con ? 'fecha_alta' and j_con ->> 'fecha_alta' is null) then v_faltan := v_faltan || jsonb_build_object('campo', 'fecha_alta', 'mensaje', 'Falta la fecha de alta.'); end if;
  for t in select x from unnest(array[j_per ->> 'birth_date', j_con ->> 'fecha_alta', j_con ->> 'fecha_fin_prevista', j_con ->> 'antiguedad_reconocida',
                                      j_con ->> 'sepe_emitido_el', j_con ->> 'sepe_presentado_el', j_con ->> 'antiguedad_tope']) x where x is not null loop
    if public._lab_fecha_iso(t) is null then v_faltan := v_faltan || jsonb_build_object('campo', 'fecha', 'mensaje', 'Hay una fecha mal escrita (' || t || ').'); end if;
  end loop;
  if (j_con <> '{}'::jsonb or j_cond <> '{}'::jsonb or d ? 'conceptos') and k.id is null then
    v_faltan := v_faltan || jsonb_build_object('campo', 'contrato', 'mensaje', 'No tiene contrato en Sumied: esos datos no se pueden guardar.');
  end if;
  if jsonb_array_length(v_faltan) > 0 then return jsonb_build_object('ok', false, 'faltan', v_faltan); end if;

  if k.id is not null then
    select * into cc from public.lab_contrato_condicion where contrato_id = k.id order by vigente_desde desc limit 1;
    -- Las fechas, como quedarían.
    declare
      f_alta date := coalesce((j_con ->> 'fecha_alta')::date, k.fecha_alta);
      f_fin date := case when j_con ? 'fecha_fin_prevista' then (j_con ->> 'fecha_fin_prevista')::date else k.fecha_fin_prevista end;
      f_ant date := case when j_con ? 'antiguedad_reconocida' then (j_con ->> 'antiguedad_reconocida')::date else k.antiguedad_reconocida end;
      f_nac date := case when j_per ? 'birth_date' then (j_per ->> 'birth_date')::date else e.birth_date end;
      f_clave text := case when j_con ? 'clave' then j_con ->> 'clave' else k.clave end;
      v_campo text; v_msg text;
    begin
      if (j_con ? 'fecha_alta' or j_con ? 'fecha_fin_prevista') and f_fin < f_alta then v_campo := 'fecha_fin_prevista'; v_msg := 'El fin del contrato no puede ser anterior al alta.';
      elsif (j_con ? 'fecha_fin_prevista' or j_con ? 'clave') and f_fin is not null and f_clave ~ '^[12]' then v_campo := 'fecha_fin_prevista'; v_msg := 'Un contrato indefinido no tiene fecha de fin.';
      elsif (j_con ? 'antiguedad_reconocida') and f_ant > f_alta then v_campo := 'antiguedad_reconocida'; v_msg := 'La antigüedad no puede ser posterior al alta.';
      elsif (j_per ? 'birth_date' or j_con ? 'fecha_alta') and f_nac >= f_alta then v_campo := 'birth_date'; v_msg := 'El nacimiento tiene que ser anterior al alta.';
      elsif f_alta is distinct from k.fecha_alta and (f_alta > k.fecha_baja
          or exists (select 1 from public.lab_contrato_condicion x where x.contrato_id = k.id and x.vigente_desde <> k.fecha_alta and x.vigente_desde <= f_alta)
          or exists (select 1 from public.lab_contrato_condicion x where x.contrato_id = k.id and x.vigente_desde = k.fecha_alta and x.vigente_hasta < f_alta)
          or exists (select 1 from public.lab_persona_concepto x where x.contrato_id = k.id and x.vigente_hasta < f_alta)) then
        v_campo := 'fecha_alta'; v_msg := 'Con esa fecha de alta se perdería lo que ya pasó después (cambios o baja). No se ha cambiado.';
      end if;
      if v_campo is not null then
        return jsonb_build_object('ok', false, 'faltan', jsonb_build_array(jsonb_build_object('campo', v_campo, 'mensaje', v_msg)));
      end if;
    end;
    if k.fecha_baja is not null and (j_cond <> '{}'::jsonb or d ? 'conceptos') then
      return jsonb_build_object('ok', false, 'faltan', jsonb_build_array(jsonb_build_object('campo', 'contrato', 'mensaje', 'Está de baja: su puesto, jornada y salario ya no se cambian.')));
    end if;
  end if;
  if j_cond ->> 'location_id' is not null and not exists (select 1 from public.locations l where l.id = (j_cond ->> 'location_id')::uuid
        and l.account_id = e.account_id and (l.company_id is null or l.company_id = e.company_id)) then
    raise exception 'CENTRO_AJENO' using errcode = '42501';
  end if;
  if j_cond ->> 'convenio_codigo' is not null and not exists (select 1 from public.lab_convenio v where v.account_id = e.account_id and v.codigo = j_cond ->> 'convenio_codigo') then
    raise exception 'SIN_CONVENIO' using errcode = '22023';
  end if;
  if j_cond ->> 'categoria' is not null and (j_cond ->> 'categoria') is distinct from cc.categoria
     and coalesce(case when j_cond ? 'convenio_codigo' then j_cond ->> 'convenio_codigo' else cc.convenio_codigo end, '') <> ''
     and exists (select 1 from public.lab_convenio_tabla x where x.account_id = e.account_id
                  and x.convenio_codigo = case when j_cond ? 'convenio_codigo' then j_cond ->> 'convenio_codigo' else cc.convenio_codigo end)
     and not exists (select 1 from public.lab_convenio_tabla x where x.account_id = e.account_id and x.categoria = j_cond ->> 'categoria'
                  and x.convenio_codigo = case when j_cond ? 'convenio_codigo' then j_cond ->> 'convenio_codigo' else cc.convenio_codigo end) then
    raise exception 'CATEGORIA_DESCONOCIDA' using errcode = '22023';
  end if;

  -- ── La foto: se guarda, pero en el historial solo que ha cambiado ──
  if j_per ? 'photo' then
    if j_per ->> 'photo' is not null and ((j_per ->> 'photo') !~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$' or length(j_per ->> 'photo') > 400000) then
      return jsonb_build_object('ok', false, 'faltan', jsonb_build_array(jsonb_build_object('campo', 'foto', 'mensaje', 'La foto no es una imagen o pesa demasiado.')));
    end if;
    if j_per ->> 'photo' is distinct from e.photo then
      update public.employees set photo = j_per ->> 'photo', updated_at = now() where id = e.id;
      insert into public.lab_cambio (account_id, employee_id, tabla, registro_id, campo, fecha_efecto, motivo, quien)
      values (e.account_id, e.id, 'employees', e.id, 'photo', v_hoy, 'Cambiado en la ficha', auth.uid());
      v_todo := v_todo || 'photo'::text;
    end if;
    j_per := j_per - 'photo';
  end if;

  -- ── La persona ──
  j_emp := '{}';
  foreach t in array array['name','dni','birth_date','phone','email'] loop
    if j_per ? t then j_emp := j_emp || jsonb_build_object(t, case when t in ('phone', 'email') then to_jsonb(coalesce(j_per ->> t, '')) else j_per -> t end); end if;
  end loop;
  j_per := j_per - array['name','dni','birth_date','phone','email'];
  v_todo := v_todo || public._lab_ficha_escribir('employees', 'id', e.id, j_emp, e.account_id, e.id, v_hoy);
  if j_per <> '{}'::jsonb then
    insert into public.lab_persona (employee_id, account_id) values (e.id, e.account_id) on conflict (employee_id) do nothing;
    v_cols := public._lab_ficha_escribir('lab_persona', 'employee_id', e.id, j_per, e.account_id, e.id, v_hoy);
    if cardinality(v_cols) > 0 then update public.lab_persona set updated_at = now() where employee_id = e.id; end if;
    v_todo := v_todo || v_cols;
  end if;

  -- ── El contrato ──
  if k.id is not null then
    v_alta_antes := k.fecha_alta;
    v_cols := public._lab_ficha_escribir('lab_contrato', 'id', k.id, j_con, e.account_id, e.id, v_hoy);
    v_todo := v_todo || v_cols;
    if cardinality(v_cols) > 0 then
      update public.lab_contrato set updated_at = now() where id = k.id;
      select * into k from public.lab_contrato where id = k.id;
      -- Si cambia el alta, lo que empezaba ese día empieza el nuevo.
      if 'fecha_alta' = any (v_cols) then
        update public.lab_contrato_condicion set vigente_desde = k.fecha_alta where contrato_id = k.id and vigente_desde = v_alta_antes;
        update public.lab_persona_concepto set vigente_desde = k.fecha_alta where contrato_id = k.id and vigente_desde = v_alta_antes;
        update public.lab_modelo_145 set efecto_desde = k.fecha_alta where employee_id = e.id and efecto_desde = v_alta_antes;
        if k.fecha_baja is null then update public.employees set start_date = k.fecha_alta, updated_at = now() where id = e.id; end if;
        select * into cc from public.lab_contrato_condicion where contrato_id = k.id order by vigente_desde desc limit 1;
      end if;
      if 'periodo_prueba_dias' = any (v_cols) then update public.employees set trial_period_days = k.periodo_prueba_dias, updated_at = now() where id = e.id; end if;
    end if;
    v_efecto := greatest(v_hoy, coalesce(k.fecha_alta, v_hoy));

    -- ── La condición: no se pisa lo de antes ──
    if j_cond <> '{}'::jsonb then
      if j_cond ? 'bonificaciones' and jsonb_typeof(j_cond -> 'bonificaciones') = 'null' then j_cond := j_cond || '{"bonificaciones": []}'; end if;
      -- Si el convenio nuevo no tiene su categoría, se queda sin ella.
      if j_cond ? 'convenio_codigo' and not j_cond ? 'categoria' and (j_cond ->> 'convenio_codigo') is distinct from cc.convenio_codigo then
        j_cond := j_cond || '{"categoria": null}';
      end if;
      if cc.id is null then
        insert into public.lab_contrato_condicion (account_id, contrato_id, vigente_desde) values (e.account_id, k.id, coalesce(k.fecha_alta, v_hoy)) returning * into cc;
      end if;
      -- ¿Cambia algo de verdad?
      if to_jsonb(jsonb_populate_record(cc, j_cond)) is distinct from to_jsonb(cc) then
        if cc.vigente_desde < v_efecto then
          update public.lab_contrato_condicion set vigente_hasta = v_efecto - 1 where id = cc.id;
          v_id := gen_random_uuid();
          insert into public.lab_contrato_condicion
          select * from jsonb_populate_record(cc, jsonb_build_object('id', v_id, 'vigente_desde', v_efecto, 'vigente_hasta', null,
                                                                      'motivo', 'Cambiado en la ficha', 'lote_id', null, 'fila_n', null));
        else
          v_id := cc.id;
        end if;
        v_cols := public._lab_ficha_escribir('lab_contrato_condicion', 'id', v_id, j_cond, e.account_id, e.id, v_efecto);
        -- La descripción de antes y el centro de Cegid ya no valen si cambia el dato.
        if 'grupo_cotizacion' = any (v_cols) then update public.lab_contrato_condicion set grupo_desc = null where id = v_id; end if;
        if 'location_id' = any (v_cols) then update public.lab_contrato_condicion set centro_cegid = null where id = v_id; end if;
        v_todo := v_todo || v_cols;
        select * into cc from public.lab_contrato_condicion where id = v_id;
        if 'location_id' = any (v_cols) then update public.employees set location_id = cc.location_id, updated_at = now() where id = e.id; end if;
        if 'puesto' = any (v_cols) then update public.employees set position = coalesce(cc.puesto, ''), updated_at = now() where id = e.id; end if;
        if 'horas_semana' = any (v_cols) then
          update public.employees set weekly_hours = cc.horas_semana, contracted_hours_week = cc.horas_semana, updated_at = now() where id = e.id;
        end if;
      end if;
    end if;

    -- ── El salario y los conceptos: la lista entera de los vigentes ──
    if d ? 'conceptos' then
      select coalesce(jsonb_agg(jsonb_build_object('codigo', p.concepto_codigo, 'nombre', coalesce(p.concepto_nombre, p.concepto_codigo), 'importe', p.importe,
                                'periodicidad', p.periodicidad, 'origen', p.origen) order by p.concepto_codigo, p.origen), '[]')
        into v_antes from public.lab_persona_concepto p where p.employee_id = e.id and p.vigente_hasta is null;
      select coalesce(jsonb_agg(jsonb_build_object('codigo', x.codigo, 'nombre', x.nombre, 'importe', x.importe, 'periodicidad', x.periodicidad, 'origen', x.origen)
                                order by x.codigo, x.origen), '[]')
        into v_nuevos from (select coalesce(nullif(btrim(q ->> 'codigo'), ''), 'PACTADO_' || substr(md5(btrim(q ->> 'nombre')), 1, 8)) as codigo,
                                   btrim(q ->> 'nombre') as nombre, public._lab_num_finito(q ->> 'importe') as importe, coalesce(q ->> 'periodicidad', 'mes') as periodicidad,
                                   coalesce(q ->> 'origen', 'pactado') as origen
                              from jsonb_array_elements(d -> 'conceptos') q) x;
      if (select count(*) <> count(distinct (q ->> 'codigo', q ->> 'origen')) from jsonb_array_elements(v_nuevos) q) then
        raise exception 'CONCEPTO_REPETIDO' using errcode = '22023';
      end if;
      if v_antes is distinct from v_nuevos then
        -- Los que no siguen igual se cierran (o se quitan, si son de hoy o aún no han empezado).
        for c in select to_jsonb(p) from public.lab_persona_concepto p where p.employee_id = e.id and p.vigente_hasta is null
                   and not v_nuevos @> jsonb_build_array(jsonb_build_object('codigo', p.concepto_codigo, 'nombre', coalesce(p.concepto_nombre, p.concepto_codigo),
                                                          'importe', p.importe, 'periodicidad', p.periodicidad, 'origen', p.origen)) loop
          if (c ->> 'vigente_desde')::date < v_efecto then
            update public.lab_persona_concepto set vigente_hasta = v_efecto - 1 where id = (c ->> 'id')::uuid;
          else
            delete from public.lab_persona_concepto where id = (c ->> 'id')::uuid;
          end if;
        end loop;
        insert into public.lab_persona_concepto (account_id, employee_id, contrato_id, concepto_codigo, concepto_nombre, importe, periodicidad, origen, vigente_desde)
        select e.account_id, e.id, k.id, q ->> 'codigo', q ->> 'nombre', (q ->> 'importe')::numeric, q ->> 'periodicidad', q ->> 'origen', v_efecto
          from jsonb_array_elements(v_nuevos) q
         where not exists (select 1 from public.lab_persona_concepto p where p.employee_id = e.id and p.vigente_hasta is null
                            and p.concepto_codigo = q ->> 'codigo' and p.origen = q ->> 'origen');
        insert into public.lab_cambio (account_id, employee_id, tabla, registro_id, campo, antes, despues, fecha_efecto, motivo, quien)
        values (e.account_id, e.id, 'lab_persona_concepto', k.id, 'conceptos', v_antes, v_nuevos, v_efecto, 'Cambiado en la ficha', auth.uid());
        v_todo := v_todo || 'conceptos'::text;
      end if;
    end if;
  end if;

  -- ── El modelo 145 ──
  if j_145 <> '{}'::jsonb then
    foreach t in array array['hijos','ascendientes'] loop
      if j_145 ? t and jsonb_typeof(j_145 -> t) <> 'array' then j_145 := j_145 || jsonb_build_object(t, '[]'::jsonb); end if;
    end loop;
    v_efecto := greatest(v_hoy, coalesce(k.fecha_alta, v_hoy));
    select * into m from public.lab_modelo_145 where employee_id = e.id order by efecto_desde desc, created_at desc limit 1;
    if m.id is null then
      insert into public.lab_modelo_145 (account_id, employee_id, efecto_desde) values (e.account_id, e.id, v_efecto) returning * into m;
    end if;
    if to_jsonb(jsonb_populate_record(m, j_145)) is distinct from to_jsonb(m) then
      v_id := m.id;
      -- Uno firmado no se retoca: se abre otro.
      if m.efecto_desde < v_efecto or m.firmado_at is not null then
        v_efecto := greatest(v_efecto, m.efecto_desde + 1);
        v_id := gen_random_uuid();
        insert into public.lab_modelo_145
        select * from jsonb_populate_record(m, jsonb_build_object('id', v_id, 'efecto_desde', v_efecto, 'document_id', null, 'firmado_at', null, 'created_at', now()));
      end if;
      v_todo := v_todo || public._lab_ficha_escribir('lab_modelo_145', 'id', v_id, j_145, e.account_id, e.id, v_efecto);
    end if;
  end if;

  return jsonb_build_object('ok', true, 'cambiados', to_jsonb(v_todo));
end $$;
revoke all on function public.lab_ficha_guardar(uuid, jsonb) from public, anon;
grant execute on function public.lab_ficha_guardar(uuid, jsonb) to authenticated;
