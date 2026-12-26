-- supabase/migrations/20261226T0800_h0mkl6_303_sin_repetir_columnas.sql
-- cambia: public.conta_impuesto_303_apuntes · prueba: supabase/staging/sql/20261226_h0mkl6_303_sin_repetir_columnas_prueba.sql
--
-- MEM1 · EL 303 DEJA DE GASTAR MEDIA BASE EN CADA CONEXIÓN. Del 22 al 26/12 la base de producción se reinició unas 30 veces, siempre de 2 a 6 UTC, con
-- el cuadre nocturno de autónomos (cron 271) llamando a conta_impuesto_303_desde_libro ocho veces por empresa.
-- Por qué: conta_impuesto_303_apuntes devolvía `select (jsonb_populate_record(...)).*`. PostgreSQL abre ese `.*` copiando la expresión entera, con sus
-- subconsultas, UNA VEZ POR COLUMNA: las 50 de vat_book_entry. Medido en una base local (jit apagado, como producción): 395 MB en la primera llamada y
-- 707 MB en la sexta, y 48 MB de plan guardado, por conexión, aunque no haya ni una fila. Producción tiene 2 GB.
-- Desde esta: `select w.* ... cross join lateral jsonb_populate_record(...) w`. La expresión se calcula una vez por fila: 52 MB por conexión.
--
-- CAMBIA en caliente, misma firma (regla 2) y con respaldo (_respaldar_funcion): solo conta_impuesto_303_apuntes, en sus dos consultas (las emitidas de
-- ERP10 y las recibidas). Ni una condición, ni un importe, ni el orden: las mismas filas. Guarda de huella: si la función no es la medida, para.
-- DATOS: ninguno. Nada en el camino del pedido. Se puede pasar dos veces. Vuelta atrás: supabase/vuelta-atras/20261226T0800_h0mkl6_303_sin_repetir_columnas.down.sql

do $$ declare v text := md5((select prosrc from pg_proc where oid = 'public.conta_impuesto_303_apuntes(uuid,integer,text)'::regprocedure)); begin
  if v not in ('f9d472c44e3ea51f340743e2531e51a0', '873d6097d9a95ebba01da19abbb875ee') then
    raise exception 'MEM1: conta_impuesto_303_apuntes no es la medida el 26/12 (huella %).', v;
  end if;
end $$;
select public._respaldar_funcion('public.conta_impuesto_303_apuntes(uuid,integer,text)', '20261226T0800_h0mkl6_303_sin_repetir_columnas');

CREATE OR REPLACE FUNCTION public.conta_impuesto_303_apuntes(p_company uuid, p_year integer, p_period text)
 RETURNS SETOF vat_book_entry
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  c public.company; v_desde date; v_hasta date; v_pt text; v_pp numeric;   -- PRO1
  v_caja uuid[];   -- CAJ1
