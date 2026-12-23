-- supabase/migrations/20261223T1000_z4r10c_347_lo_traido_con_su_nif.sql
-- cambia: public.conta_libro_apuntes_347 · prueba: supabase/staging/sql/20261223_z4r10c_347_lo_traido_prueba.sql
-- cambia: public.conta_impuesto_347_calcular · prueba: supabase/staging/sql/20261223_z4r10c_347_lo_traido_prueba.sql
--
-- EL 347 DE UNA SOCIEDAD CUENTA LO TRAÍDO DE ERP10. Los apuntes del libro de I.V.A. que se trajeron de ERP10 («migrated») no llevan N.I.F., y el
-- 347 los saltaba todos («sin_nif»). Medido el 22/12 en QBO, 2026: 3.286 de 3.710 apuntes fuera y CERO declarados.
-- Cada uno de esos apuntes tiene su asiento, y cada asiento, una factura (la que dio ERP10): de ahí salen el N.I.F., el nombre y el país.
-- No cambia ni un dato: ni libro, ni asientos, ni facturas, ni 303, ni 390. Solo lo que lee el 347:
--   1 · _conta_347_nif_limpio y _conta_347_nif · AÑADE. El N.I.F. limpio y el país: un N.I.F.-I.V.A. de la UE dice su país; si no, el de la ficha.
--   2 · conta_libro_apuntes_347 · CAMBIA, con su respaldo y la misma firma. En una sociedad:
--       · lo traído sin N.I.F. toma el de su factura, y también sus marcas («fuera del 347») y su contrato de local. Con dos facturas vivas en un
--         asiento (hoy, ninguno) no se adivina: se queda en «sin_nif»;
--       · el mismo N.I.F., con y sin guiones, es un solo tercero;
--       · la retención, de su asiento (4751 en una recibida, 473 en una emitida): la ficha no siempre la trae;
--       · una autoliquidada (recibida con 477), solo la base; una mixta, entera (lo que va sin I.V.A. no está en el libro);
--       · y las facturas contabilizadas que no están en el libro (exentas), en el 347 cuentan. En estimación ya contaban.
--     Estimación da lo mismo que antes: su lectura no se toca.
--   3 · conta_impuesto_347_calcular · CAMBIA, con su respaldo: casa la ficha del tercero por el N.I.F. limpio y lee el libro dos veces en vez de tres.
-- Los suplidos no cuentan: ni están en el libro ni en la base de la factura.
-- Nada en el camino del pedido. Vuelta atrás: supabase/vuelta-atras/20261223T1000_z4r10c_347_lo_traido_con_su_nif.down.sql

create or replace function public._conta_347_nif_limpio(p_nif text)
returns text language sql immutable as $$
  -- «ES» delante de un N.I.F. español no es parte de él. Sin «set search_path»: así el planificador la mete en la consulta (solo usa pg_catalog).
  select nullif(regexp_replace(regexp_replace(upper(p_nif), '[^0-9A-Z]', '', 'g'), '^ES([0-9A-Z]{9})$', '\1'), '')
$$;
comment on function public._conta_347_nif_limpio(text) is '347 · Un N.I.F. sin espacios, guiones ni el «ES» de delante. NULL si no queda nada.';
revoke all on function public._conta_347_nif_limpio(text) from public, anon, authenticated;

create or replace function public._conta_347_nif(p_nif text, p_pais_ficha text)
returns table (nif text, pais text)
language sql immutable rows 1 set search_path = public as $$
  -- Solo cuentan como país las letras de un N.I.F.-I.V.A. de la UE (y «EU», ventanilla única): un N.I.F. mal escrito que empiece por dos letras
  -- se queda como español, para que salga en «N.I.F. que no vale» y no se calle.
  select x.n,
         case when x.n ~ '^(AT|BE|BG|CY|CZ|DE|DK|EE|EL|EU|FI|FR|GR|HR|HU|IE|IT|LT|LU|LV|MT|NL|PL|PT|RO|SE|SI|SK|XI)[0-9A-Z]{6,}$' then left(x.n, 2)
              else coalesce(nullif(upper(btrim(p_pais_ficha)), ''), 'ES') end
    from (select public._conta_347_nif_limpio(p_nif) as n) x
$$;
comment on function public._conta_347_nif(text, text) is '347 · El N.I.F. limpio y el país de un tercero: las letras de un N.I.F.-I.V.A. de la UE o, si no, el de su ficha (ES si no lo dice).';
revoke all on function public._conta_347_nif(text, text) from public, anon, authenticated;

select public._respaldar_funcion('public.conta_libro_apuntes_347(uuid,integer)', '20261223T1000_z4r10c_347_lo_traido_con_su_nif');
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

    -- Y las emitidas contabilizadas que no están en el libro, por su base (la que dio ERP10).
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

