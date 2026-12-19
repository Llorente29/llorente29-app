-- supabase/migrations/20261219T2000_0o3657_tra1a_personal_teclear.sql
--
-- TRA1a (19/12) · TECLEAR EL PERSONAL DEL AUTÓNOMO EN SUMIED (la pantalla «Trabajadores» de ERP10, tabla 018).
-- Hasta hoy conta_estimacion_personal solo se llenaba con el fichero de ERP10. AÑADE dos funciones (guardar y borrar una línea de
-- personal de un mes y una actividad); no cambia ninguna existente ni mueve ninguna fila. Lo que se teclea (origen «sumied») lo
-- leen igual el 111 (RET2a), el 130 y el cuadre. Un mes que cae en un 130 o un 111 ya presentado no se toca, ni una línea que viene de ERP10 (la importación la devolvería); las tecleadas numeran desde 1001 para no chocar con las de ERP10. Nada del camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261219T2000_0o3657_tra1a_personal_teclear.down.sql

create or replace function public.conta_estimacion_personal_guardar(p_company uuid, p_linea jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_account uuid := public._conta_estimacion_empresa(p_company);
  v_id uuid := nullif(p_linea->>'id', '')::uuid;
  v_act uuid := nullif(p_linea->>'actividad_id', '')::uuid;
  v_ej integer := nullif(p_linea->>'ejercicio', '')::integer;
  v_mes smallint := nullif(p_linea->>'mes', '')::smallint;
  v_tra integer := coalesce(nullif(p_linea->>'trabajadores', '')::integer, 0);
  v_sue numeric := coalesce(nullif(p_linea->>'sueldo', '')::numeric, 0);
  v_esp numeric := coalesce(nullif(p_linea->>'especie', '')::numeric, 0);
  v_bas numeric := coalesce(nullif(p_linea->>'base_irpf', '')::numeric, 0);
  v_cuo numeric := coalesce(nullif(p_linea->>'cuota_irpf', '')::numeric, 0);
  v_ss numeric := coalesce(nullif(p_linea->>'seguridad_social', '')::numeric, 0);
  v_ind numeric := coalesce(nullif(p_linea->>'indemnizaciones', '')::numeric, 0);
  v_die numeric := coalesce(nullif(p_linea->>'dietas', '')::numeric, 0);
  v_apo numeric := coalesce(nullif(p_linea->>'aportaciones', '')::numeric, 0);
  v_mut numeric := coalesce(nullif(p_linea->>'mutua', '')::numeric, 0);
  v_x numeric; v_ej0 integer; v_mes0 smallint; v_linea integer; v_origen text;
begin
  if v_act is null or not exists (select 1 from public.company_activity where id = v_act and company_id = p_company) then
    raise exception 'Elige una actividad de esta empresa.' using errcode = '22023';
  end if;
  if v_ej is null or v_ej not between 2000 and 2100 or v_mes is null or v_mes not between 1 and 12 then
    raise exception 'Pon el año y el mes del personal.' using errcode = '22023';
  end if;
  if v_tra < 0 then raise exception 'El número de trabajadores no puede ser negativo.' using errcode = '22023'; end if;
  foreach v_x in array array[v_sue, v_esp, v_bas, v_cuo, v_ss, v_ind, v_die, v_apo, v_mut] loop
    if v_x < 0 or v_x <> round(v_x, 2) or v_x > 99999999 then
      raise exception 'Los importes van de 0 en adelante, con dos decimales como mucho.' using errcode = '22023';
    end if;
  end loop;
  if v_cuo > v_bas then raise exception 'La retención de IRPF no puede ser mayor que su base.' using errcode = '22023'; end if;
  if v_tra = 0 and (v_sue + v_esp + v_bas + v_cuo + v_ss + v_ind + v_die + v_apo + v_mut) > 0 then
    raise exception 'Hay importes pero ningún trabajador: pon cuántos son.' using errcode = '22023';
  end if;
  if v_id is not null then
    select ejercicio, mes, origen into v_ej0, v_mes0, v_origen from public.conta_estimacion_personal where id = v_id and company_id = p_company and account_id = v_account;
    if v_ej0 is null then raise exception 'Esa línea de personal no es de esta empresa.' using errcode = 'P0002'; end if;
    if v_origen = 'erp10' then raise exception 'Esa línea viene de ERP10: se cambia allí (si no, la próxima importación la devolvería).' using errcode = '22023'; end if;
    if exists (select 1 from public.tax_return t where t.company_id = p_company and t.form_code = '111' and t.fiscal_year = v_ej0
                  and t.status in ('filed', 'booked', 'paid', 'offset', 'refunded') and t.period in (lpad(v_mes0::text, 2, '0'), ((v_mes0 + 2) / 3)::text || 'T')) then
      raise exception 'El mes % de % está en un 111 ya presentado: no se cambia.', v_mes0, v_ej0 using errcode = '22023';
    end if;
    if exists (select 1 from public.conta_modelo_fraccionado m where m.company_id = p_company and m.modelo = '130' and m.ejercicio = v_ej0
                  and m.trimestre = (v_mes0 + 2) / 3 and m.estado = 'presentado') then
      raise exception 'El mes % de % está en un 130 ya presentado: no se cambia.', v_mes0, v_ej0 using errcode = '22023';
    end if;
  end if;
  if exists (select 1 from public.conta_modelo_fraccionado m where m.company_id = p_company and m.modelo = '130' and m.ejercicio = v_ej
                and m.trimestre = (v_mes + 2) / 3 and m.estado = 'presentado') then
    raise exception 'El mes % de % está en un 130 ya presentado: no se cambia.', v_mes, v_ej using errcode = '22023';
  end if;
  if exists (select 1 from public.tax_return t where t.company_id = p_company and t.form_code = '111' and t.fiscal_year = v_ej
                  and t.status in ('filed', 'booked', 'paid', 'offset', 'refunded') and t.period in (lpad(v_mes::text, 2, '0'), ((v_mes + 2) / 3)::text || 'T')) then
    raise exception 'El mes % de % está en un 111 ya presentado: no se cambia.', v_mes, v_ej using errcode = '22023';
  end if;

  if v_id is null then
    perform 1 from public.company where id = p_company for update;
    select greatest(coalesce(max(linea), 0), 1000) + 1 into v_linea from public.conta_estimacion_personal
     where company_id = p_company and actividad_id = v_act and ejercicio = v_ej and mes = v_mes;
    insert into public.conta_estimacion_personal (account_id, company_id, actividad_id, ejercicio, mes, linea, trabajadores, sueldo, especie, base_irpf, cuota_irpf,
      seguridad_social, indemnizaciones, dietas, aportaciones, mutua, origen, creado_por_nombre)
    values (v_account, p_company, v_act, v_ej, v_mes, v_linea, v_tra, v_sue, v_esp, v_bas, v_cuo, v_ss, v_ind, v_die, v_apo, v_mut, 'sumied', public.conta_nombre_actor())
    returning id into v_id;
  else
    perform 1 from public.company where id = p_company for update;
    select greatest(coalesce(max(linea), 0), 1000) + 1 into v_linea from public.conta_estimacion_personal
     where company_id = p_company and actividad_id = v_act and ejercicio = v_ej and mes = v_mes and id <> v_id;
    update public.conta_estimacion_personal pe
       set trabajadores = v_tra, sueldo = v_sue, especie = v_esp, base_irpf = v_bas, cuota_irpf = v_cuo, seguridad_social = v_ss,
           indemnizaciones = v_ind, dietas = v_die, aportaciones = v_apo, mutua = v_mut,
           actividad_id = v_act, ejercicio = v_ej, mes = v_mes,
           linea = case when (pe.actividad_id, pe.ejercicio, pe.mes) = (v_act, v_ej, v_mes) then pe.linea else v_linea end
     where pe.id = v_id and pe.company_id = p_company and pe.account_id = v_account;
  end if;
  -- El mes queda abierto (la cabecera de la 013), una sola vez.
  insert into public.conta_estimacion_personal_mes (account_id, company_id, actividad_id, ejercicio, mes, origen, creado_por_nombre)
  values (v_account, p_company, v_act, v_ej, v_mes, 'sumied', public.conta_nombre_actor())
  on conflict (company_id, actividad_id, ejercicio, mes) do nothing;
  return jsonb_build_object('id', v_id, 'texto', format('Guardado: personal de %s/%s, %s trabajador(es), sueldo %s € y retención %s €.',
    lpad(v_mes::text, 2, '0'), v_ej, v_tra, replace(v_sue::text, '.', ','), replace(v_cuo::text, '.', ',')));
end $$;
comment on function public.conta_estimacion_personal_guardar(uuid, jsonb) is
  'TRA1a · Da de alta (sin id) o cambia una línea de personal de un mes y una actividad de un autónomo en estimación. No toca un mes de un 130 presentado. Devuelve la frase.';
revoke all on function public.conta_estimacion_personal_guardar(uuid, jsonb) from public, anon;
grant execute on function public.conta_estimacion_personal_guardar(uuid, jsonb) to authenticated, service_role;

create or replace function public.conta_estimacion_personal_borrar(p_company uuid, p_linea uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_account uuid := public._conta_estimacion_empresa(p_company);
  v_ej integer; v_mes smallint; v_origen text;
begin
  select ejercicio, mes, origen into v_ej, v_mes, v_origen from public.conta_estimacion_personal where id = p_linea and company_id = p_company and account_id = v_account;
  if v_ej is null then raise exception 'Esa línea de personal no es de esta empresa.' using errcode = 'P0002'; end if;
  if v_origen = 'erp10' then raise exception 'Esa línea viene de ERP10: se borra allí (si no, la próxima importación la devolvería).' using errcode = '22023'; end if;
  if exists (select 1 from public.tax_return t where t.company_id = p_company and t.form_code = '111' and t.fiscal_year = v_ej
                  and t.status in ('filed', 'booked', 'paid', 'offset', 'refunded') and t.period in (lpad(v_mes::text, 2, '0'), ((v_mes + 2) / 3)::text || 'T')) then
    raise exception 'El mes % de % está en un 111 ya presentado: no se borra.', v_mes, v_ej using errcode = '22023';
  end if;
  if exists (select 1 from public.conta_modelo_fraccionado m where m.company_id = p_company and m.modelo = '130' and m.ejercicio = v_ej
                and m.trimestre = (v_mes + 2) / 3 and m.estado = 'presentado') then
    raise exception 'El mes % de % está en un 130 ya presentado: no se borra.', v_mes, v_ej using errcode = '22023';
  end if;
  delete from public.conta_estimacion_personal where id = p_linea and company_id = p_company and account_id = v_account;
  return jsonb_build_object('texto', format('Borrada la línea de personal de %s/%s.', lpad(v_mes::text, 2, '0'), v_ej));
end $$;
comment on function public.conta_estimacion_personal_borrar(uuid, uuid) is 'TRA1a · Borra una línea de personal de un mes (no si está en un 130 presentado). Devuelve la frase.';
revoke all on function public.conta_estimacion_personal_borrar(uuid, uuid) from public, anon;
grant execute on function public.conta_estimacion_personal_borrar(uuid, uuid) to authenticated, service_role;
