-- cambia: public.conta_venta_emitir · prueba: supabase/staging/sql/20261211_e8b_una_pieza_prueba.sql
-- cambia: public.conta_venta_modificar_emitida · prueba: supabase/staging/sql/20261211_e8b_una_pieza_prueba.sql
-- cambia: public.conta_venta_se_puede_modificar · prueba: supabase/staging/sql/20261211_e8b_una_pieza_prueba.sql
--
-- supabase/migrations/20261211T1700_e8b_una_pieza_y_cuotas.sql
--
-- E8b · Lo que pidió Julio el 11/12 (16:48) sobre el #1118, antes de fusionar:
--   1. UNA SOLA PIEZA para los apuntes de una factura de venta: _conta_venta_apuntes, sacada tal cual de
--      conta_venta_emitir (sus mismas líneas, sin cambiar ni una). emitir la llama en su sitio (CAMBIA en caliente, la misma
--      firma) y «Modificar» también; se quita la copia de la 1530 (_conta_venta_e8_apuntes, que en producción aún no existe:
--      va en la misma tanda). Al final, la comprobación sobre las facturas de verdad (abajo): si una sola emitida no da
--      exactamente sus apuntes guardados con la pieza, PARA.
--   2. CUOTAS: al cambiar el cliente de una factura, sus cuotas vivas (conta_linea, conta_tarifa, lo importado de GoCardless)
--      y el pagador de GoCardless (con su mandato) pasan al cliente nuevo, como el #1086 (_conta_venta_e8_cuotas: lo que se
--      mueve y lo que enseña la confirmación).
--   3. EL RECIBO de la factura (conta_recibo.invoice_id) pasa con ella al cliente nuevo; si el nuevo ya tiene recibo ese
--      mes, para y lo dice. El estado de los recibos (E9f) se rehace desde el mes de la factura con su pieza de siempre.
-- «¿Se puede?» devuelve además las cuotas y el recibo, para la confirmación.
-- Nada en el camino del pedido. Vuelta atrás: supabase/vuelta-atras/20261211T1700_e8b_una_pieza_y_cuotas.down.sql (las cuatro,
-- restauradas de su respaldo, y fuera las tres nuevas).

-- Respuesta 1 al V04: lo que esta migración reemplaza o quita, guardado tal cual ANTES de tocarlo (funcion_respaldo); su vuelta
-- atrás lo restaura de aquí, byte a byte. conta_venta_emitir es la de producción; las otras tres, las de la 1530 de esta tanda.
select public._respaldar_funcion('public.conta_venta_emitir(uuid,text)', '20261211T1700_e8b_una_pieza_y_cuotas');
select public._respaldar_funcion('public.conta_venta_modificar_emitida(uuid,jsonb,jsonb,jsonb,boolean,text)', '20261211T1700_e8b_una_pieza_y_cuotas');
select public._respaldar_funcion('public.conta_venta_se_puede_modificar(uuid)', '20261211T1700_e8b_una_pieza_y_cuotas');
select public._respaldar_funcion('public._conta_venta_e8_apuntes(uuid,text,text)', '20261211T1700_e8b_una_pieza_y_cuotas');

