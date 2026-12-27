-- cambia: _nom_personas · prueba: supabase/staging/sql/20261227_dodgvl_lab9b_prueba.sql
-- cambia: lab_contrato · prueba: supabase/staging/sql/20261227_dodgvl_lab9b_prueba.sql
--
-- LAB9b · LABORAL · decidir un vencimiento: prorrogar, pasar a indefinido, dar de baja, y deshacerlo
-- (spec: /mnt/project-files/laboral/ALT_LAB9_especificacion.md). Aquí va la base; la pantalla, después.
--   · AÑADE dos columnas nulas a lab_contrato (clave_anterior, clave_desde) y las funciones lab_contrato_decidir_datos,
--     lab_contrato_prorrogar, lab_contrato_indefinido, lab_contrato_baja, lab_decisiones, lab_decision_deshacer,
--     lab_bajas_al_dia (con su tarea diaria) y dos auxiliares.
--   · CAMBIA _nom_personas: un mes anterior a la transformación se calcula con la clave que tenía entonces.
--   · No toca cuotas. No manda nada a la Seguridad Social ni al SEPE. No crea ni apaga accesos.
--   · Permisos: cuenta con marca y Laboral ≥ 2 en la empresa de la persona (o administrador sin límites).
-- Vuelta atrás: supabase/vuelta-atras/20261227T1800_dodgvl_lab9b_decidir.down.sql
set local lock_timeout = '10s';

do $$ begin
  if to_regprocedure('public._nom_personas(uuid,uuid,integer,integer,uuid[])') is null or to_regprocedure('public.lab_vencimientos(date,date)') is null
     or to_regprocedure('public._lab_alta_puede(uuid,integer)') is null then
    raise exception 'LAB9b: faltan ALT1a, LAB9a o NOM2c en esta base. No se aplica.';
  end if;
end $$;

-- ═════════════════════════ 1 · La clave de antes ═════════════════════════
alter table public.lab_contrato add column if not exists clave_anterior text;
alter table public.lab_contrato add column if not exists clave_desde date;
comment on column public.lab_contrato.clave_desde is 'LAB9b. Desde cuándo vale «clave» si el contrato se transformó sin ser otro contrato; antes valía clave_anterior.';

-- ═════════════════════════ 2 · Auxiliares ═════════════════════════
-- El último día que puede durar un temporal o formativo (la misma cuenta que lab_vencimientos). Nulo si no hay regla.
create or replace function public._lab_contrato_maximo(p_clave text, p_motivo text, p_alta date) returns date
language sql stable set search_path = public as $$
  select case when x.unidad = 'dias' then p_alta + x.valor::int - 1 else (p_alta + make_interval(months => x.valor::int))::date - 1 end
    from public.lab_regla x
   where p_alta is not null and x.desde <= p_alta and (x.hasta is null or x.hasta >= p_alta)
     and ((p_clave in ('402', '502') and p_motivo is distinct from 'previsible' and x.clave = 'temporal_produccion_max_meses' and x.ambito = '{}'::jsonb)
       or (p_clave in ('402', '502') and p_motivo = 'previsible' and x.clave = 'temporal_previsible_max_dias_anio' and x.ambito = '{}'::jsonb)
       or (p_clave in ('421', '521') and x.clave = 'formativo_max_meses' and x.ambito = '{"modalidad": "alternancia"}'::jsonb)
       or (p_clave in ('420', '520') and x.clave = 'formativo_max_meses' and x.ambito = '{"modalidad": "practica"}'::jsonb))
   limit 1
$$;

-- El contrato abierto sobre el que se decide, bloqueado, si quien llama puede cambiarlo.
create or replace function public._lab_contrato_para_decidir(p_contrato uuid, p_nivel int) returns public.lab_contrato
language plpgsql security definer set search_path = public as $$
declare v_acc uuid := public._cuenta_activa(); k public.lab_contrato;
begin
  select * into k from public.lab_contrato x where x.id = p_contrato and x.account_id = v_acc for update;
  if k.id is null or not public._lab_alta_puede(k.employee_id, p_nivel)
     or not exists (select 1 from public.accounts a where a.id = v_acc and a.product_brand is not null) then
    raise exception 'NO_AUTORIZADO' using errcode = '42501';
  end if;
  -- Una empresa inactiva se mira y no se cambia (como el alta).
  if p_nivel >= 2 and exists (select 1 from public.employees e join public.company c on c.id = e.company_id where e.id = k.employee_id and c.is_active is not true) then
    raise exception 'EMPRESA_INACTIVA' using errcode = '22023', hint = 'Esa empresa no está activa en Sumied.';
  end if;
  return k;
end $$;

-- ═════════════════════════ 3 · Lo que hay que saber antes de decidir ═════════════════════════
create or replace function public.lab_contrato_decidir_datos(p_contrato uuid, p_baja date default null) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_hoy date := (now() at time zone 'Europe/Madrid')::date;
  k public.lab_contrato := public._lab_contrato_para_decidir(p_contrato, 1);
  e public.employees; v_baja date; v_max date; v_dias numeric; v_al_anio numeric; v_usados numeric; v_hay boolean;
  v_desde date; v_corresponden numeric; v_plazo numeric;
