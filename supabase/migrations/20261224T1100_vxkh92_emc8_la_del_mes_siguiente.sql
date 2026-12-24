-- supabase/migrations/20261224T1100_vxkh92_emc8_la_del_mes_siguiente.sql
-- cambia: public._conta_estimacion_recibida_segura(uuid) · prueba: supabase/staging/sql/20261224_vxkh92_emc8_la_del_mes_siguiente_prueba.sql
--
-- EMC8 (Julio, 24/12: «el sistema de cobros ha de terminar cuando la factura emitida […] esté grabada en la contabilidad del cliente que corresponda»).
-- Medido el 24/12: 56 facturas de diciembre de QBO y de la autónoma, ya en la bandeja de sus clientes, no se guardan solas porque «se parecen a otra que ya
-- está»: es la del 30 de noviembre, del mismo importe y a menos de 20 días. No son la misma: el despacho emitió las dos, con distinto número, y cada recibida está
-- enlazada a la suya (conta_emitida_a_cliente). En enero pasaría igual con todas las cuotas.
-- La regla de las parecidas (MIG1c) deja de contar una sola cosa: otra que sea de OTRA factura emitida por el despacho, con otro número y con el número, el total
-- y la fecha de esa emitida. Si en el Cegid del cliente hay algo sin entrar que pueda ser la nueva (14 de las 56), o no se ha leído en día y medio, espera a una persona. Cualquier otra parecida (traída de ERP10 sin enlazar, leída, un recibo) sigue esperando a una persona. Todo lo demás de la función, igual.
--
-- CAMBIA una función, con su respaldo y la misma firma. No escribe en ninguna fila: las guarda la pasada de siempre. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261224T1100_vxkh92_emc8_la_del_mes_siguiente.down.sql