create or replace function public._conta_venta_apuntes(p_id uuid, p_texto text, p_cta430 text, p_c jsonb, p_quien text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
-- E8 · Los apuntes del asiento de una factura de venta: los de conta_venta_emitir, sacados aquí tal cual para que emitir y
-- «Modificar» (conta_venta_modificar_emitida) los armen con la MISMA pieza. p_c son sus cifras como las calcula emitir
-- (_conta_venta_cifras o, en una rectificativa, _conta_venta_diferencia; con los suplidos en el total) y p_cta430, la 430
-- que cobra. Puede crear la 4730 si la empresa no tiene la de las retenciones de expedidas, como emitir.
declare
  v_f public.customer_invoice; v_orig public.customer_invoice; v_c jsonb := p_c; v_texto text := p_texto; v_cta430 text := p_cta430;
  v_quien text := coalesce(p_quien, public.conta_nombre_actor()); v_lineas jsonb := '[]'::jsonb; v_x jsonb; v_cta text; v_cta477 text; v_cta473 text;
  v_signo numeric; v_r jsonb; v_trato text; v_s record;
begin
  select * into v_f from public.customer_invoice where id = p_id;
  if v_f.doc_type = 'rectificativa' then select * into v_orig from public.customer_invoice where id = v_f.corrects_id; end if;
  -- El asiento: 430 por el total; 70x por cuenta; 477 por tipo (con su libro);
  -- el recargo a la misma 477, sin libro; la retención a la 473. Una
  -- rectificativa en negativo pone cada importe en el otro lado.
  v_signo := case when (v_c->>'total')::numeric < 0 then -1 else 1 end;
  if (v_c->>'total')::numeric <> 0 then
    v_lineas := v_lineas || jsonb_build_array(jsonb_build_object('cuenta', v_cta430, 'tercero_id', v_f.party_id, 'documento', v_texto, 'concepto', 'Factura ' || v_texto,
      'debe', case when v_signo > 0 then (v_c->>'total')::numeric else 0 end, 'haber', case when v_signo < 0 then -(v_c->>'total')::numeric else 0 end));
  end if;
  -- V03 E2: la 70x por cuenta Y, dentro de ella, la parte sin IVA aparte: esa
  -- parte es la base de su tipo exento y lleva en su apunte el tipo, la base y
  -- el libro (no hay 477 a cero). Por cuenta suma lo mismo que v_c->'cuentas'
  -- (las mismas líneas: las suyas y, en una rectificativa, menos las de la que
  -- corrige; «datos» no cambia importes y «anular» deja las nuevas a cero).
  for v_x in
    with d as (
      select l.revenue_account_id as c, case when t.treatment = 'exempt' then l.tax_rate_id end as k, l.amount as b
        from public.customer_invoice_line l join public.tax_rate t on t.id = l.tax_rate_id
       where l.invoice_id = p_id and coalesce(v_f.correction_kind, '') not in ('anular', 'datos')
      union all
      select l.revenue_account_id, case when t.treatment = 'exempt' then l.tax_rate_id end, -l.amount
        from public.customer_invoice_line l join public.tax_rate t on t.id = l.tax_rate_id
       where v_f.doc_type = 'rectificativa' and coalesce(v_f.correction_kind, '') <> 'datos' and l.invoice_id = v_f.corrects_id)
    select jsonb_build_object('cuenta_id', c, 'tipo_id', k, 'base', sum(b)) from d group by c, k having sum(b) <> 0 order by c, k nulls first
  loop
    select code into v_cta from public.company_account where id = (v_x->>'cuenta_id')::uuid;
    v_lineas := v_lineas || jsonb_build_array(jsonb_build_object('cuenta', v_cta, 'tercero_id', v_f.party_id, 'documento', v_texto, 'concepto', 'Factura ' || v_texto,
      'haber', greatest((v_x->>'base')::numeric, 0), 'debe', greatest(-(v_x->>'base')::numeric, 0))
      || case when v_x->>'tipo_id' is not null
              then jsonb_build_object('iva', jsonb_build_object('tipo_id', v_x->>'tipo_id', 'base', abs((v_x->>'base')::numeric), 'libro', 'issued', 'facturas', 1))
              else '{}'::jsonb end);
  end loop;
  -- R23d · Cada suplido, al haber de su 521.
  for v_s in select s.concept, s.amount, a.code from public.customer_invoice_suplido s join public.company_account a on a.id = s.company_account_id
              where s.invoice_id = p_id order by s.position loop
    v_lineas := v_lineas || jsonb_build_array(jsonb_build_object('cuenta', v_s.code, 'tercero_id', v_f.party_id, 'documento', v_texto,
      'concepto', 'Suplidos factura ' || v_texto || ' · ' || v_s.concept, 'haber', v_s.amount, 'debe', 0));
  end loop;
  for v_x in select * from jsonb_array_elements(v_c->'tipos') loop
    -- V03 E2: el tipo exento no lleva 477 (va en su 70x, arriba).
    select treatment into v_trato from public.tax_rate where id = (v_x->>'tipo_id')::uuid;
    continue when v_trato = 'exempt';
    select a.code into v_cta477 from public.company_account_link k join public.company_account a on a.id = k.company_account_id
     where k.company_id = v_f.company_id and k.entity = 'tax_rate' and k.entity_id = v_x->>'tipo_id' and k.role = 'repercutido' limit 1;
    if v_cta477 is null then
      select code into v_cta477 from public.company_account where company_id = v_f.company_id and code like '477%' and code <> '47700000'
         and (name ilike '%' || to_char((v_x->>'pct')::numeric, 'FM990') || ' %%' or name ilike '%' || to_char((v_x->>'pct')::numeric, 'FM990') || '%') order by code limit 1;
    end if;
    if v_cta477 is null then raise exception 'Falta en tu plan la 477 del IVA repercutido al % %%.', to_char((v_x->>'pct')::numeric, 'FM990D##') using errcode = '23514'; end if;
    v_lineas := v_lineas || jsonb_build_array(jsonb_build_object('cuenta', v_cta477, 'tercero_id', v_f.party_id, 'documento', v_texto, 'concepto', 'IVA factura ' || v_texto,
      'haber', greatest((v_x->>'iva')::numeric, 0), 'debe', greatest(-(v_x->>'iva')::numeric, 0),
      'iva', jsonb_build_object('tipo_id', v_x->>'tipo_id', 'base', abs((v_x->>'base')::numeric), 'libro', 'issued', 'facturas', 1)));
    if (v_x->>'rec')::numeric <> 0 then
      v_lineas := v_lineas || jsonb_build_array(jsonb_build_object('cuenta', v_cta477, 'tercero_id', v_f.party_id, 'documento', v_texto, 'concepto', 'Recargo de equivalencia factura ' || v_texto,
        'haber', greatest((v_x->>'rec')::numeric, 0), 'debe', greatest(-(v_x->>'rec')::numeric, 0)));
    end if;
  end loop;
  if (v_c->>'retencion')::numeric <> 0 then
    -- La retención que te hace el cliente es un pago a cuenta TUYO: 473. El
    -- enlace «retención → cuenta» de la empresa es el de las compras (4751, la
    -- que tú ingresas por otros), y aquí no vale.
    -- E5e: la retención de expedidas de Parámetros › Asignación de cuentas (la primera 473, como antes).
    v_cta473 := public.conta_cuenta_asignada(v_f.company_id, 'ret_exp_profesionales');
    if v_cta473 is null then
      v_r := public.company_account_add(v_f.company_id, '4730', 'Retenciones que te hacen tus clientes', null, null, null, v_quien, 'manual');
      v_cta473 := v_r->>'code';
    end if;
    v_lineas := v_lineas || jsonb_build_array(jsonb_build_object('cuenta', v_cta473, 'tercero_id', v_f.party_id, 'documento', v_texto, 'concepto', 'Retención factura ' || v_texto,
      'debe', greatest((v_c->>'retencion')::numeric, 0), 'haber', greatest(-(v_c->>'retencion')::numeric, 0)));
  end if;

  -- Cada apunte, con el local de la factura o «común» (la analítica por local lo pide al validar).
  select coalesce(jsonb_agg(x || case when v_f.location_id is not null then jsonb_build_object('local_id', v_f.location_id) else jsonb_build_object('comun', true) end order by i), '[]'::jsonb)
    into v_lineas from jsonb_array_elements(v_lineas) with ordinality as t(x, i);
  return v_lineas;
end $function$;
revoke all on function public._conta_venta_apuntes(uuid, text, text, jsonb, text) from public, anon, authenticated;

create or replace function public._conta_venta_apuntes_iguales(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
-- E8 · ¿Los apuntes que arma hoy _conta_venta_apuntes son los que tiene guardados el asiento de esta factura? Para comprobar,
-- sobre facturas de verdad, que sacar la pieza de conta_venta_emitir no cambia lo que emite. Devuelve los dos lados.
-- Solo lee: si la factura lleva retención y la empresa no tiene asignada su 473, no compara (armarla la crearía).
declare
  v_f public.customer_invoice; v_c jsonb; v_430 text; v_guardado text; v_ahora text; v_l jsonb;
begin
  select * into v_f from public.customer_invoice where id = p_id;
  if v_f.id is null or v_f.entry_id is null then return jsonb_build_object('compara', false, 'porque', 'sin asiento'); end if;
  v_c := case when v_f.doc_type = 'rectificativa' then public._conta_venta_diferencia(p_id) else public._conta_venta_cifras(p_id) end;
  v_c := jsonb_set(v_c, '{total}', to_jsonb((v_c->>'total')::numeric + coalesce((select sum(amount) from public.customer_invoice_suplido where invoice_id = p_id), 0)));
  if (v_c->>'retencion')::numeric <> 0 and public.conta_cuenta_asignada(v_f.company_id, 'ret_exp_profesionales') is null then
    return jsonb_build_object('compara', false, 'porque', 'retención sin 473 asignada');
  end if;
  select a.code into v_430 from public.journal_line l join public.company_account a on a.id = l.company_account_id
   where l.entry_id = v_f.entry_id and a.code like '43%' order by l.position limit 1;
  select string_agg(concat_ws('|', a.code, round(l.debit, 2), round(l.credit, 2), l.concept, l.tax_rate_id, round(l.tax_base, 2), l.location_id, l.is_common), ' ; ' order by l.position)
    into v_guardado from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id = v_f.entry_id;
  v_l := public._conta_venta_apuntes(p_id, v_f.number_text, v_430, v_c, null);
  select string_agg(concat_ws('|', x->>'cuenta', round(coalesce((x->>'debe')::numeric, 0), 2), round(coalesce((x->>'haber')::numeric, 0), 2), x->>'concepto',
                              x->'iva'->>'tipo_id', round((x->'iva'->>'base')::numeric, 2), x->>'local_id', coalesce((x->>'comun')::boolean, false)), ' ; ' order by o)
    into v_ahora from jsonb_array_elements(v_l) with ordinality as t(x, o);
  return jsonb_build_object('compara', true, 'iguales', v_guardado is not distinct from v_ahora, 'guardado', v_guardado, 'ahora', v_ahora);
end $function$;
revoke all on function public._conta_venta_apuntes_iguales(uuid) from public, anon, authenticated;

create or replace function public._conta_venta_e8_cuotas(p_company uuid, p_party uuid, p_fecha date)
returns jsonb
language sql
stable
security definer
set search_path to 'public'
as $function$
  -- E8 (1700) · Lo que se le cobra cada mes a un cliente desde el mes de la factura (sus cuotas vivas): las líneas
  -- (conta_linea) y las tarifas (conta_tarifa) sin acabar antes de ese mes. Es lo que pasa al cliente nuevo al cambiar el
  -- cliente de una factura (Julio, 11/12) y lo que enseña la confirmación, antes → después.
  select coalesce(jsonb_agg(x order by x->>'clase', x->>'servicio', x->>'detalle'), '[]'::jsonb) from (
    select jsonb_build_object('clase', 'linea', 'id', l.id, 'servicio', s.nombre, 'detalle', coalesce(nullif(btrim(l.detalle), ''), l.empleado_nombre, l.tipo),
                              'importe', l.importe_propio, 'periodo', l.periodo, 'desde', l.desde, 'hasta', coalesce(l.hasta, l.baja_el)) x
      from public.conta_linea l left join public.conta_servicio s on s.id = l.servicio_id
     where l.company_id = p_company and l.party_id = p_party
       and coalesce(l.hasta, l.baja_el, 'infinity'::date) >= date_trunc('month', p_fecha)::date
       and (l.baja_el is null or l.baja_el >= date_trunc('month', p_fecha)::date)
    union all
    select jsonb_build_object('clase', 'tarifa', 'id', t.id, 'servicio', s.nombre, 'detalle', coalesce(nullif(btrim(t.motivo), ''), 'tarifa propia'),
                              'importe', t.importe, 'periodo', t.periodo, 'desde', t.desde, 'hasta', t.hasta)
      from public.conta_tarifa t left join public.conta_servicio s on s.id = t.servicio_id
     where t.company_id = p_company and t.party_id = p_party
       and coalesce(t.hasta, 'infinity'::date) >= date_trunc('month', p_fecha)::date
  ) q
$function$;
revoke all on function public._conta_venta_e8_cuotas(uuid, uuid, date) from public, anon, authenticated;

create or replace function public.conta_venta_emitir(p_id uuid, p_quien_nombre text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_f public.customer_invoice; v_orig public.customer_invoice; v_c jsonb; v_anio int; v_num int; v_texto text; v_serie text; v_digitos int := 4;
  v_empieza int; v_por_anio boolean; v_cta430 text; v_r jsonb; v_lineas jsonb := '[]'::jsonb; v_x jsonb; v_cta text; v_cta477 text; v_cta473 text; v_entry uuid; v_val jsonb;
  v_nombre text; v_signo numeric; v_prev text; v_hash text; v_emisor text; v_quien text := coalesce(p_quien_nombre, public.conta_nombre_actor());
  v_tipo_libro text; v_nif text; v_esta jsonb; v_cierre boolean; v_formato text;
  v_falta text; v_trato text;
  v_sup numeric := 0; v_s record;
  v_simpl boolean := false;
begin
  select * into v_f from public.customer_invoice where id = p_id for update;
  if v_f.id is null or not public.belongs_to_account(v_f.account_id) then raise exception 'Esa factura no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_f.account_id) then
    raise exception 'Solo un administrador o un encargado de la cuenta emite facturas.' using errcode = '42501';
  end if;
  if v_f.status <> 'borrador' then raise exception 'La factura % ya está emitida.', v_f.number_text using errcode = '23514'; end if;
  -- V01 entrega 2: una factura resumen de un cierre no lleva cliente; se emite
  -- al validar su cierre, y aquí solo llega su rectificativa.
  v_cierre := v_f.origin = 'cierre_dia';
  if v_cierre and v_f.doc_type <> 'rectificativa' then
    raise exception 'Una factura resumen se emite al validar su cierre, en Ventas › Cierres del día.' using errcode = '23514';
  end if;
  -- R23n · Una factura simplificada (F2): la de una serie de simplificadas de la empresa (invoice_series.doc_type
  -- 'simplified'), que no sea la de un cierre del día. Sin destinatario: no pide NIF (RD 1619/2012, art. 7). Lleva su
  -- cliente de Contactos solo para su 430 (en QBO, «Clientes varios»).
  v_simpl := not v_cierre and v_f.doc_type = 'factura'
             and exists (select 1 from public.invoice_series s where s.company_id = v_f.company_id and s.code = v_f.series_code and s.is_active and s.doc_type = 'simplified');
  v_nombre := v_f.customer->>'nombre';
  v_nif := v_f.customer->>'nif';
  if not v_cierre then
    if v_f.party_id is null then raise exception 'Falta el cliente: elige uno de Contactos o dalo de alta.' using errcode = '23514'; end if;
    if coalesce(btrim(v_nif), '') = '' and not v_simpl then
      raise exception 'Falta el NIF de %: una factura lo lleva. Ponlo en su ficha de Contactos.', coalesce(v_nombre, 'el cliente') using errcode = '23514';
    end if;
  end if;

  if v_f.doc_type = 'rectificativa' then
    select * into v_orig from public.customer_invoice where id = v_f.corrects_id;
    if v_orig.status <> 'emitida' then raise exception 'La factura que se corrige (%) no está emitida o ya está anulada.', v_orig.number_text using errcode = '23514'; end if;
    if coalesce(btrim(v_f.correction_reason), '') = '' then raise exception 'Falta el motivo de la corrección: va en la factura.' using errcode = '23514'; end if;
    v_c := public._conta_venta_diferencia(p_id);
    if v_f.correction_kind = 'importes' and (v_c->>'total')::numeric = 0 and (v_c->>'base')::numeric = 0 then
      raise exception 'Las líneas son iguales que las de %: no hay nada que corregir.', v_orig.number_text using errcode = '23514';
    end if;
  else
    if not exists (select 1 from public.customer_invoice_line where invoice_id = p_id) then raise exception 'La factura no tiene líneas.' using errcode = '23514'; end if;
    v_c := public._conta_venta_cifras(p_id);
    if (v_c->>'total')::numeric <= 0 then raise exception 'El total de la factura es %: una factura va en positivo (para restar, «Corregir» la que toca).', v_c->>'total' using errcode = '23514'; end if;
    -- R23n · Una simplificada no pasa de 3.000 € (art. 4.1 del RD 1619/2012, el tope más alto).
    if v_simpl and (v_c->>'total')::numeric > 3000 then
      raise exception 'Una factura simplificada no pasa de 3.000 €: esta es de % €. Hazla con su cliente.', v_c->>'total' using errcode = '23514';
    end if;
  end if;
  -- R23d · Los suplidos de la factura (customer_invoice_suplido): sin IVA y fuera de la base; suman al total y a la 430, y
  -- cada uno va al haber de su 521. No pasan por el libro de IVA. Una rectificativa aún no los lleva.
  select coalesce(sum(amount), 0) into v_sup from public.customer_invoice_suplido where invoice_id = p_id;
  if v_sup <> 0 then
    if v_f.doc_type = 'rectificativa' then raise exception 'Una rectificativa aún no lleva suplidos.' using errcode = '23514'; end if;
    v_c := jsonb_set(v_c, '{total}', to_jsonb((v_c->>'total')::numeric + v_sup));
  end if;

  -- V03 E2 · Una línea sin IVA necesita su porqué, con Verifactu encendido o
  -- no: la ley pide en la factura la causa de la exención o de la no sujeción
  -- (RD 1619/2012, art. 6.1.j), y el libro y el 303 la necesitan. La regla y
  -- sus frases son las de la comprobación de Verifactu (tablero 27). Antes del
  -- número: si falta, la factura sigue en borrador y no gasta ninguno. La
  -- rectificativa hereda el porqué de la que corrige.
  if v_f.doc_type = 'rectificativa' and not exists (select 1 from public.verifactu_operacion where invoice_id = p_id) then
    insert into public.verifactu_operacion (invoice_id, account_id, company_id, calificacion, exenta, clave_regimen, updated_by_name)
    select p_id, o.account_id, o.company_id, o.calificacion, o.exenta, o.clave_regimen, v_quien
      from public.verifactu_operacion o where o.invoice_id = v_f.corrects_id and o.account_id = v_f.account_id;
  end if;
  select x->>'frase' into v_falta from jsonb_array_elements(public._verifactu_desglose(p_id)->'faltas') x
   where x->>'campo' = 'tipo_venta' limit 1;
  if v_falta is not null then
    raise exception '%', v_falta using errcode = '23514', hint = 'tipo_venta';
  end if;

  -- El número: su serie (la de la empresa en Numeración, si la tiene: sus
  -- cifras, por dónde empieza y si vuelve a 1 cada año; si no, 4 cifras, desde
  -- el 1 y por año) y el año de la fecha.
  v_serie := v_f.series_code;
  select digits, starts_at, reset_yearly, formato into v_digitos, v_empieza, v_por_anio, v_formato
    from public.invoice_series where company_id = v_f.company_id and code = v_serie and is_active;
  v_digitos := coalesce(v_digitos, 4); v_empieza := coalesce(v_empieza, 1); v_por_anio := coalesce(v_por_anio, true);
  v_anio := extract(year from v_f.issue_date)::int;
  -- F27 · Una rectificativa de QBO, en su serie 2: con ERP10 leído hace menos de 30 minutos, el mayor de ERP10 y de Sumied, más uno.
  if v_f.doc_type = 'rectificativa' and v_serie = public._conta_qbo_serie_rectificativas(v_f.company_id) then
    v_num := public._conta_qbo_numerar_leido(v_f.company_id, v_serie, v_anio);
  else
  insert into public.customer_invoice_counter (company_id, account_id, series_code, fiscal_year, last_number)
  values (v_f.company_id, v_f.account_id, v_serie, case when v_por_anio then v_anio else 0 end, v_empieza)
  on conflict (company_id, series_code, fiscal_year) do update set last_number = public.customer_invoice_counter.last_number + 1
  returning last_number into v_num;
  end if;
  v_texto := v_serie || '-' || case when v_por_anio then v_anio || '/' else '' end || lpad(v_num::text, v_digitos, '0');
  -- G05 (1007): la serie con su formato, el de la gestoría («{año}/{serie}/{número}» en QBO: 2026/1/141).
  if v_formato is not null then v_texto := public._conta_numero_con_formato(v_formato, v_anio, v_serie, v_num); end if;

  -- La 430 del cliente: la suya, o una nueva de la 4300 con su nombre. La de
  -- una factura resumen, la del canal: la que cobra en el asiento de su cierre.
  if v_cierre then
    select a.code into v_cta430 from public.journal_line l join public.company_account a on a.id = l.company_account_id
     where l.entry_id = v_orig.entry_id and a.code like '43%' and l.debit > 0 order by l.debit desc, l.position limit 1;
    if v_cta430 is null then raise exception 'No encuentro la 430 del canal en el asiento de la %.', v_orig.number_text using errcode = '23514'; end if;
  end if;
  if v_cta430 is null then
  select a.code into v_cta430 from public.company_account_link k join public.company_account a on a.id = k.company_account_id
   where k.company_id = v_f.company_id and k.entity = 'customer' and k.entity_id = v_f.party_id::text and k.role = 'principal' limit 1;
  if v_cta430 is null then
    v_r := public.company_account_add(v_f.company_id, '4300', 'Clientes · ' || coalesce(v_nombre, 'cliente'), null, 'customer', v_f.party_id::text, v_quien, 'manual');
    v_cta430 := v_r->>'code';
  end if;
  end if;

  -- E8 · Los apuntes, con la misma pieza que «Modificar» (_conta_venta_apuntes): los de siempre, sacados tal cual.
  v_lineas := public._conta_venta_apuntes(p_id, v_texto, v_cta430, v_c, v_quien);
  if jsonb_array_length(v_lineas) > 0 then
    v_r := public._journal_entry_proponer(v_f.company_id,
      jsonb_build_object('series', 1, 'fecha', v_f.issue_date, 'source_type', 'customer_invoice', 'source_id', p_id,
        'concepto', case when v_simpl then 'Factura simplificada ' || v_texto else 'Factura ' || v_texto || ' · ' || coalesce(v_nombre, '') end, 'party_id', v_f.party_id, 'documento', v_texto, 'fecha_documento', v_f.issue_date,
        'confianza', 'seguro', 'porque', 'Factura de venta emitida en Sumied.'),
      v_lineas, null, v_quien, auth.uid());
    v_entry := (v_r->>'id')::uuid;
    v_val := public.journal_entry_validar(v_entry, v_quien);
    -- Lo que el libro no sabe de una factura de venta: el tipo, la que corrige,
    -- el recargo y la retención (la primera anotación lleva la retención entera).
    -- La rectificativa de una resumen (simplificadas) es R5.
    -- R23n · La simplificada es F2, sin destinatario en el libro.
    v_tipo_libro := case when v_f.doc_type = 'rectificativa' then case when v_cierre then 'R5' else 'R4' end when v_simpl then 'F2' else 'F1' end;
    update public.vat_book_entry v set invoice_type = v_tipo_libro,
           corrects_ref = case when v_f.doc_type = 'rectificativa' then v_orig.number_text end,
           counterpart_name = case when v_simpl then null else coalesce(v_nombre, v.counterpart_name) end,
           counterpart_tax_id = case when v_simpl then null else v.counterpart_tax_id end,
           counterpart_id_type = case when v_simpl then null else v.counterpart_id_type end,
           counterpart_country = case when v_simpl then null else v.counterpart_country end,
           surcharge_amount = (select nullif((t->>'rec')::numeric, 0) from jsonb_array_elements(v_c->'tipos') t
                                where t->>'tipo_id' = (select jl.tax_rate_id::text from public.journal_line jl where jl.id = v.line_id)),
           updated_at = now()
     where v.entry_id = v_entry;
    if (v_c->>'retencion')::numeric <> 0 then
      update public.vat_book_entry set withholding_rate = (v_c->>'retencion_pct')::numeric, withholding_amount = (v_c->>'retencion')::numeric
       where id = (select id from public.vat_book_entry where entry_id = v_entry order by created_at, id limit 1);
    end if;
  end if;

  -- La huella encadenada con la emitida anterior de la empresa (para Verifactu).
  select hash into v_prev from public.customer_invoice where company_id = v_f.company_id and status <> 'borrador' and hash is not null order by issued_at desc, id desc limit 1;
  select tax_id into v_emisor from public.company where id = v_f.company_id;
  v_hash := encode(sha256(convert_to(concat_ws('|', v_emisor, v_texto, v_f.issue_date::text, (v_c->>'total')::numeric::text, coalesce(v_prev, '')), 'UTF8')), 'hex');

  update public.customer_invoice set status = 'emitida', fiscal_year = v_anio, number = v_num, number_text = v_texto,
         base = (v_c->>'base')::numeric, tax = (v_c->>'iva')::numeric, surcharge_amount = (v_c->>'recargo')::numeric,
         withholding_amount = (v_c->>'retencion')::numeric, total = (v_c->>'total')::numeric, suplidos = nullif(v_sup, 0),
         due_date = coalesce(v_f.due_date, v_f.issue_date), entry_id = v_entry, prev_hash = v_prev, hash = v_hash,
         issued_at = now(), issued_by_name = v_quien
   where id = p_id;

  perform public._conta_venta_evento(p_id, 'emitida',
    'Emitida con el nº ' || v_texto || coalesce(' y su asiento nº ' || (v_val->>'numero'), ' (sin asiento: no cambia importes)') || '.',
    jsonb_build_object('asiento', v_entry, 'numero_asiento', v_val->'numero'), v_quien);
  if v_f.doc_type = 'rectificativa' then
    perform public._conta_venta_evento(v_f.corrects_id, 'corregida',
      'Corregida con la ' || v_texto || ' (' || case v_f.correction_kind when 'anular' then 'anulada entera' when 'datos' then 'datos del cliente' else 'importes o líneas' end || '): ' || v_f.correction_reason || '.',
      jsonb_build_object('rectificativa', p_id), v_quien);
    if v_f.correction_kind = 'anular' then
      update public.customer_invoice set status = 'anulada' where id = v_f.corrects_id;
    end if;
  end if;

  select jsonb_build_object('id', p_id, 'numero', v_texto, 'total', (v_c->>'total')::numeric, 'asiento', v_entry, 'numero_asiento', v_val->'numero') into v_esta;
  return v_esta;
end $function$;

create or replace function public.conta_venta_se_puede_modificar(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  v_f public.customer_invoice; e public.journal_entry; y public.fiscal_year; v_p jsonb; v_no text; v_motivo text;
  v_vf_cuando timestamptz; v_vf boolean := false; v_env_cuando timestamptz; v_env boolean := false; v_iva_ok boolean := true; v_iva_txt text;
  v_cobros uuid[]; v_erp10 boolean := false; v_diez boolean := false; v_ult record; v_pend boolean := false;
begin
  select * into v_f from public.customer_invoice where id = p_id;
  if v_f.id is null or not public.belongs_to_account(v_f.account_id) then
    return jsonb_build_object('puede', false, 'porque', 'Esa factura no está.', 'motivo', 'no_esta');
  end if;
  select * into e from public.journal_entry where id = v_f.entry_id;
  v_cobros := public._conta_venta_e8_cobros(p_id);

  -- (1) VeriFactu: su registro (alta) generado o enviado; «no_se_envia» no cuenta.
  select coalesce(r.respondido_at, r.generado_at) into v_vf_cuando from public.verifactu_registro r where r.invoice_id = p_id order by r.generado_at limit 1;
  v_vf := found or exists (select 1 from public.verifactu_factura_estado s where s.invoice_id = p_id and s.estado <> 'no_se_envia');
  if v_vf and v_vf_cuando is null then
    select coalesce(s.respondido_at, s.generado_at) into v_vf_cuando from public.verifactu_factura_estado s where s.invoice_id = p_id;
  end if;
  -- (2) El IVA de su periodo, presentado.
  if v_f.issue_date is not null then
    v_p := public.conta_iva_presentado(v_f.company_id, v_f.issue_date);
    if v_p is not null then
      v_iva_ok := false;
      v_iva_txt := case when v_p->>'periodo' ~ 'T$' then 'trimestre ' || (v_p->>'periodo') else 'mes ' || (v_p->>'periodo') end;
    end if;
  end if;
  -- (3) Enviada al cliente: por Sumied (conta_factura_envio, salvo la que falló) o marcada como enviada.
  select min(x.creado_at) into v_env_cuando from public.conta_factura_envio x where x.invoice_id = p_id and coalesce(x.estado, '') not in ('fallido', 'error', 'rechazado');
  v_env := v_env_cuando is not null or v_f.sent_at is not null;
  v_env_cuando := coalesce(v_env_cuando, v_f.sent_at);

  -- Lo que no es de las tres, pero también impide (en este orden).
  if v_f.status <> 'emitida' then
    v_no := case v_f.status when 'anulada' then 'Esta factura está anulada: no se modifica.' else 'Esta factura aún no está emitida: se cambia en su borrador.' end; v_motivo := 'estado';
  elsif v_f.doc_type <> 'factura' then
    v_no := 'Es una rectificativa: no se modifica. Se corrige la factura de origen.'; v_motivo := 'rectificativa';
  elsif v_f.origin = 'cierre_dia' then
    v_no := 'Es la factura resumen de un cierre del día: se corrige en su cierre.'; v_motivo := 'cierre';
  elsif exists (select 1 from public.customer_invoice r where r.corrects_id = p_id and r.status <> 'borrador') then
    v_no := 'Ya tiene una rectificativa emitida: no se modifica.'; v_motivo := 'rectificada';
  elsif e.id is null or e.status <> 'validado' then
    v_no := 'Su asiento no está validado: no se modifica desde aquí.'; v_motivo := 'asiento';
  elsif v_vf then
    v_no := format('Esta factura ya se envió a VeriFactu%s.', coalesce(' el ' || to_char(v_vf_cuando at time zone 'Europe/Madrid', 'DD/MM/YYYY'), '')); v_motivo := 'verifactu';
  elsif not v_iva_ok then
    v_no := format('El IVA del %s ya está presentado.', v_iva_txt); v_motivo := 'trimestre';
  elsif v_env then
    v_no := format('Esta factura ya se envió al cliente%s.', coalesce(' el ' || to_char(v_env_cuando at time zone 'Europe/Madrid', 'DD/MM/YYYY'), '')); v_motivo := 'enviada';
  elsif not public.current_user_is_admin_or_manager_of(v_f.account_id) then
    v_no := 'Solo un administrador o un encargado de la cuenta modifica una factura emitida.'; v_motivo := 'permiso';
  else
    select * into y from public.fiscal_year where id = e.fiscal_year_id;
    if y.status is distinct from 'open' then
      v_no := format('El ejercicio %s está cerrado.', coalesce(y.code, '')); v_motivo := 'ejercicio';
    elsif public.conta_mes_cerrado(e.company_id, e.entry_date) then
      v_no := format('El mes de %s está cerrado: reábrelo antes de modificarla.', to_char(e.entry_date, 'MM/YYYY')); v_motivo := 'mes';
    elsif exists (select 1 from public.tax_return_line t join public.journal_line l on l.id = t.journal_line_id where l.entry_id = e.id or l.entry_id = any (v_cobros)) then
      v_no := 'Su IVA ya está en un modelo calculado: bórralo o recalcúlalo sin ella antes de modificarla.'; v_motivo := 'modelo';
    elsif public._conta_cadena_rota(e.company_id) <> 0 then
      v_no := 'La cadena de huellas de la empresa ya estaba rota: no se modifica nada hasta arreglarla.'; v_motivo := 'cadena';
    end if;
  end if;

  if e.id is not null then
    v_erp10 := public._conta_k10c_en_erp10(e.id) or exists (select 1 from unnest(v_cobros) c where public._conta_k10c_en_erp10(c));
    v_diez := exists (select 1 from public.external_send x where (x.entry_id = e.id or x.entry_id = any (v_cobros)) and x.status in ('enviado', 'enlazado'));
  end if;
  select ev.at, ev.by_name into v_ult from public.customer_invoice_event ev where ev.invoice_id = p_id and ev.kind = 'modificada' order by ev.at desc limit 1;
  v_pend := exists (select 1 from public.customer_invoice_event ev where ev.invoice_id = p_id and ev.kind = 'modificada' and coalesce((ev.detail->>'erp10')::boolean, false)
                      and not exists (select 1 from public.customer_invoice_event z where z.invoice_id = p_id and z.kind = 'erp10_cambiada' and z.at >= ev.at));

  return jsonb_build_object(
    'puede', v_no is null, 'porque', v_no, 'motivo', v_motivo,
    'condiciones', jsonb_build_object(
      'verifactu', jsonb_build_object('ok', not v_vf, 'cuando', v_vf_cuando),
      'trimestre', jsonb_build_object('ok', v_iva_ok, 'periodo', v_iva_txt),
      'enviada', jsonb_build_object('ok', not v_env, 'cuando', v_env_cuando)),
    'rectificativa', v_motivo in ('verifactu', 'trimestre', 'enviada', 'ejercicio', 'mes', 'modelo'),
    'erp10', v_erp10, 'diez', v_diez, 'erp10_por_cambiar', v_pend,
    'modificada', case when v_ult.at is not null then jsonb_build_object('cuando', v_ult.at, 'quien', v_ult.by_name) end,
    'cobros', coalesce(array_length(v_cobros, 1), 0),
    -- Para la ficha: cada cobro enlazado (su asiento, su fecha y lo que paga de la 430) y quién lo pagó en GoCardless.
    'cobros_detalle', (select coalesce(jsonb_agg(jsonb_build_object('asiento', j.id, 'serie', j.series, 'numero', j.number, 'fecha', j.entry_date,
                                       'importe', (select sum(l.credit - l.debit) from public.journal_line l join public.company_account a on a.id = l.company_account_id
                                                    where l.entry_id = j.id and a.code like '43%'))
                                     order by j.entry_date, j.number), '[]'::jsonb)
                         from public.journal_entry j where j.id = any (v_cobros)),
    'pagador', (select coalesce(jsonb_agg(distinct jsonb_build_object('gc', gm.gc_cliente_id, 'nombre', g.nombre)), '[]'::jsonb)
                  from public.conta_gc_cobro_factura cf
                  join public.conta_gc_cobro c on c.company_id = cf.company_id and c.gc_id = cf.gc_id
                  join public.conta_gc_mandato gm on gm.company_id = c.company_id and gm.gc_id = c.mandato_gc_id
                  left join public.conta_gc_cliente g on g.company_id = gm.company_id and g.gc_id = gm.gc_cliente_id
                 where cf.invoice_id = p_id and gm.gc_cliente_id is not null),
    'asiento', jsonb_build_object('id', e.id, 'serie', e.series, 'numero', e.number),
    -- 1700 · Lo que se le cobra cada mes al cliente de la factura (pasa al nuevo si cambia el cliente) y su recibo.
    'cuotas', public._conta_venta_e8_cuotas(v_f.company_id, v_f.party_id, v_f.issue_date),
    'recibo', (select jsonb_build_object('mes', r.mes, 'estado', r.estado) from public.conta_recibo r where r.invoice_id = p_id limit 1));
end $function$;
revoke all on function public.conta_venta_se_puede_modificar(uuid) from public, anon;
grant execute on function public.conta_venta_se_puede_modificar(uuid) to authenticated;

create or replace function public.conta_venta_modificar_emitida(p_id uuid, p_datos jsonb, p_lineas jsonb default null, p_suplidos jsonb default null,
                                                                 p_pagador boolean default false, p_quien_nombre text default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_d jsonb := coalesce(p_datos, '{}'::jsonb);
  v_claves constant text[] := array['cliente_id', 'fecha', 'vence', 'forma_cobro_id', 'local_id', 'notas', 'correo', 'retencion_id', 'recargo', 'tipo_venta'];
  v_raras text[]; v_se jsonb; v_quien text; v_f public.customer_invoice; n public.customer_invoice; e public.journal_entry; y public.fiscal_year;
  v_party uuid; v_cli jsonb; v_l jsonb; v_pos int := 0; v_t public.tax_rate; v_cta uuid; v_cant numeric; v_precio numeric; v_dto numeric; v_wl uuid;
  v_lineas_antes jsonb; v_lineas_ahora jsonb; v_sup_antes jsonb; v_sup_ahora jsonb; v_c jsonb; v_sup numeric; v_apuntes jsonb; v_r jsonb;
  v_cuotas jsonb := '[]'::jsonb; v_recibo uuid; v_mes text;
  v_cta430 text; v_cta430_antes text; v_c430_id uuid; v_c430_antes_id uuid; v_nombre text; v_nombre_antes text;
  v_cobros uuid[]; v_tocados uuid[]; v_cobrado numeric := 0; v_min_seq bigint; v_prev text; rr record; l jsonb; v_cta_row public.company_account;
  v_cab_antes jsonb; v_ent_antes jsonb := '{}'::jsonb; v_lin_antes jsonb := '{}'::jsonb; v_cadena jsonb; v_txt text; v_p jsonb;
  v_hash text; v_emisor text; v_hid uuid; v_hhash text; v_hnum text; v_hfecha date; v_htotal numeric; v_viejo text; v_nuevo text; v_cambios jsonb := '[]'::jsonb; v_textos text[] := '{}';
  v_erp10 boolean; v_diez boolean; v_gc text; v_gcs text[] := '{}'; v_gc_txt text[] := '{}'; v_cod int; v_fact_antes jsonb; v_fact_despues jsonb;
begin
  if jsonb_typeof(v_d) <> 'object' then raise exception 'Los cambios no se entienden: tiene que ser un objeto.' using errcode = '22023'; end if;
  select array_agg(k order by k) into v_raras from jsonb_object_keys(v_d) k where not (k = any (v_claves));
  if v_raras is not null then
    raise exception 'No sé modificar: %. Lo que sé: %.', array_to_string(v_raras, ', '), array_to_string(v_claves, ', ') using errcode = '22023';
  end if;
  if coalesce((v_d->>'recargo')::boolean, false) then
    raise exception 'El recargo de equivalencia todavía no se puede facturar desde Sumied: el libro y el 303 aún no saben llevarlo.' using errcode = '0A000';
  end if;

  select * into v_f from public.customer_invoice where id = p_id for update;
  v_se := public.conta_venta_se_puede_modificar(p_id);
  if not coalesce((v_se->>'puede')::boolean, false) then raise exception '%', v_se->>'porque' using errcode = '23514'; end if;
  v_quien := coalesce(nullif(btrim(p_quien_nombre), ''), public.conta_nombre_actor(), 'una persona');
  select * into e from public.journal_entry where id = v_f.entry_id for update;
  perform pg_advisory_xact_lock(hashtextextended('journal_entry_numero:' || e.company_id, 0));
  n := v_f;

  -- ── Lo de antes ──
  select coalesce(jsonb_agg(jsonb_build_object('concepto', l.concept, 'cantidad', l.quantity, 'precio', l.unit_price, 'descuento', l.discount_pct, 'tipo_id', l.tax_rate_id,
           'pct', l.tax_pct, 'cuenta_id', l.revenue_account_id, 'cuenta', a.code, 'importe', l.amount, 'retencion_id', l.withholding_rate_id) order by l.position), '[]')
    into v_lineas_antes from public.customer_invoice_line l left join public.company_account a on a.id = l.revenue_account_id where l.invoice_id = p_id;
  select coalesce(jsonb_agg(jsonb_build_object('concepto', s.concept, 'importe', s.amount, 'cuenta_id', s.company_account_id, 'cuenta', a.code) order by s.position), '[]')
    into v_sup_antes from public.customer_invoice_suplido s left join public.company_account a on a.id = s.company_account_id where s.invoice_id = p_id;
  v_fact_antes := jsonb_build_object('factura', to_jsonb(v_f) - 'customer' || jsonb_build_object('cliente', v_f.customer), 'lineas', v_lineas_antes, 'suplidos', v_sup_antes);
  v_nombre_antes := v_f.customer->>'nombre';
  select l2.company_account_id, a.code into v_c430_antes_id, v_cta430_antes from public.journal_line l2 join public.company_account a on a.id = l2.company_account_id
   where l2.entry_id = e.id and a.code like '43%' order by l2.debit desc, l2.position limit 1;
  v_cobros := public._conta_venta_e8_cobros(p_id);

  -- ── La factura: lo que cambia (comprobado como en conta_venta_guardar) ──
  if v_d ? 'cliente_id' then
    v_party := nullif(v_d->>'cliente_id', '')::uuid;
    if v_party is null then raise exception 'Una factura tiene cliente.' using errcode = '22023'; end if;
    select jsonb_strip_nulls(jsonb_build_object('nombre', coalesce(f.legal_name, p.name), 'nif', p.tax_id, 'tipo_nif', f.tax_id_type, 'pais', coalesce(f.country_code, 'ES'),
             'calle', f.fiscal_street, 'cp', f.fiscal_postal_code, 'ciudad', f.fiscal_city, 'provincia', f.fiscal_province,
             'nif_comprobado', f.tax_id_check_status = 'valid'))
      into v_cli from public.party p left join public.customer_fiscal f on f.party_id = p.id
     where p.id = v_party and p.account_id = v_f.account_id;
    if v_cli is null then raise exception 'Ese cliente no es de esta cuenta.' using errcode = '22023'; end if;
    if coalesce(btrim(v_cli->>'nif'), '') = '' then
      raise exception 'Falta el NIF de %: una factura lo lleva. Ponlo en su ficha de Contactos.', coalesce(v_cli->>'nombre', 'el cliente') using errcode = '23514';
    end if;
    if v_f.customer ? 'correo' then v_cli := v_cli || jsonb_build_object('correo', v_f.customer->'correo'); end if;
    if v_party is distinct from v_f.party_id or v_cli is distinct from v_f.customer then
      n.party_id := v_party; n.customer := v_cli;
      v_cambios := v_cambios || jsonb_build_object('campo', 'cliente', 'antes', jsonb_build_object('id', v_f.party_id) || coalesce(v_f.customer, '{}'), 'ahora', jsonb_build_object('id', v_party) || v_cli);
      v_textos := array_append(v_textos, format('cliente %s → %s', coalesce(v_nombre_antes, '—'), v_cli->>'nombre'));
    end if;
  end if;
  if v_d ? 'fecha' then
    n.issue_date := nullif(v_d->>'fecha', '')::date;
    if n.issue_date is null then raise exception 'Una factura tiene fecha.' using errcode = '22023'; end if;
    if extract(year from n.issue_date) <> extract(year from v_f.issue_date) then
      raise exception 'La fecha tiene que quedar en %: el número % es de ese año.', extract(year from v_f.issue_date), v_f.number_text using errcode = '23514';
    end if;
    if n.issue_date is distinct from v_f.issue_date then
      v_cambios := v_cambios || jsonb_build_object('campo', 'fecha', 'antes', v_f.issue_date, 'ahora', n.issue_date);
      v_textos := array_append(v_textos, format('fecha %s → %s', to_char(v_f.issue_date, 'DD/MM/YYYY'), to_char(n.issue_date, 'DD/MM/YYYY')));
    end if;
  end if;
  if v_d ? 'vence' then n.due_date := coalesce(nullif(v_d->>'vence', '')::date, n.issue_date); end if;
  if v_d ? 'forma_cobro_id' then n.payment_method_id := nullif(v_d->>'forma_cobro_id', '')::uuid; end if;
  if v_d ? 'local_id' then
    n.location_id := nullif(v_d->>'local_id', '')::uuid;
    if n.location_id is not null and not exists (select 1 from public.locations lo where lo.id = n.location_id and lo.account_id = v_f.account_id) then
      raise exception 'Ese local no es de esta cuenta.' using errcode = '42501';
    end if;
  end if;
  if v_d ? 'notas' then n.notes := nullif(btrim(v_d->>'notas'), ''); end if;
  if v_d ? 'correo' then n.email_to := nullif(btrim(v_d->>'correo'), ''); end if;
  if v_d ? 'retencion_id' then
    n.withholding_rate_id := nullif(v_d->>'retencion_id', '')::uuid;
    if n.withholding_rate_id is not null and not exists (select 1 from public.withholding_rate w where w.id = n.withholding_rate_id and (w.company_id is null or w.company_id = v_f.company_id)) then
      raise exception 'Esa retención no existe.' using errcode = '22023';
    end if;
  end if;
  foreach v_txt in array array['vence', 'forma_cobro_id', 'local_id', 'notas', 'correo', 'retencion_id'] loop
    if v_d ? v_txt then
      v_r := jsonb_build_object('vence', to_jsonb(v_f.due_date), 'forma_cobro_id', to_jsonb(v_f.payment_method_id), 'local_id', to_jsonb(v_f.location_id),
                                'notas', to_jsonb(v_f.notes), 'correo', to_jsonb(v_f.email_to), 'retencion_id', to_jsonb(v_f.withholding_rate_id));
      v_p := jsonb_build_object('vence', to_jsonb(n.due_date), 'forma_cobro_id', to_jsonb(n.payment_method_id), 'local_id', to_jsonb(n.location_id),
                                'notas', to_jsonb(n.notes), 'correo', to_jsonb(n.email_to), 'retencion_id', to_jsonb(n.withholding_rate_id));
      if v_r->v_txt is distinct from v_p->v_txt then
        v_cambios := v_cambios || jsonb_build_object('campo', v_txt, 'antes', v_r->v_txt, 'ahora', v_p->v_txt);
        v_textos := array_append(v_textos, case v_txt when 'vence' then 'vencimiento' when 'forma_cobro_id' then 'forma de cobro' when 'local_id' then 'local'
                                                       when 'notas' then 'notas' when 'correo' then 'correo' else 'retención' end);
      end if;
    end if;
  end loop;

  -- La fecha nueva, también con su mes abierto y su IVA sin presentar.
  if n.issue_date is distinct from v_f.issue_date then
    select * into y from public.fiscal_year where id = e.fiscal_year_id;
    if n.issue_date not between y.starts_on and y.ends_on then
      raise exception 'La fecha tiene que quedar en el ejercicio %: su asiento es de ese ejercicio.', y.code using errcode = '23514';
    end if;
    if public.conta_mes_cerrado(e.company_id, n.issue_date) then
      raise exception 'El mes de % está cerrado: la fecha no puede ir ahí.', to_char(n.issue_date, 'MM/YYYY') using errcode = '23514';
    end if;
    v_p := public.conta_iva_presentado(e.company_id, n.issue_date);
    if v_p is not null then
      raise exception 'El IVA del % ya está presentado: la fecha no puede ir ahí.',
        case when v_p->>'periodo' ~ 'T$' then 'trimestre ' || (v_p->>'periodo') else 'mes ' || (v_p->>'periodo') end using errcode = '23514';
    end if;
  end if;

  -- ── Guardar la factura (sin el candado de «inalterable», solo en esta transacción) ──
  set constraints public.trg_journal_entry_valida_con_pdf immediate;
  alter table public.customer_invoice disable trigger trg_customer_invoice_inalterable;
  alter table public.customer_invoice_line disable trigger trg_customer_invoice_line_inalterable;
  alter table public.journal_entry disable trigger trg_journal_entry_inalterable;
  alter table public.journal_line disable trigger trg_journal_line_inalterable;

  update public.customer_invoice set party_id = n.party_id, customer = n.customer, issue_date = n.issue_date, due_date = n.due_date,
         payment_method_id = n.payment_method_id, location_id = n.location_id, notes = n.notes, email_to = n.email_to,
         withholding_rate_id = n.withholding_rate_id
   where id = p_id;

  if p_lineas is not null then
    if jsonb_typeof(p_lineas) <> 'array' or jsonb_array_length(p_lineas) = 0 then raise exception 'La factura no tiene líneas.' using errcode = '23514'; end if;
    delete from public.customer_invoice_line where invoice_id = p_id;
    for v_l in select * from jsonb_array_elements(p_lineas) loop
      v_pos := v_pos + 1;
      select * into v_t from public.tax_rate where id = nullif(v_l->>'tipo_id', '')::uuid;
      if v_t.id is null or (v_t.company_id is not null and v_t.company_id <> v_f.company_id) then
        raise exception 'La línea %: ese tipo de IVA no existe.', v_pos using errcode = '22023';
      end if;
      if v_t.treatment not in ('taxed', 'exempt') then
        raise exception 'La línea %: «%» aún no se puede facturar aquí (solo IVA general, reducido, superreducido o sin IVA).', v_pos, v_t.name using errcode = '22023';
      end if;
      select id into v_cta from public.company_account where id = nullif(v_l->>'cuenta_id', '')::uuid and company_id = v_f.company_id and code like '7%';
      if v_cta is null then raise exception 'La línea %: la cuenta de ventas no es de esta empresa.', v_pos using errcode = '22023'; end if;
      if coalesce(btrim(v_l->>'concepto'), '') = '' then raise exception 'La línea %: falta el concepto (sale en la factura).', v_pos using errcode = '22023'; end if;
      v_cant := coalesce((v_l->>'cantidad')::numeric, 1);
      v_precio := coalesce((v_l->>'precio')::numeric, 0);
      v_dto := coalesce((v_l->>'descuento')::numeric, 0);
      v_wl := nullif(v_l->>'retencion_id', '')::uuid;
      if v_wl is not null then
        if n.withholding_rate_id is not null then raise exception 'La línea %: la factura ya lleva su retención; una línea no lleva otra.', v_pos using errcode = '22023'; end if;
        if not exists (select 1 from public.withholding_rate w where w.id = v_wl and (w.company_id is null or w.company_id = v_f.company_id)) then
          raise exception 'La línea %: esa retención no existe.', v_pos using errcode = '22023';
        end if;
      end if;
      insert into public.customer_invoice_line (account_id, company_id, invoice_id, position, concept, quantity, unit_price, discount_pct,
                                             tax_rate_id, tax_pct, surcharge_pct, revenue_account_id, amount, withholding_rate_id)
      values (v_f.account_id, v_f.company_id, p_id, v_pos, btrim(v_l->>'concepto'), v_cant, v_precio, v_dto,
              v_t.id, v_t.rate, v_t.surcharge_rate, v_cta, round(v_cant * v_precio * (1 - v_dto / 100), 2), v_wl);
    end loop;
  end if;
  if p_suplidos is not null then
    if jsonb_typeof(p_suplidos) <> 'array' then raise exception 'Los suplidos van en una lista: concepto, importe y cuenta.' using errcode = '22023'; end if;
    delete from public.customer_invoice_suplido where invoice_id = p_id;
    v_pos := 0;
    for v_l in select * from jsonb_array_elements(p_suplidos) loop
      v_pos := v_pos + 1;
      if coalesce(btrim(v_l->>'concepto'), '') = '' or coalesce(nullif(v_l->>'importe', '')::numeric, 0) <= 0 then
        raise exception 'El suplido %: lleva su concepto y su importe, en positivo.', v_pos using errcode = '22023';
      end if;
      if not exists (select 1 from public.company_account a where a.id = nullif(v_l->>'cuenta_id', '')::uuid and a.company_id = v_f.company_id) then
        raise exception 'El suplido %: su cuenta no es de esta empresa.', v_pos using errcode = '22023';
      end if;
      insert into public.customer_invoice_suplido (account_id, company_id, invoice_id, position, concept, amount, company_account_id)
      values (v_f.account_id, v_f.company_id, p_id, v_pos, btrim(v_l->>'concepto'), round((v_l->>'importe')::numeric, 2), (v_l->>'cuenta_id')::uuid);
    end loop;
  end if;
  if v_d ? 'tipo_venta' then
    if jsonb_typeof(v_d->'tipo_venta') = 'object' then
      perform public.verifactu_operacion_poner(p_id, nullif(v_d->'tipo_venta'->>'calificacion', ''), nullif(v_d->'tipo_venta'->>'exenta', ''), null, v_quien);
    else
      perform public.verifactu_operacion_poner(p_id, null, null, null, v_quien);
    end if;
  end if;
  select x->>'frase' into v_txt from jsonb_array_elements(public._verifactu_desglose(p_id)->'faltas') x where x->>'campo' = 'tipo_venta' limit 1;
  if v_txt is not null then raise exception '%', v_txt using errcode = '23514', hint = 'tipo_venta'; end if;

  select coalesce(jsonb_agg(jsonb_build_object('concepto', l.concept, 'cantidad', l.quantity, 'precio', l.unit_price, 'descuento', l.discount_pct, 'tipo_id', l.tax_rate_id,
           'pct', l.tax_pct, 'cuenta_id', l.revenue_account_id, 'cuenta', a.code, 'importe', l.amount, 'retencion_id', l.withholding_rate_id) order by l.position), '[]')
    into v_lineas_ahora from public.customer_invoice_line l left join public.company_account a on a.id = l.revenue_account_id where l.invoice_id = p_id;
  select coalesce(jsonb_agg(jsonb_build_object('concepto', s.concept, 'importe', s.amount, 'cuenta_id', s.company_account_id, 'cuenta', a.code) order by s.position), '[]')
    into v_sup_ahora from public.customer_invoice_suplido s left join public.company_account a on a.id = s.company_account_id where s.invoice_id = p_id;
  if v_lineas_ahora is distinct from v_lineas_antes then
    v_cambios := v_cambios || jsonb_build_object('campo', 'lineas', 'antes', v_lineas_antes, 'ahora', v_lineas_ahora);
    v_textos := array_append(v_textos, 'conceptos');
  end if;
  if v_sup_ahora is distinct from v_sup_antes then
    v_cambios := v_cambios || jsonb_build_object('campo', 'suplidos', 'antes', v_sup_antes, 'ahora', v_sup_ahora);
    v_textos := array_append(v_textos, 'suplidos');
  end if;

  -- ── La 430 del cliente (la suya o una nueva de la 4300, como al emitir) y los apuntes ──
  v_nombre := coalesce(n.customer->>'nombre', v_nombre_antes);
  select a.id, a.code into v_c430_id, v_cta430 from public.company_account_link k join public.company_account a on a.id = k.company_account_id
   where k.company_id = v_f.company_id and k.entity = 'customer' and k.entity_id = n.party_id::text and k.role = 'principal' limit 1;
  if v_cta430 is null then
    v_r := public.company_account_add(v_f.company_id, '4300', 'Clientes · ' || coalesce(v_nombre, 'cliente'), null, 'customer', n.party_id::text, v_quien, 'manual');
    v_cta430 := v_r->>'code';
    select id into v_c430_id from public.company_account where company_id = v_f.company_id and code = v_cta430;
  end if;
  -- Las cifras como las calcula conta_venta_emitir (con los suplidos en el total) y los apuntes con su MISMA pieza.
  v_c := public._conta_venta_cifras(p_id);
  v_sup := coalesce((select sum(amount) from public.customer_invoice_suplido where invoice_id = p_id), 0);
  v_c := jsonb_set(v_c, '{total}', to_jsonb((v_c->>'total')::numeric + v_sup));
  v_apuntes := public._conta_venta_apuntes(p_id, v_f.number_text, v_cta430, v_c, v_quien);
  if (v_c->>'total')::numeric <= 0 then raise exception 'El total de la factura quedaría en %: una factura va en positivo.', v_c->>'total' using errcode = '23514'; end if;
  n.base := (v_c->>'base')::numeric; n.tax := (v_c->>'iva')::numeric; n.surcharge_amount := (v_c->>'recargo')::numeric;
  n.withholding_amount := (v_c->>'retencion')::numeric; n.total := (v_c->>'total')::numeric; n.suplidos := nullif(v_sup, 0);
  if n.total is distinct from v_f.total then
    v_cambios := v_cambios || jsonb_build_object('campo', 'total', 'antes', v_f.total, 'ahora', n.total);
    v_textos := array_append(v_textos, format('total %s → %s', public.compras_euros(v_f.total), public.compras_euros(n.total)));
  end if;
  if jsonb_array_length(v_cambios) = 0 then
    alter table public.journal_line enable trigger trg_journal_line_inalterable;
    alter table public.journal_entry enable trigger trg_journal_entry_inalterable;
    alter table public.customer_invoice_line enable trigger trg_customer_invoice_line_inalterable;
    alter table public.customer_invoice enable trigger trg_customer_invoice_inalterable;
    set constraints public.trg_journal_entry_valida_con_pdf deferred;
    return jsonb_build_object('texto', 'No has cambiado nada: la factura se queda como estaba.', 'cambios', '[]'::jsonb, 'nada', true);
  end if;

  -- Los cobros enlazados se quedan: no pueden pasar del total nuevo.
  select coalesce(sum(jl.credit - jl.debit), 0) into v_cobrado from public.journal_line jl where jl.entry_id = any (v_cobros) and jl.company_account_id = v_c430_antes_id;
  if v_cobrado > n.total + 0.005 then
    raise exception 'Tiene % cobrados y el total nuevo es %: no puede quedar por debajo de lo cobrado.', public.compras_euros(v_cobrado), public.compras_euros(n.total) using errcode = '23514';
  end if;

  -- ── El respaldo: la cadena desde el primero que se toca; cabecera y apuntes de cada asiento tocado ──
  v_tocados := array[e.id] || case when v_c430_id is distinct from v_c430_antes_id or n.party_id is distinct from v_f.party_id then v_cobros else '{}'::uuid[] end;
  select min(chain_seq) into v_min_seq from public.journal_entry where id = any (v_tocados);
  select coalesce(jsonb_agg(jsonb_build_object('entry_id', o.id, 'chain_seq', o.chain_seq, 'prev_hash', o.prev_hash, 'hash', o.hash) order by o.chain_seq), '[]')
    into v_cadena from public.journal_entry o where o.company_id = e.company_id and o.chain_seq >= v_min_seq;
  for rr in select j.* from public.journal_entry j where j.id = any (v_tocados) loop
    v_ent_antes := v_ent_antes || jsonb_build_object(rr.id::text, jsonb_build_object('fecha', rr.entry_date, 'concepto', rr.concept, 'notas', rr.notes, 'tercero', rr.party_id,
                                                                                    'documento', rr.document_ref, 'fecha_documento', rr.document_date));
    v_lin_antes := v_lin_antes || jsonb_build_object(rr.id::text, (select coalesce(jsonb_agg(to_jsonb(j2) order by j2.position), '[]') from public.journal_line j2 where j2.entry_id = rr.id));
  end loop;

  -- ── El MISMO asiento de la factura, con sus apuntes nuevos ──
  delete from public.vat_book_entry where entry_id = e.id;
  delete from public.journal_line where entry_id = e.id;
  update public.journal_entry
     set entry_date = n.issue_date, document_date = n.issue_date, party_id = n.party_id,
         concept = case when v_nombre_antes is not null and v_nombre is distinct from v_nombre_antes and strpos(e.concept, v_nombre_antes) > 0
                        then replace(e.concept, v_nombre_antes, v_nombre) else e.concept end
   where id = e.id;
  v_pos := 0;
  for l in select * from jsonb_array_elements(v_apuntes) loop
    v_pos := v_pos + 1;
    select * into v_cta_row from public.company_account where company_id = e.company_id and code = l->>'cuenta';
    insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, concept, location_id, is_common,
                                     party_id, document_ref, tax_rate_id, tax_base, vat_book, tax_documents)
    values (e.account_id, e.company_id, e.id, v_pos, v_cta_row.id, coalesce(nullif(l->>'debe', '')::numeric, 0), coalesce(nullif(l->>'haber', '')::numeric, 0),
            l->>'concepto', nullif(l->>'local_id', '')::uuid, coalesce((l->>'comun')::boolean, false), nullif(l->>'tercero_id', '')::uuid, l->>'documento',
            nullif(l->'iva'->>'tipo_id', '')::uuid, (l->'iva'->>'base')::numeric, l->'iva'->>'libro', coalesce((l->'iva'->>'facturas')::int, 1));
  end loop;
  select m.motivo into v_txt from public.conta_motivos_para_validar(e.id) m order by m.orden limit 1;
  if v_txt is not null then raise exception '%', v_txt using errcode = '23514'; end if;
  perform public.conta_vat_book_desde_asiento(e.id);
  update public.vat_book_entry v set
         invoice_type = case when exists (select 1 from public.invoice_series s where s.company_id = v_f.company_id and s.code = v_f.series_code and s.is_active and s.doc_type = 'simplified') then 'F2' else 'F1' end,
         counterpart_name = v_nombre,
         surcharge_amount = (select nullif((t->>'rec')::numeric, 0) from jsonb_array_elements(v_c->'tipos') t
                              where t->>'tipo_id' = (select jl.tax_rate_id::text from public.journal_line jl where jl.id = v.line_id)),
         updated_at = now()
   where v.entry_id = e.id;
  if (v_c->>'retencion')::numeric <> 0 then
    update public.vat_book_entry set withholding_rate = (v_c->>'retencion_pct')::numeric, withholding_amount = (v_c->>'retencion')::numeric
     where id = (select id from public.vat_book_entry where entry_id = e.id order by created_at, id limit 1);
  end if;

  -- ── Los cobros enlazados: siguen enlazados; con otro cliente, sus apuntes pasan a la 430 nueva ──
  if v_c430_id is distinct from v_c430_antes_id or n.party_id is distinct from v_f.party_id then
    for rr in select j.* from public.journal_entry j where j.id = any (v_cobros) loop
      if public.conta_mes_cerrado(rr.company_id, rr.entry_date) then
        raise exception 'El cobro del % está en un mes cerrado: reábrelo antes de cambiar el cliente.', to_char(rr.entry_date, 'DD/MM/YYYY') using errcode = '23514';
      end if;
      update public.journal_line set company_account_id = v_c430_id where entry_id = rr.id and company_account_id = v_c430_antes_id;
      update public.journal_line set party_id = n.party_id where entry_id = rr.id and party_id = v_f.party_id;
      if v_nombre_antes is not null and v_nombre is distinct from v_nombre_antes then
        update public.journal_line set concept = replace(concept, v_nombre_antes, v_nombre) where entry_id = rr.id and strpos(concept, v_nombre_antes) > 0;
      end if;
      update public.journal_entry set party_id = case when party_id = v_f.party_id then n.party_id else party_id end,
             concept = case when v_nombre_antes is not null and strpos(concept, v_nombre_antes) > 0 then replace(concept, v_nombre_antes, v_nombre) else concept end
       where id = rr.id;
    end loop;
    update public.conta_gc_asiento set cuenta = v_cta430, nombre = v_nombre,
           concepto = case when v_nombre_antes is not null then replace(concepto, v_nombre_antes, v_nombre) else concepto end
     where factura_id = p_id and cuenta = v_cta430_antes;
    update public.conta_erp10_cobro_asiento set cuenta = v_cta430, nombre = v_nombre, party_id = n.party_id,
           concepto = case when v_nombre_antes is not null then replace(concepto, v_nombre_antes, v_nombre) else concepto end
     where factura_id = p_id and cuenta = v_cta430_antes;
    select c.codigo_cliente into v_cod from public.conta_cobro_cliente c where c.company_id = v_f.company_id and c.party_id = n.party_id and c.codigo_cliente is not null;
    if v_cod is not null then update public.conta_factura_sumied_emitida set cliente = v_cod where invoice_id = p_id; end if;
  end if;

  -- ── La cadena de los asientos, desde el primero tocado, con la función de siempre ──
  select hash into v_prev from public.journal_entry where company_id = e.company_id and chain_seq is not null and chain_seq < v_min_seq order by chain_seq desc limit 1;
  for rr in select o.id from public.journal_entry o where o.company_id = e.company_id and o.chain_seq >= v_min_seq order by o.chain_seq loop
    update public.journal_entry set prev_hash = v_prev where id = rr.id;
    update public.journal_entry set hash = public.journal_huella(v_prev, public.journal_entry_canonico(rr.id)) where id = rr.id returning hash into v_prev;
  end loop;

  -- ── La factura: cifras, PDF por rehacer, y su huella (y la de las que cuelgan de ella) si cambia ──
  select tax_id into v_emisor from public.company where id = v_f.company_id;
  v_hash := encode(sha256(convert_to(concat_ws('|', v_emisor, v_f.number_text, n.issue_date::text, n.total::text, coalesce(v_f.prev_hash, '')), 'UTF8')), 'hex');
  if v_hash is distinct from v_f.hash and v_f.hash is not null then
    -- Las de detrás no pueden estar ya en VeriFactu.
    v_viejo := v_f.hash; v_nuevo := v_hash;
    loop
      v_hid := null;
      select c.id, c.hash, c.number_text, c.issue_date, c.total into v_hid, v_hhash, v_hnum, v_hfecha, v_htotal
        from public.customer_invoice c where c.company_id = v_f.company_id and c.prev_hash = v_viejo and c.id <> p_id and c.status <> 'borrador'
       order by c.issued_at, c.id limit 1;
      exit when v_hid is null;
      if exists (select 1 from public.verifactu_registro r where r.invoice_id = v_hid) then
        raise exception 'La % ya está en VeriFactu y va encadenada detrás de esta: la fecha y el total no se cambian. Hazle la rectificativa.', v_hnum using errcode = '23514';
      end if;
      v_viejo := v_hhash;
      v_txt := encode(sha256(convert_to(concat_ws('|', v_emisor, v_hnum, v_hfecha::text, v_htotal::text, v_nuevo), 'UTF8')), 'hex');
      update public.customer_invoice set prev_hash = v_nuevo, hash = v_txt where id = v_hid;
      v_nuevo := v_txt;
    end loop;
  else
    v_hash := v_f.hash;
  end if;
  update public.customer_invoice set base = n.base, tax = n.tax, surcharge_amount = n.surcharge_amount, withholding_amount = n.withholding_amount,
         total = n.total, suplidos = n.suplidos, hash = v_hash, pdf_path = null, pdf_sha256 = null, pdf_bytes = null
   where id = p_id;
  delete from public.journal_entry_document d where d.entry_id = e.id and d.kind = 'factura_expedida';

  alter table public.journal_line enable trigger trg_journal_line_inalterable;
  alter table public.journal_entry enable trigger trg_journal_entry_inalterable;
  alter table public.customer_invoice_line enable trigger trg_customer_invoice_line_inalterable;
  alter table public.customer_invoice enable trigger trg_customer_invoice_inalterable;
  set constraints public.trg_journal_entry_valida_con_pdf deferred;

  if public._conta_cadena_rota(e.company_id) <> 0 then
    raise exception 'No se modifica nada: después de cambiarla, la cadena de huellas no cuadra.' using errcode = '23514';
  end if;
  if (select number from public.journal_entry where id = e.id) is distinct from e.number
     or (select number_text from public.customer_invoice where id = p_id) is distinct from v_f.number_text then
    raise exception 'No se modifica nada: el número ha cambiado.' using errcode = '23514';
  end if;

  -- ── Con otro cliente: su recibo (el de esta factura) pasa con ella; y, si se pide (Julio, 11/12, como el #1086), lo que se le
  --    cobra cada mes (sus cuotas: conta_linea, conta_tarifa y lo importado de GoCardless) y el pagador de GoCardless ──
  if n.party_id is distinct from v_f.party_id then
    select r.id, r.mes into v_recibo, v_mes from public.conta_recibo r where r.invoice_id = p_id limit 1;
    if v_recibo is not null then
      if exists (select 1 from public.conta_recibo r2 where r2.company_id = v_f.company_id and r2.party_id = n.party_id and r2.mes = v_mes) then
        raise exception 'El cliente nuevo ya tiene recibo de %: no se pueden juntar dos recibos del mismo mes. Mira sus recibos antes.', v_mes using errcode = '23514';
      end if;
      update public.conta_recibo set party_id = n.party_id, clave = 'recibo:' || v_f.company_id || ':' || n.party_id || ':' || v_mes, updated_at = now() where id = v_recibo;
    end if;
    if p_pagador then
      v_cuotas := public._conta_venta_e8_cuotas(v_f.company_id, v_f.party_id, v_f.issue_date);
      update public.conta_linea set party_id = n.party_id, updated_at = now(), updated_by_name = v_quien
       where id in (select (x->>'id')::uuid from jsonb_array_elements(v_cuotas) x where x->>'clase' = 'linea');
      update public.conta_tarifa set party_id = n.party_id
       where id in (select (x->>'id')::uuid from jsonb_array_elements(v_cuotas) x where x->>'clase' = 'tarifa');
      for v_gc in select distinct gm.gc_cliente_id from public.conta_gc_cobro_factura cf
                    join public.conta_gc_cobro c on c.company_id = cf.company_id and c.gc_id = cf.gc_id
                    join public.conta_gc_mandato gm on gm.company_id = c.company_id and gm.gc_id = c.mandato_gc_id
                   where cf.invoice_id = p_id and gm.gc_cliente_id is not null loop
        perform public.conta_gc_enlace_confirmar(v_f.company_id, v_gc, n.party_id);
        update public.conta_gc_importacion set party_id = n.party_id where company_id = v_f.company_id and gc_cliente_id = v_gc and party_id = v_f.party_id;
        update public.conta_mandato m set party_id = n.party_id
          from public.conta_gc_mandato gm where gm.company_id = m.company_id and gm.gc_id = m.gc_mandato_id and m.company_id = v_f.company_id
           and gm.gc_cliente_id = v_gc and m.party_id = v_f.party_id;
        v_gcs := array_append(v_gcs, v_gc);
      end loop;
    end if;
    -- El estado guardado de los recibos (E9f), al día desde el mes de la factura, con la pieza de siempre.
    if to_regprocedure('public._conta_recibos_control_rehacer_desde(uuid,date)') is not null then
      perform public._conta_recibos_control_rehacer_desde(v_f.company_id, least(v_f.issue_date, n.issue_date));
    end if;
  end if;

  -- ── El historial: en cada asiento («Modificar», K12) y en la factura ──
  for rr in select j.* from public.journal_entry j where j.id = any (v_tocados) order by j.chain_seq loop
    insert into public.conta_asiento_modificado (account_id, company_id, entry_id, numero, cabecera_antes, cabecera_despues, lineas_antes, lineas_despues, cadena_antes, quien)
    values (rr.account_id, rr.company_id, rr.id, rr.number, v_ent_antes->(rr.id::text),
            jsonb_build_object('fecha', rr.entry_date, 'concepto', rr.concept, 'notas', rr.notes, 'tercero', rr.party_id, 'documento', rr.document_ref, 'fecha_documento', rr.document_date),
            v_lin_antes->(rr.id::text), (select coalesce(jsonb_agg(to_jsonb(j2) order by j2.position), '[]') from public.journal_line j2 where j2.entry_id = rr.id),
            case when rr.chain_seq = v_min_seq then v_cadena else '[]'::jsonb end, v_quien);
  end loop;
  v_erp10 := coalesce((v_se->>'erp10')::boolean, false);
  v_diez := coalesce((v_se->>'diez')::boolean, false);
  select jsonb_build_object('factura', to_jsonb(f) - 'customer' || jsonb_build_object('cliente', f.customer), 'lineas', v_lineas_ahora, 'suplidos', v_sup_ahora)
    into v_fact_despues from public.customer_invoice f where f.id = p_id;
  perform public._conta_venta_evento(p_id, 'modificada',
    format('Modificada por %s (el mismo número %s): %s.', v_quien, v_f.number_text, rtrim(array_to_string(v_textos, ', '), '.'))
      || case when cardinality(v_tocados) > 1 then format(' Sus %s cobros siguen enlazados, en la %s.', cardinality(v_tocados) - 1, v_cta430) else '' end
      || case when cardinality(v_gcs) > 0 then ' Su pagador de GoCardless, al cliente nuevo para los meses siguientes.' else '' end
      || case when jsonb_array_length(v_cuotas) > 0 then format(' Sus %s cuotas, al cliente nuevo.', jsonb_array_length(v_cuotas)) else '' end
      || case when v_recibo is not null then ' Su recibo, también.' else '' end
      || case when v_erp10 then ' Ya salió a ERP10: falta cambiarla allí.' when v_diez then ' Ya salió a Diez: falta cambiarla allí.' else '' end,
    jsonb_build_object('cambios', v_cambios, 'antes', v_fact_antes, 'despues', v_fact_despues, 'asiento', e.id, 'cobros', to_jsonb(v_tocados[2:]),
                       'cuenta_antes', v_cta430_antes, 'cuenta', v_cta430, 'pagador', to_jsonb(v_gcs), 'cuotas', v_cuotas, 'recibo', v_recibo, 'erp10', v_erp10, 'diez', v_diez,
                       'huella_antes', v_f.hash, 'huella', v_hash), v_quien);

  return jsonb_build_object(
    'texto', format('Guardada: sigue siendo la %s, con %s.', v_f.number_text, rtrim(array_to_string(v_textos, ', '), '.'))
      || case when cardinality(v_tocados) > 1 then format(' Rehecho su asiento y sus %s cobros, en la %s.', cardinality(v_tocados) - 1, v_cta430) else ' Rehecho su asiento.' end
      || case when cardinality(v_gcs) > 0 then format(' El pagador de GoCardless queda con %s para los meses siguientes.', v_nombre) else '' end
      || case when jsonb_array_length(v_cuotas) > 0 then format(' Sus %s cuotas pasan al cliente nuevo.', jsonb_array_length(v_cuotas)) else '' end
      || case when v_recibo is not null then ' Su recibo, también.' else '' end
      || case when v_erp10 then ' Ya salió a ERP10: cámbiala también allí.' when v_diez then ' Ya salió a Diez: cámbiala también allí.' else '' end,
    'cambios', v_cambios, 'total', n.total, 'cuenta', v_cta430, 'cobros', cardinality(v_tocados) - 1, 'pagador', to_jsonb(v_gcs), 'cuotas', v_cuotas, 'recibo', v_recibo,
    'erp10', v_erp10, 'diez', v_diez, 'pdf', 'por_rehacer');
end $function$;
revoke all on function public.conta_venta_modificar_emitida(uuid, jsonb, jsonb, jsonb, boolean, text) from public, anon;
grant execute on function public.conta_venta_modificar_emitida(uuid, jsonb, jsonb, jsonb, boolean, text) to authenticated;

-- La copia de la 1530, ya sin uso (en producción no llega a existir: va en esta misma tanda).
drop function if exists public._conta_venta_e8_apuntes(uuid, text, text);

-- ── La comprobación sobre facturas DE VERDAD, solo leyendo: lo que arma la pieza es lo que emitir guardó ─────────────────
-- Las últimas 400 emitidas de todas las cuentas con su asiento, salvo las que alguien tocó después (Modificar, cambio de
-- cuenta de la A21b, cambio de cliente, las traídas, las resúmenes de un cierre). Si una sola no da los mismos apuntes
-- (cuenta, debe, haber, concepto, IVA, base, local), PARA: nada de esta tanda se queda.
do $$
declare r record; v jsonb; v_n int := 0; v_mal int := 0; v_ids text[] := '{}';
begin
  for r in
    select i.id from public.customer_invoice i join public.journal_entry e on e.id = i.entry_id
     where i.status <> 'borrador' and e.status = 'validado' and coalesce(i.origin, '') not in ('cierre_dia', 'traida') and i.import_run_id is null
       and not exists (select 1 from public.conta_asiento_modificado m where m.entry_id = i.entry_id)
       and not exists (select 1 from public.conta_cuenta_cambio c where c.invoice_id = i.id or c.entry_id = i.entry_id)
       and not exists (select 1 from public.customer_invoice_event v where v.invoice_id = i.id and v.kind in ('modificada', 'cliente_cambiado'))
     order by i.issued_at desc nulls last, i.id limit 400
  loop
    v := public._conta_venta_apuntes_iguales(r.id);
    continue when not coalesce((v->>'compara')::boolean, false);
    v_n := v_n + 1;
    if not (v->>'iguales')::boolean then v_mal := v_mal + 1; if cardinality(v_ids) < 5 then v_ids := v_ids || r.id::text; end if; end if;
  end loop;
  if v_mal > 0 then
    raise exception 'E8 · 1700: % de % facturas emitidas no dan los mismos apuntes con la pieza nueva (p. ej. %). No se toca nada.', v_mal, v_n, array_to_string(v_ids, ', ');
  end if;
  raise notice 'E8 · 1700: % facturas emitidas de verdad comparadas; la pieza da exactamente sus apuntes en todas.', v_n;
end $$;
