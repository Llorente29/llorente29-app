-- supabase/migrations/20261224T2330_sqmawx_rev1_las_que_ya_son_seguras.sql
-- cambia: public._conta_estimacion_recibida_segura(uuid) · prueba: supabase/staging/sql/20261224_sqmawx_rev1_las_que_ya_son_seguras_prueba.sql
-- cambia: public._conta_estimacion_recibidas_solas(uuid) · prueba: supabase/staging/sql/20261224_sqmawx_rev1_las_que_ya_son_seguras_prueba.sql
--
-- REV1 (Julio, 24/12: «lo de revisar no me gusta y más en esa cantidad, pasa de automático a algo manual»).
-- Medido el 24/12: de 183 facturas leídas desde ayer y por revisar, 22 no necesitan a nadie:
--   · 14 del propio despacho a clientes recién dados de alta, paradas por «la primera vez que llega este proveedor»: 197 de 244 clientes la llevan al mismo grupo;
--   · 6 leídas bien: la duda era que su proveedor no estaba dado de alta (ya lo está), o que «el papel no se lee del todo bien» con todas las comprobaciones bien y dos
--     lecturas por separado iguales en NIF, número, fecha y total;
--   · 2 que ya estaban en los libros y seguían en «Por revisar».
-- La primera de cualquier otro proveedor se guarda sola si 5 clientes o más del despacho lo llevan y 9 de cada 10 en el mismo grupo (comprobado con lo ya guardado:
-- acierta 9 de cada 10). El grupo no cambia lo que se deduce. Con varias actividades, o si el cliente no deduce el IVA (COM1), sigue esperando a una persona.
-- Y una puerta más, que antes no estaba y vale para todas: si en el Cegid del cliente hay algo sin entrar en Sumied que pueda ser ella, o si no se ha leído bien en
-- día y medio, no se guarda (regla de oro, 22/12).
--
-- CAMBIA dos funciones, con su respaldo y la misma firma, y crea dos, solo del servicio. No escribe en ninguna fila: lo hace la pasada de siempre (cada media hora),
-- y cada una se puede deshacer. Nada en el camino del pedido; nada va a clientes ni a ERP10.
-- Vuelta atrás: supabase/vuelta-atras/20261224T2330_sqmawx_rev1_las_que_ya_son_seguras.down.sql