begin
  select * into e from public.employees where id = k.employee_id;
  v_baja := coalesce(p_baja, k.fecha_fin_prevista, v_hoy);
  v_max := public._lab_contrato_maximo(k.clave, k.motivo_temporal, k.fecha_alta);
  -- Vacaciones del año de la baja: lo que consta. No es un finiquito.
  v_desde := greatest(make_date(extract(year from v_baja)::int, 1, 1), coalesce(k.fecha_alta, make_date(extract(year from v_baja)::int, 1, 1)));
  select exists (select 1 from public.vacations v where v.employee_id = e.id and v.type = 'vacaciones') into v_hay;
  select coalesce(sum(v.days), 0) into v_usados from public.vacations v
   where v.employee_id = e.id and v.type = 'vacaciones' and v.status = 'aprobada'
     and v.start_date >= make_date(extract(year from v_baja)::int, 1, 1) and v.start_date <= v_baja;
  select s.vacation_days_per_year into v_al_anio from public.vacation_settings s
   where s.account_id = k.account_id and ((s.scope = 'employee' and s.employee_id = e.id) or s.scope = 'global')
   order by (s.scope = 'employee') desc limit 1;
  if v_al_anio is not null and v_baja >= v_desde then
    v_corresponden := round(v_al_anio * (v_baja - v_desde + 1) / (make_date(extract(year from v_baja)::int, 12, 31) - make_date(extract(year from v_baja)::int, 1, 1) + 1), 1);
  end if;
  v_plazo := public._lab_regla_valor('baja_ss_plazo_dias_naturales', '{}'::jsonb, greatest(v_hoy, v_baja));
  return jsonb_build_object(
    'hoy', v_hoy, 'contrato_id', k.id, 'employee_id', e.id, 'persona', e.name, 'company_id', e.company_id,
    'empresa', (select c.legal_name from public.company c where c.id = e.company_id and c.account_id = k.account_id),
    'party_id', (select d.party_id from public.conta_despacho_empresa d where d.account_id = k.account_id and d.company_id = e.company_id limit 1),
    'clave', k.clave, 'clave_texto', (select c.oficial from public.lab_catalogo c where c.catalogo = 'contrato' and c.codigo = k.clave),
    'alta', k.fecha_alta, 'fin', k.fecha_fin_prevista, 'abierto', k.fecha_baja is null,
    'jornada', (select cc.jornada from public.lab_contrato_condicion cc where cc.contrato_id = k.id order by cc.vigente_desde desc limit 1),
    'maximo', v_max,
    'prorrogas', (select count(*) from public.lab_cambio c where c.account_id = k.account_id and c.registro_id = k.id and c.campo = 'prorroga'
                   and not exists (select 1 from public.lab_cambio d where d.account_id = k.account_id and d.campo = 'deshecho' and d.registro_id = c.id)),
    'vacaciones', jsonb_build_object('consta', v_hay, 'disfrutadas', v_usados, 'al_anio', v_al_anio, 'corresponden', v_corresponden,
                                     'quedan', case when v_hay and v_corresponden is not null then greatest(v_corresponden - v_usados, 0) end),
    'plazo_ss_dias', v_plazo, 'plazo_ss', case when v_plazo is not null then v_baja + v_plazo::int end,
    'claves_indefinido', (select coalesce(jsonb_agg(jsonb_build_object('codigo', c.codigo, 'texto', c.oficial) order by c.codigo), '[]')
                            from public.lab_catalogo c where c.catalogo = 'contrato' and c.vigente and c.oficial ilike 'INDEFINIDO%'),
    'tiene_acceso', exists (select 1 from public.user_profiles u where u.account_id = k.account_id and u.employee_id = e.id and u.active),
    'otros_abiertos', (select count(*) from public.lab_contrato x where x.employee_id = e.id and x.id <> k.id and x.fecha_baja is null));
end $$;