select public._respaldar_funcion('public._conta_estimacion_recibida_segura(uuid)', '20261224T1100_vxkh92_emc8_la_del_mes_siguiente');
CREATE OR REPLACE FUNCTION public._conta_estimacion_recibida_segura(p_invoice uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v public.supplier_invoice;
  v_clave text;
  h record;                       -- la guardada más reciente de ese proveedor
  v_n int;                        -- cuántas guardadas tiene el proveedor
  v_grupo text; v_act uuid; v_acts int; v_nombre text; v_cuadra boolean;
  v_total numeric; v_num text;
  v_emitida uuid;                 -- EMC8 · la que el despacho emitió en Sumied, si es una de esas
begin
  select * into v from public.supplier_invoice where id = p_invoice;
  if v.id is null then return jsonb_build_object('segura', false, 'motivo', 'No está.'); end if;
  if v.company_id is null or not public._conta_303_estimacion(v.company_id) then
    return jsonb_build_object('segura', false, 'motivo', 'No es de una empresa en estimación.');
  end if;
  -- a · Candidata
  if coalesce(v.source, '') = 'traida' then return jsonb_build_object('segura', false, 'motivo', 'Viene de ERP10: no se guarda sola.'); end if;
  if v.status not in ('en_revision', 'aprobada') or v.discarded_at is not null then
    return jsonb_build_object('segura', false, 'motivo', 'Ya no está por revisar.');
  end if;
  if exists (select 1 from public.conta_estimacion_grupo g where g.documento = 'recibida' and g.documento_id = v.id) then
    return jsonb_build_object('segura', false, 'motivo', 'Ya está guardada en los libros.');
  end if;
  if exists (select 1 from public.supplier_invoice_auto a where a.invoice_id = v.id and a.estado = 'deshecha') then
    return jsonb_build_object('segura', false, 'motivo', 'Una persona la devolvió a revisar: no se guarda sola otra vez.');
  end if;
  -- b · Lectura segura
  if coalesce(v.reading_confidence, '') <> 'seguro' or coalesce(v.needs_review, false) then
    return jsonb_build_object('segura', false, 'motivo', 'La lectura dudó: la mira una persona.');
  end if;
  -- c · Con lo imprescindible; un abono no es seguro
  if v.supplier_id is null or nullif(btrim(coalesce(v.invoice_number, '')), '') is null or v.invoice_date is null
     or coalesce(v.grand_total, 0) = 0 then
    return jsonb_build_object('segura', false, 'motivo', 'Le falta el proveedor, el número, la fecha o el total.');
  end if;
  if v.doc_kind = 'credit_note' or v.grand_total < 0 then
    return jsonb_build_object('segura', false, 'motivo', 'Es un abono: lo mira una persona.');
  end if;
  -- d · Proveedor conocido: alguna recibida suya guardada en los libros de esta empresa (mismo proveedor o mismo NIF)
  v_clave := public._conta_nif_clave(coalesce(nullif(v.issuer_tax_id, ''), (select s.tax_id from public.supplier s where s.id = v.supplier_id)));
  select count(*) into v_n
    from public.conta_estimacion_grupo g join public.supplier_invoice hh on hh.id = g.documento_id
   where g.documento = 'recibida' and g.company_id = v.company_id and hh.id <> v.id
     and (hh.supplier_id = v.supplier_id or (v_clave is not null and public._conta_nif_clave(hh.issuer_tax_id) = v_clave));
  if v_n = 0 then
    return jsonb_build_object('segura', false, 'motivo', 'Es la primera vez que llega este proveedor: la mira una persona.');
  end if;
  select g.grupo, g.actividad_id, hh.invoice_date, hh.supplier_id into h
    from public.conta_estimacion_grupo g join public.supplier_invoice hh on hh.id = g.documento_id
   where g.documento = 'recibida' and g.company_id = v.company_id and hh.id <> v.id
     and (hh.supplier_id = v.supplier_id or (v_clave is not null and public._conta_nif_clave(hh.issuer_tax_id) = v_clave))
   order by hh.invoice_date desc nulls last, g.cambiado_en desc nulls last, g.id limit 1;
  v_grupo := h.grupo;
  -- e · Actividad: la de esa guardada; si no, la única de la empresa
  v_act := h.actividad_id;
  if v_act is null then
    select count(*) into v_acts from public.company_activity a where a.company_id = v.company_id and a.ended_on is null;
    if v_acts = 1 then select a.id into v_act from public.company_activity a where a.company_id = v.company_id and a.ended_on is null;
    elsif v_acts > 1 then return jsonb_build_object('segura', false, 'motivo', 'No sé de qué actividad es.');
    end if;
  end if;
  -- f · No repetida
  v_num := public.conta_clave_numero(v.invoice_number);
  if v_num is null then return jsonb_build_object('segura', false, 'motivo', 'No tiene un número de factura de verdad: la mira una persona.'); end if;
  if public.conta_clave_numero(v.invoice_number) is not null and exists (
       select 1 from public.conta_estimacion_grupo g join public.supplier_invoice hh on hh.id = g.documento_id
        where g.documento = 'recibida' and g.company_id = v.company_id and hh.id <> v.id
          and (hh.supplier_id = v.supplier_id or (v_clave is not null and public._conta_nif_clave(hh.issuer_tax_id) = v_clave))
          and public.conta_clave_numero(hh.invoice_number) = public.conta_clave_numero(v.invoice_number)) then
    return jsonb_build_object('segura', false, 'motivo', 'Ya hay una guardada de este proveedor con el mismo número.');
  end if;
  -- EMC8 · La que el despacho emitió en Sumied: su número, su total y su fecha. Y nada suyo en Cegid sin entrar: ni ella (_conta_emitida_espera_a_cegid) ni otro
  -- papel del mismo importe a 20 días o menos que no sea, por número y fecha, el de otra emitida; con Cegid leído bien hace menos de día y medio.
  select e.emitida_id into v_emitida from public.conta_emitida_a_cliente e join public.customer_invoice i on i.id = e.emitida_id and i.status = 'emitida'
   where e.recibida_id = v.id and e.company_id = v.company_id and e.estado in ('nueva', 'pdf_puesto', 'ya_estaba')
     and round(i.total, 2) = round(v.grand_total, 2) and public.conta_clave_numero(i.number_text) = v_num and abs(v.invoice_date - i.issue_date) <= 3
     and not public._conta_emitida_espera_a_cegid(e.emitida_id, v.company_id)
     and not exists (
       select 1 from (select t.factura, t.importe, t.fecha from public.conta_erp10_traida_libros_doc t
                       where t.company_id = v.company_id and t.tipo in ('recibida', 'otro_gasto') and t.estado in ('espera', 'retenido', 'descartado')
                      union all
                      select t.factura, t.importe, t.fecha from public.conta_erp10_traida_sola_doc t where t.company_id = v.company_id and t.estado in ('espera', 'retenido', 'descartado')) d
        where least(abs(abs(d.importe) - abs(i.total)), abs(abs(d.importe) - abs(i.base + i.tax))) <= 0.02 and abs(coalesce(d.fecha, i.issue_date) - i.issue_date) <= 20
          and not exists (select 1 from public.customer_invoice o where o.company_id = i.company_id and o.id <> i.id and o.status = 'emitida' and o.party_id = i.party_id
                             and o.number = public._conta_numero_final(d.factura) and abs(d.fecha - o.issue_date) <= 3))
     and (not exists (select 1 from public.conta_despacho_empresa k where k.company_id = v.company_id and nullif(btrim(k.codigo), '') is not null)
          or greatest((select t.ultima_bien_en from public.conta_erp10_traida_libros t where t.company_id = v.company_id),
                      (select t.ultima_bien_en from public.conta_erp10_traida_sola t where t.company_id = v.company_id)) > now() - interval '36 hours');
  -- f2 · MIG1c · Ni parecida a una traída de ERP10 o ya guardada. Basta una de estas, porque una lectura puede fallar en el número, en la fecha o en el
  -- proveedor, pero no se le cree a ninguna sola: el mismo número (ERP10 guarda las 20 últimas letras) del mismo proveedor o con el mismo total; el mismo total del
  -- mismo proveedor a 20 días o menos (la de cada mes queda fuera); o el mismo total de cualquiera a 3 días o menos.
  if v.not_duplicate_confirmed_at is null then
    if exists (
      select 1 from public.supplier_invoice hh
        left join public.supplier hs on hs.id = hh.supplier_id and hs.account_id = hh.account_id
       cross join lateral (select public.conta_clave_numero(hh.invoice_number) as num, round(hh.grand_total, 2) = round(v.grand_total, 2) as total, abs(hh.invoice_date - v.invoice_date) as dias,
                                  coalesce(hh.supplier_id = v.supplier_id, false) or coalesce(v_clave in (public._conta_nif_clave(hh.issuer_tax_id), public._conta_nif_clave(hs.tax_id)), false) as suyo) q
       where hh.company_id = v.company_id and hh.id <> v.id and hh.discarded_at is null and hh.status not in ('anulada', 'descartada')
         and (hh.source = 'traida' or exists (select 1 from public.conta_estimacion_grupo g where g.documento = 'recibida' and g.documento_id = hh.id))
         -- EMC8 · Dos facturas distintas que el despacho emitió en Sumied (la de noviembre y la de diciembre, del mismo importe): cada una lleva la suya, con otro número.
         and not (v_emitida is not null and q.num is distinct from v_num and exists (
                select 1 from public.conta_emitida_a_cliente e join public.customer_invoice i on i.id = e.emitida_id and i.status = 'emitida'
                 where e.recibida_id = hh.id and e.company_id = v.company_id and e.emitida_id <> v_emitida and e.estado in ('nueva', 'pdf_puesto', 'ya_estaba')
                   and round(i.total, 2) = round(hh.grand_total, 2) and public.conta_clave_numero(i.number_text) = q.num and abs(hh.invoice_date - i.issue_date) <= 3))
         and (((q.num = v_num or (length(q.num) >= 12 and right(v_num, length(q.num)) = q.num)) and (q.suyo or q.total))
              or (q.total and coalesce(q.dias, 0) <= case when q.suyo then 20 else 3 end))) then
      return jsonb_build_object('segura', false, 'motivo', 'Se parece a otra que ya está: la mira una persona para no apuntarla dos veces.');
    end if;
    -- f3 · MIG1c · Ni a un gasto sin factura ya apuntado (el recibo y su factura): el mismo total a cinco días o menos
    if exists (select 1 from public.conta_otro_movimiento o
                where o.company_id = v.company_id and o.tipo = 'gasto' and o.fecha between v.invoice_date - 5 and v.invoice_date + 5
                  and round((select sum(l.importe) from public.conta_otro_movimiento_linea l where l.movimiento_id = o.id), 2) = round(v.grand_total, 2)) then
      return jsonb_build_object('segura', false, 'motivo', 'Hay un gasto apuntado sin factura con el mismo importe y casi el mismo día: puede ser su recibo.');
    end if;
  end if;
  -- g · Su mes abierto y su 303 sin presentar (la misma vara que el aviso de «mes bloqueado» de Drive)
  if public.conta_mes_cerrado(v.company_id, v.invoice_date)
     or exists (select 1 from public.fiscal_period_lock l where l.company_id = v.company_id
                 and l.month = date_trunc('month', v.invoice_date)::date and l.reopened_at is null)
     or public.conta_iva_presentado(v.company_id, v.invoice_date) is not null then
    return jsonb_build_object('segura', false, 'motivo', 'Es de un mes ya bloqueado (trimestre presentado o cerrado): la mira una persona.');
  end if;
  -- h · Cuadra: base + IVA + recargo − retención = total, o autoliquidada (IVA ≠ 0 y total = base − retención)
  v_total := v.grand_total;
  v_cuadra := abs(coalesce(v.tax_base_total, 0) + coalesce(v.tax_total, 0) + coalesce(v.surcharge_total, 0) - coalesce(v.withholding_amount, 0) - v_total) <= 0.02
           or (coalesce(v.tax_total, 0) <> 0 and abs(v_total - (coalesce(v.tax_base_total, 0) - coalesce(v.withholding_amount, 0))) <= 0.02);
  if not v_cuadra then return jsonb_build_object('segura', false, 'motivo', 'Su base, su IVA y su total no cuadran.'); end if;

  select coalesce(nullif(s.name, ''), 'El proveedor') into v_nombre from public.supplier s where s.id = v.supplier_id;
  return jsonb_build_object('segura', true, 'motivo', null, 'grupo', v_grupo, 'actividad', v_act,
    'porque', format('%s ya tiene %s en los libros (grupo %s); lectura segura, cuadra al céntimo y su mes está abierto',
      coalesce(v_nombre, 'El proveedor'), case when v_n = 1 then '1 factura' else v_n || ' facturas' end, v_grupo));
end $function$;