select public._respaldar_funcion('public.conta_impuesto_347_calcular(uuid,integer)', '20261223T1000_z4r10c_347_lo_traido_con_su_nif');
create or replace function public.conta_impuesto_347_calcular(p_company uuid, p_year integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  c public.company; o public.tax_obligation; r public.tax_return; v_plazo record; v_quien text := public.conta_impuesto_quien();
  v_347 jsonb; v_lineas jsonb; v_n int; v_total numeric; v_box jsonb; v_det jsonb; v_ret jsonb; v_ret_n int; v_ret_total numeric; v_dif int; v_libro numeric; v_fuera_total numeric; v_bajo numeric;
  e text := 'FM999G999G990D00';
begin
  select * into c from public.company where id = p_company;
  if c.id is null then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if auth.uid() is not null and not public.conta_impuesto_puede_gestionar(p_company) then
    raise exception 'Solo un administrador o un encargado de la empresa, o su asesoría con su consentimiento, calcula sus impuestos.' using errcode = '42501';
  end if;
  if p_year is null or p_year < 2000 or p_year > extract(year from now())::int + 1 then
    raise exception 'El ejercicio «%» no es un año que se pueda mirar.', p_year using errcode = '22023';
  end if;
  select * into o from public.tax_obligation where company_id = p_company and form_code = '347' and valid_to is null and active;
  if o.id is null then raise exception 'Esta empresa no presenta el 347 (no está en sus modelos).' using errcode = 'P0002'; end if;

  select * into r from public.tax_return where company_id = p_company and form_code = '347' and fiscal_year = p_year and period = '0A' and sequence = 1 for update;
  if r.id is not null and r.status not in ('pending', 'draft', 'reviewed') then
    raise exception 'El 347 de % ya está «%»: no se recalcula.', p_year, public.conta_impuesto_estado_texto(r.status) using errcode = '22023';
  end if;
  if r.id is null then
    select * into v_plazo from public.conta_impuesto_plazo_si_hay('347', o.cadence, p_year, '0A');
    insert into public.tax_return (account_id, company_id, obligation_id, form_code, fiscal_year, cadence, period, due_date,
                                   due_date_direct_debit, due_provisional, alert_on, status)
    values (c.account_id, p_company, o.id, '347', p_year, o.cadence, '0A',
            coalesce(v_plazo.presentacion, (make_date(p_year + 1, 3, 1) - 1)), null,
            coalesce(v_plazo.provisional, 'sin festivos cargados: último día de febrero'), coalesce(v_plazo.presentacion, (make_date(p_year + 1, 3, 1) - 1)), 'draft')
    returning * into r;
  elsif r.status <> 'draft' then
    update public.tax_return set status = 'draft' where id = r.id returning * into r;
  end if;

  v_347 := public.conta_347_desde_los_libros(p_company, p_year);

  -- Un declarado por tercero y clave, con su ficha (provincia por el código postal español) y lo suyo (arrendamiento, metálico).
  select coalesce(jsonb_agg(jsonb_build_object(
           'origen', 'libros', 'clave', t->>'clave', 'nif', t->>'nif', 'nombre', coalesce(f.nombre, t->>'nombre'), 'provincia', f.provincia,
           'nif_valido', public._verifactu_nif_es_valido(t->>'nif'),
           'importe', (t->>'total')::numeric, 'facturas', (t->>'facturas')::int,
           't1', (t->>'t1')::numeric, 't2', (t->>'t2')::numeric, 't3', (t->>'t3')::numeric, 't4', (t->>'t4')::numeric,
           'arrendamientos', coalesce((select jsonb_agg(a) from jsonb_array_elements(v_347->'arrendamientos') a where public._conta_347_nif_limpio(a->>'nif') = public._conta_347_nif_limpio(t->>'nif') and t->>'clave' = 'A'), '[]'),
           'metalico', (select (m->>'total')::numeric from jsonb_array_elements(v_347->'metalico') m where public._conta_347_nif_limpio(m->>'nif') = public._conta_347_nif_limpio(t->>'nif') and t->>'clave' = 'B' limit 1))
         order by t->>'clave', (t->>'total')::numeric desc, t->>'nif'), '[]')
    into v_lineas
    from jsonb_array_elements(v_347->'terceros') t
    left join lateral (
      select coalesce(nullif(s.legal_name, ''), nullif(s.name, ''), nullif(p.name, ''), t->>'nombre') as nombre,
             case when coalesce(nullif(upper(coalesce(s.country_code, cf.country_code)), ''), 'ES') = 'ES'
                   and regexp_replace(coalesce(s.fiscal_postal_code, cf.fiscal_postal_code, ''), '\D', '', 'g') ~ '^(0[1-9]|[1-4][0-9]|5[0-2])\d{3}$'
                  then left(regexp_replace(coalesce(s.fiscal_postal_code, cf.fiscal_postal_code), '\D', '', 'g'), 2) end as provincia
        from (select 1) x
        left join lateral (select s1.* from public.supplier s1 where t->>'clave' = 'A' and s1.account_id = c.account_id and public._conta_347_nif_limpio(s1.tax_id) = public._conta_347_nif_limpio(t->>'nif')
                            order by s1.is_active desc, s1.created_at limit 1) s on true
        left join lateral (select p1.* from public.party p1 where t->>'clave' = 'B' and p1.account_id = c.account_id and public._conta_347_nif_limpio(p1.tax_id) = public._conta_347_nif_limpio(t->>'nif')
                            order by p1.created_at limit 1) p on true
        left join public.customer_fiscal cf on cf.party_id = p.id and cf.account_id = c.account_id) f on true;

  delete from public.tax_return_line where tax_return_id = r.id;
  insert into public.tax_return_line (tax_return_id, account_id, company_id, boxes, frozen)
  select r.id, c.account_id, p_company, array['01', '02'], l from jsonb_array_elements(v_lineas) l;

  select count(*), coalesce(sum((l->>'importe')::numeric), 0) into v_n, v_total from jsonb_array_elements(v_lineas) l;
  delete from public.tax_return_box where tax_return_id = r.id and origin = 'calculated';
  insert into public.tax_return_box (tax_return_id, account_id, company_id, box, value, source)
  values (r.id, c.account_id, p_company, '01', v_n, jsonb_build_object('de', 'los terceros con más de 3.005,06 € en el año, por clave')),
         (r.id, c.account_id, p_company, '02', round(v_total, 2), jsonb_build_object('de', 'la suma de lo declarado, con I.V.A.'))
  on conflict (tax_return_id, box) do nothing;

  update public.tax_return set result_kind = case when v_n = 0 then 'no_activity' else 'zero' end, amount = 0,
         calculated_at = now(), updated_at = now() where id = r.id;

  -- ── Lo comprobado (se rehace entero) ──
  delete from public.tax_return_check where tax_return_id = r.id;

  -- a) NIF que no vale.
  select coalesce(jsonb_agg(l), '[]'), count(*) into v_det, v_n from jsonb_array_elements(v_lineas) l where not coalesce((l->>'nif_valido')::boolean, false);
  insert into public.tax_return_check (tax_return_id, account_id, company_id, check_key, result, title, detail)
  values (r.id, c.account_id, p_company, 'payees_347_nif', case when v_n > 0 then 'error' else 'ok' end,
          case when v_n = 0 then 'Cada declarado tiene un NIF que vale.'
               when v_n = 1 then '1 declarado con un NIF que no vale: ' || coalesce((select l->>'nombre' from jsonb_array_elements(v_det) l limit 1), 'uno sin ficha') || '. Corrígelo en su ficha.'
               else v_n || ' declarados con un NIF que no vale. Corrígelo en su ficha.' end,
          jsonb_build_object('terceros', v_det));

  -- b) Declarado sin provincia (el registro la pide).
  select coalesce(jsonb_agg(l), '[]'), count(*) into v_det, v_n from jsonb_array_elements(v_lineas) l where coalesce(l->>'provincia', '') = '';
  insert into public.tax_return_check (tax_return_id, account_id, company_id, check_key, result, title, detail)
  values (r.id, c.account_id, p_company, 'payees_347_province', case when v_n > 0 then 'error' else 'ok' end,
          case when v_n = 0 then 'Cada declarado tiene su provincia.'
               when v_n = 1 then '1 declarado sin provincia (sin código postal español en su ficha): ' || coalesce((select l->>'nombre' from jsonb_array_elements(v_det) l limit 1), 'uno sin ficha') || '.'
               else v_n || ' declarados sin provincia (sin código postal español en su ficha).' end,
          jsonb_build_object('terceros', v_det));

  -- c) Lo que queda fuera por llevar retención (informativo: no es un fallo, es la regla del art. 33.2.i).
  v_ret := v_347->'retenidos';
  select count(*), coalesce(sum((x->>'total')::numeric), 0) into v_ret_n, v_ret_total from jsonb_array_elements(v_ret) x;
  insert into public.tax_return_check (tax_return_id, account_id, company_id, check_key, result, title, detail)
  values (r.id, c.account_id, p_company, 'excluded_347', 'ok',
          case when v_ret_n = 0 then 'Ningún tercero queda fuera por llevar retención.'
               else 'Fuera por retención (van al 190/180, no al 347): ' || v_ret_n || case when v_ret_n = 1 then ' tercero, ' else ' terceros, ' end ||
                    translate(to_char(v_ret_total, e), ',.', '.,') || ' €.' end,
          jsonb_build_object('retenidos', v_ret, 'fuera', v_347->'fuera'));

  -- d) Metálico de un cliente que no sale declarado por importe: se avisa.
  select coalesce(jsonb_agg(m), '[]'), count(*) into v_det, v_n from jsonb_array_elements(v_347->'metalico') m
   where not exists (select 1 from jsonb_array_elements(v_lineas) l where l->>'clave' = 'B' and public._conta_347_nif_limpio(l->>'nif') = public._conta_347_nif_limpio(m->>'nif'));
  insert into public.tax_return_check (tax_return_id, account_id, company_id, check_key, result, title, detail)
  values (r.id, c.account_id, p_company, 'third_parties_347', case when v_n > 0 then 'warning' else 'ok' end,
          case when v_n = 0 then 'Todo el metálico de más de 6.000 € es de un cliente declarado.'
               else v_n || ' cliente(s) con más de 6.000 € cobrados en metálico que no están en la lista de declarados: míralos antes de presentar.' end,
          jsonb_build_object('metalico', v_det));

  -- e) Lo declarado + lo que queda bajo el umbral + lo que queda fuera = el total del libro del año; y los trimestres suman el año.
  select count(*) into v_dif from jsonb_array_elements(v_lineas) l
   where abs((l->>'t1')::numeric + (l->>'t2')::numeric + (l->>'t3')::numeric + (l->>'t4')::numeric - (l->>'importe')::numeric) >= 0.005;
  -- Una sola lectura del libro para las tres sumas.
  with k as materialized (select z.clave, z.nif, z.fuera, z.total from public._conta_347_clasificados(p_company, p_year) z where extract(year from z.dia) = p_year)
  select (select coalesce(sum(k.total), 0) from k), (select coalesce(sum(k.total) filter (where k.fuera is not null), 0) from k),
         (select coalesce(sum(g.t) filter (where abs(g.t) <= 3005.06), 0) from (select sum(k.total) as t from k where k.fuera is null group by k.clave, k.nif) g)
    into v_libro, v_fuera_total, v_bajo;
  insert into public.tax_return_check (tax_return_id, account_id, company_id, check_key, result, title, detail)
  values (r.id, c.account_id, p_company, 'sum_347_vs_book',
          case when v_dif > 0 or abs(v_libro - (v_total + v_bajo + v_fuera_total)) >= 0.005 then 'error' else 'ok' end,
          case when v_dif > 0 then v_dif || ' declarados no suman en sus trimestres lo que dicen en el año.'
               when abs(v_libro - (v_total + v_bajo + v_fuera_total)) >= 0.005
               then 'No cuadra con el libro: ' || translate(to_char(v_libro, e), ',.', '.,') || ' € en el libro y ' ||
                    translate(to_char(v_total + v_bajo + v_fuera_total, e), ',.', '.,') || ' € entre declarados, bajo el umbral y fuera.'
               else 'Cuadra con el libro del año: ' || translate(to_char(v_total, e), ',.', '.,') || ' € declarados + ' || translate(to_char(v_bajo, e), ',.', '.,') ||
                    ' € bajo el umbral + ' || translate(to_char(v_fuera_total, e), ',.', '.,') || ' € fuera = ' || translate(to_char(v_libro, e), ',.', '.,') || ' €.' end,
          jsonb_build_object('libro', v_libro, 'declarado', v_total, 'bajo_umbral', v_bajo, 'fuera', v_fuera_total));

  insert into public.tax_return_event (tax_return_id, account_id, company_id, by_user, by_name, kind, message, detail)
  values (r.id, c.account_id, p_company, auth.uid(), v_quien, 'calculation',
          v_quien || ' calculó el 347 de ' || p_year || ' desde los libros: ' || jsonb_array_length(v_lineas) || ' declarados.',
          jsonb_build_object('fuera', v_347->'fuera'));

  select jsonb_object_agg(box, value) into v_box from public.tax_return_box where tax_return_id = r.id and value is not null;
  return jsonb_build_object('declaracion', r.id, 'modelo', '347', 'ejercicio', p_year, 'declarados', jsonb_array_length(v_lineas),
                            'casillas', coalesce(v_box, '{}'), 'fuera_por_retencion', v_ret_n,
                            'errores', (select count(*) from public.tax_return_check where tax_return_id = r.id and result = 'error'),
                            'avisos', (select count(*) from public.tax_return_check where tax_return_id = r.id and result = 'warning'),
                            'quien', v_quien);
end $function$;
revoke all on function public.conta_impuesto_347_calcular(uuid, integer) from public, anon;
grant execute on function public.conta_impuesto_347_calcular(uuid, integer) to authenticated;