-- ═════════════════════════ 4 · Prorrogar ═════════════════════════
create or replace function public.lab_contrato_prorrogar(p_contrato uuid, p_fin_actual date, p_fin date, p_nota text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_hoy date := (now() at time zone 'Europe/Madrid')::date;
  k public.lab_contrato := public._lab_contrato_para_decidir(p_contrato, 2);
  v_max date; v_avisos text[] := '{}'; v_cambio uuid; v_nota text := nullif(btrim(left(coalesce(p_nota, ''), 500)), '');
begin
  if k.fecha_baja is not null or k.fecha_fin_prevista is distinct from p_fin_actual then raise exception 'VENCIMIENTO_CAMBIADO' using errcode = '40001'; end if;
  if k.fecha_fin_prevista is null or coalesce(k.clave, '') ~ '^[123]' then
    return jsonb_build_object('ok', false, 'mensaje', 'Este contrato no tiene fecha de fin: no hay nada que prorrogar.');
  end if;
  if p_fin is null or p_fin <= k.fecha_fin_prevista or p_fin > k.fecha_fin_prevista + 3660 then
    return jsonb_build_object('ok', false, 'mensaje', 'La nueva fecha de fin tiene que ser posterior a la de ahora.');
  end if;
  v_max := public._lab_contrato_maximo(k.clave, k.motivo_temporal, k.fecha_alta);
  if p_fin > v_max then v_avisos := v_avisos || format('Pasa del máximo que Sumied tiene para este contrato: el %s.', to_char(v_max, 'DD/MM/YYYY')); end if;
  if exists (select 1 from public.lab_cambio c where c.account_id = k.account_id and c.registro_id = k.id and c.campo = 'prorroga'
              and not exists (select 1 from public.lab_cambio d where d.account_id = k.account_id and d.campo = 'deshecho' and d.registro_id = c.id)) then
    v_avisos := v_avisos || 'Este contrato ya tenía una prórroga.'::text;
  end if;
  if k.fecha_fin_prevista < v_hoy then v_avisos := v_avisos || format('El contrato había terminado el %s: la prórroga queda apuntada después.', to_char(k.fecha_fin_prevista, 'DD/MM/YYYY')); end if;
  perform set_config('lab.decidiendo', '1', true);
  update public.lab_contrato set fecha_fin_prevista = p_fin, updated_at = now() where id = k.id;
  perform set_config('lab.decidiendo', '', true);
  insert into public.lab_cambio (account_id, employee_id, tabla, registro_id, campo, antes, despues, fecha_efecto, motivo, quien, cuando)
  values (k.account_id, k.employee_id, 'lab_contrato', k.id, 'prorroga', jsonb_build_object('fin', k.fecha_fin_prevista), jsonb_build_object('fin', p_fin),
          k.fecha_fin_prevista + 1, v_nota, auth.uid(), clock_timestamp())
  returning id into v_cambio;
  return jsonb_build_object('ok', true, 'cambio_id', v_cambio, 'fin', p_fin, 'avisos', to_jsonb(v_avisos));
end $$;

-- ═════════════════════════ 5 · Pasar a indefinido ═════════════════════════
create or replace function public.lab_contrato_indefinido(p_contrato uuid, p_fin_actual date, p_fecha date, p_clave text, p_nota text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_hoy date := (now() at time zone 'Europe/Madrid')::date;
  k public.lab_contrato := public._lab_contrato_para_decidir(p_contrato, 2);
  cc public.lab_contrato_condicion; v_nueva uuid; v_cambio uuid; v_avisos text[] := '{}';
  v_nota text := nullif(btrim(left(coalesce(p_nota, ''), 500)), ''); v_jornada text;
begin
  if k.fecha_baja is not null or k.fecha_fin_prevista is distinct from p_fin_actual then raise exception 'VENCIMIENTO_CAMBIADO' using errcode = '40001'; end if;
  if coalesce(k.clave, '') ~ '^[123]' then return jsonb_build_object('ok', false, 'mensaje', 'Este contrato ya es indefinido.'); end if;
  if not exists (select 1 from public.lab_catalogo c where c.catalogo = 'contrato' and c.codigo = p_clave and c.vigente and c.oficial ilike 'INDEFINIDO%') then
    return jsonb_build_object('ok', false, 'mensaje', 'Elige una clave de contrato indefinido.');
  end if;
  if p_fecha is null or p_fecha <= coalesce(k.fecha_alta, p_fecha - 1) or p_fecha > v_hoy + 366 or k.clave_desde >= p_fecha then
    return jsonb_build_object('ok', false, 'mensaje', 'La fecha tiene que ser posterior al alta y a como mucho un año de hoy.');
  end if;
  if exists (select 1 from public.lab_contrato_condicion x where x.contrato_id = k.id and x.vigente_desde > p_fecha) then
    return jsonb_build_object('ok', false, 'mensaje', 'El contrato tiene cambios posteriores a esa fecha.');
  end if;
  if k.fecha_fin_prevista is not null and p_fecha > k.fecha_fin_prevista + 1 then
    v_avisos := v_avisos || format('El contrato acababa el %s y pasa a indefinido más tarde: revisa esos días.', to_char(k.fecha_fin_prevista, 'DD/MM/YYYY'));
  end if;
  select * into cc from public.lab_contrato_condicion x where x.contrato_id = k.id and x.vigente_desde <= p_fecha order by x.vigente_desde desc limit 1;
  v_jornada := cc.jornada;
  if (v_jornada = 'parcial' and p_clave !~ '^2') or (v_jornada = 'completa' and p_clave !~ '^1') then
    v_avisos := v_avisos || format('La clave %s no cuadra con su jornada %s.', p_clave, v_jornada);
  end if;
  perform set_config('lab.decidiendo', '1', true);
  update public.lab_contrato set clave = p_clave, clave_anterior = k.clave, clave_desde = p_fecha, fecha_fin_prevista = null,
         antiguedad_reconocida = coalesce(k.antiguedad_reconocida, k.fecha_alta), updated_at = now() where id = k.id;
  perform set_config('lab.decidiendo', '', true);
  -- Condición nueva dentro del mismo contrato, copia de la que regía.
  if cc.id is not null and cc.vigente_desde < p_fecha then
    v_nueva := gen_random_uuid();
    update public.lab_contrato_condicion set vigente_hasta = p_fecha - 1 where id = cc.id;
    insert into public.lab_contrato_condicion
    select (jsonb_populate_record(cc, jsonb_build_object('id', v_nueva, 'vigente_desde', p_fecha, 'motivo', 'Pasa a indefinido'))).*;
  end if;
  insert into public.lab_cambio (account_id, employee_id, tabla, registro_id, campo, antes, despues, fecha_efecto, motivo, quien, cuando)
  values (k.account_id, k.employee_id, 'lab_contrato', k.id, 'indefinido',
          jsonb_build_object('clave', k.clave, 'fin', k.fecha_fin_prevista, 'clave_anterior', k.clave_anterior, 'clave_desde', k.clave_desde,
                             'antiguedad', k.antiguedad_reconocida, 'condicion_id', case when v_nueva is not null then cc.id end, 'condicion_hasta', cc.vigente_hasta),
          jsonb_build_object('clave', p_clave, 'condicion_nueva', v_nueva), p_fecha, v_nota, auth.uid(), clock_timestamp())
  returning id into v_cambio;
  return jsonb_build_object('ok', true, 'cambio_id', v_cambio, 'clave', p_clave, 'desde', p_fecha, 'avisos', to_jsonb(v_avisos));
end $$;

-- ═════════════════════════ 6 · Dar de baja ═════════════════════════
-- p_motivo: fin_contrato | voluntaria | despido | no_supera_prueba | jubilacion | otro. Cierra el contrato y, si no le queda otro, la ficha.
create or replace function public.lab_contrato_baja(p_contrato uuid, p_fin_actual date, p_fecha date, p_motivo text, p_nota text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_hoy date := (now() at time zone 'Europe/Madrid')::date;
  k public.lab_contrato := public._lab_contrato_para_decidir(p_contrato, 2);
  e public.employees; v_cambio uuid; v_avisos text[] := '{}'; v_otros int; v_texto text; v_tipo text; v_plazo numeric; v_ficha_fin date;
  v_nota text := nullif(btrim(left(coalesce(p_nota, ''), 500)), '');
begin
  if k.fecha_baja is not null or k.fecha_fin_prevista is distinct from p_fin_actual then raise exception 'VENCIMIENTO_CAMBIADO' using errcode = '40001'; end if;
  v_texto := case p_motivo when 'fin_contrato' then 'Fin de contrato' when 'voluntaria' then 'Baja voluntaria' when 'despido' then 'Despido'
                           when 'no_supera_prueba' then 'No supera la prueba' when 'jubilacion' then 'Jubilación' when 'otro' then 'Otro' end;
  if v_texto is null then return jsonb_build_object('ok', false, 'mensaje', 'Elige el motivo de la baja.'); end if;
  if p_fecha is null or p_fecha < coalesce(k.fecha_alta, p_fecha) or p_fecha > v_hoy + 366 then
    return jsonb_build_object('ok', false, 'mensaje', 'El último día tiene que ser el del alta o posterior, y a como mucho un año de hoy.');
  end if;
  if k.clave_desde > p_fecha then
    return jsonb_build_object('ok', false, 'mensaje', format('El contrato pasa a indefinido el %s: deshaz antes esa transformación.', to_char(k.clave_desde, 'DD/MM/YYYY')));
  end if;
  v_tipo := case p_motivo when 'no_supera_prueba' then 'otro' else p_motivo end;
  select * into e from public.employees where id = k.employee_id for update;
  select count(*) into v_otros from public.lab_contrato x where x.employee_id = e.id and x.id <> k.id and x.fecha_baja is null;
  perform set_config('lab.decidiendo', '1', true);
  update public.lab_contrato set fecha_baja = p_fecha, motivo_baja = v_texto, updated_at = now() where id = k.id;
  perform set_config('lab.decidiendo', '', true);
  if v_otros = 0 then
    -- La ficha se va con la última baja de sus contratos. Con fecha futura sigue de alta hasta ese día (lo apaga lab_bajas_al_dia);
    -- una ficha que ya estaba de baja no se vuelve a encender ni se le cambia su fecha.
    v_ficha_fin := case when not e.active and e.end_date is not null then e.end_date
                        else (select max(x.fecha_baja) from public.lab_contrato x where x.employee_id = e.id) end;
    update public.employees set end_date = v_ficha_fin, termination_type = v_tipo, termination_reason = coalesce(v_nota, v_texto), active = e.active and v_ficha_fin >= v_hoy
     where id = e.id;
  else
    v_avisos := v_avisos || 'Tiene otro contrato abierto: su ficha sigue de alta.'::text;
  end if;
  insert into public.lab_cambio (account_id, employee_id, tabla, registro_id, campo, antes, despues, fecha_efecto, motivo, quien, cuando)
  values (k.account_id, k.employee_id, 'lab_contrato', k.id, 'baja',
          jsonb_build_object('motivo_baja', k.motivo_baja, 'ficha', case when v_otros = 0 then jsonb_build_object('active', e.active, 'end_date', e.end_date,
                             'termination_type', e.termination_type, 'termination_reason', e.termination_reason) end),
          jsonb_build_object('fecha_baja', p_fecha, 'motivo', p_motivo, 'ficha_fin', v_ficha_fin), p_fecha, coalesce(v_nota, v_texto), auth.uid(), clock_timestamp())
  returning id into v_cambio;
  v_plazo := public._lab_regla_valor('baja_ss_plazo_dias_naturales', '{}'::jsonb, greatest(v_hoy, p_fecha));
  return jsonb_build_object('ok', true, 'cambio_id', v_cambio, 'fecha', p_fecha, 'ficha_cerrada', v_otros = 0,
    'plazo_ss_dias', v_plazo, 'plazo_ss', case when v_plazo is not null then p_fecha + v_plazo::int end,
    'tiene_acceso', exists (select 1 from public.user_profiles u where u.account_id = k.account_id and u.employee_id = e.id and u.active),
    'avisos', to_jsonb(v_avisos));
end $$;

-- ═════════════════════════ 7 · Lo decidido, y deshacerlo ═════════════════════════
-- Se puede deshacer mientras sea lo último apuntado de esa persona y nadie haya cambiado esos datos por otro lado.
create or replace function public._lab_decision_deshacible(p_cambio uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.lab_cambio c join public.lab_contrato k on k.id = c.registro_id and k.account_id = c.account_id
     where c.id = p_cambio and c.campo in ('prorroga', 'indefinido', 'baja')
       -- Ni las líneas de «deshecho» ni lo que ya se deshizo cuentan como cambio posterior.
       and not exists (select 1 from public.lab_cambio d where d.account_id = c.account_id and d.employee_id = c.employee_id and d.id <> c.id and d.cuando > c.cuando
                        and d.campo is distinct from 'deshecho'
                        and not exists (select 1 from public.lab_cambio z where z.account_id = d.account_id and z.campo = 'deshecho' and z.registro_id = d.id))
       and not exists (select 1 from public.lab_cambio z where z.account_id = c.account_id and z.campo = 'deshecho' and z.registro_id = c.id)
       and case c.campo
             when 'prorroga' then k.fecha_baja is null and k.fecha_fin_prevista = (c.despues ->> 'fin')::date
             when 'indefinido' then k.fecha_baja is null and k.fecha_fin_prevista is null and k.clave = c.despues ->> 'clave'
               and not exists (select 1 from public.lab_contrato_condicion x where x.contrato_id = k.id and x.vigente_desde > c.fecha_efecto)
             else k.fecha_baja = (c.despues ->> 'fecha_baja')::date
               and (c.antes -> 'ficha' = 'null'::jsonb or exists (select 1 from public.employees e where e.id = c.employee_id and e.end_date = (c.despues ->> 'ficha_fin')::date))
           end)
$$;

create or replace function public.lab_decisiones(p_dias int default 30) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_acc uuid := public._cuenta_activa(); v_libre boolean;
begin
  v_libre := public._acc_libre() and public.current_user_is_admin_of(v_acc);
  if v_acc is null or not (v_libre or public._lab_en_cuenta(v_acc, 1))
     or not exists (select 1 from public.accounts a where a.id = v_acc and a.product_brand is not null) then
    raise exception 'NO_AUTORIZADO' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('cambio_id', c.id, 'que', c.campo, 'persona', e.name, 'employee_id', e.id,
             'empresa', co.legal_name, 'company_id', e.company_id, 'fecha', c.fecha_efecto, 'hasta', c.despues ->> 'fin', 'clave', c.despues ->> 'clave',
             'motivo', c.motivo, 'en', c.cuando,
             'por', (select up.display_name from public.user_profiles up where up.user_id = c.quien and up.account_id = v_acc limit 1),
             'se_puede_deshacer', public._lab_alta_puede(e.id, 2) and public._lab_decision_deshacible(c.id)) order by c.cuando desc)
      from public.lab_cambio c
      join public.employees e on e.id = c.employee_id and e.account_id = v_acc
      left join public.company co on co.id = e.company_id and co.account_id = v_acc
     where c.account_id = v_acc and c.campo in ('prorroga', 'indefinido', 'baja') and c.cuando >= now() - make_interval(days => least(greatest(coalesce(p_dias, 30), 1), 366))
       and (v_libre or public._acc_ve_empresa(e.company_id))
       and not exists (select 1 from public.lab_cambio d where d.account_id = v_acc and d.campo = 'deshecho' and d.registro_id = c.id)), '[]'::jsonb);
