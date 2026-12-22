-- supabase/migrations/20261223T1000_z4r10c_347_lo_traido_con_su_nif.sql
-- cambia: public.conta_libro_apuntes_347 · prueba: supabase/staging/sql/20261223_z4r10c_347_lo_traido_prueba.sql
--
-- EL 347 DE UNA SOCIEDAD CUENTA LO TRAÍDO DE ERP10. Los apuntes del libro de I.V.A. que se trajeron de ERP10 («migrated») no llevan N.I.F., y el
-- 347 los saltaba todos («sin_nif»). Medido el 22/12 en QBO, 2026: 3.286 de 3.710 apuntes fuera y CERO declarados.
-- Cada uno de esos apuntes tiene su asiento, y cada asiento, una factura (la que dio ERP10): de ahí salen el N.I.F., el nombre y el país.
-- No cambia ni un dato: ni libro, ni asientos, ni facturas, ni 303, ni 390. Solo lo que lee el 347:
--   1 · _conta_347_nif · AÑADE. El N.I.F. limpio y el país: un N.I.F.-I.V.A. de la UE dice su país; si no, el de la ficha.
--   2 · conta_libro_apuntes_347 · CAMBIA, con su respaldo y la misma firma:
--       · lo traído sin N.I.F. toma el de su factura, y también sus marcas («fuera del 347») y su contrato de local;
--       · la retención, de su asiento (4751 en una recibida, 473 en una emitida): la ficha no siempre la trae;
--       · una autoliquidada (recibida con 477), solo la base; una mixta, entera (lo que va sin I.V.A. no está en el libro);
--       · y las recibidas contabilizadas sin I.V.A. que no están en el libro: exentas, en el 347 cuentan (en estimación ya contaban).
--     Lo que ya llevaba N.I.F., y estimación entera, dan lo mismo que antes.
-- Los suplidos no cuentan: ni están en el libro ni en la base de la factura.
-- Nada en el camino del pedido. Vuelta atrás: supabase/vuelta-atras/20261223T1000_z4r10c_347_lo_traido_con_su_nif.down.sql