CREATE OR REPLACE FUNCTION public._conta_lectura_vale(p_invoice uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce((
    select case
      when v.reading_confidence = 'seguro' and not coalesce(v.needs_review, false) then true
      -- Lo que sigue es para la que se quedó marcada: solo sin ningún aviso apuntado (posible repetida, retención sin tipo) y ya con su proveedor.
      when v.supplier_id is null or nullif(btrim(coalesce(v.notes, '')), '') is not null then false
      -- 1 · Se leyó bien y la única duda era que su proveedor no estaba dado de alta. Ya lo está.
      when v.reading ->> 'confianza' = 'seguro' then true
      -- 2 · «El papel no se lee del todo bien», pero todas las comprobaciones salen bien y dos lecturas por separado dan el mismo NIF, número, fecha y total.
      when v.reading ->> 'confianza' = 'probable' then
        jsonb_array_length(coalesce(v.reading -> 'comprobaciones', '[]'::jsonb)) > 0
        and not exists (select 1 from jsonb_array_elements(v.reading -> 'comprobaciones') c where not coalesce((c ->> 'ok')::boolean, false))
        and exists (select 1 from public.goods_receipt_ai_session s
                     where s.id = v.ai_session_id and s.raw_response -> 'lecturas' ->> 'sin_confirmar' = 'false'
                       and s.raw_response -> 'lecturas' -> 'distintos' = '[]'::jsonb)
      else false end
      from public.supplier_invoice v where v.id = p_invoice), false)
$function$;

CREATE OR REPLACE FUNCTION public._conta_grupo_de_primera(p_invoice uuid, p_del_despacho boolean)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v public.supplier_invoice; v_clave text; v_grupo text; v_con int; v_total int;
begin
  select * into v from public.supplier_invoice where id = p_invoice;
  v_clave := public._conta_nif_clave(coalesce(nullif(v.issuer_tax_id, ''), (select s.tax_id from public.supplier s where s.id = v.supplier_id)));
  if v_clave is null then return null; end if;
  -- El cliente que no deduce el IVA lo lleva al grupo 19 (COM1): su primera la reparte una persona.
  if exists (select 1 from public.conta_estimacion_linea l join public.conta_estimacion_grupo g on g.id = l.grupo_id
              where g.company_id = v.company_id and g.documento = 'recibida' and l.grupo = '19')
     or exists (select 1 from public.conta_estimacion_grupo g where g.company_id = v.company_id and g.documento = 'recibida' and g.grupo = '19') then
    return null;
  end if;
  -- Un voto por cliente del despacho: el grupo de la última que tiene guardada de ese proveedor.
  with ultimas as (
    select distinct on (g.company_id) g.company_id, g.grupo
      from public.supplier s
      join public.supplier_invoice i on i.supplier_id = s.id and i.account_id = s.account_id
      join public.conta_estimacion_grupo g on g.documento = 'recibida' and g.documento_id = i.id
     where s.account_id = v.account_id and public._conta_nif_clave(s.tax_id) = v_clave and g.company_id <> v.company_id and g.grupo is not null
     order by g.company_id, i.invoice_date desc nulls last, g.id
  ), votos as (select grupo, count(*)::int n from ultimas group by grupo)
  select grupo, n, (select sum(n)::int from votos) into v_grupo, v_con, v_total from votos order by n desc, grupo limit 1;
  -- La factura del propio despacho: la mayoría basta (es siempre el mismo servicio). La de otro proveedor: 5 clientes o más y 9 de cada 10 en el mismo grupo.
  if v_total >= 5 and ((p_del_despacho and v_con * 2 > v_total) or v_con * 10 >= v_total * 9) then return v_grupo; end if;
  return null;
end $function$;

revoke all on function public._conta_lectura_vale(uuid) from public, anon, authenticated;
grant execute on function public._conta_lectura_vale(uuid) to service_role;
revoke all on function public._conta_grupo_de_primera(uuid, boolean) from public, anon, authenticated;
grant execute on function public._conta_grupo_de_primera(uuid, boolean) to service_role;
comment on function public._conta_lectura_vale(uuid) is 'REV1 · ¿Vale la lectura de esta recibida sin que la mire nadie? Pura lectura.';
comment on function public._conta_grupo_de_primera(uuid, boolean) is 'REV1 · El grupo de la primera factura de un proveedor en un cliente: el que se le pone en el despacho, o null si hay duda. Pura lectura.';

select public._respaldar_funcion('public._conta_estimacion_recibida_segura(uuid)', '20261224T2330_sqmawx_rev1_las_que_ya_son_seguras');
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
  if not public._conta_lectura_vale(v.id) then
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
  v_num := public.conta_clave_numero(v.invoice_number);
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
  -- d · Proveedor conocido: alguna recibida suya guardada en los libros de esta empresa (mismo proveedor o mismo NIF)
  v_clave := public._conta_nif_clave(coalesce(nullif(v.issuer_tax_id, ''), (select s.tax_id from public.supplier s where s.id = v.supplier_id)));
  select count(*) into v_n
    from public.conta_estimacion_grupo g join public.supplier_invoice hh on hh.id = g.documento_id
   where g.documento = 'recibida' and g.company_id = v.company_id and hh.id <> v.id
     and (hh.supplier_id = v.supplier_id or (v_clave is not null and public._conta_nif_clave(hh.issuer_tax_id) = v_clave));
  if v_n = 0 then
    -- REV1 · La primera de este proveedor: el grupo que ya se le pone en el despacho, si no hay duda de cuál es.
    v_grupo := public._conta_grupo_de_primera(v.id, v_emitida is not null);
    if v_grupo is null then
      return jsonb_build_object('segura', false, 'motivo', 'Es la primera vez que llega este proveedor: la mira una persona.');
    end if;
  end if;
  select g.grupo, g.actividad_id, hh.invoice_date, hh.supplier_id into h
    from public.conta_estimacion_grupo g join public.supplier_invoice hh on hh.id = g.documento_id
   where g.documento = 'recibida' and g.company_id = v.company_id and hh.id <> v.id
     and (hh.supplier_id = v.supplier_id or (v_clave is not null and public._conta_nif_clave(hh.issuer_tax_id) = v_clave))
   order by hh.invoice_date desc nulls last, g.cambiado_en desc nulls last, g.id limit 1;
  v_grupo := coalesce(h.grupo, v_grupo);
  -- e · Actividad: la de esa guardada; si no, la única de la empresa
  v_act := h.actividad_id;
  if v_act is null then
    select count(*) into v_acts from public.company_activity a where a.company_id = v.company_id and a.ended_on is null;
    if v_acts = 1 then select a.id into v_act from public.company_activity a where a.company_id = v.company_id and a.ended_on is null;
    elsif v_acts > 1 then return jsonb_build_object('segura', false, 'motivo', 'No sé de qué actividad es.');
    end if;
  end if;
  -- f · No repetida
  if v_num is null then return jsonb_build_object('segura', false, 'motivo', 'No tiene un número de factura de verdad: la mira una persona.'); end if;
  if public.conta_clave_numero(v.invoice_number) is not null and exists (
       select 1 from public.conta_estimacion_grupo g join public.supplier_invoice hh on hh.id = g.documento_id
        where g.documento = 'recibida' and g.company_id = v.company_id and hh.id <> v.id
          and (hh.supplier_id = v.supplier_id or (v_clave is not null and public._conta_nif_clave(hh.issuer_tax_id) = v_clave))
          and public.conta_clave_numero(hh.invoice_number) = public.conta_clave_numero(v.invoice_number)) then
    return jsonb_build_object('segura', false, 'motivo', 'Ya hay una guardada de este proveedor con el mismo número.');
  end if;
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
  -- f4 · REV1 · Ni nada en el Cegid del cliente, aún sin entrar en Sumied, que pueda ser ella (regla de oro, 22/12): el mismo número, o el mismo total a 20 días
  -- o menos. La del despacho ya lo ha mirado arriba, con más detalle (EMC8).
  if v_emitida is null and v.not_duplicate_confirmed_at is null and exists (
       select 1 from (select t.factura, t.importe, t.fecha from public.conta_erp10_traida_libros_doc t
                       where t.company_id = v.company_id and t.tipo in ('recibida', 'otro_gasto') and t.estado in ('espera', 'retenido', 'descartado')
                      union all
                      select t.factura, t.importe, t.fecha from public.conta_erp10_traida_sola_doc t where t.company_id = v.company_id and t.estado in ('espera', 'retenido', 'descartado')) d
        where public.conta_clave_numero(d.factura) = v_num
           or (abs(abs(d.importe) - abs(v.grand_total)) <= 0.02 and abs(coalesce(d.fecha, v.invoice_date) - v.invoice_date) <= 20)) then
    return jsonb_build_object('segura', false, 'motivo', 'Puede estar ya en el Cegid del cliente, sin entrar en Sumied: espera a que entre.');
  end if;
  -- … y para saberlo, Cegid leído bien hace menos de día y medio (EMC8). Se vuelve a mirar sola en la pasada siguiente.
  if v_emitida is null and v.not_duplicate_confirmed_at is null
     and exists (select 1 from public.conta_despacho_empresa k where k.company_id = v.company_id and nullif(btrim(k.codigo), '') is not null)
     and not coalesce(greatest((select t.ultima_bien_en from public.conta_erp10_traida_libros t where t.company_id = v.company_id),
                               (select t.ultima_bien_en from public.conta_erp10_traida_sola t where t.company_id = v.company_id)) > now() - interval '36 hours', false) then
    return jsonb_build_object('segura', false, 'motivo', 'Falta leer el Cegid del cliente para saber si ya está allí: se vuelve a mirar sola.');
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
    'porque', case when v_n = 0 then format('Primera de %s: grupo %s, el que se le pone en el despacho; lectura segura, cuadra al céntimo y su mes está abierto', coalesce(v_nombre, 'este proveedor'), v_grupo)
      else format('%s ya tiene %s en los libros (grupo %s); lectura segura, cuadra al céntimo y su mes está abierto',
      coalesce(v_nombre, 'El proveedor'), case when v_n = 1 then '1 factura' else v_n || ' facturas' end, v_grupo) end);