end $$;

create or replace function public.lab_decision_deshacer(p_cambio uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_acc uuid := public._cuenta_activa(); c public.lab_cambio; k public.lab_contrato; f jsonb;
begin
  select * into c from public.lab_cambio x where x.id = p_cambio and x.account_id = v_acc and x.campo in ('prorroga', 'indefinido', 'baja');
  if c.id is null then raise exception 'NO_AUTORIZADO' using errcode = '42501'; end if;
  k := public._lab_contrato_para_decidir(c.registro_id, 2);
  if not public._lab_decision_deshacible(c.id) then
    return jsonb_build_object('ok', false, 'mensaje', 'Ya no se puede deshacer: después se ha cambiado algo de esta persona.');
  end if;
  perform set_config('lab.decidiendo', '1', true);
  if c.campo = 'prorroga' then
    update public.lab_contrato set fecha_fin_prevista = (c.antes ->> 'fin')::date, updated_at = now() where id = k.id;
  elsif c.campo = 'indefinido' then
    update public.lab_contrato set clave = c.antes ->> 'clave', fecha_fin_prevista = (c.antes ->> 'fin')::date, clave_anterior = c.antes ->> 'clave_anterior',
           clave_desde = (c.antes ->> 'clave_desde')::date, antiguedad_reconocida = (c.antes ->> 'antiguedad')::date, updated_at = now() where id = k.id;
    if c.despues ->> 'condicion_nueva' is not null then
      delete from public.lab_contrato_condicion where id = (c.despues ->> 'condicion_nueva')::uuid and contrato_id = k.id;
      update public.lab_contrato_condicion set vigente_hasta = (c.antes ->> 'condicion_hasta')::date where id = (c.antes ->> 'condicion_id')::uuid and contrato_id = k.id;
    end if;
  else
    update public.lab_contrato set fecha_baja = null, motivo_baja = c.antes ->> 'motivo_baja', updated_at = now() where id = k.id;
    f := c.antes -> 'ficha';
    if jsonb_typeof(f) = 'object' then
      update public.employees set active = (f ->> 'active')::boolean, end_date = (f ->> 'end_date')::date,
             termination_type = f ->> 'termination_type', termination_reason = f ->> 'termination_reason' where id = c.employee_id;
    end if;
  end if;
  insert into public.lab_cambio (account_id, employee_id, tabla, registro_id, campo, antes, despues, fecha_efecto, motivo, quien, cuando)
  values (c.account_id, c.employee_id, 'lab_cambio', c.id, 'deshecho', c.despues, c.antes, c.fecha_efecto, 'Deshecho', auth.uid(), clock_timestamp());
  perform set_config('lab.decidiendo', '', true);
  return jsonb_build_object('ok', true, 'que', c.campo);
end $$;

-- ═════════════════════════ 8 · Las bajas con fecha, al llegar el día ═════════════════════════
create or replace function public.lab_bajas_al_dia() returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  update public.employees e set active = false
   where e.active and e.end_date < (now() at time zone 'Europe/Madrid')::date
     -- Si mientras tanto le ha entrado otro contrato, sigue de alta.
     and not exists (select 1 from public.lab_contrato k where k.employee_id = e.id and (k.fecha_baja is null or k.fecha_baja >= (now() at time zone 'Europe/Madrid')::date))
     and exists (select 1 from public.lab_cambio c where c.employee_id = e.id and c.account_id = e.account_id and c.campo = 'baja'
                  and (c.despues ->> 'ficha_fin')::date = e.end_date
                  and not exists (select 1 from public.lab_cambio d where d.account_id = c.account_id and d.campo = 'deshecho' and d.registro_id = c.id));
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function public._lab_contrato_maximo(text, text, date), public._lab_contrato_para_decidir(uuid, int), public._lab_decision_deshacible(uuid),
  public.lab_bajas_al_dia() from public, anon, authenticated;
grant execute on function public.lab_bajas_al_dia() to service_role;
revoke all on function public.lab_contrato_decidir_datos(uuid, date), public.lab_contrato_prorrogar(uuid, date, date, text),
  public.lab_contrato_indefinido(uuid, date, date, text, text), public.lab_contrato_baja(uuid, date, date, text, text),
  public.lab_decisiones(int), public.lab_decision_deshacer(uuid) from public, anon;
grant execute on function public.lab_contrato_decidir_datos(uuid, date), public.lab_contrato_prorrogar(uuid, date, date, text),
  public.lab_contrato_indefinido(uuid, date, date, text, text), public.lab_contrato_baja(uuid, date, date, text, text),
  public.lab_decisiones(int), public.lab_decision_deshacer(uuid) to authenticated, service_role;

insert into public.conta_acceso_recurso (tipo, recurso, modulo, apartado, nivel, origen)
values ('rpc', 'lab_contrato_decidir_datos', 'personal', 'laboral', 1, 'mano'),
       ('rpc', 'lab_contrato_prorrogar', 'personal', 'laboral', 2, 'mano'),
       ('rpc', 'lab_contrato_indefinido', 'personal', 'laboral', 2, 'mano'),
       ('rpc', 'lab_contrato_baja', 'personal', 'laboral', 2, 'mano'),
       ('rpc', 'lab_decisiones', 'personal', 'laboral', 1, 'mano'),
       ('rpc', 'lab_decision_deshacer', 'personal', 'laboral', 2, 'mano')
on conflict (tipo, recurso) do nothing;

do $$ begin
  if to_regclass('cron.job') is not null and exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'lab-bajas-al-dia') then perform cron.unschedule('lab-bajas-al-dia'); end if;
    perform cron.schedule('lab-bajas-al-dia', '20 0 * * *', $cron$select public.lab_bajas_al_dia()$cron$);
  end if;