begin
  select * into c from public.company where id = p_company;
  if c.id is null then return; end if;
  -- Desde la pantalla («Lo comprobado» del trimestre), solo quien mira sus impuestos.
  if auth.uid() is not null and not public.conta_impuesto_puede_gestionar(p_company) then
    raise exception 'Solo un administrador o un encargado de la empresa, o su asesoría con su consentimiento, mira sus impuestos.' using errcode = '42501';
  end if;
  select * into v_desde, v_hasta from public.conta_impuesto_periodo_fechas(p_year, p_period);

  -- El libro de IVA: lo de siempre (sociedades, y lo que un autónomo factura en Sumied).
  return query
  select v.* from public.vat_book_entry v
   where v.account_id = c.account_id and v.company_id = p_company and v.voided_at is null
     -- 0290: una recibida con «deducida en» va en ESE periodo, no en el de su fecha.
     and case when v.book in ('received', 'investment') and v.deduction_period is not null
              then v.deduction_year = p_year and v.deduction_period = p_period
              else case when v.book in ('received', 'investment') then coalesce(v.received_date, v.issue_date) else coalesce(v.operation_date, v.issue_date) end
                   between v_desde and v_hasta end
   order by v.id;

  if not public._conta_303_estimacion(p_company) then return; end if;
  -- PRO1 · La prorrata del año (tipo y % provisional), si la empresa la aplica.
  select p.tipo, p.provisional into v_pt, v_pp from public._conta_prorrata(p_company, p_year) p;
  -- CAJ1 · Las de un proveedor en criterio de caja: su apunte, en su fecha y sin deducir (lo decide _conta_303_caja_docs).
  select array_agg(d.doc) into v_caja from public._conta_303_caja_docs(p_company) d where d.dia between v_desde and v_hasta;

  -- Las emitidas traídas de ERP10: una por tramo de I.V.A. (REQ1: el recargo, el de su tramo; las de antes, en la primera).
  return query
  select w.*
    from public.conta_estimacion_emitida e
    cross join lateral jsonb_array_elements(case when jsonb_typeof(e.tramos) = 'array' then e.tramos else '[]'::jsonb end) with ordinality t(x, i)
    cross join lateral jsonb_populate_record(null::public.vat_book_entry, jsonb_build_object(
           'account_id', e.account_id, 'company_id', e.company_id, 'book', 'issued', 'invoice_type', 'F1',
           'number', e.factura, 'issue_date', e.fecha, 'operation_date', e.fecha,
           'counterpart_tax_id', e.cliente_nif, 'counterpart_name', e.cliente_nombre,
           -- UEV1 · Venta a la UE (TipoFactura 5 de ERP10, al 0 % y sin cuota): exenta, a la [59], con el país de las dos letras del NIF.
           'counterpart_country', case when e.tipo_factura_erp10 = 5 and upper(left(e.cliente_nif, 2)) ~ '^[A-Z]{2}$' and upper(left(e.cliente_nif, 2)) <> 'ES'
                                     and coalesce((t.x ->> 'cuota')::numeric, 0) = 0 and coalesce((t.x ->> 'pct')::numeric, 0) = 0
                                      then upper(left(e.cliente_nif, 2)) else 'ES' end,
           'exempt_cause', case when e.tipo_factura_erp10 = 5 and upper(left(e.cliente_nif, 2)) ~ '^[A-Z]{2}$' and upper(left(e.cliente_nif, 2)) <> 'ES'
                                     and coalesce((t.x ->> 'cuota')::numeric, 0) = 0 and coalesce((t.x ->> 'pct')::numeric, 0) = 0 then 'E5' end,
           'qualification', case when e.tipo_factura_erp10 = 5 and upper(left(e.cliente_nif, 2)) ~ '^[A-Z]{2}$' and upper(left(e.cliente_nif, 2)) <> 'ES'
                                     and coalesce((t.x ->> 'cuota')::numeric, 0) = 0 and coalesce((t.x ->> 'pct')::numeric, 0) = 0 then null else 'S1' end,  /* CUA1: también al 0 %, que ERP10 lleva a la [150]; UEV1: salvo la venta a la UE */
           'tax_base', coalesce((t.x ->> 'base')::numeric, 0), 'tax_rate', coalesce((t.x ->> 'pct')::numeric, 0),
           'tax_amount', coalesce((t.x ->> 'cuota')::numeric, 0),
           'surcharge_amount', case when t.x ? 'recargo' then coalesce((t.x ->> 'recargo')::numeric, 0)
                                       when exists (select 1 from jsonb_array_elements(e.tramos) y where y ? 'recargo') then 0
                                       when t.i = 1 then coalesce(e.recargo, 0) else 0 end,
           'deductible_later', false, 'reverse_charge', false, 'investment_good', false,
           'source_type', 'conta_estimacion_emitida', 'source_id', e.id)) w
   where e.account_id = c.account_id and e.company_id = p_company and e.fecha between v_desde and v_hasta
   order by e.id, t.i;

  -- Las recibidas guardadas en los libros, con I.V.A., por el día que llegaron (las de ERP10, por su fecha).
  return query
  select w.*
    from public.supplier_invoice si
    cross join lateral (select si.doc_kind = 'credit_note' as abono) s
    -- ALT8c · Un tramo al 0 % y sin cuota (exento) no suma su base en el 303, como ERP10 (303 1T 2026 del 22: [28] 2.078,14): con
    -- alguno así, la base es la suma de sus otros tramos (con su signo); sin ninguno, la de la factura, como siempre.
    cross join lateral (select case when exists (select 1 from public.supplier_invoice_tax t where t.supplier_invoice_id = si.id and t.account_id = si.account_id
                                                   and coalesce(t.vat_pct, 0) = 0 and coalesce(t.vat_amount, 0) = 0 and coalesce(t.surcharge_amount, 0) = 0 and t.base <> 0)
                                     then coalesce((select sum(t.base) from public.supplier_invoice_tax t where t.supplier_invoice_id = si.id and t.account_id = si.account_id
                                                     and not (coalesce(t.vat_pct, 0) = 0 and coalesce(t.vat_amount, 0) = 0 and coalesce(t.surcharge_amount, 0) = 0)), 0)
                                     else coalesce(si.tax_base_total, 0) end as base) bx  -- ABO1: un abono resta, en positivo (ERP10) o en negativo (PDF)
    cross join lateral (select case
             when exists (select 1 from public.conta_estimacion_erp10 x where x.account_id = si.account_id and x.company_id = si.company_id
                                                                          and x.tipo = 'recibida' and x.documento_id = si.id)
             then si.invoice_date
             else coalesce((select (l.llegada_en at time zone 'Europe/Madrid')::date from public.conta_estimacion_llegada l
                             where l.account_id = si.account_id and l.documento_id = si.id), si.invoice_date) end as dia) f
    -- IVA1b: autoliquidada = el total de la factura es la base (menos la retención), sin el I.V.A.: el proveedor no lo
    -- cobra y lo declara quien compra. El país, de las dos letras del NIF del proveedor (sin letras, España).
    -- ALT8d · El TipoFactura que ERP10 guardó para esta recibida (traída) decide, como en ERP10: 1 normal, 3 o 5 intracomunitaria, 7 ISP.
    cross join lateral (select (select k.tipo_factura from public.conta_estimacion_erp10 x
                                  join public.conta_estimacion_erp10_tipo k on k.company_id = x.company_id and k.ejercicio = x.ejercicio
                                                                           and k.actividad = x.actividad and k.numero = x.numero
                                 where x.account_id = si.account_id and x.company_id = si.company_id and x.tipo = 'recibida'
                                   and x.documento_id = si.id order by x.ejercicio desc, x.numero limit 1) as tipo_propio,
                        -- REQ3 · La marca de recargo de ERP10 (compra de un minorista en recargo): no se deduce.
                        coalesce((select k.recargo_eq from public.conta_estimacion_erp10 x
                                    join public.conta_estimacion_erp10_tipo k on k.company_id = x.company_id and k.ejercicio = x.ejercicio
                                                                             and k.actividad = x.actividad and k.numero = x.numero
                                   where x.account_id = si.account_id and x.company_id = si.company_id and x.tipo = 'recibida'
                                     and x.documento_id = si.id order by x.ejercicio desc, x.numero limit 1), false) as recargo_eq,
                        -- COM1 · ERP10 lleva su I.V.A. al gasto (grupo 19): no se deduce.
                        coalesce((select k.iva_gasto is not null from public.conta_estimacion_erp10 x
                                    join public.conta_estimacion_erp10_tipo k on k.company_id = x.company_id and k.ejercicio = x.ejercicio
                                                                             and k.actividad = x.actividad and k.numero = x.numero
                                   where x.account_id = si.account_id and x.company_id = si.company_id and x.tipo = 'recibida'
                                     and x.documento_id = si.id order by x.ejercicio desc, x.numero limit 1), false)
                          -- REV2 · O nació en Sumied y su I.V.A. no se deduce (un ticket sin el N.I.F. del cliente).
                          or (coalesce(si.vat_non_deductible, false) and public._conta_iva_al_gasto(si.id) is not null) as iva_gasto,
                        -- PRO1 · La marca ProrrataIva de ERP10.
                        coalesce((select k.prorrata from public.conta_estimacion_erp10 x
                                    join public.conta_estimacion_erp10_tipo k on k.company_id = x.company_id and k.ejercicio = x.ejercicio
                                                                             and k.actividad = x.actividad and k.numero = x.numero
                                   where x.account_id = si.account_id and x.company_id = si.company_id and x.tipo = 'recibida'
                                     and x.documento_id = si.id order by x.ejercicio desc, x.numero limit 1), false) as prorrata_erp10) tp
    cross join lateral (select coalesce(si.tax_total, 0) <> 0 and coalesce(tp.tipo_propio, -1) <> 1
                               and (coalesce(tp.tipo_propio, -1) in (3, 5, 7)
                                    or abs(coalesce(si.grand_total, 0) - (coalesce(si.tax_base_total, 0) - coalesce(si.withholding_amount, 0))) < 0.02) as autoliquidada,
                               case when upper(left(si.issuer_tax_id, 2)) ~ '^[A-Z]{2}$' then upper(left(si.issuer_tax_id, 2)) else 'ES' end as pais) al0
    cross join lateral (select al0.autoliquidada, al0.pais,
                               al0.pais in ('AT', 'BE', 'BG', 'CY', 'CZ', 'DE', 'DK', 'EE', 'EL', 'GR', 'FI', 'FR', 'HR', 'HU', 'IE', 'IT', 'LT', 'LU', 'LV',
                                            'MT', 'NL', 'PL', 'PT', 'RO', 'SE', 'SI', 'SK', 'XI') as ue) al9
    -- CUA1: la casilla de la autoliquidada, la de ERP10: su TipoFactura (7 inversión del sujeto pasivo, 5 intracomunitaria) o,
    -- si no lo tiene, el de la última recibida de ERP10 del mismo proveedor (mismo NIF); sin ninguna, por el país.
    cross join lateral (select al9.autoliquidada, al9.pais, al9.ue,
                               coalesce(case when tp.tipo_propio in (3, 5) then true when tp.tipo_propio = 7 then false end, case (select k.tipo_factura from public.conta_estimacion_erp10 x
                                               join public.conta_estimacion_erp10_tipo k on k.company_id = x.company_id and k.ejercicio = x.ejercicio
                                                                                        and k.actividad = x.actividad and k.numero = x.numero
                                               left join public.supplier_invoice s2 on s2.id = x.documento_id and s2.account_id = x.account_id
                                              where x.account_id = si.account_id and x.company_id = si.company_id and x.tipo = 'recibida'
                                                and k.tipo_factura in (5, 7)
                                                and (x.documento_id = si.id or (nullif(btrim(si.issuer_tax_id), '') is not null
                                                                                and s2.issuer_tax_id = si.issuer_tax_id))
                                              order by (x.documento_id = si.id) desc, s2.invoice_date desc nulls last limit 1)
                                        when 7 then false when 5 then true end, al9.ue) as intra) al
    cross join lateral (select exists (select 1 from public.conta_estimacion_bien bi
                                        where bi.account_id = si.account_id and bi.company_id = si.company_id
                                          and bi.factura_compra = si.invoice_number and bi.fecha_compra = si.invoice_date) as inversion) b
    cross join lateral (select case when v_pp is null or tp.recargo_eq or tp.iva_gasto then null
                                    when si.vat_deductible_pct is not null then least(100, greatest(0, si.vat_deductible_pct))
                                    when v_pt = 'G' or coalesce(si.vat_prorrata, false) or tp.prorrata_erp10 then v_pp end as pct,
                               case when si.vat_deductible_pct is not null then 'deducible_propio' else 'prorrata' end as porque) pp
    cross join lateral jsonb_populate_record(null::public.vat_book_entry, jsonb_build_object(
           'account_id', si.account_id, 'company_id', si.company_id,
           'book', case when b.inversion then 'investment' else 'received' end, 'invoice_type', 'F1',
           'number', si.invoice_number, 'issue_date', si.invoice_date, 'received_date', f.dia,
           'counterpart_tax_id', si.issuer_tax_id, 'counterpart_name', si.issuer_name,
           -- IVA1b: la autoliquidada (el proveedor no cobra el I.V.A.): de la UE, intracomunitaria (clave 09: [10]/[11] y
           -- [36]/[37]); de fuera de la UE o de España, inversión del sujeto pasivo ([12]/[13] y [28]/[29]).
           'counterpart_country', case when al.autoliquidada then al.pais else 'ES' end,
           'operation_key', case when al.autoliquidada and al.intra then '09' else '01' end,
           'tax_base', case when s.abono then -abs(case when al.autoliquidada then coalesce(si.tax_base_total, 0) else bx.base end) else case when al.autoliquidada then coalesce(si.tax_base_total, 0) else bx.base end end, 'tax_amount', case when s.abono then -abs(si.tax_total) else si.tax_total end,
           'deductible_amount', case when coalesce(si.id = any (v_caja), false) or tp.iva_gasto then 0 when pp.pct is null then case when s.abono then -abs(si.tax_total) else si.tax_total end else round(case when s.abono then -abs(si.tax_total) else si.tax_total end * pp.pct / 100, 2) end, 'surcharge_amount', case when s.abono then -abs(coalesce(si.surcharge_total, 0)) else coalesce(si.surcharge_total, 0) end,
           'deductible_later', false, 'reverse_charge', al.autoliquidada and not al.intra, 'deduction_reason', case when tp.recargo_eq then 'recargo_equivalencia' when tp.iva_gasto then 'iva_al_gasto' when coalesce(si.id = any (v_caja), false) then 'criterio_caja' when pp.pct is not null then pp.porque end, 'investment_good', b.inversion,
           'source_type', 'supplier_invoice', 'source_id', si.id)) w
   where si.account_id = c.account_id and si.company_id = p_company
     and si.discarded_at is null and si.status not in ('anulada', 'descartada')
     and coalesce(si.tax_total, 0) <> 0
     and exists (select 1 from public.conta_estimacion_grupo g where g.account_id = si.account_id and g.company_id = si.company_id
                                                                 and g.documento = 'recibida' and g.documento_id = si.id)
     and not exists (select 1 from public.vat_book_entry v where v.account_id = si.account_id and v.source_type = 'supplier_invoice'
                                                            and v.source_id = si.id and v.voided_at is null)
     and f.dia between v_desde and v_hasta
   order by si.id;
end $function$;

do $$ begin
  if md5((select prosrc from pg_proc where oid = 'public.conta_impuesto_303_apuntes(uuid,integer,text)'::regprocedure)) <> '873d6097d9a95ebba01da19abbb875ee' then
    raise exception 'MEM1: conta_impuesto_303_apuntes no ha quedado como se probó.';
  end if;
end $$;
