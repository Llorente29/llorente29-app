-- supabase/migrations/20261224T2330_sqmawx_rev1_las_que_ya_son_seguras.sql
-- cambia: public._conta_estimacion_recibida_segura(uuid) · prueba: supabase/staging/sql/20261224_sqmawx_rev1_las_que_ya_son_seguras_prueba.sql
-- cambia: public._conta_estimacion_recibidas_solas(uuid) · prueba: supabase/staging/sql/20261224_sqmawx_rev1_las_que_ya_son_seguras_prueba.sql
--
-- REV1 (Julio, 24/12: «lo de revisar no me gusta y más en esa cantidad, pasa de automático a algo manual»).
-- Medido el 24/12 en las 183 facturas leídas desde el día antes y por revisar. Se resuelven solas:
--   · la primera del propio despacho en los libros de un cliente recién dado de alta (14), con el grupo que lleva en la mayoría de los demás. La primera de cualquier
--     otro proveedor sigue esperando a una persona (decisión de Julio pendiente);
--   · la bien leída que solo dudaba porque su proveedor no estaba dado de alta (ya lo está), o porque «el papel no se lee del todo bien» con todas las comprobaciones
--     bien y dos lecturas por separado iguales en N.I.F., número, fecha y total. Siempre a nombre del cliente y con el N.I.F. de la ficha;
--   · la que ya está en los libros y seguía por revisar (2).
-- Y más frenos que antes, para todas (revisión Opus del 24/12): no se guarda si puede estar en el Cegid del cliente sin entrar en Sumied o si no consta leído (regla de
-- oro, 22/12); ni de un trimestre con el plazo pasado, aunque se presentara fuera; ni del cliente que lleva el IVA al gasto (COM1); ni la que una persona quitó.
--
-- CAMBIA dos funciones, con su respaldo y la misma firma, y crea dos, solo del servicio. No escribe en ninguna fila: lo hace la pasada de siempre (cada media hora),
-- y cada una se puede deshacer. Nada en el camino del pedido; nada va a clientes, y la
-- tanda no manda nada a ERP10.
-- Vuelta atrás: supabase/vuelta-atras/20261224T2330_sqmawx_rev1_las_que_ya_son_seguras.down.sql