end $$;

-- ═════════════════════════ 9 · Una traída de Cegid no pisa lo decidido aquí ═════════════════════════
-- Volver a volcar un paquete o un listado antiguo trae las fechas y la clave de antes de decidir. Esos valores, y solo esos, no entran.
create or replace function public._lab_no_pisar_lo_decidido() returns trigger
language plpgsql security definer set search_path = public as $$
declare a jsonb;
begin
  if coalesce(current_setting('lab.decidiendo', true), '') = '1' then return new; end if;
  -- Indefinido decidido aquí: ni vuelve la clave de antes ni se le pone fecha de fin.
  select c.antes into a from public.lab_cambio c where c.account_id = old.account_id and c.registro_id = old.id and c.campo = 'indefinido' and old.clave_desde = c.fecha_efecto
     and not exists (select 1 from public.lab_cambio z where z.account_id = c.account_id and z.campo = 'deshecho' and z.registro_id = c.id)
   order by c.cuando desc limit 1;
  if found then
    if new.clave is not distinct from a ->> 'clave' then new.clave := old.clave; end if;
    if new.clave is not distinct from old.clave then new.fecha_fin_prevista := null; end if;
    if new.fecha_baja = (a ->> 'fin')::date and old.fecha_baja is null then new.fecha_baja := null; new.motivo_baja := old.motivo_baja; end if;
  end if;
  -- Prórroga decidida aquí: ni vuelve el fin de antes ni se cierra el contrato en él.
  for a in select c.antes from public.lab_cambio c where c.account_id = old.account_id and c.registro_id = old.id and c.campo = 'prorroga'
              and not exists (select 1 from public.lab_cambio z where z.account_id = c.account_id and z.campo = 'deshecho' and z.registro_id = c.id)
  loop
    if new.fecha_fin_prevista = (a ->> 'fin')::date then new.fecha_fin_prevista := old.fecha_fin_prevista; end if;
    if new.fecha_baja = (a ->> 'fin')::date and old.fecha_baja is null then new.fecha_baja := null; new.motivo_baja := old.motivo_baja; end if;
  end loop;
  return new;
