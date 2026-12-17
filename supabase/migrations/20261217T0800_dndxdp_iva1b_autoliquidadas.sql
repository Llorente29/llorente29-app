-- supabase/migrations/20261217T0800_dndxdp_iva1b_autoliquidadas.sql
-- cambia: public.conta_impuesto_303_apuntes · prueba: supabase/staging/sql/20261217_iva1_303_de_estimacion_prueba.sql
--
-- IVA1b · Comparado con los 303 de Anny del 1T al 3T de 2026 presentados por ERP10 (PDF de Julio, 17/12): la [07]/[09] y la
-- [45] salen iguales, pero faltaban las compras AUTOLIQUIDADAS (el proveedor no cobra el I.V.A.: GoCardless SAS y TeamViewer
-- Germany, de la UE; Google Cloud EMEA, de Irlanda). ERP10 las declara dos veces: devengado y deducible. Sin ellas, la [27]
-- salía baja (1T: 2.962,00 frente a 3.014,50) y el resultado, mal.
-- Ahora, una recibida autoliquidada (total = base − retención, sin el I.V.A.) va:
--   · de la UE (dos letras del NIF): intracomunitaria, [10]/[11] devengado y [36]/[37] deducible;
--   · de fuera de la UE o con NIF español: inversión del sujeto pasivo, [12]/[13] y [28]/[29].
-- Medido en el 1T de Anny con esta regla: [27] 3.014,50 · [45] 1.114,37 · [46] 1.900,13, iguales que ERP10. Una diferencia de
-- casilla, no de resultado: ERP10 pone Google Cloud (Irlanda, UE) en la [12]/[13]; la ley la pone en la [10]/[11] (servicio
-- de la UE), y Sumied así.
--
-- CAMBIA en caliente, misma firma: conta_impuesto_303_apuntes (la de la 0700; solo cambian las recibidas autoliquidadas).
-- No toca filas. Vuelta atrás: supabase/vuelta-atras/20261217T0800_dndxdp_iva1b_autoliquidadas.down.sql

