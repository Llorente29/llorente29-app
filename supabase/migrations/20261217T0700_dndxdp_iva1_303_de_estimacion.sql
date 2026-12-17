-- supabase/migrations/20261217T0700_dndxdp_iva1_303_de_estimacion.sql
-- cambia: public.conta_impuesto_303_calcular, public.conta_impuesto_303_desde_libro · prueba: supabase/staging/sql/20261217_iva1_303_de_estimacion_prueba.sql
--
-- IVA1 (Autónomos, fase 1; lista de ERP10, fila 26) · El 303 de un autónomo en estimación, con el MISMO 303 de sociedades
-- (Julio, 17/12: «no duplicar»): el mismo borrador (tax_return), sus casillas, su fichero oficial, «Ya lo presenté fuera», la
-- [110] y el calendario. Lo único nuevo es DE DÓNDE salen las facturas: hasta hoy, solo del libro de IVA (vat_book_entry),
-- que se llena al contabilizar; un autónomo no tiene asientos, y su 303 del 4T salía solo con lo facturado en Sumied (sin
-- octubre traído de ERP10 ni ninguna recibida). Ahora, en estimación (company_tax_profile.tax_regime directa_* u objetiva),
-- también de sus libros, con la misma regla que los libros de ingresos y gastos y el 130:
--   · las emitidas traídas de ERP10 (conta_estimacion_emitida), una línea por tramo de I.V.A., por su fecha;
--   · las recibidas GUARDADAS en los libros (conta_estimacion_grupo; una propuesta sin guardar no entra, igual que en el 130),
--     con I.V.A. (sin I.V.A. no tienen casilla), por el día en que llegaron (la primera vez que se guardaron,
--     conta_estimacion_llegada) o, si vinieron de ERP10, por la fecha de su factura; un abono, en negativo; la compra de un
--     bien de inversión de Inmovilizado (misma factura y fecha), en la [30]/[31];
--   · lo que ya está en el libro de IVA (lo facturado en Sumied) no se repite.
-- Las casillas las pone la misma conta_impuesto_303_cajas: un tipo raro, el recargo o un país de fuera, «Sumied todavía no lo
-- sabe declarar», como siempre. Sociedades no cambia: sin estimación, las mismas filas que antes.
-- Y el aviso de recibidas que faltan: en estimación, las recibidas del año sin guardar (de cualquier canal), no «sin asiento».
--
-- AÑADE: public._conta_303_estimacion(uuid), public.conta_impuesto_303_apuntes(uuid, integer, text).
-- CAMBIA en caliente, misma firma (regla 2: sin sobrecarga): conta_impuesto_303_calcular y conta_impuesto_303_desde_libro,
-- por sustitución de texto medido (cada trozo, una vez exacta; si no, para) y con respaldo (_respaldar_funcion) para la
-- vuelta atrás. Cuerpos de partida medidos en producción el 17/12: md5 de pg_get_functiondef af7a64ba… y c76dc895…
-- No toca filas: un 303 ya calculado cambia la próxima vez que alguien pulse «Calcular». Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261217T0700_dndxdp_iva1_303_de_estimacion.down.sql

-- 1 · ¿Lleva libros de estimación? ─────────────────────────────────────────────────────────────────────────────────────
create or replace function public._conta_303_estimacion(p_company uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select tp.tax_regime in ('directa_normal', 'directa_simplificada', 'objetiva')
                     from public.company_tax_profile tp where tp.company_id = p_company), false)
$$;
revoke all on function public._conta_303_estimacion(uuid) from public, anon, authenticated;

