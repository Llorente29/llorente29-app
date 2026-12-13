-- REC1 · vuelta atrás de 20261213T1306: conta_estimacion_guardar como la dejó la 1016 (sin el cargo del banco).

create or replace function public.conta_estimacion_guardar(
  p_company uuid, p_documento text, p_documento_id uuid, p_grupo text, p_actividad uuid default null,
  p_cobro jsonb default null, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_account uuid := public._conta_estimacion_empresa(p_company);
  v_tipo text;
  v_doc text;
  v_fecha date;
  v_grupo text := nullif(btrim(coalesce(p_grupo, '')), '');
  v_desc text;
  v_fila public.conta_estimacion_grupo;
  v_importe numeric;
  v_quien text := nullif(btrim(coalesce(p_quien_nombre, public.conta_nombre_actor(), '')), '');
  v_c jsonb := coalesce(p_cobro, '{}'::jsonb);
begin
  if p_documento = 'emitida' then
    v_tipo := 'ingresos';
    select coalesce(number_text, series_code || '/' || number::text, 'sin número'), issue_date into v_doc, v_fecha from public.customer_invoice
     where id = p_documento_id and company_id = p_company and account_id = v_account and status <> 'borrador';
  elsif p_documento = 'recibida' then
    v_tipo := 'gastos';
    select coalesce(invoice_number, code, 'sin número'), invoice_date into v_doc, v_fecha from public.supplier_invoice
     where id = p_documento_id and company_id = p_company and account_id = v_account;
  else
    raise exception 'El documento es una factura emitida o recibida.' using errcode = '22023';
  end if;
  if v_doc is null then raise exception 'Esa factura no es de esta empresa.' using errcode = 'P0002'; end if;
  if v_grupo is null then raise exception 'Falta el grupo de %.', v_tipo using errcode = '22023'; end if;
  select descripcion into v_desc from public.conta_grupo_estimacion where tipo = v_tipo and codigo = v_grupo;
  if v_desc is null then raise exception 'El grupo de % «%» no existe.', v_tipo, v_grupo using errcode = '22023'; end if;
  if p_actividad is not null and not exists (select 1 from public.company_activity where id = p_actividad and company_id = p_company) then
    raise exception 'Esa actividad no es de esta empresa.' using errcode = '22023';
  end if;
  if nullif(v_c ->> 'importe', '') is not null and (v_c ->> 'importe') !~ '^-?[0-9]+(\.[0-9]{1,2})?$' then
    raise exception 'El importe del cobro es un número con dos decimales como mucho.' using errcode = '22023';
  end if;
  v_importe := nullif(v_c ->> 'importe', '')::numeric;

  -- El cerrojo de la empresa: dos personas no cogen el mismo número.
  perform 1 from public.company where id = p_company for update;
  insert into public.conta_estimacion_grupo (account_id, company_id, documento, documento_id, actividad_id, grupo, numero,
    cobro_vence, cobro_fecha, cobro_medio, cobro_datos, cobro_importe, cambiado_en, cambiado_por, cambiado_por_nombre)
  values (v_account, p_company, p_documento, p_documento_id, p_actividad, v_grupo,
    coalesce((select max(g.numero) from public.conta_estimacion_grupo g
               left join public.customer_invoice ci on p_documento = 'emitida' and ci.id = g.documento_id
               left join public.supplier_invoice si on p_documento = 'recibida' and si.id = g.documento_id
              where g.company_id = p_company and g.documento = p_documento
                and extract(year from coalesce(ci.issue_date, si.invoice_date)) = extract(year from v_fecha)), 0) + 1,
    nullif(v_c ->> 'vence', '')::date, nullif(v_c ->> 'fecha', '')::date, nullif(btrim(coalesce(v_c ->> 'medio', '')), ''),
    nullif(btrim(coalesce(v_c ->> 'datos', '')), ''), v_importe, now(), auth.uid(), v_quien)
  on conflict (documento, documento_id) do update set actividad_id = excluded.actividad_id, grupo = excluded.grupo,
    numero = coalesce(public.conta_estimacion_grupo.numero, excluded.numero),
    cobro_vence = excluded.cobro_vence, cobro_fecha = excluded.cobro_fecha, cobro_medio = excluded.cobro_medio,
    cobro_datos = excluded.cobro_datos, cobro_importe = excluded.cobro_importe,
    cambiado_en = excluded.cambiado_en, cambiado_por = excluded.cambiado_por, cambiado_por_nombre = excluded.cambiado_por_nombre
  returning * into v_fila;

  return jsonb_build_object('numero', v_fila.numero, 'grupo', v_grupo, 'actividad_id', p_actividad,
    'texto', format('Guardada la factura %s con el número %s: grupo %s %s%s. Ya entra en el libro de %s.', v_doc, v_fila.numero, v_grupo, v_desc,
      case when v_fila.cobro_fecha is not null then format(', %s el %s', case when p_documento = 'emitida' then 'cobrada' else 'pagada' end, to_char(v_fila.cobro_fecha, 'DD/MM/YYYY')) else '' end,
      v_tipo));
end $$;
comment on function public.conta_estimacion_guardar(uuid, text, uuid, text, uuid, jsonb, text) is
  'AUT1b · Guarda en los libros una factura emitida o recibida de un autónomo en estimación: grupo, actividad y cobro o pago; la primera vez le da su número (uno más por empresa, documento y año). Devuelve el número y la frase de lo guardado.';
revoke all on function public.conta_estimacion_guardar(uuid, text, uuid, text, uuid, jsonb, text) from public, anon;
grant execute on function public.conta_estimacion_guardar(uuid, text, uuid, text, uuid, jsonb, text) to authenticated, service_role;