create or replace function public._conta_347_nif(p_nif text, p_pais_ficha text)
returns table (nif text, pais text)
language sql immutable set search_path = public as $$
  -- «ES» delante de un N.I.F. español no es parte de él. Solo cuentan como país las letras de un N.I.F.-I.V.A. de la UE (y «EU», ventanilla única):
  -- un N.I.F. mal escrito que empiece por dos letras se queda como español, para que salga en «N.I.F. que no vale» y no se calle.
  select nullif(x.n, ''),
         case when x.n ~ '^(AT|BE|BG|CY|CZ|DE|DK|EE|EL|EU|FI|FR|GR|HR|HU|IE|IT|LT|LU|LV|MT|NL|PL|PT|RO|SE|SI|SK|XI)[0-9A-Z]{6,}$' then left(x.n, 2)
              else coalesce(nullif(upper(btrim(p_pais_ficha)), ''), 'ES') end
    from (select regexp_replace(regexp_replace(upper(coalesce(p_nif, '')), '[^0-9A-Z]', '', 'g'), '^ES([0-9A-Z]{9})$', '\1') as n) x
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

  -- Los apuntes del año del 303, con el total (base + cuota + recargo; una autoliquidada, solo la base: el proveedor no cobra I.V.A.)
  -- y la retención del documento (la de la emitida de ERP10, la de la recibida) rellenos donde estimación los deja a NULL.
  -- Lo traído de ERP10 en una sociedad («migrated») está en el libro sin N.I.F.: sale de la factura enlazada a su asiento (t).
  return query
  select (jsonb_populate_record(v, jsonb_build_object(
           -- Las emitidas de ERP10 traen el país siempre «ES»: el de verdad, de las dos letras del NIF (un cliente de la UE va al 349, no al 347).
           'counterpart_country', case when t.id is not null then t.pais
                                       when v.source_type = 'conta_estimacion_emitida' and upper(left(v.counterpart_tax_id, 2)) ~ '^[A-Z]{2}$'
                                       then upper(left(v.counterpart_tax_id, 2)) else v.counterpart_country end,
           'counterpart_tax_id', coalesce(t.nif, v.counterpart_tax_id),
           'counterpart_name', coalesce(t.nombre, v.counterpart_name),
           'party_id', coalesce(v.party_id, t.party_id),
           -- La factura en vez del apunte: así valen sus marcas («fuera del 347») y su contrato de local.
           'source_type', coalesce(t.tipo, v.source_type), 'source_id', coalesce(t.id, v.source_id),
           'reverse_charge', v.reverse_charge or coalesce(t.autoliquidada, false),
           'total', case when t.id is not null
                         then coalesce(v.tax_base, 0) + case when t.autoliquidada then 0 else coalesce(v.tax_amount, 0) + coalesce(v.surcharge_amount, 0) end + t.resto
                         else coalesce(v.total, case when v.reverse_charge or v.operation_key = '09' then v.tax_base
                                                     else coalesce(v.tax_base, 0) + coalesce(v.tax_amount, 0) + coalesce(v.surcharge_amount, 0) end) end,
           'withholding_amount', coalesce(nullif(v.withholding_amount, 0), r.retencion, t.retencion, 0)))).*
    from public.conta_libro_apuntes_anio(p_company, p_year) v
    left join lateral (
      select case when v.source_type = 'conta_estimacion_emitida'
                  then (select e.retencion from public.conta_estimacion_emitida e where e.id = v.source_id and e.account_id = v_acc)
                  when v.source_type = 'supplier_invoice'
                  then (select si.withholding_amount from public.supplier_invoice si where si.id = v.source_id and si.account_id = v_acc)
             end as retencion) r on true
    left join lateral (
      select f.tipo, f.id, f.party_id, f.nombre, n.nif, n.pais, a.autoliquidada, coalesce(nullif(f.ret, 0), a.ret) as retencion,
             -- Lo que la factura lleva sin I.V.A. y no está en el libro (una mixta): se suma una sola vez, en su primer apunte.
             case when l.primero = v.id then f.base + case when a.autoliquidada then 0 else f.cuota end
                                             - l.base - case when a.autoliquidada then 0 else l.cuota end else 0 end as resto
        from (select 'customer_invoice'::text as tipo, ci.id, ci.party_id, ci.customer->>'nombre' as nombre, ci.customer->>'nif' as nif, cf.country_code as pais,
                     coalesce(ci.base, 0) as base, coalesce(ci.tax, 0) + coalesce(ci.surcharge_amount, 0) as cuota, ci.withholding_amount as ret
                from public.customer_invoice ci left join public.customer_fiscal cf on cf.party_id = ci.party_id and cf.account_id = ci.account_id
               where v.book = 'issued' and ci.entry_id = v.entry_id and ci.account_id = v_acc
              union all
              select 'supplier_invoice', si.id, null::uuid, coalesce(si.issuer_name, s.legal_name, s.name), coalesce(nullif(btrim(si.issuer_tax_id), ''), s.tax_id), s.country_code,
                     g.signo * abs(coalesce(si.tax_base_total, 0)), g.signo * abs(coalesce(si.tax_total, 0) + coalesce(si.surcharge_total, 0)), si.withholding_amount
                from public.supplier_invoice si left join public.supplier s on s.id = si.supplier_id and s.account_id = si.account_id
                cross join lateral (select case when si.doc_kind = 'credit_note' or si.grand_total < 0 then -1 else 1 end as signo) g
               where v.book in ('received', 'investment') and si.journal_entry_id = v.entry_id and si.account_id = v_acc and si.discarded_at is null
              ) f
        cross join lateral public._conta_347_nif(f.nif, f.pais) n
        cross join lateral (select v.book <> 'issued' and coalesce(bool_or(c.code like '477%'), false) as autoliquidada,
                                   sum(abs(jl.credit - jl.debit)) filter (where c.code like case when v.book = 'issued' then '473%' else '4751%' end) as ret
                              from public.journal_line jl join public.company_account c on c.id = jl.company_account_id where jl.entry_id = v.entry_id) a
        cross join lateral (select min(o.id::text)::uuid as primero, sum(o.tax_base) as base, sum(coalesce(o.tax_amount, 0) + coalesce(o.surcharge_amount, 0)) as cuota
                              from public.vat_book_entry o where o.entry_id = v.entry_id and o.voided_at is null and o.book in ('issued', 'received', 'investment')) l
       where v.source_type = 'migrated' and v.entry_id is not null and nullif(btrim(coalesce(v.counterpart_tax_id, '')), '') is null
       limit 1) t on true;

  -- Una sociedad: las recibidas contabilizadas que no están en el libro de I.V.A. (exentas o sin I.V.A.: el 303 no las lleva, el 347 sí).
  if not public._conta_303_estimacion(p_company) then
    return query
    select (jsonb_populate_record(null::public.vat_book_entry, jsonb_build_object(
             'account_id', si.account_id, 'company_id', si.company_id, 'entry_id', j.id, 'book', 'received', 'invoice_type', 'F1',
             'number', si.invoice_number, 'issue_date', si.invoice_date, 'received_date', j.entry_date,
             'counterpart_tax_id', n.nif, 'counterpart_name', coalesce(si.issuer_name, s.legal_name, s.name), 'counterpart_country', n.pais,
             'operation_key', '01', 'tax_base', g.signo * i.base, 'tax_amount', g.signo * i.cuota, 'total', g.signo * (i.base + i.cuota),
             'withholding_amount', coalesce(nullif(si.withholding_amount, 0), a.ret, 0),
             'deductible_later', false, 'reverse_charge', a.autoliquidada, 'investment_good', false,
             'source_type', 'supplier_invoice', 'source_id', si.id))).*
      from public.supplier_invoice si
      join public.journal_entry j on j.id = si.journal_entry_id and j.status = 'validado' and j.voided_at is null
      left join public.supplier s on s.id = si.supplier_id and s.account_id = si.account_id
      cross join lateral public._conta_347_nif(coalesce(nullif(btrim(si.issuer_tax_id), ''), s.tax_id), s.country_code) n
      cross join lateral (select case when si.doc_kind = 'credit_note' or si.grand_total < 0 then -1 else 1 end as signo) g
      cross join lateral (select coalesce(bool_or(c.code like '477%'), false) as autoliquidada, sum(abs(jl.credit - jl.debit)) filter (where c.code like '4751%') as ret
                            from public.journal_line jl join public.company_account c on c.id = jl.company_account_id where jl.entry_id = j.id) a
      cross join lateral (select abs(coalesce(si.tax_base_total, si.grand_total, 0)) as base,
                                 case when a.autoliquidada then 0 else abs(coalesce(si.tax_total, 0) + coalesce(si.surcharge_total, 0)) end as cuota) i
     where si.account_id = v_acc and si.company_id = p_company and si.discarded_at is null and si.status not in ('anulada', 'descartada')
       and extract(year from j.entry_date) = p_year
       and not exists (select 1 from public.vat_book_entry v where v.entry_id = j.id and v.voided_at is null)
       and not exists (select 1 from public.vat_book_entry v where v.account_id = si.account_id and v.source_type = 'supplier_invoice'
                                                              and v.source_id = si.id and v.voided_at is null)
     order by si.id;
    return;
  end if;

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
  'ANU1c · Los apuntes del año para el 347: los del 303 (conta_libro_apuntes_anio) con total y retención rellenos; lo traído de ERP10 en una sociedad, con el N.I.F. de la factura de su asiento; y las recibidas sin I.V.A. que no están en el libro.';