-- 2 · Los apuntes del 303 de un periodo ────────────────────────────────────────────────────────────────────────────────
-- Con la forma de una fila del libro de IVA, para que conta_impuesto_303_cajas las lea igual, y en un orden fijo (la
-- pantalla las lee por páginas: «Lo comprobado» del trimestre casa este libro con el 303). Las que no son del libro de IVA
-- van sin id (no hay fila de vat_book_entry a la que apuntar) y dicen de dónde salen en source_type / source_id.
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
           'counterpart_tax_id', si.issuer_tax_id, 'counterpart_name', si.issuer_name, 'counterpart_country', 'ES', 'operation_key', '01',
           'tax_base', s.signo * coalesce(si.tax_base_total, 0), 'tax_amount', s.signo * si.tax_total,
           'deductible_amount', s.signo * si.tax_total, 'surcharge_amount', s.signo * coalesce(si.surcharge_total, 0),
           'deductible_later', false, 'reverse_charge', false, 'investment_good', b.inversion,
           'source_type', 'supplier_invoice', 'source_id', si.id))).*
    from public.supplier_invoice si
    cross join lateral (select case when si.doc_kind = 'credit_note' then -1 else 1 end as signo) s
    cross join lateral (select case
             when exists (select 1 from public.conta_estimacion_erp10 x where x.account_id = si.account_id and x.company_id = si.company_id
                                                                          and x.tipo = 'recibida' and x.documento_id = si.id)
             then si.invoice_date
             else coalesce((select (l.llegada_en at time zone 'Europe/Madrid')::date from public.conta_estimacion_llegada l
                             where l.account_id = si.account_id and l.documento_id = si.id), si.invoice_date) end as dia) f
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

-- 3 · El cálculo y el «de dónde sale» leen esos apuntes ────────────────────────────────────────────────────────────────
-- Cada trozo: el texto exacto medido, una vez (si no, para). Si ya está cambiado (pasa dos veces), nada.
create or replace function pg_temp.iva1_cambiar(p_firma text, p_de text, p_a text) returns void language plpgsql as $$
declare v_def text; v_n int;
begin
  v_def := pg_get_functiondef(to_regprocedure(p_firma));
  if strpos(v_def, p_a) > 0 then return; end if;
  v_n := (length(v_def) - length(replace(v_def, p_de, ''))) / length(p_de);
  if v_n <> 1 then raise exception 'IVA1: % no es la medida (% veces lo que se cambia, y era 1): no se toca.', p_firma, v_n; end if;
  if strpos(v_def, 'IVA1') = 0 then perform public._respaldar_funcion(p_firma, '20261217T0700_dndxdp_iva1_303_de_estimacion'); end if;
  execute replace(v_def, p_de, p_a);
end $$;