end $$;
revoke all on function public._lab_no_pisar_lo_decidido() from public, anon, authenticated;
drop trigger if exists trg_lab9b_no_pisar on public.lab_contrato;
create trigger trg_lab9b_no_pisar before update of clave, fecha_fin_prevista, fecha_baja on public.lab_contrato
  for each row execute function public._lab_no_pisar_lo_decidido();

-- ═════════════════════════ 10 · El cálculo del mes, con la clave de cada momento ═════════════════════════
select public._respaldar_funcion('public._nom_personas(uuid,uuid,int,int,uuid[])', '20261227T1800_dodgvl_lab9b_decidir');

create or replace function public._nom_personas(p_account uuid, p_company uuid, p_anio int, p_mes int, p_personas uuid[] default null)
returns table (employee_id uuid, contrato_id uuid, fecha_conceptos date, entrada jsonb, huellas jsonb)
language sql stable set search_path = public as $$
  with fechas as (select make_date(p_anio, p_mes, 1) as pri, (make_date(p_anio, p_mes, 1) + interval '1 month - 1 day')::date as ult),
  gente as (
    select e.* from public.employees e where e.account_id = p_account and e.company_id = p_company and (p_personas is null or e.id = any (p_personas))
  ), suyos as (
    select g.id as persona, k.id as contrato, case when k.fecha_baja < f.ult then k.fecha_baja else f.ult end as hasta, to_jsonb(k) as k, to_jsonb(g) as g, g.location_id as centro
      from gente g cross join fechas f join public.lab_contrato k on k.account_id = p_account and k.employee_id = g.id
     where (k.fecha_alta is null or k.fecha_alta <= f.ult) and (k.fecha_baja is null or k.fecha_baja >= f.pri)
    union all
    select g.id, null, f.ult, null, to_jsonb(g), g.location_id from gente g cross join fechas f
      left join lateral (select min(k.fecha_alta) as primera, bool_or((k.fecha_alta is null or k.fecha_alta <= f.ult) and (k.fecha_baja is null or k.fecha_baja >= f.pri)) as en_el_mes,
                                bool_or(k.fecha_baja < f.pri) as antes, bool_or(k.fecha_alta > f.ult) as despues
                           from public.lab_contrato k where k.account_id = p_account and k.employee_id = g.id) k on true
     where (g.active or g.end_date is not null) and (g.end_date is null or g.end_date >= f.pri) and coalesce(g.start_date, k.primera, f.pri) <= f.ult
       and not coalesce(k.en_el_mes, false) and not coalesce(k.antes and k.despues, false)   -- entre un contrato y otro no falta nada
  ), en_otras as (
    -- El mismo documento, de alta este mes en otra empresa de la cuenta: puede ser pluriempleo.
    select distinct upper(regexp_replace(e.dni, '[^0-9A-Za-z]', '', 'g')) as doc
      from public.employees e cross join fechas f where e.account_id = p_account and e.company_id <> p_company and btrim(e.dni) <> ''
       and (exists (select 1 from public.lab_contrato k where k.employee_id = e.id and (k.fecha_alta is null or k.fecha_alta <= f.ult) and (k.fecha_baja is null or k.fecha_baja >= f.pri))
            or (e.active and (e.start_date is null or e.start_date <= f.ult) and (e.end_date is null or e.end_date >= f.pri)))
  ), ultima as (
    -- La condición que rige al final: de ella salen la cuenta, el convenio y el centro.
    select s.*, public._nom_cuenta(c.cuenta_cotizacion) as cuenta, c.convenio_codigo, coalesce(c.location_id, s.centro) as su_centro, to_jsonb(c) ->> 'irpf_min_pct' as irpf_min, to_jsonb(c) ->> 'irpf_max_pct' as irpf_max
      from suyos s left join lateral (select x.* from public.lab_contrato_condicion x where x.contrato_id = s.contrato and x.vigente_desde <= s.hasta order by x.vigente_desde desc limit 1) c on true
  ), centros as (
    select x.centro, public._nom_festivos(p_company, x.centro, p_anio, p_mes) as festivos
      from (select distinct u.su_centro as centro from ultima u) x
  ), partes as (
    select s.persona, s.contrato, s.hasta, jsonb_build_object(
      'ficha', (select jsonb_build_object('nombre', s.g -> 'name', 'nif', s.g -> 'dni', 'nacimiento', s.g -> 'birth_date', 'naf', p.naf, 'codigo', p.codigo_cegid, 'discapacidad', p.discapacidad, 'autonomo', to_jsonb(p) -> 'autonomo', 'no_residente', to_jsonb(p) -> 'no_residente',
                         -- Solo lo de este mes o antes: irse en julio no cambia mayo.
                         'baja', case when (s.g ->> 'end_date')::date <= f.ult then s.g -> 'end_date' end, 'baja_sin_fecha', not (s.g ->> 'active')::boolean and s.g ->> 'end_date' is null,
                         'en_otra_empresa', exists (select 1 from en_otras o where o.doc = upper(regexp_replace(s.g ->> 'dni', '[^0-9A-Za-z]', '', 'g'))))
                  from fechas f left join public.lab_persona p on p.employee_id = s.persona),
      'contrato', case when s.contrato is not null then
                    -- LAB9b: si se transformó después de este mes, aquí va la clave que tenía; si fue a mitad de mes, se dice.
                    (select case when (s.k ->> 'clave_desde')::date > f.pri and (s.k ->> 'clave_desde')::date <= f.ult
                                 then jsonb_build_object('clave_desde', s.k -> 'clave_desde') else '{}'::jsonb end
                            || jsonb_build_object('clave', case when (s.k ->> 'clave_desde')::date > f.ult then s.k -> 'clave_anterior' else s.k -> 'clave' end) from fechas f)
                    || jsonb_build_object('numero', s.k -> 'numero', 'fecha_alta', s.k -> 'fecha_alta', 'fecha_fin_prevista', s.k -> 'fecha_fin_prevista',
                    'fecha_baja', s.k -> 'fecha_baja', 'antiguedad_reconocida', s.k -> 'antiguedad_reconocida', 'antiguedad_solo_trabajado', s.k -> 'antiguedad_solo_trabajado') end,
      'condiciones', (select coalesce(jsonb_agg(jsonb_build_object('vigente_desde', c.vigente_desde, 'vigente_hasta', c.vigente_hasta, 'grupo_cotizacion', c.grupo_cotizacion, 'jornada', c.jornada,
                        'coef_parcial', c.coef_parcial::text, 'horas_semana', c.horas_semana::text, 'pagas_anuales', c.pagas_anuales, 'pagas_prorrateadas', c.pagas_prorrateadas,
                        'cuenta_cotizacion', public._nom_cuenta(c.cuenta_cotizacion), 'convenio_codigo', c.convenio_codigo, 'categoria', c.categoria, 'puesto', c.puesto, 'bonificaciones', c.bonificaciones,
                        'ocupacion_at', to_jsonb(c) -> 'ocupacion_at', 'tipo_contratacion', to_jsonb(c) -> 'tipo_contratacion', 'colectivo', to_jsonb(c) -> 'colectivo', 'pluriempleo', to_jsonb(c) -> 'pluriempleo',
                        'cotizacion_especial', to_jsonb(c) -> 'cotizacion_especial', 'hijo_autonomo', to_jsonb(c) -> 'hijo_autonomo', 'guarda_legal', to_jsonb(c) -> 'guarda_legal') order by c.vigente_desde), '[]')
                      from public.lab_contrato_condicion c, fechas f where c.contrato_id = s.contrato and c.vigente_desde <= f.ult),
      'salario', jsonb_build_object(
        'filas', (select coalesce(jsonb_agg(jsonb_build_object('concepto_codigo', x.concepto_codigo, 'importe', x.importe::text, 'periodicidad', x.periodicidad, 'origen', x.origen,
                    'vigente_desde', x.vigente_desde, 'vigente_hasta', x.vigente_hasta, 'lote_id', x.lote_id) order by x.vigente_desde, x.concepto_codigo, x.id), '[]')
                    from public.lab_persona_concepto x, fechas f where x.employee_id = s.persona and x.contrato_id = s.contrato and x.vigente_desde <= f.ult),
        'sueltas', (select count(*) from public.lab_persona_concepto x, fechas f where x.employee_id = s.persona and x.contrato_id is null and x.vigente_desde <= f.ult and (x.vigente_hasta is null or x.vigente_hasta >= f.pri))),
      'ausencias', (select coalesce(jsonb_agg(jsonb_build_object('tipo', v.type, 'desde', v.start_date, 'hasta', v.end_date, 'estado', v.status, 'pagada', v.paid) order by v.start_date, v.id), '[]')
                      from public.vacations v, fechas f where v.employee_id = s.persona and v.type <> 'vacaciones' and v.status in ('solicitada', 'aprobada') and v.start_date <= f.ult and v.end_date >= f.pri),
      'actividad', (select coalesce(jsonb_agg(jsonb_build_object('version', a.version, 'codigo', a.codigo) order by a.version), '[]')
                      from (select distinct on (x.version) x.version, x.codigo from public.lab_actividad x, fechas f
                             where x.company_id = p_company and x.cuenta_cotizacion = s.cuenta and x.desde <= f.ult order by x.version, x.desde desc) a),
      -- Hasta que se calcule la retención (NOM3): la última de Cegid o la que ha pedido la persona, la mayor. El mínimo y el máximo son los que pone su contrato.
      'retencion', (select jsonb_build_object('cegid', p.irpf_cegid_pct::text, 'pedida', m.tipo_voluntario_pct::text, 'minimo', s.irpf_min, 'maximo', s.irpf_max)
                      from (select 1) uno left join public.lab_persona p on p.employee_id = s.persona
                      left join lateral (select x.tipo_voluntario_pct from public.lab_modelo_145 x, fechas f where x.employee_id = s.persona and x.efecto_desde <= f.ult order by x.efecto_desde desc, x.created_at desc limit 1) m on true),
      'convenio', (select jsonb_build_object('horas_dia', max(v.horas_dia)::text) from public.lab_convenio v where v.account_id = p_account and v.codigo = s.convenio_codigo),
      'festivos', (select z.festivos from centros z where z.centro is not distinct from s.su_centro)
    ) as entrada
      from ultima s
  )
  select p.persona, p.contrato, p.hasta, p.entrada, (select jsonb_object_agg(e.key, md5(e.value::text)) from jsonb_each(p.entrada) e)
    from partes p order by p.entrada -> 'ficha' ->> 'nombre', p.persona, p.entrada -> 'contrato' ->> 'fecha_alta', p.contrato
$$;