select public._respaldar_funcion('public.conta_impuesto_303_apuntes(uuid,integer,text)', '20261217T0800_dndxdp_iva1b_autoliquidadas');
create or replace function public.conta_impuesto_303_apuntes(p_company uuid, p_year integer, p_period text)
returns setof public.vat_book_entry language plpgsql stable security definer set search_path = public as $$
declare
  c public.company; v_desde date; v_hasta date;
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

  -- Las emitidas traídas de ERP10: una por tramo de I.V.A. (el recargo, en la primera, para que no se pierda).
  return query
  select (jsonb_populate_record(null::public.vat_book_entry, jsonb_build_object(
           'account_id', e.account_id, 'company_id', e.company_id, 'book', 'issued', 'invoice_type', 'F1',
           'number', e.factura, 'issue_date', e.fecha, 'operation_date', e.fecha,
           'counterpart_tax_id', e.cliente_nif, 'counterpart_name', e.cliente_nombre, 'counterpart_country', 'ES',
           'qualification', case when coalesce((t.x ->> 'pct')::numeric, 0) > 0 then 'S1' end,
           'tax_base', coalesce((t.x ->> 'base')::numeric, 0), 'tax_rate', coalesce((t.x ->> 'pct')::numeric, 0),
           'tax_amount', coalesce((t.x ->> 'cuota')::numeric, 0),
           'surcharge_amount', case when t.i = 1 then coalesce(e.recargo, 0) else 0 end,
           'deductible_later', false, 'reverse_charge', false, 'investment_good', false,
           'source_type', 'conta_estimacion_emitida', 'source_id', e.id))).*
    from public.conta_estimacion_emitida e
    cross join lateral jsonb_array_elements(case when jsonb_typeof(e.tramos) = 'array' then e.tramos else '[]'::jsonb end) with ordinality t(x, i)
   where e.account_id = c.account_id and e.company_id = p_company and e.fecha between v_desde and v_hasta
   order by e.id, t.i;

  -- Las recibidas guardadas en los libros, con I.V.A., por el día que llegaron (las de ERP10, por su fecha).
  return query
  select (jsonb_populate_record(null::public.vat_book_entry, jsonb_build_object(
           'account_id', si.account_id, 'company_id', si.company_id,
           'book', case when b.inversion then 'investment' else 'received' end, 'invoice_type', 'F1',
           'number', si.invoice_number, 'issue_date', si.invoice_date, 'received_date', f.dia,
           'counterpart_tax_id', si.issuer_tax_id, 'counterpart_name', si.issuer_name,
           -- IVA1b: la autoliquidada (el proveedor no cobra el I.V.A.): de la UE, intracomunitaria (clave 09: [10]/[11] y
           -- [36]/[37]); de fuera de la UE o de España, inversión del sujeto pasivo ([12]/[13] y [28]/[29]).
           'counterpart_country', case when al.autoliquidada then al.pais else 'ES' end,
           'operation_key', case when al.autoliquidada and al.ue then '09' else '01' end,
           'tax_base', s.signo * coalesce(si.tax_base_total, 0), 'tax_amount', s.signo * si.tax_total,
           'deductible_amount', s.signo * si.tax_total, 'surcharge_amount', s.signo * coalesce(si.surcharge_total, 0),
           'deductible_later', false, 'reverse_charge', al.autoliquidada and not al.ue, 'investment_good', b.inversion,
           'source_type', 'supplier_invoice', 'source_id', si.id))).*
    from public.supplier_invoice si
    cross join lateral (select case when si.doc_kind = 'credit_note' then -1 else 1 end as signo) s
    cross join lateral (select case
             when exists (select 1 from public.conta_estimacion_erp10 x where x.account_id = si.account_id and x.company_id = si.company_id
                                                                          and x.tipo = 'recibida' and x.documento_id = si.id)
             then si.invoice_date
             else coalesce((select (l.llegada_en at time zone 'Europe/Madrid')::date from public.conta_estimacion_llegada l
                             where l.account_id = si.account_id and l.documento_id = si.id), si.invoice_date) end as dia) f
    -- IVA1b: autoliquidada = el total de la factura es la base (menos la retención), sin el I.V.A.: el proveedor no lo
    -- cobra y lo declara quien compra. El país, de las dos letras del NIF del proveedor (sin letras, España).
    cross join lateral (select coalesce(si.tax_total, 0) <> 0
                               and abs(coalesce(si.grand_total, 0) - (coalesce(si.tax_base_total, 0) - coalesce(si.withholding_amount, 0))) < 0.02 as autoliquidada,
                               case when upper(left(si.issuer_tax_id, 2)) ~ '^[A-Z]{2}$' then upper(left(si.issuer_tax_id, 2)) else 'ES' end as pais) al0
    cross join lateral (select al0.autoliquidada, al0.pais,
                               al0.pais in ('AT', 'BE', 'BG', 'CY', 'CZ', 'DE', 'DK', 'EE', 'EL', 'GR', 'FI', 'FR', 'HR', 'HU', 'IE', 'IT', 'LT', 'LU', 'LV',
                                            'MT', 'NL', 'PL', 'PT', 'RO', 'SE', 'SI', 'SK', 'XI') as ue) al
    cross join lateral (select exists (select 1 from public.conta_estimacion_bien bi
                                        where bi.account_id = si.account_id and bi.company_id = si.company_id
                                          and bi.factura_compra = si.invoice_number and bi.fecha_compra = si.invoice_date) as inversion) b
   where si.account_id = c.account_id and si.company_id = p_company
     and si.discarded_at is null and si.status not in ('anulada', 'descartada')
     and coalesce(si.tax_total, 0) <> 0
     and exists (select 1 from public.conta_estimacion_grupo g where g.account_id = si.account_id and g.company_id = si.company_id
                                                                 and g.documento = 'recibida' and g.documento_id = si.id)
     and not exists (select 1 from public.vat_book_entry v where v.account_id = si.account_id and v.source_type = 'supplier_invoice'
                                                            and v.source_id = si.id and v.voided_at is null)
     and f.dia between v_desde and v_hasta
   order by si.id;
end $$;
revoke all on function public.conta_impuesto_303_apuntes(uuid, integer, text) from public, anon;
grant execute on function public.conta_impuesto_303_apuntes(uuid, integer, text) to authenticated;