end $function$;

select public._respaldar_funcion('public._conta_estimacion_recibidas_solas(uuid)', '20261224T2330_sqmawx_rev1_las_que_ya_son_seguras');
create or replace function public._conta_estimacion_recibidas_solas(p_company uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_quien constant text := 'Sumied (guardada sola)';
  v_acc uuid; x record; s jsonb; v_g int := 0; v_d int := 0; v_motivos jsonb := '{}'::jsonb; v_m text;
begin
  select account_id into v_acc from public.company where id = p_company;
  if v_acc is null then return jsonb_build_object('guardadas', 0, 'dudosas', 0); end if;
  if not coalesce((select ps.post_safe_invoices from public.company_purchase_setting ps where ps.company_id = p_company), false) then
    return jsonb_build_object('guardadas', 0, 'dudosas', 0, 'motivo', 'La empresa tiene apagado «Apuntar solo lo que Sumied tiene seguro».');
  end if;
  -- REV1 · La que ya está en los libros no está por revisar (el alta en bloque enlaza las que encuentra y las dejaba así). Cada una en su bloque.
  for x in
    select si.id from public.supplier_invoice si
     where si.company_id = p_company and si.status = 'en_revision' and si.discarded_at is null and public.conta_iva_presentado(si.company_id, si.invoice_date) is null
       and exists (select 1 from public.conta_estimacion_grupo g where g.documento = 'recibida' and g.documento_id = si.id and g.company_id = si.company_id)
       and not exists (select 1 from public.supplier_invoice_auto a where a.invoice_id = si.id and a.estado = 'deshecha')
  loop
    begin
      update public.supplier_invoice
         set status = 'aprobada', approved_at = coalesce(approved_at, now()), approved_by_name = coalesce(approved_by_name, v_quien), updated_at = now()
       where id = x.id and status = 'en_revision';
    exception when others then null;  -- se queda como estaba, por revisar
    end;
  end loop;
  for x in
    select si.id from public.supplier_invoice si
     where si.company_id = p_company and si.status in ('en_revision', 'aprobada') and si.discarded_at is null
       and coalesce(si.source, '') <> 'traida'
       and not exists (select 1 from public.conta_estimacion_grupo g where g.documento = 'recibida' and g.documento_id = si.id)
       and not exists (select 1 from public.supplier_invoice_auto a where a.invoice_id = si.id and a.estado = 'deshecha')
     order by si.invoice_date, si.id
  loop
    begin
      s := public._conta_estimacion_recibida_segura(x.id);
      if coalesce((s ->> 'segura')::boolean, false) then
        perform public._conta_estimacion_guardar_interna(p_company, v_acc, 'recibida', x.id, s ->> 'grupo', nullif(s ->> 'actividad', '')::uuid, null, v_quien);
        update public.supplier_invoice
           set status = 'aprobada', approved_at = coalesce(approved_at, now()), approved_by_name = coalesce(approved_by_name, v_quien), updated_at = now()
         where id = x.id and status = 'en_revision';
        insert into public.supplier_invoice_auto (invoice_id, account_id, company_id, estado, regla, porque, entry_id)
        values (x.id, v_acc, p_company, 'apuntada', 'estimacion', s ->> 'porque', null)
        on conflict (invoice_id) do update set estado = 'apuntada', regla = 'estimacion', porque = excluded.porque, entry_id = null, at = now();
        v_g := v_g + 1;
      else
        insert into public.supplier_invoice_auto (invoice_id, account_id, company_id, estado, porque)
        values (x.id, v_acc, p_company, 'no', s ->> 'motivo')
        on conflict (invoice_id) do update set porque = excluded.porque, at = now() where supplier_invoice_auto.estado = 'no';
        v_d := v_d + 1; v_m := coalesce(s ->> 'motivo', 'sin motivo');
        v_motivos := jsonb_set(v_motivos, array[v_m], to_jsonb(coalesce((v_motivos ->> v_m)::int, 0) + 1));
      end if;
    exception when others then
      -- Una que falla no para las demás; se queda por revisar con su motivo.
      insert into public.supplier_invoice_auto (invoice_id, account_id, company_id, estado, porque)
      values (x.id, v_acc, p_company, 'no', 'No ha salido sola: ' || sqlerrm)
      on conflict (invoice_id) do update set porque = excluded.porque, at = now() where supplier_invoice_auto.estado = 'no';
      v_d := v_d + 1;
    end;
  end loop;
  return jsonb_build_object('guardadas', v_g, 'dudosas', v_d, 'motivos', v_motivos);
end $$;