-- 3a · El cálculo: las líneas, de los apuntes (con su origen y, la recibida, su factura).
select pg_temp.iva1_cambiar('public.conta_impuesto_303_calcular(uuid,integer,text)',
  'e text := ''FM999G999G990D00'';',
  'e text := ''FM999G999G990D00'';
  v_est boolean := public._conta_303_estimacion(p_company);   -- IVA1: con libros de estimación, también de ellos');

select pg_temp.iva1_cambiar('public.conta_impuesto_303_calcular(uuid,integer,text)',
  '  insert into public.tax_return_line (tax_return_id, account_id, company_id, vat_book_entry_id, journal_line_id, boxes, frozen)
  select r.id, v.account_id, v.company_id, v.id, v.line_id, x.cajas,',
  '  insert into public.tax_return_line (tax_return_id, account_id, company_id, vat_book_entry_id, journal_line_id, supplier_invoice_id, boxes, frozen)
  select r.id, v.account_id, v.company_id, v.id, v.line_id, case when v.id is null and v.source_type = ''supplier_invoice'' then v.source_id end, x.cajas,');

select pg_temp.iva1_cambiar('public.conta_impuesto_303_calcular(uuid,integer,text)',
  '                            ''deducida_porque'', v.deduction_reason)
    from public.vat_book_entry v
    cross join lateral public.conta_impuesto_303_cajas(v) x
   where v.account_id = c.account_id and v.company_id = p_company and v.voided_at is null
     -- 0290: una recibida con «deducida en» va en ESE periodo, no en el de su fecha.
     and case when v.book in (''received'', ''investment'') and v.deduction_period is not null
              then v.deduction_year = p_year and v.deduction_period = p_period
              else case when v.book in (''received'', ''investment'') then coalesce(v.received_date, v.issue_date) else coalesce(v.operation_date, v.issue_date) end
                   between v_desde and v_hasta end;',
  '                            ''deducida_porque'', v.deduction_reason,
                            -- IVA1: de dónde sale (libro de IVA o, en estimación, sus libros).
                            ''origen'', case when v.id is not null then ''libro de IVA'' when v.source_type = ''supplier_invoice'' then ''recibida de los libros''
                                           else ''emitida traída de ERP10'' end)
    -- IVA1: los apuntes del periodo (el libro de IVA y, en estimación, sus libros), con la misma regla de fechas.
    from public.conta_impuesto_303_apuntes(p_company, p_year, p_period) v
    cross join lateral public.conta_impuesto_303_cajas(v) x;');

-- 3b · El aviso de recibidas que faltan: en estimación, las que están sin guardar en los libros.
select pg_temp.iva1_cambiar('public.conta_impuesto_303_calcular(uuid,integer,text)',
  '   where si.account_id = c.account_id and si.company_id = p_company and si.arrival_channel = ''correo''
     and si.status not in (''anulada'', ''descartada'') and si.journal_entry_id is null and si.invoice_date <= v_hasta;',
  '   where si.account_id = c.account_id and si.company_id = p_company
     and si.status not in (''anulada'', ''descartada'') and si.invoice_date <= v_hasta
     -- IVA1: en estimación no hay asientos: falta la que no está guardada en los libros (llegue por donde llegue), del año.
     and case when v_est then si.discarded_at is null and coalesce(si.tax_total, 0) <> 0 and si.invoice_date >= make_date(p_year, 1, 1)
                              and not exists (select 1 from public.conta_estimacion_grupo g where g.account_id = si.account_id
                                                 and g.company_id = si.company_id and g.documento = ''recibida'' and g.documento_id = si.id)
              else si.arrival_channel = ''correo'' and si.journal_entry_id is null end;');

select pg_temp.iva1_cambiar('public.conta_impuesto_303_calcular(uuid,integer,text)',
  '               when v_n = 1 then ''1 factura que llegó por correo está sin apuntar: no entra en este 303 hasta que se valide.''
               else v_n || '' facturas que llegaron por correo están sin apuntar: no entran en este 303 hasta que se validen.'' end,',
  '               when v_est and v_n = 1 then ''1 factura recibida con I.V.A. está sin guardar en los libros: no entra en este 303 hasta que se guarde.''
               when v_est then v_n || '' facturas recibidas con I.V.A. están sin guardar en los libros: no entran en este 303 hasta que se guarden.''
               when v_n = 1 then ''1 factura que llegó por correo está sin apuntar: no entra en este 303 hasta que se valide.''
               else v_n || '' facturas que llegaron por correo están sin apuntar: no entran en este 303 hasta que se validen.'' end,');

-- 3c · «De dónde sale» (las casillas sin escribir nada): los mismos apuntes.
select pg_temp.iva1_cambiar('public.conta_impuesto_303_desde_libro(uuid,integer,text)',
  '      from public.vat_book_entry v
      cross join lateral public.conta_impuesto_303_cajas(v) x
     where v.account_id = c.account_id and v.company_id = p_company and v.voided_at is null
       and case when v.book in (''received'', ''investment'') and v.deduction_period is not null
                then v.deduction_year = p_year and v.deduction_period = p_period
                else case when v.book in (''received'', ''investment'') then coalesce(v.received_date, v.issue_date) else coalesce(v.operation_date, v.issue_date) end
                     between v_desde and v_hasta end',
  '      -- IVA1: el libro de IVA y, en estimación, sus libros (conta_impuesto_303_apuntes).
      from public.conta_impuesto_303_apuntes(p_company, p_year, p_period) v
      cross join lateral public.conta_impuesto_303_cajas(v) x');
