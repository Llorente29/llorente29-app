-- supabase/migrations/20261223T1130_z4r10c_347_sin_los_suplidos.sql
-- cambia: public.conta_libro_apuntes_347 · prueba: supabase/staging/sql/20261223_z4r10c_347_lo_traido_prueba.sql
--
-- EL 347 NO CUENTA LOS SUPLIDOS. La 1000 empezó a contar las emitidas contabilizadas que no están en el libro, por la base de su ficha. En QBO,
-- 2026, son 4, y las 4 solo llevan suplidos: 324,87 € de un cliente que ERP10 no cuenta (comprobado con la huella de los declarados).
-- Desde aquí, una emitida fuera del libro cuenta solo si su asiento tiene una venta (grupo 7). Lo demás de la función, igual que en la 1000.
-- No cambia ni un dato. Con su respaldo. Vuelta atrás: supabase/vuelta-atras/20261223T1130_z4r10c_347_sin_los_suplidos.down.sql

select public._respaldar_funcion('public.conta_libro_apuntes_347(uuid,integer)', '20261223T1130_z4r10c_347_sin_los_suplidos');
create or replace function public.conta_libro_apuntes_347(p_company uuid, p_year integer)
returns setof public.vat_book_entry
language plpgsql stable security definer set search_path = public as $$
declare v_acc uuid;
begin
  select account_id into v_acc from public.company where id = p_company;
  if v_acc is null then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if auth.uid() is not null and not public.conta_impuesto_puede_gestionar(p_company) then
    raise exception 'Solo un administrador o un encargado de la empresa, o su asesoría con su consentimiento, mira sus impuestos.' using errcode = '42501';
  end if;

  -- UNA SOCIEDAD ---------------------------------------------------------------------------------------------------------------------------
  if not public._conta_303_estimacion(p_company) then
    return query
    with v as materialized (
      select x as fila, x.id, x.book, x.entry_id, x.source_type, x.tax_base, x.tax_amount, x.surcharge_amount,
             x.source_type = 'migrated' and x.entry_id is not null and nullif(btrim(coalesce(x.counterpart_tax_id, '')), '') is null as sin_nif
        from public.conta_libro_apuntes_anio(p_company, p_year) x
    ), m as materialized (            -- los asientos traídos de ERP10 cuyo apunte está en el libro sin N.I.F.
      select distinct v.entry_id, v.book <> 'issued' as recibida from v where v.sin_nif
    ), f as materialized (            -- su factura. Con dos vivas en un asiento no se sabe de quién es: se queda en «sin_nif», a la vista.
      select z.*, count(*) over (partition by z.entry_id, z.recibida) = 1 as unica from (
          select m.entry_id, m.recibida, 'customer_invoice'::text as tipo, ci.id, ci.party_id, ci.customer->>'nombre' as nombre, ci.customer->>'nif' as nif,
                 cf.country_code as pais, ci.base, coalesce(ci.tax, 0) + coalesce(ci.surcharge_amount, 0) as cuota, ci.withholding_amount as ret
            from m join public.customer_invoice ci on ci.entry_id = m.entry_id and ci.account_id = v_acc and ci.status = 'emitida'
            left join public.customer_fiscal cf on cf.party_id = ci.party_id and cf.account_id = ci.account_id
           where not m.recibida
          union all
          select m.entry_id, m.recibida, 'supplier_invoice', si.id, null::uuid, coalesce(si.issuer_name, s.legal_name, s.name),
                 coalesce(nullif(btrim(si.issuer_tax_id), ''), s.tax_id), s.country_code,
                 g.signo * si.tax_base_total, g.signo * (coalesce(si.tax_total, 0) + coalesce(si.surcharge_total, 0)), si.withholding_amount
            from m join public.supplier_invoice si on si.journal_entry_id = m.entry_id and si.account_id = v_acc and si.discarded_at is null
                                                  and si.status not in ('anulada', 'descartada')
            left join public.supplier s on s.id = si.supplier_id and s.account_id = si.account_id
            cross join lateral (select case when si.doc_kind = 'credit_note' and si.grand_total > 0 then -1 else 1 end as signo) g
           where m.recibida) z
    ), a as materialized (            -- lo que dice el asiento: la autoliquidada (recibida con 477) y la retención
      select m.entry_id, m.recibida, m.recibida and coalesce(bool_or(c.code like '477%'), false) as autoliquidada,
             sum(abs(jl.credit - jl.debit)) filter (where c.code like case when m.recibida then '4751%' else '473%' end) as ret
        from m join public.journal_line jl on jl.entry_id = m.entry_id join public.company_account c on c.id = jl.company_account_id
       group by m.entry_id, m.recibida
    ), l as materialized (            -- lo que hay en el libro de ese asiento, y su primer apunte
      select m.entry_id, m.recibida, min(o.id::text)::uuid as primero, sum(o.tax_base) as base, sum(coalesce(o.tax_amount, 0) + coalesce(o.surcharge_amount, 0)) as cuota
        from m join public.vat_book_entry o on o.entry_id = m.entry_id and o.voided_at is null
                                           and (case when m.recibida then o.book in ('received', 'investment') else o.book = 'issued' end)
       group by m.entry_id, m.recibida
    ), t as materialized (
      select f.entry_id, f.recibida, f.unica, f.tipo, f.id, f.party_id, f.nombre, n.nif, n.pais, a.autoliquidada, coalesce(nullif(f.ret, 0), a.ret) as retencion, l.primero,
             -- Lo que la factura lleva sin I.V.A. y no está en el libro (una mixta): se suma una sola vez, en su primer apunte.
             coalesce(f.base - l.base, 0) + case when a.autoliquidada then 0 else f.cuota - l.cuota end as resto
        from f join a using (entry_id, recibida) join l using (entry_id, recibida)
        cross join lateral public._conta_347_nif(f.nif, f.pais) n
    )
    select w.*
      from v left join t on t.unica and v.sin_nif and t.entry_id = v.entry_id and t.recibida = (v.book <> 'issued')
      cross join lateral public._conta_347_nif((v.fila).counterpart_tax_id, null) n
      -- En el «from», una vez por apunte: «(…).*» en el select la haría una vez por columna.
      cross join lateral jsonb_populate_record(v.fila, jsonb_build_object(
             'counterpart_country', coalesce(t.pais, (v.fila).counterpart_country),
             -- El mismo N.I.F. con y sin guiones es un solo tercero.
             'counterpart_tax_id', coalesce(t.nif, n.nif), 'counterpart_name', coalesce(t.nombre, (v.fila).counterpart_name),
             'party_id', coalesce((v.fila).party_id, t.party_id),
             -- La factura en vez del apunte: así valen sus marcas («fuera del 347») y su contrato de local.
             'source_type', coalesce(t.tipo, v.source_type), 'source_id', coalesce(t.id, (v.fila).source_id),
             'reverse_charge', (v.fila).reverse_charge or coalesce(t.autoliquidada, false),
             'total', case when t.id is not null
                           then coalesce(v.tax_base, 0) + case when t.autoliquidada then 0 else coalesce(v.tax_amount, 0) + coalesce(v.surcharge_amount, 0) end
                                + case when t.primero = v.id then t.resto else 0 end
                           else coalesce((v.fila).total, case when (v.fila).reverse_charge or (v.fila).operation_key = '09' then v.tax_base
                                                              else coalesce(v.tax_base, 0) + coalesce(v.tax_amount, 0) + coalesce(v.surcharge_amount, 0) end) end,
             'withholding_amount', coalesce(nullif((v.fila).withholding_amount, 0),
                                            case when v.source_type = 'supplier_invoice'
                                                 then (select si.withholding_amount from public.supplier_invoice si where si.id = (v.fila).source_id and si.account_id = v_acc) end,
                                            t.retencion, 0))) w;

    -- Las recibidas contabilizadas que no están en el libro de I.V.A. (exentas o sin I.V.A.: el 303 no las lleva, el 347 sí).
    return query
    select (jsonb_populate_record(null::public.vat_book_entry, jsonb_build_object(
             'account_id', si.account_id, 'company_id', si.company_id, 'entry_id', j.id, 'book', 'received', 'invoice_type', 'F1',
             'number', si.invoice_number, 'issue_date', si.invoice_date, 'received_date', j.entry_date,
             'counterpart_tax_id', n.nif, 'counterpart_name', coalesce(si.issuer_name, s.legal_name, s.name), 'counterpart_country', n.pais,
             'operation_key', '01', 'tax_base', i.base, 'tax_amount', i.cuota, 'total', i.base + i.cuota,
             'withholding_amount', coalesce(nullif(si.withholding_amount, 0), a.ret, 0),
             'deductible_later', false, 'reverse_charge', a.autoliquidada, 'investment_good', false,
             'source_type', 'supplier_invoice', 'source_id', si.id))).*
      from public.supplier_invoice si
      join public.journal_entry j on j.id = si.journal_entry_id and j.status = 'validado' and j.voided_at is null
      left join public.supplier s on s.id = si.supplier_id and s.account_id = si.account_id
      cross join lateral public._conta_347_nif(coalesce(nullif(btrim(si.issuer_tax_id), ''), s.tax_id), s.country_code) n
      cross join lateral (select case when si.doc_kind = 'credit_note' and si.grand_total > 0 then -1 else 1 end as signo,
                                 coalesce(si.tax_total, 0) + coalesce(si.surcharge_total, 0) as cuota) g
      cross join lateral (select coalesce(bool_or(c.code like '477%'), false) as autoliquidada, sum(abs(jl.credit - jl.debit)) filter (where c.code like '4751%') as ret
                            from public.journal_line jl join public.company_account c on c.id = jl.company_account_id where jl.entry_id = j.id) a
      cross join lateral (select g.signo * coalesce(si.tax_base_total, si.grand_total - g.cuota, 0) as base, case when a.autoliquidada then 0 else g.signo * g.cuota end as cuota) i
     where si.account_id = v_acc and si.company_id = p_company and si.discarded_at is null and si.status not in ('anulada', 'descartada')
       and extract(year from j.entry_date) = p_year
       and not exists (select 1 from public.vat_book_entry v where v.entry_id = j.id and v.voided_at is null and v.book in ('issued', 'received', 'investment'))
       and not exists (select 1 from public.vat_book_entry v where v.account_id = si.account_id and v.source_type = 'supplier_invoice'
                                                              and v.source_id = si.id and v.voided_at is null and v.book in ('issued', 'received', 'investment'))
     order by si.id;

    -- Y las emitidas contabilizadas que no están en el libro, por su base (la que dio ERP10). Solo con una venta en su asiento (grupo 7): la que
    -- solo lleva suplidos no es una operación, aunque su ficha traiga base, y ERP10 no la cuenta.
    return query
    select (jsonb_populate_record(null::public.vat_book_entry, jsonb_build_object(
             'account_id', ci.account_id, 'company_id', ci.company_id, 'entry_id', j.id, 'book', 'issued', 'invoice_type', 'F1',
             'number', ci.number_text, 'issue_date', ci.issue_date, 'operation_date', ci.operation_date, 'party_id', ci.party_id,
             'counterpart_tax_id', n.nif, 'counterpart_name', ci.customer->>'nombre', 'counterpart_country', n.pais,
             'operation_key', '01', 'tax_base', ci.base, 'tax_amount', i.cuota, 'total', ci.base + i.cuota,
             'withholding_amount', coalesce(nullif(ci.withholding_amount, 0), a.ret, 0),
             'deductible_later', false, 'reverse_charge', false, 'investment_good', false,
             'source_type', 'customer_invoice', 'source_id', ci.id))).*
      from public.customer_invoice ci
      join public.journal_entry j on j.id = ci.entry_id and j.status = 'validado' and j.voided_at is null
      left join public.customer_fiscal cf on cf.party_id = ci.party_id and cf.account_id = ci.account_id
      cross join lateral public._conta_347_nif(ci.customer->>'nif', cf.country_code) n
      cross join lateral (select coalesce(ci.tax, 0) + coalesce(ci.surcharge_amount, 0) as cuota) i
      cross join lateral (select sum(abs(jl.credit - jl.debit)) as ret from public.journal_line jl join public.company_account c on c.id = jl.company_account_id
                           where jl.entry_id = j.id and c.code like '473%') a
     where ci.account_id = v_acc and ci.company_id = p_company and ci.status = 'emitida' and coalesce(ci.base, 0) <> 0
       and exists (select 1 from public.journal_line jl join public.company_account c on c.id = jl.company_account_id where jl.entry_id = j.id and c.code like '7%')
       and extract(year from coalesce(ci.operation_date, ci.issue_date)) = p_year
       and not exists (select 1 from public.vat_book_entry v where v.entry_id = j.id and v.voided_at is null and v.book in ('issued', 'received', 'investment'))
       and not exists (select 1 from public.vat_book_entry v where v.account_id = ci.account_id and v.source_type = 'customer_invoice'
                                                              and v.source_id = ci.id and v.voided_at is null and v.book in ('issued', 'received', 'investment'))
     order by ci.id;
    return;
  end if;

  -- ESTIMACIÓN, como estaba ----------------------------------------------------------------------------------------------------------------
  -- Los apuntes del año del 303, con el total (base + cuota + recargo; una autoliquidada, solo la base: el proveedor no cobra I.V.A.)
  -- y la retención del documento (la de la emitida de ERP10, la de la recibida) rellenos donde estimación los deja a NULL.
  return query
  select (jsonb_populate_record(v, jsonb_build_object(
           -- Las emitidas de ERP10 traen el país siempre «ES»: el de verdad, de las dos letras del NIF (un cliente de la UE va al 349, no al 347).
           'counterpart_country', case when v.source_type = 'conta_estimacion_emitida' and upper(left(v.counterpart_tax_id, 2)) ~ '^[A-Z]{2}$'
                                       then upper(left(v.counterpart_tax_id, 2)) else v.counterpart_country end,
           'total', coalesce(v.total, case when v.reverse_charge or v.operation_key = '09' then v.tax_base
                                           else coalesce(v.tax_base, 0) + coalesce(v.tax_amount, 0) + coalesce(v.surcharge_amount, 0) end),
           'withholding_amount', coalesce(nullif(v.withholding_amount, 0), r.retencion, 0)))).*
    from public.conta_libro_apuntes_anio(p_company, p_year) v
    left join lateral (
      select case when v.source_type = 'conta_estimacion_emitida'
                  then (select e.retencion from public.conta_estimacion_emitida e where e.id = v.source_id and e.account_id = v_acc)
                  when v.source_type = 'supplier_invoice'
                  then (select si.withholding_amount from public.supplier_invoice si where si.id = v.source_id and si.account_id = v_acc)
             end as retencion) r on true;

  if not public._conta_303_estimacion(p_company) then return; end if;

  -- Las recibidas guardadas de estimación SIN I.V.A. (exentas: el 303 las deja fuera, el 347 las cuenta). Mismo día que el 303.
  return query
  select (jsonb_populate_record(null::public.vat_book_entry, jsonb_build_object(
           'account_id', si.account_id, 'company_id', si.company_id, 'book', 'received', 'invoice_type', 'F1',
           'number', si.invoice_number, 'issue_date', si.invoice_date, 'received_date', f.dia,
           'counterpart_tax_id', si.issuer_tax_id, 'counterpart_name', si.issuer_name,
           'counterpart_country', case when upper(left(si.issuer_tax_id, 2)) ~ '^[A-Z]{2}$' then upper(left(si.issuer_tax_id, 2)) else 'ES' end,
           'operation_key', '01',
           'tax_base', s.signo * coalesce(si.tax_base_total, si.grand_total, 0), 'tax_amount', 0,
           'total', s.signo * coalesce(si.tax_base_total, si.grand_total, 0),
           'withholding_amount', s.signo * coalesce(si.withholding_amount, 0),
           'deductible_later', false, 'reverse_charge', false, 'investment_good', false,
           'source_type', 'supplier_invoice', 'source_id', si.id))).*
    from public.supplier_invoice si
    cross join lateral (select case when si.doc_kind = 'credit_note' then -1 else 1 end as signo) s
    cross join lateral (select case
             when exists (select 1 from public.conta_estimacion_erp10 x where x.account_id = si.account_id and x.company_id = si.company_id
                                                                          and x.tipo = 'recibida' and x.documento_id = si.id)
             then si.invoice_date
             else coalesce((select (l.llegada_en at time zone 'Europe/Madrid')::date from public.conta_estimacion_llegada l
                             where l.account_id = si.account_id and l.documento_id = si.id), si.invoice_date) end as dia) f
   where si.account_id = v_acc and si.company_id = p_company
     and si.discarded_at is null and si.status not in ('anulada', 'descartada')
     and coalesce(si.tax_total, 0) = 0
     and exists (select 1 from public.conta_estimacion_grupo g where g.account_id = si.account_id and g.company_id = si.company_id
                                                                 and g.documento = 'recibida' and g.documento_id = si.id)
     and not exists (select 1 from public.vat_book_entry v where v.account_id = si.account_id and v.source_type = 'supplier_invoice'
                                                            and v.source_id = si.id and v.voided_at is null)
     and extract(year from f.dia) = p_year
   order by si.id;
end $$;
revoke all on function public.conta_libro_apuntes_347(uuid, integer) from public, anon;
grant execute on function public.conta_libro_apuntes_347(uuid, integer) to authenticated;
comment on function public.conta_libro_apuntes_347(uuid, integer) is
  'ANU1c · Los apuntes del año para el 347: los del 303 (conta_libro_apuntes_anio) con total y retención rellenos; lo traído de ERP10 en una sociedad, con el N.I.F. de la factura de su asiento; y las facturas contabilizadas que no están en el libro.';