create or replace function public._conta_lectura_vale(p_invoice uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((
    select case
      -- Va a nombre de otra empresa de la cuenta, o ya se ha dicho que su IVA no se deduce: la mira una persona, se lea como se lea.
      when v.recipient_answer = 'no_deduce' or coalesce(v.vat_non_deductible, false)
        or (v.recipient_answer is null and public._conta_de_quien(v.id) ->> 'caso' = 'otra_sociedad') then false
      when v.reading_confidence = 'seguro' and not coalesce(v.needs_review, false) then true
      -- Lo que sigue es para la que se quedó marcada: leída de un papel suelto (no de un lote), sin ningún aviso apuntado (posible repetida, retención sin tipo)…
      when coalesce(v.source, '') <> 'ocr' or coalesce(v.reading, '{}'::jsonb) ? 'cruce' or nullif(btrim(coalesce(v.notes, '')), '') is not null then false
      -- … con el N.I.F. leído igual al de la ficha de su proveedor, y que no sea el del propio cliente…
      when public._conta_nif_clave(v.reading -> 'factura' -> 'proveedor' ->> 'nif') is null
        or public._conta_nif_clave(v.reading -> 'factura' -> 'proveedor' ->> 'nif') is distinct from (select public._conta_nif_clave(s.tax_id) from public.supplier s where s.id = v.supplier_id and s.account_id = v.account_id)
        or public._conta_nif_clave(v.reading -> 'factura' -> 'proveedor' ->> 'nif') = (select public._conta_nif_clave(c.tax_id) from public.company c where c.id = v.company_id) then false
      -- … y a nombre del cliente: con otro nombre, o sin leerlo, la mira una persona.
      when coalesce(public._conta_de_quien(v.id) ->> 'caso', '') <> 'empresa' and coalesce(v.recipient_answer, '') not in ('es_de_esta', 'deduce') then false
      -- 1 · Se leyó bien y la única duda era que su proveedor no estaba dado de alta. Ya lo está.
      when v.reading ->> 'confianza' = 'seguro' then true
      -- 2 · «El papel no se lee del todo bien», pero todas las comprobaciones salen bien y dos lecturas por separado dan el mismo N.I.F., número, fecha y total.
      when v.reading ->> 'confianza' = 'probable' and jsonb_typeof(v.reading -> 'comprobaciones') = 'array' then
        jsonb_array_length(v.reading -> 'comprobaciones') > 0
        and not exists (select 1 from jsonb_array_elements(v.reading -> 'comprobaciones') c where (c ->> 'ok') is distinct from 'true')
        and exists (select 1 from public.goods_receipt_ai_session s
                     where s.id = v.ai_session_id and s.account_id = v.account_id and s.raw_response -> 'lecturas' ->> 'sin_confirmar' = 'false'
                       and s.raw_response -> 'lecturas' -> 'distintos' = '[]'::jsonb)
      else false end
      from public.supplier_invoice v where v.id = p_invoice), false)
$$;

create or replace function public._conta_grupo_del_despacho(p_invoice uuid)
returns text language plpgsql stable security definer set search_path = public as $$
declare v public.supplier_invoice; v_clave text; v_grupo text; v_con int; v_total int;
begin
  select * into v from public.supplier_invoice where id = p_invoice;
  v_clave := public._conta_nif_clave(coalesce(nullif(v.issuer_tax_id, ''), (select s.tax_id from public.supplier s where s.id = v.supplier_id and s.account_id = v.account_id)));
  if v_clave is null then return null; end if;
  -- El cliente que no se deduce el IVA, o no entero (al gasto, recargo o prorrata; COM1 lo deja apuntado en conta_estimacion_erp10_tipo): su primera la reparte una persona.
  if exists (select 1 from public.conta_estimacion_erp10_tipo t where t.company_id = v.company_id and t.ejercicio >= extract(year from v.invoice_date)::int - 1
              and (t.iva_gasto is not null or t.recargo_eq or t.prorrata))
     or exists (select 1 from public.company_tax_profile t where t.company_id = v.company_id and (t.vat_surcharge or t.vat_prorata))
     or exists (select 1 from public.conta_estimacion_linea l join public.conta_estimacion_grupo g on g.id = l.grupo_id
                 where g.company_id = v.company_id and g.documento = 'recibida' and l.grupo = '19')
     or exists (select 1 from public.conta_estimacion_grupo g where g.company_id = v.company_id and g.documento = 'recibida' and g.grupo = '19') then
    return null;
  end if;
  -- Un voto por cliente del despacho: el grupo de la última que tiene guardada de él.
  with ultimas as (
    select distinct on (g.company_id) g.company_id, g.grupo
      from public.supplier s
      join public.supplier_invoice i on i.supplier_id = s.id and i.account_id = s.account_id
      join public.conta_estimacion_grupo g on g.documento = 'recibida' and g.documento_id = i.id
     where s.account_id = v.account_id and public._conta_nif_clave(s.tax_id) = v_clave and g.company_id <> v.company_id and g.grupo is not null
     order by g.company_id, i.invoice_date desc nulls last, g.id
  ), votos as (select grupo, count(*)::int n from ultimas group by grupo)
  select grupo, n, (select sum(n)::int from votos) into v_grupo, v_con, v_total from votos order by n desc, grupo limit 1;
  -- Es siempre el mismo servicio: con cinco clientes o más, el de la mayoría.
  if v_total >= 5 and v_con * 2 > v_total then return v_grupo; end if;
  return null;
end $$;

revoke all on function public._conta_lectura_vale(uuid) from public, anon, authenticated;
grant execute on function public._conta_lectura_vale(uuid) to service_role;
revoke all on function public._conta_grupo_del_despacho(uuid) from public, anon, authenticated;
grant execute on function public._conta_grupo_del_despacho(uuid) to service_role;
comment on function public._conta_lectura_vale(uuid) is 'REV1 · ¿Vale la lectura de esta recibida sin que la mire nadie? Pura lectura.';
comment on function public._conta_grupo_del_despacho(uuid) is 'REV1 · El grupo de la primera factura del despacho en los libros de un cliente: el que lleva en la mayoría de los demás, o null si hay duda. Pura lectura.';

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
  v_en_cegid boolean; v_no_deduce boolean;  -- REV1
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
  -- REV1 · La guardó Sumied y ya no está en los libros: la quitó una persona. No vuelve sola.
  if exists (select 1 from public.supplier_invoice_auto a where a.invoice_id = v.id and a.estado = 'apuntada' and a.regla = 'estimacion') then
    return jsonb_build_object('segura', false, 'motivo', 'Una persona la quitó de los libros: no se guarda sola otra vez.');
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
                       where t.company_id = v.company_id and t.tipo in ('recibida', 'otro_gasto', 'bien') and t.estado in ('espera', 'retenido', 'descartado')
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
    -- REV1 · La primera del despacho, emitida en Sumied a este cliente: el grupo que lleva en los demás. La primera de cualquier otro la mira una persona.
    if v_emitida is not null then v_grupo := public._conta_grupo_del_despacho(v.id); end if;
    if v_grupo is null then
      return jsonb_build_object('segura', false, 'motivo', 'Es la primera vez que llega este proveedor: la mira una persona.');
    end if;
  end if;
  select g.grupo, g.actividad_id, hh.invoice_date, hh.supplier_id, g.id, g.numero into h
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
  -- f4 · REV1 · Ni nada en el Cegid del cliente, aún sin entrar en Sumied, que pueda ser ella (regla de oro, 22/12): el mismo número (ERP10 guarda las 20 últimas
  -- letras), o el mismo total a 20 días o menos. «No es repetida» no lo salta: habla de las de Sumied. La del despacho ya lo ha mirado arriba (EMC8).
  if v_emitida is null then
    if exists (
         select 1 from (select t.factura, t.importe, t.fecha from public.conta_erp10_traida_libros_doc t
                         where t.company_id = v.company_id and t.tipo in ('recibida', 'otro_gasto', 'bien') and t.estado in ('espera', 'retenido', 'descartado')
                        union all
                        select t.factura, t.importe, t.fecha from public.conta_erp10_traida_sola_doc t where t.company_id = v.company_id and t.estado in ('espera', 'retenido', 'descartado')) d
           cross join lateral (select public.conta_clave_numero(d.factura) as num) q
          where q.num = v_num or (length(q.num) >= 12 and right(v_num, length(q.num)) = q.num)
             or (abs(abs(d.importe) - abs(v.grand_total)) <= 0.02 and abs(coalesce(d.fecha, v.invoice_date) - v.invoice_date) <= 20)) then
      return jsonb_build_object('segura', false, 'motivo', 'Puede estar ya en el Cegid del cliente, sin entrar en Sumied: espera a que entre.');
    end if;
  end if;
  -- … y para saberlo (también la del despacho), sus libros de Cegid leídos bien y enteros hace menos de día y medio, y su última alta acabada.
  v_en_cegid := exists (select 1 from public.conta_despacho_empresa k where k.company_id = v.company_id and nullif(btrim(k.codigo), '') is not null)
             or exists (select 1 from public.conta_erp10_salida_empresa k where k.company_id = v.company_id and nullif(btrim(k.codigo_erp10), '') is not null)
             or exists (select 1 from public.conta_estimacion_erp10 k where k.company_id = v.company_id);
  if v_en_cegid and (not exists (select 1 from public.conta_erp10_traida_libros t where t.company_id = v.company_id and t.ultima_bien_en > now() - interval '36 hours' and t.sin_leer <> '{}'::jsonb
                                    and coalesce(t.sin_leer ->> ('recibida|' || extract(year from v.invoice_date)::int), '0') = '0'
                                    and coalesce(t.sin_leer ->> ('otro_gasto|' || extract(year from v.invoice_date)::int), '0') = '0')
       or coalesce((select b.estado from public.conta_alta_bloque_item b where b.company_id = v.company_id order by b.creado_en desc limit 1), '') in ('pendiente', 'en_curso', 'fallo')) then
    return jsonb_build_object('segura', false, 'motivo', 'No consta leído el Cegid del cliente en el último día y medio: no se guarda sin saber si ya está allí.');
  end if;
  -- f5 · REV1 · El cliente que no se deduce el IVA (COM1): en recargo, o con el IVA al gasto en Cegid en la mayoría de sus compras de este año y el anterior, o en la
  -- última de este proveedor. Guardada sola se lo deduciría: la reparte una persona.
  select count(*) > 0 and 2 * count(*) filter (where t.iva_gasto is not null or t.recargo_eq) > count(*) into v_no_deduce
    from public.conta_estimacion_erp10_tipo t where t.company_id = v.company_id and t.ejercicio >= extract(year from v.invoice_date)::int - 1;
  if coalesce(v.tax_total, 0) <> 0 and (v_no_deduce
       or exists (select 1 from public.company_tax_profile t where t.company_id = v.company_id and t.vat_surcharge)
       or exists (select 1 from public.conta_estimacion_erp10_tipo t where t.company_id = v.company_id and t.ejercicio = extract(year from h.invoice_date)::int and t.numero = h.numero
                    and (t.iva_gasto is not null or t.recargo_eq))
       or h.grupo = '19' or exists (select 1 from public.conta_estimacion_linea l where l.grupo_id = h.id and l.grupo = '19')) then
    return jsonb_build_object('segura', false, 'motivo', 'Este cliente no se deduce el IVA de sus compras, o no el de este proveedor: la reparte una persona.');
  end if;
  -- g · Su mes abierto y su 303 sin presentar (la misma vara que el aviso de «mes bloqueado» de Drive)
  if public.conta_mes_cerrado(v.company_id, v.invoice_date)
     or exists (select 1 from public.fiscal_period_lock l where l.company_id = v.company_id
                 and l.month = date_trunc('month', v.invoice_date)::date and l.reopened_at is null)
     or public.conta_iva_presentado(v.company_id, v.invoice_date) is not null
     -- REV1 · … ni con su plazo pasado (se presentó fuera), ni de antes de 2026: la misma vara que la traída de Cegid.
     or public._conta_traida_libros_presentado(v.company_id, v.invoice_date) is not null then
    return jsonb_build_object('segura', false, 'motivo', 'Es de un mes ya bloqueado (trimestre presentado o cerrado): la mira una persona.');
  end if;
  -- h · Cuadra: base + IVA + recargo − retención = total, o autoliquidada (IVA ≠ 0 y total = base − retención)
  v_total := v.grand_total;
  v_cuadra := abs(coalesce(v.tax_base_total, 0) + coalesce(v.tax_total, 0) + coalesce(v.surcharge_total, 0) - coalesce(v.withholding_amount, 0) - v_total) <= 0.02
           or (coalesce(v.tax_total, 0) <> 0 and abs(v_total - (coalesce(v.tax_base_total, 0) - coalesce(v.withholding_amount, 0))) <= 0.02);
  if not v_cuadra then return jsonb_build_object('segura', false, 'motivo', 'Su base, su IVA y su total no cuadran.'); end if;

  select coalesce(nullif(s.name, ''), 'El proveedor') into v_nombre from public.supplier s where s.id = v.supplier_id;
  return jsonb_build_object('segura', true, 'motivo', null, 'grupo', v_grupo, 'actividad', v_act,
    'porque', case when v_n = 0 then format('Primera de %s: grupo %s, el que lleva en los demás clientes del despacho; lectura segura, cuadra al céntimo y su mes está abierto', coalesce(v_nombre, 'este proveedor'), v_grupo)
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
     where si.company_id = p_company and si.status = 'en_revision' and si.discarded_at is null and not public.conta_mes_cerrado(si.company_id, si.invoice_date)
       and public._conta_traida_libros_presentado(si.company_id, si.invoice_date) is null
       and not exists (select 1 from public.fiscal_period_lock l where l.company_id = si.company_id and l.month = date_trunc('month', si.invoice_date)::date and l.reopened_at is null)
       and exists (select 1 from public.conta_estimacion_grupo g where g.documento = 'recibida' and g.documento_id = si.id and g.company_id = si.company_id)
       and not exists (select 1 from public.supplier_invoice_auto a where a.invoice_id = si.id and a.estado = 'deshecha')
  loop
    begin
      update public.supplier_invoice
         set status = 'aprobada', approved_at = coalesce(approved_at, now()), approved_by_name = coalesce(approved_by_name, 'Sumied (ya estaba en los libros)'), updated_at = now()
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
